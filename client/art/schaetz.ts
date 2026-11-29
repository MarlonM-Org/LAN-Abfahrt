import { Pix } from './pix';

/**
 * Pixel-Art für Schätzkönig: TV-Quizshow-Studio im Stil der 80er.
 * Lila/Gold – Strahlenwand hinter der Fragetafel, Säulen mit Glühbirnen, glänzender Bühnenboden
 * mit runder Drehbühne, Studiokameras, Moderationspult, APPLAUS-Leuchtschild und Publikum im Halbdunkel.
 */

export const STUDIO = {
  /** Unterkante der Rückwand = Bühnenhinterkante */
  WALL: 150,
  /** Mittelpunkt des Strahlenkranzes (hinter der Fragetafel) */
  RAY_X: 240,
  RAY_Y: 34,
  /** Fluchtpunkt der Bodenstreifen */
  VP_Y: 40,
  /** Drehbühne (Mitte, Radien) */
  STAGE_X: 240,
  STAGE_Y: 214,
  STAGE_RX: 176,
  STAGE_RY: 28,
  /** Säulenbreite links/rechts */
  PILLAR: 14,
};

export const SZ = {
  outline: '#120624',
  purple: '#5b2b8f',
  purpleLight: '#8457c0',
  purpleDark: '#3a1a5e',
  night: '#1a0b2e',
  gold: '#ffd25e',
  goldDark: '#b07a1c',
  goldDeep: '#7a4f10',
  cream: '#fff3dc',
  creamLight: '#fffaf0',
  creamDark: '#efd9b4',
  bulbOn: '#fff6c0',
};

/** 4 × 4-Bayer-Matrix für pixelige Farbverläufe */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)];
const hexRgb = (s: string): [number, number, number] => {
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Strahlen (hell/dunkel) von innen nach außen */
const RAY_A = ['#6c349c', '#582a82', '#452068', '#32174e'].map(hexRgb);
const RAY_B = ['#51257a', '#422064', '#33184f', '#24103a'].map(hexRgb);
/** Bodenstreifen (dunkel → hell) */
const FLOOR_A = ['#100719', '#170a28', '#1f0f35', '#281443', '#321a52'].map(hexRgb);
const FLOOR_B = ['#0c0515', '#130822', '#1a0c2e', '#21103a', '#2a1546'].map(hexRgb);

/** Komplettes Studio (Rückwand, Säulen, Boden, Drehbühne) in ein Bild */
export function paintStudio(p: Pix, W: number, H: number) {
  const S = STUDIO;
  const img = p.g.createImageData(W, H);
  const put = (x: number, y: number, c: [number, number, number]) => {
    const i = (y * W + x) * 4;
    img.data[i] = c[0];
    img.data[i + 1] = c[1];
    img.data[i + 2] = c[2];
    img.data[i + 3] = 255;
  };
  const RAYS = 36;
  const wallAt = (x: number, y: number) => {
    const a = Math.atan2(y - S.RAY_Y, x - S.RAY_X);
    const k = Math.floor(((a + Math.PI) / (Math.PI * 2)) * RAYS);
    const d = Math.hypot(x - S.RAY_X, (y - S.RAY_Y) * 1.7);
    const band = Math.max(0, Math.min(3, Math.floor(d / 70 + (bayer(x, y) - 0.5) * 0.7)));
    return (k % 2 ? RAY_B : RAY_A)[band];
  };
  // Rückwand: Strahlenkranz, außen und unten dunkler
  for (let y = 0; y < S.WALL; y++) for (let x = 0; x < W; x++) put(x, y, wallAt(x, y));
  // Boden: Streifen zum Fluchtpunkt, hinten heller, zu den Ecken ins Halbdunkel; vorne Spiegelung der Wand
  for (let y = S.WALL; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x - S.RAY_X) / (y - S.VP_Y);
      const stripe = Math.floor(u * 9 + 100) % 2;
      const depth = 1 - (y - S.WALL) / (H - S.WALL);
      const side = Math.abs(x - S.RAY_X) / S.RAY_X;
      const f = (0.35 + 0.65 * depth) * (1 - 0.45 * side * side);
      const lvl = Math.max(0, Math.min(4, Math.floor(f * 5 + (bayer(x, y) - 0.5) * 0.9)));
      let c = (stripe ? FLOOR_B : FLOOR_A)[lvl];
      // Glanz: gespiegelte Wand, nach unten schwächer
      const ry = y - S.WALL;
      if (ry < 26) {
        const m = wallAt(x, Math.max(0, S.WALL - 1 - ry * 2));
        const k = 0.42 * (1 - ry / 26);
        c = [c[0] + (m[0] - c[0]) * k, c[1] + (m[1] - c[1]) * k, c[2] + (m[2] - c[2]) * k].map(Math.round) as [number, number, number];
      }
      put(x, y, c);
    }
  }
  p.g.putImageData(img, 0, 0);

  // Deckenbalken
  p.rect(0, 0, W, 6, SZ.night);
  p.hline(0, 6, W, SZ.goldDark);
  p.hline(0, 7, W, SZ.goldDeep);
  // Bühnenkante hinten: Goldleiste
  p.hline(0, S.WALL - 2, W, '#140826');
  p.hline(0, S.WALL - 1, W, SZ.goldDark);
  p.hline(0, S.WALL, W, SZ.gold);
  p.hline(0, S.WALL + 1, W, SZ.goldDeep);

  // Säulen mit Fassungen für die Lauflicht-Birnen
  for (const x0 of [0, W - S.PILLAR]) {
    p.rect(x0, 0, S.PILLAR, S.WALL - 1, SZ.night);
    p.vline(x0 + 1, 0, S.WALL - 1, '#2e1650');
    p.vline(x0 === 0 ? S.PILLAR - 1 : x0, 0, S.WALL - 1, SZ.goldDark);
    p.vline(x0 === 0 ? S.PILLAR - 2 : x0 + 1, 0, S.WALL - 1, SZ.goldDeep);
    for (let y = 12; y < S.WALL - 4; y += 12) p.rect(x0 + 5, y - 1, 5, 5, '#0b0416');
    // Sockel
    p.rect(x0, S.WALL - 12, S.PILLAR, 10, '#2a1246');
    p.hline(x0, S.WALL - 12, S.PILLAR, SZ.goldDark);
  }

  paintTurntable(p);
}

