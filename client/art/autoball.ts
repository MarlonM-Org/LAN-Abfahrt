import { AFB, AFB_CX, AFB_CY, afbWalls, type Seg } from '../../shared/autoball';
import { TEAM_INFO } from '../../shared/flunky';
import type { Team } from '../../shared/types';
import { Pix, rng, shade } from './pix';

/**
 * Auto-Fußball: Neon-Arena bei Nacht. Kunstrasen mit Leuchtlinien, Glasbande mit Lichtleiste (links Gelb,
 * rechts Blau), Tore als leuchtende Rahmen in Teamfarbe, Flutlicht in den Ecken, Tribünen im Dunkeln mit
 * Handylichtern, Trainerbänke und Fotografen hinter den Toren. Geometrie kommt unverändert aus `afbWalls`.
 */

/** Nacht-Palette der Arena */
export const NEON = {
  outline: '#05070d',
  void: '#080a14',
  stand: '#10152a',
  standDark: '#0b0f1e',
  seat: '#18203a',
  seatTop: '#232d4e',
  apron: '#121829',
  apronLine: '#171e33',
  steel: '#2b3552',
  steelLight: '#4a5a86',
  steelDark: '#1a2136',
  turfA: '#1d5a33',
  turfB: '#21663a',
  line: '#eafcff',
  lineGlow: 'rgba(110,220,255,0.22)',
  glass: 'rgba(160,215,255,0.16)',
  glassEdge: 'rgba(205,240,255,0.55)',
  bulb: '#fff6d0',
  cyan: '#7fe3ff',
};

/** Flutlicht-Masten (Mitte der Lampenbank) – die Szene setzt dort den Blendschein drauf */
export const AFB_LAMPS: [number, number][] = [
  [12, 7],
  [468, 7],
  [12, 263],
  [468, 263],
];

/** Tribünen (x, y, w, h) – dort sitzt das Publikum; die Szene streut darin animierte Handylichter */
export const AFB_STANDS: [number, number, number, number][] = [
  [0, 0, 480, 34],
  [0, 250, 480, 20],
  [0, 34, 13, 216],
  [467, 34, 13, 216],
];

/** Fotografen hinter den Toren (Kamerablitze beim Tor) */
export const AFB_PHOTOGS: [number, number][] = [
  [22, 200],
  [34, 214],
  [24, 228],
  [458, 200],
  [446, 214],
  [456, 228],
];

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function inside(pts: [number, number][], x: number, y: number) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Dicke Linie aus Quadraten entlang a→b */
function line(p: Pix, ax: number, ay: number, bx: number, by: number, c: string, w = 1) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.rect(Math.round(ax + (bx - ax) * t - (w - 1) / 2), Math.round(ay + (by - ay) * t - (w - 1) / 2), w, w, c);
  }
}

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** Außen-Normale einer Bandenstrecke (Polygon im Uhrzeigersinn → links von a→b liegt außen) */
const outward = (s: Seg) => {
  const l = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1;
  return { nx: (s.by - s.ay) / l, ny: -(s.bx - s.ax) / l };
};
/** Gehört die Strecke zum Torkasten (statt zur Glasbande)? */
const isGoalSeg = (s: Seg) => Math.max(s.ax, s.bx) > AFB.X1 || Math.min(s.ax, s.bx) < AFB.X0;
/** Lichtleiste: links von der Mittellinie Gelb, rechts Blau */
const ledColor = (x: number) => (x < AFB_CX ? TEAM_INFO.A.color : TEAM_INFO.B.color);

/** Strecke entlang einer Bande, um `off` nach außen versetzt, Farbe je nach x */
function along(p: Pix, s: Seg, off: number, col: (x: number) => string, step = 1) {
  const { nx, ny } = outward(s);
  const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.by - s.ay)));
  for (let i = 0; i <= n; i += step) {
    const t = i / n;
    const x = s.ax + (s.bx - s.ax) * t + nx * off;
    const y = s.ay + (s.by - s.ay) * t + ny * off;
    // kleiner Zuschlag gegen Rundungsfehler (sonst fehlen einzelne Spalten)
    p.px(x + 1e-4, y + 1e-4, col(x));
  }
}

// ---------------------------------------------------------------- Publikum

