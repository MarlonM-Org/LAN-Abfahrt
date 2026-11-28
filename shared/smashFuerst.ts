import type { AvatarAnim, AvatarPose } from './avatar';

/**
 * Pixelfigur des Finsterfürsten (Smash-Arena): 20 × 32, also größer und breiter als die Spieler-Avatare (16 × 27).
 * Dunkle Plattenrüstung, geschlossener Helm mit zwei Hörnern und glühendem Sehschlitz, Umhang in der Spielerfarbe
 * (so unterscheiden sich mehrere Fürsten). Gleiche Posen und Spritesheet-Zeilen wie `shared/avatar.ts`, damit der
 * TV dieselben Animationen (`playAvatar`) benutzen kann. Reine Canvas-Zeichenfunktionen, kein DOM/Node.
 */
export const FU_W = 20;
export const FU_H = 32;

const OUTLINE = '#2d1b12';
const ARM = '#433a52';
const ARM_L = '#6a5e80';
const ARM_S = '#2b2536';
const METAL = '#9a90b0';
const CHAIN = '#2a2433';
const SLIT = '#140d1c';
const EYE = '#f2dcff';
const EYE_DIM = '#9a62d8';
const GLOW = '#b77cff';
const RUNE = '#a865f5';
const RUNE_L = '#e4c8ff';
const HORN = '#ece2c8';
const HORN_S = '#bfae8a';
const GOLD = '#e8b84a';
const GOLD_S = '#a8802a';
const BELT = '#4a2e22';
const BOOT = '#1e1a26';

