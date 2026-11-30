import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * SUP-Rennen: Wildwasser-Bergfluss im Tannenwald (Draufsicht, Fluss strömt nach rechts zum Ziel).
 * Farbwelt Türkis · Tannengrün · Grau – Kiesufer, Tannen, Felsen mit Gischt, Treibholz, Schilf,
 * Start am Holzsteg, Ziel am Bootshaus. Alles prozedural, dunkle Kontur wie im Rest des Spiels.
 */
export const BF = {
  deep: '#1b666b',
  mid: '#217a7b',
  water: '#2a8e8a',
  light: '#38a596',
  shallow: '#5bbda3',
  pebble: '#4aa891',
  pebbleLight: '#7fd0b5',
  streak: '#7fd3bd',
  streakLight: '#bdeedd',
  foam: '#effbf5',
  gravel: '#a7a294',
  gravelDark: '#878275',
  gravelLight: '#c8c3b4',
  gravelWet: '#706c61',
  moss: '#3b5c35',
  mossDark: '#2b4628',
  needles: '#7b5a35',
  fir: '#2e6a45',
  firDark: '#21503a',
  firDarker: '#163828',
  firLight: '#3f8756',
  firTip: '#5ea862',
  rock: '#8b8e88',
  rockDark: '#686b66',
  rockLight: '#aeb1a9',
  rockTop: '#cdd0c6',
  lichen: '#6f9a4a',
  bark: '#6e4a2c',
  barkDark: '#4e321d',
  barkLight: '#8f6640',
  endGrain: '#e0c592',
  endGrainDark: '#b8955e',
  plank: '#b08559',
  plankAlt: '#a2784d',
  plankLight: '#c79c6c',
  plankDark: '#6e4a2c',
  falun: '#a53e2f',
  falunDark: '#7c2c21',
  falunLight: '#bf5340',
  trim: '#f3efe4',
  slate: '#434851',
  slateLight: '#5b616b',
};

/** Ufer- bzw. Steg-Geometrie des Hintergrunds (Welt-Pixel) */
export interface RiverGeo {
  w: number;
  h: number;
  /** Wasserkante oben / unten (die Boards fahren dazwischen) */
  waterTop: number;
  waterBottom: number;
  /** Startsteg: Holzdeck von x 0 bis `startDock` */
  startDock: number;
  /** Ziellinie (Schachbrett) und Bootshaus-Steg ab `finishDock` */
  finish: number;
  finishDock: number;
}

/** Ufer leicht gewellt, damit die Kante nicht schnurgerade wirkt */
export const shoreTop = (g: RiverGeo, x: number) => g.waterTop + Math.round(Math.sin(x / 23) * 1.5 + Math.sin(x / 9.7) * 0.8);
export const shoreBottom = (g: RiverGeo, x: number) => g.waterBottom + Math.round(Math.sin(x / 19 + 2) * 1.5 + Math.sin(x / 8.3) * 0.8);

/** Tannengrößen (wenige, damit es nur eine Handvoll Texturen gibt) */
export const FIR_SIZES = [34, 40, 46, 54];

/** Tannen am oberen Ufer – Positionen auch für die Spiegelung im Wasser */
export function topFirs(g: RiverGeo): { x: number; h: number; seed: number }[] {
  const r = rng(4711);
  const out: { x: number; h: number; seed: number }[] = [];
  for (let x = g.startDock + 10; x < g.finishDock - 6; x += 15 + Math.floor(r() * 16)) {
    out.push({ x, h: FIR_SIZES[Math.floor(r() * FIR_SIZES.length)], seed: 1 + Math.floor(r() * 3) });
  }
  return out;
}

/** Kulisse am unteren Ufer (Vordergrund): Schilf, Steine, Treibholz – feste Positionen */
export function bottomProps(g: RiverGeo): { x: number; kind: 'schilf' | 'stein' | 'holz'; seed: number }[] {
  const r = rng(815);
  const out: { x: number; kind: 'schilf' | 'stein' | 'holz'; seed: number }[] = [];
  for (let x = g.startDock + 46; x < g.finish - 24; x += 58 + Math.floor(r() * 80)) {
    const k = r();
    out.push({ x, kind: k < 0.5 ? 'schilf' : k < 0.78 ? 'stein' : 'holz', seed: 1 + Math.floor(r() * 3) });
  }
  return out;
}

