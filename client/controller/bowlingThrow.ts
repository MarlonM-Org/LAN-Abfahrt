/**
 * Bowling: Umrechnung von Handy-Schwung bzw. Wischgeste in einen Wurf.
 * Reine Funktionen (kein DOM) – damit lassen sie sich mit Testdaten prüfen.
 * Alles ist bewusst großzügig eingestellt: Ein lockerer Schwung soll einen ordentlichen Wurf ergeben.
 */
import { type MotionSample, type SwingScale, swingAcc, swingRot } from './motion';
import type { ThrowInfo } from './motionFeedback';

export interface BowlThrow {
  /** 0 … 1 */
  speed: number;
  /** −1 (links) … 1 (rechts) */
  angle: number;
  /** −1 … 1, Haken nach links/rechts */
  spin: number;
}

/** `info` = zusätzliche Messwerte für die Feedback-Karte (überschreiben die allgemeine Auswertung) */
export type ThrowResult = { ok: true; t: BowlThrow; info?: Partial<ThrowInfo> } | { ok: false; reason: string };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
/** kleine Werte → 0, Rest linear bis 1 */
const dead = (v: number, zone: number) => (Math.abs(v) < zone ? 0 : (v - Math.sign(v) * zone) / (1 - zone));
/** Winkeldifferenz in −180 … 180 */
export const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

const median = (vals: number[]) => {
  const s = [...vals].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};

/**
 * Schwung → Wurf.
 * - Tempo: Spitze der Drehrate (°/s) bzw. der Beschleunigung ohne Schwerkraft während des Schwungs
 * - Richtung: Drehung um die Hochachse (Kompass alpha) zwischen Drücken und Loslassen, etwas Kippen (gamma)
 * - Effet: Drehung des Handgelenks (Drehrate um die Längsachse) kurz vor dem Loslassen
 * `samples` = alle Messwerte zwischen Drücken und Loslassen, chronologisch.
 */
export function swingToThrow(samples: MotionSample[]): ThrowResult {
  if (samples.length < 4) return { ok: false, reason: 'Zu kurz – halten, schwingen, dann loslassen!' };
  const t0 = samples[0].t;
  const tEnd = samples[samples.length - 1].t;
  if (tEnd - t0 < 200) return { ok: false, reason: 'Zu kurz – halten, schwingen, dann loslassen!' };

  // Nur die letzte Sekunde zählt für den Schwung
  const win = samples.filter((s) => s.t >= tEnd - 1000);
  let peakW = 0;
  let peakA = 0;
  for (const s of win) {
    peakW = Math.max(peakW, Math.hypot(s.rotAlpha, s.rotBeta, s.rotGamma));
    peakA = Math.max(peakA, Math.abs(Math.hypot(s.ax, s.ay, s.az) - 9.81));
  }
  if (peakW < 70 && peakA < 2.5) return { ok: false, reason: 'Kein Schwung erkannt – schwing das Handy nach vorn!' };
  const raw = Math.max((peakW - 100) / 520, (peakA - 3) / 22);
  const speed = 0.18 + 0.82 * clamp(raw, 0, 1);

  // Richtung: Mittel der ersten/letzten Messwerte (robuster gegen Ausreißer)
  const head = samples.slice(0, 3);
  const tail = samples.slice(-3);
  let yaw = wrapDeg(median(tail.map((s) => s.alpha)) - median(head.map((s) => s.alpha)));
  if (Math.abs(yaw) > 80) yaw = 0; // Kompass springt (z. B. Handy fast senkrecht) → ignorieren
  let roll = median(tail.map((s) => s.gamma)) - median(head.map((s) => s.gamma));
  if (Math.abs(roll) > 80) roll = 0;
  // alpha wächst bei Drehung nach links → negative Richtung
  const angle = clamp(dead((-yaw / 30) * 0.8 + (roll / 60) * 0.2, 0.08), -1, 1);

  // Effet: Handgelenk-Drehung in den letzten 250 ms
  const rel = samples.filter((s) => s.t >= tEnd - 250);
  const twist = rel.reduce((a, s) => a + s.rotGamma, 0) / Math.max(1, rel.length);
  const spin = clamp(dead(twist / 260, 0.15), -1, 1) * 0.85;

  return { ok: true, t: { speed: r2(speed), angle: r2(angle), spin: r2(spin) } };
}

/** Feedback-Skala zu swingToThrow (gleiche Schwellen: Roh-Stärke vor der Umrechnung in das Tempo) */
export const BOWL_SCALE: SwingScale = {
  level: (s) => Math.max((swingRot(s) - 100) / 520, (swingAcc(s) - 3) / 22),
  windowMs: 1000,
  yawLimit: 80,
};

