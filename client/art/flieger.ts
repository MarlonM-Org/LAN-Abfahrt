import { C } from './palette';
import { Pix, rng } from './pix';
import { paintSky } from './ground';

/**
 * Chaos-Cockpit (`flieger`): klappriger Raumfrachter vor Sternenfeld, die Etappenziele (Erde, Mondbasis,
 * Marsstation, Saturnringe, Pluto), Asteroiden und das Konsolen-HUD.
 * Farbwelt Tiefblau/Violett mit Orange/Cyan-Akzenten, Kontur dunkles Blauviolett. Licht kommt von oben links.
 */

/** Kontur der Weltraum-Grafik */
export const SPACE_OUT = '#140f26';

const HULL = '#8e95ad';
const HULL_L = '#c2c8d8';
const HULL_M = '#a9b0c4';
const HULL_D = '#6a7190';
const HULL_DD = '#4c5270';
const SEAM = '#737a96';
const ORANGE = '#f0973a';
const ORANGE_L = '#ffb766';
const ORANGE_D = '#c0661e';
const CYAN = '#4fe3ff';
const CYAN_L = '#c4f7ff';
const CYAN_D = '#1f9fc4';
const LAMP = '#ffb347';

type Ramp = [string, string, string, string];

// ------------------------------------------------------------------ Helfer

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Geordnetes Dithering (4×4), −0,5 … 0,5 */
const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Glatter Wertrausch-Wert 0–1 (für Kontinente, Wolken, Gestein) */
function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const h = (i: number, j: number) => {
    let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * s(xf);
  const b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * s(xf);
  return a + (b - a) * s(yf);
}
const fbm = (x: number, y: number, seed: number) => noise(x, y, seed) * 0.55 + noise(x * 2.1, y * 2.1, seed + 1) * 0.3 + noise(x * 4.3, y * 4.3, seed + 2) * 0.15;

/** Lichtrichtung (oben links, leicht zum Betrachter) */
const LX = -0.6;
const LY = -0.55;
const LZ = 0.58;

/** Tonstufe 0–3 eines Kugelpunkts (Normalenvektor dx, dy, dz) mit Dithering */
function litStep(dx: number, dy: number, dz: number, x: number, y: number) {
  const lit = Math.max(0, dx * LX + dy * LY + dz * LZ);
  return clamp(Math.floor(lit * 3.6 + 0.35 + bayer(x, y) * 0.9), 0, 3);
}

/**
 * Kugel in 4 gedithertem Tonstufen. `surf` wählt pro Punkt die Farbleiter (u = Länge, v = Breite, beide ±π/2 auf
 * der sichtbaren Seite); `night` darf auf der Nachtseite eine eigene Farbe liefern (Stadtlichter).
 */
function sphere(
  p: Pix,
  cx: number,
  cy: number,
  r: number,
  surf: (u: number, v: number, x: number, y: number) => Ramp,
  night?: (u: number, v: number, x: number, y: number) => string | null,
) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / r;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const dz = Math.sqrt(1 - d2);
      const u = Math.atan2(dx, dz);
      const v = Math.asin(-dy);
      const k = litStep(dx, dy, dz, x, y);
      if (k === 0 && night) {
        const c = night(u, v, x, y);
        if (c) {
          p.px(x, y, c);
          continue;
        }
      }
      p.px(x, y, surf(u, v, x, y)[k]);
    }
  }
}

/** Krater: Schatten oben links, heller Boden unten rechts (Farben passend zur Beleuchtung an der Stelle) */
function crater(p: Pix, cx: number, cy: number, r: number, x: number, y: number, cr: number, ramp: Ramp) {
  const dx = (x - cx) / r;
  const dy = (y - cy) / r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= 0.86) return;
  const k = litStep(dx, dy, Math.sqrt(1 - d2), 0, 0);
  if (k === 0) return;
  p.disc(x, y, cr, ramp[k - 1]);
  p.disc(x + 0.8, y + 0.8, Math.max(0.8, cr - 1), ramp[Math.max(1, k - (cr > 3 ? 0 : 1))]);
  if (cr >= 3) p.px(x + cr * 0.6, y + cr * 0.6, ramp[Math.min(3, k + 1)]);
}

/** Weicher Lichthof um eine Kugel (Atmosphäre, Eisglanz) */
function halo(p: Pix, cx: number, cy: number, r: number, width: number, rgb: string, strength: number) {
  for (let y = Math.floor(cy - r - width); y <= Math.ceil(cy + r + width); y++) {
    for (let x = Math.floor(cx - r - width); x <= Math.ceil(cx + r + width); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r;
      if (d <= 0 || d > width) continue;
      // Auf der beleuchteten Seite kräftiger
      const side = 0.55 + 0.45 * Math.max(0, ((x - cx) * LX + (y - cy) * LY) / (r + d));
      p.px(x, y, `rgba(${rgb},${((1 - d / width) ** 2 * strength * side).toFixed(3)})`);
    }
  }
}

