import { Pix, rng, shade } from './pix';
import type { GolfDecoKind, GolfHole } from '../../shared/golf';
import type { Point } from '../../shared/types';

/**
 * Schwarzlicht-Minigolf: dunkle Halle, Bahnen aus dunklem Filz mit Leuchtpunkten, Banden als Neonröhren,
 * UV-Deko (Planeten, Dinos, Pilze, Totenköpfe …). Geometrie kommt unverändert aus `shared/golf.ts` –
 * hier wird nur gemalt. Leuchten = 1-px-Bänder mit Abstand zur Kante (Kern hell, außen halbtransparent).
 */
export const NEON = {
  outline: '#0a0716',
  wall: '#1a1334',
  wallDark: '#140e2a',
  wallLine: '#221a44',
  floor: '#100b22',
  floorDark: '#0c081a',
  felt: '#18153f',
  feltDark: '#141137',
  feltLight: '#1d1a4a',
  body: '#120d28',
  pink: '#ff4fa3',
  cyan: '#3ee6ff',
  yellow: '#ffe14d',
  green: '#5df2a0',
  purple: '#9b6cff',
  orange: '#ff9a3c',
  white: '#f4f0ff',
  slime: '#2fa648',
  slimeLight: '#4fd65e',
  slimeDark: '#1f7a37',
};

/** Neonfarben je Loch: Bande und feste Einbauten (Mauerblöcke, Abschlag) */
export const GOLF_NEON: { rail: string; block: string }[] = [
  { rail: NEON.cyan, block: NEON.yellow },
  { rail: NEON.pink, block: NEON.cyan },
  { rail: NEON.cyan, block: NEON.pink },
  { rail: NEON.pink, block: NEON.yellow },
  { rail: NEON.yellow, block: NEON.pink },
  { rail: NEON.cyan, block: NEON.pink },
];
export const golfNeon = (i: number) => GOLF_NEON[((i % GOLF_NEON.length) + GOLF_NEON.length) % GOLF_NEON.length];

/** Hex-Farbe mit Deckkraft als CSS-Farbe */
export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
/** Hex-Farbe → Zahl (für Phaser) */
export const hexNum = (hex: string) => parseInt(hex.slice(1), 16);

// ------------------------------------------------------------------ Geometrie-Helfer (nur fürs Malen)

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const ex = bx - ax;
  const ey = by - ay;
  const l2 = ex * ex + ey * ey;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l2)) : 0;
  return Math.hypot(px - (ax + ex * u), py - (ay + ey * u));
}

function inPoly(poly: Point[], x: number, y: number) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) ins = !ins;
  }
  return ins;
}

/** [bis Abstand (px, Pixelmitte), Farbe] – das erste passende Band gewinnt */
type Band = [number, string];

/**
 * Bänder um die Kanten eines Polygons: `out` außerhalb, `inn` innerhalb (Abstand zur nächsten Kante).
 * Ecken werden dadurch rund – wie das Leuchten einer gebogenen Neonröhre.
 */
function polyBands(p: Pix, poly: Point[], out: Band[], inn: Band[] = []) {
  const reach = Math.ceil(Math.max(out.length ? out[out.length - 1][0] : 0, 1));
  const xs = poly.map((q) => q.x);
  const ys = poly.map((q) => q.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - reach);
  const x1 = Math.min(p.w, Math.ceil(Math.max(...xs)) + reach);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - reach);
  const y1 = Math.min(p.h, Math.ceil(Math.max(...ys)) + reach);
  const innMax = inn.length ? inn[inn.length - 1][0] : -1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const ins = inPoly(poly, cx, cy);
      const list = ins ? inn : out;
      if (!list.length) continue;
      let d = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(cx, cy, poly[j].x, poly[j].y, poly[i].x, poly[i].y));
      if (ins && d > innMax) continue;
      for (const [lim, col] of list) {
        if (d <= lim) {
          p.g.fillStyle = col;
          p.g.fillRect(x, y, 1, 1);
          break;
        }
      }
    }
  }
}

/** Bänder um ein Segment (Kapsel): Abstand zur Achse a–b */
function capsuleBands(p: Pix, ax: number, ay: number, bx: number, by: number, bands: Band[]) {
  const reach = Math.ceil(bands[bands.length - 1][0]) + 1;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx)) - reach);
  const x1 = Math.min(p.w, Math.ceil(Math.max(ax, bx)) + reach);
  const y0 = Math.max(0, Math.floor(Math.min(ay, by)) - reach);
  const y1 = Math.min(p.h, Math.ceil(Math.max(ay, by)) + reach);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const d = segDist(x + 0.5, y + 0.5, ax, ay, bx, by);
      for (const [lim, col] of bands) {
        if (d <= lim) {
          p.g.fillStyle = col;
          p.g.fillRect(x, y, 1, 1);
          break;
        }
      }
    }
  }
}

