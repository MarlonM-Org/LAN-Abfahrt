import { Pix, rng } from './pix';

/**
 * Funkfrequenz: Funkerbude unterm Dach bei Nacht.
 * Das große Röhrenradio (Spielfläche) steht auf der Werkbank; vom Dachboden sieht man nur, was rundherum hervorschaut:
 * links das Dachfenster mit Sternenhimmel, Mond und Antennenmast über den Nachbardächern, darunter die Weltkarte mit
 * Stecknadeln und die Gelenklampe; rechts QSL-Karten (erfundene Rufzeichen) an der Schräge, ein Regal mit
 * Kurzwellen-Empfänger samt glimmenden Röhren, aufgerollte Kabel und ein Oszilloskop; vorn auf der Werkbank Morsetaste,
 * Logbuch, Kopfhörer, Kaffeebecher und Kabelsalat, davor die Dielen.
 * Licht (Lichtpass `light`): Nacht-Grundlicht, Bernstein vom Radio, warme Lampe, Röhren, grünes Oszilloskop, Mondlicht.
 * Bewegte Teile (Sterne, Mastlicht, Röhren-Glimmen, Kontrolllampen, Oszilloskop-Spur, Magisches Auge, S-Meter, Dampf)
 * malt die Szene an den Ankerpunkten hier.
 */

const W = 480;
const H = 270;
const OUT = '#2d1b12';

// ------------------------------------------------------------------ Spielfläche (Geometrie unverändert)

/** Radio-Gehäuse (Welt-Koordinaten) */
export const RADIO = { x: 30, y: 40, w: 420, h: 168 };
/** Skalenfenster: 0 → X0, 100 → X1 */
export const WIN = { x: 56, y: 70, w: 368, h: 54 };
export const X0 = 64;
export const X1 = 416;
export const vx = (v: number) => X0 + (Math.max(0, Math.min(100, v)) / 100) * (X1 - X0);
/** Anzeige-Fenster in der Mitte unter der Skala */
export const DISP = { x: 158, y: 134, w: 164, h: 62 };

// ------------------------------------------------------------------ Raum

/** Oberkante des Dachsparrens, `d` = Abstand vom linken bzw. rechten Bildrand */
const slope = (d: number) => 100 - 0.6 * d;
const BEAM = 7;
/** Werkbank: Hinterkante, Vorderkante, Unterkante der Stirnseite; darunter Schatten, ab FLOOR Dielen */
const DESK = { back: 196, front: 226, edge: 231 };
const FLOOR = 244;

/** Dachfenster links: Parallelogramm parallel zur Schräge (Spalten x0 … x1−1) */
const SKY = { x0: 3, x1: 28, bot: (x: number) => Math.round(slope(x) - 5), top: (x: number) => Math.round(slope(x) - 47) };
/** Dachlinie der Nachbarhäuser im Fenster (kleiner Giebel bei x = 8) */
const roofline = (x: number) => SKY.bot(x) - 7 - Math.max(0, 4 - Math.abs(x - 8));
const MOON = { x: 8, y: 61, r: 4 };
/** Antennenmast draußen: Spalten 16–18, Spitze mit Warnlicht */
const MAST = { x: 17, top: SKY.top(17) + 8 };

/** Warnlicht auf dem Antennenmast (blinkt rot) */
export const MAST_LIGHT = { x: MAST.x, y: MAST.top - 1 };

/** Sterne im Dachfenster: Position, Phase, Tempo (funkeln in der Szene) */
export const STARS: { x: number; y: number; ph: number; sp: number; big: boolean }[] = (() => {
  const r = rng(5);
  const out: { x: number; y: number; ph: number; sp: number; big: boolean }[] = [];
  for (let tries = 0; tries < 400 && out.length < 16; tries++) {
    const x = SKY.x0 + 1 + Math.floor(r() * (SKY.x1 - SKY.x0 - 2));
    const y = SKY.top(x) + 2 + Math.floor(r() * (roofline(x) - SKY.top(x) - 4));
    if (x >= 14 && x <= 20) continue; // Mast
    if (y >= MAST.top - 2 && y <= MAST.top + 6 && x >= 10 && x <= 25) continue; // Richtantenne
    if (Math.hypot(x - MOON.x, y - MOON.y) < MOON.r + 2) continue;
    if (y < 39 && x > 11) continue; // hinter Kopfzeile/Zeitleiste
    if (out.some((s) => Math.abs(s.x - x) + Math.abs(s.y - y) < 4)) continue;
    out.push({ x, y, ph: r() * Math.PI * 2, sp: 0.6 + r() * 1.8, big: r() < 0.3 });
  }
  return out;
})();

/** Glimmende Röhren auf dem Empfänger im Regal (Mitte des Glühfadens) */
export const TUBES = [
  { x: 458, y: 115 },
  { x: 466, y: 115 },
  { x: 473, y: 117 },
];
/** Grüne Kontrolllampe am Empfänger */
export const RX_PILOT = { x: 456, y: 135 };
/** Bildschirm des Oszilloskops */
export const SCOPE = { x: 455, y: 176, w: 16, h: 15 };
/** Betriebslampe am Oszilloskop */
export const SCOPE_LAMP = { x: 474, y: 195 };
/** Kaffeebecher: Dampf steigt von hier auf */
export const MUG_STEAM = { x: 8, y: 206 };

// ------------------------------------------------------------------ Radio-Armaturen (Welt-Koordinaten)

/** Magisches Auge (Abstimmanzeige, grün) links über dem Lautstärkeknopf */
export const EYE = { x: 138, y: 141, r: 6 };
/** S-Meter rechts über dem Abstimmknopf: Skala und Drehpunkt des Zeigers */
export const SMETER = { x: 329, y: 134, w: 26, h: 14, px: 342, py: 148, len: 11 };
/** Kontrolllämpchen AN / RX / TX rechts über dem Lautsprecher */
export const RADIO_LAMPS = { an: { x: 366, y: 138 }, rx: { x: 390, y: 138 }, tx: { x: 414, y: 138 } };