const hex2rgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** 4×4-Bayer-Matrix fürs Dithering der Tiefen-Übergänge */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Kompletter Hintergrund: Waldboden, Kiesufer, Fluss mit Tiefen, Strömung, Spiegelung, Startsteg, Ziellinie, Bootshaus-Steg */
export function paintBergfluss(p: Pix, g: RiverGeo) {
  const r = rng(1337);
  const { w, h } = g;

  // ---- Wasser: Tiefe nach Abstand zum Ufer, gedithert, mit langsamen Tiefenflecken
  const img = p.g.getImageData(0, 0, w, h);
  const cols = [BF.shallow, BF.light, BF.water, BF.mid, BF.deep].map(hex2rgb);
  const edges = [4, 13, 28, 52];
  for (let x = 0; x < w; x++) {
    const t = shoreTop(g, x);
    const b = shoreBottom(g, x);
    const wob = Math.sin(x / 97) * 6 + Math.sin(x / 41 + 1.3) * 4;
    for (let y = t; y < b; y++) {
      let d = Math.min(y - t, b - 1 - y);
      if (d > 20) d += wob;
      const dither = (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * 5;
      let k = 0;
      while (k < edges.length && d + dither >= edges[k]) k++;
      const c = cols[k];
      const i = (y * w + x) * 4;
      img.data[i] = c[0];
      img.data[i + 1] = c[1];
      img.data[i + 2] = c[2];
      img.data[i + 3] = 255;
    }
  }
  p.g.putImageData(img, 0, 0);

  // Kiesel unter Wasser im Flachen
  for (let i = 0; i < w / 3; i++) {
    const x = Math.floor(r() * w);
    const top = r() < 0.5;
    const y = top ? shoreTop(g, x) + 1 + Math.floor(r() * 9) : shoreBottom(g, x) - 2 - Math.floor(r() * 9);
    const big = r() < 0.35;
    p.rect(x, y, big ? 3 : 2, big ? 2 : 1, r() < 0.6 ? BF.pebble : BF.pebbleLight);
    if (big) p.px(x, y, BF.pebbleLight);
  }

  // Spiegelung der Berge hinter dem Wald: breite Gipfel, an der Spitze Schnee (gedithert, sehr dezent)
  const rm = rng(99);
  for (let mx = -60; mx < w; ) {
    const mw = 110 + rm() * 150;
    const mh = 30 + rm() * 16;
    for (let j = 0; j < mh; j++) {
      const half = (mw / 2) * (1 - j / mh);
      for (let k = -half; k <= half; k++) {
        const x = Math.round(mx + mw / 2 + k);
        if (x < 0 || x >= w) continue;
        const y = shoreTop(g, x) + 1 + j;
        if ((x + 2 * y) % 4 !== 0) continue;
        p.px(x, y, j > mh * 0.72 ? 'rgba(236,250,248,0.45)' : 'rgba(150,196,206,0.28)');
      }
    }
    mx += mw * 0.55 + rm() * 50;
  }

  // Spiegelung der Ufertannen (gedithert, dunkler) gleich unter der oberen Wasserkante
  for (const f of topFirs(g)) {
    const t = shoreTop(g, f.x);
    const len = Math.round(f.h * 0.42);
    const half = Math.round(f.h * 0.17);
    for (let j = 0; j < len; j++) {
      const hw = Math.round(half * (1 - j / len) * (j % 5 === 4 ? 0.75 : 1));
      for (let k = -hw; k <= hw; k++) if ((f.x + k + j) % 2 === 0) p.px(f.x + k, t + 1 + j, 'rgba(10,52,46,0.42)');
    }
  }

  // Strömungslinien (fest) – in der Flussmitte dichter, leicht gewellt
  for (let i = 0; i < (w * (g.waterBottom - g.waterTop)) / 220; i++) {
    const x = Math.floor(r() * w);
    const t = shoreTop(g, x) + 3;
    const b = shoreBottom(g, x) - 3;
    const y = Math.floor(t + (b - t) * (0.5 + (r() - 0.5) * (r() < 0.6 ? 0.7 : 1)));
    const len = 3 + Math.floor(r() * 9);
    const c = r() < 0.75 ? BF.streak : BF.streakLight;
    p.hline(x, y, len, c);
    if (r() < 0.45) p.hline(x + len - 1, y + (r() < 0.5 ? -1 : 1), 2 + Math.floor(r() * 5), c);
  }

  // ---- Oberes Ufer: Waldboden mit Nadeln, dann Kies bis zur nassen Kante
  for (let x = 0; x < w; x++) {
    const t = shoreTop(g, x);
    const kies = t - 9 + Math.round(Math.sin(x / 13) * 1.5);
    p.vline(x, 0, kies, BF.moss);
    p.vline(x, kies, t - kies, BF.gravel);
    p.vline(x, t - 2, 2, BF.gravelWet);
    p.px(x, t, BF.foam).px(x, t + 1, 'rgba(239,251,245,0.45)');
  }
  p.speckle(0, 0, w, g.waterTop - 10, BF.mossDark, (w * g.waterTop) / 10, r);
  p.speckle(0, 0, w, g.waterTop - 10, BF.needles, (w * g.waterTop) / 30, r);
  gravelBits(p, r, 0, g.waterTop - 11, w, 9);

  // ---- Unteres Ufer: nasser Kies, dann trocken
  for (let x = 0; x < w; x++) {
    const b = shoreBottom(g, x);
    p.vline(x, b, h - b, BF.gravel);
    p.vline(x, b, 2, BF.gravelWet);
    p.px(x, b - 1, BF.foam).px(x, b - 2, 'rgba(239,251,245,0.45)');
  }
  gravelBits(p, r, 0, g.waterBottom + 3, w, h - g.waterBottom - 3);

  // ---- Startsteg (Holzdeck links, Bretter quer) mit Pfählen
  deck(p, 0, 14, g.startDock, h - 14, 'across', r);
  for (let y = g.waterTop + 4; y < g.waterBottom; y += 34) post(p, g.startDock, y);

  // ---- Ziellinie: Schachbrett-Leine über den ganzen Fluss
  for (let y = g.waterTop - 2; y < g.waterBottom + 2; y += 8) {
    const a = (y / 8) % 2 ? C.white : C.outline;
    const b = (y / 8) % 2 ? C.outline : C.white;
    p.rect(g.finish, y, 4, 4, a).rect(g.finish + 4, y, 4, 4, b).rect(g.finish, y + 4, 4, 4, b).rect(g.finish + 4, y + 4, 4, 4, a);
  }

  // ---- Bootshaus-Steg rechts (Bretter längs)
  deck(p, g.finishDock, 14, w - g.finishDock, h - 14, 'along', r);
  for (let y = g.waterTop + 4; y < g.waterBottom; y += 34) post(p, g.finishDock - 1, y);
}

/** Kiesel-Textur auf dem Ufer */
function gravelBits(p: Pix, r: () => number, x: number, y: number, w: number, h: number) {
  p.speckle(x, y, w, h, BF.gravelDark, (w * h) / 7, r);
  p.speckle(x, y, w, h, BF.gravelLight, (w * h) / 9, r);
  for (let i = 0; i < (w * h) / 40; i++) {
    const sx = x + Math.floor(r() * w);
    const sy = y + Math.floor(r() * h);
    const c = [BF.gravelLight, '#b9b2a2', '#9a9486', '#c9bfa8'][Math.floor(r() * 4)];
    p.rect(sx, sy, 2, 2, c).px(sx + 1, sy + 1, BF.gravelDark);
  }
}

/** Holzdeck: `across` = Bretter quer (Startsteg), `along` = Bretter längs (Bootshaus-Steg) */
function deck(p: Pix, x: number, y: number, w: number, h: number, dir: 'across' | 'along', r: () => number) {
  if (dir === 'across') {
    for (let j = 0; j < h; j += 5) {
      p.rect(x, y + j, w, 5, (j / 5) % 2 ? BF.plankAlt : BF.plank);
      p.hline(x, y + j + 4, w, BF.plankDark);
      p.px(x + 3, y + j + 2, BF.barkDark).px(x + w - 4, y + j + 2, BF.barkDark);
      p.speckle(x, y + j, w, 4, BF.plankLight, w / 5, r);
    }
    // dunkle Stirnkante + Schatten aufs Wasser
    p.rect(x + w - 2, y, 2, h, BF.barkDark);
    p.rect(x + w, y + 22, 3, h - 22, 'rgba(8,40,40,0.35)');
  } else {
    for (let i = 0; i < w; i += 6) {
      p.rect(x + i, y, 6, h, (i / 6) % 2 ? BF.plankAlt : BF.plank);
      p.vline(x + i + 5, y, h, BF.plankDark);
      let sy = y + Math.floor(r() * 30);
      while (sy < y + h) {
        p.hline(x + i, sy, 5, BF.plankDark).px(x + i + 2, sy + 2, BF.barkDark);
        sy += 26 + Math.floor(r() * 30);
      }
      p.speckle(x + i, y, 5, h, BF.plankLight, h / 6, r);
    }
    p.rect(x, y, 2, h, BF.barkDark);
    p.rect(x - 3, y + 22, 3, h - 22, 'rgba(8,40,40,0.3)');
  }
}

/** Runder Steg-Pfahl von oben mit Wasserring */
function post(p: Pix, x: number, y: number) {
  p.ellipse(x + 1, y + 1, 5, 4, 'rgba(239,251,245,0.55)');
  p.disc(x, y, 3.2, C.outline);
  p.disc(x, y, 2.3, BF.barkLight);
  p.px(x - 1, y - 1, BF.endGrain).px(x, y, BF.endGrainDark);
}

// ------------------------------------------------------------------ Uferkulisse

/** Tanne in Schrägsicht (Fußpunkt unten mittig); `dark` für hintere Reihen */
export function tanne(seed: number, h = 44, dark = false): Pix {
  const r = rng(seed * 97 + h);
  const hw = Math.round(h * 0.3);
  const W = hw * 2 + 5;
  const p = new Pix(W, h + 2);
  const cx = Math.floor(W / 2);
  const f = dark ? 0.82 : 1;
  const cFir = shade(BF.fir, f);
  const cDark = shade(BF.firDark, f);
  const cDarker = shade(BF.firDarker, f);
  const cLight = shade(BF.firLight, f);
  const cTip = shade(BF.firTip, f);
  const trunk = Math.max(3, Math.round(h * 0.1));
  const crownB = h - trunk;
  p.rect(cx - 1, crownB - 1, 3, trunk + 2, BF.bark).vline(cx + 1, crownB - 1, trunk + 2, BF.barkDark);
  const tiers = h >= 42 ? 5 : 4;
  const span = crownB - 1;
  const info: { apex: number; base: number; half: number }[] = [];
  for (let i = 0; i < tiers; i++) {
    const base = 1 + Math.round((span * (i + 1)) / tiers);
    const apex = i === 0 ? 1 : Math.max(1, base - Math.round((span / tiers) * 1.7));
    info.push({ apex, base, half: 1.5 + (hw - 1.5) * ((i + 1) / tiers) });
  }
  for (let i = tiers - 1; i >= 0; i--) {
    const { apex, base, half } = info[i];
    for (let y = apex; y <= base; y++) {
      const k = (y - apex + 1) / (base - apex + 1);
      const hh = half * k;
      for (let x = Math.round(cx - hh); x <= Math.round(cx + hh); x++) {
        const rel = (x - cx) / Math.max(1, hh);
        p.px(x, y, rel < -0.45 ? cLight : rel > 0.35 ? cDark : cFir);
      }
    }
    // Schatten auf der Etage darunter, dazwischen hängende Zweigspitzen
    if (i < tiers - 1) p.overlayOn(() => p.hline(Math.round(cx - half * 0.9), base + 1, Math.round(half * 1.8) + 1, cDarker));
    for (let x = Math.round(cx - half) + (i % 2); x <= Math.round(cx + half); x += 3) p.px(x, base + 1, x < cx ? cFir : cDark);
    for (let n = 0; n < 2 + i; n++) {
      const yy = apex + 2 + Math.floor(r() * Math.max(1, base - apex - 2));
      const hh = half * ((yy - apex + 1) / (base - apex + 1));
      p.px(Math.round(cx - hh * (0.5 + r() * 0.4)), yy, cTip);
    }
  }
  p.outline(C.outline);
  return p;
}

/** Schilfbüschel mit Rohrkolben (Fußpunkt unten) */
export function schilf(seed: number, hMax = 18): Pix {
  const r = rng(seed * 31 + 5);
  const p = new Pix(22, hMax + 4);
  const greens = ['#5f8f34', '#7aa83f', '#4b7a2c', '#98be52'];
  for (let i = 0; i < 10; i++) {
    const bx = 4 + r() * 14;
    const hgt = hMax * 0.45 + r() * hMax * 0.55;
    const lean = (r() - 0.5) * 9;
    const col = greens[Math.floor(r() * greens.length)];
    for (let y = 0; y < hgt; y++) {
      const t = y / hgt;
      p.px(bx + lean * t * t, hMax + 2 - y, col);
    }
    if (r() < 0.3) {
      const tx = Math.round(bx + lean);
      const ty = Math.round(hMax + 2 - hgt);
      p.rect(tx - 1, ty - 1, 2, 4, '#6b4226').px(tx - 1, ty - 1, '#8a5a34').px(tx - 1, ty - 2, '#4b7a2c');
    }
  }
  p.outline(C.outline);
  return p;
}

/** Zwei Felsbrocken am Ufer (halb im Kies) */
export function uferStein(seed: number): Pix {
  const r = rng(seed * 13 + 1);
  const p = new Pix(30, 14);
  const stone = (cx: number, cy: number, rx: number, ry: number) => {
    const s = new Pix(30, 14);
    s.ellipse(cx, cy, rx, ry, BF.rock);
    s.overlayOn(() => {
      s.ellipse(cx - 1.5, cy - 1.5, rx - 2, ry - 1.5, BF.rockLight);
      s.ellipse(cx - 2.5, cy - ry * 0.5, 2, 1, BF.rockTop);
      s.rect(0, Math.round(cy + ry * 0.45), 30, 6, BF.rockDark);
      if (r() < 0.7) s.rect(Math.round(cx), Math.round(cy - ry + 1), 3, 2, BF.lichen);
    });
    s.outline(C.outline);
    p.draw(s, 0, 0);
  };
  stone(20, 9, 6 + r() * 2, 4.5);
  stone(10, 8.5, 7 + r() * 2, 5.5);
  return p;
}

/** Angeschwemmter Baumstamm mit Wurzelstock am Ufer (liegend) */
export function uferHolz(seed: number): Pix {
  const r = rng(seed * 7 + 3);
  const L = 24 + Math.floor(r() * 8);
  const p = new Pix(L + 12, 13);
  // Wurzelstock links
  p.disc(5, 7, 4.5, '#7a6650');
  p.rect(1, 2, 2, 3, '#7a6650').rect(0, 9, 3, 2, '#7a6650').rect(6, 1, 2, 3, '#7a6650');
  p.px(4, 6, '#5e4c3a').px(6, 8, '#5e4c3a').px(3, 8, '#9a8466');
  // Stamm
  p.rect(8, 5, L, 5, '#9a8466');
  p.hline(8, 5, L, '#bfab88').hline(8, 9, L, '#6e5c46');
  for (let x = 11; x < L + 4; x += 3 + Math.floor(r() * 4)) p.hline(x, 6 + Math.floor(r() * 3), 2, '#7a6650');
  // Schnittfläche rechts
  p.rect(L + 7, 5, 3, 5, BF.endGrain).px(L + 8, 7, BF.endGrainDark).px(L + 8, 6, BF.endGrainDark);
  // Aststummel
  p.rect(16, 2, 2, 3, '#9a8466').px(16, 2, '#bfab88');
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Hindernisse (Mittelpunkt = Hitbox-Mitte)

/** Flussfels mit Gischt-Bugwelle links (stromauf) und V-Kielwasser rechts – Bildmitte = Felsmitte */
export function flussFels(seed = 1): Pix {
  const r = rng(seed * 19 + 2);
  const W = 44;
  const H = 30;
  const cx = 22;
  const cy = 15;
  const out = new Pix(W, H);
  // Kielwasser (zwei auseinanderlaufende helle Linien) und Schaumring
  for (let i = 0; i < 18; i++) {
    const x = cx + 8 + i;
    const spread = 6 + i * 0.45;
    if (i % 5 !== 4) {
      out.px(x, cy - spread, i < 10 ? BF.streakLight : BF.streak);
      out.px(x, cy + spread + 1, i < 10 ? BF.streakLight : BF.streak);
    }
  }
  out.ellipse(cx, cy + 1.5, 14, 10, 'rgba(239,251,245,0.5)');
  out.ellipse(cx - 3, cy + 1.5, 13, 9.5, 'rgba(239,251,245,0.75)');
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.6 + r() * 0.8);
    out.disc(cx + Math.cos(a) * 13, cy + 1 + Math.sin(a) * 9, 1.2 + r(), BF.foam);
  }
  // Fels
  const p = new Pix(28, 24);
  p.ellipse(14, 12.5, 12, 9.5, BF.rock);
  p.ellipse(9, 13, 6, 7, BF.rock);
  p.ellipse(19, 11, 7, 7.5, BF.rock);
  p.overlayOn(() => {
    p.ellipse(12, 9, 8, 5.5, BF.rockLight);
    p.ellipse(18, 7.5, 4, 3, BF.rockLight);
    p.ellipse(10, 7, 3, 1.8, BF.rockTop);
    p.rect(0, 17, 28, 7, BF.rockDark);
    p.hline(0, 17, 28, BF.rock);
    p.px(15, 10, BF.rockDark).px(16, 11, BF.rockDark).px(16, 12, BF.rockDark).px(17, 13, BF.rockDark);
    p.rect(17, 5, 4, 2, BF.lichen).px(18, 4, BF.lichen).px(7, 11, BF.lichen).px(8, 11, '#8ab35a');
    p.hline(2, 20, 24, '#4f524e');
  });
  p.outline(C.outline);
  out.draw(p, cx - 14, cy - 12);
  // nasser Wasserrand vorn
  out.hline(cx - 9, cy + 11, 18, BF.foam).hline(cx - 6, cy + 12, 12, 'rgba(239,251,245,0.6)');
  return out;
}

