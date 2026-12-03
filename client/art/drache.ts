import type { Team } from '../../shared/types';
import { TEAM_INFO } from '../../shared/flunky';
import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * Pixel-Art fürs Drachenboot: Drachenbootfest auf einem Stadtfluss am Abend. Hinten Altstadt mit Treppengiebeln,
 * Kirchturm und Kuppel vor glühendem Abendhimmel, davor die Kaimauer mit Zuschauern und Lampion-Ketten (die sich im
 * Wasser spiegeln), vorn das nahe Ufer mit Köpfen, Fähnchen und Laternen. Alle Ebenen kacheln waagerecht (480 px),
 * damit die Szene sie als TileSprites unterschiedlich schnell vorbeiziehen lassen kann (Parallax).
 * Dazu Drachenboot-Teile in Teamfarbe: Rumpf (Länge nach Sitzplätzen), Drachenkopf, Schwanz, Trommler mit Trommel,
 * Steuermann, Paddel, Lampion-Bojen, Start- und Zielmarken.
 */

const OUT = '#1c1226';
const LANTERN = ['#e8453c', '#f59a3c', '#ffd25e', '#e8453c', '#f07aa8'];

/** Teamfarben für den Rumpf: Grundton, dunkel, hell */
export function teamHull(team: Team) {
  const base = TEAM_INFO[team].color;
  return { base, dark: shade(base, 0.62), deep: shade(base, 0.42), light: shade(base, 1.35) };
}

// ------------------------------------------------------------------ Himmel und Stadt

export const DR_SKY_H = 132;

/** Abendhimmel: Indigo oben, Pflaume, Glut am Horizont; erste Sterne und eine schmale Mondsichel */
export function drSky(): Pix {
  const W = 480;
  const p = new Pix(W, DR_SKY_H);
  const r = rng(4401);
  const bands: [number, string][] = [
    [0, '#120d2c'], [22, '#181238'], [40, '#221745'], [56, '#2f1b52'], [70, '#432158'], [82, '#5c275b'],
    [93, '#7a2e5a'], [102, '#9a3856'], [110, '#bb4a50'], [118, '#d8644a'], [125, '#ea8448'],
  ];
  for (let i = 0; i < bands.length; i++) {
    const [y0, c] = bands[i];
    const y1 = bands[i + 1]?.[0] ?? DR_SKY_H;
    p.rect(0, y0, W, y1 - y0, c);
    // Übergang gerastert (zwei Zeilen Schachbrett)
    const next = bands[i + 1]?.[1];
    if (next) for (let x = 0; x < W; x += 2) p.px(x + ((y1 - 1) % 2), y1 - 1, next);
  }
  // Wolkenschleier nahe dem Horizont
  for (let i = 0; i < 14; i++) {
    const y = 86 + Math.floor(r() * 34);
    const x = Math.floor(r() * W);
    const w = 20 + Math.floor(r() * 60);
    p.hline(x, y, w, y > 108 ? '#f0a060' : '#8a3a62');
    p.hline(x + 6, y + 1, Math.max(4, w - 18), y > 108 ? '#c85a4c' : '#6a2c5c');
  }
  // Sterne (oben dicht, unten keine)
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(r() * W);
    const y = Math.floor(r() * r() * 70);
    p.px(x, y, r() < 0.3 ? '#ffe9b0' : '#d8d0f0');
    if (r() < 0.08) {
      p.px(x - 1, y, '#8a80b0').px(x + 1, y, '#8a80b0').px(x, y - 1, '#8a80b0').px(x, y + 1, '#8a80b0');
    }
  }
  // Mondsichel
  p.disc(398, 24, 9, '#fdf0c4');
  p.disc(401, 22, 8, '#181238');
  p.px(392, 20, '#fff8dc').px(392, 26, '#fff8dc');
  return p;
}

type Roof = 'gable' | 'step' | 'flat' | 'dome' | 'spire' | 'hip';

