/**
 * Gipfelsturm: Sprung-Planer für Bots und Tests. Rechnet mit genau der Physik des Servers (`klStep`), wie man von
 * einer Plattform auf eine andere kommt: hinlaufen (Absprung-Bereich), Stick-Richtung, SPRUNG so lange halten,
 * optional Hechtsprung nach … ms – oder einfach von der Kante laufen bzw. die Leiter hoch.
 *
 * Ein Plan gilt nur, wenn er auch mit etwas Ungenauigkeit klappt (Absprung ±3 px, Hechtsprung ±15 ms, fahrende
 * Plattformen ± `PHASE_TOL` ms) und man nach der Landung (Stick los, Bauchlandung, Eis) auf der Ziel-Plattform bleibt.
 * Ergebnisse werden pro Karte und Plattform-Paar zwischengespeichert (Bots im selben Prozess teilen sich den Cache).
 */
import { KL, KL_EV, type KlBody, type KlMap, type KlPlat, klBody, klPendulumAt, klPlatOffset, klPlatX, klPlatY, klStep, klSweeperAngle } from './kletter';

export interface KlPlan {
  kind: 'jump' | 'walk' | 'ladder';
  from: number;
  to: number;
  /** Absprung-Bereich (Füße x): absolut bzw. bei fahrender Start-Plattform relativ zu ihrer linken Kante */
  xa: number;
  xb: number;
  dir: -1 | 0 | 1;
  /** SPRUNG gehalten (ms, 0 = kein Sprung) und Hechtsprung so lange nach dem Druck (−1 = keiner) */
  hold: number;
  dive: number;
  /** Fahrende Plattform beteiligt: Druck soll zu dieser Zeit in der Periode ankommen */
  phase?: number;
  period?: number;
  ladder?: number;
  /** Landung so lange nach dem Druck (ms) – dann Stick loslassen */
  land: number;
  score: number;
  /** Fahrende Plattform: weitere brauchbare Zeitpunkte in der Periode (je eigener Absprung-Bereich) */
  alts?: KlPlan[];
}

const HOLDS = [90, 140, 200, 260, 330];
const DIVES = [-1, 160, 230, 300, 370];
const X_STEP = 3;
const PHASES = 10;
/** Spielzeit, ab der der Planer rechnet (ein Vielfaches jeder Periode wird für fahrende Plattformen addiert) */
const T_BASE = 100_000;
/** Fahrende Plattformen: so viel früher/später darf der Druck ankommen */
export const PHASE_TOL = 80;
/** Nach der Landung: so lange (ms) muss man auf der Plattform bleiben (Stick los, rutschen) */
const SETTLE_MS = 450;

/** Bewegliche Plattform? (Planen braucht dann die Zeit) */
const moving = (p: KlPlat) => !!p.move;

interface Sim {
  land: number;
  x: number;
  ms: number;
  /** Abstand zur nächsten Kante nach dem Ausrutschen (px) */
  margin: number;
}

/**
 * Einen Sprung durchrechnen: Figur steht bei x auf Plattform `from` (Spielzeit t0), Druck kommt bei t0 an.
 * `hold` 0 = nicht springen, nur in `dir` laufen. Liefert die Landung (−1 = daneben/zurück).
 */
export function klSimJump(map: KlMap, from: number, x: number, t0: number, dir: -1 | 0 | 1, hold: number, dive: number, near?: readonly number[]): Sim {
  const fail: Sim = { land: -1, x, ms: 0, margin: 0 };
  const p = map.plats[from];
  const b = klBody(x, klPlatY(p, t0), from);
  // Auf dem Förderband steht man still, indem man dagegen läuft
  if (p.belt) b.vx = -p.belt;
  b.sx = dir;
  if (dir) b.face = dir;
  if (hold > 0) {
    b.queued = t0;
    b.held = true;
  }
  const y0 = b.y;
  let t = t0;
  let left = false;
  let dived = dive < 0;
  for (let i = 0; i < 360; i++) {
    t += KL.STEP_MS;
    if (b.held && t - t0 >= hold) b.held = false;
    if (!dived && t - t0 >= dive) {
      if (b.ground >= 0) return fail;
      b.queued = t;
      dived = true;
    }
    const ev = klStep(b, map, t, near ? { near } : undefined);
    if (ev & KL_EV.OUT || b.y > y0 + 260 || b.ladder >= 0) return fail;
    if (b.ground < 0) left = true;
    else if (left) {
      // Hechtsprung-Druck kam zu knapp vor der Landung → wäre ein neuer Sprung
      if (b.queued || b.ground === from) return fail;
      const land = b.ground;
      const ms = t - t0;
      return settle(map, b, t, land, ms, near);
    }
  }
  return fail;
}

