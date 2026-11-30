import { Pix, rng, shade } from './pix';

/**
 * Stirnraten: Spieleabend im Altbau-Wohnzimmer, spät abends.
 * Petrolfarbene Tapete mit goldenem Rautenmuster über weißer Kassetten-Vertäfelung, Stuckleiste, Fischgrät-Parkett.
 * Links das hohe Sprossenfenster (Nachthimmel, Mond, Dächer mit Lichtern) mit Vorhängen in den Teamfarben, daneben die
 * Stehlampe; rechts das Spieleregal voller Schachteln; in der Mitte die Flipchart-Staffelei (Tafel für die Begriffe)
 * über einem Orientteppich. Davor zwei Sofas: Senfgelb (Team Gelb) links, Marineblau (Team Blau) rechts – die Lehnen
 * sind Hintergrund, Sitzpolster/Armlehnen (`sofaFront`) legt die Szene über die sitzenden Avatare.
 * Licht (Lichtpass `light`): warmes Lampenlicht links, Mondlicht am Fenster, dunklere Ecken.
 */

const W = 480;
const H = 270;
const OUT = '#2d1b12';

/** Unterkante der Wand (Fußleiste) */
export const WALL_Y = 150;
/** Flipchart-Papier (Welt-Koordinaten) – darauf schreibt die Szene */
export const CHART = { x: 166, y: 30, w: 148, h: 104 };
/** Sofas: Mitte, Breite; Lehnen-Oberkante, Sitzfläche (Oberkante der Polster), Unterkante */
export const SOFA = { A: 84, B: 396, w: 148, back: 166, seat: 198, bottom: 230 };
/** Teppich (Rater steht darauf) */
export const RUG = { x: 158, y: 200, w: 164, h: 60 };
/** Stehlampe: Mitte des Schirms */
export const LAMP = { x: 142, y: 58 };
/** Fenster (Glasfläche) */
export const WINDOW = { x: 26, y: 26, w: 88, h: 76 };

export const SOFA_COLORS = {
  A: { base: '#d39a2c', light: '#eab84e', dark: '#a8761c', deep: '#7c5512' },
  B: { base: '#2d5590', light: '#4372b4', dark: '#1f3d6c', deep: '#152a4c' },
} as const;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)];

// ------------------------------------------------------------------ Hintergrund

export function paintWohnzimmer(p: Pix) {
  const r = rng(77);
  paintWall(p);
  paintWindow(p, r);
  paintShelf(p, r);
  paintFloor(p);
  paintRug(p);
  paintLamp(p);
  paintEasel(p);
  paintPlant(p, 334, 150);
  sofaBack(p, 'A');
  sofaBack(p, 'B');
  light(p);
}

function paintWall(p: Pix) {
  // Tapete: Petrol mit feinem Rautengitter und goldenen Punkten an den Kreuzungen
  p.rect(0, 0, W, WALL_Y, '#2f6266');
  for (let y = 8; y < 112; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + y) % 14;
      const v = (x - y + 1400) % 14;
      if (u === 0 || v === 0) p.px(x, y, '#3a7276');
      if (u === 0 && v === 0) p.px(x, y, '#c9a24a');
    }
  }
  // Stuckleiste oben
  p.rect(0, 0, W, 6, '#efe5cc');
  p.hline(0, 6, W, '#cbbf9e');
  p.hline(0, 7, W, '#24494c');
  for (let x = 2; x < W; x += 6) p.px(x, 3, '#d8cbaa');
  // Vertäfelung (Kassetten) unten
  p.rect(0, 112, W, WALL_Y - 112, '#ece1c6');
  p.rect(0, 112, W, 3, '#d4c6a3');
  p.hline(0, 115, W, '#bfae8a');
  for (let x = 6; x < W - 20; x += 40) {
    p.rect(x, 120, 32, 22, '#e2d5b6');
    p.hline(x, 120, 32, '#c9b994');
    p.vline(x, 120, 22, '#c9b994');
    p.hline(x, 141, 32, '#f6eedb');
    p.vline(x + 31, 120, 22, '#f6eedb');
  }
  // Fußleiste
  p.rect(0, WALL_Y - 4, W, 4, '#6b4423');
  p.hline(0, WALL_Y - 4, W, '#8d5c33');
}