/** Standard-Umhangfarbe (ohne Spielerfarbe, z. B. Vorschau) */
export const FUERST_CAPE = '#a8342a';

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)));
  return `#${((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
}

/** Pixel-Raster (null = transparent), Kontur automatisch wie bei den Avataren */
export function fuerstGrid(cape: string = FUERST_CAPE, pose: AvatarPose = {}): (string | null)[][] {
  const g: (string | null)[][] = Array.from({ length: FU_H }, () => Array<string | null>(FU_W).fill(null));
  const set = (x: number, y: number, c: string) => {
    if (x >= 1 && y >= 0 && x < FU_W - 1 && y < FU_H - 1) g[y][x] = c;
  };
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c);
  };
  const capeS = shade(cape, 0.68);
  const capeL = shade(cape, 1.15);
  const dy = Math.max(-1, Math.min(1, Math.round(pose.dy ?? 0)));
  const U = 1 + dy; // Oberkörper, Kopf und Umhang (Beine bleiben am Boden)
  const legs = pose.legs ?? 'stand';
  const arms = pose.arms ?? 'down';
  const face = pose.face ?? 'normal';

  // Umhang (hinter allem)
  // (unten nur an den Seiten, damit die Beine frei stehen)
  rect(5, U + 12, 10, 4, capeS);
  rect(4, U + 16, 12, 8, cape);
  rect(3, U + 22, 3, 5, cape);
  rect(14, U + 22, 3, 5, capeS);
  set(3, U + 27, cape);
  set(5, U + 27, cape);
  set(14, U + 27, capeS);
  set(16, U + 27, capeS);
  rect(14, U + 16, 2, 6, capeS);
  rect(4, U + 16, 1, 4, capeL);
  rect(3, U + 22, 1, 3, capeL);
  for (const y of [18, 21, 24]) set(5, U + y, capeS);

  // Beine: Beinschienen + Stiefel
  const leg = (x: number, lift: number, bootX: number) => {
    rect(x, 25 - lift, 3, 4, ARM);
    rect(x + 2, 25 - lift, 1, 4, ARM_S);
    set(x, 25 - lift, ARM_L);
    set(x + 1, 25 - lift, METAL);
    rect(bootX, 29 - lift, 4, 2, BOOT);
    set(x === 6 ? bootX : bootX + 3, 29 - lift, ARM);
  };
  if (legs === 'tuck') {
    rect(6, 25, 3, 2, ARM);
    rect(11, 25, 3, 2, ARM);
    rect(4, 27, 4, 2, BOOT);
    rect(12, 27, 4, 2, BOOT);
    set(4, 27, ARM);
    set(15, 27, ARM);
  } else {
    leg(6, legs === 'liftL' ? 1 : 0, 5);
    leg(11, legs === 'liftR' ? 1 : 0, 11);
  }
  if (dy < 0) {
    rect(6, 24, 3, 1, ARM_S);
    rect(11, 24, 3, 1, ARM_S);
  }

  // Beinschurz + Gürtel
  rect(6, U + 22, 8, 2, ARM);
  rect(6, U + 23, 3, 1, ARM_S);
  rect(11, U + 23, 3, 1, ARM_S);
  set(9, U + 23, capeS);
  set(10, U + 23, capeS);
  rect(6, U + 20, 8, 2, BELT);
  rect(9, U + 20, 2, 2, GOLD);
  set(10, U + 21, GOLD_S);

  // Brustpanzer mit glühender Rune
  rect(6, U + 12, 8, 8, ARM);
  rect(13, U + 12, 1, 8, ARM_S);
  rect(6, U + 19, 8, 1, ARM_S);
  rect(7, U + 13, 1, 4, ARM_L);
  rect(9, U + 14, 2, 2, RUNE);
  set(9, U + 14, RUNE_L);
  set(9, U + 17, RUNE);
  set(10, U + 17, RUNE);
  set(8, U + 16, RUNE);
  set(11, U + 16, RUNE);

  // Arme: Kettenhemd-Ärmel + große Panzerhandschuhe
  const fist = (x: number, y: number, s: boolean) => {
    rect(x, y, 4, 3, s ? ARM_L : METAL);
    rect(x, y + 2, 4, 1, s ? ARM : ARM_L);
    set(s ? x + 3 : x, y + 1, s ? ARM : '#c4bcd6');
    set(x + 1, y + 1, RUNE);
    set(x + 2, y + 1, RUNE);
  };
  if (arms === 'down' || arms === 'swingL' || arms === 'swingR') {
    const l = arms === 'swingL' ? -1 : arms === 'swingR' ? 1 : 0;
    rect(3, U + 15, 2, 4 + l, CHAIN);
    rect(15, U + 15, 2, 4 - l, CHAIN);
    fist(2, U + 19 + l, false);
    fist(14, U + 19 - l, true);
  } else if (arms === 'out') {
    // schräg nach oben gereckt
    rect(2, U + 11, 2, 3, CHAIN);
    rect(16, U + 11, 2, 3, CHAIN);
    fist(1, U + 8, false);
    fist(15, U + 8, true);
  } else {
    // Arme hoch (Jubel): Fäuste neben den Hörnern
    rect(3, U + 9, 2, 4, CHAIN);
    rect(15, U + 9, 2, 4, CHAIN);
    fist(2, U + 6, false);
    fist(14, U + 6, true);
  }

  // Schulterpanzer mit Dornen
  rect(3, U + 11, 4, 1, METAL);
  rect(2, U + 12, 5, 2, ARM);
  rect(3, U + 14, 3, 1, ARM_S);
  rect(13, U + 11, 4, 1, ARM_L);
  rect(13, U + 12, 5, 2, ARM_S);
  rect(14, U + 14, 3, 1, ARM_S);
  set(3, U + 10, HORN_S);
  set(16, U + 10, HORN_S);
  set(2, U + 12, ARM_L);

  // Halsberge
  rect(7, U + 10, 6, 2, ARM_S);

  // Helm
  rect(7, U + 3, 6, 1, ARM);
  rect(6, U + 4, 8, 6, ARM);
  rect(7, U + 10, 6, 1, ARM);
  rect(13, U + 4, 1, 6, ARM_S);
  rect(7, U + 4, 1, 3, ARM_L);
  set(8, U + 4, ARM_L);
  // Kamm
  rect(9, U + 2, 2, 2, METAL);
  set(10, U + 3, ARM_L);
  // Sehschlitz + Augen
  rect(7, U + 7, 6, 1, SLIT);
  const eye = face === 'blink' ? EYE_DIM : face === 'hit' ? '#ffffff' : EYE;
  set(8, U + 7, eye);
  set(11, U + 7, eye);
  if (face === 'happy' || face === 'hit') {
    set(8, U + 6, GLOW);
    set(11, U + 6, GLOW);
  }
  // Atemschlitze
  rect(9, U + 8, 2, 2, ARM_L);
  set(8, U + 9, SLIT);
  set(11, U + 9, SLIT);

  // Hörner (schwingen nach außen und oben)
  for (const [x, y, c] of [[5, 5, HORN_S], [6, 5, HORN_S], [4, 4, HORN], [5, 4, HORN_S], [3, 3, HORN], [4, 3, HORN], [3, 2, HORN], [3, 1, HORN]] as const) {
    set(x, U + y, c);
    set(FU_W - 1 - x, U + y, c === HORN ? HORN_S : shade(HORN_S, 0.85));
  }

  // Kontur
  const out = g.map((row) => [...row]);
  for (let y = 0; y < FU_H; y++) {
    for (let x = 0; x < FU_W; x++) {
      if (g[y][x]) continue;
      const n = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < FU_W && yy < FU_H && !!g[yy][xx];
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) out[y][x] = OUTLINE;
    }
  }
  return out;
}

export function drawFuerst(ctx: CanvasRenderingContext2D, cape?: string, ox = 0, oy = 0, scale = 1, pose?: AvatarPose) {
  const grid = fuerstGrid(cape, pose);
  for (let y = 0; y < FU_H; y++) {
    for (let x = 0; x < FU_W; x++) {
      const c = grid[y][x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  }
}

/** Spritesheet-Zeilen wie bei den Avataren (Frame 0 = Standbild; idle flackert der Sehschlitz statt zu blinzeln) */
export const FU_SHEET_ROWS: { anim: AvatarAnim; poses: AvatarPose[] }[] = [
  { anim: 'idle', poses: [{}, { face: 'blink' }] },
  { anim: 'walk', poses: [{ legs: 'liftL', arms: 'swingR' }, { dy: 1 }, { legs: 'liftR', arms: 'swingL' }, { dy: 1 }] },
  { anim: 'jump', poses: [{ legs: 'tuck', arms: 'out', dy: -1 }] },
  { anim: 'hit', poses: [{ arms: 'out', face: 'hit' }] },
  { anim: 'cheer', poses: [{ arms: 'up', face: 'happy' }, { arms: 'up', face: 'happy', dy: -1, legs: 'tuck' }] },
];
export const FU_SHEET_COLS = Math.max(...FU_SHEET_ROWS.map((r) => r.poses.length));

/** Porträt (Helm mit Hörnern) für HUD-Karten und Randmarker: 16 × 15 aus dem Standbild */
export const FU_PORTRAIT = { x: 2, y: 0, w: 16, h: 15 };
