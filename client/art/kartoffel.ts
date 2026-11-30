import { Pix, rng, shade } from './pix';
import { paintSky } from './ground';
import { KF_RING } from '../../shared/kartoffel';

/**
 * Heiße Kartoffel: Kartoffelfeuer auf dem Acker bei Abendrot. Himmel von Violett nach Glutorange, die Sonne sinkt
 * halb hinter die Hügel, dahinter ein Dorf mit Kirchturm und erleuchteten Fenstern, rechts am Feldrand ein Traktor
 * mit Hänger. Der Acker ist frisch gepflügt (Furchen laufen zum Horizont zusammen), vorne Kartoffelkisten und Jutesäcke
 * mit Mistgabel, links eine Vogelscheuche mit Krähe. In der Mitte brennt das Kartoffelfeuer aus trockenem Kraut
 * (Animation `fireFrame`), drumherum Strohballen als Sitzplätze. TV und Handy zeichnen die Kartoffel mit `drawPotato`.
 */

const W = 480;
const H = 270;
const HORIZON = 98;

export const KFA = {
  out: '#1c0f1c',
  sky: ['#1f1638', '#33204c', '#55285a', '#843458', '#b9504c', '#e27c46', '#f8a850', '#ffcf78'],
  sun: '#ffe7a0',
  sunRim: '#ffbf62',
  sunHalo: '#f39652',
  cloud: '#f1928a',
  cloudDark: '#b75866',
  cloudLit: '#ffc48a',
  hillFar: '#6a3462',
  hillMid: '#4c2852',
  village: '#2e1a3c',
  window: '#ffd27a',
  trees: '#2a1734',
  soilDeep: '#3a2016',
  soilDark: '#4e2c1c',
  soil: '#6a3e26',
  soilLight: '#875230',
  ridge: '#a66838',
  ridgeHot: '#c98448',
  haze: '#7a4450',
  haulm: '#4a4a26',
  haulmDry: '#7a6a34',
  haulmDark: '#2e2c18',
  straw: '#e8c05a',
  strawLight: '#f8e094',
  strawDark: '#b48a34',
  strawDeep: '#86621e',
  twine: '#7a3c1c',
  wood: '#a8683a',
  woodLight: '#c88a52',
  woodDark: '#6e4024',
  sack: '#c8a46a',
  sackLight: '#e2c48a',
  sackDark: '#94744a',
  iron: '#6c6a74',
  ironLight: '#a8a6b2',
  // Kartoffel
  spud: '#c08a4e',
  spudDark: '#8e5e30',
  spudLight: '#dcae72',
  spudEye: '#6e4422',
  // Feuer
  ember: '#ffcf4a',
  flame: '#f08a2e',
  flameDark: '#d8432f',
  core: '#fff3c0',
  flameLine: '#5e1c10',
  ash: '#3a3236',
  ashLight: '#5e5458',
};

// ------------------------------------------------------------------ Hintergrund

