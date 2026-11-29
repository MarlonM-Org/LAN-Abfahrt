import { Pix, rng } from './pix';

/**
 * Mäxchen: Stammtisch im Hinterzimmer einer Kneipe – Nahaufnahme des Würfeltischs.
 * Dunkle Holzvertäfelung, vergilbte Tapete, Garderobe und Spielautomat im Halbdunkel,
 * ein schwerer Eichentisch mit grünem Würfelfilz, Bierdeckeln mit Strichliste, Gläsern und Aschenbecher.
 * Das Licht kommt nur von der tief hängenden Lampe über der Tischmitte (Lichtpass in `lampLight`).
 * Bewegte Teile (Lampe, Lichtkegel, Rauch, Lämpchen am Automaten) baut die Szene aus den Teilen hier.
 */

const W = 480;
const H = 270;
const OUT = '#2d1b12';

/** Tisch (Ellipse) und Würfelfilz – Mitte passt zu TX/TY der Szene */
export const STT = {
  cx: 240,
  cy: 152,
  rx: 176,
  ry: 86,
  felt: { x: 128, y: 98, w: 224, h: 108 },
};

/** Lampe: Aufhängepunkt (über dem Bildrand), Oberkante des Schirms und wohin das Licht fällt (Welt-y) */
export const LAMP = { x: 240, pivotY: -50, capY: -3, poolY: 150 };

/** Glut der Zigarette im Aschenbecher (Rauchquelle) */
export const ASH_TIP = { x: 308, y: 83 };

/** Spielautomat an der Wand rechts (Halbdunkel) */
export const SLOT = { x: 428, y: 26, w: 46, h: 76 };

// ------------------------------------------------------------------ kleine Helfer

/** Abgerundetes Rechteck (Pixel-Ecken) */
function rrect(p: Pix, x: number, y: number, w: number, h: number, r: number, c: string) {
  for (let j = 0; j < h; j++) {
    const dy = j < r ? r - j - 0.5 : j >= h - r ? j - (h - r) + 0.5 : 0;
    const inset = dy > 0 ? Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy))) : 0;
    p.rect(x + inset, y + j, w - inset * 2, 1, c);
  }
}

/** Winzige 3×5-Pixelschrift (nur was die Schilder brauchen) */
const GLYPH: Record<string, string[]> = {
  S: ['###', '#..', '###', '..#', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
};

function tinyWidth(s: string) {
  return [...s].reduce((w, ch) => w + (GLYPH[ch]?.[0].length ?? 2) + 1, -1);
}

function tinyText(p: Pix, x: number, y: number, s: string, c: string) {
  let cx = x;
  for (const ch of s) {
    const g = GLYPH[ch];
    if (g) p.map(cx, y, g, { '#': c });
    cx += (g?.[0].length ?? 2) + 1;
  }
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16));

/**
 * Lichtpass: alles außerhalb des Lampenkegels wird in Stufen dunkler (mit Bayer-Dithering an den
 * Übergängen), unter der Lampe warm aufgehellt. Über der Lampe bleibt es dunkel (der Schirm hält das Licht nach oben ab).
 */
function lampLight(p: Pix) {
  const img = p.g.getImageData(0, 0, W, H);
  const d = img.data;
  const step = 0.06;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - LAMP.x) / 250;
      const dy = (y - LAMP.poolY) / 150;
      let dist = Math.sqrt(dx * dx + dy * dy);
      if (y < 34) dist += (34 - y) * 0.006;
      const f = Math.max(0.36, Math.min(1.2, 1.2 - 0.8 * dist));
      const q = f / step;
      const fl = Math.floor(q);
      const fq = (q - fl > BAYER[y & 3][x & 3] ? fl + 1 : fl) * step;
      const i = (y * W + x) * 4;
      // warmes Lampenlicht: Blau stärker gedämpft als Rot
      d[i] = Math.min(255, d[i] * fq * 1.03);
      d[i + 1] = Math.min(255, d[i + 1] * fq * 0.97);
      d[i + 2] = Math.min(255, d[i + 2] * fq * 0.8);
    }
  }
  p.g.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ Requisiten (je eigene Pix mit Kontur)

