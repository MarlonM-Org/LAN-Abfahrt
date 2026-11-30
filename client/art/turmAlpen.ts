import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * Wackelturm als Alpen-Baustelle: Die Türme stehen auf Felsplateaus in einem Bergsee. Dahinter Almwiese mit
 * Kühen, Tannen, eine halb gebaute Berghütte mit Gerüst, ein Holzkran und das Bergpanorama mit Schneegipfeln –
 * zwischen den beiden Flanken hängt eine Materialseilbahn.
 *
 * Lesbarkeit geht vor: Die Kulisse bleibt hell und kühl (Himmelblau, Schnee, Almgrün, Türkis) und wird nach
 * hinten blasser, damit die warmen Bau-Teile mit dunkler Kontur davor klar zu sehen sind. Holz steht im
 * Hintergrund nur gedämpft und am Rand.
 *
 * Ablauf: `planAlpen()` legt alles fest (deterministisch, auch ohne Zeichnen – die Szene braucht Seilbahn,
 * Kranspitze und Kuh auch dann, wenn die Hintergrund-Textur schon im Cache liegt), `paintAlpen()` malt den
 * Hintergrund, `paintLakeFront()` den Vordergrund (Wasserkante + Steg mit den Namen), hinter dem
 * heruntergefallene Teile im See verschwinden.
 */

const W = 480;

/** So viele Pixel über der Namensleiste liegt die Wasserlinie: darunter verschwinden Teile im See */
export const WATER_DROP = 3;

/** Holzkran am rechten Ufer: Größe und Spitze des Auslegers (dort hängt die Last) */
const CRANE = { w: 38, h: 72, tipX: 8, tipY: 25 };
const craneAt = (shoreY: number) => ({ x: W - CRANE.w + 2, y: shoreY - CRANE.h + 1 });
/** Halb gebaute Hütte am linken Ufer */
const HUT = { x: -7, h: 44 };
/** Höhe des Seilbahn-Gehänges; die Laufrolle sitzt in Zeile 1 auf dem Seil */
export const GONDOLA_H = 16;

export const ALP = {
  sky: ['#78b9ec', '#8cc5f0', '#a5d2f4', '#bddff7', '#d4eaf9', '#e7f4fc'],
  far: { lit: '#c7d5eb', shade: '#b0c2e0', snow: '#f9fbff', snowShade: '#dde7f5', line: '#a2b6d8', hazeLit: '#d3dff0', hazeShade: '#c2d2ea' },
  flank: { lit: '#b3c4de', shade: '#98accf', snow: '#ffffff', snowShade: '#d5e1f1', line: '#879cc3', hazeLit: '#c4d3ea', hazeShade: '#afc1df' },
  forest: '#6aa58f',
  forestDark: '#578f7b',
  forestLight: '#82b9a1',
  alm: '#a8d57c',
  almDark: '#93c568',
  almLight: '#c2e59a',
  almEdge: '#76a759',
  pine: '#40805f',
  pineDark: '#316b4f',
  pineLight: '#5d9c7b',
  pineOut: '#24473a',
  lake: ['#74c2cb', '#5fb3c1', '#4ea3b4', '#4093a7'],
  lakeLight: '#a6dce2',
  reflect: '#5aa596',
  foam: '#e9f8fa',
  rock: '#958b7e',
  rockLight: '#c6bcab',
  rockDark: '#756d62',
  rockDarker: '#57514a',
  moss: '#79b250',
  mossDark: '#5b933d',
  plank: '#dcb47d',
  plankB: '#d3aa71',
  plankLight: '#f0d5a5',
  plankGrain: '#c79f69',
  plankSeam: '#a77a48',
  plankPost: '#a6754a',
  nail: '#6e5236',
  wood: '#c99d6e',
  woodMid: '#b48a5f',
  woodDark: '#92704f',
  woodOut: '#4e4038',
  roof: '#7c7680',
  roofDark: '#66616c',
  steel: '#5a6474',
};

// ------------------------------------------------------------------ Pixelpuffer

const rgbCache = new Map<string, [number, number, number]>();
function rgbOf(c: string): [number, number, number] {
  let v = rgbCache.get(c);
  if (!v) {
    const n = parseInt(c.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(c, v);
  }
  return v;
}

/** Direkt in ImageData malen – das Panorama hat zu viele Einzelpixel für fillRect */
class Buf {
  readonly img: ImageData;
  constructor(readonly p: Pix) {
    this.img = p.g.getImageData(0, 0, p.w, p.h);
  }

  set(x: number, y: number, c: string) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.p.w || y >= this.p.h) return;
    const [r, g, b] = rgbOf(c);
    const i = (y * this.p.w + x) * 4;
    const d = this.img.data;
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
    d[i + 3] = 255;
  }

  flush() {
    this.p.g.putImageData(this.img, 0, 0);
  }
}

/** Geordnetes Dithering wie in `paintSky` */
const dith = (x: number, y: number) => ((x + y) % 2 === 0 ? 0.12 : -0.12) + (((x >> 1) + (y >> 1)) % 2 === 0 ? 0.06 : -0.06);

function line(p: Pix, x0: number, y0: number, x1: number, y1: number, c: string, t = 1) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) p.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), t, t, c);
}

// ------------------------------------------------------------------ Planung

