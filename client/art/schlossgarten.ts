import type { Look } from '../../shared/types';
import { AV_H, AV_W, drawAvatar } from '../../shared/avatar';
import { FANGEN, FANGEN_MAZE, tileAt } from '../../shared/fangen';
import { Pix, rng, shade } from './pix';

/**
 * Phantom-Jagd: das Heckenlabyrinth eines Schlossgartens bei Mondlicht.
 * Geometrie kommt unverändert aus `FANGEN_MAZE` – nur die Bedeutung der Zeichen fürs Bild:
 *   '#' Hecke (am Rand Schlossmauer, oben links die Schlossfassade), '~' Springbrunnen,
 *   'h' Steinstatue, 'p' Formschnitt-Eibe (alles Hindernisse),
 *   '.' Kiesweg, ':' Schlosshof (Pflaster), '=' Steinterrasse (begehbar).
 * Benutzt vom TV (`FangenScene`, dort mit flackernden Laternen, Brunnen, Glühwürmchen, Nebel)
 * und vom Handy (Karte des Phantoms).
 */

const T = FANGEN.TILE;
const OY = FANGEN.OY;

/** Farbwelt: Dunkelgrün, Silber, Nachtblau – dazu warmes Laternenlicht */
export const NIGHT = {
  outline: '#0b0e18',
  sky: '#0c1226',
  skyLow: '#151d3a',
  star: '#c9d6ff',

  hedge: '#1f4b35',
  hedgeLight: '#2b6247',
  hedgeDark: '#163927',
  hedgeDarker: '#0f291c',
  hedgeTip: '#3c7858',
  moonRim: '#b4d6d6',
  moonRimSoft: '#76a59f',

  gravel: '#4a546a',
  gravelLight: '#566177',
  gravelLighter: '#717c94',
  gravelDark: '#414a5f',
  gravelDarker: '#383f54',

  cobble: ['#4e566a', '#545c71', '#4a5266', '#586075'],
  cobbleJoint: '#41475a',
  slab: ['#5a6276', '#60687c', '#566072'],
  slabJoint: '#4b5266',
  moss: '#3e5b4a',

  stone: '#a6acba',
  stoneLight: '#d5dbe4',
  stoneDark: '#757c8d',
  stoneDarker: '#545a6a',
  wall: '#4b5061',
  wallDark: '#3a3e4d',
  coping: '#6e7588',
  ivy: '#24503a',
  ivyLight: '#3a7454',

  water: '#1d3e62',
  waterDeep: '#15304f',
  waterLight: '#2f5d88',
  glint: '#c4dcec',

  lamp: '#ffcf6e',
  lampHot: '#fff2c2',
  iron: '#1c202b',
  ironLight: '#474e62',
  window: '#ffc35c',
  windowHot: '#ffe8a4',
  windowDark: '#232b44',
  doorLight: '#ffb04e',

  rose: '#e0566e',
  roseLight: '#ff9db0',
  roseDark: '#8a2340',
  vine: '#2b5a3a',
  vineDark: '#1a3c27',

  roof: '#262c43',
  roofLight: '#3b4462',
  roofDark: '#1a1f31',
};
const N = NIGHT;

/** Kostüm des Phantoms */
const PH = {
  cape: '#2a2358',
  capeLight: '#463b8e',
  lining: '#a3284c',
  liningLight: '#cf4a6c',
  hat: '#1c1830',
  hatLight: '#3a3358',
  trim: '#c9a24a',
  mask: '#f4f1e9',
  maskShade: '#c3bfd3',
  eye: '#120e1e',
};

const tileX = (col: number) => col * T;
const tileY = (row: number) => OY + row * T;
const isBorder = (col: number, row: number) => row <= 0 || row >= FANGEN.ROWS - 1 || col <= 0 || col >= FANGEN.COLS - 1;
const isHedge = (col: number, row: number) => tileAt(col, row) === '#' && !isBorder(col, row);
/** Für Kanten: Rand zählt wie Hecke (keine Kante zur Mauer hin) */
const solid = (col: number, row: number) => tileAt(col, row) === '#';

/** Rechter Rand der Schlossfassade (oben links, über dem Schlosshof) */
const FACADE_X1 = 140;

// ---------------------------------------------------------------- Lage der Deko (TV-Ambiente nutzt sie mit)

type Dir = 'n' | 's' | 'e';
/** Laternen auf Heckenenden: an den vier Toren zum Schlosshof und an Kreuzungen im Labyrinth */
const LANTERN_TILES: [number, number, Dir][] = [
  [8, 2, 's'],
  [8, 6, 's'],
  [8, 10, 's'],
  [8, 13, 's'],
  [14, 6, 'n'],
  [18, 4, 's'],
  [12, 12, 'e'],
  [20, 10, 's'],
  [27, 6, 'e'],
  [24, 12, 'e'],
];

/** Laterne: Fuß (bx, by) auf der Hecke, Glas (x, y) oben */
export const GARDEN_LANTERNS = LANTERN_TILES.map(([col, row, dir]) => {
  const bx = tileX(col) + (dir === 'e' ? 12 : 8);
  const by = tileY(row) + (dir === 'n' ? 6 : dir === 's' ? T - 2 : 11);
  const gate = col === 8;
  return { bx, by, x: bx, y: by - 15, gate };
});

/** Rosenbögen über Durchgängen (Mitte der Unterkante) – am TV eigene Sprites mit Tiefe, auf der Handy-Karte im Bild */
export const GARDEN_ARCHES = [
  [12, 2],
  [11, 10],
  [17, 8],
  [24, 6],
].map(([col, row]) => ({ x: tileX(col) + T / 2, y: tileY(row) + 12 }));

