import type { Point } from '../../shared/types';
import type { BoardDef } from '../../shared/boards';
import type { BoardScenery, SceneryProp } from './boards';
import { Pix, rng, shade } from './pix';

/**
 * Brett „Hafenstadt bei Nacht“: Hafenbecken in der Mitte (unter der Tafel), ringsum Kaimauern aus Kopfsteinpflaster,
 * oben die Lagerhallen, rechts der Portalkran, unten rechts der Leuchtturm auf der Mole, links der Fischmarkt mit
 * Ständen und die Kistengasse. Die Fähre pendelt zwischen Anleger Nord und Süd. Alles nachts: dunkles Wasser mit
 * Lichtspiegelungen, warme Laternen (leuchten am TV per Glow), kühle Pflastersteine – Wege heller, damit man sie liest.
 */

const H = {
  water: '#16244f',
  waterDeep: '#101b3e',
  waterHi: '#2b4486',
  waterGlint: '#5d7fc4',
  cobble: '#3a3d51',
  cobbleDark: '#2a2c3b',
  cobbleLight: '#4a4e66',
  pave: '#8b879a',
  paveDark: '#5c596d',
  paveLight: '#aaa6ba',
  wallTop: '#8a8ea3',
  wall: '#575b70',
  wallDark: '#2f3245',
  brick: '#5c3238',
  brickDark: '#43252a',
  brickLight: '#704046',
  roof: '#272939',
  roofLight: '#3b3e54',
  wood: '#6e4b33',
  woodDark: '#4b3223',
  woodLight: '#8c6646',
  lamp: '#ffd77a',
  lampHot: '#fff3c4',
  steel: '#c9a23a',
  steelDark: '#8a6c24',
  outline: '#14152a',
};

/** Hafenbecken (Wasser) und offenes Meer unten rechts */
const BASIN = { x0: 126, x1: 426, y0: 100, y1: 232 };
const SEA = { x0: 442, y0: 224 };
/** Anleger: Ende des Stegs (dort legt die Fähre an) */
const DOCK_N: Point = { x: 244, y: 118 };
const DOCK_S: Point = { x: 242, y: 216 };
const LIGHTHOUSE = { x: 468, y: 266 };
const LAMPS: Point[] = [
  { x: 170, y: 98 },
  { x: 322, y: 98 },
  { x: 178, y: 242 },
  { x: 312, y: 244 },
  { x: 432, y: 162 },
  { x: 120, y: 122 },
];

// ------------------------------------------------------------------ Boden

function paintCobble(p: Pix, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  p.rect(x, y, w, h, H.cobble);
  for (let j = y; j < y + h; j += 4) {
    const off = ((j - y) / 4) % 2 ? 3 : 0;
    for (let i = x - off; i < x + w; i += 6) {
      const c = r() < 0.25 ? H.cobbleLight : r() < 0.15 ? shade(H.cobble, 0.88) : H.cobble;
      p.rect(i + 1, j + 1, 4, 2, c);
      p.hline(i + 1, j, 4, shade(c, 1.12));
    }
    p.hline(x, j + 3, w, H.cobbleDark);
  }
  p.speckle(x, y, w, h, H.cobbleDark, (w * h) / 40, r);
}

/** Helle Wegplatten entlang eines Polygonzugs (wie ein Gehweg über das Pflaster) */
function paintPaving(p: Pix, pts: Point[], width: number, closed = false) {
  const all = closed ? [...pts, pts[0]] : pts;
  const stamp = (c: string, rad: number) => {
    for (let i = 0; i < all.length - 1; i++) {
      const a = all[i], b = all[i + 1];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
      for (let s = 0; s <= steps; s++) {
        const t = s / Math.max(1, steps);
        p.disc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, rad, c);
      }
    }
  };
  stamp(H.paveDark, width / 2 + 1);
  stamp(H.pave, width / 2);
  // Plattenfugen
  const m = new Pix(p.w, p.h);
  for (let i = 0; i < all.length - 1; i++) {
    const a = all[i], b = all[i + 1];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let s = 0; s <= steps; s += 2) {
      const t = s / Math.max(1, steps);
      m.disc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width / 2 - 1, '#000');
    }
  }
  const r = rng(77);
  m.overlayOn(() => {
    m.rect(0, 0, m.w, m.h, H.pave);
    for (let y = 0; y < m.h; y += 5) {
      m.hline(0, y, m.w, H.paveDark);
      for (let x = (y / 5) % 2 ? 0 : 4; x < m.w; x += 8) m.vline(x, y, 5, H.paveDark);
    }
    m.speckle(0, 0, m.w, m.h, H.paveLight, (m.w * m.h) / 30, r);
  });
  p.draw(m, 0, 0);
}

