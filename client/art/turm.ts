import { C } from './palette';
import { Pix, shade } from './pix';
import { TURM_SHAPES } from '../../shared/games';

/** Grundfarben je Form und Farbvariante (0–2) – Bau-Teile für die Hütte am Gipfel */
const BASE: string[][] = [
  ['#c98a4a', '#a5602a', '#d9a86a'], // Holzbalken
  ['#e8c25a', '#d9b04a', '#f0d27a'], // Heuballen
  ['#e04a3f', '#46b04a', '#3f8fe0'], // Melkschemel (bemalt)
  ['#8d5629', '#a8342a', '#5f6b3a'], // Bergstiefel (Leder)
  ['#c98a4a', '#b8783f', '#d39a5c'], // Alphorn (Holz)
  ['#a7a39a', '#8f9aa6', '#c4b08a'], // Felsbrocken
  ['#a5602a', '#b8783f', '#8d5629'], // Brennholz
];
/** Farbige Bänder am Alphorn je Variante */
const HORN_BAND = ['#e04a3f', '#3f8fe0', '#46b04a'];

export const turmColor = (shape: number, v: number) => BASE[shape][v % 3];

/**
 * Ein Bau-Teil als Pixel-Art. `cell` = Pixel pro Block (klein auf dem TV bei vielen Spielern).
 * Die Kontur liegt innerhalb der Form, damit Bild und Physik-Körper genau übereinstimmen.
 */
