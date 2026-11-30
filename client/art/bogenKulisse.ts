/**
 * Bogen-Arena: Kulissen und Kachel-Grafik der beiden Arenen (480 × 270, Arena ab y = AY).
 *
 * - „Burgruine im Nebel“ (interne ID `pool`): moosiger Bruchstein mit Efeu, Fackeln an den Mauern,
 *   Turmstumpf mit Fahnenresten, Kapellengiebel, Mond hinter Schleierwolken, Burggraben im Nebel.
 * - „Baumhaus-Dorf“ (interne ID `dach`): Stämme, Äste und Bretterböden in den Baumkronen, Hängestege an Seilen,
 *   Laternen, Abendsonne durchs Laub, Hütten und Hängebrücken im Hintergrund, Waldboden tief unten im Dunst.
 *
 * Die IDs stammen noch aus der Strand-Zeit und bleiben, damit Server, Bots und Tests unverändert laufen.
 * Ebenen für die Parallax: far (Himmel), mid (Kulisse), near (Kacheln – Geometrie aus `shared/bogen.ts`).
 * Flackernde Flammen, schaukelnde Laternen, Nebel, Blätter und Glühwürmchen setzt `client/host/bogenAmbient.ts`
 * drauf; die Lichtpunkte dafür liefert `bogenLights()`.
 */
import { type BgLayer, Pix, bgLayers, rng, shade } from './pix';
import { paintSky } from './ground';
import { BOGEN, BOGEN_STAGES, type BogenStage, bogenTile } from '../../shared/bogen';

const T = BOGEN.TILE;
const AY = BOGEN.AY;
const COLS = BOGEN.COLS;
const ROWS = BOGEN.ROWS;
const W = 480;
const H = 270;

type StageId = BogenStage['id'];

/** Bild einer Arena – `layer` = Parallax-Ebene (far Himmel, mid Kulisse, near Kacheln) oder alles */
export function bogenBackdrop(stage: number, layer: BgLayer = 'all'): Pix {
  const p = new Pix(W, H);
  const st = BOGEN_STAGES[stage];
  const L = bgLayers(layer);
  if (st.id === 'pool') {
    if (L.far) burgFar(p);
    if (L.mid) p.draw(own(burgMid), 0, 0);
    if (L.near) p.draw(burgTiles(st.tiles), 0, 0);
  } else {
    if (L.far) baumFar(p);
    if (L.mid) p.draw(own(baumMid), 0, 0);
    if (L.near) p.draw(baumTiles(st.tiles), 0, 0);
  }
  return p;
}

/** Ebene auf eigenem Bild malen (Öffnungen in der Kulisse sollen den Himmel darunter nicht löschen) */
function own(paint: (p: Pix) => void): Pix {
  const m = new Pix(W, H);
  paint(m);
  return m;
}

// ================================================================== Lichter (für das Ambient der Szene)

export interface BogenLight {
  x: number;
  y: number;
  kind: 'torch' | 'lantern';
}

/**
 * Fackeln (Burgruine: Fußpunkt der Flamme, an einer Mauer) bzw. Laternen (Baumhaus: Aufhängepunkt an der
 * Unterkante von Ast, Hütte oder Steg). Passen zur Geometrie in `shared/bogen.ts` – Punkte, die dort nicht
 * mehr an einer Mauer/Unterkante liegen, fallen weg.
 */
const LIGHTS: Record<StageId, [number, number][]> = {
  pool: [[10, 76], [470, 76], [10, 206], [470, 206], [205, 238], [275, 238]],
  dach: [[60, 31], [420, 31], [160, 141], [320, 141], [240, 91], [240, 186]],
};

export function bogenLights(stage: number): BogenLight[] {
  const st = BOGEN_STAGES[stage];
  const at = (x: number, y: number) => bogenTile(st.tiles, Math.floor(x / T), Math.floor((y - AY) / T));
  if (st.id === 'pool') return LIGHTS.pool.filter(([x, y]) => at(x, y) === '#').map(([x, y]) => ({ x, y, kind: 'torch' }));
  return LIGHTS.dach.filter(([x, y]) => at(x, y - 3) !== '.' && at(x, y + 4) === '.').map(([x, y]) => ({ x, y, kind: 'lantern' }));
}

// ================================================================== Helfer

/** Bild waagerecht kachelbar einsetzen (ragt es über einen Rand, auch auf der anderen Seite) */
function drawWrap(p: Pix, img: Pix, x: number, y: number, flip = false) {
  p.draw(img, x, y, flip);
  if (x < 0) p.draw(img, x + W, y, flip);
  if (x + img.w > W) p.draw(img, x - W, y, flip);
}

/** Kreis waagerecht kachelbar */
function discWrap(p: Pix, x: number, y: number, r: number, c: string) {
  for (const o of [-W, 0, W]) if (x + o + r >= 0 && x + o - r < W) p.disc(x + o, y, r, c);
}

/** Kachelbare Hügel-/Wipfelkante: y = base − Σ amp·sin(2π·k·x/480 + ph), darunter gefüllt */
function ridge(p: Pix, base: number, col: string, waves: [number, number, number][], bottom = H) {
  for (let x = 0; x < W; x++) {
    let y = base;
    for (const [amp, k, ph] of waves) y -= amp * Math.sin((2 * Math.PI * k * x) / W + ph);
    p.vline(x, Math.round(y), bottom - Math.round(y), col);
  }
}

/** Reihe aus Baumkronen (kachelbar); `rim` = Lichtkante oben links */
function crowns(p: Pix, base: number, n: number, rMin: number, rMax: number, col: string, seed: number, rim?: string) {
  const r = rng(seed);
  const step = W / n;
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const rr = rMin + r() * (rMax - rMin);
    blobs.push([i * step + r() * step * 0.7, base - rr * (0.25 + r() * 0.55), rr]);
  }
  if (rim) for (const [x, y, rr] of blobs) discWrap(p, x - 1, y - 1, rr, rim);
  for (const [x, y, rr] of blobs) discWrap(p, x, y, rr, col);
  p.rect(0, Math.round(base), W, H - Math.round(base), col);
}

/** Senkrechter Farbverlauf als halbtransparente Linien (Nebel, Dunst) */
function haze(p: Pix, y0: number, y1: number, rgb: string, a0: number, a1: number, only = false) {
  const paint = () => {
    for (let y = y0; y < y1; y++) p.hline(0, y, W, `rgba(${rgb},${(a0 + ((y - y0) / Math.max(1, y1 - y0)) * (a1 - a0)).toFixed(3)})`);
  };
  if (only) p.overlayOn(paint);
  else paint();
}

const hash = (a: number, b: number) => {
  let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};

/** Kachel-Raster mit Abfragen (ohne Wrap für Läufe, mit Wrap für Nachbarn wie beim Spiel) */
function grid(tiles: string) {
  const raw = (c: number, r: number) => (c >= 0 && r >= 0 && c < COLS && r < ROWS ? tiles[r * COLS + c] : '.');
  const at = (c: number, r: number) => bogenTile(tiles, c, r);
  const run = (c: number, r: number, dc: number, dr: number, ch = '#') => {
    let n = 0;
    while (raw(c + dc * n, r + dr * n) === ch) n++;
    return n;
  };
  return {
    raw,
    at,
    run,
    hRun: (c: number, r: number) => run(c, r, -1, 0) + run(c, r, 1, 0) - 1,
    vRun: (c: number, r: number) => run(c, r, 0, -1) + run(c, r, 0, 1) - 1,
    /** Freie Kanten (oben/unten am Arena-Rand nie: dort liegt HUD bzw. Bildrand) */
    free(c: number, r: number) {
      return {
        top: r > 0 && raw(c, r - 1) !== '#',
        bottom: r < ROWS - 1 && raw(c, r + 1) !== '#',
        left: at(c - 1, r) !== '#',
        right: at(c + 1, r) !== '#',
      };
    },
    each(fn: (c: number, r: number, ch: string) => void) {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) fn(c, r, tiles[r * COLS + c]);
    },
  };
}
type Grid = ReturnType<typeof grid>;

