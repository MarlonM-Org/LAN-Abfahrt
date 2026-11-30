/**
 * Ententeich-Kulisse: Schilfteich im Morgennebel.
 * Hinten Sonnenaufgang in Rosa/Grau über Hügeln und Waldrand, am anderen Ufer ein Hochsitz in einer
 * Lichtung und ein Bootshaus auf Stelzen, links und rechts Trauerweiden auf kleinen Uferzungen.
 * Davor dunkelgrünes Wasser mit Spiegelbild, Sonnenglitzern und Seerosen; vorne ein Ufer mit
 * Schilfgürtel (daraus steigen die Enten auf) und rechts unten ein Holzsteg – außerhalb der
 * Enten-Startzone und unter der Rangliste.
 *
 * Die Spielgeometrie (Schilfkante, Wasserbereich der Angler, Flugbahnen) kommt aus `ENTEN` in
 * `shared/games.ts` und `server/enten.ts` – hier wird nur gemalt. Bewegte Teile (Nebelschwaden,
 * wiegendes Schilf, Libellen, der lachende Frosch) legt `EntenScene` als eigene Sprites an.
 * Die Kulisse ist bewusst blass und dunstig, damit die Vögel mit ihrer dunklen Kontur davor klar
 * herausstechen.
 */
import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { paintSky } from './ground';

export const TEICH = {
  /** Wasserlinie am anderen Ufer */
  HORIZON: 112,
  /** Vorderes Ufer mit Schilfgürtel */
  SHORE: 230,
};

/** Wasser ab hier (eine Zeile unter dem Uferstreifen am anderen Ufer) */
const WATER_TOP = TEICH.HORIZON + 2;
/** Sonne (Mitte), halb hinter den Hügeln */
const SUN = { x: 318, y: 97 };
/** Lichtung für den Hochsitz */
const CLEARING = { from: 120, to: 156 };
/** Bootshaus (links, rechts) */
const BOATHOUSE = { x0: 206, x1: 246 };
/** Rechtes Ende des vorderen Ufers – dahinter geht der Teich bis vorne, der Steg steht im Wasser */
const BANK_END = 384;

const SKY = ['#a3a2bb', '#b4adc4', '#c6b2c5', '#d8b6c0', '#e8bebd', '#f2cbbd', '#f7dac6'];
const WATER = ['#4a6356', '#425b4d', '#3a5345', '#334b3e', '#2d4437', '#273d31', '#22362b'];
const FOREST = { base: '#4f5f5c', dark: '#43524f', lit: '#7b7680' };
const WILLOW = { dark: '#4d6650', mid: '#5f7a5f', lit: '#7f9a78', tip: '#9ab08c', bark: '#4a3e38', barkLit: '#6a5a4e' };
const BANK = { base: '#3c4a2c', light: '#4a5a34', dark: '#323f26', mud: '#4b3f30', edge: '#262e22' };
const WOOD = { top: '#8b6c55', lit: '#a5876c', gap: '#4f3d31', side: '#5e4636', post: '#3f3029' };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Dunkelgrünes Wasser: nach vorne dunkler, Übergänge gerastert */
function waterAt(x: number, y: number): string {
  const t = clamp((y - WATER_TOP) / (TEICH.SHORE - WATER_TOP), 0, 0.999);
  const f = t * (WATER.length - 1);
  const k = Math.floor(f);
  const d = f - k + ((x + y) & 1 ? 0.16 : -0.16);
  return WATER[Math.min(WATER.length - 1, d > 0.5 ? k + 1 : k)];
}

/** Vorderes Ufer: Oberkante (rechts biegt es nach vorne weg) */
function bankTop(x: number): number {
  const wob = Math.round(Math.sin(x / 23) * 1.5 + Math.sin(x / 7.3) * 0.8);
  if (x < 336) return TEICH.SHORE + wob;
  const t = (x - 336) / (BANK_END - 336);
  return TEICH.SHORE + wob + Math.round(t * t * 44);
}

