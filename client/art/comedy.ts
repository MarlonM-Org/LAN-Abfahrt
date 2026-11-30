import { Pix, rng, shade } from './pix';

/**
 * Pixel-Art fürs Sprüche-Duell: **der Comedy-Club** spät in der Nacht. Backsteinwand im Halbdunkel mit
 * Spotlight-Oval hinter der Bühnenmitte, Traverse mit Scheinwerfern, Neon-Schild „OPEN MIC“, Bühne aus
 * schwarzen Dielen mit Mikrofonständer, Barhocker samt Wasserglas und Box, davor kleine runde Tische mit
 * Kerzen und das Publikum als Silhouetten, rechts angeschnitten die Bar mit Zapfhahn und Flaschenregal.
 * Welt 480 × 270 wie überall; bewegte Teile (Neon, Spotlight, Kerzen, Publikum) baut die Szene als Sprites.
 */
export const CLUB = {
  outline: '#120a08',
  mortar: '#2a1812',
  bricks: ['#6a3327', '#5e2c23', '#74392b', '#56281f', '#663024', '#6f3a2a'],
  warm: '#f6b070',
  plank: ['#3b2b22', '#34261e'],
  plankSeam: '#1d140f',
  nosing: '#6a4a33',
  stageFront: '#24170f',
  black: '#1c1715',
  blackLight: '#3d3430',
  steel: '#6e6862',
  steelLight: '#c9c2ba',
  steelDark: '#3a3431',
  leather: '#8e2b2b',
  leatherLight: '#b8433a',
  leatherDark: '#5e1a1c',
  wood: '#4a2a1a',
  woodDark: '#2e190f',
  woodLight: '#7a4a2c',
  brass: '#d9a441',
  brassDark: '#8e6420',
  brassLight: '#ffe08a',
  guest: '#080504',
  guestRim: '#8a5436',
  neonRedCore: '#ffd6cc',
  neonYelCore: '#fff4c8',
  tubeOff: '#4d302a',
  tubeOffYel: '#4f3f2e',
};

/** Lage des Neon-Schilds (linke obere Ecke der Textur) – mittig über der Bühne, zwischen den Duell-Karten */
export const NEON = { x: 212, y: 90, w: 56, h: 21 };
/** „APPLAUS“-Leuchtkasten an der Traverse */
export const APPLAUS = { x: 214, y: 1, w: 52, h: 14 };
/** Tische (x der Mitte) und Kerzenflammen (Fußpunkt) vor der Bühne */
export const TABLES = [62, 186, 300, 404];
export const CANDLE_Y = 254;
/** Publikum: x der Mitte, Variante, Fußpunkt */
export const GUESTS: { x: number; v: number; y: number }[] = [
  { x: 26, v: 0, y: 272 },
  { x: 96, v: 1, y: 271 },
  { x: 148, v: 4, y: 272 },
  { x: 222, v: 2, y: 271 },
  { x: 264, v: 5, y: 272 },
  { x: 334, v: 3, y: 271 },
  { x: 374, v: 1, y: 272 },
  { x: 430, v: 4, y: 271 },
];

const WALL_B = 156;
const STAGE_T = 160;
const NOSE_T = 234;
const FRONT_T = 238;
const FLOOR_T = 248;

// ------------------------------------------------------------------ Farb-Helfer

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** Fünf Lichtstufen: tiefes Dunkel am Rand … warmes Scheinwerferlicht */
const LIGHT: ((c: string) => string)[] = [
  (c) => shade(c, 0.36),
  (c) => shade(c, 0.52),
  (c) => mix(shade(c, 0.72), CLUB.warm, 0.04),
  (c) => mix(shade(c, 0.92), CLUB.warm, 0.1),
  (c) => mix(c, CLUB.warm, 0.26),
];
const litCache = new Map<string, string>();
function lit(c: string, lv: number) {
  const k = `${c}${lv}`;
  let v = litCache.get(k);
  if (!v) litCache.set(k, (v = LIGHT[lv](c)));
  return v;
}

const BAYER = [0, 0.5, 0.75, 0.25];
/** Helligkeit 0…1 → Stufe 0…4, Übergänge im 2×2-Raster gerastert (Pixel-Look statt Verlauf) */
function level(l: number, x: number, y: number) {
  const d = BAYER[(x & 1) + (y & 1) * 2] - 0.375;
  return Math.max(0, Math.min(4, Math.floor(l * 5 + d * 0.45)));
}