/** Bierdeckel (schräg von oben), optional mit Strichliste: `marks` Striche, je fünf als Bündel */
function coaster(marks: number, rx = 10, ry = 6): Pix {
  const p = new Pix(rx * 2 + 3, ry * 2 + 3);
  const cx = rx + 1;
  const cy = ry + 1;
  p.ellipse(cx, cy + 1, rx, ry, '#c9b896');
  p.ellipse(cx, cy, rx, ry, '#f2e8cc');
  p.ellipse(cx, cy, rx - 1.5, ry - 1.2, '#b8433a');
  p.ellipse(cx, cy, rx - 2.5, ry - 2, '#f2e8cc');
  if (marks > 0) {
    // Fünfer-Bündel (4 Striche + Querstrich), zwei Bündel pro Zeile
    const groups = Math.ceil(marks / 5);
    const rows = Math.ceil(groups / 2);
    const lead = '#3d2414';
    for (let k = 0; k < marks; k++) {
      const g = Math.floor(k / 5);
      const i = k % 5;
      const row = Math.floor(g / 2);
      const inRow = Math.min(2, groups - row * 2);
      const rowW = inRow === 2 ? 17 : 7;
      const gx = cx - Math.floor(rowW / 2) + (g % 2) * 10;
      const gy = cy - (rows === 1 ? 2 : 4) + row * 5;
      if (i < 4) p.vline(gx + i * 2, gy, 4, lead);
      else for (let t = 0; t < 9; t++) p.px(gx - 1 + t, gy + 3 - Math.floor((t * 4) / 9), lead);
    }
  }
  p.outline(OUT);
  return p;
}

/** Pils-Tulpe mit Schaumkrone */
function pilsGlass(level = 1): Pix {
  const p = new Pix(11, 19);
  const widths = [7, 7, 7, 7, 7, 6, 6, 5, 4, 3];
  const top = 1;
  widths.forEach((w, j) => {
    const x0 = 5 - Math.floor(w / 2);
    const beer = j >= Math.round((1 - level) * 7) + 2;
    p.rect(x0, top + j, w, 1, beer ? '#e39a26' : '#d6e6e4');
    if (beer) p.px(x0 + 1, top + j, '#f6c75c');
    p.px(x0 + w - 1, top + j, beer ? '#b86e18' : '#a8c0bd');
  });
  // Schaum
  const fy = top + Math.round((1 - level) * 7);
  p.rect(2, fy, 7, 2, '#fbf6ea').px(2, fy + 1, '#e2d8c2').px(8, fy + 1, '#e2d8c2');
  p.rect(3, fy - 1, 5, 1, '#fbf6ea');
  // Stiel + Fuß
  p.vline(5, top + 10, 4, '#c9dcda');
  p.ellipse(5.5, top + 15, 4, 1.6, '#c9dcda');
  p.px(3, top + 15, '#eef6f4');
  p.outline(OUT);
  return p;
}

/** Seidel (Glaskrug mit Henkel) */
function seidel(): Pix {
  const p = new Pix(18, 18);
  // Henkel
  p.rect(12, 5, 4, 8, '#bcd3d0');
  p.g.clearRect(12, 7, 2, 4);
  // Körper
  p.rect(2, 3, 10, 12, '#e39a26');
  for (const x of [3, 6, 9]) p.vline(x, 5, 9, '#f2b848');
  p.vline(11, 3, 12, '#b86e18');
  p.rect(2, 14, 10, 2, '#c9dcda');
  // Schaum, quillt über
  p.rect(1, 1, 12, 3, '#fbf6ea').rect(3, 0, 7, 1, '#fbf6ea').px(1, 4, '#fbf6ea').px(12, 4, '#e2d8c2');
  p.rect(2, 3, 10, 1, '#e2d8c2');
  p.outline(OUT);
  return p;
}

/** Schnapsglas (Korn) */
/** Schnapsglas mit Kräuterlikör */
function shotGlass(): Pix {
  const p = new Pix(8, 10);
  p.rect(1, 1, 6, 7, '#cfe2df');
  p.rect(2, 3, 4, 4, '#7a3a14').hline(2, 3, 4, '#a85a22');
  p.vline(1, 1, 7, '#f2fbfa').px(6, 2, '#9fb8b5');
  p.rect(1, 7, 6, 2, '#b8d0cc');
  p.outline(OUT);
  return p;
}

/** Glas mit Salzstangen */
function sticksGlass(): Pix {
  const p = new Pix(15, 20);
  const r = rng(91);
  for (let k = 0; k < 7; k++) {
    const x = 4 + k * 1.1;
    const lean = (k - 3) * 0.45;
    for (let t = 0; t < 11; t++) p.px(x + lean * (1 - t / 11) * 3, 1 + t, r() < 0.5 ? '#b8702e' : '#9a5a22');
    p.px(x + lean * 3, 1, '#fff4d6');
  }
  p.rect(3, 10, 9, 8, '#cfe2df').rect(4, 11, 1, 6, '#f2fbfa').rect(10, 11, 1, 6, '#9fb8b5');
  p.rect(5, 11, 5, 5, '#b8702e');
  p.ellipse(7.5, 10, 4.5, 1, '#e6f2f0');
  p.outline(OUT);
  return p;
}