const SKIN = ['#5a4438', '#7a5a46', '#3e2e28', '#8a6a52', '#6b4a3a'];
const OTHER = ['#4a3b5c', '#3a4a5a', '#5a3a3a', '#2f3a4a', '#4a4a3a'];

/** Ein Fan von oben: Schultern im Trikot, Kopf, ab und zu ein Handylicht */
function fan(p: Pix, x: number, y: number, shirt: string, f: number, r: () => number, phone: boolean) {
  p.rect(x, y + 2, 4, 2, shade(shirt, f));
  p.hline(x, y + 3, 4, shade(shirt, f * 0.7));
  const skin = SKIN[Math.floor(r() * SKIN.length)];
  p.rect(x + 1, y, 2, 2, shade(skin, f * 1.05));
  p.px(x + 1, y, shade(r() < 0.5 ? '#2a2026' : skin, f * 1.3));
  if (phone) {
    const hx = x + (r() < 0.5 ? 0 : 3);
    const hy = y - 1;
    p.px(hx - 1, hy, 'rgba(255,248,215,0.22)').px(hx + 1, hy, 'rgba(255,248,215,0.22)');
    p.px(hx, hy - 1, 'rgba(255,248,215,0.22)').px(hx, hy + 1, 'rgba(255,248,215,0.22)');
    p.px(hx, hy, '#fffbe6');
  }
}

const shirtFor = (x: number, r: () => number) => {
  const v = r();
  if (v < 0.22) return OTHER[Math.floor(r() * OTHER.length)];
  // Fanblöcke: links mehr Gelb, rechts mehr Blau (in der Mitte gemischt)
  const towardA = x < AFB_CX ? 0.82 - (x / AFB_CX) * 0.3 : 0.18 + ((480 - x) / AFB_CX) * 0.3;
  return r() < towardA ? TEAM_INFO.A.color : TEAM_INFO.B.color;
};

/** Tribünenreihen quer (oben/unten): `dir` −1 = Reihen steigen nach oben an, +1 nach unten */
function standRows(p: Pix, x0: number, x1: number, edge: number, rows: number, dir: -1 | 1, r: () => number) {
  for (let k = 0; k < rows; k++) {
    const y = dir < 0 ? edge - (k + 1) * 6 : edge + k * 6;
    const f = 0.52 - k * 0.06;
    p.rect(x0, y, x1 - x0, 6, shade(NEON.seat, 1 - k * 0.08));
    p.hline(x0, dir < 0 ? y + 5 : y, x1 - x0, NEON.standDark);
    p.hline(x0, dir < 0 ? y + 4 : y + 1, x1 - x0, shade(NEON.seatTop, 1 - k * 0.08));
    for (let x = x0 + Math.floor(r() * 3); x < x1 - 4; x += 5 + Math.floor(r() * 2)) {
      if (r() < 0.22) continue;
      fan(p, x, y + 1, shirtFor(x, r), f, r, r() < 0.11);
    }
  }
}

/** Tribünenreihen längs (links/rechts neben den Toren) */
function standCols(p: Pix, y0: number, y1: number, edge: number, cols: number, dir: -1 | 1, r: () => number) {
  for (let k = 0; k < cols; k++) {
    const x = dir < 0 ? edge - (k + 1) * 6 : edge + k * 6;
    const f = 0.5 - k * 0.08;
    p.rect(x, y0, 6, y1 - y0, shade(NEON.seat, 1 - k * 0.1));
    p.vline(dir < 0 ? x : x + 5, y0, y1 - y0, NEON.standDark);
    for (let y = y0 + Math.floor(r() * 3); y < y1 - 4; y += 6 + Math.floor(r() * 2)) {
      if (r() < 0.22) continue;
      fan(p, x + 1, y, shirtFor(dir < 0 ? 0 : 480, r), f, r, r() < 0.11);
    }
  }
}

// ---------------------------------------------------------------- Deko

/** Flutlicht-Lampenbank von oben (20 × 11): Stahlrahmen, 3 × 6 Strahler */
function floodlight(): Pix {
  const p = new Pix(22, 13);
  p.rect(1, 1, 20, 11, NEON.steel);
  p.hline(1, 1, 20, NEON.steelLight).hline(1, 11, 20, NEON.steelDark);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 6; i++) {
      const x = 2 + i * 3;
      const y = 2 + j * 3;
      p.rect(x, y, 2, 2, NEON.bulb).px(x, y, '#ffffff');
    }
  }
  p.outline(NEON.outline);
  return p;
}