// ------------------------------------------------------------------ Hintergrund

export function paintTeich(p: Pix, w: number, h: number) {
  paintSky(p, 0, 0, w, WATER_TOP, SKY);
  paintClouds(p);
  paintSun(p);
  paintHills(p, w);
  paintForest(p, w);
  paintHochsitz(p, 138, TEICH.HORIZON);
  haze(p, w, 100, WATER_TOP, 0.06, 0.4);
  paintBoathouse(p);
  paintFarBank(p, w);
  paintWater(p, w, h);
  paintLilies(p);
  paintWillow(p, 0, 156, 1, 4711);
  paintWillow(p, w, 152, -1, 4712);
  paintFrontBank(p, w, h);
  paintJetty(p);
}

/** Himmelsfarbe auf Höhe y (für Wolken) */
function skyAt(y: number): string {
  return SKY[clamp(Math.round((y / WATER_TOP) * (SKY.length - 1)), 0, SKY.length - 1)];
}

/** Lange, flache Morgenwolken mit rosa angestrahlter Unterkante */
function paintClouds(p: Pix) {
  for (const [cx, cy, len] of [
    [92, 22, 74],
    [214, 33, 96],
    [372, 16, 62],
    [150, 57, 52],
    [282, 66, 76],
    [430, 46, 44],
    [30, 74, 40],
  ]) {
    const r = rng(cx * 31 + cy);
    const body = shade(skyAt(cy), 1.16);
    const top = shade(skyAt(cy), 1.07);
    const lit = shade('#f7cfc0', 1 + (cy / 80) * 0.08);
    const rows: [number, number, string][] = [
      [0, 12 + r() * 8, top],
      [1, 4 + r() * 5, body],
      [2, r() * 2, body],
      [3, 2 + r() * 4, body],
      [4, 7 + r() * 6, lit],
      [5, 16 + r() * 8, lit],
    ];
    for (const [k, inset, col] of rows) {
      const off = Math.round((r() - 0.5) * 6);
      p.hline(cx - len / 2 + inset + off, cy + k, len - inset * 2, col);
    }
    // ein paar Fetzen daneben
    p.hline(cx + len / 2 + 4, cy + 2, 6 + r() * 8, body);
    p.hline(cx - len / 2 - 12, cy + 3, 5 + r() * 6, lit);
  }
}

function paintSun(p: Pix) {
  p.disc(SUN.x, SUN.y, 36, 'rgba(255,214,190,0.10)');
  p.disc(SUN.x, SUN.y, 27, 'rgba(255,220,196,0.14)');
  p.disc(SUN.x, SUN.y, 19, 'rgba(255,228,206,0.22)');
  p.disc(SUN.x, SUN.y, 13, '#f9d6bf');
  p.disc(SUN.x, SUN.y, 11, '#fde4cf');
  p.disc(SUN.x - 1, SUN.y - 1, 8, '#fff2e2');
}

/** Zwei Hügelketten, die hintere fast so blass wie der Himmel */
function paintHills(p: Pix, w: number) {
  const layers: [number, (x: number) => number, string, string][] = [
    [0, (x) => 82 + Math.sin(x / 37) * 5 + Math.sin(x / 13 + 1) * 2 + Math.sin(x / 71 + 2) * 4, '#b9a6bc', '#cbb6c6'],
    [1, (x) => 93 + Math.sin(x / 29 + 2) * 4 + Math.sin(x / 9) * 1.2 + Math.sin(x / 61) * 3, '#978aa6', '#ad9fb5'],
  ];
  for (const [, ridge, col, rim] of layers) {
    for (let x = 0; x < w; x++) {
      const top = Math.round(ridge(x));
      p.vline(x, top, WATER_TOP - top, col);
      // Kante zur Sonne hin heller
      if (Math.abs(x - SUN.x) < 70 || (x + top) % 3 === 0) p.px(x, top, rim);
    }
  }
  haze(p, w, 86, 104, 0.04, 0.22);
}

