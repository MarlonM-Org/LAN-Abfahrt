import { C } from './palette';
import { Pix, rng, shade } from './pix';

/**
 * Pixel-Art für den Sumo-Steg: dunkler Holzsteg über einem Koi-Teich im japanischen Garten bei Abend
 * (Planken 16 × 16, darunter 4 px Seitenkante + Schatten). Drumherum Seerosen, Treibholz, Kois, Trittsteine,
 * eine rote Bogenbrücke, Steinlaternen, Bambus, Kirsche und Ahorn, ein Torbogen im Wasser und Papierlaternen
 * an zwei Leinen unter dem HUD. Die Deko steht nur dort, wo auch der größte Steg (12 Spieler) nie hinreicht.
 */

/** Farbwelt: dunkles Teichgrün, Lackrot, warmes Laternenlicht */
export const TEICH = {
  /** Wasser von dunkel (Rand) nach hell (Mitte) */
  water: ['#0c201a', '#10271f', '#142e25', '#18362b', '#1c3e31', '#204637'],
  lack: '#c23b2f',
  lackDark: '#8a271f',
  lackLight: '#e2634c',
  warm: '#ffcf7a',
  warmLight: '#fff1c4',
  moss: '#3a5831',
  mossDark: '#2a4126',
  mossLight: '#56793f',
  stone: '#77756c',
  stoneDark: '#55534d',
  stoneLight: '#9b988c',
  /** dunkle Holz-Kontur wie überall */
  outline: C.outline,
  /** Kontur unter Wasser (Kois) */
  deep: '#0a1913',
};

