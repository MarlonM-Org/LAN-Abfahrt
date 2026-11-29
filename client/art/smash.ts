import { C } from './palette';
import { type BgLayer, Pix, bgLayers, rng, shade } from './pix';
import { paintSky, paintWater } from './ground';
import { palm } from './objects';

// ================================================================== Strandbar

/** Kulisse der Strandbar – `layer` = Parallax-Ebene (far: Himmel/Horizont, mid: Meer/Hütte/Palmen) oder alles */
export function beachBackdrop(layer: BgLayer = 'all'): Pix {
  const p = new Pix(480, 270);
  const r = rng(901);
  const L = bgLayers(layer);
  if (L.far) {
    paintSky(p, 0, 0, 480, 156, ['#4fa8e3', '#7cc5ef', '#b5e1f6', '#f4e6c0']);
    // Unter dem Horizont ein flaches Meer, damit die mittlere Ebene beim Verschieben keine Lücke lässt
    if (!L.mid) p.rect(0, 156, 480, 114, '#4a9ad6');
    // Sonne
    p.disc(398, 46, 22, 'rgba(255,240,170,0.35)');
    p.disc(398, 46, 15, '#ffe58a');
    p.disc(395, 43, 10, '#fff3c0');
    // Wolken
    for (const [cx, cy, s] of [[70, 40, 1], [180, 26, 0.8], [300, 58, 0.7], [455, 90, 0.6]]) {
      p.ellipse(cx, cy, 22 * s, 7 * s, '#ffffff');
      p.ellipse(cx - 10 * s, cy - 4 * s, 10 * s, 7 * s, '#ffffff');
      p.ellipse(cx + 9 * s, cy - 5 * s, 12 * s, 8 * s, '#ffffff');
      p.hline(cx - 20 * s, cy + 5 * s, 40 * s, '#d8eef9');
    }
    // Insel am Horizont
    p.ellipse(60, 156, 46, 9, '#6f9a6a');
    p.ellipse(52, 152, 20, 7, '#5f8a5a');
    p.ellipse(430, 157, 30, 5, '#7da77a');
  }
  if (!L.mid) return p;
  // Meer
  paintWater(p, 0, 156, 480, 114, 902);
  for (let i = 0; i < 40; i++) p.hline(Math.floor(r() * 470), 158 + Math.floor(r() * 12), 6 + Math.floor(r() * 10), '#bfe6f7');
  // Strandbar-Hütte hinter der Bühne
  const hx = 188;
  const hw = 104;
  p.rect(hx + 8, 122, hw - 16, 74, '#c99a5e');
  for (let x = hx + 8; x < hx + hw - 8; x += 5) p.vline(x, 122, 74, '#b4864a');
  p.rect(hx + 14, 150, hw - 28, 20, '#5e3518');
  p.rect(hx + 14, 168, hw - 28, 4, C.woodLight);
  // Flaschen im Regal
  for (let i = 0; i < 9; i++) {
    const bx = hx + 18 + i * 8;
    const col = ['#46b04a', '#e0503f', '#f2c33a', '#3f8fe0'][i % 4];
    p.rect(bx, 156, 3, 8, col).px(bx + 1, 154, col).px(bx + 1, 155, col);
  }
  p.rect(hx + 4, 122, 5, 74, C.trunk).rect(hx + hw - 9, 122, 5, 74, C.trunk);
  // Strohdach
  for (let y = 0; y < 22; y++) {
    const inset = Math.max(0, 14 - y);
    p.hline(hx - 6 + inset, 102 + y, hw + 12 - inset * 2, y % 3 === 0 ? '#c99a3a' : '#e2b65a');
  }
  for (let x = hx - 6; x < hx + hw + 6; x += 3) p.vline(x, 122, 3 + ((x * 7) % 4), '#c99a3a');
  // Schild
  p.rect(hx + 22, 128, hw - 44, 14, '#f7e4b5');
  p.rect(hx + 22, 128, hw - 44, 1, C.woodDark).rect(hx + 22, 141, hw - 44, 1, C.woodDark);
  // Lichterkette
  for (let x = 0; x < 480; x += 2) {
    const y = 96 + Math.round(Math.abs(Math.sin((x / 480) * Math.PI * 3)) * -10 + 10);
    p.px(x, y, '#5e3518');
    if (x % 16 === 0) p.disc(x, y + 2, 1.6, ['#ffd25e', '#f07aa8', '#7fd4ff', '#9ad65a'][(x / 16) % 4]);
  }
  p.draw(palm(6), 6, 132);
  p.draw(palm(9), 430, 134, true);
  return p;
}

/** Holzsteg der Strandbar (Hauptbühne) inkl. Pfähle ins Wasser */
export function deckPix(w: number, h: number): Pix {
  const p = new Pix(w, h + 46);
  const r = rng(903);
  // Pfähle
  for (let x = 10; x < w - 6; x += 44) {
    p.rect(x, h - 2, 8, 46, C.trunk);
    p.vline(x + 1, h - 2, 46, '#9a6436');
    p.rect(x, h + 30, 8, 16, 'rgba(60,120,180,0.55)');
  }
  // Querbalken
  p.rect(0, 6, w, h - 6, C.woodDark);
  for (let y = 10; y < h; y += 7) p.hline(0, y, w, C.woodDarker);
  for (let x = 0; x < w; x += 35) p.vline(x, 6, h - 6, C.woodDarker);
  // Dielen oben
  p.rect(0, 0, w, 6, C.wood);
  p.hline(0, 0, w, C.woodLight);
  for (let x = Math.floor(r() * 10); x < w; x += 12 + Math.floor(r() * 6)) p.vline(x, 1, 5, C.woodDark);
  p.speckle(0, 1, w, 4, C.woodLight, w / 4, r);
  p.hline(0, 6, w, C.woodDarker);
  p.outline(C.outline);
  return p;
}

export function plankPix(w: number): Pix {
  const p = new Pix(w, 14);
  p.rect(0, 0, w, 6, C.wood);
  p.hline(0, 0, w, C.woodLight);
  for (let x = 9; x < w; x += 14) p.vline(x, 1, 5, C.woodDark);
  p.hline(0, 5, w, C.woodDark);
  // Laternen
  for (const lx of [6, w - 9]) {
    p.vline(lx + 1, 6, 3, C.outline);
    p.rect(lx, 9, 3, 4, '#ffd25e');
  }
  p.outline(C.outline);
  return p;
}

export function surfPix(w: number): Pix {
  const p = new Pix(w, 12);
  p.ellipse(w / 2, 3.5, w / 2 - 1, 3.2, '#f4efe2');
  p.overlayOn(() => {
    p.rect(0, 2, w, 2, '#e0503f');
    p.rect(w / 2 - 5, 0, 3, 8, '#3f8fe0');
    p.rect(w / 2 + 2, 0, 3, 8, '#3f8fe0');
    p.hline(0, 0, w, '#ffffff');
  });
  // Finne
  p.rect(10, 6, 3, 3, '#3f8fe0').px(11, 9, '#3f8fe0');
  p.outline(C.outline);
  return p;
}

// ================================================================== Gemeinsame Bühnen-Helfer

/** Senkrechte Kette (Glieder abwechselnd von vorn und von der Seite) */
function chain(p: Pix, x: number, y0: number, y1: number, light: string, dark: string) {
  for (let y = y0; y < y1; y += 5) {
    p.hline(x, y, 3, light).vline(x, y + 1, 2, light).vline(x + 2, y + 1, 2, dark).hline(x, y + 3, 3, dark);
    p.px(x + 1, y + 4, light);
  }
}

/** Schräge Kette / Seil zwischen zwei Punkten (2 px breit, gestreift) */
function chainLine(p: Pix, x0: number, y0: number, x1: number, y1: number, light: string, dark: string) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) p.rect(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 2, 2, (i >> 1) % 2 ? light : dark);
}

/** Gedrehtes Seil (2 px breit) */
function rope(p: Pix, x: number, y0: number, y1: number, light: string, dark: string) {
  for (let y = y0; y < y1; y++) {
    const k = (y >> 1) % 2;
    p.px(x + k, y, dark).px(x + 1 - k, y, light);
  }
}

/** Gebirgskamm: Höhe aus periodischen Sinuswellen (k = Wellen pro 480 px → kachelbar) */
function ridge(p: Pix, base: number, amp: number, col: string, waves: [number, number, number][], x0 = 0, w = 480) {
  const tops: number[] = [];
  for (let x = x0; x < x0 + w; x++) {
    let y = 0;
    for (const [k, a, ph] of waves) y += Math.sin((x / 480) * Math.PI * 2 * k + ph) * a;
    const top = Math.round(base - y * amp);
    tops.push(top);
    p.vline(x, top, 270 - top, col);
  }
  return tops;
}

