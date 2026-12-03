import type { MiniKind } from './types';

/**
 * Lobby-Halle (Arcade-Auswahl am TV) als kleines Jump'n'Run in der Seitenansicht: Automaten an der Rückwand, davor
 * laufen und springen die Spieler-Figuren. Gemeinsame Geometrie und Physik-Werte für Server (`server/lobbyHall.ts`),
 * TV (`client/host/LobbyScene.ts`), Handy (Mini-Karte) und Bots.
 *
 * Welt 480 × 270, die Halle ist der Streifen über der Auswahl-Tafel (y < 140), rechts vom QR-Automaten (x > 122).
 * Der Boden ist eine Linie (`FLOOR_Y`, Füße); wer dort vor einem Automaten steht, stimmt für dessen Spiel. Der Parkour
 * liegt an den Rändern und oben, damit nichts die Automaten-Bildschirme verdeckt:
 *
 *   links  Lautsprecher (fest) → Neonregal → Pixelblock → Dach von Automat 1 → Neon-Schild
 *   rechts Aufzug (fährt hoch und runter) → Dach von Automat 6 → Neon-Schild
 *   oben   das Neon-Schild „LAN-ABFAHRT“ (fest, Kopf stößt von unten an) mit dem Pokal in der Mitte = Ziel
 *
 * Höhen in px über dem Boden: Lautsprecher 20, Regal 40, Block 60, Dächer 81, Schild 96. Ein kurzer Tipp auf SPRUNG
 * reicht für eine Stufe (≈ 24 px), ganz gehalten überspringt man eine (≈ 44 px) – das ist die Abkürzung für Geübte.
 */

/** Mitten (x) der sechs Automaten an der Rückwand (dicht nebeneinander, die Ränder bleiben frei für den Parkour) */
export const LOBBY_CABINET_X = [185, 231, 277, 323, 369, 415] as const;