/** Feedback-Skala zu swipeToThrow: Fingertempo (px/ms) → Roh-Stärke, ausgewertet werden die letzten 120 ms */
export const swipeLevel = (v: number) => (v - 0.35) / 2.2;
export const SWIPE_WINDOW_MS = 120;

export interface SwipePoint {
  x: number;
  y: number;
  t: number;
}

/**
 * Wischgeste → Wurf (Touch-Alternative).
 * - Tempo: Geschwindigkeit am Ende der Geste
 * - Richtung: Winkel von Start zu Ende
 * - Effet: Krümmung der Geste (Bogen nach links → Kurve nach rechts, wie ein Haken)
 */
export function swipeToThrow(pts: SwipePoint[], padH: number): ThrowResult {
  if (pts.length < 2) return { ok: false, reason: 'Nach OBEN wischen!' };
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const up = a.y - b.y;
  if (up < Math.max(50, padH * 0.18)) return { ok: false, reason: 'Länger nach OBEN wischen!' };

  // Tempo aus den letzten ~120 ms
  const tail = pts.filter((p) => p.t >= b.t - 120);
  const p0 = tail[0] ?? a;
  const dt = Math.max(16, b.t - p0.t);
  const v = Math.hypot(b.x - p0.x, b.y - p0.y) / dt; // px/ms
  const speed = 0.18 + 0.82 * clamp((v - 0.35) / 2.2, 0, 1);

  const ang = Math.atan2(dx, up); // rad, positiv = nach rechts
  const angle = clamp(dead(ang / 0.4, 0.06), -1, 1);

  // größte seitliche Abweichung der Bahn von der Sehne (positiv = rechts der Sehne)
  const len = Math.hypot(dx, up);
  let dev = 0;
  for (const p of pts) {
    const d = ((p.x - a.x) * up - (a.y - p.y) * dx) / len;
    if (Math.abs(d) > Math.abs(dev)) dev = d;
  }
  // Bogen nach links (dev < 0) → Bahn endet nach rechts drehend → Haken nach rechts
  const spin = clamp(dead((-dev / len) * 5, 0.1), -1, 1);

  return { ok: true, t: { speed: r2(speed), angle: r2(angle), spin: r2(spin) } };
}

// ================================================================== Bowling: Drall per Handgelenk

/** So viele ms vor dem Loslassen zählt die Handgelenk-Drehung (Vorschwung bis Loslassen) */
export const TWIST_WINDOW_MS = 650;
/** Bis zu so viel Grad gilt der Wurf als gerade (Körperdrehung, Zittern, leicht schräger Schwung) */
export const TWIST_DEAD_DEG = 20;
/** Ab so viel Grad Drehung gibt es vollen Drall */
export const TWIST_FULL_DEG = 100;

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/** „Oben“ als Einheitsvektor im Gerätesystem aus der Lage (deviceorientation beta/gamma, W3C: Z-X'-Y'') */
export function upVector(beta: number, gamma: number): V3 {
  const b = (beta * Math.PI) / 180;
  const g = (gamma * Math.PI) / 180;
  return [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
}

const hasOrientation = (s: MotionSample) => s.alpha !== 0 || s.beta !== 0 || s.gamma !== 0;

/**
 * Drehrate als Vektor im Gerätesystem (°/s, Rechte-Hand-Regel). W3C: x = rotationRate.beta, y = .gamma, z = .alpha.
 * Weil Browser das nicht alle gleich machen (ältere WebKit-Versionen: alpha/beta/gamma = x/y/z), gibt es Kandidaten –
 * `gyroAxes` wählt den, der zur gemessenen Lage passt.
 */
export const GYRO_AXES: ((s: MotionSample) => V3)[] = [
  (s) => [s.rotBeta, s.rotGamma, s.rotAlpha],
  (s) => [s.rotAlpha, s.rotBeta, s.rotGamma],
  (s) => [-s.rotBeta, -s.rotGamma, -s.rotAlpha],
  (s) => [-s.rotAlpha, -s.rotBeta, -s.rotGamma],
];

/**
 * Welche Achsen-Zuordnung der Drehrate passt zu diesem Gerät? Vergleich mit der Lage (deviceorientation): „oben“ im
 * Gerätesystem dreht sich gegen das Handy, d(oben)/dt = oben × ω. Für jeden Kandidaten wird „oben“ über ~0,1 s mit
 * der Drehrate weitergedreht und mit der gemessenen Lage verglichen. Nur wenn ein anderer Kandidat klar besser passt,
 * wird er genommen – sonst W3C (0). Ohne Lage-Daten oder ohne nennenswerte Drehung: W3C.
 */
export function gyroAxes(samples: MotionSample[]): number {
  const err = GYRO_AXES.map(() => 0);
  let used = 0;
  for (let i = 0; i < samples.length - 1; i += 3) {
    const a = samples[i];
    if (!hasOrientation(a)) continue;
    let j = i + 1;
    while (j < samples.length - 1 && samples[j].t - a.t < 100) j++;
    const b = samples[j];
    const start = upVector(a.beta, a.gamma);
    const end = upVector(b.beta, b.gamma);
    // nur Abschnitte, in denen sich die Lage wirklich ändert
    if (Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]) < 0.15) continue;
    used++;
    GYRO_AXES.forEach((axes, m) => {
      let u: V3 = [...start];
      for (let k = i + 1; k <= j; k++) {
        const dt = Math.min(0.05, (samples[k].t - samples[k - 1].t) / 1000);
        const w = axes(samples[k]).map((v) => (v * Math.PI) / 180) as V3;
        u = [u[0] + (u[1] * w[2] - u[2] * w[1]) * dt, u[1] + (u[2] * w[0] - u[0] * w[2]) * dt, u[2] + (u[0] * w[1] - u[1] * w[0]) * dt];
        const l = len3(u);
        u = [u[0] / l, u[1] / l, u[2] / l];
      }
      err[m] += (u[0] - end[0]) ** 2 + (u[1] - end[1]) ** 2 + (u[2] - end[2]) ** 2;
    });
  }
  if (used < 3) return 0;
  const best = err.indexOf(Math.min(...err));
  return err[best] < err[0] * 0.4 ? best : 0;
}

