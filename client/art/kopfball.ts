import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { paintSky } from './ground';
import type { Look, Team } from '../../shared/types';
import { HAIRS, SHIRTS, SKINS } from '../../shared/avatar';
import { TEAM_INFO } from '../../shared/flunky';
import { KB, type KbField, type KbMode } from '../../shared/kopfball';

/**
 * Pixel-Art für Kopfball-Duell (Flutlicht-Stadion bei Nacht) und Kopf-Korb (Streetball-Court im Hinterhof unter
 * einer Hochbahn, Abendlicht): Kulisse in Ebenen (Fans, Fahnen, Masten, Banden, Bahn – damit sich am TV etwas
 * bewegen kann), Linien passend zur Feldgröße, Tore mit Netz, Korb mit Kettennetz, Bälle und der kleine Körper
 * unter dem Riesenkopf. Welt 480 × 270, Boden bei `KB.GROUND`; der TV zoomt je nach Feldgröße hinein – bei
 * 1 gegen 1 sieht man nur etwa x 80…400, y 85…245 (unter der Tafel), deshalb liegt das Wichtige in diesem Fenster.
 */

const G = KB.GROUND;
const YEL = TEAM_INFO.A.color;
const BLU = TEAM_INFO.B.color;

/** Pix auf ganzzahlige Größe hochskalieren (Pixel bleiben Blöcke) */
export function scaledPix(src: Pix, s: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(src.w * s);
  c.height = Math.round(src.h * s);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(src.canvas, 0, 0, c.width, c.height);
  return c;
}

function mirrored(p: Pix): Pix {
  const q = new Pix(p.w, p.h);
  q.draw(p, 0, 0, true);
  return q;
}

/** 2 × 2-Rastermuster für weiche Übergänge zwischen zwei Tönen */
const bayer = (x: number, y: number) => [[0.125, 0.625], [0.875, 0.375]][y & 1][x & 1];
/** Ton aus einer Reihe wählen (v = 0 … Länge − 1, Zwischenwerte gerastert) */
function tone(tones: string[], v: number, x: number, y: number) {
  const c = Math.max(0, Math.min(tones.length - 1, v));
  const i = Math.floor(c);
  return tones[Math.min(tones.length - 1, c - i > bayer(x, y) ? i + 1 : i)];
}

// ---------------------------------------------------------------- Pixelschrift 3 × 5 (Banden, Anzeigetafel, Graffiti)

const GLYPHS: Record<string, string> = {
  A: 'xxx|x.x|xxx|x.x|x.x', B: 'xx.|x.x|xx.|x.x|xx.', C: 'xxx|x..|x..|x..|xxx', D: 'xx.|x.x|x.x|x.x|xx.',
  E: 'xxx|x..|xx.|x..|xxx', F: 'xxx|x..|xx.|x..|x..', G: 'xxx|x..|x.x|x.x|xxx', H: 'x.x|x.x|xxx|x.x|x.x',
  I: 'xxx|.x.|.x.|.x.|xxx', J: '..x|..x|..x|x.x|xxx', K: 'x.x|x.x|xx.|x.x|x.x', L: 'x..|x..|x..|x..|xxx',
  M: 'x.x|xxx|xxx|x.x|x.x', N: 'xx.|x.x|x.x|x.x|x.x', O: 'xxx|x.x|x.x|x.x|xxx', P: 'xxx|x.x|xxx|x..|x..',
  Q: 'xxx|x.x|x.x|xxx|..x', R: 'xx.|x.x|xx.|x.x|x.x', S: 'xxx|x..|xxx|..x|xxx', T: 'xxx|.x.|.x.|.x.|.x.',
  U: 'x.x|x.x|x.x|x.x|xxx', V: 'x.x|x.x|x.x|x.x|.x.', W: 'x.x|x.x|xxx|xxx|x.x', X: 'x.x|x.x|.x.|x.x|x.x',
  Y: 'x.x|x.x|.x.|.x.|.x.', Z: 'xxx|..x|.x.|x..|xxx',
  0: 'xxx|x.x|x.x|x.x|xxx', 1: '.x.|xx.|.x.|.x.|xxx', 2: 'xxx|..x|xxx|x..|xxx', 3: 'xxx|..x|.xx|..x|xxx',
  4: 'x.x|x.x|xxx|..x|..x', 5: 'xxx|x..|xxx|..x|xxx', 6: 'xxx|x..|xxx|x.x|xxx', 7: 'xxx|..x|.x.|.x.|.x.',
  8: 'xxx|x.x|xxx|x.x|xxx', 9: 'xxx|x.x|xxx|..x|xxx',
  '-': '...|...|xxx|...|...', '!': '.x.|.x.|.x.|...|.x.', ':': '...|.x.|...|.x.|...', '.': '...|...|...|...|.x.',
  '+': '...|.x.|xxx|.x.|...', ' ': '...|...|...|...|...',
};

/** Breite eines Schriftzugs (3 × 5-Zeichen, 1 Pixel Abstand) bei Skalierung `sx` */
export const pixTextW = (s: string, sx = 1) => Math.max(0, s.length * 4 - 1) * sx;

/** Lichtpunkte eines Schriftzugs (Zeichenraster, ohne Skalierung) */
function glyphDots(s: string): [number, number][] {
  const out: [number, number][] = [];
  [...s.toUpperCase()].forEach((ch, i) => {
    const g = GLYPHS[ch];
    if (!g) return;
    g.split('|').forEach((row, j) => {
      for (let k = 0; k < 3; k++) if (row[k] === 'x') out.push([i * 4 + k, j]);
    });
  });
  return out;
}

export function pixText(p: Pix, x: number, y: number, s: string, col: string, sx = 1, sy = sx) {
  for (const [i, j] of glyphDots(s)) p.rect(x + i * sx, y + j * sy, sx, sy, col);
  return p;
}

/**
 * LED-Schrift für die Anzeigetafel: Teile in eigenen Farben, jedes Schriftpixel als `s × s`-Block mit dunklerer
 * Ecke (sieht nach Leuchtpunkten aus). Bildgröße = Text.
 */
export function ledText(parts: { t: string; c: string }[], s = 2): Pix {
  const all = parts.map((q) => q.t).join('');
  const p = new Pix(Math.max(1, pixTextW(all, s)), 5 * s);
  let off = 0;
  for (const q of parts) {
    for (const [i, j] of glyphDots(q.t)) {
      const x = (off + i) * s;
      p.rect(x, j * s, s, s, q.c);
      if (s > 1) p.px(x + s - 1, j * s + s - 1, shade(q.c, 0.62));
    }
    off += q.t.length * 4;
  }
  return p;
}

/** Perspektive des Bodens: Maßstab einer Bodenzeile y relativ zur Grundlinie (Fluchtpunkt weit oben über der Mitte) */
const VANISH = -260;
const persp = (y: number) => (y - VANISH) / (G - VANISH);
/** Bodenpunkt (u = Versatz zur Mitte auf der Grundlinie, d = Tiefe in Pixeln nach hinten) → Bild */
const onPitch = (u: number, d: number): [number, number] => [240 + u * persp(G - d), G - d];

// ================================================================= Flutlicht-Stadion (Kopfball-Duell)

