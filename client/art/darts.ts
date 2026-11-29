import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { DARTS, dartSegmentIndex } from '../../shared/darts';

/** Lage der Scheibe in der TV-Welt (480 × 270) */
export const DART_TV = {
  CX: 198,
  CY: 143,
  /** Pixel pro mm: Doppelring außen (170 mm) = 96 px */
  S: 96 / DARTS.DOUBLE_OUT,
  /** Zahlenring bis hier, dann Metallrand */
  NUM_R: 113,
  RIM_R: 116,
};

export const DART_COLORS = {
  dark: '#2a2420',
  light: '#ecdcb4',
  red: '#d0412f',
  green: '#2f9150',
  wire: '#b9b4a8',
  surround: '#1f1916',
  numbers: '#f2ead8',
};

/**
 * Dartscheibe als Pixel-Art (Mitte = Bildmitte). `S` = Pixel pro mm, `numR`/`rimR` = Radien von Zahlenring und Rand.
 * Gezeichnet wird pixelweise (Polarkoordinaten), damit die Ringe sauber rund und pixelscharf sind.
 */
export function dartboardPix(S = DART_TV.S, numR = DART_TV.NUM_R, rimR = DART_TV.RIM_R): Pix {
  const size = Math.ceil(rimR) * 2 + 2;
  const c = size / 2;
  const p = new Pix(size, size);
  const img = p.g.createImageData(size, size);
  const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const cols = Object.fromEntries(Object.entries(DART_COLORS).map(([k, v]) => [k, rgb(v)])) as Record<keyof typeof DART_COLORS, number[]>;
  const rim = rgb('#9aa0a8');
  const rimHi = rgb('#d6dae0');
  const rimLo = rgb('#5d626b');
  const r = rng(4711);
  const wireW = 0.55; // px
  const ringEdges = [DARTS.BULL_IN, DARTS.BULL_OUT, DARTS.TRIPLE_IN, DARTS.TRIPLE_OUT, DARTS.DOUBLE_IN, DARTS.DOUBLE_OUT];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const rp = Math.hypot(dx, dy);
      if (rp > rimR) continue;
      let col: number[];
      if (rp > numR) {
        // Metallrand mit Licht oben links
        const lit = (-dx - dy) / rp;
        col = lit > 0.45 ? rimHi : lit < -0.45 ? rimLo : rim;
      } else {
        const mm = rp / S;
        if (mm > DARTS.DOUBLE_OUT) col = cols.surround;
        else if (mm <= DARTS.BULL_IN) col = cols.red;
        else if (mm <= DARTS.BULL_OUT) col = cols.green;
        else {
          const idx = dartSegmentIndex({ x: dx, y: dy });
          const even = idx % 2 === 0;
          const scoring = (mm >= DARTS.TRIPLE_IN && mm <= DARTS.TRIPLE_OUT) || mm >= DARTS.DOUBLE_IN;
          col = scoring ? (even ? cols.red : cols.green) : even ? cols.dark : cols.light;
          // Segmentdrähte
          const deg = (Math.atan2(dx, -dy) * 180) / Math.PI + 9;
          const m = ((deg % 18) + 18) % 18;
          const toEdge = Math.min(m, 18 - m);
          if (rp * Math.sin((toEdge * Math.PI) / 180) < wireW) col = cols.wire;
        }
        if (mm > DARTS.BULL_IN - 2 && ringEdges.some((e) => Math.abs(rp - e * S) < wireW)) col = cols.wire;
      }
      // leichte Sisal-Struktur
      const k = col === rim || col === rimHi || col === rimLo ? 0 : (r() - 0.5) * 14;
      const o = (y * size + x) * 4;
      img.data[o] = Math.max(0, Math.min(255, col[0] + k));
      img.data[o + 1] = Math.max(0, Math.min(255, col[1] + k));
      img.data[o + 2] = Math.max(0, Math.min(255, col[2] + k));
      img.data[o + 3] = 255;
    }
  }
  p.g.putImageData(img, 0, 0);
  return p;
}