export function paintAcker(p: Pix) {
  const r = rng(4411);
  paintSky(p, 0, 0, W, HORIZON, KFA.sky);
  // Erste Sterne oben im Violett
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(r() * W);
    const y = Math.floor(Math.pow(r(), 1.8) * 34);
    p.px(x, y, r() < 0.3 ? '#fff4cf' : '#b9a8e8');
  }
  // Wolkenstreifen, von unten angestrahlt
  for (const [cx, cy, w] of [[70, 40, 90], [190, 26, 120], [330, 48, 110], [430, 30, 70], [262, 62, 80]] as const) {
    for (let k = 0; k < 3; k++) {
      const y = cy + k * 2;
      const ww = w - k * 22 + Math.floor(r() * 10);
      const x0 = cx - ww / 2 + k * 9;
      p.hline(x0, y, ww, k === 2 ? KFA.cloudLit : k === 1 ? KFA.cloud : KFA.cloudDark);
    }
  }
  // Sonne halb hinter den Hügeln, mit gestuftem Hof
  const sx = 112;
  const sy = 92;
  for (let y = sy - 34; y < HORIZON; y++) {
    for (let x = sx - 34; x <= sx + 34; x++) {
      const d = Math.hypot(x - sx, y - sy);
      if (d < 18) p.px(x, y, d < 14 ? KFA.sun : KFA.sunRim);
      else if (d < 26 && (x + y) % 2 === 0) p.px(x, y, KFA.sunHalo);
      else if (d < 33 && (x + y) % 4 === 0) p.px(x, y, KFA.sunRim);
    }
  }
  // Ferne Hügel (zwei Lagen)
  for (let x = 0; x < W; x++) {
    const h1 = 84 + Math.round(5 * Math.sin(x / 47) + 3 * Math.sin(x / 19 + 1.3));
    p.vline(x, h1, HORIZON - h1, KFA.hillFar);
    const h2 = 90 + Math.round(3 * Math.sin(x / 31 + 2) + 2 * Math.sin(x / 13));
    p.vline(x, h2, HORIZON - h2, KFA.hillMid);
  }
  // Dorf mit Kirchturm auf dem Hügel rechts
  paintVillage(p, 300);
  // Pappelreihe und Hecke am Feldrand
  for (let x = 0; x < W; x += 3 + Math.floor(r() * 4)) {
    if (x > 380 && x < 476) continue; // Platz für den Traktor
    const h = 3 + Math.floor(r() * 4);
    p.rect(x, HORIZON - h, 3 + Math.floor(r() * 3), h, KFA.trees);
  }
  for (const x of [18, 30, 44, 214, 226, 262]) poplar(p, x, HORIZON, 18 + Math.floor(r() * 8), r);
  // Traktor mit Hänger als Silhouette am Feldrand rechts
  p.draw(tractor(), 384, HORIZON - 22);

  // Acker: Furchen laufen zum Fluchtpunkt über dem Horizont, Feuerschein in der Mitte
  paintField(p);

  // Kartoffelkraut-Büschel (welk) auf den Kämmen, eher hinten und am Rand
  const rr = rng(4412);
  for (let i = 0; i < 70; i++) {
    const y = HORIZON + 4 + Math.floor(Math.pow(rr(), 1.6) * 150);
    const x = Math.floor(rr() * W);
    if (insideRing(x, y, 30)) continue;
    const s = y < 140 ? 1 : 2;
    tuft(p, x, y, s, rr);
  }

  // Requisiten am Rand (nie unter den Sitzplätzen)
  p.draw(scarecrow(), 0, 100);
  p.draw(crates(), 2, 226);
  p.draw(sacks(), 404, 222);
}

/** Liegt (x, y) im Sitzkreis (mit Rand)? Dort bleibt der Acker frei von Deko */
function insideRing(x: number, y: number, pad: number) {
  const dx = (x - KF_RING.cx) / (KF_RING.rx + pad);
  const dy = (y - KF_RING.cy) / (KF_RING.ry + pad);
  return dx * dx + dy * dy < 1;
}