// ------------------------------------------------------------------ Helfer

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const k = Math.max(0, Math.min(1, t));
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16));

/** Linie aus Pixeln (Breite 1 oder 2) */
function line(p: Pix, x0: number, y0: number, x1: number, y1: number, c: string, w = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 1.5));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.rect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), w, w, c);
  }
}

/** Weiche Kurve (Catmull-Rom) durch Punkte – für Kabel; `curl` > 0 = Spiralkabel */
function cable(p: Pix, pts: [number, number][], c: string, curl = 0) {
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [a, b, cc, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const len = Math.hypot(cc[0] - b[0], cc[1] - b[1]);
    const n = Math.max(2, Math.ceil(len * 2));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (k: 0 | 1) => 0.5 * (2 * b[k] + (-a[k] + cc[k]) * t + (2 * a[k] - 5 * b[k] + 4 * cc[k] - d[k]) * t2 + (-a[k] + 3 * b[k] - 3 * cc[k] + d[k]) * t3);
      let x = f(0);
      let y = f(1);
      if (curl) {
        const ph = (i + t) * len * 0.9;
        x += Math.cos(ph) * curl;
        y += Math.sin(ph) * curl;
      }
      p.px(Math.round(x), Math.round(y), c);
    }
  }
}

/** Ring (Ellipsenlinie) */
function ring(p: Pix, cx: number, cy: number, rx: number, ry: number, c: string) {
  const n = Math.ceil((rx + ry) * 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.px(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), c);
  }
}

/** Winzige 3×5-Pixelschrift (nur was Beschriftungen und Rufzeichen brauchen) */
const GLYPH: Record<string, string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  N: ['##.', '#.#', '#.#', '#.#', '#.#'],
  Q: ['.#.', '#.#', '#.#', '##.', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '9': ['###', '#.#', '###', '..#', '###'],
};

function tinyText(p: Pix, x: number, y: number, s: string, c: string) {
  let cx = x;
  for (const ch of s) {
    const g = GLYPH[ch];
    if (g) p.map(cx, y, g, { '#': c });
    cx += 4;
  }
}

// ------------------------------------------------------------------ Lichtpass

interface Light {
  x: number;
  y: number;
  rx: number;
  ry: number;
  k: number;
  tint: [number, number, number];
  /** Licht nur unterhalb (Lampenschirm hält es nach oben ab) */
  minY?: number;
}

const LIGHTS: Light[] = [
  // Gelenklampe: warmer Lichtfleck auf der Werkbank und der Wand darunter
  { x: 18, y: 206, rx: 50, ry: 40, k: 0.8, tint: [1.18, 1.0, 0.7], minY: 166 },
  // Röhren und Skala des Empfängers im Regal
  { x: 463, y: 118, rx: 24, ry: 22, k: 0.5, tint: [1.25, 0.82, 0.5] },
  // Oszilloskop (grün)
  { x: 463, y: 184, rx: 20, ry: 16, k: 0.32, tint: [0.6, 1.2, 0.8] },
  // Mondlicht aus dem Dachfenster
  { x: 15, y: 82, rx: 26, ry: 34, k: 0.3, tint: [0.8, 0.95, 1.3] },
];

/**
 * Nachtlicht: Grundhelligkeit leicht bläulich, dazu Bernstein-Schein vom Radio (fällt mit dem Abstand zum Gehäuse ab)
 * und die Lichtquellen aus `LIGHTS`. Helligkeit in Stufen mit Bayer-Dithering an den Übergängen.
 */
function light(p: Pix) {
  const img = p.g.getImageData(0, 0, W, H);
  const d = img.data;
  const step = 0.07;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const amb = 0.47;
      let lr = amb * 0.9;
      let lg = amb * 0.95;
      let lb = amb * 1.12;
      const dx = Math.max(RADIO.x - x, 0, x - (RADIO.x + RADIO.w));
      const dy = Math.max(RADIO.y - y, 0, y - (RADIO.y + RADIO.h));
      const gr = 0.5 * Math.exp(-Math.hypot(dx, dy) / 24);
      lr += gr * 1.15;
      lg += gr * 0.9;
      lb += gr * 0.55;
      for (const L of LIGHTS) {
        if (L.minY !== undefined && y < L.minY) continue;
        const dd = Math.hypot((x - L.x) / L.rx, (y - L.y) / L.ry);
        if (dd >= 1) continue;
        const f = L.k * Math.pow(1 - dd, 1.5);
        lr += f * L.tint[0];
        lg += f * L.tint[1];
        lb += f * L.tint[2];
      }
      const l = (lr + lg + lb) / 3;
      const q = l / step;
      const fl = Math.floor(q);
      const lq = (q - fl > BAYER[y & 3][x & 3] ? fl + 1 : fl) * step;
      const s = lq / l;
      const i = (y * W + x) * 4;
      d[i] = Math.min(255, d[i] * lr * s);
      d[i + 1] = Math.min(255, d[i + 1] * lg * s);
      d[i + 2] = Math.min(255, d[i + 2] * lb * s);
    }
  }
  p.g.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ Raum malen

/** Ganzer Hintergrund 480 × 270 (Radio kommt als eigenes Bild darüber) */
export function paintFunkbude(p: Pix) {
  const r = rng(41);
  paintWalls(p, r);
  paintSkylightFrame(p);
  paintMap(p);
  paintQsl(p);
  paintShelf(p);
  paintDesk(p, r);
  paintLamp(p);
  paintScope(p);
  paintDeskProps(p);
  light(p);
  // selbstleuchtend: nach dem Lichtpass
  paintSkylight(p, r);
  paintGlow(p);
}

