import type { AvatarAnim, AvatarPose } from './avatar';
import type { SmashCharId } from './smash';
import { FU_H, FU_PORTRAIT, FU_SHEET_ROWS, FU_W, fuerstGrid } from './smashFuerst';

/**
 * Pixelfiguren der Smash-Arena (außer dem eigenen Avatar): Flitz, Mira, Bolzen, Kniff – plus der Finsterfürst aus
 * `shared/smashFuerst.ts` im selben Register. Gleiche Posen und Spritesheet-Zeilen wie `shared/avatar.ts`, damit der TV
 * dieselben Animationen (`playAvatar`) benutzen kann. Jede Figur trägt ein Element in der Spielerfarbe (Schal, Hut,
 * Visier/Herz, Narrenkappe), damit sich gleiche Figuren unterscheiden. Blick nach rechts (der TV spiegelt).
 * Reine Canvas-Zeichenfunktionen, kein DOM/Node.
 */

export type Grid = (string | null)[][];

export interface FigureArt {
  w: number;
  h: number;
  grid(color: string, pose?: AvatarPose): Grid;
  /** Porträt für HUD-Karten, Randmarker und die Auswahl am Handy (16 × 15 aus dem Standbild) */
  portrait: { x: number; y: number; w: number; h: number };
  /** Lauf-Animation schneller/langsamer als bei den Avataren */
  walkRate: number;
}

const OUTLINE = '#2d1b12';

export function shadeHex(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f)));
  return `#${((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`;
}

/** Leeres Raster mit Zeichenhelfern; der Rand (1 px) bleibt für die Kontur frei */
function canvas(W: number, H: number) {
  const g: Grid = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
  const set = (x: number, y: number, c: string) => {
    if (x >= 1 && y >= 0 && x < W - 1 && y < H - 1) g[y][x] = c;
  };
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c);
  };
  const clear = (x: number, y: number) => {
    if (y >= 0 && y < H && x >= 0 && x < W) g[y][x] = null;
  };
  /** Kontur wie bei den Avataren */
  const done = (): Grid => {
    const out = g.map((row) => [...row]);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (g[y][x]) continue;
        const n = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < W && yy < H && !!g[yy][xx];
        if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) out[y][x] = OUTLINE;
      }
    }
    return out;
  };
  return { g, set, rect, clear, done };
}

const poseOf = (pose: AvatarPose) => ({
  dy: Math.max(-1, Math.min(1, Math.round(pose.dy ?? 0))),
  legs: pose.legs ?? 'stand',
  arms: pose.arms ?? 'down',
  face: pose.face ?? 'normal',
});

const EYE = '#2d1b12';

// ================================================================== Flitz: kleiner Wind-Ninja mit langem Schal

export const FLITZ_W = 16;
export const FLITZ_H = 22;
const FL = { navy: '#2f3656', navyL: '#4a5480', navyS: '#20253d', skin: '#f2c9a0', skinS: '#d9a77c', wrap: '#d8d2c4', wrapS: '#a8a294', foot: '#1b1d2a', belt: '#8a8698' };

