import type { AuktionArt } from '../../shared/auktion';
import { Pix, rng, shade } from './pix';

/**
 * Pixel-Art für die Flohmarkt-Auktion: Hinterhof-Trödelmarkt am Abend.
 * Backstein-Hinterhaus mit hellen und dunklen Fenstern, Toreinfahrt, Fallrohr und Efeu, darüber ein Streifen
 * Abendhimmel; Trödeltische mit Plunder, Obstkisten, Fahrrad, Kopfsteinpflaster. Lichterkette, Auktionator-Pult,
 * Podest und die Fundstücke selbst (je ein eigenes Sprite) baut die Szene aus den Teilen hier.
 * Die Fundstück-Sprites nutzt auch das Handy (Bild über dem Gebot).
 */

const W = 480;
const H = 270;
const OUT = '#2d1b12';

/** Wichtige Kanten der Kulisse (Welt-Pixel) */
export const HOF = {
  /** Oberkante der Hauswand (darüber Himmel) */
  ROOF: 22,
  /** Unterkante der Wand = Beginn des Pflasters */
  FLOOR: 170,
  /** Podest (Mitte, Oberkante) */
  PED_X: 240,
  PED_Y: 134,
  /** Pult des Auktionators (Mitte, Unterkante) */
  PULT_X: 400,
  PULT_Y: 168,
  /** Tischplatte der Trödeltische (hier liegen die wartenden Fundstücke) */
  TABLE_Y: 150,
};

/** Trödeltische links und rechts vom Podest */
export const TABLES = [
  { x: 72, w: 118 },
  { x: 284, w: 88 },
];

const C = {
  gold: '#ffd25e',
  goldDark: '#d99a2b',
  goldDeep: '#a8701a',
  brass: '#e0b048',
  brassDark: '#b07a28',
  silver: '#e6e9ee',
  silverMid: '#b9bec8',
  silverDark: '#8a909c',
  wood: '#b8783f',
  woodDark: '#8d5629',
  woodDarker: '#5e3518',
  woodLight: '#d39a5c',
  black: '#2b2b33',
  blackLight: '#45454f',
  cream: '#fdf7ea',
  creamDark: '#efe3c8',
  red: '#e04a3f',
  blue: '#2d64a8',
  skin: '#f9d8bd',
};

// ------------------------------------------------------------------ Fundstücke

/** Ölbild im Goldrahmen: Abendlandschaft mit Hirsch */
function gemaelde() {
  const p = new Pix(24, 20);
  p.rect(0, 0, 24, 20, C.goldDark);
  p.rect(1, 1, 22, 18, C.gold);
  p.hline(1, 1, 22, '#fff0a8');
  p.vline(1, 1, 18, '#fff0a8');
  p.rect(2, 2, 20, 16, C.goldDeep);
  // Leinwand
  p.rect(3, 3, 18, 14, '#7fa8c9');
  p.rect(3, 7, 18, 3, '#c9a0a8');
  p.rect(3, 9, 18, 2, '#e8a05a');
  p.disc(16, 9, 2, '#ffe08a');
  p.ellipse(8, 15, 9, 5, '#4a7a3a');
  p.ellipse(18, 16, 7, 4, '#365e2c');
  p.rect(3, 15, 18, 2, '#2f5426');
  // Hirsch
  p.rect(10, 11, 4, 2, '#6b4a2a');
  p.vline(10, 13, 2, '#6b4a2a');
  p.vline(13, 13, 2, '#6b4a2a');
  p.rect(14, 9, 2, 3, '#6b4a2a');
  p.px(14, 8, '#6b4a2a').px(16, 8, '#6b4a2a').px(15, 7, '#6b4a2a');
  // Ecken-Ornamente
  for (const [x, y] of [[1, 1], [21, 1], [1, 17], [21, 17]]) p.rect(x, y, 2, 2, '#fff0a8');
  p.outline(OUT);
  return p;
}

/** Tischlampe mit Fransenschirm */
function lampe() {
  const p = new Pix(20, 24);
  for (let r = 0; r < 9; r++) {
    const w = 8 + r;
    const x = Math.round(10 - w / 2);
    p.hline(x, 2 + r, w, '#d9674f');
    p.px(x, 2 + r, '#f09a84');
    p.px(x + 1, 2 + r, '#e8907a');
    p.px(x + w - 1, 2 + r, '#a84a3a');
  }
  p.hline(6, 2, 8, '#f09a84');
  for (let x = 5; x < 15; x += 2) p.vline(x, 11, 2, C.gold);
  p.rect(9, 11, 2, 8, C.brass);
  p.vline(9, 11, 8, '#ffe08a');
  p.ellipse(10, 20, 5, 2, C.brassDark);
  p.hline(6, 19, 8, C.brass);
  p.rect(5, 21, 10, 2, C.brassDark);
  p.outline(OUT);
  return p;
}