/** Springbrunnen: Becken (x0, y0, w, h) und Mitte der Schale (cx, cy) */
export const GARDEN_FOUNTAIN = (() => {
  const tiles = findTiles('~');
  const c0 = Math.min(...tiles.map((t) => t.col));
  const c1 = Math.max(...tiles.map((t) => t.col));
  const r0 = Math.min(...tiles.map((t) => t.row));
  const r1 = Math.max(...tiles.map((t) => t.row));
  const x0 = tileX(c0);
  const y0 = tileY(r0);
  const w = (c1 - c0 + 1) * T;
  const h = (r1 - r0 + 1) * T;
  return { x0, y0, w, h, cx: x0 + w / 2, cy: y0 + h / 2 + 2 };
})();

/** Fenster der Schlossfassade [x, y, w, h, an] */
export const GARDEN_WINDOWS = [12, 26, 40, 54, 90, 104, 118, 132].map((cx, i): [number, number, number, number, boolean] => [cx - 2, OY + 3, 5, 9, i !== 2 && i !== 6]);

/** Gauben des Schloss-Seitenflügels am linken Rand (Oberkante y, erleuchtet?) */
const WING_DORMERS = Array.from({ length: 5 }, (_, i) => ({ y: tileY(1) + 22 + i * 46, on: i !== 2 })).filter((d) => d.y < tileY(FANGEN.ROWS - 1) - 25);

/** Glühwürmchen schweben über diesen Hecken (weg von den Wegen, damit sie keine Fußspuren vortäuschen) */
export const GARDEN_FLY_SPOTS = [
  [10, 4],
  [13, 4],
  [16, 6],
  [19, 2],
  [21, 12],
  [26, 12],
  [11, 8],
  [24, 9],
  [23, 6],
  [10, 12],
].map(([col, row]) => ({ x: tileX(col) + T / 2, y: tileY(row) + T / 2 }));

function findTiles(ch: string) {
  const out: { col: number; row: number }[] = [];
  FANGEN_MAZE.forEach((line, row) => [...line].forEach((c, col) => c === ch && out.push({ col, row })));
  return out;
}

// ---------------------------------------------------------------- Hintergrund

/**
 * Ganzer Schlossgarten (480 × 270) als ein Bild – für TV und Handy-Karte.
 * `arches`: Rosenbögen mit ins Bild malen (Handy); am TV kommen sie als Sprites mit Tiefe dazu.
 */
export function paintSchlossgarten(w = 480, h = 270, opts: { arches?: boolean } = {}): Pix {
  const p = new Pix(w, h);
  const mazeH = FANGEN.ROWS * T;
  const layer = (paint: (l: Pix) => void) => {
    const l = new Pix(w, h);
    paint(l);
    return l;
  };
  const cobbles = layer((l) => paintCobbles(l, 0, OY, w, mazeH, rng(1201)));
  const slabs = layer((l) => paintSlabs(l, 0, OY, w, mazeH, rng(1202)));
  const copy = (src: Pix, col: number, row: number) => p.g.drawImage(src.canvas, tileX(col), tileY(row), T, T, tileX(col), tileY(row), T, T);

  // Boden: überall Kies, darauf Hofpflaster und Terrassenplatten kachelweise
  paintGravel(p, 0, OY, w, mazeH, rng(1203));
  FANGEN_MAZE.forEach((line, row) =>
    [...line].forEach((ch, col) => {
      if (ch === ':' || ch === 'h' || ch === 'p') copy(cobbles, col, row);
      else if (ch === '=' || ch === '~') copy(slabs, col, row);
    }),
  );
  paintRondell(p);
  paintFountain(p);

  // Hecken und Mauer
  const r = rng(1205);
  FANGEN_MAZE.forEach((line, row) => [...line].forEach((_, col) => isHedge(col, row) && paintHedgeTile(p, col, row, r)));
  paintWalls(p, w, rng(1206));

  // Statuen und Eiben (Unterkante = Kachelunterkante, ragen nach oben)
  findTiles('h').forEach((t, i) => p.draw(statue(i), tileX(t.col), tileY(t.row) + T - 30));
  findTiles('p').forEach((t, i) => p.draw(topiary(i), tileX(t.col), tileY(t.row) + T - 36));

  // Nacht: Ränder abdunkeln, dann warmes Licht (Laternen, Fenster, Portal) aufaddieren
  vignette(p, 0, OY, w, mazeH);
  for (const l of GARDEN_LANTERNS) lightPool(p, l.bx, l.by + 2, 30, 18, '255,176,80', 0.08);
  // Licht aus den Gauben des Seitenflügels auf den Hof
  for (const d of WING_DORMERS) if (d.on) lightPool(p, 20, d.y + 7, 10, 7, '255,190,100', 0.06);

  // Laternen (Pfosten + Glas) – nach dem Lichtkegel, damit der Pfeiler nicht überstrahlt
  for (const l of GARDEN_LANTERNS) {
    p.draw(l.gate ? gatePillar() : lanternPost(), l.bx - (l.gate ? 5 : 3), l.by - 19);
    lightPool(p, l.x, l.y + 1, 6, 6, '255,214,140', 0.05);
  }
  if (opts.arches) for (const a of GARDEN_ARCHES) p.draw(roseArch(), a.x - 14, a.y - 30);
  for (const [x, , ww, , on] of GARDEN_WINDOWS) if (on) lightPool(p, x + ww / 2, OY + 19, 10, 7, '255,196,110', 0.07);
  lightPool(p, 72, OY + 20, 22, 12, '255,180,90', 0.1);

  paintSkyAndCastle(p, w);
  return p;
}

