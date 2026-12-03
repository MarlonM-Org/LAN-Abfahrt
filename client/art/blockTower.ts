/**
 * Pixel-Art für die Lobby am Block-Turm (LobbyScene, Arcade-Modus): Abendhimmel mit Block-Hügeln, Grasboden, der große
 * Steinturm in 2,5D (Vorderseite, schräge Oberseite und rechte Seite), Blöcke des Wegs (Bretter, Stein, Gras, Schleim)
 * mit sichtbarer Oberseite und Seitenfläche, Leiter, Ranke, Floß, Fahne, Wolken und Fackeln. Hinten liegende Teile
 * zeichnet die Szene mit `dark` (dunkler, wie im Schatten des Turms).
 *
 * Alle Blöcke folgen derselben Schräge: Oberseite und rechte Seite um `depth` nach rechts oben versetzt. Ein Teil mit
 * Füßen auf Höhe `y` wird so gelegt, dass die Füße mitten auf der Oberseite stehen (`BLOCK_D / 2` über der Vorderkante).
 */
import { Pix, rng, shade } from './pix';
import type { LobbyMat } from '../../shared/lobby';

/** Tiefe (Schräge) der Wegblöcke – Oberseite und rechte Seite */
export const BLOCK_D = 6;

export const TOWER_COL = {
  outline: '#16101f',
  skyTop: '#0d0a24',
  skyMid: '#221a4a',
  skyLow: '#47306b',
  skyGlow: '#8a4a72',
  hillFar: '#2a2152',
  hillNear: '#1d1740',
  star: '#fff6d8',
  moon: '#f3ecc8',
  grass: '#5cae3c',
  grassLight: '#86d455',
  grassDark: '#3f8a2c',
  dirt: '#8a5a34',
  dirtDark: '#6a4226',
  dirtLight: '#a8714a',
  plank: '#b9854e',
  plankLight: '#d6a566',
  plankDark: '#8e5f33',
  stone: '#8b8a98',
  stoneLight: '#aeadba',
  stoneDark: '#62616f',
  brick: '#7d7a8e',
  brickLight: '#9a97ab',
  brickDark: '#5a576b',
  moss: '#4f8a3a',
  slime: '#7cdc5a',
  slimeLight: '#b6f58c',
  slimeDark: '#3f9a3a',
  wood: '#6b4424',
  woodLight: '#8e5e34',
  leaf: '#3f9a3a',
  leafLight: '#62bd4a',
  leafDark: '#2a6e2a',
  window: '#1a1430',
  windowGlow: '#ffc861',
  flag: '#e8463c',
  flagLight: '#ff7a5e',
  gold: '#ffd25e',
};
const K = TOWER_COL;

interface MatCols {
  top: string;
  topLight: string;
  topDark: string;
  front: string;
  frontLight: string;
  frontDark: string;
}

const MAT: Record<Exclude<LobbyMat, 'turm'>, MatCols> = {
  gras: { top: K.grass, topLight: K.grassLight, topDark: K.grassDark, front: K.dirt, frontLight: K.dirtLight, frontDark: K.dirtDark },
  stein: { top: K.stoneLight, topLight: '#c8c7d2', topDark: K.stone, front: K.stone, frontLight: K.stoneLight, frontDark: K.stoneDark },
  brett: { top: K.plankLight, topLight: '#ecc283', topDark: K.plank, front: K.plank, frontLight: K.plankLight, frontDark: K.plankDark },
  schleim: { top: K.slimeLight, topLight: '#e2ffc6', topDark: K.slime, front: K.slime, frontLight: K.slimeLight, frontDark: K.slimeDark },
};

const dim = (c: string, dark: boolean) => (dark ? shade(c, 0.58) : c);

/**
 * Block-Reihe (2,5D): Vorderseite `w` × `h`, Oberseite und rechte Seite `d` tief. Bild = (w + d) × (h + d), die
 * Vorderseite beginnt bei (0, d). Textur je Material in 16-px-Blöcken (Bretter: Fugen, Stein: Kopfsteine, Gras: Erde mit
 * Grasrand, Schleim: Würfel im Würfel).
 */