export const STADION = {
  /** Dachträger und Dachkante */
  TRUSS: 46,
  ROOF: 58,
  /** Rückwand mit Logen und Anzeigetafel */
  WALL: 68,
  /** Oberste Sitzreihe, Reihenhöhe, Anzahl (→ bis zu den Banden) */
  RANKS: 104,
  ROW: 7,
  ROWS: 10,
  BOARD_Y: 174,
  BOARD_H: 14,
  /** Kunstrasen ab hier, hintere Seitenlinie */
  PITCH: 188,
  TOUCH: 194,
  /** Flutlichtmasten (Mitte) und Lampenfeld */
  MASTS: [124, 356] as const,
  LAMP: { y: 86, w: 30, h: 14 },
  /** Anzeigetafel unter dem Dach */
  SCREEN: { x: 198, y: 81, w: 84, h: 21 },
  /** Treppen durch die Tribüne */
  AISLES: [58, 180, 300, 422],
  /** Fahnen in den Fanblöcken: x, Reihe, Team */
  FLAGS: [[30, 5, 'A'], [88, 2, 'A'], [154, 7, 'A'], [206, 4, 'A'], [270, 6, 'B'], [326, 3, 'B'], [390, 7, 'B'], [452, 4, 'B']] as [number, number, Team][],
};

/** Lichtpools der Flutlichter auf dem Rasen (0 … 1) */
const floodLight = (x: number) => Math.max(Math.exp(-(((x - 178) / 100) ** 2)), Math.exp(-(((x - 302) / 100) ** 2)));

interface Fan {
  skin: string;
  hair: string | null;
  shirt: string;
  scarf: string | null;
  arms: boolean;
}
interface Seat {
  x: number;
  row: number;
  /** Fanblock: links Gelb (A), rechts Blau (B) */
  side: Team;
  fan: Fan | null;
}

let seatPlan: Seat[] | null = null;
/** Sitzplan (fest, damit Tribüne und Fan-Ebenen zusammenpassen) */
function stadiumSeats(): Seat[] {
  if (seatPlan) return seatPlan;
  const r = rng(1401);
  const S = STADION;
  const neutral = ['#5a5f78', '#7a3a48', '#3f6a52', '#6a5a4a', '#d8d4cc', '#30344a', '#8a6a3a'];
  const darkHair = HAIRS.filter((_, i) => i <= 2 || i === 6);
  const out: Seat[] = [];
  for (let row = 0; row < S.ROWS; row++) {
    for (let x = 1 + (row % 2) * 2; x < 476; x += 5) {
      if (S.AISLES.some((a) => Math.abs(x + 2 - a) < 6)) continue;
      const side: Team = x + 2 < 240 ? 'A' : 'B';
      const team = side === 'A' ? YEL : BLU;
      const busy = r() < 0.84;
      const fan: Fan | null = busy
        ? {
            skin: SKINS[Math.floor(r() * SKINS.length)],
            hair: r() < 0.7 ? darkHair[Math.floor(r() * darkHair.length)] : null,
            shirt: r() < 0.55 ? team : neutral[Math.floor(r() * neutral.length)],
            scarf: r() < 0.3 ? team : null,
            arms: r() < 0.09,
          }
        : null;
      out.push({ x, row, side, fan });
    }
  }
  seatPlan = out;
  return out;
}

/** Halbdunkel: oben auf der Tribüne dunkler als unten (wo das Flutlicht hinfällt) */
const rowDim = (row: number) => 0.3 + 0.28 * (row / (STADION.ROWS - 1));

/** Stadion-Kulisse: Himmel, Dach, Rückwand mit Logen, Rahmen der Anzeigetafel, Tribünenstufen mit leeren Sitzen, Rasen */
function paintStadium(p: Pix) {
  const S = STADION;
  const r = rng(1201);
  // Nachthimmel mit Sternen und Mond (nur bei großen Feldern zu sehen)
  paintSky(p, 0, 0, 480, S.ROOF, ['#060920', '#0a1030', '#101a44', '#17235a']);
  for (let i = 0; i < 70; i++) p.px(r() * 480, r() * (S.TRUSS - 2), r() < 0.3 ? '#d8e0ff' : '#6a78b0');
  p.disc(44, 36, 9, '#1c2860');
  p.disc(44, 36, 7, '#ece6cc');
  p.disc(42, 34, 2, '#d4ceb2').disc(47, 39, 1.5, '#d4ceb2').px(46, 32, '#d4ceb2');
  // Dachträger (Fachwerk) und Dachkante mit Leuchten darunter
  p.hline(0, S.TRUSS, 480, '#2a3254');
  p.hline(0, S.ROOF - 1, 480, '#2a3254');
  for (let x = 0; x < 480; x += 12) {
    for (let k = 0; k < 6; k++) {
      p.px(x + k, S.TRUSS + 1 + k * 2, '#222a4a').px(x + k, S.TRUSS + 2 + k * 2, '#222a4a');
      p.px(x + 11 - k, S.TRUSS + 1 + k * 2, '#222a4a').px(x + 11 - k, S.TRUSS + 2 + k * 2, '#222a4a');
    }
  }
  p.rect(0, S.ROOF, 480, S.WALL - S.ROOF, '#1a1f38');
  p.hline(0, S.ROOF, 480, '#46527e');
  p.hline(0, S.WALL - 2, 480, '#11152a');
  for (let x = 10; x < 480; x += 28) p.rect(x, S.WALL - 3, 4, 1, '#ffe9b0').rect(x - 1, S.WALL - 2, 6, 1, '#6a6a5a');
  // Rückwand: Logen mit warmem Licht, darunter ein Band in Teamfarben
  p.rect(0, S.WALL, 480, S.RANKS - S.WALL, '#12162a');
  for (let x = 4; x < 480; x += 22) {
    if (x + 16 > S.SCREEN.x - 4 && x < S.SCREEN.x + S.SCREEN.w + 4) continue;
    const lit = r() < 0.7;
    p.rect(x, S.WALL + 4, 16, 8, '#0a0d1c');
    p.rect(x + 1, S.WALL + 5, 14, 6, lit ? '#a8864a' : '#1e2440');
    if (lit) {
      p.hline(x + 1, S.WALL + 5, 14, '#d8b46a');
      for (let k = 0; k < 3; k++) if (r() < 0.6) p.rect(x + 2 + k * 5, S.WALL + 8, 3, 3, '#4a3a2a').px(x + 3 + k * 5, S.WALL + 7, '#4a3a2a');
    }
  }
  p.rect(0, S.WALL + 15, 480, 2, '#1c2240');
  for (let y = S.WALL + 18; y < S.RANKS - 3; y += 4) p.hline(0, y, 480, '#161b32');
  p.hline(0, S.RANKS - 3, 240, shade(YEL, 0.45)).hline(240, S.RANKS - 3, 240, shade(BLU, 0.45));
  p.hline(0, S.RANKS - 2, 480, '#0a0d1c');
  // Anzeigetafel: Rahmen an zwei Stangen (Inhalt kommt live aus der Szene)
  const T = S.SCREEN;
  for (const hx of [T.x + 12, T.x + T.w - 13]) p.rect(hx, S.WALL - 2, 2, T.y - S.WALL + 2, '#3a4466');
  p.rect(T.x - 2, T.y - 2, T.w + 4, T.h + 4, '#0a0d1a');
  p.rect(T.x - 1, T.y - 1, T.w + 2, T.h + 2, '#3a4466');
  p.hline(T.x - 1, T.y - 1, T.w + 2, '#6a78a8');
  p.rect(T.x, T.y, T.w, T.h, '#05070f');
  for (let y = T.y + 1; y < T.y + T.h; y += 2) for (let x = T.x + 1; x < T.x + T.w; x += 2) p.px(x, y, '#0e1328');
  // Tribünenstufen (Beton) und leere Sitze in Blockfarben; Treppen
  for (let row = 0; row < S.ROWS; row++) {
    const y = S.RANKS + row * S.ROW;
    const k = rowDim(row);
    p.rect(0, y, 480, S.ROW, shade('#262c48', k));
    p.hline(0, y + S.ROW - 1, 480, shade('#4a5478', k));
  }
  for (const s of stadiumSeats()) {
    if (s.fan) continue;
    const y = S.RANKS + s.row * S.ROW;
    const col = shade(s.side === 'A' ? YEL : BLU, rowDim(s.row) * 0.62);
    p.rect(s.x + 1, y + 2, 3, 3, col).hline(s.x + 1, y + 2, 3, shade(col, 1.15));
  }
  for (const a of S.AISLES) {
    p.rect(a - 3, S.RANKS - 1, 6, S.ROWS * S.ROW + 1, '#20263e');
    for (let y = S.RANKS + 2; y < S.BOARD_Y; y += 4) p.hline(a - 3, y, 6, '#2e3656');
    p.vline(a + 3, S.RANKS - 1, S.ROWS * S.ROW + 1, '#3e4870');
  }
  // Brüstung unten
  p.rect(0, S.BOARD_Y - 2, 480, 2, '#0e1222');
  // Kunstrasen mit Mähstreifen (perspektivisch), Lichtpools unter den Flutlichtern
  const A = ['#163f1c', '#1f5425', '#2a6a2f', '#367f38', '#43933f', '#51a649'];
  const B = ['#184420', '#235a29', '#2f7234', '#3b873c', '#4a9b45', '#58ae4f'];
  for (let y = S.PITCH; y < 270; y++) {
    const s = persp(y);
    for (let x = 0; x < 480; x++) {
      const u = (x - 240) / s;
      const stripe = Math.floor((u + 3000) / 30) % 2;
      let v = 1.1 + 3.1 * floodLight(x) + 0.7 * ((y - S.PITCH) / (270 - S.PITCH));
      if (y < S.PITCH + 3) v -= 1.6;
      p.px(x, y, tone(stripe ? B : A, v, x, y));
    }
  }
  // Gummigranulat und Halme
  for (let i = 0; i < 700; i++) {
    const x = r() * 480;
    const y = S.PITCH + 2 + r() * (270 - S.PITCH - 2);
    p.px(x, y, r() < 0.6 ? '#173a1b' : '#6cc060');
  }
  // Hintere Seitenlinie
  p.hline(0, S.TOUCH, 480, '#d8e6d4');
}