/**
 * Vorzeichen der Beschleunigungswerte: Laut Standard zeigt `accelerationIncludingGravity` in Ruhe nach OBEN
 * (flach liegendes Handy: z = +9,81), manche Geräte (iPhones) liefern es gespiegelt. Über einen Schwung gemittelt
 * zeigt die Kraft, mit der die Hand das Handy hält, immer nach oben → Vergleich mit „oben“ aus der Lage.
 * Ohne Lage-Daten: Standard.
 */
export function accelSign(samples: MotionSample[]): 1 | -1 {
  let sum = 0;
  for (const s of samples) if (hasOrientation(s)) sum += dot([s.ax, s.ay, s.az], upVector(s.beta, s.gamma));
  return sum < 0 ? -1 : 1;
}

/** Drehwinkel des Handgelenks (°) → Drall −1 … 1: Totzone, dann leicht progressiv (kleine Drehung = wenig Drall) */
export function twistToSpin(deg: number): number {
  const a = Math.abs(deg);
  if (a <= TWIST_DEAD_DEG) return 0;
  return r2(Math.sign(deg) * Math.min(1, (a - TWIST_DEAD_DEG) / (TWIST_FULL_DEG - TWIST_DEAD_DEG)) ** 1.2);
}

export interface WristTwist {
  /** Drehung um den Unterarm im Loslass-Fenster (°): + = im Uhrzeigersinn (von der Schulter aus gesehen) = Rechtsdrall */
  deg: number;
  /** Drall −1 (Haken nach links) … 1 (nach rechts) */
  spin: number;
  /** Drehung um die Hochachse ohne den Handgelenk-Anteil (°, + = nach rechts), null = keine Lage-Daten */
  yawDeg: number | null;
  /** Vorzeichen der Beschleunigungswerte dieses Geräts (siehe `accelSign`) */
  accSign: 1 | -1;
  /** Achsen-Zuordnung der Drehrate (Index in `GYRO_AXES`, 0 = W3C) */
  axes: number;
}

/**
 * Handgelenk-Drehung beim Schwung – unabhängig davon, wie das Handy in der Hand liegt:
 * Beim Pendeln zieht der Arm das Handy zur Schulter, die gemessene Kraft (Beschleunigung inkl. Schwerkraft) zeigt
 * also den Arm entlang. Der Schwung selbst dreht um eine Achse quer zum Arm; nur die Drehung UM den Arm ist das
 * Handgelenk. Deshalb: Drehrate auf die Armrichtung projizieren und über das Loslass-Fenster zum Winkel aufsummieren.
 * Die Richtung (Drehung um die Hochachse) rechnet den Handgelenk-Anteil heraus – Drall verzieht nicht mehr das Zielen.
 */
