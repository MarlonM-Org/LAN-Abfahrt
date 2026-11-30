/**
 * Tests ohne Browser für den Bowling-Drall:
 * - Handgelenk-Erkennung mit synthetischen Sensor-Folgen aus einem Arm-Pendel (Schulter, Arm 65 cm, Handy in der
 *   Hand in fünf Haltungen): gerader Schwung = kein Drall (auch hart, schräge Schwungebene, Körperdrehung),
 *   Drehung gegen/im Uhrzeigersinn = Links-/Rechtsdrall, Stärke steigt mit dem Drehwinkel, gespiegelte
 *   Beschleunigung (iPhone) und fehlende Lage-Daten, Richtung bleibt trotz Drall gerade, Zielen per Drehung geht noch
 * - Wischgeste: natürlicher Daumen-Bogen = kein Drall, deutlicher Bogen = Drall in die richtige Richtung
 * - Physik: Drall biegt die Kugel in die richtige Richtung um den erwarteten Versatz (leicht wenig, voll ≈ halbe
 *   Bahnbreite), erst nach der Rutschphase; Treffer in die Pocket mit Drall bringen mehr Strikes als gerade
 * - Spiel: der Drall kommt beim TV an (`last.spin`)
 * Aufruf: `npm run test:bowling`
 */
import type { MotionSample } from '../client/controller/motion';
import {
  type SwipePoint,
  TWIST_DEAD_DEG,
  accelSign,
  bowlSwingToThrow,
  bowlSwipeToThrow,
  swingToThrow,
  swipeToThrow,
  wristTwist,
} from '../client/controller/bowlingThrow';
import { BOWL, POCKET_X, aimFor, ballPath, hookOffset } from '../shared/bowling';
import { BowlingGame, simulateThrow } from '../server/bowling';
import type { MiniCtx } from '../server/minigame';
import type { BowlingState } from '../shared/types';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};
let seed = 4711;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

// ================================================================== Arm-Pendel → Sensorwerte

type M3 = number[][];
type V3 = [number, number, number];
const mul = (A: M3, B: M3): M3 => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const tr = (A: M3): M3 => [0, 1, 2].map((i) => [A[0][i], A[1][i], A[2][i]]);
const mv = (A: M3, v: V3): V3 => [0, 1, 2].map((i) => A[i][0] * v[0] + A[i][1] * v[1] + A[i][2] * v[2]) as V3;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const Rx = (a: number): M3 => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Ry = (a: number): M3 => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Rz = (a: number): M3 => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
/** Matrix aus Spalten (= wohin die Geräteachsen x, y, z in der Hand zeigen) */
const cols = (x: V3, y: V3, z: V3): M3 => [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];

/**
 * Welt: X rechts, Y nach vorn (zu den Pins), Z oben. Hand-System bei hängendem Arm: Arm zeigt nach −Z.
 * Haltungen = wohin die Geräteachsen (x rechts am Display, y zur Oberkante, z aus dem Display) in der Hand zeigen.
 */
const GRIPS: Record<string, M3> = {
  'Oberkante zu den Fingern, Display nach vorn': cols([1, 0, 0], [0, 0, -1], [0, 1, 0]),
  'Oberkante zu den Fingern, Display zum Bein': cols([-1, 0, 0], [0, 0, -1], [0, -1, 0]),
  'flach wie ein Tablett': cols([1, 0, 0], [0, 1, 0], [0, 0, 1]),
  'quer in der Hand': cols([0, 0, -1], [1, 0, 0], [0, -1, 0]),
  'schief gegriffen': mul(mul(Rx(0.6), Ry(-0.45)), cols([1, 0, 0], [0, 0, -1], [0, 1, 0])),
};
const GRIP0 = GRIPS['Oberkante zu den Fingern, Display nach vorn'];