/** Fans eines Blocks (Team-Seite × jeder zweite Sitz) – eigene Ebene, damit sie hüpfen können. Bild beginnt bei y = RANKS − 4. */
export function stadiumFans(side: Team, parity: number): Pix {
  const S = STADION;
  const top = S.RANKS - 4;
  const p = new Pix(480, S.ROWS * S.ROW + 6);
  stadiumSeats().forEach((s, i) => {
    if (!s.fan || s.side !== side || i % 2 !== parity) return;
    const f = s.fan;
    const k = rowDim(s.row);
    const y = S.RANKS + s.row * S.ROW - top;
    const x = s.x;
    const skin = shade(f.skin, k * 0.95);
    const shirt = shade(f.shirt, k);
    if (f.arms) {
      p.vline(x - 1, y - 2, 4, skin).vline(x + 5, y - 2, 4, skin);
      p.hline(x - 1, y - 3, 7, shade(side === 'A' ? YEL : BLU, Math.min(1, k + 0.15)));
    }
    p.rect(x, y + 2, 5, 4, shirt).vline(x + 4, y + 2, 4, shade(shirt, 0.78));
    p.rect(x + 1, y - 1, 3, 3, skin);
    if (f.hair) p.hline(x + 1, y - 1, 3, shade(f.hair, k));
    if (f.scarf) p.hline(x + 1, y + 2, 3, shade(f.scarf, Math.min(1, k + 0.1)));
  });
  return p;
}

/** Fahne in Teamfarbe an einer Stange, wehend in drei Stellungen. Ursprung: Stangenfuß unten links (x 1). */
export function stadiumFlag(team: Team, frame: number): Pix {
  const p = new Pix(19, 24);
  const col = team === 'A' ? YEL : BLU;
  const stripe = team === 'A' ? '#2d2d3a' : C.white;
  p.vline(1, 0, 24, '#9aa0b4');
  for (let c = 0; c < 15; c++) {
    const off = Math.round(Math.sin(c * 0.55 - frame * 2.1) * 1.3 * Math.min(1, c / 4));
    const dark = Math.cos(c * 0.55 - frame * 2.1) > 0.45;
    const base = dark ? shade(col, 0.78) : col;
    p.vline(2 + c, 1 + off, 9, base);
    p.px(2 + c, 5 + off, dark ? shade(stripe, 0.8) : stripe);
  }
  p.outline(C.outline);
  return p;
}

/** Vordere Ebene: Flutlichtmasten (Gittermast, Lampenfeld) – stehen vor der Tribüne */
export function stadiumMasts(): Pix {
  const S = STADION;
  const p = new Pix(480, 270);
  for (const mx of S.MASTS) {
    const top = S.LAMP.y + S.LAMP.h;
    // Gittermast
    p.vline(mx - 3, top, S.BOARD_Y - top, '#566080').vline(mx + 2, top, S.BOARD_Y - top, '#3c4462');
    for (let y = top; y < S.BOARD_Y; y += 6) {
      for (let k = 0; k < 4; k++) p.px(mx - 2 + k, y + Math.round(k * 0.75), '#454e6e').px(mx + 1 - k, y + 3 + Math.round(k * 0.75), '#454e6e');
    }
    // Plattform und Lampenfeld
    const L = S.LAMP;
    const lx = mx - L.w / 2;
    p.rect(lx - 3, top, L.w + 6, 3, '#0a0d1a').rect(lx - 2, top, L.w + 4, 2, '#3c4462');
    p.rect(lx - 1, L.y - 1, L.w + 2, L.h + 2, '#0a0d1a');
    p.rect(lx, L.y, L.w, L.h, '#20253c');
    for (let row = 0; row < 3; row++) {
      for (let c = 0; c < 5; c++) {
        const x = lx + 2 + c * 5 + (row === 1 ? 1 : 0);
        const y = L.y + 2 + row * 4;
        p.rect(x, y, 4, 3, '#fffbe6').hline(x, y + 2, 4, '#ffe39a');
      }
    }
  }
  return p;
}

/** Werbebanden: erfundene Namen in Pixelschrift. `shift` dreht die Reihenfolge (Banden wechseln ab und zu). */
const ADS: [string, number, string, string][] = [
  ['LAN-ABFAHRT', 96, '#141d48', YEL],
  ['KOPF HOCH!', 84, '#a3283a', '#fff4e6'],
  ['PIXEL-BRAUSE', 104, '#b4561f', '#fff0d2'],
  ['BOLZ-FM', 82, '#1d5e3a', '#e8f6e0'],
  ['TOR-KIOSK', 114, '#2a1c4c', '#ffd25e'],
];
export const STADION_AD_VARIANTS = ADS.length;

