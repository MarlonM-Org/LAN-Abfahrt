/**
 * Flunkyball-Kulisse: Festival-Zeltplatz bei tief stehender Abendsonne.
 * Hinten Abendhimmel mit Sonne, Bühne und Baumreihe, davor Bauzaun mit Planen und Wimpelkette,
 * bunte Kuppelzelte, ein Pavillon mit Ausschank, Bäume im Gegenlicht mit langen Schatten,
 * vorne eine Bierzeltgarnitur. Die Geometrie (Wurfzonen, Flasche) kommt aus `shared/flunky.ts` –
 * hier wird nur gemalt.
 *
 * Bewegte Teile (Wimpel, Fahne, Glühbirnen der Lichterkette) legt `FlunkyScene` als eigene Sprites
 * an; ihre Positionen kommen von `parkBunting()`, `parkLights()` und `PARK_FLAG`, damit Schnur,
 * Draht und Mast im Hintergrund genau dazu passen.
 */
import type { Point, Team } from '../../shared/types';
import { BOTTLE, FLUNKY, THROW_SPOT, WORLD, fwd } from '../../shared/flunky';
import { C } from './palette';
import { Pix, rng, shade } from './pix';
import { paintSky } from './ground';

const W = WORLD.W;
const H = WORLD.H;

/** Rasenkante hinten (darüber Bauzaun, Bäume, Himmel) */
const LAWN_Y = 100;
/** Abendsonne (Mitte) – steht tief über der Baumreihe hinter dem Zeltplatz */
export const PARK_SUN: Point = { x: 352, y: 86 };
/** Bauzaun: Oberkante (Wimpelschnur) und Fußlinie */
const FENCE_TOP = 86;
const FENCE_FOOT = 103;
const FENCE_STEP = 30;
/** Pavillon (Fußpunkt Mitte) */
const PAVILION: Point = { x: 240, y: 118 };
/** Bäume links/rechts (Fußpunkt) */
const TREES: [number, number, number, boolean][] = [
  [22, 130, 3, false],
  [460, 136, 8, true],
];
/** Mast mit Fahne bei den linken Zelten (Fußpunkt) – die Fahne selbst weht als Sprite */
export const PARK_FLAG: Point = { x: 176, y: 110 };
export const PARK_FLAG_H = 30;

const OUT = C.outline;
const GRASS = {
  gold: '#a9c64e',
  sun: '#8cbc43',
  light: '#6fae3c',
  base: '#5a9e35',
  deep: '#4a8e30',
  dark: '#3c7a2a',
  darker: '#2e6522',
  tip: '#c9de7a',
};
const DIRT = { light: '#b8935a', base: '#9a7444', dark: '#72532e' };

// ------------------------------------------------------------------ Lichterkette & Wimpel (geteilt mit der Szene)

/** Durchhängender Draht zwischen zwei Punkten */
function sagY(x: number, a: Point, b: Point, sag: number) {
  const t = (x - a.x) / (b.x - a.x);
  return a.y + (b.y - a.y) * t + sag * 4 * t * (1 - t);
}

/** Lichterkette: vom linken Baum über den Pavillon zum rechten Baum (hängt über dem Platz) */
const LIGHT_SPANS: [Point, Point, number][] = [
  [{ x: 40, y: 70 }, { x: 240, y: 80 }, 12],
  [{ x: 240, y: 80 }, { x: 442, y: 72 }, 12],
];

/** Glühbirnen der Lichterkette (Aufhängepunkt am Draht) */
export function parkLights(): Point[] {
  const out: Point[] = [];
  for (const [a, b, sag] of LIGHT_SPANS) {
    for (let x = a.x + 8; x < b.x - 4; x += 12) out.push({ x, y: Math.round(sagY(x, a, b, sag)) });
  }
  return out;
}

/** Wimpel an der Schnur auf dem Bauzaun – nur dort, wo nichts davorsteht (Bäume, Pavillon, Fahnenmast) */
export function parkBunting(): (Point & { c: string })[] {
  const cols = ['#f08a2e', '#ffd25e', '#e0503f', '#fdf7ea', '#2fa59a', '#f07aa8', '#9b5fc0'];
  const out: (Point & { c: string })[] = [];
  let i = 0;
  for (let x0 = 0; x0 < W; x0 += FENCE_STEP) {
    for (let x = x0 + 4; x < x0 + FENCE_STEP - 2; x += 7) {
      if (x < 58 || x > 422 || (x > 196 && x < 284) || Math.abs(x - PARK_FLAG.x) < 5) continue;
      const y = Math.round(sagY(x, { x: x0, y: FENCE_TOP }, { x: x0 + FENCE_STEP, y: FENCE_TOP }, 4));
      out.push({ x, y, c: cols[i++ % cols.length] });
    }
  }
  return out;
}

/** Ein Wimpel (Ursprung oben Mitte setzen) */
export function pennantPix(col: string): Pix {
  const p = new Pix(7, 8);
  p.map(1, 1, ['ccccc', 'cccch', '.cch.', '.cc..', '..c..'], { c: col, h: shade(col, 0.8) });
  p.hline(1, 1, 5, shade(col, 1.2));
  p.outline(OUT);
  return p;
}