const hash = (n: number) => {
  let t = (n * 2654435761) >>> 0;
  t ^= t >>> 13;
  t = Math.imul(t, 0x5bd1e995) >>> 0;
  return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
};

// ------------------------------------------------------------------ Licht

function wallLight(x: number, y: number) {
  let l = 0.16;
  // Spotlight-Oval hinter der Bühnenmitte
  const d = Math.hypot((x - 240) / 104, (y - 124) / 84);
  if (d < 1) l += 0.66 * Math.min(1, (1 - d) * 1.8);
  // Dunst im Lichtkegel von oben
  if (Math.abs(x - 240) < 10 + y * 0.3) l += 0.07;
  // Bar-Regal rechts (Lichtleiste unter den Böden)
  const b = Math.hypot((x - 462) / 52, (y - 128) / 42);
  if (b < 1) l += 0.36 * (1 - b);
  // Wandlampe über dem Plakat links
  const s = Math.hypot((x - 30) / 36, (y - 92) / 44);
  if (s < 1) l += 0.34 * (1 - s);
  l *= 1 - 0.38 * ((x - 240) / 240) ** 2;
  if (y < 24) l *= 0.72 + y / 86;
  return Math.max(0, Math.min(0.999, l));
}

function stageLight(x: number, y: number) {
  let l = 0.2;
  const d = Math.hypot((x - 240) / 150, (y - 196) / 40);
  if (d < 1) l += 0.48 * Math.min(1, (1 - d) * 1.6);
  const b = Math.hypot((x - 470) / 60, (y - 205) / 44);
  if (b < 1) l += 0.22 * (1 - b);
  l *= 1 - 0.36 * ((x - 240) / 240) ** 2;
  return Math.max(0, Math.min(0.999, l));
}

// ------------------------------------------------------------------ Hintergrund

/** Kompletter Club als ein Bild (ohne Neon-Licht, Spotlight, Kerzenflammen und Publikum – die bewegt die Szene) */
export function paintClub(p: Pix) {
  paintWall(p);
  paintStage(p);
  paintTruss(p);
  paintLeftWall(p);
  paintShelf(p);
  neonSign(p, 'off', NEON.x, NEON.y);
  applausBox(p, false, APPLAUS.x, APPLAUS.y);
  p.draw(speaker(), 3, 194);
  p.draw(micStand(), 230, 150);
  p.draw(stool(), 259, 172);
  for (const x of TABLES) p.draw(table(), x - 15, CANDLE_Y - 6);
  p.draw(bar(), 438, 180);
}

function paintWall(p: Pix) {
  const cols = new Map<number, string>();
  for (let y = 0; y < WALL_B; y++) {
    const row = Math.floor(y / 5);
    const yy = y % 5;
    const off = row % 2 ? 6 : 0;
    for (let x = 0; x < p.w; x++) {
      const bx = Math.floor((x + off) / 12);
      const xx = (x + off) % 12;
      let c: string;
      if (yy === 4 || xx === 11) c = CLUB.mortar;
      else {
        const id = row * 64 + bx;
        let base = cols.get(id);
        if (!base) {
          const h = hash(id + 7);
          base = CLUB.bricks[Math.floor(h * CLUB.bricks.length)];
          const h2 = hash(id * 3 + 1);
          if (h2 < 0.07) base = shade(base, 0.78); // verrußt
          else if (h2 > 0.95) base = shade(base, 1.12); // neuer Stein
          cols.set(id, base);
        }
        c = base;
        if (yy === 0) c = shade(c, 1.1);
        else if (yy === 3) c = shade(c, 0.88);
        if (xx === 0 && yy < 3) c = shade(c, 1.05);
        // abgeplatzte Ecken
        if (xx === 10 && yy === 3 && hash(row * 64 + bx + 99) < 0.3) c = CLUB.mortar;
      }
      // Neon-Schimmer um das Schild (rötlich)
      const nd = Math.hypot((x - 240) / 46, (y - 100) / 22);
      let lv = level(wallLight(x, y), x, y);
      if (nd < 1 && lv < 4 && (x + y) % 2 === 0 && nd > 0.55) lv++;
      p.px(x, y, nd < 1 ? mix(lit(c, lv), '#ff4040', 0.12 * (1 - nd)) : lit(c, lv));
    }
  }
}