function paintWalls(p: Pix, r: () => number) {
  // Giebelwand aus senkrechten Brettern
  p.rect(0, 0, W, DESK.back, '#5c3c28');
  for (let x = 0; x < W; x += 9) {
    p.vline(x, 0, DESK.back, '#3a2416');
    p.vline(x + 1, 0, DESK.back, '#6a4630');
  }
  for (let i = 0; i < 240; i++) p.hline(r() * W, r() * DESK.back, 2 + r() * 6, r() < 0.5 ? '#503422' : '#664430');
  for (let i = 0; i < 18; i++) {
    const kx = Math.floor(r() * W);
    const ky = Math.floor(r() * DESK.back);
    p.ellipse(kx, ky, 1.6, 1.1, '#3e2818');
  }
  // Dachschrägen links und rechts: Bretter parallel zum Sparren
  for (let dd = 0; dd < 175; dd++) {
    const top = slope(dd);
    for (let y = 0; y < top && y < H; y++) {
      const u = y + 0.6 * dd;
      const k = Math.floor(u / 8);
      const c = u % 8 < 1 ? '#2e1c12' : k % 2 ? '#4a2e1e' : '#533523';
      p.px(dd, y, c);
      p.px(W - 1 - dd, y, c);
    }
  }
  // Sparren (Balken unter der Schräge) mit Schatten darunter
  for (let dd = 0; dd < 175; dd++) {
    const y0 = Math.round(slope(dd));
    for (const x of [dd, W - 1 - dd]) {
      p.rect(x, y0, 1, BEAM, '#6a4228');
      p.px(x, y0, '#8e5c36');
      p.px(x, y0 + 1, '#7a4e2e');
      p.px(x, y0 + BEAM - 1, '#3e2414');
      p.rect(x, y0 + BEAM, 1, 2, '#3a2416');
    }
  }
  // Nagelköpfe im Sparren
  for (let dd = 4; dd < 175; dd += 22) {
    const y0 = Math.round(slope(dd)) + 3;
    p.px(dd, y0, '#a8a090');
    p.px(W - 1 - dd, y0, '#a8a090');
  }
  // Antennenkabel vom Dachfenster am Sparren entlang hinters Radio
  for (let dd = 2; dd < 44; dd++) {
    const y = Math.round(slope(dd)) + BEAM + 1;
    p.px(dd, y, '#16141a');
    if (dd % 9 === 4) p.rect(dd, y - 1, 2, 3, '#c8c0a8'); // Kabelschelle
  }
}

/** Holzrahmen des Dachfensters (vor dem Lichtpass, wird vom Mond beschienen) */
function paintSkylightFrame(p: Pix) {
  for (let x = SKY.x0 - 3; x < SKY.x1 + 2; x++) {
    const t = SKY.top(x) - 3;
    const b = SKY.bot(x) + 3;
    p.rect(x, t, 1, b - t, OUT);
    p.rect(x, t + 1, 1, b - t - 2, '#7a4e2e');
    p.px(x, t + 1, '#9a6a40');
    p.px(x, b - 2, '#4a2c18');
  }
}

/** Sternenhimmel, Mond, Nachbardächer und Mast im Dachfenster (selbstleuchtend, nach dem Lichtpass) */
function paintSkylight(p: Pix, r: () => number) {
  const bands = ['#090e2a', '#0d1436', '#121a42', '#18224e', '#1e2a5a', '#263466', '#2e3e72'];
  for (let x = SKY.x0; x < SKY.x1; x++) {
    const t0 = SKY.top(x);
    const b0 = SKY.bot(x);
    for (let y = t0; y <= b0; y++) {
      const t = (y - t0) / Math.max(1, b0 - t0);
      const q = t * (bands.length - 1);
      const fl = Math.floor(q);
      const idx = Math.min(bands.length - 1, q - fl > BAYER[y & 3][x & 3] ? fl + 1 : fl);
      p.px(x, y, bands[idx]);
    }
  }
  // schwache Sterne (die hellen funkeln in der Szene)
  for (let i = 0; i < 26; i++) {
    const x = SKY.x0 + Math.floor(r() * (SKY.x1 - SKY.x0));
    const y = SKY.top(x) + 1 + Math.floor(r() * (roofline(x) - SKY.top(x) - 2));
    if (x >= 14 && x <= 20) continue;
    p.px(x, y, '#5a6898');
  }
  // Mond (Sichel) mit Hof
  for (let y = MOON.y - 7; y <= MOON.y + 7; y++) {
    for (let x = Math.max(SKY.x0, MOON.x - 7); x <= MOON.x + 7; x++) {
      const dd = Math.hypot(x - MOON.x, y - MOON.y);
      if (dd > MOON.r + 0.5 && dd < MOON.r + 3 && (x + y) % 2 === 0 && y > SKY.top(x)) p.px(x, y, '#3a4a80');
    }
  }
  p.disc(MOON.x, MOON.y, MOON.r, '#f4ecc8');
  p.px(MOON.x - 2, MOON.y + 1, '#d8d0b0');
  p.px(MOON.x - 1, MOON.y - 2, '#d8d0b0');
  p.disc(MOON.x + 2, MOON.y - 1, MOON.r - 0.6, bands[2]);
  // Nachbardächer mit Schornstein und einem erleuchteten Fenster
  for (let x = SKY.x0; x < SKY.x1; x++) {
    const ry = roofline(x);
    p.rect(x, ry, 1, SKY.bot(x) - ry + 1, '#070a18');
    p.px(x, ry, '#1e2850');
  }
  const cy = roofline(23);
  p.rect(22, cy - 5, 3, 5, '#070a18');
  p.hline(21, cy - 6, 5, '#1e2850');
  p.rect(7, roofline(7) + 3, 2, 2, '#e8b04a');
  // Antennenmast (Gittermast) mit Richtantenne oben
  const foot = roofline(MAST.x);
  for (let y = MAST.top; y < foot; y++) {
    p.px(MAST.x - 1, y, '#04060e');
    p.px(MAST.x + 1, y, '#04060e');
    if ((y - MAST.top) % 4 === 0) p.px(MAST.x, y, '#04060e');
    else if ((y - MAST.top) % 4 === 2) p.px(MAST.x, y, '#0c1230');
  }
  p.hline(MAST.x - 6, MAST.top + 2, 13, '#04060e');
  for (const ex of [-5, -2, 3, 6]) p.vline(MAST.x + ex, MAST.top, 5, '#04060e');
  p.rect(MAST.x - 1, MAST.top - 1, 2, 2, '#5a1a14'); // Warnlicht (aus)
  // Spiegelung im Glas
  for (let k = 0; k < 6; k++) p.px(SKY.x0 + 2 + k, SKY.top(SKY.x0 + 2 + k) + 6, '#4a5a92');
  for (let k = 0; k < 3; k++) p.px(SKY.x0 + 3 + k, SKY.top(SKY.x0 + 3 + k) + 8, '#3a4a82');
}