/** Aschenbecher aus dickem Glas, Zigarette liegt auf dem Rand (Glut macht die Szene) */
function ashtray(): Pix {
  const p = new Pix(24, 12);
  p.ellipse(10, 7, 9, 4.5, '#4f6a68');
  p.ellipse(10, 6, 9, 4.5, '#7f9e9b');
  p.ellipse(10, 6, 6, 2.8, '#2e3c3b');
  p.speckle(5, 4, 10, 4, '#8a8680', 8, rng(5));
  p.px(4, 4, '#c8dcda').px(5, 3, '#c8dcda');
  // Kerben + Zigarette
  p.rect(15, 3, 6, 2, '#f0ece0').rect(13, 3, 2, 2, '#d8903a').rect(21, 3, 1, 2, '#6a6460');
  p.outline(OUT);
  return p;
}

/** Bleistift (für die Strichliste) */
function pencil(): Pix {
  const p = new Pix(16, 5);
  for (let t = 0; t < 11; t++) p.rect(2 + t, 2 - Math.floor(t / 6), 1, 2, t % 3 ? '#e0b030' : '#c89820');
  p.rect(13, 0, 2, 2, '#e8c8a0').px(15, 0, '#3d2414');
  p.rect(0, 2, 2, 2, '#d86a6a');
  p.outline(OUT);
  return p;
}

/** Stammtisch-Schild: schmiedeeiserner Ständer mit Holztafel und goldener Schrift */
function stammtischSign(): Pix {
  const p = new Pix(62, 42);
  const iron = '#2c2622';
  const ironHi = '#6a5c50';
  const cx = 31;
  // Fuß
  p.ellipse(cx, 38, 9, 2.6, iron);
  p.ellipse(cx - 1, 37.4, 6, 1.4, ironHi);
  // Stange
  p.rect(cx - 1, 6, 2, 32, iron).vline(cx - 1, 20, 17, ironHi);
  // Spitze + Querstange mit Schnörkeln
  p.disc(cx, 3, 2, iron).px(cx - 1, 2, ironHi);
  p.rect(5, 6, 52, 2, iron).hline(6, 6, 50, ironHi);
  for (const s of [-1, 1]) {
    const ex = cx + s * 27;
    p.px(ex, 5, iron).px(ex + s, 4, iron).px(ex, 3, iron).px(ex - s, 4, iron);
  }
  // Ketten
  for (const x of [11, 50]) for (let y = 8; y < 11; y++) p.px(x, y, y % 2 ? ironHi : iron);
  // Tafel
  rrect(p, 6, 11, 50, 14, 2, '#c9a24a');
  rrect(p, 7, 12, 48, 12, 2, '#4a2814');
  p.hline(8, 13, 46, '#5e3620');
  const label = 'STAMMTISCH';
  tinyText(p, cx - Math.floor(tinyWidth(label) / 2), 15, label, '#ffd772');
  p.outline(OUT);
  return p;
}

/** Bierkrug aus Zinn bzw. Steinzeug für das Wandbord */
function stein(kind: number): Pix {
  const p = new Pix(11, 12);
  const [body, hi, lo, band] = [
    ['#9ca2a8', '#cdd2d6', '#6a7076', '#7d838a'],
    ['#ded4bc', '#f4ecd8', '#b0a488', '#4a64a0'],
    ['#7a4a26', '#a06a3a', '#5a3418', '#c9a24a'],
  ][kind % 3];
  p.rect(1, 3, 7, 8, body).vline(2, 4, 6, hi).vline(7, 3, 8, lo).hline(1, 6, 7, band).hline(1, 9, 7, band);
  // Deckel + Daumenrast
  p.rect(1, 1, 7, 2, lo).rect(2, 0, 5, 1, hi).px(7, 0, lo);
  // Henkel
  p.rect(8, 4, 2, 1, lo).rect(9, 5, 1, 4, lo).rect(8, 9, 2, 1, lo);
  p.outline(OUT);
  return p;
}

