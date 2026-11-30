/**
 * Blitz-Chaos: „Lösungs-Finger“ – erzeugt zu einem Mikrospiel eine Eingabe, die es schafft (`ok`) bzw. auf
 * menschliche Art verpatzt. Benutzt von den Bots (`server/blitzbot.ts`), vom TV-Bildschirm als Vorführung
 * (ohne die Rätsel) und von `scripts/test-blitz.ts`. Zeiten mit menschlichem Tempo (`pace` > 1 = gemütlicher).
 */
import {
  BLITZ_W,
  BZ,
  type BlitzInput,
  type BlitzInputMap,
  type BlitzMicro,
  type BlitzStroke,
  type BlitzTap,
  ballonLevel,
  blitzJudge,
  eggLand,
  flyPos,
  gridCell,
  kugelSim,
} from './blitz';

export interface BlitzPlan {
  i: BlitzInput;
  /** Spielzeit, zu der der Finger fertig ist (ab da kann gesendet werden) */
  te: number;
}

type Rnd = () => number;
const between = (rnd: Rnd, a: number, b: number) => a + rnd() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const ri = (v: number) => Math.round(v);

/** Gerade Wischbewegung von a nach b (Mitte zur Zeit tm) */
function stroke(ax: number, ay: number, bx: number, by: number, tm: number, ms: number, n = 6): BlitzStroke {
  const s: BlitzStroke = [];
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1);
    s.push([r1(ax + (bx - ax) * u), r1(ay + (by - ay) * u), ri(tm - ms / 2 + ms * u)]);
  }
  return s;
}