/** Dart von vorn-schräg: Spitze unten links (Pixel 0,10), Flight in Spielerfarbe oben rechts. 11 × 11 */
export function dartPix(color: string): Pix {
  const p = new Pix(11, 11);
  const steel = '#c9ced6';
  const barrel = '#8a9099';
  p.px(0, 10, '#eef1f5').px(1, 9, steel);
  p.rect(2, 7, 2, 2, barrel).px(2, 8, steel).px(3, 7, '#6c727b');
  p.px(4, 6, '#3b3b4f').px(5, 5, '#3b3b4f');
  // Flight: zwei Flügel
  p.map(5, 0, ['..XXX.', '.XXXXX', 'XXXXX.', 'XXXX..', '.XX...'], { X: color });
  p.overlayOn(() => {
    p.px(7, 1, shade(color, 1.45)).px(8, 1, shade(color, 1.45));
    p.px(6, 3, shade(color, 0.7)).px(7, 4, shade(color, 0.7));
  });
  p.px(5, 5, '#3b3b4f');
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Kulisse: englischer Pub

/** Farbwelt des Pubs: Mahagoni, Flaschengrün, Messing */
export const PUB_COLORS = {
  ceiling: '#150b07',
  mahogany: '#5c2617',
  mahoganyLight: '#7d3a22',
  mahoganyHi: '#a0573a',
  mahoganyDark: '#3e170d',
  mahoganyDarker: '#250d07',
  tiles: ['#245440', '#2a5e48', '#204c3a'],
  tileHi: '#5a9a77',
  grout: '#10261d',
  ochre: '#b48a38',
  ochreDark: '#8a6626',
  brass: '#d9a441',
  brassHi: '#f7da8a',
  brassLo: '#9c6b22',
  brassDark: '#5e3c12',
  slate: '#25322c',
};

/** Kreidefarben für die Tafeln (Spielstand, Runde, Regeln) */
export const CHALK = {
  white: '#efeee4',
  dim: '#a9b5ad',
  yellow: '#f3d977',
  red: '#f7a08b',
  blue: '#a6d6f4',
  /** schon geworfene Darts (Striche auf der Tafel) */
  used: 0x4d5c54,
};

export type PintKind = 'ale' | 'stout' | 'lager';

/** Wo die Kulisse was hat – die Szene legt dort Regen, Licht, Bläschen und den Schriftzug drüber */
export const PUB = {
  /** Messinglampen über der Scheibe: Mitte und Unterkante des Schirms */
  lamps: [
    { x: 154, y: 20 },
    { x: 242, y: 20 },
  ],
  /** Fensterglas (Nacht, Regen) */
  window: { x: 9, y: 127, w: 58, h: 46 },
  /** Spiegelglas mit Brauerei-Schriftzug */
  mirror: { x: 336, y: 150, w: 126, h: 88 },
  /** Oberkante der Ablage unten */
  ledgeY: 246,
  /** Pints auf der Ablage: linke Kante des Bildes (11 × 20), Oberkante `PINT_Y` */
  pints: [
    { x: 14, kind: 'ale' },
    { x: 37, kind: 'stout' },
    { x: 446, kind: 'lager' },
  ] as { x: number; kind: PintKind }[],
};
export const PINT_Y = PUB.ledgeY - 15;

const P = PUB_COLORS;

/**
 * Hintergrund: gemütlicher Pub – Stuckleiste mit Messingschiene, dunkelgrüne Wandfliesen mit ockerfarbenem Fries,
 * Mahagoni-Vertäfelung, eine Ablage mit Bierdeckeln und Pints, links ein Schiebefenster in die verregnete Nacht,
 * rechts ein Spiegel (Schriftzug legt die Szene drüber), zwei Messinglampen über der Scheibe.
 * Licht fällt von den Lampen: die Wand ist um die Scheibe am hellsten und wird zum Rand hin dunkel.
 */
export function paintDartsPub(p: Pix, w: number, h: number) {
  const r = rng(808);
  // ---- Decke + Stuckleiste + Messingschiene
  p.rect(0, 0, w, 6, P.ceiling);
  for (let x = 0; x < w; x += 23) p.vline(x, 0, 5, '#0c0604');
  p.hline(0, 5, w, P.mahoganyDarker);
  p.hline(0, 6, w, P.mahoganyHi).hline(0, 7, w, P.mahoganyLight);
  p.rect(0, 8, w, 3, P.mahoganyDarker);
  for (let x = 1; x < w; x += 6) p.rect(x, 8, 4, 3, P.mahogany).hline(x, 8, 4, P.mahoganyLight);
  p.hline(0, 11, w, P.mahoganyDark);
  p.hline(0, 12, w, P.brass).hline(0, 13, w, P.brassLo);
  for (let x = 3; x < w; x += 9) p.px(x, 12, P.brassHi);

  // ---- Fliesen: oben ein Fries, dann Metro-Fliesen im Verband, unten nochmal ein Fries
  frieze(p, 14, w);
  const top = 20;
  const bottom = 180;
  p.rect(0, top, w, bottom - top, P.grout);
  for (let row = 0, y = top; y < bottom; row++, y += 6) {
    for (let x = row % 2 ? -6 : 0; x < w; x += 12) {
      const base = P.tiles[Math.floor(r() * 3)];
      const th = Math.min(5, bottom - y - 1);
      if (th <= 0) continue;
      p.rect(x, y, 11, th, base);
      p.hline(x, y, 11, shade(base, 1.16)).vline(x, y, th, shade(base, 1.08));
      if (th === 5) p.hline(x + 1, y + 4, 10, shade(base, 0.84));
      // Glasur glänzt
      if (r() < 0.35) p.hline(x + 2 + Math.floor(r() * 4), y + 1, 2 + Math.floor(r() * 2), P.tileHi);
    }
  }
  frieze(p, bottom, w);

  // ---- Profilleiste + Mahagoni-Vertäfelung
  p.hline(0, 186, w, P.mahoganyHi).rect(0, 187, w, 2, P.mahoganyLight).hline(0, 189, w, P.mahogany).hline(0, 190, w, P.mahoganyDarker);
  p.rect(0, 191, w, h - 191, P.mahogany);
  for (let x = -6; x < w; x += 40) {
    // Rahmenholz mit Maserung
    for (let i = 0; i < 4; i++) p.hline(x + Math.floor(r() * 30), 192 + Math.floor(r() * 50), 4 + Math.floor(r() * 8), P.mahoganyDark);
    // Kassette: Fase oben/links hell, unten/rechts dunkel
    const px = x + 6;
    const pw = 28;
    p.rect(px, 196, pw, 46, P.mahoganyDarker);
    p.rect(px + 1, 197, pw - 2, 44, P.mahoganyLight);
    p.rect(px + 2, 198, pw - 3, 43, P.mahoganyDark);
    p.rect(px + 3, 199, pw - 5, 40, P.mahogany);
    for (let i = 0; i < 5; i++) p.vline(px + 4 + Math.floor(r() * (pw - 8)), 200 + Math.floor(r() * 20), 6 + Math.floor(r() * 14), shade(P.mahogany, 0.88));
    p.vline(x + 39, 191, h - 191, P.mahoganyDark);
  }

  // ---- Ablage für die Gläser (Oberseite, Messingkante, Stirnseite, Schatten)
  const ly = PUB.ledgeY;
  p.hline(0, ly, w, P.mahoganyDarker);
  p.rect(0, ly + 1, w, 4, P.mahoganyLight);
  p.hline(0, ly + 1, w, P.mahogany);
  for (let x = 0; x < w; x += 2) if (r() < 0.25) p.hline(x, ly + 2 + Math.floor(r() * 3), 3 + Math.floor(r() * 6), P.mahoganyHi);
  p.hline(0, ly + 5, w, P.brassHi).hline(0, ly + 6, w, P.brass);
  p.rect(0, ly + 7, w, 4, P.mahoganyDark).hline(0, ly + 10, w, P.mahoganyDarker);
  p.rect(0, ly + 11, w, 2, '#2c0f08');

  // ---- Fensterrahmen (das Glas kommt nach dem Licht)
  const wn = PUB.window;
  p.rect(wn.x - 4, wn.y - 4, wn.w + 8, wn.h + 8, P.mahoganyDarker);
  p.rect(wn.x - 3, wn.y - 3, wn.w + 6, wn.h + 6, P.mahogany);
  p.hline(wn.x - 3, wn.y - 3, wn.w + 6, P.mahoganyHi).vline(wn.x - 3, wn.y - 3, wn.h + 6, P.mahoganyLight);
  p.rect(wn.x - 6, wn.y + wn.h + 3, wn.w + 12, 4, P.mahoganyLight);
  p.hline(wn.x - 6, wn.y + wn.h + 3, wn.w + 12, P.mahoganyHi).hline(wn.x - 6, wn.y + wn.h + 6, wn.w + 12, P.mahoganyDarker);

  // ---- Spiegelrahmen (Glas + Schriftzug später)
  const mi = PUB.mirror;
  p.rect(mi.x - 5, mi.y - 5, mi.w + 10, mi.h + 10, P.mahoganyDarker);
  p.rect(mi.x - 4, mi.y - 4, mi.w + 8, mi.h + 8, P.mahogany);
  p.hline(mi.x - 4, mi.y - 4, mi.w + 8, P.mahoganyHi).vline(mi.x - 4, mi.y - 4, mi.h + 8, P.mahoganyLight);
  p.hline(mi.x - 4, mi.y + mi.h + 3, mi.w + 8, P.mahoganyDark).vline(mi.x + mi.w + 3, mi.y - 4, mi.h + 8, P.mahoganyDark);
  // Zierkopf oben in der Mitte
  p.rect(mi.x + mi.w / 2 - 14, mi.y - 9, 28, 5, P.mahogany).hline(mi.x + mi.w / 2 - 14, mi.y - 9, 28, P.mahoganyHi);
  p.rect(mi.x + mi.w / 2 - 6, mi.y - 12, 12, 3, P.mahoganyLight).hline(mi.x + mi.w / 2 - 6, mi.y - 12, 12, P.mahoganyHi);

  // ---- Schatten und schwarze Umrandung hinter der Scheibe
  const { CX, CY } = DART_TV;
  disc(p, CX + 4, CY + 6, 127, () => '#160a06', 0.5);
  disc(p, CX, CY, 125, (dx, dy, rr) => {
    if (rr > 123.6) return (-dx - dy) / rr > 0.3 ? P.brassHi : (-dx - dy) / rr < -0.5 ? P.brassDark : P.brassLo;
    const lit = (-dx - dy) / rr;
    return rr > 121 && lit > 0.55 ? '#3a2e2a' : '#151012';
  });

  // ---- Licht der Lampen (alles bisher Gemalte)
  lampLight(p, w, h);

  // ---- Nachtfenster mit Dächern und Laterne
  paintNight(p, wn.x, wn.y, wn.w, wn.h);
  // ---- Spiegelglas
  paintMirror(p, mi.x, mi.y, mi.w, mi.h);
  // ---- Messinglampen
  for (const l of PUB.lamps) p.draw(lampPix(), l.x - 15, 0);
  // ---- Pferdemessing am Lederriemen (typischer Pub-Schmuck) unter dem Fenster
  horseBrasses(p, 61, 191);
  // ---- Bierdeckel + Pints
  const mats: [number, string][] = [
    [19, '#a8302a'],
    [42, '#24507e'],
    [451, '#a8302a'],
  ];
  for (const [x, col] of mats) mat(p, x, ly + 3, col);
  // lose Bierdeckel
  p.ellipse(66, ly + 3, 6, 1.6, '#efe2c0').ellipse(66, ly + 3, 4.6, 1, '#2f6b3a');
  p.ellipse(468, ly + 3, 6, 1.6, '#efe2c0').ellipse(468, ly + 3, 4.6, 1, '#24507e');
  for (const pt of PUB.pints) p.draw(pintPix(pt.kind), pt.x, PINT_Y);
}

/** Ockerfarbener Fliesenfries (6 px) mit grünen Rauten */
function frieze(p: Pix, y: number, w: number) {
  p.rect(0, y, w, 6, P.ochre);
  p.hline(0, y, w, P.grout).hline(0, y + 5, w, P.grout);
  for (let x = 0; x < w; x += 8) {
    p.map(x, y + 1, ['...X....', '..XOX...', '...X....', '........'], { X: P.tiles[2], O: P.brassHi });
    p.vline(x + 7, y + 1, 4, P.ochreDark);
  }
}

/** Pixelgenaue Kreisscheibe um (cx, cy) mit Radius r1; Farbe pro Pixel (Abstand zur Mitte), optional halbdurchsichtig */
function disc(p: Pix, cx: number, cy: number, r1: number, col: (dx: number, dy: number, r: number) => string, alpha = 1) {
  p.g.save();
  p.g.globalAlpha = alpha;
  for (let y = Math.floor(cy - r1); y <= Math.ceil(cy + r1); y++) {
    for (let x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const rr = Math.hypot(dx, dy);
      if (rr > r1) continue;
      p.px(x, y, col(dx, dy, rr || 1));
    }
  }
  p.g.restore();
}

/** 4×4-Bayer-Matrix für geordnetes Dithern (Lichtstufen ohne weiche Verläufe) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Lampenlicht: heller, warmer Kegel um die Scheibe, zum Rand hin dunkler – in Stufen gedithert */
function lampLight(p: Pix, w: number, h: number) {
  const img = p.g.getImageData(0, 0, w, h);
  const d = img.data;
  const STEP = 0.07;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (!d[o + 3]) continue;
      let L = 0.52 + 0.6 * Math.exp(-(((x - DART_TV.CX) / 185) ** 2 + ((y - 72) / 140) ** 2));
      for (const l of PUB.lamps) L += 0.26 * Math.exp(-(((x - l.x) / 34) ** 2 + ((y - l.y - 8) / 18) ** 2));
      const k = Math.min(1.18, Math.floor(L / STEP + BAYER[(y & 3) * 4 + (x & 3)] / 16) * STEP);
      if (k <= 1) {
        d[o] *= k;
        d[o + 1] *= k * 0.97;
        d[o + 2] *= k * 0.9;
      } else {
        const e = k - 1;
        d[o] += (255 - d[o]) * e * 0.8;
        d[o + 1] += (255 - d[o + 1]) * e * 0.55;
        d[o + 2] += (255 - d[o + 2]) * e * 0.2;
      }
    }
  }
  p.g.putImageData(img, 0, 0);
}