/** Polygon pixelgenau füllen */
function fillPoly(p: Pix, poly: Point[], color: string) {
  const xs = poly.map((q) => q.x);
  const ys = poly.map((q) => q.y);
  p.g.fillStyle = color;
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(p.h, Math.ceil(Math.max(...ys))); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(p.w, Math.ceil(Math.max(...xs))); x++) if (inPoly(poly, x + 0.5, y + 0.5)) p.g.fillRect(x, y, 1, 1);
  }
}

const rectPoly = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** Neonröhre um ein Polygon (Bande): außen Röhre + Schein, innen ein Hauch Licht auf dem Filz */
function railBands(col: string): { out: Band[]; inn: Band[] } {
  return {
    out: [
      [1, shade(col, 0.55)],
      [2, col],
      [3, shade(col, 1.6)],
      [4, col],
      [5, NEON.outline],
      [6.5, rgba(col, 0.3)],
      [8.5, rgba(col, 0.16)],
      [11.5, rgba(col, 0.07)],
    ],
    inn: [
      [1, rgba(col, 0.32)],
      [2.5, rgba(col, 0.14)],
      [4, rgba(col, 0.06)],
    ],
  };
}

/** Mauerblock als Neon-Kasten: Rand leuchtet, innen dunkel, Schein auf den Filz */
function blockBands(col: string, thin: boolean): { out: Band[]; inn: Band[] } {
  return {
    out: [
      [1.5, rgba(col, 0.3)],
      [3.5, rgba(col, 0.14)],
      [5.5, rgba(col, 0.06)],
    ],
    inn: thin
      ? [
          [1, col],
          [99, shade(col, 1.6)],
        ]
      : [
          [1, col],
          [2, shade(col, 1.6)],
          [3, shade(col, 0.45)],
          [99, NEON.body],
        ],
  };
}

// ------------------------------------------------------------------ Sprites

/** Golfball in Spielerfarbe mit Leuchtschein, 13 × 13 (Ball 7 × 7 in der Mitte) */
export function golfBallPix(color: string): Pix {
  const b = new Pix(7, 7);
  b.disc(3.5, 3.5, 2.9, color);
  b.overlayOn(() => {
    b.disc(4.3, 4.3, 2.2, shade(color, 0.78));
    b.disc(3.2, 3.2, 2, shade(color, 1.15));
    b.px(2, 2, '#ffffff').px(3, 2, shade(color, 1.7));
  });
  b.outline(NEON.outline);
  const p = new Pix(13, 13);
  p.disc(6.5, 6.5, 6.2, rgba(color, 0.16));
  p.disc(6.5, 6.5, 5.2, rgba(color, 0.3));
  p.draw(b, 3, 3);
  return p;
}

/** Neon-Fähnchen im Loch (Ursprung: Fuß der Stange), zwei Frames zum Flattern */
export function flagPix(frame: 0 | 1): Pix {
  const p = new Pix(14, 20);
  const rows = frame === 0 ? ['FFFFFFF', 'FPPPPF.', 'FPPPF..', 'FPPF...', 'FF.....'] : ['FFFFFF.', 'FPPPPPF', 'FPPPPF.', 'FPPF...', 'FF.....'];
  // Schein hinter der Fahne
  p.map(4, 0, rows.map((r) => r.replace(/[PF]/g, 'G')), { G: rgba(NEON.pink, 0.35) });
  p.map(5, 1, rows.map((r) => r.replace(/[PF]/g, 'G')), { G: rgba(NEON.pink, 0.35) });
  p.map(5, 2, rows, { F: NEON.pink, P: shade(NEON.pink, 1.55) });
  p.vline(3, 2, 17, NEON.white).vline(4, 2, 17, '#b8b0d8');
  p.px(3, 1, NEON.yellow).px(4, 1, NEON.yellow);
  p.outline(NEON.outline);
  return p;
}

/** Leucht-Bumper (Neonring mit Stern), Radius r – Kollision bleibt der Kreis r */
export function neonBumperPix(r: number, col = NEON.pink): Pix {
  const s = Math.ceil(r * 2 + 12);
  const p = new Pix(s, s);
  const c = s / 2;
  p.disc(c, c, r + 5, rgba(col, 0.08));
  p.disc(c, c, r + 3.5, rgba(col, 0.16));
  p.disc(c, c, r + 2, rgba(col, 0.28));
  p.disc(c, c, r + 0.9, NEON.outline);
  p.disc(c, c, r, col);
  p.disc(c, c, r - 1, shade(col, 1.6));
  p.disc(c, c, r - 2, col);
  p.disc(c, c, r - 3, '#1c0f30');
  // Stern in der Mitte
  const m = Math.floor(c);
  p.px(m, m - 2, NEON.yellow).px(m, m + 1, NEON.yellow).px(m - 2, m, NEON.yellow).px(m + 1, m, NEON.yellow);
  p.rect(m - 1, m - 1, 2, 2, '#fff6b0');
  p.px(Math.floor(c - r * 0.55), Math.floor(c - r * 0.55), '#ffffff');
  return p;
}