/** Seil/Kette über einem Steg-Ende: nächste feste Kachel darüber (höchstens `max` Reihen), sonst null */
function anchorAbove(g: Grid, c: number, r: number, max: number): number | null {
  for (let k = 1; k <= max && r - k >= 0; k++) {
    const ch = g.raw(c, r - k);
    if (ch === '#') return AY + (r - k + 1) * T;
    if (ch === '=') return null;
  }
  return null;
}

// ================================================================== Burgruine im Nebel

const BURG_OUT = '#121817';

function burgFar(p: Pix) {
  const r = rng(5101);
  paintSky(p, 0, 0, W, 214, ['#0e151a', '#121c22', '#18252a', '#203030', '#2a3d39', '#364b43']);
  p.rect(0, 214, W, H - 214, '#2b3b36');
  // wenige, matte Sterne
  for (let i = 0; i < 40; i++) p.px(r() * W, 22 + r() * 100, r() < 0.25 ? '#d3dfcf' : r() < 0.6 ? '#8a9e92' : '#5d7268');
  // Mond mit Hof
  const mx = 420;
  const my = 58;
  p.disc(mx, my, 40, 'rgba(190,215,195,0.04)');
  p.disc(mx, my, 29, 'rgba(200,222,200,0.06)');
  p.disc(mx, my, 20, 'rgba(214,232,212,0.09)');
  p.disc(mx, my, 13, '#c6d2c0');
  p.disc(mx - 1, my - 1, 12, '#dfe8d6');
  p.disc(mx - 3, my - 3, 6, '#edf3e6');
  p.disc(mx + 4, my + 3, 2.4, '#c4cfbd').disc(mx - 5, my + 4, 1.6, '#cad4c3').disc(mx + 2, my - 5, 1.4, '#cfd9c8');
  // Schleierwolken: eine zieht quer über den Mond
  wisps(p, [[410, 66, 150, 5101], [120, 44, 170, 5102], [268, 92, 120, 5103], [40, 104, 90, 5104]]);
  // Ferne Hügel mit einer winzigen Turm-Silhouette, Dunst darüber
  ridge(p, 182, '#1f2d2a', [[7, 2, 0.4], [3, 5, 1.9], [1.5, 13, 0.7]]);
  p.rect(136, 150, 10, 22, '#1f2d2a').rect(134, 148, 3, 3, '#1f2d2a').rect(140, 147, 3, 4, '#1f2d2a').rect(145, 149, 2, 3, '#1f2d2a');
  ridge(p, 198, '#1a2624', [[5, 3, 2.2], [2.5, 7, 0.3], [1, 17, 1.1]]);
  haze(p, 140, 214, '150,180,165', 0, 0.2);
}

/** Wolkenbänder: flach, unten dunkel, Oberkante vom Mond beleuchtet */
function wisps(p: Pix, list: [number, number, number, number][]) {
  for (const [cx, cy, w, seed] of list) {
    const r = rng(seed);
    const c = new Pix(w + 20, 22);
    const blobs: [number, number, number, number][] = [];
    const n = Math.max(3, Math.round(w / 22));
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      blobs.push([10 + t * w, 12 - Math.sin(t * Math.PI) * (2 + r() * 3), 10 + r() * 12, 2.5 + r() * 2.5]);
    }
    for (const [x, y, rx, ry] of blobs) c.ellipse(x, y, rx, ry, '#26343a');
    c.overlayOn(() => {
      for (const [x, y, rx, ry] of blobs) c.ellipse(x + 2, y - ry * 0.7, rx * 0.8, ry * 0.45, '#4a5d5a');
      for (const [x, y, rx] of blobs) c.hline(x - rx * 0.5, y + 2, rx, '#1d2a2e');
    });
    drawWrap(p, c, cx - w / 2 - 10, cy - 12);
  }
}

/** Mauerwerk zwischen x0…x1 von `top(x)` bis `bottom` (Steinreihen versetzt, leicht gefleckt) */
function masonry(p: Pix, x0: number, x1: number, top: (x: number) => number, bottom: number, pal: { base: string; light: string; dark: string; mortar: string }, seed: number) {
  for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
    for (let y = Math.round(top(x)); y < bottom; y++) {
      const course = Math.floor(y / 6);
      const off = course % 2 ? 7 : 0;
      const bx = Math.floor((x + off) / 14);
      const cx = (x + off) % 14;
      const cy = y % 6;
      let col: string;
      if (cy === 5 || cx === 13) col = pal.mortar;
      else {
        const h = hash(bx + seed, course);
        col = h % 5 === 0 ? pal.dark : h % 7 === 0 ? pal.light : pal.base;
        if (cy === 0 && h % 3) col = shade(col, 1.08);
      }
      p.px(x, y, col);
    }
  }
}

/** Zackige Bruchkante aus Stützpunkten (x, y) – lineare Strecken plus etwas Bröckeln */
function brokenEdge(points: [number, number][], seed: number, calm: [number, number][] = []): (x: number) => number {
  const r = rng(seed);
  const noise = Array.from({ length: W + 1 }, () => (r() < 0.35 ? Math.floor(r() * 3) : 0));
  return (x: number) => {
    let i = 0;
    while (i < points.length - 2 && x > points[i + 1][0]) i++;
    const [xa, ya] = points[i];
    const [xb, yb] = points[i + 1];
    const t = Math.max(0, Math.min(1, (x - xa) / Math.max(1, xb - xa)));
    const base = ya + (yb - ya) * t;
    const still = calm.some(([a, b]) => x >= a && x < b);
    return base + (still ? 0 : noise[Math.max(0, Math.min(W, Math.round(x)))]);
  };
}

const WALL_BACK = { base: '#34413c', light: '#3d4b45', dark: '#2c3834', mortar: '#232d2a' };
const WALL_NEAR = { base: '#405049', light: '#4a5b53', dark: '#36443e', mortar: '#28322f' };

