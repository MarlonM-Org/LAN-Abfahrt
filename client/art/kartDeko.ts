import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * Kart-Rennen: Deko der Strecken „Neon-City“ (Nacht, nasse Straßen, Leuchtreklame) und „Bergpass“
 * (Tannen, Felsen, Almhütte, Kühe, Kapelle). Alle Sprites stehen mit dem Fußpunkt unten mittig –
 * auf dem TV werden sie in die Draufsicht gemalt, in der Fahrersicht stehen sie als Billboards.
 */

// ------------------------------------------------------------------ Farben

export const NEON = { pink: '#ff4fb0', cyan: '#4ff0ff', violet: '#b77cff', yellow: '#ffe066', green: '#6dff9a', orange: '#ff9a3c' };

export const CITY = {
  /** Kontur bei Nacht: fast schwarzes Violett statt Braun */
  outline: '#140d20',
  ground: '#28233c',
  groundDark: '#242037',
  groundLight: '#2d2843',
  walk: '#4a4561',
  walkLight: '#56506f',
  walkDark: '#3c3852',
  curb: '#8f8aab',
  road: '#3b3852',
  roadDark: '#33304a',
  roadLight: '#47445f',
  puddle: '#1c182e',
  lamp: '#ffe2a0',
  rail: '#7f7b99',
};

export const ALP = {
  meadow: '#4d8a3b',
  meadowDark: '#3f7532',
  meadowLight: '#62a04a',
  tuft: '#2f5f2a',
  snow: '#f0f5f8',
  snowShade: '#c9d7e2',
  gravel: '#8d8983',
  gravelLight: '#aaa69e',
  gravelDark: '#716d67',
  road: '#5b5b64',
  roadDark: '#4f4f58',
  roadLight: '#6a6a74',
  rail: '#cfd4d9',
  railDark: '#7c828b',
  fir: '#2e5c3b',
  firDark: '#1f432a',
  firLight: '#41794d',
  rock: '#8e9097',
  rockDark: '#6a6c74',
  rockLight: '#b4b6bc',
  lake: '#2f7c9e',
  lakeDeep: '#225f80',
  lakeLight: '#86c8dc',
};

// ------------------------------------------------------------------ Mini-Schrift (3 × 5, M/N/W breiter)

const FONT: Record<string, string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['##.', '..#', '.#.', '#..', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '-': ['...', '...', '###', '...', '...'],
  '!': ['#', '#', '#', '.', '#'],
};

/** Pixel einer Zeile (Abstand 1, Leerzeichen 2) */
function textPts(text: string): { pts: [number, number][]; w: number } {
  const pts: [number, number][] = [];
  let x = 0;
  for (const ch of text) {
    const g = FONT[ch];
    if (!g) {
      x += 2;
      continue;
    }
    g.forEach((row, j) => [...row].forEach((c, i) => c === '#' && pts.push([x + i, j])));
    x += g[0].length + 1;
  }
  return { pts, w: Math.max(0, x - 1) };
}

/** Leuchtröhren: heller Kern, halbtransparenter Schein drumherum (nur wenn an) */
function tubes(p: Pix, pts: [number, number][], ox: number, oy: number, color: string, on: boolean) {
  if (on) {
    const set = new Set(pts.map(([x, y]) => `${x},${y}`));
    const done = new Set<string>();
    p.g.fillStyle = color + '88';
    for (const [x, y] of pts) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const k = `${x + dx},${y + dy}`;
        if (set.has(k) || done.has(k)) continue;
        done.add(k);
        p.g.fillRect(ox + x + dx, oy + y + dy, 1, 1);
      }
    }
  }
  const core = on ? shade(color, 1.55) : shade(color, 0.42);
  for (const [x, y] of pts) p.px(ox + x, oy + y, core);
}