export const LOBBY = {
  /** Lauf-Bereich (Füße der Figuren): rechts vom QR-Automaten bis an die rechte Wand */
  X_MIN: 130,
  X_MAX: 470,
  /** Boden (Füße) – das Namensschild darunter endet knapp über der Tafel */
  FLOOR_Y: 128,
  /** Dach der Automaten (Füße beim Draufstehen) und Unterkante der Automaten am TV */
  ROOF_Y: 47,
  CAB_BOTTOM: 106,
  /** Füße waagerecht so nah an der Automaten-Mitte (und auf dem Boden) = „steht vor dem Automaten“ */
  ZONE_DX: 16,
  /** Figuren am TV (16 × 27 Pixel) und ihre Hitbox: Höhe, halbe Breite (Wände/feste Teile), Füße dürfen so weit über eine Kante ragen */
  SCALE: 1,
  FIG_H: 27,
  HALF_W: 5,
  FOOT: 3,
  /** Decke: der Kopf bleibt im Bild (oberer Rand der Welt) */
  CEIL_Y: 0,
  /** Landen verzeiht so viel: wer die Oberkante gerade knapp verpasst hat, wird noch hochgesetzt */
  LAND_TOL: 2,
  /** Laufen (px/s, Beschleunigung am Boden / in der Luft) */
  RUN: 80,
  GROUND_ACC: 900,
  AIR_ACC: 650,
  /** Springen: Schwerkraft, Absprung, früh losgelassen → so viel Tempo bleibt (mindestens `MIN_HOLD_MS` zählt als gehalten) */
  GRAVITY: 800,
  JUMP_V: 265,
  JUMP_CUT: 0.45,
  CUT_MIN_V: 100,
  MIN_HOLD_MS: 80,
  MAX_FALL: 330,
  /** Großzügig: kurz nach der Kante noch springen, Druck kurz vor der Landung gilt bei der Landung */
  COYOTE_MS: 110,
  BUFFER_MS: 150,
  /** Auf einen Kopf gefallen: federt hoch (mit gehaltenem SPRUNG höher) */
  BOUNCE_V: 210,
  BOUNCE_HOLD_V: 285,
  /** Kopf-Treffer waagerecht (Abstand der Mitten); dabei ein Schubs zur Seite (px/s, klingt mit 1/s ab → ≈ 15 px) */
  HEAD_DX: 9,
  KICK_V: 70,
  KICK_DECAY: 4,
  /** Stick: so weit nach oben = springen, nach unten = durch dünne Plattformen fallen */
  STICK_JUMP: 0.6,
  STICK_DROP: 0.6,
  /** Durchfallen: so lange ignoriert man die Plattform, auf der man stand */
  DROP_MS: 260,
  /** Physik-Schritt (fest, ms) – der Raum-Takt rechnet so viele Schritte, wie Zeit vergangen ist */
  STEP_MS: 1000 / 120,
  /** Server-Takt (nur in der Lobby, gesendet nur, wenn sich etwas bewegt) */
  TICK_MS: 50,
  /** So lange muss man vor einem Automaten stehen, bis es zählt (Vorbeilaufen ist keine Stimme) */
  DWELL_MS: 500,
  /** Hüpfer auf der Stelle (Absprung und Landung vor demselben Automaten) nimmt die Stimme nicht weg – höchstens so lange in der Luft */
  AIR_KEEP_MS: 1200,
  /** Stick ohne Nachschub so lange → losgelassen (Handy weggelegt, WLAN weg) */
  STICK_STALE_MS: 700,
  /** Sprung-Knopf ohne Nachschub so lange gehalten → losgelassen */
  JUMP_STALE_MS: 3000,
  /** Sanftes Auseinanderschieben auf derselben Fläche (Abstand der Mitten, höchstens px/s) */
  PUSH_DX: 11,
  PUSH_V: 60,
  /** Startreihe: zurück an den Platz schlendern (Anteil vom Tempo) */
  STROLL: 0.6,
  /** Jubel-Pose nach dem Ziel */
  CHEER_MS: 1600,
  /** Rampenlicht wandert alle paar Sekunden weiter (freier Automat blättert dabei zum nächsten Spiel) */
  SPOT_MS: 3200,
  /** Automat umschalten (🪙): höchstens so oft pro Spieler */
  SWITCH_MS: 350,
} as const;

/**
 * Plattformen des Parkours. `y` = Oberkante (Füße beim Draufstehen). Fest (`solid`): man stößt seitlich und von unten
 * an (Lautsprecher, Schild). Alle anderen sind dünn: von unten durchspringen, von oben landen, Stick runter = durchfallen.
 */
export interface LobbyPlat {
  id: 'box' | 'shelf' | 'block' | 'roof0' | 'roof5' | 'sign';
  x0: number;
  x1: number;
  y: number;
  /** Höhe (nur feste Teile und fürs Zeichnen) */
  h: number;
  solid?: boolean;
}

export const LOBBY_PLATS: readonly LobbyPlat[] = [
  // Links: Lautsprecher am Boden, Neonregal an der Wand, schwebender Pixelblock, Dach von Automat 1
  { id: 'box', x0: 128, x1: 152, y: 108, h: 20, solid: true },
  { id: 'shelf', x0: 140, x1: 160, y: 88, h: 4 },
  { id: 'block', x0: 128, x1: 150, y: 68, h: 8 },
  { id: 'roof0', x0: 166, x1: 204, y: 47, h: 4 },
  // Oben: Neon-Schild über den Automaten 2–5 (Ziel), rechts das Dach von Automat 6
  { id: 'sign', x0: 205, x1: 395, y: 32, h: 24, solid: true },
  { id: 'roof5', x0: 396, x1: 434, y: 47, h: 4 },
];

/** Neon-Schild „LAN-ABFAHRT“ (fest) – der Pokal steht in der Mitte obendrauf */
export const LOBBY_SIGN = LOBBY_PLATS.find((p) => p.id === 'sign')!;

