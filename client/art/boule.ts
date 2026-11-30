import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { BOULE } from '../../shared/boule';

/**
 * Boule auf dem Dorfplatz in der Provence: heller Kies unter Platanen, Steinmauer ums Feld, Brunnen,
 * Café mit Lavendel-Markise, Lavendelkübel – Abendlicht in Ocker, Schatten in Lavendel.
 * `paintBoulePitch()` malt alles Feste; Kronen, Café-Tische, Brunnenwasser, Blätter, Vögel und
 * wandernde Schattenflecken sind eigene Sprites (Bewegung in `client/host/bouleKulisse.ts`).
 */

// ------------------------------------------------------------------ Farben & Lage

const P = {
  kies: '#d9cfbb',
  kiesHell: '#e4dccb',
  kiesLicht: '#f1ebdf',
  kiesDunkel: '#c7bba4',
  kiesTief: '#9f968a',
  kiesOcker: '#cba982',
  kiesGrau: '#aaa7a0',
  kiesRose: '#c9a59b',
  /** Abendschatten: wird in Lavendel eingemischt */
  schatten: '#6f6596',
  pflaster: '#cbbda2',
  pflasterFuge: '#ab9b80',
  stein: '#e3d7be',
  steinHell: '#f2e9d5',
  steinMittel: '#cdbfa1',
  steinDunkel: '#ab9c7f',
  steinFuge: '#80725d',
  ziegel: '#c0643f',
  ziegelDunkel: '#8e4630',
  ziegelHell: '#d98a5e',
  lavendel: '#9277c4',
  lavendelHell: '#b9a0e6',
  lavendelDunkel: '#664c96',
  stiel: '#8a9e7e',
  topf: '#c46a43',
  topfDunkel: '#94492c',
  topfHell: '#e08f63',
  blatt: '#5f8c3b',
  blattDunkel: '#426e31',
  blattTief: '#2f5129',
  blattHell: '#88b14b',
  blattLicht: '#bccf63',
  rinde: '#aca88c',
  rindeHell: '#dcd5b2',
  rindeDunkel: '#7b775f',
  rindeGruen: '#97a179',
  wasser: '#6eaabd',
  wasserHell: '#bfe4ee',
  wasserDunkel: '#4c8598',
  glas: '#4d3e4e',
  glasHell: '#a9b6cf',
  rahmen: '#3e5b47',
  rahmenHell: '#5b7f62',
  innen: '#6d4a3b',
  licht: '#ffd98a',
  markise: ['#8c72be', '#f3e6c8'] as const,
  tuch: '#f1e3b4',
  tuchMuster: '#6c88c0',
};

/** Fuß der Hausfassaden = Beginn des Pflasters */
const STREET = 44;
/** Oberkante der Steinmauer ums Spielfeld */
const WALL_TOP = 61;

/** Platanen am Platzrand: Stamm bei x, Kronenbreite w */
export const BOULE_TREES: { x: number; w: number; seed: number }[] = [
  { x: 24, w: 78, seed: 1 },
  { x: 128, w: 86, seed: 2 },
  { x: 352, w: 86, seed: 3 },
  { x: 454, w: 76, seed: 4 },
];
/** Fußpunkt der Kronen (Bildursprung unten mittig) und der Stämme */
export const BOULE_CROWN_Y = 41;
export const BOULE_TRUNK_Y = 60;

/** Café: Fassade, Markise, Terrasse mit drei Tischen (x = Tischmitte) */
export const BOULE_CAFE = { x0: 200, x1: 326, awningY: 25, valanceY: 33, tables: [226, 264, 302], tableTop: 49 };
/** Brunnen: Mitte und Fuß */
export const BOULE_FOUNTAIN = { x: 179, y: 61 };
/** Gartenmauer links (Taube läuft oben drauf) */
export const BOULE_GARDEN_WALL = { x0: 50, x1: 112, top: 50 };
/** Laterne an der Hauswand rechts */
export const BOULE_LANTERN = { x: 408, y: 30 };

// ------------------------------------------------------------------ Helfer