function paintStage(p: Pix) {
  // Sockelleiste zwischen Wand und Bühne
  p.rect(0, WALL_B, p.w, STAGE_T - WALL_B, '#140c0a');
  p.hline(0, WALL_B, p.w, '#3a2620');
  // Dielen (schwarz gestrichen, abgetreten) – laufen nach hinten zusammen, damit der Boden nicht wie die Wand aussieht
  for (let y = STAGE_T; y < NOSE_T; y++) {
    const s = 13 + ((y - STAGE_T) / (NOSE_T - STAGE_T)) * 7;
    for (let x = 0; x < p.w; x++) {
      const k = Math.floor((x - 240) / s);
      const seam = Math.floor((x + 1 - 240) / s) !== k;
      let c = CLUB.plank[(k + 100) % 2];
      const hk = hash(k * 7 + 300);
      if (hk < 0.3) c = shade(c, 0.9);
      else if (hk > 0.8) c = shade(c, 1.08);
      const joint = STAGE_T + 6 + Math.floor(hash(k * 13 + 5) * 62);
      if (seam || y === joint) c = CLUB.plankSeam;
      else if (y === joint + 1) c = shade(c, 1.15);
      else if (hash(x * 17 + y * 7) < 0.04) c = shade(c, 1.28); // Kratzer
      p.px(x, y, lit(c, level(stageLight(x, y), x, y)));
    }
  }
  // Klebeband-Markierung vor dem Mikro
  p.rect(236, 216, 9, 1, '#9a8432').rect(240, 217, 1, 2, '#7a6828');
  // Bühnenkante + Front
  p.rect(0, NOSE_T, p.w, FRONT_T - NOSE_T, '#3a281d');
  p.hline(0, NOSE_T, p.w, CLUB.nosing);
  p.hline(0, NOSE_T + 1, p.w, '#4c3526');
  p.hline(0, FRONT_T - 1, p.w, '#20150f');
  for (let x = 0; x < p.w; x++) {
    const l = stageLight(x, 200);
    if (l > 0.45 && x % 2 === 0) p.px(x, NOSE_T, '#9a6e4a');
  }
  p.rect(0, FRONT_T, p.w, FLOOR_T - FRONT_T, CLUB.stageFront);
  for (let x = 6; x < p.w; x += 24) p.vline(x, FRONT_T, FLOOR_T - FRONT_T, '#140c09').vline(x + 1, FRONT_T, FLOOR_T - FRONT_T, '#2c1d14');
  p.hline(0, FRONT_T, p.w, '#0a0605');
  p.hline(0, FLOOR_T - 1, p.w, '#110a08');
  // Zuschauerraum im Halbdunkel: vorn noch etwas Bühnenschein, nach unten dunkler
  const floor = ['#24170f', '#1e130d', '#180f0b', '#130c09'];
  for (let y = FLOOR_T; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const t = ((y - FLOOR_T) / (p.h - FLOOR_T)) * floor.length;
      const k = Math.min(floor.length - 1, Math.max(0, Math.floor(t + BAYER[(x & 1) + (y & 1) * 2] - 0.375)));
      p.px(x, y, floor[k]);
    }
  }
  p.speckle(0, FLOOR_T + 2, p.w, p.h - FLOOR_T - 2, '#2a1b13', 120, rng(5));
}

/** Traverse oben mit kleinen Scheinwerfern */
function paintTruss(p: Pix) {
  const dark = '#151110';
  const hi = '#4a403a';
  p.rect(0, 0, p.w, 2, dark).hline(0, 0, p.w, hi);
  p.rect(0, 5, p.w, 2, dark).hline(0, 5, p.w, hi);
  for (let x = 0; x < p.w; x += 8) {
    for (let k = 0; k < 4; k++) p.px(x + k, 2 + k, '#2a2422').px(x + 7 - k, 2 + k, '#2a2422');
  }
  for (const x of [60, 150, 330, 420]) {
    p.rect(x - 1, 7, 3, 2, '#2a2422');
    p.rect(x - 4, 9, 9, 6, CLUB.black).hline(x - 4, 9, 9, CLUB.blackLight).vline(x - 4, 9, 6, CLUB.blackLight);
    p.rect(x - 3, 14, 7, 1, '#ffd890').px(x, 14, '#fff4d0');
    p.rect(x - 5, 10, 1, 4, '#0c0908').rect(x + 5, 10, 1, 4, '#0c0908');
  }
}

