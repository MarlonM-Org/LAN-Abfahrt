import { Pix, rng, shade } from './pix';
import { paintSky } from './ground';

/**
 * Wer war's?: Geständnisse am Lagerfeuer – Waldlichtung bei Nacht. Sternenhimmel mit Sichelmond, Tannen-Silhouetten
 * in zwei Reihen, zwei große Tannen als Rahmen, Baumstamm-Bänke und ein Lagerfeuer vorne in der Mitte, dessen
 * Schein den Boden warm färbt. Die Szene legt Flackern, Funken und Glühwürmchen als Tweens darüber.
 */

const W = 480;
const H = 270;

/** Fußpunkt des Lagerfeuers (Mitte unten) – Hintergrund und Szene teilen ihn */
export const FIRE = { x: 240, y: 268 };

export const NIGHT = {
  outline: '#0b0d12',
  sky: ['#060a1c', '#0b1230', '#132042', '#1f3156'],
  halo: '#16224a',
  moon: '#fff2c4',
  moonShade: '#e8d49c',
  star: '#c9d3ff',
  starWarm: '#fff4cf',
  farPine: '#132238',
  midPine: '#0e2424',
  nearPine: '#0a1b17',
  pine: '#10291c',
  pineDark: '#0a1d14',
  pineLight: '#1b3f2a',
  pineMoon: '#2b5660',
  pineRim: '#a35a26',
  pineRimHot: '#d98a3a',
  grass: '#16291c',
  grassDark: '#0f1f15',
  grassLight: '#22402a',
  /** Feuerschein auf dem Boden, von außen nach innen */
  lit: ['#263d24', '#3a4524', '#584a25', '#7a5226', '#9a5f2a'],
  bark: '#4a2b15',
  barkDark: '#2e1a0c',
  barkLight: '#6e4222',
  barkLit: '#b06a34',
  barkHot: '#e09a52',
  cut: '#c4925c',
  cutDark: '#94643a',
  stone: '#4b4852',
  stoneDark: '#34323b',
  stoneLit: '#a3785a',
  flameDark: '#d8432f',
  flame: '#f08a2e',
  ember: '#ffcf4a',
  core: '#fff3c0',
  flameLine: '#5e1c10',
};

// ------------------------------------------------------------------ Hintergrund

export function paintCampfireNight(p: Pix) {
  const r = rng(311);
  // Himmel
  paintSky(p, 0, 0, W, 190, NIGHT.sky);
  // Milchstraße als zarter, gesprenkelter Schleier von links oben nach rechts
  for (let i = 0; i < 900; i++) {
    const t = r();
    const x = t * W;
    const y = 14 + t * 70 + (r() - 0.5) * 34;
    if (y > 0 && y < 120) p.px(x, y, r() < 0.5 ? '#141f44' : '#18244c');
  }
  // Sterne: viele kleine, einige helle als Kreuz
  for (let i = 0; i < 150; i++) {
    const x = Math.floor(r() * W);
    const y = Math.floor(Math.pow(r(), 1.4) * 140);
    p.px(x, y, r() < 0.25 ? NIGHT.starWarm : r() < 0.6 ? NIGHT.star : '#6f7cb8');
  }
  for (let i = 0; i < 14; i++) {
    const x = 3 + Math.floor(r() * (W - 6));
    const y = 3 + Math.floor(Math.pow(r(), 1.2) * 110);
    const c = i % 3 ? NIGHT.star : NIGHT.starWarm;
    p.px(x, y, '#ffffff').px(x - 1, y, c).px(x + 1, y, c).px(x, y - 1, c).px(x, y + 1, c);
  }
  // Sichelmond oben rechts (neben der Tafel) mit Hof
  paintMoon(p, 455, 30);

  // Tannen-Silhouetten: hinten bläulich, davor dunkelgrün
  treeline(p, NIGHT.farPine, 166, [24, 54], [9, 15], 12, rng(312));
  p.rect(0, 160, W, 20, NIGHT.farPine);
  treeline(p, NIGHT.midPine, 180, [18, 40], [8, 13], 10, rng(313));
  p.rect(0, 174, W, 10, NIGHT.midPine);

  // Lichtung: dunkles Gras, nach vorne zum Feuer hin warm angestrahlt
  paintClearing(p);

  // Große Tannen als Rahmen links und rechts (warme Kante zur Feuerseite)
  p.draw(bigPine(118, 18, 41, 1), 46, 196 - 120);
  p.draw(bigPine(186, 27, 42, 1), -18, 210 - 188);
  p.draw(bigPine(122, 18, 43, -1), W - 46 - 39, 196 - 124);
  p.draw(bigPine(190, 28, 44, -1), W - 39, 212 - 192);
  // Farn und Gestrüpp am Waldrand
  for (const [x, y, s] of [[8, 214, 1], [70, 200, 2], [404, 201, 3], [466, 216, 4], [118, 190, 5], [358, 190, 6]] as const) {
    p.draw(fern(s), x - 9, y - 9, x > W / 2);
  }

  // Bank hinter den Verdächtigen: zwei Baumstämme
  p.draw(log(176, 13, 51, 'right', 0.55), 62, 203);
  p.draw(log(166, 12, 52, 'left', 0.55), 252, 206);
  // Bänke vorne links und rechts vom Feuer
  p.draw(log(82, 14, 53, 'right', 1), 112, 248);
  p.draw(log(82, 14, 54, 'left', 1), 286, 248);
  // Baumstumpf mit Blechtasse ganz links, Laterne/Rucksack-Ersatz: Holzstapel rechts
  p.draw(stump(), 14, 242);
  p.draw(woodpile(), W - 54, 246);
}