type Leine = [number, number, number, number, number];
/** Zwei Laternen-Leinen knapp unter dem HUD: Start (x, y), Ende (x, y), Durchhang */
export const TEICH_LEINEN: Leine[] = [
  [40, 31, 220, 30, 9],
  [220, 30, 394, 33, 9],
];
/** Punkt auf einer Leine (t 0…1), Durchhang als Parabel */
export function leinePunkt(l: Leine, t: number): [number, number] {
  const [x0, y0, x1, y1, sag] = l;
  return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + sag * 4 * t * (1 - t)];
}
/** Papierlaternen: Aufhängepunkt an der Leine + Art (0 rot, 1 hell) */
export const TEICH_LATERNEN: { x: number; y: number; k: number }[] = TEICH_LEINEN.flatMap((l, j) =>
  [0.2, 0.4, 0.6, 0.8].map((t, i) => {
    const [x, y] = leinePunkt(l, t);
    return { x: Math.round(x), y: Math.round(y), k: (i + j) % 2 };
  }),
);
/** Steinlaternen (Fußpunkt) – auf der Insel an der Brücke, unten links und unten rechts am Ufer */
export const TEICH_TORO: [number, number][] = [[365, 59], [42, 263], [388, 266]];
/** Trittsteine vom Ufer unten links Richtung Steg */
export const TEICH_TRITTSTEINE: [number, number, number][] = [[80, 257, 6], [95, 249, 5], [109, 257, 6], [122, 249, 5]];
/** Ufer und Inseln als Ellipsen (cx, cy, rx, ry) – dort schwimmen keine Seerosen */
export const TEICH_UFER: [number, number, number, number][][] = [
  [[-2, 44, 52, 30], [-8, 86, 36, 22]], // oben links (Kirsche)
  [[18, 273, 64, 24], [-6, 236, 22, 44]], // unten links (Bambus, Steinlaterne)
  [[452, 276, 96, 24], [490, 236, 24, 48]], // unten rechts (Ahorn, Steinlaterne)
  [[372, 57, 17, 7]], // Insel an der Brücke
  [[496, 46, 30, 18]], // rechtes Brückenende
  [[496, 128, 26, 22]], // Bambus rechts
];

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Koi-Teich von oben: dunkles Grün (Mitte heller), Kräusel, Spiegelungen von Laternen und Brücke, Ufer mit Moos und Steinen */
export function paintSumoTeich(p: Pix, w: number, h: number) {
  const r = rng(5151);
  const tones = TEICH.water.map(hex);
  const img = p.g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / (w * 0.55);
      const dy = (y - h * 0.56) / (h * 0.62);
      const d = Math.sqrt(dx * dx + dy * dy);
      const n = Math.sin(x * 0.029 + Math.sin(y * 0.047) * 2.1) * Math.cos(y * 0.041 + x * 0.013);
      const v = tones.length - 0.6 - d * 3.4 + n * 0.45;
      const t = BAYER[(y & 3) * 4 + (x & 3)] / 16;
      const c = tones[Math.max(0, Math.min(tones.length - 1, Math.floor(v + t - 0.5)))];
      const o = (y * w + x) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
  }
  p.g.putImageData(img, 0, 0);

  // Dunkle Tiefen und Schatten unter Bäumen und Brücke
  for (let i = 0; i < 26; i++) p.ellipse(r() * w, 40 + r() * (h - 40), 12 + r() * 26, 4 + r() * 7, 'rgba(4,14,10,0.2)');
  p.ellipse(44, 66, 52, 22, 'rgba(3,10,8,0.3)');
  p.ellipse(440, 238, 54, 24, 'rgba(3,10,8,0.3)');
  p.ellipse(430, 64, 56, 7, 'rgba(3,10,8,0.35)');

  // Kräusel auf dem Wasser
  for (let i = 0; i < (w * h) / 110; i++) {
    const x = Math.floor(r() * w);
    const y = Math.floor(r() * h);
    const len = 2 + Math.floor(r() * 5);
    p.hline(x, y, len, r() < 0.7 ? 'rgba(120,190,150,0.13)' : 'rgba(150,210,175,0.24)');
    if (r() < 0.1) p.hline(x + 1, y - 1, Math.max(1, len - 2), 'rgba(190,235,205,0.28)');
  }

  // Spiegelung der Brücke (Lackrot, gewellt)
  for (let x = 378; x < w; x += 1) {
    const top = 24 - 14 * Math.sin((Math.PI * (x - 374)) / 111);
    const ry = 60 + (60 - (32 + top)) * 0.55;
    if ((x >> 1) % 3 !== 0) p.px(x + (Math.floor(x / 5) % 2), ry, 'rgba(194,59,47,0.4)');
    if ((x >> 1) % 4 === 1) p.px(x, ry + 3, 'rgba(194,59,47,0.25)');
  }
  // Spiegelungen der Laternen: warme, gewellte Striche
  const reflect = (x: number, y0: number, n: number, a: number) => {
    for (let i = 0; i < n; i++) {
      const len = Math.max(1, 4 - Math.floor(i / 3));
      const jx = Math.round(Math.sin(i * 1.7 + x) * 1.5);
      p.hline(x - Math.floor(len / 2) + jx, y0 + i * 2, len, `rgba(255,190,100,${(a * (1 - i / n)).toFixed(3)})`);
    }
  };
  for (const l of TEICH_LATERNEN) reflect(l.x, l.y + 20, 8, 0.5);
  for (const [x, y] of TEICH_TORO) reflect(x, y + 3, 6, 0.45);

  // Ufer, Insel
  for (const ells of TEICH_UFER) bank(p, r, ells);
  // Schilf (rechts am Steg-Ende, unten links am Ufer, am Torbogen)
  reeds(p, r, 468, 160, 12);
  reeds(p, r, 62, 246, 8);
  reeds(p, r, 2, 112, 6);
  // Trittsteine
  for (const [x, y, s] of TEICH_TRITTSTEINE) {
    p.ellipse(x, y + 0.5, s + 2.5, s * 0.6 + 1.8, 'rgba(150,210,175,0.22)');
    p.ellipse(x, y, s + 1, s * 0.6 + 1, TEICH.outline);
    p.ellipse(x, y, s, s * 0.6, TEICH.stone);
    p.ellipse(x - 1, y - 1, s - 2, s * 0.6 - 1, TEICH.stoneLight);
    p.px(x + 1, y + 1, TEICH.mossLight).px(x + 2, y + 1, TEICH.moss);
  }
}