/** Links: Rohr, Wandlampe und ein Plakat */
function paintLeftWall(p: Pix) {
  // Rohr
  p.rect(4, 0, 3, WALL_B, '#2c2523').vline(4, 0, WALL_B, '#5a4f49').vline(6, 0, WALL_B, '#1a1514');
  for (let y = 22; y < WALL_B; y += 38) p.rect(3, y, 5, 2, '#1a1514').hline(3, y, 5, '#4a403a');
  // Wandlampe (Käfig)
  p.rect(26, 72, 6, 2, '#1a1514');
  p.rect(27, 74, 4, 5, '#ffd890').px(28, 75, '#fff4d0').px(29, 75, '#fff4d0');
  p.vline(27, 74, 5, '#3a302c').vline(30, 74, 5, '#3a302c').hline(27, 79, 4, '#3a302c');
  // Plakat (Comedy-Abend: großes Mikro, Sterne, Schriftzeilen)
  const x0 = 13;
  const y0 = 90;
  const w = 34;
  const h = 46;
  p.rect(x0 - 1, y0 - 1, w + 2, h + 2, CLUB.outline);
  p.rect(x0, y0, w, h, '#d9c49a');
  // Lampenschein lässt nach unten nach
  for (let y = y0 + h - 12; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if ((x + y) % 2 === 0) p.px(x, y, '#b09c76');
  p.rect(x0, y0, w, 9, '#b8342c').hline(x0, y0 + 9, w, '#7a1f1c');
  for (let i = 0; i < 5; i++) p.rect(x0 + 4 + i * 6, y0 + 3, 4, 3, '#ffd25e');
  // Mikro-Silhouette
  p.disc(x0 + 17, y0 + 17, 4, '#2a1d18');
  p.rect(x0 + 16, y0 + 21, 3, 9, '#2a1d18');
  p.rect(x0 + 12, y0 + 31, 11, 2, '#2a1d18');
  for (const [sx, sy] of [
    [x0 + 6, y0 + 15],
    [x0 + 27, y0 + 20],
    [x0 + 7, y0 + 27],
  ]) p.px(sx, sy, '#b8342c').px(sx - 1, sy, '#b8342c').px(sx + 1, sy, '#b8342c').px(sx, sy - 1, '#b8342c').px(sx, sy + 1, '#b8342c');
  for (let i = 0; i < 3; i++) p.rect(x0 + 5, y0 + 36 + i * 3, w - 10 - (i % 2) * 6, 1, '#6a5540');
  // Klebestreifen + Eselsohr
  p.rect(x0 - 2, y0 - 2, 5, 2, '#e8dcc0').rect(x0 + w - 3, y0 - 2, 5, 2, '#e8dcc0');
  p.px(x0 + w - 1, y0 + h - 1, '#8a7656').px(x0 + w - 2, y0 + h - 1, '#8a7656').px(x0 + w - 1, y0 + h - 2, '#8a7656');
}

/** Rechts: Regal hinter der Bar mit Flaschen und Lichtleiste */
function paintShelf(p: Pix) {
  const x0 = 430;
  const r = rng(41);
  const colors = ['#3f6e3a', '#a5602a', '#c8d8d0', '#8e2b2b', '#3a5a8e', '#d9a441', '#5a3a6e'];
  for (const sy of [118, 144]) {
    // Flaschen
    let x = x0 + 3;
    while (x < p.w - 2) {
      const bw = 4 + Math.floor(r() * 2);
      const bh = 9 + Math.floor(r() * 6);
      const c = colors[Math.floor(r() * colors.length)];
      const top = sy - bh;
      p.rect(x, top + 4, bw, bh - 4, c);
      p.rect(x + Math.floor(bw / 2) - 1, top, 2, 4, shade(c, 0.8));
      p.vline(x, top + 5, bh - 6, shade(c, 1.35));
      p.vline(x + bw - 1, top + 4, bh - 4, shade(c, 0.6));
      p.rect(x + 1, top + 7, bw - 2, 3, '#e8dcc0');
      x += bw + 1 + Math.floor(r() * 2);
    }
    // Brett + Lichtleiste
    p.rect(x0, sy, p.w - x0, 3, CLUB.wood).hline(x0, sy, p.w - x0, CLUB.woodLight);
    p.hline(x0, sy + 3, p.w - x0, '#ffcf7a');
    p.hline(x0, sy + 4, p.w - x0, '#a86a3a');
  }
  p.vline(x0 - 1, 100, 50, CLUB.woodDark);
}

// ------------------------------------------------------------------ Neon

const GLYPHS: Record<string, string[]> = {
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
};

/** Pixel einer Zeile in der 5×7-Schrift (Abstand 1, Leerzeichen 3) */
function glyphPixels(text: string): { pts: [number, number][]; w: number } {
  const pts: [number, number][] = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') {
      x += 3;
      continue;
    }
    const g = GLYPHS[ch];
    g.forEach((row, j) => [...row].forEach((c, i) => c === '#' && pts.push([x + i, j])));
    x += g[0].length + 1;
  }
  return { pts, w: x - 1 };
}

