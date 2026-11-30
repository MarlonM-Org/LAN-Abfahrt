/**
 * Wackel-Prügelei: gemeinsame Konstanten, Bühnen und Typen (Server, TV, Handy, Bots).
 *
 * Seitenansicht in Welt-Pixeln (480 × 270, y nach unten). Die Figuren sind labbrige
 * Physik-Puppen (matter-js auf dem Server): Rumpf, Kopf, zwei Arme, zwei Beine.
 * Ziel: die anderen von der Bühne befördern – vom Steg bzw. Kutter ins Meer, vom Baugerüst bzw.
 * Güterzug in die Tiefe. Wer zuletzt steht, gewinnt die Runde.
 */

export const WACKEL = {
  TICK_MS: 40,
  /** Physik-Schrittweite (ms) – pro Tick mehrere Schritte */
  STEP_MS: 1000 / 60,
  COUNTDOWN_MS: 3500,
  /** Normale Rundenlänge, danach steigt das Wasser (Sudden Death) */
  ROUND_MS: 50000,
  /** Harte Obergrenze pro Runde (ab hier Unentschieden unter den Überlebenden) */
  ROUND_CAP_MS: 78000,
  /** Steigendes Wasser (px/s) im Sudden Death */
  RISE_PX_S: 7,
  END_DELAY_MS: 900,
  ROUND_OVER_MS: 3800,
  WIN_ROUNDS: 3,
  MAX_ROUNDS: 5,
  /** Meeresspiegel zu Beginn */
  SEA_Y: 236,
  /** Körpermaße (Welt-Pixel) */
  TORSO_W: 8,
  TORSO_H: 12,
  HEAD_R: 5.5,
  ARM_W: 3,
  ARM_L: 9,
  LEG_W: 3,
  LEG_L: 10,
  /** Rumpfmitte steht so hoch über dem Boden */
  STAND_H: 16,
  /** Laufen (px pro Physik-Schritt) */
  WALK: 1.45,
  JUMP: 5.6,
  PUNCH_MS: 230,
  PUNCH_CD_MS: 520,
  /** Treffer-Radius Faust ↔ Körperteil */
  PUNCH_R: 7.5,
  /** Betäubung nach normalem Treffer / Kopftreffer */
  STUN_MS: 700,
  STUN_HEAD_MS: 1300,
  /** Wucht eines Treffers (px pro Schritt) */
  KNOCK: 2.7,
  KNOCK_UP: 1.3,
  /** Greifen: Reichweite Hand ↔ Körperteil / Kante */
  GRAB_R: 8,
  /** Festhalten an Spielern höchstens so lange, danach kurz Pause */
  HOLD_MAX_MS: 4000,
  GRAB_CD_MS: 500,
  /** Wurf beim Loslassen (px pro Schritt) */
  THROW: 4.6,
  THROW_UP: 2.2,
  /** Treffer/Griff zählt als „rausgeworfen“, wenn der Sturz so kurz danach passiert */
  CREDIT_MS: 3000,
  /** Welle: Abstand, Breite, Schub */
  WAVE_MIN_MS: 9000,
  WAVE_MAX_MS: 14000,
  WAVE_SPEED: 2.2,
  WAVE_HALF: 26,
  WAVE_PUSH: 0.55,
  /** Kutter: Schaukeln (rad) und Periode (ms) */
  TILT_RAD: 0.13,
  TILT_MS: 5200,
  /** Haken: Seil-Länge, Antrieb */
  HOOK_LEN: 104,
  HOOK_R: 6,
  /** Ab dieser Hakengeschwindigkeit (px/Schritt) gibt es Betäubung */
  HOOK_STUN_V: 2.6,
  /** Ducken (Stick nach unten, nur auf Bühnen mit `duck`): Rumpfmitte so hoch über dem Boden, Vorbeugen (rad), Tempo */
  DUCK_H: 7,
  DUCK_LEAN: 0.95,
  DUCK_WALK: 0.35,
  /** Geduckt bläst der Wind nur so stark */
  DUCK_WIND: 0.35,
  /** Windböen (Baugerüst): Vorwarnung, Dauer, Abstand (Sudden Death: häufiger und stärker) */
  WIND_WARN_MS: 1800,
  WIND_MS: 2400,
  WIND_MIN_MS: 7000,
  WIND_MAX_MS: 11000,
  WIND_SD_MIN_MS: 2000,
  WIND_SD_MAX_MS: 3500,
  WIND_SD: 1.35,
  /** Wind am Boden: Tempo, mit dem er die Puppe schiebt (px/Schritt, Laufen = WALK); in der Luft: Beschleunigung */
  WIND_DRIFT: 0.62,
  WIND_AIR: 0.045,
  /** Brücken (Güterzug): Vorwarnung, Tempo (px/Schritt), halbe Breite, Abstand (Sudden Death: häufiger) */
  BRIDGE_WARN_MS: 2000,
  BRIDGE_SPEED: 9,
  BRIDGE_HALF: 26,
  BRIDGE_MIN_MS: 8000,
  BRIDGE_MAX_MS: 12000,
  BRIDGE_SD_MIN_MS: 2500,
  BRIDGE_SD_MAX_MS: 4000,
  /** Sudden Death auf Gerüst/Zug: Vorwarnung, bevor ein Brett bricht bzw. ein Waggon abgekoppelt wird */
  DROP_WARN_MS: 2000,
  MAX_PLAYERS: 8,
};

