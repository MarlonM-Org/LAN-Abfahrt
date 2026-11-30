import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * Bowling: Retro-Bowlingcenter der 70er – glänzende Ahornbahnen, Orange/Braun, Neonpink.
 * Die Halle selbst (Bahnen, Pin-Maschine, Maskierung, Decke) malt die Szene perspektivisch mit
 * Graphics (`client/host/BowlingScene.ts`); hier liegen die Sprites und flachen Tafeln.
 */
export const ALLEY = {
  outline: '#1a0e0a',
  neonPink: '#ff4fa3',
  neonPinkCore: '#ffd0ea',
  neonOrange: '#ff8a3d',
  amber: '#ffb347',
  amberHi: '#ffe2a8',
  amberGhost: '#24110b',
  glass: '#0f0806',
  walnut: '#4a2814',
  walnutDark: '#2e180c',
  walnutLight: '#6b3a1c',
  /** 70er-Streifen: Senf, Orange, Rotorange, Braun */
  stripes: ['#f5b335', '#e8742a', '#c8452a', '#7a3318'],
  plate: '#21110c',
  plateActive: '#3a1424',
};

/** Bowling-Pin von vorn (Ursprung unten mittig), 12 × 30 */
export function bowlingPin(): Pix {
  const p = new Pix(12, 30);
  const w = [2, 3, 3.4, 3.4, 3, 2.4, 1.8, 1.6, 1.6, 1.8, 2.6, 3.6, 4.4, 4.9, 5.1, 5.2, 5.2, 5.1, 4.9, 4.6, 4.3, 4, 3.7, 3.4, 3.1, 2.8, 2.6];
  w.forEach((hw, j) => {
    const y = j + 1;
    p.hline(6 - hw, y, hw * 2, C.white);
  });
  p.overlayOn(() => {
    p.rect(0, 7, 12, 1, C.red).rect(0, 9, 12, 1, C.red);
    for (let y = 2; y < 27; y++) p.px(3 + (y > 10 ? -1 : 0), y, '#ffffff');
    p.rect(8, 11, 4, 16, '#dcd6cb');
  });
  p.outline(C.outline);
  return p;
}

/** Bowlingkugel in Spielerfarbe, 16 × 16 */
export function bowlingBall(color: string): Pix {
  const p = new Pix(16, 16);
  p.disc(8, 8, 7, color);
  p.overlayOn(() => {
    p.disc(10, 11, 6, shade(color, 0.75));
    p.disc(8, 8, 5.2, color);
    p.ellipse(5.5, 5, 2.5, 1.6, shade(color, 1.45));
    p.px(5, 4, '#ffffff');
    // Fingerlöcher
    p.px(9, 6, C.outline).px(11, 6, C.outline).px(10, 9, C.outline);
  });
  p.outline(C.outline);
  return p;
}

// ------------------------------------------------------------------ Rollende Kugel (mit Drall)

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Farben der rollenden Kugel aus der Spielerfarbe (einmal pro Farbe ausrechnen) */
export interface BallPalette {
  /** Schattierung dunkel → hell, dann Glanzpunkt */
  body: RGB[];
  /** heller Zierstreifen (dreht sich mit – daran sieht man Rollen und Drall) */
  band: RGB[];
  hole: RGB;
  outline: RGB;
}

export function ballPalette(color: string): BallPalette {
  return {
    body: [shade(color, 0.58), shade(color, 0.78), color, shade(color, 1.32), '#ffffff'].map(rgb),
    band: [shade(color, 1.15), shade(color, 1.5), shade(color, 1.8), shade(color, 1.9), '#ffffff'].map(rgb),
    hole: rgb('#140a07'),
    outline: rgb(C.outline),
  };
}