/** Nach der Landung: Stick los, ausrutschen lassen – bleibt man auf der Plattform? */
function settle(map: KlMap, b: KlBody, t: number, land: number, ms: number, near?: readonly number[]): Sim {
  b.sx = 0;
  b.held = false;
  for (let i = 0; i < SETTLE_MS / KL.STEP_MS; i++) {
    t += KL.STEP_MS;
    klStep(b, map, t, near ? { near } : undefined);
    if (b.ground !== land) return { land: -1, x: b.x, ms, margin: 0 };
  }
  const [x0, x1] = klPlatX(map.plats[land], t);
  return { land, x: b.x, ms, margin: Math.min(b.x - x0, x1 - b.x) };
}

/** Leiter von Plattform a nach b (unten auf a, oben auf b, Leiter-x über beiden) – −1 = keine */
export function klLadderBetween(map: KlMap, a: number, b: number): number {
  const A = map.plats[a];
  const B = map.plats[b];
  return map.ladders.findIndex(
    (L) => Math.abs(L.bottom - A.y) < 1.5 && Math.abs(L.top - B.y) < 1.5 && L.x >= A.x0 && L.x <= A.x1 && L.x >= B.x0 - KL.FOOT && L.x <= B.x1 + KL.FOOT,
  );
}

const cache = new Map<string, KlPlan | null>();

/** Bester Plan von Plattform `from` nach `to` (null = geht nicht) – zwischengespeichert */
export function klPlan(map: KlMap, from: number, to: number): KlPlan | null {
  const key = `${map.id}:${from}:${to}`;
  if (cache.has(key)) return cache.get(key)!;
  const plan = findPlan(map, from, to);
  cache.set(key, plan);
  return plan;
}

/** Cache leeren (Tests nach Änderungen an Karten) */
export const klPlanReset = () => cache.clear();

function findPlan(map: KlMap, from: number, to: number): KlPlan | null {
  if (from === to) return null;
  const A = map.plats[from];
  const B = map.plats[to];
  if (B.spring) return null;
  const li = klLadderBetween(map, from, to);
  if (li >= 0) {
    const L = map.ladders[li];
    return { kind: 'ladder', from, to, xa: L.x - 2, xb: L.x + 2, dir: 0, hold: 0, dive: -1, ladder: li, land: 0, score: 100 };
  }
  // Zu weit weg? (grob – der Rest entscheidet die Simulation)
  if (B.y < A.y - 140 || B.y > A.y + 240) return null;
  if (!moving(A) && !moving(B) && (B.x0 > A.x1 + 170 || B.x1 < A.x0 - 170)) return null;
  const period = A.move?.ms ?? B.move?.ms;
  const phases = period ? Array.from({ length: PHASES }, (_, i) => Math.round((i * period) / PHASES)) : [0];
  // Nur Plattformen in der Nähe zählen beim Landen (schneller)
  const bx0 = Math.min(A.x0, B.x0) - 220 - (A.move?.dx ?? 0) - (B.move?.dx ?? 0);
  const bx1 = Math.max(A.x1, B.x1) + 220 + (A.move?.dx ?? 0) + (B.move?.dx ?? 0);
  const by0 = Math.min(A.y, B.y) - 180;
  const by1 = Math.max(A.y, B.y) + 280;
  const near = map.plats.map((p, i) => ({ p, i })).filter(({ p }) => p.x1 + (p.move?.dx ?? 0) >= bx0 && p.x0 - (p.move?.dx ?? 0) <= bx1 && p.y + Math.abs(p.move?.dy ?? 0) >= by0 && p.y - Math.abs(p.move?.dy ?? 0) <= by1).map(({ i }) => i);
  const found: KlPlan[] = [];
  for (const phase of phases) {
    const plan = searchAt(map, from, to, phase, period, near);
    if (plan) found.push(plan);
  }
  if (!found.length) return null;
  found.sort((a, b) => b.score - a.score);
  const best = found[0];
  // Fahrend: auch die anderen guten Zeitpunkte merken – der Bot nimmt den nächsten erreichbaren
  if (period && found.length > 1) best.alts = found.slice(1).filter((p) => p.score >= best.score - 18);
  return best;
}