function paintField(p: Pix) {
  const vx = 240;
  const vy = 58;
  const r = rng(4413);
  for (let y = HORIZON; y < H; y++) {
    const depth = (y - HORIZON) / (H - HORIZON);
    for (let x = 0; x < W; x++) {
      const u = (x - vx) / (y - vy);
      const f = u * 14;
      const stripe = f - Math.floor(f);
      // Kamm (hell, links von der Abendsonne angestrahlt), Flanke, Furche (dunkel)
      let c = stripe < 0.18 ? KFA.ridge : stripe < 0.45 ? KFA.soilLight : stripe < 0.75 ? KFA.soil : KFA.soilDark;
      if (stripe > 0.9) c = KFA.soilDeep;
      // Ferne: Dunst
      if (depth < 0.12 && (x + y) % 2 === 0) c = KFA.haze;
      else if (depth < 0.06) c = KFA.haze;
      // Feuerschein in Stufen
      const fx = (x - KF_RING.cx) / 150;
      const fy = (y - (KF_RING.cy - 4)) / 66;
      const fd = fx * fx + fy * fy;
      if (fd < 1) {
        if (c === KFA.ridge || c === KFA.soilLight) c = fd < 0.35 ? '#e6a058' : fd < 0.65 ? KFA.ridgeHot : c;
        else if (c === KFA.soil) c = fd < 0.4 ? '#a2603a' : fd < 0.7 ? '#8a5030' : c;
        else if (c === KFA.soilDark) c = fd < 0.45 ? '#7a4428' : c;
      }
      p.px(x, y, c);
    }
  }
  // Erdklumpen und Steinchen
  for (let i = 0; i < 260; i++) {
    const y = HORIZON + 6 + Math.floor(r() * (H - HORIZON - 6));
    const x = Math.floor(r() * W);
    const s = y > 180 ? 2 : 1;
    p.rect(x, y, s, s, r() < 0.5 ? KFA.soilDeep : r() < 0.7 ? '#9a6a48' : '#8a8088');
  }
  // Ein paar vergessene Kartoffeln in den Furchen (vorne)
  for (let i = 0; i < 9; i++) {
    const y = 190 + Math.floor(r() * 74);
    const x = Math.floor(r() * W);
    if (insideRing(x, y, 14)) continue;
    p.ellipse(x, y, 2.5, 1.8, KFA.spudDark).px(x - 1, y - 1, KFA.spud);
  }
  // Ascheschatten unter dem Feuer
  p.ellipse(KF_RING.cx, KF_RING.cy + 2, 36, 9, '#3a2418');
  p.ellipse(KF_RING.cx, KF_RING.cy + 2, 28, 6.5, KFA.ash);
  for (let i = 0; i < 40; i++) p.px(KF_RING.cx - 28 + Math.floor(r() * 56), KF_RING.cy - 3 + Math.floor(r() * 10), r() < 0.5 ? KFA.ashLight : '#8a3a22');
}

function poplar(p: Pix, x: number, base: number, h: number, r: () => number) {
  for (let k = 0; k < h; k++) {
    const u = k / h;
    const half = Math.max(1, Math.round(3.2 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.05))));
    p.hline(x - half, base - k, half * 2 + 1, KFA.trees);
    if (r() < 0.25) p.px(x - half, base - k, '#4a2a40');
  }
}

function paintVillage(p: Pix, x0: number) {
  const c = KFA.village;
  // Häuser mit Satteldach
  const houses: [number, number, number][] = [[0, 10, 8], [12, 12, 9], [26, 9, 7], [52, 11, 8], [66, 10, 10], [80, 8, 7]];
  for (const [dx, w, h] of houses) {
    const x = x0 + dx;
    const y = 92 - h;
    p.rect(x, y, w, h + 6, c);
    for (let k = 0; k < Math.ceil(w / 2); k++) p.hline(x + k, y - Math.ceil(w / 2) + k, w - 2 * k, c);
    if (dx % 3 !== 1) p.px(x + 2, y + 2, KFA.window).px(x + w - 3, y + 3, KFA.window);
  }
  // Kirche: Schiff + Turm mit Spitzhelm
  const kx = x0 + 38;
  p.rect(kx - 4, 80, 16, 14, c);
  p.rect(kx + 8, 66, 7, 28, c);
  for (let k = 0; k < 12; k++) p.hline(kx + 8 + Math.floor(k / 4), 66 - 12 + k, 7 - 2 * Math.floor(k / 4), c);
  p.vline(kx + 11, 50, 4, c).hline(kx + 10, 51, 3, c);
  p.px(kx + 11, 72, KFA.window).px(kx + 11, 73, KFA.window);
  p.px(kx + 1, 86, KFA.window).px(kx + 5, 86, KFA.window);
}