function paintGravel(p: Pix, x: number, y: number, w: number, h: number, r: () => number) {
  const n = w * h;
  p.rect(x, y, w, h, N.gravel);
  p.speckle(x, y, w, h, N.gravelDark, n * 0.14, r);
  p.speckle(x, y, w, h, N.gravelLight, n * 0.1, r);
  p.speckle(x, y, w, h, N.gravelDarker, n * 0.03, r);
  p.speckle(x, y, w, h, N.gravelLighter, n * 0.012, r);
  // einzelne Kiesel mit Mondlicht oben
  for (let i = 0; i < n / 150; i++) {
    const px = x + Math.floor(r() * w);
    const py = y + Math.floor(r() * h);
    p.hline(px, py, 2, N.gravelLighter).hline(px, py + 1, 2, N.gravelDarker);
  }
}

/** Kopfsteinpflaster des Schlosshofs: kleine, runde Steine in versetzten Reihen */
function paintCobbles(l: Pix, x0: number, y0: number, w: number, h: number, r: () => number) {
  l.rect(x0, y0, w, h, N.cobbleJoint);
  for (let y = y0, row = 0; y < y0 + h; y += 5, row++) {
    for (let x = x0 - (row % 2 ? 2 : 0); x < x0 + w; x += 5) {
      const c = N.cobble[Math.floor(r() * N.cobble.length)];
      l.rect(x + 1, y, 3, 4, c).rect(x, y + 1, 5, 2, c);
      l.px(x + 1, y, shade(c, 1.12));
      l.px(x + 3, y + 3, shade(c, 0.9));
    }
  }
}

/** Steinplatten der Terrassen (8 × 8 im Raster, weiche Fugen, etwas Moos) – flach, damit sie nicht wie Mauern wirken */
function paintSlabs(l: Pix, x0: number, y0: number, w: number, h: number, r: () => number) {
  l.rect(x0, y0, w, h, N.slabJoint);
  for (let y = y0; y < y0 + h; y += 8) {
    for (let x = x0; x < x0 + w; x += 8) {
      const c = N.slab[Math.floor(r() * N.slab.length)];
      l.rect(x + 1, y + 1, 7, 7, c);
      l.speckle(x + 1, y + 1, 7, 7, shade(c, 0.94), 6, r);
      if (r() < 0.18) l.px(x + 2 + Math.floor(r() * 5), y + 2 + Math.floor(r() * 5), shade(c, 0.85));
      if (r() < 0.12) l.rect(x + 1, y + 6, 2, 2, N.moss);
    }
  }
}

/** Rondell der Jäger (Start in der Mitte unten): Windrose als flaches Steinmosaik auf dem Kies */
function paintRondell(p: Pix) {
  const sp = FANGEN.HUNTER_SPAWN;
  const cx = tileX(sp.col) + T;
  const cy = tileY(sp.row) + T;
  const lite = '#7d859b';
  const mid = '#646c82';
  const dark = '#50586d';
  // Ring aus kleinen Steinen
  for (let y = cy - 13; y < cy + 13; y++)
    for (let x = cx - 15; x < cx + 15; x++) {
      const d = Math.hypot((x + 0.5 - cx) / 14, (y + 0.5 - cy) / 12);
      if (d <= 1 && d >= 0.84) p.px(x, y, (x * 3 + y) % 4 ? mid : dark);
    }
  // Spitzen: je eine Hälfte hell, eine dunkel (wie eine Kompassrose)
  const point = (ax: number, ay: number, len: number, wid: number) => {
    for (let y = -len; y < len; y++)
      for (let x = -len; x < len; x++) {
        const rx = x + 0.5;
        const ry = y + 0.5;
        const t = rx * ax + ry * ay;
        const s = -rx * ay + ry * ax;
        if (t < 0 || t / len + Math.abs(s) / wid > 1) continue;
        p.px(cx + x, cy + y, s > 0 ? lite : mid);
      }
  };
  const d = Math.SQRT1_2;
  for (const [ax, ay] of [[d, d], [d, -d], [-d, d], [-d, -d]]) point(ax, ay, 7, 2.2);
  point(1, 0, 12, 3);
  point(-1, 0, 12, 3);
  point(0, 1, 10, 3);
  point(0, -1, 10, 3);
  p.disc(cx, cy, 2.5, dark).disc(cx, cy, 1.5, lite);
}