/** Runde Drehbühne mit Goldkante und Birnen an der Vorderkante */
function paintTurntable(p: Pix) {
  const { STAGE_X: x, STAGE_Y: y, STAGE_RX: rx, STAGE_RY: ry } = STUDIO;
  // Schatten + Seitenwand
  p.ellipse(x, y + 9, rx + 3, ry + 2, 'rgba(6,2,12,0.55)');
  p.ellipse(x, y + 6, rx, ry, '#1a0b2e');
  p.ellipse(x, y + 5, rx, ry, '#24103c');
  // Goldkante + Oberfläche
  p.ellipse(x, y + 1, rx, ry, SZ.goldDark);
  p.ellipse(x, y, rx, ry, SZ.gold);
  p.ellipse(x, y, rx - 2, ry - 1, '#341858');
  // Ringe
  p.ellipse(x, y, rx * 0.72, ry * 0.72, '#4a2378');
  p.ellipse(x, y, rx * 0.72 - 2, ry * 0.72 - 1, '#3b1b62');
  p.ellipse(x, y, rx * 0.42, ry * 0.42, '#55288a');
  p.ellipse(x, y, rx * 0.42 - 2, ry * 0.42 - 1, '#46207a');
  // Lichtfleck vom Scheinwerfer
  p.ellipse(x, y - 1, rx * 0.3, ry * 0.3, '#5d2d94');
  // Birnen in der Seitenwand (vorne)
  for (let t = 0.12; t < Math.PI - 0.1; t += 0.085) {
    const bx = x + Math.cos(t) * (rx - 2);
    const by = y + 4 + Math.sin(t) * ry;
    p.px(bx, by, SZ.bulbOn);
    p.px(bx, by - 1, '#ffd25e');
  }
}