/** Blick aus dem Fenster: Nachthimmel, Dächer mit erleuchteten Fenstern, Laterne im Regen */
function paintNight(p: Pix, x: number, y: number, w: number, h: number) {
  const sky = ['#0a0e22', '#0e1430', '#131a3b', '#1a2246', '#222a50'];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const t = (j / h) * (sky.length - 1) + BAYER[(j & 3) * 4 + (i & 3)] / 16 - 0.5;
      p.px(x + i, y + j, sky[Math.max(0, Math.min(sky.length - 1, Math.round(t)))]);
    }
  }
  // Laterne rechts: Lichthof
  const lx = x + w - 10;
  const ly = y + 13;
  for (const [rad, col] of [
    [13, '#262c50'],
    [9, '#353559'],
    [5, '#5b5162'],
  ] as [number, string][]) {
    p.clip(x, y, w, h, () => p.disc(lx, ly, rad, col));
  }
  // Dächer und Schornsteine
  const roof = '#070a14';
  const sil = [30, 30, 29, 28, 27, 26, 26, 27, 28, 29, 30, 30, 24, 24, 24, 24, 24, 24, 24, 24, 24, 28, 28, 33, 33, 32, 31, 30, 29, 28, 27, 26, 25, 25, 26, 27, 28, 29, 30, 31, 32, 33, 33, 33, 33, 29, 29, 29, 29, 29, 29, 29, 29, 29, 29, 29, 29, 29];
  for (let i = 0; i < w; i++) p.vline(x + i, y + (sil[i] ?? 30), h - (sil[i] ?? 30), roof);
  p.rect(x + 5, y + 21, 3, 6, roof).rect(x + 4, y + 20, 5, 1, roof);
  p.rect(x + 31, y + 25, 2, 5, roof).rect(x + 37, y + 22, 3, 6, roof);
  // erleuchtete Fenster
  for (const [i, j, c] of [
    [3, 34, '#f2c66a'],
    [8, 37, '#c98f3a'],
    [15, 29, '#f2c66a'],
    [18, 33, '#f2c66a'],
    [26, 36, '#c98f3a'],
    [48, 34, '#f2c66a'],
    [52, 38, '#c98f3a'],
  ] as [number, number, string][]) {
    p.rect(x + i, y + j, 2, 2, c);
  }
  // Laternenpfahl + Kopf
  p.vline(lx, ly + 2, h - 15, '#05070e');
  p.rect(lx - 1, ly - 1, 3, 3, '#fff2c0').px(lx, ly - 2, '#05070e');
  // beschlagenes Glas unten
  for (let j = h - 3; j < h; j++) {
    for (let i = 0; i < w; i++) if (BAYER[(j & 3) * 4 + (i & 3)] / 16 < (j - (h - 4)) / 6) p.px(x + i, y + j, '#252d4c');
  }
}