/** Runde Ecken freistellen (Fenster in einer Wand): alles im Rechteck wird durchsichtig */
function cutRounded(p: Pix, x: number, y: number, w: number, h: number, r: number) {
  p.g.clearRect(x, y, w, h);
  // Ecken wieder auffüllen (Wandfarbe holen wir vom Pixel daneben)
  const corner = (cx: number, cy: number, sx: number, sy: number) => {
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < r; i++) {
        const dx = r - i - 0.5;
        const dy = r - j - 0.5;
        if (dx * dx + dy * dy > r * r) {
          const px = cx + sx * i;
          const py = cy + sy * j;
          const src = p.g.getImageData(cx - sx, py, 1, 1).data;
          p.px(px, py, `rgb(${src[0]},${src[1]},${src[2]})`);
        }
      }
    }
  };
  corner(x, y, 1, 1);
  corner(x + w - 1, y, -1, 1);
  corner(x, y + h - 1, 1, -1);
  corner(x + w - 1, y + h - 1, -1, -1);
}

// ================================================================== Gewitterburg

const BURG_OUT = '#191b2e';

/** Wolkenbank mit heller Oberkante (Mondlicht) und dunkler Unterseite */
function stormCloud(p: Pix, cx: number, cy: number, w: number, seed: number, cols: [string, string, string]) {
  const r = rng(seed);
  const c = new Pix(480, 270);
  const blobs: [number, number, number, number][] = [];
  for (let i = 0; i < Math.max(3, Math.round(w / 18)); i++) {
    const t = i / Math.max(1, Math.round(w / 18) - 1);
    const bx = cx - w / 2 + t * w + (r() - 0.5) * 10;
    const rx = 12 + r() * 14;
    blobs.push([bx, cy - Math.sin(t * Math.PI) * (6 + r() * 8), rx, 7 + r() * 7]);
  }
  for (const [x, y, rx, ry] of blobs) c.ellipse(x, y + 4, rx, ry, cols[0]);
  for (const [x, y, rx, ry] of blobs) c.ellipse(x, y, rx, ry * 0.85, cols[1]);
  c.overlayOn(() => {
    for (const [x, y, rx, ry] of blobs) c.ellipse(x + 3, y - ry * 0.55, rx * 0.7, ry * 0.4, cols[2]);
  });
  p.draw(c, 0, 0);
}

/** Kulisse der Gewitterburg – far: Sturmhimmel, Mond, Berge · mid: Türme und Ringmauer mit erleuchteten Fenstern */
export function burgBackdrop(layer: BgLayer = 'all'): Pix {
  const p = new Pix(480, 270);
  const L = bgLayers(layer);
  if (L.far) {
    paintSky(p, 0, 0, 480, 210, ['#262a4a', '#3a416a', '#58628e', '#7d88b0', '#a2abca']);
    // Mond hinter den Wolken
    p.disc(366, 44, 22, 'rgba(225,230,255,0.12)');
    p.disc(366, 44, 13, '#dfe3f4');
    p.disc(362, 41, 3, '#c5cbe4').disc(370, 49, 2, '#c5cbe4');
    // Wolkenbänke (hinten dunkler, vorn heller)
    stormCloud(p, 90, 34, 150, 931, ['#20243e', '#2f3558', '#454d78']);
    stormCloud(p, 290, 24, 190, 932, ['#20243e', '#323a5e', '#4a5380']);
    stormCloud(p, 440, 64, 120, 933, ['#2c3254', '#414a74', '#5e689a']);
    stormCloud(p, 170, 86, 140, 934, ['#3a4268', '#4f5884', '#6e78a6']);
    // Ferne Berge, Dunst davor
    ridge(p, 156, 1, '#5c6690', [[2, 9, 0.4], [5, 5, 1.7], [11, 2, 0.2]]);
    ridge(p, 172, 1, '#4b5480', [[3, 7, 2.1], [7, 3, 0.9], [17, 1.2, 0.3]]);
    for (let y = 150; y < 200; y++) p.hline(0, y, 480, `rgba(160,170,205,${((y - 150) / 50) * 0.18})`);
    if (!L.mid) p.rect(0, 200, 480, 70, '#4b5480');
  }
  if (L.mid) burgScenery(p);
  return p;
}

/** Runder Turm mit Zinnen und Kegeldach */
function tower(p: Pix, x: number, w: number, top: number, roof: number, seed: number) {
  const r = rng(seed);
  // Zylinder-Schattierung: links dunkel, rechts Mondlicht
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    const col = t < 0.18 ? '#3f4566' : t < 0.55 ? '#4d5476' : t < 0.85 ? '#5a6286' : '#687196';
    p.vline(x + i, top, 270 - top, col);
  }
  // Steinreihen
  for (let y = top + 6; y < 270; y += 7) {
    p.overlayOn(() => p.hline(x, y, w, 'rgba(30,32,52,0.35)'));
    for (let i = ((y / 7) | 0) % 2 ? 4 : 10; i < w - 2; i += 12) p.vline(x + i, y - 6, 6, 'rgba(30,32,52,0.25)');
  }
  // Zinnenkranz
  p.rect(x - 4, top - 2, w + 8, 6, '#555c80');
  p.hline(x - 4, top - 2, w + 8, '#6c75a0');
  for (let i = x - 4; i < x + w + 4; i += 10) p.rect(i, top - 8, 6, 6, '#555c80').hline(i, top - 8, 6, '#6c75a0');
  // Kegeldach mit Fahne
  const cx = x + w / 2;
  for (let y = roof; y < top - 8; y++) {
    const half = ((y - roof) / (top - 8 - roof)) * (w / 2 + 2);
    p.hline(cx - half, y, half * 2, '#2e3252');
    p.hline(cx + half * 0.25, y, half * 0.75, '#3a3f64');
  }
  p.vline(cx, roof - 16, 16, '#22253a');
  p.rect(cx + 1, roof - 16, 12, 6, '#b8323c').rect(cx + 13, roof - 15, 3, 4, '#b8323c');
  p.hline(cx + 1, roof - 16, 12, '#d84a52');
  // Fenster: Schießscharten und ein erleuchtetes Bogenfenster
  for (let k = 0; k < 3; k++) p.rect(x + 8 + r() * (w - 18), top + 20 + k * 34 + r() * 8, 2, 8, '#1e2136');
  const wx = Math.round(cx - 4);
  p.rect(wx, top + 40, 8, 12, '#ffcf6e').rect(wx + 1, top + 39, 6, 1, '#ffcf6e');
  p.vline(wx + 4, top + 39, 13, '#8a5a2a').hline(wx, top + 46, 8, '#8a5a2a');
  p.rect(wx + 1, top + 40, 2, 3, '#fff0b8');
}

function burgScenery(p: Pix) {
  const r = rng(935);
  // Ringmauer hinter der Bühne
  p.rect(0, 170, 480, 100, '#474e72');
  for (let y = 176; y < 270; y += 7) {
    p.hline(0, y, 480, '#3c4262');
    for (let x = ((y / 7) | 0) % 2 ? 0 : 7; x < 480; x += 14) p.vline(x, y - 6, 6, '#3c4262');
  }
  p.hline(0, 170, 480, '#5d6690');
  for (let x = 2; x < 480; x += 16) p.rect(x, 162, 9, 8, '#474e72').hline(x, 162, 9, '#5d6690');
  // Erleuchtete Fenster in der Mauer (hinter der Bühne meist verdeckt)
  for (let i = 0; i < 7; i++) {
    const x = 20 + Math.floor(r() * 440);
    p.rect(x, 182 + Math.floor(r() * 30), 3, 5, '#e8b85a');
  }
  // Türme links und rechts
  tower(p, 12, 58, 70, 22, 936);
  tower(p, 414, 54, 92, 50, 937);
  // Nebel zwischen Mauer und Bühne
  for (let y = 168; y < 196; y++) p.hline(0, y, 480, `rgba(170,180,215,${(1 - Math.abs(y - 182) / 14) * 0.16})`);
}

