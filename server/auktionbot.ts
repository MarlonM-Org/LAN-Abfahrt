/**
 * Flohmarkt-Auktion: Bot-Verhalten.
 * Schätzt den Wert eines Fundstücks aus den eigenen geheimen Hinweisen (ohne Hinweis: Bauchgefühl um den Durchschnitt),
 * bietet einen zufälligen Anteil davon – mit genauem Wert mutiger, ohne Hinweis vorsichtig – und hält Geld zurück, wenn
 * später noch ein Stück kommt, das er für wertvoller hält. Serienteile sind ihm mehr wert, je mehr er schon hat.
 * Die reine Rechnung (`auktionBotBid`) nutzt auch die Balance-Simulation in `scripts/test-auktion.ts`.
 */
import type { GameState, PrivateState } from '../shared/types';
import { AUKTION, type AuktionHint, type AuktionItem, type AuktionState, setBonus } from '../shared/auktion';

/** Durchschnittlicher Wert eines Einzelstücks ohne jeden Hinweis (aus der Mischung in `auktionLots`) */
export const AUKTION_PRIOR = 34;

/** Geschätzter Wert eines Stücks aus Sicht eines Spielers (`hints` = seine Hinweise, leer = ahnungslos) */
export function auktionEstimate(items: AuktionItem[], idx: number, me: string, hints: AuktionHint[]): number {
  const it = items[idx];
  if (!it) return 0;
  if (it.set) {
    const mine = items.filter((x) => x.set && x.owner === me).length;
    const owners = new Map<string, number>();
    for (const x of items) if (x.set && x.owner && x.owner !== me) owners.set(x.owner, (owners.get(x.owner) ?? 0) + 1);
    const theirs = Math.max(0, ...owners.values());
    const open = items.filter((x) => x.set && x.idx !== idx && (x.status === 'wait' || x.status === 'now')).length;
    let v = 10 + setBonus(mine + 1) - setBonus(mine);
    // Hoffnung auf die ganze Serie, solange kein anderer ein Teil hat
    if (!theirs && open > 0) v += mine === 0 ? 6 : 12;
    // Dem Sammler das nächste Teil wegschnappen
    if (theirs) v += (setBonus(theirs + 1) - setBonus(theirs)) * 0.4;
    return v;
  }
  const h = hints.find((x) => x.item === idx);
  if (!h) return AUKTION_PRIOR;
  switch (h.kind) {
    case 'exact':
      return h.lo ?? 0;
    case 'range':
      return ((h.lo ?? 0) + (h.hi ?? 0)) / 2;
    case 'min':
      return (h.lo ?? 0) + 12;
    case 'max':
      return Math.min((h.hi ?? 0) * 0.45, AUKTION_PRIOR);
    case 'fake':
      return 1;
    case 'echt':
      return AUKTION_PRIOR + 3;
  }
}

/**
 * Gebot eines Bots für das aktuelle Stück: Anteil der Schätzung (genau bekannt 60–85 %, unscharf 50–78 %,
 * ohne Hinweis 30–55 %), unter 5 € Schätzung passt er. Kommt später ein Stück, das er für deutlich wertvoller hält,
 * legt er dafür Geld zurück.
 */
export function auktionBotBid(st: Pick<AuktionState, 'items' | 'round' | 'money'>, me: string, hints: AuktionHint[], rnd: () => number = Math.random): number {
  const idx = st.round - 1;
  const money = st.money[me] ?? 0;
  const est = auktionEstimate(st.items, idx, me, hints);
  if (est < 5 || money <= 0) return 0;
  const h = hints.find((x) => x.item === idx);
  const sure = h?.kind === 'exact';
  const [a, b] = st.items[idx]?.set ? [0.55, 0.8] : sure ? [0.6, 0.85] : h ? [0.5, 0.78] : [0.3, 0.55];
  let bid = est * (a + rnd() * (b - a));
  // Geld zurücklegen für ein späteres, (vermutlich) wertvolleres Stück
  const later = st.items.filter((x) => x.idx > idx && x.status === 'wait').map((x) => auktionEstimate(st.items, x.idx, me, hints));
  const best = Math.max(0, ...later);
  if (best > est * 1.3) bid = Math.min(bid, money - best * 0.55);
  return Math.max(0, Math.min(money, AUKTION.MAX_BID, Math.round(bid)));
}

export interface AuktionBotHost {
  id: string;
  priv: PrivateState;
  state: GameState | null;
  send(action: string, payload?: unknown): void;
  once(key: string, fn: () => Promise<void> | void): void;
}

const done = new WeakMap<AuktionBotHost, Set<string>>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const live = (bot: AuktionBotHost) => (bot.state?.mini?.kind === 'auktion' ? bot.state.mini.state : null);

export function auktionBot(bot: AuktionBotHost, st: AuktionState) {
  let mem = done.get(bot);
  if (!mem) done.set(bot, (mem = new Set()));
  // Spielende: Gedächtnis leeren (sonst bietet der Bot bei „Nochmal“ in Runde 1 nicht)
  if (st.sub === 'over') return mem.clear();
  if (!st.players.includes(bot.id) || st.sub !== 'bid') return;
  const r = st.round;
  const p = bot.priv?.kind === 'auktion' && bot.priv.state.round === r && bot.priv.state.sub === 'bid' ? bot.priv.state : null;
  if (!p || p.bid !== null || mem.has(`b-${r}`)) return;
  mem.add(`b-${r}`);
  const hints = p.hints;
  bot.once(`ak-b-${r}`, async () => {
    await sleep(rand(1800, 7500));
    const cur = live(bot);
    if (cur?.sub === 'bid' && cur.round === r && !cur.bidDone.includes(bot.id)) bot.send('bid', { round: r, value: auktionBotBid(cur, bot.id, hints) });
  });
}