/** Camp-Fahne am Mast in drei Wehe-Stellungen: orange mit heller Sonne (Ursprung links Mitte) */
export function flagPix(frame: number): Pix {
  const w = 16;
  const h = 10;
  const p = new Pix(w + 2, h + 6);
  for (let x = 0; x < w; x++) {
    const dy = Math.round(Math.sin(x / 3.2 - frame * 2.1) * 1.4 * (x / w + 0.2));
    for (let y = 0; y < h; y++) {
      const d = Math.hypot(x - 8, y - 4.5);
      const lit = Math.sin(x / 3.2 - frame * 2.1) > 0.4;
      const base = lit ? '#ff9f45' : '#e07a2a';
      p.px(1 + x, 3 + y + dy, d < 2.6 ? '#fff0cc' : d < 3.6 && (x + y) % 2 === 0 ? '#ffd25e' : base);
    }
  }
  p.outline(OUT);
  return p;
}

/** Glühbirne der Lichterkette (Fassung oben) */
export function bulbPix(col: string): Pix {
  const p = new Pix(5, 7);
  p.rect(2, 1, 1, 1, '#3a3a3a');
  p.map(1, 2, ['.c.', 'ccc', 'cWc', '.c.'], { c: col, W: '#fffbe8' });
  p.outline('rgba(45,27,18,0.85)');
  return p;
}

/** Weicher Lichtschein um eine Glühbirne (wird additiv gezeichnet) */
export function glowPix(): Pix {
  const p = new Pix(11, 11);
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      const d = Math.hypot(x - 5, y - 5);
      if (d < 2.2) p.px(x, y, 'rgba(255,214,130,0.55)');
      else if (d < 3.8) p.px(x, y, 'rgba(255,190,100,0.3)');
      else if (d < 5.4 && (x + y) % 2 === 0) p.px(x, y, 'rgba(255,170,80,0.22)');
    }
  }
  return p;
}

/** Sonnenschein (additiv, pulsiert leicht über der gemalten Sonne) */
export function sunGlowPix(): Pix {
  const r = 36;
  const p = new Pix(r * 2, r * 2);
  for (let y = 0; y < r * 2; y++) {
    for (let x = 0; x < r * 2; x++) {
      const d = Math.hypot(x - r, y - r) / r;
      if (d >= 1) continue;
      const a = (1 - d) ** 2 * 0.35;
      if (d > 0.55 && (x + y) % 2) continue;
      p.px(x, y, `rgba(255,200,120,${a.toFixed(3)})`);
    }
  }
  return p;
}

// ------------------------------------------------------------------ Einzelteile

/** Kuppelzelt mit Eingang, Gestänge, Abspannleinen */
export function domeTent(col: string, w = 26, h = 15, seed = 1): Pix {
  const r = rng(seed);
  const pw = w + 10;
  const p = new Pix(pw, h + 4);
  const cx = pw / 2;
  const base = h + 1;
  const dome = new Pix(pw, h + 4);
  dome.ellipse(cx, base, w / 2, h, col);
  dome.g.clearRect(0, base, pw, h + 4);
  dome.overlayOn(() => {
    // Schattenseite vorne links, Abendlicht oben rechts
    dome.ellipse(cx - w * 0.28, base + 1, w * 0.36, h * 0.85, shade(col, 0.82));
    dome.ellipse(cx + w * 0.16, base - h * 0.78, w * 0.28, h * 0.32, shade(col, 1.25));
    // Gestänge (zwei Bögen)
    for (const k of [-0.42, 0.42]) {
      for (let y = 1; y <= h; y++) {
        const t = y / h;
        dome.px(cx + k * w * 0.5 * Math.sqrt(1 - (1 - t) ** 2), base - h + y - 1, shade(col, 1.35));
      }
    }
    // Eingang mit aufgerollter Tür
    dome.ellipse(cx + 2, base, 4.5, h * 0.58, '#2a2030');
    dome.rect(cx - 3, base - h * 0.62, 2, h * 0.62, shade(col, 0.68));
    dome.speckle(0, 0, pw, h, shade(col, 0.9), 6, r);
  });
  // Boden/Apsis
  dome.hline(cx - w / 2, base - 1, w, shade(col, 0.6));
  dome.outline(OUT);
  // Abspannleinen + Heringe
  const line = '#e8e0cc';
  for (const s of [-1, 1]) {
    const x0 = cx + s * (w / 2 - 3);
    for (let i = 0; i < 5; i++) p.px(x0 + s * (i + 1), base - h * 0.55 + i * 1.6, line);
    p.px(x0 + s * 6, base + 1, '#9aa1a8');
  }
  p.draw(dome, 0, 0);
  return p;
}