/** Wehrgang der Burg (Hauptbühne): Steinplatten oben, Quadermauer mit Bannern und Fackeln, nach unten dunkler */
export function zinnePix(w: number, h: number): Pix {
  const H = h + 48;
  const p = new Pix(w, H);
  const r = rng(938);
  // Mauer: Mörtel, darauf Quader in versetzten Reihen
  p.rect(0, 6, w, H - 6, '#4b4f68');
  for (let y = 6, row = 0; y < H; y += 8, row++) {
    for (let x = row % 2 ? -9 : 0; x < w; x += 18) {
      const base = shade('#80869e', 0.92 + r() * 0.12);
      p.rect(x, y, 17, 7, base);
      p.hline(x, y, 17, shade(base, 1.18));
      p.vline(x, y + 1, 6, shade(base, 1.08));
      if (r() < 0.12) p.px(x + 3 + r() * 10, y + 2 + r() * 3, '#5f7468');
    }
  }
  // Schießscharten
  for (const fx of [0.13, 0.5, 0.87]) p.rect(Math.round(w * fx) - 1, 15, 3, 10, '#1b1d30');
  // Banner
  for (const fx of [0.31, 0.69]) {
    const bx = Math.round(w * fx) - 8;
    p.rect(bx, 6, 16, 24, '#a52c38');
    p.vline(bx + 13, 6, 24, '#86202e').vline(bx + 14, 6, 24, '#86202e');
    p.vline(bx + 1, 6, 24, '#c03a46');
    for (let i = 0; i < 6; i++) {
      p.hline(bx, 30 + i, 7 - i, '#a52c38');
      p.hline(bx + 9 + i, 30 + i, 7 - i, '#86202e');
    }
    // Wappen: goldene Krone
    p.map(bx + 3, 13, ['y.y.y.y.y', 'yyyyyyyyy', 'yYyyYyyYy', 'yyyyyyyyy'], { y: '#e8b84a', Y: '#fff0b0' });
    p.hline(bx - 2, 6, 20, '#3a3c4e');
  }
  // Fackelhalter an den Enden (Flamme flackert per Ambient)
  for (const tx of [7, w - 10]) {
    p.rect(tx - 1, 22, 5, 2, '#2a2c3a');
    p.rect(tx, 13, 3, 9, '#6a4426');
    p.rect(tx - 1, 9, 5, 4, '#ffb347').rect(tx, 7, 3, 2, '#ffe08a').px(tx + 1, 6, '#fff4c8');
  }
  // Wehrgang oben: Steinplatten, nass glänzend
  p.rect(0, 0, w, 6, '#a9adbe');
  p.hline(0, 0, w, '#cfd2de');
  p.hline(0, 5, w, '#6b6f86');
  for (let x = 6 + Math.floor(r() * 8); x < w; x += 15 + Math.floor(r() * 5)) p.vline(x, 1, 4, '#8a8ea2');
  for (let i = 0; i < w / 18; i++) p.hline(r() * w, 2 + Math.floor(r() * 2), 3 + r() * 5, '#dfe6f6');
  // Nach unten im Dunkel versinken
  p.overlayOn(() => {
    for (let y = h; y < H; y++) p.hline(0, y, w, `rgba(16,18,34,${Math.min(0.85, ((y - h) / (H - h)) * 0.9)})`);
  });
  p.outline(BURG_OUT);
  return p;
}

/** Seillänge über den Wehrgang-Balken (reicht aus dem Bild) */
export const BALKEN_ROPE = 160;

/** Wehrgang-Balken, an zwei Seilen aufgehängt (Oberkante = y BALKEN_ROPE in der Textur) */
export function balkenPix(w: number): Pix {
  const R = BALKEN_ROPE;
  const p = new Pix(w, R + 11);
  for (const x of [5, w - 7]) rope(p, x, 0, R + 1, '#b39566', '#73592f');
  p.rect(0, R, w, 6, '#8a5a34');
  p.hline(0, R, w, '#b47c4a');
  p.hline(0, R + 5, w, '#5e3a20');
  for (let x = 12; x < w - 4; x += 13) p.vline(x, R + 1, 4, '#6e4426');
  for (const x of [2, w - 9]) {
    p.rect(x, R, 7, 6, '#4a4e62');
    p.px(x + 2, R + 2, '#a3a9bf').px(x + 4, R + 3, '#a3a9bf');
  }
  // Knaggen und eine Laterne unter dem Balken
  p.rect(w / 2 - 1, R + 6, 2, 2, '#2a2c3a');
  p.rect(w / 2 - 2, R + 8, 4, 3, '#ffcf6e').px(w / 2 - 1, R + 8, '#fff2c0');
  p.outline(BURG_OUT);
  return p;
}

/** Kettenlänge über dem Lastenaufzug */
export const LIFT_CHAIN = 150;

/** Lastenaufzug: Bretterboden mit Eisenbeschlag, zwei Ketten zu einem Ring, eine Kette nach oben */
export function liftPix(w: number): Pix {
  const R = LIFT_CHAIN;
  const p = new Pix(w, R + 14);
  const ring = R - 30;
  chain(p, w / 2 - 1, 0, ring - 2, '#a0a6bc', '#555a72');
  chainLine(p, 3, R, w / 2 - 3, ring + 2, '#a0a6bc', '#555a72');
  chainLine(p, w - 5, R, w / 2 + 1, ring + 2, '#a0a6bc', '#555a72');
  p.disc(w / 2, ring, 3.2, '#8a90a8');
  p.g.clearRect(w / 2 - 1, ring - 1, 2, 2);
  // Boden
  p.rect(0, R, w, 6, '#7a5232');
  p.hline(0, R, w, '#a87648');
  for (let x = 9; x < w; x += 10) p.vline(x, R + 1, 5, '#5e3a20');
  p.rect(0, R + 4, w, 2, '#4a4e62');
  for (let x = 3; x < w; x += 8) p.px(x, R + 4, '#a3a9bf');
  // Gegengewicht unten
  p.rect(w / 2 - 5, R + 6, 10, 7, '#3c3f52');
  p.hline(w / 2 - 5, R + 6, 10, '#5d6178');
  p.outline(BURG_OUT);
  return p;
}

/** Regen-Kachel (schräge Striche, halbtransparent) für ein TileSprite */
export function rainPix(seed: number, n: number, alpha: number): Pix {
  const p = new Pix(96, 96);
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * 96);
    const y = Math.floor(r() * 96);
    const len = 4 + Math.floor(r() * 4);
    for (let k = 0; k < len; k++) p.px((x - Math.floor(k / 3) + 96) % 96, (y + k) % 96, `rgba(205,215,245,${alpha * (0.6 + (k / len) * 0.4)})`);
  }
  return p;
}

// ================================================================== Raumstation

const ORBIT_OUT = '#121726';

/** Kulisse der Raumstation – far: Weltall mit Erde, Mond, Sonne · mid: Stationswand mit drei Panoramafenstern */
export function orbitBackdrop(layer: BgLayer = 'all'): Pix {
  const p = new Pix(480, 270);
  const L = bgLayers(layer);
  if (L.far) paintSpace(p);
  if (L.mid) orbitInterior(p);
  return p;
}

function paintSpace(p: Pix) {
  const r = rng(941);
  paintSky(p, 0, 0, 480, 270, ['#060a20', '#0c1436', '#17204c']);
  // Milchstraße: weiches Band aus vielen blassen Flecken
  for (let i = 0; i < 360; i++) {
    const t = r();
    const x = t * 520 - 20;
    const y = 36 + t * 52 + (r() - 0.5) * 46;
    p.ellipse(x, y, 5 + r() * 12, 2 + r() * 5, r() < 0.5 ? 'rgba(150,125,255,0.05)' : 'rgba(110,190,255,0.045)');
  }
  for (let i = 0; i < 220; i++) {
    const v = r();
    p.px(Math.floor(r() * 480), Math.floor(r() * 200), v < 0.6 ? '#7a84b8' : v < 0.85 ? '#c8d0f0' : '#fff6dc');
  }
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(r() * 480);
    const y = Math.floor(r() * 120);
    p.px(x, y, '#ffffff').px(x - 1, y, '#8fa0e0').px(x + 1, y, '#8fa0e0').px(x, y - 1, '#8fa0e0').px(x, y + 1, '#8fa0e0');
  }
  // Sonne oben rechts
  p.disc(446, 24, 30, 'rgba(255,245,210,0.05)').disc(446, 24, 18, 'rgba(255,245,210,0.12)').disc(446, 24, 9, 'rgba(255,250,230,0.4)');
  p.disc(446, 24, 5, '#fffbea');
  // Mond
  p.disc(58, 46, 9, '#c9cad6');
  p.disc(55, 44, 2, '#a9aab8').disc(61, 49, 1.5, '#a9aab8').disc(60, 42, 1, '#b4b5c2');
  p.overlayOn(() => p.disc(53, 50, 9, 'rgba(10,14,40,0.45)'));
  paintEarth(p);
}

/** Erde als große Kugel unten: Ozean, Kontinente, Wolken, Licht von oben rechts, Atmosphärensaum */
function paintEarth(p: Pix) {
  const cx = 240;
  const cy = 482;
  const R = 372;
  const lx = 0.45;
  const ly = -0.62;
  const lz = 0.64;
  for (let y = cy - R - 12; y < 270; y++) {
    for (let x = 0; x < 480; x++) {
      const dx = (x + 0.5 - cx) / R;
      const dy = (y + 0.5 - cy) / R;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1) {
        const k = (d - 1) * R;
        if (k < 11) p.px(x, y, `rgba(130,195,255,${(1 - k / 11) ** 2 * 0.75})`);
        continue;
      }
      const dz = Math.sqrt(1 - d * d);
      const u = Math.atan2(dx, dz) * 2.2;
      const v = Math.asin(-dy) * 6;
      const land = Math.sin(u * 3.1 + 1.3) * Math.cos(v * 2.3 + 0.7) + 0.6 * Math.sin(u * 6.7 - v * 1.9 + 2.1) + 0.3 * Math.sin(u * 15.3 + v * 7.7);
      const cloud = Math.sin(u * 5.3 + v * 1.1 + 0.4) * Math.cos(v * 4.9 - u * 1.3) + 0.5 * Math.sin(u * 13 - v * 6 + 1.1);
      let c: [number, number, number] = [44, 104, 186];
      if (land > 0.62) c = land > 1.05 ? [176, 150, 96] : [78, 140, 70];
      if (cloud > 0.78) c = [236, 242, 250];
      else if (cloud > 0.6 && (x + y) % 2 === 0) c = [196, 214, 238];
      const lit = Math.max(0, dx * lx + dy * ly + dz * lz);
      const b = 0.5 + lit * 0.62;
      const rim = (1 - dz) ** 3;
      const mix = (a: number, t: number) => Math.round(Math.min(255, a * b * (1 - rim) + t * rim));
      p.px(x, y, `rgb(${mix(c[0], 150)},${mix(c[1], 205)},${mix(c[2], 255)})`);
    }
  }
}