/** Waldrand: Fichten und Laubbäume als dunstige Silhouette, Lücke für die Lichtung mit Hochsitz */
function paintForest(p: Pix, w: number) {
  const r = rng(5150);
  let x = -6;
  while (x < w + 6) {
    const inClearing = x > CLEARING.from && x < CLEARING.to;
    const spruce = r() < 0.6;
    const hgt = Math.round((inClearing ? 3 : 9) + r() * (inClearing ? 3 : 11) + (x > 250 && x < 300 ? 4 : 0));
    const col = r() < 0.5 ? FOREST.base : FOREST.dark;
    const foot = TEICH.HORIZON + 1;
    const lit = x < SUN.x ? 1 : -1;
    if (spruce) {
      for (let i = 0; i < hgt; i++) {
        const tier = (i % 4) / 4;
        const hw = Math.round((i / hgt) * hgt * 0.32 + tier * 1.5);
        p.hline(x - hw, foot - hgt + i, hw * 2 + 1, col);
        if (i > 1 && Math.abs(x - SUN.x) < 120) p.px(x + lit * hw, foot - hgt + i, FOREST.lit);
      }
      p.px(x, foot - hgt - 1, col);
    } else {
      const rx = 3.5 + r() * 3;
      p.ellipse(x, foot - hgt / 2 - 1, rx, hgt / 2 + 1, col);
      p.vline(x, foot - 3, 3, FOREST.dark);
      if (Math.abs(x - SUN.x) < 120) p.px(x + lit * Math.round(rx - 1), foot - hgt + 2, FOREST.lit);
    }
    x += 4 + Math.round(r() * 5);
  }
}

/** Hochsitz in der Lichtung am Waldrand (Leiter, Kanzel mit Pultdach) */
function paintHochsitz(p: Pix, cx: number, foot: number) {
  const post = '#5a4a4a';
  const cabin = '#6e5a56';
  const dark = '#2f2832';
  // Beine (leicht gespreizt) mit Querstreben
  for (let i = 0; i < 22; i++) {
    const spread = Math.round((i / 22) * 3);
    p.px(cx - 4 - spread, foot - 22 + i, post).px(cx + 4 + spread, foot - 22 + i, post);
  }
  for (const y of [foot - 16, foot - 9]) p.hline(cx - 5, y, 11, post);
  // Leiter davor
  for (let i = 0; i < 16; i++) p.px(cx - 2 - Math.round(i / 6), foot - 16 + i, '#6b5852').px(cx + 2 - Math.round(i / 6), foot - 16 + i, '#6b5852');
  for (let y = foot - 14; y < foot; y += 3) p.hline(cx - 2 - Math.round((y - foot + 16) / 6), y, 5, '#6b5852');
  // Kanzel
  p.rect(cx - 7, foot - 31, 15, 9, cabin);
  p.rect(cx - 5, foot - 29, 11, 3, dark);
  p.hline(cx - 7, foot - 22, 15, '#4a3c3c');
  // Dach
  p.hline(cx - 9, foot - 33, 19, '#4a3c40').hline(cx - 8, foot - 34, 17, '#4a3c40').hline(cx - 7, foot - 35, 14, '#5c4a50');
}

/** Dunst: halbtransparente Zeilen, nach unten dichter */
function haze(p: Pix, w: number, y0: number, y1: number, a0: number, a1: number) {
  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / Math.max(1, y1 - y0 - 1);
    p.hline(0, y, w, `rgba(240,220,224,${(a0 + (a1 - a0) * t).toFixed(3)})`);
  }
}