/** Leuchtturm aus Neonröhren von oben (Nabe der Flügel): Ring pink-weiß gestreift, Laterne in der Mitte */
export function neonLighthousePix(r: number): Pix {
  const s = Math.ceil(r * 2 + 12);
  const p = new Pix(s, s);
  const c = s / 2;
  p.disc(c, c, r + 5, rgba(NEON.yellow, 0.08));
  p.disc(c, c, r + 3, rgba(NEON.pink, 0.2));
  p.disc(c, c, r + 1.5, NEON.outline);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      if (d > r + 0.6 || d < r * 0.55) continue;
      const seg = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 8);
      p.px(x, y, seg % 2 ? NEON.pink : NEON.white);
    }
  }
  p.disc(c, c, r * 0.55, NEON.outline);
  p.disc(c, c, r * 0.42, NEON.yellow);
  p.disc(c - 0.5, c - 0.5, r * 0.2, '#ffffff');
  return p;
}

/** Leuchtbrett (bewegliche Kapsel) von oben, Länge × Dicke (senkrecht) */
export function neonBoardPix(len: number, thick: number, col = NEON.cyan): Pix {
  const pad = 5;
  const p = new Pix(thick + pad * 2, len + pad * 2);
  const cx = (thick + pad * 2) / 2;
  const hl = len / 2 - thick / 2;
  const cy = (len + pad * 2) / 2;
  const t = thick / 2;
  capsuleBands(p, cx, cy - hl, cx, cy + hl, [
    [t - 2, NEON.body],
    [t - 1, shade(col, 1.6)],
    [t, col],
    [t + 0.9, NEON.outline],
    [t + 2.5, rgba(col, 0.28)],
    [t + 4.5, rgba(col, 0.1)],
  ]);
  // Pfeil-Muster (Laufrichtung) in Pink/Gelb
  p.overlayOn(() => {
    for (let y = Math.ceil(cy - hl) + 1, k = 0; y < cy + hl - 1; y += 4, k++) {
      const c = k % 2 ? NEON.yellow : NEON.pink;
      p.px(Math.floor(cx) - 1, y, c).px(Math.floor(cx), y + 1, c);
    }
  });
  return p;
}

/** Röhren-Öffnung (Eingang/Ausgang des Loopings) als Neonring */
export function tubeMouthPix(r: number, out: boolean): Pix {
  const col = out ? NEON.cyan : NEON.yellow;
  const s = Math.ceil(r * 2 + 10);
  const p = new Pix(s, s);
  const c = s / 2;
  p.disc(c, c, r + 4, rgba(col, 0.12));
  p.disc(c, c, r + 2.5, rgba(col, 0.26));
  p.disc(c, c, r + 1.2, NEON.outline);
  p.disc(c, c, r + 0.4, col);
  p.disc(c, c, r - 0.6, shade(col, 1.6));
  p.disc(c, c, r - 1.5, '#05030c');
  p.ellipse(c, c + 1, r - 2.5, r - 3.5, '#000000');
  return p;
}

/** Weicher Leuchtfleck (weiß, wird per Tint eingefärbt) – für pulsierende Lampen */
export function glowDotPix(r: number): Pix {
  const s = Math.ceil(r * 2 + 2);
  const p = new Pix(s, s);
  const c = s / 2;
  for (let k = 0; k < 4; k++) p.disc(c, c, r * (1 - k * 0.22), 'rgba(255,255,255,0.22)');
  return p;
}

// ------------------------------------------------------------------ UV-Deko (Requisiten neben den Bahnen)

/** Riesenpilz mit Leuchtpunkten */
function mushroom(seed: number): Pix {
  const r = rng(seed);
  const cap = r() < 0.5 ? NEON.pink : NEON.orange;
  const p = new Pix(17, 18);
  p.rect(6, 9, 5, 8, '#d8d0f0').vline(10, 9, 8, '#9a90c0');
  p.ellipse(8.5, 7, 8, 5.5, cap);
  p.rect(1, 7, 15, 3, cap);
  p.overlayOn(() => {
    p.ellipse(8.5, 9.5, 8, 2, shade(cap, 0.6));
    p.ellipse(6.5, 4.5, 3, 1.5, shade(cap, 1.45));
    p.rect(4, 4, 2, 2, NEON.yellow).rect(10, 3, 2, 2, NEON.yellow).px(13, 7, NEON.yellow).px(7, 7, NEON.yellow).px(2, 7, NEON.yellow);
  });
  p.outline(NEON.outline);
  return p;
}