/** Eine Reihe Bahnen (bei vielen Spielern gibt es zwei Reihen übereinander) */
export interface AlpenRowIn {
  /** Oberkante des Streifens (erste Reihe: 0, unter dem HUD weitergemalt) */
  y0: number;
  /** Plattform-Oberkante (Bildschirm-y) */
  baseY: number;
  /** Oberkante der Namensleiste – hier beginnt der Steg */
  labelY: number;
  lanes: { cx: number; laneW: number }[];
}

type Pt = [x: number, f: number, peak?: 1];

interface Range {
  ridge: Float32Array;
  peaks: { x: number; y: number }[];
  bounds: number[];
}

interface RowPlan extends AlpenRowIn {
  /** Ufer des Bergsees hinter den Plateaus */
  shoreY: number;
  /** Höhe Oberkante → Ufer: alle Kulissen-Höhen sind Anteile davon */
  F: number;
  /** Groß genug für Hütte, Kran und Seilbahn */
  big: boolean;
  far: Range;
  flank: Range;
  forest: Float32Array;
  meadow: Float32Array;
  /** Freie Plätze auf der Alm (zwischen den Türmen) */
  cows: { x: number; y: number }[];
  pines: { x: number; h: number }[];
}

export interface AlpenPlan {
  rows: RowPlan[];
  platW: number;
  label: number;
  /** Materialseilbahn: Tragseil von (x0|y0) nach (x1|y1) mit Durchhang */
  cable: { x0: number; y0: number; x1: number; y1: number; sag: number } | null;
  /** Spitze des Kran-Auslegers – dort hängt die schaukelnde Last */
  craneTip: { x: number; y: number } | null;
  /** Kuh mit Glocke (Sprite in der Szene) */
  cow: { x: number; y: number } | null;
  /** Dunst (0–1) für Hütte und Kran, wenn sie hinter einem Turm stehen */
  hutHaze: number;
  craneHaze: number;
}

export const cableY = (c: NonNullable<AlpenPlan['cable']>, x: number) => {
  const u = (x - c.x0) / (c.x1 - c.x0);
  return c.y0 + (c.y1 - c.y0) * u + c.sag * 4 * u * (1 - u);
};

/** Bergkamm aus Kontrollpunkten (x, Anteil an F), dazwischen leicht gezackt */
function ridgeOf(pts: Pt[], fy: (f: number) => number, jag: number, r: () => number): Float32Array {
  const out = new Float32Array(W);
  let k = 0;
  let v = 0;
  let n = 0;
  for (let x = 0; x < W; x++) {
    while (k < pts.length - 2 && pts[k + 1][0] <= x) k++;
    const [xa, fa] = pts[k];
    const [xb, fb] = pts[k + 1];
    const t = Math.max(0, Math.min(1, (x - xa) / (xb - xa)));
    v = (v + (r() - 0.5) * jag) * 0.7;
    n = (n + v) * 0.88;
    out[x] = fy(fa + (fb - fa) * t) + n;
  }
  return out;
}

function rangeOf(pts: Pt[], fy: (f: number) => number, jag: number, r: () => number): Range {
  const ridge = ridgeOf(pts, fy, jag, r);
  const peaks = pts
    .filter((p) => p[2])
    .map(([px]) => {
      let bx = Math.max(0, Math.min(W - 1, Math.round(px)));
      for (let x = Math.max(0, bx - 5); x <= Math.min(W - 1, bx + 5); x++) if (ridge[x] < ridge[bx]) bx = x;
      return { x: bx, y: ridge[bx] };
    });
  const bounds: number[] = [];
  for (let i = 0; i < peaks.length - 1; i++) {
    let vx = peaks[i].x;
    for (let x = peaks[i].x; x <= peaks[i + 1].x; x++) if (ridge[x] > ridge[vx]) vx = x;
    bounds.push(vx);
  }
  return { ridge, peaks, bounds };
}