export function stadiumBoards(shift: number): Pix {
  const S = STADION;
  const p = new Pix(480, S.BOARD_H);
  let x = 0;
  for (let i = 0; i < ADS.length; i++) {
    const [text, w0, bg, fg] = ADS[(i + shift) % ADS.length];
    const w = i === ADS.length - 1 ? 480 - x : w0;
    p.rect(x, 0, w, S.BOARD_H, bg);
    p.hline(x, 0, w, shade(bg, 1.35));
    for (let y = 2; y < S.BOARD_H - 1; y += 2) p.hline(x + 1, y, w - 2, shade(bg, 0.9));
    const tw = pixTextW(text, 1);
    pixText(p, x + Math.round((w - tw) / 2), 2, text, fg, 1, 2);
    p.vline(x, 0, S.BOARD_H, '#05070f');
    x += w;
  }
  p.hline(0, S.BOARD_H - 1, 480, '#05070f');
  return p;
}

// ================================================================= Streetball-Court unter der Hochbahn (Kopf-Korb)

export const COURT = {
  /** Schienenoberkante = Unterkante der Bahn; Fahrbahnträger bis DECK */
  RAIL: 104,
  DECK: 120,
  /** Pfeilermitten, -breite; Bogenscheitel und Kämpfer */
  PILLARS: [0, 160, 320, 480],
  PILLAR_W: 22,
  CROWN: 130,
  SPRING: 160,
  /** Oberkante des Zauns, hintere Kante des Courts, hintere Seitenlinie */
  FENCE: 150,
  BACK: 206,
  LINE: 211,
  /** Straßenlaterne: Mast und Leuchte */
  LAMP: { x: 176, top: 118, head: [188, 121] as [number, number] },
  /** Kabel mit den Turnschuhen */
  WIRE: [[177, 126], [309, 137]] as [number, number][],
  SHOES: 300,
};

const wireY = (x: number) => {
  const [[x0, y0], [x1, y1]] = COURT.WIRE;
  const t = (x - x0) / (x1 - x0);
  return y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * 9;
};
export const courtShoeY = () => wireY(COURT.SHOES);

/** Bogenlinie zwischen zwei Pfeilern (y der Unterkante des Mauerwerks bei x) */
function archTop(x: number): number {
  const K = COURT;
  for (let i = 0; i < K.PILLARS.length - 1; i++) {
    const a = K.PILLARS[i] + K.PILLAR_W / 2;
    const b = K.PILLARS[i + 1] - K.PILLAR_W / 2;
    if (x >= a && x < b) {
      const hw = (b - a) / 2;
      const t = (x + 0.5 - (a + hw)) / hw;
      return K.SPRING - (K.SPRING - K.CROWN) * Math.sqrt(Math.max(0, 1 - t * t));
    }
  }
  return K.BACK; // Pfeiler
}
const inPillar = (x: number) => COURT.PILLARS.some((c) => Math.abs(x + 0.5 - c) <= COURT.PILLAR_W / 2);