/** Kleiner T-Rex als UV-Figur (Umriss leuchtet grün) */
function dino(): Pix {
  const p = new Pix(25, 21);
  const G = NEON.green;
  const D = shade(NEON.green, 0.45);
  const L = shade(NEON.green, 1.5);
  p.map(0, 0, [
    '..............GGGGGG.....',
    '.............GDDDDDDG....',
    '.............GDLDDDDDG...',
    '.............GDDDDDDDG...',
    '.............GDDDGGGG....',
    '.............GDDDG.......',
    '............GDDDDGGG....',
    '.....GGG...GDDDDDG.G.....',
    '...GGDDDGGGDDDDDDG.......',
    '..GDDDDDDDDDDDDDDG.......',
    '.GDDDDDDDDDDDDDDG........',
    'GDDDGGDDDDDDDDDG.........',
    'GDG...GDDDDDDDG..........',
    'GG.....GDDDDDG...........',
    '.......GDDGDDG...........',
    '.......GDG.GDG...........',
    '.......GDG.GDG...........',
    '......GDDG.GDDG..........',
    '......GGGG.GGGG..........',
  ], { G, D, L });
  p.px(16, 2, '#ffffff');
  p.outline(NEON.outline);
  return p;
}

/** Totenkopf (leuchtend weiß-lila) */
function skull(): Pix {
  const p = new Pix(13, 13);
  const W = '#e9e4ff';
  const S = '#a99ee0';
  p.map(0, 0, [
    '...WWWWWW....',
    '..WWWWWWWW...',
    '.WWWWWWWWWW..',
    '.WWWWWWWWWS..',
    '.WEEWWWEEWS..',
    '.WEEWWWEEWS..',
    '.WWWWNWWWWS..',
    '..WWWWWWWS...',
    '...WTWTWS....',
    '...WWWWWS....',
  ], { W, S, E: NEON.cyan, N: '#3a2c6a', T: '#3a2c6a' });
  p.overlayOn(() => p.px(2, 2, '#ffffff'));
  p.ellipse(6, 11.5, 5, 1.2, rgba(NEON.purple, 0.5));
  p.outline(NEON.outline);
  return p;
}

/** Leuchtkristalle */
function crystal(seed: number): Pix {
  const r = rng(seed);
  const col = r() < 0.5 ? NEON.cyan : NEON.purple;
  const p = new Pix(15, 17);
  const spike = (x: number, w: number, top: number) => {
    for (let y = top; y < 16; y++) {
      const half = Math.min(w, Math.floor((y - top) * 0.7) + 1);
      p.rect(x - half + 1, y, half * 2 - 1, 1, col);
    }
  };
  spike(7, 3, 1);
  spike(3, 2, 7);
  spike(12, 2, 6);
  p.overlayOn(() => {
    p.vline(7, 2, 14, shade(col, 1.6)).vline(3, 8, 8, shade(col, 1.5)).vline(12, 7, 9, shade(col, 1.5));
    p.vline(8, 4, 12, shade(col, 0.6));
  });
  p.outline(NEON.outline);
  return p;
}

/** Rakete auf drei Flossen */
function rocket(): Pix {
  const p = new Pix(13, 26);
  p.map(0, 0, [
    '......R......',
    '.....RRR.....',
    '....RRRRR....',
    '....WWWWW....',
    '....WWWWW....',
    '...WWWWWWW...',
    '...WWCCCWW...',
    '...WCCCCCW...',
    '...WWCCCWW...',
    '...WWWWWWW...',
    '...WWWWWWW...',
    '...RRRRRRR...',
    '...WWWWWWW...',
    '...WWWWWWW...',
    '..RWWWWWWWR..',
    '.RRWWWWWWWRR.',
    '.RR.WWWWW.RR.',
    '.R...YYY...R.',
    '.....YOY.....',
    '......O......',
  ], { R: NEON.pink, W: '#dcd6f8', C: NEON.cyan, Y: NEON.yellow, O: NEON.orange });
  p.overlayOn(() => p.vline(8, 3, 12, '#9a90c0').px(4, 4, '#ffffff'));
  p.ellipse(6.5, 23.5, 5, 1.4, rgba(NEON.orange, 0.4));
  p.outline(NEON.outline);
  return p;
}

/** Kleines Alien mit Fühlern */
function alien(): Pix {
  const p = new Pix(13, 17);
  p.map(0, 0, [
    '..Y.......Y..',
    '...G.....G...',
    '....GGGGG....',
    '...GGGGGGG...',
    '..GGGGGGGGG..',
    '..GKKGGGKKG..',
    '..GKWGGGKWG..',
    '...GGGGGGG...',
    '....GDDDG....',
    '...GGGGGGG...',
    '..GGGGGGGGG..',
    '..G.GGGGG.G..',
    '....GGGGG....',
    '....GG.GG....',
    '...GGG.GGG...',
  ], { G: NEON.green, K: '#0a0716', W: '#ffffff', Y: NEON.yellow, D: shade(NEON.green, 0.5) });
  p.overlayOn(() => p.px(4, 3, shade(NEON.green, 1.6)));
  p.outline(NEON.outline);
  return p;
}

