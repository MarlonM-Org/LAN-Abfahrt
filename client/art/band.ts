import { C } from './palette';
import { type BgLayer, Pix, bgLayers, rng, shade } from './pix';
import { paintSky } from './ground';

/**
 * Pixel-Art für die Garagen-Band: Proberaum in einer Garage am Abend (Hintergrund in drei Ebenen) und die Instrumente,
 * die die Avatare halten. Instrumente sind im Avatar-Raster (16 × 27) gezeichnet und werden wie die Avatare
 * doppelt skaliert; `BAND_PROP_AT` sagt, wo sie relativ zur linken oberen Ecke des Avatars sitzen.
 *
 * Kulisse: `far` = draußen hinter dem offenen Rolltor (Abendhimmel, Vorstadthäuser, Laterne, Einfahrt),
 * `mid` = Gartenzaun der Nachbarn (die Nachbarn selbst stehen als Figuren zwischen `far` und `mid`),
 * `near` = die Garage mit Loch im Rolltor (Eierkarton-Dämmung, Wandteppich, Werkbank, Sofa, Verstärker …).
 */

export const BAND_STAGE = {
  /** Unterkante der Deckenbalken (Lichterkette und Glühbirnen hängen hier) */
  BEAM: 34,
  /** Öffnung des Rolltors (Blick nach draußen), unten bis zur Schwelle `RISER` */
  DOOR_L: 160,
  DOOR_R: 320,
  DOOR_T: 57,
  /** Gegenüberliegender Straßenrand (Fußpunkt der Häuser) */
  STREET: 118,
  /** Zaun der Nachbarn (Oberkante) und Fußpunkt der Nachbarn dahinter */
  FENCE_TOP: 122,
  FENCE_FOOT: 136,
  /** Podest der hinteren Reihe (Oberkante = Schwelle des Rolltors) und Bühnenboden (Oberkante) */
  RISER: 156,
  FLOOR: 212,
};

/** Fenster der Nachbarhäuser, an denen der Rollladen runtergeht, wenn die Band schlecht spielt: [x, y, w, h] */
export const BAND_WINDOWS: [number, number, number, number][] = [
  [278, 93, 10, 8],
  [168, 103, 10, 7],
  [304, 93, 10, 8],
];
/** Nachbarn am Zaun (x, Fußpunkt `FENCE_FOOT`) */
export const BAND_NEIGHBORS = [282, 303];
/** Laterne (Mitte des Leuchtkopfs) */
export const BAND_LAMP = { x: 223, y: 80 };
/** Lavalampe auf der Werkbank: Glas innen (Blasen steigen hier) */
export const BAND_LAVA = { x: 453, y: 100, w: 7, h: 14 };
/** Baustrahler auf Stativen: Mitte der Linse */
export const BAND_WORKLIGHTS = [
  { x: 64, y: 113, flip: false },
  { x: 416, y: 113, flip: true },
];
/** Hängende bunte Glühbirnen: Aufhängung an der Decke und Kabellänge */
export const BAND_HANGING = [78, 170, 310, 392].map((x, i) => ({ x, y: 36, len: i % 3 === 0 ? 26 : 20 }));
/** Nebelmaschine: Düse (Nebel zieht von hier nach links über den Boden) */
export const BAND_FOG = { x: 404, y: 232 };

/** Lichterkette unter der Decke: Aufhängepunkte und Durchhang je Bogen */
const STRING_HOOKS: [number, number][] = [[2, 6], [74, 7], [148, 2], [240, 2], [332, 7], [406, 6], [478, 0]];
function stringY(x: number) {
  for (let i = 0; i < STRING_HOOKS.length - 1; i++) {
    const [a, sag] = STRING_HOOKS[i];
    const b = STRING_HOOKS[i + 1][0];
    if (x >= a && x <= b) {
      const u = (x - a) / (b - a);
      return 36 + sag * 4 * u * (1 - u);
    }
  }
  return 36;
}
/** Birnen der Lichterkette (Mitte), passend zum gemalten Kabel */
export function bandBulbSpots(): [number, number][] {
  const out: [number, number][] = [];
  for (let x = 10; x < 476; x += 16) out.push([x, Math.round(stringY(x)) + 3]);
  return out;
}

// ------------------------------------------------------------------ Mini-Schrift für Poster (3 × 5)

const GLYPH: Record<string, string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  '!': ['#', '#', '#', '.', '#'],
};
const wordW = (s: string) => [...s].reduce((a, ch) => a + (GLYPH[ch]?.[0].length ?? 2) + 1, -1);
function word(p: Pix, cx: number, y: number, s: string, c: string) {
  let x = Math.round(cx - wordW(s) / 2);
  for (const ch of s) {
    const g = GLYPH[ch];
    if (g) p.map(x, y, g, { '#': c });
    x += (g?.[0].length ?? 2) + 1;
  }
}

/** Poster mit erfundenem Bandnamen, an den Ecken mit Klebeband */
function poster(p: Pix, x: number, y: number, w: number, h: number, bg: string, ink: string, lines: string[], icon: (cx: number, cy: number) => void) {
  p.rect(x + 1, y + 1, w, h, '#2b2733');
  p.rect(x, y, w, h, bg);
  p.hline(x, y + Math.floor(h * 0.55), w, shade(bg, 0.9));
  p.vline(x + Math.floor(w / 2), y, h, shade(bg, 0.95));
  p.rect(x + 2, y + 2, w - 4, 1, shade(bg, 0.85)).rect(x + 2, y + h - 3, w - 4, 1, shade(bg, 0.85));
  lines.forEach((l, i) => word(p, x + w / 2, y + 5 + i * 7, l, ink));
  icon(x + Math.floor(w / 2), y + 5 + lines.length * 7 + Math.floor((h - 8 - lines.length * 7) / 2));
  for (const [tx, ty] of [[x - 2, y - 1], [x + w - 3, y - 1], [x - 2, y + h - 2], [x + w - 3, y + h - 2]]) p.rect(tx, ty, 5, 3, '#c9c4d0');
}

// ------------------------------------------------------------------ draußen: Abend in der Vorstadt