/** Spiegelglas: dunkel, mit schrägen Reflexen und geschliffener Kante */
function paintMirror(p: Pix, x: number, y: number, w: number, h: number) {
  p.rect(x, y, w, h, '#28313d');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const s = (i + j * 0.9) % 70;
      if (s > 8 && s < 17 && BAYER[(j & 3) * 4 + (i & 3)] < 9) p.px(x + i, y + j, '#384453');
      if (s > 19 && s < 22) p.px(x + i, y + j, '#4c5a6c');
    }
  }
  // geschliffene Kante
  p.hline(x, y, w, '#8796a6').vline(x, y, h, '#6f7e8f');
  p.hline(x, y + h - 1, w, '#161b23').vline(x + w - 1, y, h, '#161b23');
  p.hline(x + 1, y + 1, w - 2, '#3f4b5b').vline(x + 1, y + 1, h - 2, '#3f4b5b');
  // Vergoldete Ecken und Zierlinie unter dem Schriftzug
  for (const [cx, cy, sx, sy] of [
    [x + 3, y + 3, 1, 1],
    [x + w - 4, y + 3, -1, 1],
    [x + 3, y + h - 4, 1, -1],
    [x + w - 4, y + h - 4, -1, -1],
  ]) {
    p.px(cx, cy, P.brass)
      .px(cx + sx, cy, P.brassLo)
      .px(cx + 2 * sx, cy, P.brassLo)
      .px(cx, cy + sy, P.brassLo)
      .px(cx, cy + 2 * sy, P.brassLo);
  }
  const ly = y + h - 18;
  p.hline(x + w / 2 - 34, ly, 68, P.brassLo).hline(x + w / 2 - 22, ly, 44, P.brass);
  p.rect(x + w / 2 - 1, ly - 1, 3, 3, P.brassHi).px(x + w / 2, ly, P.brass);
  // Lichtpunkte der Lampen im Spiegel
  p.rect(x + 14, y + 6, 2, 1, '#8a7a52').px(x + 15, y + 5, '#6a5e42');
}

