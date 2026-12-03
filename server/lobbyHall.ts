import { ARCADE_KINDS, fitsPlayers } from '../shared/games';
import {
  LAYER,
  LOBBY,
  LOBBY_GOAL,
  LOBBY_LADDERS,
  LOBBY_PLATS,
  LOBBY_RAFT,
  type LobbyFig,
  type LobbyGoalEvent,
  type LobbyHallState,
  type LobbyLadder,
  type LobbyLayer,
  type LobbyPlat,
  type LobbyPose,
  type LobbyRecord,
  POSE,
  layersMeet,
  lobbyRaftX,
  lobbySlots,
} from '../shared/lobby';
import type { MiniKind } from '../shared/types';
import { eveningKey } from './profiles';

/**
 * Lobby auf dem Server (Phase `lobby`): welche Spiele die Automaten der klassischen Halle zeigen (Party, Turnier,
 * Leaderboard …) – und im Arcade-Modus das Jump'n'Run am Block-Turm (Geometrie in `shared/lobby.ts`).
 *
 * - Figuren: Stick links/rechts = laufen (Halbstufen läuft man hinauf), SPRUNG (oder Stick hoch) = springen – länger
 *   halten = höher, Stick runter = durch Bretter fallen. An Leiter/Ranke: Stick hoch/runter = klettern, SPRUNG = abspringen,
 *   Stick zur Seite = loslassen. Schleimblock: SPRUNG schleudert hoch, schneller Fall federt zurück. Floß fährt mit.
 *   Jede Figur hat eine Ebene (vorn/hinten/beides, die des letzten Teils): gelandet wird nur auf passenden Teilen.
 * - SCHLAG: kurzer Faustschlag nach vorn – wer in Reichweite auf derselben Ebene steht, fliegt ein Stück weg (kann von
 *   der Kante fallen), taumelt kurz und ist danach eine Weile geschützt. Kopf-Hopser wie gehabt.
 * - Parkour: Absprung vom Boden startet die Uhr, wieder auf dem Boden = von vorn, Pokal auf der Spitze berührt = Zeit
 *   + Jubel-Pose; der Rekord des Abends gilt nur für Menschen (Bots nur mit `countBots`).
 * - Fester Physik-Schritt (`STEP_MS`), der Raum ruft `step` in seinem 20-Hz-Takt; gesendet wird nur, wenn sich etwas
 *   sichtbar ändert. Wer noch nichts gedrückt hat, steht in der Startreihe unten am Turm.
 *
 * Reine Logik ohne Sockets/Timer – der Raum ruft `sync`/`step`/`rotate` in seinem Lobby-Takt.
 */

const CABS = 6;

/** Worauf eine Figur steht: Boden, Floß oder ein Teil (ID) */
type Ground = string;

interface Walker {
  name: string;
  bot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seitlicher Schubs (Kopf-Hopser, Schlag; klingt ab) */
  kx: number;
  ground: Ground | null;
  /** Ebene: die des letzten Teils bzw. der Leiter */
  z: LobbyLayer;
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
  /** Gedrückt, aber noch nicht gesprungen (Sprung-Puffer, Zeit des Drucks; 0 = nichts) – vom Knopf oder vom Stick */
  queued: number;
  queuedBtn: boolean;
  /** Steigt gerade aus einem Sprung (früh losgelassen → bremsen, einmal) */
  jumping: boolean;
  jumpAt: number;
  cutDone: boolean;
  /** Ohne Sprung von einer Kante gelaufen: so lange darf man noch springen */
  coyoteUntil: number;
  /** Durch diese Plattform fällt man gerade (bis `dropUntil`) */
  dropId: Ground | null;
  dropUntil: number;
  /** Leiter, an der man gerade hängt; bis wann man nach dem Loslassen nicht wieder zupackt */
  climb: LobbyLadder | null;
  regrabUntil: number;
  /** Hat seit Lobby-Beginn Stick/Sprung benutzt (sonst: Startreihe) */
  moved: boolean;
  home: { x: number; y: number };
  jumps: number;
  cheerUntil: number;
  /** Schlag: wieder bereit ab, Pose bis, Zähler; getroffen: taumelt bis, geschützt bis, Zähler */
  punchReady: number;
  punchUntil: number;
  punches: number;
  stunUntil: number;
  guardUntil: number;
  hits: number;
  /** Parkour-Uhr: Absprung vom Boden (null = keine Runde, z. B. schon im Ziel oder nie abgesprungen) */
  runStart: number | null;
  online: boolean;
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
  kx: number;
  ground: Ground | null;
  z: LobbyLayer;
  climb: string | null;
  pose: LobbyPose;
  jumps: number;
  punches: number;
  hits: number;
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
/** Ebene einer Fläche */
const layerOf = (g: Ground): LobbyLayer => (g === 'floor' ? LAYER.Both : g === 'floss' ? LOBBY_RAFT.z : (PLAT.get(g)?.z ?? LAYER.Both));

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