export function planAlpen(rowsIn: AlpenRowIn[], platW: number, label: number): AlpenPlan {
  let cable: AlpenPlan['cable'] = null;
  let craneTip: AlpenPlan['craneTip'] = null;
  let cow: AlpenPlan['cow'] = null;
  let hutHaze = 0;
  let craneHaze = 0;
  const rows = rowsIn.map((row, ri): RowPlan => {
    const r = rng(4711 + ri * 97);
    const shoreY = row.baseY - Math.max(8, Math.round((row.baseY - row.y0) * 0.105));
    const F = shoreY - row.y0;
    const fy = (f: number) => row.y0 + f * F;
    const big = ri === 0 && F >= 150;

    // Ferne Kette: viele Gipfel, in der Mitte am höchsten
    const farPts: Pt[] = [];
    for (let x = -50, i = 0; x < W + 60; i++) {
      const mid = 1 - Math.min(1, Math.abs(x - 240) / 260);
      farPts.push(i % 2 === 0 ? [x, 0.5 - mid * 0.14 + r() * 0.06, 1] : [x, 0.6 + r() * 0.08]);
      x += 22 + r() * 16;
    }
    const far = rangeOf(farPts, fy, 1.1, r);

    // Flanken: links und rechts hohe Berge, dazwischen ein tiefes Tal (hinter dem Wald)
    const flankPts: Pt[] = [
      [-20, 0.14], [10, 0.075, 1], [34, 0.15], [54, 0.12, 1], [80, 0.27], [104, 0.25, 1], [140, 0.45], [180, 0.62], [215, 0.78], [240, 0.88],
      [262, 0.84], [292, 0.7], [322, 0.52], [346, 0.42, 1], [368, 0.47], [392, 0.3], [418, 0.17, 1], [440, 0.22], [462, 0.065, 1], [500, 0.12],
    ];
    const flank = rangeOf(flankPts, fy, 1.6, r);

    // Waldhügel und Almwiese davor
    const s1 = r() * 6;
    const s2 = r() * 6;
    const forest = new Float32Array(W);
    const meadow = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      forest[x] = fy(0.8) + Math.sin(x / 41 + s1) * F * 0.025 + Math.sin(x / 15 + s2) * F * 0.008;
      meadow[x] = fy(0.905) + Math.sin(x / 63 + s2) * F * 0.018 + Math.sin(x / 23 + s1) * F * 0.006;
    }

    // Freie Plätze auf der Alm: nicht direkt hinter den Plateaus (dort stehen die Türme)
    const free = (x: number, gap: number) => row.lanes.every((l) => Math.abs(x - l.cx) > platW / 2 + gap);
    const cows: { x: number; y: number }[] = [];
    const lo = big ? 70 : 16;
    const hi = big ? 410 : W - 16;
    for (let x = lo; x < hi && cows.length < 3; x += 3) {
      if (!free(x, 14) || cows.some((c) => Math.abs(c.x - x) < 70)) continue;
      cows.push({ x, y: Math.round(Math.min(shoreY - 3, meadow[x] + (shoreY - meadow[x]) * 0.55)) });
      x += 40;
    }
    const pines: { x: number; h: number }[] = [];
    for (let x = big ? 60 : 8; x < (big ? 420 : W - 8); x += 9 + Math.floor(r() * 14)) {
      if (!free(x, 6) || cows.some((c) => Math.abs(c.x - x) < 14)) continue;
      pines.push({ x, h: Math.round(Math.min(F * 0.09, 9 + r() * 8)) });
    }

    if (big) {
      // Materialseilbahn zwischen den Flanken: links die Bergstation, rechts eine Stütze
      const xl = 56;
      const xr = 418;
      cable = { x0: xl + 4, y0: Math.round(flank.ridge[xl]) - 5, x1: xr, y1: Math.round(flank.ridge[xr]) - 9, sag: Math.round(F * 0.035) };
      // Stehen Hütte oder Kran hinter einem Turm (viele Bahnen), rücken sie in den Dunst
      const behind = (x0: number, x1: number) =>
        Math.max(0, ...row.lanes.map((l) => Math.min(x1, l.cx + platW * 0.625) - Math.max(x0, l.cx - platW * 0.625))) > 10 ? 0.5 : 0;
      hutHaze = behind(HUT.x + 4, HUT.x + 45);
      craneHaze = behind(W - CRANE.w + 1, W);
      const at = craneAt(shoreY);
      craneTip = { x: at.x + CRANE.tipX, y: at.y + CRANE.tipY };
      cow = cows[0] ?? null;
    }
    return { ...row, shoreY, F, big, far, flank, forest, meadow, cows: big ? cows.slice(1) : cows, pines };
  });
  return { rows, platW, label, cable, craneTip, cow, hutHaze, craneHaze };
}

// ------------------------------------------------------------------ Hintergrund

interface RangeCol {
  lit: string;
  shade: string;
  snow: string;
  snowShade: string;
  line: string;
  hazeLit: string;
  hazeShade: string;
}

/**
 * Bergkette: Licht von links (Grat-Linie schräg nach unten), Schneekappen, die dem Grat folgen und in Rinnen
 * weiter herunterreichen, Felsrippen – und nach unten Dunst, damit die Flanken nicht als Wand wirken.
 */
function paintRange(b: Buf, rg: Range, base: number, snowY: number, col: RangeCol, slant: number, seed: number) {
  const r = rng(seed);
  const top = Math.min(base, ...rg.peaks.map((p) => p.y));
  const hazeY = base - (base - top) * 0.42;
  const owner = new Int16Array(W);
  const snowB = new Float32Array(W);
  let o = 0;
  let fing = 0;
  for (let x = 0; x < W; x++) {
    while (o < rg.bounds.length && x > rg.bounds[o]) o++;
    owner[x] = o;
    const ry = rg.ridge[x];
    fing = Math.max(-3, Math.min(4, fing + (r() - 0.5) * 2.4));
    const gully = Math.max(0, Math.sin(x * 0.9 + seed) * 6 - 2.5) + Math.max(0, Math.sin(x * 0.23 + seed * 2) * 5 - 1.5);
    const elev = snowY - ry;
    snowB[x] = elev > 0 ? ry + Math.min(elev + fing, 4 + elev * 0.3 + gully + fing) : -1;
  }
  const litAt = (x: number, y: number) => {
    const pk = rg.peaks[owner[Math.max(0, Math.min(W - 1, x))]];
    return !!pk && x < pk.x + (y - pk.y) * slant + Math.sin(y * 0.7 + x * 0.05) * 0.8;
  };
  for (let x = 0; x < W; x++) {
    for (let y = Math.round(rg.ridge[x]); y < base; y++) {
      const lit = litAt(x, y);
      const snowy = y < snowB[x] + (lit ? 0 : 2);
      let c = snowy ? (lit ? col.snow : col.snowShade) : lit ? col.lit : col.shade;
      if (!snowy) {
        // Gratlinie zwischen Licht und Schatten, nach unten Dunst
        if (!lit && litAt(x - 1, y)) c = col.line;
        const hz = (y - hazeY) / (base - hazeY);
        if (hz > 0 && hz + dith(x, y) * 1.3 > 0.45) c = lit ? col.hazeLit : col.hazeShade;
      }
      b.set(x, y, c);
    }
  }
  // Felsrippen: schräge Rinnen vom Grat abwärts
  for (let i = 0; i < W / 8; i++) {
    let x = r() * W;
    let y = rg.ridge[Math.floor(x)] + 2 + r() * 8;
    const dx = (r() < 0.6 ? 1 : -1) * (0.25 + r() * 0.45);
    const len = 5 + r() * 24;
    for (let k = 0; k < len; k++) {
      const xi = Math.round(x);
      const yi = Math.round(y);
      if (xi < 0 || xi >= W || yi > hazeY + (base - hazeY) * 0.2) break;
      if (yi > rg.ridge[xi] + 1 && yi >= snowB[xi] + 2) b.set(xi, yi, litAt(xi, yi) ? col.shade : col.line);
      x += dx;
      y += 1;
    }
  }
}