/** Weltkarte (40 × 22 Felder) an der Wand links: Land-Spannen pro Zeile [von, bis] */
const LAND: [number, number][][] = [
  [],
  [[2, 9], [13, 16], [21, 22], [24, 36]],
  [[1, 11], [13, 16], [20, 23], [24, 38]],
  [[2, 11], [14, 15], [19, 39]],
  [[3, 11], [19, 38]],
  [[4, 11], [19, 37]],
  [[4, 10], [19, 23], [25, 35]],
  [[5, 9], [18, 24], [26, 29], [31, 34]],
  [[6, 9], [18, 25], [27, 29], [31, 33]],
  [[7, 9], [18, 26], [28, 28], [31, 33]],
  [[8, 9], [19, 26], [32, 34]],
  [[10, 13], [21, 25], [32, 35]],
  [[10, 15], [22, 25], [33, 36]],
  [[10, 15], [22, 25]],
  [[11, 15], [22, 24], [32, 37]],
  [[11, 14], [22, 24], [31, 37]],
  [[11, 13], [23, 23], [32, 36]],
  [[11, 12], [35, 35]],
  [[11, 11]],
  [],
  [],
  [[0, 39]],
];

function paintMap(p: Pix) {
  const mx = 4;
  const my = 114;
  p.rect(mx - 2, my - 2, 44, 26, OUT);
  p.rect(mx - 1, my - 1, 42, 24, '#d8c8a0');
  p.rect(mx, my, 40, 22, '#4a78a0');
  for (let c = 5; c < 40; c += 5) p.vline(mx + c, my, 22, '#5684ac');
  for (let rr = 5; rr < 22; rr += 5) p.hline(mx, my + rr, 40, '#5684ac');
  LAND.forEach((spans, row) => {
    for (const [a, b] of spans) {
      for (let c = a; c <= b; c++) {
        const ice = row >= 20 || (c >= 13 && c <= 16 && row <= 3);
        const desert = row >= 7 && row <= 9 && c >= 19 && c <= 25;
        p.px(mx + c, my + row, ice ? '#e8eef0' : desert ? '#d4bc7c' : (c + row) % 5 === 0 ? '#8eae5e' : '#a2bc6c');
      }
    }
  });
  // Faden von der Heimat-Nadel zu den Funkkontakten
  for (let c = 10; c < 21; c += 2) p.px(mx + c, my + 5, '#d84a3a');
  for (let k = 0; k < 7; k++) p.px(mx + 20 - k, my + 6 + k, '#d84a3a');
  // Stecknadeln: Kopf 2 × 2 mit Glanzpunkt
  const pins: [number, number, string][] = [
    [21, 5, '#e04a3f'],
    [9, 5, '#ffd25e'],
    [13, 13, '#46b04a'],
    [24, 10, '#f4f4f4'],
    [27, 3, '#3f8fe0'],
  ];
  for (const [c, row, col] of pins) {
    p.px(mx + c, my + row + 1, '#2a2a2a');
    p.rect(mx + c - 1, my + row - 1, 2, 2, col);
    p.px(mx + c - 1, my + row - 1, '#ffffff');
  }
}

/** Gelenklampe auf der Werkbank links (grüner Emailleschirm) */
function paintLamp(p: Pix) {
  p.ellipse(10, 199, 8, 3, OUT);
  p.ellipse(10, 199, 7, 2, '#2e4a3c');
  p.hline(6, 198, 8, '#4a6e5a');
  line(p, 9, 197, 4, 180, OUT, 2);
  line(p, 10, 197, 5, 180, '#3e5e4c');
  line(p, 5, 180, 16, 162, OUT, 2);
  line(p, 6, 180, 17, 162, '#3e5e4c');
  line(p, 7, 183, 14, 172, '#8a8a80'); // Feder
  p.disc(5, 180, 1.6, '#9a9a90');
  // Schirm (Trapez, nach unten offen)
  for (let y = 158; y <= 169; y++) {
    const t = (y - 158) / 11;
    const a = Math.round(15 - t * 5);
    const b = Math.round(19 + t * 7);
    p.hline(a - 1, y, b - a + 3, OUT);
    p.hline(a, y, b - a + 1, '#2f5c46');
    p.px(a, y, '#4e8466');
    p.px(a + 1, y, '#3e7056');
  }
  p.hline(10, 169, 18, '#1e3a2c');
}

/** QSL-Karten an der rechten Dachschräge: erfundene Rufzeichen (Präfix Q – an kein Land vergeben) */
function paintQsl(p: Pix) {
  const card = (x: number, y: number, w: number, h: number, base: string, band: string, call: string, pin: string) => {
    p.rect(x + 1, y + 1, w, h, '#24160e'); // Schatten
    p.rect(x, y, w, h, OUT);
    p.rect(x + 1, y + 1, w - 2, h - 2, base);
    p.rect(x + 1, y + 1, w - 2, 3, band);
    tinyText(p, x + 2, y + 5, call, '#2d1b12');
    p.px(Math.floor(x + w / 2), y + 1, pin);
    p.px(Math.floor(x + w / 2), y, '#f4f4f4');
  };
  card(461, 57, 18, 12, '#f0dc8a', '#3f8fe0', 'Q7FK', '#e04a3f');
  card(453, 42, 19, 12, '#f2ecdc', '#c8483a', 'QL4N', '#46b04a');
  card(451, 66, 15, 12, '#bcd8e8', '#46b04a', 'QX9', '#ffd25e');
}

