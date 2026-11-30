/**
 * Geheimcode: Bot-Verhalten (Testspieler).
 * Melden: Ein Bot meldet sich als Funker, wenn sein Team noch keinen hat – mit Menschen im Team erst nach einer Weile.
 * Funker-Bot: sucht in den Wortgruppen (`GEHEIM_GROUPS`) eine mit möglichst vielen eigenen Agenten und ohne ALARM,
 * funkt eines ihrer Stichwörter (das die Prüfung besteht) und die Zahl der eigenen Treffer (höchstens 3) – darf schwach
 * sein, Gegner-Agenten in der Gruppe stören ihn nur ein wenig.
 * Rater-Bots: schlagen das Stichwort in denselben Gruppen nach und tippen eine passende verdeckte Karte (mit etwas
 * Zufall), nach so vielen Karten wie die Zahl meist „Fertig“. Ein Bot folgt der Stimme eines Teamkollegen, damit
 * schnell eine Mehrheit steht, und bestätigt nur, wenn keine Menschen mitraten – sonst stimmt er wie die Menschen und
 * überlässt ihnen das Aufdecken. Bots kennen den Lageplan nur als Funker (über `privateFor()` wie jedes Handy).
 */
import type { GameState, PrivateState, Team } from '../shared/types';
import { GEHEIM_GROUPS, type GcColor, type GcState, gcCheckClue, gcGroupsFor, gcOther } from '../shared/geheimcode';

export interface GcBotHost {
  id: string;
  priv: PrivateState;
  state: GameState | null;
  send(action: string, payload?: unknown): void;
  once(key: string, fn: () => Promise<void> | void): void;
}

interface Mem {
  words: string;
  done: Set<string>;
  tried: Set<string>;
}

const mems = new WeakMap<GcBotHost, Mem>();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cur = (bot: GcBotHost) => (bot.state?.mini?.kind === 'geheimcode' ? bot.state.mini.state : null);
const FALLBACK = ['Geheimakte', 'Dienstreise', 'Zufallstreffer', 'Irgendwas', 'Bauchgefühl', 'Kaffeepause'];

/** Hinweis für den Funker-Bot: beste Gruppe mit eigenen Agenten, ohne ALARM */
export function gcBotClue(st: GcState, key: GcColor[], team: Team, tried: ReadonlySet<string> = new Set()): { word: string; n: number } {
  const covered = st.words.flatMap((w, i) => (st.open[i] ? [] : [{ w, i }]));
  const coveredWords = covered.map((c) => c.w);
  let best: { score: number; word: string; n: number } | null = null;
  for (const g of GEHEIM_GROUPS) {
    const inG = covered.filter((c) => g.words.includes(c.w));
    if (inG.some((c) => key[c.i] === 'x')) continue;
    const own = inG.filter((c) => key[c.i] === team).length;
    if (!own) continue;
    const opp = inG.filter((c) => key[c.i] === gcOther(team)).length;
    const neutral = inG.filter((c) => key[c.i] === 'n').length;
    const word = g.hints.find((h) => !tried.has(h) && gcCheckClue(h, coveredWords).ok);
    if (!word) continue;
    const score = own * 2 - opp * 1.5 - neutral * 0.7 + Math.random() * 0.8;
    if (!best || score > best.score) best = { score, word, n: Math.min(own, 3) };
  }
  if (best) return { word: best.word, n: best.n };
  const word = FALLBACK.find((w) => !tried.has(w) && gcCheckClue(w, coveredWords).ok) ?? `Code${'xyz'[tried.size % 3]}`;
  return { word, n: 1 };
}

/** Karte, die ein Rater-Bot zum Hinweis tippt (−1 = Fertig) */
export function gcBotGuess(st: GcState): number {
  const covered = st.open.flatMap((o, i) => (o ? [] : [i]));
  if (!st.clue || !covered.length) return -1;
  const group = new Set(gcGroupsFor(st.clue.word).flatMap((g) => g.words));
  const fits = covered.filter((i) => group.has(st.words[i]));
  if (st.guesses >= 1 && (st.guesses >= st.clue.n || !fits.length) && Math.random() < 0.8) return -1;
  if (fits.length && Math.random() < 0.85) return fits[Math.floor(Math.random() * fits.length)];
  return covered[Math.floor(Math.random() * covered.length)];
}

