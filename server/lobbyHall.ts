import { ARCADE_KINDS, fitsPlayers } from '../shared/games';
import {
  LOBBY,
  LOBBY_CABINET_X,
  LOBBY_GOAL,
  LOBBY_LIFT,
  LOBBY_PLATS,
  type LobbyFig,
  type LobbyGoalEvent,
  type LobbyHallState,
  type LobbyPlat,
  type LobbyPose,
  type LobbyRecord,
  POSE,
  lobbyLiftY,
  lobbySlots,
  lobbyZone,
} from '../shared/lobby';
import type { MiniKind } from '../shared/types';
import { eveningKey } from './profiles';

/**
 * Lobby-Halle auf dem Server (Phase `lobby`): welche Spiele die sechs Automaten zeigen, wo das Rampenlicht steht –
 * und im Arcade-Modus das kleine Jump'n'Run mit den Figuren (Seitenansicht, Geometrie in `shared/lobby.ts`).
 *
 * - Automaten: blättern durch die Spiele (getestete zuerst, nur passende zur Spielerzahl), hier auf dem Server, weil
 *   „vor dem Automaten stehen“ eine Stimme für genau dieses Spiel ist. Vor einem besetzten Automaten blättert nichts;
 *   🪙 schaltet ihn auf das nächste Spiel.
 * - Figuren: Stick links/rechts = laufen, SPRUNG (oder Stick hoch) = springen – länger halten = höher, Stick runter =
 *   durch dünne Plattformen fallen. Schwerkraft, Plattformen, Aufzug, festes Schild (Kopf stößt an), wer auf einem Kopf
 *   landet, federt hoch. Auf derselben Fläche schieben sich Figuren sanft auseinander. Fester Physik-Schritt
 *   (`STEP_MS`), der Raum ruft `step` in seinem 20-Hz-Takt. Wer noch nichts gedrückt hat, steht in der Startreihe.
 * - Parkour: Absprung vom Boden startet die Uhr, wieder auf dem Boden = von vorn, Pokal auf dem Schild berührt = Zeit
 *   + Jubel-Pose; der Rekord des Abends gilt nur für Menschen (Bots nur mit `countBots`).
 * - Stimmen: wer `DWELL_MS` auf dem Boden vor einem Automaten steht, wünscht sich dessen Spiel (nur bei „Alle dürfen
 *   wählen“ und nur, wenn es zur Spielerzahl passt); weggehen, wegspringen oder Verbindung weg nimmt die Stimme zurück
 *   (ein Hüpfer auf der Stelle nicht). Eine Stimme aus der Liste am Handy hat Vorrang, bis man den Automaten verlässt.
 *
 * Reine Logik ohne Sockets/Timer – der Raum ruft `sync`/`step`/`rotate`/`applyVotes` in seinem Lobby-Takt.
 */

const CABS = LOBBY_CABINET_X.length;

/** Worauf eine Figur steht */
type Ground = 'floor' | 'lift' | LobbyPlat['id'];

interface Walker {
  name: string;
  bot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seitlicher Schubs vom Kopf-Hopser (klingt ab) – so rutscht man vom Kopf herunter statt ewig zu federn */
  kx: number;
  ground: Ground | null;
  face: 1 | -1;
  /** Stick (−1 … 1) und wann er zuletzt kam; hoch/runter über der Schwelle */
  sx: number;
  sy: number;
  stickAt: number;
  stickUp: boolean;
  stickDown: boolean;
  /** SPRUNG-Knopf gehalten (seit) */
  btn: boolean;
  btnAt: number;
  /** Gedrückt, aber noch nicht gesprungen (Sprung-Puffer, Zeit des Drucks; 0 = nichts) */
  queued: number;
  /** Steigt gerade aus einem Sprung (früh losgelassen → bremsen, einmal) */
  jumping: boolean;
  jumpAt: number;
  cutDone: boolean;
  /** Ohne Sprung von einer Kante gelaufen: so lange darf man noch springen */
  coyoteUntil: number;
  /** Durch diese Plattform fällt man gerade (bis `dropUntil`) */
  dropId: Ground | null;
  dropUntil: number;
  /** Hat seit Lobby-Beginn Stick/Sprung benutzt (sonst: Startreihe, keine Stimme) */
  moved: boolean;
  home: { x: number; y: number };
  /** Automaten-Zone gerade jetzt + seit wann; `at` erst nach DWELL_MS */
  zone: number;
  zoneSince: number;
  at: number;
  /** Vom Boden abgesprungen: vor welchem Automaten, wann (Hüpfer auf der Stelle behält die Stimme) */
  takeoffZone: number;
  airSince: number;
  jumps: number;
  cheerUntil: number;
  /** Parkour-Uhr: Absprung vom Boden (null = keine Runde, z. B. schon im Ziel oder nie abgesprungen) */
  runStart: number | null;
  switchAt: number;
  online: boolean;
  /** Stimmen-Buchhaltung: zuletzt verarbeiteter Wunsch (undefined = noch offen, erneut versuchen) und selbst gesetzte Stimme */
  seen: MiniKind | null | undefined;
  voted: MiniKind | null;
}