/** Bootshaus auf Stelzen am anderen Ufer, Fenster mit Licht */
function paintBoathouse(p: Pix) {
  const { x0, x1 } = BOATHOUSE;
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const base = TEICH.HORIZON + 1;
  // Schatten unterm Haus, Stelzen
  p.rect(x0 - 1, base - 2, w + 2, 4, '#33423c');
  for (const sx of [x0 + 2, x0 + 10, x1 - 11, x1 - 3]) p.vline(sx, base - 2, 5, '#3e3236');
  // Wand mit senkrechten Brettern
  p.rect(x0, base - 15, w, 13, '#7d6458');
  for (let x = x0 + 2; x < x1; x += 4) p.vline(x, base - 15, 13, '#6a5248');
  p.hline(x0, base - 3, w, '#5a443c');
  // Bootstor (offen, dunkel) mit Rundbogen
  p.rect(cx - 8, base - 11, 16, 12, '#2a2430');
  p.hline(cx - 7, base, 14, '#4a5a52');
  p.hline(cx - 6, base - 12, 12, '#2a2430');
  p.hline(cx - 9, base - 12, 1, '#5a443c');
  // Fenster mit warmem Licht
  p.rect(x0 + 3, base - 12, 4, 3, '#f4c98a').px(x0 + 3, base - 12, '#ffe2b0');
  p.rect(x1 - 7, base - 12, 4, 3, '#f4c98a');
  // Satteldach mit Überstand
  for (let i = 0; i < 11; i++) {
    const hw = Math.round(3 + i * 2.2);
    p.hline(cx - hw, base - 26 + i, hw * 2, i < 1 ? '#3e3240' : '#544450');
    p.px(cx + hw - 1, base - 26 + i, '#8c7480');
  }
  p.hline(cx - 26, base - 15, 52, '#3e3240');
}

/** Uferstreifen am anderen Ufer mit Schilfspitzen */
function paintFarBank(p: Pix, w: number) {
  const r = rng(6060);
  for (let x = 0; x < w; x++) {
    const door = x > BOATHOUSE.x0 + 10 && x < BOATHOUSE.x1 - 10;
    if (door) continue;
    p.vline(x, TEICH.HORIZON - 1, 3, (x * 7) % 5 === 0 ? '#566552' : '#45523f');
    // Schilfspitzen in Grüppchen
    if (r() < (Math.sin(x / 9) > 0 ? 0.42 : 0.12)) {
      const hgt = 1 + Math.floor(r() * 6);
      p.vline(x, TEICH.HORIZON - 1 - hgt, hgt, r() < 0.5 ? '#4f5d47' : '#5f6c54');
    }
  }
}

/** Wasser: oben Spiegelbild von Wald, Bootshaus und Sonne, nach vorne dunkelgrün */
function paintWater(p: Pix, w: number, h: number) {
  const R = 40;
  const src = p.g.getImageData(0, 0, w, WATER_TOP).data;
  const img = p.g.getImageData(0, WATER_TOP, w, R);
  const d = img.data;
  for (let j = 0; j < R; j++) {
    const y = WATER_TOP + j;
    const sy = WATER_TOP - 1 - j;
    const wob = j < 3 ? 0 : Math.round(Math.sin(j * 1.9) * Math.min(2, j / 8));
    const m = 0.24 + 0.76 * Math.pow(j / R, 1.25);
    // Wellen brechen das Spiegelbild in waagerechte Streifen
    const rr = rng(900 + j);
    let seg = 0;
    let strong = false;
    for (let x = 0; x < w; x++) {
      if (seg-- <= 0) {
        seg = 4 + Math.floor(rr() * 18);
        strong = rr() < 0.3;
      }
      const sx = clamp(x + wob, 0, w - 1);
      const si = (sy * w + sx) * 4;
      const [wr, wg, wb] = rgb(waterAt(x, y));
      const mm = strong ? Math.min(1, m + 0.22) : m;
      const sr = src[si] * 0.7;
      const sg = src[si + 1] * 0.74 + 8;
      const sb = src[si + 2] * 0.68;
      const di = (j * w + x) * 4;
      d[di] = sr + (wr - sr) * mm;
      d[di + 1] = sg + (wg - sg) * mm;
      d[di + 2] = sb + (wb - sb) * mm;
      d[di + 3] = 255;
    }
  }
  p.g.putImageData(img, 0, WATER_TOP);
  for (let y = WATER_TOP + R; y < h; y++) for (let x = 0; x < w; x++) p.px(x, y, waterAt(x, y));

  const r = rng(7070);
  // feine Wellenlinien
  for (let i = 0; i < 520; i++) {
    const y = WATER_TOP + 4 + Math.floor(r() * (h - WATER_TOP - 4));
    const x = Math.floor(r() * w);
    const near = (y - WATER_TOP) / (TEICH.SHORE - WATER_TOP);
    const col = r() < 0.58 ? (near < 0.3 ? '#7c8584' : '#557262') : '#1d3127';
    p.hline(x, y, 2 + Math.floor(r() * (3 + near * 4)), col);
  }
  // Sonnenglitzern unter der Sonne
  for (let y = WATER_TOP; y < WATER_TOP + 62; y++) {
    const t = (y - WATER_TOP) / 62;
    if (r() > 0.92 - t * 0.6) continue;
    const spread = 6 + t * 26;
    for (let k = 0; k < (t < 0.4 ? 2 : 1); k++) {
      const x = SUN.x + (r() - 0.5) * 2 * spread;
      p.hline(x, y, 2 + r() * (6 - t * 3), r() < 0.55 ? '#f6d2bc' : '#e2aca6');
    }
  }
}

