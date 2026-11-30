/**
 * Farbsicht-Modus (Farbenblind-Modus): Paletten, Spieler-Symbole und die Farbmathematik dazu.
 *
 * Der Server vergibt weiter nur den Farb-Index (`PlayerPublic.color`) – welche Farbe dazu auf dem
 * Bildschirm erscheint, entscheidet die Anzeige: TV (Modus vom VIP/Laptop, `GameMeta.colorMode`) und
 * Handy (wie der TV oder eigene Wahl). `applyColorMode()` tauscht dort die Spielerfarben aus
 * `shared/players.ts` an Ort und Stelle; Snapshot-Farben, die der Server als Zahl mitschickt (Boule, Darts, …),
 * rechnet `remapSnapshotColors()` beim Empfang um. Die Teamfarben (Gelb/Blau, `TEAM_INFO`) bleiben in jedem Modus:
 * sie liegen schon auf der Achse, die bei Rot-Grün erhalten bleibt, und sind auch bei Blau-Gelb-Schwäche klar
 * verschieden (siehe check:farben) – dazu kommt das Team-Zeichen (Gelb ● · Blau ■).
 *
 * Geprüft mit `npm run check:farben` (scripts/farben-check.ts): Simulation der drei Sehschwächen
 * (Machado et al. 2009, Schwere 1,0, im linearen RGB), Abstand CIEDE2000 zwischen allen Farben und
 * gegen typische Hintergründe. Keine DOM-/Node-Imports – wird von Server, TV, Handy und Skripten genutzt.
 */
import { TEAM_INFO } from './flunky';
import { PLAYER_COLORS, setPlayerPalette } from './players';

// ------------------------------------------------------------------ Modi

export type ColorMode = 'normal' | 'deutan' | 'protan' | 'tritan' | 'kontrast';
export const COLOR_MODES: ColorMode[] = ['normal', 'deutan', 'protan', 'tritan', 'kontrast'];

export const COLOR_MODE_INFO: Record<ColorMode, { label: string; short: string; desc: string }> = {
  normal: { label: 'Normal', short: 'Normal', desc: 'Standardfarben' },
  deutan: { label: 'Deuteranopie', short: 'Rot-Grün (D)', desc: 'Rot-Grün-Schwäche, häufigste Form' },
  protan: { label: 'Protanopie', short: 'Rot-Grün (P)', desc: 'Rot-Grün-Schwäche, Rot wirkt dunkel' },
  tritan: { label: 'Tritanopie', short: 'Blau-Gelb', desc: 'Blau-Gelb-Schwäche' },
  kontrast: { label: 'Hoher Kontrast', short: 'Kontrast', desc: 'Kräftige Farben mit großen Helligkeitsstufen – auch in Graustufen' },
};

export const asColorMode = (v: unknown): ColorMode => (COLOR_MODES.includes(v as ColorMode) ? (v as ColorMode) : 'normal');

// ------------------------------------------------------------------ Paletten

export interface PaletteColor {
  hex: string;
  name: string;
}

/**
 * Spielerfarben je Modus – Index = `PlayerPublic.color` (Vergabe-Reihenfolge, die vorderen sind die klarsten).
 * `normal` ist die Standardpalette aus `PLAYER_COLORS`; die anderen sind mit scripts/farben-check.ts
 * ausgesucht und geprüft (Mindestabstände siehe `FARB_CHECK`).
 */
