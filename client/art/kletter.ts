/**
 * Gipfelsturm: Pixel-Art der vier Kletter-Türme (Baustellen-Kran, Eis-Gipfel, Dschungel-Tempel, Wolken-Schloss).
 * - `klFarPix()`: Himmel + Fernsicht als hohes Bild (Parallax, wird langsamer verschoben)
 * - `klTowerPix()`: Kulisse direkt hinter den Plattformen (so hoch wie der Turm): Kranmast, Felswand, Tempelmauer …
 *   samt Leitern – gedämpft, damit Plattformen und Figuren davor klar zu lesen sind
 * - `klPlatPix()`: eine Plattform je `look` (Oberkante = Füße), dazu Pendel, Drehbalken, Kugeln, Fähnchen, Ziel
 * Alles prozedural aus `Pix`, deterministisch (gleicher Seed = gleiches Bild).
 */
import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { KL, type KlMap, type KlMapId } from '../../shared/kletter';

const O = C.outline;

/** Zwei Farben mischen (0 = a, 1 = b) */
function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** Höhe der Fernsicht (Parallax-Faktor `KL_FAR_F`): reicht von ganz unten bis ganz oben */
export const KL_FAR_F = 0.35;
export const klFarH = (map: KlMap) => Math.ceil(KL.VIEW_H + (map.H - KL.VIEW_H) * KL_FAR_F) + 2;

/** Farben je Karte: Himmel unten → oben, Dunst, Akzent (Fähnchen, Höhen-Turm) */
export const KL_THEME: Record<KlMapId, { sky: string[]; haze: string; accent: number; ink: string; hud: number; hudLine: number }> = {
  kran: { sky: ['#f6c68a', '#9cc6ea', '#5f9bd8', '#3c6fb4'], haze: 'rgba(240,214,180,0.35)', accent: 0xf2c33a, ink: '#fff4d6', hud: 0x2a2f3a, hudLine: 0xf2c33a },
  eis: { sky: ['#e8f4fb', '#bfe0f4', '#8cc3ea', '#4f8fd0'], haze: 'rgba(240,248,255,0.45)', accent: 0xe04a3f, ink: '#ffffff', hud: 0x1f3550, hudLine: 0x9fd8f8 },
  tempel: { sky: ['#f2d68a', '#b8d89a', '#7fbf96', '#4f9a8a'], haze: 'rgba(230,240,200,0.4)', accent: 0xffd25e, ink: '#fff4d6', hud: 0x23361f, hudLine: 0xffd25e },
  wolken: { sky: ['#ffd9ec', '#d8c8f4', '#a8c4f4', '#6f8fe0'], haze: 'rgba(255,240,250,0.45)', accent: 0xf07aa8, ink: '#ffffff', hud: 0x3a2f5a, hudLine: 0xffd25e },
};

// ================================================================== Fernsicht (Parallax)

