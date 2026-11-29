/**
 * Sektkorken: Silvester auf dem Dach. Links (eine TV-Breite) die kleine Dachbar mit Theke, Stehtisch und
 * Lichterkette, rechts dahinter die lange Dächerlandschaft, über die die Korken fliegen und auf der sie landen.
 * Der Hintergrund kommt in Ebenen für die Parallaxe: Nachthimmel mit Mond (fest), Skyline, hintere Dächer und
 * vorne Bar + Dächer. Dazu Flasche (zu / offen / geplatzt), Korken, Daumen, Fähnchen, Weiten-Markierungen
 * (Schornstein bzw. Antenne mit Schild, Lüftungsrohr) und Feuerwerk in der Ferne.
 */
import { Pix, rng, shade } from './pix';
import { C } from './palette';
import { paintSky } from './ground';

/** Geometrie der Szene (Welt-Pixel) */
export const SEKT_TV = {
  /** Gesamtbreite: Bar (0 … 480) + Dächer */
  W: 1280,
  H: 270,
  /** Oberkante der Bartheke (Flaschenböden) */
  BAR_TOP: 194,
  /** Ende der Theke / Abwurflinie (0 m) */
  LAUNCH_X: 490,
  /** Pixel pro Meter über den Dächern */
  PXM: 14.5,
  /** Hier landen die Korken (Dachfläche) */
  LAND_Y: 214,
  /** Parallaxe: Anteil der Kamerafahrt, den Skyline bzw. hintere Dächer mitmachen */
  SKYLINE_SF: 0.3,
  ROOFS_SF: 0.6,
  /** Breite der Parallaxe-Ebenen (reicht bis zur rechten Kante bei Zoom 1 plus Wackel-Reserve) */
  SKYLINE_W: 740,
  ROOFS_W: 980,
  /** Mond am Himmel (Bildschirm-Koordinaten, der Himmel steht fest) */
  MOON: { x: 420, y: 82, r: 12 },
  /** Der feste Himmel ist ringsum so viel größer als der Bildschirm – beim Kamerawackeln blitzt kein Rand auf */
  SKY_PAD: 8,
};

const NAVY = '#141a3c';
const NAVY_DARK = '#0c1028';
const NAVY_LIGHT = '#2a3266';
const BRASS = '#c8923a';
const BRASS_LIGHT = '#ffd98a';
const BRASS_DARK = '#8a5a1e';
const NIGHT_OUTLINE = '#090b1a';
const WIN_LIT = '#f2c063';
const WIN_HOT = '#ffe3a0';

const GLASS = '#2f7d3a';
const GLASS_DARK = '#1f5a2a';
const GLASS_LIGHT = '#6cc07a';
const FOIL = C.gold;
const FOIL_DARK = C.goldDark;
const LABEL = '#fbf3dc';

// ------------------------------------------------------------------ Himmel (fest, 480 × 270)

/** Nachthimmel mit Sternen, Mond und warmem Stadtschein über dem Horizont – (480 + 2 · SKY_PAD) × (270 + 2 · SKY_PAD) */
export function paintSektSky(p: Pix) {
  const o = SEKT_TV.SKY_PAD;
  paintSky(p, 0, 0, p.w, 210 + o, ['#04071a', '#081030', '#0d183d', '#14214b', '#1d2a58', '#2b3162', '#3a3468']);
  p.rect(0, 210 + o, p.w, p.h - 210 - o, '#3a3468');
  const r = rng(77);
  for (let i = 0; i < 150; i++) {
    const x = Math.floor(r() * p.w);
    const y = o + Math.floor(r() * r() * 175);
    const k = r();
    p.px(x, y, k < 0.12 ? '#fff1c0' : k < 0.5 ? '#c9d3ff' : '#7d89c2');
  }
  // ein paar hellere Sterne mit kleinem Kreuz
  for (let i = 0; i < 9; i++) {
    const x = o + 8 + Math.floor(r() * 464);
    const y = o + 6 + Math.floor(r() * 90);
    p.px(x, y, '#ffffff').px(x - 1, y, '#8f9ad0').px(x + 1, y, '#8f9ad0').px(x, y - 1, '#8f9ad0').px(x, y + 1, '#8f9ad0');
  }
  p.draw(moonPix(), o + SEKT_TV.MOON.x - 14, o + SEKT_TV.MOON.y - 14);
}

/** Vollmond 28 × 28 mit Hof (ohne Kontur – er leuchtet) */
function moonPix(): Pix {
  const p = new Pix(28, 28);
  const c = 14;
  // Hof: zwei gerasterte Ringe
  for (let y = 0; y < 28; y++) {
    for (let x = 0; x < 28; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (d > 12.5 && d <= 14 && (x + y) % 2 === 0) p.px(x, y, 'rgba(246, 231, 184, 0.16)');
      else if (d > 14 && d <= 14.5 && (x + y) % 4 === 0) p.px(x, y, 'rgba(246, 231, 184, 0.1)');
    }
  }
  const body = new Pix(28, 28);
  body.disc(c, c, 11.5, '#d9c48c');
  body.overlayOn(() => {
    body.disc(c - 1.5, c - 1.5, 10.5, '#f3e6bd');
    body.disc(c - 3, c - 3, 6, '#fbf1d2');
    body.disc(c + 3, c - 3, 2.2, '#dccb94').disc(c - 4, c + 3, 2.8, '#e2d19c').disc(c + 4, c + 5, 1.6, '#cdb77d').disc(c - 1, c - 6, 1.2, '#e6d6a4');
  });
  p.draw(body, 0, 0);
  return p;
}