export function wristTwist(samples: MotionSample[], windowMs = TWIST_WINDOW_MS): WristTwist {
  const n = samples.length;
  if (n < 2) return { deg: 0, spin: 0, yawDeg: null, accSign: 1, axes: 0 };
  const sign = accelSign(samples);
  const axes = gyroAxes(samples);
  const omega = GYRO_AXES[axes];
  const orient = samples.some(hasOrientation);
  const tEnd = samples[n - 1].t;
  const s0 = samples[0];
  let f: V3 = [sign * s0.ax, sign * s0.ay, sign * s0.az];
  let deg = 0;
  // Drehung um die Hochachse vor bzw. im Loslass-Fenster (+ = nach links, wie alpha)
  let yawPre = 0;
  let yawWin = 0;
  for (let i = 1; i < n; i++) {
    const s = samples[i];
    const dt = Math.min(0.05, Math.max(0, (s.t - samples[i - 1].t) / 1000));
    // Kraft leicht geglättet (~40 ms) – zeigt von der Hand zur Schulter
    const k = Math.min(1, (dt * 1000) / 40);
    f = [f[0] + (sign * s.ax - f[0]) * k, f[1] + (sign * s.ay - f[1]) * k, f[2] + (sign * s.az - f[2]) * k];
    const fl = len3(f);
    const w = omega(s);
    // Armrichtung Schulter → Hand; ohne nennenswerte Kraft (freier Fall, Messlücke) keine Aussage
    const arm: V3 | null = fl > 3 ? [-f[0] / fl, -f[1] / fl, -f[2] / fl] : null;
    const along = arm ? dot(w, arm) : 0;
    const inWin = s.t >= tEnd - windowMs;
    if (inWin) deg += along * dt;
    if (orient) {
      const up = upVector(s.beta, s.gamma);
      // Drehung um die Hochachse ohne den Anteil ums Handgelenk
      const yr = (dot(w, up) - (arm ? along * dot(arm, up) : 0)) * dt;
      if (inWin) yawWin += yr;
      else yawPre += yr;
    }
  }
  // Wer beim Loslassen kräftig dreht, zielt nicht gleichzeitig: Schiebt der Arm beim Schwung kräftig mit, zeigt die
  // Kraft nicht genau den Arm entlang und ein Teil der Drehung landet sonst in der Richtung
  const yaw = yawPre + yawWin * clamp(1 - Math.abs(deg) / 45, 0, 1);
  return { deg: Math.round(deg), spin: twistToSpin(deg), yawDeg: orient ? Math.round(-yaw) : null, accSign: sign, axes };
}

/**
 * Bowling-Schwung → Wurf: Tempo wie `swingToThrow`, Richtung = Drehung um die Hochachse OHNE Handgelenk,
 * Drall = Handgelenk-Drehung im Loslass-Fenster (`wristTwist`). Boule/Angeln nutzen weiter `swingToThrow`.
 */
export function bowlSwingToThrow(samples: MotionSample[]): ThrowResult {
  const base = swingToThrow(samples);
  if (!base.ok) return base;
  const tw = wristTwist(samples);
  // Richtung: volle Abweichung bei 37,5° Drehung (wie bisher), ohne Lage-Daten geradeaus
  const angle = tw.yawDeg === null ? 0 : clamp(dead(tw.yawDeg / 37.5, 0.08), -1, 1);
  return { ok: true, t: { speed: base.t.speed, angle: r2(angle), spin: tw.spin }, info: { twistDeg: tw.deg, yawDeg: tw.yawDeg } };
}

/** Wischgeste: Krümmung (größte Abweichung von der Sehne / Länge) ab hier Drall … */
export const CURVE_DEAD = 0.07;
/** … und ab hier voller Drall */
export const CURVE_FULL = 0.25;

/**
 * Bowling-Wischer → Wurf: wie `swipeToThrow`, aber der Bogen gibt deutlich spürbaren Drall – mit Totzone, damit der
 * natürliche Daumen-Bogen beim Wischen noch keinen Haken macht. Bogen nach rechts (wie die Bahn einer Kugel, die nach
 * links biegt) = Linksdrall, Bogen nach links = Rechtsdrall.
 */
export function bowlSwipeToThrow(pts: SwipePoint[], padH: number): ThrowResult {
  const base = swipeToThrow(pts, padH);
  if (!base.ok) return base;
  const curve = swipeCurve(pts);
  const a = Math.abs(curve);
  const spin = a <= CURVE_DEAD ? 0 : -Math.sign(curve) * Math.min(1, (a - CURVE_DEAD) / (CURVE_FULL - CURVE_DEAD));
  return { ok: true, t: { ...base.t, spin: r2(spin) }, info: { curve: r2(curve) } };
}

/** Krümmung einer Wischgeste: größte seitliche Abweichung von der Sehne geteilt durch ihre Länge (+ = Bogen nach rechts) */
export function swipeCurve(pts: SwipePoint[]): number {
  if (pts.length < 3) return 0;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const up = a.y - b.y;
  const len = Math.hypot(dx, up);
  if (len < 1) return 0;
  let dev = 0;
  for (const p of pts) {
    const d = ((p.x - a.x) * up - (a.y - p.y) * dx) / len;
    if (Math.abs(d) > Math.abs(dev)) dev = d;
  }
  return dev / len;
}