/** Seerosen: Blätter mit Kerbe, ein paar weiß-rosa Blüten; hinten kleiner */
function paintLilies(p: Pix) {
  const pads: [number, number, boolean][] = [
    [44, 166, true],
    [57, 173, false],
    [33, 178, false],
    [118, 140, false],
    [128, 145, true],
    [262, 150, false],
    [338, 158, true],
    [352, 164, false],
    [368, 171, false],
    [176, 206, true],
    [192, 212, false],
    [292, 200, false],
    [306, 207, true],
    [86, 214, false],
    [228, 132, false],
  ];
  for (const [x, y, flower] of pads) {
    const s = 0.55 + ((y - WATER_TOP) / (TEICH.SHORE - WATER_TOP)) * 0.7;
    const rx = 6 * s;
    const ry = Math.max(1.4, 2.3 * s);
    p.hline(x - rx * 0.7, y + Math.ceil(ry), rx * 1.4, '#1a2b20');
    p.ellipse(x, y, rx, ry, '#3f6c34');
    p.ellipse(x - 0.5, y - 0.4, rx * 0.8, ry * 0.6, '#55853f');
    // Kerbe
    for (let k = 1; k <= Math.round(rx); k++) p.px(x + k, Math.round(y), waterAt(x + k, y));
    if (flower) {
      const fy = Math.round(y - ry);
      p.px(x - 1, fy, '#f2eaf0').px(x + 1, fy, '#f2eaf0').px(x, fy - 1, '#f8f2f6');
      p.px(x - 2, fy + 1, '#e7a3bd').px(x + 2, fy + 1, '#e7a3bd');
      p.px(x, fy, '#f2c94a');
    }
  }
}