/** Frei schwingendes Pendel (Arm 65 cm) ab −60° aus der Ruhe: Winkel je ms */
const PEND: number[] = (() => {
  const out: number[] = [];
  let p = -Math.PI / 3;
  let v = 0;
  for (let k = 0; k < 20000; k++) {
    if (k % 10 === 0) out.push(p);
    v += -(9.81 / 0.65) * Math.sin(p) * 0.0001;
    p += v * 0.0001;
  }
  return out;
})();
const PEND_REL = PEND.findIndex((p) => p >= Math.PI / 6);

interface SwingOpts {
  /** Vorschwung als freies Pendel (sonst gleichmäßig durchgezogen – der Arm schiebt mit) */
  pend?: boolean;
  grip?: M3;
  /** Drehung des Handgelenks (°) beim Loslassen: + = gegen den Uhrzeigersinn von der Schulter aus (= Linksdrall) */
  twist?: number;
  /** Dauer der Drehung (ms) … */
  twistMs?: number;
  /** … endet so viele ms vor dem Loslassen */
  twistEnd?: number;
  /** Vorschwung vom Umkehrpunkt bis zum Loslassen (ms) – kürzer = härter */
  fwdMs?: number;
  /** Schwungebene seitlich gekippt (°) */
  tilt?: number;
  /** Körper dreht sich während des Schwungs um die Hochachse (°, + = nach links) */
  body?: number;
  /** gespiegelte Beschleunigung (wie iPhones) */
  mirrored?: boolean;
  /** keine deviceorientation-Daten */
  noOrient?: boolean;
  /** Drehrate anders zugeordnet: 1 = alpha/beta/gamma als x/y/z (ältere WebKit), 2 = gespiegelt */
  gyro?: 0 | 1 | 2;
  /** Rauschen (Kreisel °/s, Beschleunigung m/s²) */
  noise?: number;
}

/** Ein kompletter Wurf: Knopf drücken, ausholen, nach vorn schwingen, (Handgelenk drehen,) loslassen */
function swing(o: SwingOpts = {}): MotionSample[] {
  const G = o.grip ?? GRIP0;
  const hold = 300;
  const back = 500;
  // Vorschwung von −60° bis +90° (Ausschwingen); losgelassen wird mitten in der Bewegung bei ≈ +30°
  const REL = Math.acos(1 - 2 * 0.6) / Math.PI;
  const fwdFull = (o.fwdMs ?? 420) / REL;
  const T = hold + back + (o.pend ? PEND_REL : (o.fwdMs ?? 420));
  const twistMs = o.twistMs ?? 300;
  const twistEnd = T - (o.twistEnd ?? 50);
  const L = 0.65;
  const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : (1 - Math.cos(Math.PI * u)) / 2);
  const phi = (t: number) =>
    t < hold
      ? rad(10)
      : t < hold + back
        ? rad(10 - 70 * ease((t - hold) / back))
        : o.pend
          ? PEND[Math.min(PEND.length - 1, Math.round(t - hold - back))]
          : rad(-60 + 150 * ease((t - hold - back) / fwdFull));
  const psi = (t: number) => rad((o.twist ?? 0) * ease((t - (twistEnd - twistMs)) / twistMs));
  const yawB = (t: number) => rad((o.body ?? 0) * ease(t / T));
  const R = (t: number) => mul(mul(mul(mul(Rz(yawB(t)), Ry(rad(o.tilt ?? 0))), Rx(phi(t))), Rz(psi(t))), G);
  // Handy sitzt etwas neben der Unterarm-Achse
  const pos = (t: number): V3 => mv(mul(mul(mul(Rz(yawB(t)), Ry(rad(o.tilt ?? 0))), Rx(phi(t))), Rz(psi(t))), [0.02, 0.03, -L]);
  const h = 1; // ms
  const out: MotionSample[] = [];
  const nz = o.noise ?? 1;
  for (let t = 0; t <= T + 0.01; t += 1000 / 60) {
    const Rt = R(t);
    const p0 = pos(t - h);
    const p1 = pos(t);
    const p2 = pos(t + h);
    const acc = [0, 1, 2].map((i) => (p2[i] - 2 * p1[i] + p0[i]) / (h / 1000) ** 2) as V3;
    // gemessene Kraft (W3C: in Ruhe nach oben) im Gerätesystem
    const f = mv(tr(Rt), [acc[0], acc[1], acc[2] + 9.81]);
    const dR = mul(tr(R(t - h)), R(t + h));
    const w = [(dR[2][1] - dR[1][2]) / 2, (dR[0][2] - dR[2][0]) / 2, (dR[1][0] - dR[0][1]) / 2].map((v) => deg(v / ((2 * h) / 1000)));
    const up = mv(tr(Rt), [0, 0, 1]);
    const yw = mv(Rt, [0, 1, 0]);
    const sg = o.mirrored ? -1 : 1;
    out.push({
      alpha: o.noOrient ? 0 : (deg(Math.atan2(-yw[0], yw[1])) + 360) % 360,
      beta: o.noOrient ? 0 : deg(Math.asin(Math.max(-1, Math.min(1, up[1])))),
      gamma: o.noOrient ? 0 : deg(Math.atan2(-up[0], up[2])),
      ax: sg * f[0] + gauss() * 0.3 * nz,
      ay: sg * f[1] + gauss() * 0.3 * nz,
      az: sg * f[2] + gauss() * 0.3 * nz,
      ...(o.gyro === 1
        ? { rotAlpha: w[0], rotBeta: w[1], rotGamma: w[2] }
        : o.gyro === 2
          ? { rotBeta: -w[0], rotGamma: -w[1], rotAlpha: -w[2] }
          : { rotBeta: w[0] + gauss() * 3 * nz, rotGamma: w[1] + gauss() * 3 * nz, rotAlpha: w[2] + gauss() * 3 * nz }),
      t: 10_000 + t,
    });
  }
  return out;
}

