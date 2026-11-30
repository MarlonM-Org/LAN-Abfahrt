import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * Landhaus mit Garten am späten Nachmittag – Kulisse fürs „Versteckspiel mit Möbeln“.
 * Warme Brauntöne: breite Dielen, Terrakotta-Küche, Blümchentapete mit Holzvertäfelung,
 * Natursteinterrasse, Bauerngarten mit Kiesweg, Beeten und einem Teich (statt Pool).
 * Möbel-Verstecke selbst kommen aus art/hideprops.ts – hier steht nur, was kein Versteck ist.
 */

export const L = {
  outline: '#2d1b12',
  plank: '#a8703e',
  plankB: '#9a6536',
  plankC: '#b57b47',
  plankLine: '#6e4423',
  terra: '#9e5e3c',
  terraB: '#8f5536',
  terraGrout: '#643823',
  stone: '#c7ad84',
  stoneB: '#b89c74',
  stoneC: '#d3bb93',
  stoneGrout: '#8a7256',
  moss: '#7e8a46',
  beam: '#6b4226',
  beamHi: '#8f5d36',
  beamLo: '#4a2c18',
  paper: '#e7d3a6',
  paperDot: '#c98f6a',
  paperLeaf: '#93a065',
  wainscot: '#8a5a34',
  lawn: '#6f9a3c',
  lawnD: '#5c8532',
  lawnL: '#86ad4a',
  lawnTip: '#a8c463',
  gravel: '#c4aa7e',
  gravelD: '#a68b60',
  gravelL: '#dbc59a',
  soil: '#6b4a2e',
  soilD: '#553a23',
  water: '#4f8a8c',
  waterD: '#3c7072',
  waterL: '#8cc0b6',
  pondStone: '#9a8f7d',
  pondStoneD: '#776d5d',
  pondStoneL: '#b8ad98',
};

/** Breite Landhausdielen mit Astlöchern und Nagelköpfen */
export function paintPlanks(p: Pix, x: number, y: number, w: number, h: number, seed = 1, tone = 1) {
  const r = rng(seed);
  const plank = 7;
  p.clip(x, y, w, h, () => {
    for (let j = 0; j < h; j += plank) {
      const roll = Math.floor(j / plank) % 3;
      const base = shade(roll === 0 ? L.plank : roll === 1 ? L.plankB : L.plankC, tone);
      p.rect(x, y + j, w, plank, base);
      p.hline(x, y + j, w, shade(base, 1.08));
      p.hline(x, y + j + plank - 1, w, L.plankLine);
      let sx = x + Math.floor(r() * 30);
      while (sx < x + w) {
        p.vline(sx, y + j, plank - 1, L.plankLine);
        p.px(sx + 2, y + j + 1, '#5a3418').px(sx + 2, y + j + plank - 3, '#5a3418');
        p.px(sx - 3, y + j + 1, '#5a3418').px(sx - 3, y + j + plank - 3, '#5a3418');
        sx += 34 + Math.floor(r() * 26);
      }
      // Maserung
      for (let k = 0; k < w / 9; k++) p.hline(x + Math.floor(r() * w), y + j + 2 + Math.floor(r() * 3), 2 + Math.floor(r() * 4), shade(base, 0.9));
      if (r() < 0.5) {
        const kx = x + Math.floor(r() * w);
        p.rect(kx, y + j + 3, 2, 1, '#6e4423').px(kx + 1, y + j + 2, shade(base, 0.85));
      }
    }
  });
}

/** Terrakotta-Fliesen (Landhausküche) */
export function paintTerracotta(p: Pix, x: number, y: number, w: number, h: number, seed = 2) {
  const r = rng(seed);
  const S = 10;
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, L.terraGrout);
    for (let j = 0; j < h + S; j += S) {
      for (let i = 0; i < w + S; i += S) {
        const roll = r();
        const c = roll < 0.4 ? L.terra : roll < 0.8 ? L.terraB : '#a86842';
        p.rect(x + i, y + j, S - 1, S - 1, c);
        p.hline(x + i, y + j, S - 1, shade(c, 1.1));
        p.px(x + i + 1 + Math.floor(r() * 6), y + j + 2 + Math.floor(r() * 6), shade(c, 0.88));
      }
    }
  });
}