/** Trainerbank mit Glasdach in Teamfarbe (von oben, 22 × 32) */
function dugout(team: Team, flip: boolean): Pix {
  const col = TEAM_INFO[team].color;
  const r = rng(team === 'A' ? 91 : 92);
  const p = new Pix(22, 32);
  p.rect(0, 0, 22, 32, NEON.steelDark);
  p.rect(1, 1, 20, 30, '#0e1324');
  // Sitze in zwei Spalten, mit Ersatzspielern (Kopf + Schultern)
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 2; i++) {
      const x = 3 + i * 9;
      const y = 3 + j * 6;
      p.rect(x, y, 7, 4, shade(col, 0.42));
      p.hline(x, y, 7, shade(col, 0.6));
      if (r() < 0.75) {
        p.rect(x + 1, y + 1, 5, 2, shade(col, 0.75));
        p.rect(x + 2, y, 3, 2, shade(SKIN[Math.floor(r() * SKIN.length)], 0.7));
      }
    }
  }
  // Glasdach: hell gerandet, leicht bläulich, schräge Spiegelungen
  p.rect(1, 1, 20, 30, 'rgba(170,215,255,0.14)');
  for (let k = 0; k < 3; k++) line(p, 3 + k * 7, 29, 14 + k * 7, 3, 'rgba(230,248,255,0.18)');
  const edgeX = flip ? 0 : 21;
  p.vline(edgeX, 0, 32, col).vline(flip ? 1 : 20, 1, 30, shade(col, 0.6));
  p.hline(0, 0, 22, NEON.steelLight);
  p.outline(NEON.outline);
  return p;
}

/** Fotograf von oben (8 × 7), Objektiv zeigt zum Feld */
function photographer(dir: 1 | -1, shirt: string): Pix {
  const p = new Pix(9, 7);
  p.rect(1, 2, 5, 4, shirt);
  p.rect(2, 1, 3, 3, '#5a4438').hline(2, 1, 3, '#2a2026');
  const cx = dir > 0 ? 5 : 0;
  p.rect(cx, 2, 3, 2, '#22252e').px(dir > 0 ? cx + 2 : cx, 2, '#8fa3c4');
  const q = dir > 0 ? p : flipPix(p);
  q.outline(NEON.outline);
  return q;
}

function flipPix(src: Pix): Pix {
  const p = new Pix(src.w, src.h);
  p.draw(src, 0, 0, true);
  return p;
}

/** TV-Kamera auf Stativ (von oben, 11 × 9) */
function tvCamera(dir: 1 | -1): Pix {
  const p = new Pix(12, 10);
  // Stativbeine
  line(p, 5, 5, 1, 9, NEON.steelLight);
  line(p, 5, 5, 9, 9, NEON.steelLight);
  line(p, 5, 5, 5, 1, NEON.steelLight);
  p.rect(2, 3, 7, 4, '#2a2d38').hline(2, 3, 7, '#454a5c');
  p.rect(9, 4, 2, 2, '#14161d').px(10, 4, '#7fb6e8');
  p.px(3, 4, '#e04a3f');
  const q = dir > 0 ? p : flipPix(p);
  q.outline(NEON.outline);
  return q;
}

// ---------------------------------------------------------------- Hintergrund

/**
 * Hintergrund (480 × 270): dunkles Stadion, Tribünen mit Publikum, Flutlicht in den Ecken, Kunstrasen mit
 * Leuchtlinien, Glasbande mit (gedimmter) Lichtleiste und leuchtende Torrahmen – links Team Gelb, rechts Team Blau.
 * Die helle, pulsierende Lichtleiste legt die Szene als eigenes Bild (`autoballLed`) darüber.
 */