const rgb = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function hash2(x: number, y: number, s: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Wertrauschen 0…1 (weich interpoliert), `sc` = Größe der Flecken in px */
function vnoise(x: number, y: number, sc: number, s: number) {
  const fx = x / sc;
  const fy = y / sc;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(ix, iy, s);
  const b = hash2(ix + 1, iy, s);
  const c = hash2(ix, iy + 1, s);
  const d = hash2(ix + 1, iy + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Laubschatten der Platanen am Boden: 0 = Sonne, 1 = Halbschatten, 2 = Schatten.
 * Die Abendsonne steht links, die Schatten fallen etwas nach rechts.
 */
function leafShade(x: number, y: number): number {
  let v = 0;
  for (const t of BOULE_TREES) {
    const dx = (x - (t.x + 12)) / (t.w * 0.7);
    const dy = (y - 64) / 40;
    v = Math.max(v, 1 - (dx * dx + dy * dy));
  }
  // Platanen vorn außerhalb des Bildes: Schatten in den unteren Ecken
  for (const [cx, cy, rx, ry] of [[-10, 276, 92, 34], [492, 280, 80, 30]] as const) {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    v = Math.max(v, 1 - (dx * dx + dy * dy));
  }
  if (v <= 0) return 0;
  // Mitte: dichter Schatten mit Sonnenflecken, Rand: nur noch einzelne Laubflecken
  const n = vnoise(x, y, 9, 31) * 0.75 + vnoise(x, y, 4, 32) * 0.25;
  const thr = 0.82 - Math.min(1, v) * 0.5;
  return n > thr + 0.05 ? 2 : n > thr ? 1 : 0;
}

const SH = rgb(P.schatten);
/** Farbe in den Lavendel-Schatten ziehen */
function inShade(c: [number, number, number], level: number): [number, number, number] {
  if (!level) return c;
  const k = level === 2 ? 0.3 : 0.15;
  const dark = level === 2 ? 0.86 : 0.93;
  return [(c[0] + (SH[0] - c[0]) * k) * dark, (c[1] + (SH[1] - c[1]) * k) * dark, (c[2] + (SH[2] - c[2]) * k) * dark];
}

// ------------------------------------------------------------------ Kugeln

/** Boule-Kugel: Metall mit Spiegelung (heller Himmel oben, dunkler Horizont), in Spielerfarbe getönt – 11 × 11 */
export function bouleBall(color: string): Pix {
  const p = new Pix(11, 11);
  const top = shade(color, 1.42);
  const mid = color;
  const low = shade(color, 0.78);
  const band = shade(color, 0.5);
  const rim = shade(color, 0.62);
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      const nx = (x + 0.5 - 5.5) / 4.7;
      const ny = (y + 0.5 - 5.5) / 4.7;
      const r2 = nx * nx + ny * ny;
      if (r2 > 1) continue;
      let c = ny < -0.2 ? top : ny < 0.12 ? (ny > -0.05 ? band : mid) : ny > 0.62 ? rim : low;
      // Rand rechts unten abdunkeln, unten ein Hauch Bodenlicht
      if (r2 > 0.62 && nx + ny > 0.5) c = rim;
      if (ny > 0.35 && ny < 0.62 && Math.abs(nx) < 0.35) c = mid;
      p.px(x, y, c);
    }
  }
  // Glanzpunkt + feine Rille
  p.px(3, 2, '#ffffff').px(4, 2, shade(color, 1.75)).px(3, 3, shade(color, 1.75));
  p.px(7, 7, shade(color, 0.92)).px(8, 6, shade(color, 0.92));
  p.outline(C.outline);
  return p;
}

/** Schweinchen: kleine Holzkugel (Buchsbaum), 7 × 7 */
export function cochonnet(): Pix {
  const p = new Pix(7, 7);
  p.disc(3.5, 3.5, 2.75, '#d6823a');
  p.overlayOn(() => {
    p.disc(4.3, 4.4, 2.2, '#a2561f');
    p.disc(3.3, 3.3, 1.7, '#d6823a');
    p.px(2, 2, '#fbe0a6').px(3, 2, '#f4b46a').px(2, 3, '#f4b46a');
    p.px(4, 5, '#7f3f16');
  });
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Kleinteile (auch als Sprites)

/** Lavendel im Terrakotta-Kübel, 11 × 13 */
export function lavenderPot(seed = 1): Pix {
  const p = new Pix(11, 13);
  const r = rng(seed * 31 + 5);
  // Kübel
  for (let y = 0; y < 5; y++) p.hline(2 + (y > 3 ? 1 : 0), 8 + y, 7 - (y > 3 ? 2 : 0), y === 0 ? P.topfHell : P.topf);
  p.vline(7, 9, 3, P.topfDunkel).vline(8, 8, 1, P.topfDunkel).hline(2, 8, 7, P.topfHell);
  // Busch + Blütenähren
  p.ellipse(5.5, 6, 4.6, 2.6, P.stiel);
  for (let i = 0; i < 9; i++) {
    const x = 1 + Math.floor(r() * 9);
    const h = 2 + Math.floor(r() * 3);
    const y0 = 5 - h + (Math.abs(x - 5) > 3 ? 1 : 0);
    p.vline(x, y0, h, r() < 0.4 ? P.lavendelHell : P.lavendel);
    p.px(x, y0 + h, P.stiel);
  }
  p.px(3, 1, P.lavendelDunkel).px(7, 2, P.lavendelDunkel);
  p.outline(C.outline);
  return p;
}

/** Platanenkrone (mit Astgabel unten), breit und dicht – Abendsonne von links */
export function platane(seed: number, w: number): Pix {
  const h = 44;
  const p = new Pix(w, h);
  const r = rng(seed * 97 + 13);
  // Astgabel unten (verschwindet hinter den Blättern, verbindet mit dem Stamm)
  const cx = Math.floor(w / 2);
  for (let i = 0; i < 12; i++) {
    p.px(cx - 1 - Math.floor(i / 2), h - 2 - i, P.rinde).px(cx - Math.floor(i / 2), h - 2 - i, P.rindeHell);
    p.px(cx + 1 + Math.floor(i / 2.4), h - 2 - i, P.rinde).px(cx + 2 + Math.floor(i / 2.4), h - 2 - i, P.rindeDunkel);
  }
  p.rect(cx - 2, h - 4, 5, 4, P.rinde).vline(cx - 2, h - 4, 4, P.rindeHell).vline(cx + 2, h - 4, 4, P.rindeDunkel);
  // Kronen-Kleckse
  const blobs: [number, number, number][] = [];
  const n = Math.round(w / 9);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const x = 6 + u * (w - 12) + (r() - 0.5) * 4;
    const arch = Math.sin(u * Math.PI);
    blobs.push([x, 22 - arch * 8 + (r() - 0.5) * 4, 8 + arch * 5 + r() * 2]);
  }
  for (let i = 0; i < Math.round(n * 0.6); i++) blobs.push([10 + r() * (w - 20), 26 + r() * 6, 6 + r() * 3]);
  for (const [x, y, rr] of blobs) p.disc(x, y, rr, P.blattDunkel);
  p.overlayOn(() => {
    // Unterseite dunkel, oben links von der Sonne beschienen
    for (let y = 28; y < h; y++) p.hline(0, y, w, P.blattTief);
    for (const [x, y, rr] of blobs) p.disc(x - 1.5, y - 2, rr - 2, P.blatt);
    for (const [x, y, rr] of blobs) p.disc(x - 3, y - 4, Math.max(1, rr - 5), P.blattHell);
    for (const [x, y, rr] of blobs) if (x < w * 0.7) p.disc(x - 4, y - 5.5, Math.max(0.6, rr - 7.5), P.blattLicht);
    // Blattstruktur: kleine dunkle Lücken und helle Blätter
    for (let i = 0; i < (w * h) / 22; i++) {
      const x = Math.floor(r() * w);
      const y = Math.floor(r() * h);
      p.rect(x, y, 2, 1, y > 26 ? P.blattTief : P.blattDunkel);
    }
    for (let i = 0; i < (w * h) / 40; i++) {
      const x = Math.floor(r() * w);
      const y = Math.floor(r() * 26);
      p.px(x, y, x < w * 0.6 ? P.blattLicht : P.blattHell);
    }
  });
  // Ein paar Löcher in der Krone, durch die man Äste sieht
  for (let i = 0; i < 3; i++) {
    const x = Math.floor(w * (0.25 + 0.25 * i) + (r() - 0.5) * 6);
    const y = 24 + Math.floor(r() * 6);
    p.rect(x, y, 3, 2, P.blattTief).px(x + 1, y + 1, P.rindeDunkel);
  }
  p.outline(C.outline);
  return p;
}

/** Bistro-Tische mit Tischtuch, Gläsern und Stühlen (vordere Ebene der Café-Terrasse, Gäste sitzen dahinter) */
export function cafeFront(): { pix: Pix; x: number; y: number } {
  const x0 = BOULE_CAFE.x0 - 4;
  const y0 = BOULE_CAFE.tableTop - 6;
  const p = new Pix(BOULE_CAFE.x1 - BOULE_CAFE.x0 + 8, 20);
  const r = rng(77);
  for (const [i, tx] of BOULE_CAFE.tables.entries()) {
    const cx = tx - x0;
    const ty = BOULE_CAFE.tableTop - y0;
    // Stuhl vorn (Rattan, Rücken zum Betrachter), etwas versetzt
    const sx = cx + (i % 2 ? -9 : 7);
    p.rect(sx - 3, ty + 2, 7, 1, C.woodDark).rect(sx - 3, ty + 3, 7, 4, '#c9965a');
    for (let k = 0; k < 7; k += 2) p.px(sx - 3 + k, ty + 4, '#a8743d').px(sx - 2 + k, ty + 5, '#a8743d');
    p.rect(sx - 3, ty + 7, 7, 1, C.woodDark).vline(sx - 3, ty + 8, 5, C.woodDarker).vline(sx + 3, ty + 8, 5, C.woodDarker);
    // Tischtuch (Provence-Muster) + Bein
    p.rect(cx - 7, ty, 15, 1, P.tuch).rect(cx - 7, ty + 1, 15, 6, P.tuch);
    for (let k = 0; k < 15; k += 3) p.px(cx - 7 + k, ty + 2 + (k % 2), P.tuchMuster).px(cx - 6 + k, ty + 5, '#d9a33e');
    p.hline(cx - 7, ty + 6, 15, '#d8c48f');
    p.vline(cx, ty + 7, 5, '#4a4a52').hline(cx - 2, ty + 12, 5, '#4a4a52');
    // Gläser: Pastis (milchig gelb), Rosé, Karaffe
    const glasses: [number, string, number][] = [[-4, '#f1e2a0', 3], [1, '#f3a9a0', 2], [4, '#dbeef2', 4]];
    for (const [gx, col, gh] of glasses) {
      if (r() < 0.2) continue;
      p.rect(cx + gx, ty - gh, 2, gh, col).px(cx + gx, ty - gh, '#ffffff');
    }
  }
  p.outline(C.outline);
  return { pix: p, x: x0, y: y0 };
}

/** Wasserstrahl des Brunnens (3 Bilder, zwei Rohre links/rechts) – 34 × 12, Ursprung = Brunnenmitte oben */
export function fountainJet(frame: number): Pix {
  const p = new Pix(34, 12);
  for (const dir of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const x = 17 + dir * (4 + i * 1.1);
      const y = 1 + (i * i) / 9;
      const on = (i + frame) % 3 !== 0;
      p.px(x, y, on ? P.wasserHell : P.wasser);
      if (i > 3 && on) p.px(x, y + 1, P.wasser);
    }
    // Spritzer unten
    const sx = 17 + dir * (14 + frame);
    p.px(sx, 10 - (frame % 2), '#ffffff').px(sx + dir * 2, 11, P.wasserHell);
  }
  return p;
}