/** Springbrunnen: Becken mit Steinrand, dunkles Wasser mit Mondspiegelung, Schale in der Mitte */
function paintFountain(p: Pix) {
  const f = GARDEN_FOUNTAIN;
  const { x0, y0, w, h, cx, cy } = f;
  const r = rng(1207);
  const rr = 7;
  const inRound = (x: number, y: number, ix: number, iy: number, iw: number, ih: number, rad: number) => {
    const qx = Math.max(ix + rad - x - 0.5, 0, x + 0.5 - (ix + iw - rad));
    const qy = Math.max(iy + rad - y - 0.5, 0, y + 0.5 - (iy + ih - rad));
    return qx * qx + qy * qy <= rad * rad;
  };
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      if (!inRound(x, y, x0 + 1, y0 + 1, w - 2, h - 2, rr)) continue;
      const inner = inRound(x, y, x0 + 5, y0 + 5, w - 10, h - 11, rr - 3);
      if (inner) p.px(x, y, y < y0 + 9 ? N.waterDeep : N.water);
      else p.px(x, y, y > y0 + h - 7 ? N.stoneDark : y < y0 + 4 || x < x0 + 4 ? N.stoneLight : N.stone);
    }
  // Vorderkante des Rands (wir schauen schräg von oben drauf)
  for (let x = x0 + rr; x < x0 + w - rr; x++) p.px(x, y0 + h - 2, N.stoneDarker);
  // Schatten des Rands aufs Wasser + Wellen + Mondspiegelung
  p.clip(x0 + 5, y0 + 5, w - 10, h - 11, () => {
    p.hline(x0 + 5, y0 + 5, w - 10, N.waterDeep);
    for (let i = 0; i < 26; i++) {
      const x = x0 + 8 + Math.floor(r() * (w - 18));
      const y = y0 + 10 + Math.floor(r() * (h - 18));
      p.hline(x, y, 2 + Math.floor(r() * 3), N.waterLight);
    }
    for (let i = 0; i < 5; i++) p.hline(x0 + w - 30 + i * 2 - (i % 2) * 3, y0 + 11 + i * 4, 6 - i, N.glint);
    p.disc(x0 + w - 22, y0 + 11, 3, '#9fc3dc').disc(x0 + w - 22, y0 + 11, 2, N.glint);
  });
  // Seerosen
  for (const [lx, ly] of [[x0 + 12, y0 + h - 14], [x0 + 18, y0 + 12], [x0 + w - 14, y0 + h - 13]]) {
    p.ellipse(lx, ly, 3, 2, '#2e6a45').px(lx, ly - 1, N.waterDeep);
  }
  p.px(x0 + 13, y0 + h - 15, N.roseLight);
  // Schale auf Sockel in der Mitte (Fontäne kommt am TV animiert dazu)
  p.ellipse(cx, cy + 6, 12, 5, N.outline);
  p.ellipse(cx, cy + 5, 11, 4, N.stoneDark);
  p.ellipse(cx, cy + 4, 11, 4, N.stone);
  p.ellipse(cx, cy + 4, 8, 2.5, N.waterLight);
  p.ellipse(cx - 1, cy + 3.5, 4, 1, N.glint);
  p.rect(cx - 2, cy - 6, 4, 9, N.stoneDark).rect(cx - 2, cy - 6, 2, 9, N.stone);
  p.ellipse(cx, cy - 6, 5, 2, N.outline);
  p.ellipse(cx, cy - 6.5, 4, 1.5, N.stone);
  p.ellipse(cx, cy - 7, 2.5, 1, N.waterLight);
  p.rect(cx - 1, cy - 10, 2, 3, N.stoneLight);
}

/** Heckenkachel: Oberseite mit Blattstruktur, Mondlichtsaum oben/links, dunkle Vorderseite, Schatten auf den Kies */
function paintHedgeTile(p: Pix, col: number, row: number, r: () => number) {
  const x = tileX(col);
  const y = tileY(row);
  const below = !solid(col, row + 1);
  const above = !solid(col, row - 1);
  const left = !solid(col - 1, row);
  const right = !solid(col + 1, row);
  p.rect(x, y, T, T, N.hedge);
  p.speckle(x, y, T, T, N.hedgeLight, 16, r);
  p.speckle(x, y, T, T, N.hedgeDark, 14, r);
  p.speckle(x, y, T, T, N.hedgeTip, 4, r);
  // ein paar Blattbüschel (2 px)
  for (let i = 0; i < 3; i++) {
    const bx = x + 1 + Math.floor(r() * (T - 3));
    const by = y + 1 + Math.floor(r() * (T - 7));
    p.hline(bx, by, 2, N.hedgeTip).hline(bx, by + 1, 2, N.hedgeDark);
  }
  if (below) {
    p.rect(x, y + T - 5, T, 5, N.hedgeDarker);
    p.speckle(x, y + T - 5, T, 4, N.hedgeDark, 7, r);
    p.hline(x, y + T - 5, T, N.hedgeDark);
    p.hline(x, y + T - 1, T, N.outline);
    if (row + 1 < FANGEN.ROWS - 1) p.rect(x, y + T, T, 3, 'rgba(4,8,18,0.35)');
  }
  if (above) p.hline(x, y, T, N.outline).hline(x, y + 1, T, N.moonRim).hline(x, y + 2, T, N.moonRimSoft);
  if (left) p.vline(x, y, T, N.outline).vline(x + 1, y + (above ? 1 : 0), below ? T - 6 : T - (above ? 1 : 0), N.moonRimSoft);
  if (right) {
    p.vline(x + T - 1, y, T, N.outline);
    if (row + 1 < FANGEN.ROWS - 1) p.rect(x + T, y + 2, 2, T - 2, 'rgba(4,8,18,0.22)');
  }
  // Ecken: Mondlicht oben links etwas heller
  if (above && left) p.px(x + 1, y + 1, '#dff2ef');
}