/** Alle Absprung-Varianten zu einer festen Zeit (Phase) durchprobieren, robusteste nehmen */
function searchAt(map: KlMap, from: number, to: number, phase: number, period: number | undefined, near: readonly number[]): KlPlan | null {
  const A = map.plats[from];
  const B = map.plats[to];
  // Spielzeit des Drucks: Vielfaches der Periode + Phase (statisch: egal)
  const t0 = period ? period * 100 + phase : T_BASE;
  // Absprung-Stellen: relativ zur linken Kante (fahrend) bzw. absolut
  const [ax0, ax1] = klPlatX(A, t0);
  const [bx0, bx1] = klPlatX(B, t0);
  const lo = Math.max(ax0 + 1, bx0 - 150);
  const hi = Math.min(ax1 - 1, bx1 + 150);
  const xs: number[] = [];
  for (let x = lo; x <= hi + 0.01; x += X_STEP) xs.push(Math.round(x * 10) / 10);
  if (!xs.length) return null;
  const tries = (x: number, t: number, dir: -1 | 0 | 1, hold: number, dive: number) => {
    const r = klSimJump(map, from, x, t, dir, hold, dive, near);
    return r.land === to ? r : null;
  };
  let best: KlPlan | null = null;
  // Richtung: zur Ziel-Plattform hin (liegt sie über/unter einem, auch gerade nach oben)
  const dirs: (-1 | 0 | 1)[] = [];
  if (bx0 < ax1) dirs.push(-1);
  if (bx1 > ax0) dirs.push(1);
  if (bx0 < ax1 && bx1 > ax0) dirs.push(0);
  for (const dir of dirs) {
    for (const hold of [0, ...HOLDS]) {
      for (const dive of DIVES) {
        if (hold === 0 && (dir === 0 || dive >= 0)) continue;
        if (dive >= 0 && dive < hold + 20) continue;
        // Erfolgreiche Absprung-Stellen (mit Rand ±3 px)
        const ok = xs.map((x) => tries(x, t0, dir, hold, dive));
        for (let i = 1; i < xs.length - 1; i++) {
          if (!ok[i] || !ok[i - 1] || !ok[i + 1]) continue;
          // Zusammenhängender Bereich um i
          let a = i;
          let b = i;
          while (a - 1 >= 1 && ok[a - 1] && ok[a - 2]) a--;
          while (b + 1 < xs.length - 1 && ok[b + 1] && ok[b + 2]) b++;
          const r = ok[Math.round((a + b) / 2)]!;
          const x = xs[Math.round((a + b) / 2)];
          // Hechtsprung etwas früher/später und Phase daneben müssen auch klappen
          if (dive >= 0 && (!tries(x, t0, dir, hold, dive - 15) || !tries(x, t0, dir, hold, dive + 15))) {
            i = b;
            continue;
          }
          if (period && (!tries(x, t0 - PHASE_TOL, dir, hold, dive) || !tries(x, t0 + PHASE_TOL, dir, hold, dive))) {
            i = b;
            continue;
          }
          const width = xs[b] - xs[a];
          const score = Math.min(width, 24) + Math.min(r.margin, 14) * 1.5 - (dive >= 0 ? 18 : 0) - (hold === 0 ? 0 : hold / 100);
          if (!best || score > best.score) {
            const rel = moving(A) ? ax0 : 0;
            best = {
              kind: hold === 0 ? 'walk' : 'jump',
              from,
              to,
              xa: Math.round((xs[a] - rel) * 10) / 10,
              xb: Math.round((xs[b] - rel) * 10) / 10,
              dir,
              hold,
              dive,
              ...(period ? { phase: ((Math.round(phase) % period) + period) % period, period } : {}),
              land: Math.round(r.ms),
              score,
            };
          }
          i = b;
        }
      }
    }
  }
  return best;
}

/**
 * Nächster Schritt für einen Bot/Test-Läufer auf Plattform `cur`: der am weitesten oben liegende Weg-Punkt
 * (`map.path`), der von hier aus erreichbar ist – zuerst die nächsten Weg-Punkte, Abkürzungen nur, wenn sie sicher sind.
 * `done` = höchster schon erreichter Weg-Index.
 */