const norm = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
/** Fingerlöcher (Daumen + zwei Finger) und Zierstreifen im Kugel-System */
const HOLES: { d: [number, number, number]; cos: number }[] = [
  { d: norm(0, -0.55, 0.83), cos: Math.cos(0.22) },
  { d: norm(-0.2, 0.08, 0.97), cos: Math.cos(0.17) },
  { d: norm(0.2, 0.08, 0.97), cos: Math.cos(0.17) },
];
const BAND = norm(1, 0, 0.3);
const LOGO = norm(0, 0.3, -1);
/** Licht von links oben vorn (im Bild-System: x rechts, y oben, z zur Kamera) */
const LIGHT_DIR = norm(-0.55, 0.65, 0.6);
/** Kamera schaut leicht von oben (rad) */
const PITCH = 0.3;

/**
 * Rollende Bowlingkugel 16 × 16 pixelgenau in `img` malen (wie `bowlingBall`, aber gerendert): `rot` = Drehung
 * Kugel → Welt (3 × 3, zeilenweise; Welt: x rechts, y Richtung Pins, z oben, Kamera schaut von hinten).
 * Licht und Glanz bleiben stehen, Fingerlöcher und Zierstreifen drehen sich mit – so sieht man Vorwärtsrollen und Drall.
 */
export function paintRollingBall(img: ImageData, pal: BallPalette, rot: number[]) {
  const W = img.width;
  const d = img.data;
  d.fill(0);
  const cx = W / 2;
  const R = W / 2 - 1;
  const sp = Math.sin(PITCH);
  const cp = Math.cos(PITCH);
  const inside = (i: number, j: number) => (i + 0.5 - cx) ** 2 + (j + 0.5 - cx) ** 2 <= R * R;
  const put = (i: number, j: number, c: RGB) => {
    const k = (j * W + i) * 4;
    d[k] = c[0];
    d[k + 1] = c[1];
    d[k + 2] = c[2];
    d[k + 3] = 255;
  };
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      if (!inside(i, j)) {
        if (inside(i - 1, j) || inside(i + 1, j) || inside(i, j - 1) || inside(i, j + 1)) put(i, j, pal.outline);
        continue;
      }
      const u = (i + 0.5 - cx) / R;
      const v = -(j + 0.5 - cx) / R;
      const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
      // Bild → Welt (Kamera blickt nach +y, leicht nach unten geneigt)
      const nx = u;
      const ny = v * sp - w * cp;
      const nz = v * cp + w * sp;
      // Welt → Kugel (transponiert)
      const qx = rot[0] * nx + rot[3] * ny + rot[6] * nz;
      const qy = rot[1] * nx + rot[4] * ny + rot[7] * nz;
      const qz = rot[2] * nx + rot[5] * ny + rot[8] * nz;
      const lit = u * LIGHT_DIR[0] + v * LIGHT_DIR[1] + w * LIGHT_DIR[2];
      const level = lit > 0.97 ? 4 : lit > 0.8 ? 3 : lit > 0.3 ? 2 : lit > -0.05 ? 1 : 0;
      if (HOLES.some((h) => qx * h.d[0] + qy * h.d[1] + qz * h.d[2] > h.cos)) put(i, j, pal.hole);
      else if (Math.abs(qx * BAND[0] + qy * BAND[1] + qz * BAND[2]) < 0.13 || qx * LOGO[0] + qy * LOGO[1] + qz * LOGO[2] > 0.95) put(i, j, pal.band[level]);
      else put(i, j, pal.body[level]);
    }
  }
}

/** Drehpfeil ↺ (gegen den Uhrzeigersinn; gespiegelt = ↻), 11 × 11 */
export function spinArrow(color: string): Pix {
  const p = new Pix(11, 11);
  const c = 5.5;
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      const dx = x + 0.5 - c;
      const dy = c - (y + 0.5);
      const r = Math.hypot(dx, dy);
      const a = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      if (r >= 3 && r <= 4.6 && !(a > 100 && a < 170)) p.px(x, y, color);
    }
  }
  // Spitze oben links, zeigt nach links (Drehsinn gegen den Uhrzeiger)
  p.map(1, 0, ['..X', '.XX', 'XXX', '.XX', '..X'].map((r) => r.replace(/X/g, 'a')), { a: color });
  p.outline(C.outline);
  return p;
}