function paintWaterNight(p: Pix, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  for (let j = 0; j < h; j++) p.hline(x, y + j, w, j < 6 ? H.waterDeep : (j + Math.floor(j / 9)) % 7 === 0 ? shade(H.water, 1.06) : H.water);
  for (let i = 0; i < (w * h) / 55; i++) {
    const wx = x + Math.floor(r() * w);
    const wy = y + 4 + Math.floor(r() * (h - 4));
    p.hline(wx, wy, 2 + Math.floor(r() * 5), r() < 0.7 ? H.waterHi : H.waterGlint);
  }
}

/** Gelbe Lichtstreifen im Wasser unter einer Laterne */
function reflection(p: Pix, x: number, y0: number, len: number, seed: number) {
  const r = rng(seed);
  for (let j = 0; j < len; j += 2) {
    const w = 1 + Math.floor(r() * 4);
    p.hline(Math.round(x - w / 2 + (r() - 0.5) * 3), y0 + j, w, j < len / 2 ? 'rgba(255,215,122,0.75)' : 'rgba(255,215,122,0.4)');
  }
}

/** Lagerhallen oben (der Großteil liegt unter der Kopfzeile – Tore und Rampe schauen darunter hervor) */
function paintWarehouses(p: Pix) {
  const r = rng(808);
  let x = -8;
  let k = 0;
  while (x < 480) {
    const w = 62 + Math.floor(r() * 26);
    const top = 16 + Math.floor(r() * 12);
    const base = 70;
    const brick = k % 2 ? H.brick : shade(H.brick, 0.86);
    // Giebeldach
    for (let y = top - 10; y < top; y++) {
      const inset = Math.round(((top - y) / 10) * (w / 2));
      p.hline(x + inset, y, w - inset * 2, H.roof);
    }
    p.hline(x, top - 1, w, H.roofLight);
    p.rect(x, top, w, base - top, brick);
    for (let y = top + 2; y < base; y += 3) {
      p.hline(x, y, w, H.brickDark);
      for (let i = x + ((y >> 1) % 2) * 3; i < x + w; i += 6) p.px(i, y + 1, H.brickDark);
    }
    p.speckle(x, top, w, base - top, H.brickLight, w, r);
    // Fenster oben (einige erleuchtet) und großes Tor unten
    for (let wx = x + 8; wx < x + w - 10; wx += 14) {
      const lit = r() < 0.45;
      p.rect(wx, top + 6, 6, 5, lit ? H.lamp : '#1b1c2c').hline(wx, top + 5, 6, H.brickDark);
      if (lit) p.px(wx + 1, top + 6, H.lampHot);
    }
    const dw = Math.min(26, w - 24);
    const dx = x + Math.round((w - dw) / 2);
    p.rect(dx - 1, base - 20, dw + 2, 20, H.woodDark);
    p.rect(dx, base - 19, dw, 19, H.wood);
    for (let i = dx + 3; i < dx + dw; i += 4) p.vline(i, base - 19, 19, H.woodDark);
    p.hline(dx, base - 10, dw, H.woodLight);
    // Hausnummer-Schild über dem Tor
    p.rect(dx + dw / 2 - 4, base - 25, 8, 4, '#d8cba4').px(dx + dw / 2 - 1, base - 24, H.brickDark).px(dx + dw / 2 + 1, base - 24, H.brickDark);
    // Fallrohr zwischen den Hallen
    p.vline(x + w - 1, top, base - top, H.roofLight);
    x += w;
    k++;
  }
  // Laderampe vor den Toren
  p.rect(0, 70, 480, 3, H.wall).hline(0, 70, 480, H.wallTop).hline(0, 73, 480, H.wallDark);
}