/** Schlossmauer rundherum: oben (rechts der Fassade) mit Mauerwerk, sonst Mauerkrone von oben */
function paintWalls(p: Pix, w: number, r: () => number) {
  const top = tileY(0);
  const rows = FANGEN.ROWS;
  const bottom = tileY(rows - 1);
  const right = tileX(FANGEN.COLS - 1);
  // Oben: Mauerkrone + Mauerwerk (Vorderseite zum Garten)
  p.rect(FACADE_X1, top, w - FACADE_X1, T, N.wall);
  p.rect(FACADE_X1, top, w - FACADE_X1, 6, N.coping);
  p.hline(FACADE_X1, top, w - FACADE_X1, N.stoneLight);
  p.hline(FACADE_X1, top + 5, w - FACADE_X1, N.stoneDarker);
  for (let x = FACADE_X1 + 6; x < w; x += 12) p.vline(x, top + 1, 4, N.stoneDark);
  for (let y = top + 6, k = 0; y < top + T - 1; y += 3, k++) {
    p.hline(FACADE_X1, y, w - FACADE_X1, N.wallDark);
    for (let x = FACADE_X1 + (k % 2 ? 4 : 0); x < w; x += 8) p.vline(x, y, 3, N.wallDark);
  }
  p.speckle(FACADE_X1, top + 7, w - FACADE_X1, 8, shade(N.wall, 1.15), 70, r);
  p.hline(0, top + T - 1, w, N.outline);
  p.rect(FACADE_X1, top + T, w - FACADE_X1, 2, 'rgba(4,8,18,0.35)');
  // Efeu an der Mauer
  for (let i = 0; i < 7; i++) {
    const ix = FACADE_X1 + 14 + Math.floor(r() * (w - FACADE_X1 - 40));
    for (let j = 0; j < 14; j++) p.px(ix + Math.floor(r() * 9) - 4, top + 5 + Math.floor(r() * 10), r() < 0.35 ? N.ivyLight : N.ivy);
  }
  // Links, rechts, unten: Mauerkrone von oben (Steinblöcke)
  const crown = (x: number, y: number, ww: number, hh: number, vertical: boolean) => {
    p.rect(x, y, ww, hh, N.coping);
    if (vertical) {
      for (let yy = y; yy < y + hh; yy += 10) {
        p.hline(x, yy, ww, N.stoneDarker);
        p.hline(x + 1, yy + 1, ww - 2, shade(N.coping, 1.12));
      }
    } else {
      for (let xx = x; xx < x + ww; xx += 12) {
        p.vline(xx, y, hh, N.stoneDarker);
        p.vline(xx + 1, y + 1, hh - 2, shade(N.coping, 1.12));
      }
    }
    p.speckle(x, y, ww, hh, N.stoneDark, (ww * hh) / 18, r);
  };
  paintCastleWing(p, top + T, bottom);
  crown(right + 2, top + T, T - 2, bottom - top - T, true);
  p.vline(right + 2, top + T, bottom - top - T, N.stoneLight).vline(right + 1, top + T, bottom - top - T, N.outline);
  crown(0, bottom + 2, w, T - 2, false);
  p.hline(0, bottom + 2, w, N.stoneLight).hline(0, bottom + 1, w, N.outline);
  p.rect(T, bottom - 1, right - T, 2, 'rgba(4,8,18,0.25)');
  // Efeu auf der Mauerkrone
  for (let i = 0; i < 10; i++) {
    const vertical = i < 5;
    const ix = vertical ? right + 4 : T + Math.floor(r() * (right - 2 * T));
    const iy = vertical ? top + T + 8 + Math.floor(r() * (bottom - top - 2 * T)) : bottom + 4;
    for (let j = 0; j < 12; j++) p.px(ix + Math.floor(r() * (vertical ? 10 : 14)), iy + Math.floor(r() * (vertical ? 14 : 10)), r() < 0.35 ? N.ivyLight : N.ivy);
  }
}

/** Seitenflügel des Schlosses am linken Rand (Dach von oben): Schiefer, Grat im Mondlicht, Gauben mit Licht, Kamine */
function paintCastleWing(p: Pix, y0: number, y1: number) {
  const end = y1 - 9;
  p.rect(0, y0, 7, end - y0, '#313954');
  p.rect(7, y0, 8, end - y0, N.roof);
  for (let y = y0 + 2; y < end; y += 3) p.hline(0, y, 7, '#29304a').hline(8, y, 7, N.roofDark);
  p.vline(7, y0, end - y0, N.roofLight);
  p.vline(14, y0, end - y0, '#454c66').vline(15, y0, y1 - y0, N.outline);
  p.rect(T, y0, 3, y1 - y0, 'rgba(4,8,18,0.35)');
  // Gauben zum Hof (oben Dach, vorn ein erleuchtetes Fenster)
  for (const { y, on } of WING_DORMERS) {
    p.rect(8, y, 6, 4, N.roofLight).hline(8, y, 6, '#55608a');
    p.rect(8, y + 4, 6, 4, N.stone).rect(10, y + 5, 3, 3, on ? N.window : N.windowDark);
    if (on) p.px(10, y + 5, N.windowHot);
    p.hline(8, y + 8, 6, N.outline);
  }
  // Kamine auf dem Grat
  for (const y of [y0 + 48, y0 + 140]) {
    p.rect(5, y, 5, 3, N.stoneDarker).rect(6, y + 1, 3, 1, N.outline);
    p.rect(5, y + 3, 5, 4, N.stone).vline(5, y + 3, 4, N.stoneLight).hline(5, y + 6, 5, N.stoneDark);
  }
  // Giebelwand am Ende (Südseite) mit Fenster
  p.rect(0, end, 15, y1 - end, '#7c8192');
  for (let y = end + 2; y < y1; y += 3) p.hline(0, y, 15, '#6f7485');
  p.hline(0, end, 15, N.stoneLight);
  p.rect(5, end + 2, 4, 5, N.stoneLight).rect(6, end + 3, 2, 4, N.window).px(6, end + 3, N.windowHot);
  p.hline(0, y1 - 1, 16, N.outline);
}

