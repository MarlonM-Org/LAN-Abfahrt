/**
 * Heiße Kartoffel: Alle sitzen im Kreis um ein Kartoffelfeuer auf dem Acker. Eine glühende Kartoffel mit Lunte liegt
 * auf einem Handy – per Wisch geht sie zum linken oder rechten Nachbarn, schräg nach oben gewischt im Bogen über den
 * Nachbarn hinweg. Die Lunte ist zufällig lang und nur dem Server bekannt; wer die Kartoffel hält, wenn sie platzt,
 * verliert ein Leben. Glüht sie schon, muss man erst pusten (3× tippen). Ab 7 Lebenden sind zwei Kartoffeln im Kreis.
 *
 * Hier liegt, was Server, TV, Handy und Bots gleich rechnen: Konstanten, Sitzplätze am TV (Ellipse ums Feuer,
 * Platz 0 oben, im Uhrzeigersinn), welche Wischrichtung am Handy welche Kreisrichtung ist, wer der nächste Nachbar ist
 * (Ausgeschiedene und Abwesende werden übersprungen) und die Hitzestufen nach Brenndauer (nie nach der Lunte).
 */
import type { SpectatorInfo } from './spectator';

export const KF = {
  COUNTDOWN_MS: 3000,
  /** Der Bauer wirft die neue(n) Kartoffel(n) aus dem Feuer – so lange fliegt sie, dann brennt die Lunte */
  READY_MS: 1600,
  /** BUMM: alles steht kurz (andere Kartoffeln brennen nicht weiter) */
  BOOM_MS: 2400,
  END_MS: 4200,
  /** Lunte: zufällig zwischen MIN und MAX (nur der Server kennt sie) */
  FUSE_MIN_MS: 4500,
  FUSE_MAX_MS: 14000,
  /** Flugzeit zum Nachbarn bzw. im Bogen (so lange kann der Empfänger noch nicht weitergeben) */
  FLIGHT_MS: 380,
  ARC_MS: 720,
  /** Hitzestufen nach Brenndauer: lauwarm, warm, heiß, GLÜHEND */
  HEAT_MS: [0, 3000, 6000, 8500] as readonly number[],
  /** Ab dieser Stufe muss der Empfänger erst pusten */
  GLOW: 3,
  /** So oft tippen (pusten), bevor eine glühende Kartoffel weiter darf */
  BLOW_TAPS: 3,
  /** Ab so vielen Lebenden (beim Rundenstart) kreisen zwei Kartoffeln */
  TWO_FROM: 7,
  /** Sicherheitsnetz: danach entscheiden Leben, dann Würfe */
  MAX_ROUNDS: 60,
  /** Aufwärmrunde: Bots (die in der Übung stillstehen) geben nach so langer Zeit von selbst weiter */
  PRACTICE_BOT_MS: 650,
  /** Wischgeste am Handy: Mindestweg (CSS-Pixel) */
  SWIPE_MIN: 28,
} as const;

/** Leben nach Spielerzahl: kleine Runden 3, große 2 (sonst dauert es zu lange) */
export const kfLives = (n: number) => (n <= 5 ? 3 : 2);
/** Wie viele Kartoffeln eine Runde hat (nach Zahl der Lebenden beim Rundenstart) */
export const kfPotatoCount = (alive: number) => (alive >= KF.TWO_FROM ? 2 : 1);
/** Hitzestufe 0–3 nach Brenndauer (ms) */
export function kfHeat(age: number): number {
  let h = 0;
  for (let i = 0; i < KF.HEAT_MS.length; i++) if (age >= KF.HEAT_MS[i]) h = i;
  return h;
}
export const KF_HEAT_NAMES = ['LAUWARM', 'WARM', 'HEISS', 'GLÜHEND'] as const;

// ------------------------------------------------------------------ Sitzplätze am TV

/** Mitte und Halbachsen des Sitzkreises (TV, 480 × 270) */
export const KF_RING = { cx: 240, cy: 166, rx: 186, ry: 66 };

const ARC_STEPS = 720;
let arcCum: number[] | null = null;
/** Aufsummierte Bogenlänge der Ellipse ab oben (im Uhrzeigersinn), einmal berechnet */
function arcTable(): number[] {
  if (arcCum) return arcCum;
  const { rx, ry } = KF_RING;
  const cum = [0];
  let px = 0;
  let py = -ry;
  for (let k = 1; k <= ARC_STEPS; k++) {
    const t = -Math.PI / 2 + (k / ARC_STEPS) * 2 * Math.PI;
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    cum.push(cum[k - 1] + Math.hypot(x - px, y - py));
    px = x;
    py = y;
  }
  return (arcCum = cum);
}