/** Plattenspieler im Holzkoffer */
function platten() {
  const p = new Pix(24, 18);
  p.rect(1, 5, 22, 5, C.woodLight);
  p.rect(1, 10, 22, 7, C.wood);
  p.hline(1, 10, 22, C.woodDark);
  p.hline(1, 16, 22, C.woodDarker);
  p.ellipse(10, 7.5, 7, 2.6, C.black);
  p.ellipse(10, 7.5, 5, 1.8, C.blackLight);
  p.ellipse(10, 7.5, 2, 1, C.red);
  p.px(10, 7, C.cream);
  // Tonarm
  p.px(20, 5, C.silverMid).px(19, 6, C.silver).px(18, 6, C.silver).px(17, 7, C.silver).px(16, 7, C.silver).px(15, 8, C.silverMid);
  p.disc(20, 6, 1, C.silverDark);
  // Knöpfe + Griff
  p.px(4, 13, C.gold).px(7, 13, C.gold).px(19, 13, C.cream).px(20, 13, C.cream);
  p.rect(9, 17, 6, 1, C.woodDarker);
  p.outline(OUT);
  return p;
}

/** Spieluhr mit Ballerina */
function spieluhr() {
  const p = new Pix(20, 22);
  // offener Deckel mit Spiegel
  p.rect(3, 5, 14, 8, '#6b2a44');
  p.rect(5, 6, 10, 5, '#cfe6f0');
  p.px(6, 7, '#ffffff').px(7, 7, '#ffffff');
  // Kästchen
  p.rect(2, 13, 16, 7, '#8d3a5a');
  p.hline(2, 13, 16, C.gold);
  p.hline(2, 19, 16, C.goldDark);
  p.rect(9, 15, 2, 2, C.gold);
  p.hline(3, 14, 14, '#a8506e');
  // Ballerina
  p.px(10, 3, C.skin);
  p.px(10, 2, '#3a2418');
  p.rect(9, 4, 2, 3, '#f7b2cc');
  p.ellipse(10, 7.5, 3.4, 1.2, '#f07aa8');
  p.vline(10, 8, 4, C.skin);
  p.px(8, 4, C.skin).px(12, 3, C.skin);
  // Kurbel
  p.rect(18, 15, 1, 3, C.silverMid);
  p.px(19, 15, C.silver);
  p.outline(OUT);
  return p;
}

/** Bauchige Vase mit blauem Muster */
function vase() {
  const p = new Pix(16, 24);
  p.ellipse(8, 3, 4.5, 1.6, C.cream);
  p.rect(5, 3, 6, 6, C.cream);
  p.ellipse(8, 14, 6.5, 7, C.cream);
  p.rect(5, 20, 6, 3, C.cream);
  // Schatten rechts
  p.overlayOn(() => {
    p.rect(11, 4, 5, 20, '#ddd6c8');
    p.rect(2, 4, 2, 16, '#ffffff');
  });
  // Muster
  p.hline(5, 4, 6, C.blue);
  p.hline(4, 9, 8, C.blue);
  p.hline(3, 18, 10, C.blue);
  p.hline(5, 21, 6, C.blue);
  for (const [x, y] of [[5, 12], [8, 13], [11, 12], [6, 15], [10, 15], [8, 11]]) {
    p.px(x, y, C.blue);
    p.px(x + 1, y, '#5b8fd0');
  }
  p.rect(7, 14, 2, 2, '#1f4a80');
  p.ellipse(8, 3, 3, 0.8, '#3a3048');
  p.outline(OUT);
  return p;
}

/** Kuckucksuhr mit Gewichten und Pendel */
function kuckuck() {
  const p = new Pix(22, 26);
  // Dach
  for (let r = 0; r < 6; r++) p.hline(10 - r * 2, 1 + r, 2 + r * 4, r % 2 ? C.woodDarker : '#4a2a12');
  p.hline(0, 6, 22, C.woodDarker);
  p.rect(9, 0, 4, 2, '#3f8a32');
  // Gehäuse
  p.rect(3, 7, 16, 11, C.woodDark);
  p.vline(3, 7, 11, C.wood);
  p.rect(9, 7, 4, 3, '#3d2414');
  p.px(10, 8, C.gold).px(11, 8, '#f0973a');
  p.disc(11, 13, 3.6, C.cream);
  p.px(11, 10, C.black).px(11, 16, C.black).px(8, 13, C.black).px(14, 13, C.black);
  p.vline(11, 11, 3, C.black);
  p.hline(11, 13, 2, C.black);
  p.rect(5, 17, 12, 1, C.woodDarker);
  // Ketten, Gewichte, Pendel
  p.vline(7, 18, 4, C.silverDark);
  p.vline(15, 18, 2, C.silverDark);
  p.ellipse(7, 23, 1.4, 2.4, '#6b4a2a');
  p.ellipse(15, 21, 1.4, 2.4, '#6b4a2a');
  p.vline(11, 18, 5, C.brassDark);
  p.disc(11, 23, 1.6, C.gold);
  p.outline(OUT);
  return p;
}