/** Hängelampe aus Messing (31 × 23): Rosette an der Decke, Kette, gewölbter Schirm mit Zierring, unten die Öffnung (y 20) */
export function lampPix(): Pix {
  const p = new Pix(31, 23);
  const cx = 15;
  p.rect(cx - 4, 0, 9, 2, P.brassLo).hline(cx - 4, 0, 9, P.brass);
  for (let y = 2; y < 8; y++) p.px(cx, y, y % 2 ? P.brassDark : P.brass);
  p.rect(cx - 1, 8, 3, 2, P.brass).px(cx - 1, 8, P.brassHi);
  // Schirm: Halbbreite je Zeile; Licht von links oben, Zierring in Zeile 6, Rand unten
  const hw = [3, 5, 7, 8, 9, 10, 11, 12, 13, 13];
  const tones = [P.brassHi, P.brass, P.brassLo, P.brassDark, P.brassDark];
  hw.forEach((half, j) => {
    for (let dx = -half; dx <= half; dx++) {
      const t = dx / half;
      let tone = t < -0.55 ? 0 : t < 0.15 ? 1 : t < 0.65 ? 2 : 3;
      if (j === 6 || j === hw.length - 1) tone = Math.min(4, tone + 1);
      p.px(cx + dx, 10 + j, tones[tone]);
    }
  });
  // Öffnung unten (die Glühbirne leuchtet in der Szene)
  p.hline(cx - 11, 20, 23, P.brassDark).hline(cx - 8, 20, 17, '#6a4a1c').hline(cx - 4, 20, 9, '#8a6a2c');
  p.outline(C.outline);
  return p;
}

