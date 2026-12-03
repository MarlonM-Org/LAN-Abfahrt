import type { MiniKind } from './types';

/**
 * Lobby (Arcade-Modus am TV): ein Block-Turm in 2,5D, um den sich ein Weg spiralförmig nach oben windet – feste Kamera,
 * ganzer Bildschirm (480 × 270). Gemeinsame Geometrie und Physik-Werte für Server (`server/lobbyHall.ts`), TV
 * (`client/host/LobbyScene.ts`), Handy (Mini-Karte) und Bots.
 *
 * Die Physik ist zweidimensional (x, y = Füße), jedes Teil liegt aber auf einer **Ebene**: vorn (vor dem Turm), hinten
 * (hinter dem Turm) oder beides (Boden, Ecken, Leitern). Man landet nur auf Teilen der eigenen Ebene bzw. auf
 * „beides“ – wer hinten läuft, fällt durch die Bretter vorn hindurch und umgekehrt; Schläge und Kopf-Hopser gibt es nur
 * auf derselben Ebene. Die Ebene einer Figur ist die des letzten Teils, auf dem sie stand (bzw. der Leiter).
 *
 * Der Weg (eine Runde und ein halber Umlauf um den Turm):
 *
 *   Boden → Treppe vorn nach rechts (Halbstufen, Lücke, Mauer zum Drüberhüpfen) → Ecke rechts: **Leiter** →
 *   hinten zurück nach links (verdeckt vom Turm, dann **Trittsteine**) → Ecke links: **Ranke** →
 *   vorn nach rechts über die **Floß-Lücke** → **Schleimblock** → Turmspitze mit dem Pokal.
 *
 * Die Spitze gehört zur hinteren Ebene (oben auf dem Turm): wer vorn läuft, kommt nicht hinauf – nur der Schleimblock
 * an der Ecke schleudert hoch genug. Abkürzung für Geübte: der Schleimblock unten rechts schleudert (SPRUNG gehalten)
 * direkt auf die erste Ecke (statt Treppe und Leiter), die Ranke lässt sich mit einem ganz gehaltenen Sprung auslassen.
 */

/** Ebene eines Teils bzw. einer Figur: vorn, hinten, beides */
export const LAYER = { Front: 0, Back: 1, Both: 2 } as const;
export type LobbyLayer = (typeof LAYER)[keyof typeof LAYER];

/** Treffen sich zwei Ebenen? (beides trifft alles) */
export const layersMeet = (a: LobbyLayer, b: LobbyLayer) => a === LAYER.Both || b === LAYER.Both || a === b;

export const LOBBY = {
  /** Lauf-Bereich (Füße der Figuren) – links bleibt Platz für den Knopf „♪ Musik“ des TV */
  X_MIN: 44,
  X_MAX: 472,
  /** Boden (Füße) – darunter liegt noch eine Reihe Grasblöcke für die Namensschilder */
  FLOOR_Y: 256,
  /** Figuren am TV (16 × 27 Pixel) und ihre Hitbox: Höhe, halbe Breite (feste Teile), Füße dürfen so weit über eine Kante ragen */
  SCALE: 1,
  FIG_H: 27,
  HALF_W: 5,
  FOOT: 3,
  /** Decke: der Kopf bleibt im Bild (oberer Rand der Welt) */
  CEIL_Y: 0,
  /** Landen verzeiht so viel: wer die Oberkante gerade knapp verpasst hat, wird noch hochgesetzt */
  LAND_TOL: 2,
  /** Halbstufen (Bretter) bis so hoch läuft man einfach hinauf */
  STEP_UP: 9,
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
  /** Stick: so weit nach oben = springen bzw. klettern, nach unten = durch Bretter fallen bzw. hinunterklettern */
  STICK_JUMP: 0.6,
  STICK_DROP: 0.6,
  /** Durchfallen: so lange ignoriert man die Plattform, auf der man stand */
  DROP_MS: 260,
  /** Leiter/Ranke: so nah (Mitte) muss man dran sein, Klettertempo, Absprung, danach so lange nicht wieder festhalten */
  LADDER_DX: 7,
  CLIMB_V: 58,
  CLIMB_SNAP: 140,
  LADDER_JUMP_V: 235,
  REGRAB_MS: 350,
  /** Schleimblock: SPRUNG darauf schleudert hoch (gehalten ≈ 95 px), wer schnell darauf fällt, federt zurück */
  SLIME_JUMP_V: 390,
  SLIME_BOUNCE_V: 300,
  SLIME_MIN_VY: 150,
  /** SCHLAG: Pose, Abklingzeit, Reichweite vor dem Körper, Körper müssen sich so weit senkrecht überlappen */
  PUNCH_MS: 220,
  PUNCH_CD: 500,
  PUNCH_REACH: 15,
  PUNCH_VSPAN: 8,
  /** Getroffen: Rückstoß (klingt ab wie der Kopf-Schubs), kleiner Hopser, kurz taumeln, danach geschützt */
  PUNCH_KX: 175,
  PUNCH_VY: 140,
  STUN_MS: 380,
  GUARD_MS: 1100,
  /** Physik-Schritt (fest, ms) – der Raum-Takt rechnet so viele Schritte, wie Zeit vergangen ist */
  STEP_MS: 1000 / 120,
  /** Server-Takt (nur in der Lobby, gesendet nur, wenn sich etwas bewegt) */
  TICK_MS: 50,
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
  /** Rampenlicht der Automaten (klassische Halle) wandert alle paar Sekunden weiter */
  SPOT_MS: 3200,
} as const;