/** Ufer aus Ellipsen: nasser Rand, Moos mit Gras, Steine an der Wasserkante, ab und zu eine Iris */
function bank(p: Pix, r: () => number, ells: [number, number, number, number][]) {
  const inside = (x: number, y: number) => ells.some(([cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1);
  let x0 = p.w;
  let y0 = p.h;
  let x1 = 0;
  let y1 = 0;
  for (const [cx, cy, rx, ry] of ells) {
    x0 = Math.min(x0, cx - rx - 3);
    x1 = Math.max(x1, cx + rx + 3);
    y0 = Math.min(y0, cy - ry - 3);
    y1 = Math.max(y1, cy + ry + 3);
  }
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(p.w - 1, Math.ceil(x1));
  y1 = Math.min(p.h - 1, Math.ceil(y1));
  const edge: [number, number][] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (inside(x, y)) {
        const k = (x * 7 + y * 13 + Math.floor(r() * 3)) % 9;
        p.px(x, y, k === 0 ? TEICH.mossDark : k === 4 ? TEICH.mossLight : TEICH.moss);
        if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) edge.push([x, y]);
      } else if (inside(x - 2, y) || inside(x + 2, y) || inside(x, y - 2) || inside(x, y + 2)) {
        p.px(x, y, 'rgba(2,8,6,0.45)');
      }
    }
  }
  // Grasbüschel und Iris
  for (let i = 0; i < edge.length / 3; i++) {
    const gx = x0 + Math.floor(r() * (x1 - x0));
    const gy = y0 + Math.floor(r() * (y1 - y0));
    if (!inside(gx, gy) || !inside(gx, gy + 2)) continue;
    p.px(gx, gy, TEICH.mossLight).px(gx, gy - 1, '#6e9450');
    if (r() < 0.08) p.px(gx, gy - 2, '#7b5cc4').px(gx + 1, gy - 2, '#9a7ee0').px(gx, gy - 3, '#f2c94c');
  }
  // Steine an der Wasserkante
  const stones: [number, number][] = [];
  for (const [ex, ey] of edge) {
    if (r() > 0.16 || stones.some(([sx, sy]) => Math.abs(sx - ex) + Math.abs(sy - ey) < 7)) continue;
    stones.push([ex, ey]);
    const rx = 2.5 + r() * 1.8;
    const ry = 1.8 + r() * 1.2;
    p.ellipse(ex, ey, rx + 1, ry + 1, TEICH.outline);
    p.ellipse(ex, ey, rx, ry, r() < 0.5 ? TEICH.stone : TEICH.stoneDark);
    p.px(ex - 1, ey - 1, TEICH.stoneLight);
    if (r() < 0.35) p.px(ex + 1, ey - 1, TEICH.mossLight);
  }
}

/** Schilfbüschel mit Rohrkolben (Fußpunkt, Breite) */
function reeds(p: Pix, r: () => number, x: number, y: number, w: number) {
  for (let i = 0; i < w; i += 2) {
    const hgt = 5 + Math.floor(r() * 7);
    const bx = x + i + Math.floor(r() * 2);
    p.vline(bx - 1, y - hgt, hgt, TEICH.outline);
    p.vline(bx, y - hgt, hgt, i % 4 ? TEICH.mossLight : '#6e9450');
    if (r() < 0.35) p.rect(bx, y - hgt - 2, 1, 3, '#5a3a22');
  }
  p.hline(x - 1, y, w + 2, 'rgba(150,210,175,0.3)');
}

/** Eine Planke (dunkles Holz im Laternenlicht); v = Variante (Holzton/Astlöcher), cracked = Risse */
export function sumoPlank(v: number, cracked = false): Pix {
  const p = new Pix(16, 22);
  const r = rng(77 + v * 13);
  const tones = ['#71472b', '#7b4d2e', '#845434', '#6c442a'];
  const seam = '#3a2314';
  // Seitenkante (Balken) + Schatten im Teich
  p.rect(0, 16, 16, 4, '#2e1b10');
  p.hline(0, 16, 16, '#4a2c19');
  p.px(3, 18, '#3c2415').px(11, 18, '#3c2415');
  p.rect(0, 20, 16, 2, 'rgba(2,10,7,0.5)');
  // vier Bretter quer
  for (let b = 0; b < 4; b++) {
    const base = tones[(v + b) % tones.length];
    p.rect(0, b * 4, 16, 4, base);
    p.hline(0, b * 4, 16, shade(base, 1.16));
    p.hline(0, b * 4 + 3, 16, seam);
    const joint = 3 + Math.floor(r() * 10);
    if ((b + v) % 2 === 0) p.vline(joint, b * 4, 3, seam);
    p.speckle(0, b * 4 + 1, 16, 2, shade(base, 0.86), 2, r);
    p.speckle(0, b * 4 + 1, 16, 2, '#9a6a40', 2, r);
  }
  // Nägel
  p.px(1, 1, '#2a1a10').px(14, 1, '#2a1a10').px(1, 13, '#2a1a10').px(14, 13, '#2a1a10');
  if (v % 3 === 0) p.px(6 + Math.floor(r() * 4), 6, '#3a2314').px(7 + Math.floor(r() * 3), 5, '#5a3a22');
  if (cracked) {
    const cr = '#140b06';
    const pts: [number, number][] = [[2, 3], [4, 4], [5, 6], [8, 7], [9, 9], [12, 10], [13, 12]];
    for (const [x, y] of pts) p.px(x, y, cr);
    p.px(8, 6, cr).px(7, 5, cr).px(9, 10, cr).px(10, 12, cr);
    p.px(5, 7, '#d29a62').px(12, 11, '#d29a62').px(9, 8, '#d29a62');
  }
  return p;
}