export function blockRow(mat: Exclude<LobbyMat, 'turm'>, w: number, h: number, opts: { d?: number; dark?: boolean; seed?: number; pillar?: number } = {}): Pix {
  const d = opts.d ?? BLOCK_D;
  const dark = !!opts.dark;
  const ph = h + (opts.pillar ?? 0);
  const p = new Pix(w + d, ph + d);
  const r = rng(opts.seed ?? w * 7 + h);
  const c = MAT[mat];
  const col = (s: string) => dim(s, dark);
  // Oberseite: Zeilen von hinten (0) nach vorn (d-1), je um eins nach links versetzt
  for (let i = 0; i < d; i++) p.hline(d - i, i, w, col(i === 0 ? c.topLight : i === d - 1 ? c.topDark : c.top));
  // Rechte Seite: Spalten, je eins tiefer
  for (let k = 1; k <= d; k++) p.vline(w - 1 + k, d - k, ph, col(shade(c.front, 0.72)));
  // Vorderseite
  p.rect(0, d, w, ph, col(c.front));
  if (mat === 'brett') {
    for (let y = d + 2; y < d + ph; y += 3) p.hline(0, y, w, col(c.frontDark));
    for (let x = 15; x < w; x += 16) p.vline(x, d, ph, col(c.frontDark));
    p.hline(0, d, w, col(c.frontLight));
    for (let x = 0; x < w; x += 16) p.hline(x + 2 + Math.floor(r() * 8), i2(r) ? d + 1 : d + 4, 3, col(c.frontLight));
    // Fugen auf der Oberseite
    for (let x = 16; x < w; x += 16) for (let i = 0; i < d; i++) p.px(d - i + x, i, col(c.topDark));
  } else if (mat === 'stein') {
    p.speckle(0, d, w, ph, col(c.frontDark), (w * ph) / 9, r, 2);
    p.speckle(0, d, w, ph, col(c.frontLight), (w * ph) / 14, r);
    for (let y = d + 5; y < d + ph; y += 6) for (let x = (y / 6) % 2 ? 3 : 9; x < w; x += 12) p.vline(x, y - 5, 5, col(c.frontDark));
    for (let y = d + 5; y < d + ph; y += 6) p.hline(0, y, w, col(c.frontDark));
    p.hline(0, d, w, col(c.frontLight));
    p.speckle(d, 0, w, d, col(c.topDark), (w * d) / 6, r);
  } else if (mat === 'gras') {
    p.speckle(0, d, w, ph, col(c.frontDark), (w * ph) / 8, r, 2);
    p.speckle(0, d, w, ph, col(c.frontLight), (w * ph) / 16, r);
    // Grasrand hängt über die Vorderkante
    p.hline(0, d, w, col(K.grass)).hline(0, d + 1, w, col(K.grassDark));
    for (let x = 0; x < w; x += 2) if (r() < 0.6) p.vline(x, d + 2, 1 + Math.floor(r() * 3), col(K.grassDark));
    p.speckle(d, 0, w, d, col(c.topLight), (w * d) / 5, r);
  } else {
    // Schleim: hellerer Kern, Glanzpunkte
    p.rect(3, d + 3, w - 6, ph - 6, col(c.frontLight));
    p.rect(5, d + 5, w - 10, ph - 10, col(c.front));
    p.px(2, d + 2, col('#ffffff')).px(3, d + 2, col(c.topLight));
    for (let x = 0; x < w; x += 16) p.vline(x, d, ph, col(c.frontDark));
  }
  // Dunkle Unterkante der Vorderseite
  p.hline(0, d + ph - 1, w, col(c.frontDark));
  p.outline(K.outline);
  return p;
}

/** Zufall 50 : 50 */
const i2 = (r: () => number) => r() < 0.5;

/**
 * Der Turm: Vorderseite `w` × `h` aus Steinziegeln (Moos, zwei Fenster mit warmem Licht, Schießscharten), rechte Seite
 * und Oberseite `d` tief (Grasdach der Spitze mit Steinrand). Bild = (w + d) × (h + d), Vorderseite ab (0, d).
 */