/** Treibender Baumstamm (Hitbox r 7) – Bildmitte = Hitbox-Mitte */
export function treibholz(seed = 1): Pix {
  const r = rng(seed * 23 + 9);
  const W = 26;
  const H = 16;
  const out = new Pix(W, H);
  // Wasserrand ums Holz
  out.ellipse(13, 9, 12, 5, 'rgba(239,251,245,0.4)');
  const p = new Pix(W, H);
  p.rect(5, 5, 16, 6, BF.bark);
  p.rect(4, 6, 1, 4, BF.bark).rect(21, 6, 1, 4, BF.bark);
  p.hline(5, 5, 16, BF.barkLight).hline(5, 6, 14, BF.barkLight);
  p.hline(5, 10, 16, BF.barkDark);
  for (let x = 6; x < 20; x += 2 + Math.floor(r() * 3)) p.hline(x, 7 + Math.floor(r() * 3), 2, BF.barkDark);
  // Schnittfläche rechts mit Jahresringen
  p.rect(20, 5, 3, 6, BF.endGrain);
  p.px(21, 7, BF.endGrainDark).px(21, 8, BF.endGrainDark).px(20, 6, BF.endGrainDark).px(22, 9, BF.endGrainDark);
  // abgebrochener Ast mit Nadelbüschel
  p.rect(9, 2, 2, 3, BF.barkDark).px(9, 2, BF.barkLight);
  p.px(7, 1, BF.firLight).px(8, 1, BF.fir).px(11, 1, BF.fir).px(12, 2, BF.firLight).px(10, 1, BF.firDark);
  p.outline(C.outline);
  out.draw(p, 0, 0);
  // Wasser schwappt vorn über
  out.hline(6, 12, 14, 'rgba(239,251,245,0.85)').px(5, 11, BF.foam).px(21, 11, BF.foam);
  return out;
}

