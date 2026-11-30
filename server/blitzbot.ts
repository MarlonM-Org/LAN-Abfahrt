/**
 * Blitz-Chaos: Bot-Verhalten. Zu Beginn jedes Mikrospiels entscheidet der Bot per Zufall, ob er es schafft – die
 * Chance sinkt mit dem Tempo (und im Boss), leichte Bots patzen öfter. Dann „spielt“ er mit dem Lösungs-Finger
 * (`shared/blitzSolve.ts`) eine passende Eingabe mit menschlichem Tempo und schickt sie, sobald sein Finger
 * fertig wäre – genau wie ein Handy (Zeitstempel ab seinem eigenen Rundenstart). „Nicht drücken“ geschafft =
 * gar nichts schicken. In der Aufwärmrunde steht er still (der Bot-Client ruft das nur in Phase `mini` auf).
 */
import type { BlitzState } from '../shared/blitz';
import { type BlitzPlan, blitzSolve } from '../shared/blitzSolve';

export interface BlitzBotHost {
  id: string;
  send(action: string, payload?: unknown): void;
}

interface Mem {
  seq: number;
  start: number;
  plan: BlitzPlan | null;
  sent: boolean;
}

const mems = new WeakMap<BlitzBotHost, Mem>();

/** Erfolgschance eines Bots: sinkt pro Tempo-Stufe, im Boss etwas mehr; `miss` = Patzer-Neigung der Bot-Stärke */
export const blitzBotChance = (tempo: number, boss: boolean, miss: number) => Math.max(0.3, Math.min(0.97, 0.95 - 1.5 * miss - 0.055 * tempo - (boss ? 0.08 : 0)));

export function blitzBot(bot: BlitzBotHost, st: BlitzState, miss: number) {
  let mem = mems.get(bot);
  if (!mem) {
    mem = { seq: -1, start: 0, plan: null, sent: true };
    mems.set(bot, mem);
  }
  const me = st.players[bot.id];
  const m = st.micro;
  if (st.practice || !me?.alive || me.away || st.sub !== 'play' || !m) return;
  const now = Date.now();
  if (mem.seq !== m.seq) {
    mem.seq = m.seq;
    mem.start = now;
    const ok = Math.random() < blitzBotChance(st.tempo, m.boss, miss);
    mem.plan = blitzSolve(m, ok, Math.random);
    // Nicht drücken + geschafft: einfach nichts tun
    mem.sent = m.id === 'knopf' && ok;
  }
  if (mem.sent || !mem.plan || me.v !== null) return;
  const el = now - mem.start;
  if (el < mem.plan.te) return;
  mem.sent = true;
  bot.send('res', { seq: m.seq, te: Math.min(mem.plan.te, el), i: mem.plan.i });
}
