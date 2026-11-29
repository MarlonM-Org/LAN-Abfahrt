import { C } from './palette';
import { Pix } from './pix';

// Kulissen und Kacheln der Arenen (Burgruine im Nebel, Baumhaus-Dorf) stehen in ./bogenKulisse
export { bogenBackdrop } from './bogenKulisse';

// ================================================================== Sprites

/** Saugnapfpfeil, Spitze rechts (Ursprung am rechten Rand) – 14 × 5 */
export function arrowPix(bomb: boolean): Pix {
  const p = new Pix(14, 5);
  // Federn
  p.rect(0, 0, 3, 1, '#f4efe2').rect(1, 1, 3, 1, '#e0503f').rect(1, 3, 3, 1, '#e0503f').rect(0, 4, 3, 1, '#f4efe2');
  // Schaft
  p.rect(1, 2, 10, 1, '#d39a5c');
  p.px(4, 2, '#8d5629');
  if (bomb) {
    // Wasserbombe als Spitze
    p.disc(11.5, 2.5, 2.4, '#3f8fe0');
    p.px(11, 1, '#bfe6f7');
  } else {
    // Saugnapf
    p.rect(11, 1, 1, 3, '#a8342a');
    p.rect(12, 0, 2, 5, '#e0503f');
    p.vline(13, 1, 3, '#f08a7e');
  }
  return p;
}

/** Bogen (Mitte links, Sehne rechts) – 6 × 15, zeigt nach rechts */
export function bowPix(): Pix {
  const p = new Pix(6, 15);
  for (let i = 0; i < 15; i++) {
    const t = (i - 7) / 7;
    const x = Math.round(4 - (1 - t * t) * 3.2);
    p.rect(x, i, 2, 1, i % 4 === 0 ? C.woodDarker : C.wood);
  }
  p.vline(5, 1, 13, '#f4efe2');
  return p;
}

/** Schatztruhe (Strandkiste) – 16 × 13 */
export function chestPix(): Pix {
  const p = new Pix(16, 13);
  p.rect(1, 5, 14, 8, C.wood);
  p.ellipse(8, 5, 7, 4, C.woodLight);
  p.rect(1, 5, 14, 1, C.woodDarker);
  p.rect(1, 9, 14, 1, C.woodDark);
  p.rect(3, 1, 2, 12, C.gold).rect(11, 1, 2, 12, C.gold);
  p.rect(7, 5, 3, 3, C.gold);
  p.px(8, 6, C.outline);
  p.outline(C.outline);
  return p;
}

/** Kleines Pfeil-Symbol für die HUD-Leiste – 3 × 9 (senkrecht) */
export function quiverIconPix(bomb: boolean): Pix {
  const p = new Pix(5, 11);
  p.rect(2, 2, 1, 7, '#d39a5c');
  p.rect(1, 8, 1, 2, '#e0503f').rect(3, 8, 1, 2, '#e0503f');
  if (bomb) p.disc(2.5, 1.5, 1.6, '#3f8fe0');
  else p.rect(1, 0, 3, 2, '#e0503f');
  p.outline(C.outline);
  return p;
}