export function paintAutoballPitch(p: Pix, goalHalf: number) {
  const W = p.w;
  const H = p.h;
  const r = rng(707);
  const { pts, segs } = afbWalls(goalHalf);
  const { X0, X1, Y0, Y1, GOAL_DEPTH: D } = AFB;
  const g0 = AFB_CY - goalHalf;
  const g1 = AFB_CY + goalHalf;

  // Grund: dunkler Innenraum, Umlauf (Beton) rund ums Feld
  p.rect(0, 0, W, H, NEON.void);
  p.rect(13, 34, W - 26, 216, NEON.apron);
  for (let x = 13; x < W - 13; x += 12) p.vline(x, 34, 216, NEON.apronLine);
  for (let y = 40; y < 250; y += 12) p.hline(13, y, W - 26, NEON.apronLine);

  // Tribünen: oben 5 Reihen, unten 3, links/rechts je 2 Spalten
  standRows(p, 0, W, 34, 6, -1, r);
  standRows(p, 0, W, 250, 4, 1, r);
  standCols(p, 34, 250, 13, 2, -1, r);
  standCols(p, 34, 250, W - 13, 2, 1, r);
  // Kante Tribüne → Umlauf
  p.hline(13, 33, W - 26, NEON.steelDark).hline(13, 250, W - 26, NEON.steelDark);
  p.vline(12, 34, 216, NEON.steelDark).vline(W - 13, 34, 216, NEON.steelDark);

  // Spielfeld: Kunstrasen in Bahnen, Flutlicht aus den Ecken (geordnetes Dithering in 5 Stufen)
  const light = (x: number, y: number) => {
    let s = 0;
    for (const [lx, ly] of AFB_LAMPS) s += Math.exp(-((x - lx) ** 2 + (y - ly) ** 2) / (2 * 115 * 115));
    return s;
  };
  for (let y = Y0 - 1; y <= Y1 + 1; y++) {
    for (let x = X0 - D - 1; x <= X1 + D + 1; x++) {
      if (!inside(pts, x + 0.5, y + 0.5)) continue;
      const band = Math.floor((x - X0) / 38) % 2 === 0;
      // Lichtkegel um die Ecken heller (3 Stufen, Übergänge geordnet gedithert), Mitte gleichmäßig
      const lv = Math.max(0, Math.min(1, (light(x, y) - 0.3) / 0.55)) * 3 + BAYER[y & 3][x & 3] / 16;
      const f = 0.9 + Math.min(3, Math.floor(lv)) * 0.05;
      p.px(x, y, shade(band ? NEON.turfB : NEON.turfA, f));
    }
  }
  p.clip(X0, Y0, X1 - X0, Y1 - Y0, () => {
    // Fasern und Gummigranulat
    for (let i = 0; i < 1400; i++) {
      const v = r();
      p.px(X0 + r() * (X1 - X0), Y0 + r() * (Y1 - Y0), v < 0.45 ? 'rgba(140,220,140,0.16)' : v < 0.85 ? 'rgba(0,20,10,0.28)' : 'rgba(10,10,14,0.5)');
    }
  });

  // Tore: dunkler Kasten mit Netz in Teamfarbe
  for (const [side, team] of [[-1, 'A'], [1, 'B']] as const) {
    const col = TEAM_INFO[team].color;
    const lx = side < 0 ? X0 - D : X1;
    p.rect(lx, g0, D, g1 - g0, '#0a0e1b');
    for (let x = lx + 1; x < lx + D; x += 3) {
      const back = side < 0 ? 1 - (x - lx) / D : (x - lx) / D;
      p.vline(x, g0, g1 - g0, rgba(col, 0.16 + back * 0.22));
    }
    for (let y = g0 + 2; y < g1; y += 3) p.hline(lx, y, D, rgba(col, 0.22));
  }

  // Leuchtlinien: erst der Schein, dann der helle Kern
  const marks: [number, number, number, number][] = [[AFB_CX, Y0 + 1, AFB_CX, Y1 - 1]];
  const boxH = goalHalf + 20;
  for (const side of [-1, 1]) {
    const gx = side < 0 ? X0 : X1;
    const bx = gx - side * 36;
    marks.push([gx, AFB_CY - boxH, bx, AFB_CY - boxH], [bx, AFB_CY - boxH, bx, AFB_CY + boxH], [bx, AFB_CY + boxH, gx, AFB_CY + boxH], [gx, g0, gx, g1]);
  }
  for (const [ax, ay, bx, by] of marks) line(p, ax, ay, bx, by, NEON.lineGlow, 3);
  for (let a = 0; a < Math.PI * 2; a += 0.012) {
    p.px(Math.round(AFB_CX + Math.cos(a) * 27), Math.round(AFB_CY + Math.sin(a) * 27), 'rgba(110,220,255,0.06)');
    p.px(Math.round(AFB_CX + Math.cos(a) * 29), Math.round(AFB_CY + Math.sin(a) * 29), 'rgba(110,220,255,0.06)');
  }
  p.disc(AFB_CX, AFB_CY, 4, NEON.lineGlow);
  for (const [ax, ay, bx, by] of marks) line(p, ax, ay, bx, by, NEON.line);
  for (let a = 0; a < Math.PI * 2; a += 0.02) p.px(Math.round(AFB_CX + Math.cos(a) * 28), Math.round(AFB_CY + Math.sin(a) * 28), NEON.line);
  p.disc(AFB_CX, AFB_CY, 2, NEON.line);
  for (const side of [-1, 1]) p.disc((side < 0 ? X0 : X1) - side * 26, AFB_CY, 1.2, NEON.line);

  // Glasbande: Lichtleiste am Fuß (gedimmt, der helle Teil pulsiert als eigenes Bild), Glas, Stahlholm
  for (const s of segs) {
    if (isGoalSeg(s)) continue;
    along(p, s, -0.5, (x) => rgba(ledColor(x), 0.2));
    along(p, s, -1.5, (x) => rgba(ledColor(x), 0.1));
    along(p, s, 0.5, (x) => shade(ledColor(x), 0.7));
    for (const off of [1.5, 2.5, 3.5]) along(p, s, off, () => NEON.glass);
    along(p, s, 4.5, () => NEON.glassEdge);
    along(p, s, 5.5, () => NEON.steel);
    along(p, s, 6.5, () => NEON.outline);
  }
  // Spiegelungen auf dem Glas: kurze helle Striche
  for (const s of segs) {
    if (isGoalSeg(s)) continue;
    const { nx, ny } = outward(s);
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
    for (let d = 14; d < len - 6; d += 46) {
      const t = d / len;
      const x = s.ax + (s.bx - s.ax) * t;
      const y = s.ay + (s.by - s.ay) * t;
      const tx = (s.bx - s.ax) / len;
      const ty = (s.by - s.ay) / len;
      // schräger Doppelstrich quer über das Glas (Lichtreflex)
      for (const [k0, a] of [[0, 0.5], [3, 0.3]] as const) {
        for (let o = 0; o < 3; o++) p.px(x + tx * (k0 + o) + nx * (1.5 + o) + 1e-4, y + ty * (k0 + o) + ny * (1.5 + o) + 1e-4, `rgba(235,250,255,${a})`);
      }
    }
  }

  // Torrahmen als Leuchtröhren in Teamfarbe (Schein, Röhre, heller Kern) + Pfosten
  for (const s of segs) {
    if (!isGoalSeg(s)) continue;
    const col = TEAM_INFO[s.ax < AFB_CX ? 'A' : 'B'].color;
    along(p, s, 3.5, () => rgba(col, 0.14));
    along(p, s, -1.5, () => rgba(col, 0.18));
    along(p, s, 2.5, () => rgba(col, 0.35));
    along(p, s, 1.5, () => col);
    along(p, s, 0.5, () => shade(col, 1.55));
  }
  for (const side of [-1, 1]) {
    const col = TEAM_INFO[side < 0 ? 'A' : 'B'].color;
    const px = side < 0 ? X0 - 2 : X1 - 1;
    for (const py of [g0 - 3, g1 - 1]) {
      p.rect(px - 1, py - 1, 5, 6, rgba(col, 0.25));
      p.rect(px, py, 3, 4, shade(col, 1.6)).px(px + 1, py + 1, '#ffffff').px(px + 1, py + 2, '#ffffff');
    }
  }

  // Deko: Trainerbänke über den Toren, Fotografen + TV-Kamera darunter
  p.draw(dugout('A', false), 19, 52);
  p.draw(dugout('B', true), W - 19 - 22, 52);
  const pr = rng(4711);
  for (const [x, y] of AFB_PHOTOGS) {
    const dir = x < AFB_CX ? 1 : -1;
    p.draw(photographer(dir, OTHER[Math.floor(pr() * OTHER.length)]), x - 4, y - 3);
  }
  p.draw(tvCamera(1), 30, 186);
  p.draw(tvCamera(-1), W - 30 - 12, 186);

  // Flutlicht-Masten in den Ecken: schwacher Lichtkegel in die Tribüne, dann die Lampenbank
  for (const [lx, ly] of AFB_LAMPS) {
    for (let rr = 26; rr > 8; rr -= 6) p.disc(lx, ly, rr, 'rgba(255,246,210,0.035)');
    p.draw(floodlight(), lx - 11, ly - 6);
  }
}