const spinOf = (s: MotionSample[]) => {
  const r = bowlSwingToThrow(s);
  return r.ok ? r.t.spin : NaN;
};

// ================================================================== Handgelenk

console.log('Handgelenk-Drehung (Sensor):');
{
  // Plausibilität des Generators: Schwung erkannt, Spitze der Drehrate im üblichen Bereich
  const s = swing();
  const peak = Math.max(...s.map((m) => Math.hypot(m.rotAlpha, m.rotBeta, m.rotGamma)));
  const r = bowlSwingToThrow(s);
  check(r.ok && r.t.speed > 0.3 && peak > 250 && peak < 500, `normaler Schwung: Spitze ${Math.round(peak)} °/s → Tempo ${r.ok ? r.t.speed : '-'}`);
  check(accelSign(s) === 1 && accelSign(swing({ mirrored: true })) === -1, 'Vorzeichen der Beschleunigung wird erkannt (Standard / gespiegelt wie iPhone)');

  for (const pend of [false, true]) {
    console.log(pend ? '  Arm pendelt frei:' : '  Arm schiebt beim Schwung mit:');
    for (const [name, grip] of Object.entries(GRIPS)) {
      const straight = wristTwist(swing({ grip, pend }));
      const left = wristTwist(swing({ grip, pend, twist: 70 }));
      const right = wristTwist(swing({ grip, pend, twist: -70 }));
      check(
        straight.spin === 0 && Math.abs(straight.deg) < TWIST_DEAD_DEG / 2 && left.spin < -0.3 && right.spin > 0.3 && Math.abs(left.deg + 70) < 12 && Math.abs(right.deg - 70) < 12,
        `${name}: gerade ${straight.deg}° → kein Drall · ↺ 70° → ${left.deg}° (${left.spin}) · ↻ 70° → ${right.deg}° (${right.spin})`,
      );
    }
    const twisted = [70, -70, 100, -100].map((a) => bowlSwingToThrow(swing({ pend, twist: a })));
    check(twisted.every((r) => r.ok && Math.abs(r.t.angle) < 0.15), `mit Drall bleibt die Richtung gerade (${twisted.map((r) => (r.ok ? r.t.angle : '-')).join(' ')})`);
    const tilted = wristTwist(swing({ pend, tilt: 12 }));
    check(tilted.spin === 0, `Schwungebene 12° schräg → ${tilted.deg}°, kein Drall`);
  }

  const hard = wristTwist(swing({ fwdMs: 200 }));
  const hardPeak = Math.max(...swing({ fwdMs: 200 }).map((m) => Math.hypot(m.rotAlpha, m.rotBeta, m.rotGamma)));
  check(hard.spin === 0, `harter Schwung (${Math.round(hardPeak)} °/s) ohne Drehung → ${hard.deg}°, kein Drall`);
  const tilted = wristTwist(swing({ tilt: 12 }));
  const tiltedGrip = wristTwist(swing({ tilt: -12, grip: GRIPS['schief gegriffen'] }));
  check(tilted.spin === 0 && tiltedGrip.spin === 0, `Schwungebene 12° schräg → ${tilted.deg}° / ${tiltedGrip.deg}°, kein Drall`);
  const turn = wristTwist(swing({ body: 12 }));
  check(turn.spin === 0, `Körper dreht sich beim Schwung um 12° → ${turn.deg}°, kein Drall`);
  const noisy = [1, 2, 3, 4, 5, 6].map(() => wristTwist(swing({ noise: 3 })).spin);
  check(noisy.every((v) => v === 0), 'starkes Rauschen ohne Drehung → nie Drall');

  // Stärke steigt mit dem Drehwinkel – in beide Richtungen
  const angles = [10, 30, 45, 60, 80, 100, 130];
  const ls = angles.map((a) => spinOf(swing({ twist: a })));
  const rs = angles.map((a) => spinOf(swing({ twist: -a })));
  const mono = (v: number[]) => v.every((x, i) => i === 0 || x >= v[i - 1]);
  check(
    ls[0] === 0 && rs[0] === 0 && mono(rs) && mono(ls.map((v) => -v)) && rs[rs.length - 1] === 1 && ls[ls.length - 1] === -1,
    `Drall nach Drehwinkel ${angles.join('/')}°: ↻ ${rs.join(' ')} · ↺ ${ls.join(' ')}`,
  );
  check(rs[2] > 0 && rs[2] < 0.4 && rs[4] > 0.55, `leichte Drehung (45°) = wenig Drall (${rs[2]}), kräftige (80°) = viel (${rs[4]})`);

  // schnelle und langsame Drehung zählen gleich (Winkel statt Drehrate)
  const fast = spinOf(swing({ twist: -70, twistMs: 120 }));
  const slow = spinOf(swing({ twist: -70, twistMs: 550 }));
  check(Math.abs(fast - slow) < 0.12 && fast > 0.4, `schnelle (120 ms) und langsame (550 ms) Drehung um 70° → ${fast} / ${slow}`);
  // Drehung beim Ausholen (lange vor dem Loslassen) zählt nicht
  const early = spinOf(swing({ twist: -70, twistMs: 200, twistEnd: 800 }));
  check(early === 0, `Drehung lange vor dem Loslassen → ${early}`);

  // gespiegelte Beschleunigung (iPhone) und fehlende Lage-Daten: gleiches Ergebnis
  for (const grip of [GRIP0, GRIPS['quer in der Hand']]) {
    const mir = [spinOf(swing({ grip, twist: 70, mirrored: true })), spinOf(swing({ grip, twist: -70, mirrored: true }))];
    const nor = [spinOf(swing({ grip, twist: 70, noOrient: true })), spinOf(swing({ grip, twist: -70, noOrient: true }))];
    check(mir[0] < -0.3 && mir[1] > 0.3 && nor[0] < -0.3 && nor[1] > 0.3, `gespiegelt: ${mir.join(' / ')} · ohne Lage-Daten: ${nor.join(' / ')}`);
  }

  // Drehrate anders zugeordnet (alpha/beta/gamma = x/y/z bzw. gespiegelt): wird an der Lage erkannt
  for (const gyro of [1, 2] as const) {
    const tw = [70, -70, 0].map((a) => wristTwist(swing({ gyro, twist: a, pend: true })));
    check(
      tw.every((t) => t.axes === gyro) && tw[0].spin < -0.3 && tw[1].spin > 0.3 && tw[2].spin === 0,
      `Drehrate ${gyro === 1 ? 'als x/y/z zugeordnet' : 'gespiegelt'} → erkannt (${tw.map((t) => t.axes).join('/')}), Drall ${tw.map((t) => t.spin).join(' / ')}`,
    );
  }
  check([0, 70, -70].every((a) => wristTwist(swing({ twist: a })).axes === 0 && wristTwist(swing({ twist: a, noise: 3 })).axes === 0), 'W3C-Zuordnung bleibt (auch verrauscht)');

  // Richtung: Drall verzieht das Zielen nicht mehr (siehe oben), Drehen des ganzen Körpers zielt weiterhin
  const oldWay = swingToThrow(swing({ twist: 70, grip: GRIPS['flach wie ein Tablett'] }));
  console.log(`       (zum Vergleich alte Umrechnung, gleiche Drehung: Richtung ${oldWay.ok ? oldWay.t.angle : '-'}, Effet ${oldWay.ok ? oldWay.t.spin : '-'})`);
  const aimL = bowlSwingToThrow(swing({ body: 30, tilt: 0 }));
  const aimR = bowlSwingToThrow(swing({ body: -30 }));
  check(aimL.ok && aimR.ok && aimL.t.angle < -0.1 && aimR.t.angle > 0.1, `Körper nach links/rechts gedreht → Richtung ${aimL.ok ? aimL.t.angle : '-'} / ${aimR.ok ? aimR.t.angle : '-'}`);
  const info = bowlSwingToThrow(swing({ twist: -60 }));
  check(info.ok && info.info?.twistDeg !== undefined && info.info.twistDeg > 45, `Feedback bekommt den Drehwinkel (${info.ok ? info.info?.twistDeg : '-'}°)`);
}