/** Himmel (unten warm/hell, oben tief) und Silhouetten weit hinten – sichtbar ist ein 480 × 270-Ausschnitt */
export function klFarPix(map: KlMap): Pix {
  const h = klFarH(map);
  const p = new Pix(480, h);
  const th = KL_THEME[map.id];
  // Himmel von oben (tief) nach unten (Horizont): weiche Stufen, je 6 px ein Farbband
  const cols = [...th.sky].reverse();
  for (let y = 0; y < h; y += 6) {
    const k = (y / h) * (cols.length - 1);
    const i = Math.min(cols.length - 2, Math.floor(k));
    p.rect(0, y, 480, 6, mix(cols[i], cols[i + 1], k - i));
  }
  const r = rng(map.H + map.id.length * 31);
  // Sterne/Funkeln ganz oben (Eis, Wolken: hell → wenige)
  for (let i = 0; i < 70; i++) {
    const y = Math.floor(r() * h * 0.25);
    p.px(Math.floor(r() * 480), y, `rgba(255,255,255,${(0.3 + r() * 0.5).toFixed(2)})`);
  }
  // Wolken quer verteilt
  const cloud = (cx: number, cy: number, s: number, c = '#ffffff') => {
    p.ellipse(cx, cy, 22 * s, 6 * s, c);
    p.ellipse(cx - 9 * s, cy - 4 * s, 10 * s, 6 * s, c);
    p.ellipse(cx + 9 * s, cy - 4 * s, 12 * s, 7 * s, c);
  };
  for (let i = 0; i < 16; i++) cloud(r() * 480, 20 + r() * (h - 120), 0.5 + r() * 0.9, map.id === 'tempel' ? 'rgba(255,255,240,0.7)' : 'rgba(255,255,255,0.85)');
  const base = h;
  if (map.id === 'kran') {
    // Stadt-Silhouette am Horizont, zwei Reihen Hochhäuser im Dunst
    for (const far of [true, false]) {
      let x = far ? -4 : 2;
      while (x < 480) {
        const w = 14 + Math.floor(r() * 22);
        const top = base - (far ? 70 : 40) - Math.floor(r() * (far ? 60 : 50));
        const body = far ? '#a9b8cc' : '#8798b0';
        p.rect(x, top, w, base - top, body);
        for (let y = top + 3; y < base - 2; y += 4) for (let wx = x + 2; wx < x + w - 2; wx += 3) if (r() < 0.4) p.px(wx, y, far ? '#c3cfdd' : '#f6dc96');
        x += w + (far ? -2 : 4) + Math.floor(r() * 12);
      }
    }
    // Ferne Kräne
    for (const cx of [60, 300]) {
      const top = base - 150 - Math.floor(r() * 30);
      for (let y = top; y < base - 30; y++) p.px(cx, y, 'rgba(214,170,60,0.6)').px(cx + 4, y, 'rgba(214,170,60,0.6)');
      p.rect(cx - 50, top, 90, 2, 'rgba(214,170,60,0.6)');
    }
  } else if (map.id === 'eis') {
    // Bergketten (hinten blau-weiß, vorne kräftiger) mit Schneekappen
    for (const [col, snow, amp, off] of [['#b6cde6', '#eef6fc', 110, 60], ['#8eaacb', '#e3eef8', 80, 20]] as const) {
      let y = base - off - amp / 2;
      for (let x = 0; x < 480; x++) {
        y += (r() - 0.5) * 6 + Math.sin(x / 37) * 1.2;
        y = Math.max(base - off - amp, Math.min(base - off - 10, y));
        p.vline(x, Math.floor(y), base - Math.floor(y), col);
        p.vline(x, Math.floor(y), 4 + Math.floor(r() * 4), snow);
      }
    }
  } else if (map.id === 'tempel') {
    // Dschungel-Hügel mit Nebelbänken, ferne Stufenpyramide
    p.rect(330, base - 120, 70, 120, '#6f9a7a');
    for (let k = 0; k < 6; k++) p.rect(330 + k * 6, base - 120 + k * 12, 70 - k * 12, 4, '#7faa86');
    for (const [col, off] of [['#5f8f6a', 70], ['#4a7a58', 30]] as const) {
      for (let x = 0; x < 480; x += 6) {
        const top = base - off - 10 - Math.floor(r() * 26);
        p.ellipse(x, top + 8, 9, 10, col);
        p.rect(x - 6, top + 8, 12, base - top, col);
      }
    }
    for (let y = base - 60; y < base; y += 3) p.hline(0, y, 480, 'rgba(230,240,210,0.12)');
  } else {
    // Schwebende Inseln und ein fernes Schloss auf Wolken
    for (const [cx, cy, s] of [[90, h * 0.55, 1], [380, h * 0.35, 0.8], [250, h * 0.75, 0.7]] as const) {
      p.ellipse(cx, cy, 30 * s, 8 * s, '#c9b8e8');
      p.ellipse(cx, cy + 6 * s, 20 * s, 10 * s, '#a996d0');
      p.rect(cx - 6 * s, cy - 16 * s, 12 * s, 14 * s, '#e8dcf8');
      p.rect(cx - 2 * s, cy - 24 * s, 4 * s, 8 * s, '#e8dcf8');
    }
    for (let i = 0; i < 10; i++) cloud(r() * 480, base - 20 - r() * 40, 1.2 + r(), '#ffffff');
  }
  // Dunst am Horizont
  for (let y = base - 50; y < base; y++) p.hline(0, y, 480, th.haze);
  return p;
}

// ================================================================== Kulisse am Turm