function paintWindow(p: Pix, r: () => number) {
  const { x, y, w, h } = WINDOW;
  // Rahmen + Fensterbank
  p.rect(x - 4, y - 4, w + 8, h + 8, '#f3ead6');
  p.rect(x - 7, y + h + 4, w + 14, 4, '#e6dbc2');
  p.hline(x - 7, y + h + 8, w + 14, '#b9ab88');
  // Nachthimmel mit Verlauf (gedithert)
  const top = [24, 30, 58];
  const bot = [52, 62, 104];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const t = j / h + (bayer(i, j) - 0.5) * 0.18;
      const c = top.map((a, k) => Math.round(a + (bot[k] - a) * Math.max(0, Math.min(1, t))));
      p.px(x + i, y + j, `rgb(${c[0]},${c[1]},${c[2]})`);
    }
  }
  // Sterne
  for (let k = 0; k < 14; k++) p.px(x + 2 + Math.floor(r() * (w - 4)), y + 2 + Math.floor(r() * 34), k % 4 ? '#c9d4ff' : '#ffffff');
  // Mond
  p.disc(x + w - 18, y + 14, 7, '#f4efd2');
  p.disc(x + w - 15, y + 12, 6, `rgb(30,38,70)`);
  // Dächer und Giebel mit erleuchteten Fenstern
  const roofs: [number, number, number][] = [[0, 22, 52], [20, 30, 46], [46, 26, 56], [70, 18, 48]];
  for (const [rx, rw, ry] of roofs) {
    p.rect(x + rx, y + ry, rw, h - ry, '#161b33');
    for (let k = 0; k < rw / 2; k++) p.hline(x + rx + k, y + ry - Math.min(k, rw - k) / 2, 1, '#161b33');
    for (let wy = y + ry + 6; wy < y + h - 4; wy += 7) {
      for (let wx = x + rx + 3; wx < x + rx + rw - 3; wx += 6) if (r() < 0.45) p.rect(wx, wy, 2, 3, r() < 0.7 ? '#ffd977' : '#ffb54a');
    }
  }
  p.rect(x + 56, y + 14, 2, 14, '#161b33'); // Schornstein
  // Sprossen
  p.rect(x + w / 2 - 1, y, 3, h, '#f3ead6');
  p.rect(x, y + h / 2 - 8, w, 3, '#f3ead6');
  p.hline(x + w / 2 + 2, y, 1, '#cfc4a8');
  // Vorhangstange + Vorhänge in den Teamfarben (Falten als Streifen)
  p.rect(x - 18, y - 10, w + 36, 3, '#c9a24a');
  p.disc(x - 19, y - 9, 2, '#e8c46a');
  p.disc(x + w + 18, y - 9, 2, '#e8c46a');
  curtain(p, x - 18, y - 7, 18, h + 22, SOFA_COLORS.A, false);
  curtain(p, x + w, y - 7, 18, h + 22, SOFA_COLORS.B, true);
}

function curtain(p: Pix, x: number, y: number, w: number, h: number, c: { base: string; light: string; dark: string; deep: string }, right: boolean) {
  for (let j = 0; j < h; j++) {
    // gerafft: unten schmaler, zur Wand hin
    const pinch = j > h * 0.55 ? Math.round(((j - h * 0.55) / (h * 0.45)) * 5) : 0;
    const x0 = right ? x + pinch : x;
    const ww = w - pinch;
    for (let i = 0; i < ww; i++) {
      const f = (i + (right ? 1 : 0)) % 6;
      p.px(x0 + i, y + j, f === 0 ? c.dark : f === 1 ? c.deep : f === 3 ? c.light : c.base);
    }
  }
  // Raffhalter
  p.rect(right ? x + 3 : x + 2, y + Math.round(h * 0.55), w - 5, 2, '#c9a24a');
}