/** Fallendes Platanenblatt (3 Farben), 4 × 3 */
export function bouleLeaf(kind: number): Pix {
  const p = new Pix(4, 3);
  const cols = [['#b8c25a', '#8a9a3e'], ['#d9a541', '#a87628'], ['#a9773f', '#7d5426']][kind % 3];
  p.map(0, 0, ['.aa.', 'aab.', '.b..'], { a: cols[0], b: cols[1] });
  return p;
}

/** Mauersegler: dunkle Sichel, 2 Flügelstellungen – 9 × 4 */
export function swift(frame: number): Pix {
  const p = new Pix(9, 4);
  const rows = frame ? ['.........', 'xx.....xx', '..xxxxx..', '....x....'] : ['x.......x', '.xx...xx.', '...xxx...', '....x....'];
  p.map(0, 0, rows, { x: '#3a3043' });
  return p;
}

/** Taube: 0 stehen, 1 picken, 2/3 fliegen – 9 × 8 */
export function pigeon(frame: number): Pix {
  const p = new Pix(9, 8);
  const pal = { g: '#8f93a3', h: '#aeb2c0', d: '#5f6373', n: '#7a9c8c', b: '#d9876b', e: '#2d1b12', w: '#d0d3dc' };
  const frames = [
    ['......hh.', '.....hheb', '......nn.', '..gggnnn.', '.gghhggg.', 'dggggggg.', '..dgggd..', '...b..b..'],
    ['.........', '.........', '.........', '..ggggg..', '.gghhggnn', 'dgggggghh', '..dgggdeb', '...b..b..'],
    ['.w.....w.', '.ww...ww.', '..wwgww..', '..ggggnhh', 'dgggggneb', '..ggg....', '.........', '.........'],
    ['.........', '.........', '..ggggnhh', 'dgggggneb', '.wwgggww.', 'ww.....ww', '.........', '.........'],
  ];
  p.map(0, 0, frames[frame % 4], pal);
  p.outline(C.outline);
  return p;
}