/** Pfahl unter dem Steg (sichtbar, wenn die Planke darüber weg ist): nasses Holz mit Algen */
export function sumoPfahl(): Pix {
  const p = new Pix(8, 12);
  p.rect(1, 0, 6, 9, '#4a2f1d');
  p.vline(2, 0, 9, '#6a4429');
  p.hline(1, 0, 6, '#7a5232');
  p.rect(1, 6, 6, 3, '#35502e');
  p.px(2, 5, '#35502e').px(5, 4, '#35502e');
  p.outline(TEICH.outline);
  p.rect(0, 9, 8, 3, 'rgba(170,220,190,0.45)');
  p.hline(1, 11, 6, 'rgba(120,190,150,0.5)');
  return p;
}

/** Pfosten des Seilgeländers am Stegrand (Kappe + Seilwicklung) – Fußpunkt unten mittig */
export function sumoPfosten(): Pix {
  const p = new Pix(7, 14);
  p.rect(1, 1, 5, 12, '#4b2e1b');
  p.vline(2, 2, 11, '#6c452a');
  p.vline(5, 2, 11, '#3a2314');
  p.rect(1, 1, 5, 2, '#80573a');
  p.hline(1, 4, 5, '#d2b77e').hline(1, 5, 5, '#9c8150');
  p.outline(TEICH.outline);
  return p;
}

/** Wer ins Wasser fällt: Kringel in Spielerfarbe um den Kopf, daneben ein Seerosenblatt mit Blüte */
export function sumoSchwimmer(color: string): Pix {
  const p = new Pix(26, 11);
  p.ellipse(13, 5.5, 10.5, 4.2, color);
  p.g.globalCompositeOperation = 'destination-out';
  p.ellipse(13, 5.5, 7.6, 2.4, '#000');
  p.g.globalCompositeOperation = 'source-over';
  p.overlayOn(() => {
    p.hline(5, 2, 16, shade(color, 1.35));
    p.rect(3, 7, 20, 3, shade(color, 0.75));
  });
  // Loch (Kopf sitzt darin)
  p.g.clearRect(6, 1, 14, 4);
  // Seerosenblatt vorne rechts + Blüte links
  p.ellipse(21, 8, 4.2, 2.4, '#3e7536');
  p.px(20, 7, '#56924a').px(21, 7, '#56924a').px(23, 9, '#2f5c2b');
  p.g.clearRect(22, 6, 1, 2);
  p.px(4, 8, '#f6b8cf').px(5, 7, '#fbd9e6').px(5, 8, '#ffd25e').px(6, 8, '#f6b8cf');
  p.outline(TEICH.outline);
  // Wasserring drumherum
  p.g.globalCompositeOperation = 'destination-over';
  p.hline(1, 10, 24, 'rgba(190,232,205,0.7)');
  p.g.globalCompositeOperation = 'source-over';
  return p;
}