export type WackelStageId = 'steg' | 'kutter' | 'geruest' | 'zug';
/** Bühnenwahl: eine feste Bühne oder alle im Wechsel */
export type WackelPick = WackelStageId | 'mix';

export interface WackelPlatform {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Zeichenstil */
  kind: 'deck' | 'low' | 'high' | 'boat' | 'crate' | 'plank' | 'wagon';
  /** Schaukelt (nur Kutter-Deck) */
  rock?: boolean;
  /** Variante beim Zeichnen (z. B. Waggon-Bauart, Brett-Ebene) */
  style?: number;
}

export type WackelHazard = 'wave' | 'hook' | 'wind' | 'bridge';

export interface WackelStage {
  id: WackelStageId;
  name: string;
  /** Kurzbeschreibung für die Bühnenwahl */
  blurb: string;
  platforms: WackelPlatform[];
  /** Startplätze (x) auf dem Hauptdeck */
  spawnX: [number, number];
  spawnY: number;
  /** Feste Startplätze [x, Oberkante] statt gleichmäßig zwischen `spawnX` (z. B. nie über einer Lücke) */
  spawns?: [number, number][];
  /** Welle (Steg), Kranhaken (Kutter), Windböen (Baugerüst) oder Brücken (Güterzug) */
  hazard: WackelHazard;
  /** Welle: Schub trifft nur, wer tiefer steht als diese Höhe */
  waveDeckY?: number;
  /** Kran: Aufhängung */
  hookPivot?: { x: number; y: number };
  /** Abgrund statt Meer: raus, wer mit dem Rumpf tiefer fällt (kein Wasser, keine Flut) */
  fallY?: number;
  /** Stick nach unten = ducken */
  duck?: boolean;
  /** Brücken: Unterkante – wessen Kopf oder Rumpf darüber ragt, wird abgeräumt */
  bridgeY?: number;
  /**
   * Sudden Death: diese Plattformen (Index) brechen nacheinander weg (`down`) bzw. werden abgekoppelt und bleiben
   * zurück (`back`) – die erste `first` ms nach Beginn, dann alle `every` ms (jeweils mit Vorwarnung)
   */
  collapse?: { order: number[]; dir: 'down' | 'back'; first: number; every: number };
}

/** Gefahren-Symbol für Bühnenwahl, TV und Handy */
export const WACKEL_HAZARD_ICON: Record<WackelHazard, string> = { wave: '🌊', hook: '🪝', wind: '💨', bridge: '🚇' };

