import { ARCADE_KINDS, fitsPlayers } from '../shared/games';
import { LOBBY, LOBBY_CABINET_X, type LobbyFig, type LobbyHallState, lobbySlots, lobbyZone } from '../shared/lobby';
import type { MiniKind } from '../shared/types';

/**
 * Lobby-Halle auf dem Server (Phase `lobby`): welche Spiele die sechs Automaten zeigen, wo das Rampenlicht steht –
 * und im Arcade-Modus die frei laufenden Figuren (Stick am Handy, à la Astro’s Playroom).
 *
 * - Automaten: blättern wie früher am TV durch die Spiele (getestete zuerst, nur passende zur Spielerzahl), aber hier
 *   auf dem Server, weil „vor dem Automaten stehen“ eine Stimme für genau dieses Spiel ist. Vor einem besetzten
 *   Automaten blättert nichts; 🪙 schaltet ihn auf das nächste Spiel.
 * - Figuren: Stick → Tempo (quer zügig, in die Tiefe langsam), Wände, sanftes Schubsen bei Überlappung, Hüpfer mit
 *   kleinem Schubs für die Nachbarn bei der Landung. Wer noch nicht gelaufen ist, steht in der Startreihe im Gang und
 *   rückt beim Beitreten anderer von selbst zur Seite.
 * - Stimmen: wer `DWELL_MS` vor einem Automaten steht, wünscht sich dessen Spiel (nur bei „Alle dürfen wählen“ und nur,
 *   wenn es zur Spielerzahl passt); weggehen oder Verbindung weg nimmt die Stimme zurück. Eine Stimme aus der Liste am
 *   Handy hat Vorrang, bis man den Automaten verlässt.
 *
 * Reine Logik ohne Sockets/Timer – der Raum ruft `sync`/`step`/`rotate`/`applyVotes` in seinem Lobby-Takt.
 */

const CABS = LOBBY_CABINET_X.length;

interface Walker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Schubs (Landung eines Nachbarn): eigene Geschwindigkeit, die langsam abklingt – der Stick bremst sie nicht */
  kx: number;
  ky: number;
  /** Stick (−1 … 1) und wann er zuletzt kam */
  sx: number;
  sy: number;
  stickAt: number;
  face: 1 | -1;
  /** Hat seit Lobby-Beginn den Stick benutzt (sonst: Startreihe, keine Stimme) */
  moved: boolean;
  /** Startplatz im Gang */
  home: { x: number; y: number };
  /** Automaten-Zone der Füße gerade jetzt + seit wann; `at` erst nach DWELL_MS */
  zone: number;
  zoneSince: number;
  at: number;
  hop: number;
  hopAt: number;
  landed: boolean;
  switchAt: number;
  online: boolean;
  moving: boolean;
  /** Stimmen-Buchhaltung: zuletzt verarbeiteter Wunsch (undefined = noch offen, erneut versuchen) und selbst gesetzte Stimme */
  seen: MiniKind | null | undefined;
  voted: MiniKind | null;
}

export interface HallPlayer {
  id: string;
  connected: boolean;
}

export interface LobbyHallOpts {
  /** Getestete Spiele (Feedback in docs/status.json) – kommen auf den Automaten zuerst */
  reviewed?: () => readonly MiniKind[];
  /** Zufall (Tests) */
  rng?: () => number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

export class LobbyHall {
  cabs: MiniKind[] = [];
  spot = -1;
  spotSeq = 0;
  private spotAt = -Infinity;
  private holdUntil = 0;
  private pool: MiniKind[] = [];
  private poolAt = 0;
  private poolKey = '';
  /** Verbundene Spieler (für „passt zur Spielerzahl“ auf den Automaten) */
  private present = 0;
  private walkers = new Map<string, Walker>();
  private t = 0;
  private lastStep = 0;
  private readonly rng: () => number;

  constructor(private readonly opts: LobbyHallOpts = {}) {
    this.rng = opts.rng ?? Math.random;
    for (let i = 0; i < CABS; i++) this.cabs.push(this.nextKind());
  }

  // ---------------------------------------------------------------- Automaten