/** Kulisse direkt hinter den Plattformen (446 × H): gedämpft – davor stehen Plattformen und Figuren */
export function klTowerPix(map: KlMap): Pix {
  const p = new Pix(KL.LEVEL_W, map.H);
  const r = rng(map.H * 7 + 3);
  const H = map.H;
  if (map.id === 'kran') {
    // Rohbau links unten (Betondecken mit Fensterlöchern), Gerüst-Ständer, Kranmast rechts
    const conc = 'rgba(175,170,160,0.78)';
    p.rect(0, H * 0.45, 150, H * 0.55, conc);
    for (let y = Math.floor(H * 0.45); y < H; y += 46) {
      p.rect(0, y, 152, 4, 'rgba(211,206,196,0.7)');
      for (let x = 12; x < 140; x += 30) p.rect(x, y + 12, 18, 24, 'rgba(58,62,72,0.45)');
    }
    for (const x of [100, 214, 330]) {
      for (let y = 140; y < H; y++) if (y % 2 === 0) p.px(x, y, 'rgba(120,128,138,0.45)');
      for (let y = 160; y < H; y += 60) {
        p.hline(x - 40, y, 80, 'rgba(120,128,138,0.35)');
        for (let k = 0; k < 40; k++) p.px(x - 40 + k * 2, y + k, 'rgba(120,128,138,0.25)');
      }
    }
    // Kranmast (gelbes Gitter)
    const mx = 384;
    const mast = 'rgba(232,180,58,0.55)';
    p.rect(mx, 70, 3, H - 70, mast).rect(mx + 26, 70, 3, H - 70, mast);
    for (let y = 70; y < H; y += 14) {
      p.hline(mx, y, 29, mast);
      for (let k = 0; k < 14; k++) p.px(mx + Math.round((k / 14) * 26), y + k, mast);
    }
    // Schutznetze
    for (const [x0, y0, w, h] of [[150, 980, 110, 120], [260, 380, 120, 150], [20, 600, 100, 110]] as const) {
      p.rect(x0, y0, w, h, 'rgba(60,130,80,0.16)');
      for (let x = x0; x < x0 + w; x += 4) p.vline(x, y0, h, 'rgba(40,100,60,0.18)');
      for (let y = y0; y < y0 + h; y += 4) p.hline(x0, y, w, 'rgba(40,100,60,0.18)');
    }
    // Bauzaun unten
    for (let x = 0; x < KL.LEVEL_W; x += 3) p.vline(x, H - 34, 24, x % 6 ? 'rgba(160,168,176,0.5)' : 'rgba(110,118,126,0.6)');
    p.hline(0, H - 34, KL.LEVEL_W, 'rgba(110,118,126,0.7)');
  } else if (map.id === 'eis') {
    // Felswand: Felsbrocken (oben heller, mit Schneekappe), dazwischen Eisadern
    for (let y = -10; y < H + 20; y += 22) {
      for (let x = ((y / 22) % 2) * -18; x < KL.LEVEL_W + 30; x += 36) {
        const k = y / H;
        const base = mix('#6f8199', '#a8b8cc', 1 - k);
        const w = 30 + r() * 10;
        const h = 18 + r() * 8;
        p.ellipse(x + r() * 6, y + r() * 4, w / 2, h / 2, `${base}66`);
        p.ellipse(x + r() * 6 - 3, y - h / 4, w / 3, h / 5, 'rgba(240,248,255,0.28)');
      }
    }
    for (let i = 0; i < 26; i++) {
      let x = r() * KL.LEVEL_W;
      let y = r() * H;
      for (let k = 0; k < 40; k++) {
        p.px(x, y, 'rgba(170,220,250,0.5)');
        x += (r() - 0.5) * 3;
        y += 1 + r();
      }
    }
  } else if (map.id === 'tempel') {
    // Tempelmauer aus Quadern mit Glyphen, Lianen, ein Wasserfall rechts
    // Schattige Mauer (dunkler als die Plattformen davor), Quader mit hellerer Oberkante
    for (let y = 0; y < H; y += 14) {
      const k = y / H;
      p.rect(0, y, KL.LEVEL_W, 14, mix('#4f5a42', '#7a8064', 1 - k));
      p.hline(0, y + 1, KL.LEVEL_W, 'rgba(160,160,120,0.25)');
      p.hline(0, y, KL.LEVEL_W, 'rgba(30,36,24,0.55)');
      for (let x = (y / 14) % 2 ? 0 : 18; x < KL.LEVEL_W; x += 36) p.vline(x, y, 14, 'rgba(30,36,24,0.55)');
    }
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(r() * 12) * 36 + 8;
      const y = Math.floor(r() * (H / 14)) * 14 + 3;
      const g = 'rgba(30,36,24,0.5)';
      if (r() < 0.5) p.rect(x, y, 8, 2, g).rect(x + 3, y + 2, 2, 6, g);
      else p.rect(x, y, 2, 8, g).rect(x + 6, y, 2, 8, g).rect(x, y + 3, 8, 2, g);
    }
    // Wasserfall
    for (let y = 0; y < H; y++) {
      const w = 22 + Math.sin(y / 9) * 2;
      p.hline(KL.LEVEL_W - 40, y, w, y % 6 < 3 ? 'rgba(160,215,240,0.45)' : 'rgba(210,240,255,0.5)');
    }
    // Lianen und Blätter
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(r() * (KL.LEVEL_W - 50));
      const y0 = Math.floor(r() * H);
      const len = 40 + Math.floor(r() * 90);
      for (let k = 0; k < len; k++) {
        const xx = x + Math.round(Math.sin(k / 8) * 2);
        p.px(xx, y0 + k, 'rgba(50,110,50,0.55)');
        if (k % 9 === 0) p.ellipse(xx + (k % 18 ? 3 : -3), y0 + k, 3, 2, 'rgba(70,150,60,0.55)');
      }
    }
  } else {
    // Schlossmauern im Dunst: helle Steinwand mit Fenstern, Türme an den Rändern, Fahnen
    p.rect(30, 0, KL.LEVEL_W - 60, H, 'rgba(160,140,205,0.5)');
    for (let y = 0; y < H; y += 12) {
      p.hline(30, y, KL.LEVEL_W - 60, 'rgba(110,95,165,0.4)');
      for (let x = (y / 12) % 2 ? 30 : 46; x < KL.LEVEL_W - 30; x += 32) p.vline(x, y, 12, 'rgba(110,95,165,0.4)');
    }
    for (let y = 60; y < H; y += 120) {
      for (const x of [90, 200, 320]) {
        p.rect(x, y, 14, 22, 'rgba(90,80,140,0.35)');
        p.ellipse(x + 7, y, 7, 6, 'rgba(90,80,140,0.35)');
      }
    }
    for (const x of [0, KL.LEVEL_W - 30]) {
      p.rect(x, 0, 30, H, 'rgba(220,210,245,0.4)');
      for (let y = 20; y < H; y += 90) p.rect(x + 10, y, 10, 16, 'rgba(90,80,140,0.35)');
    }
    for (let i = 0; i < 40; i++) {
      const x = r() * KL.LEVEL_W;
      const y = r() * H;
      p.ellipse(x, y, 20 + r() * 30, 6 + r() * 6, 'rgba(255,255,255,0.35)');
    }
  }
  // Leitern
  for (const L of map.ladders) {
    const look = map.id === 'eis' ? 'rope' : map.id === 'tempel' ? 'vine' : map.id === 'wolken' ? 'gold' : 'steel';
    p.draw(klLadderPix(look, L.bottom - L.top), L.x - 7, L.top - 2);
  }
  return p;
}