export function klNextPlan(map: KlMap, cur: number, done: number): KlPlan | null {
  const path = map.path;
  const here = path.indexOf(cur);
  const start = Math.max(done, here) + 1;
  // Vorwärts: höchstens 2 Weg-Punkte überspringen – aber nur mit einfachem Sprung (ohne Hechtsprung) auf Festes
  for (let k = Math.min(path.length - 1, start + 2); k >= start; k--) {
    const plan = klPlan(map, cur, path[k]);
    if (plan && (k === start || (plan.dive < 0 && !map.plats[plan.to].move && !map.plats[plan.to].crumble))) return plan;
  }
  // Abseits gelandet: irgendeinen Weg-Punkt (bevorzugt hohe) erreichen
  for (let k = path.length - 1; k >= 0; k--) {
    if (path[k] === cur) continue;
    const plan = klPlan(map, cur, path[k]);
    if (plan) return plan;
  }
  return null;
}

/**
 * Würde der Sprung (Druck jetzt, Spielzeit t0, Figur bei x) in eine Gefahr laufen (Pendel, Drehbalken)?
 * Bots warten dann kurz.
 */
export function klPlanHits(map: KlMap, plan: KlPlan, x: number, t0: number): boolean {
  if (!map.pendulums.length && !map.sweepers.length) return false;
  const A = map.plats[plan.from];
  const b = klBody(x, klPlatY(A, t0), plan.from);
  b.sx = plan.dir;
  if (plan.kind === 'ladder') return false;
  if (plan.hold > 0) {
    b.queued = t0;
    b.held = true;
  }
  let t = t0;
  let dived = plan.dive < 0;
  for (let i = 0; i < 160; i++) {
    t += KL.STEP_MS;
    if (b.held && t - t0 >= plan.hold) b.held = false;
    if (!dived && t - t0 >= plan.dive) {
      b.queued = t;
      dived = true;
    }
    klStep(b, map, t);
    // Etwas Luft: die Reaktionszeit streut
    if (klHazardHit(map, b.x, b.y, t - 70) || klHazardHit(map, b.x, b.y, t) || klHazardHit(map, b.x, b.y, t + 70)) return true;
    if (b.ground === plan.to) return false;
  }
  return false;
}

/** Trifft eine Gefahr (Pendel, Drehbalken) die Figur (Füße x, y) zur Zeit t? → Stoßrichtung (±1), sonst 0 */
export function klHazardHit(map: KlMap, x: number, y: number, t: number): number {
  const l = x - KL.HALF_W;
  const r = x + KL.HALF_W;
  const top = y - KL.FIG_H;
  for (const p of map.pendulums) {
    const s = klPendulumAt(p, t);
    const cx = Math.max(l, Math.min(r, s.x));
    const cy = Math.max(top, Math.min(y, s.y));
    if ((cx - s.x) ** 2 + (cy - s.y) ** 2 < p.r * p.r) return s.w === 0 ? (x < s.x ? -1 : 1) : s.w > 0 ? 1 : -1;
  }
  for (const s of map.sweepers) {
    const a = klSweeperAngle(s, t);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Nächster Punkt des Balkens zur Figurmitte
    const mx = x - s.x;
    const my = y - KL.FIG_H / 2 - s.y;
    const u = Math.max(-s.len, Math.min(s.len, mx * ca + my * sa));
    const px = s.x + ca * u;
    const py = s.y + sa * u;
    const cx = Math.max(l, Math.min(r, px));
    const cy = Math.max(top, Math.min(y, py));
    if ((cx - px) ** 2 + (cy - py) ** 2 < 9) {
      // Drehrichtung am Berührpunkt: Tangente (−sin, cos) · u · Vorzeichen der Drehung
      const vx = -sa * u * Math.sign(s.ms);
      return vx === 0 ? (x < s.x ? -1 : 1) : vx > 0 ? 1 : -1;
    }
  }
  return 0;
}

/** Versatz fürs Mitfahren: wo steht die linke Kante einer Plattform zur Zeit t? */
export const klPlatLeft = (p: KlPlat, t: number) => p.x0 + klPlatOffset(p, t).dx;