function house(p: Pix, x: number, w: number, top: number, peak: number, wall: string, roof: string) {
  const S = BAND_STAGE;
  p.rect(x, top, w, S.STREET - top, wall);
  p.vline(x, top, S.STREET - top, shade(wall, 0.8)).vline(x + w - 1, top, S.STREET - top, shade(wall, 0.75));
  // Satteldach mit Überstand
  const cx = x + w / 2;
  for (let y = peak; y <= top; y++) {
    const half = ((y - peak) / (top - peak)) * (w / 2 + 4);
    p.hline(Math.round(cx - half), y, Math.round(half * 2), y === top ? shade(roof, 0.7) : roof);
    p.px(Math.round(cx - half), y, shade(roof, 1.35)).px(Math.round(cx + half) - 1, y, shade(roof, 0.8));
  }
}

function lit(p: Pix, x: number, y: number, w: number, h: number, glass: string, shutterBox = true) {
  p.rect(x - 1, y - 1, w + 2, h + 2, '#1c1826');
  p.rect(x, y, w, h, glass);
  p.rect(x, y, w, 2, shade(glass, 1.15));
  p.vline(x + Math.floor(w / 2), y, h, '#2a2234').hline(x, y + Math.floor(h / 2), w, '#2a2234');
  if (shutterBox) p.hline(x - 1, y - 2, w + 2, '#4a4258');
  p.hline(x - 1, y + h + 1, w + 2, '#6a6078');
}

function paintOutside(p: Pix) {
  const S = BAND_STAGE;
  const r = rng(301);
  const L = S.DOOR_L - 6;
  const R = S.DOOR_R + 6;
  const W = R - L;
  // Himmel: später Abend, über den Dächern glüht es noch magenta
  paintSky(p, L, 40, W, S.STREET - 40, ['#16142f', '#1e1942', '#291e55', '#3a2466', '#512a72', '#6e3077', '#8f3878']);
  for (let i = 0; i < 22; i++) p.px(L + Math.floor(r() * W), 58 + Math.floor(r() * 30), r() < 0.6 ? '#d9ccf2' : C.white);
  // Mondsichel
  p.disc(296, 66, 4.5, '#f1e6c6');
  p.disc(298, 64.5, 4, '#1e1942');
  // Häuser gegenüber
  house(p, 162, 46, 98, 81, '#3a3250', '#272038');
  p.rect(195, 84, 5, 9, '#2a2234').hline(194, 84, 7, '#463a5e');
  lit(p, 168, 103, 10, 7, '#ffcf6a');
  lit(p, 191, 103, 9, 7, '#7d86d8', false);
  p.disc(185, 91, 2.2, '#c99a4a');
  p.rect(183, 108, 6, 10, '#241e30').px(187, 113, '#c9a15a');
  p.px(185, 106, '#ffe7a0');
  // Bäumchen
  p.rect(217, 106, 2, 12, '#241c22');
  p.disc(218, 100, 8, '#1f3530');
  p.disc(216, 98, 5, '#29443b');
  p.px(214, 96, '#34544a').px(220, 99, '#34544a');
  // Bungalow mit breitem Fenster
  p.rect(228, 103, 36, S.STREET - 103, '#342d48');
  p.rect(226, 100, 40, 3, '#251f34').hline(226, 100, 40, '#3d3452');
  lit(p, 235, 107, 18, 6, '#ffbf5a', false);
  // Haus der Nachbarn (rechts, hinter dem Zaun)
  house(p, 268, 58, 88, 69, '#3d3456', '#2a2240');
  p.rect(311, 72, 5, 10, '#2a2234').hline(310, 72, 7, '#463a5e');
  lit(p, 278, 93, 10, 8, '#ffd57a');
  lit(p, 304, 93, 10, 8, '#ffc65e');
  p.disc(297, 80, 2.4, '#ffd57a');
  // Straße: Gehweg, Asphalt mit Mittelstrichen, Bordstein, Gehweg
  p.rect(L, S.STREET, W, 2, '#48435a');
  p.rect(L, S.STREET + 2, W, 6, '#29253a');
  for (let x = L + 2; x < R; x += 12) p.hline(x, S.STREET + 5, 6, '#5a5470');
  p.hline(L, S.STREET + 8, W, '#6a6480');
  p.rect(L, S.STREET + 9, W, 3, '#4a455c');
  // Laterne mit Lichtkegel auf der Straße
  const { x: lx, y: ly } = BAND_LAMP;
  p.ellipse(lx, S.STREET + 4, 15, 3, '#3e3852');
  p.ellipse(lx, S.STREET + 4, 9, 2, '#4f4864');
  p.rect(lx + 7, ly - 2, 2, S.STREET + 2 - ly + 2, '#2a2636').vline(lx + 7, ly, S.STREET - ly + 2, '#4a4558');
  p.hline(lx - 2, ly - 3, 10, '#2a2636').hline(lx - 3, ly - 2, 6, '#3a3546');
  p.rect(lx - 3, ly - 1, 6, 1, '#3a3546');
  p.hline(lx - 2, ly, 4, '#fff1b8');
  // Rasen links und rechts, Einfahrt in der Mitte
  const top = S.STREET + 12;
  for (let y = top; y < S.RISER; y++) {
    for (let x = L; x < R; x++) {
      const d = r();
      p.px(x, y, d < 0.12 ? '#2e4739' : d < 0.2 ? '#1f3129' : '#263b31');
    }
  }
  for (let y = top; y < S.RISER; y++) {
    const t = (y - top) / (S.RISER - top);
    const half = 24 + t * 62;
    const col = t < 0.35 ? '#4a4656' : t < 0.7 ? '#57525f' : '#655f6d';
    p.hline(Math.round(240 - half), y, Math.round(half * 2), col);
    p.px(Math.round(240 - half), y, '#3a3646').px(Math.round(240 + half) - 1, y, '#3a3646');
    if ((y - top) % 7 === 6) p.hline(Math.round(240 - half) + 1, y, Math.round(half * 2) - 2, shade(col, 0.88));
  }
  // Briefkasten an der Einfahrt
  p.rect(200, S.STREET + 12, 2, 11, '#2a2636');
  p.rect(197, S.STREET + 8, 8, 5, '#9a2f6a').hline(197, S.STREET + 8, 8, '#c0458a').px(204, S.STREET + 10, '#1c1826');
}