/** Der Turm (nur Kulisse – man läuft davor und dahinter): Vorderseite, Oberkante, Tiefe der schrägen Seiten (2,5D) */
export const LOBBY_TOWER = { x0: 192, x1: 288, top: 50, depth: 20 } as const;

export type LobbyMat = 'gras' | 'stein' | 'brett' | 'schleim' | 'turm';

/**
 * Teil des Turm-Wegs. `y` = Oberkante (Füße beim Draufstehen), `x0`–`x1` = begehbar. Fest (`solid`): man stößt
 * seitlich und von unten an (Mauer, Turmspitze, Zinne). Alle anderen lassen sich von unten durchspringen, `thin` (Bretter)
 * auch mit Stick runter durchfallen.
 */
export interface LobbyPlat {
  id: string;
  x0: number;
  x1: number;
  y: number;
  /** Dicke (Zeichnen; bei festen Teilen auch Kollision) */
  h: number;
  z: LobbyLayer;
  mat: LobbyMat;
  solid?: boolean;
  thin?: boolean;
  /** Bis zum Boden gemauert (nur Zeichnen) */
  pillar?: boolean;
}

const F = LAYER.Front;
const B = LAYER.Back;
const BOTH = LAYER.Both;

export const LOBBY_PLATS: readonly LobbyPlat[] = [
  // Vorn, Gang 1: Treppe aus Halbstufen (läuft man hoch), Lücke, breite Stufe mit Mauer zum Drüberhüpfen
  { id: 'stufe1', x0: 120, x1: 144, y: 248, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'stufe2', x0: 144, x1: 168, y: 240, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'stufe3', x0: 168, x1: 192, y: 232, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'stufe4', x0: 192, x1: 216, y: 224, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'stufe5', x0: 216, x1: 240, y: 216, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'stufe6', x0: 264, x1: 328, y: 208, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'mauer', x0: 288, x1: 304, y: 192, h: 16, z: F, mat: 'stein', solid: true },
  // Ecke rechts unten: Steinblock, Leiter hinauf zur Holzecke
  { id: 'ecke1', x0: 328, x1: 360, y: 200, h: 16, z: BOTH, mat: 'stein' },
  { id: 'ecke1o', x0: 320, x1: 376, y: 152, h: 6, z: BOTH, mat: 'brett', thin: true },
  // Hinten, Gang 2 (verdeckt): Halbstufen nach links, dann sichtbar zwei Trittsteine
  { id: 'hinten1', x0: 264, x1: 320, y: 152, h: 6, z: B, mat: 'brett', thin: true },
  { id: 'hinten2', x0: 216, x1: 264, y: 144, h: 6, z: B, mat: 'brett', thin: true },
  { id: 'hinten3', x0: 164, x1: 216, y: 136, h: 6, z: B, mat: 'brett', thin: true },
  { id: 'tritt1', x0: 132, x1: 148, y: 128, h: 12, z: B, mat: 'stein' },
  { id: 'tritt2', x0: 104, x1: 120, y: 120, h: 12, z: B, mat: 'stein' },
  // Ecke links: Steinblock mit Ranke, oben ein Brett
  { id: 'ecke2', x0: 72, x1: 104, y: 120, h: 16, z: BOTH, mat: 'stein' },
  { id: 'ecke2o', x0: 72, x1: 120, y: 80, h: 6, z: BOTH, mat: 'brett', thin: true },
  // Vorn, Gang 3: Bretter vor dem oberen Turm, dazwischen fährt das Floß
  { id: 'gang3a', x0: 120, x1: 192, y: 80, h: 6, z: F, mat: 'brett', thin: true },
  { id: 'gang3b', x0: 272, x1: 296, y: 80, h: 6, z: F, mat: 'brett', thin: true },
  // Ecke rechts oben: Schleimblock (SPRUNG schleudert auf die Spitze)
  { id: 'schleim2', x0: 296, x1: 312, y: 80, h: 16, z: BOTH, mat: 'schleim' },
  // Turmspitze: liegt hinten (oben auf dem Turm) – von vorn kommt man nicht hinauf, nur mit Schwung vom Schleim
  { id: 'spitze', x0: 194, x1: 298, y: 40, h: 12, z: B, mat: 'turm' },
  // Unten rechts: Schleimblock auf dem Boden (Abkürzung zur Holzecke)
  { id: 'schleim1', x0: 400, x1: 416, y: 240, h: 16, z: BOTH, mat: 'schleim' },
];