function tractor(): Pix {
  const p = new Pix(92, 24);
  const c = '#3a1c2c';
  const rim = '#ff9a50';
  // Hänger mit Kartoffelsäcken
  p.rect(2, 9, 44, 7, c);
  p.ellipse(10, 8, 6, 4, c).ellipse(22, 7, 7, 5, c).ellipse(35, 8, 6, 4, c);
  p.rect(46, 13, 8, 2, c);
  p.disc(12, 18, 4, c).disc(34, 18, 4, c);
  // Traktor: Motorhaube, Kabine, großes Hinterrad
  p.rect(54, 10, 20, 7, c);
  p.rect(70, 1, 12, 13, c);
  p.rect(72, 3, 8, 5, '#6a3a3a');
  p.rect(56, 6, 2, 5, c);
  p.disc(78, 16, 7.5, c);
  p.disc(58, 19, 4, c);
  // Gegenlicht-Kante (Sonne links)
  for (const [x, y] of [[2, 9], [3, 9], [4, 9], [54, 10], [55, 10], [70, 1], [71, 1], [72, 1], [71, 9], [5, 6], [15, 3], [16, 2], [30, 5]]) p.px(x, y, rim);
  p.px(78, 16, '#5a2a3a').px(58, 19, '#5a2a3a');
  return p;
}

function tuft(p: Pix, x: number, y: number, s: number, r: () => number) {
  const n = 3 + Math.floor(r() * 3) * s;
  for (let i = 0; i < n; i++) {
    const dx = Math.round((r() - 0.5) * 4 * s);
    const h = 1 + Math.floor(r() * 3 * s);
    p.vline(x + dx, y - h, h, r() < 0.4 ? KFA.haulmDry : KFA.haulm);
  }
  p.hline(x - s, y, 2 * s + 1, KFA.haulmDark);
}

function scarecrow(): Pix {
  const p = new Pix(40, 52);
  // Pfahl und Querholz
  p.rect(19, 12, 3, 40, KFA.woodDark);
  p.rect(4, 20, 33, 3, KFA.woodDark);
  // Hemd (kariert, geflickt)
  p.rect(12, 18, 17, 16, '#7a3a4a');
  for (let y = 18; y < 34; y += 3) p.hline(12, y, 17, '#5a2a3a');
  for (let x = 13; x < 29; x += 4) p.vline(x, 18, 16, '#9a4a58');
  p.rect(15, 26, 5, 4, '#4a6a8a');
  // Ärmel und Strohhände
  p.rect(5, 19, 8, 5, '#7a3a4a').rect(28, 19, 8, 5, '#7a3a4a');
  for (const x of [2, 3, 4]) p.px(x, 21 + (x % 2), KFA.straw).px(x, 23, KFA.strawDark);
  for (const x of [36, 37, 38]) p.px(x, 21 + (x % 2), KFA.straw).px(x, 23, KFA.strawDark);
  // Kopf (Sack) mit Hut
  p.disc(20, 12, 5.5, KFA.sack);
  p.px(18, 11, KFA.out).px(22, 11, KFA.out).hline(18, 14, 5, KFA.sackDark);
  p.rect(13, 6, 15, 2, '#5a3a24');
  p.rect(16, 1, 9, 5, '#5a3a24');
  p.hline(16, 4, 9, '#a83a2a');
  // Stroh aus dem Hemd
  for (const x of [13, 16, 21, 25, 28]) p.vline(x, 34, 2 + (x % 3), KFA.straw);
  p.outline(KFA.out);
  // Krähe auf dem Arm
  const k = new Pix(40, 52);
  k.ellipse(32, 16, 3.5, 2.5, '#1a1420').rect(34, 13, 3, 3, '#1a1420').px(37, 14, '#e0a040').px(35, 14, '#ffffff');
  k.px(29, 17, '#1a1420').px(28, 18, '#1a1420');
  p.draw(k, 0, 0);
  return p;
}