/** Laub-Schattenfleck (schwarz, wird mit geringer Deckkraft über den Kies gelegt) – 40 × 16 */
export function dappleShadow(seed: number): Pix {
  const p = new Pix(40, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 40; x++) {
      const dx = (x - 20) / 20;
      const dy = (y - 8) / 8;
      const v = 1 - (dx * dx + dy * dy);
      if (v <= 0) continue;
      if (vnoise(x, y, 3.2, seed) * 0.8 + v * 0.6 > 0.72) p.px(x, y, '#000000');
    }
  }
  return p;
}

/** Weiches Licht (für die Lampen am Abend, additiv) – Kantenlänge 2r+1 */
export function glow(r: number, color = '#ffd98a'): Pix {
  const p = new Pix(2 * r + 1, 2 * r + 1);
  const [cr, cg, cb] = rgb(color);
  for (let i = r; i >= 1; i--) {
    const a = 0.12 + 0.5 * (1 - i / r) ** 2;
    p.disc(r + 0.5, r + 0.5, i, `rgba(${cr},${cg},${cb},${a.toFixed(3)})`);
  }
  return p;
}

// ------------------------------------------------------------------ Häuser & Café

interface House {
  x: number;
  w: number;
  roof: number;
  wall: string;
  shutter: [string, string];
  door: number;
}

const HOUSES: House[] = [
  { x: 0, w: 72, roof: 5, wall: '#d99178', shutter: ['#8fae96', '#6b8a72'], door: 36 },
  { x: 72, w: 78, roof: 1, wall: '#ead7b0', shutter: ['#8f8fc6', '#6c6ca6'], door: 137 },
  { x: 150, w: 50, roof: 8, wall: '#e6c47a', shutter: ['#5f9eb0', '#457c8e'], door: 152 },
  { x: 326, w: 74, roof: 6, wall: '#dc9f80', shutter: ['#5f9eb0', '#457c8e'], door: 364 },
  { x: 400, w: 80, roof: 2, wall: '#e2c08c', shutter: ['#8fae96', '#6b8a72'], door: 428 },
];

/** Ziegeldach (Mönch-und-Nonne von vorn) + Génoise-Traufe; gibt die Oberkante der Fassade zurück */
function roof(p: Pix, x: number, w: number, y: number): number {
  for (let row = 0; row < 3; row++) {
    const yy = y + row * 2;
    p.hline(x, yy, w, row === 0 ? P.ziegelHell : P.ziegel).hline(x, yy + 1, w, P.ziegel);
    for (let k = x + (row % 2) * 2; k < x + w; k += 4) p.px(k, yy + 1, P.ziegelDunkel).px(k + 1, yy, P.ziegelHell);
  }
  // Génoise: zwei Reihen Ziegelenden unter der Traufe
  const g = y + 6;
  p.hline(x, g, w, P.ziegelDunkel);
  for (let k = x; k < x + w; k += 3) p.px(k + 1, g, P.ziegelHell).px(k + 1, g + 1, P.ziegelDunkel);
  p.hline(x, g + 1, w, '#efe0c0');
  for (let k = x; k < x + w; k += 3) p.px(k, g + 1, '#b9a688');
  p.hline(x, g + 2, w, shade('#efe0c0', 0.8));
  return g + 3;
}

function shutterWindow(p: Pix, x: number, y: number, h: number, sh: [string, string], open = true) {
  // Fensterbank, Glas, Läden mit Lamellen
  p.rect(x, y, 6, h, P.glas).px(x + 1, y + 1, P.glasHell).px(x + 1, y + 2, '#7d86a0');
  p.vline(x + 3, y, h, '#3a2e3a');
  p.hline(x - 1, y + h, 8, P.steinHell);
  if (open) {
    for (const sx of [x - 3, x + 6]) {
      p.rect(sx, y, 3, h, sh[0]);
      for (let k = 1; k < h; k += 2) p.hline(sx, y + k, 3, sh[1]);
    }
  } else {
    p.rect(x, y, 6, h, sh[0]);
    for (let k = 1; k < h; k += 2) p.hline(x, y + k, 6, sh[1]);
    p.vline(x + 3, y, h, sh[1]);
  }
}