/** Seerosenblatt von oben (v = Variante: Größe, Kerbe, Blüte rosa/weiß) */
export function sumoSeerose(v: number): Pix {
  const r = rng(300 + v * 17);
  const rx = 4.5 + (v % 3) * 1.3;
  const ry = rx * 0.62;
  const w = Math.ceil(rx * 2) + 5;
  const h = Math.ceil(ry * 2) + 6;
  const p = new Pix(w, h);
  const cx = w / 2;
  const cy = h / 2 + 1;
  p.ellipse(cx, cy, rx, ry, '#3a6f33');
  p.overlayOn(() => {
    p.ellipse(cx - 0.8, cy - 0.6, rx - 1.4, ry - 1.1, '#4a873e');
    p.hline(cx - rx + 2, cy - ry + 1, rx, '#63a04f');
  });
  // Adern
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r();
    p.px(cx + Math.cos(a) * rx * 0.55, cy + Math.sin(a) * ry * 0.55, '#2e5a2a');
  }
  // Kerbe bis zur Mitte
  const a0 = r() * Math.PI * 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      let da = Math.abs(Math.atan2(dy, dx) - a0);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (da < 0.3 && dx * dx + dy * dy > 0.04) p.g.clearRect(x, y, 1, 1);
    }
  }
  if (v % 2 === 0) {
    const fx = cx + (r() - 0.5) * rx * 0.6;
    const fy = cy - 1;
    const petal = v % 4 === 0 ? '#f4a9c4' : '#f4efe6';
    const tip = v % 4 === 0 ? '#fcd6e4' : '#ffffff';
    p.disc(fx, fy, 2.2, petal);
    p.px(fx - 2, fy - 1, tip).px(fx + 1, fy - 2, tip).px(fx + 1, fy + 1, petal);
    p.px(fx, fy, '#ffd25e').px(fx - 1, fy, '#f0b43a');
  }
  p.outline('#0e2018');
  return p;
}

/** Treibholz: grauer, nasser Ast mit Stummel (v = Variante) */
export function sumoTreibholz(v: number): Pix {
  const p = new Pix(24, 9);
  const r = rng(90 + v);
  for (let x = 2; x < 21; x++) {
    const y = 3 + Math.round(Math.sin(x * 0.3 + v) * 0.7);
    p.rect(x, y, 1, 3, '#5d4b3d');
    p.px(x, y, '#7e6a58');
  }
  const sx = 7 + v * 4;
  p.rect(sx, 1, 1, 3, '#5d4b3d').px(sx + 1, 1, '#7e6a58');
  p.speckle(3, 4, 17, 2, '#463629', 6, r);
  p.px(20, 4, '#9a8670').px(21, 4, '#7e6a58');
  p.outline(TEICH.outline);
  p.g.globalCompositeOperation = 'destination-over';
  p.hline(1, 8, 22, 'rgba(160,215,180,0.35)');
  p.hline(0, 7, 24, 'rgba(160,215,180,0.18)');
  p.g.globalCompositeOperation = 'source-over';
  return p;
}

/** Koi von oben (Kopf rechts), v = Zeichnung (Kohaku, Orange, Gold, Showa, Sanke), frame = Schwanzschlag */
export function sumoKoi(v: number, frame: number): Pix {
  const p = new Pix(16, 8);
  p.g.translate(1, 0);
  const pats = [
    { body: '#f3ede2', spine: '#ffffff', spot: '#d9452b', spot2: '#d9452b', fin: '#f6e7dc' },
    { body: '#ee862c', spine: '#ffb259', spot: '#f39c46', spot2: '#d86a1c', fin: '#f7b36b' },
    { body: '#efc142', spine: '#ffe08a', spot: '#f5d061', spot2: '#d9a52a', fin: '#f7dc8a' },
    { body: '#2b2622', spine: '#4a423c', spot: '#e5672c', spot2: '#efe8dc', fin: '#5c534c' },
    { body: '#f3ede2', spine: '#ffffff', spot: '#d9452b', spot2: '#2b2622', fin: '#f6e7dc' },
  ];
  const c = pats[v % pats.length];
  // Körper (3 Reihen), Kopf rund
  p.hline(4, 2 + 1, 9, c.body).hline(3, 3 + 1, 11, c.body).hline(4, 4 + 1, 9, c.body);
  p.hline(5, 4, 7, c.spine);
  // Flossen
  p.px(9, 2, c.fin).px(9, 6, c.fin).px(6, 2, c.fin).px(6, 6, c.fin);
  // Schwanz
  const tail: [number, number][] = frame
    ? [[2, 3], [2, 4], [1, 2], [1, 3], [0, 1], [0, 2], [1, 5]]
    : [[2, 4], [1, 3], [1, 4], [1, 5], [0, 2], [0, 3], [0, 5], [0, 6]];
  for (const [x, y] of tail) p.px(x, y, c.fin);
  // Zeichnung
  p.px(6, 3, c.spot).px(7, 3, c.spot).px(7, 4, c.spot).px(11, 3, c.spot).px(12, 4, c.spot).px(11, 5, c.spot);
  p.px(9, 5, c.spot2).px(4, 4, c.spot2);
  p.g.setTransform(1, 0, 0, 1, 0, 0);
  p.outline(TEICH.deep);
  return p;
}