function crates(): Pix {
  const p = new Pix(70, 44);
  const box = (x: number, y: number, w: number, h: number) => {
    p.rect(x, y, w, h, KFA.wood);
    for (let k = y + 3; k < y + h; k += 5) p.hline(x, k, w, KFA.woodDark);
    p.vline(x, y, h, KFA.woodLight).vline(x + w - 1, y, h, KFA.woodDark);
    p.hline(x, y, w, KFA.woodLight);
  };
  // Kartoffeln oben aus der hinteren Kiste
  const r = rng(77);
  box(4, 18, 30, 24);
  box(30, 26, 32, 18);
  for (let i = 0; i < 12; i++) {
    const x = 8 + Math.floor(r() * 22);
    const y = 15 + Math.floor(r() * 5);
    p.ellipse(x, y, 3, 2.2, i % 3 ? KFA.spud : KFA.spudLight).px(x - 1, y - 1, KFA.spudLight);
  }
  for (let i = 0; i < 12; i++) {
    const x = 34 + Math.floor(r() * 24);
    const y = 23 + Math.floor(r() * 4);
    p.ellipse(x, y, 3, 2.2, i % 2 ? KFA.spud : KFA.spudDark).px(x, y - 1, KFA.spudLight);
  }
  p.outline(KFA.out);
  return p;
}

function sacks(): Pix {
  const p = new Pix(76, 48);
  const sack = (x: number, y: number, w: number, h: number) => {
    p.ellipse(x + w / 2, y + h * 0.6, w / 2, h * 0.45, KFA.sack);
    p.rect(x + w / 2 - w * 0.22, y, w * 0.44, h * 0.3, KFA.sack);
    p.hline(x + w / 2 - w * 0.25, y + 4, w * 0.5, KFA.twine);
    p.ellipse(x + w / 2 + w * 0.15, y + h * 0.7, w * 0.25, h * 0.2, KFA.sackDark);
    p.px(x + w / 2 - 4, y + h * 0.5, KFA.sackLight).px(x + w / 2 - 3, y + h * 0.45, KFA.sackLight);
    // Jute-Muster
    for (let k = 0; k < w; k += 3) p.px(x + k, y + h * 0.62 + (k % 2), KFA.sackDark);
  };
  // Mistgabel im Boden (hinter den Säcken)
  p.rect(58, 2, 2, 34, KFA.woodLight);
  p.hline(53, 34, 12, KFA.iron);
  for (const x of [53, 57, 61, 64]) p.vline(x, 34, 9, KFA.ironLight);
  sack(4, 14, 26, 32);
  sack(26, 20, 24, 26);
  // Herausgekullerte Kartoffeln
  p.ellipse(54, 44, 3, 2.2, KFA.spud).ellipse(62, 45, 2.6, 2, KFA.spudDark).ellipse(47, 45, 2.4, 1.8, KFA.spud);
  p.outline(KFA.out);
  return p;
}

// ------------------------------------------------------------------ Kartoffelfeuer (Animation)

export const FIRE_W = 64;
export const FIRE_H = 46;