/** Leiter (14 breit): Stahl (Gerüst), Seil (Eis), Liane (Tempel), Gold (Wolken) */
export function klLadderPix(look: string, h: number): Pix {
  const p = new Pix(14, h + 2);
  const rail = look === 'rope' ? '#a8784a' : look === 'vine' ? '#3f8a32' : look === 'gold' ? '#f2c33a' : '#9aa3ad';
  const rung = look === 'rope' ? '#c89a5e' : look === 'vine' ? '#5fae42' : look === 'gold' ? '#ffe08a' : '#c8d0d8';
  p.rect(1, 0, 2, h + 2, rail).rect(11, 0, 2, h + 2, rail);
  for (let y = 4; y < h; y += 6) p.rect(3, y, 8, 2, rung);
  if (look === 'vine') for (let y = 2; y < h; y += 11) p.ellipse(y % 22 ? 0 : 13, y, 2, 2, '#86cc55');
  p.outline(O);
  return p;
}

// ================================================================== Plattformen

/** Dicke (px unter der Oberkante) je Optik */
export const KL_THICK: Record<string, number> = {
  ground: 22, snow: 22, mud: 22, cloudbank: 22,
  girder: 8, board: 6, pallet: 8, deck: 9, belt: 9, hook: 8, mattress: 9, lift: 7, jib: 10,
  rock: 12, ice: 9, floe: 8, ledge: 14, gondola: 9, summit: 16,
  stone: 12, leaf: 7, block: 14, temple: 14, altar: 16,
  cloud: 10, cushion: 9, beltc: 9, cloudmove: 10, puff: 9, castle: 12, tower: 16,
};
export const klThick = (look: string) => KL_THICK[look] ?? 8;
/** Deko über der Oberkante (Wolken-Bausche, Schneekappe): so viele px ragt die Textur über die Füße hinaus */
export const KL_TOP: Record<string, number> = { cloud: 4, cloudmove: 4, puff: 4, cloudbank: 5, cushion: 2 };
export const klTop = (look: string) => KL_TOP[look] ?? 0;