/** Trauerweide auf einer Uferzunge am Bildrand (dir = 1 links, −1 rechts) */
function paintWillow(p: Pix, edge: number, baseY: number, dir: 1 | -1, seed: number) {
  const r = rng(seed);
  const X = (dx: number) => edge + dir * dx;
  // Uferzunge
  for (let y = TEICH.HORIZON; y < baseY + 6; y++) {
    const reach = Math.round(4 + (y - TEICH.HORIZON) * 0.62);
    for (let dx = 0; dx < reach; dx++) {
      const col = dx === reach - 1 ? BANK.edge : dx === reach - 2 || y === TEICH.HORIZON ? '#5a6c4a' : (dx + y) % 3 ? '#46563e' : '#4e5f44';
      p.px(X(dx), y, col);
    }
  }
  // Stamm, zur Teichmitte geneigt
  const H = 80;
  for (let i = 0; i <= H; i++) {
    const t = i / H;
    const sx = 16 + 14 * t * t;
    const wid = Math.round(6 - 3 * t);
    for (let k = 0; k < wid; k++) p.px(X(sx - wid / 2 + k), baseY - i, k === (dir > 0 ? wid - 1 : 0) ? WILLOW.barkLit : WILLOW.bark);
  }
  // Krone als flache Kuppel
  const cx = 34;
  const cy = baseY - H + 4;
  p.ellipse(X(cx), cy, 44, 14, WILLOW.dark);
  p.ellipse(X(cx + 2), cy - 3, 40, 10, WILLOW.mid);
  // unruhige Oberkante aus kleinen Laubballen
  for (let i = 0; i < 9; i++) {
    const bx = cx - 34 + i * 8.5 + (r() - 0.5) * 4;
    const u = (bx - cx) / 44;
    p.ellipse(X(bx), cy - 9 + u * u * 9 + r() * 2, 5 + r() * 3, 3 + r() * 1.5, i % 2 ? WILLOW.mid : WILLOW.dark);
  }
  for (let i = 0; i < 160; i++) {
    const a = r() * Math.PI;
    const px = cx + 2 + Math.cos(a) * 38 * r();
    const py = cy - 3 - Math.sin(a) * 9 * r();
    p.px(X(px), py, r() < 0.5 ? WILLOW.lit : WILLOW.tip);
  }
  // Hängende Ruten
  for (let i = 0; i < 110; i++) {
    const dx = (r() * 2 - 1) * 46;
    const u = dx / 46;
    const y0 = cy - 6 + u * u * 12 + r() * 4;
    const len = 34 + r() * 46 * (1 - Math.abs(u) * 0.35);
    const roll = r();
    const col = roll < 0.3 ? WILLOW.lit : roll < 0.65 ? WILLOW.mid : WILLOW.dark;
    for (let k = 0; k < len; k++) {
      const x = cx + dx + Math.sin(k / 13 + i) * 1.1 + k * 0.06;
      const y = y0 + k;
      if (y >= baseY + 2) break;
      p.px(X(x), y, col);
      if (k % 4 === 2 && r() < 0.55) p.px(X(x + (r() < 0.5 ? -1 : 1)), y, k > len * 0.6 ? WILLOW.tip : shade(col, 1.12));
    }
  }
}

/** Vorderes Ufer mit dichtem Schilfgürtel (hinter den Enten) */
function paintFrontBank(p: Pix, w: number, h: number) {
  const r = rng(8080);
  for (let x = 0; x < BANK_END; x++) {
    const top = bankTop(x);
    if (top >= h) continue;
    p.px(x, top, BANK.edge).px(x, top + 1, (x & 1) === 0 ? '#2e3828' : BANK.edge);
    for (let y = top + 2; y < h; y++) {
      const n = (x * 13 + y * 7) % 11;
      p.px(x, y, n < 2 ? BANK.light : n > 8 ? BANK.dark : BANK.base);
    }
  }
  // Schlammflecken und Kiesel
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(r() * (BANK_END - 30));
    const y = bankTop(x) + 6 + Math.floor(r() * 30);
    if (y > h - 2) continue;
    if (r() < 0.6) p.ellipse(x, y, 3 + r() * 4, 1.2, BANK.mud);
    else p.rect(x, y, 2, 1, '#6b6a64').px(x, y - 1, '#85837b');
  }
  // Schilfgürtel hinten (gemalt): dichte Halme, ab und zu ein Rohrkolben
  const cols = ['#3d5a30', '#4a6936', '#587a40', '#41603a'];
  for (let x = 1; x < BANK_END - 6; x += 2) {
    for (let k = 0; k < 2; k++) {
      const bx = x + (r() - 0.5) * 2;
      const foot = bankTop(Math.floor(bx)) + 8 + Math.floor(r() * 4);
      const hgt = 10 + r() * 18;
      const lean = (r() - 0.5) * 6;
      const col = cols[Math.floor(r() * cols.length)];
      for (let i = 0; i < hgt; i++) {
        const t = i / hgt;
        p.px(bx + lean * t * t, foot - i, col);
      }
      if (r() < 0.05) p.rect(bx + lean - 1, foot - hgt - 4, 2, 5, '#5a3a24').px(bx + lean, foot - hgt - 6, col);
    }
  }
}