/** Faltpavillon mit Ausschank: Fass, Becher, Flaschen auf dem Tresen */
export function pavilionPix(): Pix {
  const w = 72;
  const h = 36;
  const p = new Pix(w, h);
  const orange = '#f08a2e';
  const cream = '#fff0cc';
  // Hintere Beine (kürzer, dunkler)
  p.rect(13, 16, 2, 15, '#8e959c').rect(w - 15, 16, 2, 15, '#8e959c');
  // Tresen: Bierzeltgarnitur von der Seite mit weißem Tuch
  p.rect(9, 22, w - 18, 3, '#fdf7ea');
  p.hline(9, 24, w - 18, '#d9cfb8');
  for (let x = 11; x < w - 10; x += 5) p.px(x, 25, '#e9dfc6');
  p.rect(12, 25, 2, 9, C.woodDark).rect(w - 14, 25, 2, 9, C.woodDark);
  // Fass
  p.rect(14, 15, 9, 7, '#c9cdd2');
  p.hline(14, 16, 9, '#9aa1a8').hline(14, 20, 9, '#9aa1a8');
  p.vline(21, 15, 7, '#9aa1a8').vline(15, 15, 7, '#eef1f3');
  p.rect(17, 13, 3, 2, '#5c6168');
  // Zapfhahn
  p.rect(23, 17, 3, 1, '#5c6168').px(25, 18, '#5c6168');
  // Becherstapel
  for (const [x, n] of [[30, 4], [34, 3]] as [number, number][]) {
    for (let i = 0; i < n; i++) p.rect(x, 21 - i * 2, 3, 2, i % 2 ? '#f6e7c6' : '#ffffff');
  }
  // Volle Becher und Flaschen
  for (const x of [40, 44]) p.rect(x, 18, 3, 4, '#f2b53a').hline(x, 18, 3, '#fff7e0');
  for (const [x, c] of [[50, '#6b3d1a'], [53, '#2f7d32'], [56, '#6b3d1a']] as [number, string][]) {
    p.rect(x, 16, 2, 6, c).px(x, 15, c).px(x + 1, 15, c).px(x, 14, C.gold);
  }
  // Vordere Beine
  p.rect(3, 13, 2, 23, '#c9cdd2').vline(4, 13, 23, '#9aa1a8');
  p.rect(w - 5, 13, 2, 23, '#c9cdd2').vline(w - 4, 13, 23, '#9aa1a8');
  p.rect(2, 34, 4, 2, '#7f7b73').rect(w - 6, 34, 4, 2, '#7f7b73');
  // Dach (Pyramide von vorne) mit Streifen
  for (let y = 0; y < 10; y++) {
    const half = 5 + (y / 9) * (w / 2 - 5);
    for (let x = Math.round(w / 2 - half); x < Math.round(w / 2 + half); x++) {
      const seg = Math.floor((x - w / 2) / (2 + y * 0.7));
      p.px(x, y + 1, seg % 2 === 0 ? orange : cream);
    }
  }
  p.hline(w / 2 - 5, 1, 10, '#ffb866');
  // Volant mit Bogenkante
  p.rect(1, 11, w - 2, 4, orange);
  for (let x = 1; x < w - 1; x++) if (Math.floor((x - 1) / 7) % 2) p.px(x, 11, cream).px(x, 12, cream).px(x, 13, cream).px(x, 14, cream);
  for (let x = 1; x < w - 1; x += 7) p.rect(x + 1, 15, 5, 1, Math.floor((x - 1) / 7) % 2 ? cream : orange);
  p.hline(1, 11, w - 2, '#ffc27a');
  p.outline(OUT);
  return p;
}

/** Baum im Gegenlicht: dunkle Krone mit warmem Lichtsaum oben (Sonne steht dahinter) */
export function parkTree(seed: number, w = 60, h = 76): Pix {
  const r = rng(seed);
  const crown = new Pix(w, h);
  const cx = w / 2;
  const trunkTop = Math.round(h * 0.55);
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    blobs.push([cx + Math.cos(a) * w * 0.27 + (r() - 0.5) * 4, h * 0.36 + Math.sin(a) * h * 0.2 + (r() - 0.5) * 4, 9 + r() * 6]);
  }
  blobs.push([cx, h * 0.34, 15], [cx - 4, h * 0.2, 11], [cx + 6, h * 0.18, 10]);
  for (const [x, y, rr] of blobs) crown.disc(x, y, rr, '#2f5a2c');
  crown.overlayOn(() => {
    for (const [x, y, rr] of blobs) crown.disc(x + 1, y - 2, rr - 3, '#3c6f33');
    for (const [x, y, rr] of blobs) if (y < h * 0.4) crown.disc(x + 2, y - 4, Math.max(1, rr - 7), '#4f8a3a');
    crown.speckle(0, 0, w, h * 0.7, '#24481f', 70, r);
    crown.speckle(0, 0, w, h * 0.45, '#6da244', 30, r);
  });
  // Lichtsaum: wo oben oder rechts Luft ist, fängt das Laub die Abendsonne
  const img = crown.g.getImageData(0, 0, w, h);
  const alpha = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : img.data[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h * 0.7; y++) {
    for (let x = 0; x < w; x++) {
      if (!alpha(x, y)) continue;
      if (!alpha(x, y - 1)) crown.px(x, y, y < h * 0.25 ? '#f6b85a' : '#d9944a');
      else if (!alpha(x, y - 2) && r() < 0.6) crown.px(x, y, '#a7b24c');
      else if (!alpha(x + 1, y) && y < h * 0.45) crown.px(x, y, '#c98b46');
    }
  }
  const p = new Pix(w, h);
  // Stamm
  const tw = 7;
  p.rect(cx - tw / 2, trunkTop - 6, tw, h - trunkTop + 4, C.trunkDark);
  p.vline(cx - tw / 2 + 1, trunkTop, h - trunkTop - 2, C.trunk);
  p.rect(cx - tw / 2 - 2, h - 4, tw + 4, 2, C.trunkDark);
  p.px(cx - tw / 2 - 3, h - 3, C.trunkDark).px(cx + tw / 2 + 2, h - 3, C.trunkDark);
  p.vline(cx + tw / 2 - 1, trunkTop - 2, h - trunkTop - 6, '#a5602a');
  p.draw(crown, 0, 0);
  p.outline(OUT);
  return p;
}