/** Garderobe: Hakenleiste mit Trenchcoat, Schal und Hut */
function coatRack(): Pix {
  const p = new Pix(58, 58);
  const r = rng(12);
  // Leiste
  p.rect(1, 6, 56, 5, '#6a3e1e').hline(1, 6, 56, '#8a5a30').hline(1, 10, 56, '#4a2a12');
  for (const x of [10, 29, 48]) p.rect(x, 9, 2, 4, '#c9a24a').px(x + 1, 13, '#8a6a2a');
  // Mantel am ersten Haken (hell, damit er im Halbdunkel noch zu erkennen ist)
  for (let y = 12; y < 54; y++) {
    const t = (y - 12) / 42;
    const w = Math.round(12 + t * 8);
    const x0 = 11 - Math.floor(w / 2);
    p.rect(x0, y, w, 1, '#a8844e');
    p.px(x0, y, '#c49c62');
    p.px(x0 + w - 1, y, '#7a5c34');
    if (y > 22 && r() < 0.5) p.px(x0 + Math.floor(w * 0.6), y, '#8e6e40');
  }
  p.rect(7, 12, 9, 4, '#7a5c34').px(11, 13, '#5a4224');
  p.rect(4, 30, 16, 2, '#7a5c34').px(11, 30, '#d8b070');
  for (const y of [20, 26, 36]) p.px(12, y, '#3d2414');
  p.rect(4, 33, 3, 9, '#8e6e40');
  // Schal am zweiten Haken
  for (let y = 12; y < 44; y++) {
    const c = Math.floor(y / 4) % 2 ? '#8c2c26' : '#a83a30';
    p.rect(27, y, 3, 1, c);
    if (y < 38) p.rect(31, y + 2, 3, 1, c);
  }
  p.rect(27, 43, 3, 2, '#c9a24a').rect(31, 39, 3, 2, '#c9a24a');
  // Hut am dritten Haken
  p.ellipse(49, 16, 11, 3, '#2e2a26');
  p.ellipse(49, 11, 7, 5, '#3c3631');
  p.rect(42, 13, 14, 2, '#7a3020');
  p.px(46, 9, '#5a524a').px(47, 8, '#5a524a');
  p.outline(OUT);
  return p;
}

/** Gerahmtes Vereinsfoto (sepia, vier Köpfe) */
function clubPhoto(): Pix {
  const p = new Pix(30, 16);
  p.rect(0, 0, 30, 16, '#a8823a').hline(1, 1, 28, '#d4ac54').vline(1, 1, 14, '#d4ac54');
  p.rect(2, 2, 26, 12, '#b8a078');
  p.rect(2, 10, 26, 4, '#8a7456');
  for (let k = 0; k < 4; k++) {
    const x = 6 + k * 6;
    p.rect(x - 1, 9, 4, 4, '#4a3826').rect(x, 5, 2, 3, '#ecd8b0').rect(x, 4, 2, 1, '#3a2a1a');
  }
  p.hline(2, 2, 26, '#c8b28a');
  p.outline(OUT);
  return p;
}

/** Stammtisch-Wimpel: dunkelroter Wimpel mit Goldrand, Würfel-Wappen und Quaste */
function pennant(): Pix {
  const p = new Pix(36, 44);
  // Stange
  p.rect(1, 2, 34, 2, '#c9a24a').hline(2, 2, 32, '#f0d070').disc(1.5, 3, 1.5, '#c9a24a').disc(34.5, 3, 1.5, '#c9a24a');
  // Kordel
  for (let k = 0; k < 7; k++) p.px(18 - k, 1 - Math.floor(k / 4), '#c9a24a').px(18 + k, 1 - Math.floor(k / 4), '#c9a24a');
  // Wimpel (Dreieck nach unten)
  for (let y = 4; y < 38; y++) {
    const t = (y - 4) / 34;
    const half = Math.max(0.5, 15 * (1 - t));
    const x0 = Math.round(18 - half);
    const x1 = Math.round(18 + half);
    p.rect(x0, y, x1 - x0, 1, '#9a2a2e');
    p.px(x0, y, '#e0b448').px(x1 - 1, y, '#e0b448');
  }
  p.rect(3, 4, 30, 2, '#e0b448');
  // Würfel-Wappen
  p.rect(14, 10, 9, 9, '#fbf6ea').rect(14, 18, 9, 1, '#d9cdb4');
  for (const [dx, dy] of [[1, 1], [5, 1], [3, 3], [1, 5], [5, 5]]) p.px(15 + dx, 11 + dy, '#3d2414');
  // zwei Goldstreifen (Zierschrift)
  p.hline(12, 22, 13, '#e0b448').hline(14, 25, 9, '#e0b448');
  // Quaste
  p.vline(18, 38, 2, '#e0b448').rect(17, 40, 3, 3, '#e0b448');
  p.outline(OUT);
  return p;
}

/** Hirschgeweih auf Holzschild */
function antlers(): Pix {
  const p = new Pix(52, 32);
  const bone = '#e2d4b2';
  const boneLo = '#b8a882';
  // Schild
  rrect(p, 19, 12, 14, 18, 4, '#6a3e1e');
  p.rect(21, 14, 10, 2, '#8a5a30');
  p.disc(26, 15, 3, '#d8c8a8');
  // Stangen mit Enden (gespiegelt)
  for (const s of [-1, 1]) {
    const bx = 26 + s * 3;
    for (let t = 0; t < 14; t++) p.rect(bx + s * Math.round(t * 1.4), 13 - Math.round(t * 0.75), 2, 2, t % 4 === 3 ? boneLo : bone);
    for (const [ox, oy, len] of [[6, -5, 5], [11, -8, 6], [16, -11, 5]] as const) {
      for (let k = 0; k < len; k++) p.px(bx + s * (ox + Math.floor(k * 0.3)), 13 + oy - k, bone);
    }
  }
  p.outline(OUT);
  return p;
}