/** Andockflansch (Hafenring, nach links offen): x/y = Mitte der Öffnung */
function portFlange(p: Pix, x: number, y: number, h = 13) {
  const top = Math.round(y - h / 2);
  p.rect(x, top, 3, h, HULL_M);
  p.vline(x, top, h, HULL_L);
  p.vline(x + 2, top, h, HULL_D);
  p.px(x + 1, top, HULL_L).px(x + 1, top + h - 1, HULL_DD);
  // Warnstreifen am Rand der Öffnung
  for (let j = 0; j < h; j++) if ((j >> 1) % 2 === 0) p.px(x + 1, top + j, '#f2c33a');
  p.rect(x + 1, y - 2, 1, 4, CYAN_D);
}

/** Verbindungsröhre mit Landelampen (von x0 nach x1, Mitte y) */
function gantry(p: Pix, x0: number, x1: number, y: number) {
  p.rect(x0, y - 2, x1 - x0, 5, HULL);
  p.hline(x0, y - 2, x1 - x0, HULL_L);
  p.hline(x0, y + 2, x1 - x0, HULL_DD);
  p.hline(x0, y + 1, x1 - x0, HULL_D);
  for (let x = x0 + 3; x < x1; x += 6) p.vline(x, y - 1, 3, SEAM);
}

/** Glaskuppel, die aus dem Rand eines Himmelskörpers ragt (nur der Teil außerhalb wird gemalt) */
function dome(p: Pix, bx: number, by: number, r: number, pcx: number, pcy: number, pr: number, glass: [string, string, string]) {
  for (let y = Math.floor(by - r); y <= Math.ceil(by + r); y++) {
    for (let x = Math.floor(bx - r); x <= Math.ceil(bx + r); x++) {
      const dx = x + 0.5 - bx;
      const dy = y + 0.5 - by;
      if (dx * dx + dy * dy > r * r) continue;
      if (Math.hypot(x + 0.5 - pcx, y + 0.5 - pcy) < pr - 1) continue;
      const lit = (dx * LX + dy * LY) / r;
      p.px(x, y, lit > 0.35 ? glass[2] : lit > -0.25 ? glass[1] : glass[0]);
    }
  }
  // Streben
  const ox = bx - pcx;
  const oy = by - pcy;
  const ol = Math.hypot(ox, oy) || 1;
  for (let k = 1; k < r; k++) p.px(bx + (ox / ol) * k, by + (oy / ol) * k, HULL_M);
  p.px(bx + (ox / ol) * (r - 2) - (oy / ol) * 2, by + (oy / ol) * (r - 2) + (ox / ol) * 2, CYAN_L);
}

// ------------------------------------------------------------------ Raumfrachter

export const SHIP_W = 104;
export const SHIP_H = 48;
/** Punkte am Frachter relativ zur Bildmitte (Ursprung 0.5/0.5) */
export const SHIP_PTS = {
  /** Düsenmund: hier hängen Flamme, Glühen und Abgas */
  nozzle: [-51, 1] as const,
  /** Nasenspitze: berührt beim Andocken den Hafenring */
  nose: [51, 3] as const,
  /** Rundumleuchte auf dem Rumpf */
  beacon: [14, -17] as const,
  /** Antennenspitze */
  antenna: [28, -21] as const,
};