/** Natursteinplatten (Terrasse): unregelmäßige Reihen, Moos in den Fugen */
export function paintFlagstones(p: Pix, x: number, y: number, w: number, h: number, seed = 3) {
  const r = rng(seed);
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, L.stoneGrout);
    let j = 0;
    while (j < h) {
      const rowH = 9 + Math.floor(r() * 5);
      let i = -Math.floor(r() * 10);
      while (i < w) {
        const sw = 12 + Math.floor(r() * 12);
        const roll = r();
        const c = roll < 0.4 ? L.stone : roll < 0.75 ? L.stoneB : L.stoneC;
        p.rect(x + i + 1, y + j + 1, sw - 1, rowH - 1, c);
        p.hline(x + i + 1, y + j + 1, sw - 1, shade(c, 1.08)).vline(x + i + 1, y + j + 1, rowH - 1, shade(c, 1.05));
        p.hline(x + i + 1, y + j + rowH - 1, sw - 1, shade(c, 0.9));
        p.speckle(x + i + 2, y + j + 2, sw - 3, rowH - 3, shade(c, 0.92), 3, r);
        if (r() < 0.35) p.px(x + i, y + j + Math.floor(r() * rowH), L.moss).px(x + i, y + j + Math.floor(r() * rowH), shade(L.moss, 1.2));
        i += sw;
      }
      j += rowH;
    }
  });
}

/** Warmer Rasen (später Nachmittag) */
export function paintMeadow(p: Pix, x: number, y: number, w: number, h: number, seed = 4) {
  const r = rng(seed);
  p.clip(x, y, w, h, () => {
    p.rect(x, y, w, h, L.lawn);
    for (let i = 0; i < (w * h) / 900; i++) p.ellipse(x + r() * w, y + r() * h, 10 + r() * 16, 6 + r() * 9, r() < 0.5 ? L.lawnD : '#78a240');
    for (let i = 0; i < (w * h) / 22; i++) {
      const bx = x + Math.floor(r() * w);
      const by = y + Math.floor(r() * h);
      const roll = r();
      p.rect(bx, by, 1, 2, roll < 0.45 ? L.lawnD : roll < 0.85 ? L.lawnL : '#4f7429');
      if (roll > 0.93) p.px(bx, by - 1, L.lawnTip);
    }
    // Gänseblümchen und Klee
    for (let i = 0; i < (w * h) / 1500; i++) {
      const fx = x + 2 + Math.floor(r() * (w - 4));
      const fy = y + 2 + Math.floor(r() * (h - 4));
      if (r() < 0.6) p.px(fx, fy - 1, C.white).px(fx - 1, fy, C.white).px(fx + 1, fy, C.white).px(fx, fy + 1, C.white).px(fx, fy, '#f2c33a');
      else p.px(fx, fy, '#c9a0d8').px(fx + 1, fy, '#b183c4');
    }
  });
}

/** Kiesweg (Polygonzug) mit Rasenkante */
export function paintGravel(p: Pix, pts: { x: number; y: number }[], width: number, seed = 5) {
  const r = rng(seed);
  const m = new Pix(p.w, p.h);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      m.disc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width / 2, L.gravel);
    }
  }
  m.overlayOn(() => {
    m.speckle(0, 0, m.w, m.h, L.gravelD, (m.w * m.h) / 8, r);
    m.speckle(0, 0, m.w, m.h, L.gravelL, (m.w * m.h) / 12, r);
  });
  m.outline('#8f7752');
  p.draw(m, 0, 0);
}

/** Blumenbeet: dunkle Erde mit bunten Stauden */
export function paintFlowerBed(p: Pix, x: number, y: number, w: number, h: number, seed = 6) {
  const r = rng(seed);
  p.rect(x, y, w, h, L.soil);
  p.hline(x, y, w, L.soilD).hline(x, y + h - 1, w, L.soilD);
  p.speckle(x, y, w, h, L.soilD, (w * h) / 8, r);
  const cols = ['#e0603f', '#f2c33a', '#c983c9', C.white, '#e888a8', '#7aa3e0'];
  for (let i = 1; i < w - 2; i += 4) {
    const c = cols[Math.floor(r() * cols.length)];
    const fy = y + 1 + Math.floor(r() * Math.max(1, h - 4));
    p.rect(x + i, fy + 1, 3, 2, '#4f7a2c').px(x + i + 1, fy + 3, '#3f6a24');
    p.px(x + i, fy, c).px(x + i + 2, fy, c).px(x + i + 1, fy - 1, c).px(x + i + 1, fy, shade(c, 1.3));
  }
}

/**
 * Gartenteich in einem Rechteck (dem Hindernis): Wasser als runde, unregelmäßige Form mit Kieselrand,
 * der Rest des Rechtecks ist Uferbewuchs (Binsen, Rohrkolben) – so sieht man, dass man dort nicht laufen kann.
 */