/** Regal rechts: Kurzwellen-Empfänger mit Röhren obendrauf, darunter aufgerollte Kabel am Nagel */
function paintShelf(p: Pix) {
  // Brett + Winkel
  p.rect(446, 140, 34, 4, OUT);
  p.rect(446, 140, 34, 3, '#8a5634');
  p.hline(446, 140, 34, '#a86e42');
  for (let k = 0; k < 7; k++) p.hline(478 - k, 144 + k, k + 1, k === 6 ? OUT : '#6a4228');
  // Empfänger
  p.rect(450, 120, 30, 21, OUT);
  p.rect(451, 121, 28, 19, '#4a584e');
  p.hline(451, 121, 28, '#66766a');
  p.vline(478, 122, 18, '#3a463e');
  p.rect(453, 123, 16, 9, OUT); // Skalenfenster (leuchtet, s. paintGlow)
  p.disc(472, 127, 2.6, OUT);
  p.disc(472, 127, 1.8, '#1c1c20');
  p.px(471, 126, '#5a5a64');
  p.disc(472, 135, 2.6, OUT);
  p.disc(472, 135, 1.8, '#1c1c20');
  p.px(471, 134, '#5a5a64');
  p.rect(RX_PILOT.x - 2, RX_PILOT.y - 2, 4, 4, '#8a8a80');
  p.rect(RX_PILOT.x - 1, RX_PILOT.y - 1, 2, 2, '#1e3a24');
  p.rect(461, 134, 3, 3, '#c8c4b8');
  p.px(462, 133, '#e8e4d8');
  // Röhren obendrauf: Glaskolben mit Sockel
  for (const [i, t] of TUBES.entries()) {
    const h = i === 2 ? 9 : 12;
    const top = 121 - h;
    p.rect(t.x - 3, top, 6, h, OUT);
    p.rect(t.x - 2, top + 1, 4, h - 1, '#5a4a44');
    p.rect(t.x - 2, top + 1, 4, 2, '#9a9aa8'); // verspiegelter Getter oben
    p.vline(t.x - 2, top + 3, h - 5, '#a8b0b0');
    p.rect(t.x - 3, 119, 6, 2, '#2a2420');
  }
  // aufgerollte Kabel hängen als Schlaufen am Nagel
  const loop = (nx: number, ny: number, rx: number, ry: number, off: number, c: string) => {
    const n = Math.ceil((rx + ry) * 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const u = (1 - Math.cos(a)) / 2;
      p.px(Math.round(nx + off * u + rx * Math.sin(a) * (0.35 + 0.65 * u)), Math.round(ny + 2 * ry * u), c);
    }
  };
  loop(466, 151, 7, 8, -1, '#16141a');
  loop(466, 151, 6, 7, 0, '#16141a');
  loop(466, 151, 5, 8, 1, '#3a3a40');
  loop(466, 151, 4, 6, 2, '#8a3024');
  cable(p, [[462, 166], [460, 170], [461, 173]], '#16141a');
  p.rect(465, 150, 2, 2, '#b8b8b0');
}

/** Werkbank, Schatten darunter und Dielenboden */
function paintDesk(p: Pix, r: () => number) {
  p.rect(0, DESK.back, W, DESK.front - DESK.back, '#7c4c2e');
  p.hline(0, DESK.back, W, '#4e2e1a');
  for (let i = 0; i < 70; i++) p.hline(r() * W, DESK.back + 2 + r() * (DESK.front - DESK.back - 3), 6 + r() * 26, r() < 0.55 ? '#6c4026' : '#8a5634');
  p.hline(0, DESK.front, W, '#a8703e');
  p.rect(0, DESK.front + 1, W, DESK.edge - DESK.front - 1, '#5e361e');
  p.hline(0, DESK.edge, W, OUT);
  // unter der Werkbank: Schatten, Seitenwangen
  p.rect(0, DESK.edge + 1, W, FLOOR - DESK.edge - 1, '#24160e');
  p.rect(0, DESK.edge + 1, 7, FLOOR - DESK.edge - 1, '#4a2c1a');
  p.rect(W - 7, DESK.edge + 1, 7, FLOOR - DESK.edge - 1, '#4a2c1a');
  p.vline(7, DESK.edge + 1, FLOOR - DESK.edge - 1, OUT);
  p.vline(W - 8, DESK.edge + 1, FLOOR - DESK.edge - 1, OUT);
  // Dielen
  p.rect(0, FLOOR, W, H - FLOOR, '#5e3c26');
  for (let y = FLOOR; y < H; y += 6) {
    p.hline(0, y, W, '#2e1c12');
    p.hline(0, y + 1, W, '#6c482e');
    const off = Math.floor(r() * 60);
    for (let x = off; x < W; x += 52 + Math.floor(r() * 30)) {
      p.vline(x, y + 1, 5, '#2e1c12');
      p.px(x + 2, y + 3, '#8a7a68');
    }
  }
  for (let i = 0; i < 50; i++) p.hline(r() * W, FLOOR + 2 + r() * (H - FLOOR - 3), 4 + r() * 14, r() < 0.5 ? '#523420' : '#684430');
  // Schatten der Werkbank auf den Dielen
  p.hline(0, FLOOR, W, '#1e120a');
}