/**
 * Leuchtende Lichtleiste der Glasbande (480 × 270, sonst transparent) – die Szene legt sie additiv über den
 * Hintergrund und lässt sie pulsieren. `color` färbt alles einheitlich (Torjubel), sonst Gelb/Blau je Hälfte.
 */
export function autoballLed(goalHalf: number, color?: string): Pix {
  const p = new Pix(480, 270);
  const col = (x: number) => color ?? ledColor(x);
  for (const s of afbWalls(goalHalf).segs) {
    if (isGoalSeg(s)) continue;
    along(p, s, -2.5, (x) => rgba(col(x), 0.1));
    along(p, s, -1.5, (x) => rgba(col(x), 0.18));
    along(p, s, -0.5, (x) => rgba(col(x), 0.34));
    along(p, s, 1.5, (x) => rgba(col(x), 0.35));
    along(p, s, 0.5, (x) => shade(col(x), 1.25));
  }
  return p;
}

/** Leuchtender Torrahmen einer Seite (480 × 270, sonst transparent) – blitzt beim Tor auf */
export function autoballGoalGlow(goalHalf: number, team: Team): Pix {
  const p = new Pix(480, 270);
  const col = TEAM_INFO[team].color;
  for (const s of afbWalls(goalHalf).segs) {
    if (!isGoalSeg(s) || (s.ax < AFB_CX) !== (team === 'A')) continue;
    for (const off of [4.5, 3.5, -1.5, -2.5]) along(p, s, off, () => rgba(col, 0.28));
    along(p, s, 2.5, () => rgba(col, 0.6));
    along(p, s, 1.5, () => shade(col, 1.4));
    along(p, s, 0.5, () => '#ffffff');
  }
  return p;
}

