/**
 * Bowling: gemeinsame Geometrie (in Zentimetern, wie eine echte Bahn) und Punktezählung.
 * Koordinaten: x quer zur Bahn (0 = Mitte, links negativ), y längs (0 = Foullinie, wachsend Richtung Pins).
 */

export const BOWL = {
  /** halbe Bahnbreite (echte Bahn: 105 cm) */
  LANE_HALF: 52.5,
  /** Rinnenbreite auf jeder Seite */
  GUTTER: 23,
  /** Abstand Foullinie → Kopfpin */
  PIN_Y: 1829,
  /** Abstand zwischen den Pin-Mittelpunkten */
  PIN_GAP: 30.5,
  PIN_R: 6,
  /** umgefallene Pins liegen und decken mehr Fläche ab */
  PIN_DOWN_R: 8,
  BALL_R: 10.9,
  /** Ende des Pindecks – dahinter liegt der Schacht */
  DECK_END: 1829 + 79 + 55,
  PIT_END: 2010,
  /** Startposition des Balls: −1 … 1 → ±START_X */
  START_X: 38,
  /** Ballgeschwindigkeit (cm/s) */
  SPEED_MIN: 520,
  SPEED_MAX: 1000,
  /** maximaler Abwurfwinkel (rad) */
  ANGLE_MAX: 0.05,
  /**
   * Drall (Haken): seitliche Beschleunigung (cm/s²) bei vollem Drall und Tempo HOOK_V_REF – voller Drall versetzt
   * die Kugel um gut eine halbe Bahnbreite (≈ 60 cm), leichter nur ein paar Bretter (siehe `hookOffset`)
   */
  HOOK_MAX: 65,
  /** bis hier rutscht die Kugel geradeaus (Drall wirkt noch nicht) … */
  HOOK_FROM: 420,
  /** … ab hier greift er voll – auch noch auf dem Pindeck (die Kugel drückt durch die Pocket) */
  HOOK_FULL: 1150,
  /** Bezugstempo (cm/s): langsamere Kugeln biegen etwas stärker, schnellere etwas weniger */
  HOOK_V_REF: 800,
  /**
   * „Durchschlagskraft“: Eine Kugel mit Drall lässt sich von den Pins weniger ablenken (wirkt beim Stoß wie bis zu
   * 35 % schwerer) – zusammen mit dem schrägen Einschlag fallen Treffer in die Pocket öfter zum Strike
   */
  SPIN_DRIVE: 0.35,
  /** Zeit fürs Zielen am Handy: `null` = kein Limit (vorher 30 s) – der VIP kann den Wurf im Menü überspringen */
  AIM_MS: null as number | null,
  /** Wer offline ist, wirft nach so kurzer Zeit automatisch (schwacher Wurf) */
  OFFLINE_AIM_MS: 1500,
  /** Erklär-Screen vor dem ersten Wurf (VIP kann überspringen; vorher 5 s) */
  INTRO_MS: 8000,
  /** Pause nach dem Abspielen eines Wurfs (Banner) */
  RESULT_MS: 1700,
  OVER_MS: 3000,
  /** Keyframe-Abstand der Wurf-Aufzeichnung */
  TRACK_DT: 1 / 20,
};

/** Pin-Positionen 1 … 10 (Index 0 = Kopfpin) */
export const PIN_POS: { x: number; y: number }[] = (() => {
  const out: { x: number; y: number }[] = [];
  const rowDy = BOWL.PIN_GAP * Math.sin(Math.PI / 3);
  for (let r = 0; r < 4; r++) {
    for (let k = 0; k <= r; k++) out.push({ x: (k - r / 2) * BOWL.PIN_GAP, y: BOWL.PIN_Y + r * rowDy });
  }
  return out;
})();

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Wurf-Tempo 0 … 1 → cm/s */
export const bowlSpeed = (speed: number) => BOWL.SPEED_MIN + clamp(speed, 0, 1) * (BOWL.SPEED_MAX - BOWL.SPEED_MIN);