/** Teddy mit Knopfaugen und Schleife */
function teddy() {
  const p = new Pix(20, 22);
  const fur = '#b8783f';
  p.disc(5, 4, 2.4, fur);
  p.disc(15, 4, 2.4, fur);
  p.px(5, 4, '#e8c08a').px(15, 4, '#e8c08a');
  p.ellipse(10, 15, 5.5, 5.5, fur);
  p.ellipse(4, 14, 2, 3.2, fur);
  p.ellipse(16, 14, 2, 3.2, fur);
  p.ellipse(6.5, 20, 2.4, 1.6, fur);
  p.ellipse(13.5, 20, 2.4, 1.6, fur);
  p.ellipse(10, 16, 3.4, 3.4, '#d39a5c');
  p.disc(10, 7.5, 5, fur);
  p.ellipse(10, 9.5, 2.4, 1.7, '#e8c08a');
  p.px(10, 9, C.black).px(9, 9, C.black);
  p.px(8, 6, C.black).px(12, 6, C.black);
  p.px(8, 5, '#6b4a2a');
  // Schleife
  p.rect(7, 12, 2, 2, C.red);
  p.rect(11, 12, 2, 2, C.red);
  p.px(9, 12, '#a8342a').px(10, 12, '#a8342a').px(9, 13, '#a8342a').px(10, 13, '#a8342a');
  // Flicken
  p.rect(12, 17, 2, 2, '#7fa8c9');
  p.outline(OUT);
  return p;
}

/** Schreibmaschine mit eingespanntem Blatt */
function schreibm() {
  const p = new Pix(24, 18);
  p.rect(7, 0, 10, 7, C.cream);
  p.hline(8, 2, 7, '#a8a39a');
  p.hline(8, 4, 5, '#a8a39a');
  p.rect(3, 6, 18, 2, C.black);
  p.rect(1, 6, 2, 2, C.silverMid);
  p.rect(21, 6, 2, 2, C.silverMid);
  p.rect(2, 8, 20, 9, '#3a5a46');
  p.hline(2, 8, 20, '#5a7e66');
  p.rect(7, 9, 10, 2, '#1f3328');
  for (let x = 4; x < 21; x += 2) p.px(x, 12, C.creamDark);
  for (let x = 5; x < 20; x += 2) p.px(x, 14, C.creamDark);
  p.hline(8, 16, 8, C.creamDark);
  p.outline(OUT);
  return p;
}

/** Alte Kamera mit großem Objektiv */
function kamera() {
  const p = new Pix(22, 18);
  p.rect(4, 1, 5, 3, C.silverMid);
  p.rect(1, 4, 20, 3, C.silver);
  p.hline(1, 4, 20, '#ffffff');
  p.px(17, 3, C.black).px(18, 3, C.black);
  p.rect(1, 7, 20, 9, C.black);
  p.speckle(1, 7, 20, 9, C.blackLight, 30, rng(5));
  p.disc(11, 11, 5, C.silverDark);
  p.disc(11, 11, 4, C.silverMid);
  p.disc(11, 11, 3, '#1a1a22');
  p.px(10, 10, '#cfe6f0').px(9, 10, '#7fa8c9');
  p.rect(3, 8, 3, 2, C.silverMid);
  p.outline(OUT);
  return p;
}

/** Röhrenradio mit Stoffbespannung und grünem Auge */
function radio() {
  const p = new Pix(24, 20);
  p.rect(1, 3, 22, 15, C.woodDark);
  p.ellipse(12, 3.5, 11, 3, C.woodDark);
  p.hline(3, 1, 18, C.wood);
  p.rect(3, 5, 11, 10, '#e8d5a8');
  for (let x = 4; x < 14; x += 2) p.vline(x, 5, 10, '#c9b080');
  p.rect(15, 5, 6, 4, '#ffe08a');
  p.vline(18, 5, 4, C.red);
  p.disc(18, 11, 1.6, '#46b04a');
  p.px(18, 11, '#b8f0a0');
  p.disc(16, 15, 1.4, C.creamDark);
  p.disc(20, 15, 1.4, C.creamDark);
  p.rect(2, 18, 3, 1, C.woodDarker);
  p.rect(19, 18, 3, 1, C.woodDarker);
  p.outline(OUT);
  return p;
}

/** Wählscheiben-Telefon in Grün */
function telefon() {
  const p = new Pix(22, 18);
  const g = '#46b04a';
  p.rect(4, 8, 14, 8, g);
  p.rect(2, 12, 18, 4, g);
  p.hline(2, 15, 18, '#2f7d32');
  p.ellipse(4, 5, 2.6, 2.2, '#3f9a3f');
  p.ellipse(18, 5, 2.6, 2.2, '#3f9a3f');
  p.rect(4, 4, 14, 2, '#3f9a3f');
  p.hline(5, 4, 12, '#7fd47f');
  p.disc(11, 11.5, 3.8, C.cream);
  for (let a = 0; a < 8; a++) {
    const ang = -Math.PI / 2 + (a / 8) * Math.PI * 1.6;
    p.px(Math.round(11 + Math.cos(ang) * 2.6), Math.round(11.5 + Math.sin(ang) * 2.6), C.silverDark);
  }
  p.px(11, 11, C.red);
  p.outline(OUT);
  return p;
}