export const lobbyPlat = (id: string) => LOBBY_PLATS.find((p) => p.id === id);

/** Leiter bzw. Ranke: senkrecht bei `x`, von `bottom` (Füße unten) bis `top` (Füße oben, dort steht ein Teil) */
export interface LobbyLadder {
  id: string;
  x: number;
  top: number;
  bottom: number;
  z: LobbyLayer;
  kind: 'leiter' | 'ranke';
}

export const LOBBY_LADDERS: readonly LobbyLadder[] = [
  { id: 'leiter', x: 348, top: 152, bottom: 200, z: BOTH, kind: 'leiter' },
  { id: 'ranke', x: 88, top: 80, bottom: 120, z: BOTH, kind: 'ranke' },
];

/**
 * Floß über der Lücke vor dem oberen Turm (dünn, vorn): linke Kante fährt zwischen `x0` und `x1` hin und her und hält
 * an beiden Enden kurz (dort schließt es an die Bretter an). Die Lage hängt nur von der Serverzeit ab – TV und Handy
 * rechnen sie selbst aus (kein Netz-Verkehr).
 */
export const LOBBY_RAFT = { x0: 192, x1: 240, w: 32, y: 80, h: 6, z: F, travelMs: 2200, pauseMs: 1100 } as const;

/** Linke Kante des Floßes zur Serverzeit `t` (ms) */
export function lobbyRaftX(t: number): number {
  const R = LOBBY_RAFT;
  const period = 2 * (R.travelMs + R.pauseMs);
  const p = ((t % period) + period) % period;
  const ease = (f: number) => (1 - Math.cos(Math.PI * f)) / 2;
  if (p < R.pauseMs) return R.x0;
  if (p < R.pauseMs + R.travelMs) return R.x0 + (R.x1 - R.x0) * ease((p - R.pauseMs) / R.travelMs);
  if (p < 2 * R.pauseMs + R.travelMs) return R.x1;
  return R.x1 + (R.x0 - R.x1) * ease((p - 2 * R.pauseMs - R.travelMs) / R.travelMs);
}

/** Ziel: Pokal mitten auf der Turmspitze (Rechteck, das die Figur von oben berühren muss – nicht von vorn) */
export const LOBBY_GOAL = { x: 246, y: 40, w: 12, h: 14 } as const;

/**
 * Bereiche des TV-Bildes, die frei bleiben (kein Teil, keine stehende Figur): QR-Code mit Adresse oben rechts,
 * Rekord-Schild oben links (unter dem Knopf „☰ Steuerung“ der Laptop-Steuerung).
 */
export const LOBBY_UI = {
  qr: { x: 398, y: 3, w: 79, h: 79 },
  addr: { x: 364, y: 84, w: 113, h: 22 },
  record: { x: 4, y: 17, w: 120, h: 14 },
} as const;