function paintShelf(p: Pix, r: () => number) {
  const x = 352;
  const y = 16;
  const w = 112;
  const h = WALL_Y - y;
  p.rect(x, y, w, h, '#5a3a1e');
  p.rect(x + 4, y + 4, w - 8, h - 8, '#3b2412');
  const boards = [y + 4, y + 36, y + 68, y + 100, y + h - 6];
  for (const b of boards) {
    p.rect(x, b - 2, w, 3, '#7a5130');
    p.hline(x, b - 2, w, '#94643c');
  }
  const pal = ['#c0392b', '#2e86c1', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#e67e22', '#d35400', '#f1c40f', '#e84393', '#6c5ce7', '#00a8a8'];
  const pick = () => pal[Math.floor(r() * pal.length)];
  for (let s = 0; s < boards.length - 1; s++) {
    const top = boards[s] + 1;
    const floor = boards[s + 1] - 2;
    let cx = x + 6;
    while (cx < x + w - 10) {
      if (r() < 0.45) {
        // liegender Stapel Spieleschachteln
        const bw = 20 + Math.floor(r() * 10);
        if (cx + bw > x + w - 6) break;
        let by = floor;
        const n = 2 + Math.floor(r() * 3);
        for (let k = 0; k < n && by - 6 > top + 2; k++) {
          const bh = 5 + Math.floor(r() * 3);
          const c = pick();
          const ox = Math.floor(r() * 3) - 1;
          p.rect(cx + ox, by - bh, bw - 2, bh, c);
          p.hline(cx + ox, by - bh, bw - 2, shade(c, 1.3));
          p.hline(cx + ox, by - 1, bw - 2, shade(c, 0.7));
          p.rect(cx + ox + 3, by - bh + 2, 6, 1, '#fdf7ea');
          by -= bh;
        }
        cx += bw + 1;
      } else {
        // stehende Schachteln/Bücher (Rücken)
        const n = 2 + Math.floor(r() * 4);
        for (let k = 0; k < n && cx < x + w - 8; k++) {
          const bw = 3 + Math.floor(r() * 4);
          const bh = Math.min(floor - top - 2, 16 + Math.floor(r() * 12));
          const c = pick();
          p.rect(cx, floor - bh, bw, bh, c);
          p.vline(cx, floor - bh, bh, shade(c, 1.25));
          p.vline(cx + bw - 1, floor - bh, bh, shade(c, 0.65));
          if (bh > 10) p.hline(cx + 1, floor - bh + 3, bw - 2, '#fdf7ea');
          cx += bw;
        }
        cx += 2;
      }
    }
  }
  // Würfel und Spielfiguren als Deko oben
  p.rect(x + 10, y - 6, 7, 7, '#fdf7ea');
  p.px(x + 12, y - 4, '#2d1b12');
  p.px(x + 14, y - 2, '#2d1b12');
  for (const [mx, c] of [[x + 24, '#c0392b'], [x + 30, '#2e86c1'], [x + 36, '#f1c40f']] as [number, string][]) {
    p.rect(mx, y - 5, 4, 5, c);
    p.disc(mx + 1.5, y - 7, 2, c);
  }
  // Kleine Topfpflanze auf dem Regal
  p.rect(x + w - 20, y - 8, 10, 8, '#b4553a');
  p.hline(x + w - 20, y - 8, 10, '#d0704f');
  for (let k = 0; k < 7; k++) p.disc(x + w - 22 + k * 2, y - 12 - (k % 3) * 2, 2.2, k % 2 ? '#3f8a32' : '#5fae42');
}

function paintFloor(p: Pix) {
  // Fischgrät-Parkett: Spalten aus schräg versetzten Dielen, Farbe pro Diele
  const tones = ['#b07a40', '#c08849', '#a26d38', '#ba8044', '#9c6632'];
  const top = WALL_Y;
  for (let y = top; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const band = Math.floor(x / 8);
      const local = x % 8;
      const shift = band % 2 === 0 ? local : 7 - local;
      const v = y + shift + band * 3;
      const plank = Math.floor(v / 6);
      let c = tones[(plank * 7 + band * 3) % tones.length];
      if (v % 6 === 0 || local === 0) c = '#7a4f2a';
      // nach hinten (oben) etwas dunkler
      const depth = (y - top) / (H - top);
      p.px(x, y, depth < 0.15 && bayer(x, y) > depth / 0.15 ? shade(c, 0.85) : c);
    }
  }
}