/** Bierzeltgarnitur schräg von vorne: Bank hinten, Tisch, Bank vorne – mit Flaschen, Becher, Brezel */
export function beerSetPix(): Pix {
  const w = 76;
  const p = new Pix(w, 28);
  const wood = C.woodLight;
  // Bank hinten
  p.rect(6, 1, w - 12, 3, C.wood).hline(6, 1, w - 12, wood);
  // Tisch (Platte von oben, Bretter längs)
  p.rect(2, 6, w - 4, 10, wood);
  for (const y of [8, 11, 14]) p.hline(2, y, w - 4, C.wood);
  for (let x = 14; x < w - 4; x += 23) p.vline(x, 6, 10, C.wood);
  p.rect(2, 16, w - 4, 2, C.woodDark);
  // Klappbeine
  for (const x of [8, w - 10]) {
    for (let i = 0; i < 7; i++) p.px(x - 2 + i * 0.6, 18 + i, '#5c6168').px(x + 2 - i * 0.6, 18 + i, '#5c6168');
  }
  // Bank vorne
  p.rect(0, 21, w, 3, wood).hline(0, 21, w, '#e8b878');
  p.rect(0, 24, w, 1, C.woodDark);
  p.rect(4, 25, 2, 3, '#5c6168').rect(w - 6, 25, 2, 3, '#5c6168');
  // Auf dem Tisch: Flaschen (ohne Etikett-Marke), Becher, Brezel
  for (const [x, c] of [[14, '#6b3d1a'], [18, '#2f7d32'], [55, '#6b3d1a']] as [number, string][]) {
    p.rect(x, 4, 3, 8, c).rect(x + 1, 1, 1, 3, c).px(x + 1, 0, C.gold).vline(x, 5, 6, shade(c, 1.4));
  }
  p.rect(30, 8, 4, 5, '#f2b53a').hline(30, 8, 4, '#fff7e0');
  p.rect(62, 9, 4, 5, '#ffffff').hline(62, 9, 4, '#e0e0e0');
  // Brezel
  p.map(40, 8, ['.bb.bb.', 'b..b..b', 'b.b.b.b', '.b...b.'], { b: '#b0662a' });
  p.px(42, 8, '#fdf7ea').px(45, 9, '#fdf7ea');
  p.outline(OUT);
  return p;
}

/** Getränkekiste mit Kronkorken (ohne Aufdruck) */
export function crateFlunkyPix(col = '#c0392b'): Pix {
  const p = new Pix(16, 14);
  // Oben: Flaschenhälse im Raster
  p.rect(1, 1, 14, 5, shade(col, 0.7));
  for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) p.rect(2 + x * 3.3, 2 + y * 2, 2, 1, C.gold).px(2 + x * 3.3, 3 + y * 2, '#6b3d1a');
  // Vorderseite mit Griffloch
  p.rect(1, 6, 14, 7, col);
  p.hline(1, 6, 14, shade(col, 1.25));
  p.rect(5, 8, 6, 2, shade(col, 0.45));
  p.vline(1, 6, 7, shade(col, 0.8));
  p.outline(OUT);
  return p;
}

/** Bollerwagen mit Getränkekiste */
export function handcartPix(): Pix {
  const p = new Pix(30, 18);
  // Deichsel
  for (let i = 0; i < 9; i++) p.px(1 + i, 6 + i * 0.5, '#3a3a3a');
  p.rect(0, 5, 2, 2, '#3a3a3a');
  // Kiste im Wagen
  p.rect(12, 1, 12, 5, '#2f7d32').hline(12, 1, 12, '#5fb35f');
  for (let x = 0; x < 4; x++) p.px(13 + x * 3, 2, C.gold);
  // Wanne
  p.rect(9, 5, 19, 7, '#2d64a8');
  p.hline(9, 5, 19, '#5e93d6').hline(9, 11, 19, '#1f4a80');
  p.vline(9, 5, 7, '#1f4a80');
  // Räder
  for (const x of [12, 25]) p.disc(x, 13.5, 3, '#2a2a2a').px(x, 13, '#9aa1a8');
  p.outline(OUT);
  return p;
}

/** Campingstuhl (aufgeklappt, von vorne): Lehne, Armlehnen, Sitz, gekreuzte Beine */
export function campChairPix(col: string): Pix {
  const p = new Pix(14, 16);
  const pole = '#3a3a3a';
  // Rückenlehne zwischen zwei Stangen
  p.vline(3, 1, 10, pole).vline(10, 1, 10, pole);
  p.rect(4, 1, 6, 6, col).hline(4, 1, 6, shade(col, 1.35)).vline(9, 2, 5, shade(col, 0.8));
  // Armlehnen
  p.hline(1, 7, 3, pole).hline(10, 7, 3, pole).px(1, 8, pole).px(12, 8, pole);
  // Sitz
  p.rect(3, 8, 8, 2, shade(col, 0.75));
  // Beine gekreuzt
  for (let i = 0; i < 5; i++) p.px(3 + i * 1.6, 10 + i, pole).px(10 - i * 1.6, 10 + i, pole);
  p.outline(OUT);
  return p;
}