/** HUD-Leiste als Nachthimmel mit Sternen; oben links Dach und Fassade des Schlosses mit erleuchteten Fenstern */
function paintSkyAndCastle(p: Pix, w: number) {
  const r = rng(1208);
  p.rect(0, 0, w, OY, N.sky);
  p.rect(0, OY - 4, w, 4, N.skyLow);
  for (let i = 0; i < 46; i++) {
    const x = FACADE_X1 + 4 + Math.floor(r() * (w - FACADE_X1 - 8));
    const y = 1 + Math.floor(r() * (OY - 4));
    p.px(x, y, r() < 0.25 ? '#ffffff' : r() < 0.5 ? N.star : '#6f7fb0');
  }

  const top = OY;
  const x1 = FACADE_X1;
  // Dach (Mansarde) mit Schieferreihen, Grat im Mondlicht, Walm rechts
  for (let y = 3; y < top; y++) {
    const xr = x1 - 2 - Math.max(0, Math.round((top - y) * 0.9));
    p.hline(0, y, xr, y === 3 ? N.roofLight : y % 2 ? N.roof : N.roofDark);
  }
  p.hline(0, 2, x1 - 14, N.outline);
  // Schornsteine
  for (const cx of [34, 112]) {
    p.rect(cx, 0, 5, 4, N.stoneDark).rect(cx, 0, 2, 4, N.stone).hline(cx - 1, 0, 7, N.stoneDarker);
  }
  // Gauben mit Licht (eine dunkel)
  for (const [cx, on] of [[19, true], [47, false], [97, true], [125, true]] as [number, boolean][]) {
    p.rect(cx - 3, 7, 7, 7, N.roofLight);
    p.px(cx, 5, N.roofLight).hline(cx - 1, 6, 3, N.roofLight);
    p.rect(cx - 1, 9, 3, 4, on ? N.window : N.windowDark);
    if (on) p.px(cx - 1, 9, N.windowHot);
  }
  // Giebel über dem Portal mit rundem Fenster
  const gx = 72;
  for (let y = 1; y < top; y++) {
    const half = Math.round((y - 1) * 1.35);
    p.hline(gx - half, y, half * 2, y === 1 ? N.stoneLight : N.stone);
    p.px(gx - half, y, N.stoneLight).px(gx + half - 1, y, N.stoneDark);
  }
  p.hline(gx - 18, top - 1, 36, N.stoneDark);
  p.disc(gx, 8, 3, N.stoneDarker).disc(gx, 8, 2, N.window).px(gx - 1, 7, N.windowHot);

  // Fassade
  p.rect(0, top, x1, T, '#7c8192');
  for (let y = top + 3; y < top + T - 2; y += 3) p.hline(0, y, x1, '#6f7485');
  p.hline(0, top, x1, N.stoneLight).hline(0, top + 1, x1, N.stone);
  p.rect(0, top + T - 3, x1, 3, '#565b6b');
  p.hline(0, top + T - 1, x1, N.outline);
  p.vline(x1 - 1, top - 2, T + 2, N.outline).vline(x1 - 2, top, T - 1, N.stoneLight);
  // Fenster (Rundbogen, Sprossenkreuz, Fensterbank)
  for (const [x, y, ww, hh, on] of GARDEN_WINDOWS) {
    p.rect(x - 1, y - 1, ww + 2, hh + 2, N.stoneLight);
    p.rect(x, y, ww, hh, on ? N.window : N.windowDark);
    if (on) p.rect(x + 1, y + 1, ww - 2, 3, N.windowHot);
    else p.px(x + 1, y + 1, '#5b6a92');
    p.vline(x + 2, y, hh, on ? '#7a4f22' : N.outline).hline(x, y + 4, ww, on ? '#7a4f22' : N.outline);
    p.px(x - 1, y - 1, '#7c8192').px(x + ww, y - 1, '#7c8192').px(x, y, N.stoneLight).px(x + ww - 1, y, N.stoneLight);
    p.hline(x - 2, y + hh + 1, ww + 4, N.stoneLight);
  }
  // Portal mit offener Tür und warmem Licht, Stufen auf den Hof
  const dx = 72;
  p.rect(dx - 9, top, 18, T, N.stoneLight);
  p.rect(dx - 7, top + 3, 14, T - 3, N.stone);
  p.rect(dx - 5, top + 4, 10, T - 4, N.doorLight);
  p.rect(dx - 3, top + 5, 6, T - 5, '#ffd88a');
  p.px(dx - 5, top + 4, N.stone).px(dx + 4, top + 4, N.stone);
  p.rect(dx - 5, top + 6, 2, T - 6, '#4a2f1e').rect(dx + 3, top + 6, 2, T - 6, '#4a2f1e');
  p.hline(dx - 9, top + T - 1, 18, N.outline);
  p.hline(dx - 8, top + T, 16, N.stoneLight).hline(dx - 7, top + T + 2, 14, N.stone);
  p.hline(dx - 8, top + T + 1, 16, N.stoneDarker).hline(dx - 7, top + T + 3, 14, N.stoneDarker);
  // Wandlaternen neben dem Portal
  for (const lx of [dx - 12, dx + 11]) p.rect(lx, top + 5, 2, 3, N.lamp).px(lx, top + 4, N.iron).px(lx + 1, top + 4, N.iron);
}

function vignette(p: Pix, x: number, y: number, w: number, h: number) {
  const g = p.g;
  const grad = g.createRadialGradient(x + w / 2, y + h / 2, h * 0.45, x + w / 2, y + h / 2, w * 0.62);
  grad.addColorStop(0, 'rgba(3,6,18,0)');
  grad.addColorStop(1, 'rgba(3,6,18,0.26)');
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
}

/** Licht in Stufen (pixelig statt weich), additiv */
function lightPool(p: Pix, cx: number, cy: number, rx: number, ry: number, rgb: string, a: number) {
  const g = p.g;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let k = 4; k >= 1; k--) p.ellipse(cx, cy, (rx * k) / 4, (ry * k) / 4, `rgba(${rgb},${a})`);
  g.restore();
}

// ---------------------------------------------------------------- Objekte