/** Gartenzaun der Nachbarn (eigene Ebene, die Nachbarn stehen dahinter) */
function paintFence(p: Pix) {
  const S = BAND_STAGE;
  const x0 = 264;
  const x1 = S.DOOR_R + 6;
  p.hline(x0, S.FENCE_TOP + 4, x1 - x0, '#8f879f').hline(x0, S.FENCE_TOP + 10, x1 - x0, '#8f879f');
  for (let x = x0; x < x1; x += 4) {
    const h = S.FENCE_FOOT - S.FENCE_TOP;
    p.rect(x, S.FENCE_TOP + 1, 3, h - 1, '#c9c1d6');
    p.px(x + 1, S.FENCE_TOP, '#c9c1d6');
    p.vline(x + 2, S.FENCE_TOP + 1, h - 1, '#9a92ab');
    p.px(x, S.FENCE_TOP + 1, '#e4ddee');
  }
  // Pfosten
  for (const x of [x0 - 2, 300]) p.rect(x, S.FENCE_TOP - 2, 3, S.FENCE_FOOT - S.FENCE_TOP + 2, '#7d7590').px(x + 1, S.FENCE_TOP - 3, '#7d7590');
  // Hecke links der Einfahrt
  for (let x = S.DOOR_L - 6; x < 206; x += 5) {
    p.disc(x + 2, S.FENCE_FOOT - 5, 4.2, '#1f3530');
    p.disc(x + 1, S.FENCE_FOOT - 7, 2.6, '#2a463b');
  }
  p.rect(S.DOOR_L - 6, S.FENCE_FOOT - 4, 206 - S.DOOR_L + 6, 4, '#1f3530');
}

// ------------------------------------------------------------------ drinnen: Garage

const WALL_TONES = ['#57535f', '#5b5763', '#53505c', '#5e5a66', '#55515d'];

function blockWall(p: Pix, x0: number, y0: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  p.clip(x0, y0, w, h, () => {
    p.rect(x0, y0, w, h, '#45414d');
    for (let row = 0; row * 9 < h; row++) {
      const y = y0 + row * 9;
      for (let x = x0 - (row % 2 ? 11 : 0); x < x0 + w; x += 22) {
        const tone = WALL_TONES[Math.floor(r() * WALL_TONES.length)];
        p.rect(x + 1, y + 1, 21, 8, tone);
        p.hline(x + 1, y + 1, 21, shade(tone, 1.07));
        p.speckle(x + 1, y + 2, 21, 7, shade(tone, 0.9), 3, r);
      }
    }
  });
}

/** Eierkarton-Dämmung: Mulden (dunkel) zwischen hellen Spitzen, Kartons mit Nähten */
function eggCartons(p: Pix, x0: number, y0: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  const tones = ['#8a8594', '#827d8c', '#938e9b', '#7b7686', '#8e8698'];
  for (let sy = y0; sy < y0 + h; sy += 36) {
    for (let sx = x0; sx < x0 + w; sx += 30) {
      const cw = Math.min(30, x0 + w - sx);
      const ch = Math.min(36, y0 + h - sy);
      const tone = tones[Math.floor(r() * tones.length)];
      p.rect(sx, sy, cw, ch, tone);
      for (let j = 0; j + 6 <= ch; j += 6) {
        for (let i = 0; i + 6 <= cw; i += 6) {
          const bx = sx + i;
          const by = sy + j;
          // Mulde (rund, oben im Schatten) zwischen hellen Spitzen an den Ecken
          p.disc(bx + 3, by + 3, 2.3, shade(tone, 0.76));
          p.hline(bx + 2, by + 1, 3, shade(tone, 0.6)).px(bx + 1, by + 2, shade(tone, 0.66));
          p.hline(bx + 2, by + 4, 3, shade(tone, 0.9)).px(bx + 4, by + 3, shade(tone, 0.86));
          p.px(bx, by, shade(tone, 1.28)).px(bx + 1, by, shade(tone, 1.12)).px(bx, by + 1, shade(tone, 1.12));
        }
      }
      p.hline(sx, sy, cw, shade(tone, 0.6)).vline(sx, sy, ch, shade(tone, 0.6));
    }
  }
  p.hline(x0, y0 + h, w, '#3a3644');
}

/** Wandteppich (erfundenes Rautenmuster) an einer Holzstange */
function wallRug(p: Pix, x: number, y: number, w: number, h: number) {
  p.rect(x - 4, y - 3, w + 8, 2, C.woodDark).hline(x - 4, y - 3, w + 8, C.woodLight);
  p.px(x - 5, y - 3, '#2b2733').px(x + w + 4, y - 3, '#2b2733');
  p.rect(x + 1, y + 1, w, h, '#2b2733');
  p.rect(x, y, w, h, '#d9a83a');
  p.rect(x + 2, y + 2, w - 4, h - 4, '#6b2a6a');
  p.rect(x + 4, y + 4, w - 8, h - 8, '#4a2350');
  const cx = x + w / 2;
  for (let k = 0; k < 3; k++) {
    const cy = y + 13 + k * 14;
    for (let d = 0; d < 7; d++) {
      p.hline(Math.round(cx - (7 - d)), Math.round(cy - d), (7 - d) * 2, k % 2 ? '#8a5cc0' : '#c0307e');
      p.hline(Math.round(cx - (7 - d)), Math.round(cy + d), (7 - d) * 2, k % 2 ? '#8a5cc0' : '#c0307e');
    }
    p.rect(cx - 1, cy - 1, 2, 2, '#ffd25e');
  }
  for (let j = y + 6; j < y + h - 6; j += 4) {
    p.px(x + 6, j, '#d9a83a').px(x + w - 7, j, '#d9a83a');
  }
  for (let i = x + 1; i < x + w - 1; i += 2) p.vline(i, y + h, 3, '#e6d9b8');
}

function tool(p: Pix, x: number, y: number, rows: string[], pal: Record<string, string>) {
  const t = new Pix(rows[0].length + 2, rows.length + 2);
  t.map(1, 1, rows, pal);
  t.outline('#231f29');
  p.draw(t, x - 1, y - 1);
}