/** Holzsteg rechts unten: führt in Perspektive aufs Wasser, Pfähle mit Spiegelung */
function paintJetty(p: Pix) {
  const yFar = 220;
  const yNear = 270;
  const edgeL = (y: number) => 368 + ((y - yFar) / (yNear - yFar)) * 32;
  const edgeR = (y: number) => 423 + ((y - yFar) / (yNear - yFar)) * 57;
  // Pfähle unter dem Steg (mit Spiegelbild)
  for (const [x, y] of [
    [369, 223],
    [421, 223],
    [380, 243],
  ]) {
    p.rect(x, y, 2, 12, WOOD.post);
    for (let k = 0; k < 6; k++) p.px(x + (k % 2), y + 13 + k * 2, '#1b2a21');
    p.hline(x - 2, y + 11, 6, '#6d8b7a');
  }
  // Seitenfläche links
  for (let y = yFar; y < yNear; y++) p.hline(edgeL(y) - 1, y + 2, 3, WOOD.side);
  // Stirnseite vorne am Ende
  p.rect(edgeL(yFar), yFar, edgeR(yFar) - edgeL(yFar), 3, WOOD.side);
  // Bretter quer, nach vorne breiter
  let y = yFar;
  let i = 0;
  while (y < yNear) {
    const step = Math.round(2 + (y - yFar) / 11);
    for (let k = 0; k < step && y + k < yNear; k++) {
      const yy = y + k;
      const l = Math.round(edgeL(yy));
      const rr = Math.round(edgeR(yy));
      p.hline(l, yy, rr - l, k === 0 ? WOOD.gap : k === 1 ? WOOD.lit : (i * 5 + k) % 7 === 0 ? shade(WOOD.top, 0.92) : WOOD.top);
    }
    y += step;
    i++;
  }
  // Längsbalken-Nägel
  for (let yy = yFar + 2; yy < yNear; yy += 6) {
    p.px(edgeL(yy) + 2, yy, WOOD.gap).px(edgeR(yy) - 3, yy, WOOD.gap);
  }
  // Pfosten am Stegende mit Laterne
  p.rect(366, 208, 3, 14, WOOD.post).rect(421, 210, 3, 12, WOOD.post);
  p.rect(420, 204, 5, 6, '#3a2c26').rect(421, 205, 3, 4, '#f4c98a').px(422, 205, '#fff0c8');
  p.hline(420, 203, 5, '#2a201c');
}

// ------------------------------------------------------------------ bewegte Teile (für EntenScene)

/** Schilf-Büschel vorne mit Rohrkolben; `sway` = Wind (−1, 0, 1), gleicher Seed → gleiche Halme */
export function frontReeds(seed: number, sway: -1 | 0 | 1): Pix {
  const W = 64;
  const H = 68;
  const p = new Pix(W, H);
  const r = rng(seed);
  const cols = ['#2f5a2c', '#3d6c34', '#4d7f3c', '#5f8f48', '#3a6232', '#6e8a46'];
  const stalks = Array.from({ length: 22 }, () => {
    const bx = 5 + r() * (W - 10);
    const hgt = 20 + r() * 36;
    return {
      bx,
      hgt,
      lean: (r() - 0.5) * 12,
      col: cols[Math.floor(r() * cols.length)],
      wide: r() < 0.4,
      cat: hgt > 42 && r() < 0.32,
    };
  });
  const bend = sway * 2.4;
  for (const s of stalks) {
    for (let y = 0; y < s.hgt; y++) {
      const t = y / s.hgt;
      p.rect(s.bx + (s.lean + bend) * t * t, H - 2 - y, s.wide && t < 0.65 ? 2 : 1, 1, s.col);
    }
    if (s.cat) {
      const tx = Math.round(s.bx + s.lean + bend);
      const ty = Math.round(H - 2 - s.hgt);
      p.rect(tx - 1, ty - 7, 3, 8, '#5e3a20').px(tx - 1, ty - 6, '#8a5a32').px(tx - 1, ty - 5, '#7a4a28');
      p.vline(tx, ty - 11, 4, '#4a6a34');
    }
  }
  p.outline(C.outline);
  return p;
}