/** Torbogen (rot lackiert, schwarzer Deckbalken), steht im Wasser – Füße unten */
export function sumoTorii(): Pix {
  const p = new Pix(36, 44);
  // Säulen
  for (const x of [5, 27]) {
    p.rect(x, 6, 4, 34, TEICH.lack);
    p.vline(x, 6, 34, TEICH.lackLight);
    p.vline(x + 3, 6, 34, TEICH.lackDark);
    p.rect(x - 1, 37, 6, 4, '#2b1d17');
    p.hline(x - 1, 37, 6, '#4a352b');
  }
  // Querbalken unten (Nuki) + Mittelstrebe
  p.rect(2, 11, 32, 3, TEICH.lack);
  p.hline(2, 11, 32, TEICH.lackLight);
  p.hline(2, 13, 32, TEICH.lackDark);
  p.rect(16, 6, 4, 5, TEICH.lack);
  p.vline(19, 6, 5, TEICH.lackDark);
  // Deckbalken: rot darunter, schwarz oben mit hochgezogenen Enden
  p.rect(3, 4, 30, 2, TEICH.lack);
  p.hline(3, 5, 30, TEICH.lackDark);
  p.rect(2, 2, 32, 2, '#2b1d17');
  p.hline(2, 2, 32, '#4a352b');
  p.rect(1, 1, 3, 2, '#2b1d17').rect(32, 1, 3, 2, '#2b1d17');
  p.outline(TEICH.outline);
  // Wasserringe um die Füße
  p.g.globalCompositeOperation = 'destination-over';
  for (const x of [7, 29]) {
    p.ellipse(x, 42, 6, 1.6, 'rgba(160,215,180,0.4)');
    p.ellipse(x, 42, 4.2, 1, 'rgba(10,30,22,0.6)');
  }
  p.g.globalCompositeOperation = 'source-over';
  return p;
}

/** Steinlaterne mit warm leuchtendem Fenster – Fuß unten mittig */
export function sumoToro(): Pix {
  const p = new Pix(18, 27);
  const S = TEICH.stone;
  const D = TEICH.stoneDark;
  const L = TEICH.stoneLight;
  // Knauf
  p.disc(9, 2.5, 1.5, S).px(8, 1, L);
  // Dach
  p.hline(6, 4, 6, S).hline(4, 5, 10, S).hline(2, 6, 14, S).hline(1, 7, 16, D);
  p.hline(6, 4, 4, L).hline(4, 5, 5, L);
  p.px(1, 6, S).px(16, 6, S);
  // Feuerkammer mit Fenster
  p.rect(5, 8, 8, 6, S);
  p.vline(12, 8, 6, D);
  p.rect(7, 9, 4, 4, TEICH.warm);
  p.rect(8, 10, 2, 2, TEICH.warmLight);
  // Plattform, Säule, Sockel
  p.rect(3, 14, 12, 2, S).hline(3, 14, 12, L).hline(3, 15, 12, D);
  p.rect(7, 16, 4, 6, S).vline(7, 16, 6, L).vline(10, 16, 6, D);
  p.rect(4, 22, 10, 3, S).hline(4, 22, 10, L).hline(4, 24, 10, D);
  // Moos
  p.px(5, 5, TEICH.mossLight).px(6, 5, TEICH.moss).px(12, 6, TEICH.moss).px(5, 22, TEICH.moss).px(12, 24, TEICH.mossLight);
  p.outline(TEICH.outline);
  return p;
}

/** Papierlaterne an der Leine (k 0 = rot, 1 = hell) – Aufhängung oben mittig */
export function sumoLaterne(k: number): Pix {
  const p = new Pix(9, 13);
  const body = k ? '#efdcae' : '#d8452f';
  const glow = k ? '#fff6dc' : '#ff9a5a';
  p.rect(3, 1, 3, 2, '#2b1d17');
  p.ellipse(4.5, 6.8, 3.6, 4, body);
  p.overlayOn(() => {
    p.ellipse(4, 6.5, 1.8, 2.6, glow);
    for (const y of [4, 6, 8, 10]) p.hline(0, y, 9, shade(body, 0.82));
  });
  p.rect(3, 11, 3, 1, '#2b1d17');
  p.outline(TEICH.outline);
  return p;
}