/** Ankerpunkt des Markierungspfahls (Wasserlinie) relativ zur Bildgröße */
export const PFAHL_ORIGIN: [number, number] = [8 / 18, 24 / 28];

/** Markierungspfahl mit rot-weißem Kopf und Fähnchen (Hitbox r 6, Fußpunkt = Wasserlinie bei PFAHL_ORIGIN) */
export function markierPfahl(): Pix {
  const out = new Pix(18, 28);
  out.ellipse(8, 24, 6.5, 2.5, 'rgba(239,251,245,0.6)');
  const p = new Pix(18, 28);
  p.rect(6, 5, 4, 20, BF.barkLight);
  p.vline(9, 5, 20, BF.bark).vline(6, 5, 20, '#a87a4c');
  p.rect(6, 5, 4, 3, C.red).rect(6, 8, 4, 2, C.white).rect(6, 10, 4, 3, C.red);
  p.vline(9, 5, 8, '#b83a30');
  p.rect(6, 4, 4, 1, BF.barkDark);
  // Fähnchen am Stab
  p.vline(8, 0, 5, BF.barkDark);
  p.rect(9, 0, 6, 1, C.orange).rect(9, 1, 5, 1, C.orange).rect(9, 2, 3, 1, C.orange).px(9, 3, C.orange);
  p.px(10, 1, '#ffc074');
  p.outline(C.outline);
  out.draw(p, 0, 0);
  out.hline(5, 24, 6, BF.foam);
  return out;
}