/** Panoramafenster der Raumstation (Position in der mittleren Ebene) – für Ambient-Lichter an den Streben */
export const ORBIT_PANES: [number, number, number, number][] = [
  [34, 56, 130, 142],
  [176, 56, 128, 142],
  [316, 56, 130, 142],
];

function orbitInterior(p: Pix) {
  const r = rng(943);
  p.rect(0, 0, 480, 270, '#c2cad5');
  // Wandpaneele mit Nieten
  for (let y = 0; y < 270; y += 32) p.hline(0, y, 480, '#a4aebb');
  for (let x = 0; x < 480; x += 48) p.vline(x, 0, 270, '#a4aebb');
  for (let y = 4; y < 270; y += 32) for (let x = 4; x < 480; x += 48) p.px(x, y, '#8c97a6').px(x + 39, y, '#8c97a6');
  // Rohre oben
  p.rect(0, 12, 480, 6, '#9aa5b4').hline(0, 12, 480, '#d3dbe5').hline(0, 17, 480, '#6e7a8b');
  p.rect(0, 24, 480, 4, '#d9822b').hline(0, 24, 480, '#f2a85a').hline(0, 27, 480, '#a85e1a');
  for (let x = 30; x < 480; x += 64) p.rect(x, 10, 5, 20, '#7d8899').vline(x, 10, 20, '#a9b4c2');
  // Fensterrahmen
  for (const [x, y, w, h] of ORBIT_PANES) {
    p.rect(x - 7, y - 7, w + 14, h + 14, '#7b889a');
    p.rect(x - 7, y - 7, w + 14, 2, '#a9b5c4');
    p.rect(x - 4, y - 4, w + 8, h + 8, '#5e6a7c');
    p.rect(x - 2, y - 2, w + 4, h + 4, '#3e4858');
    for (const [bx, by] of [[x - 5, y - 5], [x + w + 3, y - 5], [x - 5, y + h + 3], [x + w + 3, y + h + 3]]) p.px(bx, by, '#c8d2de');
  }
  // Konsole unten (dunkel, damit sich das helle Andockmodul davor abhebt) mit Bildschirmen
  p.rect(0, 210, 480, 60, '#2c3442');
  p.hline(0, 210, 480, '#4a5566');
  for (const sx of [8, 52, 410, 446]) {
    p.rect(sx, 216, 28, 14, '#0e1824');
    for (let k = 0; k < 3; k++) p.hline(sx + 3, 219 + k * 4, 6 + Math.floor(r() * 16), '#5fe0f0');
  }
  for (let i = 0; i < 18; i++) p.rect(8 + Math.floor(r() * 460), 236 + Math.floor(r() * 26), 3, 2, ['#e04a3f', '#9ad65a', '#ffd25e', '#7fd4ff'][i % 4]);
  // Scheiben freistellen, dann leichter Glanz auf dem Glas
  for (const [x, y, w, h] of ORBIT_PANES) {
    cutRounded(p, x, y, w, h, 8);
    for (let k = 0; k < 2; k++) {
      const sx = x + 18 + k * 46;
      for (let j = 0; j < h; j++) p.hline(sx + Math.floor(j * 0.45), y + j, 10 - k * 4, 'rgba(220,240,255,0.06)');
    }
  }
}

/** Andockmodul (Hauptbühne): helles Deck mit Warnstreifen, Front mit Lichtleiste, Rumpf mit zwei Düsen */
export function modulPix(w: number, h: number): Pix {
  const H = h + 30;
  const p = new Pix(w, H);
  const r = rng(944);
  // Rumpf unten, nach unten schmaler
  for (let y = h; y < h + 16; y++) {
    const inset = Math.round(((y - h) / 16) * 30);
    p.hline(inset, y, w - inset * 2, y % 4 === 0 ? '#3f4a5a' : '#4b5767');
  }
  for (const fx of [0.3, 0.7]) {
    const nx = Math.round(w * fx) - 6;
    p.rect(nx, h + 14, 12, 8, '#353d4a').rect(nx + 2, h + 22, 8, 3, '#262c37');
    p.rect(nx + 3, h + 25, 6, 3, '#7fd4ff').px(nx + 5, h + 28, '#d8f6ff');
  }
  // Front: weiße Außenhaut mit Paneelfugen, orangem Streifen und Lichtleiste
  p.rect(0, 5, w, h - 5, '#dde3ea');
  for (let x = 0; x < w; x += 32) p.vline(x, 6, h - 6, '#b3bdc9');
  p.hline(0, h - 4, w, '#b3bdc9').hline(0, h - 1, w, '#9aa6b5');
  for (let x = 4; x < w; x += 16) p.px(x, 8, '#9aa6b5').px(x, h - 3, '#8a96a6');
  p.rect(0, 10, w, 2, '#e8822a');
  p.rect(6, 14, w - 12, 3, '#2f93ad');
  p.hline(6, 15, w - 12, '#9ff4ff');
  // Lüftungsschlitze und Schilder
  for (const fx of [0.18, 0.82]) for (let k = 0; k < 4; k++) p.hline(Math.round(w * fx) - 6, 19 + k * 2, 12, '#8a96a6');
  p.rect(w / 2 - 14, 18, 28, 8, '#2a3240');
  for (let k = 0; k < 5; k++) p.rect(w / 2 - 11 + k * 5, 20, 3, 4, ['#9ad65a', '#7fd4ff', '#ffd25e', '#7fd4ff', '#e04a3f'][k]);
  // Deck oben
  p.rect(0, 0, w, 5, '#d2d9e2');
  p.hline(0, 0, w, '#f0f4f8');
  p.hline(0, 4, w, '#9aa6b5');
  for (let x = 10 + Math.floor(r() * 6); x < w - 14; x += 24) p.vline(x, 1, 3, '#a9b4c2');
  // Warnstreifen an den Kanten
  for (const ex of [0, w - 14]) {
    for (let i = 0; i < 14; i++) for (let j = 0; j < 5; j++) p.px(ex + i, j, ((i + j) >> 2) % 2 ? '#f2c83a' : '#2a2e36');
  }
  p.outline(ORBIT_OUT);
  return p;
}

/** Lichtbrücke: Emitter an beiden Enden, dazwischen ein leuchtender Balken */
export function stegPix(w: number): Pix {
  const p = new Pix(w, 10);
  p.rect(5, 1, w - 10, 3, '#5fe6f6');
  p.hline(5, 1, w - 10, '#e6fdff');
  p.hline(5, 3, w - 10, '#34b6cf');
  for (const ex of [0, w - 6]) {
    p.rect(ex, 0, 6, 6, '#8996a8');
    p.hline(ex, 0, 6, '#c0cad8');
    p.rect(ex + 1, 2, 4, 2, '#2c3442');
    p.rect(ex + 2, 2, 2, 2, '#9ff4ff');
    p.rect(ex + 1, 6, 4, 2, '#5e6a7c');
  }
  p.outline(ORBIT_OUT);
  // Schein unter der Brücke (nach der Kontur, damit er weich bleibt)
  p.hline(6, 5, w - 12, 'rgba(95,230,246,0.45)');
  p.hline(8, 6, w - 16, 'rgba(95,230,246,0.25)');
  p.hline(10, 7, w - 20, 'rgba(95,230,246,0.12)');
  return p;
}

/** Schwebedrohne: Plattform oben, Rumpf mit Kuppel, zwei Schubdüsen */
export function drohnePix(w: number): Pix {
  const p = new Pix(w, 22);
  // Arme und Düsen
  for (const ex of [4, w - 12]) {
    p.rect(ex, 6, 8, 5, '#4b5767');
    p.rect(ex + 1, 11, 6, 3, '#353d4a');
    p.rect(ex + 2, 14, 4, 3, '#7fd4ff').px(ex + 3, 17, '#d8f6ff').px(ex + 4, 18, '#7fd4ff');
  }
  p.rect(14, 6, w - 28, 3, '#56616f');
  // Rumpf
  p.ellipse(w / 2, 9, 16, 6, '#6c7889');
  p.overlayOn(() => p.hline(w / 2 - 16, 6, 32, '#8a96a6'));
  p.ellipse(w / 2, 11, 5, 3, '#2c3442');
  p.rect(w / 2 - 2, 10, 4, 2, '#e04a3f');
  // Plattform
  p.rect(0, 0, w, 6, '#d2d9e2');
  p.hline(0, 0, w, '#f0f4f8');
  p.hline(0, 5, w, '#8a96a6');
  for (let x = 0; x < w; x += 8) p.rect(x, 3, 4, 2, (x / 8) % 2 ? '#f2c83a' : '#2a2e36');
  p.px(1, 1, '#e04a3f').px(w - 2, 1, '#9ad65a');
  p.outline(ORBIT_OUT);
  return p;
}

