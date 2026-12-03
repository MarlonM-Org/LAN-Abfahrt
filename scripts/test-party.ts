/**
 * Tests ohne Browser für den Party-Modus 3.0 (`server/partyplan.ts`, `server/board.ts`): `npm run test:party`
 * - Kurzparty: 3 Runden, Zeitbudget 45 min; Simulation kompletter Partys mit dem echten Brett auf virtueller Uhr
 *   (Spiel-Längen aus `boardMinutes`) – bleibt im Budget; ist die Gruppe langsamer, kommen nur noch kurze Spiele
 * - Minispiel-Pool: Alle / Action / Kopf & Bauch / Favoriten / Getestete, Spielerzahl, Länge, Auffüllen, Budget-Filter
 * - Spiele-Roulette: Stimmen, umentscheiden, Gleichstand per Los, VIP beendet, Offline blockiert nicht, Entfernte
 *   zählen nicht, kein Roulette im Finale bzw. wenn ausgeschaltet
 * - Jedes Brett (Gartenfest, Hafenstadt, Berghütte): Kurzparty bleibt im Budget, Brett-Phase je Runde ähnlich lang wie
 *   auf dem Gartenfest und nicht länger als die Schätzung `PARTY_PLAN.boardMin(n, BoardDef.planExtraMin)`
 * - Kurzformen: das Brett startet sie mit `kurz` (ohne „Lange Spiele“), und die Spiele werden wirklich kürzer
 *   (Wackelturm 90 s, Kofferpacken 60 s, Minigolf 3 Löcher, Sektkorken 1 Durchgang, Waschbär-Bande klein)
 */
import type { MiniKind, MiniTeams } from '../shared/types';
import {
  BOARD_KINDS, BOARD_POOL_KINDS, BOARD_TIMING, FINALE_KINDS, KOPF_KINDS, KURZFORM, KURZPARTY, LENGTH_MIN, MINI_INFO, MINI_LENGTH, PARTY_PLAN, PARTY_POOLS,
  ROULETTE_OFFERS, TEAM_KINDS, boardMinutes, fitsPlayers, partyPoolKinds,
} from '../shared/games';
import { Board, type BoardCtx, type BoardMiniRow, type PartySave } from '../server/board';
import { BOARDS, BOARD_IDS } from '../shared/boards';
import {
  type PartySettings, boardCandidates, defaultSettings, miniBudget, parsePartySettings, partyPace, rouletteOffers, tallyVotes,
} from '../server/partyplan';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { TurmGame } from '../server/turm';
import { KofferGame } from '../server/koffer';
import { GolfGame } from '../server/golf';
import { SektGame } from '../server/sekt';
import { IgelGame } from '../server/igel';
import { TURM } from '../shared/games';
import { KOFFER } from '../shared/koffer';
import { GOLF, GOLF_HOLES } from '../shared/golf';
import { SEKT } from '../shared/sekt';
import { IGEL, IGEL_KURZ, igelKurzWidth, igelWidth } from '../shared/igel';