function paintMoon(p: Pix, cx: number, cy: number) {
  // Hof in zwei geditherten Ringen
  for (let y = cy - 22; y <= cy + 22; y++) {
    for (let x = cx - 22; x <= cx + 22; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 21 && (d < 15 || (x + y) % 2 === 0)) p.px(x, y, d < 15 ? '#1d2b57' : NIGHT.halo);
    }
  }
  const m = new Pix(26, 26);
  m.disc(13, 13, 10, NIGHT.moon);
  m.overlayOn(() => {
    m.disc(15, 15, 9, NIGHT.moonShade);
    m.disc(13.5, 12.5, 8.5, NIGHT.moon);
    m.px(17, 9, NIGHT.moonShade).px(18, 15, NIGHT.moonShade).rect(16, 18, 2, 1, NIGHT.moonShade);
  });
  // Sichel: von links oben eine Scheibe herausschneiden
  m.g.globalCompositeOperation = 'destination-out';
  m.disc(8, 10, 9, '#000');
  m.g.globalCompositeOperation = 'source-over';
  p.draw(m, cx - 13, cy - 13);
}

/** Reihe aus Tannen-Silhouetten mit gezackten Etagen */
function treeline(p: Pix, c: string, base: number, hs: [number, number], ws: [number, number], step: number, r: () => number) {
  for (let x = -10; x < W + 10; x += step + Math.floor(r() * step * 0.8)) {
    const h = hs[0] + Math.floor(r() * (hs[1] - hs[0]));
    const hw = ws[0] + Math.floor(r() * (ws[1] - ws[0]));
    pineSil(p, x, base, h, hw, c);
  }
}

function pineSil(p: Pix, cx: number, base: number, h: number, halfW: number, c: string) {
  const tiers = Math.max(3, Math.round(h / 11));
  const tip = base - h;
  p.px(cx, tip - 1, c);
  for (let y = tip; y < base; y++) {
    const t = (y - tip) / h;
    const tierT = (t * tiers) % 1;
    const half = Math.max(0.5, t * halfW * (0.62 + 0.38 * tierT));
    p.hline(cx - half, y, half * 2 + 1, c);
  }
}