/**
 * Drall → seitliche Beschleunigung (cm/s², + = nach rechts) an Position y für eine Kugel mit Tempo v (cm/s).
 * Erst rutscht die Kugel (bis HOOK_FROM), dann greift der Drall sanft immer stärker (voll ab HOOK_FULL) und wirkt
 * bis hinter die letzte Pin-Reihe weiter. Server-Simulation, Vorschau am Handy, Bots und Tests rechnen damit.
 */
export function hookAccel(spin: number, v: number, y: number): number {
  if (y > BOWL.PIN_Y + 90) return 0;
  const k = clamp((y - BOWL.HOOK_FROM) / (BOWL.HOOK_FULL - BOWL.HOOK_FROM), 0, 1);
  return clamp(spin, -1, 1) * BOWL.HOOK_MAX * (v / BOWL.HOOK_V_REF) ** 1.5 * k * k * (3 - 2 * k);
}

export interface BowlLaunch {
  /** Startposition −1 … 1 */
  start: number;
  /** 0 … 1 */
  speed: number;
  /** Richtung −1 … 1 */
  angle: number;
  /** Drall −1 (Haken nach links) … 1 (nach rechts) */
  spin: number;
}

/**
 * Weg der Kugel ohne Pins (gleiche Schritte wie die Simulation): Punkte alle ~`every` cm bis zur Kopfpin-Reihe,
 * `x` = Ankunft dort, `vx`/`vy` = Tempo dort, `gutter` = vorher in der Rinne (y der Stelle) oder null.
 */
export function ballPath(l: BowlLaunch, every = 100): { x: number; vx: number; vy: number; gutter: number | null; pts: { x: number; y: number }[] } {
  const v = bowlSpeed(l.speed);
  const ang = clamp(l.angle, -1, 1) * BOWL.ANGLE_MAX;
  let x = clamp(l.start, -1, 1) * BOWL.START_X;
  let y = 0;
  let vx = Math.sin(ang) * v;
  const vy = Math.cos(ang) * v;
  const dt = 1 / 400;
  const pts = [{ x, y }];
  let gutter: number | null = null;
  while (y < BOWL.PIN_Y) {
    vx += hookAccel(l.spin, v, y) * dt;
    x += vx * dt;
    y += vy * dt;
    if (gutter === null && Math.abs(x) > BOWL.LANE_HALF && y < BOWL.PIN_Y - 20) gutter = y;
    if (y >= pts[pts.length - 1].y + every || y >= BOWL.PIN_Y) pts.push({ x, y });
  }
  return { x, vx, vy, gutter, pts };
}

/** Seitlicher Versatz (cm) an der Kopfpin-Reihe allein durch den Drall (gerade gestartet aus der Mitte) */
export const hookOffset = (spin: number, speed: number) => ballPath({ start: 0, speed, angle: 0, spin }).x;

/**
 * „Pocket“ = Lücke neben dem Kopfpin, in die ein Strike-Wurf schräg einschlägt: Rechtsdrall (Kugel kommt von links)
 * zielt zwischen Pin 1 und 2, Linksdrall (von rechts) zwischen Pin 1 und 3; ohne Drall wahlweise.
 */
export const POCKET_X = 6.5;

/**
 * Start + Richtung, damit eine Kugel mit diesem Drall/Tempo bei `targetX` (cm) an der Kopfpin-Reihe ankommt –
 * mit so wenig Richtung wie möglich (bei viel Drall wird nach außen gezielt). null = nicht erreichbar. Für Bots/Tests.
 */