/** Klappriger Raumfrachter in Seitenansicht (Nase nach rechts): kastiger Rumpf mit Flicken, Container, Antenne */
export function freighter(): Pix {
  const p = new Pix(SHIP_W, SHIP_H);

  // Düsenglocke (links), glühender Rand
  for (let x = 2; x <= 11; x++) {
    const half = Math.round(9 - (x - 2) * 0.55);
    p.vline(x, 25 - half, half * 2 + 1, HULL_DD);
    p.px(x, 25 - half + 1, '#6e7490').px(x, 25 + half - 1, '#33374f');
  }
  p.vline(5, 18, 15, '#5d627e').vline(8, 20, 11, '#5d627e');
  p.vline(2, 17, 17, ORANGE_D).vline(3, 18, 15, '#7a4a3a');

  // Triebwerksblock mit Lüftungsschlitzen
  p.rect(11, 13, 9, 25, '#5b6180');
  p.hline(11, 13, 9, '#7c82a0');
  for (const y of [18, 22, 26, 30]) p.hline(13, y, 5, '#2c3050');

  // Hauptrumpf
  p.rect(19, 11, 57, 28, HULL);
  p.hline(19, 11, 57, HULL_L).hline(19, 12, 57, HULL_M);
  p.hline(19, 36, 57, HULL_D).hline(19, 37, 57, HULL_D).hline(19, 38, 57, '#555b78');
  p.hline(19, 24, 57, '#7a8199');
  for (const x of [33, 47, 61]) p.vline(x, 13, 23, SEAM).vline(x + 1, 13, 23, '#a0a7bc');
  for (let x = 21; x < 75; x += 4) p.px(x, 14, '#5f6684');
  for (const x of [32, 46, 60]) for (let y = 17; y < 35; y += 4) p.px(x, y, '#5f6684');
  // Orange Zierstreifen
  p.hline(19, 29, 57, ORANGE_L).hline(19, 30, 57, ORANGE).hline(19, 31, 57, ORANGE_D);

  // Flicken: Messingblech oben links
  p.rect(22, 15, 9, 7, '#b48a4a');
  p.hline(22, 15, 9, '#d8b070').hline(22, 21, 9, '#8a6634');
  for (const [x, y] of [[22, 15], [30, 15], [22, 21], [30, 21]]) p.px(x, y, '#5e4320');
  // Flicken: schiefes Rostblech über dem Streifen, mit Stichen angenäht
  for (let j = 0; j < 9; j++) p.hline(52 + (j > 4 ? 1 : 0), 25 + j, 8, j === 0 ? '#c0705a' : '#a5503a');
  for (let j = 0; j < 9; j += 2) p.px(52 + (j > 4 ? 1 : 0), 25 + j, '#5a2418').px(59 + (j > 4 ? 1 : 0), 25 + j, '#5a2418');
  for (let i = 0; i < 8; i += 2) p.px(52 + i, 25, '#5a2418').px(53 + i, 33, '#5a2418');
  // Riss mit Klebeband-Kreuz
  p.px(64, 16, '#3a3f5c').px(65, 17, '#3a3f5c').px(65, 18, '#3a3f5c').px(66, 19, '#3a3f5c').px(67, 20, '#3a3f5c').px(67, 21, '#3a3f5c');
  for (let k = 0; k < 6; k++) {
    p.rect(63 + k, 15 + k, 2, 1, '#d4d6dc');
    p.rect(68 - k, 15 + k, 2, 1, '#c4c7d0');
  }
  // Ersatzblech in Grün mit Nieten
  p.rect(38, 32, 9, 5, '#6f8a6a');
  p.hline(38, 32, 9, '#8fae88');
  p.px(38, 36, '#3f5a3c').px(46, 36, '#3f5a3c');
  // Delle
  p.px(41, 18, HULL_D).px(42, 19, HULL_D).px(43, 19, HULL_D).px(44, 18, HULL_D).hline(42, 20, 2, HULL_L);

  // Fracht oben: Container mit Gurt, daneben ein Treibstofffass
  p.rect(24, 3, 28, 8, '#3f7f7a');
  p.hline(24, 3, 28, '#62a89e').hline(24, 10, 28, '#2a524e');
  for (let x = 26; x < 52; x += 3) p.vline(x, 4, 6, '#2f605c');
  p.rect(28, 5, 5, 3, ORANGE);
  p.px(29, 6, '#2a2440').px(31, 6, '#2a2440');
  p.vline(39, 3, 9, '#2c2a3a').vline(40, 3, 9, '#2c2a3a');
  p.rect(39, 10, 2, 2, HULL_L);
  p.rect(54, 5, 6, 6, '#d0503f');
  p.hline(54, 5, 6, '#f07a68').hline(54, 7, 6, '#8a2a22').hline(54, 9, 6, '#8a2a22');
  // Sockel der Rundumleuchte
  p.rect(64, 8, 4, 3, '#3a3f5c').rect(64, 7, 4, 1, '#5a1a1a');

  // Cockpit: Dach fällt zur Nase hin ab, Boden steigt leicht an
  const top = (x: number) => Math.round(11 + (x - 75) * 0.42);
  const bot = (x: number) => Math.round(38 - (x - 75) * 0.22);
  for (let x = 75; x <= 101; x++) {
    let t = top(x);
    let b = bot(x);
    if (x >= 100) {
      t += x - 99;
      b -= x - 99;
    }
    p.vline(x, t, b - t + 1, HULL);
    p.px(x, t, HULL_L);
    p.px(x, b, '#555b78');
  }
  p.vline(75, 12, 26, SEAM);
  // Frontscheibe
  for (let x = 79; x <= 96; x++) {
    const t = top(x);
    p.vline(x, t + 1, 8, '#2a2f4a');
  }
  for (let x = 80; x <= 95; x++) {
    const t = top(x);
    p.vline(x, t + 2, 4, CYAN);
    p.vline(x, t + 6, 2, CYAN_D);
  }
  for (let k = 0; k < 4; k++) p.vline(83 + k, top(83 + k) + 2 + (k > 1 ? 1 : 0), 2, CYAN_L);
  p.vline(89, top(89) + 2, 6, '#2a2f4a');
  // Warnstreifen unten an der Nase
  for (let x = 76; x <= 95; x++) for (let y = 33; y <= 35; y++) if (y < bot(x)) p.px(x, y, (x + y) % 6 < 3 ? '#f2c33a' : '#2a2440');
  p.px(100, 27, '#fff4d6').px(100, 28, '#ffe08a');

  // Antenne, leicht verbogen
  p.vline(79, 7, 6, '#a8aec4').vline(80, 3, 5, '#a8aec4');
  p.hline(77, 8, 5, '#a8aec4');
  p.rect(79, 2, 3, 1, '#c8ccd8');

  // Landebeine und Unterseiten-Düse
  for (const lx of [28, 64]) {
    p.vline(lx, 39, 4, HULL_DD).px(lx + 1, 40, HULL_DD).px(lx + 2, 41, HULL_DD);
    p.hline(lx - 2, 43, 6, '#3a3f5c');
  }
  p.rect(48, 39, 6, 2, '#5b6180');

  p.outline(SPACE_OUT);
  return p;
}