export function towerPix(w: number, h: number, d: number, seed = 11): Pix {
  const p = new Pix(w + d, h + d);
  const r = rng(seed);
  // Vorderseite: Ziegel 16 × 8 im Versatz
  p.rect(0, d, w, h, K.brick);
  for (let y = d; y < d + h; y += 8) {
    const off = ((y - d) / 8) % 2 ? 8 : 0;
    p.hline(0, y, w, K.brickDark);
    for (let x = off; x < w; x += 16) p.vline(x, y, 8, K.brickDark);
    for (let x = off + 1; x < w; x += 16) p.hline(x, y + 1, 14, K.brickLight);
  }
  p.speckle(0, d, w, h, shade(K.brick, 0.88), (w * h) / 40, r, 2);
  // Moos unten und in Fugen
  for (let i = 0; i < (w * h) / 120; i++) {
    const x = Math.floor(r() * w);
    const y = d + h - Math.floor(Math.pow(r(), 1.6) * h);
    p.rect(x, y, 2 + Math.floor(r() * 3), 1 + Math.floor(r() * 2), r() < 0.5 ? K.moss : shade(K.moss, 1.25));
  }
  // Fenster (Bogen) mit warmem Licht
  const win = (cx: number, top: number) => {
    p.rect(cx - 5, top + 2, 10, 13, K.outline).rect(cx - 4, top, 8, 2, K.outline);
    p.rect(cx - 4, top + 2, 8, 12, K.window).rect(cx - 3, top + 1, 6, 1, K.window);
    p.rect(cx - 3, top + 6, 6, 8, shade(K.windowGlow, 0.75)).rect(cx - 2, top + 7, 4, 6, K.windowGlow);
    p.vline(cx, top + 2, 12, K.outline).hline(cx - 4, top + 9, 8, K.outline);
    p.hline(cx - 5, top + 15, 10, K.brickLight);
  };
  win(Math.round(w * 0.3), d + Math.round(h * 0.32));
  win(Math.round(w * 0.72), d + Math.round(h * 0.47));
  // Schießscharten
  for (const [x, y] of [
    [Math.round(w * 0.55), d + Math.round(h * 0.2)],
    [Math.round(w * 0.15), d + Math.round(h * 0.62)],
  ])
    p.rect(x, y, 2, 9, K.outline);
  // Rechte Seite (dunkler, gleiche Ziegel)
  for (let k = 1; k <= d; k++) {
    const x = w - 1 + k;
    p.vline(x, d - k, h, shade(K.brick, 0.62));
    for (let y = d - k; y < d - k + h; y += 8) p.px(x, y, shade(K.brickDark, 0.7));
  }
  p.speckle(w, 0, d, h, shade(K.moss, 0.6), h / 6, r);
  // Oberseite: Grasdach mit Steinrand
  for (let i = 0; i < d; i++) {
    const x0 = d - i;
    p.hline(x0, i, w, i === 0 || i === d - 1 ? K.stone : K.grass);
    p.px(x0, i, K.stoneDark).px(x0 + w - 1, i, K.stoneDark);
  }
  p.speckle(d, 1, w - 2, d - 2, K.grassLight, (w * d) / 8, r);
  p.speckle(d, 1, w - 2, d - 2, K.grassDark, (w * d) / 10, r);
  // Vorderkante oben: Steinsims
  p.hline(0, d, w, K.stoneLight)
    .hline(0, d + 1, w, K.stone)
    .hline(0, d + 2, w, K.stoneDark);
  p.outline(K.outline);
  return p;
}

/** Leiter (Holm links/rechts, Sprossen alle 6 px) – 10 px breit */
export function ladderPix(h: number): Pix {
  const p = new Pix(10, h);
  p.rect(1, 0, 2, h, K.wood).rect(7, 0, 2, h, K.wood);
  p.vline(1, 0, h, K.woodLight).vline(7, 0, h, K.woodLight);
  for (let y = 3; y < h; y += 6) p.rect(1, y, 8, 2, K.woodLight).hline(1, y + 1, 8, K.wood);
  p.outline(K.outline);
  return p;
}

/** Ranke (Blätter an einem Stängel, hängt von oben herab) – 12 px breit */
export function vinePix(h: number, seed = 4): Pix {
  const p = new Pix(14, h);
  const r = rng(seed);
  // Zwei verschlungene Stängel, dazwischen Blätter in Büscheln (wie eine Kletterpflanze an der Wand)
  for (let y = 0; y < h; y++) {
    p.px(7 + Math.round(Math.sin(y / 4) * 2), y, K.leafDark);
    p.px(7 + Math.round(Math.sin(y / 4 + 2.4) * 2), y, shade(K.leafDark, 1.2));
  }
  for (let y = 1; y < h - 2; y += 3) {
    const cx = 7 + Math.round(Math.sin(y / 3.1 + r() * 2) * 4);
    p.rect(cx - 2, y, 3, 2, K.leaf).px(cx - 1, y, K.leafLight);
    if (r() < 0.5) p.px(cx + 1, y + 2, K.leaf);
    if (r() < 0.25) p.px(cx, y + 1, '#ff9ad0');
  }
  p.outline(K.outline);
  return p;
}

/** Floß (Holzstämme quer, zwei Seile) – w × 10, Oberseite wie ein Wegblock */
export function raftPix(w: number): Pix {
  return blockRow('brett', w, 6, { seed: 9 });
}