/** Textur einer Plattform: `w` breit, Oberkante bei y = 0 (darüber ragen höchstens Deko-Pixel nicht hinaus) */
export function klPlatPix(look: string, w: number, seed = 1): Pix {
  w = Math.max(4, Math.round(w));
  const th = klThick(look);
  const top = klTop(look);
  const full = new Pix(w, th + 1 + top);
  const p = top ? new Pix(w, th + 1) : full;
  const r = rng(w * 17 + seed * 131 + look.length);
  switch (look) {
    case 'ground': {
      p.rect(0, 0, w, th, '#a97a43');
      p.rect(0, 0, w, 3, '#c99a5e');
      p.speckle(0, 3, w, th - 3, '#8d6435', w, r);
      p.speckle(0, 0, w, 3, '#ddb47a', w / 4, r);
      for (let x = 6; x < w; x += 23) p.rect(x, 4 + (x % 5), 3, 2, '#7f7b73');
      break;
    }
    case 'snow': {
      p.rect(0, 0, w, th, '#e9f3fb');
      p.rect(0, 0, w, 2, '#ffffff');
      p.speckle(0, 4, w, th - 4, '#cfe2f2', w * 1.5, r);
      break;
    }
    case 'mud': {
      p.rect(0, 0, w, th, '#6b5034');
      p.rect(0, 0, w, 3, '#5fa437');
      for (let x = 0; x < w; x += 3) p.vline(x, -0, 1 + Math.floor(r() * 2), '#7cc04a');
      p.speckle(0, 4, w, th - 4, '#54402a', w, r);
      p.rect(0, th - 6, w, 6, '#3f86b8');
      for (let x = 0; x < w; x += 9) p.hline(x, th - 5, 4, '#93d3f3');
      break;
    }
    case 'cloudbank': {
      p.rect(0, 0, w, th, '#fdf6ff');
      p.speckle(0, 6, w, th - 6, '#e6dcf6', w, r);
      p.rect(0, th - 4, w, 4, '#e6dcf6');
      for (let x = 0; x < w; x += 10) full.disc(x + 5, top + 2, 6, '#ffffff');
      break;
    }
    case 'girder': {
      p.rect(0, 0, w, 2, '#e8674f').rect(0, 2, w, th - 4, '#b9493a').rect(0, th - 2, w, 2, '#8e3329');
      p.hline(0, 0, w, '#f59a7d');
      for (let x = 2; x < w - 2; x += 12) {
        for (let k = 0; k < th - 4; k++) p.px(x + k, 2 + k, '#d9674f');
        p.px(x, 1, '#5e2a22').px(x, th - 2, '#5e2a22');
      }
      break;
    }
    case 'board': {
      p.rect(0, 0, w, th, '#c38c4c');
      p.hline(0, 0, w, '#dcaa66');
      p.hline(0, th - 1, w, '#8d5629');
      for (let x = 20 + Math.floor(r() * 10); x < w - 4; x += 26) p.vline(x, 0, th, '#8d5629');
      for (let i = 0; i < w / 6; i++) p.hline(Math.floor(r() * (w - 5)), 1 + Math.floor(r() * (th - 2)), 3 + Math.floor(r() * 4), '#a9763f');
      break;
    }
    case 'pallet': {
      p.rect(0, 0, w, 3, '#d8b070');
      p.hline(0, 0, w, '#ecca8a');
      for (let x = 0; x < w; x += Math.max(8, Math.floor(w / 4))) p.rect(x, 3, 6, th - 3, '#b98a4c');
      p.rect(0, th - 2, w, 2, '#a9763f');
      break;
    }
    case 'deck': {
      p.rect(0, 0, w, th, '#7f8892');
      p.hline(0, 0, w, '#c8d0d8');
      for (let x = 0; x < w; x += 3) p.vline(x, 1, th - 4, '#66707b');
      for (let x = 0; x < w; x += 8) p.rect(x, th - 3, 4, 3, '#f2c33a').rect(x + 4, th - 3, 4, 3, '#2d2d3a');
      break;
    }
    case 'belt':
    case 'beltc': {
      const gold = look === 'beltc';
      p.rect(0, 0, w, th, gold ? '#b88a3a' : '#3b3b4f');
      p.rect(0, 0, w, 4, gold ? '#f2c33a' : '#55556a');
      // Pfeile auf dem Band (die Szene schiebt die Textur in Laufrichtung)
      for (let x = 2; x < w - 4; x += 12) for (let k = 0; k < 3; k++) p.px(x + k, 1 + k, gold ? '#fff1a8' : '#f2c33a').px(x + k, 3 - k, gold ? '#fff1a8' : '#f2c33a');
      for (let x = 3; x < w - 2; x += 8) p.disc(x + 1, th - 3, 2, gold ? '#ffe08a' : '#9aa3ad');
      break;
    }
    case 'hook': {
      p.rect(0, 0, w, 3, '#d8b070').rect(0, 3, w, th - 3, '#a9763f');
      p.hline(0, 0, w, '#ecca8a');
      for (let x = 4; x < w; x += 10) p.vline(x, 3, th - 3, '#8d5629');
      break;
    }
    case 'mattress':
    case 'cushion': {
      const a = look === 'cushion' ? '#f07aa8' : '#3f8fe0';
      const b = look === 'cushion' ? '#ffd0e4' : '#e8f2fc';
      p.rect(0, 1, w, th - 1, a);
      for (let x = 2; x < w; x += 6) p.rect(x, 1, 3, th - 1, b);
      p.rect(1, 0, w - 2, 2, b);
      if (look === 'cushion') for (const x of [3, w - 4]) p.disc(x, th / 2, 2, '#ffd25e');
      break;
    }
    case 'lift': {
      p.rect(0, 0, w, th, '#f2c33a');
      p.hline(0, 0, w, '#ffe08a');
      for (let x = 0; x < w; x += 6) p.rect(x, th - 3, 3, 3, '#2d2d3a');
      break;
    }
    case 'jib': {
      p.rect(0, 0, w, 2, '#f2c33a').rect(0, th - 2, w, 2, '#d99a2b');
      for (let x = 0; x < w; x += 10) for (let k = 0; k < th - 3; k++) p.px(x + k, 2 + k, '#e8b43a').px(x + 9 - k, 2 + k, '#e8b43a');
      break;
    }
    case 'rock':
    case 'ledge':
    case 'summit': {
      const top = look === 'summit' ? 4 : 3;
      for (let x = 0; x < w; x++) {
        const b = th - Math.floor(Math.abs(Math.sin(x / 7 + seed)) * 4);
        p.vline(x, 0, b, x % 9 < 4 ? '#8e98a6' : '#7a8494');
      }
      p.speckle(0, top, w, th - top - 3, '#6a7484', w, r);
      p.rect(0, 0, w, top, '#ffffff');
      for (let x = 0; x < w; x += 5) p.vline(x, top, 1 + Math.floor(r() * 3), '#e9f3fb');
      break;
    }
    case 'ice': {
      p.rect(0, 0, w, th, '#9fd8f8');
      p.rect(0, 0, w, 2, '#e8f8ff');
      p.rect(0, th - 2, w, 2, '#5fa8d8');
      for (let x = 4; x < w; x += 15) for (let k = 0; k < 5; k++) p.px(x + k, 2 + k, '#ffffff');
      break;
    }
    case 'floe': {
      p.rect(0, 0, w, th, '#bfe6fa');
      p.hline(0, 0, w, '#ffffff');
      for (let x = 6 + Math.floor(r() * 6); x < w; x += 14 + Math.floor(r() * 8)) for (let k = 0; k < th; k++) p.px(x + (k % 3 === 0 ? 1 : 0), k, '#6fb2dc');
      break;
    }
    case 'gondola': {
      p.rect(0, 0, w, th, '#d84a3c');
      p.hline(0, 0, w, '#f08a7d');
      for (let x = 4; x < w - 4; x += 8) p.rect(x, 3, 5, 3, '#cfe6f6');
      break;
    }
    case 'stone':
    case 'temple':
    case 'altar':
    case 'block': {
      const base = look === 'altar' ? '#d9b04a' : look === 'block' ? '#8f8a74' : '#a7a37f';
      p.rect(0, 0, w, th, base);
      p.hline(0, 0, w, shade(base, 1.25));
      p.rect(0, th - 2, w, 2, shade(base, 0.7));
      const blk = look === 'temple' ? 18 : 14;
      for (let x = blk; x < w; x += blk) p.vline(x, 1, th - 2, shade(base, 0.75));
      if (look !== 'altar') {
        // Moos
        for (let x = 0; x < w; x += 2) if (r() < 0.6) p.vline(x, 0, 1 + Math.floor(r() * 3), r() < 0.5 ? '#5fae42' : '#3f8a32');
      } else for (let x = 4; x < w; x += 12) p.rect(x, 5, 6, 4, '#fff1a8');
      if (look === 'temple') for (let x = 6; x < w - 8; x += 18) p.rect(x, 6, 6, 2, shade(base, 0.6)).rect(x + 2, 8, 2, 3, shade(base, 0.6));
      break;
    }
    case 'leaf': {
      p.ellipse(w / 2, 3, w / 2, 4, '#46b04a');
      p.ellipse(w / 2, 2, w / 2 - 2, 2, '#7fd47f');
      p.hline(2, 3, w - 4, '#2f7d32');
      p.rect(w / 2 - 1, 5, 2, th - 5, '#2f7d32');
      break;
    }
    case 'cloud':
    case 'cloudmove':
    case 'puff': {
      const c = look === 'puff' ? '#e8e0f4' : '#ffffff';
      const d = look === 'puff' ? '#c8bce0' : '#d8cdf0';
      // Bausch: runde Kuppen oben (ragen etwas über die Füße), flacher Bauch, Schatten unten
      p.ellipse(w / 2, th / 2, w / 2, th / 2, c);
      p.rect(3, 0, w - 6, th - 3, c);
      p.ellipse(w / 2, th - 2, w / 2 - 3, 2, d);
      for (let x = 4; x < w - 3; x += 8) full.disc(x + 1, top + 1, 4, c);
      if (look === 'cloudmove') for (const s of [-1, 1]) p.ellipse(s < 0 ? 2 : w - 3, 3, 3, 2, '#ffd25e');
      if (look === 'puff') for (let x = 5; x < w - 4; x += 9) p.px(x, th / 2, '#a89cc8');
      break;
    }
    case 'castle':
    case 'tower': {
      p.rect(0, 2, w, th - 2, '#d8cff0');
      for (let x = 0; x < w; x += 8) p.rect(x, 0, 5, 3, '#ece6fa');
      p.hline(0, 2, w, '#f6f2ff');
      for (let x = 6; x < w; x += 16) p.vline(x, 3, th - 4, '#b4a8d8');
      p.rect(0, th - 2, w, 2, '#9a8cc8');
      break;
    }
    default:
      p.rect(0, 0, w, th, '#b8783f');
  }
  if (top) full.draw(p, 0, top);
  full.outline(O);
  return full;
}