/** Kaimauer: helle Kante, darunter (zum Wasser hin) die dunkle Mauer, Poller in Abständen */
function paintQuayEdges(p: Pix) {
  const { x0, x1, y0, y1 } = BASIN;
  // Mauerkrone rundherum
  p.rect(x0 - 3, y0 - 3, x1 - x0 + 6, 3, H.wallTop);
  p.rect(x0 - 3, y1, x1 - x0 + 6, 3, H.wallTop);
  p.rect(x0 - 3, y0 - 3, 3, y1 - y0 + 6, H.wallTop);
  p.rect(x1, y0 - 3, 3, y1 - y0 + 6, H.wallTop);
  // Mauer unter der oberen Kante (sichtbar, weil wir schräg von vorn schauen) + seitlich ein Streifen
  p.rect(x0, y0, x1 - x0, 5, H.wall);
  for (let x = x0; x < x1; x += 7) p.vline(x, y0, 5, H.wallDark);
  p.hline(x0, y0 + 5, x1 - x0, H.wallDark);
  p.rect(x0, y0, 2, y1 - y0, H.wall).rect(x1 - 2, y0, 2, y1 - y0, H.wallDark);
  // Leitern ins Wasser
  for (const lx of [160, 380]) {
    p.vline(lx, y0, 12, H.steelDark).vline(lx + 4, y0, 12, H.steelDark);
    for (let y = y0 + 2; y < y0 + 12; y += 3) p.hline(lx, y, 5, H.steelDark);
  }
  // Poller
  const bollard = (x: number, y: number) => {
    p.rect(x - 2, y - 3, 4, 4, '#26283a').rect(x - 1, y - 4, 2, 1, '#555a72').px(x - 1, y - 3, '#6a7090');
  };
  for (let x = x0 + 20; x < x1 - 6; x += 46) {
    if (Math.abs(x - DOCK_N.x) > 14) bollard(x, y0 - 4);
    if (Math.abs(x - DOCK_S.x) > 14) bollard(x, y1 + 6);
  }
  for (let y = y0 + 24; y < y1 - 6; y += 44) {
    bollard(x0 - 5, y);
    bollard(x1 + 5, y);
  }
}

/** Holzsteg vom Kai ins Becken (Anleger) */
function paintDock(p: Pix, x: number, yFrom: number, yTo: number) {
  const y = Math.min(yFrom, yTo);
  const h = Math.abs(yTo - yFrom);
  p.rect(x - 9, y, 18, h, H.woodDark);
  for (let j = y; j < y + h; j += 3) p.hline(x - 8, j, 16, j % 2 ? H.wood : H.woodLight).hline(x - 8, j + 2, 16, H.woodDark);
  // Pfähle
  for (const px of [x - 9, x + 7]) p.rect(px, y, 2, h + 3, H.woodDark).px(px, y + h + 2, '#1b1c2c');
}

function paintSea(p: Pix) {
  const r = rng(515);
  for (let y = SEA.y0; y < 270; y++) {
    const x0 = SEA.x0 + Math.max(0, Math.round((SEA.y0 + 8 - y) * 0.8));
    p.hline(x0, y, 480 - x0, y < SEA.y0 + 3 ? H.wallTop : H.waterDeep);
  }
  for (let i = 0; i < 40; i++) p.hline(SEA.x0 + 4 + Math.floor(r() * 34), SEA.y0 + 5 + Math.floor(r() * 40), 2 + Math.floor(r() * 3), r() < 0.6 ? H.waterHi : H.waterGlint);
  // Felsen der Mole um den Leuchtturm
  for (const [x, y, rx, ry] of [[462, 262, 12, 6], [476, 258, 7, 5], [452, 268, 8, 4], [470, 268, 10, 4]]) {
    p.ellipse(x, y, rx, ry, '#2b2c3a');
    p.ellipse(x - 1, y - 1, rx - 1.5, ry - 1.5, '#4a4b5e');
    p.ellipse(x - rx * 0.35, y - ry * 0.4, rx * 0.35, ry * 0.3, '#66687e');
  }
}