/** Spielautomat (ohne Schrift/Marke): Leuchtkasten, drei Walzen, Lämpchenreihe, Knöpfe, Münzschale */
function slotMachine(): Pix {
  const { w, h } = SLOT;
  const p = new Pix(w, h);
  const chrome = '#9aa0a8';
  // Gehäuse
  rrect(p, 0, 0, w, h, 3, '#4a2a1a');
  p.rect(2, 2, w - 4, h - 4, '#5c3622');
  p.vline(1, 3, h - 6, '#7a4a2e').vline(w - 2, 3, h - 6, '#3a2012');
  // Leuchtkasten oben: Strahlen
  p.rect(4, 3, w - 8, 12, '#b83a1e');
  for (let k = 0; k < 7; k++) p.rect(6 + k * 5, 4 + (k % 2), 2, 10 - (k % 2) * 2, '#f0a030');
  p.disc(w / 2, 9, 4, '#ffd060').disc(w / 2, 9, 2, '#fff2b0');
  p.rect(4, 15, w - 8, 1, chrome);
  // Walzenfenster
  p.rect(4, 18, w - 8, 20, '#140c08');
  const syms: ((x: number, y: number) => void)[] = [
    (x, y) => p.disc(x + 2, y + 5, 1.6, '#d8302a').disc(x + 6, y + 5, 1.6, '#d8302a').px(x + 3, y + 2, '#3a8a3a').px(x + 4, y + 1, '#3a8a3a').px(x + 5, y + 2, '#3a8a3a'),
    (x, y) => p.rect(x + 2, y + 1, 4, 5, '#e8b030').rect(x + 1, y + 5, 6, 1, '#e8b030').px(x + 4, y + 7, '#e8b030'),
    (x, y) => p.rect(x + 1, y + 1, 6, 1, '#d8302a').px(x + 6, y + 2, '#d8302a').px(x + 5, y + 3, '#d8302a').px(x + 4, y + 4, '#d8302a').rect(x + 3, y + 5, 1, 3, '#d8302a'),
  ];
  for (let k = 0; k < 3; k++) {
    const rx = 6 + k * 12;
    p.rect(rx, 19, 10, 18, '#e8e0cc').rect(rx, 19, 10, 3, '#b8b0a0').rect(rx, 34, 10, 3, '#b8b0a0');
    syms[k](rx + 1, 23);
  }
  p.rect(4, 27, w - 8, 1, 'rgba(216,48,42,0.6)');
  // Lämpchenreihe (leuchtet in der Szene)
  for (let k = 0; k < 6; k++) p.rect(6 + k * 6, 41, 3, 2, '#5a3a1a');
  // Knöpfe
  for (const [k, c] of [[0, '#8a2a20'], [1, '#8a6a20'], [2, '#2a6a30']] as const) p.disc(10 + k * 9, 49, 2.5, c);
  // Münzschlitz + Schale
  p.rect(w - 11, 45, 5, 8, chrome).rect(w - 9, 46, 1, 6, '#2a2420');
  p.rect(6, 60, w - 12, 9, '#2a1a10').rect(7, 61, w - 14, 1, chrome).rect(7, 67, w - 14, 1, '#6a7078');
  p.outline(OUT);
  return p;
}

// ------------------------------------------------------------------ Tisch

