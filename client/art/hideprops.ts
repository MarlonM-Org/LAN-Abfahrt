/** Möbel fürs Versteckspiel – Größen exakt wie in shared/verstecken.ts (PROPS) */
import type { PropType } from '../../shared/verstecken';
import { C } from './palette';
import { Pix, shade } from './pix';
import { crate, plant } from './objects';

function lamp(v: number): Pix {
  const p = new Pix(10, 26);
  const shadeCol = v ? '#f2c33a' : '#f7e4b5';
  // Schirm
  p.rect(2, 1, 6, 1, shadeCol).rect(1, 2, 8, 6, shadeCol);
  p.rect(1, 7, 8, 1, shade(shadeCol, 0.8)).vline(1, 2, 6, shade(shadeCol, 1.15));
  // Stange + Fuß
  p.vline(5, 8, 15, C.woodDark).vline(4, 8, 15, C.wood);
  p.rect(2, 23, 6, 2, C.woodDarker);
  p.outline(C.outline);
  return p;
}

function suitcase(v: number): Pix {
  const p = new Pix(14, 16);
  const c = v ? '#3f8fe0' : '#d8473c';
  p.rect(4, 1, 6, 1, '#4d4a47').rect(4, 1, 1, 3, '#4d4a47').rect(9, 1, 1, 3, '#4d4a47');
  p.rect(1, 4, 12, 11, c);
  p.hline(1, 4, 12, shade(c, 1.25)).hline(1, 14, 12, shade(c, 0.7));
  p.vline(4, 4, 11, shade(c, 0.75)).vline(9, 4, 11, shade(c, 0.75));
  p.rect(6, 8, 2, 2, C.gold);
  p.outline(C.outline);
  return p;
}

function woodbox(v: number): Pix {
  const p = new Pix(18, 14);
  const w = v ? '#c98a4b' : '#d9a566';
  const dk = shade(w, 0.7);
  // Latten (oben hell, unten dunkel), Fugen dazwischen
  p.rect(1, 1, 16, 12, w);
  p.hline(1, 1, 16, shade(w, 1.2)).hline(1, 12, 16, dk);
  p.hline(1, 5, 16, dk).hline(1, 9, 16, dk);
  // Leisten an den Seiten + Nägel
  p.vline(1, 1, 12, dk).vline(16, 1, 12, dk).vline(2, 1, 12, shade(w, 0.85)).vline(15, 1, 12, shade(w, 0.85));
  p.px(1, 3, '#5a5a66').px(16, 3, '#5a5a66').px(1, 7, '#5a5a66').px(16, 7, '#5a5a66');
  // Maserung
  p.hline(5, 3, 3, shade(w, 0.88)).hline(10, 7, 4, shade(w, 0.88)).hline(6, 10, 3, shade(w, 0.88));
  p.outline(C.outline);
  return p;
}

function pumpkin(): Pix {
  const p = new Pix(10, 17);
  const o = '#e8812a';
  // Stiel
  p.rect(4, 4, 2, 3, '#4f7a2f').px(6, 5, '#4f7a2f').px(3, 6, C.leafLight).px(6, 6, C.leafLight);
  // Körper mit Rippen
  p.ellipse(5, 11, 4.6, 4.6, o);
  p.overlayOn(() => {
    p.vline(5, 7, 9, shade(o, 0.75));
    p.vline(2, 8, 7, shade(o, 0.85));
    p.vline(8, 8, 7, shade(o, 0.85));
    p.px(3, 8, '#ffc27a').px(3, 9, '#ffc27a');
    p.hline(2, 15, 6, shade(o, 0.7));
  });
  p.outline(C.outline);
  return p;
}

/** Schubkarre von der Seite: Wanne mit Erde, Rad vorn rechts, Griffe hinten links */
function barrow(): Pix {
  const p = new Pix(22, 18);
  const tub = '#3f8a5a';
  // Griffe + Stütze
  p.rect(0, 6, 5, 1, C.woodDark).px(0, 5, C.woodDark);
  p.vline(6, 11, 6, '#5a5a66').hline(5, 16, 3, '#5a5a66');
  // Wanne (oben breit, unten schmal)
  for (let y = 4; y <= 11; y++) {
    const l = 4 + Math.round((y - 4) * 0.6);
    const r = 19 - Math.round((y - 4) * 0.5);
    p.hline(l, y, r - l + 1, y === 4 ? shade(tub, 1.3) : y >= 10 ? shade(tub, 0.7) : tub);
  }
  // Erde + Pflänzchen obendrauf
  p.ellipse(12, 3.5, 6.5, 1.8, C.trunk);
  p.px(9, 2, C.leafLight).px(10, 1, C.leafLight).px(14, 1, C.leaf).px(15, 2, C.leafLight);
  // Rad
  p.disc(17, 14, 3.2, '#2b2b35');
  p.disc(17, 14, 1.2, '#a7a39a');
  p.outline(C.outline);
  return p;
}