function burgMid(p: Pix) {
  const r = rng(5201);
  // 1) Hintere Ringmauer: Zinnen links/rechts (kachelbar), dazwischen eingestürzt bzw. hohe Saalwand
  const back = brokenEdge(
    [[0, 150], [40, 150], [96, 150], [104, 166], [116, 178], [150, 184], [164, 176], [172, 132], [178, 118], [302, 118], [312, 140], [326, 160], [380, 166], [404, 160], [430, 150], [480, 150]],
    5202,
    [[0, 40], [430, 480]],
  );
  masonry(p, 0, W, back, H, WALL_BACK, 11);
  // Zinnen (alle 12 px, manche abgebrochen) auf den intakten Stücken
  for (let x = 0; x < W; x += 12) {
    const t = back(x);
    if (t > 152 && !(x >= 178 && x < 300)) continue;
    const h = hash(x, 7) % 6;
    if ((x >= 178 && x < 300 && h < 3) || (t <= 150 && h === 0 && x > 40 && x < 430)) continue;
    const mh = x >= 178 && x < 300 ? 3 + (h % 3) : 5;
    p.rect(x + 2, t - mh, 6, mh, WALL_BACK.base).hline(x + 2, t - mh, 6, WALL_BACK.light);
  }
  // Moos auf der Mauerkrone
  for (let x = 0; x < W; x++) {
    const t = Math.round(back(x));
    p.px(x, t, hash(x, 3) % 3 ? '#3a5733' : '#2f4a2b');
    if (hash(x, 5) % 4 === 0) p.px(x, t + 1, '#2f4a2b');
  }
  // Rundbogenfenster in der Saalwand (Himmel scheint durch)
  for (const wx of [194, 264]) archHole(p, wx, 136, 22, 46, '#4b5b54');
  // Durchbruch in der eingestürzten Mauer (Geröll)
  for (let i = 0; i < 26; i++) {
    const x = 98 + r() * 64;
    const y = back(x) + 2 + r() * 10;
    p.rect(x, y, 2 + r() * 4, 2 + r() * 2, r() < 0.5 ? '#46554e' : '#2c3834');
  }

  // 2) Kahler, knorriger Baum in der Mauerlücke
  deadTree(p, 132, 186, 5203);

  // 3) Großer Turmstumpf links mit Fahnenresten
  const towerTop = brokenEdge([[30, 56], [46, 50], [58, 47], [62, 58], [70, 64], [76, 76], [84, 82], [94, 96]], 5204);
  masonry(p, 30, 94, towerTop, H, WALL_NEAR, 23);
  for (let y = Math.round(towerTop(30)); y < H; y++) p.px(30, y, '#232c29').px(31, y, '#2c3733');
  for (let y = Math.round(towerTop(93)); y < H; y++) p.px(93, y, '#56665d');
  for (let x = 30; x < 94; x++) p.px(x, Math.round(towerTop(x)), '#58695f');
  // Schießscharten und ein eingebrochenes Fenster
  p.rect(48, 84, 3, 13, '#121918').rect(72, 156, 3, 13, '#121918').rect(46, 196, 3, 12, '#121918');
  p.rect(54, 114, 18, 26, '#111817');
  p.disc(63, 114, 9, '#111817');
  p.rect(54, 138, 18, 2, '#56665d');
  for (const [x, y] of [[55, 128], [68, 120], [70, 133]]) p.rect(x, y, 3, 2, '#3a4842');
  // Fahnenstange mit zerfetzter Fahne (verblichenes Oliv)
  p.vline(44, 24, 28, '#2a201a').px(44, 23, '#8a8a7a');
  flagRags(p, 45, 26);
  // Efeuvorhang am Turm
  ivyCurtain(p, 31, 54, 30, 120, 5205);
  ivyCurtain(p, 76, 80, 16, 60, 5206);

  // 4) Kapellenruine rechts: Giebel mit leerem Spitzbogenfenster
  const gable = brokenEdge([[312, 120], [318, 98], [347, 60], [352, 64], [358, 74], [364, 90], [372, 104], [382, 112]], 5207);
  masonry(p, 312, 382, gable, H, WALL_NEAR, 31);
  for (let y = Math.round(gable(381)); y < H; y++) p.px(381, y, '#56665d');
  for (let x = 312; x < 382; x++) p.px(x, Math.round(gable(x)), '#58695f');
  pointedWindow(p, 347, 82, 22, 70);
  ivyCurtain(p, 313, 104, 10, 80, 5208);

  // 5) Turmstumpf rechts
  const stump = brokenEdge([[420, 128], [432, 122], [446, 126], [456, 136], [470, 140], [480, 150]], 5209);
  masonry(p, 418, 468, stump, H, WALL_NEAR, 41);
  for (let x = 418; x < 468; x++) p.px(x, Math.round(stump(x)), '#58695f');
  p.rect(440, 160, 3, 12, '#121918');
  ivyCurtain(p, 450, 132, 14, 70, 5210);

  // 6) Burggraben: dunkles Wasser mit Mondspiegelung, Uferkante, Schilf
  p.rect(0, 244, W, 2, '#26302d');
  for (let y = 246; y < H; y++) p.hline(0, y, W, y < 252 ? '#141e1e' : '#101818');
  for (let i = 0; i < 70; i++) p.hline(r() * W, 248 + r() * 20, 2 + r() * 5, r() < 0.7 ? '#24332f' : '#3b4d47');
  for (let y = 248; y < H; y += 2) p.hline(412 + Math.round(Math.sin(y * 1.7) * 3), y, 6 + (y % 3) * 2, '#55685f');
  for (let i = 0; i < 18; i++) {
    const x = r() * W;
    const h = 4 + r() * 7;
    p.vline(x, 246 - h, h, '#1b2622').px(x + 1, 246 - h + 1, '#2b3a32');
  }

  // 7) Nebel: Bodennebel über dem Graben, dünner Schleier auf halber Höhe – und alles leicht zurückgenommen
  haze(p, 0, H, '8,14,14', 0.2, 0.2, true);
  haze(p, 196, 246, '160,186,172', 0, 0.3, true);
  haze(p, 246, H, '160,186,172', 0.3, 0.38, true);
  haze(p, 118, 134, '150,176,164', 0, 0.07, true);
  haze(p, 134, 150, '150,176,164', 0.07, 0, true);
}

/** Rundbogen-Öffnung (durchsichtig) mit heller Laibung */
function archHole(p: Pix, x: number, y: number, w: number, h: number, frame: string) {
  const R = w / 2;
  const cx = x + R;
  const row = (yy: number, grow: number) => {
    const dy = y + R - yy;
    const half = dy > 0 ? Math.sqrt(Math.max(0, (R + grow) ** 2 - dy * dy)) : R + grow;
    return half;
  };
  for (let yy = y - 2; yy < y + h + 2; yy++) {
    const half = row(yy, 2);
    if (yy >= y - 2) p.hline(cx - half, yy, half * 2, frame);
  }
  for (let yy = y; yy < y + h; yy++) {
    const half = row(yy, 0);
    p.g.clearRect(Math.round(cx - half), yy, Math.round(half * 2), 1);
  }
  // Sims unten
  p.rect(x - 3, y + h, w + 6, 2, frame);
}

/** Spitzbogenfenster ohne Glas: Maßwerk-Reste, Himmel scheint durch */
function pointedWindow(p: Pix, cx: number, top: number, w: number, h: number) {
  const R = w * 0.75;
  const half = (yy: number) => {
    const dy = top + R - yy;
    if (dy <= 0) return w / 2;
    // zwei Kreisbögen, deren Mittelpunkte auf der Gegenseite liegen
    const off = R - w / 2;
    return Math.max(0, Math.sqrt(Math.max(0, R * R - dy * dy)) - off);
  };
  for (let yy = top - 3; yy < top + h + 2; yy++) {
    const hw = yy < top ? 0 : half(yy) + 2;
    if (hw > 0) p.hline(cx - hw, yy, hw * 2, '#56665d');
  }
  for (let yy = top; yy < top + h; yy++) {
    const hw = half(yy);
    if (hw > 0) p.g.clearRect(Math.round(cx - hw), yy, Math.round(hw * 2), 1);
  }
  // Y-Maßwerk: Mittelpfosten gabelt sich oben in zwei Spitzbögen (unten abgebrochen)
  for (let k = 0; k < 9; k++) p.px(cx - 1 - k, top + 22 - k * 1.3, '#56665d').px(cx + k, top + 22 - k * 1.3, '#56665d');
  p.rect(cx - 1, top + 22, 2, 26, '#56665d');
  p.rect(cx - 1, top + 48, 2, 3, '#4b5b54').px(cx, top + 51, '#4b5b54');
  p.rect(cx - w / 2 - 3, top + h, w + 6, 3, '#56665d');
}

/** Kahler Baum (Silhouette) mit Fußpunkt x/y */
function deadTree(p: Pix, x: number, y: number, seed: number) {
  const r = rng(seed);
  const col = '#151e1c';
  const branch = (bx: number, by: number, ang: number, len: number, w: number, depth: number) => {
    let cx = bx;
    let cy = by;
    for (let i = 0; i < len; i++) {
      cx += Math.cos(ang);
      cy += Math.sin(ang);
      ang += (r() - 0.5) * 0.25;
      p.rect(cx - w / 2, cy, Math.max(1, w), 1, col);
    }
    if (depth <= 0) return;
    const n = depth > 1 ? 2 : 2 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) branch(cx, cy, ang + (k % 2 ? 1 : -1) * (0.35 + r() * 0.5), len * (0.5 + r() * 0.25), Math.max(1, w - 1.4), depth - 1);
  };
  branch(x, y, -Math.PI / 2 - 0.1, 44, 5, 3);
}