function tableTop(): Pix {
  const { rx, ry } = STT;
  const p = new Pix(rx * 2 + 8, ry * 2 + 16);
  const cx = rx + 4;
  const cy = ry + 4;
  const r = rng(808);
  // Zarge/Kante vorne, Platte mit hellerer Hinterkante
  p.ellipse(cx, cy + 8, rx, ry, '#2e1a0c');
  p.ellipse(cx, cy + 6, rx, ry, '#4a2a14');
  p.ellipse(cx, cy, rx, ry, '#97633a');
  p.ellipse(cx, cy + 1.5, rx - 2, ry - 1.5, '#76461f');
  p.overlayOn(() => {
    // Bretter quer, Fugen und Maserung
    for (let y = cy - ry + 6; y < cy + ry; y += 13) p.hline(0, y, p.w, '#5a3416');
    for (let i = 0; i < 260; i++) {
      const y = Math.floor(r() * (ry * 2 + 4)) + 2;
      const x = Math.floor(r() * rx * 2);
      p.hline(x, y, 6 + Math.floor(r() * 22), r() < 0.55 ? '#6a3c1b' : '#86532a');
    }
    // Astlöcher
    for (let k = 0; k < 7; k++) {
      const x = 20 + r() * (rx * 2 - 40);
      const y = 10 + r() * (ry * 2 - 20);
      p.ellipse(x, y, 3, 1.5, '#5a3416').px(x, y, '#3e2210');
    }
  });
  // Kante: Lichtreflex hinten, Schattenkante vorne (über die Maserung)
  p.overlayOn(() => {
    for (let a = 0; a < Math.PI * 2; a += 0.004) {
      const x = cx + Math.cos(a) * (rx - 0.5);
      const y = cy + Math.sin(a) * (ry - 0.5);
      if (Math.sin(a) < -0.2) p.px(x, y, '#a8723f');
    }
  });
  // Bierringe auf dem Holz
  for (const [x, y, s] of [[cx - 120, cy - 40, 6], [cx + 132, cy + 30, 7], [cx - 96, cy + 60, 5], [cx + 90, cy - 58, 6]] as const) {
    for (let a = 0; a < Math.PI * 2; a += 0.15) if (r() < 0.8) p.px(x + Math.cos(a) * s, y + Math.sin(a) * s * 0.6, '#5e3818');
  }
  return p;
}

function feltMat(): Pix {
  const { w, h } = STT.felt;
  const p = new Pix(w + 10, h + 12);
  const r = rng(4242);
  // Leder-Wulst rund um den Filz (Knobelteppich), unten mit Schatten
  rrect(p, 1, 3, w + 8, h + 8, 12, '#1e1008');
  rrect(p, 1, 1, w + 8, h + 8, 12, '#4a2612');
  rrect(p, 2, 2, w + 6, h + 5, 11, '#6e3a1c');
  p.hline(14, 2, w - 18, '#8e5028');
  // Filz
  rrect(p, 5, 5, w, h, 9, '#1b5c34');
  p.overlayOn(() => {
    p.speckle(5, 5, w, h, '#20683b', 900, r);
    p.speckle(5, 5, w, h, '#164e2b', 700, r);
  });
  // Steppnaht innen
  const sx = 11;
  const sy = 11;
  const sw = w - 12;
  const sh = h - 12;
  for (let x = sx + 6; x < sx + sw - 6; x++) if (x % 3 !== 0) p.px(x, sy, '#124424').px(x, sy + sh - 1, '#124424');
  for (let y = sy + 6; y < sy + sh - 6; y++) if (y % 3 !== 0) p.px(sx, y, '#124424').px(sx + sw - 1, y, '#124424');
  for (const [ax, ay, dx, dy] of [[sx, sy, 1, 1], [sx + sw - 1, sy, -1, 1], [sx, sy + sh - 1, 1, -1], [sx + sw - 1, sy + sh - 1, -1, -1]] as const) {
    for (let k = 0; k < 6; k++) if (k % 3 !== 0) p.px(ax + dx * (6 - Math.round(Math.sqrt(36 - (6 - k) ** 2))), ay + dy * k, '#124424');
    for (let k = 0; k < 6; k++) if (k % 3 !== 1) p.px(ax + dx * k, ay + dy * (6 - Math.round(Math.sqrt(36 - (6 - k) ** 2))), '#124424');
  }
  return p;
}

// ------------------------------------------------------------------ Hintergrund