/** Schwebender Saturn (hängt an der Decke) – Schatten malt `paintDeco` darunter */
function planet(seed: number): Pix {
  const r = rng(seed);
  const col = r() < 0.5 ? NEON.orange : NEON.purple;
  const ring = col === NEON.orange ? NEON.cyan : NEON.yellow;
  const p = new Pix(24, 14);
  // Ring hinten
  p.ellipse(12, 7, 11, 2.6, ring);
  p.ellipse(12, 6.6, 9, 1.4, NEON.outline);
  p.disc(12, 7, 5.6, col);
  p.overlayOn(() => {
    p.disc(13.2, 8.2, 4.6, shade(col, 0.7));
    p.disc(11.4, 6.2, 4.2, col);
    p.hline(7, 6, 10, shade(col, 1.3)).hline(8, 9, 8, shade(col, 0.55));
    p.px(10, 3, '#ffffff');
  });
  // Ring vorn
  for (let x = 1; x < 23; x++) {
    const u = (x + 0.5 - 12) / 11;
    const y = Math.round(7 + Math.sqrt(Math.max(0, 1 - u * u)) * 2.4);
    if (Math.abs(x + 0.5 - 12) > 3 || y > 8) p.px(x, y, ring);
  }
  p.outline(NEON.outline);
  return p;
}

/** Requisit an seinen Fußpunkt malen */
function paintDeco(p: Pix, kind: GolfDecoKind, x: number, y: number, seed: number) {
  const at = (s: Pix) => p.draw(s, Math.round(x - s.w / 2), Math.round(y - s.h));
  if (kind === 'mushroom') at(mushroom(seed));
  else if (kind === 'dino') at(dino());
  else if (kind === 'skull') at(skull());
  else if (kind === 'crystal') at(crystal(seed));
  else if (kind === 'rocket') at(rocket());
  else if (kind === 'alien') at(alien());
  else if (kind === 'planet') {
    p.ellipse(x, y - 1, 7, 1.6, 'rgba(0,0,0,0.35)');
    p.ellipse(x, y - 1, 4, 1, rgba(NEON.purple, 0.3));
    const s = planet(seed);
    p.draw(s, Math.round(x - s.w / 2), Math.round(y - s.h - 6));
  }
}

// ------------------------------------------------------------------ Halle

/** Höhe der Rückwand oben (Welt-px) */
export const GOLF_WALL_H = 30;

/** UV-Wandbild: kleine Leuchtmotive (Stern, Mond, Saturn, Komet, Totenkopf, Pilz) */
function muralItem(p: Pix, k: number, x: number, y: number, r: () => number) {
  const cols = [NEON.pink, NEON.cyan, NEON.yellow, NEON.green, NEON.purple, NEON.orange];
  const c = cols[Math.floor(r() * cols.length)];
  const dim = shade(c, 0.85);
  if (k === 0) {
    // Stern (Plus mit Spitzen)
    p.hline(x - 3, y, 7, dim).vline(x, y - 3, 7, dim).px(x, y, '#ffffff');
  } else if (k === 1) {
    // Mondsichel
    p.disc(x, y, 5, dim);
    p.disc(x + 2.5, y - 1.5, 4.5, NEON.wall);
  } else if (k === 2) {
    // Saturn
    p.disc(x, y, 4, dim);
    p.hline(x - 8, y + 1, 17, shade(c, 1.3)).hline(x - 6, y + 2, 13, shade(c, 0.6));
  } else if (k === 3) {
    // Komet mit Schweif
    p.disc(x, y, 2, '#ffffff');
    for (let i = 1; i < 14; i++) p.px(x - 2 - i, y - Math.round(i * 0.45), rgba(c, 1 - i / 15)).px(x - 2 - i, y + 1 - Math.round(i * 0.45), rgba(c, 0.6 - i / 26));
  } else if (k === 4) {
    // Totenkopf (Wandbild)
    p.map(x - 4, y - 4, ['.WWWWW.', 'WWWWWWW', 'WEEWEEW', 'WWWNWWW', '.WTWTW.'], { W: '#d8d0ff', E: c, N: NEON.wall, T: NEON.wall });
  } else {
    // Planet mit Streifen
    p.disc(x, y, 5, dim);
    p.hline(x - 4, y - 2, 9, shade(c, 0.6)).hline(x - 5, y + 1, 11, shade(c, 1.35));
  }
}