/** Leuchtglobus auf Messingfuß */
function globus() {
  const p = new Pix(20, 24);
  for (let a = -110; a <= 110; a += 6) {
    const r = (a * Math.PI) / 180;
    p.px(Math.round(10 + Math.sin(r) * 8.5), Math.round(10 - Math.cos(r) * 8.5), C.brassDark);
  }
  p.disc(10, 10, 6.6, '#3f8fe0');
  p.ellipse(7, 8, 2.6, 3, '#46b04a');
  p.ellipse(12, 12, 2.2, 2.8, '#46b04a');
  p.ellipse(13, 6, 1.6, 1.2, '#46b04a');
  p.px(8, 13, '#f2c33a').px(9, 13, '#f2c33a');
  p.overlayOn(() => p.rect(3, 3, 3, 4, '#93d3f3'));
  p.rect(9, 18, 2, 3, C.brass);
  p.ellipse(10, 22, 5, 1.6, C.brassDark);
  p.hline(6, 21, 8, C.brass);
  p.outline(OUT);
  return p;
}

/** Gartenzwerg mit Laterne */
function zwerg() {
  const p = new Pix(18, 24);
  for (let r = 0; r < 8; r++) p.hline(8 - Math.floor(r / 2), r, 1 + Math.floor(r / 2) * 2 + (r % 2), C.red);
  p.px(8, 0, '#ff8a7a');
  p.ellipse(8.5, 9, 3.6, 2, C.skin);
  p.px(8, 9, '#f07a8a').px(9, 9, '#f07a8a');
  p.px(7, 8, C.black).px(10, 8, C.black);
  p.ellipse(8.5, 13, 4.4, 3.2, C.cream);
  p.rect(4, 14, 9, 6, '#3f8fe0');
  p.ellipse(8.5, 12.5, 3.6, 2.4, C.cream);
  p.hline(4, 17, 9, '#5e3518');
  p.px(8, 17, C.gold);
  p.rect(4, 20, 4, 3, '#5e3518');
  p.rect(9, 20, 4, 3, '#5e3518');
  // Laterne
  p.vline(14, 12, 2, C.black);
  p.rect(13, 14, 3, 4, C.gold);
  p.px(14, 15, '#fff6c0');
  p.hline(13, 18, 3, C.black);
  p.outline(OUT);
  return p;
}

/** Dreiarmiger Kerzenleuchter */
function leuchter() {
  const p = new Pix(22, 24);
  for (const x of [4, 11, 18]) {
    const top = x === 11 ? 3 : 5;
    p.px(x, top - 2, '#fff6c0');
    p.px(x, top - 1, '#f0973a');
    p.px(x - 1, top - 1, '#ffd25e');
    p.rect(x - 1, top, 3, 6, C.cream);
    p.hline(x - 2, top + 6, 5, C.silver);
  }
  p.vline(4, 12, 3, C.silverMid);
  p.vline(18, 12, 3, C.silverMid);
  p.hline(4, 14, 15, C.silverMid);
  p.hline(5, 15, 13, C.silverDark);
  p.rect(10, 10, 2, 11, C.silverMid);
  p.vline(10, 10, 11, C.silver);
  p.disc(11, 17, 1.6, C.silver);
  p.ellipse(11, 22, 6, 1.6, C.silverDark);
  p.hline(6, 21, 10, C.silver);
  p.outline(OUT);
  return p;
}

/** Goldene Taschenuhr mit Kette */
function taschenuhr() {
  const p = new Pix(20, 24);
  for (let a = 0; a < 14; a++) {
    const ang = (a / 14) * Math.PI;
    p.px(Math.round(10 + Math.cos(ang) * 5), Math.round(4 - Math.sin(ang) * 3.2), a % 2 ? C.goldDark : C.gold);
  }
  p.rect(9, 4, 2, 3, C.goldDark);
  p.disc(10, 14, 7.4, C.goldDark);
  p.disc(10, 14, 6.6, C.gold);
  p.disc(10, 14, 5.4, C.cream);
  p.px(10, 9, C.black).px(10, 19, C.black).px(5, 14, C.black).px(15, 14, C.black);
  p.vline(10, 11, 4, C.black);
  p.px(11, 15, C.black).px(12, 16, C.black);
  p.px(7, 10, '#ffffff').px(6, 11, '#ffffff');
  p.outline(OUT);
  return p;
}

/** Trompete mit drei Ventilen */
function trompete() {
  const p = new Pix(26, 14);
  p.rect(0, 6, 2, 3, C.brassDark);
  p.rect(2, 7, 16, 2, C.brass);
  p.hline(2, 7, 16, '#ffe08a');
  p.rect(5, 10, 13, 2, C.brass);
  p.vline(5, 9, 2, C.brass);
  p.vline(17, 9, 2, C.brass);
  for (let i = 0; i < 6; i++) p.vline(18 + i, 7 - Math.floor(i / 2), 2 + Math.floor(i / 2) * 2, C.brass);
  p.ellipse(24, 8, 1.6, 4.2, C.gold);
  p.ellipse(24.4, 8, 0.8, 2.6, C.brassDark);
  for (const x of [8, 11, 14]) {
    p.rect(x, 3, 2, 4, C.silverMid);
    p.rect(x - 1, 2, 4, 1, C.silver);
  }
  p.outline(OUT);
  return p;
}