/** Pixel des Rahmens (abgerundetes Rechteck aus einer Röhre) */
function framePixels(x: number, y: number, w: number, h: number) {
  const pts: [number, number][] = [];
  for (let i = 1; i < w - 1; i++) pts.push([x + i, y], [x + i, y + h - 1]);
  for (let j = 1; j < h - 1; j++) pts.push([x, y + j], [x + w - 1, y + j]);
  return pts;
}

/** Röhren zeichnen: heller Kern, gesättigter Schein drumherum (halbtransparent, damit die Buchstaben lesbar bleiben) */
function tubes(p: Pix, pts: [number, number][], core: string, halo: string | null, ox: number, oy: number) {
  if (halo) {
    const set = new Set(pts.map(([x, y]) => `${x},${y}`));
    p.g.fillStyle = halo;
    const done = new Set<string>();
    for (const [x, y] of pts) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const k = `${x + dx},${y + dy}`;
        if (set.has(k) || done.has(k)) continue;
        done.add(k);
        p.g.fillRect(ox + x + dx, oy + y + dy, 1, 1);
      }
    }
  }
  for (const [x, y] of pts) p.px(ox + x, oy + y, core);
}

const SIGN_TEXT = 'OPEN MIC';

/**
 * Neon-Schild „OPEN MIC“ (56 × 21): roter Röhrenrahmen, gelbe Schrift. `off` = tote Röhren für den Hintergrund
 * (darauf liegt das leuchtende Sprite), `frame` = Rahmen + „OPEN“, `mic` = nur „MIC“ (flackert gern mal einzeln).
 */
export function neonSign(p: Pix | null, part: 'off' | 'frame' | 'mic', ox = 0, oy = 0): Pix {
  const out = p ?? new Pix(NEON.w, NEON.h);
  const { pts, w } = glyphPixels(SIGN_TEXT);
  const tx = Math.floor((NEON.w - w) / 2);
  const ty = 7;
  const frame = framePixels(tx - 4, ty - 4, w + 8, 15);
  const open = glyphPixels('OPEN').w;
  const isMic = ([x]: [number, number]) => x > open;
  if (part === 'off') {
    // Halterungen + Kabel nach oben
    for (const hx of [tx + 2, tx + w - 3]) out.rect(ox + hx, oy + ty - 6, 1, 2, '#0c0807').px(ox + hx, oy + ty - 7, '#0c0807');
    out.vline(ox + Math.floor(NEON.w / 2), 0, oy + ty - 4, '#0f0a09');
    tubes(out, frame, CLUB.tubeOff, null, ox, oy);
    tubes(out, pts, CLUB.tubeOffYel, null, tx + ox, ty + oy);
    return out;
  }
  if (part === 'frame') {
    tubes(out, frame, CLUB.neonRedCore, 'rgba(255,61,61,0.75)', ox, oy);
    tubes(out, pts.filter((q) => !isMic(q)), CLUB.neonYelCore, 'rgba(255,178,56,0.7)', tx + ox, ty + oy);
  } else {
    tubes(out, pts.filter(isMic), CLUB.neonYelCore, 'rgba(255,178,56,0.7)', tx + ox, ty + oy);
  }
  return out;
}

/** Weiches, gerastertes Licht (für ADD-Mischung): Ellipse mit Stufen nach außen */
export function glowPix(w: number, h: number, color: string, steps = [0.1, 0.2, 0.34, 0.5]): Pix {
  const p = new Pix(w, h);
  const n = parseInt(color.slice(1), 16);
  const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h / 2) / (h / 2));
      if (d >= 1) continue;
      const k = Math.min(steps.length - 1, Math.floor((1 - d) * steps.length + BAYER[(x & 1) + (y & 1) * 2] * 0.8 - 0.3));
      if (k < 0) continue;
      p.g.fillStyle = `rgba(${rgb},${steps[k]})`;
      p.g.fillRect(x, y, 1, 1);
    }
  }
  return p;
}