/** Schatten unter einem SUP-Board (gleiche Form wie `supBoard`, 34 × 12) */
export function boardShadow(): Pix {
  const p = new Pix(34, 12);
  p.ellipse(17, 6, 17, 6, '#0a3a38');
  return p;
}

// ------------------------------------------------------------------ Start/Ziel

/** Fahnenmast mit Fahne (Fußpunkt unten); `check` = Zielflagge (Schachbrett) */
export function fahne(color: string, check = false): Pix {
  const p = new Pix(18, 34);
  p.rect(2, 2, 2, 31, BF.barkLight).vline(3, 2, 31, BF.bark);
  p.rect(1, 0, 4, 2, C.gold);
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 12; x++) {
      const wave = Math.round(Math.sin(x / 2.2) * 0.8);
      const c = check ? ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? C.outline : C.white) : y < 3 ? shade(color, 1.25) : color;
      p.px(4 + x, 3 + y + wave, c);
    }
  }
  p.outline(C.outline);
  return p;
}

const GLYPHS: Record<string, string[]> = {
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
};

function word(p: Pix, x: number, y: number, s: string, c: string) {
  for (const ch of s) {
    const g = GLYPHS[ch];
    p.map(x, y, g, { '#': c });
    x += g[0].length + 1;
  }
}