function hafenBackdrop(b: BoardDef): Pix {
  const p = new Pix(480, 270);
  paintCobble(p, 0, 0, 480, 270, 91);
  paintWarehouses(p);
  const { x0, x1, y0, y1 } = BASIN;
  paintWaterNight(p, x0, y0, x1 - x0, y1 - y0, 92);
  paintSea(p);
  paintQuayEdges(p);
  paintDock(p, DOCK_N.x, y0 - 2, DOCK_N.y + 6);
  paintDock(p, DOCK_S.x, y1 + 2, DOCK_S.y - 6);
  // Laternen spiegeln sich im Becken
  for (const [i, l] of LAMPS.entries()) {
    if (l.y < y0 + 4) reflection(p, l.x, y0 + 7, 26, 300 + i);
    else if (l.y > y1 - 4) reflection(p, l.x, y1 - 26, 22, 300 + i);
  }
  reflection(p, LIGHTHOUSE.x - 14, 236, 30, 333);
  // Wege: Rundweg und Kistengasse als helle Platten
  paintPaving(p, b.loop.map((i) => b.pos[i]), 13, true);
  paintPaving(p, [b.pos[b.fork.at], ...b.fork.short.map((i) => b.pos[i]), b.pos[b.fork.merge]], 11);
  // Fischmarkt-Boden: nasse, glänzende Steine zwischen den Ständen
  const r = rng(717);
  for (let i = 0; i < 26; i++) p.hline(40 + Math.floor(r() * 44), 150 + Math.floor(r() * 86), 2, 'rgba(160,190,255,0.35)');
  return p;
}

// ------------------------------------------------------------------ Requisiten

/** Portalkran: zwei Beine, Querträger, Turm und Ausleger nach links mit Haken und Kiste */
function crane(): Pix {
  const p = new Pix(46, 96);
  const S = H.steel, D = H.steelDark;
  // Beine (Fachwerk)
  for (const lx of [6, 36]) {
    p.rect(lx, 40, 4, 56, S);
    for (let y = 44; y < 94; y += 8) p.px(lx + 1, y, D).px(lx + 2, y + 4, D);
  }
  p.rect(4, 38, 36, 5, S).hline(4, 42, 36, D);
  for (let x = 8; x < 38; x += 5) p.px(x, 40, D);
  // Turm
  p.rect(30, 8, 6, 31, S);
  for (let y = 10; y < 38; y += 4) p.hline(30, y, 6, D);
  // Führerhaus mit Licht
  p.rect(26, 28, 9, 7, '#3a3d52').rect(27, 29, 4, 3, H.lamp);
  // Ausleger
  p.rect(0, 6, 46, 4, S).hline(0, 9, 46, D);
  for (let x = 2; x < 44; x += 4) p.px(x, 7, D);
  p.rect(40, 2, 6, 4, S);
  // Seil, Haken, Kiste
  p.vline(8, 10, 22, '#2a2c3b');
  p.rect(6, 32, 5, 2, '#3d4052');
  p.rect(2, 34, 13, 9, '#3f7fbf').hline(2, 36, 13, '#2c5f94').hline(2, 39, 13, '#2c5f94');
  p.outline(H.outline);
  // Warnlicht oben
  p.px(43, 1, '#ff5a5a');
  return p;
}

/** Leuchtturm: rot-weiß gestreift, Galerie, Laternenhaus (das Licht macht der TV) */
function lighthouse(): Pix {
  const p = new Pix(18, 62);
  for (let y = 16; y < 60; y++) {
    const half = 4 + Math.round(((y - 16) / 44) * 3);
    const band = Math.floor((y - 16) / 8) % 2;
    p.hline(9 - half, y, half * 2, band ? '#e8e2d6' : '#c33a35');
    p.px(9 + half - 1, y, band ? '#bdb6a8' : '#8e2724');
  }
  p.rect(2, 58, 14, 4, '#5b5c6e');
  // Galerie + Laternenhaus
  p.rect(3, 14, 12, 2, '#2c2d3b');
  p.rect(5, 6, 8, 8, '#fff1b8').vline(7, 6, 8, '#d9c98a').vline(10, 6, 8, '#d9c98a');
  p.rect(4, 3, 10, 3, '#2c2d3b').rect(8, 0, 2, 3, '#2c2d3b');
  // Tür und Fenster
  p.rect(7, 52, 4, 6, '#3d2a22');
  p.rect(8, 34, 2, 3, '#ffd77a');
  p.outline(H.outline);
  return p;
}