/** Triebwerksflamme (rechter Rand hängt an der Düse), drei Bilder zum Flackern */
export function flamePix(frame: number): Pix {
  const p = new Pix(30, 14);
  const f = frame % 3;
  p.ellipse(17 - f, 7, 12 + f, 5, '#e0503f');
  p.ellipse(21, 7, 8 + (f % 2), 3.6, ORANGE);
  p.ellipse(24, 7, 5 + (f === 2 ? 1 : 0), 2.4, '#ffd25e');
  p.ellipse(27, 7, 3, 1.3, '#fff4d6');
  const r = rng(31 + f * 7);
  for (let i = 0; i < 6; i++) p.px(2 + Math.floor(r() * 7), 4 + Math.floor(r() * 7), r() < 0.5 ? '#e0503f' : ORANGE);
  return p;
}

/** Weißer, weicher Lichthof (wird per Tint eingefärbt, Mischmodus ADD) */
export function glowPix(r = 12): Pix {
  const s = r * 2;
  const p = new Pix(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      if (d < 1) p.px(x, y, `rgba(255,255,255,${((1 - d) ** 2 * 0.9).toFixed(3)})`);
    }
  }
  return p;
}

// ------------------------------------------------------------------ Weltall

/** Feststehender Hintergrund: Verlauf Tiefblau → Violett, Nebelband, ferne Sonne oben links, kleine Galaxie */
export function spaceBackdrop(): Pix {
  const p = new Pix(480, 270);
  paintSky(p, 0, 0, 480, 270, ['#05041a', '#0a0a2c', '#110e3a', '#1b1149', '#281354']);
  const r = rng(771);
  // Nebelband von unten links nach oben rechts
  for (let i = 0; i < 300; i++) {
    const t = r();
    const x = t * 560 - 40;
    const y = 236 - t * 150 + (r() - 0.5) * 80;
    const c = r();
    p.ellipse(x, y, 8 + r() * 24, 4 + r() * 10, c < 0.5 ? 'rgba(140,70,210,0.05)' : c < 0.78 ? 'rgba(220,80,170,0.035)' : 'rgba(60,200,255,0.04)');
  }
  // ferne Staubkörner im Nebel
  for (let i = 0; i < 160; i++) {
    const t = r();
    p.px(Math.floor(t * 480), Math.floor(230 - t * 140 + (r() - 0.5) * 60), r() < 0.5 ? 'rgba(200,170,255,0.35)' : 'rgba(150,230,255,0.3)');
  }
  // Ferne Sonne (von hier kommt das Licht der Planeten)
  p.disc(30, 78, 26, 'rgba(255,220,170,0.04)').disc(30, 78, 15, 'rgba(255,220,170,0.08)').disc(30, 78, 8, 'rgba(255,240,210,0.25)');
  p.disc(30, 78, 4, '#fff4d6');
  p.hline(18, 78, 25, 'rgba(255,240,210,0.35)').vline(30, 66, 25, 'rgba(255,240,210,0.3)');
  // Kleine Spiralgalaxie
  const gx = 430;
  const gy = 214;
  for (let k = 0; k < 90; k++) {
    const a = k * 0.21;
    const rr = 1 + k * 0.12;
    for (const arm of [0, Math.PI]) p.px(gx + Math.cos(a + arm) * rr * 1.6, gy + Math.sin(a + arm) * rr * 0.7, `rgba(200,180,255,${(0.55 - k * 0.005).toFixed(3)})`);
  }
  p.disc(gx, gy, 2, 'rgba(255,240,220,0.7)');
  return p;
}

