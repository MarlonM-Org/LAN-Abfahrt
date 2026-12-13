/**
 * Wer bin ich?: Bot-Verhalten (zum Durchtesten ohne Menschen).
 * - VIP-Bot: startet nach kurzer Pause – jedes zweite Mal mit selbst gewählten Kategorien (zwei, die passen)
 * - Fragender Bot: gibt nach ein paar Sekunden ab; ab dem 5. Zug löst er manchmal auf
 * - Fragt ein anderer Bot, „errät“ er sich ab dem 2. Zug manchmal (ein Zuschauer-Bot drückt Erraten), ganz selten
 *   tauscht einer die Figur („Kennen wir nicht“)
 * Fragt ein Mensch, tun Bots nichts – Erraten/Weiter drückt der Mensch (oder er löst auf).
 */
import type { GameState, PrivateState } from '../shared/types';
import { type WbState, wbCandidates } from '../shared/werbinich';

export interface WerbinichBotHost {
  id: string;
  priv: PrivateState;
  state: GameState | null;
  socket: { emit(ev: string, ...args: unknown[]): unknown };
  send(action: string, payload?: unknown): void;
  once(key: string, fn: () => Promise<void> | void): void;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function werbinichBot(bot: WerbinichBotHost, st: WbState, vip: boolean) {
  const cur = () => (bot.state?.mini?.kind === 'werbinich' ? bot.state.mini.state : null);
  const isBot = (id: string) => !!bot.state?.players.find((p) => p.id === id)?.bot;

  if (st.sub === 'setup') {
    if (!vip) return;
    bot.once('wb-start', async () => {
      await sleep(rand(1500, 2500));
      const s = cur();
      if (s?.sub !== 'setup') return;
      if (Math.random() < 0.5) {
        const cands = wbCandidates({ ...s.config, mode: 'zufall' }, s.players.length).sort(() => Math.random() - 0.5);
        for (const id of cands.slice(0, 2)) {
          bot.socket.emit('vip:mini', `cat:${id}`);
          await sleep(300);
        }
      }
      bot.socket.emit('vip:mini', 'start');
    });
    return;
  }
  if (st.sub !== 'play' || !st.turn) return;
  const asker = st.turn;
  const turnNo = st.turnNo;

  if (asker === bot.id) {
    bot.once(`wb-ask-${st.deal}-${turnNo}`, async () => {
      await sleep(rand(2500, 4500));
      const s = cur();
      if (s?.turn !== bot.id || s.turnNo !== turnNo) return;
      if ((s.turns[bot.id] ?? 0) >= 5 && Math.random() < 0.3) bot.send('give');
      else bot.send('next', { turn: turnNo });
    });
    return;
  }
  if (!isBot(asker) || st.status[bot.id] === undefined) return;
  bot.once(`wb-look-${st.deal}-${turnNo}`, async () => {
    await sleep(rand(800, 2200));
    const s = cur();
    if (s?.turn !== asker || s.turnNo !== turnNo) return;
    const p = bot.priv?.kind === 'werbinich' ? bot.priv.state : null;
    if (s.spare && p && Math.random() < 0.04) return bot.send('swap', { target: asker, char: p.others[asker] });
    if ((s.turns[asker] ?? 0) >= 2 && Math.random() < 0.3) bot.send('solved', { target: asker, turn: turnNo });
  });
}