/** Altstadt-Silhouette, 480 × 74, kachelbar (Gebäude am Rand werden zweimal gezeichnet) */
export function drCity(): Pix {
  const W = 480;
  const H = 74;
  const p = new Pix(W, H);
  const r = rng(4402);
  const houses: { x: number; w: number; h: number; roof: Roof; tone: number }[] = [];
  let x = 0;
  let i = 0;
  while (x < W) {
    const special = i % 9 === 4 ? 'spire' : i % 9 === 7 ? 'dome' : null;
    const w = special === 'spire' ? 16 : special === 'dome' ? 30 : 14 + Math.floor(r() * 18);
    const h = special === 'spire' ? 44 : special === 'dome' ? 34 : 18 + Math.floor(r() * 22);
    const roof: Roof = special ?? (['gable', 'step', 'step', 'flat', 'hip'] as Roof[])[Math.floor(r() * 5)];
    houses.push({ x, w, h, roof, tone: r() });
    x += w - (r() < 0.3 ? 2 : 0);
    i++;
  }
  const draw = (hx: number, hs: (typeof houses)[number]) => {
    const base = hs.tone < 0.5 ? '#2a1d44' : '#251a3d';
    const edge = '#3b2a5c';
    const top = H - hs.h;
    p.rect(hx, top, hs.w, hs.h, base);
    p.vline(hx, top, hs.h, edge);
    // Dach
    if (hs.roof === 'gable' || hs.roof === 'hip') {
      const rh = Math.floor(hs.w / 2);
      for (let k = 0; k < rh; k++) p.hline(hx + k, top - rh + k, hs.w - 2 * k, k === 0 ? edge : base);
      for (let k = 0; k < rh; k++) p.px(hx + rh - 1 - k, top - rh + k + 1, edge);
    } else if (hs.roof === 'step') {
      // Treppengiebel
      const steps = 4;
      const sw = Math.max(2, Math.floor(hs.w / (2 * steps)));
      for (let k = 0; k < steps; k++) p.rect(hx + k * sw, top - (k + 1) * 4, hs.w - 2 * k * sw, 4, base);
      for (let k = 0; k < steps; k++) p.hline(hx + k * sw, top - (k + 1) * 4, sw, edge);
    } else if (hs.roof === 'flat') {
      p.hline(hx - 1, top - 1, hs.w + 2, edge);
      p.rect(hx + 3, top - 4, 3, 3, base);
    } else if (hs.roof === 'dome') {
      p.ellipse(hx + hs.w / 2, top, hs.w / 2 - 3, 10, '#2f2350');
      p.ellipse(hx + hs.w / 2 - 3, top - 3, 4, 3, '#43336a');
      p.vline(Math.floor(hx + hs.w / 2), top - 16, 6, edge);
      p.px(Math.floor(hx + hs.w / 2), top - 17, '#ffd25e');
    } else if (hs.roof === 'spire') {
      for (let k = 0; k < 24; k++) {
        const ww = Math.max(1, Math.round(((24 - k) / 24) * (hs.w - 4)));
        p.hline(Math.floor(hx + hs.w / 2 - ww / 2), top - k, ww, base);
      }
      p.vline(Math.floor(hx + hs.w / 2), top - 30, 6, edge);
      p.hline(Math.floor(hx + hs.w / 2) - 1, top - 27, 3, edge);
      // Turmuhr
      p.disc(hx + hs.w / 2, top + 8, 3, '#f4d58a');
      p.px(hx + hs.w / 2, top + 7, '#5c3a20');
    }
    // Fenster (warm, ein paar dunkel)
    for (let wy = top + 4; wy < H - 4; wy += 6) {
      for (let wx = hx + 3; wx < hx + hs.w - 3; wx += 5) {
        const v = rng(Math.floor(hx * 31 + wy * 7 + wx))();
        if (v < 0.42) continue;
        p.rect(wx, wy, 2, 3, v < 0.75 ? '#ffcf6a' : v < 0.9 ? '#f59f4a' : '#6b4a7a');
      }
    }
  };
  for (const hs of houses) {
    draw(hs.x, hs);
    if (hs.x + hs.w > W) draw(hs.x - W, hs);
  }
  return p;
}

// ------------------------------------------------------------------ Ufer, Wasser

/** Lampion mit Leuchthof */
function lantern(p: Pix, x: number, y: number, c: string) {
  p.disc(x + 1, y + 2, 4, 'rgba(255,190,110,0.18)');
  p.rect(x, y, 3, 4, c);
  p.px(x + 1, y + 1, shade(c, 1.5));
  p.px(x + 1, y - 1, '#2b2238');
  p.px(x + 1, y + 4, '#2b2238');
}