export function paintPond(p: Pix, x: number, y: number, w: number, h: number, seed = 8) {
  const r = rng(seed);
  const cx = w / 2;
  const cy = h / 2;
  const ax = w / 2 - 7;
  const ay = h / 2 - 6;
  const wob = [r(), r(), r(), r()].map((v) => v * Math.PI * 2);
  const dist = (i: number, j: number) => {
    const u = (i + 0.5 - cx) / ax;
    const v = (j + 0.5 - cy) / ay;
    const ang = Math.atan2(v, u);
    const n = 0.06 * Math.sin(ang * 3 + wob[0]) + 0.04 * Math.sin(ang * 5 + wob[1]);
    return Math.pow(Math.pow(Math.abs(u), 2.4) + Math.pow(Math.abs(v), 2.4), 1 / 2.4) - n;
  };
  // Uferbewuchs füllt das ganze Rechteck (ausgefranster Rand)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const edge = Math.min(i, j, w - 1 - i, h - 1 - j);
      if (edge === 0 && r() < 0.35) continue;
      const roll = r();
      p.px(x + i, y + j, roll < 0.5 ? '#557a32' : roll < 0.85 ? '#4c6f2d' : '#6a9040');
    }
  }
  // Wasser + Kieselrand
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const d = dist(i, j);
      if (d < 1) p.px(x + i, y + j, j < h * 0.38 ? L.waterD : L.water);
      else if (d < 1.12) p.px(x + i, y + j, L.pondStoneD);
    }
  }
  for (let k = 0; k < 70; k++) {
    const ang = r() * Math.PI * 2;
    const px = cx + Math.cos(ang) * ax * 1.06;
    const py = cy + Math.sin(ang) * ay * 1.06;
    const c = r() < 0.5 ? L.pondStone : L.pondStoneL;
    p.ellipse(x + px, y + py, 2.2, 1.6, c);
    p.px(x + px - 1, y + py - 1, shade(c, 1.15));
  }
  for (let k = 0; k < (w * h) / 60; k++) {
    const i = Math.floor(r() * w);
    const j = Math.floor(r() * h);
    if (dist(i, j) < 0.85) p.hline(x + i, y + j, 2 + Math.floor(r() * 3), r() < 0.6 ? L.waterL : '#6aa6a3');
  }
  // Seerosen
  for (const [lx, ly] of [[0.3, 0.6], [0.6, 0.36], [0.7, 0.66], [0.42, 0.3]] as const) {
    const sx = x + w * lx;
    const sy = y + h * ly;
    p.ellipse(sx, sy, 3.4, 2.4, '#4f8a3a').px(sx + 1, sy - 1, '#6aa64a').px(sx, sy, '#3a6a2a');
    if (lx > 0.55) p.px(sx - 1, sy - 1, '#f6c6d8').px(sx, sy - 2, '#ffffff').px(sx - 1, sy - 2, '#f6c6d8');
  }
  // Binsen und Rohrkolben im Uferbewuchs
  for (let k = 0; k < 46; k++) {
    const i = 2 + Math.floor(r() * (w - 4));
    const j = 5 + Math.floor(r() * (h - 6));
    if (dist(i, j) < 1.2) continue;
    const tall = 3 + Math.floor(r() * 4);
    p.vline(x + i, y + j - tall, tall, r() < 0.5 ? '#7a9a3a' : '#5f7f2c');
    if (r() < 0.3) p.rect(x + i, y + j - tall - 2, 1, 2, '#7a4a26');
    if (r() < 0.4) p.px(x + i + 1, y + j - 2, '#86a848');
  }
}

/** Flickenteppich (oval, geflochten in Ringen) */
export function ragRug(w: number, h: number): Pix {
  const p = new Pix(w, h);
  const rings = ['#9a4a3a', '#d8b36a', '#5a7a8a', '#c9784a', '#8a9a5a', '#e2cfa0', '#a85a4a'];
  const n = Math.min(rings.length, Math.floor(Math.min(w, h) / 4));
  for (let k = 0; k < n; k++) {
    const rx = w / 2 - 1 - k * 2.2;
    const ry = h / 2 - 1 - k * 1.6;
    if (rx < 2 || ry < 1.5) break;
    p.ellipse(w / 2, h / 2, rx, ry, rings[k % rings.length]);
  }
  p.overlayOn(() => {
    for (let x = 0; x < w; x += 3) for (let y = (x / 3) % 2; y < h; y += 2) p.px(x, y, 'rgba(0,0,0,0.08)');
  });
  return p;
}

// ------------------------------------------------------------------ Deko (kein Versteck), Ursprung unten mittig

const OUT = L.outline;