/** Zerfetzte Fahne an der Stange (Fahnenreste) */
function flagRags(p: Pix, x: number, y: number) {
  const f = new Pix(18, 24);
  for (let i = 0; i < 16; i++) {
    const len = 10 + Math.round(Math.sin(i * 1.3) * 3 + (i % 4 === 1 ? -4 : 0) + (i > 11 ? -3 : 0));
    const sag = Math.round(Math.sin(i / 4) * 1.5);
    f.vline(i, sag + 1, len, i % 5 === 3 ? '#5a5232' : '#6e6638');
    f.px(i, sag + len + 1, '#4e4a2e');
  }
  // verblichenes Wappen (Ring) und Löcher
  f.disc(7, 7, 3, '#8f875a');
  f.disc(7, 7, 1.5, '#6e6638');
  f.g.clearRect(11, 4, 2, 2);
  f.g.clearRect(3, 10, 1, 2);
  f.hline(0, 1, 16, '#827a48');
  f.outline(BURG_OUT);
  p.draw(f, x - 1, y - 1);
}

/** Efeuvorhang: Ranken hängen von oben herab (x…x+w, ab y0, bis maxLen) */
function ivyCurtain(p: Pix, x: number, y0: number, w: number, maxLen: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < w; i += 2) {
    const len = maxLen * (0.25 + r() * 0.75) * (1 - Math.abs(i - w / 2) / w);
    for (let j = 0; j < len; j++) {
      const xx = x + i + Math.round(Math.sin((j + i) / 5));
      p.px(xx, y0 + j, j % 4 === 0 ? '#3f6232' : '#22381f');
      if (j % 3 === 1) p.px(xx + (j % 2 ? 1 : -1), y0 + j, r() < 0.5 ? '#2e4a28' : '#3f6232');
    }
  }
}

// ---------------------------------------------------------------- Kacheln: Bruchstein, Moos, Efeu, Holzbohlen

const STONE = ['#7a8378', '#737c71', '#818a7e', '#6b746a', '#778175'];

function burgTiles(tiles: string): Pix {
  const g = grid(tiles);
  const t = new Pix(W, H);

  // 1) Quader (Muster in absoluten Koordinaten, damit Blöcke nahtlos ineinanderlaufen)
  g.each((c, row, ch) => {
    const x0 = c * T;
    const y0 = AY + row * T;
    if (ch === '#') {
      for (let j = 0; j < T; j++) {
        for (let i = 0; i < T; i++) {
          const X = x0 + i;
          const Y = row * T + j;
          const course = Math.floor(Y / 5);
          const cy = Y % 5;
          const off = course % 2 ? 6 : 0;
          const bx = Math.floor((X + off) / 12);
          const cx = (X + off) % 12;
          let col: string;
          if (cy === 4 || cx === 11) col = '#4a524b';
          else {
            const h = hash(bx, course);
            col = STONE[h % STONE.length];
            if (cy === 0 || cx === 0) col = shade(col, 1.1);
            else if (cy === 3) col = shade(col, 0.92);
            if (h % 11 === 0 && (i * 7 + j * 3 + h) % 6 === 0) col = '#5c655b';
          }
          t.px(X, y0 + j, col);
        }
      }
      const f = g.free(c, row);
      if (f.left) t.vline(x0, y0, T, '#646d63');
      if (f.right) t.vline(x0 + T - 1, y0, T, '#545c54');
      if (f.bottom) t.hline(x0, y0 + T - 2, T, '#4b534c').hline(x0, y0 + T - 1, T, '#3a413b');
      // Risse
      if (hash(c, row) % 9 === 0) {
        let cx = x0 + 2 + (hash(row, c) % 6);
        for (let k = 0; k < 6; k++) {
          t.px(cx, y0 + 2 + k, '#454d46');
          cx += hash(c + k, row) % 3 === 0 ? 1 : 0;
        }
      }
    } else if (ch === '=') {
      // Alte Holzbohle mit Eisenbändern
      const l = g.at(c - 1, row) !== '=';
      const rr = g.at(c + 1, row) !== '=';
      t.rect(x0, y0, T, 4, '#6c5840');
      t.hline(x0, y0, T, '#8d7658');
      t.hline(x0, y0 + 3, T, '#4a3b2b');
      for (let i = 0; i < T; i++) if (hash(x0 + i, 9) % 5 === 0) t.px(x0 + i, y0 + 1 + (hash(i, x0) % 2), '#5a4834');
      for (let i = 0; i < T; i++) {
        const X = x0 + i;
        if (X % 16 < 2) {
          t.vline(X, y0, 4, '#3b3f40');
          if (X % 16 === 0) t.px(X, y0 + 1, '#7e8486');
        }
      }
      if (l) t.g.clearRect(x0, y0 + 3, 1, 1);
      if (rr) t.g.clearRect(x0 + T - 1, y0, 1, 1);
    }
  });

  // 2) Moos auf allen Oberkanten (mit Tropfen), Ecken abgebrochen
  g.each((c, row, ch) => {
    if (ch !== '#') return;
    const f = g.free(c, row);
    const x0 = c * T;
    const y0 = AY + row * T;
    if (f.top) {
      for (let i = 0; i < T; i++) {
        const X = x0 + i;
        const d = 2 + (hash(X, 1) % 2) + (hash(X, 2) % 7 === 0 ? 2 : 0);
        t.vline(X, y0, d, '#4d7135');
        t.px(X, y0, hash(X, 4) % 3 ? '#77a046' : '#8db552');
        t.px(X, y0 + d - 1, '#3b5a2a');
      }
    }
    // abgebrochene Ecken: Ruine statt sauberer Kanten
    if (f.top && f.left) t.g.clearRect(x0, y0, 2, 1), t.g.clearRect(x0, y0 + 1, 1, 1);
    if (f.top && f.right) t.g.clearRect(x0 + T - 2, y0, 2, 1), t.g.clearRect(x0 + T - 1, y0 + 1, 1, 1);
    if (f.bottom && f.left && hash(c, row) % 2) t.g.clearRect(x0, y0 + T - 1, 2, 1);
  });

  // 3) Zugemauertes Torbogen-Relief im Mittelblock + Kletter-Efeu an Mauern
  sealedArch(t, g, 240, AY + 240, 26, 32);
  for (const [c, r0, len] of [[0, 3, 5], [47, 16, 7], [0, 21, 3], [46, 1, 2], [19, 20, 3], [28, 21, 2]] as [number, number, number][]) {
    if (g.raw(c, r0) === '#') climbIvy(t, c * T + 2, AY + r0 * T, len * T, 5300 + c * 31 + r0);
  }
  // kleine Grasbüschel auf den Mauerkronen
  g.each((c, row, ch) => {
    if (ch !== '#' || !g.free(c, row).top) return;
    for (let i = 1; i < T - 1; i++) if (hash(c * T + i, row) % 13 === 0) t.px(c * T + i, AY + row * T - 1, '#86b04e');
  });

  t.outline(BURG_OUT);

  // 4) Nach der Kontur: hängender Efeu, Ketten, Fackelhalter (dünn, ohne Kontur)
  g.each((c, row, ch) => {
    if (ch !== '#' || !g.free(c, row).bottom) return;
    if (hash(c, row * 7) % 4 !== 0) return;
    const x = c * T + 2 + (hash(row, c) % 6);
    const len = 4 + (hash(c, row) % (row === 0 ? 14 : 8));
    const y = AY + (row + 1) * T + 1;
    for (let j = 0; j < len; j++) {
      const xx = x + Math.round(Math.sin(j / 3) * 0.8);
      t.px(xx, y + j, '#2c4628');
      if (j % 3 === 1) t.px(xx + (j % 2 ? 1 : -1), y + j, '#4f7a3a');
    }
    t.px(x, y + len, '#5f9146');
  });
  g.each((c, row, ch) => {
    if (ch !== '=') return;
    const l = g.at(c - 1, row) !== '=';
    const rr = g.at(c + 1, row) !== '=';
    if (!l && !rr) return;
    const top = anchorAbove(g, c, row, 8);
    if (top === null) return;
    const x = c * T + (l ? 2 : T - 3);
    chain(t, x, top, AY + row * T);
  });
  for (const lt of bogenLights(BOGEN_STAGES.findIndex((s) => s.id === 'pool'))) torchHolder(t, lt.x, lt.y);
  return t;
}