/** Fahne auf der Turmspitze (Stange + Wimpel), `phase` 0/1 = Wimpel flattert */
export function flagPix(phase: 0 | 1): Pix {
  const p = new Pix(22, 34);
  p.rect(2, 2, 2, 32, K.wood).vline(2, 2, 32, K.woodLight);
  p.disc(3, 2, 2, K.gold);
  const wave = phase ? [0, 1, 1, 2, 2, 1, 1, 0] : [1, 1, 0, 0, 1, 2, 2, 1];
  for (let i = 0; i < 16; i++) {
    const dy = wave[i % wave.length];
    p.vline(4 + i, 4 + dy, 10 - Math.floor(i / 4), i < 8 ? K.flag : shade(K.flag, 0.85));
    p.px(4 + i, 4 + dy, K.flagLight);
  }
  p.outline(K.outline);
  return p;
}

/** Blockwolke (halb durchsichtig) */
export function cloudPix(w: number, seed = 1): Pix {
  const p = new Pix(w, 14);
  const r = rng(seed);
  const parts = [
    [0, 6, w, 8],
    [Math.floor(w * 0.15), 2, Math.floor(w * 0.4), 6],
    [Math.floor(w * 0.5 + r() * 6), 0, Math.floor(w * 0.3), 8],
  ];
  for (const [x, y, ww, hh] of parts) p.rect(x, y, ww, hh, 'rgba(226,220,255,0.22)');
  for (const [x, y, ww] of parts) p.hline(x, y, ww, 'rgba(255,255,255,0.18)');
  return p;
}

/** Fackel an der Wand (Halter + Flamme), `phase` 0/1 = Flamme flackert */
export function torchPix(phase: 0 | 1): Pix {
  const p = new Pix(6, 12);
  p.rect(2, 5, 2, 7, K.wood).vline(2, 5, 7, K.woodLight);
  p.rect(1, 1 + phase, 4, 4 - phase, '#ff9a3a').rect(2, 2 + phase, 2, 2, '#ffe27a');
  p.px(2 + phase, phase, '#ff9a3a');
  p.outline(K.outline);
  return p;
}

/** Abendhimmel mit Sternen, eckigem Mond und Block-Hügeln am Horizont (bis zur Grasnarbe bei `floorY`) */
export function paintSky(p: Pix, w: number, h: number, floorY: number, seed = 21) {
  const r = rng(seed);
  const bands = [K.skyTop, '#141034', '#1a1440', K.skyMid, '#2e2258', '#3a2862', K.skyLow, '#5e3a70', K.skyGlow];
  const bh = Math.ceil(floorY / bands.length);
  bands.forEach((c, i) => p.rect(0, i * bh, w, bh + 1, c));
  // Übergänge gerastert (Pixel-Dithering)
  for (let i = 1; i < bands.length; i++) for (let x = (i % 2) * 2; x < w; x += 4) p.px(x, i * bh - 1, bands[i]).px(x + 2, i * bh, bands[i - 1]);
  // Sterne (oben dichter)
  for (let i = 0; i < 140; i++) {
    const y = Math.floor(Math.pow(r(), 1.8) * floorY * 0.75);
    const x = Math.floor(r() * w);
    p.px(x, y, r() < 0.2 ? '#bfe3ff' : K.star);
    if (r() < 0.08)
      p.px(x - 1, y, 'rgba(255,246,216,0.5)')
        .px(x + 1, y, 'rgba(255,246,216,0.5)')
        .px(x, y - 1, 'rgba(255,246,216,0.5)')
        .px(x, y + 1, 'rgba(255,246,216,0.5)');
  }
  // Eckiger Mond mit Kratern
  const mx = 92;
  const my = 34;
  p.rect(mx - 1, my - 1, 18, 18, 'rgba(243,236,200,0.12)');
  p.rect(mx, my, 16, 16, K.moon)
    .rect(mx + 3, my + 4, 4, 3, '#d8d0a8')
    .rect(mx + 9, my + 9, 3, 3, '#d8d0a8')
    .rect(mx + 10, my + 2, 2, 2, '#d8d0a8');
  // Block-Hügel: zwei Ebenen, treppig
  const hills = (base: number, amp: number, step: number, c: string, top: string, ph: number) => {
    for (let x = 0; x < w; x += step) {
      const hgt = Math.round(((Math.sin(x / 47 + ph) * 0.5 + Math.sin(x / 19 + ph * 2) * 0.25 + 0.75) * amp) / 4) * 4;
      p.rect(x, base - hgt, step, floorY - base + hgt + 4, c);
      p.hline(x, base - hgt, step, top);
    }
  };
  hills(floorY - 36, 36, 8, K.hillFar, shade(K.hillFar, 1.25), 1.3);
  hills(floorY - 14, 22, 8, K.hillNear, shade(K.hillNear, 1.35), 4.1);
  // Ferne Bäume als Klötzchen
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(r() * w);
    const y = floorY - 18 - Math.floor(r() * 10);
    p.rect(x + 2, y + 6, 2, 6, '#181233').rect(x, y, 6, 7, '#19143a');
  }
  // Boden: Gras-Oberseite + Erde bis zum Rand (Grasblöcke)
  const top = floorY - 3;
  p.rect(0, top, w, 6, K.grass);
  p.hline(0, top, w, K.grassLight).hline(0, top + 5, w, K.grassDark);
  p.speckle(0, top + 1, w, 4, K.grassLight, w / 3, r);
  p.speckle(0, top + 1, w, 4, K.grassDark, w / 4, r);
  p.rect(0, top + 6, w, h - top - 6, K.dirt);
  p.speckle(0, top + 6, w, h - top - 6, K.dirtDark, w / 1.5, r, 2);
  p.speckle(0, top + 6, w, h - top - 6, K.dirtLight, w / 3, r);
  for (let x = 0; x < w; x += 2) if (r() < 0.55) p.vline(x, top + 6, 1 + Math.floor(r() * 3), K.grassDark);
  for (let x = 16; x < w; x += 16) p.vline(x, top + 6, h - top - 6, shade(K.dirt, 0.85));
  // Blumen und Halme auf der Grasnarbe
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(r() * w);
    const c = [K.gold, '#ff7aa8', '#9ad6ff', '#ffffff'][Math.floor(r() * 4)];
    if (r() < 0.5) p.px(x, top - 1, c).px(x, top, K.grassDark);
    else p.vline(x, top - 2, 2, K.grassLight);
  }
}