/** Lochwand mit Werkzeug */
function pegboard(p: Pix, x: number, y: number, w: number, h: number) {
  p.rect(x + 1, y + 1, w, h, '#2b2733');
  p.rect(x, y, w, h, '#8a7556');
  p.hline(x, y, w, '#a08a66').vline(x, y, h, '#a08a66');
  for (let j = y + 3; j < y + h - 1; j += 4) for (let i = x + 3; i < x + w - 1; i += 4) p.px(i, j, '#5e4f3a');
  const st = { s: '#b9bac6', d: '#7d7f8e', w: C.woodLight, k: C.woodDark, m: '#c0307e', y: '#ffd25e', b: '#2b2733', g: '#6d6a78' };
  // Hammer
  tool(p, x + 4, y + 5, ['ssss.', 'sddd.', '..k..', '..w..', '..w..', '..w..', '..w..', '..k..'], st);
  // Maulschlüssel
  tool(p, x + 13, y + 4, ['s.s', 'sss', '.s.', '.s.', '.d.', '.s.', '.s.', '.s.', 'sss', 's.s'], st);
  // Säge
  tool(p, x + 20, y + 6, ['mmmm......', 'm..msssss.', 'mmmmssssss', '....ssssss', '....dddddd'], st);
  // Schraubenzieher
  tool(p, x + 34, y + 4, ['y', 'y', 'y', 's', 's', 's', 'd'], st);
  tool(p, x + 37, y + 5, ['m', 'm', 'm', 's', 's', 'd'], st);
  // Zange
  tool(p, x + 41, y + 4, ['s.s', 's.s', '.s.', 'm.m', 'm.m', 'm.m'], st);
  // Kabelrolle und Gewebeband
  p.disc(x + 54, y + 10, 6, '#231f29');
  p.disc(x + 54, y + 10, 5, '#ff8a3c');
  p.disc(x + 54, y + 10, 3.4, '#cf6a26');
  p.disc(x + 54, y + 10, 1.6, '#231f29');
  p.disc(x + 67, y + 9, 4.5, '#231f29');
  p.disc(x + 67, y + 9, 3.6, '#9a98a6');
  p.disc(x + 67, y + 9, 1.8, '#8a7556');
  // Kopfhörer
  tool(p, x + 6, y + 22, ['.bbbbb.', 'b.....b', 'b.....b', 'mm...mm', 'mm...mm'], st);
  // Wasserwaage
  tool(p, x + 20, y + 25, ['yyyyyyyyyyyyyy', 'yyyyybgbyyyyyy'], st);
  // Feilen/Pinsel
  tool(p, x + 40, y + 21, ['k', 'w', 'w', 'b', 'b', 'b'], st);
  tool(p, x + 44, y + 21, ['g', 'g', 'g', 'w', 'w', 'w', 'w'], st);
  tool(p, x + 50, y + 23, ['..yy', '.yy.', 'yy..', 'k...'], st);
  // Ersatz-Sticks über Kreuz, Instrumentenkabel aufgerollt, Setliste
  tool(p, x + 6, y + 36, ['w.........w', '.w.......w.', '..w.....w..', '...w...w...', '....w.w....', '.....w.....', '....w.w....', '...w...w...', '..w.....w..', '.k.......k.'], st);
  p.disc(x + 32, y + 44, 7, '#231f29');
  p.disc(x + 32, y + 44, 6, '#1a1720');
  p.disc(x + 32, y + 44, 4.5, '#3d3947');
  p.disc(x + 32, y + 44, 3, '#8a7556');
  p.rect(x + 37, y + 49, 2, 5, '#9a98a6').px(x + 37, y + 49, '#d6d3e0');
  p.rect(x + 49, y + 35, 15, 19, '#2b2733');
  p.rect(x + 48, y + 34, 15, 19, '#ece6f2');
  for (let j = y + 37; j < y + 51; j += 3) p.hline(x + 50, j, 8 + ((j * 7) % 4), '#6a6078');
  p.rect(x + 54, y + 33, 3, 2, '#c0307e');
}

/** Werkbank mit Schraubstock, Werkzeugkiste, Tasse und Lavalampe */
function workbench(p: Pix, x: number, y: number, w: number) {
  const legH = 46;
  // hintere Beine (dunkel), Ablage
  p.rect(x + 4, y + 6, 3, legH - 6, '#4a3020').rect(x + w - 7, y + 6, 3, legH - 6, '#4a3020');
  p.rect(x + 2, y + 30, w - 4, 4, '#7a5030').hline(x + 2, y + 30, w - 4, '#9a6a3e');
  // Kram auf der Ablage: Farbeimer, Kiste
  for (const [bx, col] of [[x + 10, '#c0307e'], [x + 20, '#8a5cc0'], [x + 30, '#d9d3c4']] as [number, string][]) {
    p.rect(bx, y + 22, 8, 8, col).hline(bx, y + 22, 8, shade(col, 1.2)).hline(bx, y + 25, 8, shade(col, 0.75));
    p.rect(bx, y + 21, 8, 1, '#9a98a6');
  }
  p.rect(x + w - 40, y + 20, 22, 10, '#a98a5e').hline(x + w - 40, y + 20, 22, '#c4a374').vline(x + w - 29, y + 20, 10, '#8a6c44');
  // Platte
  p.rect(x, y, w, 6, '#9c6a3c');
  p.hline(x, y, w, '#c08650').hline(x, y + 5, w, '#6e4524');
  for (let i = x + 8; i < x + w; i += 26) p.vline(i, y + 1, 4, '#83552e');
  // vordere Beine
  p.rect(x + 2, y + 6, 4, legH, '#7a4f2c').vline(x + 2, y + 6, legH, '#9a6a3e');
  p.rect(x + w - 6, y + 6, 4, legH, '#7a4f2c').vline(x + w - 6, y + 6, legH, '#9a6a3e');
  // Werkzeugkiste
  p.rect(x + 12, y - 10, 22, 10, '#e0b13a').hline(x + 12, y - 10, 22, '#ffd25e').hline(x + 12, y - 5, 22, '#b48a22');
  p.rect(x + 19, y - 13, 8, 2, '#3a3644').rect(x + 21, y - 6, 4, 2, '#3a3644');
  // Tasse
  p.rect(x + 50, y - 6, 5, 6, '#e8e2ee').hline(x + 50, y - 6, 5, '#c9c2d2').px(x + 55, y - 4, '#e8e2ee').px(x + 56, y - 3, '#e8e2ee');
  // Schraubstock
  p.rect(x + w - 14, y - 7, 12, 7, '#5a6a8a').hline(x + w - 14, y - 7, 12, '#7a8aaa').rect(x + w - 18, y - 4, 4, 2, '#9a98a6');
  // Lavalampe (Glas bleibt dunkel – die Blasen kommen aus der Szene)
  const { x: lx, y: ly, w: lw, h: lh } = BAND_LAVA;
  p.rect(lx - 1, ly - 3, lw + 2, 3, '#a9a6b4').hline(lx - 1, ly - 3, lw + 2, '#d6d3e0');
  for (let j = 0; j < lh; j++) {
    const inset = j < 3 ? 1 : 0;
    p.hline(lx + inset, ly + j, lw - inset * 2, j % 5 === 0 ? '#4a1b5e' : '#541f68');
    p.px(lx + inset, ly + j, '#3a1448');
  }
  p.px(lx + 1, ly + 3, '#8a4aa8').px(lx + 1, ly + 4, '#8a4aa8');
  for (let j = 0; j < 6; j++) p.hline(lx - 1 - Math.floor(j / 3), ly + lh + j, lw + 2 + Math.floor(j / 3) * 2, j < 1 ? '#d6d3e0' : '#a9a6b4');
  p.hline(lx - 3, ly + lh + 5, lw + 6, '#6d6a78');
}

