import { Pix, rng, shade } from './pix';
import type { GcColor } from '../../shared/geheimcode';

/**
 * Geheimcode: Lagezentrum von oben – ein dunkelblauer Stadtplan („Lageplan“) liegt auf dem Nussbaum-Tisch, darüber
 * hängt eine Lampe (Lichtkegel in der Mitte, Ränder im Dunkeln). Straßenraster, Blöcke, ein Fluss mit Brücken, ein Park,
 * Gleise, rote Kreise um Verdachtsorte, Stecknadeln, ein Kaffeerand, ein Bleistift und eine Windrose am Rand.
 * Darauf liegen die 20 Codewort-Karteikarten (Raster 5 × 4, `GC_GRID`).
 * Bewegtes (Staub im Licht, Lampenflackern, Mehrheits-Rahmen, Alarm-Rundumlicht) malt die Szene.
 */

const W = 480;
const H = 270;
const OUT = '#14100c';

/** Kartenraster auf dem TV: 5 Spalten × 4 Reihen à 80 × 32 px, 4 px Abstand */
export const GC_GRID = { x: 32, y: 64, cw: 80, ch: 32, gap: 4, cols: 5 };
/** Mitte der Karte `i` */
export const gcCardPos = (i: number) => ({
  x: GC_GRID.x + (i % GC_GRID.cols) * (GC_GRID.cw + GC_GRID.gap) + GC_GRID.cw / 2,
  y: GC_GRID.y + Math.floor(i / GC_GRID.cols) * (GC_GRID.ch + GC_GRID.gap) + GC_GRID.ch / 2,
});
/** Lampe (Mitte des Lichtkegels) */
export const GC_LAMP = { x: 240, y: 132 };

const MAP = { x: 6, y: 4, w: 468, h: 262 };
const PAPER = '#1d3a40';
const BLOCK = '#21434a';
const BLOCK_HI = '#27505a';
const STREET = '#3d6b72';
const STREET_HI = '#5a8a8f';
const WATER = '#132c3a';
const WATER_HI = '#2a5670';
const PARK = '#1f4636';
const PARK_DOT = '#2c5f45';
const INKRED = '#c0392b';

// ------------------------------------------------------------------ Lichtpass

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((r) => r.map((v) => (v + 0.5) / 16));

/** Hängelampe: warmer Kegel in der Mitte, kühles Dunkel zum Rand, in Stufen mit Bayer-Dithering */
function light(p: Pix) {
  const img = p.g.getImageData(0, 0, W, H);
  const d = img.data;
  const step = 0.08;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dd = Math.hypot((x - GC_LAMP.x) / 270, (y - GC_LAMP.y) / 170);
      const k = Math.max(0, 1 - dd);
      const l = 0.32 + 0.95 * Math.pow(k, 1.3);
      const q = l / step;
      const fl = Math.floor(q);
      const lq = (q - fl > BAYER[y & 3][x & 3] ? fl + 1 : fl) * step;
      const warm = Math.pow(k, 2);
      const i = (y * W + x) * 4;
      d[i] = Math.min(255, d[i] * lq * (1 + 0.32 * warm));
      d[i + 1] = Math.min(255, d[i + 1] * lq * (1 + 0.12 * warm));
      d[i + 2] = Math.min(255, d[i + 2] * lq * (0.92 - 0.12 * warm + (1 - k) * 0.12));
    }
  }
  p.g.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ Tisch + Lageplan

function paintTable(p: Pix, r: () => number) {
  p.rect(0, 0, W, H, '#3b2414');
  for (let y = 0; y < H; y += 3) {
    const c = r() < 0.5 ? '#43291a' : '#331f12';
    p.hline(0, y + Math.floor(r() * 2), W, c);
  }
  p.speckle(0, 0, W, H, '#4c2f1d', 500, r);
}