/** Bootshaus am Ziel in Falunrot mit offenem Tor, Kanu drin und ZIEL-Schild (Fußpunkt unten mittig) */
export function bootshaus(): Pix {
  const W = 98;
  const H = 104;
  const p = new Pix(W, H);
  const cx = 49;
  const wallTop = 50;
  const base = 96;
  // Fundament aus Steinen
  p.rect(9, base, 80, 7, BF.rockDark);
  for (let x = 9; x < 89; x += 7) p.rect(x + 1, base + 1, 5, 2, BF.rock).px(x + 1, base + 1, BF.rockLight);
  for (let x = 12; x < 89; x += 7) p.rect(x + 1, base + 4, 5, 2, BF.rock);
  // Giebelwand (Bretter senkrecht)
  const gable = (y: number) => ((y - 14) / (wallTop - 14)) * 40;
  for (let y = 14; y < base; y++) {
    const half = y < wallTop ? gable(y) : 40;
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) {
      const board = (x - 9) % 5 === 4;
      p.px(x, y, board ? BF.falunDark : x < cx - 30 ? BF.falunLight : BF.falun);
    }
  }
  // Eckbretter + Schwelle weiß
  p.rect(9, wallTop, 3, base - wallTop, BF.trim).rect(86, wallTop, 3, base - wallTop, BF.trim);
  p.hline(9, base - 1, 80, BF.falunDark);
  // Dach: zwei Schieferbänder entlang der Giebelkanten (mit Überstand), weiße Windbretter darunter
  for (let y = 6; y <= wallTop + 4; y++) {
    const e = ((y - 6) / (wallTop + 4 - 6)) * 46;
    for (let k = 0; k < 7; k++) {
      const c = (y + k) % 4 === 0 ? BF.slateLight : BF.slate;
      p.px(Math.round(cx - e) - k + 3, y, c).px(Math.round(cx + e) + k - 3, y, c);
    }
    p.px(Math.round(cx - e) + 4, y + 1, BF.trim).px(Math.round(cx + e) - 4, y + 1, BF.trim);
  }
  p.rect(cx - 3, 4, 7, 4, BF.slate).hline(cx - 2, 4, 5, BF.slateLight);
  // Rundfenster im Giebel (Licht an)
  p.disc(cx, 28, 5, BF.trim);
  p.disc(cx, 28, 3.6, C.window);
  p.vline(cx, 24, 9, BF.trim).hline(cx - 4, 28, 9, BF.trim);
  p.px(cx - 2, 26, '#fff4c4');
  // Bootstor: dunkler Innenraum, Kanu, Torrahmen
  p.rect(27, 62, 44, base - 62, '#2a1c16');
  p.rect(27, 62, 44, 4, '#1c120d');
  p.rect(28, base - 8, 42, 2, '#3c2a20');
  p.ellipse(52, base - 12, 20, 3, C.orange);
  p.hline(36, base - 13, 32, '#ffb15e').hline(40, base - 11, 26, '#c46a1e');
  p.rect(30, 70, 2, 14, BF.barkLight).rect(29, 69, 4, 2, BF.plank);
  p.rect(24, 60, 3, base - 60, BF.trim).rect(71, 60, 3, base - 60, BF.trim).rect(24, 59, 50, 3, BF.trim);
  // aufgeklappte Torflügel (schmal, schräg gesehen)
  for (const [x0, dir] of [[14, 1], [78, -1]] as const) {
    p.rect(x0, 62, 7, base - 64, BF.falun);
    p.vline(dir > 0 ? x0 + 6 : x0, 62, base - 64, BF.falunDark);
    p.rect(x0, 62, 7, 2, BF.trim).rect(x0, base - 4, 7, 2, BF.trim);
    for (let k = 0; k < base - 68; k += 1) p.px(x0 + Math.floor((k / (base - 68)) * 7), 64 + k, BF.trim);
  }
  // ZIEL-Schild über dem Tor
  p.rect(cx - 15, 46, 31, 12, C.outline);
  p.rect(cx - 14, 47, 29, 10, C.paper);
  p.hline(cx - 14, 56, 29, C.paperDark);
  word(p, cx - 11, 48, 'ZIEL', C.ink);
  // Laterne neben dem Tor
  p.rect(77, 52, 5, 6, C.outline).rect(78, 53, 3, 4, C.window).px(79, 51, C.outline);
  p.outline(C.outline);
  // Zielflagge auf dem First
  const fl = fahne('#ffffff', true);
  p.draw(fl, cx - 3, -12);
  return p;
}