/** Funkelnder Stern 5 × 5 (die Szene lässt ein paar davon pulsieren) */
export function starPix(): Pix {
  const p = new Pix(5, 5);
  p.map(0, 0, ['..b..', '..a..', 'baWab', '..a..', '..b..'], { W: '#ffffff', a: '#cfd8ff', b: '#6f7cb8' });
  return p;
}

// ------------------------------------------------------------------ Skyline (Parallaxe 0,3)

export interface Tower {
  x: number;
  w: number;
  top: number;
  far: boolean;
  kind: 'flat' | 'step' | 'spire' | 'tank' | 'slope' | 'mast';
  /** Rotes Warnlicht (Bildposition in der Ebene) */
  beacon?: { x: number; y: number };
}

/** Häuser der Skyline – feste Liste, damit die Szene die Warnlichter an die richtigen Stellen setzen kann */
export function skylineTowers(): Tower[] {
  const r = rng(503);
  const W = SEKT_TV.SKYLINE_W;
  const out: Tower[] = [];
  for (let x = -8; x < W; ) {
    const w = 18 + Math.floor(r() * 26);
    out.push({ x, w, top: 128 + Math.floor(r() * 34), far: true, kind: r() < 0.3 ? 'step' : 'flat' });
    x += w - 3 + Math.floor(r() * 5);
  }
  const kinds: Tower['kind'][] = ['flat', 'step', 'tank', 'slope', 'flat', 'step', 'flat', 'tank'];
  for (let x = -4; x < W; ) {
    const w = 14 + Math.floor(r() * 22);
    const tall = r() < 0.28;
    const t: Tower = { x, w, top: tall ? 96 + Math.floor(r() * 18) : 122 + Math.floor(r() * 34), far: false, kind: kinds[Math.floor(r() * kinds.length)] };
    if (tall) t.beacon = { x: x + Math.floor(w / 2), y: t.top - 9 };
    out.push(t);
    x += w + 3 + Math.floor(r() * 16);
  }
  // Funkmast und Kirchturm als Wahrzeichen der (erfundenen) Stadt
  out.push({ x: 296, w: 9, top: 70, far: false, kind: 'mast', beacon: { x: 300, y: 68 } });
  out.push({ x: 560, w: 14, top: 86, far: false, kind: 'spire' });
  return out;
}

export function paintSektSkyline(p: Pix) {
  const towers = skylineTowers();
  const r = rng(907);
  const base = 230;
  for (const t of towers) {
    const body = t.far ? '#1a2350' : '#0f162f';
    const edge = t.far ? '#222c5c' : '#1c2650';
    const h = base - t.top;
    if (t.kind === 'mast') {
      // Gittermast: zwei Holme mit Streben, oben Antenne
      for (let y = t.top; y < base; y++) {
        const half = Math.round(1 + ((y - t.top) / h) * 4);
        const cx = t.x + 4;
        p.px(cx - half, y, body).px(cx + half, y, body);
        if ((y - t.top) % 6 === 0) p.hline(cx - half, y, half * 2 + 1, body);
        if ((y - t.top) % 6 < 3) p.px(cx - half + ((y - t.top) % 6), y, body);
      }
      p.vline(t.x + 4, t.top - 10, 10, body);
      continue;
    }
    if (t.kind === 'spire') {
      p.rect(t.x, t.top + 30, t.w, base - t.top - 30, body);
      for (let y = 0; y < 30; y++) {
        const half = Math.round((y / 30) * (t.w / 2));
        p.hline(t.x + t.w / 2 - half, t.top + y, half * 2, body);
      }
      p.vline(t.x + t.w / 2, t.top - 6, 6, body).hline(t.x + t.w / 2 - 2, t.top - 4, 5, body);
      // Turmuhr, warm erleuchtet
      p.disc(t.x + t.w / 2, t.top + 38, 3, '#e8c27a').px(t.x + t.w / 2, t.top + 37, '#6a4a2a').px(t.x + t.w / 2 + 1, t.top + 38, '#6a4a2a');
      continue;
    }
    p.rect(t.x, t.top, t.w, h, body);
    if (!t.far) p.vline(t.x + t.w - 1, t.top, h, edge);
    if (t.kind === 'step') p.rect(t.x + 3, t.top - 6, t.w - 6, 6, body);
    if (t.kind === 'tank') {
      p.rect(t.x + 3, t.top - 7, 6, 5, body).vline(t.x + 4, t.top - 2, 2, body).vline(t.x + 7, t.top - 2, 2, body);
    }
    if (t.kind === 'slope') for (let i = 0; i < 6; i++) p.hline(t.x + i, t.top - 6 + i, t.w - i * 2, body);
    if (t.beacon) p.vline(t.beacon.x, t.beacon.y + 1, t.top - t.beacon.y - 1, body);
    // Fenster
    const rowH = t.far ? 3 : 4;
    for (let y = t.top + 3; y < base - 2; y += rowH) {
      for (let x = t.x + 2; x < t.x + t.w - 2; x += 3) {
        const k = r();
        if (t.far) {
          if (k < 0.12) p.px(x, y, k < 0.04 ? '#c8a462' : '#8a7550');
        } else if (k < 0.2) {
          const c = k < 0.02 ? '#9fb4ff' : k < 0.08 ? '#ffe7a8' : WIN_LIT;
          p.rect(x, y, 1, 2, c);
        }
      }
    }
  }
  // Dunst am Fuß der Skyline
  for (let y = 176; y < base; y++) {
    const a = ((y - 176) / (base - 176)) * 0.35;
    p.rect(0, y, SEKT_TV.SKYLINE_W, 1, `rgba(58, 52, 104, ${a.toFixed(3)})`);
  }
}