function paintMap(p: Pix, r: () => number) {
  const { x, y, w, h } = MAP;
  // Schatten unter dem Blatt, dann das Blatt
  p.rect(x + 3, y + 3, w, h, 'rgba(0,0,0,0.45)');
  p.rect(x, y, w, h, PAPER);
  p.clip(x, y, w, h, () => {
    // Blöcke zwischen den Straßen (unregelmäßiges Raster)
    const cols = [x, 52, 104, 148, 196, 252, 300, 348, 402, 446, x + w];
    const rows = [y, 38, 74, 112, 150, 186, 222, y + h];
    for (let i = 0; i < cols.length - 1; i++) {
      for (let j = 0; j < rows.length - 1; j++) {
        const bx = cols[i] + 4;
        const by = rows[j] + 4;
        const bw = cols[i + 1] - cols[i] - 8;
        const bh = rows[j + 1] - rows[j] - 8;
        if (bw < 6 || bh < 6) continue;
        p.rect(bx, by, bw, bh, BLOCK);
        // Häuser im Block
        for (let k = 0; k < 4; k++) {
          const hw = 6 + Math.floor(r() * 10);
          const hh = 5 + Math.floor(r() * 8);
          const hx = bx + 2 + Math.floor(r() * Math.max(1, bw - hw - 4));
          const hy = by + 2 + Math.floor(r() * Math.max(1, bh - hh - 4));
          p.rect(hx, hy, hw, hh, BLOCK_HI);
          p.hline(hx, hy + hh, hw, shade(BLOCK, 0.8));
        }
      }
    }
    // Straßen
    for (const cx of cols.slice(1, -1)) {
      p.rect(cx - 2, y, 4, h, STREET);
      p.vline(cx, y, h, STREET_HI);
    }
    for (const ry of rows.slice(1, -1)) {
      p.rect(x, ry - 2, w, 4, STREET);
      p.hline(x, ry, w, STREET_HI);
    }
    // Hauptstraße diagonal
    for (let t = 0; t < 520; t++) {
      const sx = x + t;
      const sy = y + 20 + Math.round(t * 0.42);
      p.rect(sx, sy - 2, 1, 5, STREET);
      p.px(sx, sy, STREET_HI);
    }
    // Park
    p.rect(256, 116, 88, 66, PARK);
    for (let k = 0; k < 90; k++) p.px(258 + Math.floor(r() * 84), 118 + Math.floor(r() * 62), PARK_DOT);
    p.ellipse(300, 150, 14, 8, WATER);
    p.ellipse(300, 150, 12, 6, '#183847');
    // Fluss mit Brücken (Sinus quer übers Blatt)
    for (let sx = x; sx < x + w; sx++) {
      const cy = 214 + Math.round(Math.sin(sx / 46) * 12 + Math.sin(sx / 17) * 2);
      p.rect(sx, cy - 7, 1, 14, WATER);
      p.px(sx, cy - 7, WATER_HI);
      p.px(sx, cy + 6, WATER_HI);
      if (r() < 0.08) p.px(sx, cy - 2 + Math.floor(r() * 4), WATER_HI);
    }
    for (const bx of [104, 252, 402]) {
      const cy = 214 + Math.round(Math.sin(bx / 46) * 12 + Math.sin(bx / 17) * 2);
      p.rect(bx - 3, cy - 10, 6, 20, '#6f8f8c');
      p.vline(bx - 3, cy - 10, 20, '#94b3ae');
    }
    // Gleise (Bahnlinie mit Schwellen)
    for (let sx = x; sx < x + w; sx++) {
      const gy = 30 + Math.round(sx * 0.05);
      p.px(sx, gy, '#7c8d86');
      p.px(sx, gy + 3, '#7c8d86');
      if (sx % 4 === 0) p.vline(sx, gy - 1, 6, '#4d625c');
    }
    // Planquadrat-Raster (fein, hell)
    for (let gx = x + 24; gx < x + w; gx += 48) for (let gy = y; gy < y + h; gy += 2) p.px(gx, gy, 'rgba(160,210,210,0.12)');
    for (let gy = y + 24; gy < y + h; gy += 48) for (let gx = x; gx < x + w; gx += 2) p.px(gx, gy, 'rgba(160,210,210,0.12)');
  });
  // Rand des Blatts
  p.hline(x, y, w, '#4e7b80');
  p.vline(x, y, h, '#4e7b80');
  p.hline(x, y + h - 1, w, '#10262b');
  p.vline(x + w - 1, y, h, '#10262b');
}