/** Lampion-Kette zwischen zwei Punkten (durchhängend) */
function lanternString(p: Pix, x0: number, x1: number, y: number, sag: number, seed: number) {
  for (let x = x0; x <= x1; x++) {
    const f = (x - x0) / (x1 - x0);
    p.px(x, Math.round(y + sag * 4 * f * (1 - f)), '#1a1424');
  }
  let k = seed;
  for (let x = x0 + 5; x < x1 - 3; x += 8) {
    const f = (x - x0) / (x1 - x0);
    lantern(p, x - 1, Math.round(y + sag * 4 * f * (1 - f)) + 1, LANTERN[k++ % LANTERN.length]);
  }
}

export const DR_QUAY_H = 46;
/** Lampion-Masten auf der Kaimauer (x in der Kachel) */
const MASTS = [20, 116, 212, 308, 404];

/** Ferne Kaimauer mit Geländer, Zuschauern und Lampion-Ketten; `frame` 1 = Zuschauer jubeln (Arme hoch) */
export function drQuay(frame: 0 | 1): Pix {
  const W = 480;
  const H = DR_QUAY_H;
  const p = new Pix(W, H);
  const r = rng(4403);
  // Kaimauer
  p.rect(0, 28, W, H - 28, '#3a3346');
  for (let y = 30; y < H; y += 5) {
    p.hline(0, y, W, '#2a2433');
    for (let x = (y / 5) % 2 ? 0 : 6; x < W; x += 12) p.vline(x, y + 1, 4, '#2a2433');
  }
  p.hline(0, 28, W, '#5a5070');
  p.rect(0, 24, W, 4, '#4a4058');
  // Zuschauer hinter dem Geländer
  const shirts = ['#a8433c', '#3f6aa8', '#c9a23a', '#4a8a5c', '#8a4a9a', '#c46a3a', '#d8d0c0', '#5a6a8a'];
  const skins = ['#e0b08a', '#c48a62', '#8a5a3a', '#f0c8a0'];
  for (let x = 2; x < W - 2; x += 5 + Math.floor(r() * 3)) {
    if (MASTS.some((m) => Math.abs(m - x) < 4)) continue;
    const h = Math.floor(r() * 3);
    const top = 13 + h;
    const shirt = shirts[Math.floor(r() * shirts.length)];
    p.rect(x, top + 3, 4, 24 - top - 3, shade(shirt, 0.7));
    p.rect(x + 1, top, 3, 3, shade(skins[Math.floor(r() * skins.length)], 0.8));
    p.hline(x + 1, top - 1, 3, '#2a1d2a');
    const cheer = frame === 1 && r() < 0.55;
    if (cheer) {
      p.vline(x - 1, top - 3, 5, shade(shirt, 0.7));
      p.vline(x + 4, top - 3, 5, shade(shirt, 0.7));
    } else r();
  }
  // Geländer
  p.hline(0, 19, W, '#6a5a7a');
  for (let x = 0; x < W; x += 12) p.vline(x, 19, 5, '#5a4c6a');
  // Masten mit Lampion-Ketten
  for (const m of MASTS) p.rect(m, 0, 2, 24, '#2b2238');
  for (let k = 0; k < MASTS.length; k++) {
    const a = MASTS[k];
    const b = MASTS[k + 1] ?? MASTS[0] + W;
    lanternString(p, a + 1, b, 2, 7, k);
  }
  // Kette über den Kachelrand: Teil links von der ersten Stange
  lanternString(p, MASTS[MASTS.length - 1] - W + 1, MASTS[0], 2, 7, MASTS.length - 1);
  return p;
}

/** Spiegelungen der Lampions im Wasser (unter den Ketten der Kaimauer), 480 × 44, kachelbar */
export function drReflect(): Pix {
  const W = 480;
  const p = new Pix(W, 44);
  const r = rng(4404);
  for (let k = 0; k < MASTS.length; k++) {
    const a = MASTS[k];
    const b = MASTS[k + 1] ?? MASTS[0] + W;
    let n = k;
    for (let x = a + 5; x < b - 3; x += 8) {
      const c = LANTERN[n++ % LANTERN.length];
      for (let y = 0; y < 40; y += 2) {
        const a1 = 0.55 * (1 - y / 44);
        const w = 1 + Math.floor(r() * 3);
        const xx = ((x + Math.round(Math.sin(y * 0.9 + x) * 1.5)) % W + W) % W;
        p.hline(xx, y, w, hexA(c, a1));
      }
    }
  }
  return p;
}