/** Altes Sofa: Cord in verblichenem Senfgelb, lila Decke, Flicken */
function sofaPix(): Pix {
  const p = new Pix(96, 48);
  const base = '#a8823a';
  const hi = '#c49d4c';
  const lo = '#7c5e27';
  // Rücken mit zwei Kissen
  p.rect(9, 2, 78, 24, base);
  p.hline(9, 2, 78, hi);
  for (let x = 11; x < 86; x += 3) p.vline(x, 4, 20, shade(base, 0.93));
  p.vline(48, 3, 22, lo);
  // Armlehnen
  for (const ax of [0, 83]) {
    p.rect(ax, 12, 13, 30, base);
    p.rect(ax, 12, 13, 3, hi);
    p.vline(ax + (ax ? 0 : 12), 15, 27, lo);
  }
  // Sitzkissen
  p.rect(13, 25, 70, 9, hi);
  p.hline(13, 25, 70, shade(hi, 1.12));
  p.vline(48, 25, 9, lo);
  // Front
  p.rect(13, 34, 70, 8, lo);
  p.hline(13, 34, 70, shade(lo, 0.85));
  // Füße
  for (const fx of [3, 90, 20, 74]) p.rect(fx, 42, 3, 4, '#3a2a1a');
  // lila Decke über linker Lehne
  p.rect(2, 10, 20, 8, '#7b5aa6');
  p.rect(4, 18, 9, 18, '#7b5aa6');
  p.hline(2, 10, 20, '#9a7cc4');
  for (let j = 12; j < 36; j += 3) p.hline(4, j, 9, '#6a4b92');
  for (let i = 4; i < 13; i += 2) p.vline(i, 36, 2, '#b9a2dc');
  // Magenta-Kissen + Flicken + Riss
  p.rect(64, 13, 14, 12, '#c0307e').hline(64, 13, 14, '#e0559e').hline(64, 24, 14, '#8a1c58');
  p.rect(28, 27, 7, 5, '#5a7a9a').px(28, 27, '#7a9aba');
  p.hline(55, 29, 6, '#e8dcb0').px(56, 28, '#e8dcb0').px(59, 30, '#e8dcb0');
  p.outline('#1d1824');
  return p;
}

/** Verstärker-Stapel: Topteil mit Reglern, Box mit Bespannung (ohne Logo) */
function ampPix(): Pix {
  const p = new Pix(46, 52);
  // Box
  p.rect(1, 14, 44, 37, '#1f1c24');
  p.rect(4, 17, 38, 31, '#3a3446');
  for (let j = 17; j < 48; j++) for (let i = 4; i < 42; i++) if ((i + j) % 3 === 0) p.px(i, j, '#2c2735');
  p.hline(4, 17, 38, '#4a4458');
  for (const [cx, cy] of [[1, 14], [42, 14], [1, 48], [42, 48]]) p.rect(cx, cy, 3, 3, '#cfc6b4');
  // Topteil
  p.rect(2, 1, 42, 13, '#1f1c24');
  p.rect(4, 4, 38, 6, '#c9bfa8');
  p.hline(4, 4, 38, '#e6dcc4');
  for (let i = 0; i < 6; i++) p.px(7 + i * 5, 6, '#2a2530').px(7 + i * 5, 7, '#2a2530');
  p.rect(37, 6, 2, 2, '#ff5fb4');
  p.rect(18, 0, 10, 2, '#3a3644');
  p.outline('#121016');
  return p;
}

/** Baustrahler auf Stativ (Linse zeigt nach rechts; gespiegelt für rechts) */
function worklightPix(): Pix {
  const p = new Pix(30, 100);
  // Stativ
  p.rect(14, 12, 2, 76, '#3a3644').vline(14, 12, 76, '#5a5666');
  for (let j = 0; j < 14; j++) {
    p.px(14 - Math.floor(j * 0.8), 86 + j, '#3a3644').px(15 + Math.floor(j * 0.8), 86 + j, '#3a3644');
  }
  p.vline(15, 86, 14, '#2b2733');
  p.rect(10, 12, 10, 2, '#2b2733');
  // Gehäuse (gelb) mit Bügel
  p.rect(9, 1, 14, 12, '#f0b13a');
  p.hline(9, 1, 14, '#ffd25e').vline(9, 1, 12, '#ffd25e').hline(9, 12, 14, '#b48a22');
  p.rect(5, 5, 4, 2, '#2b2733').rect(23, 5, 4, 2, '#2b2733');
  p.vline(5, 5, 9, '#2b2733').vline(26, 5, 9, '#2b2733');
  // Linse (vorne)
  p.rect(11, 3, 10, 8, '#fff6d0');
  for (let i = 12; i < 21; i += 2) p.vline(i, 3, 8, '#e9dca8');
  p.hline(11, 3, 10, '#ffffff');
  p.outline('#16131b');
  return p;
}

function fogMachinePix(): Pix {
  const p = new Pix(26, 13);
  p.rect(4, 1, 21, 11, '#25212c');
  p.hline(4, 1, 21, '#3a3644');
  for (let i = 8; i < 22; i += 3) p.vline(i, 3, 5, '#1a1720');
  p.rect(0, 5, 4, 3, '#5a5666').px(0, 6, '#16131b');
  p.px(21, 9, '#ff3a5a');
  p.rect(6, 12, 3, 1, '#16131b').rect(20, 12, 3, 1, '#16131b');
  p.outline('#121016');
  return p;
}

/** Kabel als Bogen über einen Stützpunkt (quadratische Bézier-Kurve), 2 px breit */
function cable(p: Pix, a: [number, number], m: [number, number], b: [number, number], col = '#1a1720', hi = '#3d3947') {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.4);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * m[0] + t * t * b[0];
    const y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * m[1] + t * t * b[1];
    p.px(x, y, col).px(x, y + 1, col);
    p.px(x, y - 1, hi);
  }
}