/** Kachelbare Sternenebene (480 × 270, durchsichtig): far = viele blasse, mid = hellere mit Kreuzen, streak = Fahrtstreifen */
export function starLayer(seed: number, kind: 'far' | 'mid' | 'streak'): Pix {
  const p = new Pix(480, 270);
  const r = rng(seed);
  const at = (x: number, y: number, c: string) => p.px(((Math.round(x) % 480) + 480) % 480, y, c);
  if (kind === 'far') {
    for (let i = 0; i < 280; i++) at(r() * 480, Math.floor(r() * 270), ['#2e2e66', '#3e3e80', '#55559c', '#7474bc'][Math.floor(r() * 4)]);
  } else if (kind === 'mid') {
    for (let i = 0; i < 80; i++) {
      const v = r();
      at(r() * 480, Math.floor(r() * 270), v < 0.6 ? '#c8d0f0' : v < 0.78 ? '#fff6dc' : v < 0.9 ? '#8af0ff' : '#ffb38a');
    }
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(r() * 480);
      const y = 2 + Math.floor(r() * 266);
      at(x, y, '#ffffff');
      at(x - 1, y, '#8fa0e0');
      at(x + 1, y, '#8fa0e0');
      at(x, y - 1, '#8fa0e0');
      at(x, y + 1, '#8fa0e0');
    }
  } else {
    for (let i = 0; i < 34; i++) {
      const x = r() * 480;
      const y = Math.floor(r() * 270);
      const len = 6 + Math.floor(r() * 12);
      for (let k = 0; k < len; k++) at(x - k, y, `rgba(190,235,255,${(0.75 * (1 - k / len)).toFixed(3)})`);
    }
  }
  return p;
}

const ROCK: Ramp = ['#2a2436', '#4a4058', '#72667e', '#a092a4'];

/** Klumpiger Asteroid mit Kratern */
export function asteroidPix(seed: number, r: number): Pix {
  const s = Math.ceil(r * 2 + 4);
  const p = new Pix(s, s);
  const rnd = rng(seed);
  const c = s / 2;
  const n = 7;
  const bumps = Array.from({ length: n }, () => 0.72 + rnd() * 0.3);
  const phase = rnd() * Math.PI * 2;
  const radius = (a: number) => {
    const t = ((((a + phase) / (Math.PI * 2)) % 1) + 1) % 1 * n;
    const i = Math.floor(t);
    const f = t - i;
    const w = (1 - Math.cos(f * Math.PI)) / 2;
    return r * (bumps[i % n] * (1 - w) + bumps[(i + 1) % n] * w);
  };
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const R = radius(Math.atan2(dy, dx));
      const d = Math.hypot(dx, dy);
      if (d > R) continue;
      const nx = dx / R;
      const ny = dy / R;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const k = litStep(nx, ny, nz, x, y);
      p.px(x, y, ROCK[noise(x * 0.4, y * 0.4, seed) > 0.72 && k > 0 ? k - 1 : k]);
    }
  }
  for (let i = 0; i < Math.max(1, Math.round(r / 4)); i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * r * 0.45;
    crater(p, c, c, r * 0.8, c + Math.cos(a) * d, c + Math.sin(a) * d, 1 + rnd() * (r / 5), ROCK);
  }
  p.outline(SPACE_OUT);
  return p;
}

// ------------------------------------------------------------------ Etappenziele

export type BodyKind = 'erde' | 'mond' | 'mars' | 'saturn' | 'pluto';

export interface BodySpec {
  w: number;
  h: number;
  /** Planetenmitte im Bild und Radius */
  cx: number;
  cy: number;
  r: number;
  /** Andockpunkt vor dem Hafenring (nach links offen); null = kein Hafen (Startplanet) */
  port: [number, number] | null;
  /** Blinklichter: x, y, Farbe */
  lights: [number, number, number][];
}

export const BODIES: Record<BodyKind, BodySpec> = {
  erde: { w: 124, h: 124, cx: 62, cy: 62, r: 56, port: null, lights: [] },
  mond: { w: 113, h: 101, cx: 70, cy: 58, r: 40, port: [6, 61], lights: [[32, 24, 0xff5a4a], [14, 58, 0xffb347], [20, 58, 0xffb347], [26, 58, 0xffb347]] },
  mars: { w: 125, h: 90, cx: 80, cy: 45, r: 42, port: [3, 39], lights: [[16, 4, 0xff5a4a], [16, 62, 0x9ad65a], [25, 30, 0xffb347]] },
  saturn: { w: 152, h: 66, cx: 84, cy: 33, r: 30, port: [2, 33], lights: [[12, 16, 0xff5a4a], [8, 25, 0xffb347], [16, 25, 0xffb347]] },
  pluto: { w: 98, h: 84, cx: 60, cy: 47, r: 34, port: [2, 50], lights: [[15, 21, 0xffd25e], [8, 47, 0xffb347], [20, 47, 0xffb347], [26, 47, 0xffb347]] },
};

/** Farbe des Mini-Planeten in der Routenanzeige */
export const BODY_ICON: Record<BodyKind, number> = { erde: 0x3a8ad8, mond: 0xb8b8cc, mars: 0xd0502a, saturn: 0xd8b070, pluto: 0xe4dce8 };