/** Kette von der Decke bis zum Steg */
function chain(p: Pix, x: number, y0: number, y1: number) {
  for (let y = y0; y < y1; y++) {
    const k = (y - y0) % 4;
    if (k === 0) p.rect(x, y, 2, 1, '#2b3030');
    else if (k === 1 || k === 2) p.px(x, y, '#2b3030').px(x + 1, y, k === 1 ? '#7b8283' : '#525859');
    else p.px(x + 1, y, '#2b3030');
  }
  p.rect(x - 1, y0, 4, 1, '#2b3030');
}

/** Zugemauerter Torbogen (Relief im Stein): helle Bogensteine, dunkleres Füllmauerwerk */
function sealedArch(t: Pix, g: Grid, cx: number, bottom: number, w: number, h: number) {
  const solid = (x: number, y: number) => g.raw(Math.floor(x / T), Math.floor((y - AY) / T)) === '#';
  if (!solid(cx - w / 2 - 3, bottom - 1) || !solid(cx + w / 2 + 3, bottom - 1) || !solid(cx, bottom - h)) return;
  const R = w / 2;
  const cy = bottom - h + R;
  for (let y = bottom - h - 3; y < bottom; y++) {
    for (let x = cx - R - 3; x < cx + R + 3; x++) {
      const dx = x + 0.5 - cx;
      const dy = Math.min(0, y + 0.5 - cy);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= R) {
        const course = Math.floor(y / 4);
        const mortar = y % 4 === 3 || (x + (course % 2) * 4) % 8 === 7;
        t.px(x, y, mortar ? '#3e4640' : hash(Math.floor(x / 8), course) % 3 ? '#59625a' : '#535c54');
      } else if (d <= R + 3) {
        const seg = Math.floor(Math.atan2(dy, dx) * 4);
        t.px(x, y, d > R + 2 ? '#4a524b' : seg % 2 ? '#959e90' : '#88917f');
      }
    }
  }
  // Schlussstein
  t.rect(cx - 2, bottom - h - 3, 4, 4, '#a3ab9c').hline(cx - 2, bottom - h - 3, 4, '#b8c0ae');
}

/** Kletternder Efeu an einer Mauer: Ranke mit Blattbüscheln */
function climbIvy(t: Pix, x: number, y0: number, len: number, seed: number) {
  const r = rng(seed);
  let xx = x + 3;
  for (let y = y0; y < y0 + len; y++) {
    xx += r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0;
    xx = Math.max(x, Math.min(x + 6, xx));
    t.px(xx, y, '#2c4628');
    if ((y - y0) % 3 === 0) {
      const side = r() < 0.5 ? -1 : 1;
      t.px(xx + side, y, '#4f7a3a').px(xx + side * 2, y, '#5f9146').px(xx + side, y + 1, '#3f6232');
    }
  }
}

/** Fackelhalter an der Mauer (Flamme setzt die Szene drauf), warmer Lichtschein auf den Steinen */
function torchHolder(t: Pix, x: number, y: number) {
  t.overlayOn(() => {
    t.disc(x, y - 3, 18, 'rgba(255,150,70,0.08)');
    t.disc(x, y - 3, 11, 'rgba(255,170,90,0.12)');
    t.disc(x, y - 2, 6, 'rgba(255,190,110,0.14)');
  });
  t.rect(x - 2, y + 7, 5, 3, '#232727').hline(x - 2, y + 7, 5, '#4a5050');
  t.rect(x - 1, y + 1, 3, 7, '#5c3c22').vline(x - 1, y + 1, 7, '#7a5232');
  t.rect(x - 2, y - 1, 5, 2, '#2e2a26').hline(x - 2, y - 1, 5, '#5a524a');
}

// ================================================================== Baumhaus-Dorf

function baumFar(p: Pix) {
  paintSky(p, 0, 0, W, 200, ['#1d3328', '#304a30', '#62653a', '#b58a42', '#eab55a', '#ffdb8e']);
  p.rect(0, 200, W, H - 200, '#e9b862');
  // tiefe Abendsonne mit weichem Hof
  const sx = 150;
  const sy = 172;
  p.disc(sx, sy, 70, 'rgba(255,226,150,0.10)');
  p.disc(sx, sy, 44, 'rgba(255,232,160,0.14)');
  p.disc(sx, sy, 28, 'rgba(255,240,180,0.20)');
  p.disc(sx, sy, 17, '#ffe7a6');
  p.disc(sx - 2, sy - 2, 11, '#fff4cf');
  // ferne Wipfel im goldenen Dunst
  crowns(p, 192, 30, 9, 17, '#c9a25a', 6101);
  crowns(p, 206, 26, 11, 20, '#a5874a', 6102, '#d8b468');
  crowns(p, 222, 22, 12, 22, '#7f7140', 6103, '#b89a52');
  haze(p, 180, 230, '255,214,140', 0.05, 0.22);
}

/** Hintergrund-Stamm: dunkel, mit Lichtkante zur Sonne (links bzw. rechts) */
function bgTrunk(p: Pix, cx: number, w: number, lightLeft: boolean, seed: number) {
  const r = rng(seed);
  for (let y = 0; y < H; y++) {
    const sway = Math.round(Math.sin(y / 40 + seed) * 2);
    const ww = w + Math.round(Math.max(0, (y - 200) / 12));
    const x0 = Math.round(cx - ww / 2 + sway);
    for (let i = 0; i < ww; i++) {
      const tt = i / (ww - 1);
      const groove = (i + Math.floor(y / 11) * 2 + (y % 7 === 0 ? 1 : 0)) % 6 === 0;
      let col = groove ? '#241f15' : tt < 0.25 ? '#2e2819' : tt > 0.75 ? '#2e2819' : '#383021';
      if (lightLeft ? i <= 1 : i >= ww - 2) col = i === (lightLeft ? 0 : ww - 1) ? '#b0823e' : '#7a5a2c';
      p.px(x0 + i, y, col);
    }
    if (r() < 0.02) p.rect(x0 + 2 + r() * (ww - 6), y, 3, 2, '#1d1911');
  }
}

/** Ast mit Laubbüschel vom Stamm aus */
function bgBranch(p: Pix, x: number, y: number, dx: number, dy: number, seed: number) {
  const n = Math.round(Math.hypot(dx, dy));
  for (let i = 0; i < n; i++) {
    const t = i / n;
    p.rect(x + dx * t, y + dy * t - t * t * 6, Math.max(1, 3 - t * 2), 2, '#2e2819');
  }
  leafClump(p, x + dx, y + dy - 6, 14, seed);
}