// ------------------------------------------------------------------ Hintergrund

/** Kompletter Hintergrund 480 × 270 */
export function paintFlunkyPark(p: Pix) {
  const r = rng(4711);
  paintEveningSky(p, r);
  paintFarTrees(p, r);
  paintStage(p, 92, 46);
  paintNearTrees(p, r);
  paintFence(p, r);
  paintLawn(p, r);
  // Lange Abendschatten zuerst, dann Wurfzonen und Flaschenplatz
  for (const [x, y] of TREES) longShadow(p, x, y, 26, 46);
  longShadow(p, PAVILION.x, PAVILION.y, 64, 22);
  for (const team of ['A', 'B'] as Team[]) paintThrowZone(p, team, r);
  paintBottleSpot(p, r);
  paintCamp(p);
  paintLightWire(p);
  for (const [x, y, seed, flip] of TREES) {
    const t = parkTree(seed);
    p.draw(t, x - t.w / 2, y - t.h, flip);
  }
  // Vorne: Bierzeltgarnitur mit Getränkekiste
  const set = beerSetPix();
  p.draw(set, 240 - set.w / 2, H - set.h - 1);
  p.draw(crateFlunkyPix(), 192, H - 15);
  p.draw(crateFlunkyPix('#2f7d32'), 274, H - 14);
}

function paintEveningSky(p: Pix, r: () => number) {
  paintSky(p, 0, 0, W, 92, ['#2b2450', '#53306a', '#8e4170', '#c9576a', '#ec7d4a', '#ffb960']);
  // Federwolken, von unten angestrahlt
  const streaks: [number, number, number][] = [
    [28, 44, 74], [150, 38, 54], [236, 50, 46], [402, 42, 70], [300, 60, 40], [82, 62, 52],
  ];
  for (const [x, y, len] of streaks) {
    for (let i = 0; i < len; i++) {
      const k = Math.sin((i / len) * Math.PI);
      const th = k > 0.55 ? 2 : 1;
      p.rect(x + i, y + (k > 0.8 ? -1 : 0), 1, th, y < 52 ? '#b4506c' : '#e27a5a');
      if (r() < 0.65) p.px(x + i, y + th, y < 52 ? '#e07a68' : '#ffb27a');
    }
  }
  // Sonne mit Halo (gerastert)
  const { x: sx, y: sy } = PARK_SUN;
  for (let y = sy - 30; y < sy + 16; y++) {
    for (let x = sx - 30; x <= sx + 30; x++) {
      const d = Math.hypot(x - sx, y - sy);
      if (d < 30 && d > 19 && (x + y) % 2 === 0) p.px(x, y, d < 24 ? '#ffc070' : '#f9a35a');
      else if (d <= 19 && d > 14) p.px(x, y, (x + y) % 2 === 0 ? '#ffd28a' : '#ffc070');
    }
  }
  p.disc(sx, sy, 14, '#ffe29a');
  p.disc(sx, sy, 11, '#fff1c2');
  p.disc(sx - 2, sy - 3, 5, '#fffbe6');
  // Vögel in der Ferne
  for (const [x, y] of [[262, 46], [270, 42], [120, 52]]) p.px(x, y, '#5a2e4a').px(x + 1, y + 1, '#5a2e4a').px(x + 2, y, '#5a2e4a');
}

/** Ferne Festivalbühne als Silhouette: Bogendach, Boxentürme, bunte Scheinwerfer */
function paintStage(p: Pix, x: number, top: number) {
  const sil = '#46304f';
  const inner = '#5e3d62';
  const w = 84;
  const cx = x + w / 2;
  const base = top + 34;
  // Bogendach (Halbschale) mit hellerer Innenseite und Traversen-Bögen
  p.clip(x - 2, top - 2, w + 4, base - top + 2, () => {
    p.ellipse(cx, base, w / 2, 32, sil);
    p.ellipse(cx, base + 2, w / 2 - 5, 27, inner);
    for (let k = 1; k < 4; k++) {
      for (let a = 0.15; a < Math.PI - 0.15; a += 0.05) p.px(cx + Math.cos(a) * (w / 2 - 5) * (k / 4) * 1.15, base + 2 - Math.sin(a) * 27 * (0.55 + k * 0.12), '#6e4a72');
    }
  });
  // Boxentürme links/rechts
  for (const bx of [x - 4, x + w - 4]) {
    p.rect(bx, top + 10, 8, 26, '#3a2744');
    for (let y = top + 13; y < top + 34; y += 6) p.px(bx + 3, y, '#7a5a7e').px(bx + 4, y, '#7a5a7e');
  }
  // Scheinwerfer am Bogen + Lichtkegel nach unten (gerastert)
  const lights = ['#ff6ad5', '#6ad5ff', '#ffe66a', '#ff8a4a', '#9ad65a', '#ff6ad5', '#6ad5ff'];
  lights.forEach((c, i) => {
    const a = Math.PI * (0.18 + (i / (lights.length - 1)) * 0.64);
    const lx = cx + Math.cos(a) * (w / 2 - 7);
    const ly = base + 2 - Math.sin(a) * 25;
    p.rect(lx, ly, 2, 2, c);
    if (i % 2 === 0) for (let y = 2; y < base - ly; y++) if ((y + i) % 3 === 0) p.px(lx + (cx - lx) * (y / (base - ly)) * 0.35, ly + y, shade(c, 0.75));
  });
}