/** Laternen-Leinen (480 × 20 ab y = 26): dunkle Schnur mit Durchhang */
export function sumoLeinen(): Pix {
  const p = new Pix(480, 20);
  for (const l of TEICH_LEINEN) {
    for (let x = l[0]; x <= l[2]; x++) {
      const [, y] = leinePunkt(l, (x - l[0]) / (l[2] - l[0]));
      p.px(x, Math.round(y) - 26, '#2b1d17');
    }
  }
  return p;
}

/** Rote Bogenbrücke (Seitenansicht), läuft rechts aus dem Bild – links steht sie auf der Insel */
export function sumoBruecke(): Pix {
  const W = 112;
  const p = new Pix(W, 30);
  const top = (x: number) => Math.round(24 - 14 * Math.sin((Math.PI * x) / (W - 1)));
  for (let x = 0; x < W; x++) {
    const y = top(x);
    // Brückendeck (Holz) + rote Blende
    p.px(x, y, '#7a5236').px(x, y + 1, '#5b3a26');
    p.px(x, y + 2, TEICH.lack).px(x, y + 3, TEICH.lack).px(x, y + 4, TEICH.lackDark);
    // Handlauf
    p.px(x, y - 7, TEICH.lackLight).px(x, y - 6, TEICH.lack);
    p.px(x, y - 3, TEICH.lackDark);
  }
  // Pfosten mit goldenen Kappen
  for (let x = 2; x < W; x += 12) {
    const y = top(x);
    p.rect(x, y - 7, 2, 8, TEICH.lack).vline(x + 1, y - 7, 8, TEICH.lackDark);
  }
  for (const x of [2, 98]) {
    const y = top(x);
    p.rect(x, y - 9, 2, 2, '#d8b04a');
  }
  // Steinsockel links
  p.rect(0, 25, 6, 4, TEICH.stone).hline(0, 25, 6, TEICH.stoneLight);
  p.outline(TEICH.outline);
  return p;
}

/** Bambushain: vier Halme mit Knoten und Blattbüscheln – Fuß unten */
export function sumoBambus(seed: number): Pix {
  const p = new Pix(28, 74);
  const r = rng(seed);
  const stalks = [[4, 8], [10, 2], [16, 12], [21, 6]];
  for (const [x, top] of stalks) {
    p.rect(x, top, 3, 73 - top, '#4f7a36');
    p.vline(x, top, 73 - top, '#78a64e');
    p.vline(x + 2, top, 73 - top, '#3a5f2a');
    for (let y = top + 6 + Math.floor(r() * 4); y < 70; y += 10 + Math.floor(r() * 3)) {
      p.hline(x, y, 3, '#2e4a22').hline(x, y - 1, 3, '#8bb85c');
    }
  }
  // Blätter: schmale, schräge Striche
  const leaf = (x: number, y: number, dir: number) => {
    const col = r() < 0.5 ? '#4c8a3a' : r() < 0.5 ? '#3a6e2e' : '#6aa24a';
    for (let i = 0; i < 5; i++) p.px(x + i * dir, y + Math.floor(i / 2), col);
  };
  for (const [x, top] of stalks) {
    for (let i = 0; i < 7; i++) leaf(x + 1 + (i % 2 ? 2 : -1), top + 2 + i * 4 + Math.floor(r() * 3), i % 2 ? 1 : -1);
  }
  p.outline(TEICH.outline);
  return p;
}

/** Laubbaum von oben/vorne: Stamm unten links, Krone aus Tupfen (Kirsche rosa, Ahorn rot) */
function gardenTree(w: number, h: number, seed: number, trunk: [number, number][], blobs: number, cols: [string, string, string, string]): Pix {
  const p = new Pix(w, h);
  const r = rng(seed);
  // Stamm als Kette dicker Punkte
  trunk.forEach(([x, y], i) => {
    const t = Math.max(1, 2.6 - i * 0.35);
    p.disc(x, y, t, '#3a2620');
    p.px(x - 1, y, '#5a3b2c');
  });
  const [shadow, base, light, hi] = cols;
  const cx = w * 0.55;
  const cy = h * 0.36;
  const spots: [number, number, number][] = [];
  for (let i = 0; i < blobs; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    spots.push([cx + Math.cos(a) * d * w * 0.36, cy + Math.sin(a) * d * h * 0.24, 5 + r() * 5]);
  }
  for (const [x, y, s] of spots) p.disc(x + 1, y + 2, s, shadow);
  for (const [x, y, s] of spots) p.disc(x, y, s - 1, base);
  p.overlayOn(() => {
    for (const [x, y, s] of spots) if (y < cy + 4) p.disc(x - 1.5, y - 1.5, s * 0.55, light);
    p.speckle(0, 0, w, h * 0.75, hi, Math.round(w * 0.9), r);
    p.speckle(0, h * 0.25, w, h * 0.5, shadow, Math.round(w * 0.4), r);
  });
  p.outline(TEICH.outline);
  return p;
}