/** Laubbüschel (Kugeln aus Blättern, Lichtkante unten links vom Abendlicht) */
function leafClump(p: Pix, x: number, y: number, size: number, seed: number) {
  const r = rng(seed);
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) blobs.push([x + (r() - 0.5) * size * 1.6, y + (r() - 0.5) * size * 0.7, size * (0.35 + r() * 0.35)]);
  for (const [bx, by, br] of blobs) discWrap(p, bx - 1, by + 1, br, '#8a8a3c');
  for (const [bx, by, br] of blobs) discWrap(p, bx, by, br, '#26401f');
  for (const [bx, by, br] of blobs) discWrap(p, bx + br * 0.25, by - br * 0.3, br * 0.55, '#2f4d26');
  for (let i = 0; i < size * 2; i++) {
    const a = r() * Math.PI * 2;
    const d = size * 0.4 + r() * size * 0.5;
    p.px(x + Math.cos(a) * d * 1.3, y + Math.sin(a) * d * 0.6, r() < 0.3 ? '#4e6e30' : '#1d3319');
  }
}

/** Hütte im Hintergrund am Stamm: Bretterwand, Strohdach, erleuchtetes Fenster */
function bgHut(p: Pix, cx: number, y: number, w: number) {
  const x0 = cx - w / 2;
  const h = 24;
  // Plattform + Streben
  p.rect(x0 - 6, y + h, w + 12, 3, '#3a2a1a').hline(x0 - 6, y + h, w + 12, '#6a4a28');
  for (const sx of [x0 - 2, x0 + w + 1]) for (let k = 0; k < 12; k++) p.px(sx + (sx < cx ? k * 0.8 : -k * 0.8), y + h + 3 + k, '#2e2117');
  // Wand
  for (let i = 0; i < w; i++) p.vline(x0 + i, y, h, i % 5 === 0 ? '#3a2818' : i % 5 === 1 ? '#5e4228' : '#4f3721');
  // Dach (Stroh)
  for (let k = 0; k < 14; k++) {
    const hw = w / 2 + 5 - (13 - k) * ((w / 2 + 5) / 14);
    p.hline(cx - hw, y - 14 + k, hw * 2, k % 3 === 0 ? '#6a5a2e' : '#57492a');
  }
  p.hline(x0 - 5, y - 1, w + 10, '#3e3320');
  for (let i = 0; i < w + 10; i += 3) p.vline(x0 - 5 + i, y, 1 + (i % 2), '#57492a');
  // Fenster mit Licht + Tür
  p.rect(x0 + 5, y + 7, 9, 8, '#ffcf6a').rect(x0 + 9, y + 7, 1, 8, '#8a5a2a').hline(x0 + 5, y + 11, 9, '#8a5a2a');
  p.rect(x0 + 6, y + 8, 2, 2, '#fff1bd');
  p.disc(x0 + 9, y + 11, 10, 'rgba(255,200,110,0.10)');
  p.rect(x0 + w - 11, y + 8, 7, h - 8, '#2a1c10');
}

/** Hängebrücke im Hintergrund: Seil oben, Bretter unten (durchhängend), kleine Laternen */
function bgBridge(p: Pix, x0: number, y0: number, x1: number, y1: number, sag: number, lamps: number) {
  const n = Math.round(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag;
    const x = x0 + i;
    // halbtransparent: über hellem Himmel mittelbraun, vor dem Laub dunkel – wirkt weit weg
    p.px(x, y, 'rgba(58,38,20,0.7)');
    if (i % 3 !== 2) p.rect(x, y + 1, 1, 2, 'rgba(70,48,26,0.6)');
    p.px(x, y - 7, 'rgba(58,38,20,0.5)');
    if (i % 12 === 0) p.vline(x, y - 6, 6, 'rgba(58,38,20,0.45)');
  }
  for (let k = 1; k <= lamps; k++) {
    const t = k / (lamps + 1);
    const x = x0 + n * t;
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag - 9;
    p.vline(x, y + 2, 2, 'rgba(58,38,20,0.7)');
    p.disc(x, y + 5, 6, 'rgba(255,200,110,0.14)');
    p.rect(x - 1, y + 3, 3, 4, '#ffcf6a').px(x, y + 4, '#fff1bd');
  }
}

function baumMid(p: Pix) {
  // 1) Mittlere Wipfelreihe (unter dem Dorf)
  crowns(p, 236, 20, 14, 26, '#4c5530', 6201, '#9a8a48');
  // 2) Mächtige Stämme mit Ästen, Laubdach oben
  bgTrunk(p, 66, 22, false, 1);
  bgTrunk(p, 252, 26, true, 2);
  bgTrunk(p, 404, 24, true, 3);
  bgBranch(p, 76, 96, 28, -10, 6202);
  bgBranch(p, 236, 150, -34, -6, 6203);
  bgBranch(p, 266, 70, 30, -12, 6204);
  bgBranch(p, 392, 200, -30, -4, 6205);
  bgBranch(p, 416, 60, 26, -6, 6206);
  // 3) Hütten und Hängebrücken (dunkel, klein – klar Hintergrund)
  bgHut(p, 60, 112, 40);
  bgHut(p, 404, 98, 38);
  bgBridge(p, 76, 52, 238, 48, 10, 3);
  bgBridge(p, 264, 150, 394, 154, 9, 2);
  // 4) Laubdach oben, kachelbar über den Rand
  const r = rng(6207);
  for (let i = 0; i < 16; i++) leafClump(p, (i / 16) * W + r() * 14, 26 + r() * 18, 16 + r() * 8, 6210 + i);
  // 5) Tiefe: unter dem Dorf wird es dunkel, Dunst steigt vom Waldboden auf
  for (let y = 222; y < H; y++) p.overlayOn(() => p.hline(0, y, W, `rgba(18,26,16,${Math.min(0.75, (y - 222) / 48 * 0.75).toFixed(3)})`));
  haze(p, 0, H, '22,30,16', 0.16, 0.16, true);
  haze(p, 214, H, '214,200,150', 0.02, 0.3, true);
}

// ---------------------------------------------------------------- Kacheln: Stämme, Äste, Bretter, Hängestege

type Wood = 'bark' | 'branch' | 'log' | 'hut' | 'crate' | 'plank';

/** Wie sieht diese feste Kachel aus? (nur Grafik – die Kollision bleibt '#') */
function woodKind(g: Grid, c: number, r: number): Wood {
  if (c <= 1 || c >= COLS - 2) return 'bark';
  const h = g.hRun(c, r);
  const down = g.run(c, r, 0, 1);
  const v = g.vRun(c, r);
  const onFloor = r + down - 1 === ROWS - 1;
  const left = g.run(c, r, -1, 0);
  const right = g.run(c, r, 1, 0);
  const touchesWall = c - left + 1 <= 1 || c + right - 1 >= COLS - 2;
  if (v >= 3 && h <= 3) return 'bark';
  if (r === 0) return 'branch';
  if (r === ROWS - 1) return 'plank';
  if (v >= 2 && !onFloor && h >= 4) return 'hut';
  if (v >= 2 && onFloor) return 'crate';
  if (v === 1 && !touchesWall) return 'log';
  return 'plank';
}