function pineSil(b: Buf, cx: number, base: number, h: number, lit: string, dark: string) {
  const tip = base - h;
  const halfW = Math.max(1, h * 0.3);
  const tiers = Math.max(2, Math.round(h / 4));
  b.set(cx, tip - 1, lit);
  for (let y = tip; y < base; y++) {
    const t = (y - tip) / h;
    const tierT = (t * tiers) % 1;
    const half = t * halfW * (0.6 + 0.4 * tierT);
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) b.set(x, y, x <= cx ? lit : dark);
  }
}

function paintRow(p: Pix, row: RowPlan) {
  const r = rng(91 + row.y0);
  const fy = (f: number) => row.y0 + f * row.F;
  const b = new Buf(p);

  // Himmel
  const sky = ALP.sky;
  const h = row.shoreY - row.y0;
  const band = h / (sky.length - 1);
  for (let j = 0; j < h; j++) {
    const k = Math.min(sky.length - 2, Math.floor(j / band));
    const t = (j - k * band) / band;
    for (let x = 0; x < W; x++) b.set(x, row.y0 + j, t + dith(x, j) > 0.5 ? sky[k + 1] : sky[k]);
  }

  // Berge: hinten blass, vorne die Flanken
  paintRange(b, row.far, row.shoreY, fy(0.47), ALP.far, 0.42, 3);
  paintRange(b, row.flank, row.shoreY, fy(0.23), ALP.flank, 0.36, 5);

  // Waldhügel mit Baumkronen-Kante
  for (let x = 0; x < W; x++) {
    for (let y = Math.round(row.forest[x]); y < row.shoreY; y++) b.set(x, y, (x * 7 + y * 3) % 9 === 0 || (x + y * 2) % 13 === 0 ? ALP.forestDark : ALP.forest);
  }
  for (let x = 0; x < W; x += 2 + Math.floor(r() * 3)) {
    const hh = Math.max(3, Math.round(row.F * (0.02 + r() * 0.025)));
    pineSil(b, x, row.forest[x] + 2, hh, ALP.forestLight, ALP.forestDark);
  }

  // Almwiese
  for (let x = 0; x < W; x++) {
    const top = Math.round(row.meadow[x]);
    for (let y = top; y < row.shoreY; y++) {
      let c = ALP.alm;
      if (y === top) c = ALP.almLight;
      else if ((Math.floor(x / 5) + y) % 6 === 0 && dith(x, y) > 0) c = ALP.almDark;
      b.set(x, y, c);
    }
  }
  // Blümchen
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(r() * W);
    const y = Math.round(row.meadow[x] + 2 + r() * (row.shoreY - row.meadow[x] - 3));
    if (y < row.shoreY - 1) b.set(x, y, ['#ffffff', '#ffe07a', '#e9a3d0', '#a9b8ff'][i % 4]);
  }
  // Uferkante mit Kieseln
  for (let x = 0; x < W; x++) {
    b.set(x, row.shoreY - 1, ALP.almEdge);
    if (r() < 0.22) b.set(x, row.shoreY - 1, r() < 0.5 ? '#cfc9bd' : '#9f998f');
  }

  // Bergsee
  const lake = ALP.lake;
  const lh = row.labelY - row.shoreY;
  for (let j = 0; j < lh; j++) {
    const t = (j / Math.max(1, lh - 1)) * (lake.length - 1);
    const k = Math.min(lake.length - 2, Math.floor(t));
    for (let x = 0; x < W; x++) b.set(x, row.shoreY + j, t - k + dith(x, j) > 0.5 ? lake[k + 1] : lake[k]);
  }
  // Spiegelung des Ufers (Wald + Wiese), nach unten ausfransend
  for (let x = 0; x < W; x++) {
    const d = 1 + Math.round(Math.abs(Math.sin(x * 0.37) * 2 + Math.sin(x * 0.11) * 1.5));
    for (let y = 0; y < d; y++) if (y === 0 || (x + y) % 2 === 0) b.set(x, row.shoreY + y, ALP.reflect);
  }
  for (let i = 0; i < (W * lh) / 90; i++) {
    const x = Math.floor(r() * W);
    const y = row.shoreY + 3 + Math.floor(r() * Math.max(1, lh - 4));
    const len = 2 + Math.floor(r() * 5);
    for (let k = 0; k < len; k++) b.set(x + k, y, r() < 0.7 ? ALP.lakeLight : lake[0]);
  }
  b.flush();

  // Nahe Tannen auf der Alm (zwischen den Türmen) und Kühe
  for (const pi of row.pines) p.draw(tanne(pi.h, pi.x), pi.x - Math.round(pi.h * 0.3) - 2, Math.round(row.meadow[pi.x] + (row.shoreY - row.meadow[pi.x]) * 0.5) - pi.h - 1);
  row.cows.forEach((c, i) => p.draw(cow(i % 2 === 0 ? 0 : 1, i), c.x - 5, c.y - 7, i % 2 === 1));
}