/** Kleine Kugel für die Kugelrückgabe, 12 × 12 (kein krummes Skalieren der großen) */
export function rackBall(color: string): Pix {
  const p = new Pix(12, 12);
  p.disc(6, 6, 5, color);
  p.overlayOn(() => {
    p.disc(7.5, 8, 4.5, shade(color, 0.72));
    p.disc(6, 6, 3.8, color);
    p.ellipse(4.2, 3.8, 1.8, 1.2, shade(color, 1.45));
    p.px(7, 4, C.outline).px(8, 5, C.outline);
  });
  p.outline(C.outline);
  return p;
}

/**
 * Fester Hintergrund hinter der Halle (nur sichtbar, wo die Szene nichts malt): dunkle Decke oben,
 * dunkler Boden unten – damit nie ein falscher Himmel durchblitzt.
 */
export function paintAlleyBackdrop(p: Pix, w: number, h: number, horizon: number) {
  for (let y = 0; y < horizon; y++) p.hline(0, y, w, shade('#2a1420', 0.6 + (0.4 * y) / horizon));
  p.rect(0, horizon, w, h - horizon, '#2a1612');
}

// ------------------------------------------------------------------ Teppich

/**
 * Kosmos-Teppich wie in alten Bowlingcentern: dunkler Grund, Planeten mit Ringen, Sterne,
 * Schnörkel – gedämpft, damit die Anzeigetafel darauf gut lesbar bleibt.
 */
export function cosmicCarpet(w: number, h: number, seed = 1977): Pix {
  const p = new Pix(w, h);
  const r = rng(seed);
  p.rect(0, 0, w, h, '#22101c');
  // Flor: feine Sprenkel
  p.speckle(0, 0, w, h, '#2b1524', (w * h) / 9, r);
  p.speckle(0, 0, w, h, '#1a0c15', (w * h) / 14, r);
  const planet = ['#b85a26', '#b88a2a', '#b03a78', '#2c7f7a', '#c46a2a'];
  const deco = ['#8a3a66', '#2a6d69', '#9a6a22', '#a5502a'];
  const cell = 30;
  for (let gy = 0; gy < h; gy += cell) {
    for (let gx = 0; gx < w; gx += cell) {
      const cx = gx + 6 + Math.floor(r() * (cell - 12));
      const cy = gy + 6 + Math.floor(r() * (cell - 12));
      const k = r();
      if (k < 0.34) {
        // Planet mit Ring
        const rad = 3 + Math.floor(r() * 4);
        const col = planet[Math.floor(r() * planet.length)];
        const ring = deco[Math.floor(r() * deco.length)];
        const tilt = r() < 0.5 ? -1 : 1;
        // Ring hinten
        for (let a = Math.PI; a < Math.PI * 2; a += 0.08) p.px(cx + Math.cos(a) * (rad + 4), cy + Math.sin(a) * 2 + Math.cos(a) * tilt, ring);
        p.disc(cx, cy, rad, col);
        p.disc(cx + rad * 0.45, cy + rad * 0.45, rad * 0.8, shade(col, 0.7));
        p.disc(cx - rad * 0.15, cy - rad * 0.15, rad * 0.75, col);
        p.px(cx - rad * 0.5, cy - rad * 0.5, shade(col, 1.35));
        // Ring vorn
        for (let a = 0; a < Math.PI; a += 0.08) p.px(cx + Math.cos(a) * (rad + 4), cy + Math.sin(a) * 2 + Math.cos(a) * tilt, ring);
      } else if (k < 0.62) {
        // Funkelstern
        const col = r() < 0.5 ? '#c9a46a' : '#b0607e';
        p.px(cx, cy, shade(col, 1.25));
        p.hline(cx - 2, cy, 5, col).vline(cx, cy - 2, 5, col);
        if (r() < 0.5) p.px(cx - 3, cy, shade(col, 0.6)).px(cx + 3, cy, shade(col, 0.6)).px(cx, cy - 3, shade(col, 0.6)).px(cx, cy + 3, shade(col, 0.6));
      } else if (k < 0.8) {
        // Schnörkel (Zickzack)
        const col = deco[Math.floor(r() * deco.length)];
        for (let i = 0; i < 9; i++) p.px(cx - 4 + i, cy + (Math.floor(i / 2) % 2 ? 1 : -1), col);
      } else if (k < 0.92) {
        // Ring ohne Planet
        const col = deco[Math.floor(r() * deco.length)];
        for (let a = 0; a < Math.PI * 2; a += 0.3) p.px(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3, col);
      } else {
        // drei Pünktchen
        const col = planet[Math.floor(r() * planet.length)];
        p.px(cx, cy, col).px(cx + 3, cy + 1, col).px(cx + 1, cy + 3, col);
      }
      // ein paar winzige Sterne dazwischen
      if (r() < 0.7) p.px(gx + Math.floor(r() * cell), gy + Math.floor(r() * cell), '#8a6a5a');
    }
  }
  return p;
}

