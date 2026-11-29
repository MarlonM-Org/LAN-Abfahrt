/**
 * Bots als Zuschauer: Wer raus ist, schickt ab und zu ein Emote (manchmal mehrere schnell hintereinander),
 * setzt einmal pro Runde auf einen Lebenden und schickt im Sumo-Steg Wellen.
 */
import type { GameState } from '../shared/types';
import { EMOTES, type SpectatorInfo } from '../shared/spectator';

export interface SpectatorBotHost {
  id: string;
  send(action: string, payload?: unknown): void;
  socket: { emit(ev: 'emote', e: string): unknown };
}

interface Mem {
  emoteAt: number;
  betKey: string;
  betAt: number;
  waveAt: number;
}

const mems = new WeakMap<SpectatorBotHost, Mem>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export function spectatorBot(bot: SpectatorBotHost, s: GameState) {
  if (s.phase !== 'mini' || !s.mini) return;
  let mem = mems.get(bot);
  if (!mem) mems.set(bot, (mem = { emoteAt: Date.now() + rand(3000, 12000), betKey: '', betAt: 0, waveAt: 0 }));
  const now = Date.now();
  const st = s.mini.state as unknown as { spectator?: SpectatorInfo };
  const spec = st.spectator;
  const watching = (s.inGame && !s.inGame.includes(bot.id)) || (spec ? !spec.alive.includes(bot.id) : false);

  // Emotes: nur wer zuschaut, und nur gelegentlich – manchmal eine kurze Salve (es gibt keine Abklingzeit)
  if (watching && now >= mem.emoteAt) {
    mem.emoteAt = now + rand(5000, 16000);
    const e = pick(EMOTES).id;
    const n = Math.random() < 0.3 ? 2 + Math.floor(Math.random() * 4) : 1;
    for (let k = 0; k < n; k++) setTimeout(() => bot.socket.emit('emote', k && Math.random() < 0.3 ? pick(EMOTES).id : e), k * rand(90, 160));
  }

  // Wetten: einmal pro Runde, mit kurzer Bedenkzeit
  if (spec?.open && watching && !spec.bets[bot.id] && spec.alive.length >= 2) {
    const key = `${s.mini.kind}-${spec.round}`;
    if (mem.betKey !== key) {
      mem.betKey = key;
      mem.betAt = now + rand(600, 3500);
    } else if (mem.betAt && now >= mem.betAt) {
      mem.betAt = 0;
      bot.send('bet', { on: pick(spec.alive) });
    }
  }

  // Sumo-Steg: Wellen der Ausgeschiedenen
  const m = s.mini;
  if (m.kind === 'sumo' && m.state.sub === 'play') {
    const g = m.state.ghosts?.[bot.id];
    if (!g || g.cd > 0) return;
    if (!mem.waveAt) mem.waveAt = now + rand(500, 4000);
    if (now >= mem.waveAt) {
      mem.waveAt = 0;
      bot.send('wave');
    }
  }
}
