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
    // Farbbeutel als Spitze (zugebunden am Schaft)
    p.disc(11.5, 2.5, 2.4, '#e0559e');
    p.px(11, 1, '#f6a6cf').px(12, 1, '#f6a6cf');
    p.px(9, 2, '#f4efe2');
  } else {
    // Saugnapf
    p.rect(11, 1, 1, 3, '#a8342a');
    p.rect(12, 0, 2, 5, '#e0503f');
    p.vline(13, 1, 3, '#f08a7e');
  }
  return p;
}

/** Bogen (Bauch rechts, Sehne links zur Figur) – 6 × 15, zeigt nach rechts */
export function bowPix(): Pix {
  const p = new Pix(6, 15);
  for (let i = 0; i < 15; i++) {
    const t = (i - 7) / 7;
    // Bauch zeigt in Schussrichtung (+x), Spitzen biegen sich zur Figur zurück
    const x = Math.round((1 - t * t) * 3.2);
    p.rect(x, i, 2, 1, i % 4 === 0 ? C.woodDarker : C.wood);
  }
  // Sehne innen, zur Figur hin
  p.vline(0, 1, 13, '#f4efe2');
  return p;
}

/** Schatztruhe (Holzkiste) – 16 × 13 */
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

/** Runder Holzschild mit Eisenrand und Buckel – 9 × 11 (wird neben der Figur getragen) */
export function shieldPix(): Pix {
  const p = new Pix(9, 11);
  p.ellipse(4.5, 5.5, 4.4, 5.4, '#7f7b73');
  p.overlayOn(() => {
    p.ellipse(4.5, 5.5, 3.4, 4.4, C.wood);
    p.vline(2, 0, 11, C.woodDark).vline(6, 0, 11, C.woodDark);
    p.vline(3, 1, 3, C.woodLight).vline(7, 2, 2, C.woodLight);
    p.disc(4.5, 5.5, 1.5, C.gold);
    p.px(4, 5, '#fff1b0');
    p.px(1, 3, '#cfcbc1');
  });
  p.outline(C.outline);
  return p;
}

/** Kleines Pfeil-Symbol für die HUD-Leiste – 3 × 9 (senkrecht) */
export function quiverIconPix(bomb: boolean): Pix {
  const p = new Pix(5, 11);
  p.rect(2, 2, 1, 7, '#d39a5c');
  p.rect(1, 8, 1, 2, '#e0503f').rect(3, 8, 1, 2, '#e0503f');
  if (bomb) p.disc(2.5, 1.5, 1.6, '#e0559e');
  else p.rect(1, 0, 3, 2, '#e0503f');
  p.outline(C.outline);
  return p;
}