// ------------------------------------------------------------------ Segmentziffern (Anzeigetafel)

/** Segmente einer 7-Segment-Ziffer: a oben, b rechts oben, c rechts unten, d unten, e links unten, f links oben, g Mitte */
const SEG: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g',
};

export const SEG_W = 7;
export const SEG_H = 11;
/** kleine Ziffern (5 × 9) für enge Frame-Felder */
export const SEG_W_SMALL = 5;

function segRects(seg: string, small: boolean): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const R: Record<string, [number, number, number, number]> = small
    ? { a: [1, 0, 3, 1], b: [4, 1, 1, 3], c: [4, 5, 1, 3], d: [1, 8, 3, 1], e: [0, 5, 1, 3], f: [0, 1, 1, 3], g: [1, 4, 3, 1] }
    : { a: [2, 0, 3, 1], b: [5, 1, 2, 4], c: [5, 6, 2, 4], d: [2, 10, 3, 1], e: [0, 6, 2, 4], f: [0, 1, 2, 4], g: [2, 5, 3, 1] };
  for (const s of seg) if (R[s]) out.push(R[s]);
  return out;
}

/** Leuchtfarbe pro Zeichen: Strike pink, Spare senfgelb, Ziffern bernstein */
const segColor = (ch: string) => (ch === 'X' ? ALLEY.neonPink : ch === '/' ? '#ffd25e' : ALLEY.amber);

/**
 * Text in Röhren-/Segmentziffern (0–9, X, /, -), 7 × 11 pro Zeichen (`small`: 5 × 9), 1 px Abstand,
 * 1 px Rand für den Leuchtschein. `ghost` = so viele unbeleuchtete „8“ als Hintergrund (rechtsbündig),
 * wie bei echten Anzeigen.
 */