function paintRug(p: Pix) {
  const { x, y, w, h } = RUG;
  // Fransen
  for (let j = 2; j < h - 2; j += 2) {
    p.hline(x - 4, y + j, 4, '#efe2c2');
    p.hline(x + w, y + j, 4, '#efe2c2');
  }
  p.rect(x, y, w, h, '#6e2430');
  p.rect(x + 3, y + 3, w - 6, h - 6, '#e3b867');
  p.rect(x + 5, y + 5, w - 10, h - 10, '#a83a3a');
  // Bordüre mit kleinen Rauten
  for (let i = x + 8; i < x + w - 8; i += 8) {
    p.px(i, y + 4, '#6e2430');
    p.px(i + 1, y + 3, '#6e2430');
    p.px(i, y + h - 5, '#6e2430');
    p.px(i + 1, y + h - 4, '#6e2430');
  }
  // Mittelmedaillon (gestauchte Raute) und Ecken
  const cx = x + w / 2;
  const cy = y + h / 2;
  for (let j = -16; j <= 16; j++) {
    const half = Math.round((16 - Math.abs(j)) * 2.2);
    p.hline(cx - half, cy + j * 0.7, half * 2, Math.abs(j) > 12 ? '#e3b867' : Math.abs(j) > 6 ? '#2f5f6a' : '#e3b867');
  }
  p.disc(cx, cy, 3, '#6e2430');
  for (const [ex, ey] of [[x + 14, y + 12], [x + w - 14, y + 12], [x + 14, y + h - 12], [x + w - 14, y + h - 12]]) {
    for (let j = -4; j <= 4; j++) p.hline(ex - (4 - Math.abs(j)) * 1.5, ey + j * 0.8, (4 - Math.abs(j)) * 3, '#2f5f6a');
  }
}

function paintLamp(p: Pix) {
  const { x, y } = LAMP;
  // Fuß, Stange
  p.ellipse(x, 172, 9, 3, '#2a1f16');
  p.rect(x - 1, y + 10, 3, 162 - y - 10, '#3a2a1e');
  p.vline(x - 1, y + 10, 162 - y - 10, '#5a4530');
  // Schirm (Trapez, Stoff mit Licht)
  for (let j = 0; j < 16; j++) {
    const half = 7 + Math.round(j * 0.55);
    p.hline(x - half, y - 6 + j, half * 2 + 1, j < 2 ? '#e8c98a' : '#f6dc9a');
    p.px(x - half, y - 6 + j, '#c9a25e');
    p.px(x + half, y - 6 + j, '#c9a25e');
  }
  p.hline(x - 16, y + 10, 33, '#c9a25e');
}

function paintEasel(p: Pix) {
  const { x, y, w, h } = CHART;
  // Beine (hinter dem Papier) und Ablage
  const line = (x0: number, y0: number, x1: number, y1: number, c: string) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) p.rect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 3, 1, c);
  };
  line(x + 18, y + h, x + 6, 180, '#7a4a26');
  line(x + w - 20, y + h, x + w - 8, 180, '#7a4a26');
  line(x + w / 2 - 1, y + h - 10, x + w / 2 + 8, 170, '#5a3418');
  // Tafel-Rücken
  p.rect(x - 3, y - 3, w + 6, h + 8, '#8d5629');
  p.rect(x - 2, y + h + 2, w + 4, 3, '#b8783f');
  // Papier + umgeschlagene Blätter oben
  p.rect(x, y, w, h, '#fbf8ef');
  p.hline(x, y + h - 1, w, '#e9e2cf');
  p.rect(x - 2, y - 6, w + 4, 5, '#4a4f58');
  p.hline(x - 2, y - 6, w + 4, '#6b717c');
  for (let i = x + 8; i < x + w - 6; i += 22) p.rect(i, y - 2, 4, 3, '#f0ebde');
  // Stifte in der Ablage
  p.rect(x + 10, y + h + 1, 10, 2, '#c0392b');
  p.rect(x + 24, y + h + 1, 10, 2, '#2e86c1');
  p.rect(x + 38, y + h + 1, 10, 2, '#27ae60');
}