/** Rotes Warnlicht 3 × 3 (blinkt in der Szene) */
export function beaconPix(): Pix {
  const p = new Pix(3, 3);
  p.map(0, 0, ['.r.', 'rWr', '.r.'], { r: '#d8402f', W: '#ff8a70' });
  return p;
}

// ------------------------------------------------------------------ Hintere Dächer (Parallaxe 0,6)

export function paintSektRoofs(p: Pix) {
  const W = SEKT_TV.ROOFS_W;
  const r = rng(311);
  const walls = ['#1b1d3a', '#201d38', '#18203e', '#1e1b34'];
  const roofs: [string, string][] = [
    ['#3a2232', '#563446'],
    ['#252b48', '#3a426a'],
    ['#33243a', '#4d3854'],
    ['#2c2236', '#463650'],
  ];
  for (let x = -6; x < W; ) {
    const w = 38 + Math.floor(r() * 44);
    const eave = 170 + Math.floor(r() * 14);
    const wall = walls[Math.floor(r() * walls.length)];
    const [roof, ridge] = roofs[Math.floor(r() * roofs.length)];
    const kind = r();
    p.rect(x, eave, w, 270 - eave, wall);
    let roofTop = eave;
    if (kind < 0.4) {
      // Giebel zur Straße: steiles Dreieck mit erleuchtetem Rundfenster
      const gh = Math.min(30, Math.floor(w * 0.5));
      for (let i = 0; i < gh; i++) {
        const half = Math.round(((i + 1) / gh) * (w / 2));
        p.hline(x + w / 2 - half, eave - gh + i, half * 2, wall);
        p.px(x + w / 2 - half, eave - gh + i, ridge).px(x + w / 2 + half - 1, eave - gh + i, roof);
      }
      roofTop = eave - gh;
      if (r() < 0.6) p.rect(x + w / 2 - 1, eave - Math.floor(gh / 2), 3, 3, WIN_LIT);
    } else if (kind < 0.85) {
      // Traufseite: Dachfläche mit Ziegelreihen
      const rh = 12 + Math.floor(r() * 8);
      for (let i = 0; i < rh; i++) {
        const inset = Math.floor(((rh - i) / rh) * 5);
        p.hline(x + inset, eave - rh + i, w - inset * 2, i % 3 === 2 ? shade(roof, 0.8) : roof);
      }
      p.hline(x + 5, eave - rh, w - 10, ridge);
      roofTop = eave - rh;
      // Gaube
      if (w > 50 && r() < 0.6) {
        const gx = x + 10 + Math.floor(r() * (w - 26));
        p.rect(gx, eave - 9, 8, 7, wall).rect(gx - 1, eave - 11, 10, 2, ridge);
        p.rect(gx + 2, eave - 7, 4, 4, r() < 0.7 ? WIN_LIT : '#121733');
      }
    } else {
      // Flachdach mit Brüstung
      p.rect(x, eave - 3, w, 3, wall).hline(x, eave - 3, w, '#2d3258');
      roofTop = eave - 3;
    }
    // Schornstein oder Antenne
    if (r() < 0.65) {
      const cx = x + 6 + Math.floor(r() * (w - 12));
      const top = Math.min(roofTop, eave - 10) - 6 - Math.floor(r() * 6);
      p.rect(cx, top, 4, eave - top, '#2a1d2c').hline(cx - 1, top, 6, '#3d3150');
    }
    if (r() < 0.4) {
      const ax = x + 4 + Math.floor(r() * (w - 8));
      const top = roofTop - 12 - Math.floor(r() * 8);
      p.vline(ax, top, roofTop - top + 2, '#2f3658');
      p.hline(ax - 4, top + 2, 9, '#2f3658').hline(ax - 3, top + 5, 7, '#2f3658');
    }
    // Fenster
    for (let y = eave + 6; y < 266; y += 13) {
      for (let wx = x + 5; wx < x + w - 7; wx += 11) {
        const k = r();
        if (k < 0.3) {
          p.rect(wx, y, 5, 7, k < 0.05 ? '#c7703a' : WIN_LIT);
          p.rect(wx + 1, y + 1, 3, 3, k < 0.05 ? '#f0a050' : WIN_HOT);
        } else p.rect(wx, y, 5, 7, '#121733');
      }
    }
    x += w;
  }
}

// ------------------------------------------------------------------ Vorne: Dachbar + Dächer (1280 × 270)

type RoofKind = 'ziegel' | 'ziegel2' | 'schiefer' | 'blech';

const ROOF_COL: Record<RoofKind, { base: string; dark: string; light: string; ridge: string }> = {
  ziegel: { base: '#6a3330', dark: '#4c2227', light: '#83473c', ridge: '#97584a' },
  ziegel2: { base: '#5a2d33', dark: '#3f1d26', light: '#734040', ridge: '#8a5250' },
  schiefer: { base: '#343b5a', dark: '#232843', light: '#4a537c', ridge: '#5d6790' },
  blech: { base: '#3b4360', dark: '#282e47', light: '#5c6690', ridge: '#7480a8' },
};

/** Die Häuserzeile, auf deren Dächern die Korken landen (Brandmauern zwischen den Weiten-Markierungen) */
const HOUSES: { x0: number; x1: number; ridge: number; roof: RoofKind; wall: string }[] = [
  { x0: 486, x1: 600, ridge: 188, roof: 'ziegel', wall: '#2b2946' },
  { x0: 600, x1: 745, ridge: 194, roof: 'schiefer', wall: '#272b45' },
  { x0: 745, x1: 890, ridge: 185, roof: 'ziegel2', wall: '#2e2840' },
  { x0: 890, x1: 1035, ridge: 191, roof: 'blech', wall: '#252a44' },
  { x0: 1035, x1: 1180, ridge: 187, roof: 'ziegel', wall: '#2c2a46' },
  { x0: 1180, x1: 1286, ridge: 192, roof: 'schiefer', wall: '#282b47' },
];
const EAVE = 246;