function paintCourt(p: Pix) {
  const K = COURT;
  const r = rng(1301);
  // Abendhimmel: oben Violett, zum Horizont Orange
  paintSky(p, 0, 0, 480, 196, ['#1d1640', '#2c1d56', '#47286c', '#6e3176', '#a24277', '#d85f78', '#f28c6c', '#ffbd78', '#ffdc98']);
  // Wolkenstreifen, unten angeleuchtet
  for (let i = 0; i < 9; i++) {
    const cx = r() * 480;
    const cy = 14 + r() * 90;
    const len = 26 + r() * 50;
    const lit = cy > 60;
    p.rect(cx, cy, len, 2, lit ? '#f39a8e' : '#7a4486');
    p.hline(cx + 4, cy + 2, len - 8, lit ? '#ffc08a' : '#b0567e');
  }
  // Sonne tief zwischen den Häusern (durch den rechten Bogen)
  p.disc(404, 166, 19, '#ffcf86');
  p.disc(404, 166, 14, '#ffe6a6');
  p.disc(404, 166, 11, '#fff4cc');
  // Ferne Stadt im Dunst, dann die nahe Häuserzeile mit Fenstern
  for (let x = 0; x < 480; ) {
    const w = 10 + Math.floor(r() * 18);
    const top = 150 + Math.floor(r() * 22);
    p.rect(x, top, w, K.BACK - top, '#a8547a');
    x += w;
  }
  const towers: [number, number, number][] = [[14, 30, 58], [48, 26, 74], [80, 20, 90], [118, 16, 112], [196, 22, 132], [244, 30, 142], [292, 18, 128], [344, 26, 150], [374, 14, 158], [430, 22, 96], [456, 24, 122]];
  for (const [x, w, top] of towers) {
    p.rect(x, top, w, K.BACK - top, '#36254e');
    p.vline(x + w - 1, top, K.BACK - top, '#5a3462');
    p.hline(x, top, w, '#6a3c6e');
    for (let y = top + 4; y < K.BACK - 4; y += 6) {
      for (let wx = x + 3; wx < x + w - 3; wx += 5) {
        const q = r();
        if (q < 0.28) p.rect(wx, y, 2, 3, q < 0.1 ? '#ffe6a0' : '#f2a65a');
        else if (q < 0.55) p.rect(wx, y, 2, 3, '#2a1c3e');
      }
    }
  }
  // Antenne und Kran (über der Bahn, nur bei großen Feldern zu sehen)
  p.vline(28, 34, 24, '#36254e').px(28, 33, '#ff5a4a');
  for (let y = 30; y < 104; y += 4) {
    p.vline(448, y, 4, '#2e2044').vline(452, y, 4, '#2e2044');
    p.px(449, y + 1, '#2e2044').px(450, y + 2, '#2e2044').px(451, y + 3, '#2e2044');
  }
  p.rect(404, 30, 64, 2, '#2e2044');
  for (let x = 404; x < 468; x += 4) p.px(x + 1, 29, '#2e2044').px(x + 2, 28, '#2e2044');
  p.vline(414, 32, 22, '#2e2044').rect(411, 54, 7, 4, '#2e2044');
  // Hochbahn-Viadukt: Gesims, Ziegelmauerwerk, Bögen auf Pfeilern
  p.rect(0, K.RAIL, 480, 5, '#6a4652');
  p.hline(0, K.RAIL, 480, '#f2a078');
  p.hline(0, K.RAIL + 1, 480, '#b8685e');
  p.hline(0, K.RAIL + 4, 480, '#3e2532');
  for (let x = 0; x < 480; x++) {
    const bottom = inPillar(x) ? K.BACK - 10 : archTop(x);
    for (let y = K.RAIL + 5; y < bottom; y++) {
      const course = Math.floor((y - K.RAIL - 5) / 4);
      const mortar = (y - K.RAIL - 5) % 4 === 3 || (x + (course % 2) * 4) % 8 === 0;
      const base = (x * 13 + course * 7) % 11 < 2 ? '#5a3a44' : '#4f313a';
      p.px(x, y, mortar ? '#3d2530' : base);
    }
    if (!inPillar(x)) {
      const b = Math.floor(archTop(x));
      p.px(x, b - 1, '#352030').px(x, b - 2, '#7a4a52');
    }
  }
  // Pfeiler: rechte Kante im Gegenlicht, Sockel aus Beton
  for (const c of K.PILLARS) {
    const a = c - K.PILLAR_W / 2;
    p.vline(a + K.PILLAR_W - 1, K.DECK, K.BACK - 10 - K.DECK, '#a85a5a');
    p.vline(a, K.DECK, K.BACK - 10 - K.DECK, '#3a2230');
    p.rect(a - 1, K.BACK - 10, K.PILLAR_W + 2, 10, '#4a4458');
    p.hline(a - 1, K.BACK - 10, K.PILLAR_W + 2, '#6e6680');
  }
  // Mittlerer Bogen zugemauert: Betonwand mit Graffiti
  const mA = K.PILLARS[1] + K.PILLAR_W / 2;
  const mB = K.PILLARS[2] - K.PILLAR_W / 2;
  for (let x = mA; x < mB; x++) {
    const t0 = Math.ceil(archTop(x));
    for (let y = t0; y < K.BACK; y++) {
      const panel = (x - mA) % 23 === 0 || y === K.BACK - 12;
      p.px(x, y, panel ? '#33334a' : tone(['#38384f', '#41415a', '#4a4a64'], 2 - (y - K.CROWN) / 40, x, y));
    }
  }
  paintGraffiti(p, mA, mB);
  // Offene Bögen: Gehweg dahinter, Maschendrahtzaun davor
  for (const [a, b] of [[K.PILLARS[0] + K.PILLAR_W / 2, K.PILLARS[1] - K.PILLAR_W / 2], [K.PILLARS[2] + K.PILLAR_W / 2, K.PILLARS[3] - K.PILLAR_W / 2]]) {
    p.rect(a, K.BACK - 12, b - a, 12, '#3a3046');
    p.hline(a, K.BACK - 12, b - a, '#5a4a62');
    for (let x = a; x < b; x++) {
      for (let y = K.FENCE + 2; y < K.BACK; y++) {
        if ((x + y) % 4 === 0 || (x - y + 4000) % 4 === 0) p.px(x, y, (x + y) % 8 === 0 ? 'rgba(214,210,228,0.55)' : 'rgba(150,140,170,0.5)');
      }
    }
    p.rect(a, K.FENCE, b - a, 2, '#8a8ca0');
    p.hline(a, K.FENCE, b - a, '#c8c8d8');
    for (let x = a + 4; x < b; x += 32) {
      p.rect(x, K.FENCE, 2, K.BACK - K.FENCE, '#7a7c90');
      p.vline(x, K.FENCE, K.BACK - K.FENCE, '#b8b8c8');
    }
  }
  // Tags an den Pfeilern
  tag(p, K.PILLARS[1] - 8, 168, '#ff6fb0');
  tag(p, K.PILLARS[2] - 7, 180, '#7ef0ff');
  tag(p, K.PILLARS[2] - 9, 150, '#f4f0ff');
  // Straßenlaterne mit Kabel (an dem die Turnschuhe hängen)
  const L = K.LAMP;
  p.rect(L.x - 1, L.top, 3, K.BACK - L.top, '#2a2836');
  p.vline(L.x - 1, L.top, K.BACK - L.top, '#55526a');
  p.rect(L.x - 3, K.BACK - 6, 7, 6, '#2a2836');
  p.hline(L.x, L.top, 10, '#2a2836').hline(L.x + 2, L.top - 1, 6, '#2a2836');
  const [hx, hy] = L.head;
  p.rect(hx - 5, hy - 2, 11, 3, '#2a2836').hline(hx - 4, hy - 3, 9, '#55526a');
  p.rect(hx - 3, hy + 1, 7, 2, '#ffe8a8').hline(hx - 2, hy + 3, 5, '#fff6d6');
  for (let x = K.WIRE[0][0]; x <= K.WIRE[1][0]; x++) p.px(x, wireY(x), '#231c2c');
  // Ecke des Hinterhofs: Mülltonne und Kiste
  p.rect(343, K.BACK - 15, 12, 15, '#2c4a46').hline(343, K.BACK - 15, 12, '#4a7068').rect(342, K.BACK - 17, 14, 2, '#22383a');
  p.vline(347, K.BACK - 13, 11, '#24403c').vline(351, K.BACK - 13, 11, '#24403c');
  p.rect(126, K.BACK - 9, 14, 9, '#7a5a3a').hline(126, K.BACK - 9, 14, '#a07a4e').vline(132, K.BACK - 8, 8, '#5a4028');
  // Asphalt: kühl, nach rechts warm vom Abendlicht; Bordstein hinten, Risse, Pfütze
  const asph = ['#2e2c3a', '#363444', '#3e3b4c', '#474254', '#52495a'];
  for (let y = K.BACK; y < 270; y++) {
    for (let x = 0; x < 480; x++) {
      const v = 1.2 + 1.4 * (x / 480) + 0.6 * ((y - K.BACK) / 64) + (r() - 0.5) * 0.9;
      p.px(x, y, tone(asph, v, x, y));
    }
  }
  p.rect(0, K.BACK, 480, 3, '#585266');
  p.hline(0, K.BACK, 480, '#7a7290');
  for (let i = 0; i < 7; i++) {
    let x = r() * 480;
    let y = K.BACK + 5 + r() * 60;
    for (let k = 0; k < 18; k++) {
      p.px(x, y, '#24222e');
      x += r() < 0.5 ? 1 : 0.5;
      y += r() < 0.5 ? 1 : -0.5;
    }
  }
  p.ellipse(300, 217, 17, 2.5, '#9a4a7a');
  p.hline(290, 216, 14, '#e0707a').hline(296, 217, 8, '#ffb07a');
  for (let i = 0; i < 26; i++) p.px(r() * 480, K.BACK + 4 + r() * 60, r() < 0.5 ? '#b0602e' : '#7a4a2a');
  // Hintere Seitenlinie (verblasst, mit Lücken)
  for (let x = 0; x < 480; x++) if (r() < 0.86) p.px(x, K.LINE, 'rgba(230,226,236,0.7)');
}

/** Kurzes Kürzel (Tag) mit ein paar Schwüngen */
function tag(p: Pix, x: number, y: number, col: string) {
  const r = rng(x * 7 + y);
  let cx = x;
  let cy = y;
  for (let k = 0; k < 22; k++) {
    p.px(cx, cy, col);
    cx += r() < 0.75 ? 1 : 0;
    cy += Math.round(Math.sin(k * 1.3) * 1.5);
  }
  p.hline(x - 1, y + 4, 12, col);
}