function flitzGrid(col: string, pose: AvatarPose = {}): Grid {
  const { set, rect, clear, done } = canvas(FLITZ_W, FLITZ_H);
  const { dy, legs, arms, face } = poseOf(pose);
  const U = 1 + dy;
  const colS = shadeHex(col, 0.7);
  const colL = shadeHex(col, 1.2);

  // Schal-Ende flattert nach hinten (links) – hinter allem
  rect(1, U + 10, 3, 1, col);
  rect(1, U + 11, 2, 1, colS);
  set(2, U + 12, col);
  set(1, U + 9, colS);

  // Beine: Hose, Wickel, Zehenschuhe
  const leg = (x: number, lift: number, toe: number) => {
    rect(x, 16, 3, 3 - lift, FL.navy);
    set(x + 2, 16, FL.navyS);
    rect(x, 19 - lift, 3, 1, FL.wrap);
    set(x + 2, 19 - lift, FL.wrapS);
    rect(x, 20 - lift, 3, 1, FL.foot);
    set(toe, 20 - lift, FL.foot);
  };
  if (legs === 'tuck') {
    rect(4, 16, 3, 2, FL.navy);
    rect(9, 16, 3, 2, FL.navy);
    rect(3, 18, 3, 1, FL.wrap);
    rect(10, 18, 3, 1, FL.wrap);
    rect(3, 19, 3, 1, FL.foot);
    rect(10, 19, 3, 1, FL.foot);
  } else {
    leg(5, legs === 'liftL' ? 1 : 0, 4);
    leg(8, legs === 'liftR' ? 1 : 0, 11);
  }
  if (dy < 0) rect(5, 15, 6, 1, FL.navy);

  // Oberkörper mit Gürtel
  rect(5, U + 11, 6, 4, FL.navy);
  rect(10, U + 11, 1, 4, FL.navyS);
  rect(5, U + 11, 1, 2, FL.navyL);
  rect(5, U + 13, 6, 1, FL.belt);
  set(7, U + 13, FL.wrap);

  // Arme
  const armDown = (x: number, len: number, c: string, hand: string) => {
    rect(x, U + 11, 1, len, c);
    set(x, U + 11 + len, hand);
  };
  if (arms === 'down') {
    armDown(4, 3, FL.navy, FL.wrap);
    armDown(11, 3, FL.navyS, FL.wrapS);
  } else if (arms === 'swingL' || arms === 'swingR') {
    const l = arms === 'swingL';
    armDown(4, l ? 2 : 3, FL.navy, FL.wrap);
    armDown(11, l ? 3 : 2, FL.navyS, FL.wrapS);
    if (l) set(3, U + 13, FL.wrap);
    else set(12, U + 13, FL.wrapS);
  } else if (arms === 'out') {
    set(4, U + 11, FL.navy);
    set(3, U + 10, FL.navy);
    set(2, U + 9, FL.wrap);
    set(11, U + 11, FL.navyS);
    set(12, U + 10, FL.navyS);
    set(13, U + 9, FL.wrapS);
  }

  // Kopf: Kapuze
  rect(4, U + 1, 8, 8, FL.navy);
  rect(3, U + 3, 1, 4, FL.navy);
  rect(12, U + 3, 1, 4, FL.navyS);
  rect(11, U + 2, 1, 6, FL.navyS);
  rect(5, U + 2, 2, 1, FL.navyL);
  set(4, U + 3, FL.navyL);
  clear(4, U + 1);
  clear(11, U + 1);
  clear(4, U + 8);
  clear(11, U + 8);
  // Stirnband in der Spielerfarbe mit Knoten hinten
  rect(3, U + 3, 10, 1, col);
  set(12, U + 3, colS);
  set(2, U + 3, colS);
  set(2, U + 4, col);
  set(1, U + 5, col);
  set(2, U + 5, colS);
  set(6, U + 3, colL);
  // Augenschlitz
  rect(5, U + 5, 6, 2, FL.skin);
  rect(10, U + 5, 1, 2, FL.skinS);
  rect(5, U + 6, 6, 1, FL.skinS);
  if (face === 'blink') {
    rect(6, U + 5, 1, 1, FL.skinS);
    rect(9, U + 5, 1, 1, FL.skinS);
  } else if (face === 'hit') {
    set(5, U + 5, EYE);
    set(6, U + 6, EYE);
    set(10, U + 5, EYE);
    set(9, U + 6, EYE);
  } else if (face === 'happy') {
    set(6, U + 5, EYE);
    set(5, U + 6, EYE);
    set(7, U + 6, EYE);
    set(9, U + 5, EYE);
    set(8, U + 6, EYE);
    set(10, U + 6, EYE);
  } else {
    set(6, U + 5, EYE);
    set(9, U + 5, EYE);
  }

  // Schal um den Hals (Spielerfarbe)
  rect(4, U + 9, 8, 2, col);
  rect(4, U + 9, 8, 1, colL);
  rect(11, U + 9, 1, 2, colS);
  set(3, U + 10, col);

  // Arme hoch (vor dem Kopf)
  if (arms === 'up') {
    rect(3, U + 7, 1, 4, FL.navy);
    set(3, U + 6, FL.wrap);
    rect(12, U + 7, 1, 4, FL.navyS);
    set(12, U + 6, FL.wrapS);
  }
  return done();
}

// ================================================================== Mira: Sternhexe mit großem Hut

export const MIRA_W = 18;
export const MIRA_H = 31;
const MI = {
  skin: '#f6d7bf', skinS: '#dfb497', hair: '#d6cdee', hairS: '#a99ccf', robe: '#2c2a5a', robeL: '#45428a', robeS: '#1d1b3e',
  gold: '#f2c33a', goldL: '#fff1b0', goldS: '#b88a22', wood: '#8d5629', stock: '#e8e2f4', stockS: '#7d6fb0', boot: '#3a2418', cheek: '#f0928a',
};