/** Baum aus Blöcken (Stamm + Blätterwürfel) – Kulisse am linken Rand */
export function blockTree(seed = 3): Pix {
  const p = new Pix(44, 70);
  const r = rng(seed);
  p.rect(18, 34, 8, 36, K.wood);
  for (let y = 34; y < 70; y += 4) p.hline(18, y, 8, K.woodLight).px(18 + Math.floor(r() * 7), y + 2, shade(K.wood, 0.8));
  const leaves = (x: number, y: number, s: number) => {
    p.rect(x, y, s, s, K.leaf);
    p.speckle(x, y, s, s, K.leafLight, (s * s) / 8, r, 2);
    p.speckle(x, y, s, s, K.leafDark, (s * s) / 10, r, 2);
    p.hline(x, y, s, K.leafLight);
  };
  leaves(4, 14, 36);
  leaves(12, 2, 20);
  p.outline(K.outline);
  return p;
}

/** Faust beim Schlag (seitlich, 8 × 7) mit Wisch-Strichen */
export function fistPix(): Pix {
  const p = new Pix(12, 9);
  p.hline(0, 2, 3, 'rgba(255,255,255,0.7)').hline(0, 6, 3, 'rgba(255,255,255,0.7)');
  p.map(4, 1, ['.ssss.', 'ssssss', 'Sssssh', 'Sssssh', 'SSSSSS', '.SSSS.'], { s: '#f2c49b', S: '#c98f63', h: '#ffe2c4' });
  p.outline(K.outline);
  return p;
}

/** Treffer-Stern (Schlag sitzt): gelb-weißer Zacken */
export function impactPix(): Pix {
  const p = new Pix(13, 13);
  p.map(
    0,
    0,
    [
      '......y......',
      '.....yYy.....',
      '.y...yWy...y.',
      '..yy.yWy.yy..',
      '..yWyYWYyWy..',
      '....YWWWY....',
      'yyYWWWWWWWYyy',
      '....YWWWY....',
      '..yWyYWYyWy..',
      '..yy.yWy.yy..',
      '.y...yWy...y.',
      '.....yYy.....',
      '......y......',
    ],
    { y: '#ff9a3a', Y: K.gold, W: '#fffbe8' },
  );
  return p;
}

/** Holzschild (Rekord, Adresse): Bretter mit dunklem Rand */
export function signPix(w: number, h: number): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, K.outline);
  p.rect(1, 1, w - 2, h - 2, K.plankDark);
  p.rect(2, 2, w - 4, h - 4, '#3a2618');
  p.hline(2, 2, w - 4, '#4e3420');
  return p;
}