/** Senke der Baumreihen bei der Sonne – dort geht sie zwischen den Wipfeln unter */
const sunDip = (x: number, width: number) => Math.max(0, 1 - Math.abs(x - PARK_SUN.x) / width) * 11;

/** Baumreihe als Wipfel-Kette: Kronen oben, darunter bis zum Zaun geschlossen */
function treeRow(m: Pix, r: () => number, step: number, top: (x: number) => number, col: string) {
  for (let x = -8; x < W + 8; x += step) {
    const rx = step * 0.9 + r() * 4;
    const ry = 6 + r() * 3;
    const t = top(x) + r() * 3;
    m.ellipse(x + r() * 3, t + ry, rx, ry, col);
    m.rect(x - step, t + ry, step * 2, FENCE_FOOT - t, col);
  }
}

/** Ferne, dunstige Baumreihe am Horizont */
function paintFarTrees(p: Pix, r: () => number) {
  const far = new Pix(W, H);
  treeRow(far, r, 5, (x) => 72 + sunDip(x, 60) + Math.sin(x / 29) * 2, '#7a4664');
  p.draw(far, 0, 0);
}

/** Baumreihe hinter dem Zaun: dunkel im Gegenlicht, oben ein warmer Saum; bei der Sonne eine Lücke */
function paintNearTrees(p: Pix, r: () => number) {
  const near = new Pix(W, H);
  treeRow(near, r, 6, (x) => 76 + sunDip(x, 46) + Math.sin(x / 17) * 3, '#2d4a33');
  // Pappeln als Akzent
  for (const [x, hh] of [[64, 22], [196, 18], [298, 20], [418, 24]]) near.ellipse(x, 84 - hh / 2, 4, hh / 2 + 2, '#2d4a33');
  near.overlayOn(() => near.speckle(0, 60, W, 44, '#25402b', 400, r));
  // Saum: oberstes Pixel jeder Spalte warm, nahe der Sonne heller
  const img = near.g.getImageData(0, 0, W, H);
  for (let x = 0; x < W; x++) {
    for (let y = 40; y < H; y++) {
      if (img.data[(y * W + x) * 4 + 3] === 0) continue;
      const k = Math.abs(x - PARK_SUN.x);
      near.px(x, y, k < 60 ? '#f2a65a' : k < 150 ? '#b0703e' : '#5e5a3a');
      if (k < 40) near.px(x, y + 1, '#a8643a');
      break;
    }
  }
  p.draw(near, 0, 0);
}

/** Bauzaun-Felder mit Gitter, Planen und Betonfüßen; Wimpelschnur oben */
function paintFence(p: Pix, r: () => number) {
  const tube = '#c9cdd2';
  const tubeDark = '#8e959c';
  for (let x0 = 0, i = 0; x0 < W; x0 += FENCE_STEP, i++) {
    const kind = [0, 1, 0, 2, 1, 0, 1, 2, 0, 1, 0, 0, 2, 1, 0, 1, 0][i % 17];
    const x1 = x0 + FENCE_STEP;
    // Feldinhalt
    if (kind === 0) {
      // Gitter: Baumreihe scheint durch
      for (let x = x0 + 2; x < x1; x += 3) p.vline(x, FENCE_TOP + 1, FENCE_FOOT - FENCE_TOP - 3, 'rgba(160,168,176,0.55)');
      for (let y = FENCE_TOP + 3; y < FENCE_FOOT - 2; y += 4) p.hline(x0 + 1, y, FENCE_STEP - 1, 'rgba(160,168,176,0.55)');
    } else {
      // Plane (grün bzw. orange) mit Ösen und Falten
      const col = kind === 1 ? '#2f5d3a' : '#e0772e';
      p.rect(x0 + 2, FENCE_TOP + 2, FENCE_STEP - 3, FENCE_FOOT - FENCE_TOP - 6, col);
      for (let k = 0; k < 4; k++) p.vline(x0 + 5 + Math.floor(r() * (FENCE_STEP - 8)), FENCE_TOP + 3, FENCE_FOOT - FENCE_TOP - 8, shade(col, k % 2 ? 1.12 : 0.88));
      for (const [ex, ey] of [[x0 + 3, FENCE_TOP + 3], [x1 - 3, FENCE_TOP + 3], [x0 + 3, FENCE_FOOT - 6], [x1 - 3, FENCE_FOOT - 6]]) p.px(ex, ey, '#e8e0cc');
      if (kind === 2) {
        // Festival-Muster: Zickzack-Band
        for (let x = x0 + 4; x < x1 - 3; x++) p.px(x, FENCE_TOP + 7 + Math.abs(((x - x0) % 6) - 3), '#ffd25e');
        p.hline(x0 + 4, FENCE_TOP + 12, FENCE_STEP - 8, '#2fa59a');
      }
    }
    // Rahmenrohre
    p.hline(x0, FENCE_TOP, FENCE_STEP, tube).hline(x0, FENCE_TOP + 1, FENCE_STEP, tubeDark);
    p.hline(x0, FENCE_FOOT - 4, FENCE_STEP, tube);
    p.vline(x0, FENCE_TOP, FENCE_FOOT - FENCE_TOP, tube).vline(x0 + 1, FENCE_TOP, FENCE_FOOT - FENCE_TOP, tubeDark);
    // Betonfuß
    p.rect(x0 - 4, FENCE_FOOT - 3, 9, 4, '#a7a39a').hline(x0 - 4, FENCE_FOOT - 3, 9, '#cfcbc1').hline(x0 - 4, FENCE_FOOT, 9, '#7f7b73');
    // Schnur für die Wimpel
    for (let x = x0; x < x1; x++) p.px(x, Math.round(sagY(x, { x: x0, y: FENCE_TOP }, { x: x1, y: FENCE_TOP }, 4)), '#3d2414');
  }
}