  // ---------------------------------------------------------------- Automaten (klassische Halle)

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

  private moveSpot(cab: number, now: number, hold = false) {
    this.spot = cab;
    this.spotSeq++;
    this.spotAt = now;
    if (hold) this.holdUntil = now + LOBBY.SPOT_MS * 1.5;
  }

  /** Rampenlicht weiter (alle `SPOT_MS`): der Automat blättert dabei zum nächsten Spiel. true = geändert */
  rotate(now: number): boolean {
    if (now < this.holdUntil || now - this.spotAt < LOBBY.SPOT_MS) return false;
    const next = (this.spot + 1) % CABS;
    this.cabs[next] = this.nextKind();
    this.moveSpot(next, now);
    return true;
  }

  /** Turm aktiv (keine Automaten zu sehen): Rampenlicht steht – nach dem Wechsel in die Halle geht es erst nach `SPOT_MS` weiter */
  holdSpot(now: number) {
    this.spotAt = Math.max(this.spotAt, now);
  }

  /** Stimme aus der Liste am Handy: Rampenlicht auf das Spiel – läuft es auf keinem Automaten, schaltet der nächste darauf um */
  feature(kind: MiniKind, now: number) {
    let cab = this.cabs.indexOf(kind);
    if (cab < 0) {
      cab = (this.spot + 1 + CABS) % CABS;
      this.cabs[cab] = kind;
    }
    this.moveSpot(cab, now, true);
  }

  // ---------------------------------------------------------------- Figuren

  /**
   * Spielerliste abgleichen (Reihenfolge = Startreihe): Neue stehen sofort auf ihrem Platz unten am Turm, Gegangene
   * verschwinden, Offline-Spieler bleiben stehen (grau), ohne Stick. true = Figuren-Liste/Status geändert.
   */
  sync(players: HallPlayer[]): boolean {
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
          z: LAYER.Both,
          face: 1,
          sx: 0,
          sy: 0,
          stickAt: 0,
          stickUp: false,
          stickDown: false,
          btn: false,
          btnAt: 0,
          queued: 0,
          queuedBtn: false,
          jumping: false,
          jumpAt: 0,
          cutDone: true,
          coyoteUntil: 0,
          dropId: null,
          dropUntil: 0,
          climb: null,
          regrabUntil: 0,
          moved: false,
          home: s,
          jumps: 0,
          cheerUntil: 0,
          punchReady: 0,
          punchUntil: 0,
          punches: 0,
          stunUntil: 0,
          guardUntil: 0,
          hits: 0,
          runStart: null,
          online: p.connected,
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

  /** Stick vom Handy (−1 … 1, Betrag höchstens 1): laufen, hoch = springen/klettern, runter = durchfallen/hinunter. true = angenommen */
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
    if (up && !w.stickUp) {
      w.queued = now;
      w.queuedBtn = false;
    }
    w.stickUp = up;
    w.stickDown = sy > LOBBY.STICK_DROP && sy >= Math.abs(sx) * 0.7;
    return true;
  }