// ================================================================== Wischgeste

console.log('Wischgeste:');
/** Wischer von unten nach oben über `h` px; `bow` = Ausbeulung (px, + = nach rechts) */
function swipe(bow: number, h = 300, ms = 220, slant = 0): SwipePoint[] {
  const pts: SwipePoint[] = [];
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    pts.push({ x: 200 + slant * u + bow * 4 * u * (1 - u), y: 500 - h * u, t: 1000 + ms * u ** 1.4 });
  }
  return pts;
}
{
  const spin = (bow: number) => {
    const r = bowlSwipeToThrow(swipe(bow), 420);
    return r.ok ? r.t.spin : NaN;
  };
  // Daumen-Bogen beim Wischen: Radius ~8 cm, Sehne ~6 cm → Ausbeulung ≈ 10 % der Länge
  check(spin(0) === 0 && spin(18) === 0 && spin(-18) === 0, `gerade und natürlicher Daumen-Bogen (6 %) → kein Drall (${spin(18)})`);
  check(spin(45) < -0.3 && spin(-45) > 0.3, `Bogen nach rechts (15 %) → Linksdrall ${spin(45)} · nach links → Rechtsdrall ${spin(-45)}`);
  check(spin(90) === -1 && spin(-90) === 1, `starker Bogen (30 %) → voller Drall (${spin(90)} / ${spin(-90)})`);
  check(spin(30) > spin(45) && spin(45) > spin(70), `Drall steigt mit dem Bogen (${spin(30)} → ${spin(45)} → ${spin(70)})`);
  const old = swipeToThrow(swipe(45), 420);
  const neu = bowlSwipeToThrow(swipe(45), 420);
  check(old.ok && neu.ok && old.t.speed === neu.t.speed && old.t.angle === neu.t.angle, 'Tempo und Richtung wie beim allgemeinen Wischer (Boule unverändert)');
  check(neu.ok && neu.info?.curve !== undefined && neu.info.curve > 0.1, `Feedback bekommt die Krümmung (${neu.ok ? neu.info?.curve : '-'})`);
}