function paintClearing(p: Pix) {
  const r = rng(314);
  const top = 182;
  // Feuerschein: elliptische Zonen um das Feuer, Übergänge gedithert
  const radii = [150, 108, 76, 50, 30];
  for (let y = top; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot((x - FIRE.x) * 1, (y - FIRE.y + 6) * 2.1);
      const dither = ((x + y) % 2 === 0 ? 4 : -4) + (((x >> 1) + (y >> 1)) % 2 === 0 ? 2 : -2);
      let c = NIGHT.grass;
      for (let i = 0; i < radii.length; i++) if (d + dither < radii[i]) c = NIGHT.lit[i];
      p.px(x, y, c);
    }
  }
  // Waldrand: unregelmäßige Kante, etwas dunkler
  for (let x = 0; x < W; x++) {
    const e = 2 + Math.round(Math.sin(x * 0.21) * 1.5 + Math.sin(x * 0.07) * 2);
    p.vline(x, top, e, NIGHT.grassDark);
  }
  // Halme, Büschel und ein paar Steinchen – im Lichtkreis heller
  const blade = (x: number, y: number) => {
    const d = Math.hypot(x - FIRE.x, (y - FIRE.y) * 2.1);
    return d < 70 ? ['#8a6a34', '#5a4424'] : d < 120 ? ['#4a5a2c', '#2a3a20'] : [NIGHT.grassLight, NIGHT.grassDark];
  };
  for (let i = 0; i < 700; i++) {
    const x = Math.floor(r() * W);
    const y = top + 3 + Math.floor(r() * (H - top - 3));
    const [light, dark] = blade(x, y);
    p.rect(x, y, 1, 2, r() < 0.5 ? light : dark);
  }
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(r() * W);
    const y = top + 4 + Math.floor(r() * (H - top - 6));
    const [light, dark] = blade(x, y);
    p.px(x, y, dark).px(x + 2, y, dark).px(x + 1, y + 1, dark).px(x, y - 1, light).px(x + 2, y - 1, light);
  }
  for (let i = 0; i < 16; i++) {
    const x = Math.floor(r() * W);
    const y = top + 8 + Math.floor(r() * (H - top - 10));
    const near = Math.hypot(x - FIRE.x, (y - FIRE.y) * 2.1) < 90;
    p.rect(x, y, 2, 1, near ? '#b08a6a' : '#3d4550').px(x, y + 1, NIGHT.stoneDark);
  }
  // Ein paar Pilze und Blümchen am Rand der Lichtung
  for (const [x, y] of [[36, 232], [88, 246], [448, 238], [404, 258], [160, 214]] as const) {
    p.px(x, y, '#e6dccb').px(x, y - 1, '#c8463a').px(x - 1, y - 1, '#c8463a').px(x + 1, y - 1, '#c8463a').px(x, y - 2, '#c8463a');
  }
  for (const [x, y] of [[24, 258], [130, 236], [340, 232], [462, 250], [212, 196], [290, 198]] as const) {
    p.px(x, y, '#9fb6ff').px(x + 2, y + 1, '#d8e0ff');
  }
}

// ------------------------------------------------------------------ Einzelteile

/** Große Tanne: dunkelgrün, oben kühle Mondkante, unten warme Kante zur Feuerseite (`fireSide` 1 = rechts) */
export function bigPine(h: number, halfW: number, seed: number, fireSide: 1 | -1): Pix {
  const r = rng(seed);
  const w = halfW * 2 + 3;
  const p = new Pix(w, h + 2);
  const cx = halfW + 1;
  const trunkH = Math.round(h * 0.1);
  const crown = h - trunkH;
  p.rect(cx - 2, crown - 4, 5, trunkH + 5, NIGHT.barkDark);
  p.vline(cx + (fireSide > 0 ? 2 : -2), crown - 2, trunkH + 3, NIGHT.bark);
  const tiers = Math.max(5, Math.round(crown / 17));
  const rows: [number, number][] = [];
  for (let y = 1; y < crown; y++) {
    const t = y / crown;
    const tierT = (t * tiers) % 1;
    const half = Math.max(0.5, t * halfW * (0.55 + 0.45 * Math.pow(tierT, 0.8)) + (r() - 0.5) * 1.2);
    rows.push([y, half]);
    p.hline(cx - half, y, half * 2 + 1, tierT < 0.18 && y > 6 ? NIGHT.pineDark : NIGHT.pine);
  }
  p.px(cx, 0, NIGHT.pine);
  p.overlayOn(() => {
    p.speckle(0, 0, w, crown, NIGHT.pineLight, crown * 1.2, r);
    p.speckle(0, 0, w, crown, NIGHT.pineDark, crown * 0.8, r);
  });
  // Kanten: Mondlicht oben auf der Gegenseite, warmes Feuer unten auf der Feuerseite
  for (const [y, half] of rows) {
    const t = y / crown;
    const edgeFire = Math.round(cx + fireSide * half);
    const edgeMoon = Math.round(cx - fireSide * half);
    if (t < 0.55 && half > 1.5) p.px(edgeMoon, y, NIGHT.pineMoon);
    if (t > 0.35) {
      p.px(edgeFire, y, t > 0.7 ? NIGHT.pineRimHot : NIGHT.pineRim);
      if (t > 0.65 && half > 3) p.px(edgeFire - fireSide, y, NIGHT.pineRim);
    }
  }
  p.outline(NIGHT.outline);
  return p;
}