function baumTiles(tiles: string): Pix {
  const g = grid(tiles);
  const t = new Pix(W, H);
  const kind = (c: number, r: number) => woodKind(g, c, r);
  const same = (c: number, r: number, k: Wood) => g.raw(c, r) === '#' && kind(c, r) === k;
  /** Ausdehnung des Blocks gleicher Art (für Fenster, Kistenrahmen, Rundung) */
  const extent = (c: number, r: number, k: Wood) => {
    let c0 = c;
    let c1 = c;
    let r0 = r;
    let r1 = r;
    while (same(c0 - 1, r, k)) c0--;
    while (same(c1 + 1, r, k)) c1++;
    while (same(c, r0 - 1, k)) r0--;
    while (same(c, r1 + 1, k)) r1++;
    return { x0: c0 * T, x1: (c1 + 1) * T, y0: AY + r0 * T, y1: AY + (r1 + 1) * T };
  };

  g.each((c, row, ch) => {
    const x0 = c * T;
    const y0 = AY + row * T;
    if (ch === '#') {
      const k = kind(c, row);
      const e = extent(c, row, k);
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) t.px(x0 + i, y0 + j, woodPx(k, x0 + i, y0 + j, e));
      const f = g.free(c, row);
      if (f.bottom) t.hline(x0, y0 + T - 1, T, '#3a2414');
      if (k === 'log' || k === 'branch') {
        // Schnittflächen an freien Enden
        if (f.left) logEnd(t, x0 + 2, y0);
        if (f.right) logEnd(t, x0 + T - 3, y0);
      }
      if (k === 'bark' && f.top) {
        // Baumstumpf: Jahresringe oben
        t.hline(x0, y0, T, '#c79a62').hline(x0, y0 + 1, T, '#a8784a');
        for (let i = 0; i < T; i++) if ((x0 + i) % 4 === 0) t.px(x0 + i, y0 + 1, '#8a5c34');
      }
    } else if (ch === '=') {
      // Hängesteg: einzelne Bretter auf einem Tragseil
      const l = g.at(c - 1, row) !== '=';
      const rr = g.at(c + 1, row) !== '=';
      for (let i = 0; i < T; i++) {
        const X = x0 + i;
        const b = Math.floor(X / 5);
        const gap = X % 5 === 4;
        const base = hash(b, row) % 2 ? '#93603a' : '#8a5935';
        t.vline(X, y0, 4, gap ? '#4a2c17' : base);
        if (!gap) t.px(X, y0, '#b47a48').px(X, y0 + 3, '#6a4123');
        t.px(X, y0 + 4, X % 2 ? '#cdb27a' : '#9c8452');
      }
      if (l) t.rect(x0, y0 + 1, 2, 4, '#cdb27a').px(x0, y0 + 2, '#9c8452');
      if (rr) t.rect(x0 + T - 2, y0 + 1, 2, 4, '#cdb27a').px(x0 + T - 1, y0 + 2, '#9c8452');
    }
  });

  // Hütten: rundes, warm leuchtendes Fenster in der Mitte, Dachkante oben
  const huts = new Set<string>();
  g.each((c, row, ch) => {
    if (ch !== '#' || kind(c, row) !== 'hut') return;
    const e = extent(c, row, 'hut');
    const key = `${e.x0},${e.y0}`;
    if (huts.has(key)) return;
    huts.add(key);
    const cx = Math.round((e.x0 + e.x1) / 2);
    const cy = Math.round((e.y0 + e.y1) / 2) + 1;
    t.disc(cx, cy, 5, '#3a2414');
    t.disc(cx, cy, 4, '#ffcf6a');
    t.rect(cx - 2, cy - 3, 2, 2, '#fff1bd');
    t.vline(cx, cy - 4, 9, '#8a5a2a').hline(cx - 4, cy, 9, '#8a5a2a');
    for (const dx of [-18, 16]) if (cx + dx > e.x0 + 2 && cx + dx < e.x1 - 3) t.rect(cx + dx, cy - 2, 2, 5, '#3a2414');
  });

  // Oberkanten: Moos und ein paar heruntergefallene Blätter; Blätter hängen vom Ast-Dach
  g.each((c, row, ch) => {
    if (ch !== '#') return;
    const f = g.free(c, row);
    const x0 = c * T;
    const y0 = AY + row * T;
    const k = kind(c, row);
    if (f.top && k !== 'bark') {
      for (let i = 0; i < T; i++) {
        const X = x0 + i;
        t.px(X, y0, hash(X, 21) % 3 ? '#6f9a3a' : '#8cb84e');
        if (hash(X, 22) % 3 === 0) t.px(X, y0 + 1, '#4f7a2e');
        if (hash(X, 23) % 17 === 0) t.px(X, y0 - 1, '#8cb84e');
        if (hash(X, 24) % 23 === 0) t.rect(X, y0, 2, 1, hash(X, 25) % 2 ? '#d0782e' : '#e0b040');
      }
    }
    if (k === 'branch' && f.bottom) {
      for (let i = 0; i < T; i += 2) {
        const X = x0 + i;
        const d = 1 + (hash(X, 31) % 4) + (hash(X, 32) % 5 === 0 ? 3 : 0);
        for (let j = 0; j < d; j++) t.rect(X, y0 + T + j, 2, 1, j === d - 1 ? '#7fae44' : j % 2 ? '#3f7330' : '#2f5a26');
      }
    }
    if (k === 'bark' && (f.left || f.right) && hash(c, row) % 5 === 0) {
      // Baumpilze (Konsolen) an der Seite
      const x = f.right ? x0 + T - 1 : x0 - 4;
      const y = y0 + 3 + (hash(row, c) % 4);
      const out = f.right ? 1 : -1;
      t.rect(x, y, 5, 2, '#c99a62').hline(x, y + 2, 5, '#7a5634');
      t.hline(x + (out > 0 ? 0 : 1), y - 1, 4, '#e0bb84').px(x + (out > 0 ? 4 : 0), y + 1, '#a87a4a');
    }
  });

  t.outline('#1e130b');

  // Seile vom Steg-Ende hinauf zum nächsten Ast/Brett, Laternenhaken
  g.each((c, row, ch) => {
    if (ch !== '=') return;
    const l = g.at(c - 1, row) !== '=';
    const rr = g.at(c + 1, row) !== '=';
    if (!l && !rr) return;
    const top = anchorAbove(g, c, row, 10);
    if (top === null) return;
    const x = c * T + (l ? 1 : T - 2);
    for (let y = top; y < AY + row * T; y++) t.px(x, y, (y >> 1) % 2 ? '#c4a872' : '#8c7448');
    t.rect(x - 1, top, 3, 2, '#6a5434');
  });
  for (const lt of bogenLights(BOGEN_STAGES.findIndex((s) => s.id === 'dach'))) t.vline(lt.x, lt.y - 1, 3, '#2a1a10');
  return t;
}

/** Holz je Art, Farbe für einen Pixel (absolute Koordinaten) */
function woodPx(k: Wood, X: number, Y: number, e: { x0: number; x1: number; y0: number; y1: number }): string {
  switch (k) {
    case 'bark': {
      // senkrechte Borke, rund schattiert (Mitte heller)
      const tt = (X - e.x0 + 0.5) / (e.x1 - e.x0);
      const wob = Math.round(Math.sin(Y / 6 + X * 0.9) * 0.8);
      const s = (X + wob) % 6;
      let col = s === 0 ? '#3e2c1e' : s === 2 ? '#74583c' : hash(X, Math.floor(Y / 9)) % 4 === 0 ? '#5f4632' : '#58402d';
      const f = 0.78 + Math.sin(tt * Math.PI) * 0.3;
      col = shade(col, Math.min(1.12, f));
      if (hash(Math.floor(X / 3), Math.floor(Y / 4)) % 19 === 0) col = '#55782f';
      return col;
    }
    case 'branch':
    case 'log': {
      // waagerechter Ast: Borke längs, oben heller
      const tt = (Y - e.y0 + 0.5) / (e.y1 - e.y0);
      const wob = Math.round(Math.sin(X / 7 + Y) * 0.7);
      const s = (Y + wob) % 4;
      let col = s === 0 ? '#45301f' : hash(Math.floor(X / 5), Y) % 3 === 0 ? '#6a4d34' : '#614530';
      col = shade(col, 0.8 + Math.sin(Math.min(1, tt * 1.4) * Math.PI) * 0.32);
      if (k === 'branch') col = shade(col, 0.9);
      return col;
    }
    case 'hut': {
      // senkrechte Bretter, oben ein dunkler Dachbalken
      if (Y < e.y0 + 3) return Y === e.y0 + 2 ? '#3a2414' : '#5a3a20';
      const b = Math.floor((X - e.x0) / 6);
      if ((X - e.x0) % 6 === 5) return '#3e2616';
      const base = hash(b, 3) % 2 ? '#7a5232' : '#704a2c';
      return (X - e.x0) % 6 === 0 ? shade(base, 1.12) : base;
    }
    case 'crate': {
      const lx = X - e.x0;
      const ly = Y - e.y0;
      const w = e.x1 - e.x0;
      const h = e.y1 - e.y0;
      if (lx < 2 || ly < 2 || lx >= w - 2 || ly >= h - 2) return lx === 0 || ly === 0 ? '#8f6038' : '#5a3a20';
      if (Math.abs(lx * (h / w) - ly) < 1.3) return '#9a6a3c';
      return ly % 5 === 4 ? '#4e3018' : ly % 5 === 0 ? '#86593a' : '#764c2c';
    }
    case 'plank': {
      const course = Math.floor((Y - AY) / 5);
      const cy = (Y - AY) % 5;
      const off = (course * 11) % 24;
      const seg = Math.floor((X + off) / 24);
      const sx = (X + off) % 24;
      if (cy === 4 || sx === 23) return '#4a2c17';
      if ((sx === 1 || sx === 21) && cy === 2) return '#2e1a0e';
      const base = ['#7a4c2a', '#70452a', '#7f5230'][hash(seg, course) % 3];
      return cy === 0 ? shade(base, 1.18) : base;
    }
  }
}

