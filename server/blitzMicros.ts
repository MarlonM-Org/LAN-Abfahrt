/**
 * Blitz-Chaos: Zufallsparameter der Mikrospiele (nur der Server würfelt). Mit dem Tempo werden die Spiele kürzer
 * und etwas schwerer (mehr Teile, engere Zielbereiche, schneller), Boss-Varianten sind länger und haben mehr Teile.
 */
import {
  BLITZ,
  BLITZ_FARBEN,
  BLITZ_MICROS,
  BLITZ_W,
  BZ,
  type BlitzDuck,
  type BlitzEgg,
  type BlitzFly,
  type BlitzId,
  type BlitzMicro,
  type BlitzParamMap,
  type BlitzPt,
  blitzTempoFactor,
  eggLand,
} from '../shared/blitz';

type Rnd = () => number;
const between = (rnd: Rnd, a: number, b: number) => a + rnd() * (b - a);
const int = (rnd: Rnd, a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const r1 = (v: number) => Math.round(v * 10) / 10;

function mix<T>(arr: T[], rnd: Rnd): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Punkte mit Mindestabstand in einem Rechteck (gibt notfalls auf und nimmt den besten Versuch) */
function spread(rnd: Rnd, n: number, x0: number, x1: number, y0: number, y1: number, gap: number): BlitzPt[] {
  let best: BlitzPt[] = [];
  for (let attempt = 0; attempt < 40; attempt++) {
    const pts: BlitzPt[] = [];
    for (let k = 0; k < 400 && pts.length < n; k++) {
      const p = { x: Math.round(between(rnd, x0, x1)), y: Math.round(between(rnd, y0, y1)) };
      if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= gap)) pts.push(p);
    }
    if (pts.length === n) return pts;
    if (pts.length > best.length) best = pts;
  }
  return best;
}

/** Zwei verschiedene Werte für GRÖSSER – mit dem Tempo als Rechnung */
function compare(rnd: Rnd, tempo: number): BlitzParamMap['groesser'] {
  const term = (): { s: string; v: number } => {
    if (tempo >= 4 && rnd() < 0.5) {
      const a = int(rnd, 3, 9);
      const b = int(rnd, 3, 9);
      return { s: `${a}×${b}`, v: a * b };
    }
    const a = int(rnd, 5, 49);
    const b = int(rnd, 3, 39);
    return { s: `${a}+${b}`, v: a + b };
  };
  for (;;) {
    let A: { s: string; v: number };
    let B: { s: string; v: number };
    if (tempo <= 1) {
      const va = int(rnd, 12, 98);
      let vb = va + (rnd() < 0.5 ? -1 : 1) * int(rnd, 1, 14);
      if (vb < 10 || vb > 99) vb = va + (va < 50 ? 1 : -1) * int(rnd, 2, 9);
      A = { s: String(va), v: va };
      B = { s: String(vb), v: vb };
    } else if (tempo <= 3) {
      A = term();
      const near = A.v + (rnd() < 0.5 ? -1 : 1) * int(rnd, 1, 9);
      B = { s: String(near), v: near };
      if (rnd() < 0.5) [A, B] = [B, A];
    } else {
      A = term();
      B = term();
    }
    if (A.v !== B.v && A.v > 0 && B.v > 0 && A.s.length <= 5 && B.s.length <= 5) return { a: A.s, b: B.s, va: A.v, vb: B.v };
  }
}