/** Kleine Berghütte als Bergstation der Seilbahn (sitzt auf dem Grat) */
function paintStation(p: Pix, x: number, y: number) {
  const s = new Pix(13, 11);
  s.rect(1, 4, 10, 6, ALP.wood).rect(0, 2, 12, 3, C.roof).rect(2, 1, 8, 1, C.roof);
  s.overlayOn(() => s.hline(0, 4, 12, C.roofDark).rect(7, 6, 3, 4, '#5b4a40').rect(2, 6, 3, 2, '#e9eef5'));
  s.outline(ALP.woodOut);
  p.draw(s, x - 6, y - 10);
  // Seilrad
  p.disc(x + 6, y - 5, 1.6, ALP.steel);
}

/** Stahlstütze (A-Bock) auf der rechten Flanke */
function paintPylon(p: Pix, x: number, top: number, bottom: number) {
  line(p, x - 1, top, x - 4, bottom, ALP.steel);
  line(p, x + 1, top, x + 4, bottom, ALP.steel);
  for (let y = top + 3; y < bottom - 1; y += 3) p.hline(x - 1 - Math.round(((y - top) / (bottom - top)) * 3), y, 3 + Math.round(((y - top) / (bottom - top)) * 6), ALP.steel);
  p.rect(x - 3, top - 1, 7, 2, ALP.steel);
}

function paintCable(p: Pix, c: NonNullable<AlpenPlan['cable']>, ridgeRight: number) {
  for (let x = c.x0; x <= c.x1; x++) p.px(x, Math.round(cableY(c, x)), '#4f5a68');
  // Zugseil etwas darunter, heller
  for (let x = c.x0; x <= c.x1; x += 1) if (x % 2 === 0) p.px(x, Math.round(cableY(c, x)) + 2, 'rgba(79,90,104,0.55)');
  // hinter der Stütze geht das Seil den Berg hinunter
  line(p, c.x1, c.y1, W, ridgeRight, '#4f5a68');
}

export function paintAlpen(p: Pix, plan: AlpenPlan) {
  for (const row of plan.rows) paintRow(p, row);
  const top = plan.rows[0];
  if (top?.big) {
    // Hütte links am Ufer, Holzkran rechts – beide mit Spiegelung im See
    p.draw(hazed(hut(), plan.hutHaze), HUT.x, top.shoreY - HUT.h);
    const at = craneAt(top.shoreY);
    p.draw(hazed(crane(), plan.craneHaze), at.x, at.y);
    p.draw(hazed(tanne(16, 3), plan.hutHaze), 46, top.shoreY - 18);
    p.draw(hazed(tanne(12, 9), plan.craneHaze), 452, top.shoreY - 14);
    if (plan.cable) {
      const c = plan.cable;
      paintCable(p, c, Math.round(top.flank.ridge[W - 1]) + 6);
      paintStation(p, c.x0 - 4, Math.round(top.flank.ridge[c.x0 - 4]) + 1);
      paintPylon(p, c.x1, c.y1, Math.round(top.flank.ridge[c.x1]) + 2);
    }
  }
  // Felsplateaus in jeder Bahn
  for (const row of plan.rows) {
    row.lanes.forEach((l, i) => paintPlateau(p, Math.round(l.cx - plan.platW / 2), row.baseY, plan.platW, row.labelY + 1, 31 + i * 7 + row.y0));
  }
}

/**
 * Felsplateau: oben exakt so breit wie die Plattform (Kontur innen, wie bei den Teilen), nach unten etwas
 * breiter und unregelmäßig. Moos hängt nur an den Seiten – die Oberkante bleibt eine klare Linie.
 */