export interface HallPlayer {
  id: string;
  connected: boolean;
  name?: string;
  bot?: boolean;
}

export interface LobbyHallOpts {
  /** Getestete Spiele (Feedback in docs/status.json) – kommen auf den Automaten zuerst */
  reviewed?: () => readonly MiniKind[];
  /** Zufall (Tests) */
  rng?: () => number;
  /** Bots dürfen den Rekord des Abends halten (sonst nur Menschen) */
  countBots?: boolean;
}

/** Zustand einer Figur für Tests und Bots im Prozess */
export interface WalkerInfo {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ground: Ground | null;
  at: number;
  pose: LobbyPose;
  jumps: number;
  running: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const PLAT = new Map(LOBBY_PLATS.map((p) => [p.id, p]));
const SOLIDS = LOBBY_PLATS.filter((p) => p.solid);
const EPS = 0.01;

/** Füße über der Fläche (mit etwas Spiel an den Kanten) */
const footOver = (x: number, x0: number, x1: number) => x >= x0 - LOBBY.FOOT && x <= x1 + LOBBY.FOOT;
/** Körper (Füße x, y) überlappt ein festes Teil */
const inSolid = (x: number, y: number, s: LobbyPlat) => x + LOBBY.HALF_W > s.x0 && x - LOBBY.HALF_W < s.x1 && y - EPS > s.y && y - LOBBY.FIG_H < s.y + s.h;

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
  /** Simulationszeit (Serverzeit des letzten Physik-Schritts) */
  private simT = 0;
  private best: (LobbyRecord & { t: number }) | null = null;
  private goal: LobbyGoalEvent | null = null;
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
        w = {
          name: p.name ?? '',
          bot: !!p.bot,
          x: s.x,
          y: s.y,
          vx: 0,
          vy: 0,
          kx: 0,
          ground: 'floor',
          face: 1,
          sx: 0,
          sy: 0,
          stickAt: 0,
          stickUp: false,
          stickDown: false,
          btn: false,
          btnAt: 0,
          queued: 0,
          jumping: false,
          jumpAt: 0,
          cutDone: true,
          coyoteUntil: 0,
          dropId: null,
          dropUntil: 0,
          moved: false,
          home: s,
          zone: -1,
          zoneSince: now,
          at: -1,
          takeoffZone: -1,
          airSince: 0,
          jumps: 0,
          cheerUntil: 0,
          runStart: null,
          switchAt: -Infinity,
          online: p.connected,
          seen: undefined,
          voted: null,
        };
        this.walkers.set(p.id, w);
        changed = true;
      }
      w.home = slots[i];
      if (p.name !== undefined) w.name = p.name;
      if (p.bot !== undefined) w.bot = p.bot;
      if (w.online !== p.connected) {
        w.online = p.connected;
        this.release(w);
        changed = true;
      }
    });
    return changed;
  }

  /** Alles loslassen (Verbindung weg) */
  private release(w: Walker) {
    w.sx = w.sy = 0;
    w.stickUp = w.stickDown = false;
    w.btn = false;
    w.queued = 0;
  }

  /** Stick vom Handy (−1 … 1, Betrag höchstens 1): links/rechts laufen, hoch = springen, runter = durchfallen. true = angenommen */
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
    // Hoch/runter nur, wenn der Stick deutlich mehr senkrecht als waagerecht steht (schräg laufen springt nicht)
    const up = sy < -LOBBY.STICK_JUMP && -sy >= Math.abs(sx) * 0.7;
    if (up && !w.stickUp) w.queued = now;
    w.stickUp = up;
    w.stickDown = sy > LOBBY.STICK_DROP && sy >= Math.abs(sx) * 0.7;
    return true;
  }

  /** SPRUNG-Knopf gedrückt (true) bzw. losgelassen (false). true = angenommen */
  jump(id: string, down: boolean, now: number): boolean {
    const w = this.walkers.get(id);
    if (!w || !w.online) return false;
    if (down) {
      if (!w.btn) w.queued = now;
      w.btn = true;
      w.btnAt = now;
      w.moved = true;
    } else w.btn = false;
    return true;
  }

  /** Kurzer Sprung (Tipp: drücken und gleich loslassen) – z. B. von älteren Handys */
  hop(id: string, now: number): boolean {
    const ok = this.jump(id, true, now);
    if (ok) this.jump(id, false, now);
    return ok;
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

  /** Ganzer Zustand einer Figur (Tests) */
  info(id: string): WalkerInfo | null {
    const w = this.walkers.get(id);
    return w ? { x: w.x, y: w.y, vx: w.vx, vy: w.vy, ground: w.ground, at: w.at, pose: this.poseOf(w), jumps: w.jumps, running: w.runStart !== null } : null;
  }

  /** Figur an eine Stelle setzen (nur Tests) */
  place(id: string, x: number, y: number, ground: Ground | null) {
    const w = this.walkers.get(id);
    if (!w) return;
    w.x = x;
    w.y = y;
    w.vx = w.vy = w.kx = 0;
    w.ground = ground;
    w.moved = true;
    w.runStart = ground === 'floor' ? null : w.runStart;
  }

  /** Rekord des Abends (ohne Bots) */
  record(now = Date.now()): LobbyRecord | null {
    if (this.best && eveningKey(this.best.t) !== eveningKey(now)) this.best = null;
    return this.best ? { id: this.best.id, name: this.best.name, ms: this.best.ms } : null;
  }

  /**
   * Lobby verlassen (Spiel startet): Figuren weg – zurück in der Lobby stehen alle wieder in der Startreihe. Stimmen,
   * die nur vom Davorstehen kamen, nimmt `votes` mit (sonst blieben sie nach einer abgebrochenen Regelkarte stehen).
   * Rekord und letztes Ziel-Ereignis bleiben (Rekord des Abends).
   */
  reset(votes?: Map<string, MiniKind> | null) {
    for (const [id, w] of this.walkers) if (w.voted && votes?.get(id) === w.voted) votes.delete(id);
    this.walkers.clear();
    this.simT = 0;
  }

  /** Höhe der Fläche, auf der man steht (null = nicht mehr darüber) */
  private surfaceY(g: Ground, x: number, t: number): number | null {
    if (g === 'floor') return LOBBY.FLOOR_Y;
    if (g === 'lift') return footOver(x, LOBBY_LIFT.x0, LOBBY_LIFT.x1) ? lobbyLiftY(t) : null;
    const p = PLAT.get(g)!;
    return footOver(x, p.x0, p.x1) ? p.y : null;
  }

  private poseOf(w: Walker): LobbyPose {
    if (!w.ground) return POSE.Air;
    if (w.cheerUntil > this.simT) return POSE.Cheer;
    return Math.abs(w.vx) > 6 ? POSE.Walk : POSE.Stand;
  }

  /** Steht auf `g` → Uhr/Zone nachführen (Boden = Runde vorbei, Plattform = keine Stimme) */
  private setGround(w: Walker, g: Ground | null, t: number) {
    const was = w.ground;
    w.ground = g;
    if (g === was) return;
    if (was === 'floor' && g !== 'floor') {
      // Vom Boden weg: Parkour-Uhr läuft, Hüpfer auf der Stelle behält die Stimme
      w.runStart = t;
      w.takeoffZone = w.zone;
      w.airSince = t;
    }
    if (g === 'floor') w.runStart = null;
    if (g && g !== 'floor') w.takeoffZone = -1;
  }

  /**
   * Ein Takt (`TICK_MS`): so viele feste Physik-Schritte, wie Zeit vergangen ist. true = sichtbar etwas geändert
   * (Position, Pose, Automat, Sprung) → Zustand senden; steht alles still, sendet der Raum nichts.
   */
  step(now: number): boolean {
    const list = [...this.walkers.entries()];
    const sig = (w: Walker) => `${r1(w.x)},${r1(w.y)},${w.face},${w.at},${w.jumps},${this.poseOf(w)}`;
    const before = new Map(list.map(([id, w]) => [id, sig(w)]));
    if (!this.simT || now - this.simT > 500) this.simT = now - LOBBY.TICK_MS;
    let goal = false;
    while (this.simT + LOBBY.STEP_MS <= now + 0.001) {
      this.simT += LOBBY.STEP_MS;
      goal = this.physics(list, this.simT) || goal;
    }
    let changed = goal;
    for (const [id, w] of list) {
      // Vor welchem Automaten? Erst gedrückt haben, dann kurz stehen bleiben
      const zone = this.zoneOf(w, now);
      if (zone !== w.zone) {
        w.zone = zone;
        w.zoneSince = now;
      }
      const at = zone >= 0 && now - w.zoneSince >= LOBBY.DWELL_MS ? zone : -1;
      if (at !== w.at) {
        w.at = at;
        // Neu angekommen: Rampenlicht dorthin (Schild mit dem Titel)
        if (at >= 0) this.moveSpot(at, now, true);
      }
      if (before.get(id) !== sig(w)) changed = true;
    }
    return changed;
  }

  /** Automaten-Zone: auf dem Boden davor – oder mitten in einem Hüpfer, der dort abgesprungen ist */
  private zoneOf(w: Walker, now: number): number {
    if (!w.online || !w.moved) return -1;
    const z = lobbyZone(w.x);
    if (w.ground === 'floor') return z;
    if (!w.ground && w.takeoffZone >= 0 && z === w.takeoffZone && now - w.airSince < LOBBY.AIR_KEEP_MS) return z;
    return -1;
  }

  /** Ein fester Physik-Schritt für alle Figuren. true = jemand hat das Ziel erreicht */
  private physics(list: [string, Walker][], t: number): boolean {
    const dt = LOBBY.STEP_MS / 1000;
    const liftPrev = lobbyLiftY(t - LOBBY.STEP_MS);
    const liftNow = lobbyLiftY(t);
    let goal = false;
    // Kopf-Oberkanten vor der Bewegung (auf Köpfen landen)
    const heads = list.filter(([, o]) => o.online).map(([id, o]) => ({ id, x: o.x, top: o.y - LOBBY.FIG_H }));

    for (const [id, w] of list) {
      // Eingaben ohne Nachschub vergessen (Handy weggelegt, WLAN weg)
      if ((w.sx || w.sy) && t - w.stickAt > LOBBY.STICK_STALE_MS) {
        w.sx = w.sy = 0;
        w.stickUp = w.stickDown = false;
      }
      if (w.btn && t - w.btnAt > LOBBY.JUMP_STALE_MS) w.btn = false;
      if (w.queued && t - w.queued > LOBBY.BUFFER_MS) w.queued = 0;

      // Aufzug: mitfahren bzw. von unten aufgesammelt werden
      if (w.ground === 'lift') {
        if (footOver(w.x, LOBBY_LIFT.x0, LOBBY_LIFT.x1)) w.y = liftNow;
      } else if (w.vy >= 0 && liftNow < liftPrev && footOver(w.x, LOBBY_LIFT.x0, LOBBY_LIFT.x1) && w.y <= liftPrev + EPS && w.y >= liftNow - EPS) {
        w.y = liftNow;
        w.vy = 0;
        this.setGround(w, 'lift', t);
      }

      // Laufen: Stick bzw. (Startreihe) zurück an den eigenen Platz
      let target = 0;
      if (w.online && w.moved) {
        if (Math.abs(w.sx) > 0.2) target = Math.sign(w.sx) * LOBBY.RUN * Math.min(1, Math.abs(w.sx) * 1.25);
      } else if (w.online && w.ground === 'floor') {
        const dx = w.home.x - w.x;
        if (Math.abs(dx) > 0.6) target = Math.sign(dx) * Math.min(LOBBY.RUN * LOBBY.STROLL, Math.abs(dx) / dt);
      }
      const acc = w.ground ? LOBBY.GROUND_ACC : LOBBY.AIR_ACC;
      if (w.vx < target) w.vx = Math.min(target, w.vx + acc * dt);
      else if (w.vx > target) w.vx = Math.max(target, w.vx - acc * dt);
      if (Math.abs(target) > 1) w.face = target > 0 ? 1 : -1;

      // Springen (Puffer + Coyote-Zeit); früh losgelassen → einmal bremsen
      const held = w.online && (w.btn || w.stickUp);
      if (w.queued && w.online && (w.ground || t < w.coyoteUntil)) {
        w.vy = -LOBBY.JUMP_V;
        this.setGround(w, null, t);
        w.jumping = true;
        w.jumpAt = t;
        w.cutDone = false;
        w.queued = 0;
        w.coyoteUntil = 0;
        w.jumps++;
      }
      if (w.jumping && !w.cutDone && !held && t - w.jumpAt >= LOBBY.MIN_HOLD_MS) {
        if (w.vy < -LOBBY.CUT_MIN_V) w.vy *= LOBBY.JUMP_CUT;
        w.cutDone = true;
      }
      if (w.vy >= 0) w.jumping = false;

      // Stick runter auf einer dünnen Plattform: durchfallen
      if (w.online && w.stickDown && w.ground && w.ground !== 'floor' && !PLAT.get(w.ground as LobbyPlat['id'])?.solid) {
        w.dropId = w.ground;
        w.dropUntil = t + LOBBY.DROP_MS;
        this.setGround(w, null, t);
        w.vy = Math.max(w.vy, 20);
      }

      // Waagerecht: Wände und feste Teile
      const prevX = w.x;
      w.x = clamp(w.x + (w.vx + w.kx) * dt, LOBBY.X_MIN, LOBBY.X_MAX);
      w.kx = Math.abs(w.kx) < 2 ? 0 : w.kx * Math.exp(-LOBBY.KICK_DECAY * dt);
      if (w.x === LOBBY.X_MIN || w.x === LOBBY.X_MAX) w.vx = w.kx = 0;
      for (const s of SOLIDS) {
        if (!inSolid(w.x, w.y, s)) continue;
        w.x = prevX <= (s.x0 + s.x1) / 2 ? s.x0 - LOBBY.HALF_W - EPS : s.x1 + LOBBY.HALF_W + EPS;
        w.vx = w.kx = 0;
      }

      // Noch auf der Fläche? (Kante → fallen, kurz noch springen)
      if (w.ground) {
        const sy = this.surfaceY(w.ground, w.x, t);
        if (sy === null) {
          this.setGround(w, null, t);
          w.coyoteUntil = t + LOBBY.COYOTE_MS;
        } else w.y = sy;
      }

      // Senkrecht: Schwerkraft, Kopf anstoßen, landen (zuerst erreichte Fläche), auf Köpfen federn
      if (!w.ground) {
        w.vy = Math.min(LOBBY.MAX_FALL, w.vy + LOBBY.GRAVITY * dt);
        const prevY = w.y;
        w.y += w.vy * dt;
        if (w.vy < 0) {
          // Oben aus dem Bild geht es nicht: Kopf stößt an die Decke
          if (w.y - LOBBY.FIG_H < LOBBY.CEIL_Y) {
            w.y = LOBBY.CEIL_Y + LOBBY.FIG_H;
            w.vy = 0;
            w.jumping = false;
          }
          for (const s of SOLIDS) {
            const bottom = s.y + s.h;
            if (w.x + LOBBY.HALF_W > s.x0 && w.x - LOBBY.HALF_W < s.x1 && prevY - LOBBY.FIG_H >= bottom - EPS && w.y - LOBBY.FIG_H < bottom) {
              w.y = bottom + LOBBY.FIG_H;
              w.vy = 0;
              w.jumping = false;
            }
          }
        } else {
          const dropping = t < w.dropUntil ? w.dropId : null;
          let best: { y: number; g: Ground | null; head?: string } | null = null;
          const cand = (top: number, g: Ground | null, head?: string) => {
            if (prevY <= top + (head ? EPS : LOBBY.LAND_TOL) && w.y >= top && (!best || top < best.y)) best = { y: top, g, head };
          };
          cand(LOBBY.FLOOR_Y, 'floor');
          for (const p of LOBBY_PLATS) if (p.id !== dropping && footOver(w.x, p.x0, p.x1)) cand(p.y, p.id);
          if (dropping !== 'lift' && footOver(w.x, LOBBY_LIFT.x0, LOBBY_LIFT.x1) && prevY <= Math.max(liftPrev, liftNow) + EPS && w.y >= liftNow) {
            if (!best || liftNow < (best as { y: number }).y) best = { y: liftNow, g: 'lift' };
          }
          if (w.online) for (const h of heads) if (h.id !== id && Math.abs(h.x - w.x) < LOBBY.HEAD_DX) cand(h.top, null, h.id);
          const hit = best as { y: number; g: Ground | null; head?: string } | null;
          if (hit?.head) {
            // Kopf-Hopser: hoch federn (mit gehaltenem Sprung höher), zählt wie ein Sprung – und ein Stück zur Seite
            const below = heads.find((h) => h.id === hit.head)!;
            let dir = Math.abs(w.x - below.x) > 0.5 ? Math.sign(w.x - below.x) : id < hit.head ? -1 : 1;
            // Auf dieser Seite Wand oder Schild im Weg (auf Höhe des Hopsers)? Dann zur anderen Seite
            const ax = w.x + dir * 14;
            const ay = hit.y - 25;
            if (ax < LOBBY.X_MIN || ax > LOBBY.X_MAX || SOLIDS.some((s) => inSolid(ax, ay, s))) dir = -dir;
            w.y = hit.y;
            w.kx = dir * LOBBY.KICK_V;
            w.vy = -(held ? LOBBY.BOUNCE_HOLD_V : LOBBY.BOUNCE_V);
            w.jumping = held;
            w.jumpAt = t;
            w.cutDone = !held;
            w.jumps++;
          } else if (hit) {
            w.y = hit.y;
            w.vy = 0;
            w.kx = 0;
            w.jumping = false;
            this.setGround(w, hit.g, t);
          }
        }
      }

      // Ziel: Pokal berührt (nur mit laufender Runde, also seit dem Absprung am Boden)
      const G = LOBBY_GOAL;
      if (w.runStart !== null && w.online && Math.abs(w.x - G.x) < G.w / 2 + LOBBY.HALF_W && w.y > G.y - G.h && w.y - LOBBY.FIG_H < G.y) {
        this.finish(id, w, t);
        goal = true;
      }
    }

    // Sanft auseinander: verbundene Figuren, die auf derselben Fläche stehen. Wer gerade läuft, geht einfach vorbei
    // (in der Seitenansicht gibt es kein Ausweichen nach hinten) – und wer vor einem Automaten steht, bleibt davor.
    const maxPush = LOBBY.PUSH_V * dt;
    const walking = (w: Walker) => w.moved && Math.abs(w.sx) > 0.2;
    const bodies = list.filter(([, w]) => w.online && w.ground && !walking(w));
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const [ida, a] = bodies[i];
        const [idb, b] = bodies[j];
        if (a.ground !== b.ground) continue;
        const dx = b.x - a.x;
        if (Math.abs(dx) >= LOBBY.PUSH_DX) continue;
        const dir = Math.abs(dx) > 0.01 ? Math.sign(dx) : ida < idb ? 1 : -1;
        const push = Math.min(maxPush, (LOBBY.PUSH_DX - Math.abs(dx)) / 2);
        a.x = clamp(a.x - dir * push, LOBBY.X_MIN, LOBBY.X_MAX);
        b.x = clamp(b.x + dir * push, LOBBY.X_MIN, LOBBY.X_MAX);
        for (const w of [a, b]) {
          for (const s of SOLIDS) if (inSolid(w.x, w.y, s)) w.x = w.x < (s.x0 + s.x1) / 2 ? s.x0 - LOBBY.HALF_W - EPS : s.x1 + LOBBY.HALF_W + EPS;
          if (w.ground === 'floor' && w.zone >= 0) {
            const cx = LOBBY_CABINET_X[w.zone];
            w.x = clamp(w.x, cx - LOBBY.ZONE_DX + 0.5, cx + LOBBY.ZONE_DX - 0.5);
          }
        }
      }
    }
    return goal;
  }

  /** Pokal erreicht: Zeit, ggf. Rekord des Abends, Jubel-Pose; die Runde ist damit vorbei (neue erst nach dem Boden) */
  private finish(id: string, w: Walker, t: number) {
    const ms = Math.round(t - (w.runStart ?? t));
    w.runStart = null;
    w.cheerUntil = t + LOBBY.CHEER_MS;
    const counts = !w.bot || !!this.opts.countBots;
    const best = this.record(t);
    const rec = counts && (!best || ms < best.ms);
    if (rec) this.best = { id, name: w.name, ms, t };
    this.goal = { n: (this.goal?.n ?? 0) + 1, id, name: w.name, ms, rec, t };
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
      for (const [id, w] of this.walkers) figs[id] = [r1(w.x), r1(w.y), w.face, w.at, w.jumps, this.poseOf(w)];
    }
    return {
      cabs: [...this.cabs],
      spot: this.spot,
      spotSeq: this.spotSeq,
      walk: figs ? { t: this.simT || Date.now(), figs, goal: this.goal, best: this.record(this.simT || Date.now()) } : null,
    };
  }
}