/** Nebelschwade: weiche, halbtransparente Bahn (wird in der Szene langsam verschoben) */
export function mistPix(seed: number, w: number, h: number): Pix {
  const p = new Pix(w, h);
  const r = rng(seed);
  // viele schwache Wölkchen übereinander → weicher Rand, dichter Kern
  for (let i = 0; i < 26; i++) {
    const u = r() * 2 - 1;
    const cx = w / 2 + u * w * 0.4;
    const rx = w * (0.06 + r() * 0.12) * (1 - Math.abs(u) * 0.4);
    const ry = h * (0.16 + r() * 0.3) * (1 - Math.abs(u) * 0.5);
    p.ellipse(cx, h / 2 + (r() - 0.5) * h * 0.25, rx, ry, 'rgba(246,230,234,0.085)');
  }
  return p;
}

/** Libelle (Blick nach rechts), zwei Flügelstellungen */
export function dragonfly(frame: 0 | 1): Pix {
  const p = new Pix(12, 8);
  const wing = 'rgba(226,242,250,0.85)';
  if (frame === 0) {
    p.rect(5, 1, 2, 3, wing).rect(8, 1, 2, 3, wing);
  } else {
    p.hline(3, 3, 4, wing).hline(7, 3, 4, wing).hline(4, 5, 3, wing).hline(8, 5, 3, wing);
  }
  p.hline(1, 4, 6, '#2f9ab8').px(0, 4, '#1f6f88');
  p.rect(7, 3, 2, 2, '#1f6f88');
  p.px(9, 3, '#174f60').px(9, 4, '#174f60').px(10, 3, '#9be0f0');
  return p;
}

/** Frosch, der aus dem Schilf lacht (Blick nach vorn); Bild 1 = Maul offen */
export function frog(frame: 0 | 1): Pix {
  const p = new Pix(30, 22);
  const g = '#5e9a3c';
  const gd = '#3f7a2c';
  const gl = '#86bd56';
  // Hinterbeine seitlich
  p.ellipse(6, 17, 4.5, 3, gd).ellipse(23, 17, 4.5, 3, gd);
  // Körper
  p.ellipse(14.5, 14, 9, 6.5, g);
  p.overlayOn(() => {
    p.ellipse(14.5, 18, 6, 3.5, '#d2dc96');
    p.px(9, 11, gl).px(10, 10, gl).px(20, 11, gl).px(19, 10, gl);
    p.px(8, 14, gd).px(21, 15, gd).px(12, 9, gd);
  });
  // Glubschaugen
  p.disc(9, 7, 3.4, g).disc(20, 7, 3.4, g);
  p.disc(9, 6.5, 2.3, C.white).disc(20, 6.5, 2.3, C.white);
  p.rect(9, 6, 1, 2, C.outline).rect(20, 6, 1, 2, C.outline);
  if (frame === 1) {
    p.ellipse(14.5, 13.5, 5.5, 2.8, '#6a2430');
    p.hline(12, 15, 5, '#e0707a');
  } else {
    p.hline(10, 13, 10, C.outline).px(9, 12, C.outline).px(20, 12, C.outline);
  }
  // Vorderfüße
  p.rect(10, 20, 3, 1, gd).rect(17, 20, 3, 1, gd);
  p.outline(C.outline);
  return p;
}