export function geheimcodeBot(bot: GcBotHost, st: GcState) {
  const team: Team | null = st.teams.A.includes(bot.id) ? 'A' : st.teams.B.includes(bot.id) ? 'B' : null;
  if (!team) return;
  const words = st.words.join(',');
  let mem = mems.get(bot);
  if (!mem || mem.words !== words) mems.set(bot, (mem = { words, done: new Set(), tried: new Set() }));
  const priv = bot.priv?.kind === 'geheimcode' ? bot.priv.state : null;
  const players = bot.state?.players ?? [];
  const human = (id: string) => players.some((p) => p.id === id && !p.bot && p.connected);

  // Melden: Mit Menschen im Team länger warten – die sollen sich zuerst melden dürfen
  if (st.sub === 'pick' && !st.funker[team] && !mem.done.has('pick')) {
    mem.done.add('pick');
    const wait = st.teams[team].some(human) ? rand(9000, 14000) : rand(1200, 4000);
    bot.once('gc-pick', async () => {
      await sleep(wait);
      const s = cur(bot);
      if (s?.sub === 'pick' && !s.funker[team]) bot.send('funk', { on: true });
      mem!.done.delete('pick');
    });
  }

  // Funker: überlegen, dann funken (nach einer Abweisung das nächste Stichwort)
  if (st.sub === 'clue' && st.funker[st.turn] === bot.id && priv?.role === 'funker' && priv.key) {
    const k = `clue-${st.phaseNo}`;
    if (!mem.done.has(k)) {
      mem.done.add(k);
      const key = priv.key;
      // Die Abweisung kommt nur privat (ohne neuen Zustand) – also nachsehen, ob es weiterging, sonst nächstes Stichwort
      bot.once(`gc-clue-${k}`, async () => {
        await sleep(rand(2500, 6000));
        for (let tries = 0; tries < 8; tries++) {
          const s = cur(bot);
          if (s?.sub !== 'clue' || s.phaseNo !== st.phaseNo || s.funker[s.turn] !== bot.id) return;
          const c = gcBotClue(s, key, s.turn, mem!.tried);
          mem!.tried.add(c.word);
          bot.send('clue', c);
          await sleep(1500);
        }
      });
    }
  }

  // Raten
  if (st.sub === 'guess' && st.turn === team && priv?.role === 'team') {
    const mates = st.teams[team].filter((id) => id !== bot.id && id !== st.funker[team] && !st.ex.includes(id));
    const humans = mates.filter(human);
    const mine = st.votes[bot.id];
    const k = `guess-${st.phaseNo}-${JSON.stringify(st.votes)}`;
    if (mem.done.has(k)) return;
    mem.done.add(k);
    if (humans.length) {
      // Mit Menschen: deren Stimme übernehmen, nie selbst aufdecken
      const theirs = humans.map((id) => st.votes[id]).find((v) => v !== undefined);
      if (theirs === undefined || theirs === mine) return;
      bot.once(`gc-follow-${st.phaseNo}`, async () => {
        await sleep(rand(800, 2200));
        const s = cur(bot);
        if (s?.sub !== 'guess' || s.phaseNo !== st.phaseNo || s.votes[bot.id] === theirs) return;
        bot.send('vote', { idx: theirs });
      });
      return;
    }
    if (mine !== undefined && st.ready === mine) {
      bot.once(`gc-confirm-${st.phaseNo}`, async () => {
        await sleep(rand(900, 2000));
        const s = cur(bot);
        if (s?.sub === 'guess' && s.phaseNo === st.phaseNo && s.ready === mine && s.votes[bot.id] === mine) bot.send('confirm', { idx: mine });
      });
      return;
    }
    if (mine !== undefined) {
      // Stimmen verteilt, keine Mehrheit: zur meistgewählten Karte wechseln
      const tally = new Map<number, number>();
      for (const id of [bot.id, ...mates]) if (st.votes[id] !== undefined) tally.set(st.votes[id], (tally.get(st.votes[id]) ?? 0) + 1);
      // Meiste Stimmen, bei Gleichstand die kleinere Nummer – so landen alle Bots auf derselben Karte
      const [top] = [...tally].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      if (top === mine) return;
      bot.once(`gc-align-${st.phaseNo}`, async () => {
        await sleep(rand(1500, 3000));
        const s = cur(bot);
        if (s?.sub === 'guess' && s.phaseNo === st.phaseNo && s.ready === null && s.votes[bot.id] === mine) bot.send('vote', { idx: top });
      });
      return;
    }
    // Ohne Menschen: meist der Stimme eines Kollegen folgen, sonst selbst nach dem Hinweis wählen
    const other = mates.map((id) => st.votes[id]).find((v) => v !== undefined);
    bot.once(`gc-vote-${st.phaseNo}`, async () => {
      await sleep(rand(1500, 4000));
      const s = cur(bot);
      if (s?.sub !== 'guess' || s.phaseNo !== st.phaseNo || s.votes[bot.id] !== undefined) return;
      const idx = other !== undefined && Math.random() < 0.85 ? other : gcBotGuess(s);
      if (idx === -1 && s.guesses < 1) return;
      bot.send('vote', { idx });
    });
  }
}