/** Landhaus-Sofa (grüner Cord mit Kissen) */
export function countrySofa(): Pix {
  const w = 36;
  const p = new Pix(w, 18);
  const c = '#5f7a3a';
  const d = shade(c, 0.72);
  p.rect(1, 2, w - 2, 7, d);
  p.rect(0, 8, w, 9, c);
  p.rect(0, 3, 5, 14, d).rect(w - 5, 3, 5, 14, d);
  p.vline(18, 8, 8, d);
  p.hline(5, 9, w - 10, shade(c, 1.2));
  // Kissen (kariert / Blümchen)
  p.rect(6, 4, 6, 5, '#c9563f').px(8, 5, '#e8d6b0').px(10, 7, '#e8d6b0');
  p.rect(w - 12, 4, 6, 5, '#e2cfa0').px(w - 10, 5, '#c9563f').px(w - 8, 7, '#c9563f');
  p.rect(2, 17, 2, 1, '#4a2c18').rect(w - 4, 17, 2, 1, '#4a2c18');
  p.outline(OUT);
  return p;
}

/** Landhausküche: Holzschränke, Arbeitsplatte mit blau-weißen Kacheln, Herd */
export function farmCounter(): Pix {
  const w = 44;
  const p = new Pix(w, 16);
  p.rect(0, 0, w, 16, '#7a5232');
  // Kachelspiegel/Arbeitsplatte
  p.rect(0, 0, w, 5, '#efe6d0');
  for (let i = 0; i < w; i += 4) p.rect(i, 0, 2, 2, '#5a8ac0').rect(i + 2, 2, 2, 2, '#5a8ac0');
  p.hline(0, 4, w, '#c9b48a');
  // Herd
  p.rect(26, 0, 14, 5, '#4d4a47');
  p.disc(30, 2.5, 1.6, '#2c2a28').disc(36, 2.5, 1.6, '#2c2a28');
  // Schranktüren mit Holzknöpfen
  for (let x = 2; x < w; x += 11) p.rect(x, 7, 9, 7, '#9a6a40').vline(x, 7, 7, '#b57f4e').px(x + 4, 10, '#5a3418');
  p.outline(OUT);
  return p;
}

/** Bauerntisch mit rot-weiß karierter Decke */
export function farmTable(): Pix {
  const p = new Pix(26, 18);
  p.rect(1, 1, 24, 11, '#e9dcc0');
  for (let y = 1; y < 12; y += 2) for (let x = 1 + ((y - 1) / 2) % 2 * 2; x < 25; x += 4) p.rect(x, y, 2, 2, '#c9463a');
  p.hline(1, 11, 24, '#a8382e');
  p.rect(3, 12, 2, 5, '#6b4226').rect(21, 12, 2, 5, '#6b4226');
  // Krug + Brot
  p.rect(7, 3, 3, 4, '#e8e2d4').px(10, 4, '#e8e2d4').px(8, 3, '#5a8ac0');
  p.ellipse(17, 5, 3, 1.8, '#c98b46').px(16, 4, '#e0a860');
  p.outline(OUT);
  return p;
}

/** Holzbett mit Flickendecke */
export function farmBed(quilt: string): Pix {
  const p = new Pix(24, 32);
  p.rect(1, 1, 22, 30, '#7a4a28');
  p.rect(1, 1, 22, 3, '#946038');
  p.rect(3, 4, 18, 6, '#f3ead2').rect(3, 8, 18, 2, '#ddd0b0');
  p.rect(2, 11, 20, 18, quilt);
  const r = rng(quilt.length * 7 + quilt.charCodeAt(1));
  const patches = [shade(quilt, 1.25), shade(quilt, 0.8), '#e2cfa0', '#d8b36a'];
  for (let y = 11; y < 29; y += 5) for (let x = 2; x < 22; x += 5) if (r() < 0.55) p.rect(x, y, 5, 5, patches[Math.floor(r() * patches.length)]);
  for (let y = 15; y < 29; y += 5) p.hline(2, y, 20, shade(quilt, 0.7));
  for (let x = 6; x < 22; x += 5) p.vline(x, 11, 18, shade(quilt, 0.7));
  p.hline(2, 11, 20, shade(quilt, 1.3));
  p.rect(1, 29, 22, 2, '#946038');
  p.outline(OUT);
  return p;
}

/** Hochbeet aus Holz mit Gemüse */
export function raisedBed(): Pix {
  const p = new Pix(24, 16);
  p.rect(0, 5, 24, 10, '#8a5a34');
  for (let y = 7; y < 15; y += 3) p.hline(0, y, 24, '#6b4226');
  p.vline(0, 5, 10, '#6b4226').vline(23, 5, 10, '#6b4226');
  p.rect(1, 4, 22, 2, L.soil);
  // Kohl, Salat, Möhrengrün
  p.disc(5, 3, 2.6, '#6a9a4a').px(5, 2, '#9ac46a');
  p.disc(12, 3, 2.4, '#88b848').px(11, 2, '#b6d878');
  p.vline(17, 0, 4, '#5a8a2c').vline(19, 1, 3, '#5a8a2c').vline(21, 0, 4, '#5a8a2c').px(17, 4, '#e0782a').px(21, 4, '#e0782a');
  p.outline(OUT);
  return p;
}