function roofPlane(p: Pix, x0: number, x1: number, ridge: number, kind: RoofKind, r: () => number) {
  const c = ROOF_COL[kind];
  const w = x1 - x0;
  p.rect(x0, ridge, w, EAVE - ridge, c.base);
  if (kind === 'blech') {
    // Stehfalz: senkrechte Nähte
    for (let x = x0 + 3; x < x1; x += 7) {
      p.vline(x, ridge, EAVE - ridge, c.light);
      p.vline(x + 1, ridge, EAVE - ridge, c.dark);
    }
  } else {
    // Ziegel- bzw. Schieferreihen, nach unten (näher) etwas höher
    const tw = kind === 'schiefer' ? 6 : 8;
    let y = ridge;
    let row = 0;
    while (y < EAVE) {
      const h = Math.round(4 + ((y - ridge) / (EAVE - ridge)) * 2.5);
      const off = row % 2 ? tw / 2 : 0;
      for (let x = x0 - tw + off; x < x1; x += tw) {
        const xs = Math.max(x0, Math.floor(x));
        const xe = Math.min(x1, Math.floor(x + tw));
        if (xe <= xs) continue;
        if (r() < 0.55) p.hline(xs + 1, y, Math.max(0, xe - xs - 2), c.light);
        p.vline(xe - 1, y, h - 1, c.dark);
      }
      p.hline(x0, y + h - 1, w, c.dark);
      y += h;
      row++;
    }
  }
  // Mondlicht auf der oberen Fläche, Schatten unten
  for (let y = ridge; y < ridge + 6; y += 2) for (let x = x0 + ((y >> 1) % 2); x < x1; x += 2) p.px(x, y, 'rgba(160, 170, 220, 0.08)');
  p.rect(x0, EAVE - 4, w, 4, 'rgba(8, 10, 26, 0.25)');
  // First
  p.rect(x0, ridge - 3, w, 3, c.ridge);
  p.hline(x0, ridge - 3, w, shade(c.ridge, 1.25));
  p.hline(x0, ridge - 1, w, c.dark);
  if (kind !== 'blech') for (let x = x0 + 2; x < x1; x += 6) p.px(x, ridge - 2, shade(c.ridge, 0.8));
}

/** Dachfenster in der Dachfläche (hell erleuchtet oder mit Mondspiegelung) */
function skylight(p: Pix, x: number, y: number, lit: boolean) {
  p.rect(x - 1, y - 1, 14, 11, NIGHT_OUTLINE);
  p.rect(x, y, 12, 9, '#59627c');
  p.hline(x, y, 12, '#8f98b2');
  if (lit) {
    p.rect(x + 1, y + 1, 10, 7, WIN_LIT);
    p.rect(x + 2, y + 2, 8, 3, WIN_HOT);
    p.vline(x + 6, y + 1, 7, '#b98a3c');
  } else {
    p.rect(x + 1, y + 1, 10, 7, '#1a2244');
    p.px(x + 2, y + 2, '#5d6aa0').px(x + 3, y + 2, '#3d4a80').px(x + 2, y + 3, '#3d4a80');
    p.vline(x + 6, y + 1, 7, '#2a3054');
  }
}

/** Gaube: kleines Satteldach mit Fenster, steht in der Dachfläche */
function dormer(p: Pix, x: number, ridge: number, kind: RoofKind, wall: string, lit: boolean) {
  const c = ROOF_COL[kind];
  const top = ridge + 6;
  const bottom = top + 26;
  const w = 20;
  const d = new Pix(w + 2, bottom - top + 10);
  const ox = 1;
  const oy = 1;
  // Dach
  for (let i = 0; i < 8; i++) {
    const half = Math.round(3 + (i / 7) * (w / 2 - 2));
    d.hline(ox + w / 2 - half, oy + i, half * 2, i === 0 ? c.ridge : i % 3 === 2 ? c.dark : c.base);
  }
  d.hline(ox, oy + 7, w, shade(c.ridge, 1.15));
  // Front
  d.rect(ox + 2, oy + 8, w - 4, 18, wall);
  d.vline(ox + 2, oy + 8, 18, shade(wall, 1.3));
  if (lit) {
    d.rect(ox + 5, oy + 11, 10, 11, WIN_LIT);
    d.rect(ox + 6, oy + 12, 8, 5, WIN_HOT);
    d.vline(ox + 10, oy + 11, 11, '#b98a3c').hline(ox + 5, oy + 16, 10, '#b98a3c');
    d.rect(ox + 5, oy + 11, 2, 11, '#c7703a').rect(ox + 13, oy + 11, 2, 11, '#c7703a');
  } else {
    d.rect(ox + 5, oy + 11, 10, 11, '#1a2244');
    d.vline(ox + 10, oy + 11, 11, '#2a3054').hline(ox + 5, oy + 16, 10, '#2a3054');
    d.px(ox + 6, oy + 12, '#5d6aa0').px(ox + 7, oy + 12, '#3d4a80');
  }
  d.hline(ox + 4, oy + 22, 12, '#8f98b2');
  // Anschluss an die Dachfläche
  d.rect(ox + 1, oy + 24, w - 2, 2, c.dark);
  d.outline(NIGHT_OUTLINE);
  p.draw(d, x - (w + 2) / 2, top - 1);
}