function paintHall(p: Pix, W: number, H: number, idx: number) {
  const r = rng(720 + idx * 17);
  const WH = GOLF_WALL_H;
  // Boden: dunkler Teppich mit gedämpftem Schwarzlicht-Konfetti
  p.rect(0, 0, W, H, NEON.floor);
  for (let y = WH; y < H; y += 12) for (let x = ((y - WH) / 12) % 2 ? 0 : 24; x < W; x += 48) p.rect(x, y, 24, 12, NEON.floorDark);
  const cols = [NEON.pink, NEON.cyan, NEON.yellow, NEON.purple, NEON.green].map((c) => shade(c, 0.36));
  for (let i = 0; i < (W * (H - WH)) / 150; i++) {
    const x = Math.floor(r() * W);
    const y = WH + 4 + Math.floor(r() * (H - WH - 6));
    const c = cols[Math.floor(r() * cols.length)];
    const k = r();
    if (k < 0.35) p.rect(x, y, 2, 2, c);
    else if (k < 0.6) p.px(x, y, c).px(x + 1, y + 1, c).px(x + 2, y + 2, c);
    else if (k < 0.8) p.hline(x, y, 3, c);
    else p.px(x, y, c).px(x + 2, y, c).px(x + 1, y - 1, c).px(x + 1, y + 1, c);
  }
  // Rückwand mit UV-Wandbild
  p.rect(0, 0, W, WH, NEON.wall);
  for (let x = 0; x < W; x += 40) p.vline(x, 0, WH - 3, NEON.wallLine);
  p.speckle(0, 0, W, WH - 3, NEON.wallDark, (W * WH) / 70, r);
  let x = 10 + r() * 20;
  while (x < W - 8) {
    muralItem(p, Math.floor(r() * 6), Math.round(x), Math.round(8 + r() * 12), r);
    x += 26 + r() * 30;
  }
  p.speckle(0, 1, W, WH - 6, rgba('#ffffff', 0.55), W / 9, r);
  // Sockel mit Schwarzlicht-Röhre, Licht fällt auf den Boden
  p.rect(0, WH - 3, W, 3, NEON.outline);
  p.hline(0, WH - 2, W, NEON.purple).hline(0, WH - 1, W, shade(NEON.purple, 1.5));
  for (let k = 0; k < 7; k++) p.hline(0, WH + k, W, rgba(NEON.purple, 0.24 - k * 0.032));
}

// ------------------------------------------------------------------ Loch

/**
 * Hintergrund eines Lochs: dunkle Halle mit UV-Wand, Bahn aus Filz mit Leuchtpunkten und Neon-Bande,
 * Leuchtsand, Leuchtschleim (statt Wasser), Leuchtbrücke, Hänge (Pfeile), Looping-Röhre, Abschlag, Loch
 * und Deko. Bewegliches (Flügel, Brett, Bälle, Fahne) und das Pulsieren macht die Szene.
 */