const ORDER: BodyKind[] = ['erde', 'mond', 'mars', 'saturn', 'pluto'];

/** Welcher Himmelskörper zu einem Halt der Route gehört (nach Namen, sonst nach Position) */
export function bodyKind(name: string, i: number): BodyKind {
  const n = name.toLowerCase();
  if (n.includes('erde')) return 'erde';
  if (n.includes('mond')) return 'mond';
  if (n.includes('mars')) return 'mars';
  if (n.includes('saturn')) return 'saturn';
  if (n.includes('pluto')) return 'pluto';
  return ORDER[i % ORDER.length];
}

export function bodyPix(kind: BodyKind): Pix {
  const b = BODIES[kind];
  const p = new Pix(b.w, b.h);
  ({ erde: paintEarth, mond: paintMoon, mars: paintMars, saturn: paintSaturn, pluto: paintPluto })[kind](p, b);
  return p;
}

function paintEarth(p: Pix, b: BodySpec) {
  const ocean: Ramp = ['#0d2452', '#173f80', '#2462b4', '#3f88d6'];
  const land: Ramp = ['#173a22', '#28602e', '#3f8a3e', '#6cb252'];
  const desert: Ramp = ['#3e3422', '#76603a', '#a88a52', '#d4b878'];
  const ice: Ramp = ['#5a6280', '#a4b0cc', '#dce4f2', '#ffffff'];
  const cloud: Ramp = ['#3a4064', '#9aa6c8', '#dfe6f4', '#ffffff'];
  halo(p, b.cx, b.cy, b.r, 5, '110,200,255', 0.8);
  sphere(
    p, b.cx, b.cy, b.r,
    (u, v) => {
      if (fbm(u * 2.6 + 9, v * 5.2, 23) > 0.62) return cloud;
      if (Math.abs(v) > 1.22) return ice;
      const l = fbm(u * 1.5 + 3, v * 1.8 + 1, 11);
      if (l > 0.55) return l > 0.66 && Math.abs(v) < 0.6 ? desert : land;
      return ocean;
    },
    (u, v, x, y) => (fbm(u * 1.5 + 3, v * 1.8 + 1, 11) > 0.57 && noise(x * 0.9, y * 0.9, 5) > 0.8 ? '#ffd27a' : null),
  );
}

function paintMoon(p: Pix, b: BodySpec) {
  const { cx, cy, r } = b;
  const rock: Ramp = ['#2e2e44', '#62627a', '#9696ac', '#cacad8'];
  const mare: Ramp = ['#26263a', '#4e4e66', '#76768e', '#a2a2b6'];
  sphere(p, cx, cy, r, (u, v) => (fbm(u * 1.8 + 2, v * 1.8, 41) > 0.58 ? mare : rock));
  for (const [x, y, cr] of [[-10, -14, 6], [12, -4, 7], [4, 18, 5], [-20, 10, 4], [20, 20, 3], [-3, 2, 3], [16, -22, 4], [-26, -8, 3], [8, 30, 3]]) {
    crater(p, cx, cy, r, cx + x, cy + y, cr, rock);
  }
  // Mondbasis am linken Rand: Funkturm, zwei Kuppeln, Röhre mit Landelampen zum Hafenring
  p.rect(31, 27, 3, 18, HULL_M);
  p.vline(31, 27, 18, HULL_L);
  for (let y = 30; y < 43; y += 4) p.hline(30, y, 5, HULL_D);
  p.rect(29, 25, 7, 2, HULL_DD);
  const glass: [string, string, string] = ['#24507e', '#3d8fc8', '#8fe4ff'];
  dome(p, cx + Math.cos(-2.2) * (r + 1), cy + Math.sin(-2.2) * (r + 1), 9, cx, cy, r, glass);
  dome(p, cx + Math.cos(-1.75) * (r + 1), cy + Math.sin(-1.75) * (r + 1), 6, cx, cy, r, glass);
  p.px(41, 22, LAMP).px(44, 19, LAMP).px(61, 14, LAMP);
  gantry(p, 9, cx - r + 6, 61);
  p.px(28, 64, HULL_DD).px(29, 65, HULL_DD).px(30, 66, HULL_DD).px(31, 67, HULL_DD);
  portFlange(p, 6, 61);
  p.outline(SPACE_OUT);
}