// ================================================================== Gefahren, Fähnchen, Ziel

/** Pendel-Gewicht (Mitte = Bildmitte): Kranlast (Betonkübel), Baumstamm */
export function klBobPix(look: string, r: number): Pix {
  const s = Math.ceil(r * 2 + 4);
  const p = new Pix(s, s);
  const c = s / 2;
  if (look === 'log') {
    p.rect(1, c - r * 0.7, s - 2, r * 1.4, '#8d5629');
    p.hline(1, Math.floor(c - r * 0.7), s - 2, '#b8783f');
    p.ellipse(2, c, 2, r * 0.7, '#d39a5c');
    p.disc(2, c, 1, '#8d5629');
  } else {
    // Kranlast: Bündel Stahlträger mit gelb-schwarzen Enden
    p.rect(1, c - r * 0.7, s - 2, r * 1.5, '#b9493a');
    p.hline(1, Math.floor(c - r * 0.7), s - 2, '#e8674f');
    for (let y = Math.floor(c - r * 0.7) + 3; y < c + r * 0.8; y += 4) p.hline(2, y, s - 4, '#8e3329');
    for (const x of [1, s - 4]) for (let y = Math.floor(c - r * 0.7); y < c + r * 0.8; y += 2) p.rect(x, y, 3, 1, y % 4 ? '#f2c33a' : '#2d2d3a');
    p.rect(c - 1, 0, 2, c - r * 0.7, '#3b3b4f');
  }
  p.outline(O);
  return p;
}