/** Briefmarkenalbum mit Marke auf dem Deckel */
function album() {
  const p = new Pix(20, 22);
  p.rect(3, 2, 15, 18, C.creamDark);
  p.rect(2, 1, 15, 18, '#8e2b3a');
  p.rect(2, 1, 3, 18, '#6b1f2a');
  p.hline(5, 3, 10, C.gold);
  p.hline(5, 17, 10, C.gold);
  // Marke mit Zackenrand
  p.rect(8, 6, 7, 8, C.cream);
  for (let x = 8; x < 15; x += 2) p.px(x, 6, '#8e2b3a').px(x, 13, '#8e2b3a');
  for (let y = 7; y < 14; y += 2) p.px(8, y, '#8e2b3a').px(14, y, '#8e2b3a');
  p.rect(9, 7, 5, 6, '#3f8fe0');
  p.disc(11.5, 10, 1.4, C.gold);
  p.px(10, 8, C.red);
  p.outline(OUT);
  return p;
}

/** Zwiebelmuster-Teller (Serie): blauer Rand, Ranken und Blüte in der Mitte */
function teller() {
  const p = new Pix(22, 22);
  p.disc(11, 11, 10, C.cream);
  for (let a = 0; a < 48; a++) {
    const ang = (a / 48) * Math.PI * 2;
    p.px(Math.round(11 + Math.cos(ang) * 8.6), Math.round(11 + Math.sin(ang) * 8.6), C.blue);
  }
  p.disc(11, 11, 7, '#f4efe2');
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2 + 0.3;
    p.px(Math.round(11 + Math.cos(ang) * 5.5), Math.round(11 + Math.sin(ang) * 5.5), '#5b8fd0');
  }
  // Blüte
  for (const [dx, dy] of [[0, -2], [2, 0], [0, 2], [-2, 0]]) p.rect(10 + dx, 10 + dy, 2, 2, C.blue);
  p.rect(10, 10, 2, 2, '#1f4a80');
  p.px(8, 8, '#5b8fd0').px(13, 8, '#5b8fd0').px(8, 13, '#5b8fd0').px(13, 13, '#5b8fd0');
  p.overlayOn(() => p.rect(3, 3, 4, 3, '#ffffff'));
  p.outline(OUT);
  return p;
}

/** Bemalter Zinnsoldat (Serie) */
function zinn() {
  const p = new Pix(16, 24);
  p.rect(5, 1, 5, 5, C.black);
  p.px(7, 2, C.gold).px(7, 0, C.red);
  p.rect(6, 6, 3, 2, C.skin);
  p.rect(5, 8, 6, 6, C.red);
  p.px(5, 9, '#ffffff').px(6, 10, '#ffffff').px(7, 11, '#ffffff').px(10, 9, '#ffffff').px(9, 10, '#ffffff');
  p.hline(5, 13, 6, '#ffffff');
  p.rect(5, 14, 2, 6, C.blue);
  p.rect(8, 14, 2, 6, C.blue);
  p.rect(4, 20, 8, 3, '#3f8a32');
  p.hline(4, 20, 8, '#5fae42');
  p.vline(12, 3, 12, '#6b4a2a');
  p.vline(12, 1, 2, C.silver);
  p.rect(11, 9, 1, 2, C.skin);
  p.outline(OUT);
  return p;
}

/** Sammeltasse mit Goldrand auf Untertasse (Serie) */
function tasse() {
  const p = new Pix(22, 20);
  p.ellipse(11, 16, 10, 3, C.cream);
  p.ellipse(11, 16, 7, 1.6, '#efe7d6');
  p.hline(2, 17, 18, C.goldDark);
  p.rect(5, 5, 11, 8, C.cream);
  p.ellipse(10.5, 13, 5.5, 2.2, C.cream);
  p.hline(5, 5, 11, C.gold);
  p.hline(5, 6, 11, C.goldDark);
  // Henkel
  for (const [x, y] of [[16, 7], [17, 7], [18, 8], [18, 9], [18, 10], [17, 11], [16, 11]]) p.px(x, y, C.cream);
  p.px(17, 8, C.gold).px(17, 10, C.gold);
  // Blümchen
  p.px(9, 9, '#f07aa8').px(10, 8, '#f07aa8').px(11, 9, '#f07aa8').px(10, 10, '#f07aa8').px(10, 9, C.gold);
  p.px(8, 11, '#5fae42').px(12, 11, '#5fae42');
  p.overlayOn(() => p.rect(5, 7, 2, 5, '#ffffff'));
  p.outline(OUT);
  return p;
}

const ITEM_ART: Record<AuktionArt, () => Pix> = {
  gemaelde, lampe, platten, spieluhr, vase, kuckuck, teddy, schreibm, kamera, radio, telefon, globus, zwerg, leuchter, taschenuhr, trompete, album, teller, zinn, tasse,
};

/** Sprite eines Fundstücks (TV: über `ensureTex`, Handy: direkt als Canvas) */
export function itemPix(art: AuktionArt): Pix {
  return (ITEM_ART[art] ?? vase)();
}