export const WACKEL_STAGES: WackelStage[] = [
  {
    id: 'steg',
    name: 'Holzsteg',
    blurb: 'Wellen spülen über die tiefen Planken',
    platforms: [
      { x: 118, y: 178, w: 244, h: 12, kind: 'deck' },
      { x: 10, y: 214, w: 92, h: 10, kind: 'low' },
      { x: 378, y: 214, w: 92, h: 10, kind: 'low' },
      { x: 206, y: 128, w: 68, h: 8, kind: 'high' },
    ],
    spawnX: [140, 340],
    spawnY: 178,
    hazard: 'wave',
    waveDeckY: 196,
  },
  {
    id: 'kutter',
    name: 'Fischkutter',
    blurb: 'Deck schaukelt, ein Kranhaken pendelt',
    platforms: [
      { x: 110, y: 184, w: 260, h: 14, kind: 'boat', rock: true },
      { x: 30, y: 206, w: 46, h: 10, kind: 'crate' },
      { x: 404, y: 206, w: 46, h: 10, kind: 'crate' },
      { x: 318, y: 146, w: 52, h: 8, kind: 'crate' },
    ],
    spawnX: [134, 346],
    spawnY: 184,
    hazard: 'hook',
    hookPivot: { x: 240, y: 46 },
  },
  {
    id: 'geruest',
    name: 'Baugerüst',
    blurb: 'Windböen schieben – oben am stärksten',
    // Gerüstbretter auf drei Ebenen hoch über der Stadt – je höher, desto stärker der Wind
    platforms: [
      { x: 100, y: 178, w: 280, h: 8, kind: 'plank' },
      { x: 12, y: 222, w: 92, h: 8, kind: 'plank', style: 1 },
      { x: 376, y: 222, w: 92, h: 8, kind: 'plank', style: 1 },
      { x: 48, y: 132, w: 92, h: 8, kind: 'plank', style: 2 },
      { x: 320, y: 124, w: 96, h: 8, kind: 'plank', style: 2 },
    ],
    spawnX: [124, 356],
    spawnY: 178,
    hazard: 'wind',
    fallY: 262,
    duck: true,
    // statt Flut: erst die unteren, dann die oberen Bretter brechen weg (dazu stärkerer, häufigerer Wind)
    collapse: { order: [1, 2, 4, 3], dir: 'down', first: 2500, every: 6500 },
  },
  {
    id: 'zug',
    name: 'Güterzug',
    blurb: 'Brücken! Stick runter = ducken',
    // Drei Waggondächer mit Kupplungs-Lücken; die Brücken rauschen in Kopfhöhe durch
    platforms: [
      { x: 6, y: 172, w: 144, h: 44, kind: 'wagon', style: 0 },
      { x: 168, y: 172, w: 144, h: 44, kind: 'wagon', style: 1 },
      { x: 330, y: 172, w: 144, h: 44, kind: 'wagon', style: 2 },
    ],
    spawnX: [44, 436],
    spawnY: 172,
    spawns: [
      [44, 172], [82, 172], [120, 172], [198, 172], [240, 172], [282, 172], [360, 172], [398, 172], [436, 172],
    ],
    hazard: 'bridge',
    fallY: 226,
    duck: true,
    bridgeY: 155,
    // statt Flut: hinten werden Waggons abgekoppelt (dazu kommen die Brücken häufiger)
    collapse: { order: [0, 1], dir: 'back', first: 3000, every: 12000 },
  },
];

export const WACKEL_STAGE_IDS = WACKEL_STAGES.map((s) => s.id);
export const isWackelStage = (v: unknown): v is WackelStageId => typeof v === 'string' && WACKEL_STAGES.some((s) => s.id === v);
export const isWackelPick = (v: unknown): v is WackelPick => v === 'mix' || isWackelStage(v);

export const wackelStage = (id: WackelStageId) => WACKEL_STAGES.find((s) => s.id === id) ?? WACKEL_STAGES[0];

/** Karten der Bühnenwahl: „Alle im Wechsel“ (Standard) + jede Bühne mit Gefahren-Symbol (`short` für den TV) */
export const WACKEL_PICKS: { id: WackelPick; name: string; short: string; icon: string; blurb: string }[] = [
  { id: 'mix', name: 'Alle im Wechsel', short: 'Wechsel', icon: '🔀', blurb: 'Jede Runde eine andere Bühne' },
  ...WACKEL_STAGES.map((s) => ({ id: s.id, name: s.name, short: s.id === 'kutter' ? 'Kutter' : s.name, icon: WACKEL_HAZARD_ICON[s.hazard], blurb: s.blurb })),
];

/**
 * Startplätze [x, Oberkante] für n Puppen: feste Plätze der Bühne (gleichmäßig verteilt) bzw. gleichmäßig zwischen
 * `spawnX` auf `spawnY` (Steg und Kutter wie bisher)
 */
export function wackelSpawns(stage: WackelStage, n: number): [number, number][] {
  const s = stage.spawns;
  if (s) {
    if (n <= 1) return [s[Math.floor((s.length - 1) / 2)]];
    return Array.from({ length: n }, (_, i) => s[Math.round((i * (s.length - 1)) / (n - 1))]);
  }
  const [x0, x1] = stage.spawnX;
  return Array.from({ length: n }, (_, i): [number, number] => [n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1), stage.spawnY]);
}

/** Neigung des Kutter-Decks zu einem Zeitpunkt (rad, positiv = rechts tiefer) */
export const wackelTilt = (t: number) => Math.sin((t / WACKEL.TILT_MS) * Math.PI * 2) * WACKEL.TILT_RAD;

/** Oberkante einer (ggf. geneigten) Plattform an Stelle x – oder null, wenn x nicht darüber liegt */
export function wackelSurfaceY(p: WackelPlatform, x: number, tilt = 0): number | null {
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;
  const a = p.rock ? tilt : 0;
  const lx = (x - cx) * Math.cos(a);
  if (Math.abs(lx) > p.w / 2 + 1) return null;
  return cy - (p.h / 2) * Math.cos(a) + lx * Math.sin(a);
}