export const MODE_PALETTES: Record<Exclude<ColorMode, 'normal'>, readonly PaletteColor[]> = {
  // Rot-Grün (Deuteranopie): Blau-Gelb-Achse + Helligkeit; Rot wird Pink, Grün wird Mint, Braun wird Oliv
  deutan: [
    { hex: '#ff69b4', name: 'Pink' },
    { hex: '#69c3ff', name: 'Hellblau' },
    { hex: '#0fe196', name: 'Mint' },
    { hex: '#ffff00', name: 'Gelb' },
    { hex: '#0f5aff', name: 'Blau' },
    { hex: '#ff6900', name: 'Orange' },
    { hex: '#96ffff', name: 'Eisblau' },
    { hex: '#fffff0', name: 'Weiß' },
    { hex: '#2d7869', name: 'Petrol' },
    { hex: '#a57869', name: 'Altrosa' },
    { hex: '#8778a5', name: 'Lavendel' },
    { hex: '#4b7800', name: 'Oliv' },
  ],
  // Rot-Grün (Protanopie): Rot wirkt dunkel → kräftiges Rot, helle Grün- und Blautöne, Braun wird Rostbraun
  protan: [
    { hex: '#e11e4b', name: 'Rot' },
    { hex: '#87c3ff', name: 'Hellblau' },
    { hex: '#5ac300', name: 'Hellgrün' },
    { hex: '#ffff96', name: 'Gelb' },
    { hex: '#b469ff', name: 'Lila' },
    { hex: '#f07869', name: 'Lachs' },
    { hex: '#96ffff', name: 'Eisblau' },
    { hex: '#96d2b4', name: 'Mint' },
    { hex: '#00a5a5', name: 'Türkis' },
    { hex: '#c300b4', name: 'Magenta' },
    { hex: '#a55a78', name: 'Beere' },
    { hex: '#b45a00', name: 'Rostbraun' },
  ],
  // Blau-Gelb (Tritanopie): Rot-Grün-Achse + Helligkeit; Orange wird Gold, Türkis wird Grün, Grau wird Oliv
  tritan: [
    { hex: '#f00000', name: 'Rot' },
    { hex: '#5a78ff', name: 'Blau' },
    { hex: '#4b781e', name: 'Moosgrün' },
    { hex: '#ffff00', name: 'Gelb' },
    { hex: '#c396ff', name: 'Flieder' },
    { hex: '#f0b400', name: 'Gold' },
    { hex: '#00d200', name: 'Grün' },
    { hex: '#e1ffff', name: 'Weiß' },
    { hex: '#879600', name: 'Oliv' },
    { hex: '#ff00e1', name: 'Magenta' },
    { hex: '#873cf0', name: 'Lila' },
    { hex: '#87692d', name: 'Braun' },
  ],
  // Für alle Sehweisen zugleich (normal, Rot-Grün, Blau-Gelb) – wenn die Art unbekannt ist oder alle mitschauen
  kontrast: [
    { hex: '#c30000', name: 'Rot' },
    { hex: '#7878ff', name: 'Blau' },
    { hex: '#96c300', name: 'Hellgrün' },
    { hex: '#ffff87', name: 'Gelb' },
    { hex: '#a500b4', name: 'Purpur' },
    { hex: '#c3b496', name: 'Beige' },
    { hex: '#78d2ff', name: 'Hellblau' },
    { hex: '#e1ffff', name: 'Weiß' },
    { hex: '#878787', name: 'Grau' },
    { hex: '#a569a5', name: 'Malve' },
    { hex: '#695a69', name: 'Pflaume' },
    { hex: '#0f784b', name: 'Tannengrün' },
  ],
};

/** Palette eines Modus (normal = Standardfarben) */
export function paletteOf(mode: ColorMode): readonly PaletteColor[] {
  return mode === 'normal' ? PLAYER_COLORS : MODE_PALETTES[mode];
}

// ------------------------------------------------------------------ Anzeige umstellen (nur TV/Handy)

let active: ColorMode = 'normal';
/** Aktiver Anzeige-Modus dieser Seite (Server bleibt immer bei 'normal') */
export const activeColorMode = () => active;
/** Symbole zusätzlich zur Farbe zeigen? (in jedem Farbsicht-Modus außer „Normal“) */
export const symbolsOn = () => active !== 'normal';

/** Standard-Zahlwert → Index der Spielerfarbe – für `remapSnapshotColors()` */
const DEFAULT_NUM_TO_PLAYER = new Map(PLAYER_COLORS.map((c, i) => [parseInt(c.hex.slice(1), 16), i]));

/**
 * Anzeige auf einen Modus umstellen: tauscht die Spielerfarben (`playerColor()`, `PLAYER_COLOR_NUMS`) an Ort und
 * Stelle – gespeicherte Referenzen sehen die neue Farbe beim nächsten Lesen. Nur in TV/Handy aufrufen, nie auf dem
 * Server. Gibt zurück, ob sich etwas geändert hat.
 */
export function applyColorMode(mode: ColorMode): boolean {
  const m = asColorMode(mode);
  if (m === active) return false;
  active = m;
  setPlayerPalette(paletteOf(m));
  // Farbe nie allein: Team Blau bekommt im Farbsicht-Modus ein eckiges Zeichen (Gelb 🟡 · Blau 🟦)
  TEAM_INFO.B.dot = m === 'normal' ? '🔵' : '🟦';
  return true;
}