/** Lichterkette: Verlauf der Schnur zwischen den beiden Masten der Dachbar */
function lightString(x: number) {
  const span = 476 / 4;
  const seg = (x - 2) % span;
  return 38 + Math.round(Math.sin((seg / span) * Math.PI) * 13);
}
const BULB_COLORS = ['#ffd25e', '#fff1c0', '#f5a742', '#ffd25e', '#fff6d8'];
const bulbXs = () => {
  const xs: number[] = [];
  for (let x = 8; x <= 474; x += 10) xs.push(x);
  return xs;
};

/** Stehtisch mit Husse, zwei Sektschalen und Windlicht (steht links hinter der Theke) */
function standingTable(): Pix {
  const p = new Pix(30, 40);
  const cloth = '#c9c6d2';
  const clothDark = '#8f8ca8';
  const top = 12;
  // Husse: oben breit, in der Mitte gerafft, unten wieder weiter
  for (let y = top; y < 40; y++) {
    const t = y - top;
    const half = t < 14 ? Math.round(12 - (t / 14) * 8.5) : Math.round(3.5 + ((t - 14) / 14) * 6);
    p.hline(15 - half, y, half * 2, cloth);
    p.px(15 + half - 2, y, clothDark).px(15 + half - 1, y, clothDark);
    if (t > 2 && t % 4 === 0 && half > 5) p.px(15 - half + 3, y, '#b3b0c2');
  }
  p.rect(3, top - 1, 24, 3, '#dedbe6');
  p.hline(3, top + 1, 24, clothDark);
  // goldene Schleife an der Raffung
  p.rect(11, top + 13, 8, 2, '#ffd25e').px(10, top + 12, '#ffd25e').px(19, top + 12, '#ffd25e').px(14, top + 15, '#d99a2b').px(15, top + 16, '#d99a2b');
  // Sektschalen
  for (const gx of [6, 20]) {
    p.rect(gx, top - 6, 5, 2, '#ffe39a');
    p.hline(gx, top - 6, 5, '#fff6d8');
    p.vline(gx + 2, top - 4, 3, '#cfd6e8');
    p.hline(gx + 1, top - 2, 3, '#cfd6e8');
  }
  // Windlicht
  p.rect(13, top - 6, 4, 5, '#3a3f66');
  p.rect(14, top - 5, 2, 3, '#ffd25e');
  p.px(14, top - 5, '#fff6d8');
  p.outline(NIGHT_OUTLINE);
  return p;
}