/** Pose einer Figur im Snapshot */
export const POSE = { Stand: 0, Walk: 1, Air: 2, Cheer: 3, Climb: 4, Punch: 5, Hurt: 6 } as const;
export type LobbyPose = (typeof POSE)[keyof typeof POSE];

/**
 * Eine Figur im Snapshot (kompakt): x, y (Füße, 1 Nachkommastelle), Blickrichtung, Ebene (vorn/hinten/beides),
 * Sprung-Zähler (Absprung, Kopf-Hopser, Schleim), Pose, Schlag-Zähler (geschlagen), Treffer-Zähler (getroffen worden).
 * Die Zähler steigen nur – so gehen Ereignisse auch bei ausgelassenen Ständen nicht verloren (Flusskontrolle).
 */
export type LobbyFig = [x: number, y: number, face: 1 | -1, z: LobbyLayer, jumps: number, pose: LobbyPose, punches: number, hits: number];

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
  /** Spieler-ID → Figur (nur Spieler, die gerade in der Lobby stehen; Offline-Spieler bleiben grau stehen) */
  figs: Record<string, LobbyFig>;
  goal: LobbyGoalEvent | null;
  best: LobbyRecord | null;
}

/** Lobby im `state` (nur Phase `lobby`) */
export interface LobbyHallState {
  /** Spiel auf jedem Automaten der klassischen Halle (Party, Turnier, Leaderboard …) */
  cabs: MiniKind[];
  /** Automat im Rampenlicht (Schild mit dem Titel) */
  spot: number;
  /** Zählt bei jedem Rampenlicht-Wechsel hoch → TV blendet das Schild neu ein */
  spotSeq: number;
  /** Laufen aktiv (Arcade-Modus ohne Leaderboard: der Turm) – sonst null */
  walk: LobbyWalkState | null;
}

/** Wo am Boden die Startreihe steht: unten am Turm, nicht unter der Treppe, nicht auf dem Schleimblock */
const SLOT_SPANS: readonly [number, number][] = [
  [204, 392],
  [426, 460],
  [56, 100],
];

/**
 * Startreihe für `n` Spieler (Reihenfolge = Spielerliste): unten am Turm von der Mitte aus verteilt – erst vor dem
 * Turm, bei vielen Spielern auch rechts vom Schleimblock und links vor der Treppe.
 */
export function lobbySlots(n: number): { x: number; y: number }[] {
  const all: number[] = [];
  const room = SLOT_SPANS.reduce((s, [a, b]) => s + (b - a), 0);
  const step = Math.min(34, room / Math.max(1, n));
  for (const [a, b] of SLOT_SPANS) for (let x = a + step / 2; x <= b + 0.01; x += step) all.push(Math.round(x));
  // Von der Turm-Mitte aus auffüllen, dann von links nach rechts sortieren (Reihenfolge der Spielerliste bleibt)
  const mid = (LOBBY_TOWER.x0 + LOBBY_TOWER.x1) / 2 + 40;
  const pick = all.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)).slice(0, n);
  while (pick.length < n) pick.push(Math.round(mid));
  return pick.sort((a, b) => a - b).map((x) => ({ x, y: LOBBY.FLOOR_Y }));
}