function geraniums(p: Pix, x: number, y: number, r: () => number) {
  p.rect(x, y, 8, 2, P.topf);
  for (let k = 0; k < 8; k++) p.px(x + k, y - 1, r() < 0.5 ? '#d8463c' : '#5f8c3b');
  p.px(x + 2, y - 2, '#e86a5a').px(x + 5, y - 2, '#d8463c');
}

/** Häuserzeile mit Café im Hintergrund (eigene Ebene mit dunkler Kontur) */
function paintHouses(p: Pix) {
  const L = new Pix(p.w, STREET + 1);
  const r = rng(4242);
  for (const h of HOUSES) {
    const top = roof(L, h.x, h.w, h.roof);
    L.rect(h.x, top, h.w, STREET - top, h.wall);
    // Putz: unregelmäßige Flecken, linke Kante im Licht, rechte im Schatten
    L.speckle(h.x, top, h.w, STREET - top, shade(h.wall, 0.93), (h.w * (STREET - top)) / 16, r);
    L.speckle(h.x, top, h.w, STREET - top, shade(h.wall, 1.06), (h.w * (STREET - top)) / 22, r);
    L.vline(h.x + h.w - 1, top, STREET - top, shade(h.wall, 0.78)).vline(h.x, top, STREET - top, shade(h.wall, 1.08));
    // Sockel
    L.rect(h.x, STREET - 3, h.w, 3, shade(h.wall, 0.82));
    // Obergeschoss: Fenster mit Läden
    const winY = top + 3;
    const winH = Math.max(6, Math.min(9, STREET - 17 - winY));
    for (let wx = h.x + 8; wx + 9 < h.x + h.w; wx += 19) {
      shutterWindow(L, wx, winY, winH, h.shutter, r() < 0.75);
      if (r() < 0.45) geraniums(L, wx - 1, winY + winH + 2, r);
    }
    // Erdgeschoss: Tür + kleines Fenster
    L.rect(h.door, STREET - 13, 8, 13, C.woodDark).rect(h.door + 1, STREET - 12, 6, 12, h.shutter[1]);
    for (let k = 0; k < 12; k += 3) L.hline(h.door + 1, STREET - 12 + k, 6, h.shutter[0]);
    L.hline(h.door - 1, STREET - 14, 10, P.steinHell).px(h.door + 5, STREET - 6, C.gold);
    const gw = h.door - h.x > h.w / 2 ? h.x + 10 : h.door + 16;
    if (gw + 8 < h.x + h.w) shutterWindow(L, gw + 3, STREET - 12, 6, h.shutter, false);
  }
  // Café: ockerfarbenes Eckhaus mit Markise
  const { x0, x1, awningY, valanceY } = BOULE_CAFE;
  const w = x1 - x0;
  const top = roof(L, x0, w, 3);
  const wall = '#d9a35e';
  L.rect(x0, top, w, STREET - top, wall);
  L.speckle(x0, top, w, STREET - top, shade(wall, 0.92), (w * (STREET - top)) / 15, r);
  L.speckle(x0, top, w, STREET - top, shade(wall, 1.07), (w * (STREET - top)) / 22, r);
  L.vline(x0, top, STREET - top, shade(wall, 1.1)).vline(x1 - 1, top, STREET - top, shade(wall, 0.78));
  for (let wx = x0 + 10; wx + 9 < x1; wx += 22) shutterWindow(L, wx, top + 3, 8, ['#8f8fc6', '#6c6ca6'], wx !== x0 + 54);
  // Ladenfront: dunkelgrüner Holzrahmen, warmes Licht drinnen
  const fy = valanceY - 1;
  L.rect(x0 + 3, fy, w - 6, STREET - fy, P.rahmen);
  L.hline(x0 + 3, fy, w - 6, P.rahmenHell);
  const door = x0 + Math.floor(w / 2) - 4;
  for (let gx = x0 + 6; gx < x1 - 8; gx += 15) {
    if (gx + 12 > door && gx < door + 9) continue;
    L.rect(gx, fy + 2, 12, STREET - fy - 5, P.innen);
    L.rect(gx, fy + 2, 12, 2, '#8a5d45');
    L.px(gx + 3, fy + 3, P.licht).px(gx + 9, fy + 3, P.licht);
    L.px(gx + 1, fy + 5, '#a9b6cf').px(gx + 2, fy + 4, '#a9b6cf');
  }
  L.rect(door, fy + 1, 9, STREET - fy - 1, P.innen).vline(door + 4, fy + 1, STREET - fy - 1, P.rahmen).px(door + 6, fy + 7, C.gold);
  L.rect(x0 + 3, STREET - 3, w - 6, 3, P.rahmen);
  // Schild über der Tür: Tasse
  L.rect(door - 3, fy - 1, 15, 1, P.rahmenHell);
  // Markise: schräg, Streifen Lavendel/Creme, gewellter Saum
  for (let y = awningY; y < valanceY; y++) {
    const k = (y - awningY) / (valanceY - awningY);
    const ax0 = Math.round(x0 + 2 - k * 4);
    const ax1 = Math.round(x1 - 2 + k * 4);
    for (let x = ax0; x < ax1; x++) {
      const stripe = Math.floor((x - x0 + 40) / 6) % 2;
      const base = P.markise[stripe];
      L.px(x, y, y === awningY ? shade(base, 0.8) : k > 0.75 ? shade(base, 0.92) : base);
    }
  }
  for (let x = x0 - 2; x < x1 + 2; x++) {
    const stripe = Math.floor((x - x0 + 40) / 6) % 2;
    const pos = (x - x0 + 40) % 6;
    L.px(x, valanceY, shade(P.markise[stripe], 0.9));
    if (pos > 0 && pos < 5) L.px(x, valanceY + 1, shade(P.markise[stripe], 0.85));
  }
  // Lichterkette unter dem Saum (abends leuchten die Birnen – siehe bouleKulisse)
  for (let x = x0; x < x1; x++) {
    const ph = (x - x0) % 12;
    L.px(x, valanceY + 2 + (ph > 2 && ph < 10 ? 1 : 0), '#4a4a52');
  }
  for (const bx of cafeBulbs()) L.px(bx, valanceY + 4, '#f6e7b4');
  // Laterne an der Hauswand rechts
  const { x: lx, y: ly } = BOULE_LANTERN;
  L.hline(lx - 5, ly - 4, 6, '#2d2a30').vline(lx - 5, ly - 5, 3, '#2d2a30');
  L.rect(lx - 2, ly - 3, 5, 1, '#2d2a30').rect(lx - 1, ly - 2, 3, 4, '#f6dc8e').rect(lx - 2, ly + 2, 5, 1, '#2d2a30');
  L.outline(C.outline);
  p.draw(L, 0, 0);
}