export function paintPlateau(p: Pix, x0: number, top: number, w: number, bottom: number, seed: number) {
  const r = rng(seed);
  const h = bottom - top;
  const m = 6;
  const q = new Pix(w + m * 2, h);
  const left: number[] = [];
  const right: number[] = [];
  let gl = 0;
  let gr = 0;
  for (let y = 0; y < h; y++) {
    if (y > 0 && r() < 0.55) gl = Math.min(m - 1, gl + 1);
    if (y > 0 && r() < 0.55) gr = Math.min(m - 1, gr + 1);
    left.push(m - gl);
    right.push(m + w + gr);
    q.hline(m - gl, y, w + gl + gr, ALP.rock);
  }
  q.overlayOn(() => {
    q.hline(0, 1, q.w, ALP.rockLight);
    q.hline(0, 2, q.w, shade(ALP.rock, 1.12));
    // Schattenseite rechts, Lichtkante links
    for (let y = 0; y < h; y++) {
      q.rect(right[y] - 3, y, 3, 1, ALP.rockDark);
      q.px(left[y] + 1, y, shade(ALP.rock, 1.15));
    }
    // Risse und Schichten
    for (let i = 0; i < Math.max(2, Math.round(w / 12)); i++) {
      const cx = m + 3 + Math.floor(r() * (w - 6));
      let cy = 3 + Math.floor(r() * 2);
      let x = cx;
      while (cy < h) {
        q.px(x, cy, ALP.rockDarker);
        cy++;
        x += r() < 0.3 ? 1 : r() < 0.3 ? -1 : 0;
      }
    }
    for (let i = 0; i < w / 4; i++) q.px(m + Math.floor(r() * w), 4 + Math.floor(r() * Math.max(1, h - 4)), r() < 0.5 ? ALP.rockDark : ALP.rockLight);
  });
  // Innenkontur
  const img = q.g.getImageData(0, 0, q.w, q.h);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= q.w ? 0 : y >= q.h ? 255 : img.data[(y * q.w + x) * 4 + 3]);
  const out = rgbOf(C.outline);
  const edge: number[] = [];
  for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) if (a(x, y) && (!a(x - 1, y) || !a(x + 1, y) || !a(x, y - 1) || !a(x, y + 1))) edge.push((y * q.w + x) * 4);
  for (const i of edge) {
    img.data[i] = out[0];
    img.data[i + 1] = out[1];
    img.data[i + 2] = out[2];
  }
  q.g.putImageData(img, 0, 0);
  // Moos und Grasbüschel an den Seiten (unterhalb der Oberkante)
  for (const [x, dir] of [[left[1] - 1, -1], [right[1], 1]] as const) {
    q.px(x, 1, ALP.moss).px(x, 2, ALP.moss).px(x, 3, ALP.mossDark).px(x - dir, 2, ALP.mossDark);
    if (r() < 0.7) q.px(x, 4, ALP.mossDark);
  }
  p.draw(q, x0 - m, top);
}

// ------------------------------------------------------------------ Vordergrund: Wasserkante + Steg

/**
 * Vor den Teilen: die Wasserkante (dahinter verschwinden heruntergefallene Teile) und der Holzsteg mit den
 * Namen. `lanes` mit Spielerfarbe für die Farbmarke.
 */
export function paintLakeFront(p: Pix, plan: AlpenPlan, color: (row: number, lane: number) => string) {
  plan.rows.forEach((row, ri) => {
    const r = rng(77 + ri);
    const wl = row.labelY - WATER_DROP;
    // Wasser: oberste Zeile halb durchsichtig (Teile tauchen sichtbar ein), darunter deckend
    for (let x = 0; x < W; x++) {
      p.px(x, wl, (x >> 1) % 3 === 0 ? 'rgba(233,248,250,0.8)' : 'rgba(108,196,206,0.55)');
      p.px(x, wl + 1, (x + 3) % 7 < 2 ? ALP.lakeLight : ALP.lake[2]);
      for (let y = wl + 2; y < row.labelY; y++) p.px(x, y, (x + y) % 5 === 0 ? ALP.lake[2] : ALP.lake[3]);
    }
    // Schaum am Fuß der Felsen
    for (const l of row.lanes) {
      const x0 = Math.round(l.cx - plan.platW / 2);
      for (const fx of [x0 - 5, x0 + plan.platW + 1]) for (let k = 0; k < 4; k++) if (r() < 0.8) p.px(fx + k, wl + (k % 2), ALP.foam);
    }

    // Steg: zwei Bohlen übereinander, versetzte Stöße, Nägel
    const y = row.labelY;
    const L = plan.label;
    p.rect(0, y, W, L, ALP.plank);
    p.rect(0, y + 11, W, L - 11, ALP.plankB);
    for (let i = 0; i < 140; i++) p.hline(Math.floor(r() * W), y + 1 + Math.floor(r() * (L - 2)), 3 + Math.floor(r() * 8), ALP.plankGrain);
    p.hline(0, y, W, ALP.plankLight);
    p.hline(0, y + 10, W, ALP.plankSeam);
    p.hline(0, y + L - 1, W, shade(ALP.plankB, 0.82));
    for (let x = 23; x < W; x += 52) {
      p.vline(x, y + 1, 9, ALP.plankSeam).px(x - 2, y + 2, ALP.nail).px(x + 2, y + 8, ALP.nail);
      p.vline(x + 26, y + 11, L - 12, ALP.plankSeam).px(x + 24, y + 12, ALP.nail).px(x + 28, y + L - 3, ALP.nail);
    }
    // Pfosten an den Bahngrenzen + Farbmarke jeder Bahn
    row.lanes.forEach((l, i) => {
      const bx = Math.round(l.cx - l.laneW / 2);
      if (bx > 1) {
        p.rect(bx - 1, y, 3, L, ALP.plankPost).vline(bx - 1, y, L, shade(ALP.plankPost, 1.2)).px(bx, y + 3, ALP.nail).px(bx, y + L - 4, ALP.nail);
      }
      p.rect(bx + 2, y + 2, 3, L - 4, color(ri, i));
    });
  });
}

// ------------------------------------------------------------------ Sprites