/** Rasen: hinten golden von der tiefen Sonne, vorne sattes Grün; Halme, Büschel, Gänseblümchen */
function paintLawn(p: Pix, r: () => number) {
  const y0 = LAWN_Y;
  paintSky(p, 0, y0, W, H - y0, [GRASS.gold, GRASS.sun, GRASS.light, GRASS.base, GRASS.deep, GRASS.deep]);
  // weiche Flecken
  for (let i = 0; i < 46; i++) {
    const cx = r() * W;
    const cy = y0 + 20 + r() * (H - y0 - 20);
    p.ellipse(cx, cy, 10 + r() * 18, 4 + r() * 7, r() < 0.5 ? 'rgba(46,101,34,0.18)' : 'rgba(201,222,122,0.12)');
  }
  // Halme
  for (let i = 0; i < (W * (H - y0)) / 18; i++) {
    const bx = Math.floor(r() * W);
    const by = y0 + 2 + Math.floor(r() * (H - y0 - 2));
    const roll = r();
    if (roll < 0.45) p.rect(bx, by, 1, 2, 'rgba(36,80,26,0.45)');
    else if (roll < 0.8) p.rect(bx, by, 1, 2, 'rgba(214,236,140,0.35)');
    else if (roll < 0.9) p.px(bx, by, by < 140 ? '#e6d27a' : GRASS.tip);
    else p.rect(bx, by, 1, 2, GRASS.darker);
  }
  // V-Büschel
  for (let i = 0; i < 120; i++) {
    const bx = Math.floor(r() * W);
    const by = y0 + 6 + Math.floor(r() * (H - y0 - 6));
    p.px(bx, by, GRASS.darker).px(bx + 2, by, GRASS.darker).px(bx + 1, by + 1, GRASS.darker);
    p.px(bx, by - 1, GRASS.light).px(bx + 2, by - 1, GRASS.light);
  }
  // Gänseblümchen + Löwenzahn
  for (let i = 0; i < 70; i++) {
    const fx = 2 + Math.floor(r() * (W - 4));
    const fy = y0 + 8 + Math.floor(r() * (H - y0 - 10));
    if (r() < 0.6) p.px(fx, fy - 1, C.white).px(fx - 1, fy, C.white).px(fx + 1, fy, C.white).px(fx, fy + 1, C.white).px(fx, fy, '#ffd25e');
    else p.px(fx, fy, '#ffd23a').px(fx + 1, fy, '#f0b13a').px(fx, fy - 1, '#ffe36b');
  }
  // Verlorene Kronkorken
  for (let i = 0; i < 14; i++) {
    const kx = Math.floor(r() * W);
    const ky = y0 + 14 + Math.floor(r() * (H - y0 - 30));
    p.px(kx, ky, r() < 0.5 ? '#e8c04a' : '#d9dde2').px(kx + 1, ky, '#9aa1a8');
  }
}

/** Langer Abendschatten zum Betrachter hin, von der Sonne weg geneigt (gerastert) */
function longShadow(p: Pix, x: number, y: number, w: number, len: number) {
  const dx = ((x - PARK_SUN.x) / 240) * len * 0.9;
  for (let j = 0; j < len; j++) {
    const t = j / len;
    const half = (w / 2) * (1 - t * 0.35);
    const cx = x + dx * t;
    for (let i = Math.round(cx - half); i <= Math.round(cx + half); i++) {
      if (i < 0 || i >= W) continue;
      if ((i + y + j) % 2 === 0 || t < 0.5) p.px(i, y + j - 2, `rgba(24,58,20,${(0.26 * (1 - t * 0.6)).toFixed(3)})`);
    }
  }
}