let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} statt ${JSON.stringify(want)}`);

// ---------------------------------------------------------------- Virtuelle Uhr (setTimeout/setInterval/Date.now)

type Job = { at: number; fn: () => void; id: number; every?: number };
let vnow = 1_700_000_000_000;
let jobs: Job[] = [];
let jobId = 1;
const g = globalThis as unknown as Record<string, unknown>;
g.setTimeout = (fn: () => void, ms = 0) => {
  const id = jobId++;
  jobs.push({ at: vnow + Math.max(0, ms), fn, id });
  return id;
};
g.setInterval = (fn: () => void, ms = 0) => {
  const id = jobId++;
  jobs.push({ at: vnow + Math.max(1, ms), fn, id, every: Math.max(1, ms) });
  return id;
};
g.clearTimeout = (id: number) => void (jobs = jobs.filter((j) => j.id !== id));
g.clearInterval = (id: number) => void (jobs = jobs.filter((j) => j.id !== id));
Date.now = () => vnow;
/** Uhr vorstellen und dabei alle fälligen Timer abarbeiten */
function advance(ms: number, stop?: () => boolean) {
  const until = vnow + ms;
  while (!stop?.()) {
    jobs.sort((a, b) => a.at - b.at || a.id - b.id);
    const j = jobs[0];
    if (!j || j.at > until) break;
    jobs.shift();
    vnow = j.at;
    if (j.every) jobs.push({ ...j, at: j.at + j.every });
    j.fn();
  }
  if (!stop?.()) vnow = Math.max(vnow, until);
}
const resetClock = () => {
  jobs = [];
};

const MIN = 60_000;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- Grundlagen
{
  console.log('\nKurzparty, Kurzformen, Pools – Grundlagen');
  eq('Kurzparty: 3 Runden, 45 min', [KURZPARTY.ROUNDS, KURZPARTY.BUDGET_MIN], [3, 45]);
  eq('Kurzformen: Wackelturm, Waschbär-Bande, Kofferpacken, Minigolf, Sektkorken, Gipfelsturm', Object.keys(KURZFORM).sort(), ['golf', 'igel', 'kletter', 'koffer', 'sekt', 'turm']);
  for (const [k, v] of Object.entries(KURZFORM)) {
    ok(`Kurzform ${k}: Text da, höchstens „mittel“ lang (${v!.min} min)`, !!v!.desc && v!.min > 0 && v!.min <= LENGTH_MIN.mittel);
  }
  ok('Kurzform ist kürzer als die volle Länge', (Object.keys(KURZFORM) as MiniKind[]).every((k) => boardMinutes(k, true) <= boardMinutes(k, false)));
  eq('Ohne Kurzform: Länge aus MINI_LENGTH', boardMinutes('golf', false), LENGTH_MIN[MINI_LENGTH.golf]);
  eq('Pools: Alle, Action, Kopf & Bauch, Favoriten, Getestete', PARTY_POOLS.map((p) => p.id), ['alle', 'action', 'kopf', 'favoriten', 'getestet']);
  const alle = partyPoolKinds('alle', { kurzform: true });
  ok('„Alle“ enthält alle bisherigen Brett-Spiele', BOARD_KINDS.every((k) => alle.includes(k)));
  ok('„Alle“ mit Kurzformen: Wackelturm und Waschbär-Bande dabei', alle.includes('turm') && alle.includes('igel'));
  const alleLang = partyPoolKinds('alle', { kurzform: false });
  ok('„Alle“ mit „Lange Spiele“: Wackelturm/Waschbär-Bande nicht (voll zu lang)', !alleLang.includes('turm') && !alleLang.includes('igel'));
  const action = partyPoolKinds('action', { kurzform: true });
  ok('„Action“ ohne Kopf & Bauch', action.length > 10 && !action.some((k) => KOPF_KINDS.includes(k)));
  ok('„Action“: Kart, Smash, Kurzformen dabei', ['kart', 'smash', 'turm', 'sekt'].every((k) => action.includes(k as MiniKind)));
  eq('„Kopf & Bauch“ = KOPF_KINDS', partyPoolKinds('kopf', { kurzform: true }), KOPF_KINDS);
  ok('Kopf & Bauch: Schätzkönig, Lügen-Lexikon, Wer war’s?, Pixel-Galerie', ['schaetz', 'lexikon', 'werwars', 'pixel'].every((k) => KOPF_KINDS.includes(k as MiniKind)));
  ok('Brett-Universum ohne Finale, Date-Night-Kapitel, Erzähler-Werwolf', !BOARD_POOL_KINDS.some((k) => [...FINALE_KINDS, 'descent', 'wrap', 'wolfrunde'].includes(k)));
  eq('Favoriten: nur, was das Brett kann (murder/skisprung fliegen raus)', partyPoolKinds('favoriten', { kurzform: true, favorites: ['golf', 'murder', 'skisprung', 'kart'] }), ['kart', 'golf']);
  eq('Getestete: aus GameMeta.reviewed', partyPoolKinds('getestet', { kurzform: true, reviewed: ['sumo', 'kugel', 'darts'] }), ['sumo', 'darts']);
  ok('Alle Pool-Spiele sind echte Minispiele', alle.every((k) => k in MINI_INFO));
}

// ---------------------------------------------------------------- Einstellungen vom Handy
{
  console.log('\nParty-Einstellung (vip:start)');
  const k = parsePartySettings({ mode: 'party', kurzparty: true, longGames: true, rounds: 8 });
  eq('Kurzparty: 3 Runden, Budget 45, keine langen Spiele', [k.rounds, k.budgetMin, k.longGames], [3, 45, false]);
  const l = parsePartySettings({ mode: 'party', rounds: 5, longGames: true });
  eq('5 Runden: kein Budget, Lange Spiele bleiben', [l.rounds, l.budgetMin, l.longGames], [5, null, true]);
  eq('Unbekannte Rundenzahl → 5', parsePartySettings({ rounds: 7 }).rounds, 5);
  eq('Pool unbekannt → alle', parsePartySettings({ pool: 'quatsch' }).pool, 'alle');
  eq('Pool „kopf“ bleibt', parsePartySettings({ pool: 'kopf' }).pool, 'kopf');
  eq('Favoriten: nur bekannte Spiele, ohne Doppelte', parsePartySettings({ favorites: ['golf', 'golf', 'gibtsnicht', 7, 'kart'] }).favorites, ['golf', 'kart']);
  eq('Roulette standardmäßig an', parsePartySettings({}).roulette, true);
  eq('Roulette aus', parsePartySettings({ roulette: false }).roulette, false);
}

// ---------------------------------------------------------------- Pool-Filter (Spielerzahl, Länge, Budget)
const set = (o: Partial<PartySettings> = {}): PartySettings => ({ ...defaultSettings(3), ...o });
{
  console.log('\nKandidaten fürs nächste Minispiel');
  const c = boardCandidates({ n: 4, settings: set(), reviewed: [], last: null, maxMin: Infinity });
  ok('Ohne „Lange Spiele“: höchstens mittel (Kurzformen zählen kurz)', c.kinds.every((k) => boardMinutes(k, true) <= LENGTH_MIN.mittel));
  ok('… Bowling (lang) fehlt, Minigolf als Kurzform ist dabei', !c.kinds.includes('bowling') && c.kinds.includes('golf'));
  ok('… alle passen zur Spielerzahl', c.kinds.every((k) => fitsPlayers(k, 4)));
  eq('… nicht eingeschränkt', c.tight, false);
  const lang = boardCandidates({ n: 4, settings: set({ longGames: true }), reviewed: [], last: null, maxMin: Infinity });
  ok('Mit „Lange Spiele“: Bowling dabei, Wackelturm nicht', lang.kinds.includes('bowling') && !lang.kinds.includes('turm'));
  const last = boardCandidates({ n: 4, settings: set(), reviewed: [], last: 'kart', maxMin: Infinity });
  ok('Das letzte Spiel kommt nicht direkt nochmal', !last.kinds.includes('kart'));
  const big = boardCandidates({ n: 10, settings: set(), reviewed: [], last: null, maxMin: Infinity });
  ok('10 Spieler: Smash-Arena (max. 8) fehlt', !big.kinds.includes('smash'));
  const two = boardCandidates({ n: 2, settings: set({ pool: 'kopf' }), reviewed: [], last: null, maxMin: Infinity });
  eq('Kopf & Bauch zu zweit (alles ab 3): mit „Alle“ auf 3 aufgefüllt', two.kinds.length, ROULETTE_OFFERS);
  ok('… alle passen zu 2 Spielern', two.kinds.every((k) => fitsPlayers(k, 2)));
  const fav = boardCandidates({ n: 4, settings: set({ pool: 'favoriten', favorites: ['golf', 'kart', 'maler'] }), reviewed: [], last: null, maxMin: Infinity });
  ok('Favoriten: Minigolf + Kart drin, Montagsmaler (lang) nicht', fav.kinds.includes('golf') && fav.kinds.includes('kart') && !fav.kinds.includes('maler'));
  eq('… auf 3 aufgefüllt', fav.kinds.length, 3);
  const many = BOARD_KINDS.slice(0, 8);
  const fav8 = boardCandidates({ n: 4, settings: set({ pool: 'favoriten', favorites: many }), reviewed: [], last: null, maxMin: Infinity });
  ok('Genug Favoriten: nur Favoriten', fav8.kinds.every((k) => many.includes(k)));
  const rev = boardCandidates({ n: 6, settings: set({ pool: 'getestet' }), reviewed: ['sumo', 'darts', 'sekt', 'kart', 'murder'], last: null, maxMin: Infinity });
  ok('Getestete: nur getestete (ohne Finale)', rev.kinds.length === 4 && rev.kinds.every((k) => ['sumo', 'darts', 'sekt', 'kart'].includes(k)));
  const act = boardCandidates({ n: 6, settings: set({ pool: 'action' }), reviewed: [], last: null, maxMin: Infinity });
  ok('Action: kein Kopf-&-Bauch-Spiel', !act.kinds.some((k) => KOPF_KINDS.includes(k)));
  const b3 = boardCandidates({ n: 4, settings: set(), reviewed: [], last: null, maxMin: 3 });
  ok('Budget 3 min: nur Spiele bis 3 min, eingeschränkt', b3.tight && b3.kinds.length >= 3 && b3.kinds.every((k) => boardMinutes(k, true) <= 3));
  const b0 = boardCandidates({ n: 4, settings: set(), reviewed: [], last: null, maxMin: 0.2 });
  ok('Budget fast weg: die kürzesten (Sektkorken, Kofferpacken, kurze)', b0.tight && b0.kinds.includes('sekt') && b0.kinds.every((k) => boardMinutes(k, true) <= LENGTH_MIN.kurz));
  const favT = boardCandidates({ n: 4, settings: set({ pool: 'favoriten', favorites: ['turm', 'koffer', 'golf', 'sekt'] }), reviewed: [], last: 'sekt', maxMin: 2 });
  ok('Knapp + kleiner Pool: Minigolf (3,5 min) fliegt raus, aufgefüllt mit kurzen aus „Alle“', favT.tight && favT.kinds.length >= 3 && !favT.kinds.includes('golf') && favT.kinds.includes('turm') && favT.kinds.includes('koffer') && favT.kinds.every((k) => boardMinutes(k, true) <= 2));
  const favX = boardCandidates({ n: 4, settings: set({ pool: 'favoriten', favorites: ['turm', 'koffer', 'golf', 'sekt'] }), reviewed: [], last: null, maxMin: -5 });
  eq('Gar keine Zeit mehr: die kurzen Favoriten zuerst', [...favX.kinds].sort(), ['koffer', 'sekt', 'turm']);
  const kopfT = boardCandidates({ n: 6, settings: set({ pool: 'kopf' }), reviewed: [], last: null, maxMin: 2 });
  ok('Knapp + Kopf & Bauch: Zeit geht vor Pool (nur Spiele bis 2 min)', kopfT.tight && kopfT.kinds.length >= 3 && kopfT.kinds.every((k) => boardMinutes(k, true) <= 2));
  const tf = boardCandidates({ n: 4, settings: set(), reviewed: [], last: null, maxMin: 30 });
  eq('Viel Zeit: nicht eingeschränkt', tf.tight, false);
}

// ---------------------------------------------------------------- Planer
{
  console.log('\nZeitplan (miniBudget)');
  eq('Ohne Budget: unbegrenzt', miniBudget({ budgetMin: null, usedMin: 99, plannedMin: 1, round: 1, maxRounds: 5, n: 8, finale: true }), Infinity);
  const nominal = miniBudget({ budgetMin: 45, usedMin: PARTY_PLAN.boardMin(8), plannedMin: PARTY_PLAN.boardMin(8), round: 1, maxRounds: 3, n: 8, finale: true });
  ok(`Runde 1 nach Plan: viel Luft (${nominal.toFixed(1)} min)`, nominal > LENGTH_MIN.mittel);
  const late = miniBudget({ budgetMin: 45, usedMin: 30, plannedMin: 20, round: 2, maxRounds: 3, n: 8, finale: true });
  ok(`Runde 2, 50 % hinter Plan: weniger als ein kurzes Spiel (${late.toFixed(1)} min)`, late < LENGTH_MIN.kurz);
  eq('Tempo: wie geplant = 1', partyPace(10, 10), 1);
  eq('Tempo: begrenzt auf 1,75', partyPace(40, 10), 1.75);
  eq('Tempo: Anfang (kaum geplant) = 1', partyPace(3, 0.2), 1);
}

// ---------------------------------------------------------------- Roulette-Bausteine
{
  console.log('\nRoulette – Auszählen und Vorschläge');
  eq('Mehrheit gewinnt', tallyVotes(3, { a: 1, b: 1, c: 2 }).pick, 1);
  eq('Gleichstand: beide im Los', tallyVotes(3, { a: 0, b: 2 }).tied, [0, 2]);
  const picks = new Set<number>();
  for (let i = 0; i < 200; i++) picks.add(tallyVotes(3, { a: 0, b: 2 }).pick);
  eq('Gleichstand: das Los trifft mal den einen, mal den anderen', [...picks].sort(), [0, 2]);
  eq('Keine Stimmen: Los unter allen', tallyVotes(3, {}).tied, [0, 1, 2]);
  eq('Ungültige Stimmen zählen nicht', tallyVotes(3, { a: 7, b: -1, c: 2 }).pick, 2);
  const offers = rouletteOffers(['kart', 'sumo', 'sekt', 'golf'], ['kart', 'sumo']);
  eq('3 Vorschläge', offers.length, 3);
  ok('… erst Ungespieltes', offers.includes('sekt') && offers.includes('golf'));
  eq('… keine doppelten', new Set(offers).size, 3);
}

// ---------------------------------------------------------------- Brett-Harness

interface Sim {
  board: Board;
  starts: { kind: MiniKind; teams: MiniTeams | null; kurz: boolean; at: number; tight: boolean; maxOk: boolean }[];
  done: () => boolean;
  connected: Set<string>;
  gone: Set<string>;
  /** Zeit in der Brett-Phase nach dem Würfeln (Züge, Entscheidungen, Blitz, Duell) und wie viele Runden */
  moving: () => { ms: number; rounds: number };
}

/**
 * Party auf virtueller Uhr: Spieler würfeln nach der geschätzten Brett-Zeit, entscheiden und stimmen schnell ab;
 * ein Minispiel dauert (Drumherum + Spiel-Länge) × Tempo. `manualVotes`: im Roulette stimmt niemand von selbst.
 */
function startSim(n: number, settings: PartySettings, o: { pace?: number; manualVotes?: boolean; from?: PartySave } = {}): Sim {
  resetClock();
  const pace = o.pace ?? 1;
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const connected = new Set(ids);
  const gone = new Set<string>();
  let finished = false;
  const planned = new Set<string>();
  let movingSince = 0;
  let movingMs = 0;
  let movingRounds = 0;
  const sim = { starts: [] as Sim['starts'], done: () => finished, connected, gone, moving: () => ({ ms: movingMs, rounds: movingRounds }) } as Sim;
  const once = (key: string, ms: number, fn: () => void) => {
    if (planned.has(key)) return;
    planned.add(key);
    setTimeout(fn, ms);
  };
  const drive = () => {
    const b = sim.board.state;
    if (b.sub === 'moving' && !movingSince) movingSince = Date.now();
    if (b.sub !== 'moving' && movingSince) {
      movingMs += Date.now() - movingSince;
      movingSince = 0;
      movingRounds++;
    }
    if (b.sub === 'roll') {
      // Brett-Phase ≈ Schätzwert: das Würfeln dauert fast die ganze Zeit (Züge laufen danach im Schnelldurchlauf)
      for (const id of b.order) once(`roll-${b.round}-${id}`, Math.max(1000, (PARTY_PLAN.boardMin(n) * pace - 0.6) * MIN * rnd(0.85, 1)), () => sim.board.roll(id));
    }
    if (b.sub === 'moving' && b.ask) {
      const a = b.ask;
      const choice = a.kind === 'bar' ? true : a.kind === 'shop' || a.kind === 'bahn' ? null : a.kind === 'showdown' ? a.options?.[0] : 'long';
      once(`ask-${a.seq}`, 2000, () => sim.board.answer(a.playerId, a.seq, choice));
    }
    // Blitz-Spiel / Showdown (Stufe 3): schnell bereit, dann irgendwann tippen/stoppen/ziehen
    if (b.sub === 'moving' && b.blitz?.sub === 'ready') {
      const z = b.blitz;
      for (const id of z.ids) once(`bz-${z.seq}-${id}`, rnd(800, 3000), () => sim.board.blitzInput(id, z.seq, 'ready'));
    }
    if (b.sub === 'moving' && b.blitz?.sub === 'play') {
      const z = b.blitz;
      const a = z.kind === 'tipp' ? 'tap' : z.kind === 'stopp' ? 'stop' : 'draw';
      for (const id of z.ids) once(`bzp-${z.seq}-${id}`, rnd(500, 4500), () => sim.board.blitzInput(id, z.seq, a, { n: 30, ms: 300 }));
    }
    if (b.sub === 'moving' && b.duel?.sub === 'choose') {
      const d = b.duel;
      for (const id of [d.a, d.b]) once(`duel-${d.seq}-${id}`, 2500, () => sim.board.duelPick(id, d.seq, 'share'));
    }
    if (b.sub === 'roulette' && b.roulette && b.roulette.pick === null && !o.manualVotes) {
      const r = b.roulette;
      for (const id of b.order) once(`vote-${r.seq}-${id}`, rnd(3000, 15000), () => sim.board.vote(id, r.seq, Math.floor(Math.random() * r.offers.length)));
    }
  };
  const ctx: BoardCtx = {
    onChange: () => void setTimeout(drive, 1),
    startMini: (kind, teams, kurz) => {
      const b = sim.board.state;
      const finale = b.round === b.maxRounds && FINALE_KINDS.includes(kind);
      sim.starts.push({ kind, teams: teams ?? null, kurz: !!kurz, at: Date.now(), tight: !!b.budget?.tight, maxOk: true });
      const ms = (PARTY_PLAN.AROUND_MIN + (finale ? PARTY_PLAN.FINALE_MIN : boardMinutes(kind, !!kurz))) * pace * MIN;
      setTimeout(() => {
        const ids2 = b.order.filter((id) => !gone.has(id));
        const order = [...ids2].sort(() => Math.random() - 0.5);
        const rows: BoardMiniRow[] = order.map((id, i) => ({ playerId: id, place: i + 1, coins: Math.max(1, 10 - i * 3) }));
        sim.board.afterMini(rows);
      }, ms);
    },
    isConnected: (id) => connected.has(id) && !gone.has(id),
    nameOf: (id) => id,
    connectedCount: () => ids.filter((id) => connected.has(id) && !gone.has(id)).length,
    isGone: (id) => gone.has(id),
    present: () => ids.filter((id) => !gone.has(id)),
    onFinish: () => {
      finished = true;
    },
    reviewed: () => ['sumo', 'kart', 'sekt'],
    persist: false,
  };
  sim.board = new Board(ids, settings, ctx, o.from);
  return sim;
}
const kurzparty = (o: Partial<PartySettings> = {}) => parsePartySettings({ kurzparty: true, ...o });

// ---------------------------------------------------------------- Kurzparty im Zeitbudget (Simulation)
{
  console.log('\nKurzparty-Simulation (echtes Brett, virtuelle Uhr, Spiel-Längen aus boardMinutes)');
  let worst = 0;
  let starts = 0;
  let kurzOk = true;
  let fin = true;
  for (const n of [2, 3, 4, 6, 8, 10, 12]) {
    for (let run = 0; run < 6; run++) {
      const sim = startSim(n, kurzparty());
      const t0 = Date.now();
      advance(3 * 60 * MIN, sim.done);
      const total = (Date.now() - t0) / MIN;
      fin &&= sim.done() && sim.board.state.round > 3;
      worst = Math.max(worst, total);
      starts += sim.starts.length;
      for (const s of sim.starts) if (s.kurz !== !!KURZFORM[s.kind]) kurzOk = false;
      if (n === 8 && run === 0) console.log(`      8 Spieler: ${sim.starts.map((s) => `${s.kind}${s.kurz ? '(kurz)' : ''}`).join(' → ')} · ${total.toFixed(1)} min`);
    }
  }
  ok('Alle Partys laufen bis zum Endstand (3 Runden, Bonus)', fin);
  ok(`Nach Plan bleibt jede Kurzparty im Budget (längste ${worst.toFixed(1)} von ${KURZPARTY.BUDGET_MIN} min)`, worst <= KURZPARTY.BUDGET_MIN);
  eq('Pro Party 3 Minispiele (2 + Finale bzw. 3)', starts, 7 * 6 * 3);
  ok('Kurzformen werden mit `kurz` gestartet, alle anderen ohne', kurzOk);

  // Jedes Brett: gleiche Simulation – im Budget, Brett-Phase ähnlich lang wie auf dem Gartenfest, Schätzung passt
  const per: Record<string, { total: number; moveMin: number; worst: number; fin: boolean }> = {};
  for (const id of BOARD_IDS) {
    let total = 0, move = 0, worstB = 0, k = 0, finB = true;
    for (const n of [2, 4, 6, 8, 12]) {
      for (let run = 0; run < 6; run++) {
        const sim = startSim(n, kurzparty({ board: id } as Partial<PartySettings>));
        const t0 = Date.now();
        advance(3 * 60 * MIN, sim.done);
        const t = (Date.now() - t0) / MIN;
        finB &&= sim.done() && sim.board.state.board === id;
        total += t;
        worstB = Math.max(worstB, t);
        const mv = sim.moving();
        const perRound = mv.ms / MIN / Math.max(1, mv.rounds);
        move += perRound;
        k++;
      }
    }
    per[id] = { total: total / k, moveMin: move / k, worst: worstB, fin: finB };
  }
  const g0 = per.garten;
  for (const id of BOARD_IDS) {
    const r = per[id];
    const name = BOARDS[id].name;
    ok(`${name}: alle Kurzpartys laufen durch und bleiben im Budget (Ø ${r.total.toFixed(1)}, längste ${r.worst.toFixed(1)} von ${KURZPARTY.BUDGET_MIN} min)`, r.fin && r.worst <= KURZPARTY.BUDGET_MIN);
    ok(`${name}: Züge je Runde Ø ${r.moveMin.toFixed(2)} min (Gartenfest ${g0.moveMin.toFixed(2)}) – ähnlich lang`, r.moveMin <= g0.moveMin * 1.25 + 0.1 && Math.abs(r.total - g0.total) <= 2.5);
    // Die Schätzung `PARTY_PLAN.boardMin` ist am Gartenfest geeicht – was ein Brett mehr braucht, gehört in `planExtraMin`
    ok(`${name}: Mehr Zeit als auf dem Gartenfest steckt im Zuschlag der Schätzung (${BOARDS[id].planExtraMin} min)`, r.moveMin - g0.moveMin <= BOARDS[id].planExtraMin + 0.1);
  }

  // Langsame Gruppe: ab „knapp“ nur noch kurze Spiele – und mit Planer kürzer als ohne
  let tightSeen = 0;
  let tightShort = true;
  let withPlan = 0;
  let withoutPlan = 0;
  const RUNS = 20;
  for (let run = 0; run < RUNS; run++) {
    const a = startSim(12, kurzparty(), { pace: 1.3 });
    const t0 = Date.now();
    advance(3 * 60 * MIN, a.done);
    withPlan += (Date.now() - t0) / MIN;
    for (const s of a.starts) {
      if (!s.tight || FINALE_KINDS.includes(s.kind)) continue;
      tightSeen++;
      if (boardMinutes(s.kind, s.kurz) > LENGTH_MIN.kurz) tightShort = false;
    }
    const b = startSim(12, { ...kurzparty(), budgetMin: null }, { pace: 1.3 });
    const t1 = Date.now();
    advance(3 * 60 * MIN, b.done);
    withoutPlan += (Date.now() - t1) / MIN;
  }
  ok(`Langsame Gruppe (12 Spieler, Tempo 1,3): Budget wird knapp (${tightSeen}× in ${RUNS} Partys)`, tightSeen > 0);
  ok('… dann nur noch kurze Spiele (≤ 2 min)', tightShort);
  ok(`… mit Planer im Schnitt kürzer (${(withPlan / RUNS).toFixed(1)} statt ${(withoutPlan / RUNS).toFixed(1)} min)`, withPlan < withoutPlan);

  // Große Party (5 Runden): kein Budget, nie „knapp“
  const big = startSim(6, parsePartySettings({ rounds: 5 }));
  advance(4 * 60 * MIN, big.done);
  ok('5 Runden: ohne Zeitbudget, läuft durch', big.done() && big.board.state.budget === null && big.starts.length === 5);
  const lg = startSim(6, parsePartySettings({ rounds: 5, longGames: true }));
  advance(5 * 60 * MIN, lg.done);
  ok('„Lange Spiele“: keine Kurzformen', lg.done() && lg.starts.every((s) => !s.kurz) && lg.board.state.kurzform === false);
  const act = startSim(6, kurzparty({ pool: 'action' }));
  advance(3 * 60 * MIN, act.done);
  ok('Pool „Action“: kein Kopf-&-Bauch-Spiel auf dem Brett', act.done() && act.starts.every((s) => !KOPF_KINDS.includes(s.kind)));
  const kopf = startSim(6, kurzparty({ pool: 'kopf' }));
  advance(3 * 60 * MIN, kopf.done);
  ok('Pool „Kopf & Bauch“: nur Kopf-&-Bauch-Spiele (außer Finale/Team-Runden)', kopf.done() && kopf.starts.every((s) => KOPF_KINDS.includes(s.kind) || FINALE_KINDS.includes(s.kind) || TEAM_KINDS.includes(s.kind)));
}

// ---------------------------------------------------------------- Roulette auf dem Brett
/** Bis ins Roulette spielen (alle würfeln, Züge laufen) – ohne automatische Stimmen */
function toRoulette(n = 4, settings = kurzparty()) {
  for (let tries = 0; tries < 30; tries++) {
    const sim = startSim(n, settings, { manualVotes: true });
    advance(60 * MIN, () => sim.board.state.sub === 'roulette' || sim.board.state.sub === 'intro');
    // Team-Runden haben manchmal nur 2 Vorschläge – für die Tests 3 normale
    if (sim.board.state.sub === 'roulette' && sim.board.state.roulette!.offers.length === 3 && !sim.board.state.teams) return sim;
  }
  throw new Error('kein Roulette erreicht');
}
{
  console.log('\nSpiele-Roulette auf dem Brett');
  const { CLOSE, SPIN, INTRO } = { CLOSE: BOARD_TIMING.ROULETTE_CLOSE_MS, SPIN: BOARD_TIMING.ROULETTE_SPIN_MS, INTRO: BOARD_TIMING.ROULETTE_INTRO_MS };
  let sim = toRoulette();
  let b = sim.board.state;
  let r = b.roulette!;
  eq('Drei verschiedene Vorschläge', new Set(r.offers).size, 3);
  ok('… alle zur Spielerzahl passend', r.offers.every((k) => fitsPlayers(k, 4)));
  eq('Kein Zeitlimit: VIP kann beenden („Abstimmung beenden“)', sim.board.skippable()?.label, 'Abstimmung beenden');
  advance(30 * MIN);
  eq('… nach 30 min ohne Stimmen: immer noch offen', [b.sub, r.pick], ['roulette', null]);
  sim.board.vote('p0', r.seq, 1);
  sim.board.vote('p1', r.seq, 1);
  sim.board.vote('p2', r.seq, 2);
  sim.board.vote('p2', r.seq, 0);
  eq('Umentscheiden geht', r.votes.p2, 0);
  sim.board.vote('p3', r.seq, 9);
  sim.board.vote('p3', r.seq + 1, 0);
  eq('Ungültiger Index / falsche Runde: keine Stimme', 'p3' in r.votes, false);
  advance(CLOSE + 100);
  eq('3 von 4 gestimmt: noch offen', r.pick, null);
  sim.board.vote('p3', r.seq, 2);
  advance(CLOSE / 2);
  eq('Alle gestimmt: kurz danach aufgelöst …', r.pick, null);
  advance(CLOSE);
  eq('… Mehrheit gewinnt (Index 1)', r.pick, 1);
  sim.board.vote('p3', r.seq, 0);
  eq('Nach der Auflösung zählt keine Stimme mehr', r.votes.p3, 2);
  eq('Während das Rad dreht: nichts zu überspringen', sim.board.skippable(), null);
  const want = r.offers[1];
  advance(SPIN + 50);
  b = sim.board.state;
  eq('Nach dem Rad: Ansage des Siegers', [b.sub, b.nextMini], ['intro', want]);
  advance(INTRO + 50);
  const st = sim.starts.at(-1)!;
  eq('Dann startet genau dieses Spiel', st.kind, want);
  eq('… mit Kurzform, wenn es eine gibt', st.kurz, !!KURZFORM[want]);

  // Gleichstand per Los
  const seen = new Set<string>();
  for (let i = 0; i < 12; i++) {
    sim = toRoulette();
    r = sim.board.state.roulette!;
    for (const [id, v] of [['p0', 0], ['p1', 0], ['p2', 2], ['p3', 2]] as const) sim.board.vote(id, r.seq, v);
    advance(CLOSE + 50);
    ok(`Gleichstand 2:2 → Los zwischen beiden (${i + 1})`, JSON.stringify(r.tied) === '[0,2]' && (r.pick === 0 || r.pick === 2));
    seen.add(String(r.pick));
    if (seen.size === 2 && i >= 3) break;
  }
  eq('… das Los trifft beide Seiten', [...seen].sort(), ['0', '2']);

  // VIP beendet
  sim = toRoulette();
  r = sim.board.state.roulette!;
  sim.board.vote('p2', r.seq, 2);
  sim.board.skip();
  eq('VIP beendet: die eine Stimme entscheidet', r.pick, 2);
  sim = toRoulette();
  r = sim.board.state.roulette!;
  sim.board.skip();
  ok('VIP beendet ohne Stimmen: Los unter allen', r.pick !== null && JSON.stringify(r.tied) === '[0,1,2]');

  // Offline blockiert nicht
  sim = toRoulette();
  r = sim.board.state.roulette!;
  for (const id of ['p0', 'p1', 'p2']) sim.board.vote(id, r.seq, 0);
  advance(CLOSE + 50);
  eq('Einer fehlt (verbunden): offen', r.pick, null);
  sim.connected.delete('p3');
  sim.board.playerDisconnected('p3');
  advance(CLOSE + 50);
  eq('Er ist offline: Abstimmung ist fertig', r.pick, 0);

  // Niemand verbunden: wartet
  sim = toRoulette();
  r = sim.board.state.roulette!;
  for (const id of ['p0', 'p1', 'p2', 'p3']) sim.connected.delete(id);
  sim.board.playerDisconnected('p0');
  advance(10 * MIN);
  eq('Alle Handys weg: keine Entscheidung ohne Stimmen', r.pick, null);

  // Entfernte Spieler zählen nicht
  sim = toRoulette();
  r = sim.board.state.roulette!;
  sim.board.vote('p0', r.seq, 1);
  sim.board.vote('p1', r.seq, 1);
  sim.board.vote('p2', r.seq, 2);
  sim.gone.add('p0');
  sim.gone.add('p1');
  sim.board.playerGone('p0');
  sim.board.playerGone('p1');
  eq('Entfernt: kann nicht mehr stimmen', (sim.board.vote('p0', r.seq, 0), r.votes.p0), 1);
  sim.board.vote('p3', r.seq, 2);
  advance(CLOSE + 50);
  eq('… Stimmen von Entfernten zählen nicht', r.pick, 2);

  // Kein Roulette im Finale und wenn ausgeschaltet
  const fin = startSim(4, kurzparty());
  let finaleRoulette = false;
  let finaleSeen = false;
  advance(3 * 60 * MIN, () => {
    const s = fin.board.state;
    if (s.round === s.maxRounds && s.sub === 'roulette') finaleRoulette = true;
    if (s.round === s.maxRounds && s.sub === 'intro' && s.nextMini && FINALE_KINDS.includes(s.nextMini)) finaleSeen = true;
    return fin.done();
  });
  ok('Finale (4 Spieler): Mord/Verräter ohne Roulette', finaleSeen && !finaleRoulette);
  const off = startSim(4, kurzparty({ roulette: false }));
  let rouletteSeen = false;
  advance(3 * 60 * MIN, () => {
    if (off.board.state.sub === 'roulette') rouletteSeen = true;
    return off.done();
  });
  ok('Roulette aus: direkt per Zufall, Party läuft durch', off.done() && !rouletteSeen && off.starts.length === 3);
}

// ---------------------------------------------------------------- Fortsetzen nach Neustart
{
  console.log('\nGespeicherte Kurzparty fortsetzen');
  const from: PartySave = {
    v: 2, savedAt: 0, maxRounds: 3, longGames: false, round: 2,
    players: [{ id: 'p0', name: 'A' }, { id: 'p1', name: 'B' }, { id: 'p2', name: 'C' }],
    pos: { p0: 1, p1: 2, p2: 3 }, coins: { p0: 10, p1: 10, p2: 10 }, cocktails: { p0: 0, p1: 0, p2: 0 },
    stats: { p0: { miniCoins: 0, red: 0, steps: 0, bought: 0 }, p1: { miniCoins: 0, red: 0, steps: 0, bought: 0 }, p2: { miniCoins: 0, red: 0, steps: 0, bought: 0 } },
    items: { p0: null, p1: null, p2: null }, barField: 5, lastMini: 'kart',
    budgetMin: 45, pool: 'action', favorites: [], roulette: false, usedMs: 20 * MIN, planMin: 18, played: ['kart'],
  };
  const sim = startSim(3, kurzparty(), { from });
  const v = sim.board.view();
  eq('Zeitbudget läuft weiter (20 von 45 min)', [v.budget?.totalMs, v.budget?.usedMs], [45 * MIN, 20 * MIN]);
  eq('Pool und Roulette aus dem Stand', [v.pool, v.kurzform], ['action', true]);
  let rouletteSeen = false;
  advance(3 * 60 * MIN, () => {
    if (sim.board.state.sub === 'roulette') rouletteSeen = true;
    return sim.done();
  });
  ok('… läuft bis zum Ende (Runde 2 + 3), ohne Roulette, nicht direkt wieder Kart', sim.done() && !rouletteSeen && sim.starts.length === 2 && sim.starts[0].kind !== 'kart');
}

// ---------------------------------------------------------------- Kurzformen in den Spielen
function miniCtx(kurz: boolean, mode: MiniCtx['mode'] = 'party'): { ctx: MiniCtx; results: MiniResult[] } {
  const results: MiniResult[] = [];
  return { results, ctx: { onChange() {}, finish: (r) => results.push(r), isConnected: () => true, nameOf: (id) => id, mode, board: true, ...(kurz ? { kurz: true } : {}) } };
}
{
  console.log('\nKurzformen in den Spielen (ctx.kurz) – ohne kurz unverändert');
  resetClock();
  const ids = ['a', 'b', 'c', 'd'];
  for (const kurz of [true, false]) {
    const t = new TurmGame(ids, miniCtx(kurz).ctx);
    advance(TURM.COUNTDOWN_MS + 20);
    const s = t.snapshot();
    const endsIn = s.kind === 'turm' ? s.state.endsIn : 0;
    ok(`Wackelturm ${kurz ? 'kurz: 90 s, Höhe zählt' : 'voll: 150 s'} (${Math.round(endsIn / 1000)} s)`, Math.abs(endsIn - (kurz ? TURM.KURZ_MS : TURM.TIME_MS)) < 200 && (s.kind === 'turm' && !!s.state.kurz) === kurz);
    t.dispose();
    resetClock();
  }
  for (const kurz of [true, false]) {
    const k = new KofferGame(ids, miniCtx(kurz).ctx);
    advance(KOFFER.COUNTDOWN_MS + 20);
    const s = k.snapshot();
    const endsIn = s.kind === 'koffer' ? s.state.endsIn : 0;
    ok(`Kofferpacken ${kurz ? 'kurz: 60 s' : 'voll: 150 s'} (${Math.round(endsIn / 1000)} s)`, Math.abs(endsIn - (kurz ? KOFFER.KURZ_MS : KOFFER.TIME_MS)) < 200);
    k.dispose();
    resetClock();
  }
  const holes = (kurz: boolean, mode: MiniCtx['mode']) => {
    const gm = new GolfGame(ids, miniCtx(kurz, mode).ctx);
    const s = gm.snapshot();
    gm.dispose();
    resetClock();
    return s.kind === 'golf' ? s.state.holes : -1;
  };
  eq('Minigolf: kurz 3 Löcher, Party 5, Arcade alle', [holes(true, 'party'), holes(false, 'party'), holes(false, 'arcade')], [GOLF.KURZ_HOLES, 5, GOLF_HOLES.length]);
  for (const kurz of [true, false]) {
    const { ctx, results } = miniCtx(kurz);
    const sk = new SektGame(ids, ctx);
    const s = sk.snapshot();
    advance(40_000, () => results.length > 0);
    ok(`Sektkorken ${kurz ? 'kurz: 1 Durchgang, nach < 40 s fertig' : 'voll: 3 Durchgänge, nach 40 s noch nicht fertig'}`, s.kind === 'sekt' && s.state.rounds === (kurz ? SEKT.KURZ_ROUNDS : SEKT.ROUNDS) && results.length === (kurz ? 1 : 0));
    sk.dispose();
    resetClock();
  }
  // Feste Themenkarte (die „Flut“ halbiert die Zeit bis zum Hochwasser)
  process.env.IGEL_THEME = 'mond';
  for (const n of [4, 8]) {
    const pl = Array.from({ length: n }, (_, i) => `i${i}`);
    for (const kurz of [true, false]) {
      const ig = new IgelGame(pl, miniCtx(kurz).ctx);
      advance(IGEL.COUNTDOWN_MS + 200);
      const s = ig.snapshot();
      if (s.kind !== 'igel') throw new Error('kein igel');
      const st = s.state;
      const want = kurz
        ? { w: igelKurzWidth(n), hp: IGEL_KURZ.HP, hogs: n }
        : { w: igelWidth(n), hp: st.maxHp, hogs: n <= 4 ? 2 * n : n };
      ok(`Waschbär-Bande ${n} Spieler ${kurz ? 'kurz' : 'voll'}: Insel ${st.w}, ${st.hogs.length} Waschbären, ${st.maxHp} LP, Hochwasser in ${Math.round(st.suddenIn / 1000)} s`,
        st.w === want.w && st.maxHp === want.hp && st.hogs.length === want.hogs && (kurz ? st.suddenIn <= IGEL_KURZ.SUDDEN_MS : st.suddenIn > IGEL_KURZ.SUDDEN_MS));
      ig.dispose();
      resetClock();
    }
  }
  ok('Kurze Insel nie schmaler als das Bild, bei 12 Spielern kleiner', igelKurzWidth(2) === IGEL.W && igelKurzWidth(12) < igelWidth(12));
}

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