/** Panel im Show-Stil: Lila-Rahmen mit Goldkante (5 px wie der Holzrahmen), innen Karton bzw. dunkel */
export function showPanelPix(w: number, h: number, variant: 'paper' | 'dark' = 'paper'): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, SZ.outline);
  p.rect(1, 1, w - 2, h - 2, SZ.purple);
  p.hline(1, 1, w - 2, SZ.purpleLight).vline(1, 1, h - 2, SZ.purpleLight);
  p.hline(1, h - 2, w - 2, SZ.purpleDark).vline(w - 2, 1, h - 2, SZ.purpleDark);
  p.rect(3, 3, w - 6, h - 6, SZ.gold);
  p.rect(4, 4, w - 8, h - 8, SZ.goldDark);
  const inner = variant === 'paper' ? SZ.cream : '#2a1240';
  p.rect(5, 5, w - 10, h - 10, inner);
  if (variant === 'paper') {
    p.hline(5, 5, w - 10, SZ.creamLight);
    p.hline(5, h - 6, w - 10, SZ.creamDark);
  } else {
    p.hline(5, 5, w - 10, '#3a1a5e');
  }
  // Goldnieten in den Ecken
  for (const [x, y] of [
    [1, 1],
    [w - 3, 1],
    [1, h - 3],
    [w - 3, h - 3],
  ]) p.rect(x, y, 2, 2, SZ.gold).px(x, y, SZ.creamLight);
  return p;
}

/** Studiokamera auf Pedestal, Objektiv nach rechts (gespiegelt für rechts). Rotlicht macht die Szene. */
export function studioCamera(num: number): Pix {
  const p = new Pix(48, 76);
  const body = '#454a5e';
  const bodyLight = '#646a82';
  const bodyDark = '#2c3040';
  const metal = '#1d2030';
  // Fuß mit Rollen
  p.rect(4, 66, 38, 4, metal);
  p.hline(4, 66, 38, bodyDark);
  for (const x of [7, 23, 39]) p.disc(x, 71, 3, '#0c0d16').px(x, 70, '#3a3e52');
  // Säule mit Lenkring
  p.rect(19, 36, 8, 30, bodyDark);
  p.vline(20, 36, 30, body);
  p.rect(17, 46, 12, 3, metal);
  p.ellipse(23, 53, 16, 2.5, '#3a3e52');
  p.hline(10, 52, 27, '#565c74');
  // Schwenkkopf + Griffe
  p.rect(14, 31, 18, 5, metal);
  for (let i = 0; i < 12; i++) p.rect(13 - i, 32 + Math.floor(i * 0.55), 2, 2, bodyDark);
  p.rect(0, 37, 3, 3, '#0c0d16');
  // Gehäuse
  p.rect(7, 12, 30, 19, body);
  p.hline(7, 12, 30, bodyLight);
  p.vline(7, 12, 19, bodyLight);
  p.hline(7, 30, 30, bodyDark);
  p.rect(10, 16, 11, 9, bodyDark);
  p.rect(11, 17, 9, 7, '#24283a');
  // Kameranummer (Goldschild)
  p.rect(25, 15, 8, 10, SZ.gold);
  p.rect(26, 16, 6, 8, SZ.goldDark);
  digit(p, 27, 17, num, '#fff3dc');
  // Sucher oben hinten
  p.rect(5, 3, 15, 9, bodyDark);
  p.hline(5, 3, 15, body);
  p.rect(3, 4, 3, 7, metal);
  // Objektiv
  p.rect(37, 15, 7, 14, metal);
  p.hline(37, 15, 7, '#3a3e52');
  p.rect(43, 13, 4, 18, '#0c0d16');
  p.vline(45, 16, 4, '#8fb0e8');
  p.px(45, 21, '#4d6aa8');
  // Fassung fürs Rotlicht
  p.rect(30, 8, 6, 4, metal);
  p.outline(SZ.outline);
  return p;
}