export function aimFor(spin: number, speed: number, targetX: number): { start: number; angle: number } | null {
  const solve = (angle: number) => {
    let lo = -1;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (ballPath({ start: mid, speed, angle, spin }).x < targetX) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  for (let k = 0; k <= 20; k++) {
    const angle = -Math.sign(spin) * k * 0.05;
    const start = solve(angle);
    if (Math.abs(start) < 0.98 && ballPath({ start, speed, angle, spin }).gutter === null) return { start, angle };
  }
  return null;
}

/** Wie viele Frames? Je mehr Spieler, desto kürzer – damit das Spiel ~5 Minuten dauert. */
export function bowlingFrames(players: number): number {
  if (players <= 3) return 5;
  if (players <= 6) return 3;
  return 2;
}

export interface FrameView {
  /** Anzeige pro Wurf: "X", "/", "-", "7" … */
  marks: string[];
  /** Laufende Summe, null = noch offen (Bonus fehlt) */
  total: number | null;
}

/**
 * Normale Bowling-Wertung, nur mit weniger Frames:
 * Strike = 10 + nächste zwei Würfe, Spare = 10 + nächster Wurf.
 * Im letzten Frame gibt es nach Strike/Spare Bonuswürfe (wie im echten Bowling).
 */
export function scoreFrames(rolls: number[], frames: number): { frames: FrameView[]; total: number } {
  const out: FrameView[] = [];
  let i = 0;
  let sum = 0;
  for (let f = 0; f < frames; f++) {
    const last = f === frames - 1;
    if (i >= rolls.length) {
      out.push({ marks: [], total: null });
      continue;
    }
    if (!last) {
      if (rolls[i] === 10) {
        const b = rolls.slice(i + 1, i + 3);
        const done = b.length === 2;
        sum += 10 + b.reduce((a, c) => a + c, 0);
        out.push({ marks: ['X'], total: done ? sum : null });
        i += 1;
      } else {
        const a = rolls[i];
        const b = rolls[i + 1];
        if (b === undefined) {
          sum += a;
          out.push({ marks: [mark(a)], total: null });
          i += 1;
        } else if (a + b === 10) {
          const bonus = rolls[i + 2];
          sum += 10 + (bonus ?? 0);
          out.push({ marks: [mark(a), '/'], total: bonus === undefined ? null : sum });
          i += 2;
        } else {
          sum += a + b;
          out.push({ marks: [mark(a), mark(b)], total: sum });
          i += 2;
        }
      }
    } else {
      const r = rolls.slice(i, i + 3);
      const marks: string[] = [];
      let standing = 10;
      r.forEach((v, k) => {
        const fresh = standing === 10;
        if (fresh && v === 10) marks.push('X');
        else if (!fresh && v === standing) marks.push('/');
        else marks.push(mark(v));
        standing -= v;
        if (standing === 0) standing = 10;
        void k;
      });
      sum += r.reduce((a, c) => a + c, 0);
      out.push({ marks, total: lastFrameDone(r) ? sum : null });
      i += r.length;
    }
  }
  return { frames: out, total: sum };
}

const mark = (v: number) => (v === 0 ? '-' : String(v));

/** Ist der letzte Frame (Würfe r) komplett? */
export function lastFrameDone(r: number[]): boolean {
  if (r.length < 2) return false;
  if (r.length === 3) return true;
  return r[0] + r[1] < 10;
}

/**
 * Wo steht ein Spieler? Liefert Frame-Index, Wurf im Frame und ob nach diesem Wurf neue Pins
 * aufgestellt werden. done = alle Frames gespielt.
 */
export function framePosition(rolls: number[], frames: number): { frame: number; ball: number; done: boolean; frameRolls: number[] } {
  let i = 0;
  for (let f = 0; f < frames; f++) {
    const last = f === frames - 1;
    const r = rolls.slice(i);
    if (!last) {
      if (r.length === 0) return { frame: f, ball: 0, done: false, frameRolls: [] };
      if (r[0] === 10) {
        i += 1;
        continue;
      }
      if (r.length === 1) return { frame: f, ball: 1, done: false, frameRolls: [r[0]] };
      i += 2;
    } else {
      if (lastFrameDone(r)) return { frame: f, ball: r.length, done: true, frameRolls: r.slice(0, 3) };
      return { frame: f, ball: r.length, done: false, frameRolls: r };
    }
  }
  return { frame: frames - 1, ball: 0, done: true, frameRolls: [] };
}

/** Wie viele Pins stehen vor dem nächsten Wurf im Frame? (10 = neu aufgestellt) */
export function pinsReset(frameRolls: number[]): boolean {
  let standing = 10;
  for (const v of frameRolls) {
    standing -= v;
    if (standing === 0) standing = 10;
  }
  return standing === 10;
}