function rugRow(y: number) {
  const t = (y - 198) / 41;
  return [Math.round(88 - 26 * t), Math.round(392 + 26 * t)];
}

/** Garage: Decke, Betonsteinwand mit Rolltor-Loch, Boden, Einrichtung */
function paintGarage(p: Pix, w: number, h: number) {
  const S = BAND_STAGE;
  const r = rng(404);
  // Decke mit Balken
  p.rect(0, 0, w, S.BEAM, '#1d1924');
  for (let y = 4; y < S.BEAM; y += 9) p.rect(0, y, w, 3, '#26212f').hline(0, y, w, '#2e2938');
  p.rect(0, S.BEAM - 1, w, 5, '#2f2a38').hline(0, S.BEAM - 1, w, '#3e3848').hline(0, S.BEAM + 3, w, '#1c1822');
  // Rückwand
  blockWall(p, 0, S.BEAM + 4, w, S.RISER - S.BEAM - 4, 405);
  p.g.fillStyle = 'rgba(18, 12, 28, 0.35)';
  p.g.fillRect(0, S.BEAM + 4, w, 6);
  p.g.fillStyle = 'rgba(18, 12, 28, 0.18)';
  p.g.fillRect(0, S.BEAM + 10, w, 6);
  // Boden: Estrich, hinten dunkler, Fugen
  paintSky(p, 0, S.RISER, w, h - S.RISER, ['#46424e', '#4e4a56', '#57535f', '#5d5965', '#605c68']);
  p.speckle(0, S.RISER, w, h - S.RISER, '#69656f', 420, r);
  p.speckle(0, S.RISER, w, h - S.RISER, '#413d48', 300, r);
  for (let k = 0; k <= 60; k++) {
    const t = k / 60;
    p.px(S.DOOR_L - t * 120, S.RISER + t * (h - S.RISER), '#45414c').px(S.DOOR_R + t * 120, S.RISER + t * (h - S.RISER), '#45414c');
  }
  p.hline(0, 192, w, '#4b4752');
  p.hline(0, S.RISER, w, '#36323e');
  // Rolltor-Loch freistanzen (dahinter liegt die Ebene `far`)
  p.g.clearRect(S.DOOR_L, S.DOOR_T, S.DOOR_R - S.DOOR_L, S.RISER - S.DOOR_T);
  // Führungsschienen + Torkasten + unterste Lamelle mit Griff
  for (const x of [S.DOOR_L - 8, S.DOOR_R]) {
    p.rect(x, S.BEAM + 4, 8, S.RISER - S.BEAM - 4, '#6f6c7a');
    p.vline(x + 1, S.BEAM + 4, S.RISER - S.BEAM - 4, '#9a97a6').vline(x + 6, S.BEAM + 4, S.RISER - S.BEAM - 4, '#4a4756');
    p.rect(x + 3, S.BEAM + 4, 2, S.RISER - S.BEAM - 4, '#3a3744');
    for (let y = S.BEAM + 12; y < S.RISER; y += 22) p.px(x + 1, y, '#c9c6d4').px(x + 6, y, '#c9c6d4');
  }
  p.rect(S.DOOR_L - 12, S.BEAM + 3, S.DOOR_R - S.DOOR_L + 24, 15, '#8d8a98');
  for (let y = S.BEAM + 5; y < S.BEAM + 18; y += 3) p.hline(S.DOOR_L - 11, y, S.DOOR_R - S.DOOR_L + 22, '#7a7786');
  p.hline(S.DOOR_L - 12, S.BEAM + 3, S.DOOR_R - S.DOOR_L + 24, '#b0adbb').hline(S.DOOR_L - 12, S.BEAM + 17, S.DOOR_R - S.DOOR_L + 24, '#4a4756');
  p.rect(S.DOOR_L, S.DOOR_T - 4, S.DOOR_R - S.DOOR_L, 4, '#a9a6b4');
  p.hline(S.DOOR_L, S.DOOR_T - 4, S.DOOR_R - S.DOOR_L, '#c9c6d4').hline(S.DOOR_L, S.DOOR_T - 1, S.DOOR_R - S.DOOR_L, '#2a2732');
  p.rect(234, S.DOOR_T - 3, 12, 2, '#3a3744');
  // Bettlaken-Banner am Torkasten (Schrift kommt von der Szene)
  const bx = 176;
  const bw = 128;
  for (let i = 0; i < bw; i++) {
    const wave = Math.round(Math.sin(i * 0.19) * 1.2 + Math.sin(i * 0.07));
    const col = i % 23 < 2 ? '#c6bfd0' : i % 11 === 0 ? '#d2cbdc' : '#ddd7e6';
    p.vline(bx + i, S.BEAM + 6, 18 + wave, col);
    p.px(bx + i, S.BEAM + 24 + wave, '#b9b2c6');
  }
  p.hline(bx, S.BEAM + 6, bw, '#ebe6f2');
  for (const tx of [bx - 1, bx + bw - 7]) p.rect(tx, S.BEAM + 5, 8, 4, '#4a4756').hline(tx, S.BEAM + 5, 8, '#5e5b6a');
  p.px(bx + 30, S.BEAM + 20, '#c0307e').px(bx + 31, S.BEAM + 21, '#c0307e').px(bx + 97, S.BEAM + 9, '#c0307e');

  // Links: Eierkarton-Dämmung mit Postern, darunter das Sofa
  eggCartons(p, 2, S.BEAM + 10, S.DOOR_L - 12, 72, 406);
  poster(p, 12, S.BEAM + 16, 34, 42, '#f2c84a', '#1f1a26', ['NACHBAR', 'SCHRECK'], (cx, cy) => {
    // Haus mit Blitz
    p.rect(cx - 6, cy - 1, 12, 8, '#1f1a26');
    for (let d = 0; d < 6; d++) p.hline(cx - 7 + d, cy - 2 - d, 14 - d * 2, '#1f1a26');
    p.rect(cx - 2, cy + 2, 4, 5, '#f2c84a');
    // Blitz schlägt ins Dach
    p.map(cx + 3, cy - 12, ['..##', '.##.', '####', '.##.', '##..', '#...'], { '#': '#c0307e' });
  });
  poster(p, 106, S.BEAM + 22, 34, 44, '#c0307e', '#fdf0f6', ['DIE', 'KABEL', 'BINDER'], (cx, cy) => {
    // Stecker
    p.rect(cx - 4, cy - 3, 8, 6, '#ffd25e').hline(cx - 4, cy - 3, 8, '#fff1b0');
    p.rect(cx - 3, cy - 6, 2, 3, '#fdf0f6').rect(cx + 1, cy - 6, 2, 3, '#fdf0f6');
    p.vline(cx, cy + 3, 4, '#1f1a26');
  });
  p.draw(sofaPix(), 4, 124);

  // Rechts: Wandteppich, Lochwand, Werkbank
  wallRug(p, 336, S.BEAM + 14, 50, 54);
  pegboard(p, 396, S.BEAM + 16, 80, 58);
  workbench(p, 330, 118, 148);

  // Podest der hinteren Reihe: Paletten mit Teppichrest
  const rl = 68;
  const rw = 344;
  p.rect(rl, S.RISER, rw, 5, '#3a3245');
  p.hline(rl, S.RISER, rw, '#4d4459');
  p.speckle(rl, S.RISER + 1, rw, 4, '#463d52', 80, r);
  p.rect(rl, S.RISER + 5, rw, 5, '#2c2636').hline(rl, S.RISER + 9, rw, '#231e2b');
  p.rect(rl, S.RISER + 10, rw, 10, '#1a161f');
  for (let x = rl; x < rl + rw; x += 2) if ((x - rl) % 43 > 8) p.vline(x, S.RISER + 10, 8, x % 4 ? '#7b6347' : '#6b5540');
  for (let x = rl; x <= rl + rw - 9; x += 43) {
    p.rect(x, S.RISER + 10, 9, 9, '#94775a');
    p.hline(x, S.RISER + 10, 9, '#ad8f6c');
  }
  p.rect(rl, S.RISER + 18, rw, 2, '#5e4a34');

  // Ölfleck(e) auf dem Estrich
  p.ellipse(334, 186, 15, 4, '#2f2c36');
  p.ellipse(322, 188, 7, 3, '#2f2c36');
  p.ellipse(346, 184, 5, 2, '#2f2c36');
  p.ellipse(333, 186, 9, 2, '#38343f');
  p.px(328, 185, '#6a4a7e').px(331, 186, '#3f6a6a').px(336, 185, '#7a6a3a').px(339, 187, '#6a4a7e').px(325, 188, '#3f6a6a');
  p.ellipse(150, 190, 6, 2, '#34303b');
  p.px(150, 190, '#5a4a6e');

  // Teppich unter der vorderen Reihe
  for (let y = 198; y < 240; y++) {
    const [xl, xr] = rugRow(y);
    const edge = y < 201 || y > 236;
    for (let x = xl; x < xr; x++) {
      const inB = x < xl + 4 || x >= xr - 4;
      let c = '#2e2340';
      if (edge || inB) c = '#6b2a66';
      else if (y === 201 || y === 236 || x === xl + 4 || x === xr - 5) c = '#c99a32';
      else if ((x + y * 3) % 26 === 0 || (x - y * 3 + 2000) % 26 === 0) c = '#3a2c4e';
      p.px(x, y, c);
    }
  }
  p.ellipse(240, 219, 44, 9, '#3b2a4f');
  p.ellipse(240, 219, 40, 7.5, '#2e2340');
  for (let x = 62; x < 418; x += 2) p.vline(x, 240, 2, '#d8ccb0');

  // Kabelsalat: Steckdosenleiste vor dem Podest, Kabel zu Verstärkern, Nebelmaschine und Bühne
  cable(p, [226, 187], [140, 192], [48, 206]);
  cable(p, [246, 187], [340, 194], [432, 206]);
  cable(p, [242, 188], [330, 214], [404, 234]);
  cable(p, [44, 222], [70, 238], [120, 228]);
  cable(p, [436, 222], [404, 246], [356, 232]);
  cable(p, [120, 228], [150, 220], [180, 234]);
  p.ellipse(104, 186, 9, 3, '#1a1720');
  p.ellipse(104, 186, 7, 1.8, '#5f5b67');
  p.ellipse(105, 187, 6, 1.6, '#1a1720');
  p.ellipse(105, 187, 4, 1, '#5f5b67');
  cable(p, [113, 187], [130, 184], [140, 180]);
  p.rect(224, 184, 24, 5, '#aaa5b5').hline(224, 184, 24, '#c6c1d0').hline(224, 188, 24, '#77737f');
  p.rect(225, 185, 3, 2, '#ff3a5a');
  for (let i = 231; i < 247; i += 5) p.rect(i, 185, 2, 2, '#3a3644');
  p.vline(476, 124, 26, '#1a1720');
  p.vline(475, 124, 20, '#1a1720');

  // Verstärker, Baustrahler, Nebelmaschine
  const amp = ampPix();
  p.draw(amp, 5, 190);
  p.draw(amp, w - 51, 190, true);
  const wl = worklightPix();
  for (const l of BAND_WORKLIGHTS) p.draw(wl, l.x - 16 + (l.flip ? 2 : 0), l.y - 7, l.flip);
  p.draw(fogMachinePix(), BAND_FOG.x, BAND_FOG.y - 6);

  // Lichterkette: Kabel zwischen den Haken
  for (let x = 2; x < 478; x++) p.px(x, stringY(x), '#16131b');
  for (const [hx] of STRING_HOOKS) p.rect(hx - 1, 35, 2, 2, '#8d8a98');
  for (const [bx, by] of bandBulbSpots()) p.rect(bx - 1, by - 3, 2, 2, '#16131b');
  // Haken der hängenden Glühbirnen
  for (const b of BAND_HANGING) p.rect(b.x - 1, b.y - 1, 3, 2, '#8d8a98');
}