export function paintStammtisch(p: Pix) {
  const r = rng(1890);
  // Tapete oben: vergilbt, mit feinem Streifenmuster, zur Decke hin verraucht
  const wall = ['#4a3820', '#55412a', '#5e4a2e', '#665031', '#6c5534'];
  for (let y = 0; y < 46; y++) p.hline(0, y, W, wall[Math.min(wall.length - 1, Math.floor(y / 9))]);
  for (let x = 0; x < W; x += 10) {
    p.vline(x, 0, 46, 'rgba(40,24,10,0.18)');
    for (let y = 4 + ((x / 10) % 2) * 5; y < 46; y += 10) p.px(x + 5, y, 'rgba(255,230,170,0.12)').px(x + 4, y + 1, 'rgba(255,230,170,0.08)');
  }
  p.speckle(0, 0, W, 46, 'rgba(30,18,8,0.25)', 200, r);
  // Bilderleiste + Wandbord
  p.rect(0, 44, W, 5, '#7a4c28').hline(0, 44, W, '#9a6a3a').hline(0, 48, W, '#3a2010');
  p.rect(0, 49, W, 2, 'rgba(20,10,4,0.5)');
  // Holzvertäfelung: Rahmen + Kassetten
  p.rect(0, 51, W, 44, '#5a3519');
  for (let x = -12; x < W; x += 44) {
    const ix = x + 6;
    p.rect(ix, 56, 32, 32, '#4a2a13');
    p.hline(ix, 56, 32, '#33200e').vline(ix, 56, 32, '#33200e');
    p.hline(ix, 87, 32, '#6e4424').vline(ix + 31, 56, 32, '#6e4424');
    p.rect(ix + 4, 60, 24, 24, '#56321a');
    p.hline(ix + 4, 60, 24, '#6e4424').vline(ix + 4, 60, 24, '#6e4424');
    p.hline(ix + 4, 83, 24, '#3a2210').vline(ix + 27, 60, 24, '#3a2210');
    for (let k = 0; k < 4; k++) p.hline(ix + 6 + Math.floor(r() * 10), 63 + Math.floor(r() * 18), 4 + Math.floor(r() * 8), '#4e2c15');
    p.vline(x + 1, 51, 44, '#6a4022');
  }
  // Fußleiste
  p.rect(0, 95, W, 4, '#2e1a0c').hline(0, 95, W, '#4a2c16');
  // Dielen, dunkel
  for (let y = 99; y < H; y += 7) {
    p.rect(0, y, W, 7, (y / 7) % 2 ? '#3a2312' : '#352010');
    p.hline(0, y + 6, W, '#24150a');
    for (let x = Math.floor(r() * 40); x < W; x += 50 + Math.floor(r() * 40)) p.vline(x, y, 6, '#24150a');
  }
  p.speckle(0, 99, W, H - 99, '#442a16', 500, r);

  // Wanddeko: Garderobe (links, Halbdunkel), Vereinsfoto, Wimpel, Geweih, Spielautomat (rechts, Halbdunkel)
  const steinXs = [66, 80, 134, 150, 166, 264, 278, 340, 356, 372, 388];
  steinXs.forEach((x, k) => p.draw(stein(k), x, 34));
  p.draw(coatRack(), 4, 44);
  p.draw(clubPhoto(), 96, 27);
  p.draw(pennant(), 296, 2);
  p.draw(antlers(), 350, 4);
  p.draw(slotMachine(), SLOT.x, SLOT.y);

  // Tisch mit Schatten
  const { cx, cy, rx, ry } = STT;
  p.ellipse(cx + 3, cy + 14, rx + 4, ry + 4, '#1a0f07');
  p.draw(tableTop(), cx - rx - 4, cy - ry - 4);
  const f = STT.felt;
  p.draw(feltMat(), f.x - 5, f.y - 5);

  // Requisiten auf dem Holz (zwischen Filz und Plätzen, wo keine Köpfe sitzen)
  p.draw(stammtischSign(), 149, 56);
  p.draw(ashtray(), ASH_TIP.x - 22, ASH_TIP.y - 4);
  p.draw(coaster(0), 330, 82);
  p.draw(pilsGlass(0.8), 335, 70);
  p.draw(coaster(7), 84, 152);
  p.draw(coaster(0), 92, 122);
  p.draw(pilsGlass(0.45), 97, 110);
  p.draw(coaster(0, 11, 6), 372, 140);
  p.draw(seidel(), 377, 126);
  p.draw(coaster(12, 12, 7), 170, 213);
  p.draw(pencil(), 196, 222);
  p.draw(sticksGlass(), 290, 211);
  p.draw(shotGlass(), 274, 222);
  p.draw(shotGlass(), 312, 224);

  lampLight(p);
}

// ------------------------------------------------------------------ bewegte Teile

/** Hängelampe mit Butzenglas an einer Kette (Ursprung oben = Aufhängepunkt), ragt von oben ins Bild */
export function lampPix(): Pix {
  const top = LAMP.capY - LAMP.pivotY;
  const p = new Pix(56, top + 24);
  const cx = 28;
  const iron = '#2c2622';
  const ironHi = '#5a4c40';
  // Kette
  for (let y = 0; y < top; y++) p.rect(cx - (y % 4 < 2 ? 1 : 0), y, y % 4 < 2 ? 2 : 1, 1, y % 4 === 0 ? ironHi : iron);
  // Deckel
  p.rect(cx - 6, top, 12, 3, iron).hline(cx - 5, top, 10, ironHi);
  // Schirm: Trapez aus getöntem Butzenglas (dunkles Bernstein – die Helligkeit kommt unten raus)
  const sh = 15;
  const halfAt = (j: number) => 9 + Math.round((j / (sh - 1)) * 15);
  for (let j = 0; j < sh; j++) {
    const half = halfAt(j);
    p.rect(cx - half, top + 3 + j, half * 2, 1, '#8e541c');
  }
  // Butzen: runde Scheiben in Reihen, dazwischen Bleisprossen
  for (let row = 0; row < 3; row++) {
    const y = top + 4 + row * 5;
    const half = halfAt(row * 5 + 2);
    for (let x = cx - half + 2; x < cx + half - 3; x += 5) {
      // runde Butze: Plus-Form, heller Kern, Glanzpunkt oben links
      p.rect(x, y + 1, 3, 1, '#c07a2a').rect(x + 1, y, 1, 3, '#c07a2a').px(x + 1, y + 1, '#ffd77a').px(x, y + 1, '#e0a040');
    }
    if (row) p.hline(cx - halfAt(row * 5) + 1, y - 1, halfAt(row * 5) * 2 - 2, '#5a3414');
  }
  // Eisenrippen schräg nach außen
  for (const s of [-1, 1]) for (let j = 0; j < sh; j++) p.px(cx + s * (3 + Math.round(j * 0.5)) - (s > 0 ? 1 : 0), top + 3 + j, iron);
  for (const s of [-1, 1]) for (let j = 0; j < sh; j++) p.px(cx + s * (halfAt(j) - 1), top + 3 + j, iron);
  // Unterer Eisenring + offene Unterseite mit Glühbirne
  const by = top + 3 + sh;
  p.rect(cx - 25, by, 50, 2, iron).hline(cx - 24, by, 48, ironHi);
  p.ellipse(cx, by + 3, 20, 1.8, '#ffe9a0');
  p.ellipse(cx, by + 3, 9, 1.3, '#fffbe8');
  p.outline(OUT);
  return p;
}