/** Leuchtkasten „APPLAUS“ (aus = dunkelrote Buchstaben im schwarzen Kasten, an = leuchtend rot) */
export function applausBox(p: Pix | null, on: boolean, ox = 0, oy = 0): Pix {
  const out = p ?? new Pix(APPLAUS.w, APPLAUS.h);
  const { pts, w } = glyphPixels('APPLAUS');
  const tx = Math.floor((APPLAUS.w - w) / 2);
  if (!on) {
    out.rect(ox, oy, APPLAUS.w, APPLAUS.h, CLUB.outline);
    out.rect(ox + 1, oy + 1, APPLAUS.w - 2, APPLAUS.h - 2, '#2a201c');
    out.rect(ox + 2, oy + 2, APPLAUS.w - 4, APPLAUS.h - 4, '#1a0f0e');
    out.hline(ox + 1, oy + 1, APPLAUS.w - 2, '#4a3e38');
    for (const [x, y] of pts) out.px(ox + tx + x, oy + 4 + y, '#4a1a18');
    return out;
  }
  out.rect(ox + 2, oy + 2, APPLAUS.w - 4, APPLAUS.h - 4, '#7a1410');
  for (let y = 2; y < APPLAUS.h - 2; y++) for (let x = 2; x < APPLAUS.w - 2; x++) if ((x + y) % 2 === 0) out.px(ox + x, oy + y, '#951a14');
  for (const [x, y] of pts) out.px(ox + tx + x, oy + 4 + y, '#fff0e0');
  return out;
}

// ------------------------------------------------------------------ Spotlight

/**
 * Lichtkegel + Lichtfleck (180 × 222) für ADD-Mischung: oben schmal, unten der Fleck auf den Dielen bei y ≈ 200.
 * Ursprung oben mittig – die Szene schiebt ihn auf den Sieger.
 */
export function beamPix(): Pix {
  const w = 180;
  const h = 222;
  const p = new Pix(w, h);
  const cx = w / 2;
  const fill = (x: number, y: number, a: number) => {
    p.g.fillStyle = `rgba(255,214,150,${a})`;
    p.g.fillRect(x, y, 1, 1);
  };
  for (let y = 0; y < h; y++) {
    const hw = 10 + y * 0.29;
    for (let x = 0; x < w; x++) {
      const dith = BAYER[(x & 1) + (y & 1) * 2] - 0.375;
      const pd = Math.hypot((x + 0.5 - cx) / 72, (y + 0.5 - 200) / 13);
      const pin = Math.hypot((x + 0.5 - cx) / 46, (y + 0.5 - 200) / 8);
      const k = Math.abs(x + 0.5 - cx) / hw;
      let a = 0;
      if (y < 200 && k < 1 + dith * 0.08) a = k < 0.55 + dith * 0.08 ? 0.13 : 0.08;
      if (pd < 1 + dith * 0.1) a = Math.max(a, pin < 1 + dith * 0.12 ? 0.27 : 0.17);
      if (a) fill(x, y, a);
    }
  }
  return p;
}

// ------------------------------------------------------------------ Requisiten

function micStand(): Pix {
  const p = new Pix(22, 64);
  // Fuß
  p.ellipse(10, 61, 7, 2, '#2a2422');
  p.hline(5, 60, 10, '#5a504a');
  // Kabel auf dem Boden
  p.hline(15, 62, 5, '#0f0c0b').px(20, 61, '#0f0c0b').px(21, 60, '#0f0c0b');
  // Stange
  p.rect(9, 14, 2, 47, CLUB.steelDark);
  p.vline(9, 14, 47, CLUB.steelLight);
  p.rect(8, 34, 4, 3, '#2a2422').hline(8, 34, 4, '#5a504a');
  // Kabel an der Stange
  for (let y = 16; y < 60; y += 6) p.px(11, y, '#0f0c0b').px(12, y + 1, '#0f0c0b').px(12, y + 2, '#0f0c0b').px(11, y + 3, '#0f0c0b');
  // Mikro in der Klemme
  p.map(7, 0, [
    '.sss..',
    'shShs.',
    'sSsSs.',
    'shsss.',
    '.kkk..',
    '.bBb..',
    '..Bb..',
    '..Bb..',
    '..bb..',
    '.cccc.',
    '..cc..',
    '..cc..',
    '..cc..',
    '..cc..',
  ], { s: '#8f8a84', S: '#5d5852', h: '#e2dcd4', k: '#c9c2ba', b: '#1e1a18', B: '#4a423e', c: '#2a2422' });
  p.outline(CLUB.outline);
  return p;
}