// ------------------------------------------------------------------ Requisiten

/** Auktionshammer (Kopf links, Stiel nach rechts – Drehpunkt am Stielende in der Hand) */
export function hammerPix() {
  const p = new Pix(18, 10);
  p.rect(7, 4, 11, 2, C.woodLight);
  p.hline(7, 4, 11, '#f0c890');
  p.rect(1, 1, 7, 8, C.woodDark);
  p.vline(7, 1, 8, C.woodDarker);
  p.vline(2, 1, 8, C.gold);
  p.vline(5, 1, 8, C.gold);
  p.outline(OUT);
  return p;
}

/** Bieterkarte (runde Kelle mit Stiel) – die Zahl schreibt die Szene darauf */
export function paddlePix(color: string) {
  const p = new Pix(22, 24);
  p.rect(10, 15, 2, 9, C.woodDark);
  p.disc(11, 9, 9, C.cream);
  p.disc(11, 9, 9, C.cream);
  p.overlayOn(() => {
    p.rect(0, 0, 22, 2, color);
    p.rect(0, 16, 22, 3, color);
  });
  p.outline(OUT);
  return p;
}

/** Lupe der Gutachterin */
export function lupePix() {
  const p = new Pix(14, 14);
  p.disc(5, 5, 4.6, C.brassDark);
  p.disc(5, 5, 3.4, '#cfe6f0');
  p.px(3, 3, '#ffffff').px(4, 3, '#ffffff');
  for (let i = 0; i < 5; i++) p.rect(8 + i, 8 + i, 2, 2, C.woodDarker);
  p.outline(OUT);
  return p;
}

/** Pult des Auktionators: Schrägpult aus dunklem Holz mit Messingschild und Glocke */
export function pultPix() {
  const p = new Pix(46, 52);
  // Schräge Ablage
  p.rect(2, 6, 42, 5, C.woodLight);
  p.hline(2, 6, 42, '#f0c890');
  p.hline(2, 10, 42, C.woodDarker);
  // Korpus
  p.rect(5, 11, 36, 38, C.woodDark);
  p.vline(5, 11, 38, C.wood);
  p.vline(40, 11, 38, C.woodDarker);
  p.rect(9, 16, 28, 26, '#7a4520');
  p.rect(11, 18, 24, 22, C.woodDark);
  p.hline(11, 18, 24, '#6b3a18');
  // Messingschild
  p.rect(14, 24, 18, 7, C.gold);
  p.rect(15, 25, 16, 5, C.goldDark);
  p.hline(17, 27, 12, '#7a4f10');
  // Sockel
  p.rect(3, 48, 40, 4, C.woodDarker);
  // Glocke auf der Ablage
  p.ellipse(36, 4, 3, 2.2, C.gold);
  p.rect(33, 5, 7, 1, C.goldDark);
  p.px(36, 1, C.goldDark);
  p.outline(OUT);
  return p;
}

/** Podest: umgedrehte Obstkiste mit rotem Samttuch */
export function podestPix() {
  const p = new Pix(64, 34);
  p.rect(4, 8, 56, 26, C.wood);
  for (let y = 12; y < 34; y += 7) p.hline(4, y, 56, C.woodDark);
  p.vline(4, 8, 26, C.woodLight);
  p.vline(59, 8, 26, C.woodDarker);
  p.rect(26, 16, 12, 6, '#f2e2b8');
  p.hline(28, 18, 8, '#a8342a');
  p.hline(28, 20, 6, '#a8342a');
  // Samttuch mit Falten und Quasten
  p.rect(0, 0, 64, 9, '#8e1f3a');
  p.hline(0, 0, 64, '#c94a6a');
  for (let x = 4; x < 62; x += 8) {
    p.vline(x, 1, 8, '#6b1428');
    p.rect(x + 2, 9, 4, 3 + ((x / 8) % 2), '#8e1f3a');
  }
  for (const x of [1, 62]) {
    p.vline(x, 9, 5, C.gold);
    p.px(x, 14, C.goldDark);
  }
  p.outline(OUT);
  return p;
}

/** Glühbirne der Lichterkette */
export function bulbPix(color: string) {
  const p = new Pix(4, 6);
  p.rect(1, 0, 2, 1, C.blackLight);
  p.rect(0, 1, 4, 4, color);
  p.rect(1, 5, 2, 1, color);
  p.px(1, 2, '#ffffff');
  return p;
}

/** Holzschild „FLOHMARKT“-Tafel (Text schreibt die Szene) */
export function signPix(w: number, h: number) {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, '#e8d5a8');
  p.rect(1, 1, w - 2, h - 2, '#f2e2b8');
  p.speckle(1, 1, w - 2, h - 2, '#dcc590', Math.floor((w * h) / 18), rng(9));
  p.outline(OUT);
  return p;
}

// ------------------------------------------------------------------ Kulisse