function miraGrid(col: string, pose: AvatarPose = {}): Grid {
  const { set, rect, done } = canvas(MIRA_W, MIRA_H);
  const { dy, legs, arms, face } = poseOf(pose);
  const U = 1 + dy;
  const colS = shadeHex(col, 0.7);
  const colL = shadeHex(col, 1.22);

  // Haare hinten (lang)
  rect(4, U + 10, 10, 7, MI.hairS);

  // Beine: Ringelstrümpfe + spitze Stiefel
  const leg = (x: number, lift: number, toe: number) => {
    rect(x, 26, 2, 2 - lift, MI.stock);
    set(x, 27 - lift, MI.stockS);
    rect(x - (toe < x ? 0 : 1), 28 - lift, 3, 1, MI.boot);
    set(toe, 28 - lift, MI.boot);
  };
  if (legs === 'tuck') {
    rect(5, 25, 2, 1, MI.stock);
    rect(11, 25, 2, 1, MI.stock);
    rect(3, 26, 3, 1, MI.boot);
    rect(12, 26, 3, 1, MI.boot);
  } else {
    leg(6, legs === 'liftL' ? 1 : 0, 5);
    leg(10, legs === 'liftR' ? 1 : 0, 12);
  }
  if (dy < 0) {
    rect(6, 25, 2, 1, MI.stock);
    rect(10, 25, 2, 1, MI.stock);
  }

  // Robe (A-Linie) mit Sternen
  rect(6, U + 15, 6, 3, MI.robe);
  rect(5, U + 18, 8, 3, MI.robe);
  rect(4, U + 21, 10, 4, MI.robe);
  rect(11, U + 15, 1, 3, MI.robeS);
  rect(12, U + 18, 1, 3, MI.robeS);
  rect(12, U + 21, 2, 4, MI.robeS);
  rect(6, U + 16, 1, 2, MI.robeL);
  rect(5, U + 19, 1, 3, MI.robeL);
  rect(4, U + 24, 10, 1, MI.robeS);
  // Gürtel mit Schnalle
  rect(6, U + 18, 6, 1, MI.goldS);
  set(9, U + 18, MI.gold);
  for (const [x, y] of [[7, 20], [11, 22], [6, 23], [9, 21]] as const) set(x, U + y, MI.gold);
  // Kragen
  rect(6, U + 15, 6, 1, MI.robeL);
  set(8, U + 15, MI.gold);
  set(9, U + 15, MI.gold);

  // Arme (weite Ärmel) + Zauberstab mit Stern in der vorderen Hand
  const wand = (x: number, top: number, len: number) => {
    rect(x, top + 1, 1, len, MI.wood);
    set(x, top, MI.gold);
    set(x - 1, top, MI.gold);
    set(x + 1, top, MI.goldS);
    set(x, top - 1, MI.goldL);
    set(x, top + 1, MI.goldS);
  };
  if (arms === 'down' || arms === 'swingL' || arms === 'swingR') {
    const l = arms === 'swingL' ? -1 : arms === 'swingR' ? 1 : 0;
    rect(4, U + 16, 2, 3 + l, MI.robe);
    set(4, U + 19 + l, MI.robeL);
    set(5, U + 19 + l, MI.skin);
    rect(12, U + 16, 2, 3 - l, MI.robeS);
    set(13, U + 19 - l, MI.skinS);
    wand(14, U + 14 - l, 5);
  } else if (arms === 'out') {
    rect(4, U + 15, 2, 2, MI.robe);
    set(3, U + 14, MI.robe);
    set(2, U + 13, MI.skin);
    rect(12, U + 15, 2, 2, MI.robeS);
    set(14, U + 14, MI.robeS);
    set(15, U + 13, MI.skinS);
    wand(15, U + 9, 3);
  }

  // Gesicht
  rect(5, U + 10, 8, 5, MI.skin);
  rect(12, U + 10, 1, 5, MI.skinS);
  rect(6, U + 14, 6, 1, MI.skinS);
  rect(5, U + 10, 8, 1, MI.skinS);
  if (face === 'blink') {
    set(7, U + 12, MI.skinS);
    set(10, U + 12, MI.skinS);
  } else if (face === 'hit') {
    set(6, U + 11, EYE);
    set(7, U + 12, EYE);
    set(11, U + 11, EYE);
    set(10, U + 12, EYE);
    set(8, U + 13, EYE);
    set(9, U + 13, EYE);
  } else if (face === 'happy') {
    set(7, U + 11, EYE);
    set(6, U + 12, EYE);
    set(10, U + 11, EYE);
    set(11, U + 12, EYE);
  } else {
    rect(7, U + 11, 1, 2, EYE);
    rect(10, U + 11, 1, 2, EYE);
    set(7, U + 11, '#6a4fb0');
    set(10, U + 11, '#6a4fb0');
  }
  if (face !== 'hit') {
    set(6, U + 13, MI.cheek);
    set(11, U + 13, MI.cheek);
    set(8, U + 13, MI.skinS);
    set(9, U + 13, MI.skinS);
  }
  // Haare seitlich und Pony
  rect(4, U + 10, 1, 7, MI.hair);
  rect(13, U + 10, 1, 7, MI.hairS);
  rect(5, U + 10, 3, 1, MI.hair);
  rect(10, U + 10, 3, 1, MI.hairS);
  set(5, U + 11, MI.hair);
  set(12, U + 11, MI.hairS);

  // Hut in der Spielerfarbe: Krempe, Hutband, Spitze knickt nach hinten
  rect(2, U + 9, 14, 1, col);
  rect(3, U + 8, 12, 1, colL);
  set(2, U + 9, colS);
  set(15, U + 9, colS);
  rect(5, U + 7, 8, 1, MI.gold);
  set(8, U + 7, MI.goldL);
  set(9, U + 7, MI.goldS);
  rect(5, U + 6, 8, 1, col);
  rect(6, U + 5, 6, 1, col);
  rect(6, U + 4, 5, 1, col);
  rect(6, U + 3, 4, 1, col);
  rect(5, U + 2, 4, 1, col);
  rect(4, U + 1, 3, 1, col);
  set(3, U + 1, colS);
  set(3, U + 2, colS);
  // Licht links, Schatten rechts
  set(6, U + 5, colL);
  set(6, U + 4, colL);
  rect(11, U + 5, 1, 2, colS);
  set(12, U + 6, colS);
  set(10, U + 4, colS);
  // Kleiner Stern am Hut
  set(10, U + 5, MI.goldL);

  if (arms === 'up') {
    rect(3, U + 12, 2, 3, MI.robe);
    set(3, U + 11, MI.skin);
    rect(13, U + 12, 2, 3, MI.robeS);
    set(14, U + 11, MI.skinS);
    wand(15, U + 6, 4);
  }
  return done();
}