/** Graffiti auf der zugemauerten Bogenwand: Bubble-Schriftzug „KOPF“ mit Krone, Blitz, Sterne, Tropfen, Tag */
function paintGraffiti(p: Pix, a: number, b: number) {
  // Eigene, breitere Buchstaben (4 × 5), damit die Blasenschrift lesbar bleibt
  const BUBBLE = ['x..x|x.x.|xx..|x.x.|x..x', '.xx.|x..x|x..x|x..x|.xx.', 'xxxx|x..x|xxxx|x...|x...', 'xxxx|x...|xxx.|x...|x...'];
  const s = 5;
  const w = (BUBBLE.length * 5 - 1) * s;
  const x0 = Math.round((a + b) / 2 - w / 2) - 14;
  const y0 = 147;
  const dots: [number, number][] = [];
  BUBBLE.forEach((g, i) => g.split('|').forEach((row, j) => [...row].forEach((ch, k) => ch === 'x' && dots.push([i * 5 + k, j]))));
  const R = s * 0.64;
  const at = ([i, j]: [number, number]): [number, number] => [x0 + i * s + s / 2, y0 + j * s + s / 2];
  for (const d of dots) {
    const [cx, cy] = at(d);
    p.disc(cx + 2, cy + 2, R + 2, '#3a1f52');
  }
  for (const d of dots) {
    const [cx, cy] = at(d);
    p.disc(cx, cy, R + 2, '#1c1230');
  }
  for (const d of dots) {
    const [cx, cy] = at(d);
    p.disc(cx, cy, R, cy < y0 + 10 ? '#3f9a94' : cy < y0 + 18 ? '#4a9070' : '#7a9850');
  }
  for (const [i, j] of dots) {
    if (dots.some(([k, l]) => k === i && l === j - 1)) continue;
    const [cx, cy] = at([i, j]);
    p.px(cx - 1, cy - 2, '#b0d8d0');
  }
  // Tropfen
  for (const [dx, len] of [[3, 6], [28, 9], [52, 5], [78, 7]]) p.vline(x0 + dx, y0 + 26, len, '#4a9070').px(x0 + dx, y0 + 26 + len, '#7a9850');
  // Krone über der Mitte
  const crown = new Pix(11, 6);
  crown.map(1, 1, ['x...x...x', 'xx.xxx.xx', 'xxxxxxxxx', 'xyxyxyxyx'], { x: '#e0b850', y: '#c0483a' }).outline('#1c1230');
  p.draw(crown, Math.round(x0 + w / 2 - 5), y0 - 14);
  // Blitz rechts daneben
  const bolt = new Pix(14, 26);
  bolt.map(1, 1, ['....xxxx', '...xxxx.', '..xxxx..', '.xxxx...', 'xxxxxxxx', '...xxxx.', '..xxxx..', '..xxx...', '.xxx....', '.xx.....', 'xx......'].flatMap((r) => [r, r]), { x: '#c04e8c' });
  bolt.overlayOn(() => bolt.vline(3, 0, 26, '#e07aae').vline(4, 0, 26, '#e07aae'));
  bolt.outline('#1c1230');
  p.draw(bolt, b - 36, 154);
  // Sterne
  for (const [sx, sy, col] of [[x0 + w + 8, y0 - 4, '#d8569a'], [x0 - 9, y0 + 22, '#e0b850'], [b - 12, 186, '#6ad4e4']] as [number, number, string][]) {
    p.hline(sx - 2, sy, 5, col).vline(sx, sy - 2, 5, col).px(sx - 1, sy - 1, col).px(sx + 1, sy + 1, col);
  }
  // Kleiner Tag unten links
  pixText(p, a + 7, 190, 'LAN', '#bfb6d4', 1, 2);
  p.hline(a + 6, 201, 13, '#bfb6d4');
}

// ================================================================= Gemeinsam

/** Kulisse ohne Tore/Körbe (die hängen an der Feldgröße und kommen als eigene Bilder) */
export function paintKopfBackdrop(p: Pix, mode: KbMode) {
  if (mode === 'fuss') paintStadium(p);
  else paintCourt(p);
}

/** Oberkante des Linienbilds (es reicht von der hinteren Seitenlinie bis zum unteren Bildrand) */
export const kopfLinesTop = (mode: KbMode) => (mode === 'fuss' ? STADION.TOUCH - 8 : COURT.LINE - 2);

/**
 * Bodenlinien passend zur Feldgröße, perspektivisch: Fußball = Torlinien, Strafräume, Elfmeterpunkte, Mittelkreis,
 * Mittellinie, Eckfahnen; Korb = Grundlinien, Zonen mit Freiwurfkreis, Mittelkreis, Dreier-Linie (= Mittellinie).
 */
export function kopfLines(f: KbField): Pix {
  const top = kopfLinesTop(f.mode);
  const p = new Pix(480, 270 - top);
  const fuss = f.mode === 'fuss';
  const col = fuss ? 'rgba(232,242,228,0.92)' : 'rgba(226,222,234,0.75)';
  const depth = G - (fuss ? STADION.TOUCH : COURT.LINE);
  const plot = (u: number, d: number, c = col) => {
    const [x, y] = onPitch(u, d);
    p.px(Math.round(x), Math.round(y) - top, c);
  };
  /** Linie in die Tiefe (feste Bodenposition u), von Tiefe d0 bis d1 (negativ = vor der Grundlinie) */
  const deep = (u: number, d0: number, d1: number, c = col) => {
    for (let d = d0; d <= d1; d += 0.5) plot(u, d, c);
  };
  /** Linie quer (feste Tiefe d) */
  const across = (u0: number, u1: number, d: number, c = col) => {
    for (let u = Math.min(u0, u1); u <= Math.max(u0, u1); u += 0.5) plot(u, d, c);
  };
  const ellipse = (cu: number, cd: number, ru: number, rd: number, keep: (u: number) => boolean = () => true) => {
    for (let a = 0; a < Math.PI * 2; a += 0.01) {
      const u = cu + Math.cos(a) * ru;
      if (keep(u)) plot(u, cd + Math.sin(a) * rd);
    }
  };
  const near = -(270 - G);
  if (fuss) {
    const m = (f.w - 2 * KB.GOAL_D) / 105;
    const dm = depth / 34;
    deep(0, near, depth);
    ellipse(0, 0, 9.15 * m, 9.15 * dm);
    p.rect(239, G - top - 1, 2, 1, col);
    for (const side of [-1, 1]) {
      const gl = side * (f.w / 2 - KB.GOAL_D - 1);
      const box = (d: number, len: number) => {
        across(gl, gl - side * len * m, d);
        across(gl, gl - side * len * m, -d);
        deep(gl - side * len * m, -d, d);
      };
      deep(gl, near, depth);
      box(20.16 * dm, 16.5);
      box(9.16 * dm, 5.5);
      const spot = gl - side * 11 * m;
      plot(spot, 0);
      plot(spot + 1, 0);
      ellipse(spot, 0, 9.15 * m, 9.15 * dm, (u) => side * (u - (gl - side * 16.5 * m)) < 0);
      // Eckfahne
      const [cx, cy] = onPitch(gl, depth);
      const fx = Math.round(cx);
      const fy = Math.round(cy) - top;
      p.rect(fx, fy - 7, 1, 7, '#e8e8e8');
      p.rect(side < 0 ? fx + 1 : fx - 3, fy - 7, 3, 2, side < 0 ? YEL : BLU);
    }
  } else {
    const m = (f.w - 6) / 28;
    const dm = depth / 7.5;
    // Dreier-Linie = Mittellinie: gesprüht, gelb gestrichelt
    for (let d = near; d <= depth; d += 0.5) if (Math.floor(d / 3) % 2 === 0) plot(0, d, 'rgba(255,210,94,0.85)');
    ellipse(0, 0, 1.8 * m, 1.8 * dm);
    for (const side of [-1, 1]) {
      const bl = side * (f.w / 2 - 3);
      deep(bl, near, depth);
      const ft = bl - side * 5.8 * m;
      across(bl, ft, 2.45 * dm);
      across(bl, ft, -2.45 * dm);
      deep(ft, -2.45 * dm, 2.45 * dm);
      ellipse(ft, 0, 1.8 * m, 1.8 * dm, (u) => side * (u - ft) < 0);
    }
  }
  return p;
}