/** Steinstatue auf Sockel (16 × 30): Dame mit Krug, Urne, Büste – im Mondlicht links hell */
export function statue(kind: number): Pix {
  const p = new Pix(16, 30);
  const L = N.stoneLight;
  const S = N.stone;
  const D = N.stoneDark;
  // Sockel
  p.rect(2, 21, 12, 9, S).rect(2, 21, 3, 9, L).rect(11, 21, 3, 9, D);
  p.rect(1, 20, 14, 2, L).hline(1, 21, 14, D);
  p.rect(1, 28, 14, 2, D);
  p.rect(6, 23, 4, 4, N.stoneDarker);
  switch (kind % 3) {
    case 0: {
      // Dame mit Krug auf der Schulter
      p.rect(5, 9, 6, 11, S).rect(5, 9, 2, 11, L).rect(10, 10, 1, 10, D);
      p.rect(4, 16, 8, 4, S).hline(4, 16, 3, L).hline(4, 19, 8, D);
      p.disc(8, 6, 2.5, S).px(7, 5, L).px(7, 6, L);
      p.rect(9, 1, 4, 4, S).px(9, 1, L).hline(9, 4, 4, D);
      p.vline(11, 5, 4, S).vline(4, 10, 6, L);
      break;
    }
    case 1: {
      // Urne mit Henkeln, darin dunkles Grün
      p.rect(6, 17, 4, 3, D).rect(6, 17, 2, 3, S);
      p.ellipse(8, 12, 5, 5, S).ellipse(7, 11, 3, 3.5, L);
      p.rect(4, 6, 8, 2, L).rect(5, 7, 6, 2, S);
      p.px(2, 10, S).px(2, 11, S).px(3, 9, S).px(13, 10, D).px(13, 11, D).px(12, 9, D);
      p.disc(8, 4, 3, N.hedge).px(7, 3, N.hedgeTip).px(9, 2, N.hedgeTip).px(6, 4, N.roseLight);
      break;
    }
    default: {
      // Büste auf Säule
      p.rect(6, 11, 4, 9, S).vline(6, 11, 9, L).vline(9, 11, 9, D);
      p.rect(5, 10, 6, 2, L);
      p.rect(3, 7, 10, 3, S).hline(3, 7, 4, L).hline(3, 9, 10, D);
      p.disc(8, 4, 3, S).px(6, 3, L).px(7, 2, L).rect(7, 1, 3, 1, L);
      p.px(9, 4, D);
    }
  }
  p.outline(N.outline);
  return p;
}

/** Formschnitt-Eibe im Steinkübel (16 × 36), drei Stufen, Mondsaum links */
export function topiary(seed: number): Pix {
  const p = new Pix(16, 36);
  const r = rng(1300 + seed);
  p.rect(3, 29, 10, 7, N.stone).rect(3, 29, 3, 7, N.stoneLight).rect(10, 29, 3, 7, N.stoneDark);
  p.hline(2, 28, 12, N.stoneLight).hline(2, 29, 12, N.stoneDark);
  p.rect(7, 26, 2, 3, '#3c2a1c');
  const tier = (y0: number, y1: number, w0: number, w1: number) => {
    for (let y = y0; y <= y1; y++) {
      const t = (y - y0) / Math.max(1, y1 - y0);
      const half = Math.round(w0 + (w1 - w0) * t);
      p.hline(8 - half, y, half * 2, N.hedge);
      p.px(8 - half, y, N.moonRimSoft);
      p.px(8 + half - 1, y, N.hedgeDarker);
      if (half > 2) p.px(8 + half - 2, y, N.hedgeDark);
    }
    p.overlayOn(() => p.speckle(8 - w1, y0, w1 * 2, y1 - y0, N.hedgeLight, 8, r));
    p.hline(8 - w1, y1, w1 * 2, N.hedgeDarker);
  };
  tier(16, 26, 4, 7);
  tier(8, 17, 3, 6);
  tier(2, 9, 1, 4);
  p.disc(8, 2, 1.5, N.hedge).px(7, 1, N.moonRim);
  p.outline(N.outline);
  return p;
}

/** Laternenpfosten aus Eisen (6 × 20), Glas oben */
function lanternPost(): Pix {
  const p = new Pix(6, 20);
  lanternHead(p, 0);
  p.rect(2, 8, 2, 10, N.iron).px(2, 9, N.ironLight).px(2, 12, N.ironLight);
  p.rect(1, 18, 4, 2, N.ironLight).hline(1, 19, 4, N.iron);
  p.outline(N.outline);
  return p;
}

/** Steinpfeiler am Tor zum Schlosshof (10 × 20) mit Laterne obendrauf */
function gatePillar(): Pix {
  const p = new Pix(10, 20);
  p.rect(1, 9, 8, 11, N.stoneDark).rect(1, 9, 2, 11, N.stone).rect(7, 9, 2, 11, N.stoneDarker);
  p.rect(0, 8, 10, 2, N.stone).hline(0, 8, 10, N.stoneLight).hline(0, 9, 10, N.stoneDarker);
  p.hline(1, 14, 8, N.stoneDarker);
  lanternHead(p, 2);
  p.outline(N.outline);
  return p;
}

function lanternHead(p: Pix, x: number) {
  p.hline(x + 1, 0, 4, N.iron).hline(x, 1, 6, N.iron);
  p.rect(x + 1, 2, 4, 5, N.iron);
  p.rect(x + 2, 2, 2, 4, N.lamp).px(x + 2, 3, N.lampHot).px(x + 3, 3, N.lampHot);
  p.hline(x, 7, 6, N.iron);
}

/** Rosenbogen (28 × 30): zwei berankte Pfosten, Bogen mit Rosen – Unterkante bei y 30 */
export function roseArch(): Pix {
  const p = new Pix(28, 30);
  const r = rng(1401);
  const cx = 13.5;
  const cy = 14;
  for (let y = 0; y <= cy; y++)
    for (let x = 0; x < 28; x++) {
      const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.05);
      if (d <= 13.5 && d >= 10) p.px(x, y, d > 12.3 ? N.vineDark : N.vine);
    }
  p.rect(1, cy, 3, 30 - cy, N.vine).rect(24, cy, 3, 30 - cy, N.vine);
  p.vline(1, cy, 30 - cy, N.vineDark).vline(26, cy, 30 - cy, N.vineDark);
  p.overlayOn(() => {
    for (let i = 0; i < 40; i++) {
      const x = Math.floor(r() * 28);
      const y = Math.floor(r() * 30);
      p.px(x, y, r() < 0.5 ? N.hedgeTip : N.vineDark);
    }
    for (let i = 0; i < 32; i++) {
      const x = Math.floor(r() * 27);
      const y = Math.floor(r() * 26);
      p.px(x, y, N.rose).px(x + 1, y, N.roseDark).px(x, y + 1, N.roseDark);
      if (r() < 0.6) p.px(x, y, N.roseLight);
    }
  });
  // Mondlicht auf der Bogenoberseite
  for (let x = 0; x < 28; x++)
    for (let y = 0; y < 8; y++) {
      const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.05);
      if (d > 13 && d <= 13.5 && x < 16) p.px(x, y, N.moonRimSoft);
    }
  p.outline(N.outline);
  return p;
}