  /** SPRUNG-Knopf gedrückt (true) bzw. losgelassen (false). true = angenommen */
  jump(id: string, down: boolean, now: number): boolean {
    const w = this.walkers.get(id);
    if (!w || !w.online) return false;
    if (down) {
      if (!w.btn) {
        w.queued = now;
        w.queuedBtn = true;
      }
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

  /**
   * SCHLAG: Faustschlag in Blickrichtung (nicht beim Klettern, nicht beim Taumeln, höchstens alle `PUNCH_CD`). Trifft
   * jede Figur auf derselben Ebene, deren Körper vor der Faust in Reichweite ist und die gerade nicht geschützt ist.
   * true = geschlagen (auch ins Leere).
   */
  punch(id: string, now: number): boolean {
    const w = this.walkers.get(id);
    if (!w || !w.online || w.climb || now < w.punchReady || now < w.stunUntil) return false;
    w.punchReady = now + LOBBY.PUNCH_CD;
    w.punchUntil = now + LOBBY.PUNCH_MS;
    w.punches++;
    w.moved = true;
    for (const [oid, o] of this.walkers) {
      if (oid === id || !o.online || now < o.guardUntil || !layersMeet(w.z, o.z)) continue;
      const ahead = (o.x - w.x) * w.face;
      if (ahead < -2 || ahead > LOBBY.PUNCH_REACH) continue;
      const overlap = Math.min(w.y, o.y) - Math.max(w.y - LOBBY.FIG_H, o.y - LOBBY.FIG_H);
      if (overlap < LOBBY.PUNCH_VSPAN) continue;
      this.knock(o, w.face, now);
    }
    return true;
  }

  /** Getroffen: wegfliegen (auch von der Leiter), kurz taumeln, danach eine Weile geschützt */
  private knock(o: Walker, dir: 1 | -1, now: number) {
    if (o.climb) {
      o.climb = null;
      o.regrabUntil = now + LOBBY.REGRAB_MS;
    }
    o.kx = dir * LOBBY.PUNCH_KX;
    o.vx = 0;
    o.vy = Math.min(o.vy, -LOBBY.PUNCH_VY);
    if (o.ground) this.setGround(o, null, now);
    o.coyoteUntil = 0;
    o.queued = 0;
    o.jumping = false;
    o.cutDone = true;
    o.stunUntil = now + LOBBY.STUN_MS;
    o.guardUntil = now + LOBBY.GUARD_MS;
    o.face = dir === 1 ? -1 : 1;
    o.hits++;
  }

  /** Position (Tests, Bots im Prozess) */
  posOf(id: string): { x: number; y: number } | null {
    const w = this.walkers.get(id);
    return w ? { x: w.x, y: w.y } : null;
  }

  /** Ganzer Zustand einer Figur (Tests) */
  info(id: string): WalkerInfo | null {
    const w = this.walkers.get(id);
    return w
      ? {
          x: w.x,
          y: w.y,
          vx: w.vx,
          vy: w.vy,
          kx: w.kx,
          ground: w.ground,
          z: w.z,
          climb: w.climb?.id ?? null,
          pose: this.poseOf(w),
          jumps: w.jumps,
          punches: w.punches,
          hits: w.hits,
          running: w.runStart !== null,
        }
      : null;
  }

  /** Figur an eine Stelle setzen (nur Tests) */
  place(id: string, x: number, y: number, ground: Ground | null, z?: LobbyLayer) {
    const w = this.walkers.get(id);
    if (!w) return;
    w.x = x;
    w.y = y;
    w.vx = w.vy = w.kx = 0;
    w.ground = ground;
    w.z = z ?? (ground ? layerOf(ground) : w.z);
    w.climb = null;
    w.moved = true;
    w.runStart = ground === 'floor' ? null : w.runStart;
  }

  /** Rekord des Abends (ohne Bots) */
  record(now = Date.now()): LobbyRecord | null {
    if (this.best && eveningKey(this.best.t) !== eveningKey(now)) this.best = null;
    return this.best ? { id: this.best.id, name: this.best.name, ms: this.best.ms } : null;
  }

  /** Lobby verlassen (Spiel startet): Figuren weg – zurück in der Lobby stehen alle wieder unten am Turm. Rekord bleibt. */
  reset() {
    this.walkers.clear();
    this.simT = 0;
  }

  /** Höhe der Fläche, auf der man steht (null = nicht mehr darüber) */
  private surfaceY(g: Ground, x: number, t: number): number | null {
    if (g === 'floor') return LOBBY.FLOOR_Y;
    if (g === 'floss') {
      const rx = lobbyRaftX(t);
      return footOver(x, rx, rx + LOBBY_RAFT.w) ? LOBBY_RAFT.y : null;
    }
    const p = PLAT.get(g);
    return p && footOver(x, p.x0, p.x1) ? p.y : null;
  }

  private poseOf(w: Walker): LobbyPose {
    const t = this.simT;
    if (w.stunUntil > t) return POSE.Hurt;
    if (w.punchUntil > t) return POSE.Punch;
    if (w.climb) return POSE.Climb;
    if (!w.ground) return POSE.Air;
    if (w.cheerUntil > t) return POSE.Cheer;
    return Math.abs(w.vx) > 6 ? POSE.Walk : POSE.Stand;
  }

  /** Steht auf `g` → Ebene und Uhr nachführen (Boden = Runde vorbei) */
  private setGround(w: Walker, g: Ground | null, t: number) {
    const was = w.ground;
    w.ground = g;
    if (g) w.z = layerOf(g);
    if (g === was) return;
    // Vom Boden weg: Parkour-Uhr läuft
    if (was === 'floor' && g !== 'floor') w.runStart = t;
    if (g === 'floor') w.runStart = null;
  }

  /**
   * Ein Takt (`TICK_MS`): so viele feste Physik-Schritte, wie Zeit vergangen ist. true = sichtbar etwas geändert
   * (Position, Pose, Ebene, Sprung, Schlag) → Zustand senden; steht alles still, sendet der Raum nichts.
   */
  step(now: number): boolean {
    const list = [...this.walkers.entries()];
    const sig = (w: Walker) => `${r1(w.x)},${r1(w.y)},${w.face},${w.z},${w.jumps},${this.poseOf(w)},${w.punches},${w.hits}`;
    const before = new Map(list.map(([id, w]) => [id, sig(w)]));
    if (!this.simT || now - this.simT > 500) this.simT = now - LOBBY.TICK_MS;
    let goal = false;
    while (this.simT + LOBBY.STEP_MS <= now + 0.001) {
      this.simT += LOBBY.STEP_MS;
      goal = this.physics(list, this.simT) || goal;
    }
    let changed = goal;
    for (const [id, w] of list) if (before.get(id) !== sig(w)) changed = true;
    return changed;
  }

  /** Leiter, an der man jetzt zupacken kann (Stick hoch: davor/darunter in der Luft oder unten; Stick runter: oben drauf) */
  private ladderFor(w: Walker, up: boolean, t: number): LobbyLadder | null {
    if (t < w.regrabUntil) return null;
    for (const L of LOBBY_LADDERS) {
      if (Math.abs(w.x - L.x) > LOBBY.LADDER_DX) continue;
      if (up && layersMeet(w.z, L.z) && w.y > L.top + 0.5 && w.y <= L.bottom + 0.5) return L;
      // Oben stehen und hinunter: geht immer (das Teil oben ist der Ausstieg der Leiter)
      if (!up && w.ground && Math.abs(w.y - L.top) < 0.6) return L;
    }
    return null;
  }

  /** Teil (oder Boden), auf dem man an dieser Stelle in dieser Höhe stehen kann (Ausstieg einer Leiter) */
  private standAt(x: number, y: number): Ground | null {
    let best: LobbyPlat | null = null;
    for (const p of LOBBY_PLATS) if (Math.abs(p.y - y) < 0.6 && footOver(x, p.x0, p.x1) && (!best || Math.abs(x - (p.x0 + p.x1) / 2) < Math.abs(x - (best.x0 + best.x1) / 2))) best = p;
    if (best) return best.id;
    return Math.abs(y - LOBBY.FLOOR_Y) < 0.6 ? 'floor' : null;
  }

  /** Klettern: hoch/runter mit dem Stick, oben/unten aussteigen, SPRUNG = abspringen, Stick zur Seite = loslassen */
  private climbStep(w: Walker, L: LobbyLadder, t: number, dt: number) {
    const ok = w.online && t >= w.stunUntil;
    w.vx = w.kx = 0;
    w.x += clamp(L.x - w.x, -LOBBY.CLIMB_SNAP * dt, LOBBY.CLIMB_SNAP * dt);
    if (ok && w.queued && w.queuedBtn) {
      // Abspringen: zur Seite des Sticks (sonst in Blickrichtung ein Stück)
      w.climb = null;
      w.regrabUntil = t + LOBBY.REGRAB_MS;
      w.vy = -LOBBY.LADDER_JUMP_V;
      w.vx = (Math.abs(w.sx) > 0.2 ? Math.sign(w.sx) : 0) * LOBBY.RUN;
      if (w.vx) w.face = w.vx > 0 ? 1 : -1;
      w.jumping = true;
      w.jumpAt = t;
      w.cutDone = false;
      w.queued = 0;
      w.jumps++;
      return;
    }
    if (w.queued && !w.queuedBtn) w.queued = 0;
    if (ok && Math.abs(w.sx) > 0.7 && Math.abs(w.sy) < 0.35) {
      // Loslassen und zur Seite fallen
      w.climb = null;
      w.regrabUntil = t + LOBBY.REGRAB_MS;
      w.vx = Math.sign(w.sx) * LOBBY.RUN * 0.5;
      w.face = w.sx > 0 ? 1 : -1;
      w.vy = 0;
      return;
    }
    const dir = ok ? (w.sy < -0.35 ? -1 : w.sy > 0.35 ? 1 : 0) : 0;
    w.vy = dir * LOBBY.CLIMB_V;
    w.y += w.vy * dt;
    if (w.y <= L.top) {
      w.y = L.top;
      const g = this.standAt(w.x, L.top);
      if (g) {
        w.climb = null;
        w.vy = 0;
        this.setGround(w, g, t);
      }
    } else if (w.y >= L.bottom) {
      w.y = L.bottom;
      const g = this.standAt(w.x, L.bottom);
      w.climb = null;
      w.vy = 0;
      if (g) this.setGround(w, g, t);
    }
  }

  /** Ein fester Physik-Schritt für alle Figuren. true = jemand hat das Ziel erreicht */
  private physics(list: [string, Walker][], t: number): boolean {
    const dt = LOBBY.STEP_MS / 1000;
    const raftPrev = lobbyRaftX(t - LOBBY.STEP_MS);
    const raftNow = lobbyRaftX(t);
    let goal = false;
    // Kopf-Oberkanten vor der Bewegung (auf Köpfen landen)
    const heads = list.filter(([, o]) => o.online && !o.climb).map(([id, o]) => ({ id, x: o.x, top: o.y - LOBBY.FIG_H, z: o.z }));

    for (const [id, w] of list) {
      // Eingaben ohne Nachschub vergessen (Handy weggelegt, WLAN weg)
      if ((w.sx || w.sy) && t - w.stickAt > LOBBY.STICK_STALE_MS) {
        w.sx = w.sy = 0;
        w.stickUp = w.stickDown = false;
      }
      if (w.btn && t - w.btnAt > LOBBY.JUMP_STALE_MS) w.btn = false;
      if (w.queued && t - w.queued > LOBBY.BUFFER_MS) w.queued = 0;
      const ok = w.online && t >= w.stunUntil;

      // Floß: Mitfahrer fahren mit
      if (w.ground === 'floss') w.x += raftNow - raftPrev;

      // Leiter: zupacken (Stick hoch davor, Stick runter oben drauf) bzw. klettern
      if (!w.climb && ok && w.moved && (w.stickUp || w.stickDown)) {
        const L = this.ladderFor(w, w.stickUp, t);
        if (L) {
          w.climb = L;
          w.z = L.z === LAYER.Both ? w.z : L.z;
          if (w.ground) this.setGround(w, null, t);
          if (w.stickDown) w.y = L.top + 0.5;
          w.vy = 0;
          w.jumping = false;
          if (!w.queuedBtn) w.queued = 0;
        }
      }
      if (w.climb) {
        this.climbStep(w, w.climb, t, dt);
        if (w.climb) continue;
      }

      // Laufen: Stick bzw. (Startreihe) zurück an den eigenen Platz; beim Taumeln nichts
      let target = 0;
      if (ok && w.moved) {
        if (Math.abs(w.sx) > 0.2) target = Math.sign(w.sx) * LOBBY.RUN * Math.min(1, Math.abs(w.sx) * 1.25);
      } else if (ok && w.ground === 'floor') {
        const dx = w.home.x - w.x;
        if (Math.abs(dx) > 0.6) target = Math.sign(dx) * Math.min(LOBBY.RUN * LOBBY.STROLL, Math.abs(dx) / dt);
      }
      const acc = w.ground ? LOBBY.GROUND_ACC : LOBBY.AIR_ACC;
      if (w.vx < target) w.vx = Math.min(target, w.vx + acc * dt);
      else if (w.vx > target) w.vx = Math.max(target, w.vx - acc * dt);
      if (Math.abs(target) > 1) w.face = target > 0 ? 1 : -1;

      // Springen (Puffer + Coyote-Zeit; auf dem Schleim schleudert es); früh losgelassen → einmal bremsen
      const held = ok && (w.btn || w.stickUp);
      if (w.queued && ok && (w.ground || t < w.coyoteUntil)) {
        const slime = !!w.ground && PLAT.get(w.ground)?.mat === 'schleim';
        w.vy = -(slime ? LOBBY.SLIME_JUMP_V : LOBBY.JUMP_V);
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

      // Stick runter auf einem Brett: durchfallen
      if (ok && w.stickDown && w.ground && w.ground !== 'floor' && (w.ground === 'floss' || PLAT.get(w.ground)?.thin)) {
        w.dropId = w.ground;
        w.dropUntil = t + LOBBY.DROP_MS;
        this.setGround(w, null, t);
        w.vy = Math.max(w.vy, 20);
      }

      // Waagerecht: Wände und feste Teile der eigenen Ebene
      const prevX = w.x;
      w.x = clamp(w.x + (w.vx + w.kx) * dt, LOBBY.X_MIN, LOBBY.X_MAX);
      w.kx = Math.abs(w.kx) < 2 ? 0 : w.kx * Math.exp(-LOBBY.KICK_DECAY * dt);
      if (w.x === LOBBY.X_MIN || w.x === LOBBY.X_MAX) w.vx = w.kx = 0;
      for (const s of SOLIDS) {
        if (!layersMeet(w.z, s.z) || !inSolid(w.x, w.y, s)) continue;
        w.x = prevX <= (s.x0 + s.x1) / 2 ? s.x0 - LOBBY.HALF_W - EPS : s.x1 + LOBBY.HALF_W + EPS;
        w.vx = w.kx = 0;
      }

      // Noch auf der Fläche? Halbstufe voraus → hinauf; Kante → fallen (kurz noch springen)
      if (w.ground) {
        const up = w.moved && w.vx !== 0 ? this.stepUp(w, prevX) : null;
        if (up) {
          w.y = PLAT.get(up)!.y;
          this.setGround(w, up, t);
        } else {
          const sy = this.surfaceY(w.ground, w.x, t);
          if (sy === null) {
            this.setGround(w, null, t);
            w.coyoteUntil = t + LOBBY.COYOTE_MS;
          } else w.y = sy;
        }
      }

      // Senkrecht: Schwerkraft, Kopf anstoßen, landen (zuerst erreichte Fläche der eigenen Ebene), auf Köpfen federn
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
            if (layersMeet(w.z, s.z) && w.x + LOBBY.HALF_W > s.x0 && w.x - LOBBY.HALF_W < s.x1 && prevY - LOBBY.FIG_H >= bottom - EPS && w.y - LOBBY.FIG_H < bottom) {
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
          for (const p of LOBBY_PLATS) if (p.id !== dropping && layersMeet(w.z, p.z) && footOver(w.x, p.x0, p.x1)) cand(p.y, p.id);
          if (dropping !== 'floss' && layersMeet(w.z, LOBBY_RAFT.z) && footOver(w.x, raftNow, raftNow + LOBBY_RAFT.w)) cand(LOBBY_RAFT.y, 'floss');
          if (w.online) for (const h of heads) if (h.id !== id && layersMeet(w.z, h.z) && Math.abs(h.x - w.x) < LOBBY.HEAD_DX) cand(h.top, null, h.id);
          const hit = best as { y: number; g: Ground | null; head?: string } | null;
          if (hit?.head) {
            // Kopf-Hopser: hoch federn (mit gehaltenem Sprung höher), zählt wie ein Sprung – und ein Stück zur Seite
            const below = heads.find((h) => h.id === hit.head)!;
            let dir = Math.abs(w.x - below.x) > 0.5 ? Math.sign(w.x - below.x) : id < hit.head ? -1 : 1;
            // Auf dieser Seite Wand oder festes Teil im Weg (auf Höhe des Hopsers)? Dann zur anderen Seite
            const ax = w.x + dir * 14;
            const ay = hit.y - 25;
            if (ax < LOBBY.X_MIN || ax > LOBBY.X_MAX || SOLIDS.some((s) => layersMeet(w.z, s.z) && inSolid(ax, ay, s))) dir = -dir;
            w.y = hit.y;
            w.kx = dir * LOBBY.KICK_V;
            w.vy = -(held ? LOBBY.BOUNCE_HOLD_V : LOBBY.BOUNCE_V);
            w.jumping = held;
            w.jumpAt = t;
            w.cutDone = !held;
            w.jumps++;
          } else if (hit && hit.g && PLAT.get(hit.g)?.mat === 'schleim' && w.vy >= LOBBY.SLIME_MIN_VY) {
            // Schleim: schneller Fall federt zurück (jedes Mal etwas weniger; gehalten so hoch wie ein Schleim-Sprung)
            w.y = hit.y;
            w.z = layerOf(hit.g);
            w.vy = -(held ? LOBBY.SLIME_JUMP_V : Math.min(LOBBY.SLIME_BOUNCE_V, w.vy * 0.8));
            w.kx = 0;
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

      // Ziel: Pokal von oben berührt (nur mit laufender Runde, also seit dem Absprung am Boden; nicht von vorn – die
      // Spitze liegt hinten auf dem Turm, wer vorn hochspringt, springt vor dem Turm vorbei)
      const G = LOBBY_GOAL;
      if (w.runStart !== null && w.online && w.z !== LAYER.Front && Math.abs(w.x - G.x) < G.w / 2 + LOBBY.HALF_W && w.y <= G.y + 0.5 && w.y > G.y - G.h) {
        this.finish(id, w, t);
        goal = true;
      }
    }

    // Sanft auseinander: verbundene Figuren, die auf derselben Fläche stehen. Wer gerade läuft (auch zurück an den
    // Platz in der Startreihe), geht einfach vorbei.
    const maxPush = LOBBY.PUSH_V * dt;
    const walking = (w: Walker) => (w.moved && Math.abs(w.sx) > 0.2) || Math.abs(w.vx) > 5;
    const bodies = list.filter(([, w]) => w.online && w.ground && !walking(w) && t >= w.stunUntil);
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const [ida, a] = bodies[i];
        const [idb, b] = bodies[j];
        // (Startreihe und Gelaufene schieben sich nicht: wer auf einem fremden Startplatz steht, bleibt dort)
        if (a.ground !== b.ground || a.moved !== b.moved) continue;
        const dx = b.x - a.x;
        if (Math.abs(dx) >= LOBBY.PUSH_DX) continue;
        const dir = Math.abs(dx) > 0.01 ? Math.sign(dx) : ida < idb ? 1 : -1;
        const push = Math.min(maxPush, (LOBBY.PUSH_DX - Math.abs(dx)) / 2);
        a.x = clamp(a.x - dir * push, LOBBY.X_MIN, LOBBY.X_MAX);
        b.x = clamp(b.x + dir * push, LOBBY.X_MIN, LOBBY.X_MAX);
        for (const w of [a, b]) for (const s of SOLIDS) if (layersMeet(w.z, s.z) && inSolid(w.x, w.y, s)) w.x = w.x < (s.x0 + s.x1) / 2 ? s.x0 - LOBBY.HALF_W - EPS : s.x1 + LOBBY.HALF_W + EPS;
      }
    }
    return goal;
  }

  /**
   * Halbstufe voraus: ein Teil der eigenen Ebene, das in Laufrichtung gerade unter die Füße kommt und höchstens
   * `STEP_UP` höher liegt → man läuft hinauf (Bretter-Treppe). Nicht, wenn man schon darunter stand.
   */
  private stepUp(w: Walker, prevX: number): Ground | null {
    for (const p of LOBBY_PLATS) {
      const rise = w.y - p.y;
      if (rise <= 0.5 || rise > LOBBY.STEP_UP || !layersMeet(w.z, p.z) || p.solid) continue;
      if (footOver(w.x, p.x0, p.x1) && !footOver(prevX, p.x0, p.x1)) return p.id;
    }
    return null;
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

  // ---------------------------------------------------------------- Snapshot

  snapshot(walk: boolean): LobbyHallState {
    let figs: Record<string, LobbyFig> | null = null;
    if (walk) {
      figs = {};
      for (const [id, w] of this.walkers) figs[id] = [r1(w.x), r1(w.y), w.face, w.z, w.jumps, this.poseOf(w), w.punches, w.hits];
    }
    return {
      cabs: [...this.cabs],
      spot: this.spot,
      spotSeq: this.spotSeq,
      walk: figs ? { t: this.simT || Date.now(), figs, goal: this.goal, best: this.record(this.simT || Date.now()) } : null,
    };
  }
}