// ================================================================== Bolzen: kantiger Schrottroboter

export const BOLZEN_W = 22;
export const BOLZEN_H = 29;
const BO = { metal: '#7d8a96', metalL: '#a9b6c0', metalS: '#56616c', dark: '#353b44', darkL: '#4a525d', rust: '#a8642e', rustL: '#c98a4a', bolt: '#d8dee3' };

function bolzenGrid(col: string, pose: AvatarPose = {}): Grid {
  const { set, rect, done } = canvas(BOLZEN_W, BOLZEN_H);
  const { dy, legs, arms, face } = poseOf(pose);
  const U = 1 + dy;
  const colS = shadeHex(col, 0.65);
  const colL = shadeHex(col, 1.45);

  // Beine: Kolben + Klotzfüße
  const leg = (x: number, lift: number, shade: boolean) => {
    rect(x, 21, 4, 4 - lift, shade ? BO.metalS : BO.metal);
    rect(x + 1, 21, 2, 1, BO.dark);
    set(x + (shade ? 2 : 1), 23 - lift, BO.bolt);
    rect(x - 1, 25 - lift, 6, 2, BO.dark);
    rect(x - 1, 25 - lift, 6, 1, BO.darkL);
  };
  if (legs === 'tuck') {
    rect(5, 21, 4, 2, BO.metal);
    rect(13, 21, 4, 2, BO.metalS);
    rect(3, 23, 6, 2, BO.dark);
    rect(13, 23, 6, 2, BO.dark);
  } else {
    leg(6, legs === 'liftL' ? 1 : 0, false);
    leg(12, legs === 'liftR' ? 1 : 0, true);
  }
  // Becken
  rect(6, U + 19, 10, 1, BO.dark);
  if (dy < 0) rect(6, 20, 10, 1, BO.dark);

  // Rumpf: großer Kasten mit Nieten, Rost und Herz-Kern in der Spielerfarbe
  rect(4, U + 9, 14, 10, BO.metal);
  rect(4, U + 9, 14, 1, BO.metalL);
  rect(4, U + 10, 1, 8, BO.metalL);
  rect(16, U + 10, 2, 9, BO.metalS);
  rect(4, U + 18, 14, 1, BO.metalS);
  for (const [x, y] of [[5, 10], [15, 10], [5, 17], [15, 17]] as const) set(x, U + y, BO.bolt);
  set(6, U + 15, BO.rust);
  set(7, U + 16, BO.rust);
  set(6, U + 16, BO.rustL);
  set(14, U + 12, BO.rust);
  rect(8, U + 11, 6, 5, BO.dark);
  rect(9, U + 12, 4, 3, col);
  set(9, U + 12, colL);
  set(10, U + 12, colL);
  rect(9, U + 14, 4, 1, colS);
  // Lüftungsschlitze
  rect(9, U + 17, 4, 1, BO.dark);

  // Arme: Kolben + Fäuste
  const fist = (x: number, y: number, shade: boolean) => {
    rect(x, y, 4, 4, shade ? BO.metalS : BO.metal);
    rect(x, y, 4, 1, shade ? BO.metal : BO.metalL);
    rect(x, y + 2, 4, 1, BO.dark);
    set(x + 1, y + 2, shade ? BO.metal : BO.metalL);
  };
  if (arms === 'down' || arms === 'swingL' || arms === 'swingR') {
    const l = arms === 'swingL' ? -1 : arms === 'swingR' ? 1 : 0;
    rect(2, U + 13, 2, 4 + l, BO.dark);
    rect(18, U + 13, 2, 4 - l, BO.dark);
    fist(1, U + 17 + l, false);
    fist(17, U + 17 - l, true);
  } else if (arms === 'out') {
    rect(2, U + 9, 2, 3, BO.dark);
    rect(18, U + 9, 2, 3, BO.dark);
    fist(1, U + 5, false);
    fist(17, U + 5, true);
  }

  // Schulterpanzer
  rect(1, U + 9, 4, 4, BO.metal);
  rect(1, U + 9, 4, 1, BO.metalL);
  rect(1, U + 12, 4, 1, BO.metalS);
  rect(17, U + 9, 4, 4, BO.metalS);
  rect(17, U + 9, 4, 1, BO.metal);
  set(2, U + 10, BO.bolt);
  set(19, U + 10, BO.bolt);

  // Hals
  rect(9, U + 8, 4, 1, BO.dark);

  // Kopf mit Visier (Spielerfarbe), Kühlergrill, Antenne
  rect(7, U + 2, 8, 6, BO.metal);
  rect(7, U + 2, 8, 1, BO.metalL);
  rect(14, U + 3, 1, 5, BO.metalS);
  rect(8, U + 4, 6, 2, col);
  rect(8, U + 5, 6, 1, colS);
  const eye = face === 'hit' ? '#ffffff' : face === 'blink' ? colS : colL;
  if (face === 'happy') {
    set(9, U + 4, colL);
    set(12, U + 4, colL);
    set(10, U + 5, colL);
    set(11, U + 5, colL);
  } else if (face === 'hit') {
    rect(8, U + 4, 6, 2, '#ffffff');
    set(9, U + 4, EYE);
    set(10, U + 5, EYE);
    set(12, U + 4, EYE);
    set(11, U + 5, EYE);
  } else {
    set(9, U + 4, eye);
    set(12, U + 4, eye);
  }
  rect(8, U + 6, 6, 1, BO.metalS);
  set(9, U + 6, BO.dark);
  set(11, U + 6, BO.dark);
  set(13, U + 6, BO.dark);
  set(7, U + 4, BO.bolt);
  set(14, U + 4, BO.bolt);
  // Antenne mit Lämpchen
  set(11, U + 1, BO.dark);
  set(11, U, face === 'hit' ? '#ffffff' : colL);

  if (arms === 'up') {
    rect(3, U + 5, 2, 4, BO.dark);
    rect(17, U + 5, 2, 4, BO.dark);
    fist(2, U + 1, false);
    fist(16, U + 1, true);
  }
  return done();
}