/** Fontäne (18 × 16), drei Bilder: Strahl in der Mitte, Tropfen fallen als Schirm in die Schale */
export function fountainJet(frame: number): Pix {
  const p = new Pix(18, 16);
  const cx = 9;
  for (let y = 1; y < 15; y++) if ((y + frame) % 4 !== 0) p.px(cx - 1, y, y < 4 ? '#ffffff' : '#d6eaf6').px(cx, y, y % 3 ? '#9cc7e2' : '#d6eaf6');
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 5; i++) {
      const t = ((i + frame / 3) / 5) % 1;
      const dx = 1 + t * 7;
      const dy = 2 + t * t * 12;
      const c = t < 0.5 ? '#e6f3fb' : '#8fbfdc';
      p.px(k ? cx + dx : cx - 1 - dx, dy, c);
    }
  }
  return p;
}

// ---------------------------------------------------------------- Phantom

/** Kostümbild (Figur mit Umhang, Dreispitz, Halbmaske): Füße unten bündig wie beim Avatar */
export const PHANTOM_W = AV_W + 8;
export const PHANTOM_H = AV_H + 4;
const FX = 4;
const FY = 4;

/** Dreispitz von vorn: Seitenspitzen, Kopf in der Mitte, Borte entlang der vorderen Krempe (V), Kokarde links */
const HAT = [
  '..kK..........Kk..',
  '.KKKK..kkkk..KKKK.',
  'KKKKrKKKKKKKKKKKKK',
  'gKKKKKKKKKKKKKKKKg',
  '.ggKKKKKKKKKKKKgg.',
  '...gggKKKKKKggg...',
  '......gggggg......',
];
const HAT_PAL = { K: PH.hat, k: PH.hatLight, g: PH.trim, r: PH.liningLight };

const MASK = ['W........W', 'WWWWWWWWWW', '.sEEWWEEs.'];
const MASK_PAL = { W: PH.mask, s: PH.maskShade, E: PH.eye };

/** Dreispitz mit Kontur (20 × 9) */
function hatPix(): Pix {
  const p = new Pix(20, 9);
  p.map(1, 1, HAT, HAT_PAL);
  p.outline(N.outline);
  return p;
}

/** Halbmaske mit Kontur (12 × 5) */
function maskPix(): Pix {
  const p = new Pix(12, 5);
  p.map(1, 1, MASK, MASK_PAL);
  p.outline(N.outline);
  return p;
}

/** Das Phantom: Umhang hinten, Figur, Halbmaske (ohne `mask` = gerade demaskiert), Dreispitz */
export function phantomFigure(look: Look, opts: { mask?: boolean } = {}): Pix {
  const p = new Pix(PHANTOM_W, PHANTOM_H);
  // Umhang: weitet sich nach unten, links Mondlicht, rechts schimmert das Futter
  const cape = new Pix(PHANTOM_W, PHANTOM_H);
  for (let y = 17; y <= 29; y++) {
    const half = 6 + Math.round(((y - 17) / 12) * 3.5);
    const x0 = 12 - half;
    cape.hline(x0, y, half * 2, PH.cape);
    cape.px(x0, y, PH.capeLight);
    if (y > 19) cape.px(x0 + 1, y, PH.capeLight);
    cape.px(x0 + half * 2 - 1, y, y > 21 ? PH.lining : PH.cape);
  }
  cape.hline(3, 29, 18, PH.lining).hline(4, 29, 3, PH.liningLight);
  cape.outline(N.outline);
  p.draw(cape, 0, 0);
  drawAvatar(p.g, look, FX, FY);
  // Haare, die über den Hut ragen würden, weg
  p.g.clearRect(0, 0, PHANTOM_W, 6);
  if (opts.mask !== false) p.draw(maskPix(), 6, 11);
  p.draw(hatPix(), 2, 4);
  return p;
}

/** Kleines Erkennungszeichen (20 × 12): Dreispitz über der Halbmaske – z. B. für das zweite Phantom auf der Handy-Karte */
export function phantomBadge(): Pix {
  const p = new Pix(20, 12);
  p.draw(maskPix(), 4, 7);
  p.draw(hatPix(), 0, 0);
  return p;
}

/** Nur die Maske (fliegt beim Fang davon) */
export function phantomMask(): Pix {
  return maskPix();
}

/** Fußspur-Paar des Phantoms (13 × 11), zeigt nach rechts – blass leuchtend mit dunkler Kontur, gut auf Kies und Pflaster */
export function phantomPrints(): Pix {
  const p = new Pix(13, 11);
  const c = '#e3dcff';
  p.ellipse(4.5, 3, 3, 1.7, c).rect(8, 2, 2, 2, c);
  p.ellipse(6.5, 8, 3, 1.7, c).rect(10, 7, 2, 2, c);
  p.overlayOn(() => {
    p.hline(2, 3, 5, '#b7aee6');
    p.hline(4, 8, 5, '#b7aee6');
  });
  p.outline('#1a1430');
  return p;
}