  /** Spiele-Reihenfolge: getestete zuerst, dann der Rest (je gemischt) – nur, was zur Spielerzahl passt */
  private refill() {
    const reviewed = new Set(this.opts.reviewed?.() ?? []);
    const n = Math.max(2, this.present);
    const key = `${[...reviewed].sort().join(',')}|${n}`;
    if (key === this.poolKey && this.pool.length) return;
    this.poolKey = key;
    const fitting = ARCADE_KINDS.filter((k) => fitsPlayers(k, n));
    const base = fitting.length > CABS ? fitting : ARCADE_KINDS;
    const shuffle = (a: MiniKind[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    this.pool = [...shuffle(base.filter((k) => reviewed.has(k))), ...shuffle(base.filter((k) => !reviewed.has(k)))];
    this.poolAt = 0;
  }

  /** Nächstes Spiel aus dem Pool, das auf keinem Automaten läuft */
  private nextKind(): MiniKind {
    this.refill();
    const shown = new Set(this.cabs);
    for (let i = 0; i < this.pool.length; i++) {
      const k = this.pool[(this.poolAt + i) % this.pool.length];
      if (!shown.has(k)) {
        this.poolAt = (this.poolAt + i + 1) % this.pool.length;
        return k;
      }
    }
    return this.pool[0] ?? 'sprint';
  }

  /** Steht (verbunden) jemand vor diesem Automaten? Dann blättert er nicht weiter. */
  occupied(cab: number): boolean {
    for (const w of this.walkers.values()) if (w.online && (w.zone === cab || w.at === cab)) return true;
    return false;
  }

  private moveSpot(cab: number, now: number, hold = false) {
    this.spot = cab;
    this.spotSeq++;
    this.spotAt = now;
    if (hold) this.holdUntil = now + LOBBY.SPOT_MS * 1.5;
  }

  /** Rampenlicht weiter (alle `SPOT_MS`): ein freier Automat blättert dabei zum nächsten Spiel. true = geändert */
  rotate(now: number): boolean {
    if (now < this.holdUntil || now - this.spotAt < LOBBY.SPOT_MS) return false;
    const next = (this.spot + 1) % CABS;
    if (!this.occupied(next)) this.cabs[next] = this.nextKind();
    this.moveSpot(next, now);
    return true;
  }

  /**
   * Stimme aus der Liste am Handy: Rampenlicht auf das Spiel – läuft es auf keinem Automaten, schaltet der nächste
   * freie darauf um (besetzte bleiben, wie sie sind).
   */
  feature(kind: MiniKind, now: number) {
    let cab = this.cabs.indexOf(kind);
    if (cab < 0) {
      for (let i = 1; i <= CABS && cab < 0; i++) {
        const c = (this.spot + i + CABS) % CABS;
        if (!this.occupied(c)) cab = c;
      }
      if (cab < 0) return;
      this.cabs[cab] = kind;
    }
    this.moveSpot(cab, now, true);
  }

  /** 🪙 am Handy: der Automat, vor dem man steht, zeigt das nächste Spiel. true = umgeschaltet */
  switchCab(id: string, now: number): boolean {
    const w = this.walkers.get(id);
    if (!w || !w.online || w.at < 0 || now - w.switchAt < LOBBY.SWITCH_MS) return false;
    w.switchAt = now;
    this.cabs[w.at] = this.nextKind();
    this.moveSpot(w.at, now, true);
    return true;
  }

  // ---------------------------------------------------------------- Figuren

  /**
   * Spielerliste abgleichen (Reihenfolge = Startreihe): Neue stehen sofort auf ihrem Platz, Gegangene verschwinden,
   * Offline-Spieler bleiben stehen (grau), ohne Stick und ohne Automat. true = Figuren-Liste/Status geändert.
   */
  sync(players: HallPlayer[], now: number): boolean {
    let changed = false;
    const ids = new Set(players.map((p) => p.id));
    for (const id of [...this.walkers.keys()]) {
      if (!ids.has(id)) {
        this.walkers.delete(id);
        changed = true;
      }
    }
    this.present = players.filter((p) => p.connected).length;
    const slots = lobbySlots(players.length);
    players.forEach((p, i) => {
      let w = this.walkers.get(p.id);
      if (!w) {
        const s = slots[i];
        w = { x: s.x, y: s.y, vx: 0, vy: 0, kx: 0, ky: 0, sx: 0, sy: 0, stickAt: 0, face: 1, moved: false, home: s, zone: -1, zoneSince: now, at: -1, hop: 0, hopAt: -Infinity, landed: true, switchAt: -Infinity, online: p.connected, moving: false, seen: undefined, voted: null };
        this.walkers.set(p.id, w);
        changed = true;
      }
      w.home = slots[i];
      if (w.online !== p.connected) {
        w.online = p.connected;
        w.sx = w.sy = 0;
        changed = true;
      }
    });
    return changed;
  }

  /** Stick vom Handy (−1 … 1, Betrag höchstens 1). true = angenommen */
  input(id: string, x: unknown, y: unknown, now: number): boolean {
    const w = this.walkers.get(id);
    if (!w || !w.online) return false;
    let sx = clamp(Number(x) || 0, -1, 1);
    let sy = clamp(Number(y) || 0, -1, 1);
    const m = Math.hypot(sx, sy);
    if (m > 1) {
      sx /= m;
      sy /= m;
    }
    w.sx = sx;
    w.sy = sy;
    w.stickAt = now;
    if (m > 0) w.moved = true;
    return true;
  }

  /** HÜPFEN: nur, wenn man gerade nicht in der Luft ist. true = Hüpfer beginnt */
  hop(id: string, now: number): boolean {
    const w = this.walkers.get(id);
    if (!w || !w.online || now - w.hopAt < LOBBY.HOP_MS) return false;
    w.hop++;
    w.hopAt = now;
    w.landed = false;
    return true;
  }

  /** Automat, vor dem der Spieler (nach `DWELL_MS`) steht – −1 = keiner */
  atOf(id: string): number {
    return this.walkers.get(id)?.at ?? -1;
  }

  /** Position (Tests, Bots im Prozess) */
  posOf(id: string): { x: number; y: number } | null {
    const w = this.walkers.get(id);
    return w ? { x: w.x, y: w.y } : null;
  }

  /**
   * Lobby verlassen (Spiel startet): Figuren weg – zurück in der Lobby stehen alle wieder in der Startreihe. Stimmen,
   * die nur vom Davorstehen kamen, nimmt `votes` mit (sonst blieben sie nach einer abgebrochenen Regelkarte stehen).
   */
  reset(votes?: Map<string, MiniKind> | null) {
    for (const [id, w] of this.walkers) if (w.voted && votes?.get(id) === w.voted) votes.delete(id);
    this.walkers.clear();
    this.lastStep = 0;
  }

  /**
   * Ein Takt Bewegung (`TICK_MS`). true = sichtbar etwas geändert (Position, Automat, Hüpfer, Laufen/Stehen) →
   * Zustand senden; steht alles still, sendet der Raum nichts.
   */
  step(now: number): boolean {
    const dt = this.lastStep ? clamp((now - this.lastStep) / 1000, 0, 0.1) : LOBBY.TICK_MS / 1000;
    this.lastStep = now;
    this.t = now;
    let changed = false;
    const list = [...this.walkers.entries()];
    const before = new Map(list.map(([id, w]) => [id, `${r1(w.x)},${r1(w.y)},${w.face},${w.moving}`]));
    const k = Math.min(1, dt * 14);

    for (const [, w] of list) {
      if ((w.sx || w.sy) && now - w.stickAt > LOBBY.STICK_STALE_MS) w.sx = w.sy = 0;
      let tx = 0;
      let ty = 0;
      if (w.online && w.moved) {
        tx = w.sx * LOBBY.SPEED_X;
        ty = w.sy * LOBBY.SPEED_Y;
        if (Math.abs(w.sx) > 0.15) w.face = w.sx > 0 ? 1 : -1;
      } else if (w.online) {
        // Startreihe: zurück an den eigenen Platz schlendern (z. B. nachdem jemand dazukam oder geschubst hat)
        const dx = w.home.x - w.x;
        const dy = w.home.y - w.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.6) {
          const v = Math.min(LOBBY.SPEED_X * LOBBY.STROLL, d / dt);
          tx = (dx / d) * v;
          ty = (dy / d) * v;
          if (Math.abs(dx) > 2) w.face = dx > 0 ? 1 : -1;
        }
      }
      w.vx += (tx - w.vx) * k;
      w.vy += (ty - w.vy) * k;
      if (!tx && Math.abs(w.vx) < 0.5) w.vx = 0;
      if (!ty && Math.abs(w.vy) < 0.5) w.vy = 0;
      w.x += (w.vx + w.kx) * dt;
      w.y += (w.vy + w.ky) * dt;
      const decay = Math.exp(-LOBBY.SHOVE_DECAY * dt);
      w.kx = Math.abs(w.kx * decay) < 1 ? 0 : w.kx * decay;
      w.ky = Math.abs(w.ky * decay) < 1 ? 0 : w.ky * decay;
    }

    // Landung nach einem Hüpfer: Nachbarn kriegen einen kleinen Schubs
    for (const [id, w] of list) {
      if (w.landed || now - w.hopAt < LOBBY.HOP_MS) continue;
      w.landed = true;
      for (const [oid, o] of list) {
        if (oid === id || !o.online) continue;
        const dx = o.x - w.x;
        const dy = (o.y - w.y) * 2;
        const d = Math.hypot(dx, dy);
        if (d > LOBBY.HOP_SHOVE_R) continue;
        const ux = d > 0.5 ? dx / d : oid > id ? 1 : -1;
        const uy = d > 0.5 ? dy / d : 0;
        o.kx += ux * LOBBY.HOP_SHOVE_V;
        o.ky += uy * LOBBY.HOP_SHOVE_V * 0.5;
      }
      changed = true;
    }

    // Sanftes Schubsen: überlappende Körper (flache Ellipsen) gehen auseinander – höchstens 60 px/s
    const bodies = list.filter(([, w]) => w.online);
    const maxPush = 60 * dt;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const [ida, a] = bodies[i];
        const [idb, b] = bodies[j];
        const nx = (b.x - a.x) / LOBBY.BODY_RX;
        const ny = (b.y - a.y) / LOBBY.BODY_RY;
        const d = Math.hypot(nx, ny);
        if (d >= 2) continue;
        const ux = d > 0.01 ? nx / d : ida < idb ? 1 : -1;
        const uy = d > 0.01 ? ny / d : 0;
        const push = Math.min(maxPush, ((2 - d) / 2) * LOBBY.BODY_RX * 0.5);
        a.x -= ux * push;
        a.y -= uy * push * (LOBBY.BODY_RY / LOBBY.BODY_RX);
        b.x += ux * push;
        b.y += uy * push * (LOBBY.BODY_RY / LOBBY.BODY_RX);
      }
    }