/** Kartoffelfeuer, ein Flacker-Bild: Haufen aus trockenem Kraut, Glut mit Kartoffeln drin, breite niedrige Flammen */
export function fireFrame(frame: number): Pix {
  const p = new Pix(FIRE_W, FIRE_H);
  const cx = FIRE_W / 2;
  const base = FIRE_H - 6;
  const r = rng(900 + frame * 17);
  // Glutbett
  p.ellipse(cx, base + 1, 27, 5, '#6a2a18');
  p.ellipse(cx, base, 23, 3.8, '#b8401e');
  for (let i = 0; i < 30; i++) p.px(cx - 22 + Math.floor(r() * 44), base - 2 + Math.floor(r() * 5), r() < 0.5 ? KFA.ember : '#ff8a3a');
  // Kartoffeln in der Glut
  for (const [x, y] of [[cx - 15, base + 1], [cx + 13, base + 2], [cx - 4, base + 3], [cx + 21, base]] as const) {
    p.ellipse(x, y, 3, 2, '#4a2a1a');
    p.px(x - 1, y - 1, '#e06a2a').px(x + 1, y - 1, '#a84a22');
  }
  // Flammen: breite Zungen
  const fl = new Pix(FIRE_W, FIRE_H);
  const tongues = [-16, -9, -3, 3, 9, 16].map((dx, i) => ({
    x: cx + dx + (r() - 0.5) * 2,
    h: (i === 2 || i === 3 ? 25 : i === 1 || i === 4 ? 18 : 11) + r() * 7,
    w: i === 2 || i === 3 ? 4.6 : 3.6,
    lean: (r() - 0.5) * 4,
  }));
  const layer = (shrink: number, c: string) => {
    for (const t of tongues) {
      const hh = t.h * shrink;
      for (let k = 0; k < hh; k++) {
        const u = k / hh;
        const half = t.w * shrink * Math.sqrt(1 - u) * (u < 0.15 ? 0.85 + u : 1);
        fl.hline(t.x + t.lean * u - half, base - 3 - k, half * 2 + 1, c);
      }
    }
    fl.ellipse(cx, base - 3, 19 * shrink, 4 * shrink, c);
  };
  layer(1, KFA.flameDark);
  layer(0.76, KFA.flame);
  layer(0.5, KFA.ember);
  fl.ellipse(cx, base - 4, 6, 2.2, KFA.core);
  fl.outline(KFA.flameLine);
  for (let i = 0; i < 4; i++) fl.px(cx - 10 + Math.floor(r() * 21), 2 + Math.floor(r() * 7), i ? KFA.ember : KFA.core);
  p.draw(fl, 0, 0);
  // Kraut-Haufen davor: krumme, dunkle Stängel, teils glühend
  const hp = new Pix(FIRE_W, FIRE_H);
  const rs = rng(4431);
  for (let i = 0; i < 26; i++) {
    const x0 = cx - 22 + rs() * 44;
    const len = 6 + rs() * 9;
    const a = -Math.PI / 2 + (rs() - 0.5) * 2.2;
    for (let k = 0; k < len; k++) {
      const x = x0 + Math.cos(a) * k;
      const y = base + 2 + Math.sin(a) * k * 0.45;
      hp.px(x, y, k > len - 2 && (i + frame) % 3 === 0 ? KFA.ember : i % 3 ? KFA.haulmDark : '#5a4022');
    }
  }
  hp.outline(KFA.out);
  p.draw(hp, 0, 0);
  return p;
}

// ------------------------------------------------------------------ Sitz, Herzen, Kartoffel

/** Strohballen (24 × 13) mit Decke in Spielerfarbe */
export function balePix(color: string): Pix {
  const p = new Pix(24, 13);
  p.rect(1, 3, 22, 9, KFA.straw);
  p.hline(1, 3, 22, KFA.strawLight);
  for (let x = 2; x < 23; x += 2) p.vline(x, 5, 6, KFA.strawDark);
  for (let x = 3; x < 23; x += 4) p.px(x, 4, KFA.strawLight);
  p.vline(6, 3, 9, KFA.twine).vline(17, 3, 9, KFA.twine);
  p.hline(1, 11, 22, KFA.strawDeep);
  // Decke über dem Ballen
  p.rect(4, 2, 16, 3, color);
  p.rect(4, 5, 3, 4, color).rect(17, 5, 3, 4, color);
  p.hline(4, 2, 16, shade(color, 1.35));
  p.px(5, 8, shade(color, 0.7)).px(18, 8, shade(color, 0.7));
  p.outline(KFA.out);
  return p;
}

/** Herz (7 × 6) für die Leben über den Köpfen */
export function kfHeartPix(full: boolean): Pix {
  const p = new Pix(7, 6);
  p.map(0, 0, ['.cc.cc.', 'ccccccc', 'ccccccc', '.ccccc.', '..ccc..', '...c...'], { c: full ? '#ff4f6a' : '#4a3a4a' });
  if (full) p.px(1, 1, '#ffd0d8');
  return p;
}

/** Farben der Kartoffel je Hitzestufe: [Grundton, Schatten, Glanz, Augen] */
export const SPUD_HEAT: [string, string, string, string][] = [
  ['#c08a4e', '#8e5e30', '#dcae72', '#6e4422'],
  ['#d08646', '#9c5428', '#eeb070', '#7a3a1c'],
  ['#e2643a', '#a63a22', '#f8a466', '#7a2416'],
  ['#ffae3e', '#e0582a', '#fff2b4', '#c8401c'],
];

