/**
 * Stirnraten: Bot-Verhalten.
 * Als VIP startet er nach dem Setup mit allen Kategorien. Als Rater drückt er nach kurzem Zögern LOS und „kippt“ dann
 * alle paar Sekunden – meist erraten, sonst weiter (er hört die Erklärungen ja nicht). Als Erklärer oder Gegner tut
 * er nichts, damit Menschen am Tisch selbst werten.
 */
import type { GameState, PrivateState } from '../shared/types';
import type { StirnState } from '../shared/stirn';

export interface StirnBotHost {
  id: string;
  priv: PrivateState;
  state: GameState | null;
  socket: { emit(ev: string, ...args: unknown[]): unknown };
  send(action: string, payload?: unknown): void;
  once(key: string, fn: () => Promise<void> | void): void;
}

/** Wie oft der Bot-Rater einen Begriff „errät“ */
const HIT_CHANCE = 0.62;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const live = (bot: StirnBotHost) => (bot.state?.mini?.kind === 'stirn' ? bot.state.mini.state : null);

export function stirnBot(bot: StirnBotHost, st: StirnState, vip: boolean) {
  if (vip && st.sub === 'setup') {
    bot.once('stirn-setup', async () => {
      await sleep(2500);
      if (live(bot)?.sub === 'setup') bot.socket.emit('vip:mini', 'go');
    });
  }
  if (st.rater !== bot.id) return;
  const turn = st.turn;
  if (st.sub === 'ready') {
    bot.once(`stirn-start-${turn}`, async () => {
      await sleep(rand(1200, 2600));
      const s = live(bot);
      if (s?.sub === 'ready' && s.turn === turn && s.rater === bot.id) bot.send('start', { turn, mode: 'tilt' });
    });
  }
  if (st.sub === 'play') {
    const w = st.wordNo;
    bot.once(`stirn-word-${turn}-${w}`, async () => {
      await sleep(rand(2200, 6500));
      const s = live(bot);
      if (s?.sub !== 'play' || s.turn !== turn || s.wordNo !== w) return;
      bot.send(Math.random() < HIT_CHANCE ? 'hit' : 'pass', { turn, w });
    });
  }
}