// ================================================================== Kniff: Gaukler mit Narrenkappe

export const KNIFF_W = 16;
export const KNIFF_H = 24;
const KN = { face: '#f6eadb', faceS: '#dccbb6', dark: '#3a2a4e', darkL: '#55416e', darkS: '#281d38', gold: '#f2c33a', goldS: '#b88a22', ruff: '#f4efe2', ruffS: '#c9c2b4', glove: '#ffffff', gloveS: '#d8d2c4', red: '#c0303a', cheek: '#f08aa0' };

function kniffGrid(col: string, pose: AvatarPose = {}): Grid {
  const { set, rect, done } = canvas(KNIFF_W, KNIFF_H);
  const { dy, legs, arms, face } = poseOf(pose);
  const U = 1 + dy;
  const colS = shadeHex(col, 0.7);
  const colL = shadeHex(col, 1.22);

  // Beine zweifarbig + Schnabelschuhe mit Glöckchen
  const leg = (x: number, lift: number, c: string, cs: string, toe: number) => {
    rect(x, 18, 3, 4 - lift, c);
    set(x + 2, 18, cs);
    rect(x, 22 - lift, 3, 1, KN.darkS);
    set(toe, 22 - lift, KN.darkS);
    set(toe + (toe < x ? 0 : 0), 21 - lift, KN.gold);
  };
  if (legs === 'tuck') {
    rect(4, 18, 3, 2, col);
    rect(9, 18, 3, 2, KN.dark);
    rect(3, 20, 3, 1, KN.darkS);
    rect(10, 20, 3, 1, KN.darkS);
    set(2, 19, KN.gold);
    set(13, 19, KN.gold);
  } else {
    leg(5, legs === 'liftL' ? 1 : 0, col, colS, 4);
    leg(8, legs === 'liftR' ? 1 : 0, KN.dark, KN.darkS, 11);
  }
  if (dy < 0) rect(5, 17, 6, 1, KN.dark);

  // Wams: links Spielerfarbe, rechts dunkel, goldene Knöpfe
  rect(5, U + 12, 3, 5, KN.dark);
  rect(8, U + 12, 3, 5, col);
  rect(10, U + 12, 1, 5, colS);
  rect(5, U + 12, 1, 3, KN.darkL);
  set(7, U + 13, KN.gold);
  set(7, U + 15, KN.gold);
  rect(5, U + 16, 6, 1, KN.goldS);

  // Arme: Ärmel über Kreuz gefärbt, weiße Handschuhe
  const armDown = (x: number, len: number, c: string, hand: string) => {
    rect(x, U + 12, 1, len, c);
    set(x, U + 12 + len, hand);
  };
  if (arms === 'down') {
    armDown(4, 4, col, KN.glove);
    armDown(11, 4, KN.darkS, KN.gloveS);
  } else if (arms === 'swingL' || arms === 'swingR') {
    const l = arms === 'swingL';
    armDown(4, l ? 3 : 4, col, KN.glove);
    armDown(11, l ? 4 : 3, KN.darkS, KN.gloveS);
    if (l) set(3, U + 15, KN.glove);
    else set(12, U + 15, KN.gloveS);
  } else if (arms === 'out') {
    set(4, U + 12, col);
    set(3, U + 11, col);
    set(2, U + 10, KN.glove);
    set(11, U + 12, KN.darkS);
    set(12, U + 11, KN.darkS);
    set(13, U + 10, KN.gloveS);
  }

  // Halskrause (Zickzack)
  rect(3, U + 11, 10, 1, KN.ruff);
  for (const x of [4, 6, 8, 10, 12]) set(x, U + 11, KN.ruffS);
  for (const x of [4, 7, 10]) set(x, U + 12, KN.ruff);

  // Gesicht (weiß geschminkt), Raute unter dem rechten Auge, Grinsen
  rect(4, U + 6, 8, 5, KN.face);
  rect(3, U + 7, 1, 3, KN.face);
  rect(12, U + 7, 1, 3, KN.faceS);
  rect(11, U + 6, 1, 5, KN.faceS);
  rect(5, U + 10, 6, 1, KN.faceS);
  if (face === 'blink') {
    rect(5, U + 8, 2, 1, EYE);
    rect(9, U + 8, 2, 1, EYE);
  } else if (face === 'hit') {
    set(5, U + 7, EYE);
    set(6, U + 8, EYE);
    set(10, U + 7, EYE);
    set(9, U + 8, EYE);
  } else if (face === 'happy') {
    set(5, U + 8, EYE);
    set(6, U + 7, EYE);
    set(7, U + 8, EYE);
    set(8, U + 8, EYE);
    set(9, U + 7, EYE);
    set(10, U + 8, EYE);
  } else {
    rect(6, U + 7, 1, 2, EYE);
    rect(9, U + 7, 1, 2, EYE);
  }
  set(10, U + 9, col);
  set(5, U + 9, KN.cheek);
  if (face === 'hit') {
    set(7, U + 9, KN.red);
    set(8, U + 9, KN.red);
    set(7, U + 10, KN.red);
  } else {
    set(6, U + 9, KN.red);
    set(7, U + 10, KN.red);
    set(8, U + 10, KN.red);
    set(9, U + 9, KN.red);
  }

  // Narrenkappe: links Spielerfarbe, rechts dunkel, Zipfel mit Glöckchen hängen zur Seite
  rect(4, U + 3, 4, 3, col);
  rect(8, U + 3, 4, 3, KN.dark);
  rect(5, U + 2, 3, 1, col);
  rect(8, U + 2, 3, 1, KN.dark);
  set(5, U + 3, colL);
  rect(3, U + 3, 1, 2, col);
  rect(2, U + 2, 2, 1, col);
  set(2, U + 1, colL);
  set(1, U + 3, col);
  set(1, U + 4, colS);
  set(1, U + 5, KN.gold);
  rect(12, U + 3, 1, 2, KN.dark);
  rect(12, U + 2, 2, 1, KN.dark);
  set(13, U + 1, KN.darkL);
  set(14, U + 3, KN.dark);
  set(14, U + 4, KN.darkS);
  set(14, U + 5, KN.gold);
  // Hutband
  rect(4, U + 5, 8, 1, KN.goldS);
  set(6, U + 5, KN.gold);
  set(9, U + 5, KN.gold);

  if (arms === 'up') {
    rect(3, U + 8, 1, 3, col);
    set(3, U + 7, KN.glove);
    rect(12, U + 8, 1, 3, KN.darkS);
    set(12, U + 7, KN.gloveS);
  }
  return done();
}