/** Kompletter Hinterhof (statisch) */
export function paintHof(p: Pix) {
  const rnd = rng(31);
  const { ROOF, FLOOR } = HOF;
  // Abendhimmel (oben violett, zum Dach hin rosig)
  const sky = ['#1e1c45', '#2b2a5a', '#3f3266', '#5a3d6e', '#7a4a72', '#a05a74'];
  for (let y = 0; y < ROOF + 2; y++) p.hline(0, y, W, sky[Math.min(sky.length - 1, Math.floor((y / (ROOF + 2)) * sky.length))]);
  for (let i = 0; i < 18; i++) p.px(Math.floor(rnd() * W), Math.floor(rnd() * 10), rnd() < 0.3 ? '#ffffff' : '#c9c4e8');
  // Schornsteine und Dachkante
  for (const [x, w, h] of [[40, 10, 12], [150, 8, 9], [300, 12, 14], [420, 9, 10]]) {
    p.rect(x, ROOF - h, w, h, '#5a2e26');
    p.rect(x - 1, ROOF - h, w + 2, 2, '#3d1e18');
  }
  // Backsteinwand
  const bricks = ['#7a3b2e', '#843f30', '#70352a', '#8a4434', '#6c3428', '#7e3d2f'];
  for (let y = ROOF; y < FLOOR; y += 5) {
    const off = ((y - ROOF) / 5) % 2 ? 6 : 0;
    for (let x = -off; x < W; x += 12) {
      const c = bricks[Math.floor(rnd() * bricks.length)];
      p.rect(x, y, 11, 4, c);
      if (rnd() < 0.15) p.hline(x + 1, y, 9, shade(c, 1.12));
    }
    p.hline(0, y + 4, W, '#4e241c');
  }
  p.hline(0, ROOF, W, '#3d1e18');
  p.hline(0, ROOF + 1, W, '#5a2e26');
  // Fenster: drei Reihen, einige hell (warmes Licht, Vorhang), andere dunkel
  const cols = [62, 122, 182, 276, 336, 396];
  const rows = [32, 74];
  for (const [ri, y] of rows.entries()) {
    for (const [ci, x] of cols.entries()) {
      const lit = (ri * 7 + ci * 3) % 5 < 2;
      p.rect(x - 2, y - 2, 26, 32, '#d8c8b0');
      p.rect(x, y, 22, 28, lit ? '#ffd27a' : '#2b2236');
      if (lit) {
        p.rect(x, y, 6, 28, '#e89a5a');
        p.rect(x + 16, y, 6, 28, '#e89a5a');
        p.rect(x + 8, y + 18, 6, 4, '#c9a06a');
        p.disc(x + 11, y + 6, 3, '#fff1c0');
      } else {
        p.px(x + 3, y + 3, '#4a4060').px(x + 4, y + 4, '#4a4060');
      }
      p.vline(x + 11, y, 28, '#d8c8b0');
      p.hline(x, y + 13, 22, '#d8c8b0');
      p.rect(x - 4, y + 30, 30, 3, '#bfae94');
      p.hline(x - 4, y + 32, 30, '#8a7a64');
      // Blumenkasten
      if ((ri + ci) % 3 === 0) {
        p.rect(x, y + 26, 22, 4, '#8d5629');
        for (let k = 0; k < 6; k++) p.disc(x + 2 + k * 4, y + 25, 1.6, k % 2 ? '#e04a3f' : '#5fae42');
      }
    }
  }
  // Toreinfahrt links unten (dunkler Bogen, dahinter Straßenlicht)
  const ax = 8;
  p.rect(ax, 112, 44, FLOOR - 112, '#1a1420');
  p.ellipse(ax + 22, 112, 22, 12, '#1a1420');
  p.rect(ax + 10, 128, 24, FLOOR - 128, '#2e2438');
  p.disc(ax + 22, 124, 3, '#ffe08a');
  p.ellipse(ax + 22, 124, 8, 5, '#5a4a40');
  p.disc(ax + 22, 124, 2, '#fff6c0');
  for (let y = 106; y < FLOOR; y += 5) {
    p.rect(ax - 4, y, 4, 4, '#a89a8a');
    p.rect(ax + 44, y, 4, 4, '#a89a8a');
  }
  // Fallrohr rechts
  p.rect(462, ROOF, 4, FLOOR - ROOF, '#7f8a92');
  p.vline(462, ROOF, FLOOR - ROOF, '#a8b4bc');
  for (let y = ROOF + 20; y < FLOOR; y += 30) p.rect(460, y, 8, 2, '#5e666c');
  p.rect(456, FLOOR - 6, 12, 4, '#7f8a92');
  // Efeu am linken Rand
  for (let i = 0; i < 260; i++) {
    const y = ROOF + 6 + Math.floor(rnd() * (FLOOR - ROOF - 70));
    const spread = 34 - ((y - ROOF) / (FLOOR - ROOF)) * 20;
    const x = 52 + Math.floor((rnd() - 0.5) * spread);
    p.rect(x, y, 2, 2, rnd() < 0.5 ? '#3f8a32' : rnd() < 0.5 ? '#2d6a28' : '#5fae42');
  }
  // Markise (gestreift) über dem linken Trödeltisch
  for (let x = 72; x < 190; x += 8) p.rect(x, 108, 8, 7, ((x - 72) / 8) % 2 ? '#f4efe2' : '#2f7d72');
  for (let x = 72; x < 190; x += 8) p.ellipse(x + 4, 115, 4, 2, ((x - 72) / 8) % 2 ? '#f4efe2' : '#2f7d72');
  p.hline(72, 107, 118, '#3d2414');
  // Trödeltische links und rechts vom Podest (die wartenden Fundstücke legt die Szene darauf)
  table(p, TABLES[0].x, HOF.TABLE_Y, TABLES[0].w, 'links');
  table(p, TABLES[1].x, HOF.TABLE_Y, TABLES[1].w, 'rechts');
  // Kopfsteinpflaster
  p.rect(0, FLOOR, W, H - FLOOR, '#3a322c');
  const stones = ['#6b5e52', '#5e5248', '#756759', '#665a4e', '#7d6f60', '#584c42'];
  let y = FLOOR + 1;
  let row = 0;
  while (y < H) {
    const sh = 3 + Math.floor((y - FLOOR) / 22);
    const sw = 8 + Math.floor((y - FLOOR) / 10);
    for (let x = -((row * 5) % sw); x < W; x += sw + 1) {
      const c = stones[Math.floor(rnd() * stones.length)];
      p.rect(x + 1, y, sw - 1, sh, c);
      p.hline(x + 2, y, sw - 3, shade(c, 1.15));
      p.hline(x + 2, y + sh - 1, sw - 3, shade(c, 0.85));
    }
    y += sh + 1;
    row++;
  }
  // Wandsockel
  p.rect(0, FLOOR - 4, W, 4, '#5a4a40');
  p.hline(0, FLOOR - 4, W, '#7a6a5a');
  // Obstkisten vor der Toreinfahrt, Fahrrad an der Wand rechts
  crate(p, 0, FLOOR - 16, '#c98a4a');
  crate(p, 27, FLOOR - 16, '#b8783f');
  crate(p, 13, FLOOR - 34, '#d39a5c');
  bike(p, 446, FLOOR - 21);
}