/** Schnittfläche eines Astes (Jahresringe) */
function logEnd(t: Pix, x: number, y0: number) {
  t.ellipse(x, y0 + 5, 2.4, 4.6, '#c49a62');
  t.ellipse(x, y0 + 5, 1.3, 2.8, '#a8784a');
  t.px(x, y0 + 5, '#8a5c34');
}

// ================================================================== Sprites für das Ambient

/** Fackelflamme (Fußpunkt unten Mitte) – 7 × 11, drei Bilder */
export function torchFlamePix(frame: number): Pix {
  const p = new Pix(7, 11);
  const lean = [0, 1, -1][frame % 3];
  const tall = [0, -1, 1][frame % 3];
  p.ellipse(3.5, 7.5, 3.2, 3.4, '#e0581e');
  p.ellipse(3.5 + lean * 0.5, 5.5 + tall * 0.5, 2.4, 3.6, '#e0581e');
  p.ellipse(3.5, 8, 2.2, 2.4, '#ffa93a');
  p.ellipse(3.5 + lean * 0.4, 6.5, 1.5, 2.6, '#ffa93a');
  p.ellipse(3.5, 8.5, 1.1, 1.4, '#ffeaa0');
  p.px(3 + lean, 1 + tall + 1, '#ffd36a');
  return p;
}

/** Laterne (Aufhängepunkt oben Mitte) – 7 × 12 */
export function lanternPix(): Pix {
  const p = new Pix(7, 12);
  p.vline(3, 0, 2, '#2a1a10');
  p.rect(1, 2, 5, 2, '#3a2414').hline(2, 2, 3, '#5a3a20');
  p.rect(1, 4, 5, 6, '#ffcf6a');
  p.rect(2, 5, 1, 3, '#fff1bd');
  p.vline(1, 4, 6, '#7a4a22').vline(5, 4, 6, '#7a4a22');
  p.hline(1, 7, 5, '#e8a84a');
  p.rect(2, 10, 3, 1, '#3a2414');
  p.outline('#1e130b');
  return p;
}

/** Nebelschwade: weiche Ränder in drei Stufen (Pixel-Look), Farbe `rgb` */
export function fogPix(w: number, h: number, seed: number, rgb = '196,214,204'): Pix {
  const p = new Pix(w, h);
  const r = rng(seed);
  const blobs: [number, number, number, number][] = [];
  for (let i = 0; i < 4; i++) blobs.push([w * (0.2 + i * 0.2) + (r() - 0.5) * w * 0.1, h * (0.5 + (r() - 0.5) * 0.3), w * (0.18 + r() * 0.12), h * (0.32 + r() * 0.15)]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (const [bx, by, rx, ry] of blobs) {
        const dx = (x + 0.5 - bx) / rx;
        const dy = (y + 0.5 - by) / ry;
        v = Math.max(v, 1 - (dx * dx + dy * dy));
      }
      if (v <= 0) continue;
      const dither = (x + y) % 2 ? 0.06 : -0.06;
      const a = v + dither > 0.55 ? 0.55 : v + dither > 0.28 ? 0.34 : v + dither > 0.05 ? 0.16 : 0;
      if (a) p.px(x, y, `rgba(${rgb},${a})`);
    }
  }
  return p;
}

/** Wolkenfetzen vor dem Mond (dunkel, Oberkante hell) – 64 × 12 */
export function wispPix(seed: number): Pix {
  const p = new Pix(64, 12);
  const r = rng(seed);
  const blobs: [number, number, number, number][] = [];
  for (let i = 0; i < 4; i++) blobs.push([10 + i * 14 + r() * 6, 7 - Math.sin((i / 3) * Math.PI) * 2, 9 + r() * 7, 2.2 + r() * 1.6]);
  for (const [x, y, rx, ry] of blobs) p.ellipse(x, y, rx, ry, '#2a383d');
  p.overlayOn(() => {
    for (const [x, y, rx, ry] of blobs) p.ellipse(x + 2, y - ry * 0.75, rx * 0.75, ry * 0.4, '#56696a');
  });
  return p;
}

/** Fledermaus, zwei Flügelstellungen – 9 × 5 */
export function batPix(frame: number): Pix {
  const p = new Pix(9, 5);
  const c = '#0d1212';
  p.rect(3, 1, 3, 3, c).px(3, 0, c).px(5, 0, c);
  if (frame % 2) p.hline(0, 1, 3, c).hline(6, 1, 3, c).px(0, 0, c).px(8, 0, c).px(1, 2, c).px(7, 2, c);
  else p.hline(0, 3, 3, c).hline(6, 3, 3, c).px(0, 4, c).px(8, 4, c).px(2, 2, c).px(6, 2, c);
  p.px(4, 2, '#7a3a3a');
  return p;
}

/** Fallendes Blatt – 4 × 3, vier Farben (grün … herbstlich) */
export function leafPix(v: number): Pix {
  const p = new Pix(4, 3);
  const [a, b] = ([['#5f9a36', '#3f7330'], ['#a9b440', '#6f8a2e'], ['#e0a03a', '#b06a24'], ['#d0782e', '#8e4a1e']] as [string, string][])[v % 4];
  p.rect(1, 0, 2, 1, a).rect(0, 1, 4, 1, a).px(1, 2, b).px(2, 2, a).px(3, 1, b);
  return p;
}

/** Glühwürmchen mit Lichthof – 7 × 7 (additiv zeichnen) */
export function fireflyPix(): Pix {
  const p = new Pix(7, 7);
  p.disc(3.5, 3.5, 3.4, 'rgba(190,240,90,0.18)');
  p.disc(3.5, 3.5, 2.2, 'rgba(210,250,110,0.35)');
  p.rect(3, 3, 1, 1, '#f6ffc0');
  return p;
}

/** Lichtstrahl durchs Laub (additiv, nach unten ausblendend) – 26 × 220 */
export function rayPix(): Pix {
  const p = new Pix(26, 220);
  for (let y = 0; y < 220; y++) {
    const a = Math.max(0, 1 - y / 220) * Math.min(1, y / 50) * 0.5;
    for (let x = 0; x < 26; x++) {
      const edge = Math.min(x, 25 - x) / 6;
      const v = a * Math.min(1, edge);
      if (v > 0.02) p.px(x, y, `rgba(255,214,140,${(Math.round(v * 8) / 8).toFixed(3)})`);
    }
  }
  return p;
}