/** x-Positionen der Glühbirnen an der Markise */
export function cafeBulbs(): number[] {
  const out: number[] = [];
  for (let x = BOULE_CAFE.x0 + 6; x < BOULE_CAFE.x1 - 4; x += 12) out.push(x);
  return out;
}

// ------------------------------------------------------------------ Platz-Möbel

function trunk(p: Pix, x: number) {
  const T = new Pix(14, BOULE_TRUNK_Y - 30 + 4);
  const r = rng(x * 7 + 1);
  const h = T.h - 4;
  for (let y = 0; y < h; y++) {
    const flare = y > h - 5 ? Math.floor((y - (h - 5)) / 2) : 0;
    T.hline(4 - flare, y, 6 + flare * 2, P.rinde);
  }
  // Platanenrinde: helle und grünliche Flecken (Tarnmuster), rechts im Schatten
  T.overlayOn(() => {
    for (let i = 0; i < 26; i++) {
      const px = 3 + Math.floor(r() * 8);
      const py = Math.floor(r() * h);
      T.rect(px, py, 1 + Math.floor(r() * 2), 1 + Math.floor(r() * 3), [P.rindeHell, P.rindeGruen, P.rindeDunkel][i % 3]);
    }
    T.vline(9, 0, h, P.rindeDunkel).vline(4, 0, h - 5, P.rindeHell);
  });
  T.outline(C.outline);
  // Steinring um den Fuß
  T.ellipse(7, h + 1, 6.5, 2, P.steinMittel);
  T.hline(2, h, 10, P.steinHell);
  p.draw(T, x - 7, 30);
}

function gardenWall(p: Pix) {
  const { x0, x1, top } = BOULE_GARDEN_WALL;
  const W = new Pix(x1 - x0, WALL_TOP - top);
  const r = rng(515);
  W.rect(0, 0, W.w, W.h, P.steinMittel);
  // Trockenmauer: unregelmäßige Steine
  for (let y = 2; y < W.h; y += 3) {
    let x = Math.floor(r() * 4) - 4;
    while (x < W.w) {
      const sw = 4 + Math.floor(r() * 5);
      W.rect(x + 1, y, sw - 1, 2, [P.stein, P.steinMittel, P.steinDunkel, '#d7c8a8'][Math.floor(r() * 4)]);
      W.px(x + 1, y, P.steinHell);
      x += sw;
    }
    W.hline(0, y + 2, W.w, P.steinFuge);
  }
  W.rect(0, 0, W.w, 2, P.steinHell).hline(0, 1, W.w, P.stein);
  W.outline(C.outline);
  p.draw(W, x0, top);
  // Lavendel obendrauf
  for (const [i, x] of [x0 + 8, x0 + 34, x0 + 54].entries()) p.draw(lavenderPot(i + 1), x - 5, top - 12);
}

function fountain(p: Pix) {
  const { x, y } = BOULE_FOUNTAIN;
  const F = new Pix(40, 36);
  const cx = 20;
  const base = 35;
  // Becken: Rand + Front
  F.rect(2, base - 9, 36, 9, P.steinMittel);
  for (let k = 4; k < 38; k += 7) F.vline(k, base - 8, 8, P.steinFuge);
  F.hline(2, base - 1, 36, P.steinDunkel).vline(37, base - 9, 9, P.steinDunkel).vline(2, base - 9, 9, P.steinHell);
  F.ellipse(cx, base - 10, 18.5, 3.2, P.steinHell);
  F.ellipse(cx, base - 10, 16, 2.2, P.wasser);
  F.hline(cx - 9, base - 10, 5, P.wasserHell).hline(cx + 5, base - 11, 4, P.wasserHell);
  F.hline(cx - 14, base - 9, 28, P.wasserDunkel);
  // Säule mit Kapitell und Kugel
  F.rect(cx - 3, 10, 6, base - 20, P.stein).vline(cx + 2, 10, base - 20, P.steinDunkel).vline(cx - 3, 10, base - 20, P.steinHell);
  F.rect(cx - 5, 8, 10, 2, P.steinHell).hline(cx - 5, 9, 10, P.steinMittel);
  F.rect(cx - 4, base - 12, 8, 2, P.steinMittel);
  F.disc(cx, 5, 3.2, P.stein).px(cx - 1, 3, P.steinHell).px(cx + 1, 6, P.steinDunkel);
  F.px(cx, 1, P.steinMittel);
  // Rohre
  F.hline(cx - 5, 13, 2, '#8c6a3a').hline(cx + 3, 13, 2, '#8c6a3a');
  // Moos am Fuß der Säule
  F.px(cx - 2, base - 13, '#7e9a5a').px(cx + 1, base - 13, '#6a8a4a');
  F.outline(C.outline);
  p.draw(F, x - cx, y - base);
}