/** Plattform direkt unter einem Punkt (bis `reach` px darunter) */
export function wackelPlatformUnder(stage: WackelStage, x: number, y: number, tilt = 0, reach = 40): WackelPlatform | null {
  let best: WackelPlatform | null = null;
  let bestD = Infinity;
  for (const p of stage.platforms) {
    const sy = wackelSurfaceY(p, x, tilt);
    if (sy === null) continue;
    const d = sy - y;
    if (d < -4 || d > reach) continue;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Körperteile im Snapshot: je [x, y, Winkel in Grad] */
export const WACKEL_PARTS = ['torso', 'head', 'armL', 'armR', 'legL', 'legR'] as const;
export type WackelPartName = (typeof WACKEL_PARTS)[number];

export interface WackelPlayer {
  /** 6 × [x, y, Winkel°] – leer, wenn nicht (mehr) auf der Bühne */
  parts: number[];
  /** Rumpfposition (auch nach dem Platsch) */
  x: number;
  y: number;
  f: 1 | -1;
  alive: boolean;
  stun: boolean;
  /** Duckt sich gerade (Stick nach unten auf Gerüst/Zug) */
  duck: boolean;
  /** Wird gerade festgehalten */
  held: boolean;
  /** 0 = frei, 1 = hält einen Spieler, 2 = hängt an einer Kante/einem Objekt */
  grab: 0 | 1 | 2;
  /** Zählt bei jedem Schlag hoch (Animation) */
  punch: number;
  /** Arm, der zuletzt geschlagen hat (0 = links, 1 = rechts) */
  arm: 0 | 1;
  /** Schlag-Abklingzeit (ms) */
  cd: number;
  hits: number;
  wins: number;
  outs: number;
}

/**
 * Wackel-Prügelei am Handy (`phoneSnapshot()`, Lasttest-Ticket 3): Phase, Bühne, Gefahren-Warnung, Bühnenwahl und pro
 * Spieler nur lebt/Siege (Zuschauer-Leiste, Endstand) – keine Puppen, Effekte, Plattformen.
 */
export type WackelPhone = Pick<WackelState, 'sub' | 'endsIn' | 'round' | 'winRounds' | 'stage' | 'sudden' | 'wind' | 'bridge' | 'pick' | 'choose' | 'roundWinner'> & {
  players: Record<string, Pick<WackelPlayer, 'alive' | 'wins'>>;
};
/** Wackel-Prügelei: eigene Puppe (`privateFor`) – `x` = erstes Körperteil (Brücken-Warnung), `swept` = von der Brücke geräumt */
export type WackelPrivate = Pick<WackelPlayer, 'alive' | 'wins' | 'outs' | 'cd' | 'grab' | 'stun' | 'held' | 'hits' | 'duck'> & { x: number; swept: boolean };

export interface WackelFx {
  seq: number;
  /**
   * `platsch` = ins Wasser gefallen, `sturz` = in den Abgrund, `swept` = von der Brücke aus dem Bild geräumt (alle drei: raus),
   * `bridge` = Brücke erwischt einen Kopf, `break` = Brett bricht weg / Waggon wird abgekoppelt
   */
  type: 'hit' | 'head' | 'platsch' | 'grab' | 'throw' | 'hook' | 'sturz' | 'swept' | 'bridge' | 'break';
  x: number;
  y: number;
  id?: string;
}

export interface WackelDrop {
  /** Index in `stage.platforms` */
  i: number;
  /** ms bis es losgeht (0 = bricht bzw. rollt schon) */
  warn: number;
  /** Verschiebung gegenüber der Bühnen-Position */
  dx: number;
  dy: number;
}

export interface WackelState {
  sub: 'countdown' | 'play' | 'roundOver' | 'over';
  endsIn: number;
  round: number;
  winRounds: number;
  stage: WackelStageId;
  /** Aktueller Meeresspiegel (steigt im Sudden Death) */
  sea: number;
  sudden: boolean;
  /** Kutter: Neigung (Grad × 10) */
  tilt: number;
  /** Kutter: Hakenposition */
  hook: [number, number] | null;
  /** Steg: Welle (x) und Richtung, sonst null */
  wave: [number, number] | null;
  /** Baugerüst: Windböe – Richtung (±1), ms bis sie losgeht (0 = weht), aktuelle Stärke in % */
  wind: [number, number, number] | null;
  /** Güterzug: Brücke – x (Mitte), ms bis sie kommt (0 = rauscht durch), Bauart (0 Straßenbrücke, 1 Signalbrücke) */
  bridge: [number, number, number] | null;
  /** Sudden Death auf Gerüst/Zug: Plattformen, die gleich wegbrechen bzw. abgekoppelt werden (bzw. schon weg sind) */
  drop: WackelDrop[];
  /** Bühnenwahl des Abends (`mix` = alle im Wechsel) */
  pick: WackelPick;
  /** Gerade wählbar (Aufwärmrunde, nicht per WACKEL_STAGE erzwungen) – VIP am Handy, Laptop per Taste */
  choose: boolean;
  players: Record<string, WackelPlayer>;
  roundWinner: string | null;
  fx: WackelFx[];
}