/** Eine Spielerfarbe (Zahl) aus einem Server-Snapshot in die aktive Palette umrechnen (andere Zahlen bleiben) */
export function displayColorNum(n: number): number {
  if (active === 'normal') return n;
  const i = DEFAULT_NUM_TO_PLAYER.get(n);
  return i === undefined ? n : parseInt(paletteOf(active)[i].hex.slice(1), 16);
}

/** Spiele, deren Snapshot Spieler-/Teamfarben als Zahl mitbringt (statt nur des Farb-Index) */
const SNAPSHOT_COLOR_KINDS = new Set(['boule', 'darts', 'enten', 'golf', 'grill', 'umzug']);

/**
 * Farben in einem frisch empfangenen Minispiel-Snapshot umrechnen (in place): Zahlen unter den Schlüsseln
 * `color`/`colorNum` bzw. im Objekt `colors`, die einer Standard-Spielerfarbe entsprechen.
 * Der Server schickt weiter die Standardfarben – so bleiben Snapshots und Spiellogik unberührt.
 */
export function remapSnapshotColors(mini: { kind: string; state: unknown } | null | undefined) {
  if (active === 'normal' || !mini || !SNAPSHOT_COLOR_KINDS.has(mini.kind)) return;
  const walk = (o: unknown, depth: number) => {
    if (!o || typeof o !== 'object' || depth > 5) return;
    if (Array.isArray(o)) {
      for (const x of o) walk(x, depth + 1);
      return;
    }
    const rec = o as Record<string, unknown>;
    for (const k of Object.keys(rec)) {
      const v = rec[k];
      if ((k === 'color' || k === 'colorNum') && typeof v === 'number') rec[k] = displayColorNum(v);
      else if (k === 'colors' && v && typeof v === 'object' && !Array.isArray(v)) {
        const c = v as Record<string, unknown>;
        for (const id of Object.keys(c)) if (typeof c[id] === 'number') c[id] = displayColorNum(c[id] as number);
      } else if (v && typeof v === 'object') walk(v, depth + 1);
    }
  };
  walk(mini.state, 0);
}

// ------------------------------------------------------------------ Symbole

/**
 * 12 Spieler-Symbole – Index = Farb-Index des Spielers, gilt in jedem Modus (Farbe nie allein).
 * Formen als Polygone im Einheitsquadrat −1…1 (y nach unten), damit TV (Phaser-Graphics),
 * Handy (SVG) und Canvas dieselben Umrisse zeichnen.
 */
export const PLAYER_SYMBOLS: readonly { name: string; char: string }[] = [
  { name: 'Kreis', char: '●' },
  { name: 'Dreieck', char: '▲' },
  { name: 'Quadrat', char: '■' },
  { name: 'Raute', char: '◆' },
  { name: 'Stern', char: '★' },
  { name: 'Plus', char: '✚' },
  { name: 'Herz', char: '♥' },
  { name: 'Kreuz', char: '✖' },
  { name: 'Mond', char: '☾' },
  { name: 'Blitz', char: '⚡' },
  { name: 'Sanduhr', char: '⧗' },
  { name: 'Klee', char: '♣' },
];

/** Team-Symbole (Gelb = Kreis/Punkte, Blau = Quadrat/Streifen) */
export const TEAM_SYMBOL = { A: { shape: 'dot', char: '●', pattern: 'Punkte' }, B: { shape: 'box', char: '■', pattern: 'Streifen' } } as const;

type Poly = [number, number][];

const circle = (cx: number, cy: number, r: number, n = 16): Poly =>
  Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2)] as [number, number]);

const star = (n: number, ro: number, ri: number, rot = -Math.PI / 2): Poly =>
  Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? ri : ro;
    const a = rot + (i * Math.PI) / n;
    return [r * Math.cos(a), r * Math.sin(a)] as [number, number];
  });

function heart(): Poly {
  const pts: Poly = [];
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push([x / 17, (y + 2) / 16]);
  }
  return pts;
}

function moon(): Poly {
  // Sichel: äußerer Bogen (r 1) vorwärts, innerer (versetzter) Bogen zurück
  const pts: Poly = [];
  const a0 = -2.3;
  const a1 = 2.3;
  for (let i = 0; i <= 12; i++) {
    const a = a0 + ((a1 - a0) * i) / 12 + Math.PI;
    pts.push([0.15 + Math.cos(a), Math.sin(a)]);
  }
  for (let i = 12; i >= 0; i--) {
    const a = -1.75 + (3.5 * i) / 12 + Math.PI;
    pts.push([0.62 + 0.78 * Math.cos(a), 0.78 * Math.sin(a) * 0.95]);
  }
  return pts;
}