/** Weicher Lichtschein (Flutlicht, Kamerablitz, Handylicht) – rund, in Stufen statt Verlauf */
export function glare(r: number, color = '#fff6d8'): Pix {
  const s = r * 2 + 1;
  const p = new Pix(s, s);
  const steps = [0.1, 0.18, 0.3, 0.55, 1];
  for (let i = 0; i < steps.length; i++) {
    const rr = r * (1 - i / steps.length);
    p.disc(r + 0.5, r + 0.5, Math.max(0.6, rr), i === steps.length - 1 ? '#ffffff' : rgba(color, steps[i]));
  }
  return p;
}

/** Anzeigetafel über der Tribüne (160 × 38): Stahlrahmen, LED-Punktraster, Teamfarben an den Seiten */
export function scoreboard(): Pix {
  const w = 160;
  const h = 38;
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, NEON.outline);
  p.rect(1, 1, w - 2, h - 2, NEON.steel);
  p.hline(1, 1, w - 2, NEON.steelLight).hline(1, h - 2, w - 2, NEON.steelDark);
  p.rect(3, 3, w - 6, h - 6, '#060914');
  for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x += 2) p.px(x, y, '#0f1730');
  // Teamfarben links/rechts, dazu Lauflicht-Punkte oben und unten
  p.rect(3, 3, 2, h - 6, TEAM_INFO.A.color).rect(w - 5, 3, 2, h - 6, TEAM_INFO.B.color);
  for (let x = 8; x < w - 8; x += 6) p.px(x, 2, x < w / 2 ? shade(TEAM_INFO.A.color, 0.8) : shade(TEAM_INFO.B.color, 0.8));
  // Trennlinie zwischen Stand und Uhr
  p.hline(40, 23, w - 80, '#1b2647');
  return p;
}