/** Ziel: Pokal auf dem Schild (Rechteck, das die Figur berühren muss) */
export const LOBBY_GOAL = { x: 300, y: 32, w: 12, h: 14 } as const;

/**
 * Aufzug rechts an der Wand: dünne Plattform, fährt zwischen Boden und Dach-Höhe (Automat 6) hin und her und hält
 * oben und unten kurz. Seine Höhe hängt nur von der Serverzeit ab – der TV rechnet sie selbst aus (kein Netz-Verkehr).
 */
export const LOBBY_LIFT = { x0: 438, x1: 468, top: LOBBY.ROOF_Y, bottom: LOBBY.FLOOR_Y, travelMs: 2600, pauseMs: 1200 } as const;

/** Höhe (Oberkante) des Aufzugs zur Serverzeit `t` (ms) */
export function lobbyLiftY(t: number): number {
  const L = LOBBY_LIFT;
  const period = 2 * (L.travelMs + L.pauseMs);
  const p = ((t % period) + period) % period;
  const ease = (f: number) => (1 - Math.cos(Math.PI * f)) / 2;
  if (p < L.pauseMs) return L.bottom;
  if (p < L.pauseMs + L.travelMs) return L.bottom + (L.top - L.bottom) * ease((p - L.pauseMs) / L.travelMs);
  if (p < 2 * L.pauseMs + L.travelMs) return L.top;
  return L.top + (L.bottom - L.top) * ease((p - 2 * L.pauseMs - L.travelMs) / L.travelMs);
}

/** Pose einer Figur im Snapshot: steht, läuft, in der Luft, jubelt (nach dem Ziel) */
export const POSE = { Stand: 0, Walk: 1, Air: 2, Cheer: 3 } as const;
export type LobbyPose = (typeof POSE)[keyof typeof POSE];

/**
 * Eine Figur im Snapshot (kompakt): x, y (Füße, 1 Nachkommastelle), Blickrichtung, Automat, vor dem sie steht
 * (−1 = keiner; erst nach `DWELL_MS`), Sprung-Zähler (steigt bei jedem Absprung und Kopf-Hopser), Pose.
 */
export type LobbyFig = [x: number, y: number, face: 1 | -1, at: number, jumps: number, pose: LobbyPose];

/** Letztes Ziel-Ereignis (bleibt im Stand, `n` zählt hoch – so geht es auch bei ausgelassenen Ständen nicht verloren) */
export interface LobbyGoalEvent {
  n: number;
  id: string;
  name: string;
  /** Zeit vom Absprung am Boden bis zum Pokal (ms) */
  ms: number;
  /** Neuer Rekord des Abends */
  rec: boolean;
  /** Serverzeit des Ereignisses */
  t: number;
}

/** Rekord des Abends (Bots zählen nicht) */
export interface LobbyRecord {
  id: string;
  name: string;
  ms: number;
}

export interface LobbyWalkState {
  /** Serverzeit des Standes (TV glättet über `SnapBuffer`) */
  t: number;
  /** Spieler-ID → Figur (nur Spieler, die gerade in der Halle stehen; Offline-Spieler bleiben grau stehen) */
  figs: Record<string, LobbyFig>;
  goal: LobbyGoalEvent | null;
  best: LobbyRecord | null;
}

/** Lobby-Halle im `state` (nur Phase `lobby`) */
export interface LobbyHallState {
  /** Spiel auf jedem Automaten (Index wie `LOBBY_CABINET_X`) */
  cabs: MiniKind[];
  /** Automat im Rampenlicht (Schild mit dem Titel) */
  spot: number;
  /** Zählt bei jedem Rampenlicht-Wechsel hoch → TV blendet das Schild neu ein */
  spotSeq: number;
  /** Laufen aktiv (Arcade-Auswahl am TV: Arcade-Modus ohne Leaderboard) – sonst null */
  walk: LobbyWalkState | null;
}