/** Umrisse je Symbol (Liste gefüllter Polygone) */
export const SYMBOL_SHAPES: readonly (readonly Poly[])[] = [
  [circle(0, 0, 0.95)],
  [[[0, -0.95], [1, 0.8], [-1, 0.8]]],
  [[[-0.82, -0.82], [0.82, -0.82], [0.82, 0.82], [-0.82, 0.82]]],
  [[[0, -1], [0.85, 0], [0, 1], [-0.85, 0]]],
  [star(5, 1.08, 0.5)],
  [[[-0.32, -0.95], [0.32, -0.95], [0.32, -0.32], [0.95, -0.32], [0.95, 0.32], [0.32, 0.32], [0.32, 0.95], [-0.32, 0.95], [-0.32, 0.32], [-0.95, 0.32], [-0.95, -0.32], [-0.32, -0.32]]],
  [heart()],
  [[[-0.95, -0.6], [-0.6, -0.95], [0, -0.35], [0.6, -0.95], [0.95, -0.6], [0.35, 0], [0.95, 0.6], [0.6, 0.95], [0, 0.35], [-0.6, 0.95], [-0.95, 0.6], [-0.35, 0]]],
  [moon()],
  [[[-0.15, -1], [0.75, -1], [0.25, -0.2], [0.8, -0.2], [-0.45, 1], [-0.1, 0.2], [-0.7, 0.2]]],
  [[[-0.85, -0.95], [0.85, -0.95], [0, 0], [0.85, 0.95], [-0.85, 0.95], [0, 0]]],
  [circle(0, -0.45, 0.42, 12), circle(-0.48, 0.2, 0.42, 12), circle(0.48, 0.2, 0.42, 12), [[-0.14, 0.1], [0.14, 0.1], [0.3, 1], [-0.3, 1]]],
];

/** Symbol als SVG (Handy/HTML) – `fill` = Füllfarbe, `stroke` = Kontur (für Lesbarkeit auf jedem Grund) */
export function symbolSvg(index: number, opts: { size?: number; fill?: string; stroke?: string; title?: string } = {}): string {
  const i = ((Math.floor(index) % PLAYER_SYMBOLS.length) + PLAYER_SYMBOLS.length) % PLAYER_SYMBOLS.length;
  const size = opts.size ?? 16;
  const paths = SYMBOL_SHAPES[i].map((p) => `M${p.map(([x, y]) => `${(x * 10).toFixed(1)} ${(y * 10).toFixed(1)}`).join('L')}Z`).join('');
  const t = opts.title ?? PLAYER_SYMBOLS[i].name;
  return `<svg class="psym" viewBox="-13 -13 26 26" width="${size}" height="${size}" role="img" aria-label="${t}"><path d="${paths}" fill="${opts.fill ?? 'currentColor'}" stroke="${opts.stroke ?? '#2d1b12'}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/></svg>`;
}

/** Symbol in ein Canvas zeichnen (Mitte cx/cy, Radius r) */
export function drawSymbol(ctx: CanvasRenderingContext2D, index: number, cx: number, cy: number, r: number, fill: string, stroke = '#2d1b12') {
  const i = ((Math.floor(index) % PLAYER_SYMBOLS.length) + PLAYER_SYMBOLS.length) % PLAYER_SYMBOLS.length;
  ctx.save();
  ctx.beginPath();
  for (const p of SYMBOL_SHAPES[i]) {
    p.forEach(([x, y], k) => (k ? ctx.lineTo(cx + x * r, cy + y * r) : ctx.moveTo(cx + x * r, cy + y * r)));
    ctx.closePath();
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, r * 0.35);
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill('nonzero');
  ctx.restore();
}

// ------------------------------------------------------------------ Farbmathematik

export type RGB = [number, number, number];

export const hexToRgb = (hex: string): RGB => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const rgbToHex = ([r, g, b]: RGB): string => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
export const numToHex = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;

const toLin = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLin = (v: number) => {
  const c = Math.max(0, Math.min(1, v));
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
};

/** Sehschwächen für die Simulation (`achro` = nur Helligkeit, für „Hoher Kontrast/Graustufen“) */
export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan' | 'achro';