/** Fußballtor von der Seite: Latte oben, Netz nach hinten bis zur Bande. Ursprung links oben = Latte. `right` spiegelt. */
export function kopfGoal(right: boolean): Pix {
  const D = KB.GOAL_D + 2;
  const H = KB.GOAL_H + KB.BAR_T;
  const p = new Pix(D + 2, H + 1);
  // Netz (Maschen ohne Kontur), unten etwas dichter
  for (let y = KB.BAR_T; y < H; y++) {
    for (let x = 1; x < D; x++) {
      if ((x + y) % 4 === 0 || (x - y + 400) % 4 === 0) p.px(x, y, y > H - 10 ? 'rgba(236,242,250,0.7)' : 'rgba(236,242,250,0.5)');
    }
  }
  // Rückwand des Netzes und Netzbügel
  p.vline(1, KB.BAR_T, H - KB.BAR_T, 'rgba(236,242,250,0.85)');
  p.hline(1, H - 1, D - 3, 'rgba(200,208,220,0.8)');
  // Latte + Pfosten vorne: weiß mit grauer Schattenkante
  p.rect(1, 0, D, KB.BAR_T, '#f6f8fa');
  p.hline(1, 0, D, '#ffffff');
  p.hline(1, KB.BAR_T - 1, D, '#b8c2d0');
  p.rect(D - 3, KB.BAR_T, 3, H - KB.BAR_T, '#f6f8fa');
  p.vline(D - 1, KB.BAR_T, H - KB.BAR_T, '#b8c2d0');
  p.vline(D - 3, KB.BAR_T, H - KB.BAR_T, '#ffffff');
  return right ? mirrored(p) : p;
}

/** Korb von der Seite: Mast an der Bande, Stahlbrett, Ring nach vorn mit Kettennetz. Ursprung: Brett-Außenkante oben. */
export function kopfHoop(right: boolean): Pix {
  const top = KB.BOARD_TOP;
  const W = KB.BOARD_X + KB.BOARD_T + KB.RIM_W + 4;
  const p = new Pix(W, top + 2);
  // Mast (an der Bande) und Ausleger zum Brett
  p.rect(0, 8, 3, top - 8, '#36506a');
  p.vline(0, 8, top - 8, '#6a8aa8');
  p.vline(2, 8, top - 8, '#22344a');
  p.rect(0, 20, KB.BOARD_X + 1, 3, '#36506a');
  p.rect(0, top - 30, 3, 22, '#e0503f').vline(0, top - 30, 22, '#f08a7d');
  // Brett: Lochblech mit Rahmen und Zielquadrat
  const bx = KB.BOARD_X;
  const bh = KB.BOARD_TOP - KB.BOARD_BOTTOM;
  p.rect(bx, 0, KB.BOARD_T, bh, '#d2d8e0');
  p.vline(bx + KB.BOARD_T - 1, 0, bh, '#8a94a4');
  for (let y = 2; y < bh - 1; y += 3) p.px(bx + 2, y, '#a8b0bc');
  p.rect(bx + 1, bh - 16, KB.BOARD_T - 2, 10, '#e0503f');
  p.px(bx + 1, 6, '#b8704a').px(bx + 2, 7, '#b8704a').px(bx + 1, bh - 3, '#b8704a');
  p.outline(C.outline);
  // Ring (orange, flach von der Seite) – Höhe RIM_H über dem Boden
  const ry = top - KB.RIM_H;
  p.rect(bx + KB.BOARD_T, ry - 1, KB.RIM_W, 2, '#f0782e');
  p.hline(bx + KB.BOARD_T, ry - 1, KB.RIM_W, '#ffa25a');
  p.hline(bx + KB.BOARD_T, ry + 1, KB.RIM_W, '#9a4414');
  // Kettennetz: Glieder hell/dunkel im Wechsel, nach unten enger
  for (let y = ry + 2; y < ry + 16; y++) {
    const inset = Math.round((y - ry) * 0.35);
    for (let x = bx + KB.BOARD_T + inset; x < bx + KB.BOARD_T + KB.RIM_W - inset; x++) {
      if ((x + y) % 4 === 0 || (x - y + 300) % 4 === 0) p.px(x, y, y % 2 ? '#7c8494' : '#dfe3ea');
    }
  }
  return right ? mirrored(p) : p;
}

/**
 * Bande (x = Innenkante): Pfosten bis unter die Decke, nach außen ein Netz – Stadion: Ballfangnetz am Stahlmast,
 * Court: Maschendrahtzaun am verzinkten Rohr. Der Pfosten liegt rechts im Bild; für die rechte Bande spiegeln.
 */
export function kopfWall(height: number, mode: KbMode): Pix {
  const W = 11;
  const p = new Pix(W, height);
  const fuss = mode === 'fuss';
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < W - 4; x++) {
      if ((x + y) % 4 === 0 || (x - y + 4000) % 4 === 0) p.px(x, y, fuss ? 'rgba(190,204,236,0.3)' : 'rgba(205,200,222,0.55)');
    }
  }
  const [lt, mid, dk] = fuss ? ['#d0d8ea', '#8e98b2', '#454e68'] : ['#dcdce6', '#a2a4b4', '#5a5c6e'];
  p.rect(0, 0, W - 4, 2, mid).hline(0, 0, W - 4, lt);
  p.rect(W - 4, 0, 4, height, mid);
  p.vline(W - 3, 0, height, lt);
  p.vline(W - 4, 0, height, dk).vline(W - 1, 0, height, dk);
  for (let y = 10; y < height; y += 18) p.rect(W - 4, y, 4, 2, dk);
  return p;
}

/** Anzeigetafel oben (HUD): Stadion = LED-Tafel mit Stahlrahmen, Court = Tafel mit rostigem Rahmen */
export function kopfHudPix(mode: KbMode, w: number, h: number): Pix {
  const p = new Pix(w, h);
  const [frame, hi, lo, face, dot] = mode === 'fuss'
    ? ['#3a4468', '#7080b0', '#1c2240', '#0b1024', '#141b36']
    : ['#a4502e', '#e8925a', '#5e2a1a', '#1a1520', '#251e2c'];
  p.rect(0, 0, w, h, '#070912');
  p.rect(1, 1, w - 2, h - 2, frame);
  p.hline(2, 1, w - 4, hi);
  p.hline(2, h - 2, w - 4, lo);
  p.rect(3, 3, w - 6, h - 6, face);
  for (let y = 4; y < h - 3; y += 2) for (let x = 4; x < w - 3; x += 2) p.px(x, y, dot);
  for (const [x, y] of [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]]) p.px(x, y, hi);
  return p;
}

/** Ball: Fußball (weiß/schwarz) bzw. Basketball (orange mit Nähten), Durchmesser 2 · BALL_R */
export function kopfBall(mode: KbMode): Pix {
  const n = KB.BALL_R * 2;
  const c = n / 2;
  const r = c - 0.5;
  const p = new Pix(n, n);
  p.disc(c, c, r, mode === 'fuss' ? C.white : '#e8782e');
  if (mode === 'fuss') {
    p.rect(c - 2, c - 2, 4, 4, '#2d2d3a');
    p.px(c - 1, c - 3, '#2d2d3a').px(c, c - 3, '#2d2d3a');
    for (const [x, y] of [[2, 4], [n - 4, 4], [3, n - 4], [n - 5, n - 4], [c - 1, 1]]) p.rect(x, y, 2, 2, '#2d2d3a');
  } else {
    p.hline(1, c, n - 2, '#5a2a12');
    p.vline(c, 1, n - 2, '#5a2a12');
    for (let y = 2; y < n - 2; y++) {
      const bend = Math.round((y - c) * (y - c) * 0.08);
      p.px(c - 4 + bend, y, '#5a2a12');
      p.px(c + 3 - bend, y, '#5a2a12');
    }
  }
  p.px(c - 3, c - 3, '#ffffff').px(c - 2, c - 3, '#ffffff');
  p.outline(C.outline);
  return p;
}