/** Kleiner Satellit mit Solarflügeln (zieht im Hintergrund vorbei) */
export function satellitPix(): Pix {
  const p = new Pix(19, 7);
  p.rect(0, 2, 6, 3, '#3a5aa8').rect(13, 2, 6, 3, '#3a5aa8');
  for (const x of [1, 3, 14, 16]) p.vline(x, 2, 3, '#5a7ad0');
  p.hline(6, 3, 7, '#8a96a6');
  p.rect(7, 1, 5, 5, '#d9b45a').hline(7, 1, 5, '#f2d88a');
  p.px(9, 0, '#c8d2de');
  return p;
}

/** Schwebender Schraubenschlüssel (dreht sich langsam durchs Bild) */
export function wrenchPix(): Pix {
  const p = new Pix(16, 7);
  p.rect(3, 3, 9, 2, '#9aa5b4').hline(3, 3, 9, '#d3dbe5');
  p.rect(0, 1, 4, 5, '#9aa5b4');
  p.g.clearRect(0, 3, 2, 1);
  p.rect(12, 1, 4, 5, '#9aa5b4');
  p.g.clearRect(14, 2, 2, 3);
  p.outline(ORBIT_OUT);
  return p;
}

// ================================================================== Expresszug

/** Kulisse des Expresszugs – kachelbar (Breite 480), damit sie endlos vorbeiziehen kann. far: Himmel + Berge · mid: Herbsthügel · near: Böschung */
export function zugBackdrop(layer: BgLayer = 'all'): Pix {
  const p = new Pix(480, 270);
  const L = bgLayers(layer);
  if (L.far) zugFar(p, !L.mid);
  if (L.mid) zugMid(p, !L.near);
  if (L.near) zugNear(p);
  return p;
}

/** Zeichnet etwas dreimal versetzt (−480, 0, +480), damit die Kachel nahtlos ist */
const wrap = (fn: (dx: number) => void) => [-480, 0, 480].forEach(fn);

function zugFar(p: Pix, fill: boolean) {
  const r = rng(951);
  paintSky(p, 0, 0, 480, 160, ['#6aaad8', '#94c4e4', '#c6dfe8', '#f2dcb0']);
  // Wolken
  for (let i = 0; i < 6; i++) {
    const cx = Math.floor(r() * 480);
    const cy = 20 + Math.floor(r() * 60);
    const s = 0.6 + r() * 0.7;
    wrap((dx) => {
      p.ellipse(dx + cx, cy, 24 * s, 6 * s, '#fbf6ec');
      p.ellipse(dx + cx - 9 * s, cy - 4 * s, 11 * s, 7 * s, '#fbf6ec');
      p.ellipse(dx + cx + 8 * s, cy - 5 * s, 13 * s, 8 * s, '#ffffff');
      p.hline(dx + cx - 20 * s, cy + 5 * s, 40 * s, '#e6dccb');
    });
  }
  // Berge mit Schneekappen
  const tops = ridge(p, 122, 1, '#8197bb', [[2, 14, 0.3], [5, 8, 1.4], [9, 3, 2.2], [23, 1, 0.5]]);
  tops.forEach((t, x) => {
    if (t < 116) p.vline(x, t, Math.min(116 - t, 3 + ((x * 7) % 5)), '#eef2f8');
    if (t < 124 && x % 3 === 0) p.px(x, t + 1, '#a9bad6');
  });
  ridge(p, 140, 1, '#6d86ad', [[3, 7, 1.1], [8, 3, 0.4], [19, 1, 2]]);
  for (let y = 120; y < 150; y++) p.hline(0, y, 480, `rgba(242,220,176,${((y - 120) / 30) * 0.22})`);
  if (fill) p.rect(0, 150, 480, 120, '#6d86ad');
}

/** Herbstbaum: runde Krone mit Licht oben links */
function autumnTree(p: Pix, x: number, y: number, s: number, col: string) {
  p.rect(x - 1, y - 6 * s, 2, 6 * s + 1, '#5a3a24');
  p.ellipse(x + 0.5 * s, y - 9 * s, 6.5 * s, 5 * s, shade(col, 0.72));
  p.ellipse(x - 2.5 * s, y - 10 * s, 4 * s, 3.8 * s, col);
  p.ellipse(x + 2.5 * s, y - 12 * s, 3.8 * s, 3.4 * s, col);
  p.ellipse(x - 1 * s, y - 13.5 * s, 2.8 * s, 2.4 * s, shade(col, 1.22));
}

function zugMid(p: Pix, fill: boolean) {
  const r = rng(952);
  const trees = ['#e0862a', '#c9532c', '#f0c23a', '#8a9a3a', '#b8402a', '#d9a03a'];
  // Hintere Hügel mit Feldern
  const back = ridge(p, 160, 1, '#b4a44e', [[2, 9, 0.7], [5, 4, 2.1], [11, 1.5, 0.4]]);
  for (let x = 0; x < 480; x++) {
    for (let y = back[x] + 6; y < 200; y += 9) p.px(x, y + Math.round(Math.sin(x / 30) * 2), '#a2923e');
  }
  // Dorf mit Kirche auf dem Hügel
  const vx = 300;
  wrap((dx) => {
    const by = back[vx] + 2;
    for (let i = 0; i < 4; i++) {
      const hx = dx + vx - 30 + i * 16;
      p.rect(hx, by - 8, 11, 8, '#efe6d2').rect(hx - 1, by - 12, 13, 4, '#b8402a').rect(hx + 1, by - 14, 9, 2, '#b8402a');
      p.rect(hx + 3, by - 6, 2, 3, '#5a4a3a');
    }
    p.rect(dx + vx + 36, by - 18, 8, 18, '#efe6d2').rect(dx + vx + 37, by - 26, 6, 8, '#5a6a8a').px(dx + vx + 40, by - 28, '#5a6a8a');
    p.px(dx + vx + 40, by - 30, '#e8c23a');
  });
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(r() * 480);
    const col = trees[Math.floor(r() * trees.length)];
    wrap((dx) => autumnTree(p, dx + x, back[x] + 4 + Math.floor(r() * 4), 0.8, col));
  }
  // Vordere Hügel, dicht bewaldet
  const front = ridge(p, 188, 1, '#7f8a38', [[3, 6, 1.9], [7, 3, 0.2], [13, 1.2, 1.1]]);
  for (let i = 0; i < 34; i++) {
    const x = Math.floor(r() * 480);
    const col = trees[Math.floor(r() * trees.length)];
    const s = 1 + r() * 0.5;
    wrap((dx) => autumnTree(p, dx + x, front[x] + 6, s, col));
  }
  if (fill) p.rect(0, 200, 480, 70, '#6f7a30');
}

function zugNear(p: Pix) {
  const r = rng(953);
  // Böschung, Büsche, Zaun und ein Telegrafenmast pro Kachel (Drähte hängen zum nächsten)
  ridge(p, 222, 1, '#5f6a2a', [[4, 2, 0.4], [9, 1, 1.3]]);
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(r() * 480);
    const col = ['#4d5a22', '#c86a2a', '#8a7a2a', '#a8402a'][i % 4];
    wrap((dx) => {
      p.ellipse(dx + x, 224 + r() * 4, 7 + r() * 5, 5 + r() * 2, shade(col, 0.85));
      p.ellipse(dx + x - 2, 222 + r() * 3, 4 + r() * 3, 3, col);
    });
  }
  for (let x = 0; x < 480; x += 24) p.rect(x, 216, 2, 12, '#6a4a2e').px(x, 216, '#8a6a46');
  p.hline(0, 219, 480, '#8a8070').hline(0, 224, 480, '#8a8070');
  p.rect(0, 236, 480, 34, '#8a8278');
  for (let i = 0; i < 200; i++) p.px(Math.floor(r() * 480), 236 + Math.floor(r() * 34), r() < 0.5 ? '#a49c90' : '#6e675e');
  // Mast mit Querträger und zwei Drähten
  const mx = 60;
  wrap((dx) => {
    p.rect(dx + mx, 120, 3, 110, '#5a3e28').vline(dx + mx, 120, 110, '#7a5a3a');
    p.rect(dx + mx - 8, 124, 19, 2, '#5a3e28');
    p.rect(dx + mx - 7, 121, 2, 3, '#e8e2d4').rect(dx + mx + 8, 121, 2, 3, '#e8e2d4');
    for (const [ox, oy] of [[-6, 121], [9, 121]]) {
      for (let x = 0; x <= 480; x++) {
        const t = x / 480;
        p.px(dx + mx + ox + x, oy + Math.round(Math.sin(t * Math.PI) * 26), '#3a2f28');
      }
    }
  });
}

