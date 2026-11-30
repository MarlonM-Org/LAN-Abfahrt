// erzeugt von npm run musik:paket – nicht von Hand bearbeiten
/**
 * Musik-Paket: eigene Songs und Szenen-Zuordnung aus der Musik-Werkstatt, fest ins Spiel übernommen
 * (`npm run musik:paket` liest `data/music/`). Eingebunden in `musicBuiltin.ts`: Paket-Songs sind eingebaut,
 * ein Song mit der ID eines eingebauten Songs ersetzt dieses Original. `PAKET_ASSIGN` ist die eingebaute
 * Standard-Zuordnung – was lokal in Werkstatt/TV-Menü eingestellt ist, geht vor.
 */
import type { Assignment, Song } from './music';

export const PAKET_SONGS: Song[] = [];

export const PAKET_ASSIGN: Assignment = {};