    for (const [id, w] of list) {
      // Wände
      if (w.x < LOBBY.X_MIN || w.x > LOBBY.X_MAX) {
        w.x = clamp(w.x, LOBBY.X_MIN, LOBBY.X_MAX);
        w.vx = w.kx = 0;
      }
      if (w.y < LOBBY.Y_MIN || w.y > LOBBY.Y_MAX) {
        w.y = clamp(w.y, LOBBY.Y_MIN, LOBBY.Y_MAX);
        w.vy = w.ky = 0;
      }
      w.moving = Math.hypot(w.vx, w.vy) > 6;
      // Vor welchem Automaten? Erst gelaufen sein, dann kurz stehen bleiben
      const zone = w.online && w.moved ? lobbyZone(w.x, w.y) : -1;
      if (zone !== w.zone) {
        w.zone = zone;
        w.zoneSince = now;
      }
      const at = zone >= 0 && now - w.zoneSince >= LOBBY.DWELL_MS ? zone : -1;
      if (at !== w.at) {
        w.at = at;
        // Neu angekommen: Rampenlicht dorthin (Schild mit dem Titel)
        if (at >= 0) this.moveSpot(at, now, true);
        changed = true;
      }
      if (before.get(id) !== `${r1(w.x)},${r1(w.y)},${w.face},${w.moving}`) changed = true;
    }
    return changed;
  }