/** Kleine Stativkamera hinten an der Bühnenkante (Objektiv nach rechts) */
export function tripodCamera(): Pix {
  const p = new Pix(28, 40);
  const body = '#454a5e';
  const dark = '#2c3040';
  const metal = '#1d2030';
  // Stativbeine
  for (let i = 0; i <= 16; i++) {
    p.px(13 - i * 0.6, 22 + i, metal);
    p.px(14 + i * 0.6, 22 + i, metal);
  }
  p.vline(13, 22, 16, dark);
  p.rect(10, 20, 8, 3, metal);
  // Griff
  for (let i = 0; i < 6; i++) p.px(6 - i, 19 + Math.floor(i / 2), dark);
  // Gehäuse + Sucher
  p.rect(5, 10, 15, 10, body);
  p.hline(5, 10, 15, '#646a82');
  p.hline(5, 19, 15, dark);
  p.rect(3, 5, 8, 5, dark);
  p.rect(8, 12, 9, 5, dark);
  p.hline(8, 16, 9, SZ.goldDark);
  // Objektiv
  p.rect(20, 12, 5, 7, metal);
  p.rect(25, 11, 2, 9, '#0c0d16');
  p.px(25, 13, '#8fb0e8').px(25, 14, '#8fb0e8');
  // Rotlicht
  p.rect(15, 8, 3, 2, '#e04a3f');
  p.outline(SZ.outline);
  return p;
}

/** Kleine Ziffer 3 × 5 */
function digit(p: Pix, x: number, y: number, n: number, c: string) {
  const D: Record<number, string[]> = {
    1: ['.#.', '##.', '.#.', '.#.', '###'],
    2: ['##.', '..#', '.#.', '#..', '###'],
  };
  p.map(x, y + 1, D[n] ?? D[1], { '#': c });
}

/** Moderationspult: Goldplatte, Lila-Front mit Krone, Schwanenhals-Mikro */
export function hostDesk(): Pix {
  const p = new Pix(40, 54);
  // Mikrofon (Schwanenhals)
  const neck: [number, number][] = [
    [10, 12], [10, 11], [9, 10], [9, 9], [8, 8], [8, 7], [7, 6], [7, 5], [7, 4],
  ];
  for (const [x, y] of neck) p.px(x, y, '#2c3040');
  p.rect(5, 0, 5, 4, '#8a8ea4');
  p.hline(5, 0, 5, '#c4c8d8');
  p.rect(4, 3, 7, 1, '#2c3040');
  // Platte (schräg)
  p.rect(1, 12, 38, 3, SZ.gold);
  p.hline(1, 12, 38, '#fff1b0');
  p.hline(1, 15, 38, SZ.goldDark);
  // Front: nach unten schmaler
  for (let y = 16; y < 46; y++) {
    const inset = Math.floor((y - 16) / 6);
    const x0 = 3 + inset;
    const w = 34 - inset * 2;
    p.hline(x0, y, w, SZ.purple);
    p.px(x0, y, SZ.purpleLight).px(x0 + 1, y, SZ.purpleLight);
    p.px(x0 + w - 1, y, SZ.purpleDark).px(x0 + w - 2, y, SZ.purpleDark);
  }
  // Birnenleiste unter der Platte
  for (let x = 5; x < 36; x += 4) p.px(x, 17, SZ.bulbOn);
  // Krone als Emblem
  p.map(13, 22, ['g...g...g', 'gg.ggg.gg', 'ggggggggg', 'gRgRgRgRg', 'ggggggggg'], { g: SZ.gold, R: '#e04a7a' });
  p.hline(13, 27, 9, SZ.goldDark);
  // Zierstreifen
  p.hline(8, 33, 24, SZ.gold);
  p.hline(8, 34, 24, SZ.goldDark);
  p.hline(9, 38, 22, SZ.purpleLight);
  // Sockel
  p.rect(6, 46, 28, 7, '#2a1246');
  p.hline(6, 46, 28, SZ.goldDark);
  p.hline(6, 52, 28, '#1a0b2e');
  p.outline(SZ.outline);
  return p;
}