/** Oszilloskop auf der Werkbank rechts (Bildschirm leuchtet, die Spur malt die Szene) */
function paintScope(p: Pix) {
  p.rect(458, 168, 16, 5, OUT);
  p.rect(460, 169, 12, 3, '#4a4a4e');
  p.rect(452, 172, 28, 29, OUT);
  p.rect(453, 173, 26, 27, '#6e7e72');
  p.hline(453, 173, 26, '#8e9e92');
  p.vline(478, 174, 26, '#56645a');
  p.hline(453, 199, 26, '#56645a');
  p.rect(SCOPE.x - 1, SCOPE.y - 1, SCOPE.w + 2, SCOPE.h + 2, '#1a1a1c');
  for (const ky of [179, 186]) {
    p.disc(475, ky, 2.2, OUT);
    p.disc(475, ky, 1.4, '#1c1c20');
    p.px(474, ky - 1, '#6a6a74');
  }
  for (const bx of [455, 460, 465]) {
    p.rect(bx, 194, 4, 3, OUT);
    p.rect(bx, 194, 3, 2, '#e0d8c0');
  }
  p.rect(SCOPE_LAMP.x - 1, SCOPE_LAMP.y - 1, 3, 3, OUT);
}

/** Werkbank vorn: Morsetaste, Logbuch, Kopfhörer, Kaffeebecher und Kabelsalat */
function paintDeskProps(p: Pix) {
  // Kabelsalat: aus dem Radio über die Werkbank und über die Kante
  cable(p, [[98, 204], [95, 213], [86, 221], [82, 228], [83, 236]], '#16141a');
  cable(p, [[112, 204], [117, 214], [125, 223], [128, 231], [127, 238]], '#a83428');
  cable(p, [[364, 204], [371, 214], [379, 223], [377, 232], [378, 239]], '#7e7e78');
  cable(p, [[382, 204], [389, 212], [399, 219], [404, 226], [403, 234]], '#16141a');
  ring(p, 398, 219, 5, 3, '#16141a');
  ring(p, 398, 219, 4, 2, '#16141a');
  // Morsetaste (Mitte – dort steht nie jemand)
  cable(p, [[231, 218], [227, 214], [225, 208], [225, 204]], '#16141a');
  p.rect(230, 214, 21, 7, OUT);
  p.rect(231, 215, 19, 5, '#2c2c34');
  p.hline(231, 215, 19, '#4c4c58');
  p.rect(234, 211, 5, 4, OUT);
  p.rect(235, 212, 3, 3, '#c8a050');
  p.rect(233, 210, 17, 4, OUT);
  p.rect(234, 211, 15, 2, '#d9b45a');
  p.hline(234, 211, 15, '#f2d684');
  p.disc(249, 211, 3.4, OUT);
  p.disc(249, 211, 2.4, '#16161a');
  p.px(248, 210, '#62626e');
  p.px(244, 214, '#e8e0c0');
  // Logbuch, aufgeschlagen, mit Bleistift
  p.rect(184, 210, 32, 15, OUT);
  p.rect(185, 211, 30, 13, '#2a4a6e');
  p.rect(187, 212, 12, 10, '#ece2c4');
  p.rect(201, 212, 12, 10, '#ece2c4');
  p.vline(199, 212, 10, '#bcae8a');
  p.vline(200, 212, 10, '#d4c8a4');
  const lens = [8, 6, 9, 5, 7, 4, 9, 7, 3, 8];
  for (let k = 0; k < 5; k++) {
    p.hline(188, 213 + k * 2, lens[k], '#5a5a8a');
    p.hline(202, 213 + k * 2, lens[k + 5], '#5a5a8a');
  }
  line(p, 203, 224, 215, 216, '#e8b83a');
  p.px(215, 216, '#3a2a1a');
  p.px(203, 224, '#e88a8a');
  // Kopfhörer (Bügel + zwei Muscheln) mit Spiralkabel ins Radio
  cable(p, [[292, 223], [300, 219], [306, 212], [309, 206]], '#16141a', 1);
  for (let k = 0; k <= 24; k++) {
    const a = Math.PI + (k / 24) * Math.PI;
    const x = Math.round(280 + Math.cos(a) * 12);
    const y = Math.round(216 + Math.sin(a) * 6);
    p.rect(x, y - 1, 2, 3, OUT);
  }
  for (let k = 0; k <= 24; k++) {
    const a = Math.PI + (k / 24) * Math.PI;
    p.px(Math.round(280 + Math.cos(a) * 12), Math.round(216 + Math.sin(a) * 6), '#56565e');
    p.px(Math.round(280 + Math.cos(a) * 11.5), Math.round(215 + Math.sin(a) * 6), '#7a7a84');
  }
  for (const cx of [268, 292]) {
    p.ellipse(cx, 219, 5, 6, OUT);
    p.ellipse(cx, 219, 4, 5, '#3e322c');
    p.ellipse(cx, 219, 2.4, 3.2, '#1a1414');
    p.px(cx - 2, 216, '#6e5e54');
  }
  // Kaffeebecher (Emaille) links vorn
  p.rect(2, 206, 11, 13, OUT);
  p.rect(3, 207, 9, 11, '#ddd6c6');
  p.hline(3, 207, 9, '#3a6aa8');
  p.hline(3, 217, 9, '#3a6aa8');
  p.hline(4, 208, 7, '#3a2214');
  p.vline(4, 209, 7, '#f4eee2');
  ring(p, 13, 212, 2.5, 3, OUT);
  ring(p, 13, 212, 1.5, 2, '#ddd6c6');
}