export function segText(text: string, ghost = 0, small = false): Pix {
  const gw = small ? SEG_W_SMALL : SEG_W;
  const gh = small ? 9 : SEG_H;
  const n = Math.max(text.length, ghost, 1);
  const w = n * (gw + 1) - 1;
  const p = new Pix(w + 2, gh + 2);
  const ox = (i: number) => 1 + i * (gw + 1);
  for (let i = 0; i < ghost; i++) for (const [x, y, rw, rh] of segRects(SEG['8'], small)) p.rect(ox(n - ghost + i) + x, 1 + y, rw, rh, ALLEY.amberGhost);
  // erst Leuchtschein, dann die Segmente selbst
  const lit: { x: number; y: number; w: number; h: number; c: string }[] = [];
  const dw = small ? 1 : 2;
  [...text].forEach((ch, k) => {
    const i = n - text.length + k;
    const c = segColor(ch);
    if (ch === 'X' || ch === '/') {
      for (let y = 0; y < gh; y++) {
        const t = Math.round((y / (gh - 1)) * (gw - dw));
        lit.push({ x: ox(i) + gw - dw - t, y: 1 + y, w: dw, h: 1, c });
        if (ch === 'X') lit.push({ x: ox(i) + t, y: 1 + y, w: dw, h: 1, c });
      }
    } else for (const [x, y, rw, rh] of segRects(SEG[ch] ?? '', small)) lit.push({ x: ox(i) + x, y: 1 + y, w: rw, h: rh, c });
  });
  for (const l of lit) p.rect(l.x - 1, l.y, l.w + 2, l.h, glow(l.c, 0.28)).rect(l.x, l.y - 1, l.w, l.h + 2, glow(l.c, 0.28));
  for (const l of lit) p.rect(l.x, l.y, l.w, l.h, l.c);
  // heller Kern in der Mitte der Segmente (Röhrenschimmer)
  for (const l of lit) if (l.w * l.h >= 3) p.px(l.x + Math.floor(l.w / 2), l.y + Math.floor(l.h / 2), shade(l.c, 1.45));
  return p;
}

const glow = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// ------------------------------------------------------------------ Tafeln, Rahmen, Kugelrückgabe

/** Neonröhre als Rechteck-Rahmen (innen durchsichtig) */
export function neonFrame(w: number, h: number, color: string = ALLEY.neonPink): Pix {
  const p = new Pix(w, h);
  const ring = (inset: number, c: string) => {
    const x0 = inset;
    const y0 = inset;
    const x1 = w - 1 - inset;
    const y1 = h - 1 - inset;
    p.rect(x0 + 1, y0, x1 - x0 - 1, 1, c).rect(x0 + 1, y1, x1 - x0 - 1, 1, c);
    p.rect(x0, y0 + 1, 1, y1 - y0 - 1, c).rect(x1, y0 + 1, 1, y1 - y0 - 1, c);
  };
  ring(0, glow(color, 0.12));
  ring(1, glow(color, 0.3));
  ring(2, color);
  ring(3, shade(color, 1.6));
  ring(4, color);
  ring(5, glow(color, 0.3));
  ring(6, glow(color, 0.12));
  return p;
}

/** Dunkles Retro-Schild mit Bernsteinrand und 70er-Streifen unten (HUD) */
export function retroPlate(w: number, h: number, active = false): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, ALLEY.outline);
  p.rect(1, 1, w - 2, h - 2, active ? ALLEY.plateActive : ALLEY.plate);
  p.hline(2, 1, w - 4, shade(active ? ALLEY.plateActive : ALLEY.plate, 1.25));
  p.rect(1, 1, 1, h - 2, '#7a3a18').rect(w - 2, 1, 1, h - 2, '#7a3a18').hline(1, 1, w - 2, '#7a3a18');
  ALLEY.stripes.slice(0, 3).forEach((c, i) => p.hline(2, h - 5 + i, w - 4, c));
  p.hline(1, h - 2, w - 2, '#7a3a18');
  return p;
}

/**
 * Eine Reihe der Anzeigetafel: dunkles Gehäuse, Glasfelder für Frames + Summe.
 * `cells`: x/Breite der Glasfelder relativ zur Reihe.
 */
