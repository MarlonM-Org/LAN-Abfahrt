/**
 * Drachenboot: Bot-Verhalten. Der Bot liest die Trommelschläge aus dem Snapshot (sie stehen ≈ 3 s im Voraus drin)
 * und plant für jeden Schlag einen Paddelschlag mit eigener Takt-Ungenauigkeit (`drBotStroke`: Normalverteilung,
 * ab und zu verpasst, in der RUHE meist brav still). Gesendet wird zum geplanten Zeitpunkt mit Zeitstempel – die
 * Reaktionszeit des Bot-Clients verschiebt nur die Ankunft, nicht den Schlag (wie beim Handy).
 * In der Aufwärmrunde paddelt er nicht (der Bot-Client ruft das nur in Phase `mini` auf).
 */
import type { GameState } from '../shared/types';
import { type DracheState, drBotStroke } from '../shared/drache';

export interface DracheBotHost {
  id: string;
  state: GameState | null;
  send(action: string, payload?: unknown): void;
}

interface Mem {
  /** Rennen (Startzeit), für das geplant wird */
  race: number;
  planned: Set<number>;
  sigma: number;
  miss: number;
  oops: number;
}

const mems = new WeakMap<DracheBotHost, Mem>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function dracheBot(bot: DracheBotHost, st: DracheState) {
  let mem = mems.get(bot);
  // Jeder Bot hat sein eigenes Taktgefühl
  if (!mem) mems.set(bot, (mem = { race: -1, planned: new Set(), sigma: rand(45, 100), miss: rand(0.02, 0.06), oops: rand(0.03, 0.1) }));
  if (mem.race !== st.t0) {
    mem.race = st.t0;
    mem.planned.clear();
  }
  if (st.sub === 'over' || !st.players[bot.id]) return;
  const now = Date.now();
  for (const b of st.beats) {
    if (mem.planned.has(b.i) || b.at < st.t0) continue;
    const target = b.at + st.shift;
    // Zu knapp (oder vorbei): auslassen; zu weit weg: später planen
    if (target < now + 30) {
      mem.planned.add(b.i);
      continue;
    }
    if (target > now + 1500) continue;
    mem.planned.add(b.i);
    const at = drBotStroke(b, st.shift, mem);
    if (at === null) continue;
    const race = st.t0;
    setTimeout(
      () => {
        const m = bot.state?.mini;
        if (m?.kind === 'drache' && m.state.t0 === race && m.state.sub !== 'over') bot.send('stroke', { t: Date.now() });
      },
      Math.max(0, at - now),
    );
  }
}