function paintMars(p: Pix, b: BodySpec) {
  const { cx, cy, r } = b;
  const sand: Ramp = ['#3e1610', '#7e2a1c', '#b84628', '#e07848'];
  const dark: Ramp = ['#30120e', '#5e2216', '#8a3620', '#b0583a'];
  const cap: Ramp = ['#6e6e84', '#bcbcd0', '#eaeaf4', '#ffffff'];
  halo(p, cx, cy, r, 3, '255,140,100', 0.45);
  sphere(p, cx, cy, r, (u, v) => {
    if (v > 1.1 - 0.08 * Math.sin(u * 5) || v < -1.2 + 0.06 * Math.sin(u * 4)) return cap;
    if (Math.abs(v - (0.08 + 0.14 * Math.sin(u * 3 + 0.5))) < 0.045 && u > -0.7 && u < 0.9) return dark;
    return fbm(u * 2 + 5, v * 2.2, 57) > 0.57 ? dark : sand;
  });
  for (const [x, y, cr] of [[12, 10, 4], [-8, 22, 3], [20, -14, 3]]) crater(p, cx, cy, r, cx + x, cy + y, cr, sand);
  // Orbitalstation links vor dem Planeten: Röhrenmodul mit Fenstern, Sonnensegel oben und unten
  for (const y0 of [8, 47]) {
    p.rect(10, y0, 13, 12, '#2a2f7a');
    for (let x = 10; x < 23; x += 3) p.vline(x, y0, 12, '#4a52b0');
    for (let y = y0; y < y0 + 12; y += 4) p.hline(10, y, 13, '#4a52b0');
    p.px(11, y0 + 1, '#8a94ec').px(12, y0 + 1, '#6a74d8');
    p.rect(9, y0 - 1, 15, 1, HULL_M).rect(9, y0 + 12, 15, 1, HULL_D);
  }
  p.vline(16, 5, 30, HULL_M).vline(16, 44, 18, HULL_M);
  p.rect(6, 35, 21, 9, HULL_L);
  p.hline(6, 35, 21, '#e4e8f0').hline(6, 42, 21, HULL).hline(6, 43, 21, HULL_D);
  p.rect(13, 35, 3, 9, ORANGE).vline(13, 35, 9, ORANGE_L);
  for (const x of [9, 19, 22]) p.px(x, 38, CYAN).px(x, 39, CYAN_D);
  p.rect(26, 36, 2, 7, HULL_D);
  p.rect(23, 32, 3, 3, HULL_M).px(25, 31, HULL_L);
  portFlange(p, 3, 39, 11);
  p.outline(SPACE_OUT);
}

function paintSaturn(p: Pix, b: BodySpec) {
  const { cx, cy, r } = b;
  const RO = 64;
  const RI = 40;
  const SQ = 0.2;
  const ring = (front: boolean) => {
    for (let y = Math.floor(cy - RO * SQ) - 1; y <= Math.ceil(cy + RO * SQ) + 1; y++) {
      if (front !== y >= cy) continue;
      for (let x = cx - RO - 1; x <= cx + RO + 1; x++) {
        const t = Math.hypot((x + 0.5 - cx) / RO, (y + 0.5 - cy) / (RO * SQ));
        if (t > 1 || t < RI / RO) continue;
        // hinter dem Planeten: unsichtbar
        if (!front && Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) continue;
        const d = bayer(x, y) * 0.02;
        const c = t + d < 0.72 ? '#9a8460' : t + d < 0.77 ? '#3a3046' : t + d < 0.9 ? '#d8c49a' : '#b8a07a';
        // Schatten des Planeten auf dem hinteren Ring (Licht von oben links → Schatten rechts daneben)
        const shadow = !front && x > cx + r * 0.2 && x < cx + r * 1.2;
        p.px(x, y, shadow ? '#5a4a3a' : c);
      }
    }
  };
  ring(false);
  const bandA: Ramp = ['#4a3418', '#8a6a38', '#c8a060', '#ecd090'];
  const bandB: Ramp = ['#3e2a16', '#74542e', '#a8844a', '#cfae70'];
  sphere(p, cx, cy, r, (u, v) => (Math.sin(v * 9 + fbm(u * 2, v * 2, 71) * 2.4) > 0.15 ? bandA : bandB));
  ring(true);
  // Ringstation an der linken Ringspitze: Achteck-Nabe mit Fensterkranz, Antenne, Hafenring
  p.rect(7, 27, 11, 13, HULL_M);
  p.rect(8, 26, 9, 15, HULL_M);
  p.hline(8, 26, 9, HULL_L).hline(8, 40, 9, HULL_D);
  p.rect(10, 30, 5, 7, '#2a2f4a');
  p.rect(11, 31, 3, 5, CYAN);
  p.px(11, 31, CYAN_L);
  p.vline(12, 17, 9, HULL_M);
  p.hline(10, 20, 5, HULL_M);
  p.rect(18, 32, 3, 3, HULL_D);
  p.rect(4, 31, 4, 5, HULL_D);
  portFlange(p, 2, 33, 11);
  p.outline(SPACE_OUT);
}