/** Weicher Lichtschein (Ellipse, nach außen ausblendend) – z. B. Laternenlicht auf dem Boden */
export function glow(p: Pix, cx: number, cy: number, rx: number, ry: number, color: string, alpha: number) {
  const g = p.g;
  g.save();
  g.translate(cx, cy);
  g.scale(1, ry / rx);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  const n = parseInt(color.slice(1), 16);
  const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  grad.addColorStop(0, `rgba(${rgb},${alpha})`);
  grad.addColorStop(0.55, `rgba(${rgb},${alpha * 0.45})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(-rx, -rx, rx * 2, rx * 2);
  g.restore();
}

// ------------------------------------------------------------------ Neon-City

/** Gehwegplatten bei Nacht (32 × 32, kachelbar) – Untergrund innerhalb und außerhalb der Welt */
export function cityTile(seed = 1): Pix {
  const p = new Pix(32, 32);
  const r = rng(seed);
  p.rect(0, 0, 32, 32, CITY.ground);
  for (let y = 0; y < 32; y += 8) {
    for (let x = 0; x < 32; x += 8) {
      const v = r();
      if (v < 0.18) p.rect(x + 1, y + 1, 7, 7, CITY.groundDark);
      else if (v > 0.86) p.rect(x + 1, y + 1, 7, 7, CITY.groundLight);
    }
  }
  for (let i = 0; i < 32; i += 8) p.hline(0, i, 32, '#201c31').vline(i, 0, 32, '#201c31');
  p.speckle(0, 0, 32, 32, '#38334f', 22, r);
  p.speckle(0, 0, 32, 32, '#1e1a2f', 14, r);
  return p;
}

/** Schild mit Leuchtschrift auf einem Mast; `on = false` = Röhren aus (für das Flackern) */
export function neonPole(text: string, color: string, on = true, frame: string = color): Pix {
  const t = textPts(text);
  const bw = t.w + 6;
  const bh = 11;
  const pole = 13;
  const p = new Pix(bw + 4, bh + pole + 3);
  const ox = 2;
  const oy = 2;
  // Mast
  const mx = ox + Math.floor(bw / 2) - 1;
  p.rect(mx, oy + bh, 2, pole, '#4d4964').vline(mx, oy + bh, pole, '#6c6888');
  p.rect(mx - 1, oy + bh + pole - 2, 4, 2, '#4d4964');
  // Tafel
  p.rect(ox, oy, bw, bh, '#1a1429');
  p.outline(CITY.outline);
  const fr: [number, number][] = [];
  for (let i = 1; i < bw - 1; i++) fr.push([i, 0], [i, bh - 1]);
  for (let j = 1; j < bh - 1; j++) fr.push([0, j], [bw - 1, j]);
  tubes(p, fr, ox, oy, frame, on);
  tubes(p, t.pts, ox + 3, oy + 3, color, on);
  return p;
}

/** Senkrechtes Schild für eine Hauswand (Buchstaben untereinander) */
function neonVertical(p: Pix, x: number, y: number, text: string, color: string, on: boolean) {
  const letters = [...text].filter((ch) => FONT[ch]);
  const h = letters.length * 6 + 3;
  p.rect(x, y, 7, h, '#1a1429');
  p.rect(x - 1, y, 1, h, CITY.outline).rect(x + 7, y, 1, h, CITY.outline).hline(x, y - 1, 7, CITY.outline).hline(x, y + h, 7, CITY.outline);
  letters.forEach((ch, i) => {
    const g = FONT[ch];
    const pts: [number, number][] = [];
    g.forEach((row, j) => [...row].forEach((c, k) => c === '#' && pts.push([k, j])));
    tubes(p, pts, x + 2 + Math.floor((3 - g[0].length) / 2), y + 2 + i * 6, color, on);
  });
  return h;
}

export interface TowerOpts {
  /** Leuchtschrift am Haus (senkrecht an der Seite oder oben auf dem Dach) */
  sign?: { text: string; color: string; roof?: boolean };
  /** Schild an/aus (Flacker-Variante) */
  on?: boolean;
}

/** Hochhaus bei Nacht: Fensterraster (zufällig beleuchtet), Laden im Erdgeschoss, Dachkante, Antenne */
export function tower(seed: number, w: number, h: number, o: TowerOpts = {}): Pix {
  const on = o.on ?? true;
  const r = rng(seed * 97 + 13);
  const roofSign = o.sign?.roof ? textPts(o.sign.text) : null;
  const extra = roofSign ? 12 : 9;
  const W = Math.max(w + 4, roofSign ? roofSign.w + 10 : 0);
  const p = new Pix(W, h + extra + 2);
  const x0 = Math.floor((W - w) / 2);
  const y0 = extra;
  const bodies = ['#2e2850', '#352a58', '#28304f', '#3b2d52', '#2a2a46'];
  const body = bodies[seed % bodies.length];
  p.rect(x0, y0, w, h, body);
  // Seiten: links Licht, rechts Schatten (wirkt plastisch)
  p.vline(x0, y0, h, shade(body, 1.25));
  p.rect(x0 + w - 3, y0, 3, h, shade(body, 0.72));
  // Dachkante
  p.rect(x0 - 1, y0, w + 2, 2, shade(body, 1.4)).hline(x0 - 1, y0 + 2, w + 2, shade(body, 0.6));
  // Fenster
  const lit = ['#ffd86a', '#ffd86a', '#ffe9a8', '#9ff3ff', '#ff9ad5'];
  const tall = r() < 0.5;
  const fh = tall ? 3 : 2;
  const rowStep = tall ? 5 : 4;
  for (let y = y0 + 5; y < y0 + h - 12; y += rowStep) {
    // ganze Etage dunkel oder hell – sieht natürlicher aus als reines Rauschen
    const floorLit = r() < 0.3 ? 0.6 : 0.16;
    for (let x = x0 + 3; x < x0 + w - 4; x += 4) {
      const c = r() < floorLit ? lit[Math.floor(r() * lit.length)] : '#1b1731';
      p.rect(x, y, 2, fh, c);
    }
  }
  // Erdgeschoss: Laden mit warmem Schaufenster und Tür
  const gy = y0 + h - 9;
  p.rect(x0 + 1, gy - 1, w - 4, 1, shade(body, 0.6));
  p.rect(x0 + 2, gy + 1, w - 6, 5, '#ffcf7a');
  p.hline(x0 + 2, gy + 1, w - 6, '#fff0c0');
  const door = x0 + Math.floor(w / 2) - 2;
  p.rect(door, gy + 1, 4, 8, '#1a1429');
  p.hline(x0 + 1, gy - 2, w - 4, '#ff4fb0');
  // Dachaufbauten
  if (!roofSign) {
    const v = seed % 3;
    if (v === 0) {
      // Antenne mit roter Lampe
      const ax = x0 + Math.floor(w * 0.66);
      p.vline(ax, y0 - 8, 8, '#6c6888').px(ax, y0 - 9, '#ff4a4a');
    } else if (v === 1) {
      // Wassertank
      const tx = x0 + 4;
      p.rect(tx, y0 - 6, 7, 5, '#5a4a6a').hline(tx, y0 - 6, 7, '#7a6a8a').vline(tx + 1, y0 - 1, 1, '#3a3048').vline(tx + 5, y0 - 1, 1, '#3a3048');
    } else {
      // Lüftung
      p.rect(x0 + w - 10, y0 - 3, 6, 3, '#4d4964');
    }
  }
  p.outline(CITY.outline);
  if (roofSign && o.sign) {
    // Leuchtschrift auf einem Gestell über dem Dach
    const sx = Math.floor((W - roofSign.w) / 2);
    p.vline(sx + 1, y0 - 3, 3, '#4d4964').vline(sx + roofSign.w - 2, y0 - 3, 3, '#4d4964');
    tubes(p, roofSign.pts, sx, y0 - 9, o.sign.color, on);
  } else if (o.sign) {
    const left = seed % 2 === 0;
    neonVertical(p, left ? x0 + 2 : x0 + w - 11, y0 + 6, o.sign.text, o.sign.color, on);
  }
  return p;
}

/** Ampel am Straßenrand (grün oder rot) */
export function trafficLight(state: 'red' | 'green' = 'green'): Pix {
  const p = new Pix(11, 28);
  p.rect(4, 11, 2, 16, '#4d4964').vline(4, 11, 16, '#6c6888');
  p.rect(3, 25, 4, 2, '#4d4964');
  p.rect(2, 0, 6, 13, '#24202f');
  const lamp = (y: number, col: string, lit: boolean) => p.rect(3, y, 4, 3, lit ? col : shade(col, 0.3));
  lamp(1, '#ff4a4a', state === 'red');
  lamp(5, '#ffc23a', false);
  lamp(9, '#5aff8a', state === 'green');
  p.outline(CITY.outline);
  // Schein ums aktive Licht
  const ly = state === 'red' ? 2 : 10;
  const col = state === 'red' ? '#ff4a4a' : '#5aff8a';
  p.px(1, ly, col + '99').px(8, ly, col + '99');
  p.px(4, ly + 1, shade(col, 1.6));
  return p;
}

/** Straßenlaterne mit warmem Licht (Kopf zeigt nach rechts, `flip` nach links) */
export function streetLamp(): Pix {
  const p = new Pix(13, 31);
  p.rect(3, 4, 2, 26, '#4d4964').vline(3, 4, 26, '#6c6888');
  p.rect(2, 28, 4, 2, '#4d4964');
  p.rect(4, 3, 6, 2, '#4d4964');
  p.rect(7, 4, 5, 2, '#3a3650');
  p.outline(CITY.outline);
  p.rect(8, 6, 3, 1, CITY.lamp);
  p.px(7, 7, '#ffe2a066').px(8, 7, '#ffe2a0aa').px(9, 7, '#ffe2a0cc').px(10, 7, '#ffe2a0aa').px(11, 7, '#ffe2a066');
  return p;
}

/** Hydrant (klein, flach am Boden) */
export function hydrant(): Pix {
  const p = new Pix(7, 9);
  p.rect(1, 3, 5, 5, '#d84a5a').rect(2, 1, 3, 2, '#d84a5a').hline(0, 4, 7, '#b83a4a');
  p.px(2, 3, '#ff8a9a').px(2, 5, '#ff8a9a');
  p.outline(CITY.outline);
  return p;
}

/** Imbiss-Kiosk mit Leuchtband */
export function kiosk(color: string, on = true): Pix {
  const p = new Pix(30, 26);
  p.rect(3, 12, 24, 12, '#3a3354').vline(3, 12, 12, '#4f4770').rect(24, 12, 3, 12, '#2c2742');
  // Markise
  for (let x = 1; x < 29; x++) p.rect(x, 8, 1, 4, Math.floor(x / 3) % 2 ? '#e8e4f4' : color);
  p.hline(1, 12, 28, shade(color, 0.6));
  // Theke + Licht
  p.rect(6, 14, 18, 5, '#ffcf7a').hline(6, 14, 18, '#fff0c0');
  p.rect(5, 19, 20, 2, '#5a5076');
  p.outline(CITY.outline);
  const t = textPts('IMBISS');
  tubes(p, t.pts, Math.floor((30 - t.w) / 2), 1, color, on);
  return p;
}

/** Zebrastreifen-Hilfe: Farbe für einen Punkt quer zur Fahrbahn (v) */
export const zebraOn = (v: number) => ((Math.floor(v / 3) % 2) + 2) % 2 === 0;

/**
 * Flackern kaputter Röhren: kurze Aussetzer am Anfang jeder Periode (je Schild eigene Periode).
 * Dieselbe Funktion für TV-Draufsicht und Fahrersicht.
 */
export function neonOff(now: number, seed: number): boolean {
  const period = 2600 + (seed % 5) * 830;
  const t = (now + seed * 1237) % period;
  return t < 70 || (t > 140 && t < 210) || (seed % 2 === 0 && t > 520 && t < 600);
}

// ------------------------------------------------------------------ Bergpass

/** Almwiese (32 × 32, kachelbar) mit ein paar Enzian- und Butterblumen */
export function meadowTile(seed = 1, flowers = true): Pix {
  const p = new Pix(32, 32);
  const r = rng(seed);
  p.rect(0, 0, 32, 32, ALP.meadow);
  for (let i = 0; i < 6; i++) {
    const x = r() * 32;
    const y = r() * 32;
    for (const [dx, dy] of [[0, 0], [32, 0], [0, 32], [32, 32], [-32, 0], [0, -32], [-32, -32], [32, -32], [-32, 32]]) {
      p.ellipse(x + dx, y + dy, 5 + r() * 2, 2.5, i % 2 ? ALP.meadowDark : ALP.meadowLight);
    }
  }
  p.speckle(0, 0, 32, 32, ALP.tuft, 18, r);
  p.speckle(0, 0, 32, 32, '#75b257', 10, r);
  if (flowers) {
    for (let i = 0; i < 3; i++) p.px(Math.floor(r() * 32), Math.floor(r() * 32), ['#4a62d8', '#ffe066', '#fdf7ea'][i]);
  }
  return p;
}

/** Schneefleck (flach) */
export function snowPatch(p: Pix, cx: number, cy: number, w: number, seed: number) {
  const r = rng(seed);
  const blobs: [number, number, number, number][] = [];
  for (let i = 0; i < 4; i++) blobs.push([cx + (r() - 0.5) * w, cy + (r() - 0.5) * w * 0.35, w * (0.22 + r() * 0.2), w * (0.1 + r() * 0.08)]);
  for (const [x, y, rx, ry] of blobs) p.ellipse(x, y + 1, rx, ry, ALP.snowShade);
  for (const [x, y, rx, ry] of blobs) p.ellipse(x, y, rx, ry, ALP.snow);
}

/** Tanne: Stufen aus Dreiecken, links Licht, rechts Schatten; optional Schnee auf den Ästen */
export function fir(seed: number, h: number, snowy = false): Pix {
  const r = rng(seed * 31 + 7);
  const w = Math.max(9, Math.round(h * 0.56)) | 1;
  const p = new Pix(w + 2, h + 2);
  const cx = Math.floor((w + 2) / 2);
  const trunk = Math.max(2, Math.round(h * 0.12));
  const top = 1;
  const foot = h + 1;
  p.rect(cx - 1, foot - trunk, 3, trunk, C.trunk).vline(cx + 1, foot - trunk, trunk, C.trunkDark);
  const tiers = h > 30 ? 5 : h > 18 ? 4 : 3;
  const crownH = foot - trunk - top;
  const tierH = crownH / (tiers * 0.75 + 0.25);
  for (let k = 0; k < tiers; k++) {
    const y0 = top + k * tierH * 0.75;
    const y1 = y0 + tierH;
    const hwMax = ((w - 1) / 2) * (0.45 + 0.55 * ((k + 1) / tiers));
    for (let y = Math.floor(y0); y < Math.min(y1, foot - trunk + 1); y++) {
      const t = (y - y0) / tierH;
      const hw = Math.max(0.5, hwMax * (0.18 + 0.82 * t));
      for (let x = Math.ceil(cx - hw); x <= Math.floor(cx + hw); x++) {
        const rel = (x - cx) / Math.max(1, hw);
        let c = rel < -0.45 ? ALP.firLight : rel > 0.3 ? ALP.firDark : ALP.fir;
        // Unterkante jeder Stufe etwas dunkler
        if (y >= y1 - 1.2 && Math.abs(rel) < 0.85) c = ALP.firDark;
        if (r() < 0.06) c = rel < 0 ? ALP.fir : ALP.firLight;
        p.px(x, y, c);
      }
      // Schnee auf den Astspitzen der Stufe
      if (snowy && t < 0.5 && t > 0.1) {
        p.px(Math.ceil(cx - hw), y, ALP.snow);
        if (r() < 0.6) p.px(Math.floor(cx + hw), y, ALP.snowShade);
      }
    }
  }
  if (snowy) p.px(cx, top, ALP.snow).px(cx, top + 1, ALP.snow);
  p.outline(C.outline);
  return p;
}

/** Felsbrocken, optional mit Schneehaube */
export function boulder(seed: number, w = 14, h = 10, snowy = false): Pix {
  const r = rng(seed * 13 + 5);
  const p = new Pix(w + 2, h + 2);
  const cx = (w + 2) / 2;
  const cy = (h + 2) / 2 + 1;
  p.ellipse(cx, cy, w / 2, h / 2 - 0.5, ALP.rock);
  p.ellipse(cx - w * 0.18 + (r() - 0.5) * 2, cy - h * 0.2, w * 0.3, h * 0.3, ALP.rock);
  p.ellipse(cx + w * 0.2, cy - h * 0.05, w * 0.28, h * 0.32, ALP.rock);
  p.overlayOn(() => {
    p.ellipse(cx - w * 0.22, cy - h * 0.25, w * 0.28, h * 0.22, ALP.rockLight);
    p.ellipse(cx + w * 0.25, cy + h * 0.3, w * 0.35, h * 0.25, ALP.rockDark);
    p.rect(0, Math.round(cy + h / 2 - 1.5), w + 2, 2, ALP.rockDark);
    // Riss
    const rx = Math.round(cx + (r() - 0.5) * w * 0.3);
    p.vline(rx, Math.round(cy - h * 0.1), Math.round(h * 0.35), ALP.rockDark).px(rx + 1, Math.round(cy - h * 0.1) - 1, ALP.rockDark);
    if (snowy) {
      p.ellipse(cx - w * 0.05, cy - h * 0.48, w * 0.42, h * 0.24, ALP.snow);
      p.hline(Math.round(cx - w * 0.3), Math.round(cy - h * 0.3), Math.round(w * 0.5), ALP.snowShade);
    }
  });
  p.outline(C.outline);
  return p;
}

/** Almhütte: Steinsockel, Holzwände, Balkon mit Geranien, verschneites Dach, Kamin (Rauch macht die Szene) */
export function alpHut(): { img: Pix; chimney: { x: number; y: number } } {
  const p = new Pix(46, 38);
  const wood = '#9a6236';
  const woodDark = '#7a4a26';
  // Giebelwand (Holz) + Wände
  for (let y = 7; y < 16; y++) {
    const hw = ((y - 7) / 9) * 16;
    p.hline(23 - hw, y, hw * 2, wood);
  }
  p.rect(6, 16, 34, 12, wood);
  for (let y = 9; y < 28; y += 3) p.hline(6, y, 34, woodDark).hline(23 - Math.min(16, ((y - 7) / 9) * 16), y, Math.min(32, ((y - 7) / 9) * 32), woodDark);
  // Steinsockel
  p.rect(5, 28, 36, 8, '#9d988f');
  for (let y = 29; y < 36; y += 3) for (let x = 6 + ((y / 3) % 2) * 3; x < 40; x += 6) p.rect(x, y, 4, 2, '#b4afa5');
  p.hline(5, 28, 36, '#7a766e');
  // Fenster mit Läden und Blumenkasten
  for (const fx of [9, 31]) {
    p.rect(fx, 17, 6, 6, '#f4efe2').rect(fx + 1, 18, 4, 4, '#ffcf7a').vline(fx + 3, 18, 4, '#f4efe2');
    p.rect(fx - 2, 17, 2, 6, '#3f7533').rect(fx + 6, 17, 2, 6, '#3f7533');
    p.rect(fx - 1, 23, 8, 2, '#7a4a26').px(fx, 22, '#e0403f').px(fx + 2, 22, '#f06a8a').px(fx + 4, 22, '#e0403f').px(fx + 5, 22, '#f06a8a');
  }
  // Tür
  p.rect(20, 20, 7, 16, '#5e3518').vline(23, 20, 16, '#4a2810').px(25, 28, C.gold);
  // Balkon unter dem Giebel
  p.rect(12, 13, 22, 1, woodDark);
  for (let x = 13; x < 34; x += 2) p.vline(x, 11, 2, woodDark);
  p.hline(12, 11, 22, woodDark);
  // Dach: zwei breite Schrägen mit Schnee obenauf
  for (let i = 0; i < 24; i++) {
    const y = 2 + Math.round((i / 23) * 13);
    p.rect(23 - i - 1, y, 2, 4, '#5a4a42').rect(23 + i - 1, y, 2, 4, '#5a4a42');
    p.rect(23 - i - 1, y, 2, 2, ALP.snow).rect(23 + i - 1, y, 2, 2, ALP.snow);
    if (i % 4 === 0) p.px(23 - i - 1, y + 2, ALP.snowShade).px(23 + i, y + 2, ALP.snowShade);
  }
  // Kamin
  p.rect(32, 1, 4, 8, '#8f8a82').hline(32, 1, 4, '#b4afa5').rect(32, 0, 4, 1, ALP.snow);
  p.outline(C.outline);
  return { img: p, chimney: { x: 34, y: 0 } };
}

/** Kapelle: weiße Wände, Turm mit spitzem Kupferdach und Kreuz */
export function chapel(): Pix {
  const p = new Pix(28, 46);
  const wall = '#f1ede4';
  const wallShade = '#d6cfc2';
  const roof = '#6e3b34';
  // Schiff mit Giebeldach
  p.rect(4, 26, 20, 18, wall).rect(19, 26, 5, 18, wallShade);
  for (let i = 0; i < 12; i++) {
    const y = 18 + Math.round((i / 11) * 8);
    p.rect(13 - i, y, 2, 3, roof).rect(13 + i, y, 2, 3, roof);
  }
  p.rect(2, 25, 24, 2, shade(roof, 0.8));
  // Turm
  p.rect(10, 10, 8, 22, wall).rect(15, 10, 3, 22, wallShade);
  p.rect(12, 13, 3, 4, '#3a3036').px(13, 12, '#3a3036');
  // Spitzdach (Kupfergrün)
  for (let y = 2; y < 11; y++) {
    const hw = ((y - 2) / 8) * 5;
    p.hline(14 - hw, y, hw * 2, y < 6 ? '#5f8f7a' : '#4f7a68');
    p.px(14 + hw - 1, y, '#3f6656');
  }
  // Tür + Fensterchen
  p.rect(12, 36, 4, 8, '#5e3518').px(13, 35, '#5e3518').px(14, 35, '#5e3518');
  p.rect(6, 31, 2, 4, '#3a3036').rect(20, 31, 2, 4, '#3a3036');
  p.outline(C.outline);
  // Kreuz (nach der Kontur, bleibt fein)
  p.vline(14, 0, 3, '#e8c25a').hline(13, 1, 3, '#e8c25a');
  return p;
}

/** Kuh von der Seite (Braunvieh oder gefleckt), mit Glocke; schaut nach rechts */
export function cow(seed: number): Pix {
  const r = rng(seed * 7 + 3);
  const spotted = seed % 2 === 1;
  const body = spotted ? '#f4efe6' : '#9a6a42';
  const dark = spotted ? '#7a4a2a' : '#6e4a2e';
  const p = new Pix(19, 13);
  // Beine
  for (const x of [4, 6, 12, 14]) p.rect(x, 9, 1, 3, dark);
  // Rumpf
  p.rect(3, 3, 12, 6, body).rect(4, 2, 10, 1, body);
  p.overlayOn(() => {
    if (spotted) {
      for (let i = 0; i < 3; i++) p.ellipse(5 + r() * 8, 4 + r() * 3, 1.5 + r() * 1.5, 1.2 + r(), dark);
    } else {
      p.hline(3, 8, 12, shade(body, 0.8));
      p.hline(4, 3, 9, shade(body, 1.2));
    }
  });
  // Euter + Schwanz
  p.rect(10, 9, 2, 1, '#e8a8a0');
  p.vline(2, 3, 5, dark).px(1, 8, dark);
  // Kopf
  p.rect(14, 1, 4, 5, body).rect(16, 4, 3, 2, '#e8b8a0');
  p.px(15, 2, '#1f1a1a');
  p.px(13, 1, dark).px(14, 0, '#efe6cc').px(17, 0, '#efe6cc');
  // Glocke
  p.px(14, 6, '#5a3a22').rect(14, 7, 2, 2, C.gold);
  p.outline(C.outline);
  return p;
}

/** Rot-weiße Schneestange (Kurven-Außenseite) */
export function snowPole(): Pix {
  const p = new Pix(2, 15);
  for (let y = 0; y < 15; y++) p.rect(0, y, 2, 1, Math.floor(y / 3) % 2 ? '#f4f4f4' : '#e0403f');
  const out = new Pix(4, 17);
  out.draw(p, 1, 1);
  out.outline(C.outline);
  return out;
}

/** Holz-Wegweiser mit gelbem Schild */
export function signpost(text: string): Pix {
  const t = textPts(text);
  const p = new Pix(t.w + 8, 20);
  const mx = Math.floor((t.w + 8) / 2);
  p.rect(mx - 1, 6, 2, 13, '#7a4a26');
  p.rect(1, 1, t.w + 6, 8, '#f2c33a').hline(1, 8, t.w + 6, '#c99a2a');
  p.outline(C.outline);
  for (const [x, y] of t.pts) p.px(4 + x, 2 + y, '#2d1b12');
  return p;
}