function paintPlant(p: Pix, x: number, floor: number) {
  // Große Zimmerpflanze im Topf (Monstera-artig) neben der Staffelei
  p.rect(x - 7, floor + 8, 15, 12, '#b4553a');
  p.hline(x - 8, floor + 8, 17, '#d0704f');
  p.hline(x - 7, floor + 19, 15, '#8a3f2a');
  const leaves: [number, number, number][] = [[0, -8, 7], [-8, -2, 6], [8, -4, 6], [-4, -16, 6], [6, -14, 5], [0, 2, 5]];
  for (const [dx, dy, rr] of leaves) {
    p.ellipse(x + dx, floor + dy, rr, rr * 0.7, '#2d6a28');
    p.ellipse(x + dx - 1, floor + dy - 1, rr - 1.5, rr * 0.5, '#3f8a32');
    p.px(x + dx, floor + dy, '#5fae42');
  }
  p.vline(x, floor - 2, 10, '#2d6a28');
}

/** Sofa-Lehne (Hintergrund, hinter den Avataren) */
function sofaBack(p: Pix, t: 'A' | 'B') {
  const c = SOFA_COLORS[t];
  const cx = SOFA[t];
  const x = cx - SOFA.w / 2;
  const w = SOFA.w;
  const y = SOFA.back;
  const h = SOFA.seat - y + 4;
  // Schatten auf dem Boden
  p.ellipse(cx, SOFA.bottom + 2, w / 2 + 6, 6, 'rgba(40,20,10,0.35)');
  for (let j = 0; j < h; j++) {
    const round = j < 4 ? 4 - j : 0;
    p.hline(x + 6 + round, y + j, w - 12 - round * 2, j < 2 ? c.light : j > h - 5 ? c.dark : c.base);
  }
  // Steppung (Knöpfe) und Nähte
  for (let i = x + 16; i < x + w - 14; i += 14) {
    for (const jy of [y + 8, y + 18]) {
      p.px(i, jy, c.deep);
      p.px(i + 1, jy + 1, c.light);
    }
    p.vline(i + 7, y + 4, h - 8, c.dark);
  }
}

/**
 * Vorderteil eines Sofas (über den sitzenden Avataren): Sitzpolster, Front, Armlehnen, Holzfüße.
 * Ursprung oben links, Größe w × (bottom − back + 4); die Szene setzt es bei (Mitte − w/2, SOFA.back + 18).
 */
export function sofaFront(t: 'A' | 'B'): Pix {
  const c = SOFA_COLORS[t];
  const w = SOFA.w + 6;
  const top = SOFA.back + 18;
  const h = SOFA.bottom - top + 5;
  const p = new Pix(w, h);
  const seat = SOFA.seat - top;
  // Sitzpolster (drei Kissen)
  const cw = Math.floor((w - 28) / 3);
  for (let k = 0; k < 3; k++) {
    const x = 14 + k * cw;
    p.rect(x, seat, cw - 1, 10, c.base);
    p.hline(x, seat, cw - 1, c.light);
    p.hline(x + 1, seat + 1, cw - 3, c.light);
    p.hline(x, seat + 9, cw - 1, c.dark);
    p.vline(x + cw - 2, seat, 10, c.dark);
  }
  // Front
  p.rect(10, seat + 10, w - 20, h - seat - 15, c.dark);
  p.hline(10, seat + 10, w - 20, c.base);
  p.hline(10, h - 6, w - 20, c.deep);
  // Armlehnen
  for (const x of [0, w - 14]) {
    p.rect(x, 0, 14, h - 5, c.base);
    p.rect(x, 0, 14, 4, c.light);
    p.hline(x + 1, 4, 12, c.dark);
    p.vline(x + (x ? 0 : 13), 4, h - 9, c.dark);
    p.rect(x, h - 8, 14, 3, c.deep);
  }
  // Füße
  for (const x of [4, w - 8]) p.rect(x, h - 5, 4, 5, '#4a2c16');
  p.outline(OUT);
  return p;
}

