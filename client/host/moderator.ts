/**
 * Moderator am TV fürs Spielbrett: Sprüche aus `shared/moderator.ts` über den Sprecher (`say()`).
 * Damit es nicht nervt: Plauder-Sprüche (`chatter`) nur, wenn seit der letzten Ansage etwas Ruhe war, und nur mit
 * einer Wahrscheinlichkeit; wichtige Sprüche (`announce`) kommen immer. Jede Ansage der Brett-Szene läuft über
 * `talk()`, damit die Ruhe-Zeit stimmt.
 */
import { type ModKey, modLine } from '../../shared/moderator';
import { type SayOpts, say } from './speech';
import { getState } from './store';

/** Sprüche des laufenden Bretts (Fähre statt Gartenbahn …) */
const boardNow = () => getState()?.board?.board;

const last: Partial<Record<ModKey, number>> = {};
let lastAt = 0;
/** So lange nach einer Ansage keine Plauder-Sprüche */
const QUIET_MS = 5500;

/** Normale Ansage der Szene (merkt sich die Zeit) */
export function talk(text: string, opts?: SayOpts) {
  if (!text) return;
  lastAt = performance.now();
  say(text, opts);
}

/** Wichtiger Moderator-Spruch – kommt immer */
export function announce(key: ModKey, n = '', m = '') {
  talk(modLine(key, n, m, last, Math.random, boardNow()));
}

/** Plauder-Spruch: nur bei Ruhe und mit Wahrscheinlichkeit `p` */
export function chatter(key: ModKey, n = '', m = '', p = 0.6) {
  if (performance.now() - lastAt < QUIET_MS || Math.random() > p) return;
  talk(modLine(key, n, m, last, Math.random, boardNow()));
}