/** Dampfwolke der Lok (weich, ohne Kontur) */
export function steamPix(): Pix {
  const p = new Pix(18, 12);
  p.ellipse(9, 7, 8, 4.5, '#d9d4cc');
  p.ellipse(6, 5, 5, 4, '#f4f1ec');
  p.ellipse(11.5, 4.5, 5.5, 4, '#ffffff');
  p.hline(3, 10, 12, '#bdb6ac');
  return p;
}

/** Personenwagen (Hauptbühne): Dach mit Rippen, grüner Wagenkasten, erleuchtete Fenster, Drehgestelle */
export function waggonPix(w: number, h: number): Pix {
  const H = h + 20;
  const p = new Pix(w, H);
  const r = rng(954);
  // Untergestell und Drehgestelle
  p.rect(6, h, w - 12, 6, '#26262c');
  for (const wx of [26, 46, w - 46, w - 26]) {
    p.disc(wx, h + 12, 7, '#3a3a42');
    p.disc(wx, h + 12, 5, '#5a5a64');
    p.disc(wx, h + 12, 2, '#a8a8b0');
    p.px(wx, h + 7, '#c8c8d0');
  }
  for (const bx of [18, w - 54]) p.rect(bx, h + 8, 36, 4, '#202026');
  // Wagenkasten
  p.rect(0, 7, w, h - 7, '#2f6b4a');
  p.rect(0, 11, w, 14, '#efe2c0');
  p.hline(0, 11, w, '#fff4dc');
  p.hline(0, 27, w, '#d9b45a');
  for (let x = 4; x < w; x += 12) p.px(x, h - 3, '#4a8a66');
  // Fenster
  for (let x = 24; x < w - 30; x += 22) {
    p.rect(x, 13, 15, 10, '#3a3020');
    p.rect(x + 1, 14, 13, 8, '#ffe39a');
    p.rect(x + 1, 14, 13, 2, '#fff3c8');
    if (r() < 0.5) p.rect(x + 4 + Math.floor(r() * 6), 17, 4, 5, '#6a4a3a').rect(x + 5 + Math.floor(r() * 4), 16, 2, 1, '#6a4a3a');
  }
  // Türen an den Enden
  for (const dx of [4, w - 16]) {
    p.rect(dx, 9, 12, h - 10, '#28603f');
    p.rect(dx + 3, 13, 6, 8, '#ffe39a');
    p.vline(dx + 10, 19, 4, '#d9b45a');
  }
  // Dach
  p.rect(0, 2, w, 5, '#5c626b');
  p.rect(2, 0, w - 4, 2, '#5c626b');
  p.hline(2, 0, w - 4, '#a9afb8');
  p.hline(0, 2, w, '#8c929b');
  for (let x = 14; x < w - 8; x += 16) p.vline(x, 1, 5, '#4a4f57');
  p.hline(0, 6, w, '#3a3e45');
  p.outline(C.outline);
  return p;
}

/** Höhe der Stromabnehmer-Arme (Bügel bis Wagendach) */
export const ABNEHMER_ARM = 46;

/** Stromabnehmer: Schleifleiste oben (die Plattform), Scherenarm, Isolatoren auf dem Dach */
export function abnehmerPix(w: number): Pix {
  const A = ABNEHMER_ARM;
  const p = new Pix(w, 5 + A);
  const cx = Math.round(w / 2);
  // Arm: oben Mitte → Knie rechts → Fuß links
  chainLine(p, cx - 3, 5, cx + 13, 5 + A / 2, '#6a707c', '#4a4f58');
  chainLine(p, cx + 13, 5 + A / 2, cx - 9, A - 1, '#6a707c', '#4a4f58');
  p.disc(cx + 14, 6 + A / 2, 2, '#3a3e45');
  // Fuß mit Isolatoren
  p.rect(cx - 16, A, 32, 5, '#3a3e45');
  for (const ix of [cx - 14, cx + 10]) for (let k = 0; k < 3; k++) p.rect(ix, A - 4 + k * 2, 4, 1, '#ece6d6');
  // Schleifleiste mit Hörnern
  p.rect(2, 0, w - 4, 2, '#d08a44');
  p.hline(2, 0, w - 4, '#f2b878');
  p.rect(2, 2, w - 4, 3, '#3a3f48');
  p.rect(0, 2, 2, 3, '#3a3f48').rect(w - 2, 2, 2, 3, '#3a3f48');
  p.px(0, 5, '#3a3f48').px(w - 1, 5, '#3a3f48');
  p.outline(C.outline);
  return p;
}

/** Doppeldecker, der neben dem Zug herfliegt: obere Tragfläche = Plattform (Textur ist 28 px breiter, Fläche ab x 14) */
export function fliegerPix(w: number): Pix {
  const p = new Pix(w + 30, 34);
  const o = 14;
  // Rumpf
  p.rect(6, 10, w + 14, 9, '#efe2c0');
  p.hline(6, 10, w + 14, '#fff4dc');
  p.hline(6, 14, w + 14, '#d8433a');
  p.hline(6, 18, w + 14, '#c9b48a');
  // Leitwerk hinten links
  p.rect(2, 2, 7, 9, '#d8433a').hline(2, 2, 7, '#f07a6a');
  p.rect(0, 12, 12, 3, '#c23a32');
  // Motorhaube vorn rechts
  p.rect(w + 18, 8, 6, 13, '#8a8a94');
  p.vline(w + 19, 9, 11, '#b4b4be');
  // Pilot mit Brille und Schal
  const px = o + Math.round(w * 0.55);
  p.rect(px, 6, 6, 5, '#6a3e24');
  p.rect(px + 1, 7, 4, 2, '#7fd4ff');
  p.rect(px - 7, 9, 7, 2, '#f4efe2');
  // Untere Tragfläche, Streben
  p.rect(o + 6, 21, w - 12, 4, '#c23a32');
  p.hline(o + 6, 21, w - 12, '#e2564c');
  for (const sx of [o + 9, o + w - 11]) p.rect(sx, 5, 2, 16, '#6a4a2a');
  // Fahrwerk
  for (const wx of [o + Math.round(w * 0.4), o + Math.round(w * 0.6)]) {
    p.vline(wx, 25, 4, '#4a4a52');
    p.disc(wx, 30, 3, '#2a2a30');
    p.px(wx, 30, '#8a8a92');
  }
  // Obere Tragfläche (die Plattform)
  p.rect(o, 0, w, 5, '#d8433a');
  p.hline(o + 1, 0, w - 2, '#f07a6a');
  p.hline(o, 4, w, '#a82e28');
  for (let x = o + 8; x < o + w - 4; x += 9) p.vline(x, 1, 3, '#b8322c');
  p.outline(C.outline);
  // Propeller als Unschärfe (nach der Kontur)
  p.ellipse(w + 26, 14, 1.6, 12, 'rgba(225,225,230,0.55)');
  p.rect(w + 25, 12, 3, 4, '#3a3a42');
  return p;
}

// ================================================================== Vulkanschmiede

const SCHMIEDE_OUT = '#1a0b08';

/** Kulisse der Vulkanschmiede – far: glühende Höhle, Lavafälle · mid: Basaltsäulen, Esse · near: Lavasee */
export function schmiedeBackdrop(layer: BgLayer = 'all'): Pix {
  const p = new Pix(480, 270);
  const L = bgLayers(layer);
  if (L.far) schmiedeFar(p, !L.mid);
  if (L.mid) schmiedeMid(p);
  if (L.near) paintLava(p, 0, 214, 480, 56, 961);
  return p;
}

/** Lavafläche: helle Adern, dunkle Kruste, leuchtende Oberkante */
export function paintLava(p: Pix, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  for (let j = 0; j < h; j++) p.hline(x, y + j, w, j < 3 ? '#ffd26a' : j < 10 ? '#ff9a2a' : '#f2741c');
  for (let i = 0; i < (w * h) / 90; i++) {
    const cx = x + r() * w;
    const cy = y + 6 + r() * (h - 6);
    p.ellipse(cx, cy, 4 + r() * 9, 1.5 + r() * 2, r() < 0.5 ? '#a8361a' : '#7a2410');
  }
  for (let i = 0; i < (w * h) / 50; i++) p.hline(x + r() * w, y + 4 + r() * (h - 4), 3 + r() * 7, r() < 0.6 ? '#ffc34a' : '#ffe08a');
}

