import { C } from './palette';
import { Pix, shade } from './pix';

// Die Ferienanlage des Fangen-Spiels ist dem Schlossgarten der Phantom-Jagd gewichen (`schlossgarten.ts`);
// übrig ist nur die Strandhütte, die Auto-Fußball noch an den Spielfeldrand stellt.

/** Bunte Strandhütte (18 × 26), Unterkante = Kachelunterkante */
export function beachHut(color: string): Pix {
  const p = new Pix(18, 26);
  // Dach
  for (let y = 0; y < 8; y++) p.hline(8 - y, y + 1, 2 + y * 2, y % 2 ? shade(color, 0.7) : C.white);
  // Wände (gestreift)
  p.rect(2, 9, 14, 15, C.white);
  for (let x = 2; x < 16; x += 4) p.rect(x, 9, 2, 15, color);
  // Tür
  p.rect(7, 15, 4, 9, C.woodDark).px(10, 19, C.gold);
  p.hline(2, 9, 14, shade(color, 0.6));
  p.outline(C.outline);
  return p;
}