/** Rote Kreise um Verdachtsorte, mit Fettstift */
function circle(p: Pix, cx: number, cy: number, rx: number, ry: number) {
  for (let a = 0; a < Math.PI * 2.08; a += 0.02) {
    const wob = 1 + Math.sin(a * 3) * 0.05;
    p.rect(Math.round(cx + Math.cos(a) * rx * wob), Math.round(cy + Math.sin(a) * ry * wob), 2, 1, INKRED);
  }
}

function pin(p: Pix, x: number, y: number, c: string) {
  p.px(x + 1, y + 3, 'rgba(0,0,0,0.5)');
  p.rect(x, y, 3, 3, c);
  p.px(x, y, shade(c, 1.5));
}

/** Kleinkram am Rand (sichtbar zwischen Kopfleiste, Karten und Ausweisen) */
function paintProps(p: Pix) {
  // Verdachtsorte (außerhalb der Karten)
  circle(p, 18, 120, 9, 14);
  circle(p, 462, 92, 10, 12);
  circle(p, 460, 190, 9, 10);
  pin(p, 16, 118, '#e04a3f');
  pin(p, 461, 90, '#3fa7e0');
  pin(p, 458, 188, '#f4c542');
  // Rote Fäden zwischen den Nadeln (laufen unter den Karten durch)
  for (let t = 0; t <= 1; t += 0.004) p.px(Math.round(17 + (461 - 17) * t), Math.round(119 + (91 - 119) * t + Math.sin(t * Math.PI) * 30), 'rgba(200,50,40,0.55)');
  // Windrose unten links
  const wx = 20;
  const wy = 236;
  p.disc(wx, wy, 9, 'rgba(230,220,190,0.18)');
  p.rect(wx - 1, wy - 11, 2, 22, '#d8cfb2');
  p.rect(wx - 11, wy - 1, 22, 2, '#a89f84');
  p.rect(wx - 1, wy - 11, 2, 6, INKRED);
  p.px(wx, wy - 14, '#d8cfb2');
  // Maßstab unten rechts
  p.rect(424, 258, 40, 3, '#d8cfb2');
  for (let k = 0; k < 4; k++) p.rect(424 + k * 10, 258, 5, 3, '#2a2a2a');
  // Kaffeerand
  for (let a = 0; a < Math.PI * 2; a += 0.03) {
    const rr = 13 + Math.sin(a * 5) * 0.6;
    p.px(Math.round(456 + Math.cos(a) * rr), Math.round(236 + Math.sin(a) * rr), 'rgba(120,70,30,0.6)');
  }
  // Bleistift links oben (schräg)
  for (let k = 0; k < 26; k++) {
    const bx = 10 + k;
    const by = 58 - Math.round(k * 0.35);
    p.rect(bx, by, 1, 3, k < 3 ? '#e8c9a0' : k < 5 ? '#2a2a2a' : '#e0b030');
    p.px(bx, by + 2, k < 5 ? '#b89a70' : '#a87b10');
  }
  p.rect(36, 48, 2, 3, '#e07a8a');
}

/** Ganzer Hintergrund 480 × 270 */
export function paintKartentisch(p: Pix) {
  const r = rng(77);
  paintTable(p, r);
  paintMap(p, r);
  paintProps(p);
  light(p);
}

// ------------------------------------------------------------------ Karten

