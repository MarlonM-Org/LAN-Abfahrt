import type { BoardId } from '../shared/boards';
import type { Board } from './board';

/**
 * Ereignisfelder je Brett: kurzer Text (Text-Diät – steht am TV und am Handy) und die Wirkung. `bad` = Pech-Ereignis,
 * das Schutzschild hält es ab. Das Gartenfest hat seine Ereignisse von Stufe 3/4 unverändert; Hafenstadt und Berghütte
 * bringen eigene mit (Möwe, Nebelhorn, Steinschlag, Nebel …).
 */
export interface PartyEvent {
  text: (name: string) => string;
  apply: (board: Board, id: string) => void;
  /** Pech-Ereignis: das Schutzschild (Item `schild`) hält es ab */
  bad?: boolean;
}

/** „Schmeißt eine Runde“: alle anderen bekommen je 1 Münze von `id` (solange er hat) */
const payRound = (b: Board, id: string) => {
  for (const o of b.active) if (o !== id && b.state.coins[id] > 0) (b.addCoins(id, -1), b.addCoins(o, 1));
};
/** Von allen anderen je 1 Münze kassieren */
const collect = (b: Board, id: string) => {
  for (const o of b.active) if (o !== id && b.state.coins[o] > 0) (b.addCoins(o, -1), b.addCoins(id, 1));
};
/** Platz tauschen mit jemand Zufälligem */
const swapRandom = (b: Board, id: string) => {
  const others = b.active.filter((o) => o !== id);
  if (!others.length) return;
  const o = others[Math.floor(Math.random() * others.length)];
  [b.state.pos[id], b.state.pos[o]] = [b.state.pos[o], b.state.pos[id]];
  b.fx('swap', [o], id);
};

const GARTEN: PartyEvent[] = [
  { text: (n) => `Tombola-Gewinn! ${n} bekommt 5 Münzen.`, apply: (b, id) => b.addCoins(id, 5) },
  { text: (n) => `${n} wird von einer Wespe gestochen und kauft teure Salbe: −4`, apply: (b, id) => b.addCoins(id, -4), bad: true },
  { text: (n) => `Der Nachbar beschwert sich über ${n}: −3`, apply: (b, id) => b.addCoins(id, -3), bad: true },
  { text: (n) => `${n} bringt das Pfand weg: +4`, apply: (b, id) => b.addCoins(id, 4) },
  { text: (n) => `${n} schmeißt eine Runde – alle anderen bekommen 1 Münze von ${n}!`, apply: payRound, bad: true },
  { text: (n) => `Spülmaschinen-Dienst! ${n} kassiert von allen 1 Münze.`, apply: collect },
  { text: (n) => `Stühlerücken! ${n} tauscht den Platz mit jemand anderem.`, apply: swapRandom },
];

const HAFEN: PartyEvent[] = [
  {
    text: (n) => `Eine Möwe klaut ${n} 3 Münzen!`,
    apply: (b, id) => {
      b.addCoins(id, -3);
      b.fx('gull', [id]);
    },
    bad: true,
  },
  { text: (n) => `Fischmarkt-Schnäppchen! ${n} +5`, apply: (b, id) => b.addCoins(id, 5) },
  // Wer ein Schild hat, hält sich fest (das Schild bleibt) – für den, der hier landet, ist es Glück
  { text: () => 'Nebelhorn! Alle anderen 1 Feld zurück.', apply: (b, id) => b.pushBack(b.active.filter((o) => o !== id), 1, 'horn', id) },
  { text: (n) => `Flaschenpost! ${n} findet 4 Münzen.`, apply: (b, id) => b.addCoins(id, 4) },
  { text: (n) => `Zollkontrolle bei ${n}: −4`, apply: (b, id) => b.addCoins(id, -4), bad: true },
  { text: (n) => `Fischbrötchen! ${n} zahlt allen je 1.`, apply: payRound, bad: true },
  { text: (n) => `Kran-Panne! ${n} tauscht den Platz.`, apply: swapRandom },
];

const BERG: PartyEvent[] = [
  { text: (n) => `Steinschlag! ${n} 2 Felder zurück.`, apply: (b, id) => b.pushBack([id], 2, 'rock'), bad: true },
  { text: (n) => `Murmeltier findet 4 Münzen für ${n}!`, apply: (b, id) => b.addCoins(id, 4) },
  { text: (n) => `Nebel! ${n}: nächster Wurf nur 1–3.`, apply: (b, id) => b.addFog(id), bad: true },
  { text: (n) => `Hüttenwirt spendiert ${n} 5 Münzen!`, apply: (b, id) => b.addCoins(id, 5) },
  { text: (n) => `${n} verliert die Wanderkarte: −3`, apply: (b, id) => b.addCoins(id, -3), bad: true },
  { text: (n) => `Gipfelschnaps: alle zahlen ${n} 1!`, apply: collect },
  { text: (n) => `Almabtrieb! ${n} tauscht den Platz.`, apply: swapRandom },
];

export const BOARD_EVENTS: Record<BoardId, PartyEvent[]> = { garten: GARTEN, hafen: HAFEN, berg: BERG };