function gnome(v: number): Pix {
  const p = new Pix(10, 16);
  const hat = v ? '#3f8fe0' : '#e04a3f';
  p.map(2, 1, ['..h...', '..hh..', '.hhh..', '.hhhh.', 'hhhhhh'], { h: hat });
  p.rect(3, 6, 4, 2, '#f2c9a0').px(4, 6, C.ink).px(6, 6, C.ink);
  p.rect(2, 8, 6, 3, C.white).rect(3, 11, 4, 1, C.white);
  p.rect(2, 10, 6, 3, C.blue).rect(2, 13, 2, 2, C.woodDark).rect(6, 13, 2, 2, C.woodDark);
  p.rect(3, 8, 4, 2, C.white);
  p.outline(C.outline);
  return p;
}

function football(): Pix {
  const p = new Pix(11, 11);
  p.disc(5.5, 5.5, 4.6, C.white);
  p.overlayOn(() => {
    p.rect(4, 4, 3, 3, '#2b2b35').px(5, 3, '#2b2b35').px(3, 5, '#2b2b35').px(7, 5, '#2b2b35');
    p.rect(0, 1, 2, 3, '#2b2b35').rect(9, 1, 2, 3, '#2b2b35').rect(1, 8, 2, 2, '#2b2b35').rect(8, 8, 2, 2, '#2b2b35');
    p.px(3, 2, '#ffffff').px(2, 3, '#ffffff');
  });
  p.outline(C.outline);
  return p;
}

/** Gartenbank von vorn: Rückenlehne aus Latten, Sitz, Armlehnen, Beine */
function bench(c: string): Pix {
  const p = new Pix(26, 20);
  const dark = shade(c, 0.7);
  // Beine
  p.rect(3, 13, 2, 6, C.outline).rect(21, 13, 2, 6, C.outline);
  // Rückenlehne: drei Latten
  for (const y of [2, 5, 8]) p.rect(3, y, 20, 2, c).hline(3, y + 1, 20, dark);
  p.rect(3, 1, 2, 11, dark).rect(21, 1, 2, 11, dark);
  // Sitz
  p.rect(1, 11, 24, 3, c).hline(1, 13, 24, dark).hline(1, 11, 24, shade(c, 1.25));
  // Armlehnen
  p.rect(0, 8, 4, 2, dark).rect(22, 8, 4, 2, dark);
  p.outline(C.outline);
  return p;
}

/** Apfelbäumchen im Kübel (2 Sorten: rote / gelbe Äpfel) */
function appleTree(v: number): Pix {
  const p = new Pix(34, 40);
  // Kübel
  p.rect(11, 31, 12, 8, '#b5603a').rect(10, 30, 14, 2, '#d0784a');
  p.hline(12, 37, 10, '#8e4a2c');
  // Stamm
  p.rect(16, 18, 3, 13, C.trunk).vline(18, 18, 13, C.trunkDark);
  // Krone
  const blobs: [number, number, number][] = [[17, 11, 10], [9, 14, 6], [25, 14, 6], [12, 6, 6], [22, 6, 6]];
  for (const [x, y, r] of blobs) p.disc(x, y, r, C.leafDark);
  p.overlayOn(() => {
    for (const [x, y, r] of blobs) p.disc(x - 1, y - 2, r - 2, C.leaf);
    for (const [x, y, r] of blobs) p.disc(x - 2, y - 3, Math.max(1, r - 5), C.leafLight);
  });
  const apple = v ? '#f2c33a' : C.red;
  for (const [x, y] of [[9, 12], [14, 7], [21, 10], [25, 15], [17, 15], [11, 17], [23, 4]]) {
    p.rect(x, y, 2, 2, apple).px(x, y, v ? '#fff2b0' : '#ff8a7a');
  }
  p.outline(C.outline);
  return p;
}

const BENCH = [C.wood, '#3f8a5a', C.blue];

export function hideProp(t: PropType, v: number): Pix {
  switch (t) {
    case 'plant': return plant();
    case 'crate': return crate();
    case 'lamp': return lamp(v);
    case 'suitcase': return suitcase(v);
    case 'woodbox': return woodbox(v);
    case 'pumpkin': return pumpkin();
    case 'bench': return bench(BENCH[v % BENCH.length]);
    case 'tree': return appleTree(v);
    case 'barrow': return barrow();
    case 'gnome': return gnome(v);
    case 'football': return football();
  }
}

export const hidePropKey = (t: PropType, v: number) => `vs_${t}_${v}`;