  // ---------------------------------------------------------------- Stimmen

  /**
   * Stimmen aus dem Laufen übernehmen (`votes` = Abstimmung des Raums, null = „Alle dürfen wählen“ aus):
   * angekommen → Stimme für den Automaten (wenn passend), weggegangen/offline → eigene Stimme zurück.
   * Läuft jeden Takt; true = Stimmen geändert.
   */
  applyVotes(votes: Map<string, MiniKind> | null, fits: (k: MiniKind) => boolean): boolean {
    let changed = false;
    for (const [id, w] of this.walkers) {
      const want = w.online && w.at >= 0 ? this.cabs[w.at] : null;
      if (want === w.seen) continue;
      if (w.voted && votes?.get(id) === w.voted) {
        votes.delete(id);
        changed = true;
      }
      w.voted = null;
      w.seen = want;
      if (!want) continue;
      if (votes && fits(want)) {
        if (votes.get(id) !== want) {
          votes.set(id, want);
          changed = true;
        }
        w.voted = want;
      } else w.seen = undefined; // Abstimmung aus / passt (noch) nicht → nächsten Takt erneut versuchen
    }
    return changed;
  }

  /** Stimme aus der Liste: hat Vorrang – der Automat, vor dem man gerade steht, überschreibt sie nicht */
  noteListVote(id: string) {
    const w = this.walkers.get(id);
    if (!w) return;
    w.seen = w.online && w.at >= 0 ? this.cabs[w.at] : null;
    w.voted = null;
  }

  /** Abstimmung aus bzw. geleert: Buchhaltung vergessen – wer noch vor einem Automaten steht, stimmt beim nächsten Öffnen neu */
  forgetVotes() {
    for (const w of this.walkers.values()) {
      w.seen = undefined;
      w.voted = null;
    }
  }

  // ---------------------------------------------------------------- Snapshot

  snapshot(walk: boolean): LobbyHallState {
    let figs: Record<string, LobbyFig> | null = null;
    if (walk) {
      figs = {};
      for (const [id, w] of this.walkers) figs[id] = [r1(w.x), r1(w.y), w.face, w.at, w.hop, w.moving ? 1 : 0];
    }
    return { cabs: [...this.cabs], spot: this.spot, spotSeq: this.spotSeq, walk: figs ? { t: this.t || Date.now(), figs } : null };
  }
}