/** Vordergrund 1280 × 270: links die Dachbar (Theke, Stehtisch, Lichterkette), rechts die Dächer */
export function paintSektWorld(p: Pix) {
  const { W, H, BAR_TOP, LAUNCH_X } = SEKT_TV;
  const r = rng(29);

  // ---- Dächer (rechts)
  for (const h of HOUSES) roofPlane(p, h.x0, h.x1, h.ridge, h.roof, r);
  // Brandmauern zwischen den Häusern
  HOUSES.forEach((h, i) => {
    if (i === 0) return;
    const prev = HOUSES[i - 1];
    const top = Math.min(prev.ridge, h.ridge) - 7;
    const x = h.x0 - 3;
    p.rect(x, top, 6, EAVE - top, '#3e2a33');
    for (let y = top + 3; y < EAVE; y += 3) p.hline(x, y, 6, '#33212b');
    for (let y = top + 3; y < EAVE; y += 6) p.vline(x + 2, y, 3, '#33212b').vline(x + 4, y + 3, 3, '#33212b');
    p.vline(x, top, EAVE - top, '#4f3a44');
    p.rect(x - 1, top - 2, 8, 2, '#5d6384');
    p.hline(x - 1, top - 2, 8, '#8f98b2');
    p.vline(x - 1, top, EAVE - top, NIGHT_OUTLINE).vline(x + 6, top, EAVE - top, NIGHT_OUTLINE);
  });
  // Dachfenster und Gauben (nicht an den Weiten-Markierungen)
  skylight(p, 512, 226, true);
  skylight(p, 806, 228, false);
  skylight(p, 1006, 226, true);
  skylight(p, 1238, 228, true);
  dormer(p, 664, HOUSES[1].ridge, HOUSES[1].roof, HOUSES[1].wall, true);
  dormer(p, 958, HOUSES[3].ridge, HOUSES[3].roof, HOUSES[3].wall, true);
  dormer(p, 1104, HOUSES[4].ridge, HOUSES[4].roof, HOUSES[4].wall, false);
  // Dachrinne, Fallrohre, Fassaden mit Fenstern
  p.rect(486, EAVE, W - 486, 3, '#59627c');
  p.hline(486, EAVE, W - 486, '#8f98b2');
  p.hline(486, EAVE + 2, W - 486, '#3a4058');
  for (const h of HOUSES) {
    p.rect(h.x0, EAVE + 3, h.x1 - h.x0, H - EAVE - 3, h.wall);
    p.hline(h.x0, EAVE + 3, h.x1 - h.x0, shade(h.wall, 0.7));
    for (let x = h.x0 + 10; x < h.x1 - 12; x += 22) {
      p.rect(x - 1, 254, 11, 2, shade(h.wall, 1.35));
      const lit = r() < 0.5;
      if (lit) {
        p.rect(x, 256, 9, 14, WIN_LIT);
        p.rect(x + 2, 257, 5, 6, WIN_HOT);
        p.rect(x, 256, 2, 14, '#c0722e').rect(x + 7, 256, 2, 14, '#c0722e');
      } else {
        p.rect(x, 256, 9, 14, '#151a34');
        p.px(x + 1, 257, '#4a5888').px(x + 2, 257, '#33406e');
      }
      p.vline(x + 4, 256, 14, lit ? '#b98a3c' : '#262c4c');
    }
    p.rect(h.x0 + 3, EAVE + 3, 2, H - EAVE - 3, '#4a5270');
  }

  // ---- Dachbar (links)
  p.draw(standingTable(), 4, BAR_TOP - 37);
  // Theke: polierte Platte mit Goldkante, Front in Nachtblau mit Kanneluren und Messing-Fußleiste
  const front = BAR_TOP + 4;
  p.rect(0, BAR_TOP - 3, 482, 7, '#262a52');
  p.hline(0, BAR_TOP - 3, 482, '#7880b8');
  p.hline(0, BAR_TOP - 2, 482, '#3b4176');
  p.hline(0, BAR_TOP + 2, 482, BRASS_LIGHT);
  p.hline(0, BAR_TOP + 3, 482, BRASS_DARK);
  p.rect(0, front, 480, H - front, NAVY);
  for (let x = 0; x < 480; x += 6) {
    p.rect(x, front, 5, H - front, x % 12 === 0 ? '#182051' : '#161d4a');
    p.vline(x, front, H - front, '#222b62');
    p.vline(x + 5, front, H - front, NAVY_DARK);
  }
  p.rect(0, front, 480, 2, NAVY_DARK);
  // Goldband unter den Namensschildern und Messing-Fußleiste
  p.hline(0, 240, 480, BRASS);
  p.hline(0, 241, 480, BRASS_DARK);
  p.rect(0, 251, 480, 3, BRASS);
  p.hline(0, 251, 480, BRASS_LIGHT);
  p.hline(0, 253, 480, BRASS_DARK);
  for (let x = 20; x < 480; x += 60) p.rect(x, 254, 2, 6, BRASS_DARK).px(x, 254, BRASS);
  p.rect(0, 262, 480, H - 262, NAVY_DARK);
  // Thekenende
  p.rect(476, BAR_TOP - 6, 6, H - BAR_TOP + 6, NAVY_LIGHT);
  p.vline(477, BAR_TOP - 6, H - BAR_TOP + 6, '#4a5390');
  p.vline(481, BAR_TOP - 6, H - BAR_TOP + 6, NAVY_DARK);
  p.rect(475, BAR_TOP - 8, 8, 2, BRASS);
  // Brüstung der Dachterrasse mit Messingpfosten an der Abwurflinie
  p.rect(482, BAR_TOP + 2, 9, H - BAR_TOP - 2, '#2a2f55');
  p.vline(482, BAR_TOP + 2, H - BAR_TOP - 2, NAVY_DARK);
  for (let y = BAR_TOP + 6; y < H; y += 4) p.hline(483, y, 8, '#252a4e');
  p.rect(481, BAR_TOP, 12, 3, '#4a5288');
  p.hline(481, BAR_TOP, 12, '#7880b8');
  p.vline(493, BAR_TOP, H - BAR_TOP, NIGHT_OUTLINE);
  p.rect(LAUNCH_X - 1, 158, 2, BAR_TOP - 158, BRASS);
  p.vline(LAUNCH_X - 1, 158, BAR_TOP - 158, BRASS_LIGHT);
  p.rect(LAUNCH_X - 2, 155, 4, 3, '#ffd25e');
  p.px(LAUNCH_X - 1, 155, '#fff6d8');
  p.vline(LAUNCH_X - 2, 158, BAR_TOP - 158, NIGHT_OUTLINE).vline(LAUNCH_X + 1, 158, BAR_TOP - 158, NIGHT_OUTLINE);

  // ---- Lichterkette zwischen zwei Messingmasten
  for (const mx of [1, 477]) {
    p.rect(mx, 34, 3, BAR_TOP - 37, BRASS_DARK);
    p.vline(mx, 34, BAR_TOP - 37, BRASS);
    p.rect(mx - 1, 32, 5, 2, '#ffd25e');
  }
  for (let x = 3; x <= 477; x++) p.px(x, lightString(x), '#06081a');
  bulbXs().forEach((x, i) => {
    const y = lightString(x) + 1;
    p.px(x, y, '#3a3550');
    p.rect(x - 1, y + 1, 3, 3, BULB_COLORS[i % BULB_COLORS.length]);
    p.px(x, y + 1, '#ffffff');
    p.px(x, y + 4, shade(BULB_COLORS[i % BULB_COLORS.length], 0.8));
  });
}

/** Schein der Glühbirnen (eigene Ebene, pulsiert sanft) – 480 × 80, ab y = 24 */
export function lightsGlowPix(): Pix {
  const p = new Pix(480, 80);
  const oy = 24;
  bulbXs().forEach((x) => {
    const y = lightString(x) + 3 - oy;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= 2.5) p.px(x + dx, y + dy, 'rgba(255, 214, 120, 0.35)');
        else if (d <= 5 && (dx + dy) % 2 === 0) p.px(x + dx, y + dy, 'rgba(255, 200, 100, 0.22)');
        else if (d <= 6.5 && (dx + dy) % 4 === 0) p.px(x + dx, y + dy, 'rgba(255, 190, 90, 0.12)');
      }
    }
  });
  return p;
}

// ------------------------------------------------------------------ Feuerwerk

/** Farbschemata fürs Feuerwerk in der Ferne: [Kern, Mitte, Rand] – meist Gold, dazu Silber, Rosé, Türkis */
export const FIREWORK_PALS: [string, string, string][] = [
  ['#fff6d0', '#ffd25e', '#c8862a'],
  ['#fff6d0', '#ffd25e', '#c8862a'],
  ['#ffffff', '#cfd8ff', '#7f8cc8'],
  ['#ffe6ef', '#f58ab4', '#a8487a'],
  ['#e6fff8', '#7fe6cf', '#2f9a8a'],
];
export const FIREWORK_FRAMES = 6;