/** Marktstand mit gestreifter Markise und Fisch auf Eis */
function marketStall(stripe: string): Pix {
  const p = new Pix(30, 26);
  // Pfosten
  p.rect(3, 6, 2, 20, H.woodDark).rect(25, 6, 2, 20, H.woodDark);
  // Markise
  for (let x = 1; x < 29; x++) p.vline(x, 2, 7, Math.floor((x - 1) / 4) % 2 ? '#e8e2d6' : stripe);
  for (let x = 1; x < 29; x += 4) p.px(x + 1, 9, Math.floor((x - 1) / 4) % 2 ? '#e8e2d6' : stripe);
  p.hline(1, 2, 28, shade(stripe, 1.25));
  // Tisch mit Eis und Fischen
  p.rect(2, 16, 26, 6, H.wood).hline(2, 21, 26, H.woodDark);
  p.rect(3, 14, 24, 3, '#cfe3f0');
  for (const fx of [5, 12, 19]) p.rect(fx, 13, 5, 2, '#8fa7b8').px(fx + 5, 13, '#8fa7b8').px(fx + 1, 13, '#e8f0f6').px(fx + 4, 14, '#5d7385');
  p.rect(22, 12, 4, 3, '#e07a5a').px(23, 12, '#f4a27f');
  p.outline(H.outline);
  return p;
}

/** Kistenstapel (Kistengasse) */
function crates(n: number, seed: number): Pix {
  const r = rng(seed);
  const p = new Pix(16, 6 + n * 8);
  for (let k = 0; k < n; k++) {
    const y = p.h - 8 * (k + 1) - 1;
    const x = k % 2 ? 2 : 0;
    const c = r() < 0.5 ? H.wood : '#7b5a3a';
    p.rect(x, y, 14, 8, c).hline(x, y + 3, 14, H.woodDark).vline(x + 4, y, 8, H.woodDark).vline(x + 9, y, 8, H.woodDark);
    p.hline(x, y, 14, shade(c, 1.2));
  }
  p.outline(H.outline);
  return p;
}

/** Fischkiste mit Eis */
function fishBox(): Pix {
  const p = new Pix(12, 6);
  p.rect(0, 1, 12, 5, H.woodLight).hline(0, 3, 12, H.woodDark);
  p.rect(1, 0, 10, 2, '#cfe3f0').px(3, 0, '#8fa7b8').px(4, 0, '#8fa7b8').px(8, 0, '#8fa7b8');
  p.outline(H.outline);
  return p;
}

/** Laterne (der Schein kommt am TV als Glow dazu) */
function lamp(): Pix {
  const p = new Pix(7, 24);
  p.rect(3, 6, 1, 17, '#22232f').rect(2, 22, 3, 2, '#22232f');
  p.rect(1, 1, 5, 5, '#22232f').rect(2, 2, 3, 3, H.lamp).px(3, 2, H.lampHot);
  p.px(3, 0, '#22232f');
  return p;
}

/** Fischkutter von der Seite (liegt im Becken) */
function cutter(): Pix {
  const p = new Pix(46, 30);
  // Rumpf
  for (let y = 18; y < 28; y++) {
    const inset = Math.max(0, y - 22);
    p.hline(2 + inset * 2 + (y < 20 ? 0 : 1), y, 42 - inset * 3, y < 21 ? '#2f6f8a' : '#24566c');
  }
  p.hline(2, 18, 42, '#e8e2d6').hline(3, 22, 40, '#c33a35');
  // Steuerhaus, Mast
  p.rect(26, 8, 11, 10, '#e8e2d6').rect(28, 10, 3, 3, H.lamp).rect(33, 10, 3, 3, H.lamp);
  p.rect(25, 6, 13, 2, '#c33a35');
  p.vline(14, 0, 18, '#3a3d52');
  p.hline(8, 4, 12, '#3a3d52');
  p.outline(H.outline);
  p.px(14, 0, '#7fd47f');
  return p;
}