/** Farnbüschel am Waldrand (18 × 12) */
function fern(seed: number): Pix {
  const r = rng(90 + seed);
  const p = new Pix(19, 12);
  for (let i = 0; i < 5; i++) {
    const dir = (i - 2) * 0.55 + (r() - 0.5) * 0.2;
    for (let s = 0; s < 9; s++) {
      const x = 9 + Math.sin(dir) * s;
      const y = 11 - Math.cos(dir) * s * 0.9 + (s * s) / 30;
      p.px(x, y, s > 5 ? NIGHT.pineLight : NIGHT.pine);
      if (s > 1 && s % 2 === 0) p.px(x + (dir < 0 ? -1 : 1), y + 1, NIGHT.pineDark);
    }
  }
  p.outline(NIGHT.outline);
  return p;
}

/**
 * Liegender Baumstamm als Bank (Fußpunkt = Unterkante): leicht unregelmäßige Oberkante, Aststummel und Moos oben,
 * Schnittfläche mit Jahresringen an einem Ende, abgebrochenes anderes Ende; `lit` = wie stark das Feuer ihn anstrahlt.
 * Das Bild ist `len + 2` breit und `d + 6` hoch (4 px Luft oben für Stummel und Moos).
 */
export function log(len: number, d: number, seed: number, cutEnd: 'left' | 'right', lit: number): Pix {
  const r = rng(seed);
  const p = new Pix(len + 2, d + 6);
  const y0 = 5;
  const bottom = y0 + d - 1;
  const cutX = cutEnd === 'right' ? len - 3 : 4;
  // Körper: Spalte für Spalte, Oberkante wellig, abgebrochenes Ende ausgefranst
  const wob = r() * 6;
  for (let x = 1; x <= len; x++) {
    const fromBroken = cutEnd === 'right' ? x - 1 : len - x;
    const top = y0 + (Math.sin(x * 0.09 + wob) > 0.55 ? -1 : 0) + (Math.sin(x * 0.23 + wob * 2) > 0.85 ? 1 : 0);
    let t = top;
    let b = bottom;
    if (fromBroken < 3) {
      t += [3, 1, 0][fromBroken] + (fromBroken === 0 ? Math.floor(r() * 2) : 0);
      b -= [2, 1, 0][fromBroken];
    }
    const fromCut = Math.abs(x - cutX);
    if (fromCut <= 3 && ((cutEnd === 'right' && x > cutX) || (cutEnd === 'left' && x < cutX))) continue;
    p.vline(x, t, b - t + 1, NIGHT.bark);
  }
  // Aststummel oben
  for (let i = 0; i < Math.max(1, Math.round(len / 70)); i++) {
    const sx = 12 + Math.floor(r() * (len - 24));
    p.rect(sx, y0 - 3, 3, 4, NIGHT.bark).hline(sx, y0 - 3, 3, NIGHT.cutDark).px(sx + 1, y0 - 3, NIGHT.cut);
  }
  p.overlayOn(() => {
    // Rinde: Längsrillen, kurze Querrisse, Knubbel
    for (let y = y0 + 2; y < bottom - 1; y += 3) {
      let x = 2 + Math.floor(r() * 6);
      while (x < len - 2) {
        const l = 4 + Math.floor(r() * 12);
        p.hline(x, y, l, NIGHT.barkDark);
        x += l + 3 + Math.floor(r() * 8);
      }
    }
    for (let i = 0; i < len / 9; i++) p.vline(2 + Math.floor(r() * (len - 2)), y0 + 1 + Math.floor(r() * (d - 4)), 2, NIGHT.barkDark);
    for (let i = 0; i < len / 30; i++) {
      const kx = 8 + Math.floor(r() * (len - 16));
      p.ellipse(kx, y0 + 3 + r() * (d - 7), 2, 1.5, NIGHT.barkDark).px(kx, y0 + 2, NIGHT.barkLight);
    }
    // Oberseite: kühles Nachtlicht, Moospolster
    for (let x = 0; x < len + 2; x++) {
      for (let y = 0; y < y0 + 2; y++) {
        if (p.g.getImageData(x, y, 1, 1).data[3]) {
          p.px(x, y, NIGHT.barkLight);
          break;
        }
      }
    }
    for (let i = 0; i < Math.max(1, Math.round(len / 45)); i++) {
      const mx = 6 + Math.floor(r() * (len - 20));
      const mw = 6 + Math.floor(r() * 10);
      p.rect(mx, y0 - 1, mw, 2, '#2f5a2c').rect(mx + 1, y0 + 1, mw - 2, 1, '#23452a');
      p.px(mx + 2, y0 - 1, '#4f8a3a').px(mx + mw - 3, y0 - 1, '#4f8a3a');
    }
    // Vorderseite warm vom Feuer angestrahlt
    const litRows = Math.max(1, Math.round(d * 0.45 * lit));
    for (let k = 0; k < litRows; k++) {
      const y = bottom - 1 - k;
      for (let x = 0; x < len + 2; x++) if (k < litRows / 2 || (x + y) % 2 === 0) p.px(x, y, k === 0 && lit > 0.8 ? NIGHT.barkHot : NIGHT.barkLit);
    }
    p.hline(0, bottom, len + 2, NIGHT.barkDark);
  });
  // Schnittfläche mit Jahresringen
  const ecy = y0 + (d - 1) / 2;
  p.ellipse(cutX, ecy, 3.6, d / 2, NIGHT.cutDark);
  p.ellipse(cutX, ecy, 2.8, d / 2 - 1, NIGHT.cut);
  p.ellipse(cutX, ecy, 1.6, d / 4 + 0.5, NIGHT.cutDark);
  p.ellipse(cutX, ecy, 0.8, d / 8 + 0.3, NIGHT.cut);
  if (lit > 0.8) p.vline(cutX + (cutEnd === 'right' ? 2 : -2), Math.round(ecy), Math.floor(d / 2) - 1, '#e8b77a');
  p.outline(NIGHT.outline);
  return p;
}

