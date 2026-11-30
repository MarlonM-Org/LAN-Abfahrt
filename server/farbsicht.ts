import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ColorMode, asColorMode } from '../shared/farbsicht';

/**
 * Farbsicht-Modus des TVs (VIP-Menü bzw. Laptop-Taste F), raumweit gespeichert in `data/farbsicht.json` –
 * eine Runde mit farbenblinden Freunden muss ihn nicht jeden Abend neu wählen. Der Server rechnet selbst nie
 * mit anderen Farben (Snapshots behalten die Standardfarben); TV und Handys stellen die Anzeige um.
 * Pfad zum Testen per `FARBSICHT_FILE` umlenkbar.
 */
const dir = path.dirname(fileURLToPath(import.meta.url));
const file = () => process.env.FARBSICHT_FILE ?? path.resolve(dir, '../data/farbsicht.json');

export function ladeFarbsicht(): ColorMode {
  try {
    return asColorMode((JSON.parse(fs.readFileSync(file(), 'utf8')) as { mode?: unknown }).mode);
  } catch {
    return 'normal';
  }
}

export function speichereFarbsicht(mode: ColorMode) {
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify({ mode, at: Date.now() }, null, 2));
  } catch (e) {
    console.warn('Konnte den Farbsicht-Modus nicht speichern:', e);
  }
}