/**
 * Ellipsen-Winkel von Platz `i` (Platz 0 oben, im Uhrzeigersinn, halber Schritt versetzt) – gleich lange Abstände
 * entlang des Kreises statt gleicher Winkel, sonst drängeln sich bei vielen Spielern die Plätze an den Seiten
 */
export function kfAngle(i: number, n: number): number {
  const cum = arcTable();
  const target = (((i % n) + 0.5) / Math.max(1, n)) * cum[ARC_STEPS];
  let lo = 1;
  let hi = ARC_STEPS;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const frac = (target - cum[lo - 1]) / Math.max(1e-9, cum[lo] - cum[lo - 1]);
  return -Math.PI / 2 + ((lo - 1 + frac) / ARC_STEPS) * 2 * Math.PI;
}

/** Sitzplatz `i` von `n` (Füße der Figur) */
export function kfSeat(i: number, n: number): { x: number; y: number } {
  const a = kfAngle(i, n);
  return { x: Math.round(KF_RING.cx + KF_RING.rx * Math.cos(a)), y: Math.round(KF_RING.cy + KF_RING.ry * Math.sin(a)) };
}

/**
 * Welche Kreisrichtung ist am Handy „links“? (+1 = im Uhrzeigersinn = nächster Platz, −1 = gegen den Uhrzeigersinn)
 * So, wie der Spieler sich am TV sieht: unten im Kreis läuft der Uhrzeigersinn nach links, oben nach rechts;
 * ganz an der Seite gilt „nach oben“ als links.
 */
export function kfLeftDir(i: number, n: number): 1 | -1 {
  const a = kfAngle(i, n);
  const tx = -Math.sin(a);
  if (Math.abs(tx) > 0.2) return tx < 0 ? 1 : -1;
  return Math.cos(a) < 0 ? 1 : -1;
}

/**
 * Nächster erreichbarer Platz in Richtung `dir` (+1/−1) von `from` aus; `skip` = so viele Erreichbare überspringen
 * (Bogenwurf: 1). Wären es weniger als nötig, landet die Kartoffel beim ersten Erreichbaren. null = niemand sonst.
 */
export function kfTarget(order: readonly string[], ok: (id: string) => boolean, from: string, dir: 1 | -1, skip = 0): string | null {
  const n = order.length;
  const start = order.indexOf(from);
  if (start < 0 || n < 2) return null;
  const hits: string[] = [];
  for (let k = 1; k < n; k++) {
    const id = order[(((start + dir * k) % n) + n) % n];
    if (id !== from && ok(id)) hits.push(id);
    if (hits.length > skip) break;
  }
  if (!hits.length) return null;
  return hits[Math.min(skip, hits.length - 1)];
}

// ------------------------------------------------------------------ Zustand

export type KfSub = 'countdown' | 'ready' | 'play' | 'boom' | 'over';

export interface KfPotato {
  id: number;
  holder: string;
  /** Von wem sie kam (null = aus dem Feuer geworfen) */
  from: string | null;
  /** Wurf-Zähler (TV/Handy starten damit die Flug-Animation) */
  seq: number;
  /** Letzter Wurf war ein Bogenwurf */
  arc: boolean;
  /** Letzte Wurfrichtung (+1 Uhrzeigersinn, −1 dagegen) */
  dir: 1 | -1;
  /** ms bis zur Landung beim Halter (0 = gefangen, kann weiter) */
  catchIn: number;
  /** Brenndauer bisher (auf 100 ms gerundet – nie die Lunte selbst) */
  age: number;
  heat: number;
  /** Noch nötige Puster des Halters (glühend gefangen) */
  blow: number;
}

export interface KfPlayer {
  lives: number;
  alive: boolean;
  /** Würfe (weitergegeben) */
  passes: number;
  /** So oft verbrannt (Leben verloren) */
  burns: number;
  /** Runde des Ausscheidens (0 = noch drin) */
  out: number;
  place: number | null;
  away?: boolean;
}

export interface KfBoom {
  seq: number;
  /** Welche Kartoffel geplatzt ist */
  potato: number;
  /** Wo es geknallt hat */
  holder: string;
  /** Dabei ausgeschieden */
  out: boolean;
  /** War die Kartoffel gerade im Flug (landet und platzt) */
  air: boolean;
}

export interface KfState {
  sub: KfSub;
  endsIn: number;
  round: number;
  practice: boolean;
  /** Sitzreihenfolge im Uhrzeigersinn (alle, auch Ausgeschiedene) */
  order: string[];
  /** Start-Leben */
  lives: number;
  potatoes: KfPotato[];
  boom: KfBoom | null;
  players: Record<string, KfPlayer>;
  winner: string | null;
  spectator: SpectatorInfo;
}