/** Hintergrund 480 × 270 in Ebenen (siehe Kopfkommentar) */
export function paintBandGarage(p: Pix, layer: BgLayer = 'all', w = 480, h = 270) {
  const on = bgLayers(layer);
  if (on.far) paintOutside(p);
  if (on.mid) paintFence(p);
  if (on.near) paintGarage(p, w, h);
}

/** Rollladen (Lamellen) für ein Fenster der Nachbarn – Szene zieht ihn per scaleY herunter */
export function shutterPix(w: number, h: number): Pix {
  const p = new Pix(w + 2, h + 2);
  for (let j = 0; j < h + 2; j++) p.hline(0, j, w + 2, j % 2 ? '#6f6880' : '#8a8296');
  p.hline(0, h + 1, w + 2, '#4a4458');
  return p;
}

/** Hängende Glühbirne: Kabel (len px), Fassung, Glas (weiß, wird eingefärbt) – Ursprung oben Mitte */
export function hangingBulbPix(len: number): Pix {
  const p = new Pix(7, len + 9);
  p.vline(3, 0, len, '#16131b');
  p.rect(2, len, 3, 3, '#2b2733');
  p.rect(1, len + 3, 5, 4, '#ffffff');
  p.rect(2, len + 7, 3, 1, '#ffffff');
  p.px(2, len + 4, '#e8e8e8');
  p.outline('#16131b');
  return p;
}