/** Handy an der Stirn (quer, Display nach außen): Team-farbiges Display mit „?“ – 18 × 11 */
export function foreheadPhone(screen: string): Pix {
  const p = new Pix(18, 11);
  p.rect(0, 0, 18, 11, '#23232e');
  p.rect(2, 1, 14, 9, screen);
  p.hline(2, 1, 14, shade(screen, 1.3));
  // „?“ in Pixeln
  p.map(7, 2, ['.###.', '#...#', '...#.', '..#..', '.....', '..#..'], { '#': '#1c1208' });
  p.px(1, 5, '#55556a');
  p.outline(OUT);
  return p;
}

/** Sanduhr-Rahmen (Glas wird in der Szene mit Sand gefüllt) – 16 × 24 */
export function hourglassFrame(): Pix {
  const p = new Pix(16, 24);
  p.rect(0, 0, 16, 3, '#8d5629');
  p.rect(0, 21, 16, 3, '#8d5629');
  p.hline(0, 0, 16, '#b8783f');
  p.hline(0, 21, 16, '#b8783f');
  p.vline(1, 3, 18, '#6b4423');
  p.vline(14, 3, 18, '#6b4423');
  p.outline(OUT);
  return p;
}

// ------------------------------------------------------------------ Licht

function light(p: Pix) {
  const img = p.g.getImageData(0, 0, W, H);
  const d = img.data;
  const step = 0.05;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Lampenlicht links oben, Raum-Mitte hell, Ecken dunkler
      const dl = Math.hypot((x - LAMP.x) / 150, (y - LAMP.y - 40) / 120);
      const dc = Math.hypot((x - 240) / 300, (y - 170) / 190);
      let f = 1.08 - 0.45 * Math.min(1, dc) + 0.22 * Math.max(0, 1 - dl);
      if (y < 8) f -= 0.08;
      f = Math.max(0.55, Math.min(1.25, f));
      const q = f / step;
      const fl = Math.floor(q);
      const fq = (q - fl > bayer(x, y) ? fl + 1 : fl) * step;
      const i = (y * W + x) * 4;
      if (d[i + 3] === 0) continue;
      const warm = Math.max(0, 1 - dl);
      d[i] = Math.min(255, d[i] * fq * (1 + 0.06 * warm));
      d[i + 1] = Math.min(255, d[i + 1] * fq);
      d[i + 2] = Math.min(255, d[i + 2] * fq * (1 - 0.12 * warm));
    }
  }
  p.g.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ Symbole für Tafel und Anzeige (statt Schrift-Glyphen)

/** Haken (erraten) – 9 × 8 */
export function iconCheck(): Pix {
  const p = new Pix(10, 9);
  p.map(1, 1, ['......gg', '.....gg.', 'gg..gg..', '.gggg...', '..gg....'], { g: '#2f9a3c' });
  p.outline(OUT);
  return p;
}

/** Bogenpfeil (weiter) – 10 × 9 */
export function iconSkip(): Pix {
  const p = new Pix(11, 9);
  p.map(1, 1, ['..ooo....', '.o...o...', 'o.....o..', 'o....ooo.', '......o..'], { o: '#d6702a' });
  p.outline(OUT);
  return p;
}

/** Wecker/Uhr (Zeit um) – 9 × 9 */
export function iconClock(): Pix {
  const p = new Pix(9, 9);
  p.disc(4.5, 4.5, 3.6, '#f4efe2');
  p.vline(4, 2, 3, '#5a4a3a');
  p.hline(4, 4, 2, '#5a4a3a');
  p.outline('#7a6a5a');
  return p;
}