/**
 * Kartoffel mit Lunte zeichnen (Canvas, Pixel-Look). (`x`, `y`) = Mitte, `s` = Pixelgröße (1 = 14 × 11 Pixel).
 * `heat` 0–3 färbt sie von braun bis glühend (mit hellen Rissen), `t` (ms) lässt den Funken der Lunte tanzen.
 */
export function drawPotato(g: CanvasRenderingContext2D, x: number, y: number, s: number, heat: number, t: number, wick = true) {
  const [base, dark, light, eye] = SPUD_HEAT[Math.max(0, Math.min(3, heat))];
  const rows = [
    '....ooooo.....',
    '..ooLLoooooo..',
    '.oLLooooooooD.',
    'oLooeoooooooDD',
    'ooooooooeooDD.',
    'ooeoooooooDDD.',
    '.oooooooDDDD..',
    '..ooDDDDDDD...',
    '....DDDDD.....',
  ];
  const ox = Math.round(x - 7 * s);
  const oy = Math.round(y - 4.5 * s);
  const px = (cx: number, cy: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(ox + cx * s, oy + cy * s, s, s);
  };
  // Kontur
  g.fillStyle = '#1c0f1c';
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const n = rows[j + dy]?.[i + dx];
      if (!n || n === '.') g.fillRect(ox + (i + dx) * s, oy + (j + dy) * s, s, s);
    }
  }));
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    px(i, j, ch === 'L' ? light : ch === 'D' ? dark : ch === 'e' ? eye : base);
  }));
  // Glühende Risse
  if (heat >= 2) {
    const crack = heat >= 3 ? '#fff8e0' : '#ffcf6a';
    for (const [i, j] of [[5, 3], [6, 4], [7, 4], [8, 5], [4, 6], [5, 6], [10, 3], [11, 4]]) if (heat >= 3 || (i + j) % 2) px(i, j, crack);
  }
  if (!wick) return;
  // Lunte: kurzer Docht oben rechts, Funke flackert
  px(9, -1, '#3a2a22');
  px(10, -2, '#3a2a22');
  px(10, -3, '#5a4030');
  const f = Math.floor(t / 90) % 3;
  const spark = f === 0 ? '#fff3c0' : f === 1 ? '#ffcf4a' : '#f08a2e';
  px(11, -4, spark);
  if (f !== 1) px(10 + (f === 0 ? 2 : 0), -5, '#ffcf4a');
  if (f === 2) px(12, -3, '#fff3c0');
}

/** Kartoffel als Textur (für den TV): 18 × 16 Pixel, Mitte bei (9, 10) */
export function potatoPix(heat: number, frame: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 18;
  c.height = 16;
  drawPotato(c.getContext('2d')!, 9, 10, 1, heat, frame * 90);
  return c;
}

/** Kartoffelbrei-Klecks (Boden nach dem BUMM), 9 × 5 */
export function mashPix(seed: number): Pix {
  const p = new Pix(10, 6);
  const r = rng(seed);
  p.ellipse(5, 3, 4 + r(), 2, '#fff2c8');
  p.px(2 + Math.floor(r() * 6), 1, '#ffffff').px(3 + Math.floor(r() * 4), 4, '#e8cc88');
  p.px(Math.floor(r() * 9), 3, '#8e5e30');
  return p;
}

/** Ruß im Gesicht des Verbrannten (16 × 10, liegt über dem Kopf des Avatars) */
export function sootPix(): Pix {
  const p = new Pix(16, 10);
  const r = rng(55);
  for (let i = 0; i < 36; i++) p.px(3 + Math.floor(r() * 10), 1 + Math.floor(r() * 8), r() < 0.6 ? 'rgba(20,14,16,0.85)' : 'rgba(60,50,52,0.8)');
  // Zerzauste Haare: Rauchkringel oben
  p.px(5, 0, 'rgba(80,80,80,0.7)').px(9, 0, 'rgba(80,80,80,0.7)').px(12, 1, 'rgba(80,80,80,0.6)');
  return p;
}