/** Wurfzone: niedergetretenes Gras, vorne eine Linie aus Kronkorken */
function paintThrowZone(p: Pix, team: Team, r: () => number) {
  const s = THROW_SPOT[team];
  const front = s.x + fwd(team) * (FLUNKY.SPOT_DEPTH + 7);
  const x0 = Math.min(s.x - FLUNKY.SPOT_DEPTH - 4, s.x + FLUNKY.SPOT_DEPTH + 4);
  const zw = 2 * FLUNKY.SPOT_DEPTH + 8;
  const y0 = s.y - FLUNKY.SPOT_LAT - 8;
  const y1 = s.y + FLUNKY.SPOT_LAT + 8;
  // Plattgetreten: heller, gelblicher, mit Erdflecken – zur Mitte hin am stärksten
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x0 + zw; x++) {
      const ex = (x - (x0 + zw / 2)) / (zw / 2);
      const ey = (y - s.y) / (y1 - s.y);
      const k = 1 - (ex * ex * 0.6 + ey * ey);
      if (k <= 0) continue;
      if ((x + y) % 2 === 0 && r() < 0.35 + k * 0.5) p.px(x, y, 'rgba(214,206,120,0.38)');
      if (r() < k * 0.05) p.px(x, y, r() < 0.5 ? DIRT.base : DIRT.light);
    }
  }
  for (let i = 0; i < 10; i++) p.ellipse(x0 + 4 + r() * (zw - 8), y0 + 10 + r() * (y1 - y0 - 20), 2 + r() * 3, 1 + r(), 'rgba(122,92,52,0.35)');
  // Kronkorken-Linie
  for (let y = y0; y < y1; y += 7) {
    const gold = Math.floor((y - y0) / 7) % 2 === 0;
    p.rect(front - 1, y, 3, 2, gold ? '#f2cc54' : '#e4e8ec');
    p.px(front, y, gold ? '#fff0a0' : '#ffffff');
    p.hline(front - 1, y + 2, 3, 'rgba(45,27,18,0.75)');
  }
}

/** Flaschenplatz: rund getretene Erde mit Grasresten */
function paintBottleSpot(p: Pix, r: () => number) {
  const { x: cx, y: cy } = BOTTLE;
  const rx = FLUNKY.BOTTLE_DEPTH + 16;
  const ry = FLUNKY.BOTTLE_LAT * 0.6 + 6;
  for (let y = cy - ry - 2; y <= cy + ry + 2; y++) {
    for (let x = cx - rx - 2; x <= cx + rx + 2; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d > 1.15) continue;
      if (d < 0.55) p.px(x, y, r() < 0.7 ? DIRT.base : DIRT.light);
      else if (d < 1 && r() < 1.6 - d * 1.4) p.px(x, y, r() < 0.5 ? DIRT.base : DIRT.dark);
      else if (r() < 0.25) p.px(x, y, 'rgba(114,83,46,0.6)');
    }
  }
  p.speckle(cx - rx * 0.7, cy - ry * 0.6, rx * 1.4, ry * 1.2, DIRT.dark, 30, r);
  p.speckle(cx - rx * 0.7, cy - ry * 0.6, rx * 1.4, ry * 1.2, '#c9a56a', 20, r);
  // Grashalme, die stehen geblieben sind
  for (let i = 0; i < 12; i++) p.rect(cx - rx + r() * rx * 2, cy - ry + r() * ry * 2, 1, 2, GRASS.dark);
}

/** Zeltplatz hinten: Zelte, Pavillon, Bollerwagen, Campingstühle, Fahnenmast */
function paintCamp(p: Pix) {
  const tents: [number, number, string, number, number][] = [
    [80, 110, '#f08a2e', 28, 15],
    [118, 108, '#2fa59a', 22, 12],
    [150, 112, '#e0503f', 26, 14],
    [322, 112, '#9b5fc0', 26, 14],
    [360, 108, '#ff9a3a', 22, 12],
    [398, 111, '#2fa59a', 28, 15],
  ];
  // Fahnenmast hinter den linken Zelten
  p.rect(PARK_FLAG.x, PARK_FLAG.y - PARK_FLAG_H, 1, PARK_FLAG_H, '#d8d2c4').px(PARK_FLAG.x, PARK_FLAG.y - PARK_FLAG_H - 1, C.gold);
  p.vline(PARK_FLAG.x + 1, PARK_FLAG.y - PARK_FLAG_H, PARK_FLAG_H, '#8e959c');
  for (const [x, y, col, w, h] of tents) {
    longShadow(p, x, y, w * 0.8, 10);
    const t = domeTent(col, w, h, x);
    p.draw(t, x - t.w / 2, y - t.h + 2);
  }
  // Bollerwagen und Campingstühle
  const cart = handcartPix();
  p.draw(cart, 182, 104);
  p.draw(campChairPix('#2d64a8'), 288, 103);
  p.draw(campChairPix('#e0503f'), 296, 105);
  // Pavillon mit Ausschank
  const pav = pavilionPix();
  p.draw(pav, PAVILION.x - pav.w / 2, PAVILION.y - pav.h);
}

/** Draht der Lichterkette (die Birnen sind Sprites) */
function paintLightWire(p: Pix) {
  for (const [a, b, sag] of LIGHT_SPANS) {
    for (let x = a.x; x <= b.x; x++) p.px(x, Math.round(sagY(x, a, b, sag)), '#2d1b12');
  }
  // Haken am Pavillon-Mast
  p.rect(239, 78, 2, 4, '#c9cdd2');
}