/** Sprite in den Dunst rücken: Farben Richtung Himmelsblau mischen (0 = unverändert) */
export function hazed(p: Pix, k: number): Pix {
  if (k <= 0) return p;
  const img = p.g.getImageData(0, 0, p.w, p.h);
  const [hr, hg, hb] = rgbOf('#dfe9f4');
  for (let i = 0; i < img.data.length; i += 4) {
    if (!img.data[i + 3]) continue;
    img.data[i] += (hr - img.data[i]) * k;
    img.data[i + 1] += (hg - img.data[i + 1]) * k;
    img.data[i + 2] += (hb - img.data[i + 2]) * k;
  }
  p.g.putImageData(img, 0, 0);
  return p;
}

/** Tanne mit Kontur (nahe Bäume auf der Alm) */
export function tanne(h: number, seed: number): Pix {
  const r = rng(seed);
  const halfW = Math.max(2, Math.round(h * 0.3));
  const p = new Pix(halfW * 2 + 5, h + 3);
  const cx = halfW + 2;
  p.rect(cx - 1, h - 2, 2, 4, '#6b4a30');
  const tiers = Math.max(3, Math.round(h / 5));
  for (let y = 0; y < h - 1; y++) {
    const t = y / (h - 1);
    const tierT = (t * tiers) % 1;
    const half = Math.max(0.5, t * halfW * (0.55 + 0.45 * tierT));
    p.hline(Math.round(cx - half), y + 1, Math.round(half * 2) + 1, ALP.pine);
  }
  p.overlayOn(() => {
    p.rect(cx + 1, 0, p.w, h - 1, ALP.pineDark);
    p.speckle(0, 0, cx, h - 2, ALP.pineLight, h * 0.5, r);
    p.speckle(cx, 0, cx, h - 2, ALP.pine, h * 0.3, r);
  });
  p.outline(ALP.pineOut);
  return p;
}

/** Kuh von der Seite (Blick nach links); `frame` 0 = grast, 1 = Kopf hoch */
export function cow(frame: 0 | 1, seed = 0): Pix {
  const p = new Pix(12, 9);
  const pal = { w: '#fbf8f0', s: seed % 2 ? '#6b4a32' : '#3a3434', p: '#e8a7a0', h: '#e4dccb', l: '#4a3f3a', b: '#e0b040' };
  const body = ['..wwswwww.', '.wswwwssw.', '.wwwwswwww', '.wwwwwwww.', '.l.l..l.l.'];
  p.map(1, 3, body, pal);
  if (frame === 1) p.map(0, 1, ['h..', 'ww.', 'wpw', '.b.'], pal);
  else p.map(0, 4, ['h.', 'ww', 'wp', '.b'], pal);
  p.px(10, 4, pal.s).px(11, 5, pal.s); // Schwanz
  p.outline('#4f463f');
  return p;
}

/** Halb gebaute Berghütte: Steinsockel, Blockwand, halbes Dach (Rest nur Sparren), Gerüst und Leiter */
export function hut(): Pix {
  const p = new Pix(52, 46);
  const logL = ALP.wood;
  const logD = ALP.woodDark;
  // Sockel aus Bruchstein
  p.rect(3, 37, 38, 8, '#c4bfb5');
  for (let y = 38; y < 45; y += 3) for (let x = 3 + ((y >> 1) % 2) * 3; x < 41; x += 6) p.rect(x, y, 5, 2, '#d6d1c7').px(x + 5, y, '#9c978e');
  // Blockwand (links fertig, rechts halb hoch, gestuft)
  const wall = (x0: number, x1: number, y0: number) => {
    for (let y = y0; y < 37; y += 3) {
      p.rect(x0, y, x1 - x0, 2, logL).hline(x0, y + 2, x1 - x0, logD);
      p.px(x0 - 1, y, logD).px(x1, y, logD);
    }
  };
  wall(5, 26, 16);
  wall(26, 34, 25);
  wall(34, 40, 31);
  // Fenster mit Läden
  p.rect(11, 21, 7, 7, '#40505f').rect(14, 21, 1, 7, '#e8dcc0').rect(11, 24, 7, 1, '#e8dcc0');
  p.rect(8, 21, 3, 7, '#b9493a').rect(18, 21, 3, 7, '#b9493a').px(9, 24, '#f0e3c8').px(19, 24, '#f0e3c8');
  // Giebel: links Schindeln, rechts nur Sparren
  for (let y = 4; y < 17; y++) {
    const half = ((y - 4) / 12) * 23;
    p.hline(Math.round(23 - half), y, Math.round(half), ALP.roof);
  }
  p.overlayOn(() => {
    for (let y = 6; y < 17; y += 2) for (let x = (y % 4) * 1; x < 24; x += 4) p.px(x, y, ALP.roofDark);
  });
  line(p, 23, 3, 0, 16, ALP.woodDark);
  // rechte Dachhälfte: Sparren, Latten und Ständer – der Himmel scheint durch
  line(p, 23, 3, 46, 16, ALP.woodMid);
  for (const y of [7, 11, 15]) p.hline(23, y, Math.round(((y - 3) / 13) * 23), ALP.woodMid);
  p.vline(31, 8, 9, ALP.woodMid).vline(39, 12, 5, ALP.woodMid);
  p.hline(24, 16, 22, ALP.woodMid);
  // Gerüst rechts: Stangen, zwei Bretterlagen, Strebe, Leiter
  p.vline(43, 12, 33, '#bf9f78').vline(49, 12, 33, '#bf9f78');
  p.rect(36, 24, 15, 2, '#d8b98a').rect(40, 12, 11, 2, '#d8b98a');
  line(p, 43, 37, 49, 26, '#a98a64');
  p.vline(46, 27, 18, '#9c7b56').vline(48, 27, 18, '#9c7b56');
  for (let y = 29; y < 45; y += 3) p.hline(46, y, 3, '#9c7b56');
  p.outline(ALP.woodOut);
  return p;
}