/** Kleiner Körper unter dem Riesenkopf (Blick nach rechts): Shirt, Shorts in Teamfarbe, hinteres Bein. 2× skaliert. */
export function kopfBody(look: Look, team: string): HTMLCanvasElement {
  const shirt = SHIRTS[look.shirt] ?? SHIRTS[0];
  const skin = SKINS[look.skin] ?? SKINS[0];
  const shorts = team === 'A' ? YEL : BLU;
  const p = new Pix(10, 10);
  p.map(1, 1, [
    '..SSSS..',
    '.SSSSSL.',
    'kSSSSSLk',
    '.SSSSSL.',
    '.TTTTTT.',
    '.TT.....',
    '.kk.....',
    'bbb.....',
  ], { S: shirt, L: shade(shirt, 0.78), k: skin, T: shorts, b: '#3b3b4f' });
  p.outline(C.outline);
  return scaledPix(p, 2);
}

/** Vorderes Bein (Blick nach rechts), Drehpunkt an der Hüfte = linke obere Ecke + (2, 2). 2× skaliert. */
export function kopfLeg(look: Look, team: string): HTMLCanvasElement {
  const skin = SKINS[look.skin] ?? SKINS[0];
  const shorts = team === 'A' ? YEL : BLU;
  const p = new Pix(7, 6);
  p.map(1, 1, [
    'TT...',
    '.k...',
    '.k...',
    '.bbbb',
  ], { T: shorts, k: skin, b: team === 'A' ? '#e0503f' : '#2d2d3a' });
  p.outline(C.outline);
  return scaledPix(p, 2);
}

/** Pfeil über dem Kopf in Spielerfarbe (weiß, wird eingefärbt) */
export function kopfMarker(): Pix {
  const p = new Pix(9, 6);
  for (let i = 0; i < 4; i++) p.hline(1 + i, 1 + i, 7 - i * 2, C.white);
  p.outline(C.outline);
  return p;
}

/** K.O.: Stern, der über dem Kopf kreist */
export function kopfStar(): Pix {
  const p = new Pix(9, 9);
  p.map(1, 1, [
    '...y...',
    '..yYy..',
    'yyyYyyy',
    '.yYYYy.',
    '..yyy..',
    '.yy.yy.',
    '.y...y.',
  ], { y: '#ffd25e', Y: '#fff4b0' });
  p.outline(C.outline);
  return p;
}

/** Vorstufe (der nächste Tritt sitzt): Schweißtropfen an der Stirn */
export function kopfSweat(): Pix {
  const p = new Pix(6, 8);
  p.map(1, 1, [
    '.b..',
    '.b..',
    'bwb.',
    'bbb.',
    'bbb.',
    '.b..',
  ], { b: '#7cc8ff', w: '#e8f6ff' });
  p.outline('#1d4f7a');
  return p;
}

// ================================================================= Bewegliche Teile (Szene)

/** Hochbahn: zwei Wagen, silbern mit orangem Streifen, erleuchtete Fenster. Fährt nach rechts (Szene spiegelt). */
export function courtTrain(): Pix {
  const carW = 74;
  const gap = 3;
  const H = 21;
  const p = new Pix(carW * 2 + gap, H);
  const r = rng(1311);
  for (let k = 0; k < 2; k++) {
    const x0 = k * (carW + gap);
    const front = k === 1;
    // Wagenkasten (Front vorn abgeschrägt)
    for (let y = 1; y < H - 4; y++) {
      const cut = front && y < 7 ? 7 - y : 0;
      p.hline(x0, y, carW - cut, y < 3 ? '#9a9cb0' : y < 13 ? '#c4c6d4' : '#a8aabc');
    }
    p.hline(x0, 1, carW - (front ? 6 : 0), '#e4e6f0');
    p.hline(x0, 13, carW, '#f08a3a').hline(x0, 14, carW, '#c0602a');
    // Fenster
    for (let wx = x0 + 6; wx < x0 + carW - 12; wx += 11) {
      p.rect(wx, 5, 8, 6, '#3a3446');
      p.rect(wx + 1, 6, 6, 4, '#ffd98a');
      p.hline(wx + 1, 6, 6, '#fff0c0');
      if (r() < 0.5) p.rect(wx + 2 + Math.floor(r() * 3), 8, 2, 2, '#5a4050').px(wx + 2, 7, '#5a4050');
    }
    // Türen
    for (const dx of [x0 + 2, x0 + carW / 2 - 2]) p.rect(dx, 4, 3, 10, '#8e90a4').vline(dx + 1, 5, 6, '#ffd98a');
    if (front) {
      p.rect(x0 + carW - 6, 6, 4, 4, '#3a3446');
      p.rect(x0 + carW - 3, 11, 2, 2, '#fff6c8');
    }
    // Fahrgestell und Räder
    p.rect(x0 + 3, H - 4, carW - 6, 2, '#2a2832');
    for (const wx of [x0 + 10, x0 + 18, x0 + carW - 19, x0 + carW - 11]) p.disc(wx, H - 2, 2, '#1c1a22').px(wx, H - 2, '#6a6878');
  }
  p.rect(carW, 6, gap, 8, '#3a3446');
  p.outline(C.outline);
  return p;
}

/** Geländer des Viadukts vor der Bahn (Bild ab y = RAIL − 7) */
export function courtRailing(): Pix {
  const p = new Pix(480, 8);
  p.hline(0, 0, 480, '#2a2034').hline(0, 1, 480, '#e8987a');
  p.hline(0, 4, 480, '#2a2034');
  for (let x = 2; x < 480; x += 9) p.vline(x, 0, 7, '#2a2034').px(x, 1, '#f2a882');
  return p;
}

/** Ein Paar Turnschuhe an den Schnürsenkeln über dem Kabel (Ursprung: Kabel, oben Mitte) */
export function courtShoes(): Pix {
  const p = new Pix(16, 18);
  p.vline(6, 0, 8, '#f4f0ff').vline(9, 0, 6, '#f4f0ff');
  p.map(2, 7, ['.wwww.', 'wwwwwr', 'rrrrrr', 'kkkkkk'], { w: '#f4f0ff', r: '#e0503f', k: '#2a2836' });
  p.map(7, 5, ['.wwww.', 'wwwwwb', 'bbbbbb', 'kkkkkk'], { w: '#f4f0ff', b: BLU, k: '#2a2836' });
  p.outline(C.outline);
  return p;
}

/** Weicher Lichtschein (weiß, additiv, wird eingefärbt): Stufen statt Verlauf, damit es pixelig bleibt */
export function glowPix(r: number, steps = 4): Pix {
  const p = new Pix(r * 2, r * 2);
  for (let k = 0; k < steps; k++) {
    const rr = r * (1 - k / steps);
    p.disc(r, r, rr, `rgba(255,255,255,${(0.16 + k * 0.05).toFixed(2)})`);
  }
  return p;
}

/** Lichtkegel eines Flutlichts (weiß, additiv): oben schmal, unten breit, in Stufen ausgeblendet */
export function coneBeam(w: number, h: number): Pix {
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++) {
    const half = 6 + (y / h) * (w / 2 - 6);
    const a = 0.55 * (1 - Math.floor((y / h) * 6) / 7);
    p.hline(Math.round(w / 2 - half), y, Math.round(half * 2), `rgba(255,255,255,${a.toFixed(3)})`);
  }
  return p;
}