const hexA = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(2)})`;
};

export const DR_WATER_TOP = 132;

/** Fluss am Abend: oben spiegelt sich der Himmel, unten dunkles Wasser */
export function drWater(): Pix {
  const W = 480;
  const H = 270 - DR_WATER_TOP;
  const p = new Pix(W, H);
  const r = rng(4405);
  const bands = ['#3a2a5a', '#33285a', '#2c2856', '#262650', '#21244a', '#1d2244', '#1a203e', '#171d38', '#151a33'];
  for (let y = 0; y < H; y++) {
    const k = Math.min(bands.length - 1, Math.floor((y / H) * bands.length * 1.15));
    p.hline(0, y, W, bands[k]);
  }
  for (let i = 0; i < 60; i++) p.hline(Math.floor(r() * W), Math.floor(r() * 30), 10 + Math.floor(r() * 40), 'rgba(160,90,120,0.25)');
  return p;
}

/** Kräuselwellen (transparent, kachelbar) – ziehen mit der Kamera vorbei und zeigen das Tempo */
export function drRipples(): Pix {
  const W = 480;
  const H = 270 - DR_WATER_TOP;
  const p = new Pix(W, H);
  const r = rng(4406);
  for (let i = 0; i < 260; i++) {
    const y = Math.floor(r() * H);
    const x = Math.floor(r() * W);
    const len = 2 + Math.floor(r() * (3 + y / 18));
    const warm = r() < 0.12;
    p.hline(x, y, len, warm ? 'rgba(240,150,90,0.45)' : y < 30 ? 'rgba(150,120,190,0.5)' : 'rgba(90,110,170,0.55)');
    if (r() < 0.25) p.hline(x + 1, y - 1, Math.max(1, len - 2), 'rgba(190,180,230,0.45)');
  }
  return p;
}

export const DR_BANK_H = 34;

/** Nahes Ufer (Vordergrund): Köpfe und Schultern, Fähnchen in Teamfarben, Laternen; `frame` 1 = Jubel */
export function drNearBank(frame: 0 | 1): Pix {
  const W = 480;
  const H = DR_BANK_H;
  const p = new Pix(W, H);
  const r = rng(4407);
  p.rect(0, 22, W, H - 22, '#140f1c');
  p.hline(0, 22, W, '#2a2236');
  for (let x = 0; x < W; x += 9 + Math.floor(r() * 4)) {
    const top = 10 + Math.floor(r() * 5);
    const hair = r() < 0.5 ? '#1a1018' : '#2c1c14';
    p.rect(x, top + 7, 9, H - top - 7, '#1d1626');
    p.ellipse(x + 4.5, top + 3.5, 3.5, 4, '#2a2030');
    p.hline(x + 2, top, 5, hair);
    const flag = r();
    if (flag < 0.22) {
      // Fähnchen in Teamfarbe
      const up = frame === 1 ? 0 : 3;
      p.vline(x + 8, top - 10 + up, 14, '#5a4a3a');
      p.rect(x + 9, top - 10 + up, 6, 4, flag < 0.11 ? TEAM_INFO.A.color : TEAM_INFO.B.color);
    } else if (flag < 0.34) {
      // Laterne am Stock
      p.vline(x + 1, top - 8, 12, '#4a3a2a');
      lantern(p, x, top - 12, LANTERN[Math.floor(r() * LANTERN.length)]);
    } else if (frame === 1 && flag < 0.7) {
      p.vline(x - 1, top - 2, 8, '#1d1626');
      p.vline(x + 9, top - 2, 8, '#1d1626');
    }
  }
  return p;
}

// ------------------------------------------------------------------ Drachenboot

/** Abstand der Sitzplätze und feste Teile des Boots (Bug rechts bei x = 0, Wasserlinie y = 0) */
export const BOAT = {
  SEAT: 14,
  /** Platz 0 (vorn) */
  SEAT0: -36,
  DRUM_X: -24,
  DRUMMER_X: -12,
  /** Rumpfoberkante über der Wasserlinie */
  TOP: -9,
  /** Länge des Rumpfs */
  len: (seats: number) => 36 + (Math.max(2, seats) - 1) * 14 + 24,
};

/** Rumpf in Teamfarbe mit Schuppen, Goldkante und Augenbemalung; Bild 0,0 = Heck oben, Bug rechts */
export function drHull(team: Team, seats: number): Pix {
  const L = BOAT.len(seats);
  const H = 15;
  const p = new Pix(L + 2, H);
  const c = teamHull(team);
  for (let x = 0; x <= L; x++) {
    const fb = Math.max(0, 1 - x / 14);
    const ff = Math.max(0, 1 - (L - x) / 18);
    const top = 2 - Math.round(ff * 2 + fb * 2);
    const bottom = 13 - Math.round(fb * fb * 7 + ff * ff * 8);
    p.vline(x + 1, top, bottom - top, c.base);
    p.px(x + 1, bottom - 1, c.dark);
    p.px(x + 1, bottom - 2, c.dark);
    // Goldkante
    p.px(x + 1, top, C.gold);
    p.px(x + 1, top + 1, '#b8862a');
  }
  // Schuppen
  for (let y = 5; y < 11; y += 3) {
    for (let x = 6 + (y % 2) * 3; x < L - 6; x += 6) {
      p.px(x, y, c.dark).px(x + 1, y + 1, c.dark).px(x + 2, y + 1, c.dark).px(x + 3, y, c.dark);
    }
  }
  // Rote Zierlinie und Bug-Auge
  for (let x = 4; x < L - 2; x++) if ((x >> 1) % 2) p.px(x, 4, '#c8402f');
  p.outline(OUT);
  return p;
}

/** Drachenkopf am Bug (Hals steigt aus dem Rumpf), 26 × 32; Ursprung unten links am Rumpf */
export function drHead(team: Team): Pix {
  const p = new Pix(26, 32);
  const c = teamHull(team);
  // Hals: leicht nach vorn geneigt
  for (let y = 31; y >= 12; y--) {
    const cx = 5 + (31 - y) * 0.32;
    const w = 6;
    p.hline(Math.round(cx - w / 2), y, w, c.base);
    p.px(Math.round(cx - w / 2), y, c.dark);
    p.px(Math.round(cx + w / 2) - 1, y, c.light);
    if (y % 3 === 0) p.px(Math.round(cx), y, c.dark);
  }
  // Mähne (rot-gold) hinten am Hals
  for (let y = 10; y < 28; y += 2) {
    const cx = 5 + (31 - y) * 0.32 - 4;
    p.px(Math.round(cx), y, y % 4 ? '#e8453c' : C.gold);
    p.px(Math.round(cx) - 1, y + 1, '#c8302a');
  }
  // Kopf
  p.ellipse(13, 9, 7, 5.5, c.base);
  p.ellipse(12, 7, 5, 3, c.light);
  // Oberkiefer / Schnauze
  p.rect(17, 6, 7, 5, c.base);
  p.hline(17, 6, 7, c.light);
  p.px(23, 7, OUT);
  // Maul offen, Zähne
  p.hline(16, 11, 8, '#c8302a');
  p.hline(16, 12, 7, '#8a1e1a');
  p.px(18, 11, '#fdf7ea').px(20, 11, '#fdf7ea').px(22, 11, '#fdf7ea');
  // Unterkiefer
  p.rect(15, 13, 7, 2, c.dark);
  // Auge
  p.rect(12, 6, 3, 2, '#fdf7ea');
  p.px(14, 6, '#1a1010').px(14, 7, '#1a1010');
  p.hline(11, 5, 5, C.gold);
  // Hörner
  for (let k = 0; k < 6; k++) p.px(9 - k, 4 - Math.floor(k / 2), C.gold);
  for (let k = 0; k < 4; k++) p.px(12 - k, 3 - Math.floor(k / 2), '#d99a2b');
  // Bart
  p.px(22, 14, C.gold).px(23, 15, C.gold).px(23, 16, C.gold).px(22, 17, C.gold);
  p.outline(OUT);
  return p;
}

/** Drachenschwanz am Heck (eingerollt), 16 × 22; Ursprung unten rechts */
export function drTail(team: Team): Pix {
  const p = new Pix(16, 22);
  const c = teamHull(team);
  for (let y = 21; y >= 8; y--) {
    const cx = 10 - (21 - y) * 0.45;
    p.hline(Math.round(cx - 2), y, 4, c.base);
    p.px(Math.round(cx - 2), y, c.light);
  }
  // Einrollung
  p.disc(5, 5, 4, c.base);
  p.disc(5, 5, 2, c.dark);
  p.px(5, 5, C.gold);
  // Flosse
  p.px(9, 9, '#e8453c').px(10, 8, '#e8453c').px(11, 9, C.gold).px(10, 12, '#e8453c').px(11, 13, C.gold);
  p.outline(OUT);
  return p;
}

/** Trommel (Fass mit Fell oben, Nieten), 12 × 12 */
export function drDrum(): Pix {
  const p = new Pix(12, 12);
  p.rect(1, 3, 10, 8, '#b8322a');
  p.vline(1, 3, 8, '#7a1e1a');
  p.vline(10, 3, 8, '#7a1e1a');
  p.hline(1, 4, 10, C.gold);
  p.hline(1, 9, 10, C.gold);
  for (let x = 2; x < 10; x += 2) p.px(x, 4, '#fff1b0').px(x, 9, '#fff1b0');
  p.ellipse(6, 2.5, 5, 1.8, '#ecd9a8');
  p.hline(3, 2, 6, '#fbf0d0');
  p.outline(OUT);
  return p;
}

/** Außenradius der großen Takt-Trommel von oben (Textur `DR_TAKT_SIZE` × `DR_TAKT_SIZE`) – hier trifft der Ring */
export const DR_TAKT_R = 22;
export const DR_TAKT_SIZE = 2 * DR_TAKT_R + 2;

/**
 * Große Takt-Trommel von oben (TV, oben mittig – wie die Trommel am Handy): roter Lackrand mit Goldnieten,
 * Fell mit Mittelring. `lit` = Fell im Schlag (hell, Mittelring golden) – die Szene blendet es über die normale.
 */
export function drDrumTop(lit: boolean): Pix {
  const S = DR_TAKT_SIZE;
  const c = S / 2;
  const R = DR_TAKT_R;
  const p = new Pix(S, S);
  p.disc(c, c, R, '#7a1e1a');
  p.disc(c, c, R - 1.5, lit ? '#e8453c' : '#b8322a');
  // Glanz oben links auf dem Lackrand
  for (let a = 200; a <= 290; a += 4) {
    const r = (a * Math.PI) / 180;
    p.px(c + Math.cos(r) * (R - 1.2), c + Math.sin(r) * (R - 1.2), lit ? '#ff8a6a' : '#d8584a');
  }
  const skinR = R - 5.5;
  p.disc(c, c, skinR + 1, '#5a1612');
  p.disc(c, c, skinR, lit ? '#fffbea' : '#ecd9a8');
  // Schatten unten rechts im Fell, Glanz oben links
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.hypot(dx, dy);
      if (d > skinR || d < skinR - 2.5) continue;
      if (dx + dy > 6) p.px(x, y, lit ? '#ffe9a8' : '#d9c08a');
      else if (dx + dy < -9) p.px(x, y, lit ? '#ffffff' : '#fbf0d0');
    }
  }
  // Mittelring (Ziel-Mitte)
  for (let k = 0; k < 40; k++) {
    const r = (k / 40) * Math.PI * 2;
    p.px(c + Math.cos(r) * 6.5, c + Math.sin(r) * 6.5, lit ? C.gold : '#d9c08a');
  }
  p.disc(c, c, 2, lit ? '#e8453c' : '#c8302a');
  // Nieten
  for (let k = 0; k < 14; k++) {
    const r = (k / 14) * Math.PI * 2 + 0.1;
    const x = Math.round(c + Math.cos(r) * (R - 3.2) - 1);
    const y = Math.round(c + Math.sin(r) * (R - 3.2) - 1);
    p.rect(x, y, 2, 2, C.gold).px(x, y, '#fff1b0');
  }
  p.outline(OUT);
  return p;
}

/** Erhobene Hand (RUHE – nicht paddeln) für das Trommelfell, 16 × 18 */
export function drHand(): Pix {
  const p = new Pix(16, 18);
  const skin = '#fff4d6';
  const sh = '#e3cfa2';
  // Finger (Mittelfinger am längsten), Lücken werden zur Kontur
  p.rect(4, 2, 2, 7, skin);
  p.rect(7, 1, 2, 8, skin);
  p.rect(10, 2, 2, 7, skin);
  p.rect(13, 4, 2, 6, skin);
  // Daumen
  p.rect(1, 7, 2, 4, skin);
  p.rect(2, 10, 2, 3, skin);
  // Handfläche + Gelenk
  p.rect(4, 9, 11, 6, skin);
  p.rect(3, 11, 1, 3, skin);
  p.vline(14, 9, 6, sh);
  p.hline(5, 14, 9, sh);
  p.rect(6, 15, 7, 2, '#7fd4ff');
  p.outline(OUT);
  return p;
}

/** Kleine Symbole für das Kommando unter der Takt-Trommel: Blitz (SPURT), Zielflagge (ENDSPURT), Hand (RUHE) */
export function drCmdIcon(k: 'spurt' | 'end' | 'ruhe'): Pix {
  if (k === 'spurt') {
    const p = new Pix(8, 11);
    p.map(1, 0, ['..###', '.###.', '.##..', '#####', '..##.', '.##..', '.#...', '#....'], { '#': '#fff1b0' });
    p.px(3, 3, C.gold).px(3, 4, C.gold).px(4, 4, C.gold).px(3, 5, C.gold);
    p.outline(OUT);
    return p;
  }
  if (k === 'end') {
    const p = new Pix(10, 11);
    p.vline(1, 1, 9, '#d7d0b4');
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) p.rect(2 + x * 2, 1 + y * 2, 2, 2, (x + y) % 2 ? '#1c1226' : '#fdf7ea');
    p.outline(OUT);
    return p;
  }
  const p = new Pix(9, 10);
  const skin = '#fff4d6';
  p.rect(2, 1, 1, 4, skin).rect(4, 0, 1, 5, skin).rect(6, 1, 1, 4, skin);
  p.rect(0, 4, 1, 2, skin);
  p.rect(1, 4, 7, 4, skin);
  p.outline(OUT);
  return p;
}

/**
 * Trommler (sitzt am Bug, blickt zu den Paddlern = nach links), 16 × 22.
 * `pose` 0 = Schlag (Stöcke unten auf dem Fell), 1 = ausholen (Stöcke oben), 2 = RUHE (Hände hoch, Handflächen)
 */
export function drDrummer(pose: 0 | 1 | 2): Pix {
  const p = new Pix(16, 22);
  const skin = '#d9a074';
  // Körper (weißes Hemd, rote Schärpe)
  p.rect(6, 9, 6, 8, '#f1ead8');
  p.hline(6, 12, 6, '#c8302a');
  p.rect(6, 17, 7, 3, '#3a2a4a');
  // Kopf mit Stirnband
  p.rect(6, 3, 5, 5, skin);
  p.rect(6, 2, 6, 2, '#1a1010');
  p.px(11, 4, '#1a1010');
  p.hline(6, 4, 6, '#c8302a');
  p.px(12, 5, '#c8302a');
  p.px(6, 5, '#1a1010');
  // Arme + Stöcke
  if (pose === 0) {
    p.hline(2, 12, 5, skin);
    p.px(1, 13, '#7a4a26').px(0, 14, '#7a4a26');
  } else if (pose === 1) {
    p.vline(5, 5, 6, skin);
    p.px(4, 4, '#7a4a26').px(3, 3, '#7a4a26').px(2, 2, '#7a4a26');
  } else {
    p.vline(4, 3, 7, skin);
    p.vline(12, 3, 7, skin);
    p.rect(3, 1, 3, 2, skin);
    p.rect(11, 1, 3, 2, skin);
  }
  p.outline(OUT);
  return p;
}

/** Füße des Steuermanns im Bild (y) – das Ruder reicht darunter ins Wasser */
export const STEERER_FEET = 28;

/** Steuermann am Heck mit langem Steuerruder (steht, blickt nach vorn), 26 × 46; Füße bei (14, STEERER_FEET) */
export function drSteerer(): Pix {
  const p = new Pix(26, 46);
  const skin = '#d9a074';
  // Ruder: schräg nach hinten ins Wasser
  for (let k = 0; k < 30; k++) p.px(16 - Math.round(k * 0.5), 14 + k, '#7a4a26');
  p.rect(0, 37, 4, 8, '#a8703a');
  // Körper
  p.rect(13, 12, 6, 10, '#2f4f6a');
  p.rect(13, 22, 6, 6, '#3a2a4a');
  p.rect(14, 5, 5, 6, skin);
  p.rect(13, 3, 7, 3, '#e8d8a8');
  p.hline(12, 5, 9, '#c8b078');
  p.px(18, 7, '#1a1010');
  p.hline(15, 14, 3, skin);
  p.outline(OUT);
  return p;
}

/** Paddel (Holz, T-Griff oben), 5 × 25 – Drehpunkt bei den Händen (oben) */
export function drPaddle(team: Team): Pix {
  const p = new Pix(5, 25);
  p.hline(0, 0, 5, '#5e3518');
  p.vline(2, 0, 17, '#8d5629');
  p.rect(1, 16, 3, 8, '#c98a4a');
  p.px(1, 24, '#a5602a').px(2, 24, '#a5602a').px(3, 24, '#a5602a');
  p.vline(2, 17, 6, teamHull(team).base);
  return p;
}

/** Schwimmender Lampion als Bahnmarkierung, 7 × 9 */
export function drBuoy(color: string): Pix {
  const p = new Pix(7, 9);
  p.disc(3, 4, 3, hexA(color, 0.25));
  p.rect(2, 1, 3, 5, color);
  p.px(3, 2, shade(color, 1.6));
  p.hline(1, 6, 5, '#3a2a20');
  p.hline(1, 7, 5, '#5e3518');
  p.px(3, 0, '#2b2238');
  return p;
}

/** Zielmast: roter Pfahl mit goldener Spitze und Zielfahne (steht am fernen Ufer), 30 × 80; Pfahl bei x = 3 */
export function drFinishPole(): Pix {
  const p = new Pix(30, 80);
  p.rect(1, 6, 4, 74, '#b8322a');
  p.vline(1, 6, 74, '#7a1e1a');
  for (let y = 14; y < 80; y += 12) p.hline(1, y, 4, C.gold);
  p.disc(3, 3, 2.5, C.gold);
  // Fahne (Schachbrett) – weht nach rechts
  for (let y = 0; y < 12; y += 3) for (let x = 0; x < 24; x += 3) p.rect(5 + x, 7 + y + Math.round(Math.sin(x / 5)), 3, 3, ((x + y) / 3) % 2 ? '#1a1424' : '#fdf7ea');
  return p;
}

/** Ziellinie von der Seite: karierter Streifen quer über beide Bahnen, 4 × 116 */
export function drFinishLine(): Pix {
  const p = new Pix(4, 116);
  for (let y = 0; y < 116; y += 2) {
    const w = (y / 2) % 2 === 0;
    p.rect(0, y, 2, 2, w ? '#fdf7ea' : '#1a1424');
    p.rect(2, y, 2, 2, w ? '#1a1424' : '#fdf7ea');
  }
  return p;
}

/** Startmarke: rot-weiß gestreifter Pfosten, 4 × 40 */
export function drStartPost(): Pix {
  const p = new Pix(4, 40);
  for (let y = 0; y < 40; y += 4) p.rect(0, y, 4, 4, (y / 4) % 2 ? '#fdf7ea' : '#c8302a');
  p.outline(OUT);
  return p;
}

/** Kleines Boot-Symbol für die Fortschrittsleiste, 11 × 5 */
export function drBoatIcon(team: Team): Pix {
  const p = new Pix(11, 6);
  const c = teamHull(team);
  p.rect(1, 2, 8, 3, c.base);
  p.px(9, 1, c.base).px(9, 2, c.base).px(10, 0, c.base);
  p.px(0, 1, c.base);
  p.outline(OUT);
  return p;
}