function stool(): Pix {
  const p = new Pix(24, 42);
  // Wasserglas auf dem Sitz
  p.rect(15, 0, 5, 8, '#9fc9d8');
  p.rect(15, 3, 5, 5, '#6fa9c0');
  p.hline(15, 0, 5, '#e8f6fb');
  p.vline(16, 1, 6, '#e8f6fb');
  p.px(18, 4, '#bfe3ef');
  // Sitz
  p.ellipse(12, 11, 10, 3, CLUB.leather);
  p.ellipse(11, 10, 7, 1.6, CLUB.leatherLight);
  p.rect(2, 11, 21, 3, CLUB.leatherDark);
  p.hline(3, 14, 19, '#3e1012');
  // Beine (gespreizt) + Fußring
  const leg = (x0: number, x1: number, c: string) => {
    for (let y = 15; y < 42; y++) {
      const x = Math.round(x0 + ((x1 - x0) * (y - 15)) / 26);
      p.px(x, y, c);
    }
  };
  leg(9, 8, CLUB.steelDark);
  leg(15, 16, CLUB.steelDark);
  leg(5, 2, CLUB.steel);
  leg(19, 22, CLUB.steel);
  p.hline(4, 30, 17, CLUB.steelLight).hline(4, 31, 17, CLUB.steelDark);
  p.outline(CLUB.outline);
  return p;
}

/** Box links auf der Bühne */
function speaker(): Pix {
  const p = new Pix(26, 40);
  p.rect(0, 0, 26, 40, CLUB.black);
  p.hline(0, 0, 26, CLUB.blackLight).vline(0, 0, 40, CLUB.blackLight);
  p.vline(25, 0, 40, '#0c0908').hline(0, 39, 26, '#0c0908');
  for (const [x, y] of [[0, 0], [23, 0], [0, 37], [23, 37]]) p.rect(x, y, 3, 3, CLUB.steel).px(x + 1, y + 1, CLUB.steelLight);
  // Hochtöner-Horn
  p.rect(6, 5, 14, 7, '#0c0908').rect(8, 7, 10, 3, '#241e1c').hline(6, 5, 14, '#2e2725');
  // Tieftöner
  p.disc(13, 26, 9, '#0f0c0b');
  p.disc(13, 26, 7.5, '#2a2422');
  p.disc(13, 26, 5, '#1a1514');
  p.disc(13, 26, 2.5, '#3d3430');
  p.px(12, 25, '#5a504a');
  p.px(21, 3, '#ff4a32');
  p.outline(CLUB.outline);
  return p;
}

/** Kleiner runder Tisch mit Kerzenglas (Flamme + Schein macht die Szene) */
function table(): Pix {
  const p = new Pix(30, 24);
  p.rect(14, 8, 2, 16, '#1a100c');
  p.ellipse(15, 8, 13, 3.2, '#2a1a12');
  p.ellipse(15, 7.5, 12, 2.5, '#4a2e1e');
  p.ellipse(15, 7.5, 6, 1.5, '#6e4428');
  p.hline(3, 10, 24, '#140c09');
  // Kerzenglas
  p.rect(13, 2, 4, 5, '#9a2a22').vline(13, 3, 3, '#c94a3a').hline(13, 2, 4, '#e86a4a');
  p.px(15, 3, '#ffcf6a');
  p.outline(CLUB.outline);
  return p;
}