/** Obstkiste (gerade von vorn) */
function crate(p: Pix, x: number, y: number, c: string) {
  p.rect(x, y, 26, 18, c);
  p.rect(x + 2, y + 2, 22, 4, shade(c, 0.55));
  p.rect(x + 2, y + 8, 22, 3, shade(c, 0.55));
  p.rect(x + 2, y + 13, 22, 3, shade(c, 0.55));
  p.vline(x, y, 18, shade(c, 1.2));
  p.vline(x + 25, y, 18, shade(c, 0.7));
  p.rect(x + 8, y + 7, 10, 5, '#f2e2b8');
  p.hline(x + 10, y + 9, 6, '#a8342a');
}

/** Hollandrad an der Wand */
function bike(p: Pix, x: number, y: number) {
  const ring = (cx: number, cy: number, r: number) => {
    for (let a = 0; a < 40; a++) {
      const ang = (a / 40) * Math.PI * 2;
      p.px(Math.round(cx + Math.cos(ang) * r), Math.round(cy + Math.sin(ang) * r), '#2b2b33');
    }
    p.px(cx, cy, '#b9bec8');
  };
  ring(x - 14, y + 12, 9);
  ring(x + 14, y + 12, 9);
  const line = (x0: number, y0: number, x1: number, y1: number, c: string) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) p.px(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
  };
  line(x - 14, y + 12, x - 2, y + 12, '#2f7d72');
  line(x - 2, y + 12, x + 8, y - 2, '#2f7d72');
  line(x - 14, y + 12, x - 6, y - 2, '#2f7d72');
  line(x - 6, y - 2, x + 8, y - 2, '#2f7d72');
  line(x + 8, y - 2, x + 14, y + 12, '#2f7d72');
  line(x - 6, y - 2, x - 7, y - 5, '#2b2b33');
  p.rect(x - 10, y - 6, 6, 2, '#5e3518');
  line(x + 8, y - 2, x + 7, y - 7, '#b9bec8');
  p.rect(x + 4, y - 8, 7, 1, '#b9bec8');
  // Korb vorn
  p.rect(x + 12, y - 6, 9, 6, '#c98a4a');
  p.hline(x + 12, y - 4, 9, '#8d5629');
}

/** Trödeltisch mit karierter Tischdecke */
function table(p: Pix, x: number, y: number, w: number, side: 'links' | 'rechts') {
  // Tischbeine
  p.rect(x + 3, y + 6, 3, 14, '#5e3518');
  p.rect(x + w - 6, y + 6, 3, 14, '#5e3518');
  // Decke (rot-weiß kariert bzw. blau)
  const a = side === 'links' ? '#c94a3a' : '#3b6f9a';
  const b = '#f4efe2';
  for (let yy = 0; yy < 12; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const check = (Math.floor(xx / 4) + Math.floor(yy / 4)) % 2;
      p.px(x + xx, y + yy, check ? a : yy < 3 ? shade(b, 1) : b);
    }
  }
  p.hline(x, y, w, shade(a, 1.2));
  p.hline(x, y + 11, w, shade(a, 0.7));
}