/** Selbstleuchtendes nach dem Lichtpass: Lampenbirne, Empfänger-Skala, Röhren-Glühfäden, Oszilloskop-Glas */
function paintGlow(p: Pix) {
  // Lampe: Birne und Innenseite des Schirms
  p.hline(11, 168, 16, '#c8a050');
  p.ellipse(18, 169, 4, 1.6, '#fff4c8');
  p.hline(16, 169, 5, '#ffffff');
  // Skala des Empfängers
  for (let x = 454; x < 468; x++) {
    const t = Math.abs(x - 461) / 7;
    p.vline(x, 124, 7, mix('#ffd27a', '#e09a3a', t));
    if (x % 2 === 0) p.px(x, 124, '#8a5a24');
  }
  p.vline(460, 124, 7, '#d8302a');
  // Röhren: warmes Glas um den Glühfaden
  for (const [i, t] of TUBES.entries()) {
    const h = i === 2 ? 9 : 12;
    const top = 121 - h;
    p.rect(t.x - 2, top + 4, 4, h - 6, '#8a5034');
    p.vline(t.x - 2, top + 4, h - 6, '#b8a8a0');
    p.vline(t.x, top + 5, h - 8, '#ffb050');
  }
  // Oszilloskop-Glas mit Raster
  p.rect(SCOPE.x, SCOPE.y, SCOPE.w, SCOPE.h, '#082014');
  for (let x = SCOPE.x + 3; x < SCOPE.x + SCOPE.w; x += 4) p.vline(x, SCOPE.y, SCOPE.h, '#10331f');
  for (let y = SCOPE.y + 3; y < SCOPE.y + SCOPE.h; y += 4) p.hline(SCOPE.x, y, SCOPE.w, '#10331f');
  p.hline(SCOPE.x, SCOPE.y + 7, SCOPE.w, '#164428');
  p.rect(SCOPE_LAMP.x, SCOPE_LAMP.y, 1, 1, '#6aff96');
}

// ------------------------------------------------------------------ Radio

/**
 * Großes Röhrenradio aus dunklem Nussbaum (lokale Koordinaten): Messingrahmen, hinterleuchtete Skala,
 * Bandtasten, Magisches Auge, S-Meter, Kontrolllämpchen, Stoff-Lautsprecher, Anzeige mit dunkelgrünem Glas,
 * Bakelit-Drehknöpfe. Leuchtende Teile (Auge, Zeiger, Lämpchen) malt die Szene darüber.
 */
