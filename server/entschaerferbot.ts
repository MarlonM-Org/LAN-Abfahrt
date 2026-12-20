/**
 * Bombenentschärfer: Bot-Verhalten. Nur der Bot am Zug als Entschärfer tut etwas – er bekommt die Lösung über
 * `EntPrivate.bot` (Bots können nicht zuhören), „hört“ vor jedem Modul ein paar Sekunden zu und vergreift sich ab und
 * zu (Strike). Bot-Experten machen nichts am Handy: Ihre Zurufe an einen menschlichen Entschärfer erzeugt der Server
 * (`EntState.tip`).
 */
import type { GameState, PrivateState } from '../shared/types';
import { ENT_DIRS, ENT_LAMPS, type EntBotStep, type EntState, entHoldCount, entMorsePlayMs } from '../shared/entschaerfer';

export interface EntBotHost {
  id: string;
  priv: PrivateState;
  state: GameState | null;
  send(action: string, payload?: unknown): void;
  once(key: string, fn: () => Promise<void> | void): void;
}

interface Mem {
  /** Modul, dem der Bot gerade „zuhört“ (Bombe-Modul) */
  focus: string;
}

const mems = new WeakMap<EntBotHost, Mem>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cur = (bot: EntBotHost) => (bot.state?.mini?.kind === 'entschaerfer' && bot.state.phase === 'mini' ? bot.state.mini.state : null);
const plan = (bot: EntBotHost) => (bot.priv?.kind === 'entschaerfer' ? (bot.priv.state.bot ?? null) : null);
/** Wahrscheinlichkeit, sich bei einer entscheidenden Handlung zu vergreifen */
const OOPS = 0.06;

export function entschaerferBot(bot: EntBotHost, st: EntState) {
  if (st.sub !== 'defuse' || st.defuser !== bot.id || st.paused) return;
  bot.once('ent-act', () => act(bot));
}

async function act(bot: EntBotHost) {
  let mem = mems.get(bot);
  if (!mem) mems.set(bot, (mem = { focus: '' }));
  const st0 = cur(bot);
  if (!st0 || st0.sub !== 'defuse') return;
  const m = st0.mods.findIndex((x) => !x.done);
  if (m < 0) return;
  const focus = `${st0.bomb}-${m}`;
  if (mem.focus !== focus) {
    mem.focus = focus;
    if (st0.sel !== m) bot.send('sel', { m });
    // Zuhören, bis die Experten die Seite gefunden haben
    await sleep(rand(2500, 5500));
  } else {
    await sleep(rand(650, 1400));
  }
  const st = cur(bot);
  const step = plan(bot)?.[m];
  const view = st?.mods[m];
  if (!st || st.sub !== 'defuse' || st.defuser !== bot.id || !step || !view || view.done) return;
  await doStep(bot, m, step, st);
}

async function doStep(bot: EntBotHost, m: number, step: EntBotStep, st: EntState) {
  const oops = Math.random() < OOPS;
  const view = st.mods[m];
  switch (step.kind) {
    case 'draehte': {
      if (view.kind !== 'draehte') return;
      const wrong = view.cut.map((c, i) => (!c && i !== step.cut ? i : -1)).filter((i) => i >= 0);
      const w = oops && wrong.length ? wrong[Math.floor(Math.random() * wrong.length)] : step.cut;
      bot.send('cut', { m, w });
      return;
    }
    case 'knopf': {
      bot.send('press', { m });
      if (step.tap && !oops) {
        await sleep(rand(120, 260));
        bot.send('release', { m });
        return;
      }
      // Halten: auf den Leuchtring warten, dann bis zur Zahl zählen
      const t0 = Date.now();
      let ring: string | null = null;
      for (let k = 0; k < 20 && !ring; k++) {
        await sleep(100);
        const v = cur(bot)?.mods[m];
        ring = v?.kind === 'knopf' ? v.ring : null;
      }
      const target = ring ? step.release[ring as keyof typeof step.release] + (oops && !step.tap ? 1 : 0) : 2;
      const holdMs = (target - 1) * 1000 + rand(300, 600);
      await sleep(Math.max(0, holdMs - (Date.now() - t0)));
      if (entHoldCount(Date.now() - t0) !== target) await sleep(100);
      bot.send('release', { m });
      return;
    }
    case 'symbole': {
      if (view.kind !== 'symbole') return;
      const next = step.order.find((i) => !view.pressed[i]);
      if (next == null) return;
      const others = [0, 1, 2, 3].filter((i) => i !== next && !view.pressed[i]);
      bot.send('sym', { m, i: oops && others.length ? others[0] : next });
      return;
    }
    case 'lampen': {
      if (view.kind !== 'lampen') return;
      const want = step.press[view.got];
      if (!want) return;
      bot.send('lamp', { m, c: oops ? ENT_LAMPS.find((c) => c !== want) : want });
      return;
    }
    case 'morse': {
      if (view.kind !== 'morse') return;
      // Erst das Signal empfangen und (zum Schein) mitlesen – fürs Publikum am TV
      if (!view.rx) {
        bot.send('rx', { m });
        await sleep(entMorsePlayMs(view.code) * rand(0.6, 1));
        return;
      }
      if (view.dial === step.ch || (oops && Math.abs(view.dial - step.ch) === 1)) bot.send('tx', { m });
      else bot.send('dial', { m, d: Math.sign(step.ch - view.dial) });
      return;
    }
    case 'schacht': {
      const d = step.path[0];
      if (!d) return;
      bot.send('move', { m, d: oops ? ENT_DIRS.find((x) => x !== d) : d });
      return;
    }
  }
}