/**
 * Ein Bild der Feuerwerks-Animation: Kern → Ring wächst → Funken sinken und verglimmen.
 * Klein (33 × 33) für die Ferne, groß (65 × 65, doppelte Weite, dickere Funken) für das Feuerwerk vorne.
 */
export function fireworkPix(pal: [string, string, string], k: number, big = false): Pix {
  const f = big ? 2 : 1;
  const S = big ? 65 : 33;
  const p = new Pix(S, S);
  const c = (S - 1) / 2;
  const R = [2, 6, 9.5, 12, 13.5, 14.5][k] * f;
  const drop = [0, 0, 0.5, 1.5, 3, 5][k] * f;
  const n = big ? 24 : 16;
  const dot = (x: number, y: number, col: string, size = 1) => p.rect(Math.round(x - (size - 1) / 2), Math.round(y - (size - 1) / 2), size, size, col);
  if (k === 0) {
    p.rect(c - f, c - f, 1 + 2 * f, 1 + 2 * f, pal[1]).rect(c - f + 1, c - f + 1, 2 * f - 1, 2 * f - 1, pal[0]);
    for (let i = 0; i < 8; i++) dot(c + Math.cos((i / 8) * Math.PI * 2) * 3 * f, c + Math.sin((i / 8) * Math.PI * 2) * 3 * f, pal[1], f);
    return p;
  }
  for (let i = 0; i < n; i++) {
    if (k === 5 && i % 2) continue;
    const a = (i / n) * Math.PI * 2 + (big && i % 2 ? 0.06 : 0);
    const at = (rr: number) => [c + Math.cos(a) * rr, c + Math.sin(a) * rr + drop * (rr / R) ** 2] as const;
    // Schweif zur Mitte
    const tail = (k <= 2 ? 3 : k === 3 ? 2 : 1) * f;
    for (let t = tail; t >= 1; t--) {
      const [x, y] = at(R - t * 1.6);
      dot(x, y, t <= f ? pal[1] : pal[2]);
    }
    const [x, y] = at(R);
    dot(x, y, k <= 3 ? pal[0] : k === 4 ? pal[1] : pal[2], big && k <= 4 ? 2 : 1);
  }
  // innerer Ring
  if (k >= 2 && k <= 4) {
    const m = big ? 12 : 8;
    for (let i = 0; i < m; i++) {
      const a = ((i + 0.5) / m) * Math.PI * 2;
      const rr = R * 0.5;
      dot(c + Math.cos(a) * rr, c + Math.sin(a) * rr + drop * 0.25, k === 4 ? pal[2] : pal[1]);
    }
  }
  return p;
}

/** Aufsteigende Rakete in der Ferne (1 × 4) bzw. vorne beim Feuerwerk (3 × 6) */
export function fireworkTrailPix(): Pix {
  const p = new Pix(1, 4);
  p.px(0, 0, '#fff6d0').px(0, 1, '#ffd25e').px(0, 2, 'rgba(255, 210, 94, 0.6)').px(0, 3, 'rgba(255, 210, 94, 0.3)');
  return p;
}

export function rocketPix(): Pix {
  const p = new Pix(3, 6);
  p.map(0, 0, ['.W.', 'wWw', '.g.', '.g.', '.o.', '.o.'], { W: '#ffffff', w: '#fff1c0', g: '#ffd25e', o: '#f5a742' });
  return p;
}

// ------------------------------------------------------------------ Flasche, Korken & Co.

/** Flasche 14 × 40 (Etikett in Spielerfarbe): zu (ohne Korken – der ist ein eigenes Bild), offen oder geplatzt */
export function bottlePix(color: string, variant: 'closed' | 'open' | 'broken'): Pix {
  const p = new Pix(16, 42);
  const ox = 1;
  const oy = 1;
  const body = () => {
    p.ellipse(ox + 7, oy + 17, 6, 5, GLASS);
    p.rect(ox + 1, oy + 17, 12, 22, GLASS);
    p.rect(ox + 2, oy + 39, 10, 1, GLASS_DARK);
    p.vline(ox + 3, oy + 16, 22, GLASS_LIGHT);
    p.vline(ox + 4, oy + 18, 4, GLASS_LIGHT);
    p.vline(ox + 11, oy + 17, 22, GLASS_DARK);
    // Etikett: creme, breiter Streifen in Spielerfarbe
    p.rect(ox + 1, oy + 23, 12, 10, LABEL);
    p.rect(ox + 1, oy + 26, 12, 4, color);
    p.hline(ox + 1, oy + 25, 12, shade(color, 0.7));
    p.hline(ox + 1, oy + 30, 12, shade(color, 0.7));
    p.hline(ox + 1, oy + 33, 12, '#d9c79a');
  };
  if (variant === 'broken') {
    // nur der Boden steht noch, oben gezackt
    p.rect(ox + 1, oy + 26, 12, 13, GLASS);
    p.rect(ox + 2, oy + 39, 10, 1, GLASS_DARK);
    p.vline(ox + 3, oy + 27, 11, GLASS_LIGHT);
    p.vline(ox + 11, oy + 26, 13, GLASS_DARK);
    p.rect(ox + 1, oy + 28, 12, 5, LABEL);
    p.rect(ox + 1, oy + 29, 12, 3, color);
    const teeth = [3, 0, 2, 4, 1, 3, 0, 2, 4, 1, 3, 2];
    teeth.forEach((d, i) => p.vline(ox + 1 + i, oy + 26 - d, d, GLASS));
    p.outline(C.outline);
    return p;
  }
  body();
  // Hals mit Folie
  p.rect(ox + 5, oy + 4, 4, 10, GLASS);
  const foilTop = variant === 'open' ? 3 : 0;
  p.rect(ox + 4, oy + foilTop, 6, 10 - foilTop, FOIL);
  p.vline(ox + 5, oy + foilTop + 1, 8 - foilTop, '#fff1b0');
  p.vline(ox + 9, oy + foilTop, 10 - foilTop, FOIL_DARK);
  p.hline(ox + 4, oy + 9, 6, FOIL_DARK);
  if (variant === 'open') {
    // Schaum quillt aus dem Hals
    p.rect(ox + 4, oy + 1, 6, 2, '#fdf7ea');
    p.px(ox + 3, oy + 2, '#fdf7ea').px(ox + 10, oy + 2, '#f6e7a8');
  } else {
    // Agraffe (Draht)
    p.hline(ox + 4, oy + 3, 6, '#b8b2a6');
    p.px(ox + 6, oy + 1, '#b8b2a6').px(ox + 7, oy + 2, '#b8b2a6');
  }
  p.outline(C.outline);
  return p;
}