function bench(p: Pix, x: number, y: number) {
  const B = new Pix(24, 10);
  B.rect(0, 0, 24, 2, '#5f7f5a').rect(0, 3, 24, 2, '#5f7f5a').hline(0, 0, 24, '#7d9c74').hline(0, 3, 24, '#7d9c74');
  B.rect(1, 5, 22, 2, '#4f6b4a');
  B.vline(2, 2, 8, '#2d2a30').vline(21, 2, 8, '#2d2a30').vline(3, 7, 3, '#2d2a30').vline(20, 7, 3, '#2d2a30');
  B.outline(C.outline);
  p.draw(B, x, y - 10);
}

// ------------------------------------------------------------------ Boden

type RGB = [number, number, number];

/** Pflaster (helle Kalksteine, Fugen) und Kies auf dem Spielfeld, beides mit Laubschatten */
function paintGround(p: Pix) {
  const { w, h } = p;
  const img = p.g.getImageData(0, 0, w, h);
  const d = img.data;
  const set = (x: number, y: number, c: RGB) => {
    const i = (y * w + x) * 4;
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = 255;
  };
  const pf = [rgb(P.pflaster), rgb('#d4c7ad'), rgb('#c4b69b'), rgb('#d9cdb5')];
  const fuge = rgb(P.pflasterFuge);
  const kies = [rgb(P.kies), rgb(P.kiesHell), rgb(P.kiesDunkel)];
  const peb = [P.kiesLicht, P.kiesTief, P.kiesOcker, P.kiesGrau, P.kiesRose, P.kiesDunkel].map(rgb);
  const { X0, X1, Y0, Y1 } = BOULE;
  const cx = BOULE.CIRCLE.x;
  const cy = BOULE.CIRCLE.y;
  const inField = (x: number, y: number) => x >= X0 && x < X1 && y >= Y0 && y < Y1;
  const fieldShade = (x: number, y: number) => Math.min(2, leafShade(x, y) + (y < Y0 + 3 || x < X0 + 2 ? 1 : 0));
  for (let y = STREET; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let c: RGB;
      if (inField(x, y)) {
        // Kies: feines Korn in drei nahen Tönen (kaum großflächige Wolken), dazu bunte Steinchen
        const tone = hash2(x, y, 9) * 0.8 + vnoise(x, y, 26, 5) * 0.2;
        c = kies[tone > 0.7 ? 1 : tone < 0.2 ? 2 : 0];
        if (hash2(x, y, 10) < 0.025) c = peb[Math.floor(hash2(x, y, 12) * peb.length)];
        // Festgetretener Kreis um den Abwurf
        const dc = Math.hypot(x - cx, y - cy);
        if (dc < 15 && dc > 10 && hash2(x, y, 11) < 0.5) c = kies[2];
        c = inShade(c, fieldShade(x, y));
      } else {
        // Pflaster: kleine Kalksteine in versetzten Reihen mit Sandfugen
        const row = Math.floor((y - STREET) / 4);
        const ix = (x + (row % 2) * 3) % 6;
        const iy = (y - STREET) % 4;
        const col = Math.floor((x + (row % 2) * 3) / 6);
        if (iy === 3 || ix === 0 || ((ix === 1 || ix === 5) && iy !== 1)) c = fuge;
        else {
          c = pf[Math.floor(hash2(col, row, 3) * pf.length)];
          if (iy === 0) c = [c[0] + 10, c[1] + 10, c[2] + 9];
          else if (iy === 2) c = [c[0] - 8, c[1] - 8, c[2] - 8];
        }
        c = inShade(c, leafShade(x, y));
      }
      set(x, y, c);
    }
  }
  // Größere Kiesel (2 × 2: oben links Licht, unten rechts Schatten)
  const r = rng(808);
  for (let i = 0; i < ((X1 - X0) * (Y1 - Y0)) / 110; i++) {
    const x = X0 + 1 + Math.floor(r() * (X1 - X0 - 3));
    const y = Y0 + 1 + Math.floor(r() * (Y1 - Y0 - 3));
    const base = peb[Math.floor(r() * peb.length)];
    const s = fieldShade(x, y);
    const lit: RGB = [base[0] + 18, base[1] + 18, base[2] + 16];
    const dark: RGB = [base[0] * 0.78, base[1] * 0.78, base[2] * 0.78];
    set(x, y, inShade(lit, s));
    set(x + 1, y, inShade(base, s));
    set(x, y + 1, inShade(base, s));
    set(x + 1, y + 1, inShade(dark, s));
  }
  p.g.putImageData(img, 0, 0);
}