function schmiedeFar(p: Pix, fill: boolean) {
  const r = rng(962);
  paintSky(p, 0, 0, 480, 270, ['#2a0e0c', '#4a1812', '#76281a', '#b4481e', '#e87a2c']);
  // Rauch unter der Höhlendecke
  for (let i = 0; i < 30; i++) p.ellipse(r() * 480, 22 + r() * 34, 10 + r() * 18, 3 + r() * 4, 'rgba(36,14,10,0.3)');
  // Felsdecke mit Zapfen, von unten angeglüht
  for (let x = 0; x < 480; x++) {
    const len = Math.round(16 + Math.max(-4, Math.sin(x * 0.21) * 9 + Math.sin(x * 0.057 + 1) * 8 + Math.sin(x * 0.63) * 2));
    p.vline(x, 0, len, '#2a100c');
    p.px(x, len, '#6e2a16');
  }
  // Ferne Lavafälle
  for (const [lx, w] of [[64, 9], [418, 7]]) {
    p.rect(lx - 3, 30, w + 6, 190, 'rgba(255,140,40,0.18)');
    for (let y = 30; y < 220; y++) {
      const wob = Math.round(Math.sin(y / 9 + lx) * 1.2);
      p.hline(lx + wob, y, w, '#ff9a2a');
      p.hline(lx + wob + 2, y, w - 4, (y >> 2) % 3 ? '#ffd26a' : '#ffc34a');
    }
  }
  // Ferne Felsrücken mit Glutkante
  const tops = ridge(p, 182, 1, '#3e160e', [[2, 12, 0.6], [5, 6, 2.2], [13, 2, 1.1]]);
  tops.forEach((t, x) => p.px(x, t, '#b4481e'));
  if (fill) p.rect(0, 200, 480, 70, '#3e160e');
}

/** Basaltsäulen-Gruppe (sechseckige Köpfe, Glutadern) */
function basaltCluster(p: Pix, x0: number, w: number, seed: number, lightLeft: boolean) {
  const r = rng(seed);
  for (let x = x0; x < x0 + w; x += 12) {
    const top = 30 + Math.floor(r() * 120);
    const cw = 11;
    p.rect(x, top, cw, 270 - top, '#3a2a28');
    p.vline(lightLeft ? x : x + cw - 1, top, 270 - top, '#6a4a40');
    p.vline(lightLeft ? x + cw - 1 : x, top, 270 - top, '#2a1c1a');
    p.rect(x + 1, top - 2, cw - 2, 3, '#5a4440');
    p.hline(x + 2, top - 3, cw - 4, '#7a5a50');
    // Glutadern
    if (r() < 0.6) {
      let gx = x + 3 + Math.floor(r() * 5);
      for (let y = top + 10 + Math.floor(r() * 30); y < 270; y += 2) {
        gx += r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0;
        p.rect(Math.max(x + 1, Math.min(x + cw - 2, gx)), y, 1, 2, y % 6 ? '#e8642a' : '#ffb347');
      }
    }
  }
}

function schmiedeMid(p: Pix) {
  // Esse hinter der Bühne: gemauerter Bogen mit glühendem Schlund
  const cx = 240;
  for (let y = 112; y < 214; y++) {
    const half = y < 140 ? Math.sqrt(Math.max(0, 1 - ((140 - y) / 28) ** 2)) * 70 : 70;
    p.hline(cx - half, y, half * 2, '#4a2c24');
  }
  for (let y = 114; y < 214; y += 6) for (let x = cx - 70 + (((y / 6) | 0) % 2) * 5; x < cx + 70; x += 10) p.px(x, y, '#3a2018');
  for (let y = 128; y < 214; y++) {
    const half = y < 150 ? Math.sqrt(Math.max(0, 1 - ((150 - y) / 22) ** 2)) * 50 : 50;
    const t = (y - 128) / 86;
    p.hline(cx - half, y, half * 2, t < 0.15 ? '#c8501e' : t < 0.4 ? '#f08a2e' : '#ffb24a');
  }
  // Glutstücke im Schlund
  const r = rng(963);
  for (let i = 0; i < 40; i++) p.rect(cx - 44 + r() * 88, 190 + r() * 20, 3, 2, r() < 0.5 ? '#ffe08a' : '#e0502a');
  // Rauchabzug über der Esse
  p.rect(cx - 16, 0, 32, 114, '#3a2420');
  p.vline(cx - 16, 0, 114, '#5a3a30').vline(cx + 15, 0, 114, '#22140f');
  for (let y = 6; y < 114; y += 8) p.hline(cx - 16, y, 32, '#2e1c18');
  // Basaltsäulen links und rechts
  basaltCluster(p, -2, 76, 964, false);
  basaltCluster(p, 406, 76, 965, true);
  // Amboss auf einem Sims rechts
  p.rect(424, 132, 44, 4, '#4a3632').hline(424, 132, 44, '#7a5a50');
  p.rect(436, 122, 22, 5, '#4a4a54').rect(432, 122, 6, 3, '#4a4a54').rect(442, 127, 10, 5, '#3a3a42');
  p.hline(436, 122, 22, '#8a8a96');
}

/** Schmiedeblock (Hauptbühne): genietete Stahlplatte auf Basaltsäulen mit Glutadern, unten im Lavaschein */
export function basaltPix(w: number, h: number): Pix {
  const H = h + 26;
  const p = new Pix(w, H);
  const r = rng(966);
  for (let x = 0, i = 0; x < w; x += 14, i++) {
    const cw = Math.min(14, w - x);
    p.rect(x, 4, cw, H - 4, i % 2 ? '#3e2e2c' : '#4a3836');
    p.vline(x, 4, H - 4, '#5c4642');
    p.vline(x + cw - 1, 4, H - 4, '#2a1e1c');
    // Glutadern in manchen Säulen
    if (r() < 0.45) {
      let gx = x + 4 + Math.floor(r() * 6);
      for (let y = 8 + Math.floor(r() * 8); y < H; y += 2) {
        gx += r() < 0.35 ? (r() < 0.5 ? -1 : 1) : 0;
        const cx2 = Math.max(x + 2, Math.min(x + cw - 3, gx));
        p.rect(cx2, y, 1, 2, '#ff8a2a');
        if (y % 4 === 0) p.px(cx2, y, '#ffd26a');
      }
    }
  }
  // Eisenband mit Nieten
  p.rect(0, 12, w, 3, '#55555e');
  for (let x = 6; x < w; x += 18) p.px(x, 13, '#9a9aa6');
  // Stahlplatte oben
  p.rect(0, 0, w, 5, '#6e6e78');
  p.hline(0, 0, w, '#a6a6b2');
  p.hline(0, 4, w, '#45454d');
  for (let x = 5; x < w; x += 20) p.px(x, 2, '#3a3a42').px(x + 1, 2, '#8a8a96');
  // Unten von der Lava angestrahlt
  p.overlayOn(() => {
    for (let y = h; y < H; y++) p.hline(0, y, w, `rgba(255,120,30,${((y - h) / (H - h)) * 0.55})`);
  });
  p.outline(SCHMIEDE_OUT);
  return p;
}

/** Kettenlänge über den Gittern */
export const GITTER_CHAIN = 170;

/** Rost-Gitter an zwei Ketten, Unterkante glüht */
export function gitterPix(w: number): Pix {
  const R = GITTER_CHAIN;
  const p = new Pix(w, R + 7);
  for (const x of [3, w - 6]) chain(p, x, 0, R, '#7a7a86', '#3a3a44');
  p.rect(0, R, w, 5, '#4a4a54');
  p.hline(0, R, w, '#8a8a96');
  for (let x = 3; x < w - 3; x += 4) p.rect(x, R + 1, 2, 3, '#1e1e24');
  p.hline(0, R + 4, w, '#e8642a');
  p.outline(SCHMIEDE_OUT);
  p.hline(2, R + 6, w - 4, 'rgba(255,140,40,0.4)');
  return p;
}

/** Seillänge über der Gießpfanne */
export const TIEGEL_CABLE = 140;

/** Gießpfanne am Kranhaken: Deckel = Plattform, Pfanne darunter mit glühendem Ausguss */
export function tiegelPix(w: number): Pix {
  const R = TIEGEL_CABLE;
  const p = new Pix(w + 8, R + 22);
  const hook = R - 26;
  // Stahlseil und Haken
  p.rect(w / 2 - 1, 0, 2, hook - 4, '#4a4a54');
  for (let y = 0; y < hook - 4; y += 3) p.px(w / 2 - 1, y, '#7a7a86');
  p.rect(w / 2 - 4, hook - 6, 8, 5, '#c8a030').hline(w / 2 - 4, hook - 6, 8, '#f0c848');
  chainLine(p, 3, R, w / 2 - 3, hook, '#7a7a86', '#3a3a44');
  chainLine(p, w - 5, R, w / 2 + 1, hook, '#7a7a86', '#3a3a44');
  // Pfanne
  for (let i = 0; i < 15; i++) p.hline(3 + i * 0.7, R + 6 + i, w - 6 - i * 1.4, i % 5 === 2 ? '#2e2e36' : '#3e3e48');
  p.vline(4, R + 6, 6, '#5a5a66');
  // Ausguss mit Glut
  p.rect(w - 3, R + 6, 6, 4, '#3e3e48');
  p.rect(w + 2, R + 7, 3, 3, '#ff8a2a').px(w + 3, R + 10, '#ffd26a').px(w + 3, R + 12, '#ff8a2a');
  // Deckel (Plattform)
  p.rect(0, R, w, 6, '#5a5a64');
  p.hline(0, R, w, '#9a9aa6');
  p.hline(0, R + 5, w, '#34343c');
  for (let x = 4; x < w; x += 10) p.px(x, R + 3, '#2a2a30');
  p.outline(SCHMIEDE_OUT);
  return p;
}

