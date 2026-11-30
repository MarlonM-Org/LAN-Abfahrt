import type { BoardAsk, BoardState, ItemKind } from '../shared/types';
import { BAHN_PRICE, BLITZ_FELD, ITEM_INFO, cocktailPrice } from '../shared/games';
import { bahnPartner, boardDef, fieldSteps } from '../shared/boards';

/**
 * Bot-Entscheidungen auf dem Spielbrett – auf jedem Brett (`BoardState.board`; reine Funktionen – `server/botclient.ts` schickt sie ab,
 * `scripts/test-brett.ts` prüft sie): Kiosk-Einkauf, Item-Einsatz, Gartenbahn, Showdown-Gegner, Gabelung
 * und das Verhalten in den Blitz-Spielen. Wege misst der Bot auf dem Wege-Graphen des laufenden Bretts.
 */

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Felder bis zur Bar (−1 = unerreichbar) */
export const barDist = (b: BoardState, id: string) => fieldSteps(boardDef(b.board), b.pos[id], b.barField);

/** Nächster Cocktail-Preis für diesen Spieler */
const nextPrice = (b: BoardState, id: string) => cocktailPrice(b.stats[id]?.bought ?? 0);

/** Wer führt (Cocktails, dann Münzen)? */
function leader(b: BoardState, ids: string[]): string | null {
  return [...ids].sort((x, y) => b.cocktails[y] - b.cocktails[x] || b.coins[y] - b.coins[x])[0] ?? null;
}

/**
 * Kiosk: sinnvoll einkaufen – Geld für den nächsten Cocktail bleibt möglichst übrig. Bewertet jedes Angebot nach Lage
 * (Bar weit weg → Doppelwürfel/Taxi, Bar knapp voraus → Glückswürfel, jemand hat Cocktails → Klau, genug Geld → Doppelcocktail),
 * dazu etwas Zufall; manchmal wird nichts gekauft.
 */
export function botShopPick(b: BoardState, id: string, offer: ItemKind[]): ItemKind | null {
  if (!offer.length || Math.random() < 0.15) return null;
  const coins = b.coins[id] ?? 0;
  const dist = barDist(b, id);
  const others = b.order.filter((o) => o !== id);
  const someoneHas = others.some((o) => b.cocktails[o] > 0);
  const score = (k: ItemKind): number => {
    const rest = coins - ITEM_INFO[k].price;
    let v = Math.random() * 2;
    // Nach dem Kauf noch Geld für den Cocktail? Sonst nur, wenn das Item selbst einen Cocktail bringt
    if (rest < nextPrice(b, id) && k !== 'klau') v -= 2;
    if (k === 'dice2') v += dist > 6 ? 3 : 1;
    if (k === 'taxi') v += dist > 7 && rest >= nextPrice(b, id) ? 4 : -1;
    if (k === 'gluck') v += dist >= 1 && dist <= 3 ? 3 : 0.5;
    if (k === 'klau') v += someoneHas ? 4 : 1.5;
    if (k === 'doppel') v += coins >= nextPrice(b, id) + ITEM_INFO.doppel.price ? 3.5 : 0;
    if (k === 'wind') v += 1.5;
    if (k === 'ring') v += 1.5;
    if (k === 'schild') v += 1;
    return v;
  };
  const best = [...offer].sort((x, y) => score(y) - score(x))[0];
  return score(best) > 0.5 ? best : null;
}

/** Würfelfenster: Item einsetzen? (Tauschring mit Ziel: wer am nächsten vor der Bar steht) */
export function botUseItem(b: BoardState, id: string): { use: boolean; target?: string } {
  const item = b.items?.[id];
  if (!item || !ITEM_INFO[item].active) return { use: false };
  const dist = barDist(b, id);
  const others = b.order.filter((o) => o !== id && o in b.pos);
  if (item === 'ring') {
    if (!others.length) return { use: false };
    // Mit dem tauschen, der näher an der Bar steht (sonst lieber aufheben)
    const best = [...others].sort((x, y) => barDist(b, x) - barDist(b, y))[0];
    const better = barDist(b, best) >= 0 && (dist < 0 || barDist(b, best) < dist);
    return better ? { use: true, target: best } : { use: Math.random() < 0.2, target: best };
  }
  if (item === 'gluck') return { use: dist >= 1 && dist <= 3 ? true : Math.random() < 0.2 };
  if (item === 'dice2') return { use: dist > 5 || Math.random() < 0.3 };
  if (item === 'taxi') return { use: (dist > 6 && (b.coins[id] ?? 0) >= nextPrice(b, id)) || Math.random() < 0.15 };
  if (item === 'klau') return { use: others.some((o) => b.cocktails[o] > 0) || Math.random() < 0.3 };
  return { use: Math.random() < 0.85 };
}

/** Teleport (Gartenbahn, Fähre, Seilbahn): fahren, wenn die Bar von der anderen Station aus näher ist – oder aus Spaß */
export function botBahn(b: BoardState, ask: BoardAsk): boolean {
  const id = ask.playerId;
  if ((b.coins[id] ?? 0) < (ask.price ?? BAHN_PRICE)) return false;
  const def = boardDef(b.board);
  const here = fieldSteps(def, b.pos[id], b.barField);
  const there = fieldSteps(def, ask.to ?? bahnPartner(def, b.pos[id]), b.barField);
  if (there >= 0 && (here < 0 || there < here)) return true;
  return Math.random() < 0.15;
}

/** Showdown: meist gegen den Führenden (der hat Cocktails zu verlieren), sonst zufällig */
export function botShowdownPick(b: BoardState, ask: BoardAsk): string | null {
  const opts = ask.options ?? [];
  if (!opts.length) return null;
  return Math.random() < 0.75 ? leader(b, opts) : opts[Math.floor(Math.random() * opts.length)];
}

/**
 * Blitz-Spiele: so spielt ein Bot. Tipp-Sturm: 6–11 Tipps pro Sekunde. Stoppuhr: 5,00 s ± Zittern.
 * Schnellziehen: 230–450 ms nach dem Signal, ab und zu ein Fehlstart. Blind stoppen ist schwer – Bots liegen typisch ±0,3 s daneben.
 */
export function botBlitzPlan(): { tapHz: number; stopAt: number; reactMs: number; falseStart: boolean } {
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  return {
    tapHz: rand(6, 11),
    stopAt: Math.round(BLITZ_FELD.STOPP_TARGET_MS + gauss() * 800),
    reactMs: Math.round(rand(230, 450)),
    falseStart: Math.random() < 0.07,
  };
}