/** Korken (Pilzform) 8 × 8 */
export function corkPix(): Pix {
  const p = new Pix(8, 8);
  p.map(1, 1, ['.cccc.', 'cCcccc', 'cccccd', '.cddc.', '.cddc.', '.cddc.'], { c: '#d9a868', C: '#f0cf98', d: '#b07a40' });
  p.outline(C.outline);
  return p;
}

/** Daumen von oben auf dem Korken 10 × 7 */
export function thumbPix(): Pix {
  const p = new Pix(10, 7);
  p.map(1, 1, ['.ssssss.', 'sssnnsss', 'sssnnsss', 'ssssssss', '.SSSSSS.'], { s: '#f2c7a0', n: '#fde9da', S: '#d9a27a' });
  p.outline(C.outline);
  return p;
}

/** Fähnchen in Spielerfarbe (silberner Stiel 14 px – auf den dunklen Dächern gut zu sehen) 9 × 16 */
export function flagPix(color: string): Pix {
  const p = new Pix(9, 16);
  p.vline(1, 1, 14, '#d8dce8');
  p.map(2, 1, ['ffffff', 'fffff.', 'ffff..', 'fff...'], { f: color });
  p.hline(2, 1, 6, shade(color, 1.35));
  p.outline(C.outline);
  return p;
}

/** Schild in Nachtblau mit Goldrand (Text kommt von Phaser) */
function plate(p: Pix, x: number, y: number, w: number) {
  p.rect(x, y, w, 10, BRASS);
  p.rect(x + 1, y + 1, w - 2, 8, '#1b2350');
  p.hline(x + 1, y + 1, w - 2, '#2a3468');
}

/** Weiten-Markierung Schornstein mit Schild 30 × 38 (Schild bei y 13 … 22) */
export function chimneyPix(): Pix {
  const p = new Pix(30, 38);
  const x = 10;
  p.rect(x, 4, 10, 33, '#7a3a2e');
  for (let y = 6; y < 37; y += 3) {
    p.hline(x, y, 10, '#552620');
    for (let bx = x + ((y / 3) % 2 ? 2 : 5); bx < x + 10; bx += 5) p.vline(bx, y - 2, 2, '#552620');
  }
  p.vline(x, 4, 33, '#9a5446');
  p.vline(x + 9, 4, 33, '#5a2a22');
  p.rect(x - 1, 1, 12, 3, '#5d6384');
  p.hline(x - 1, 1, 12, '#8f98b2');
  p.rect(x + 2, 0, 6, 1, '#2a2f4a');
  plate(p, 1, 13, 28);
  p.outline(C.outline);
  return p;
}

/** Weiten-Markierung Dachantenne mit Schild 30 × 38 (Schild bei y 13 … 22) – oben flach, damit die Namen darüber frei bleiben */
export function antennaPix(): Pix {
  const p = new Pix(30, 38);
  const mx = 14;
  p.rect(mx, 3, 2, 34, '#a6aec4');
  p.vline(mx + 1, 3, 34, '#6f7790');
  // Yagi-Antenne: Träger mit Elementen, darunter ein kleiner zweiter
  p.hline(4, 4, 22, '#a6aec4');
  for (const ex of [4, 8, 12, 17, 21, 25]) p.vline(ex, 2, 5, ex === 4 ? '#c9cfdd' : '#a6aec4');
  p.hline(mx - 4, 9, 10, '#a6aec4');
  for (const ex of [mx - 4, mx - 1, mx + 3, mx + 5]) p.vline(ex, 8, 3, '#a6aec4');
  p.rect(mx - 3, 34, 8, 3, '#59627c');
  p.hline(mx - 3, 34, 8, '#8f98b2');
  plate(p, 1, 13, 28);
  p.outline(C.outline);
  return p;
}

/** Lüftungsrohr alle 5 m 7 × 12 */
export function ventPix(): Pix {
  const p = new Pix(7, 12);
  p.rect(2, 3, 3, 8, '#8a93a6');
  p.vline(2, 3, 8, '#c9cfdd');
  p.vline(4, 3, 8, '#59627c');
  p.rect(1, 1, 5, 2, '#a6aec4');
  p.hline(1, 1, 5, '#d8dce8');
  p.outline(C.outline);
  return p;
}

/** Schild „0 m“ am Messingpfosten der Abwurflinie 24 × 10 */
export function zeroPlatePix(): Pix {
  const p = new Pix(24, 10);
  plate(p, 0, 0, 24);
  return p;
}