function paintPluto(p: Pix, b: BodySpec) {
  const { cx, cy, r } = b;
  const ice: Ramp = ['#36304a', '#766a86', '#b4a8bc', '#e6dce4'];
  const tholin: Ramp = ['#34241e', '#664636', '#986a52', '#c49a7a'];
  const heart: Ramp = ['#6a7290', '#b8c2d8', '#e4eaf6', '#ffffff'];
  halo(p, cx, cy, r, 3, '200,220,255', 0.5);
  sphere(p, cx, cy, r, (u, v, x, y) => {
    // Herzförmige Eisebene rechts unten
    const X = (x + 0.5 - (cx + 9)) / 14;
    const Y = -(y + 0.5 - (cy + 6)) / 14 + 0.25;
    const f = (X * X + Y * Y - 1) ** 3 - X * X * Y ** 3;
    if (f < 0) return heart;
    return fbm(u * 2.2 + 1, v * 2.4, 83) > 0.56 ? tholin : ice;
  });
  for (const [x, y, cr] of [[-14, -12, 4], [-6, 20, 3], [6, -22, 3]]) crater(p, cx, cy, r, cx + x, cy + y, cr, ice);
  // Eis-Basis am linken Rand: Iglu-Kuppeln, Röhre zum Hafenring, darauf ein Mast mit Zielflagge
  const snow: [string, string, string] = ['#8a96b8', '#c8d2ea', '#f4f8ff'];
  dome(p, cx + Math.cos(-2.3) * (r + 1), cy + Math.sin(-2.3) * (r + 1), 8, cx, cy, r, snow);
  dome(p, cx + Math.cos(-1.85) * (r + 1), cy + Math.sin(-1.85) * (r + 1), 5, cx, cy, r, snow);
  p.px(33, 21, LAMP).px(38, 15, LAMP);
  gantry(p, 5, cx - r + 6, 50);
  p.px(27, 53, HULL_DD).px(28, 54, HULL_DD).px(29, 55, HULL_DD);
  p.rect(14, 22, 2, 26, HULL_M);
  p.vline(14, 22, 26, HULL_L);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) p.px(2 + x, 23 + y, ((x >> 1) + (y >> 1)) % 2 ? '#1a1a2a' : '#f4f4f8');
  portFlange(p, 2, 50, 12);
  p.outline(SPACE_OUT);
}

// ------------------------------------------------------------------ HUD

/** Konsolenpanel: Metallrahmen mit Nieten, dunkler Bildschirm mit Rasterzeilen, Warnstreifen unten */
export function consolePix(w: number, h: number): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, SPACE_OUT);
  p.rect(1, 1, w - 2, h - 2, '#4a4f6e');
  p.hline(1, 1, w - 2, '#8a90b0').hline(1, 2, w - 2, '#6a7090');
  p.hline(1, h - 2, w - 2, '#2c3050').hline(1, h - 3, w - 2, '#3a3f5e');
  p.rect(4, 4, w - 8, h - 8, '#07061a');
  p.rect(5, 5, w - 10, h - 10, '#0e0c2a');
  for (let y = 6; y < h - 5; y += 2) p.hline(5, y, w - 10, '#110e30');
  p.hline(5, 5, w - 10, '#2a6a8a');
  // Nieten
  for (const y of [2, h - 3]) for (let x = 6; x < w - 4; x += 58) p.px(x, y, '#b4bad4').px(x + 1, y, '#2c3050');
  for (const x of [2, w - 3]) for (const y of [8, h - 9]) p.px(x, y, '#b4bad4').px(x, y + 1, '#2c3050');
  // Warnstreifen mittig im unteren Rahmen
  const sx = Math.round(w / 2 - 30);
  for (let x = 0; x < 60; x++) for (let y = h - 3; y < h - 1; y++) p.px(sx + x, y, (x + y) % 6 < 3 ? '#f2c33a' : '#1a1630');
  return p;
}

/** Roter Alarmschein an den Bildrändern (Treibstoff knapp) */
export function alarmPix(w = 480, h = 270, edge = 22): Pix {
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.min(x, w - 1 - x, y, h - 1 - y);
      if (d >= edge) continue;
      const a = (1 - d / edge) ** 2;
      if (a * 0.9 + bayer(x, y) * 0.25 > 0.12) p.px(x, y, `rgba(255,50,40,${(a * 0.75).toFixed(3)})`);
    }
  }
  return p;
}

// ------------------------------------------------------------------ Wolken (nutzt die Waschbär-Bande)

/** Weiche Pixel-Wolke */
export function cloud(seed: number): Pix {
  const w = 40 + (seed % 3) * 12;
  const p = new Pix(w, 22);
  const bumps = 3 + (seed % 3);
  for (let i = 0; i < bumps; i++) {
    const cx = 8 + ((w - 16) * i) / Math.max(1, bumps - 1);
    const r = 5 + ((seed * 7 + i * 3) % 5);
    p.disc(cx, 15 - r / 2, r, C.white);
  }
  p.rect(6, 13, w - 12, 7, C.white);
  p.overlayOn(() => p.rect(0, 17, w, 5, '#dcefff'));
  p.outline('#b9dcf2');
  return p;
}