export function paintRadio(): Pix {
  const Wr = RADIO.w;
  const Hr = RADIO.h;
  const p = new Pix(Wr, Hr);
  const r = rng(77);
  const WOOD = '#5c341e';
  // Gehäuse mit abgerundeten Ecken
  p.rect(6, 0, Wr - 12, Hr, OUT);
  p.rect(0, 6, Wr, Hr - 12, OUT);
  p.rect(2, 2, Wr - 4, Hr - 4, OUT);
  p.rect(6, 2, Wr - 12, Hr - 4, WOOD);
  p.rect(2, 6, Wr - 4, Hr - 12, WOOD);
  p.rect(4, 4, Wr - 8, Hr - 8, WOOD);
  for (let i = 0; i < 80; i++) p.hline(6 + r() * (Wr - 40), 6 + r() * (Hr - 12), 8 + r() * 30, r() < 0.5 ? '#4c2a16' : '#6c4026');
  p.hline(8, 3, Wr - 16, '#8a5634');
  p.hline(8, 4, Wr - 16, '#744628');
  p.hline(8, Hr - 5, Wr - 16, '#3a1e10');
  p.hline(8, Hr - 4, Wr - 16, '#2e180c');
  // Messing-Zierlinie innen
  p.rect(7, 7, Wr - 14, 1, '#8a6a30');
  p.rect(7, Hr - 8, Wr - 14, 1, '#6a4e22');
  p.rect(7, 7, 1, Hr - 14, '#8a6a30');
  p.rect(Wr - 8, 7, 1, Hr - 14, '#6a4e22');

  const wx = WIN.x - RADIO.x;
  const wy = WIN.y - RADIO.y;
  // Bernstein-Schein der Skala auf dem Holz (gedithert, nach außen schwächer)
  for (let d = 6; d >= 1; d--) {
    const c = mix(WOOD, '#c8843a', (7 - d) / 9);
    for (let y = wy - 4 - d; y < wy + WIN.h + 4 + d; y++) {
      for (let x = wx - 4 - d; x < wx + WIN.w + 4 + d; x++) {
        const edge = x === wx - 4 - d || x === wx + WIN.w + 3 + d || y === wy - 4 - d || y === wy + WIN.h + 3 + d;
        if (edge && (d < 3 || (x + y) % 2 === 0)) p.px(x, y, c);
      }
    }
  }
  // Pol-Plakette oben
  p.rect(19, 4, Wr - 38, 24, OUT);
  p.rect(20, 5, Wr - 40, 22, '#16100c');
  p.rect(21, 6, Wr - 42, 1, '#3a2616');
  // Messingrahmen + hinterleuchtete Skala (Mitte heller)
  p.rect(wx - 4, wy - 4, WIN.w + 8, WIN.h + 8, '#6e5320');
  p.rect(wx - 3, wy - 3, WIN.w + 6, WIN.h + 6, '#d9b45a');
  p.hline(wx - 3, wy - 3, WIN.w + 6, '#f0d488');
  p.rect(wx - 1, wy - 1, WIN.w + 2, WIN.h + 2, '#6e5320');
  for (let x = 0; x < WIN.w; x++) {
    const t = Math.abs(x - WIN.w / 2) / (WIN.w / 2);
    p.vline(wx + x, wy, WIN.h, mix('#fff2c4', '#f0d08a', t * t));
    p.vline(wx + x, wy + WIN.h - 6, 6, mix('#f2dc9e', '#e6c27a', t * t));
  }
  p.hline(wx, wy, WIN.w, '#fffbe6');
  p.hline(wx, wy + 1, WIN.w, '#fff6d6');
  // Skalenstriche oben und unten, große alle 10
  for (let v = 0; v <= 100; v += 2) {
    const x = Math.round(vx(v)) - RADIO.x;
    const len = v % 10 === 0 ? 10 : v % 5 === 0 ? 6 : 3;
    const col = v % 10 === 0 ? '#3d2414' : '#7a5a3a';
    p.vline(x, wy + 2, len, col);
    p.vline(x, wy + WIN.h - 2 - len, len, col);
  }
  p.hline(vx(0) - RADIO.x, wy + WIN.h / 2, vx(100) - vx(0) + 1, '#d3ad6c');

  // Bandtasten links über dem Lautsprecher (KW gedrückt)
  ['LW', 'MW', 'KW', 'UK'].forEach((lab, i) => {
    const kx = 18 + i * 18;
    const down = i === 2;
    const ky = 93 + (down ? 1 : 0);
    p.rect(kx - 1, 92, 16, 12, OUT);
    p.rect(kx, ky, 14, 9 - (down ? 1 : 0), down ? '#c8b894' : '#ece2c6');
    p.hline(kx, ky + 8 - (down ? 1 : 0), 14, down ? '#a89874' : '#b8a888');
    tinyText(p, kx + 4, ky + 2, lab, down ? '#7a3a1a' : '#3d2414');
  });
  // Kontrolllämpchen rechts: Fassung + Beschriftung (leuchten in der Szene)
  for (const [lab, L] of [
    ['AN', RADIO_LAMPS.an],
    ['RX', RADIO_LAMPS.rx],
    ['TX', RADIO_LAMPS.tx],
  ] as const) {
    const lx = L.x - RADIO.x;
    const ly = L.y - RADIO.y;
    p.disc(lx, ly, 4, OUT);
    p.disc(lx, ly, 3, '#a8843a');
    p.disc(lx, ly, 2, '#2a1e16');
    tinyText(p, lx + 6, ly - 2, lab, '#d8c08a');
  }
  // Magisches Auge: Messingring, dunkles Glas
  const ex = EYE.x - RADIO.x;
  const ey = EYE.y - RADIO.y;
  p.disc(ex, ey, EYE.r + 3, OUT);
  p.disc(ex, ey, EYE.r + 2, '#b8944a');
  p.disc(ex, ey, EYE.r + 1, '#6e5320');
  p.disc(ex, ey, EYE.r, '#0a1a10');
  // S-Meter: Messingrahmen, Bernstein-Skala mit Bogen
  const sx = SMETER.x - RADIO.x;
  const sy = SMETER.y - RADIO.y;
  p.rect(sx - 2, sy - 2, SMETER.w + 4, SMETER.h + 4, OUT);
  p.rect(sx - 1, sy - 1, SMETER.w + 2, SMETER.h + 2, '#b8944a');
  for (let x = 0; x < SMETER.w; x++) p.vline(sx + x, sy, SMETER.h, mix('#ffd88a', '#e8a84a', Math.abs(x - SMETER.w / 2) / (SMETER.w / 2)));
  const ppx = SMETER.px - RADIO.x;
  const ppy = SMETER.py - RADIO.y;
  for (let a = -50; a <= 50; a += 10) {
    const rad = (a * Math.PI) / 180;
    const red = a > 20;
    for (const rr of a % 20 === 10 ? [10] : [9, 10]) p.px(Math.round(ppx + Math.sin(rad) * rr), Math.round(ppy - Math.cos(rad) * rr), red ? '#c8302a' : '#5a3414');
  }
  tinyText(p, sx + 1, sy + 1, 'S', '#5a3414');
  p.rect(ppx - 1, ppy - 1, 3, 2, OUT);

  // Lautsprecher: Stoffbespannung mit drei Holzleisten
  const grille = (gx: number) => {
    p.rect(gx, 108, 80, 52, OUT);
    p.rect(gx + 2, 110, 76, 48, '#3a281c');
    for (let y = 110; y < 158; y++) for (let x = gx + 2; x < gx + 78; x++) if ((x + y) % 2 === 0) p.px(x, y, (x * 3 + y) % 5 === 0 ? '#2a1c12' : '#463022');
    for (const lx of [gx + 20, gx + 39, gx + 58]) {
      p.rect(lx, 110, 3, 48, '#6c4026');
      p.vline(lx, 110, 48, '#8a5634');
      p.vline(lx + 2, 110, 48, '#3e2414');
    }
  };
  grille(12);
  grille(Wr - 92);
  // Anzeige in der Mitte: Messingrahmen, dunkelgrünes Glas mit Zeilen
  const dx = DISP.x - RADIO.x;
  const dy = DISP.y - RADIO.y;
  p.rect(dx - 3, dy - 3, DISP.w + 6, DISP.h + 6, '#6e5320');
  p.rect(dx - 2, dy - 2, DISP.w + 4, DISP.h + 4, '#d9b45a');
  p.hline(dx - 2, dy - 2, DISP.w + 4, '#f0d488');
  p.rect(dx, dy, DISP.w, DISP.h, '#0b1510');
  for (let y = dy; y < dy + DISP.h; y += 3) p.hline(dx, y, DISP.w, '#101e17');
  for (const [cx, cy] of [
    [dx, dy],
    [dx + DISP.w - 1, dy],
    [dx, dy + DISP.h - 1],
    [dx + DISP.w - 1, dy + DISP.h - 1],
  ]) p.px(cx, cy, '#6e5320');
  // Drehknöpfe aus Bakelit mit Messingkappe, darunter Beschriftung
  for (const [kx, ang, lab] of [
    [106, -0.7, 'LAUT'],
    [Wr - 106, 0.5, 'FREQ'],
  ] as const) {
    p.disc(kx, 124, 12, OUT);
    p.disc(kx, 124, 11, '#241c18');
    for (let a = 0; a < 16; a++) {
      const rad = (a / 16) * Math.PI * 2;
      p.px(kx + Math.cos(rad) * 10, 124 + Math.sin(rad) * 10, '#3e3430');
    }
    p.disc(kx - 2, 121, 6, '#2e2420');
    p.disc(kx, 124, 5, '#8a6a2a');
    p.disc(kx, 124, 4, '#c8a050');
    p.px(kx - 2, 122, '#f0d488');
    p.px(kx - 1, 122, '#e8c870');
    for (let k = 5; k <= 9; k++) p.px(kx + Math.sin(ang) * k, 124 - Math.cos(ang) * k, '#ffcf5a');
    tinyText(p, kx - 7, 139, lab, '#c8a868');
  }
  // Füße
  p.rect(30, Hr - 3, 30, 3, OUT);
  p.rect(Wr - 60, Hr - 3, 30, 3, OUT);
  return p;
}