/** Machado, Oliveira & Fernandes (2009), Schwere 1,0 – auf lineares RGB anzuwenden */
export const CVD_MATRIX: Record<'protan' | 'deutan' | 'tritan', readonly number[]> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

/** Lookup-Tabelle sRGB-Byte → linear (für schnelles Filtern ganzer Bilder) */
export const LIN_LUT: Float32Array = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = toLin(i);
  return t;
})();

/** Eine Farbe so, wie sie mit der Sehschwäche `v` wahrgenommen wird (sRGB 0…255) */
export function simulate(rgb: RGB, v: Vision): RGB {
  if (v === 'normal') return rgb;
  const r = toLin(rgb[0]);
  const g = toLin(rgb[1]);
  const b = toLin(rgb[2]);
  if (v === 'achro') {
    const y = fromLin(0.2126 * r + 0.7152 * g + 0.0722 * b);
    return [y, y, y];
  }
  const m = CVD_MATRIX[v];
  return [fromLin(m[0] * r + m[1] * g + m[2] * b), fromLin(m[3] * r + m[4] * g + m[5] * b), fromLin(m[6] * r + m[7] * g + m[8] * b)];
}

/**
 * Ganzes RGBA-Bild (z. B. ImageData.data oder PNG-Puffer) in place durch die Simulation rechnen –
 * dieselbe Matrix wie `simulate()`, für die Abnahme-Screenshots.
 */
export function simulatePixels(data: Uint8Array | Uint8ClampedArray, v: Vision) {
  if (v === 'normal') return;
  const enc = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) enc[i] = Math.round(fromLin(i / 4096));
  const m = v === 'achro' ? null : CVD_MATRIX[v];
  for (let p = 0; p < data.length; p += 4) {
    const r = LIN_LUT[data[p]];
    const g = LIN_LUT[data[p + 1]];
    const b = LIN_LUT[data[p + 2]];
    if (!m) {
      const y = enc[Math.round(Math.max(0, Math.min(1, 0.2126 * r + 0.7152 * g + 0.0722 * b)) * 4096)];
      data[p] = data[p + 1] = data[p + 2] = y;
      continue;
    }
    data[p] = enc[Math.round(Math.max(0, Math.min(1, m[0] * r + m[1] * g + m[2] * b)) * 4096)];
    data[p + 1] = enc[Math.round(Math.max(0, Math.min(1, m[3] * r + m[4] * g + m[5] * b)) * 4096)];
    data[p + 2] = enc[Math.round(Math.max(0, Math.min(1, m[6] * r + m[7] * g + m[8] * b)) * 4096)];
  }
}

export type Lab = [number, number, number];

/** sRGB (0…255) → CIELAB (D65) */
export function rgbToLab(rgb: RGB): Lab {
  const r = toLin(rgb[0]);
  const g = toLin(rgb[1]);
  const b = toLin(rgb[2]);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Farbabstand CIEDE2000 (≈ 2 gerade sichtbar, ≥ 10 deutlich, ≥ 20 klar verschiedene Farben) */
export function deltaE2000(l1: Lab, l2: Lab): number {
  const [L1, a1, b1] = l1;
  const [L2, a2, b2] = l2;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h = (a: number, b: number) => {
    if (a === 0 && b === 0) return 0;
    const d = Math.atan2(b, a) / rad;
    return d < 0 ? d + 360 : d;
  };
  const h1p = h(a1p, b1);
  const h2p = h(a2p, b2);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * rad) / 2);
  const Lmp = (L1 + L2) / 2;
  const Cmp = (C1p + C2p) / 2;
  let hmp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hmp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
    else hmp = (h1p + h2p) / 2;
  }
  const T = 1 - 0.17 * Math.cos((hmp - 30) * rad) + 0.24 * Math.cos(2 * hmp * rad) + 0.32 * Math.cos((3 * hmp + 6) * rad) - 0.2 * Math.cos((4 * hmp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hmp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lmp - 50) ** 2) / Math.sqrt(20 + (Lmp - 50) ** 2);
  const Sc = 1 + 0.045 * Cmp;
  const Sh = 1 + 0.015 * Cmp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

/** Abstand zweier Farben, wie sie mit Sehschwäche `v` wahrgenommen werden */
export const visionDelta = (a: string, b: string, v: Vision) => deltaE2000(rgbToLab(simulate(hexToRgb(a), v)), rgbToLab(simulate(hexToRgb(b), v)));