/** Karteikarte (Codewort): Pergament, rote Kopflinie, blaue Linien */
export function cardPix(): Pix {
  const { cw, ch } = GC_GRID;
  const p = new Pix(cw + 2, ch + 3);
  p.rect(2, 3, cw, ch, 'rgba(0,0,0,0.5)');
  p.rect(0, 0, cw, ch, OUT);
  p.rect(1, 1, cw - 2, ch - 2, '#efe5c8');
  p.hline(1, 1, cw - 2, '#fbf4dc');
  p.hline(2, 7, cw - 4, '#d0605a');
  for (const ly of [16, 24]) for (let x = 3; x < cw - 3; x += 1) p.px(x, ly, '#bccbd6');
  p.hline(1, ch - 2, cw - 2, '#d6c79f');
  // Eselsohr rechts unten
  p.px(cw - 2, ch - 2, OUT);
  p.px(cw - 3, ch - 2, '#cdbd94');
  p.px(cw - 2, ch - 3, '#cdbd94');
  return p;
}

const SIL_AGENT = [
  '....######....',
  '...########...',
  '...########...',
  '.############.',
  '....######....',
  '....#....#....',
  '.....####.....',
  '...##.##.##...',
  '..###.##.###..',
  '.####.##.####.',
  '.#####..#####.',
  '##############',
  '##############',
];
const SIL_PASSANT = [
  '.....####.....',
  '....######....',
  '....######....',
  '....######....',
  '.....####.....',
  '...########.#.',
  '..##########..',
  '.###########..',
  '.###.####.###.',
  '.###.####..#..',
  '.###.####..#..',
  '.....####..#..',
  '.....#..#.##..',
];
const SIL_SIREN = [
  '..#.......#...',
  '...#..#..#....',
  '......#.......',
  '....######....',
  '...########...',
  '..##########..',
  '..####..####..',
  '..####..####..',
  '..##########..',
  '.############.',
  '##############',
  '##############',
];

const COVER: Record<GcColor, { bg: string; hi: string; lo: string; sil: string[]; ink: string }> = {
  A: { bg: '#f4c542', hi: '#ffe38a', lo: '#b38515', sil: SIL_AGENT, ink: '#3d2a08' },
  B: { bg: '#3fa7e0', hi: '#8fd0f5', lo: '#1d5f86', sil: SIL_AGENT, ink: '#0b2a3d' },
  n: { bg: '#b8ad95', hi: '#dcd3bd', lo: '#7d725e', sil: SIL_PASSANT, ink: '#4a4236' },
  x: { bg: '#c9302a', hi: '#ff6a5a', lo: '#6a1410', sil: SIL_SIREN, ink: '#2a0806' },
};

/** Aufgedeckte Karte: Farbe des Teams / Passant / ALARM mit Silhouette links (Wort schreibt die Szene rechts daneben) */
export function coverPix(c: GcColor): Pix {
  const { cw, ch } = GC_GRID;
  const k = COVER[c];
  const p = new Pix(cw + 2, ch + 3);
  p.rect(2, 3, cw, ch, 'rgba(0,0,0,0.5)');
  p.rect(0, 0, cw, ch, OUT);
  p.rect(1, 1, cw - 2, ch - 2, k.bg);
  p.hline(1, 1, cw - 2, k.hi);
  p.vline(1, 1, ch - 2, k.hi);
  p.hline(1, ch - 2, cw - 2, k.lo);
  p.vline(cw - 2, 1, ch - 2, k.lo);
  if (c === 'x') {
    // Warnstreifen oben und unten
    for (let x = 1; x < cw - 1; x++) {
      for (const y0 of [2, ch - 5]) {
        for (let y = y0; y < y0 + 3; y++) p.px(x, y, (x + y) % 6 < 3 ? '#1a1a1a' : '#f4c542');
      }
    }
  } else {
    // feines Karomuster
    for (let y = 3; y < ch - 3; y += 3) for (let x = 3 + (y % 2); x < cw - 3; x += 4) p.px(x, y, shade(k.bg, 1.08));
  }
  // Silhouette im Rahmen links
  p.rect(3, 6, 18, ch - 11, shade(k.bg, 0.86));
  p.map(5, c === 'x' ? 9 : 8, k.sil, { '#': k.ink });
  return p;
}