export function blitzSolve(m: BlitzMicro, ok: boolean, rnd: Rnd = Math.random, pace = 1): BlitzPlan {
  const dur = m.dur;
  const gap = (a: number, b: number) => between(rnd, a, b) * pace;
  const latest = dur - 120;
  switch (m.id) {
    case 'birnen': {
      // Nächster-Nachbar-Reihenfolge ab der oberen linken Birne
      const left = [...m.p.bulbs];
      const order: typeof left = [];
      let cur = { x: 20, y: 30 };
      while (left.length) {
        left.sort((a, b) => Math.hypot(a.x - cur.x, a.y - cur.y) - Math.hypot(b.x - cur.x, b.y - cur.y));
        cur = left.shift()!;
        order.push(cur);
      }
      if (!ok) order.splice(Math.floor(rnd() * order.length), 1);
      const step = Math.min(gap(230, 360), (latest - 400) / Math.max(1, order.length));
      let t = gap(300, 450);
      const taps: BlitzTap[] = order.map((b) => {
        const tap: BlitzTap = [r1(b.x + between(rnd, -4, 4)), r1(b.y + between(rnd, -4, 4)), ri(t)];
        t += step;
        return tap;
      });
      const te = ok ? (taps[taps.length - 1]?.[2] ?? 0) + 20 : latest - 200;
      return { i: { taps }, te: Math.min(dur, te) };
    }
    case 'ballon': {
      const p = m.p;
      // Antippen, sobald der Ballon unter die Schwelle schrumpft: so bleibt er im grünen Bereich (ein Tipp = +1)
      const thr = ok ? p.need + p.slack - 1.15 : rnd() < 0.5 ? p.need - 1.8 : p.need + p.slack + 1;
      const stop = dur - between(rnd, 320, 420);
      const taps: number[] = [];
      let last = -1000;
      for (let t = gap(250, 380); t < stop; t += 30) {
        const lvl = ballonLevel(p, taps, t).level;
        if (lvl < thr && t - last >= 115) {
          taps.push(ri(t));
          last = t;
          if (ballonLevel(p, taps, t).burstAt !== null) break;
        }
      }
      return { i: { taps }, te: ri(stop) };
    }
    case 'fliege': {
      const flies = m.p.flies;
      const plan = (which: number[], fast: boolean): BlitzPlan => {
        const sw: BlitzStroke[] = [];
        let t = gap(380, 520);
        const step = Math.min(gap(320, 450), (latest - 500) / Math.max(1, which.length));
        for (const k of which) {
          const q = flyPos(flies[k], t);
          const dx = rnd() < 0.5 ? -1 : 1;
          // Zu langsam gewischt (unter SWIPE_MIN) verscheucht nichts
          sw.push(stroke(q.x - 18 * dx, q.y - 3, q.x + 18 * dx, q.y + 3, t, fast ? 70 : 400));
          t += step;
        }
        return { i: { sw }, te: ok ? Math.min(dur, (sw[sw.length - 1]?.[5][2] ?? 0) + 20) : latest - 200 };
      };
      if (ok) return plan(flies.map((_, k) => k), true);
      // Patzer: eine Fliege vergessen – trifft ein Wisch sie zufällig mit, eben zu langsam gewischt
      const skip = Math.floor(rnd() * flies.length);
      const p = plan(flies.map((_, k) => k).filter((k) => k !== skip), true);
      return blitzJudge(m, p.i, dur, true) === 'fail' ? p : plan(flies.map((_, k) => k), false);
    }
    case 'socken': {
      const socks = m.p.socks;
      const wrong = ok ? -1 : Math.floor(rnd() * socks.length);
      const n = ok ? socks.length : wrong + 1;
      const step = Math.min(gap(280, 400), (latest - 500) / Math.max(1, socks.length));
      let t = gap(420, 560);
      const s: [number, number][] = [];
      for (let k = 0; k < n; k++) {
        const want = socks[k] === 0 ? -1 : 1;
        s.push([k === wrong ? -want : want, ri(t)]);
        t += step;
      }
      return { i: { s }, te: Math.min(dur, s[s.length - 1][1] + 20) };
    }
    case 'putzen': {
      const G = BZ.GRID;
      const rows = new Map<number, number[]>();
      for (const i of m.p.dirt) {
        const r = Math.floor(i / G.cols);
        rows.set(r, [...(rows.get(r) ?? []), i % G.cols]);
      }
      let list = [...rows.entries()].sort((a, b) => a[0] - b[0]);
      const skip = ok ? -1 : Math.floor(rnd() * list.length);
      list = list.filter((_, k) => k !== skip);
      const sw: BlitzStroke[] = [];
      let t = gap(350, 480);
      const per = Math.min(gap(260, 340), (latest - 450) / Math.max(1, list.length));
      for (const [r, cols] of list) {
        const a = gridCell(r * G.cols + Math.min(...cols));
        const b = gridCell(r * G.cols + Math.max(...cols));
        const y = a.y + G.cell / 2;
        const x0 = a.x - 2;
        const x1 = b.x + G.cell + 2;
        const n = Math.max(3, Math.ceil((x1 - x0) / 8) + 1);
        sw.push(stroke(x0, y, x1, y, t + per * 0.35, per * 0.7, n));
        t += per;
      }
      const te = ok ? ri(t - per * 0.3) : latest - 200;
      return { i: { sw }, te: Math.min(dur, te) };
    }
    case 'toast': {
      const p = m.p;
      const d = ri(gap(250, 420));
      const b = ok ? between(rnd, p.lo + 0.2 * (p.hi - p.lo), p.hi - 0.2 * (p.hi - p.lo)) : rnd() < 0.5 ? p.lo - between(rnd, 0.12, 0.25) : p.hi + between(rnd, 0.05, 0.1);
      const u = Math.min(dur - 60, ri(d + b / p.speed));
      return { i: { d, u }, te: u };
    }
    case 'flasche': {
      const e: number[] = [];
      if (ok) {
        let sum = 0;
        for (let k = 0; k < 3; k++) e.push(0);
        while (sum < m.p.need && e.length * 100 < dur - 150) {
          const v = r1(between(rnd, 0.75, 1.1));
          e.push(v);
          sum += v;
        }
      } else {
        for (let k = 0; k * 100 < dur - 300; k++) e.push(k < 3 ? 0 : 0.15);
      }
      return { i: { e, m: 's' }, te: Math.min(dur, e.length * 100) };
    }
    case 'kugel': {
      const p = m.p;
      const s: [number, number, number][] = [];
      let te = dur - 150;
      for (let t = ri(gap(220, 320)); t < dur - 150; t += 33) {
        const sim = kugelSim(p, s, t);
        if (sim.inAt !== null) {
          te = ri(sim.inAt + 40);
          break;
        }
        let tx: number;
        let ty: number;
        if (ok) {
          // Zum Loch neigen, dabei bremsen (Regler auf Position und Tempo)
          tx = clamp((p.hx - sim.x) / 26 - sim.vx / 55, -1, 1);
          ty = clamp((p.hy - sim.y) / 26 - sim.vy / 55, -1, 1);
        } else {
          tx = clamp((sim.x - p.hx) / 20, -1, 1);
          ty = clamp((sim.y - p.hy) / 20, -1, 1);
        }
        s.push([Math.round(tx * 100) / 100, Math.round(ty * 100) / 100, t]);
      }
      return { i: { s, m: 's' }, te };
    }
    case 'knopf': {
      if (ok) return { i: { taps: [] }, te: dur };
      const t = ri(gap(600, 1400));
      return { i: { taps: [[r1(BZ.KNOPF.x + between(rnd, -10, 10)), r1(BZ.KNOPF.y + between(rnd, -10, 10)), Math.min(t, latest)]] }, te: Math.min(t, latest) + 10 };
    }
    case 'foto': {
      const p = m.p;
      let t: number;
      if (ok) t = p.at + clamp(between(rnd, 170, 320) * pace, 120, p.win - 40);
      else if (p.fakes.length && rnd() < 0.6) t = p.fakes[0] + between(rnd, 120, 260);
      else t = rnd() < 0.5 ? Math.max(200, p.at - between(rnd, 120, 300)) : p.at + p.win + between(rnd, 60, 200);
      t = ri(Math.min(t, latest));
      return { i: { taps: [t] }, te: t + 10 };
    }
    case 'groesser':
    case 'zaehlen':
    case 'farbe': {
      const t = ri(Math.min(latest, gap(650, m.id === 'zaehlen' ? 2200 : 1500)));
      let right = 0;
      let count = 2;
      if (m.id === 'groesser') right = m.p.va > m.p.vb ? 0 : 1;
      else if (m.id === 'zaehlen') {
        right = m.p.opts.indexOf(m.p.ducks.length);
        count = m.p.opts.length;
      } else {
        right = m.p.opts.indexOf(m.p.ink);
        count = m.p.opts.length;
      }
      // Daneben: bei FARBE gern das Wort statt der Schriftfarbe
      let pick = right;
      if (!ok) {
        if (m.id === 'farbe' && m.p.opts.includes(m.p.word) && rnd() < 0.7) pick = m.p.opts.indexOf(m.p.word);
        else pick = (right + 1 + Math.floor(rnd() * (count - 1))) % count;
      }
      return { i: { pick, t } as BlitzInputMap['groesser'], te: t + 10 };
    }
    case 'fangen': {
      const p = m.p;
      const s: [number, number][] = [];
      let x = BLITZ_W / 2;
      const eggs = [...p.eggs].sort((a, b) => eggLand(a) - eggLand(b));
      const drop = ok ? -1 : Math.floor(rnd() * eggs.length);
      const speed = 0.22 / pace;
      const end = ri(eggLand(eggs[eggs.length - 1]) + 40);
      for (let t = 120; t <= end; t += 33) {
        const next = eggs.findIndex((e) => eggLand(e) >= t);
        if (next < 0) break;
        // Daneben: beim gewählten Ei auf die andere Seite
        const goal = next === drop ? (eggs[next].x < BLITZ_W / 2 ? eggs[next].x + 34 : eggs[next].x - 34) : eggs[next].x;
        x = clamp(x + clamp(goal - x, -speed * 33, speed * 33), 0, BLITZ_W);
        s.push([r1(x), t]);
      }
      return { i: { s }, te: Math.min(dur, end) };
    }
    case 'kurbel': {
      const K = BZ.KURBEL;
      const want = (ok ? m.p.turns + 0.25 : m.p.turns * 0.45) * 2 * Math.PI;
      const sw: BlitzStroke[] = [];
      let t = gap(350, 480);
      let a = between(rnd, 0, Math.PI * 2);
      let done = 0;
      const R = 30;
      const msPerTurn = Math.min(520 * pace, (latest - 500) / (want / (2 * Math.PI) + 0.4));
      while (done < want && t < latest - 60) {
        // Ein Wisch = gut eine Dreiviertel-Umdrehung, dann kurz absetzen
        const span = Math.min(want - done + 0.05, Math.PI * 1.5);
        const n = 14;
        const s: BlitzStroke = [];
        for (let k = 0; k <= n; k++) {
          const u = k / n;
          const ang = a + m.p.dir * span * u;
          s.push([r1(K.x + Math.cos(ang) * R), r1(K.y + Math.sin(ang) * R), ri(t + ((msPerTurn * span) / (2 * Math.PI)) * u)]);
        }
        sw.push(s);
        a += m.p.dir * span;
        done += span;
        t = s[s.length - 1][2] + 70;
      }
      return { i: { sw }, te: Math.min(dur, ri(t)) };
    }
  }
}

/** Prüft einen Plan mit der echten Regel (für Tests und Bots) */
export const blitzPlanVerdict = (m: BlitzMicro, plan: BlitzPlan) => blitzJudge(m, plan.i, plan.te, plan.te >= m.dur);