// ================================================================== Register

export type FigureId = Exclude<SmashCharId, 'self'>;

export const FIGURE_ART: Record<FigureId, FigureArt> = {
  fuerst: { w: FU_W, h: FU_H, grid: fuerstGrid, portrait: FU_PORTRAIT, walkRate: 0.8 },
  flitz: { w: FLITZ_W, h: FLITZ_H, grid: flitzGrid, portrait: { x: 0, y: 1, w: 16, h: 15 }, walkRate: 1.35 },
  mira: { w: MIRA_W, h: MIRA_H, grid: miraGrid, portrait: { x: 1, y: 1, w: 16, h: 15 }, walkRate: 1 },
  bolzen: { w: BOLZEN_W, h: BOLZEN_H, grid: bolzenGrid, portrait: { x: 3, y: 0, w: 16, h: 15 }, walkRate: 0.7 },
  kniff: { w: KNIFF_W, h: KNIFF_H, grid: kniffGrid, portrait: { x: 0, y: 1, w: 16, h: 15 }, walkRate: 1.1 },
};

/** Spritesheet-Zeilen wie bei den Avataren (gleiche Posen für alle Figuren) */
export const FIG_SHEET_ROWS: { anim: AvatarAnim; poses: AvatarPose[] }[] = FU_SHEET_ROWS;
export const FIG_SHEET_COLS = Math.max(...FIG_SHEET_ROWS.map((r) => r.poses.length));

export function drawGrid(ctx: CanvasRenderingContext2D, grid: Grid, ox = 0, oy = 0, scale = 1) {
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      const c = grid[y][x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  }
}

/** Figur zeichnen (Farbelement in `color`) */
export function drawFigure(ctx: CanvasRenderingContext2D, id: FigureId, color: string, ox = 0, oy = 0, scale = 1, pose?: AvatarPose) {
  drawGrid(ctx, FIGURE_ART[id].grid(color, pose), ox, oy, scale);
}

/** Porträt (16 × 15) zeichnen */
export function drawFigurePortrait(ctx: CanvasRenderingContext2D, id: FigureId, color: string, ox = 0, oy = 0, scale = 1) {
  const P = FIGURE_ART[id].portrait;
  const grid = FIGURE_ART[id].grid(color);
  for (let y = 0; y < P.h; y++) {
    for (let x = 0; x < P.w; x++) {
      const c = grid[P.y + y]?.[P.x + x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  }
}