/** Baumstumpf mit Blechtasse */
function stump(): Pix {
  const p = new Pix(26, 24);
  p.rect(3, 9, 20, 13, NIGHT.bark);
  p.rect(1, 19, 24, 4, NIGHT.bark);
  p.overlayOn(() => {
    for (const x of [6, 11, 16, 20]) p.vline(x, 10, 12, NIGHT.barkDark);
    p.vline(22, 10, 12, NIGHT.barkLit).vline(21, 12, 10, NIGHT.barkLight);
  });
  p.ellipse(13, 9, 10, 3, NIGHT.cutDark);
  p.ellipse(13, 9, 9, 2.3, NIGHT.cut);
  p.ellipse(13, 9, 5, 1.2, NIGHT.cutDark);
  p.ellipse(13, 9, 2.5, 0.6, NIGHT.cut);
  // Blechtasse
  p.rect(14, 2, 6, 6, '#7d8896').vline(19, 2, 6, '#b5bfcb').hline(14, 2, 6, '#5e6670');
  p.rect(20, 3, 2, 1, '#5e6670').rect(21, 3, 1, 3, '#5e6670').rect(20, 5, 2, 1, '#5e6670');
  p.outline(NIGHT.outline);
  return p;
}

/** Kleiner Holzstapel (Nachschub fürs Feuer) */
function woodpile(): Pix {
  const p = new Pix(44, 20);
  const end = (x: number, y: number) => {
    p.disc(x, y, 4, NIGHT.cutDark).disc(x, y, 3, NIGHT.cut).px(x, y, NIGHT.cutDark);
  };
  p.rect(4, 11, 36, 8, NIGHT.bark).rect(9, 4, 26, 8, NIGHT.bark);
  p.overlayOn(() => {
    p.hline(4, 14, 36, NIGHT.barkDark).hline(9, 7, 26, NIGHT.barkDark);
    p.rect(4, 17, 36, 2, NIGHT.barkLit);
  });
  end(5, 15);
  end(13, 15);
  end(21, 15);
  end(10, 8);
  end(18, 8);
  p.outline(NIGHT.outline);
  return p;
}

// ------------------------------------------------------------------ Lagerfeuer (Animation)