// ================================================================== Physik

console.log('Physik:');
const FULL = Array(10).fill(true);
{
  const at = (spin: number, speed = 0.5) => hookOffset(spin, speed);
  check(at(0) === 0, 'ohne Drall rollt die Kugel geradeaus');
  check(at(1) > 45 && at(1) < 75 && at(-1) < -45 && at(-1) > -75, `voller Drall: ${at(1).toFixed(0)} cm nach rechts / ${at(-1).toFixed(0)} cm nach links (halbe Bahnbreite = ${BOWL.LANE_HALF} cm)`);
  check(Math.abs(at(0.25)) < 20 && at(0.25) > 5, `leichter Drall (0,25): nur ${at(0.25).toFixed(0)} cm`);
  check(at(1, 0.2) > at(1, 0.9), `langsame Kugel biegt stärker als schnelle (${at(1, 0.2).toFixed(0)} / ${at(1, 0.9).toFixed(0)} cm)`);
  const p = ballPath({ start: 0, speed: 0.6, angle: 0, spin: 1 }, 50);
  const xAt = (y: number) => p.pts.find((q) => q.y >= y)?.x ?? NaN;
  check(Math.abs(xAt(400)) < 0.5 && xAt(900) > 0.5 && xAt(900) < xAt(1400) / 4, `erst Rutschen, dann Haken (x bei 4 m ${xAt(400).toFixed(1)}, 9 m ${xAt(900).toFixed(1)}, 14 m ${xAt(1400).toFixed(1)} cm)`);
  // Simulation = Vorschau (gleiche Schritte bis zu den Pins)
  const sim = simulateThrow({ start: 0.3, speed: 0.6, angle: -0.2, spin: -0.7 }, FULL);
  const pre = ballPath({ start: 0.3, speed: 0.6, angle: -0.2, spin: -0.7 });
  const b = sim.track.ball;
  let simX = NaN;
  for (let i = 0; i < b.length; i += 2) if (b[i + 1] >= BOWL.PIN_Y - 40) {
    simX = b[i];
    break;
  }
  const preX = pre.pts.find((q) => q.y >= BOWL.PIN_Y - 40)?.x ?? NaN;
  check(Math.abs(simX - preX) < 3, `Simulation und Vorschau stimmen überein (${simX} / ${preX.toFixed(1)} cm vor den Pins)`);
  for (const spin of [-0.6, 0.6]) {
    const r = simulateThrow({ start: 0, speed: 0.6, angle: 0, spin }, FULL);
    const xs = r.track.ball.filter((_, i) => i % 2 === 0);
    const last = xs[xs.findIndex((_, i) => r.track.ball[i * 2 + 1] >= BOWL.PIN_Y - 40)];
    check(Math.sign(last) === Math.sign(spin) && Math.abs(last) > 20, `Drall ${spin > 0 ? 'rechts' : 'links'} → Kugel kommt bei ${last} cm an`);
  }
  const gut = simulateThrow({ start: 0.9, speed: 0.5, angle: 0, spin: 1 }, FULL);
  check(gut.track.gutterAt >= 0 && gut.down.every((d) => !d), 'zu viel Drall Richtung Rand → Rinne');

  // Pocket: Start/Richtung so wählen, dass die Kugel bei x ankommt (Drall links = von rechts in die 1-3-Pocket)
  const launch = aimFor;
  const strikeRate = (spin: number, xs: number[], speeds: number[]) => {
    let n = 0;
    let s = 0;
    for (const x of xs) {
      for (const speed of speeds) {
        const l = launch(spin, speed, x);
        if (!l) continue;
        n++;
        if (simulateThrow({ ...l, speed, spin }, FULL).down.every(Boolean)) s++;
      }
    }
    return n ? s / n : 0;
  };
  // Bots: jeder Drall bis 0,85 bei jedem Tempo erreicht die Pocket, ohne vorher in die Rinne zu fallen
  let reach = 0;
  let total = 0;
  for (const spin of [-0.85, -0.6, -0.3, 0.3, 0.6, 0.85]) {
    for (const speed of [0.45, 0.7, 0.95]) {
      total++;
      if (launch(spin, speed, -Math.sign(spin) * POCKET_X)) reach++;
    }
  }
  check(reach === total, `Pocket mit Drall 0,3–0,85 erreichbar (${reach}/${total}, Bots zielen so)`);
  const xs: number[] = [];
  for (let x = POCKET_X - 3.5; x <= POCKET_X + 3.5; x += 0.5) xs.push(x);
  const speeds = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  const straight = strikeRate(0, xs, speeds);
  const hooks = [-0.5, -0.7, -0.9].map((s) => strikeRate(s, xs, speeds));
  const mirror = strikeRate(0.7, xs.map((x) => -x), speeds);
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  check(
    hooks.every((h) => h > straight + 0.1) && mirror > straight + 0.1,
    `Pocket getroffen (x = ${POCKET_X} ± 3,5 cm, ${xs.length * speeds.length} Würfe je Art): gerade ${pct(straight)} Strikes · Linksdrall 0,5/0,7/0,9 ${hooks.map(pct).join('/')} · Rechtsdrall in die 1-2-Pocket ${pct(mirror)}`,
  );
  // Mit Streuung wie ein Mensch (Start ±3 cm, Richtung, Drall ±0,06): Drall in die Pocket lohnt sich
  const human = (spin: number, n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const speed = 0.45 + rnd() * 0.45;
      const l = launch(spin, speed, spin ? POCKET_X : 5)!;
      const r = simulateThrow({ start: l.start + (gauss() * 3) / BOWL.START_X, angle: l.angle + gauss() * 0.03, speed, spin: spin ? spin + gauss() * 0.06 : 0 }, FULL);
      if (r.down.every(Boolean)) s++;
    }
    return s / n;
  };
  seed = 2024;
  const hs = human(0, 400);
  seed = 2024;
  const hh = human(-0.75, 400);
  check(hh > hs + 0.04, `mit Streuung (400 Würfe): gerade auf den Strike-Punkt ${pct(hs)} · mit Linksdrall in die Pocket ${pct(hh)}`);
}