/** Parameter eines Mikrospiels für Runde `seq` */
export function blitzMake(id: BlitzId, rnd: Rnd, tempo: number, boss: boolean, seq: number): BlitzMicro {
  const f = blitzTempoFactor(tempo);
  const dur = Math.round(BLITZ_MICROS[id].base * f * (boss ? BLITZ.BOSS_DUR : 1));
  const T = Math.min(BLITZ.TEMPO_MAX, tempo);
  const mk = <K extends BlitzId>(k: K, p: BlitzParamMap[K]) => ({ id: k, seq, dur, boss, p }) as BlitzMicro;
  switch (id) {
    case 'birnen': {
      const n = boss ? 7 : 3 + (T >= 2 ? 1 : 0) + (T >= 4 ? 1 : 0);
      return mk('birnen', { bulbs: spread(rnd, n, 16, 104, 34, 146, boss ? 24 : 28) });
    }
    case 'ballon': {
      const need = int(rnd, 5, 7) + Math.floor(T / 2);
      return mk('ballon', { need, slack: T >= 3 ? 2.1 : 2.5, leak: Math.round((0.6 + 0.08 * T) * 100) / 100 });
    }
    case 'fliege': {
      const n = boss ? 5 : 2 + (T >= 2 ? 1 : 0) + (T >= 4 ? 1 : 0);
      const base = spread(rnd, n, 30, 90, 62, 128, 20);
      const flies: BlitzFly[] = base.map((b) => ({
        x: b.x,
        y: b.y,
        r: int(rnd, 6, 14),
        w: r1((rnd() < 0.5 ? -1 : 1) * between(rnd, 2, 3.6 + 0.4 * T)),
        ph: r1(between(rnd, 0, Math.PI * 2)),
      }));
      return mk('fliege', { flies });
    }
    case 'socken': {
      const n = boss ? 7 : 3 + (T >= 1 ? 1 : 0) + (T >= 3 ? 1 : 0);
      let socks: (0 | 1)[] = [];
      do socks = Array.from({ length: n }, () => (rnd() < 0.5 ? 0 : 1));
      while (!socks.includes(0) || !socks.includes(1));
      return mk('socken', { socks });
    }
    case 'putzen': {
      const all = Array.from({ length: BZ.GRID.cols * BZ.GRID.rows }, (_, i) => i);
      const n = boss ? all.length : Math.min(15, 9 + T);
      return mk('putzen', { dirt: mix(all, rnd).slice(0, n).sort((a, b) => a - b) });
    }
    case 'toast': {
      // Bis zum Zielbereich ≈ 1,3–1,9 s (mit dem Tempo kürzer), Zielbereich wird schmaler
      const tlo = between(rnd, 1300, 1900) * f;
      const lo = r1(between(rnd, 0.58, 0.68) * 100) / 100;
      const hi = Math.round((lo + Math.max(0.1, 0.18 - 0.016 * T)) * 100) / 100;
      return mk('toast', { speed: lo / tlo, lo, hi });
    }
    case 'flasche': {
      const rate = (boss ? 2.9 : 2.5) + 0.12 * T;
      return mk('flasche', { need: r1((rate * dur) / 1000) });
    }
    case 'kugel': {
      const K = BZ.KUGEL;
      const minGap = 60 + 4 * T;
      for (;;) {
        const bx = Math.round(between(rnd, K.X0 + 12, K.X1 - 12));
        const by = Math.round(between(rnd, K.Y0 + 12, K.Y1 - 12));
        const hx = Math.round(between(rnd, K.X0 + 14, K.X1 - 14));
        const hy = Math.round(between(rnd, K.Y0 + 14, K.Y1 - 14));
        if (Math.hypot(hx - bx, hy - by) >= minGap) return mk('kugel', { bx, by, hx, hy, r: T >= 3 ? 7 : 8 });
      }
    }
    case 'knopf':
      return mk('knopf', { lure: int(rnd, 0, 5) });
    case 'foto': {
      const win = Math.max(420, 700 - 50 * T);
      const at = Math.round(between(rnd, 1000, Math.max(1100, dur - win - 500)));
      // Ab Tempo 2: vorher ein Wetterleuchten (nicht knipsen!)
      const fakes = T >= 2 && at > 1500 ? [Math.round(between(rnd, 600, at - 700))] : [];
      return mk('foto', { at, win, fakes });
    }
    case 'groesser':
      return mk('groesser', compare(rnd, T));
    case 'zaehlen': {
      const n = Math.min(9, int(rnd, 4, 6) + Math.floor(T / 2));
      const lanes = mix([52, 62, 72, 82, 92, 102, 112, 122, 66, 98], rnd).slice(0, n);
      const ducks: BlitzDuck[] = lanes.map((y) => ({ y, x: int(rnd, 14, 106), v: Math.round((rnd() < 0.5 ? -1 : 1) * between(rnd, 12, 26 + 4 * T)) }));
      const wrong = mix([n - 2, n - 1, n + 1, n + 2].filter((v) => v > 0), rnd).slice(0, 2);
      return mk('zaehlen', { ducks, opts: mix([n, ...wrong], rnd) });
    }
    case 'farbe': {
      const word = int(rnd, 0, 3);
      let ink = int(rnd, 0, 3);
      while (ink === word) ink = int(rnd, 0, 3);
      const others = mix([0, 1, 2, 3].filter((c) => c !== word && c !== ink), rnd);
      const n = T >= 2 ? 4 : 3;
      return mk('farbe', { word, ink, opts: mix([word, ink, ...others].slice(0, n), rnd) });
    }
    case 'fangen': {
      const n = boss ? 6 : 3 + (T >= 2 ? 1 : 0);
      const v = (boss ? 0.12 : 0.1) + 0.012 * T;
      const fall = (BZ.FANGEN.LAND - BZ.FANGEN.TOP) / v;
      // Eier gleichmäßig über das Fenster verteilt; das letzte landet spätestens 250 ms vor Schluss
      const first = between(rnd, 250, 450);
      const gap = Math.max(380, (dur - 250 - fall - first) / Math.max(1, n - 1));
      let lastX = BLITZ_W / 2;
      const eggs: BlitzEgg[] = [];
      for (let i = 0; i < n; i++) {
        // Nicht zu weit vom letzten weg, damit der Korb hinterherkommt
        let x = 0;
        do x = Math.round(between(rnd, 16, BLITZ_W - 16));
        while (Math.abs(x - lastX) < 18 || Math.abs(x - lastX) > 76);
        lastX = x;
        eggs.push({ x, t0: Math.round(first + i * gap * between(rnd, 0.85, 1)), v: Math.round(v * 1000) / 1000 });
      }
      // Sicherheitsnetz: alles landet im Fenster
      const late = eggLand(eggs[eggs.length - 1]) - (dur - 200);
      if (late > 0) for (const e of eggs) e.t0 = Math.max(150, Math.round(e.t0 - late));
      return mk('fangen', { eggs });
    }
    case 'kurbel': {
      const turns = boss ? 3.5 : Math.round((1.5 + 0.15 * T) * 100) / 100;
      return mk('kurbel', { turns, dir: rnd() < 0.5 ? 1 : -1 });
    }
  }
}

/** Farbnamen fürs Debuggen/Tests */
export const farbName = (i: number) => BLITZ_FARBEN[i]?.name ?? '?';