/** Zeit fürs Schild: „12,4 s“ (Zehntel, deutsches Komma) */
export function lobbyTime(ms: number): string {
  return `${(Math.floor(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
}

/** Fläche unter den Füßen (x, y, Ebene z) – `floor`, Teil-ID, `floss` oder null (in der Luft bzw. nichts) */
export function lobbySurfaceAt(x: number, y: number, t: number, z: LobbyLayer = LAYER.Both): string | null {
  const over = (x0: number, x1: number) => x >= x0 - LOBBY.FOOT && x <= x1 + LOBBY.FOOT;
  const rx = lobbyRaftX(t);
  if (layersMeet(z, LOBBY_RAFT.z) && Math.abs(y - LOBBY_RAFT.y) < 0.6 && over(rx, rx + LOBBY_RAFT.w)) return 'floss';
  let best: string | null = null;
  for (const p of LOBBY_PLATS) {
    if (Math.abs(p.y - y) >= 0.6 || !over(p.x0, p.x1) || !layersMeet(z, p.z)) continue;
    // Zwei Teile stoßen aneinander: das der eigenen Ebene, sonst das, über dem die Füße wirklich stehen
    if (!best || p.z === z || (x >= p.x0 && x <= p.x1)) best = p.id;
  }
  if (best) return best;
  if (Math.abs(y - LOBBY.FLOOR_Y) < 0.6) return 'floor';
  return null;
}

/**
 * Wege zum Pokal als Eingabeplan (für Bots und Tests). Je Schritt erst auf der Fläche `on` zur Stelle `x` laufen
 * (unterwegs läuft man Halbstufen hinauf), dann eins von:
 * - springen: `hold` ms gehalten, Stick `dir`, Landung auf `to`;
 * - `climb`: Stick hoch, bis man oben auf `to` steht;
 * - `board`: warten, bis das Floß hier anliegt, dann darauf;
 * - `ride`: auf dem Floß stehen bleiben, bis es drüben anliegt, dann nach rechts auf `to`;
 * - nichts (nur hinlaufen).
 * `standard`: der ganze Weg · `schleim`: Abkürzung mit dem Schleimblock unten rechts.
 */
export interface LobbyRouteStep {
  on: string;
  x: number;
  hold?: number;
  dir?: -1 | 0 | 1;
  climb?: boolean;
  board?: boolean;
  ride?: boolean;
  to?: string;
}

const UPPER: LobbyRouteStep[] = [
  // Ecke 1 oben → hinten nach links (Halbstufen), zwei Trittsteine, Ecke 2, Ranke hinauf
  { on: 'hinten3', x: 168, hold: 90, dir: -1, to: 'tritt1' },
  { on: 'tritt1', x: 140, hold: 90, dir: -1, to: 'tritt2' },
  { on: 'ecke2', x: 88, climb: true, to: 'ecke2o' },
  // Vorn nach rechts, aufs Floß, mitfahren, Schleimblock → Spitze
  { on: 'gang3a', x: 186, board: true },
  { on: 'floss', x: 0, ride: true, to: 'gang3b' },
  { on: 'schleim2', x: 304, hold: 420, dir: -1, to: 'spitze' },
  { on: 'spitze', x: LOBBY_GOAL.x },
];

export const LOBBY_ROUTES: Record<'standard' | 'schleim', LobbyRouteStep[]> = {
  standard: [
    { on: 'floor', x: 112 },
    { on: 'stufe5', x: 236, hold: 150, dir: 1, to: 'stufe6' },
    { on: 'stufe6', x: 280, hold: 140, dir: 1, to: 'stufe6' },
    { on: 'ecke1', x: 348, climb: true, to: 'ecke1o' },
    ...UPPER,
  ],
  schleim: [{ on: 'floor', x: 396 }, { on: 'floor', x: 396, hold: 90, dir: 1, to: 'schleim1' }, { on: 'schleim1', x: 410, hold: 450, dir: -1, to: 'ecke1o' }, ...UPPER],
};

/** Fortschritt auf einem Weg (`lobbyDrive`) */
export interface LobbyDriver {
  route: readonly LobbyRouteStep[];
  i: number;
  phase: 'walk' | 'jump' | 'air' | 'climb' | 'board' | 'ride';
  jumpT: number;
  /** Ziel erreicht (letzter Schritt) bzw. heruntergefallen / falsch gelandet */
  done: boolean;
  failed: boolean;
}

export const lobbyDriver = (route: readonly LobbyRouteStep[]): LobbyDriver => ({ route, i: 0, phase: 'walk', jumpT: 0, done: false, failed: false });

/** Eigene Figur für den Eingabeplan (aus dem Snapshot: Füße, Ebene, in der Luft / am Klettern) */
export interface LobbyDriveMe {
  x: number;
  y: number;
  z: LobbyLayer;
  air: boolean;
  climb: boolean;
  /** Serverzeit, zu der die Position galt (Stand) – sonst `t` */
  at?: number;
}

/** Eingabe des Plans: Stick (sx, sy) und ob SPRUNG gerade gehalten wird */
export interface LobbyDriveInput {
  sx: number;
  sy: number;
  jump: boolean;
}

const NONE: LobbyDriveInput = { sx: 0, sy: 0, jump: false };

/**
 * Ein Schritt des Eingabeplans: aus der eigenen Figur und der Serverzeit die Eingabe. Bots rufen das mit jedem Stand
 * auf, Tests mit jedem Takt.
 */
export function lobbyDrive(d: LobbyDriver, me: LobbyDriveMe, t: number): LobbyDriveInput {
  const s = d.route[d.i];
  if (!s || d.done || d.failed) return NONE;
  const on = me.air || me.climb ? null : lobbySurfaceAt(me.x, me.y, me.at ?? t, me.z);
  const next = () => {
    d.i++;
    d.phase = 'walk';
    if (d.i >= d.route.length) d.done = true;
    return d.done ? NONE : lobbyDrive(d, me, t);
  };
  if (d.phase === 'jump') {
    if (t - d.jumpT < (s.hold ?? 0)) return { sx: s.dir ?? 0, sy: 0, jump: true };
    d.phase = 'air';
  }
  if (d.phase === 'air') {
    // Schmales Ziel (Trittstein): über ihm den Stick loslassen, sonst rutscht man hinüber
    const p = s.to ? lobbyPlat(s.to) : undefined;
    const over = !!p && p.x1 - p.x0 <= 24 && me.x > p.x0 + 2 && me.x < p.x1 - 2;
    if (me.air || t - d.jumpT < 60) return { sx: over ? 0 : (s.dir ?? 0), sy: 0, jump: false };
    if (on !== s.to) {
      d.failed = true;
      return NONE;
    }
    return next();
  }
  if (d.phase === 'climb') {
    if (on === s.to) return next();
    // Heruntergefallen (wieder unten bzw. ganz woanders)
    if (!me.climb && !me.air && t - d.jumpT > 400) {
      d.failed = true;
      return NONE;
    }
    return { sx: 0, sy: -1, jump: false };
  }
  if (d.phase === 'board') {
    const rx = lobbyRaftX(t);
    if (on === 'floss') return next();
    // Floß liegt an (steht am linken Ende): hinüber, bis man draufsteht
    if (rx <= LOBBY_RAFT.x0 + 0.5 && t - d.jumpT < 4000) return { sx: 0.6, sy: 0, jump: false };
    // Kurz in der Luft (angerempelt, Kopf-Hopser): abwarten
    if (me.air) return NONE;
    if (on !== s.on) {
      d.failed = true;
      return NONE;
    }
    d.jumpT = rx <= LOBBY_RAFT.x0 + 0.5 ? d.jumpT : t;
    return NONE;
  }
  if (d.phase === 'ride') {
    if (on === s.to) return next();
    if (!me.air && on !== 'floss') {
      d.failed = true;
      return NONE;
    }
    // Mitfahren, drüben (Floß steht am rechten Ende) nach rechts hinunter
    const rx = lobbyRaftX(t);
    if (rx >= LOBBY_RAFT.x1 - 0.5) return { sx: 1, sy: 0, jump: false };
    const mid = rx + LOBBY_RAFT.w / 2;
    return { sx: Math.abs(mid - me.x) > 3 ? Math.sign(mid - me.x) * 0.4 : 0, sy: 0, jump: false };
  }
  // Laufen zur Absprung-Stelle; dort muss man auf der richtigen Fläche stehen (sonst heruntergefallen)
  if (me.climb) return { sx: 0, sy: -1, jump: false };
  if (s.ride) {
    d.phase = 'ride';
    return lobbyDrive(d, me, t);
  }
  // Auf dem Boden gelandet, obwohl der Weg schon oben war → heruntergefallen
  if (!me.air && on === 'floor' && s.on !== 'floor' && d.route[d.i - 1]?.on !== 'floor') {
    d.failed = true;
    return NONE;
  }
  const dx = s.x - me.x;
  if (Math.abs(dx) > 1.2) return { sx: Math.sign(dx) * Math.max(0.3, Math.min(1, Math.abs(dx) / 10)), sy: 0, jump: false };
  if (me.air) return NONE;
  if (on !== s.on) {
    d.failed = true;
    return NONE;
  }
  if (s.climb) {
    d.phase = 'climb';
    d.jumpT = t;
    return { sx: 0, sy: -1, jump: false };
  }
  if (s.board) {
    d.phase = 'board';
    d.jumpT = t;
    return lobbyDrive(d, me, t);
  }
  if (!s.to) return next();
  d.phase = 'jump';
  d.jumpT = t;
  return { sx: s.dir ?? 0, sy: 0, jump: true };
}