/** Leuchtschild „APPLAUS“: Gehäuse mit Birnen; `lit` = eingeschaltet */
export function applausSign(lit: boolean): Pix {
  const G: Record<string, string[]> = {
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
    L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
    U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  };
  const word = 'APPLAUS';
  // 13 px hoch: sitzt oben auf der Fragetafel und verdeckt nur deren Rahmen
  const w = word.length * 6 - 1 + 10;
  const h = 13;
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, SZ.outline);
  p.rect(1, 1, w - 2, h - 2, lit ? '#6a1438' : '#22101e');
  p.rect(2, 2, w - 4, h - 4, lit ? '#2a0614' : '#12060e');
  // Birnen oben/unten
  for (let x = 3; x < w - 2; x += 4) {
    p.px(x, 1, lit ? SZ.bulbOn : '#4a2a20');
    p.px(x, h - 2, lit ? SZ.bulbOn : '#4a2a20');
  }
  const on = lit ? '#ff5a7e' : '#4a1a30';
  const core = lit ? '#ffd0dc' : '#5a2038';
  [...word].forEach((ch, i) => {
    const x = 5 + i * 6;
    p.map(x, 3, G[ch], { '#': on });
    // Oberkante der Buchstaben heller (Neon-Kern)
    G[ch].forEach((row, j) => [...row].forEach((c, k) => c === '#' && (j === 0 || G[ch][j - 1][k] !== '#') && p.px(x + k, 3 + j, core)));
  });
  return p;
}

/** Weicher Schein hinter dem Leuchtschild (additiv) */
export function signGlow(w: number, h: number): Pix {
  const p = new Pix(w, h);
  for (let i = 0; i < 4; i++) {
    const k = 1 - i * 0.22;
    p.ellipse(w / 2, h / 2, (w / 2) * k, (h / 2) * k, `rgba(255,70,120,${0.12 + i * 0.05})`);
  }
  return p;
}

/** Lichtkegel von oben (additiv, gestuft für den Pixel-Look) */
export function spotCone(w: number, h: number): Pix {
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++) {
    const half = 5 + (y / h) * (w / 2 - 5);
    const a = 0.18 + 0.5 * (y / h);
    const step = Math.round(a * 8) / 8;
    p.rect(w / 2 - half, y, half * 2, 1, `rgba(255,236,170,${step.toFixed(3)})`);
  }
  return p;
}

/**
 * Zuschauer-Silhouette (14 × 18) im Halbdunkel; `kind` 0–5 = Frisur, `cheer` = Arme hoch.
 * Oben ein lila Saum (Licht von der Bühne).
 */
export function audiencePix(kind: number, cheer: boolean): Pix {
  const p = new Pix(16, 20);
  const c = '#07030d';
  const hx = 8;
  const hy = 9;
  // Schultern
  p.ellipse(hx, 19, 7, 6, c);
  p.rect(1, 17, 14, 3, c);
  // Frisuren
  if (kind === 1) p.disc(hx, hy - 0.5, 5, c);
  if (kind === 2) p.disc(hx, hy - 5, 2, c);
  if (kind === 3) p.rect(hx - 4, hy - 4, 8, 3, c).rect(hx + 2, hy - 2, 4, 1, c);
  if (kind === 4) p.rect(hx - 4, hy - 2, 9, 8, c);
  if (kind === 5) p.ellipse(hx, hy - 1, 6, 4.5, c);
  p.disc(hx, hy, 3.6, c);
  if (cheer) {
    p.rect(1, 6, 2, 9, c).rect(13, 6, 2, 9, c);
    p.disc(2, 4.5, 1.6, c).disc(14, 4.5, 1.6, c);
  }
  // Lichtsaum von der Bühne: oberstes Pixel hell, darunter ein dunklerer Übergang
  const img = p.g.getImageData(0, 0, p.w, p.h);
  const filled = (x: number, y: number) => x >= 0 && x < p.w && y >= 0 && y < p.h && img.data[(y * p.w + x) * 4 + 3] > 0;
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      if (!filled(x, y)) continue;
      if (!filled(x, y - 1)) p.px(x, y, '#7656a8');
      else if (!filled(x, y - 2) || !filled(x - 1, y) || !filled(x + 1, y)) p.px(x, y, '#2e1a4c');
    }
  }
  return p;
}