/** Niedrige Steinmauer ums Spielfeld: oben und unten mit sichtbarer Front, seitlich von oben */
function fieldWall(p: Pix) {
  const { X0, X1, Y0, Y1 } = BOULE;
  const r = rng(616);
  const capCols = [P.stein, P.steinHell, '#ddd0b4', P.steinMittel];
  // Deckstein-Reihe (waagerecht)
  const capRow = (x0: number, x1: number, y: number, hgt: number) => {
    let x = x0;
    while (x < x1) {
      const sw = Math.min(x1 - x, 9 + Math.floor(r() * 8));
      const col = capCols[Math.floor(r() * capCols.length)];
      p.rect(x, y, sw, hgt, col).hline(x, y, sw, P.steinHell).vline(x + sw - 1, y, hgt, P.steinFuge);
      x += sw;
    }
  };
  // Mauerfront aus Bruchsteinen
  const face = (x0: number, x1: number, y: number, hgt: number) => {
    p.rect(x0, y, x1 - x0, hgt, P.steinFuge);
    for (let yy = y; yy < y + hgt; yy += 3) {
      let x = x0 - Math.floor(r() * 6);
      while (x < x1) {
        const sw = 5 + Math.floor(r() * 7);
        const a = Math.max(x0, x + 1);
        const b = Math.min(x1, x + sw);
        if (b > a) p.rect(a, yy, b - a, Math.min(2, y + hgt - yy), [P.steinMittel, P.steinDunkel, '#bcad8f', P.stein][Math.floor(r() * 4)]);
        x += sw;
      }
    }
  };
  // Oben: Abdeckung + Front zum Feld
  capRow(X0 - 6, X1 + 6, WALL_TOP, 3);
  face(X0 - 6, X1 + 6, WALL_TOP + 3, Y0 - WALL_TOP - 3);
  p.hline(X0 - 6, WALL_TOP - 1, X1 - X0 + 12, C.outline);
  // Seiten: Decksteine von oben (senkrechte Reihe)
  for (const [sx, light] of [[X0 - 6, true], [X1, false]] as const) {
    let y = Y0;
    while (y < Y1) {
      const sh = Math.min(Y1 - y, 8 + Math.floor(r() * 9));
      const col = capCols[Math.floor(r() * capCols.length)];
      p.rect(sx, y, 6, sh, col).hline(sx, y + sh - 1, 6, P.steinFuge);
      p.vline(light ? sx : sx + 5, y, sh - 1, light ? P.steinHell : P.steinDunkel);
      y += sh;
    }
    p.vline(light ? sx - 1 : sx + 6, Y0, Y1 - Y0 + 4, C.outline);
  }
  // Unten: Abdeckung + Front nach außen
  capRow(X0 - 6, X1 + 6, Y1, 4);
  face(X0 - 6, X1 + 6, Y1 + 4, p.h - Y1 - 4);
  // Innenkante: dunkle Linie zum Kies
  p.hline(X0, Y0 - 1, X1 - X0, C.outline).hline(X0, Y1, X1 - X0, shade(P.steinFuge, 0.8));
  p.vline(X0 - 1, Y0, Y1 - Y0, shade(P.steinFuge, 0.8)).vline(X1, Y0, Y1 - Y0, shade(P.steinFuge, 0.8));
  // Entfernungsmarken auf der Mauerfront (alle 2 m ≈ 72 px)
  const cx = BOULE.CIRCLE.x;
  for (let dd = 72; cx + dd < X1; dd += 72) p.rect(Math.round(cx + dd), Y0 - 5, 1, 4, '#5e5246').px(Math.round(cx + dd) + 1, Y0 - 5, P.steinHell);
}

/** Abwurfkreis: roter Kunststoffring auf dem Kies */
function throwCircle(p: Pix) {
  const { x: cx, y: cy } = BOULE.CIRCLE;
  const R = BOULE.CIRCLE_R;
  for (let y = cy - R - 3; y <= cy + R + 3; y++) {
    for (let x = cx - R - 3; x <= cx + R + 3; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      if (d >= R - 1.2 && d < R + 1.1) {
        const lit = dx + dy < -3;
        p.px(x, y, d < R ? (lit ? '#f07a62' : '#d8473c') : lit ? '#d8473c' : '#a8322a');
      } else if (d >= R + 1.1 && d < R + 2 && dy > 0) p.px(x, y, '#8d806c');
    }
  }
}

/**
 * Hintergrund: Abendhimmel, Häuserzeile mit Café, Platanen, Brunnen und Gartenmauer am Pflaster,
 * davor das Kiesfeld in der niedrigen Steinmauer mit Abwurfkreis.
 */
export function paintBoulePitch(p: Pix, w: number, h: number) {
  // Abendhimmel: Lavendel oben, Ocker am Dachfirst
  const sky = ['#8a7cb4', '#a487b2', '#c493a6', '#dda39a', '#ebb98e', '#f2cc90'];
  for (let y = 0; y < 16; y++) p.hline(0, y, w, sky[Math.min(sky.length - 1, Math.floor((y / 16) * sky.length))]);
  paintGround(p);
  paintHouses(p);
  for (const t of BOULE_TREES) trunk(p, t.x);
  gardenWall(p);
  fountain(p);
  bench(p, 396, 59);
  p.draw(lavenderPot(4), 384, 47).draw(lavenderPot(5), 422, 47).draw(lavenderPot(6), 142, 48).draw(lavenderPot(7), 334, 48);
  fieldWall(p);
  throwCircle(p);
  void h;
}