export function paintGolfHole(p: Pix, h: GolfHole, idx: number, W: number, H: number) {
  const r = rng(700 + idx * 13);
  const neon = golfNeon(idx);
  paintHall(p, W, H, idx);
  h.deco.forEach((d, i) => paintDeco(p, d.kind, d.x, d.y, idx * 7 + i));

  // Filz mit Leuchtpunkten
  const xs = h.shape.map((q) => q.x);
  const ys = h.shape.map((q) => q.y);
  const bx0 = Math.min(...xs);
  const bx1 = Math.max(...xs);
  const by0 = Math.min(...ys);
  const by1 = Math.max(...ys);
  const area = (bx1 - bx0) * (by1 - by0);
  const felt = new Pix(W, H);
  fillPoly(felt, h.shape, NEON.felt);
  felt.overlayOn(() => {
    for (let y = by0; y < by1; y += 2) for (let x = bx0 + ((y / 2) % 2 ? 1 : 0); x < bx1; x += 2) if (r() < 0.18) felt.px(x, y, NEON.feltDark);
    felt.speckle(bx0, by0, bx1 - bx0, by1 - by0, NEON.feltLight, area / 14, r);
    const dots = [NEON.pink, NEON.cyan, NEON.yellow, NEON.green, NEON.purple];
    for (let i = 0; i < area / 85; i++) {
      const c = dots[Math.floor(r() * dots.length)];
      felt.px(bx0 + Math.floor(r() * (bx1 - bx0)), by0 + Math.floor(r() * (by1 - by0)), shade(c, 0.5 + r() * 0.25));
    }
    for (let i = 0; i < area / 1600; i++) {
      const x = bx0 + Math.floor(r() * (bx1 - bx0));
      const y = by0 + Math.floor(r() * (by1 - by0));
      const c = shade(dots[Math.floor(r() * dots.length)], 0.75);
      felt.px(x - 1, y, c).px(x + 1, y, c).px(x, y - 1, c).px(x, y + 1, c).px(x, y, shade(c, 1.5));
    }
  });
  p.draw(felt, 0, 0);

  // Hänge: violetter Schimmer + Pfeile in Rollrichtung
  for (const s of h.slopes) {
    p.g.fillStyle = rgba(NEON.purple, 0.13);
    p.g.fillRect(s.x, s.y, s.w, s.h);
    const len = Math.hypot(s.ax, s.ay) || 1;
    const ux = s.ax / len;
    const uy = s.ay / len;
    const strong = len > 150;
    for (let y = s.y + 8; y < s.y + s.h - 4; y += strong ? 10 : 16) {
      for (let x = s.x + 8; x < s.x + s.w - 4; x += strong ? 12 : 18) {
        const col = strong ? NEON.yellow : shade(NEON.cyan, 0.85);
        for (let k = 0; k < 4; k++) {
          const bx = x + ux * k - uy * (3 - k) * 0.9;
          const by = y + uy * k + ux * (3 - k) * 0.9;
          const cx = x + ux * k + uy * (3 - k) * 0.9;
          const cy = y + uy * k - ux * (3 - k) * 0.9;
          p.px(Math.round(bx), Math.round(by), col).px(Math.round(cx), Math.round(cy), col);
        }
      }
    }
  }

  // Leuchtsand (Bunker)
  for (const s of h.sand) {
    const poly = [
      { x: s.x + 3, y: s.y },
      { x: s.x + s.w - 3, y: s.y },
      { x: s.x + s.w, y: s.y + 3 },
      { x: s.x + s.w, y: s.y + s.h - 3 },
      { x: s.x + s.w - 3, y: s.y + s.h },
      { x: s.x + 3, y: s.y + s.h },
      { x: s.x, y: s.y + s.h - 3 },
      { x: s.x, y: s.y + 3 },
    ];
    polyBands(p, poly, [[1.5, rgba(NEON.orange, 0.3)], [3, rgba(NEON.orange, 0.12)]], [[1, '#5a2a10'], [99, '#b8602a']]);
    p.clip(s.x + 1, s.y + 1, s.w - 2, s.h - 2, () => {
      p.speckle(s.x, s.y, s.w, s.h, '#8a4420', (s.w * s.h) / 9, r);
      p.speckle(s.x, s.y, s.w, s.h, '#e0843a', (s.w * s.h) / 10, r);
      for (let y = s.y + 4; y < s.y + s.h; y += 5) for (let x = s.x + 2; x < s.x + s.w - 2; x++) if ((x + y) % 4 && r() < 0.45) p.px(x, y, '#d2763a');
      p.speckle(s.x, s.y, s.w, s.h, NEON.yellow, (s.w * s.h) / 90, r);
    });
  }

  // Leuchtschleim (statt Wasser – gleiche Wirkung): dunkler Rand, zähe Wellen, Blasen
  for (const w of h.water) {
    const box = rectPoly(w.x, w.y, w.w, w.h);
    polyBands(p, box, [[1, NEON.outline], [2.5, rgba(NEON.green, 0.32)], [4.5, rgba(NEON.green, 0.13)], [7, rgba(NEON.green, 0.05)]], [[1, NEON.slimeDark], [3, '#25903f'], [99, NEON.slime]]);
    p.clip(w.x + 1, w.y + 1, w.w - 2, w.h - 2, () => {
      const sr = rng(710 + idx * 3 + w.x);
      // zähe Wellen (hell) mit Schatten darunter
      for (let y = w.y + 5; y < w.y + w.h - 3; y += 6) {
        const ph = sr() * 40;
        for (let x = w.x + 2; x < w.x + w.w - 2; x++) {
          const k = Math.sin((x + ph) / 6.5);
          if (k < -0.35) continue;
          const yy = y + Math.round(Math.sin((x + ph) / 3.2) * 1.2);
          p.px(x, yy, k > 0.6 ? '#8ef08a' : NEON.slimeLight).px(x, yy + 1, '#26923e');
        }
      }
      // Blasen: Ringe mit Glanzpunkt
      for (let i = 0; i < (w.w * w.h) / 380; i++) {
        const cx = w.x + 4 + sr() * (w.w - 8);
        const cy = w.y + 4 + sr() * (w.h - 8);
        const rr = 1.5 + sr() * 2;
        for (let a = 0; a < Math.PI * 2; a += 0.35) p.px(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), '#b4ff9e');
        p.px(Math.round(cx - rr * 0.4), Math.round(cy - rr * 0.4), '#ffffff');
      }
      p.speckle(w.x, w.y, w.w, w.h, '#e0ffd0', (w.w * w.h) / 260, sr);
    });
  }

  // Leuchtbrücke über den Schleim
  for (const b of h.bridges) {
    p.rect(b.x - 1, b.y - 1, b.w + 2, b.h + 2, NEON.outline);
    for (let x = b.x; x < b.x + b.w; x += 4) {
      p.rect(x, b.y, 3, b.h, '#2a2052').vline(x + 3, b.y, b.h, '#160f30');
      p.px(x + 1, b.y + 3, shade(neon.block, 0.6)).px(x + 1, b.y + b.h - 4, shade(neon.block, 0.6));
    }
    p.hline(b.x, b.y, b.w, neon.block).hline(b.x, b.y + 1, b.w, shade(neon.block, 0.5));
    p.hline(b.x, b.y + b.h - 1, b.w, neon.block).hline(b.x, b.y + b.h - 2, b.w, shade(neon.block, 0.5));
  }

  // Bande als Neonröhre
  const rail = railBands(neon.rail);
  polyBands(p, h.shape, rail.out, rail.inn);

  // Mauerblöcke als Neon-Kästen
  for (const blk of h.blocks) {
    const bxs = blk.map((q) => q.x);
    const bys = blk.map((q) => q.y);
    const thin = Math.min(Math.max(...bxs) - Math.min(...bxs), Math.max(...bys) - Math.min(...bys)) <= 5;
    const bb = blockBands(neon.block, thin);
    polyBands(p, blk, bb.out, bb.inn);
  }

  // Looping: Neonröhre als Bogen vom Eingang zum Ausgang (gelb/pink gestreift)
  for (const t of h.tubes) {
    const steps = 90;
    const mx = (t.x + t.out.x) / 2;
    const my = Math.min(t.y, t.out.y) - 46;
    const pts: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      pts.push({ x: (1 - u) * (1 - u) * t.x + 2 * u * (1 - u) * mx + u * u * t.out.x, y: (1 - u) * (1 - u) * t.y + 2 * u * (1 - u) * my + u * u * t.out.y });
    }
    for (const q of pts) p.disc(q.x, q.y, 7, rgba(NEON.yellow, 0.035));
    for (const q of pts) p.disc(q.x, q.y, 4.6, NEON.outline);
    pts.forEach((q, i) => p.disc(q.x, q.y, 3.4, i % 14 < 7 ? NEON.yellow : NEON.pink));
    pts.forEach((q, i) => p.px(Math.round(q.x - 1), Math.round(q.y - 2), i % 14 < 7 ? '#fffbd0' : '#ffd0e6'));
    p.draw(tubeMouthPix(t.r, false), Math.round(t.x - t.r - 5), Math.round(t.y - t.r - 5));
    p.draw(tubeMouthPix(5, true), t.out.x - 10, t.out.y - 10);
  }

  // Abschlag: dunkle Matte mit Neonrahmen
  const tc = neon.block;
  p.rect(h.tee.x - 9, h.tee.y - 9, 18, 18, rgba(tc, 0.12));
  p.rect(h.tee.x - 8, h.tee.y - 8, 16, 16, tc);
  p.rect(h.tee.x - 7, h.tee.y - 7, 14, 14, NEON.body);
  p.rect(h.tee.x - 6, h.tee.y - 6, 12, 12, '#1a1438');
  p.rect(h.tee.x - 1, h.tee.y - 1, 2, 2, '#ffffff');
  for (const [dx, dy] of [[-8, -8], [7, -8], [-8, 7], [7, 7]]) p.px(h.tee.x + dx, h.tee.y + dy, shade(tc, 1.6));

  // Loch: leuchtender Ring um ein schwarzes Loch
  const { x: cx, y: cy } = h.cup;
  p.disc(cx, cy, 11, rgba(NEON.yellow, 0.07));
  p.disc(cx, cy, 9.5, rgba(NEON.yellow, 0.14));
  p.disc(cx, cy, 8, rgba(NEON.yellow, 0.26));
  p.disc(cx, cy, 7, NEON.yellow);
  p.disc(cx, cy, 6.2, '#fff6b0');
  p.disc(cx, cy, 5.4, NEON.outline);
  p.disc(cx, cy, 5, '#05030c');
  p.ellipse(cx, cy + 1.5, 4, 2.4, '#000000');
}

/**
 * Leuchtschicht eines Lochs (nur Banden, Kästen und Loch-Ring, hell auf transparent): die Szene legt sie
 * additiv über den Hintergrund und lässt sie langsam pulsieren.
 */
export function paintGolfGlow(p: Pix, h: GolfHole, idx: number) {
  const neon = golfNeon(idx);
  const col = shade(neon.rail, 1.3);
  polyBands(p, h.shape, [[1, rgba(col, 0.25)], [4, rgba(col, 0.75)], [5, rgba(col, 0.3)], [8, rgba(col, 0.14)], [12, rgba(col, 0.05)]], [[1.5, rgba(col, 0.2)], [4, rgba(col, 0.06)]]);
  for (const blk of h.blocks) polyBands(p, blk, [[2, rgba(neon.block, 0.25)], [5, rgba(neon.block, 0.08)]], [[1, rgba(shade(neon.block, 1.3), 0.6)], [2, rgba(neon.block, 0.3)]]);
}