/**
 * Lederriemen mit drei „Horse Brasses“ (Messingmedaillons mit ausgesägtem Motiv: Stern, Mond, Herz),
 * hängt am Messinghaken; schon im gedämpften Licht unten links gemalt.
 */
function horseBrasses(p: Pix, cx: number, top: number) {
  const leather = '#3a2114';
  const stitch = '#5c3a22';
  const b = { hi: '#ecca78', mid: '#bf8f38', lo: '#7d561c', dark: '#4a3010' };
  p.rect(cx - 2, top - 1, 5, 3, b.lo).px(cx - 1, top - 1, b.hi).px(cx, top, '#1b0d06');
  p.rect(cx - 2, top + 2, 5, 48, leather);
  for (let y = top + 3; y < top + 49; y += 2) p.px(cx - 2, y, stitch).px(cx + 2, y, stitch);
  p.rect(cx - 2, top + 50, 5, 2, leather).px(cx, top + 51, '#1b0d06');
  const motifs = [
    ['...X...', '.X.X.X.', '..XXX..', 'XXX.XXX', '..XXX..', '.X.X.X.', '...X...'],
    ['..XXX..', '.XX....', 'XX.....', 'XX.....', 'XX.....', '.XX....', '..XXX..'],
    ['.......', '.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  ];
  motifs.forEach((m, i) => {
    const y = top + 10 + i * 16;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const rr = Math.hypot(dx, dy);
        if (rr > 6.2) continue;
        const lit = (-dx - dy) / (rr || 1);
        const col = rr > 5.2 ? (lit > 0.3 ? b.hi : lit < -0.4 ? b.dark : b.lo) : lit > 0.5 && rr > 3 ? b.hi : b.mid;
        p.px(cx + dx, y + dy, col);
      }
    }
    // ausgesägtes Motiv: Leder schaut durch
    p.map(cx - 3, y - 3, m, { X: leather });
    p.px(cx - 4, y - 4, '#fff1c2');
  });
}