/** Lagerfeuer, ein Flacker-Bild (40 × 30): Steinkreis, gekreuzte Scheite, Flammen */
export function campfireFrame(frame: number): Pix {
  const W2 = 40;
  const H2 = 30;
  const cx = 20;
  const p = new Pix(W2, H2);
  const r = rng(700 + frame * 13);
  // Hintere Steine
  const back = new Pix(W2, H2);
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + (i / 5) * Math.PI;
    back.ellipse(cx + Math.cos(a) * 15, 24 + Math.sin(a) * 3.2, 2.6, 1.8, i % 2 ? NIGHT.stone : NIGHT.stoneDark);
  }
  back.outline(NIGHT.outline);
  p.draw(back, 0, 0);
  // Flammen: Zungen unterschiedlicher Höhe, pro Bild neu gewürfelt
  const fl = new Pix(W2, H2);
  const tongues = [-8, -4, 0, 4, 8].map((dx, i) => ({
    x: cx + dx + (r() - 0.5) * 1.6,
    h: (i === 2 ? 17 : i === 1 || i === 3 ? 13 : 8) + r() * 5,
    w: i === 2 ? 4.2 : 3.2,
    lean: (r() - 0.5) * 3,
  }));
  const layer = (shrink: number, c: string) => {
    for (const t of tongues) {
      const hh = t.h * shrink;
      for (let k = 0; k < hh; k++) {
        const u = k / hh;
        const half = t.w * shrink * Math.sqrt(1 - u) * (u < 0.15 ? 0.85 + u : 1);
        fl.hline(t.x + t.lean * u - half, 23 - k, half * 2 + 1, c);
      }
    }
    fl.ellipse(cx, 21, 10 * shrink, 3.5 * shrink, c);
  };
  layer(1, NIGHT.flameDark);
  layer(0.78, NIGHT.flame);
  layer(0.52, NIGHT.ember);
  fl.ellipse(cx, 21, 3.5, 1.8, NIGHT.core);
  fl.outline(NIGHT.flameLine);
  // Lose Funken über den Flammen
  for (let i = 0; i < 3; i++) fl.px(cx - 6 + Math.floor(r() * 13), 1 + Math.floor(r() * 5), i ? NIGHT.ember : NIGHT.core);
  p.draw(fl, 0, 0);
  // Gekreuzte Scheite über dem Flammenfuß
  const lg = new Pix(W2, H2);
  const stick = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      lg.rect(x, y, 2, 3, NIGHT.bark);
      lg.px(x, y, NIGHT.barkLight).px(x + 1, y + 2, NIGHT.barkHot);
    }
  };
  stick(8, 25, 30, 20);
  stick(31, 25, 9, 20);
  lg.ellipse(9, 21.5, 1.4, 1.4, NIGHT.cut).ellipse(30, 21.5, 1.4, 1.4, NIGHT.cut);
  lg.px(19 + (frame % 2), 23, NIGHT.core).px(16, 24, NIGHT.ember).px(23, 24, NIGHT.ember);
  lg.outline(NIGHT.outline);
  p.draw(lg, 0, 0);
  // Vordere Steine
  const front = new Pix(W2, H2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * Math.PI;
    const sx = cx + Math.cos(a) * 16;
    const sy = 25 + Math.sin(a) * 2.6;
    front.ellipse(sx, sy, 3, 2.1, NIGHT.stone);
    front.px(sx - 1, sy - 2, NIGHT.stoneLit).px(sx, sy - 2, NIGHT.stoneLit).px(sx + 1, sy - 1, shade(NIGHT.stoneLit, 0.8));
  }
  front.outline(NIGHT.outline);
  p.draw(front, 0, 0);
  return p;
}

/**
 * Feuerschein als Textur: konzentrische Ellipsen in Pixel-Stufen (weiß – die Szene tönt sie und legt sie additiv
 * darüber). Breite `w`, Höhe `h`, Mitte unten-mittig.
 */
export function glowPix(w: number, h: number, steps = 5): Pix {
  const p = new Pix(w, h);
  for (let i = 0; i < steps; i++) {
    const f = 1 - i / steps;
    const a = 0.16 + (i / steps) * 0.1;
    p.ellipse(w / 2, h / 2, (w / 2) * f, (h / 2) * f, `rgba(255,255,255,${a.toFixed(2)})`);
  }
  return p;
}