/** Drehbalken (Länge 2 · len): goldener Balken mit Sternen an den Enden, Nabe in der Mitte */
export function klBarPix(len: number): Pix {
  const w = len * 2 + 6;
  const p = new Pix(w, 9);
  p.rect(3, 3, w - 6, 3, '#c98a10');
  p.hline(3, 3, w - 6, '#ffd25e');
  for (const x of [3, w - 4]) {
    p.disc(x, 4, 3, '#f07aa8');
    p.px(x, 4, '#ffffff');
  }
  p.disc(w / 2, 4.5, 3, '#9b5fc0');
  p.outline(O);
  return p;
}

/** Kugel: Schneeball, Steinkugel */
export function klBallPix(look: string, r: number): Pix {
  const s = r * 2 + 2;
  const p = new Pix(s, s);
  const snow = look === 'snowball';
  p.disc(s / 2, s / 2, r, snow ? '#ffffff' : '#8f8a80');
  p.disc(s / 2 + 1, s / 2 + 1, r - 2, snow ? '#e3eef8' : '#7a756c');
  p.px(s / 2 - 2, s / 2 - 2, snow ? '#ffffff' : '#b6b0a4');
  p.outline(O);
  return p;
}

/** Fähnchen (Wiedereinstieg): Mast + Wimpel; `on` = jemand war schon hier (Akzentfarbe) */
export function klFlagPix(on: boolean, accent: string, n: number): Pix {
  const p = new Pix(16, 22);
  p.rect(1, 2, 2, 20, '#5e3518');
  p.px(1, 2, '#d39a5c');
  const cloth = on ? accent : '#e8e4d6';
  for (let x = 0; x < 12; x++) p.vline(3 + x, 2 + Math.floor(x / 3), 9 - Math.floor((x * 2) / 3), cloth);
  // Nummer als Punkte
  for (let i = 0; i < Math.min(4, n); i++) p.px(5 + i * 2, 6, on ? '#ffffff' : '#a8a49a');
  p.outline(O);
  return p;
}