/** Bierdeckel flach auf der Ablage */
function mat(p: Pix, cx: number, cy: number, col: string) {
  p.ellipse(cx, cy, 8, 2, '#efe2c0');
  p.ellipse(cx, cy, 6.5, 1.3, col);
}

/**
 * Pint-Glas (11 × 20, mit Kontur): Ale (bernstein) und Lager mit Schaumkrone über dem Rand, Stout halb getrunken
 * mit Schaumrändern. Die Szene lässt darin Bläschen steigen und auf der Krone platzen (Zeilen: `pintRows`).
 */
export function pintPix(kind: PintKind): Pix {
  const p = new Pix(11, 20);
  const beer = {
    ale: { B: '#c97a1e', H: '#f0ad48', L: '#9a5514' },
    stout: { B: '#1f1311', H: '#3d2822', L: '#120a08' },
    lager: { B: '#e0b23e', H: '#f7d97c', L: '#b5871f' },
  }[kind];
  const rows =
    kind === 'stout'
      ? ['geeeeeeeg', 'gwweeewwg', 'geeeeeeeg', 'geewweeeg', 'geeeeeeeg', 'gFFFFFFFg', '.gfffffg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gGGGGGg.', '.gGGGGGg.']
      : ['gFFFFFFFg', 'gFfFFFfFg', 'gfffffffg', 'gHBBBBBLg', 'gHBBBBBLg', 'gHBBBBBLg', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gHBBBLg.', '.gGGGGGg.', '.gGGGGGg.'];
  p.map(1, 2, rows, {
    g: '#cfe1e6',
    G: '#9fb8bf',
    e: 'rgba(190, 220, 228, 0.2)',
    w: 'rgba(242, 232, 206, 0.6)',
    F: kind === 'stout' ? '#efe0bb' : '#fbf4e2',
    f: kind === 'stout' ? '#d9c59a' : '#e9dcbc',
    ...beer,
  });
  // Glanzlicht am Glas
  p.px(2, 5, '#ffffff').px(2, 6, '#f4fbfd');
  // Schaumkrone wölbt sich über den Rand
  if (kind !== 'stout') p.hline(3, 1, 5, '#fbf4e2').px(4, 1, '#ffffff');
  p.outline(C.outline);
  return p;
}

/** Zeilen im Pint-Bild: erste und letzte Bier-Zeile (Bläschen), oberste Schaum-Zeile (platzende Bläschen, Spalten 3–7) */
export const pintRows = (kind: PintKind) => ({ beer: kind === 'stout' ? 9 : 5, bottom: 16, foam: kind === 'stout' ? 7 : 1 });

/**
 * Kreidetafel in beliebiger Größe: Mahagonirahmen mit Messingnägeln, Schiefer mit Wischspuren und Kreidestaub.
 * Ersetzt die Pergament-Panels in dieser Szene (Spielstand, Runde, Regeln).
 */
export function chalkboardPix(w: number, h: number): Pix {
  const p = new Pix(w, h);
  const r = rng(w * 131 + h * 7);
  p.rect(0, 0, w, h, P.mahoganyDarker);
  p.rect(1, 1, w - 2, h - 2, P.mahogany);
  p.hline(1, 1, w - 2, P.mahoganyHi).vline(1, 1, h - 2, P.mahoganyLight);
  p.hline(1, h - 2, w - 2, P.mahoganyDark).vline(w - 2, 1, h - 2, P.mahoganyDark);
  for (let i = 0; i < (w + h) / 12; i++) {
    const top = r() < 0.5;
    p.hline(3 + Math.floor(r() * (w - 12)), top ? 2 : h - 3, 3 + Math.floor(r() * 6), P.mahoganyLight);
  }
  // Schiefer
  const sx = 4;
  const sy = 4;
  const sw = w - 8;
  const sh = h - 8;
  p.rect(sx - 1, sy - 1, sw + 2, sh + 2, '#1a120c');
  p.rect(sx, sy, sw, sh, P.slate);
  // Wischspuren: flache Bögen, etwas heller und gedithert
  for (let k = 0; k < Math.max(2, Math.round((sw * sh) / 2600)); k++) {
    const y0 = sy + 4 + r() * (sh - 10);
    const x0 = sx + r() * sw * 0.4;
    const len = sw * (0.4 + r() * 0.5);
    const amp = 2 + r() * 4;
    for (let i = 0; i < len; i++) {
      const xx = Math.floor(x0 + i);
      if (xx >= sx + sw) break;
      const yy = Math.floor(y0 + Math.sin((i / len) * Math.PI) * -amp);
      for (let t = 0; t < 4; t++) if (yy + t < sy + sh && yy + t >= sy && BAYER[((yy + t) & 3) * 4 + (xx & 3)] < 7) p.px(xx, yy + t, '#2c3a33');
    }
  }
  p.speckle(sx, sy, sw, sh, '#2e3c35', (sw * sh) / 22, r);
  p.speckle(sx, sy, sw, sh, '#3a4941', (sw * sh) / 70, r);
  // Kreidestaub an der Unterkante
  for (let x = sx; x < sx + sw; x++) if (r() < 0.45) p.px(x, sy + sh - 1, r() < 0.5 ? '#4f5e56' : '#3d4b44');
  // Messingnägel in den Ecken
  for (const [x, y] of [
    [2, 2],
    [w - 3, 2],
    [2, h - 3],
    [w - 3, h - 3],
  ]) {
    p.px(x, y, P.brassHi);
  }
  return p;
}

/** Regen-Kachel (32 × 48) fürs Fenster: schräge Striche, fällt nach links unten; `near` = näher, dichter, heller */
export function rainTilePix(near: boolean): Pix {
  const p = new Pix(32, 48);
  const r = rng(near ? 4242 : 1717);
  const n = near ? 9 : 14;
  for (let k = 0; k < n; k++) {
    const x0 = Math.floor(r() * 32);
    const y0 = Math.floor(r() * 48);
    const len = near ? 5 + Math.floor(r() * 3) : 3 + Math.floor(r() * 2);
    const a = near ? 0.55 + r() * 0.25 : 0.25 + r() * 0.15;
    for (let i = 0; i < len; i++) {
      const x = (((x0 - Math.floor(i / 3)) % 32) + 32) % 32;
      const y = (y0 + i) % 48;
      p.px(x, y, `rgba(${near ? '190, 212, 240' : '150, 172, 210'}, ${a.toFixed(2)})`);
    }
  }
  return p;
}

/** Fenstersprossen über dem Regen (Glasgröße): Kämpfer waagerecht, Sprosse senkrecht */
export function windowBarsPix(w: number, h: number): Pix {
  const p = new Pix(w, h);
  const mx = Math.floor(w / 2) - 1;
  const my = Math.floor(h * 0.45);
  p.rect(mx, 0, 2, h, '#3a160c').vline(mx, 0, h, '#5c2617');
  p.rect(0, my, w, 3, '#3a160c').hline(0, my, w, '#6b2d1a');
  p.hline(0, my + 3, w, 'rgba(0, 0, 0, 0.35)');
  return p;
}

/** Warmer Lichtkegel unter einer Lampe (für additives Mischen), in Stufen gedithert */
export function lampGlowPix(w: number, h: number): Pix {
  const p = new Pix(w, h);
  const img = p.g.createImageData(w, h);
  const cx = w / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx;
      const spread = 7 + y * 0.7;
      const across = Math.abs(dx) / spread;
      let a = across < 1 ? (1 - across * across) * Math.exp(-y / (h * 0.42)) * 0.55 : 0;
      a += Math.exp(-((dx / 10) ** 2 + (y / 6) ** 2));
      const q = Math.floor(Math.min(1, a) * 6 + BAYER[(y & 3) * 4 + (x & 3)] / 16) / 6;
      if (q <= 0) continue;
      const o = (y * w + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 196;
      img.data[o + 2] = 112;
      img.data[o + 3] = Math.round(q * 255);
    }
  }
  p.g.putImageData(img, 0, 0);
  return p;
}