/** Weicher Lichtpunkt (additiv, wird eingefärbt) */
export function glowDot(): HTMLCanvasElement {
  const s = 32;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  return c;
}

/** Nebelschwade (pixelig, weiß – Szene färbt lila ein und blendet halbtransparent) */
export function fogPuff(seed: number): Pix {
  const r = rng(seed);
  const p = new Pix(40, 14);
  for (let k = 0; k < 7; k++) p.ellipse(8 + r() * 24, 7 + (r() - 0.5) * 4, 5 + r() * 6, 3 + r() * 2.5, k % 2 ? '#ffffff' : '#f2eef8');
  return p;
}

/** Blase der Lavalampe */
export function lavaBlob(): Pix {
  const p = new Pix(5, 6);
  p.ellipse(2.5, 3, 2.5, 3, '#ffffff');
  return p;
}

// ------------------------------------------------------------------ Instrumente (Avatar-Raster, ×2 skaliert)

/** Position (Avatar-Pixel, links oben) der Instrument-Grafik */
export const BAND_PROP_AT: Record<string, [number, number]> = {
  drums: [-5, 16],
  bass: [1, 9],
  chords: [2, 12],
  melody: [8, 10],
  shaker: [11, 12],
};

export function drumKit(): Pix {
  const p = new Pix(26, 12);
  // Becken links auf Ständer
  p.vline(3, 3, 9, '#8a857c');
  p.hline(0, 2, 7, '#e8c25a').hline(1, 1, 5, '#ffd25e');
  // Snare rechts
  p.rect(18, 4, 7, 4, '#f4efe2').hline(18, 4, 7, '#c9c3b5').hline(18, 7, 7, '#a7a39a');
  p.vline(21, 8, 4, '#8a857c');
  // Bassdrum vorne Mitte
  p.disc(12.5, 7, 5.6, '#e0503f');
  p.disc(12.5, 7, 4.2, '#f4efe2');
  p.disc(12.5, 7, 1.6, '#e0503f');
  // Sticks
  p.px(8, 1, C.woodLight).px(9, 2, C.woodLight).px(17, 1, C.woodLight).px(16, 2, C.woodLight);
  p.outline(C.outline);
  return p;
}

export function bassGuitar(): Pix {
  const p = new Pix(16, 14);
  // Hals diagonal nach rechts oben
  for (let i = 0; i < 10; i++) p.px(6 + i, 9 - Math.floor(i * 0.9), '#5e3518');
  p.rect(14, 0, 2, 2, '#2d1b12');
  // Korpus
  p.ellipse(4.5, 10, 4, 3.2, '#7a3fb0');
  p.ellipse(4, 9.5, 2.4, 1.8, '#9b5fc0');
  p.px(5, 10, '#f4efe2');
  p.outline(C.outline);
  return p;
}

export function ukulele(): Pix {
  const p = new Pix(12, 10);
  for (let i = 0; i < 7; i++) p.px(5 + i, 6 - Math.floor(i * 0.8), '#8d5629');
  p.rect(10, 0, 2, 2, '#5e3518');
  p.ellipse(3.5, 6.5, 3.2, 2.8, '#d39a5c');
  p.disc(4, 6, 1, '#5e3518');
  p.outline(C.outline);
  return p;
}

export function trumpet(): Pix {
  const p = new Pix(13, 6);
  p.hline(0, 3, 9, '#e8c25a');
  p.hline(0, 2, 2, '#c99a2b');
  p.rect(3, 1, 4, 1, '#d99a2b');
  p.px(4, 0, '#ffd25e').px(6, 0, '#ffd25e');
  // Schalltrichter
  p.rect(9, 1, 2, 5, '#ffd25e');
  p.rect(11, 0, 2, 6, '#ffe39a');
  p.outline(C.outline);
  return p;
}

/** Rassel-Shaker (Maraca): bunter Kopf mit Zickzack-Band am Holzgriff */
export function shakerPix(): Pix {
  const p = new Pix(6, 8);
  p.vline(3, 5, 3, '#8d5629');
  p.disc(3, 3, 2.6, '#e0503f');
  p.overlayOn(() => {
    p.px(1, 3, C.gold).px(2, 2, C.gold).px(3, 3, C.gold).px(4, 2, C.gold).px(5, 3, C.gold);
    p.px(2, 1, '#f08a7e');
  });
  p.outline(C.outline);
  return p;
}

export const BAND_PROPS: Record<string, () => Pix> = { drums: drumKit, bass: bassGuitar, chords: ukulele, melody: trumpet, shaker: shakerPix };

/** Grünes „bereit“-Abzeichen mit Haken (über dem Kopf, solange die Instrumente gewählt werden) */
export function readyBadge(): Pix {
  const p = new Pix(13, 13);
  p.disc(6.5, 6.5, 5, '#46b04a');
  p.disc(6.5, 5.5, 3.5, '#5fc45e');
  for (const [x, y] of [[3, 6], [4, 7], [5, 8], [6, 7], [7, 6], [8, 5], [9, 4]]) p.px(x, y, '#fdf7ea').px(x, y + 1, '#fdf7ea');
  p.outline(C.outline);
  return p;
}

/** Achtelnote (weiß, wird eingefärbt) */
export function noteGlyph(): Pix {
  const p = new Pix(7, 9);
  p.vline(4, 0, 7, '#ffffff');
  p.px(5, 0, '#ffffff').px(6, 1, '#ffffff').px(6, 2, '#ffffff');
  p.rect(1, 6, 4, 3, '#ffffff');
  p.outline(shade('#2d1b12', 1));
  return p;
}

/** Lichtkegel (weiß, halbtransparent, wird eingefärbt und additiv geblendet) */
export function lightCone(): HTMLCanvasElement {
  const w = 70;
  const h = 170;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const half = 2 + (y / h) * (w / 2 - 2);
    const a = 0.55 * (1 - y / h) ** 0.8;
    g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    g.fillRect(Math.round(w / 2 - half), y, Math.round(half * 2), 1);
  }
  return c;
}
