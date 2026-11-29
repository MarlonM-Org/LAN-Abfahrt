import { C } from './palette';
import { Pix, shade } from './pix';

/**
 * Smash-Arena: Requisiten und Geschosse der Figuren (Gadgets des eigenen Avatars, Wurfstern, Sternkugel, Funke,
 * Raketenfaust, Bodenwelle, Karten, Springfalle, Ballon, Besen). Alles zeigt nach rechts (der TV spiegelt).
 * Farbige Teile in der Spielerfarbe bekommen sie als Parameter.
 */

// ================================================================== Gadgets des eigenen Avatars

/** Bumerang: gelbes Holz-V mit roten Streifen */
export function bumerangPix(): Pix {
  const p = new Pix(13, 13);
  p.map(0, 0, [
    '.............',
    '.yyy.........',
    '.yYyy........',
    '..yYyy.......',
    '...yyyy......',
    '....yyyy.....',
    '.....yyyyyyy.',
    '.....yyyyYYy.',
    '......yyyyy..',
    '.............',
  ], { y: '#e8b84a', Y: '#e0503f' });
  p.overlayOn(() => {
    p.px(2, 1, '#fff1b0').px(3, 1, '#fff1b0');
    p.hline(6, 8, 5, '#a8802a');
  });
  p.outline(C.outline);
  return p;
}

/** Raketenrucksack: zwei Tanks mit Düsen */
export function rucksackPix(): Pix {
  const p = new Pix(10, 14);
  p.rect(1, 1, 3, 9, '#dfe9ee').rect(5, 1, 3, 9, '#cfd8dd');
  p.rect(1, 1, 7, 1, '#e0503f').rect(1, 5, 7, 1, '#e0503f');
  p.px(1, 2, '#ffffff').px(5, 2, '#ffffff');
  p.rect(2, 10, 1, 2, '#5a5560').rect(6, 10, 1, 2, '#5a5560');
  p.rect(1, 12, 3, 1, '#3a3a40').rect(5, 12, 3, 1, '#3a3a40');
  p.outline(C.outline);
  return p;
}

/** Kamera mit Blitz (Blitzlicht) */
export function kameraPix(): Pix {
  const p = new Pix(13, 10);
  p.rect(1, 3, 11, 6, '#3a3a40');
  p.rect(2, 1, 4, 2, '#5a5560');
  p.rect(8, 2, 3, 1, '#7fd4ff');
  p.disc(6.5, 6, 2.2, '#7f7b8a');
  p.disc(6.5, 6, 1.2, '#2d2d3a');
  p.px(6, 5, '#dfe9ee');
  p.hline(1, 3, 11, '#5a5560');
  p.outline(C.outline);
  return p;
}

/** Amboss (hängt unter den Füßen beim Amboss-Sturz) */
export function ambossPix(): Pix {
  const p = new Pix(20, 11);
  p.rect(1, 1, 17, 3, '#5a5f6a');
  p.rect(14, 1, 5, 2, '#5a5f6a');
  p.rect(5, 4, 9, 2, '#4a4f58');
  p.rect(3, 6, 13, 3, '#5a5f6a');
  p.hline(1, 1, 17, '#8a909c');
  p.hline(3, 6, 13, '#6a707b');
  p.hline(3, 8, 13, '#3a3e46');
  p.px(18, 1, '#8a909c');
  p.outline(C.outline);
  return p;
}

/** Laubbläser: oranges Gebläse mit langem Rohr */
export function blaeserPix(): Pix {
  const p = new Pix(18, 10);
  p.rect(1, 2, 7, 6, '#f0973a');
  p.rect(8, 4, 9, 2, '#5a5560');
  p.rect(15, 3, 2, 4, '#5a5560');
  p.rect(3, 8, 2, 2, '#3a3a40');
  p.hline(1, 2, 7, '#ffd25e');
  p.rect(2, 4, 3, 2, '#3a3a40');
  p.px(3, 4, '#7f7b8a');
  p.hline(8, 4, 9, '#7f7b8a');
  p.outline(C.outline);
  return p;
}

// ================================================================== Requisiten der Figuren

/** Hexenbesen (Mira sitzt drauf) */
export function besenPix(): Pix {
  const p = new Pix(28, 8);
  p.rect(1, 3, 19, 2, '#8d5629');
  p.hline(1, 3, 19, '#b8783f');
  p.rect(19, 1, 8, 6, '#e8b84a');
  p.vline(19, 1, 6, '#a8802a');
  for (const y of [2, 4, 6]) p.hline(21, y, 6, '#c99a3a');
  p.px(26, 1, '#fff1b0');
  p.outline(C.outline);
  return p;
}