/** Holzkran (Ladebaum): Mast mit Abspannung, schräger Ausleger, Winde – die Last hängt als eigenes Sprite */
export function crane(): Pix {
  const p = new Pix(CRANE.w, CRANE.h);
  const mx = 30;
  // Bretterstapel am Fuß
  p.rect(2, 64, 16, 7, ALP.wood);
  for (let y = 65; y < 71; y += 2) p.hline(2, y, 16, ALP.woodDark);
  p.vline(17, 64, 7, ALP.woodDark);
  // Mast + Querhölzer
  p.rect(mx, 4, 3, 67, ALP.woodMid).vline(mx, 4, 67, ALP.wood);
  for (let y = 12; y < 66; y += 10) p.rect(mx - 1, y, 5, 1, ALP.woodDark);
  // Ausleger schräg nach links oben (Spitze ≈ 8|26)
  line(p, mx, 62, 8, 25, ALP.wood, 2);
  // Abspannseile
  line(p, mx + 1, 4, 8, 25, '#6d5c50');
  line(p, mx + 2, 4, 37, 70, '#6d5c50');
  // Winde am Fuß
  p.rect(21, 62, 9, 8, ALP.woodDark).disc(25, 65, 2.2, '#7d7f86').px(25, 65, '#c8ccd4');
  p.outline(ALP.woodOut);
  return p;
}

/** Last am Kranseil: Seil, Haken, Balkenbündel (Ursprung oben Mitte) */
export function craneLoad(): Pix {
  const p = new Pix(19, 28);
  p.vline(9, 0, 16, '#6d5c50');
  p.rect(8, 16, 3, 2, ALP.steel).px(10, 18, ALP.steel);
  line(p, 9, 18, 3, 21, '#6d5c50');
  line(p, 9, 18, 15, 21, '#6d5c50');
  p.rect(1, 21, 17, 2, ALP.wood).rect(1, 23, 17, 2, ALP.woodMid).rect(2, 25, 15, 2, ALP.wood);
  p.hline(1, 22, 17, ALP.woodDark).hline(1, 24, 17, ALP.woodDark);
  p.rect(5, 21, 1, 6, '#8e3a2e').rect(13, 21, 1, 6, '#8e3a2e');
  p.outline(ALP.woodOut);
  return p;
}

/** Gehänge der Materialseilbahn (Ursprung: Laufrolle auf dem Seil, Zeile 1). 0 Bretter, 1 Heu, 2 Kiste */
export function gondola(load: number): Pix {
  const p = new Pix(15, GONDOLA_H);
  p.rect(5, 1, 5, 2, ALP.steel).px(6, 0, ALP.steel).px(8, 0, ALP.steel);
  p.vline(7, 3, 3, ALP.steel);
  p.hline(3, 6, 9, ALP.steel).vline(3, 6, 7, ALP.steel).vline(11, 6, 7, ALP.steel);
  p.rect(2, 13, 11, 2, ALP.woodDark);
  if (load === 0) {
    p.rect(4, 9, 7, 4, ALP.wood);
    p.hline(4, 10, 7, ALP.woodDark).hline(4, 12, 7, ALP.woodDark);
  } else if (load === 1) {
    p.rect(4, 8, 7, 5, '#e8c25a');
    p.hline(4, 9, 7, '#d4a845').hline(4, 11, 7, '#f2d880').vline(6, 8, 5, '#8e3329').vline(9, 8, 5, '#8e3329');
  } else {
    p.rect(4, 8, 7, 5, ALP.woodMid);
    line(p, 4, 8, 10, 12, ALP.woodDark);
    line(p, 10, 8, 4, 12, ALP.woodDark);
  }
  p.outline(ALP.woodOut);
  return p;
}

/** Gipfelkreuz auf einem Steinmann, mit rot-weißem Wimpel (Ursprung: Fuß unten Mitte) */
export function summitCross(): Pix {
  const p = new Pix(15, 21);
  // Steinmann
  p.rect(3, 17, 9, 4, ALP.rock).rect(4, 15, 7, 2, ALP.rockLight).rect(6, 13, 3, 2, ALP.rock);
  p.px(5, 18, ALP.rockDark).px(9, 19, ALP.rockDark).px(7, 16, ALP.rock);
  // Kreuz
  p.rect(6, 1, 3, 13, C.woodDark).rect(2, 5, 11, 3, C.woodDark);
  p.overlayOn(() => p.vline(6, 1, 12, C.woodLight).hline(2, 5, 11, C.woodLight).px(7, 6, C.gold));
  p.outline(C.outline);
  const out = new Pix(22, 21);
  out.draw(p, 0, 0);
  out.map(12, 7, ['rrrrr', 'WWWW.', 'rrr..'], { r: C.red, W: C.white });
  out.px(11, 7, C.outline).px(11, 8, C.outline).px(11, 9, C.outline);
  return out;
}