export function turmPiece(shape: number, v: number, cell: number): Pix {
  const cells = TURM_SHAPES[shape].cells;
  const cols = Math.max(...cells.map(([c]) => c)) + 1;
  const rows = Math.max(...cells.map(([, r]) => r)) + 1;
  const W = cols * cell;
  const H = rows * cell;
  const p = new Pix(W, H);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && cells.some(([c, r]) => c === Math.floor(x / cell) && r === Math.floor(y / cell));
  const base = turmColor(shape, v);
  const light = shade(base, 1.35);
  const dark = shade(base, 0.7);
  for (const [c, r] of cells) p.rect(c * cell, r * cell, cell, cell, base);
  const big = cell >= 7;
  const u = Math.max(1, Math.round(cell / 8));
  const half = Math.floor(cell / 2);

  p.overlayOn(() => {
    switch (shape) {
      case 0: {
        // Holzbalken: Maserung, Hirnholz rechts, Nägel
        p.rect(0, Math.floor(H * 0.35), Math.floor(W * 0.55), u, dark);
        p.rect(Math.floor(W * 0.3), Math.floor(H * 0.7), Math.floor(W * 0.5), u, dark);
        p.rect(W - cell, 0, cell, H, light);
        if (big) {
          p.disc(W - half, Math.floor(H / 2), Math.max(1.5, cell * 0.28), dark);
          p.px(W - half, Math.floor(H / 2), light);
          p.rect(u * 2, u * 2, u, u, '#4d4a47').rect(W - cell - u * 3, H - u * 3, u, u, '#4d4a47');
        }
        break;
      }
      case 1: {
        // Heuballen: Halme quer, zwei Schnüre
        for (let y = u; y < H; y += Math.max(2, u * 2)) p.rect(0, y, W, Math.max(1, Math.round(u / 2)), y % 3 ? dark : light);
        p.rect(Math.floor(W * 0.28), 0, u, H, '#8e3329').rect(Math.floor(W * 0.7), 0, u, H, '#8e3329');
        if (big) for (let i = 0; i < 4; i++) p.px(u * 2 + i * Math.floor(W / 4), u, '#fff1b0');
        break;
      }
      case 2: {
        // Melkschemel: bemalte Sitzfläche mit Blümchen, ein Holzbein
        p.rect(0, 0, W, u, light);
        p.rect(0, cell - u, W, u, dark);
        p.rect(cell, cell, cell, cell, C.wood);
        p.rect(cell + half - u, cell, u * 2, cell, C.woodDark);
        // Bauernmalerei: kleine Blümchen (auf Rot gelb, sonst weiß)
        const petal = v % 3 === 0 ? C.gold : C.white;
        if (big) for (const x of [half, cell + half, 2 * cell + half]) p.px(x - 1, half, petal).px(x + 1, half, petal).px(x, half - 1, petal).px(x, half + 1, petal).px(x, half, v % 3 === 0 ? C.white : C.gold);
        break;
      }
      case 3: {
        // Bergstiefel: Wollsocke oben, Schnürung, dicke Sohle
        p.rect(0, 0, cell, Math.max(1, u * 2), '#e6dccb');
        p.rect(0, H - u * 2, W, u * 2, '#3a3440');
        p.rect(cell, 2 * cell, cell, Math.max(1, Math.floor(cell / 3)), light);
        if (big) for (let y = Math.floor(cell * 0.6); y < 2 * cell + half; y += u * 3) p.rect(cell - u * 3, y, u * 2, u, C.gold);
        break;
      }
      case 4: {
        // Alphorn: Rohr mit Bändern, Mundstück oben, Schalltrichter unten links
        const band = HORN_BAND[v % 3];
        p.rect(cell, half, cell, u * 2, band).rect(cell, cell + half, cell, u * 2, band);
        p.rect(cell + half - u, 0, u * 2, Math.max(1, u * 2), C.woodDarker);
        p.rect(cell - u, 2 * cell, u * 2, cell, band);
        p.ellipse(half - u, 2 * cell + half, Math.max(1, cell * 0.3), Math.max(1, cell * 0.36), C.woodDarker);
        if (big) p.rect(cell + u * 2, u * 3, u, 2 * cell, light);
        break;
      }
      case 5: {
        // Felsbrocken: Risse, Moos obendrauf
        for (let i = 0; i < Math.max(2, cell); i++) p.px(Math.floor(W * 0.35) + Math.floor(i / 2), Math.floor(H * 0.3) + i, dark);
        for (let i = 0; i < Math.max(2, Math.floor(cell * 0.6)); i++) p.px(Math.floor(W * 0.72) - i, Math.floor(H * 0.55) + i, dark);
        p.rect(cell, 0, Math.floor(cell * 1.3), u, '#5fae42').rect(0, cell, Math.floor(cell * 0.6), u, '#5fae42');
        if (big) p.rect(cell + u * 2, u * 2, u * 2, u, light).rect(u * 2, cell + u * 2, u * 2, u, light);
        break;
      }
      default: {
        // Brennholz: gestapelte Scheite mit Hirnholz-Ringen
        for (const [c, r] of cells) {
          const x = c * cell;
          const y = r * cell;
          p.rect(x, y + cell - u, cell, u, C.woodDarker);
          if (big) {
            p.disc(x + half, y + half, Math.max(1.5, cell * 0.32), '#e0b070');
            p.disc(x + half, y + half, Math.max(0.8, cell * 0.12), dark);
          } else p.rect(x + Math.floor(cell / 3), y + Math.floor(cell / 3), Math.max(1, Math.ceil(cell / 3)), Math.max(1, Math.ceil(cell / 3)), '#e0b070');
        }
      }
    }
    // Lichtkante oben/links
    if (big) for (const [c, r] of cells) {
      if (!inside(c * cell, r * cell - 1)) p.rect(c * cell, r * cell, cell, u, shade(base === C.white ? '#dddddd' : light, 1.1));
    }
  });

  // Innenkontur
  const img = p.g.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) {
        const i = (y * W + x) * 4;
        img.data[i] = 0x2d;
        img.data[i + 1] = 0x1b;
        img.data[i + 2] = 0x12;
        img.data[i + 3] = 255;
      }
    }
  }
  p.g.putImageData(img, 0, 0);
  return p;
}

/** Gipfelkreuz mit Fähnchen (Ursprung: Fuß unten Mitte) */
export function summitCross(): Pix {
  const p = new Pix(15, 20);
  p.rect(6, 2, 3, 18, C.woodDark).rect(2, 6, 11, 3, C.woodDark);
  p.overlayOn(() => p.vline(6, 2, 18, C.woodLight).hline(2, 6, 11, C.woodLight));
  p.outline(C.outline);
  const out = new Pix(22, 21);
  out.draw(p, 0, 0);
  out.map(9, 1, ['rrrrrr', 'rWWrr.', 'rrrr..'], { r: C.red, W: C.white });
  return out;
}

/** Kleine Windböen-Schliere */
export function gustStreak(): Pix {
  const p = new Pix(18, 7);
  p.hline(0, 3, 12, 'rgba(255,255,255,0.9)').hline(12, 2, 3, 'rgba(255,255,255,0.9)').px(15, 1, 'rgba(255,255,255,0.9)').px(16, 2, 'rgba(255,255,255,0.8)');
  p.hline(4, 6, 8, 'rgba(255,255,255,0.6)');
  return p;
}