/** Dunkle Glastafel mit Neonrand für Banner/Intro (ersetzt die Holztafel in der Arena) */
export function arenaPanel(w: number, h: number): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, NEON.outline);
  p.rect(1, 1, w - 2, h - 2, NEON.steel);
  p.hline(1, 1, w - 2, NEON.steelLight);
  p.rect(2, 2, w - 4, h - 4, 'rgba(6,9,20,0.94)');
  // Neonrand innen + Schein
  p.rect(3, 3, w - 6, 1, NEON.cyan).rect(3, h - 4, w - 6, 1, NEON.cyan).rect(3, 3, 1, h - 6, NEON.cyan).rect(w - 4, 3, 1, h - 6, NEON.cyan);
  p.rect(4, 4, w - 8, 1, 'rgba(127,227,255,0.22)').rect(4, h - 5, w - 8, 1, 'rgba(127,227,255,0.22)');
  p.rect(4, 4, 1, h - 8, 'rgba(127,227,255,0.22)').rect(w - 5, 4, 1, h - 8, 'rgba(127,227,255,0.22)');
  // Ecken in Teamfarben (oben links Gelb, unten rechts Blau)
  p.rect(2, 2, 10, 2, TEAM_INFO.A.color).rect(2, 2, 2, 8, TEAM_INFO.A.color);
  p.rect(w - 12, h - 4, 10, 2, TEAM_INFO.B.color).rect(w - 4, h - 10, 2, 8, TEAM_INFO.B.color);
  return p;
}

/** Lederball (Ø 20 + Kontur = 23 × 23): weiß mit dunklen Fünfecken und Nähten – dreht sich */
export function leatherBall(): Pix {
  const p = new Pix(23, 23);
  const c = 11.5;
  const pent = (ux: number, uy: number, r: number) => {
    // Regelmäßiges Fünfeck (Spitze oben) als Abstandsprüfung über die Kanten-Normalen
    for (let k = 0; k < 5; k++) {
      const a = -Math.PI / 2 + Math.PI / 5 + (k * 2 * Math.PI) / 5;
      if (ux * Math.cos(a) + uy * Math.sin(a) > r * Math.cos(Math.PI / 5)) return false;
    }
    return true;
  };
  const verts = [0, 1, 2, 3, 4].map((k) => -Math.PI / 2 + (k * 2 * Math.PI) / 5);
  for (let y = 0; y < 23; y++) {
    for (let x = 0; x < 23; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      if (d > 10) continue;
      let col = '#eef1f6';
      if (pent(dx, dy, 3.3)) col = '#1a2032';
      else {
        // äußere Flicken an den Ecken des mittleren Fünfecks, zum Rand hin gestaucht
        for (const a of verts) {
          const u = dx * Math.cos(a) + dy * Math.sin(a) - 9.4;
          const v = -dx * Math.sin(a) + dy * Math.cos(a);
          if ((u / 2) ** 2 + (v / 3) ** 2 <= 1) col = '#1a2032';
        }
      }
      p.px(x, y, col);
    }
  }
  // Nähte: von den Ecken des mittleren Fünfecks nach außen und dazwischen
  for (const a of verts) {
    line(p, c - 0.5 + Math.cos(a) * 4, c - 0.5 + Math.sin(a) * 4, c - 0.5 + Math.cos(a) * 7, c - 0.5 + Math.sin(a) * 7, '#a9b3c4');
    const b = a + Math.PI / 5;
    line(p, c - 0.5 + Math.cos(b) * 5.2, c - 0.5 + Math.sin(b) * 5.2, c - 0.5 + Math.cos(b) * 9.6, c - 0.5 + Math.sin(b) * 9.6, '#a9b3c4');
  }
  p.outline(NEON.outline);
  return p;
}

/** Licht über dem (sich drehenden) Ball – dreht sich nicht mit: Schatten unten rechts, Chrom-Glanz, Neon-Spiegelung */
export function ballShine(): Pix {
  const p = new Pix(23, 23);
  for (let y = 0; y < 23; y++) {
    for (let x = 0; x < 23; x++) {
      const dx = x + 0.5 - 11.5;
      const dy = y + 0.5 - 11.5;
      const d = Math.hypot(dx, dy);
      if (d > 10) continue;
      if (dx + dy > 6) p.px(x, y, 'rgba(8,12,30,0.3)');
      if (dx + dy > 10) p.px(x, y, 'rgba(8,12,30,0.18)');
      // Kante unten rechts spiegelt die Lichtleiste
      if (d > 8.4 && dx + dy > 8) p.px(x, y, 'rgba(127,227,255,0.55)');
    }
  }
  p.rect(6, 5, 3, 2, 'rgba(255,255,255,0.95)').rect(5, 7, 2, 2, 'rgba(255,255,255,0.8)').px(9, 5, 'rgba(255,255,255,0.5)');
  p.px(15, 4, 'rgba(255,255,255,0.45)').px(16, 5, 'rgba(255,255,255,0.3)');
  return p;
}