/** Ballon in der Spielerfarbe mit Schnur */
export function ballonPix(col: string): Pix {
  const p = new Pix(14, 24);
  p.ellipse(7, 7, 6, 7, col);
  p.rect(6, 14, 3, 1, shade(col, 0.7));
  p.overlayOn(() => {
    p.ellipse(9, 9, 4, 5, shade(col, 0.82));
    p.px(4, 3, '#ffffff').px(4, 4, '#ffffff').px(5, 3, shade(col, 1.5));
  });
  p.vline(7, 15, 8, '#f4efe2');
  p.px(6, 18, '#f4efe2').px(8, 21, '#f4efe2');
  p.outline(C.outline);
  return p;
}

// ================================================================== Geschosse

/** Wurfstern: vier Zacken, dreht sich */
export function shurikenPix(col: string): Pix {
  const p = new Pix(11, 11);
  p.map(0, 0, [
    '...........',
    '.....m.....',
    '....mm.....',
    '....mmm..m.',
    '..mmmMmmmm.',
    '.mmmMcMmm..',
    '..mmmMmm...',
    '..m..mmm...',
    '.....mm....',
    '.....m.....',
  ], { m: '#a9b6c0', M: '#dfe9ee', c: col });
  p.outline(C.outline);
  return p;
}

/** Sternkugel: leuchtende Kugel mit Stern (ohne Kontur, wird nach Ladung skaliert) */
export function sternkugelPix(): Pix {
  const p = new Pix(16, 16);
  p.disc(8, 8, 7.5, 'rgba(255,210,94,0.35)');
  p.disc(8, 8, 5.5, '#ffd25e');
  p.disc(8, 8, 3.8, '#fff1b0');
  p.map(0, 0, [
    '................',
    '................',
    '................',
    '.......w........',
    '.......w........',
    '......www.......',
    '...wwwwwwwww....',
    '.....wwwww......',
    '......www.......',
    '.....ww.ww......',
    '.....w...w......',
  ], { w: '#ffffff' });
  return p;
}

/** Funke: kleiner Sternfunke */
export function funkePix(): Pix {
  const p = new Pix(9, 9);
  p.disc(4.5, 4.5, 4, 'rgba(255,140,200,0.45)');
  p.map(0, 1, ['....y....', '....y....', '...yYy...', 'yyyYwYyyy', '...yYy...', '....y....', '....y....'], { y: '#ff8ac8', Y: '#ffd0ea', w: '#ffffff' });
  return p;
}

/** Raketenfaust: Metallfaust mit Daumen, hinten Flammendüse; Manschette in der Spielerfarbe */
export function faustPix(col: string): Pix {
  const p = new Pix(16, 11);
  // Manschette + Düse
  p.rect(1, 3, 4, 5, col);
  p.vline(1, 3, 5, shade(col, 0.7));
  p.px(3, 3, shade(col, 1.3));
  // Faust
  p.rect(5, 1, 9, 9, '#7d8a96');
  p.rect(14, 3, 1, 5, '#7d8a96');
  p.hline(5, 1, 9, '#a9b6c0');
  p.overlayOn(() => {
    for (const y of [3, 5, 7]) p.hline(10, y, 5, '#56616c');
    p.rect(6, 7, 4, 2, '#56616c');
    p.px(6, 2, '#d8dee3');
  });
  p.outline(C.outline);
  return p;
}

/** Bodenwelle: Staub-/Druckwellen-Bogen (läuft nach rechts) */
export function wellePix(): Pix {
  const p = new Pix(14, 12);
  p.map(0, 0, [
    '..........w...',
    '.........wWw..',
    '........wWWw..',
    '.......wWWWw..',
    '.....wwWWWww..',
    '...wwwWWWWw...',
    '.wwwWWWWWww...',
    'wwwwwwwwwww...',
  ], { w: '#c9b896', W: '#f4efe2' });
  return p;
}

/** Spielkarte mit Raute in der Spielerfarbe */
export function kartePix(col: string): Pix {
  const p = new Pix(8, 10);
  p.rect(1, 1, 6, 8, '#fdf7ea');
  p.hline(1, 8, 6, '#c9c2b4');
  p.map(0, 0, ['', '', '...c....', '..ccc...', '.ccccc..', '..ccc...', '...c....'], { c: col });
  p.px(2, 1, col);
  p.outline(C.outline);
  return p;
}

/** Springfalle: Kiste mit Spiralfeder und Deckel (Spielerfarbe); `armed` = Deckel leuchtet */
export function fallePix(col: string): Pix {
  const p = new Pix(14, 9);
  p.rect(1, 3, 12, 5, '#8d5629');
  p.hline(1, 3, 12, '#b8783f');
  p.hline(1, 7, 12, '#5e3518');
  p.rect(3, 1, 8, 2, col);
  p.hline(3, 1, 8, shade(col, 1.3));
  p.px(6, 5, '#ffd25e').px(7, 5, '#ffd25e');
  p.px(2, 4, '#3a3a40').px(11, 4, '#3a3a40');
  p.outline(C.outline);
  return p;
}