/** Laterne auf Pfosten (Fußpunkt unten) */
export function laterne(): Pix {
  const p = new Pix(9, 26);
  p.rect(3, 8, 3, 18, BF.barkLight).vline(5, 8, 18, BF.bark);
  p.rect(1, 1, 7, 7, C.outline);
  p.rect(2, 2, 5, 5, C.window).px(3, 3, '#fff4c4');
  p.rect(2, 0, 5, 1, C.outline);
  p.outline(C.outline);
  return p;
}

/** Paddel, an den Steg gelehnt */
export function paddel(blade: string): Pix {
  const p = new Pix(8, 30);
  p.vline(3, 0, 22, BF.barkLight).vline(4, 0, 22, BF.bark);
  p.rect(2, 0, 4, 2, BF.barkDark);
  p.rect(1, 21, 6, 8, blade).vline(1, 21, 8, shade(blade, 1.2)).vline(6, 21, 8, shade(blade, 0.8));
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Ambient-Sprites

/** Libelle von oben, Kopf rechts; `frame` 0/1 = Flügelschlag */
export function libelle(frame: number): Pix {
  const p = new Pix(13, 11);
  // Flügel (durchscheinend, ohne Kontur)
  const wing = 'rgba(220,245,255,0.75)';
  if (frame === 0) {
    p.rect(6, 1, 2, 4, wing).rect(8, 1, 2, 4, wing).rect(6, 6, 2, 4, wing).rect(8, 6, 2, 4, wing);
  } else {
    p.rect(5, 2, 2, 3, wing).rect(9, 2, 2, 3, wing).rect(5, 6, 2, 3, wing).rect(9, 6, 2, 3, wing);
  }
  const b = new Pix(13, 11);
  b.hline(1, 5, 6, '#2f8fd0').px(1, 5, '#1d5f8f').px(3, 5, '#1d5f8f');
  b.rect(7, 4, 2, 3, '#2a7ab8').rect(9, 4, 2, 3, '#3fb4a8').px(10, 4, '#a8f0e0');
  b.outline('#173040');
  p.draw(b, 0, 0);
  return p;
}

/** Blatt bzw. Nadelzweig auf dem Wasser (`kind` 0–3) */
export function blatt(kind: number): Pix {
  const p = new Pix(8, 6);
  if (kind === 3) {
    p.hline(1, 3, 6, BF.barkDark);
    for (let x = 2; x < 7; x += 2) p.px(x, 2, BF.firLight).px(x, 4, BF.fir);
    return p;
  }
  const c = ['#7cae3f', '#d8b13c', '#b8652e'][kind];
  p.ellipse(4, 3, 3, 1.6, c);
  p.hline(2, 3, 4, shade(c, 0.7));
  p.outline(shade(c, 0.45));
  return p;
}

/** Forelle im Sprung (Seitenansicht, Kopf rechts) */
export function forelle(): Pix {
  const p = new Pix(13, 7);
  p.ellipse(7, 3.5, 4.5, 2, '#9fb6a6');
  p.hline(4, 2, 7, '#5d7a6a').hline(4, 4, 7, '#e3e9e0');
  p.hline(4, 3, 7, '#e08a8a');
  p.rect(1, 2, 2, 3, '#7d9a88').px(0, 1, '#7d9a88').px(0, 5, '#7d9a88');
  p.px(10, 3, C.outline);
  p.outline('#2a3a32');
  return p;
}

/** Wasserring (Plätschern) */
export function ring(): Pix {
  const p = new Pix(15, 7);
  for (let a = 0; a < 64; a++) {
    const t = (a / 64) * Math.PI * 2;
    p.px(7 + Math.cos(t) * 6.5, 3 + Math.sin(t) * 2.6, a < 32 ? BF.foam : 'rgba(239,251,245,0.7)');
  }
  return p;
}

/** Gischt-Tupfer */
export function gischt(): Pix {
  const p = new Pix(4, 3);
  p.rect(1, 0, 2, 3, BF.foam).rect(0, 1, 4, 1, BF.foam);
  return p;
}
