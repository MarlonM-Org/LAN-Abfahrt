/**
 * Heiße Kartoffel: Bot-Verhalten. Landet eine Kartoffel beim Bot, wartet er eine menschliche Reaktionszeit (je nach
 * Bot-Stärke, ab und zu ein Fummler), pustet bei einer glühenden Kartoffel 3× und wischt dann weiter – meist in
 * Wurfrichtung (nicht zurück zum Werfer), manchmal im Bogen. Er sieht nur den Snapshot (die Lunte kennt er nicht).
 * In der Aufwärmrunde steht er still (der Bot-Client ruft das nur in Phase `mini` auf; dort wirft der Server für ihn).
 */
import { type KfState, kfTarget } from '../shared/kartoffel';

export interface KartoffelBotHost {
  id: string;
  send(action: string, payload?: unknown): void;
}

interface Hold {
  /** Ab dann reagiert er (Serverzeit-unabhängig: lokale Uhr des Bots) */
  at: number;
  nextBlow: number;
  /** Wurf geschickt um (0 = noch nicht) – kam er nicht an, nach 1,5 s nochmal */
  sentAt: number;
}

const mems = new WeakMap<KartoffelBotHost, Map<string, Hold>>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Reaktionszeit eines Bots (ms): Menschen-Verzögerung der Bot-Stärke + Griff zum Handy, ab und zu ein Fummler */
export function kfBotDelay(human: { lag: [number, number]; miss: number }, rnd: () => number = Math.random): number {
  const base = human.lag[0] + rnd() * (human.lag[1] - human.lag[0]) + 230 + rnd() * 420;
  return Math.round(rnd() < human.miss * 2 ? base + 400 + rnd() * 600 : base);
}

/** Richtung und Bogen: weiter in Wurfrichtung (nicht zurück zum Werfer), selten andersrum, manchmal im Bogen */
export function kfBotThrow(st: KfState, me: string, p: { dir: 1 | -1; from: string | null }, rnd: () => number = Math.random): { dir: 1 | -1; arc: boolean } {
  const ok = (id: string) => !!st.players[id]?.alive && !st.players[id]?.away;
  let dir: 1 | -1 = p.from ? p.dir : rnd() < 0.5 ? 1 : -1;
  if (rnd() < 0.2) dir = dir === 1 ? -1 : 1;
  // Nie direkt zurück zum Werfer, wenn es auch anders geht
  if (p.from && kfTarget(st.order, ok, me, dir) === p.from) {
    const other: 1 | -1 = dir === 1 ? -1 : 1;
    if (kfTarget(st.order, ok, me, other) !== p.from) dir = other;
  }
  return { dir, arc: rnd() < 0.15 };
}

export function kartoffelBot(bot: KartoffelBotHost, st: KfState, human: { lag: [number, number]; miss: number }) {
  let mem = mems.get(bot);
  if (!mem) mems.set(bot, (mem = new Map()));
  const me = st.players[bot.id];
  if (st.practice || !me?.alive || st.sub !== 'play') return;
  const now = Date.now();
  const keep = new Set<string>();
  for (const p of st.potatoes) {
    if (p.holder !== bot.id) continue;
    const key = `${p.id}-${p.seq}`;
    keep.add(key);
    let h = mem.get(key);
    if (!h) mem.set(key, (h = { at: now + p.catchIn + kfBotDelay(human), nextBlow: 0, sentAt: 0 }));
    if ((h.sentAt && now - h.sentAt < 1500) || now < h.at) continue;
    if (p.blow > 0) {
      if (now >= h.nextBlow) {
        h.nextBlow = now + rand(110, 170);
        bot.send('blow', { p: p.id });
      }
      continue;
    }
    h.sentAt = now;
    const t = kfBotThrow(st, bot.id, p);
    bot.send('pass', { p: p.id, dir: t.dir, arc: t.arc });
  }
  for (const k of [...mem.keys()]) if (!keep.has(k)) mem.delete(k);
}