/** Lichtkegel (für ADD-Blending): Ursprung oben = Aufhängepunkt, unten weit und schwächer */
export function lightConePix(): Pix {
  const top = LAMP.capY + 20 - LAMP.pivotY;
  const bottom = LAMP.poolY + 10 - LAMP.pivotY;
  const p = new Pix(360, bottom);
  const cx = 180;
  for (let y = top; y < bottom; y++) {
    const t = (y - top) / (bottom - top);
    for (const [w0, w1, a] of [[22, 170, 0.06], [16, 120, 0.06], [10, 70, 0.07]] as const) {
      const half = Math.round(w0 + (w1 - w0) * t);
      const alpha = Math.round(a * (1 - 0.6 * t) * 100) / 100;
      p.rect(cx - half, y, half * 2, 1, `rgba(255,214,140,${alpha})`);
    }
  }
  return p;
}

/** Lichtfleck auf dem Tisch (ADD), in Stufen */
export function lightPoolPix(): Pix {
  const p = new Pix(300, 150);
  for (const [rx, ry, a] of [[148, 72, 0.05], [108, 52, 0.05], [70, 34, 0.06]] as const) p.ellipse(150, 75, rx, ry, `rgba(255,220,150,${a})`);
  return p;
}

/** Rauchschwade: weiche, unregelmäßige Wolke ohne Kontur (Alpha setzt die Szene) */
export function smokePix(seed: number): Pix {
  const p = new Pix(40, 22);
  const r = rng(seed);
  // geschwungenes Band aus weichen Ballen, nach rechts dünner
  for (let k = 0; k < 9; k++) {
    const t = k / 8;
    const x = 6 + t * 28;
    const y = 11 + Math.sin(t * Math.PI * 1.6 + seed) * 4;
    const rad = 5.5 - t * 3 + r() * 1.5;
    p.ellipse(x, y, rad, rad * 0.75, '#b9b0a2');
  }
  for (let k = 0; k < 5; k++) {
    const t = r() * 0.7;
    p.ellipse(6 + t * 28, 10 + Math.sin(t * Math.PI * 1.6 + seed) * 4, 2 + r() * 2, 1.5 + r(), '#d8d0c2');
  }
  return p;
}

/** Kleines Rauchwölkchen aus dem Aschenbecher */
export function puffPix(): Pix {
  const p = new Pix(8, 6);
  p.ellipse(4, 3, 3.5, 2.4, '#c9c0b2');
  p.ellipse(3.5, 2.5, 1.8, 1.2, '#e2dace');
  return p;
}

/** Abdunkeln rund um den Tisch beim Aufdecken (alles außer der Mitte), gestuft mit Dithering */
export function tensionPix(): Pix {
  const p = new Pix(W, H);
  const img = p.g.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - STT.cx) / 150;
      const dy = (y - STT.cy + 6) / 82;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const a = Math.max(0, Math.min(0.78, (dist - 0.78) * 0.9));
      const q = a / 0.13;
      const fl = Math.floor(q);
      const aq = (q - fl > BAYER[y & 3][x & 3] ? fl + 1 : fl) * 0.13;
      const i = (y * W + x) * 4;
      d[i] = 10;
      d[i + 1] = 5;
      d[i + 2] = 2;
      d[i + 3] = Math.round(Math.min(1, aq) * 255);
    }
  }
  p.g.putImageData(img, 0, 0);
  return p;
}