/** Automat, vor dem diese Fußposition auf dem Boden steht (−1 = keiner) */
export function lobbyZone(x: number): number {
  for (let i = 0; i < LOBBY_CABINET_X.length; i++) if (Math.abs(x - LOBBY_CABINET_X[i]) <= LOBBY.ZONE_DX) return i;
  return -1;
}

/** Startreihe auf dem Boden: zwischen Lautsprecher und Aufzug (dort steht niemand im Weg) */
const SLOT_MIN = 172;
const SLOT_MAX = 432;

/** Startreihe für `n` Spieler (Reihenfolge = Spielerliste): gleichmäßig verteilt auf dem Boden */
export function lobbySlots(n: number): { x: number; y: number }[] {
  const span = SLOT_MAX - SLOT_MIN;
  const step = Math.min(54, span / Math.max(1, n - 1));
  const x0 = (SLOT_MIN + SLOT_MAX) / 2 - (step * (n - 1)) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(x0 + i * step), y: LOBBY.FLOOR_Y }));
}

/** Zeit fürs Schild: „12,4 s“ (Zehntel, deutsches Komma) */
export function lobbyTime(ms: number): string {
  return `${(Math.floor(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

/**
 * Wege zum Pokal als Eingabeplan (für Bots und Tests): je Schritt erst zur Absprung-Stelle `x` laufen (auf der Fläche
 * `on`), dann springen – `hold` ms gehalten, dabei Stick `dir` – und auf der Fläche `to` landen. `walk` = nur hinlaufen.
 * `standard`: Stufe für Stufe mit kurzen Sprüngen · `kurz`: ganz gehaltene Sprünge überspringen Stufen (Abkürzung) ·
 * `aufzug`: mit dem Aufzug rechts hoch.
 */
export interface LobbyRouteStep {
  on: LobbyPlat['id'] | 'floor' | 'lift';
  x: number;
  hold?: number;
  dir?: -1 | 0 | 1;
  to?: LobbyPlat['id'] | 'lift';
  /** Aufzug: erst springen/losgehen, wenn er unten bzw. oben steht */
  wait?: 'liftDown' | 'liftUp';
}

export const LOBBY_ROUTES: Record<'standard' | 'kurz' | 'aufzug', LobbyRouteStep[]> = {
  standard: [
    { on: 'floor', x: 160, hold: 90, dir: -1, to: 'box' },
    { on: 'box', x: 146, hold: 90, dir: 0, to: 'shelf' },
    { on: 'shelf', x: 145, hold: 90, dir: 0, to: 'block' },
    { on: 'block', x: 146, hold: 160, dir: 1, to: 'roof0' },
    { on: 'roof0', x: 196, hold: 120, dir: 1, to: 'sign' },
    { on: 'sign', x: LOBBY_GOAL.x },
  ],
  kurz: [
    { on: 'floor', x: 160, hold: 320, dir: 0, to: 'shelf' },
    { on: 'shelf', x: 158, hold: 320, dir: 1, to: 'roof0' },
    { on: 'roof0', x: 196, hold: 120, dir: 1, to: 'sign' },
    { on: 'sign', x: LOBBY_GOAL.x },
  ],
  aufzug: [
    { on: 'floor', x: 454, wait: 'liftDown' },
    { on: 'lift', x: 454, wait: 'liftUp' },
    { on: 'lift', x: 410 },
    { on: 'roof5', x: 404, hold: 120, dir: -1, to: 'sign' },
    { on: 'sign', x: LOBBY_GOAL.x },
  ],
};

/** Fläche unter den Füßen (x, y) – für den Eingabeplan (`floor`, Plattform, `lift` oder null = keine) */
export function lobbySurfaceAt(x: number, y: number, t: number): LobbyRouteStep['on'] | null {
  const onLift = x >= LOBBY_LIFT.x0 - LOBBY.FOOT && x <= LOBBY_LIFT.x1 + LOBBY.FOOT;
  if (onLift && Math.abs(lobbyLiftY(t) - y) < 1.5) return 'lift';
  if (Math.abs(y - LOBBY.FLOOR_Y) < 0.6) return 'floor';
  for (const p of LOBBY_PLATS) if (Math.abs(p.y - y) < 0.6 && x >= p.x0 - LOBBY.FOOT && x <= p.x1 + LOBBY.FOOT) return p.id;
  // Aufzug fährt gerade (Stand ist ein paar ms älter als die Uhr)
  if (onLift && y < LOBBY.FLOOR_Y && y >= LOBBY_LIFT.top - 0.6) return 'lift';
  return null;
}

/** Fortschritt auf einem Weg (`lobbyDrive`) */
export interface LobbyDriver {
  route: readonly LobbyRouteStep[];
  i: number;
  phase: 'walk' | 'jump' | 'air';
  jumpT: number;
  /** Ziel erreicht (letzter Schritt) bzw. heruntergefallen / falsch gelandet */
  done: boolean;
  failed: boolean;
}

export const lobbyDriver = (route: readonly LobbyRouteStep[]): LobbyDriver => ({ route, i: 0, phase: 'walk', jumpT: 0, done: false, failed: false });

/**
 * Ein Schritt des Eingabeplans: aus der eigenen Figur (Füße, in der Luft?) und der Serverzeit die Eingabe – Stick
 * waagerecht und ob SPRUNG gerade gehalten wird. Bots rufen das mit jedem Stand auf, Tests mit jedem Takt.
 */
export function lobbyDrive(d: LobbyDriver, me: { x: number; y: number; air: boolean }, t: number): { sx: number; jump: boolean } {
  const s = d.route[d.i];
  if (!s || d.done || d.failed) return { sx: 0, jump: false };
  const on = me.air ? null : lobbySurfaceAt(me.x, me.y, t);
  if (d.phase === 'jump') {
    if (t - d.jumpT < (s.hold ?? 0)) return { sx: s.dir ?? 0, jump: true };
    d.phase = 'air';
  }
  if (d.phase === 'air') {
    if (me.air || t - d.jumpT < 60) return { sx: s.dir ?? 0, jump: false };
    if (on !== s.to) {
      d.failed = true;
      return { sx: 0, jump: false };
    }
    d.i++;
    d.phase = 'walk';
    return lobbyDrive(d, me, t);
  }
  // Laufen zur Absprung-Stelle – auf der richtigen Fläche, sonst ist man heruntergefallen
  // (Aufzug unten zählt als Boden, Aufzug oben als Dach daneben)
  if (!me.air && on !== s.on && !(s.on === 'floor' && on === 'lift') && !(s.on === 'lift' && on === 'roof5')) {
    d.failed = true;
    return { sx: 0, jump: false };
  }
  const dx = s.x - me.x;
  if (Math.abs(dx) > 1.2 && s.wait !== 'liftUp') return { sx: Math.sign(dx) * Math.max(0.3, Math.min(1, Math.abs(dx) / 10)), jump: false };
  if (s.wait === 'liftDown') {
    if (on === 'lift' && me.y < LOBBY.FLOOR_Y - 2) d.i++;
    return { sx: 0, jump: false };
  }
  if (s.wait === 'liftUp') {
    if (on === 'lift' && me.y <= LOBBY_LIFT.top + 0.6) d.i++;
    return { sx: 0, jump: false };
  }
  if (!s.to) {
    d.i++;
    if (d.i >= d.route.length) d.done = true;
    return { sx: 0, jump: false };
  }
  if (me.air) return { sx: 0, jump: false };
  d.phase = 'jump';
  d.jumpT = t;
  return { sx: s.dir ?? 0, jump: true };
}
