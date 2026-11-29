import { C } from './palette';
import { Pix, rng, shade } from './pix';
import type { UbootMap } from '../../shared/uboot';

/**
 * Pixel-Art für die U-Boot-Jagd: offener Ozean von oben (der TV zeigt nur die Oberfläche), Riffe unter Wasser,
 * Wellen-Kachel zum Darüberschieben und das auftauchende U-Boot (heil am Ende bzw. als Wrack).
 */

/** Tiefer Ozean: dunkles Blau mit Dünungs-Streifen und kleinen Wellenkämmen */
export function paintUbootSea(p: Pix, w: number, h: number) {
  const r = rng(9191);
  const bands = ['#123a5e', '#143f64', '#15446a', '#174a70', '#184e75', '#1a5279'];
  for (let y = 0; y < h; y++) {
    // leicht schräge Dünung
    for (let x = 0; x < w; x += 8) {
      const k = Math.floor(((y + Math.sin((x + y * 0.4) / 37) * 6) / h) * bands.length);
      p.rect(x, y, 8, 1, bands[Math.max(0, Math.min(bands.length - 1, k))]);
    }
  }
  // Tiefe Flecken (Schatten im Wasser)
  for (let i = 0; i < 30; i++) p.ellipse(r() * w, r() * h, 14 + r() * 30, 5 + r() * 9, 'rgba(6,22,44,0.22)');
  // Wellenkämme
  for (let i = 0; i < (w * h) / 70; i++) {
    const x = Math.floor(r() * w);
    const y = Math.floor(r() * h);
    const len = 2 + Math.floor(r() * 5);
    p.hline(x, y, len, r() < 0.6 ? '#2a6a98' : '#3a7fae');
    if (r() < 0.2) p.hline(x + 1, y - 1, Math.max(1, len - 2), '#6fb0d8');
  }
}

/**
 * Riffe der Karte (Welt → Bildschirm über `s`, `ox`, `oy`): hellere Flachwasser-Höfe, darin dunkle Felsen, einzelne
 * Spitzen ragen mit Gischtrand aus dem Wasser – so kann man Wellenringe am TV mit dem Sonar am Handy abgleichen.
 */
export function paintUbootReefs(map: UbootMap, s: number, ox: number, oy: number): Pix {
  const p = new Pix(480, 270);
  const r = rng(map.rocks.length * 31 + Math.round(map.w));
  const X = (x: number) => ox + x * s;
  const Y = (y: number) => oy + y * s;
  for (const k of map.rocks) p.disc(X(k.x), Y(k.y), (k.r + 9) * s, 'rgba(40,150,170,0.18)');
  for (const k of map.rocks) p.disc(X(k.x), Y(k.y), (k.r + 4) * s, 'rgba(70,190,190,0.28)');
  for (const k of map.rocks) {
    p.disc(X(k.x), Y(k.y), k.r * s, '#2b5c5a');
    p.disc(X(k.x) - k.r * s * 0.2, Y(k.y) - k.r * s * 0.2, k.r * s * 0.7, '#356e66');
    p.speckle(X(k.x) - k.r * s * 0.6, Y(k.y) - k.r * s * 0.6, k.r * s * 1.2, k.r * s * 1.2, '#22504e', Math.round(k.r * 1.5), r, 2);
  }
  // Felsspitzen über Wasser (bei größeren Felsen)
  for (const k of map.rocks) {
    if (k.r < 10) continue;
    const tx = X(k.x) + (r() - 0.5) * k.r * s * 0.6;
    const ty = Y(k.y) + (r() - 0.5) * k.r * s * 0.6;
    const tr = 2 + k.r * s * 0.18;
    p.disc(tx, ty + 1, tr + 2, 'rgba(234,248,255,0.55)');
    p.disc(tx, ty, tr, C.stoneDark);
    p.disc(tx - 1, ty - 1, Math.max(1, tr - 1.5), C.stone);
    p.px(tx - 1, ty - 2, C.stoneLight);
  }
  return p;
}

/** Wellen-Kachel (transparent): helle Kämme, wird als TileSprite langsam über den Ozean geschoben */
export function ubootWaveTile(seed: number, light: string): Pix {
  const p = new Pix(96, 48);
  const r = rng(seed);
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(r() * 96);
    const y = Math.floor(r() * 48);
    const len = 3 + Math.floor(r() * 7);
    p.hline(x, y, len, light);
    if (r() < 0.4) p.hline(x + 1, y + 1, Math.max(1, len - 3), shade(light, 0.8));
  }
  return p;
}

/**
 * U-Boot von oben (Bug nach rechts), 30 × 12: Rumpf in Spielerfarbe, Turm in der Mitte.
 * `broken`: Wrack – in der Mitte geknickt, Loch, Rußflecken, Ölfilm.
 */
export function ubootHull(color: string, broken = false): Pix {
  const p = new Pix(32, 14);
  const dark = shade(color, 0.55);
  const mid = shade(color, broken ? 0.6 : 0.8);
  const light = shade(color, 1.25);
  // Rumpf: lange Kapsel (Wrack: in der Mitte geknickt)
  if (broken) {
    p.ellipse(9, 6, 8, 3.6, mid);
    p.ellipse(23, 8, 8, 3.6, mid);
    p.rect(14, 5, 4, 4, dark);
  } else {
    p.ellipse(16, 7, 14, 4, mid);
  }
  p.overlayOn(() => {
    p.hline(3, broken ? 4 : 5, 26, light);
    p.hline(3, 9, 26, dark);
  });
  // Turm
  const tx = broken ? 20 : 14;
  const ty = broken ? 6 : 5;
  p.rect(tx, ty, 5, 4, dark);
  p.rect(tx + 1, ty, 3, 1, light);
  p.px(tx + 2, ty - 1, C.stoneLight);
  if (broken) {
    // Loch, Ruß, Glut
    p.disc(8, 6, 1.6, '#14101f');
    p.px(5, 5, C.outline).px(11, 7, C.outline).px(26, 9, C.outline).px(24, 6, C.outline);
    p.px(15, 4, '#f0973a').px(16, 9, '#e0503f');
  } else {
    p.px(29, 6, C.foam).px(29, 7, C.foam);
  }
  p.outline(C.outline);
  if (!broken) return p;
  // Ölfilm unter dem Wrack
  const out = new Pix(36, 18);
  out.ellipse(18, 10, 17, 6.5, 'rgba(20,16,30,0.45)');
  out.ellipse(14, 11, 9, 3.5, 'rgba(120,90,160,0.25)');
  out.draw(p, 2, 2);
  return out;
}