/** Bar rechts vorn: Theke, Zapfhahn, ein Glas Bier */
function bar(): Pix {
  const w = 42;
  const h = 90;
  const p = new Pix(w, h);
  const top = 32;
  // Zapfsäule
  p.rect(20, top - 14, 7, 14, CLUB.steel).vline(21, top - 14, 14, CLUB.steelLight).vline(26, top - 14, 14, CLUB.steelDark);
  p.rect(18, top - 15, 11, 2, CLUB.steelLight).hline(18, top - 14, 11, CLUB.steel);
  // Zapfhähne (Griffe)
  for (const [x, c] of [[19, '#6a2a1c'], [26, '#2a2422']] as [number, string][]) {
    p.rect(x, top - 28, 3, 12, c).vline(x, top - 28, 12, shade(c, 1.5));
    p.rect(x, top - 29, 3, 2, CLUB.brass);
    p.rect(x + 1, top - 16, 1, 3, CLUB.steelLight);
  }
  // Glas Bier
  p.rect(6, top - 10, 7, 10, '#d99a2b');
  p.rect(6, top - 12, 7, 3, '#fdf7ea').px(8, top - 13, '#fdf7ea').px(10, top - 13, '#fdf7ea');
  p.vline(7, top - 8, 7, '#ffd27a');
  p.vline(12, top - 9, 9, '#a5701f');
  // Thekenplatte
  p.rect(0, top, w, 4, CLUB.woodLight).hline(0, top, w, '#a8703f').hline(0, top + 3, w, CLUB.woodDark);
  // Front mit Kassetten
  p.rect(0, top + 4, w, h - top - 4, CLUB.wood);
  for (let x = 2; x < w; x += 13) {
    p.rect(x, top + 8, 10, 40, CLUB.woodDark);
    p.rect(x + 1, top + 9, 8, 38, '#3e2216');
    p.vline(x + 1, top + 9, 38, '#55311f');
  }
  // Messing-Fußstange
  p.rect(0, top + 50, w, 2, CLUB.brass).hline(0, top + 50, w, CLUB.brassLight).hline(0, top + 52, w, CLUB.brassDark);
  for (const x of [6, 30]) p.rect(x, top + 47, 2, 4, CLUB.brassDark);
  p.outline(CLUB.outline);
  return p;
}

// ------------------------------------------------------------------ Publikum + Kerzen

/** Gast von hinten als Silhouette mit Randlicht von der Bühne (30 × 32) */
export function guestPix(v: number): Pix {
  const p = new Pix(30, 32);
  const c = CLUB.guest;
  const sw = 11 + (v % 3);
  // Schultern + Rücken, Hals, Kopf
  p.ellipse(15, 34, sw, 15, c);
  p.rect(13, 12, 5, 9, c);
  p.ellipse(15, 9, 4.5, 5.5, c);
  switch (v % 6) {
    case 1: // Zopf
      p.ellipse(15.5, 15, 1.8, 4, c);
      p.ellipse(15, 7, 5, 4.5, c);
      break;
    case 2: // Dutt
      p.disc(15, 2.5, 2.6, c);
      break;
    case 3: // Mütze
      p.ellipse(15, 6, 5.5, 3.5, c);
      p.rect(8, 7, 14, 2, c);
      break;
    case 4: // Locken
      p.ellipse(15, 8, 6.5, 6.5, c);
      p.disc(10, 6, 2, c).disc(20, 6, 2, c);
      break;
    case 5: // Arm hoch mit Glas
      p.rect(23, 8, 3, 14, c);
      p.rect(22, 6, 5, 3, c);
      p.rect(22, 1, 5, 6, '#c98a3a').hline(22, 1, 5, '#f2e2c0').vline(22, 2, 5, '#e0a84a');
      break;
  }
  // Randlicht: obere Kanten und Kopfseiten im Bühnenschein (beim Arm auch außen)
  const img = p.g.getImageData(0, 0, p.w, p.h);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= p.w || y >= p.h ? 0 : img.data[(y * p.w + x) * 4 + 3]);
  const isGuest = (x: number, y: number) => {
    const i = (y * p.w + x) * 4;
    return img.data[i + 3] > 0 && img.data[i] < 20;
  };
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      if (!isGuest(x, y)) continue;
      if (!a(x, y - 1)) p.px(x, y, CLUB.guestRim);
      else if ((!a(x - 1, y) || !a(x + 1, y)) && (y < 15 || (v % 6 === 5 && x > 21))) p.px(x, y, shade(CLUB.guestRim, 0.62));
    }
  }
  return p;
}

export function flamePix(): Pix {
  const p = new Pix(3, 6);
  p.map(0, 0, ['.y.', '.y.', 'yYy', 'yWy', 'oYo', '.o.'], { y: '#ffcf6a', Y: '#ffe9a8', W: '#fffbe8', o: '#ff8a2a' });
  return p;
}