export function scoreRowPix(w: number, h: number, cells: { x: number; w: number }[], active: boolean): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, active ? ALLEY.neonPink : '#5a3020');
  p.rect(1, 1, w - 2, h - 2, active ? ALLEY.plateActive : '#1e100c');
  p.hline(1, 1, w - 2, active ? '#5a2236' : '#2e1a12');
  if (active) p.rect(0, 0, w, 1, shade(ALLEY.neonPink, 1.4)).rect(0, h - 1, w, 1, shade(ALLEY.neonPink, 0.7));
  for (const c of cells) {
    p.rect(c.x, 2, c.w, h - 4, '#3a1e12');
    p.rect(c.x + 1, 3, c.w - 2, h - 6, ALLEY.glass);
    p.hline(c.x + 1, h - 3, c.w - 2, '#4a2a1a');
  }
  return p;
}

/**
 * Gehäuse der Anzeigetafel: dunkles Glas mit Bernstein-Kante, oben Platz für den Neon-Titel
 * (Trennlinie bei y = 16). Innenfläche beginnt 3 px vom Rand.
 */
export function boardCabinet(w: number, h: number): Pix {
  const p = new Pix(w, h);
  p.rect(0, 0, w, h, ALLEY.outline);
  p.rect(1, 1, w - 2, h - 2, '#e8742a');
  p.hline(1, 1, w - 2, '#f5a55a');
  p.rect(2, 2, w - 4, h - 4, ALLEY.walnutDark);
  p.rect(3, 3, w - 6, h - 6, '#120806');
  p.hline(3, 3, w - 6, '#1e100c');
  // Trennlinie unter dem Titel in den 70er-Streifen
  ALLEY.stripes.slice(0, 3).forEach((c, i) => p.hline(3, 15 + i, w - 6, c));
  return p;
}

/**
 * Kugelrückgabe (Haube aus orangem Glasfaser + Chromschienen), 64 × 50, Ursprung unten rechts.
 * Die Kugeln legt die Szene einzeln auf die Schienen (`BALL_RETURN_SLOTS`).
 */
export function ballReturn(): Pix {
  const p = new Pix(64, 50);
  const orange = '#e07b2a';
  // Sockel
  p.rect(30, 30, 32, 18, '#5a3418');
  p.rect(30, 30, 32, 2, '#7a4a26');
  p.hline(30, 40, 32, '#4a2a14');
  // Schienen: zwei Chromrohre von der Haube nach links vorn
  for (let i = 0; i <= 30; i++) {
    const x = 32 - i;
    const y = 30 + Math.round(i * 0.42);
    p.rect(x, y, 1, 2, '#d8d4dc').px(x, y + 2, '#6a6470');
    p.rect(x, y + 7, 1, 2, '#b8b2c0').px(x, y + 9, '#5a5460');
  }
  p.rect(1, 42, 2, 7, '#8a8494').rect(18, 35, 2, 9, '#8a8494');
  // Haube
  p.ellipse(45, 22, 17, 16, orange);
  p.rect(28, 22, 34, 12, orange);
  p.overlayOn(() => {
    p.ellipse(52, 26, 12, 14, shade(orange, 0.78));
    p.ellipse(42, 14, 9, 7, shade(orange, 1.25));
    p.ellipse(39, 11, 4, 2.5, '#ffd9a8');
    // 70er-Streifen über die Haube
    p.rect(28, 27, 36, 2, ALLEY.stripes[0]).rect(28, 29, 36, 2, ALLEY.stripes[2]).rect(28, 31, 36, 1, ALLEY.stripes[3]);
  });
  // Öffnung, aus der die Kugel kommt
  p.ellipse(36, 23, 8, 7, '#1a0e0a');
  p.rect(28, 23, 16, 8, '#1a0e0a');
  p.ellipse(37, 22, 6, 5, '#2a1612');
  p.outline(ALLEY.outline);
  return p;
}

/** Ruheplätze der Kugeln auf den Schienen (relativ zur Bildecke oben links von `ballReturn`) – vorne zuerst */
export const BALL_RETURN_SLOTS = [
  { x: 9, y: 40 },
  { x: 21, y: 35 },
];
/** Wo eine zurückkommende Kugel aus der Haube rollt */
export const BALL_RETURN_MOUTH = { x: 33, y: 28 };