// ================================================================== Items („Knarren“) & Spezial-Requisiten

/** Blaster: comichafte Strahlenpistole (Lauf zeigt nach rechts) */
export function blasterPix(): Pix {
  const p = new Pix(15, 10);
  // Griff (schräg nach hinten)
  p.rect(3, 5, 3, 3, '#5a5560').rect(2, 7, 3, 3, '#5a5560');
  p.px(4, 6, '#7f7b8a');
  // Kugeliger Tank hinten, Lauf nach vorn
  p.disc(4.5, 3.5, 3.6, '#e0503f');
  p.rect(7, 2, 5, 3, '#e0503f');
  p.overlayOn(() => {
    p.hline(2, 1, 5, '#f08a7e').hline(7, 2, 5, '#f08a7e');
    p.px(3, 2, '#fff4d6');
    p.hline(1, 5, 11, '#a8342a').hline(2, 6, 4, '#a8342a');
    // Goldene Ringe am Lauf
    p.vline(8, 2, 3, '#ffd25e').vline(10, 2, 3, '#ffd25e');
  });
  // Strahler vorne
  p.rect(12, 1, 2, 5, '#7fd4ff');
  p.vline(13, 2, 3, '#eaf8ff');
  p.outline(C.outline);
  return p;
}

/** Raketenwerfer: dickes Rohr mit Warnstreifen, vorne guckt die Rakete raus */
export function werferPix(): Pix {
  const p = new Pix(21, 10);
  // Visier oben, Griff unten
  p.rect(9, 1, 3, 2, '#3a3a40');
  p.rect(7, 7, 2, 3, '#3a3a40').rect(12, 7, 2, 2, '#3a3a40');
  // Rohr
  p.rect(2, 3, 16, 4, '#5f8a3a');
  p.rect(0, 2, 3, 6, '#3f6a26');
  p.rect(17, 2, 2, 6, '#3f6a26');
  p.overlayOn(() => {
    p.hline(3, 3, 14, '#86b05a');
    p.hline(3, 6, 14, '#3f6a26');
    // Warnstreifen
    for (let x = 4; x < 8; x++) p.vline(x, 3, 4, x % 2 ? '#ffd25e' : '#2d1b12');
  });
  // Raketenspitze vorne
  p.rect(19, 3, 1, 4, '#e0503f').rect(20, 4, 1, 2, '#e0503f');
  p.outline(C.outline);
  return p;
}

/** Granate: olivgrün mit Rillen, Bügel und Ring */
export function granatePix(): Pix {
  const p = new Pix(10, 12);
  p.ellipse(5, 7.5, 4, 4.3, '#5f8a3a');
  p.overlayOn(() => {
    p.hline(0, 6, 10, '#3f6a26').hline(0, 9, 10, '#3f6a26');
    p.vline(3, 3, 9, '#3f6a26').vline(6, 3, 9, '#3f6a26');
    p.px(2, 5, '#9ad65a').px(4, 4, '#86b05a');
  });
  // Zünderkappe + Bügel
  p.rect(4, 2, 3, 2, '#a7a39a');
  p.px(5, 2, '#cfcbc1');
  p.rect(7, 2, 1, 4, '#cfcbc1').px(6, 1, '#cfcbc1');
  // Abzugsring
  p.px(2, 0, '#dfe9ee').px(1, 1, '#dfe9ee').px(3, 1, '#dfe9ee').px(2, 2, '#dfe9ee');
  p.outline(C.outline);
  return p;
}

/** Medikit: weißer Koffer mit rotem Kreuz */
export function medikitPix(): Pix {
  const p = new Pix(13, 11);
  // Griff
  p.rect(4, 0, 5, 2, '#7f7b73');
  p.g.clearRect(5, 1, 3, 1);
  // Koffer
  p.rect(0, 2, 13, 9, '#f4efe2');
  p.overlayOn(() => {
    p.hline(0, 2, 13, '#ffffff');
    p.hline(0, 10, 13, '#c9c2b4');
  });
  p.rect(5, 3, 3, 7, '#e0503f').rect(3, 5, 7, 3, '#e0503f');
  p.px(5, 3, '#f08a7e').px(3, 5, '#f08a7e');
  p.outline(C.outline);
  return p;
}

/** Laserschuss (fliegt nach rechts): pinker Strahl mit hellem Kern, ohne Kontur (leuchtet) */
export function laserPix(): Pix {
  const p = new Pix(14, 4);
  // Schein nach vorn dicker, Schweif hinten dünn
  p.rect(5, 0, 9, 1, 'rgba(255,61,110,0.5)').rect(5, 3, 9, 1, 'rgba(255,61,110,0.5)');
  p.rect(0, 1, 14, 2, '#ff3d6e');
  p.hline(3, 1, 11, '#ffd0de');
  p.hline(8, 2, 6, '#ffffff');
  return p;
}

/** Rakete (fliegt nach rechts): rote Spitze, Leitwerk hinten */
export function raketePix(): Pix {
  const p = new Pix(14, 8);
  // Leitwerk
  p.rect(1, 1, 3, 1, '#e0503f').rect(1, 6, 3, 1, '#e0503f').rect(2, 0, 1, 1, '#e0503f').rect(2, 7, 1, 1, '#e0503f');
  // Rumpf
  p.rect(1, 2, 9, 4, '#dfe9ee');
  p.rect(0, 3, 1, 2, '#7f7b73');
  p.overlayOn(() => {
    p.hline(1, 2, 9, '#ffffff');
    p.hline(1, 5, 9, '#a7a39a');
    p.vline(6, 2, 4, '#e0503f');
  });
  // Spitze
  p.rect(10, 2, 2, 4, '#e0503f').rect(12, 3, 1, 2, '#e0503f');
  p.px(10, 2, '#f08a7e');
  p.outline(C.outline);
  return p;
}

export function flipflopPix(): Pix {
  const p = new Pix(13, 7);
  p.ellipse(6.5, 4.5, 6, 2.2, '#f07aa8');
  p.rect(1, 5, 11, 1, '#c9467e');
  p.rect(5, 1, 1, 3, '#f2c33a').rect(6, 0, 2, 1, '#f2c33a').rect(8, 1, 1, 3, '#f2c33a');
  p.outline(C.outline);
  return p;
}

export function matratzePix(): Pix {
  const p = new Pix(30, 8);
  p.rect(1, 1, 28, 6, '#3f8fe0');
  p.overlayOn(() => {
    for (let x = 1; x < 30; x += 6) p.rect(x, 1, 3, 6, '#f4efe2');
    p.hline(1, 1, 28, 'rgba(255,255,255,0.6)');
  });
  p.rect(1, 1, 6, 6, '#f07aa8');
  p.outline(C.outline);
  return p;
}

export function wasserpistolePix(): Pix {
  const p = new Pix(13, 9);
  p.rect(1, 1, 10, 4, '#f0973a');
  p.rect(10, 2, 3, 2, '#2fb5a5');
  p.rect(2, 4, 3, 4, '#f0973a');
  p.ellipse(7, 0.8, 2, 1.4, '#3f8fe0');
  p.outline(C.outline);
  return p;
}

export function schirmPix(): Pix {
  const p = new Pix(24, 22);
  for (let y = 1; y <= 9; y++) {
    const half = Math.round(Math.sqrt(Math.max(0, 1 - ((9 - y) / 8.5) ** 2)) * 11);
    for (let x = 12 - half; x <= 12 + half; x++) p.px(x, y, Math.floor((x + 1) / 4) % 2 ? '#e0503f' : '#fdf7ea');
  }
  p.vline(12, 9, 12, '#a59e8f');
  p.rect(10, 20, 3, 1, '#a59e8f');
  p.outline(C.outline);
  return p;
}

export function cocktailGlassPix(): Pix {
  const p = new Pix(9, 12);
  p.map(0, 0, ['.......y.', 'ggggggg..', '.ppppp...', '..pPp....', '...p.....', '...w.....', '...w.....', '.wwwww...'], {
    y: C.gold,
    g: '#c9f0ff',
    p: C.pink,
    P: '#ff9fc4',
    w: '#e8f6ff',
  });
  p.outline(C.outline);
  return p;
}

/** Schwimmring zum Wiedereinstieg */
export function ringPix(): Pix {
  const p = new Pix(30, 12);
  p.ellipse(15, 6, 14, 5, '#e0503f');
  p.overlayOn(() => {
    for (let x = 0; x < 30; x += 8) p.rect(x, 0, 4, 12, '#fdf7ea');
  });
  p.ellipse(15, 5, 7, 2, 'rgba(0,0,0,0)');
  p.g.clearRect(9, 4, 12, 3);
  p.outline(C.outline);
  return p;
}