// ================================================================== Spiel

console.log('Spiel:');
{
  const timers: { at: number; fn: () => void }[] = [];
  let vnow = 0;
  const realNow = Date.now;
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  Date.now = () => vnow;
  (globalThis as unknown as { setTimeout: unknown }).setTimeout = (fn: () => void, ms = 0) => {
    const t = { at: vnow + ms, fn };
    timers.push(t);
    return t;
  };
  (globalThis as unknown as { clearTimeout: unknown }).clearTimeout = (t: unknown) => {
    const i = timers.indexOf(t as (typeof timers)[number]);
    if (i >= 0) timers.splice(i, 1);
  };
  const advance = (ms: number) => {
    const end = vnow + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      vnow = t.at;
      t.fn();
    }
    vnow = end;
  };
  let done = false;
  const ctx = {
    onChange: () => {},
    finish: () => void (done = true),
    nameOf: (id: string) => id,
    isConnected: () => true,
  } as unknown as MiniCtx;
  const g = new BowlingGame(['a', 'b'], ctx);
  const st = () => (g.snapshot() as { state: BowlingState }).state;
  g.skip();
  const seen: number[] = [];
  for (let k = 0; k < 40 && !done; k++) {
    const s = st();
    if (s.sub === 'aim') {
      const spin = k % 2 ? -0.6 : 0;
      g.input(s.turn, 'throw', { seq: s.aimSeq, start: spin ? 0.6 : 0.15, speed: 0.6, angle: 0, spin });
      const roll = st().last;
      if (roll) seen.push(roll.spin);
    }
    advance(9000);
  }
  check(done, 'komplettes Spiel läuft bis zum Ergebnis');
  check(seen.includes(-0.6) && seen.includes(0), `Drall des Wurfs kommt beim TV an (${[...new Set(seen)].join(', ')})`);
  g.dispose();
  Date.now = realNow;
  globalThis.setTimeout = realSet;
  globalThis.clearTimeout = realClear;
}

console.log(failed ? `\n${failed} FEHLER` : '\nAlles ok');
process.exit(failed ? 1 : 0);