/** Ruderboot */
function rowboat(): Pix {
  const p = new Pix(24, 8);
  for (let y = 2; y < 7; y++) p.hline(1 + (y - 2), y, 22 - (y - 2) * 2, y < 4 ? '#8c6646' : '#6e4b33');
  p.hline(4, 3, 16, '#4b3223').vline(11, 2, 3, '#4b3223');
  p.outline(H.outline);
  return p;
}

/** Fähre (Draufsicht schräg): weißer Rumpf, rotes Band, Brücke mit Licht – fährt am TV übers Becken */
export function hafenFerry(): Pix {
  const p = new Pix(34, 20);
  for (let y = 9; y < 18; y++) {
    const inset = Math.max(0, y - 14);
    p.hline(1 + inset * 2, y, 32 - inset * 4, y < 12 ? '#e8e2d6' : '#2f3c66');
  }
  p.hline(1, 12, 32, '#c33a35');
  p.rect(10, 3, 14, 6, '#e8e2d6').rect(12, 4, 3, 2, H.lamp).rect(16, 4, 3, 2, H.lamp).rect(20, 4, 3, 2, H.lamp);
  p.rect(9, 2, 16, 1, '#c33a35');
  p.rect(16, 0, 2, 2, '#2c2d3b');
  p.outline(H.outline);
  return p;
}

// ------------------------------------------------------------------ Kulisse

export function hafenScenery(b: BoardDef): BoardScenery {
  const props: SceneryProp[] = [
    { key: 'hafen_crane', make: crane, x: 458, y: 98 },
    { key: 'hafen_lighthouse', make: lighthouse, x: LIGHTHOUSE.x, y: LIGHTHOUSE.y },
    { key: 'hafen_stall_a', make: () => marketStall('#3f7fbf'), x: 58, y: 230 },
    { key: 'hafen_stall_b', make: () => marketStall('#c33a35'), x: 56, y: 190 },
    { key: 'hafen_fish_a', make: fishBox, x: 80, y: 236 },
    { key: 'hafen_fish_b', make: fishBox, x: 36, y: 214 },
    { key: 'hafen_crates_a', make: () => crates(2, 3), x: 118, y: 234 },
    { key: 'hafen_crates_b', make: () => crates(3, 4), x: 118, y: 192 },
    { key: 'hafen_crates_c', make: () => crates(1, 5), x: 78, y: 152 },
    { key: 'hafen_cutter', make: cutter, x: 178, y: 229, depth: 150 },
    { key: 'hafen_rowboat', make: rowboat, x: 396, y: 224, depth: 150 },
    { key: 'hafen_ferry', make: hafenFerry, x: DOCK_N.x, y: DOCK_N.y + 8, depth: 150 },
    ...LAMPS.map((l, i) => ({ key: `hafen_lamp_${i}`, make: lamp, x: l.x, y: l.y })),
  ];
  return {
    backdrop: () => hafenBackdrop(b),
    props,
    labels: [{ x: 128, y: 148, text: 'Kistengasse', color: '#d8d2c0', angle: -90 }],
    night: true,
    sunX: 438,
    lights: [],
    glows: [
      ...LAMPS.map((l) => ({ x: l.x, y: l.y - 20, r: 11, color: 0xffd77a })),
      { x: LIGHTHOUSE.x, y: LIGHTHOUSE.y - 52, r: 14, color: 0xfff1b8 },
      { x: 460, y: 26, r: 5, color: 0xff5a5a },
      { x: 187, y: 210, r: 5, color: 0xffd77a },
    ],
    stars: [[8, 6], [24, 14], [446, 34], [470, 8], [432, 4]],
    ride: 'boat',
    anchors: { [b.teleport.fields[0]]: DOCK_N, [b.teleport.fields[1]]: DOCK_S },
    vehicle: hafenFerry,
    stationColor: 0x2f6f8a,
    beacon: { x: LIGHTHOUSE.x, y: LIGHTHOUSE.y - 52 },
  };
}