/** Kirschbaum (rosa Blüten), Stammfuß bei (14, 61) */
export function sumoKirsche(): Pix {
  const trunk: [number, number][] = [[14, 60], [15, 56], [17, 52], [19, 48], [22, 44], [25, 40], [29, 36], [33, 33]];
  return gardenTree(68, 63, 811, trunk, 15, ['#b9567f', '#e48aae', '#f4b3cb', '#fde0ea']);
}

/** Fächerahorn (rot), Stammfuß bei (30, 54) */
export function sumoAhorn(): Pix {
  const trunk: [number, number][] = [[30, 53], [30, 49], [29, 45], [28, 41], [27, 37], [27, 33]];
  return gardenTree(60, 56, 4242, trunk, 13, ['#7a231d', '#b4392a', '#d85c36', '#f39a52']);
}

/** Weicher Lichtschein (stufig, wird warm eingefärbt und additiv gezeichnet) */
export function sumoGlow(): Pix {
  const p = new Pix(32, 32);
  for (const [rad, a] of [[15, 0.1], [12, 0.12], [9, 0.16], [6, 0.2], [3.5, 0.25]] as const) p.disc(16, 16, rad, `rgba(255,255,255,${a})`);
  return p;
}

/** Wellenkamm einer Zuschauer-Welle (88 breit, läuft nach oben; wird gedreht): Schaumkrone + heller Wasserrücken */
export function sumoWelle(): Pix {
  const p = new Pix(88, 15);
  const r = rng(77);
  for (let x = 0; x < 88; x++) {
    const e = 1 - ((x - 43.5) / 44) ** 2;
    if (e <= 0) continue;
    const len = Math.max(1, Math.round(11 * e));
    const y = 2 + Math.round(Math.sin(x * 0.45) * 0.8);
    for (let i = 0; i < len; i++) p.px(x, y + 2 + i, `rgba(140,210,175,${(0.55 * (1 - i / len)).toFixed(3)})`);
    p.px(x, y, e > 0.25 ? '#e4f6e8' : '#b4dcc4');
    p.px(x, y + 1, e > 0.25 ? '#a9d9bd' : 'rgba(140,210,175,0.6)');
    if (e > 0.35 && x % 3 === 0) p.px(x, y - 1, 'rgba(240,252,244,0.95)');
  }
  // ein paar Blütenblätter auf dem Kamm
  for (let i = 0; i < 4; i++) p.px(14 + Math.floor(r() * 60), 2 + Math.floor(r() * 3), '#f6b8cf');
  return p;
}

/** Blütenblatt (rosa) bzw. Ahornblättchen (rot), 3 × 2 */
export function sumoBlatt(k: number): Pix {
  const p = new Pix(3, 2);
  const a = k ? '#d8502f' : '#f6b8cf';
  const b = k ? '#f08a4a' : '#fde0ea';
  p.px(0, 0, a).px(1, 0, b).px(1, 1, a).px(2, 1, a);
  return p;
}

/** Kleiner Schwimmring (vorne um den Kopf) – nutzen Bogenschießen und Wackelturm */
export function sumoRing(color: string): Pix {
  const p = new Pix(20, 9);
  p.ellipse(10, 4.5, 9.5, 4, color);
  p.overlayOn(() => {
    for (let x = 1; x < 20; x += 6) p.rect(x, 0, 3, 9, C.white);
    p.hline(2, 2, 16, 'rgba(255,255,255,0.35)');
  });
  // Loch (Kopf sitzt darin)
  p.g.clearRect(5, 2, 10, 3);
  p.outline(C.outline);
  // Wasserring drumherum
  p.hline(0, 8, 20, 'rgba(234,248,255,0.8)');
  return p;
}