/** Ziel je Karte: Richtkranz am Kran, Gipfelkreuz, goldener Götze, Schlossfahne */
export function klGoalPix(map: KlMap): Pix {
  const p = new Pix(34, 44);
  if (map.id === 'kran') {
    // Richtkranz: Kranz mit bunten Bändern an einer Stange
    p.rect(16, 0, 2, 44, '#9aa3ad');
    p.ellipse(17, 14, 11, 6, '#3f8a32');
    p.ellipse(17, 14, 6, 3, 'rgba(0,0,0,0)');
    p.g.clearRect(12, 12, 11, 4);
    for (const [x, c] of [[8, '#e04a3f'], [13, '#f2c33a'], [21, '#3f8fe0'], [26, '#f4efe2']] as const) p.rect(x, 18, 2, 12 + (x % 4) * 2, c);
  } else if (map.id === 'eis') {
    // Gipfelkreuz
    p.rect(15, 2, 4, 42, '#8d5629');
    p.rect(7, 10, 20, 4, '#8d5629');
    p.hline(15, 2, 4, '#d39a5c');
    p.rect(13, 16, 8, 6, '#f2c33a');
  } else if (map.id === 'tempel') {
    // Goldener Götze auf Sockel
    p.rect(9, 30, 16, 14, '#a7a37f');
    p.ellipse(17, 16, 8, 10, '#ffd25e');
    p.rect(11, 22, 12, 9, '#ffd25e');
    p.rect(13, 13, 3, 3, '#7a4a12').rect(19, 13, 3, 3, '#7a4a12');
    p.rect(14, 20, 7, 2, '#7a4a12');
    p.px(12, 9, '#fff1a8').px(13, 8, '#fff1a8');
  } else {
    // Schlossturm-Fahne
    p.rect(4, 0, 2, 44, '#5e3518');
    for (let x = 0; x < 24; x++) p.vline(6 + x, 2 + Math.floor(Math.sin(x / 4) * 2), 12, x % 8 < 4 ? '#f07aa8' : '#ffd25e');
  }
  p.outline(O);
  return p;
}

/** Ziel-Bogen: zwei Pfosten mit kariertem Band „ZIEL“ (32 × 46) */
export function klFinishPix(): Pix {
  const p = new Pix(32, 46);
  p.rect(1, 6, 3, 40, '#5e3518').rect(28, 6, 3, 40, '#5e3518');
  for (let y = 0; y < 3; y++) for (let x = 0; x < 16; x++) p.rect(x * 2, 4 + y * 2, 2, 2, (x + y) % 2 ? '#2d2d3a' : '#fdf7ea');
  p.rect(0, 10, 32, 9, '#e04a3f');
  // „ZIEL“ in 3×5-Pixeln
  const glyph: Record<string, string[]> = {
    Z: ['111', '001', '010', '100', '111'],
    I: ['111', '010', '010', '010', '111'],
    E: ['111', '100', '110', '100', '111'],
    L: ['100', '100', '100', '100', '111'],
  };
  [...'ZIEL'].forEach((ch, i) => glyph[ch].forEach((row, y) => [...row].forEach((v, x) => v === '1' && p.px(8 + i * 4 + x, 12 + y, '#ffffff'))));
  p.outline(O);
  return p;
}

/** Wind-Pfeil (Vorwarnung): zeigt nach rechts, die Szene spiegelt ihn */
export function klWindArrowPix(): Pix {
  const p = new Pix(22, 13);
  p.rect(0, 4, 13, 5, '#ffffff');
  for (let k = 0; k < 7; k++) p.vline(13 + k, k, 13 - k * 2, '#ffffff');
  p.outline(O);
  return p;
}
