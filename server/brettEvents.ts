import type { BoardId } from '../shared/boards';
import type { Board } from './board';

/**
 * Ereignisfelder je Brett: kurzer Text in der TV-Kopfzeile – „Emoji Stichwort! Name ±Zahl“ (Text-Diät, die Wirkung
 * als Zahl sieht man nur hier) – und die Wirkung. `bad` = Pech-Ereignis, das Schutzschild hält es ab. Das Gartenfest hat
 * seine Ereignisse (Wirkung) von Stufe 3/4 unverändert; Hafenstadt und Berghütte bringen eigene mit (Möwe, Nebelhorn,
 * Steinschlag, Nebel …).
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
  { text: (n) => `🎟️ Tombola! ${n} +5`, apply: (b, id) => b.addCoins(id, 5) },
  { text: (n) => `🐝 Wespe! ${n} −4`, apply: (b, id) => b.addCoins(id, -4), bad: true },
  { text: (n) => `😠 Nachbar! ${n} −3`, apply: (b, id) => b.addCoins(id, -3), bad: true },
  { text: (n) => `♻️ Pfand! ${n} +4`, apply: (b, id) => b.addCoins(id, 4) },
  { text: (n) => `🍻 Runde! ${n} zahlt allen 1`, apply: payRound, bad: true },
  { text: (n) => `🍽️ Spüldienst! ${n} +1 von allen`, apply: collect },
  { text: (n) => `🪑 Stühlerücken! ${n} ⇄`, apply: swapRandom },
];

const HAFEN: PartyEvent[] = [
  {
    text: (n) => `🐦 Möwe! ${n} −3`,
    apply: (b, id) => {
      b.addCoins(id, -3);
      b.fx('gull', [id]);
    },
    bad: true,
  },
  { text: (n) => `🐟 Fischmarkt! ${n} +5`, apply: (b, id) => b.addCoins(id, 5) },
  // Wer ein Schild hat, hält sich fest (das Schild bleibt) – für den, der hier landet, ist es Glück
  { text: () => '📯 Nebelhorn! Andere −1 Feld', apply: (b, id) => b.pushBack(b.active.filter((o) => o !== id), 1, 'horn', id) },
  { text: (n) => `🍾 Flaschenpost! ${n} +4`, apply: (b, id) => b.addCoins(id, 4) },
  { text: (n) => `🛃 Zoll! ${n} −4`, apply: (b, id) => b.addCoins(id, -4), bad: true },
  { text: (n) => `🥪 Brötchen! ${n} zahlt allen 1`, apply: payRound, bad: true },
  { text: (n) => `🏗️ Kran-Panne! ${n} ⇄`, apply: swapRandom },
];

const BERG: PartyEvent[] = [
  { text: (n) => `🪨 Steinschlag! ${n} −2 Felder`, apply: (b, id) => b.pushBack([id], 2, 'rock'), bad: true },
  { text: (n) => `🐾 Murmeltier! ${n} +4`, apply: (b, id) => b.addCoins(id, 4) },
  { text: (n) => `🌫️ Nebel! ${n}: 🎲 1–3`, apply: (b, id) => b.addFog(id), bad: true },
  { text: (n) => `🍺 Hüttenwirt! ${n} +5`, apply: (b, id) => b.addCoins(id, 5) },
  { text: (n) => `🗺️ Wanderkarte weg! ${n} −3`, apply: (b, id) => b.addCoins(id, -3), bad: true },
  { text: (n) => `🥃 Schnaps! ${n} +1 von allen`, apply: collect },
  { text: (n) => `🐄 Almabtrieb! ${n} ⇄`, apply: swapRandom },
];

export const BOARD_EVENTS: Record<BoardId, PartyEvent[]> = { garten: GARTEN, hafen: HAFEN, berg: BERG };
