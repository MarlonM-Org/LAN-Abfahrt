import type { MiniCtx, MiniResult } from '../server/minigame';
import { GeheimcodeGame, gcPickWords, gcResetAbend } from '../server/geheimcode';
import { GEHEIM, GEHEIM_GROUPS, GEHEIM_NEUTRAL, GEHEIM_WORDS, type GcColor, type GcPrivate, type GcState, gcCheckClue, gcDealKey, gcGroupsFor, gcMajority, gcNorm, gcStem, gcTooClose } from '../shared/geheimcode';
import type { MiniTeams, Team } from '../shared/types';

/**
 * Tests ohne Browser für Geheimcode: `npm run test:geheimcode`
 * Wortliste (Größe, Dubletten, Länge, kein Wort steckt in einem anderen, Bot-Gruppen), Hinweis-Prüfung (gleich, Mehrzahl,
 * zusammengesetzt, Ein-Wort-Regel), Lageplan nie im Snapshot (nur Funker), Funker melden, Abstimmen/Mehrheit/Aufdecken,
 * Zahl+1-Regel, Fertig, Passant/Gegner beenden den Zug, ALARM = Niederlage, Sieg (auch durch Fehlgriff des Gegners),
 * Offline-Funker blockiert nicht dauerhaft (VIP: Ersatz-Funker / Zug überspringen, Entfernte sofort), Dauerläufe 4–12.
 */
let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} statt ${JSON.stringify(want)}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Info-Momente im Test kurz halten
Object.assign(GEHEIM as unknown as Record<string, number>, { FLIP_MS: 15, ALARM_MS: 15, OVER_MS: 20 });

// ---------------------------------------------------------------- Wortliste
{
  console.log(`\nWortliste: ${GEHEIM_WORDS.length} Wörter, ${GEHEIM_GROUPS.length} Bot-Gruppen`);
  ok('Mindestens 400 Wörter', GEHEIM_WORDS.length >= 400);
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const w of GEHEIM_WORDS) {
    if (!/^[A-ZÄÖÜ][a-zäöüß]+$/.test(w)) problems.push(`„${w}“: kein einfaches Substantiv`);
    if (w.length > 11) problems.push(`„${w}“: länger als 11 Zeichen`);
    for (const k of [gcNorm(w), `stamm:${gcStem(w)}`]) {
      if (seen.has(k)) problems.push(`„${w}“ doppelt mit „${seen.get(k)}“ (${k})`);
      seen.set(k, w);
    }
  }
  for (const a of GEHEIM_WORDS) for (const b of GEHEIM_WORDS) if (a < b && gcTooClose(a, b)) problems.push(`„${a}“ ~ „${b}“ zu nah`);
  ok('Keine Dubletten, Länge ≤ 11, kein Wort steckt in einem anderen', !problems.length, `\n    ${problems.slice(0, 30).join('\n    ')}`);
  const known = new Set(GEHEIM_WORDS);
  const missing = GEHEIM_GROUPS.flatMap((g) => g.words.filter((w) => !known.has(w)).map((w) => `${g.hints[0]}: ${w}`));
  ok('Bot-Gruppen nennen nur Wörter der Liste', !missing.length, missing.join(', '));
  ok('Jede Bot-Gruppe hat ≥ 6 Wörter und ein Stichwort', GEHEIM_GROUPS.every((g) => g.words.length >= 6 && g.hints.length >= 1));
  const covered = new Set(GEHEIM_GROUPS.flatMap((g) => g.words));
  ok('Mindestens 85 % der Wörter stehen in einer Bot-Gruppe', covered.size >= GEHEIM_WORDS.length * 0.85, `${covered.size}/${GEHEIM_WORDS.length}`);
  eq('Stichwort findet seine Gruppe (auch Mehrzahl)', gcGroupsFor('Vögel').length + gcGroupsFor('tier').length >= 2, true);
}

// ---------------------------------------------------------------- Hinweis-Prüfung
{
  console.log('\nHinweis-Prüfung');
  const good = (c: string, board: string[]) => gcCheckClue(c, board).ok;
  eq('Passender Hinweis geht', good('Tier', ['Hund', 'Katze', 'Schloss']), true);
  eq('Kartenwort selbst (Groß/klein egal)', good('HUND', ['Hund']), false);
  eq('Mehrzahl: Hunde', good('Hunde', ['Hund']), false);
  eq('Mehrzahl mit Umlaut: Mäuse', good('Mäuse', ['Maus']), false);
  eq('Mehrzahl: Bücher', good('Bücher', ['Buch']), false);
  eq('Mehrzahl: Autos', good('Autos', ['Auto']), false);
  eq('Verkleinerung: Häuschen', good('Häuschen', ['Haus']), false);
  eq('Zusammengesetzt vorn: Hundehütte', good('Hundehütte', ['Hund']), false);
  eq('Zusammengesetzt hinten: Fußball', good('Fußball', ['Ball']), false);
  eq('Kurzes Wort vorn: Torwart', good('Torwart', ['Tor']), false);
  eq('Umgekehrt: Ball bei Fußball', good('Ball', ['Fußball']), false);
  eq('Stamm vorn: Kirchturm bei Kirche', good('Kirchturm', ['Kirche']), false);
  eq('Kein Zufallstreffer: Schulter bei Schule', good('Schulter', ['Schule']), true);
  eq('Kein Zufallstreffer: Ballon bei Ball', good('Ballon', ['Ball']), true);
  eq('Kein Zufallstreffer: Motor bei Tor', good('Motor', ['Tor']), true);
  eq('Kein Zufallstreffer: Drache bei Rache', good('Drache', ['Rache']), true);
  eq('Kein Zufallstreffer: Hütte bei Hut', good('Hütte', ['Hut']), true);
  eq('Kein Zufallstreffer: Reise bei Eis', good('Reise', ['Eis']), true);
  eq('Ähnlich, aber anders: Hose bei Rose', good('Hose', ['Rose']), true);
  eq('Zwei Wörter', good('roter Hund', ['Katze']), false);
  eq('Ziffern', good('Agent007', ['Katze']), false);
  eq('Leer', good('   ', ['Katze']), false);
  eq('Zu lang', good('Donaudampfschifffahrt', ['Katze']), false);
  eq('Bindestrich geht', good('Rock-Star', ['Katze']), true);
  const r = gcCheckClue('  „spion“! ', ['Katze']);
  eq('Säubern: Anführungszeichen weg, groß', r.ok ? r.word : r.text, 'Spion');
  const bad = gcCheckClue('Hunde', ['Katze', 'Hund']);
  ok('Abweisung nennt die Karte', !bad.ok && bad.text.includes('HUND'), bad.ok ? '' : bad.text);
}

// ---------------------------------------------------------------- Lageplan
{
  console.log('\nLageplan');
  const key = gcDealKey('B');
  const n = (c: GcColor) => key.filter((k) => k === c).length;
  eq('20 Karten: Start 7, anderes Team 6, Passanten, 1 Alarm', [key.length, n('B'), n('A'), n('n'), n('x')], [GEHEIM.CARDS, GEHEIM.START_AGENTS, GEHEIM.OTHER_AGENTS, GEHEIM_NEUTRAL, 1]);
  gcResetAbend();
  const a = gcPickWords();
  const b = gcPickWords();
  eq('Zwei Spiele hintereinander ohne gleiche Wörter', a.filter((w) => b.includes(w)).length, 0);
  eq('20 verschiedene Wörter pro Spiel', new Set(a).size, GEHEIM.CARDS);
}

// ---------------------------------------------------------------- Ablauf mit Schein-Spielern

interface Setup {
  ids: string[];
  g: GeheimcodeGame;
  st: () => GcState;
  pv: (id: string) => GcPrivate | null;
  out: { result: MiniResult | null; changes: number };
  online: Set<string>;
  gone: Set<string>;
  key: () => GcColor[];
  team: (t: Team) => string[];
  guessers: (t: Team) => string[];
}

function setup(n: number, teams: MiniTeams | null = null): Setup {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const online = new Set(ids);
  const gone = new Set<string>();
  const out = { result: null as MiniResult | null, changes: 0 };
  const ctx: MiniCtx = {
    onChange: () => void out.changes++,
    finish: (r) => (out.result = r),
    isConnected: (id) => online.has(id),
    isGone: (id) => gone.has(id),
    nameOf: (id) => id,
    mode: 'arcade',
    teams,
  };
  const g = new GeheimcodeGame(ids, ctx);
  const st = () => g.snapshot().state as GcState;
  const pv = (id: string) => (g.privateFor(id) as { state: GcPrivate } | null)?.state ?? null;
  const key = () => {
    const s = st();
    const f = s.funker.A ?? s.funker.B;
    return f ? pv(f)!.key! : [];
  };
  const team = (t: Team) => st().teams[t];
  const guessers = (t: Team) => {
    const s = st();
    return s.teams[t].filter((id) => id !== s.funker[t] && !s.ex.includes(id) && !gone.has(id));
  };
  return { ids, g, st, pv, out, online, gone, key, team, guessers };
}

/** Beide Teams melden ihren ersten Spieler als Funker */
function pickFunkers(t: Setup) {
  t.g.input(t.team('A')[0], 'funk', { on: true });
  t.g.input(t.team('B')[0], 'funk', { on: true });
}

/** Ein gültiger Hinweis (kein Kartenwort) */
function clue(t: Setup, n = 2, word = 'Zzzyx') {
  const s = t.st();
  t.g.input(s.funker[s.turn]!, 'clue', { word, n });
}

/** Alle verbundenen Rater des Teams am Zug stimmen für `idx`, einer bestätigt */
function decide(t: Setup, idx: number) {
  const s = t.st();
  const gs = t.guessers(s.turn).filter((id) => t.online.has(id));
  for (const id of gs) t.g.input(id, 'vote', { idx });
  t.g.input(gs[0], 'confirm', { idx });
}

/** Index einer verdeckten Karte einer Farbe */
const cardOf = (t: Setup, c: GcColor) => t.key().findIndex((k, i) => k === c && !t.st().open[i]);

/** Info-Moment beim Aufdecken überspringen (wie VIP „Weiter“) */
const flipOn = (t: Setup) => t.st().sub === 'flip' && t.g.skip();

await (async () => {
  console.log('\nTeams');
  eq('4 Spieler → 2 gegen 2', [setup(4).team('A').length, setup(4).team('B').length], [2, 2]);
  const five = setup(5);
  eq('5 Spieler → 3 gegen 2', [five.team('A').length + five.team('B').length, Math.min(five.team('A').length, five.team('B').length)], [5, 2]);
  const lop = setup(4, { A: ['p0'], B: ['p1', 'p2', 'p3'], label: '1 gegen 3' });
  eq('Vorgabe 1 gegen 3 → neu verteilt (jedes Team Funker + Rater)', [lop.team('A').length, lop.team('B').length], [2, 2]);
  const twelve = setup(12);
  eq('12 Spieler → 6 gegen 6', [twelve.team('A').length, twelve.team('B').length], [6, 6]);
})();

await (async () => {
  console.log('\nFunker melden + Geheimhaltung');
  const t = setup(6);
  const { g, st, pv } = t;
  eq('Start: Funker melden', st().sub, 'pick');
  ok('Niemand kennt den Plan beim Melden', t.ids.every((id) => pv(id)?.key === null));
  const [a0, a1] = t.team('A');
  g.input(a0, 'funk', { on: true });
  eq('Freiwilliger wird Funker', st().funker.A, a0);
  g.input(a1, 'funk', { on: true });
  eq('Zweiter Freiwilliger verdrängt ihn nicht', st().funker.A, a0);
  g.input(a0, 'funk', { on: false });
  eq('„Doch nicht“ gibt den Platz frei', st().funker.A, null);
  g.input(a1, 'funk', { on: true });
  t.online.delete(a1);
  g.playerDisconnected(a1);
  eq('Freiwilliger weg → Platz wieder frei', st().funker.A, null);
  t.online.add(a1);
  g.input(a1, 'funk', { on: true });
  g.input(t.team('B')[0], 'funk', { on: true });
  eq('Beide Funker da → erster Hinweis vom Startteam', [st().sub, st().turn], ['clue', st().start]);

  const s = st();
  const json = JSON.stringify(g.snapshot());
  eq('Snapshot: kein Lageplan, alle Karten verdeckt', [s.key, s.open.every((o) => o === null)], [null, true]);
  const keyA = pv(s.funker.A!)!.key!;
  eq('Funker Gelb bekommt den ganzen Plan', [pv(s.funker.A!)!.role, keyA.length], ['funker', GEHEIM.CARDS]);
  eq('Funker Blau bekommt denselben Plan', pv(s.funker.B!)!.key, keyA);
  ok('Rater beider Teams bekommen keinen Plan', [...t.guessers('A'), ...t.guessers('B')].every((id) => pv(id)?.role === 'team' && pv(id)?.key === null));
  eq('Zuschauer (nicht im Spiel) bekommen nichts', g.privateFor('zuschauer'), null);
  ok('Snapshot verrät keine Farben', !/"[AB]","[ABnx]"|"x"/.test(json.replace(/"turn":"[AB]"|"start":"[AB]"/g, '')), json.slice(0, 200));
  eq('Startteam hat 7, das andere 6 Agenten', [s.total[s.start], s.total[s.start === 'A' ? 'B' : 'A']], [7, 6]);
})();

await (async () => {
  console.log('\nHinweis geben');
  const t = setup(6);
  const { g, st, pv } = t;
  pickFunkers(t);
  const s = st();
  const f = s.funker[s.turn]!;
  const other = s.funker[s.turn === 'A' ? 'B' : 'A']!;
  g.input(f, 'clue', { word: s.words[3], n: 2 });
  eq('Kartenwort wird abgewiesen', st().sub, 'clue');
  ok('Abweisung nur beim Funker (privat)', !!pv(f)?.reject?.text.includes(s.words[3].toLocaleUpperCase('de-DE')), JSON.stringify(pv(f)?.reject));
  const seq = pv(f)!.reject!.seq;
  g.input(f, 'clue', { word: 'zwei Wörter', n: 2 });
  ok('Neue Abweisung zählt hoch', pv(f)!.reject!.seq > seq);
  g.input(other, 'clue', { word: 'Zzzyx', n: 2 });
  eq('Gegnerischer Funker darf nicht funken', st().sub, 'clue');
  g.input(t.guessers(s.turn)[0], 'clue', { word: 'Zzzyx', n: 2 });
  eq('Rater darf nicht funken', st().sub, 'clue');
  g.input(f, 'clue', { word: 'Zzzyx', n: 12 });
  eq('Gültiger Hinweis → Raten, Zahl auf 9 begrenzt', [st().sub, st().clue?.word, st().clue?.n], ['guess', 'Zzzyx', 9]);
  eq('Abweisung danach weg', pv(f)!.reject, null);
  eq('Funkprotokoll', st().log.map((c) => [c.word, c.n, c.team]), [['Zzzyx', 9, s.turn]]);
})();

await (async () => {
  console.log('\nAbstimmen, Mehrheit, Aufdecken, Zahl + 1');
  const t = setup(8); // 4 pro Team → 3 Rater
  const { g, st } = t;
  pickFunkers(t);
  const team = st().turn;
  const opp: Team = team === 'A' ? 'B' : 'A';
  clue(t, 1);
  const [r0, r1, r2] = t.guessers(team);
  const mine = cardOf(t, team);
  g.input(t.guessers(opp)[0], 'vote', { idx: mine });
  eq('Gegner darf nicht abstimmen', Object.keys(st().votes).length, 0);
  g.input(st().funker[team]!, 'vote', { idx: mine });
  eq('Funker darf nicht abstimmen', Object.keys(st().votes).length, 0);
  g.input(r0, 'vote', { idx: -1 });
  eq('„Fertig“ erst nach der ersten Karte', st().votes[r0], undefined);
  g.input(r0, 'vote', { idx: mine });
  eq('1 von 3 Stimmen: noch keine Mehrheit', st().ready, null);
  g.input(r0, 'confirm', { idx: mine });
  eq('Ohne Mehrheit kein Aufdecken', st().open[mine], null);
  g.input(r1, 'vote', { idx: mine });
  eq('2 von 3: Mehrheit', st().ready, mine);
  g.input(r2, 'confirm', { idx: mine });
  eq('Wer nicht dafür gestimmt hat, kann nicht bestätigen', st().sub, 'guess');
  g.input(r1, 'vote', { idx: mine });
  g.input(r1, 'vote', { idx: mine });
  eq('Zweimal tippen = Stimme zurück und wieder da', st().votes[r1], mine);
  g.input(r1, 'confirm', { idx: mine });
  eq('Aufgedeckt: eigener Agent', [st().sub, st().open[mine], st().last?.idx, st().found[team]], ['flip', team, mine, 1]);
  eq('Stimmen sind weg', st().votes, {});
  await sleep(GEHEIM.FLIP_MS + 15);
  eq('Nach dem Aufdecken (von selbst): weiter raten', [st().sub, st().turn, st().guesses], ['guess', team, 1]);
  g.input(r0, 'vote', { idx: mine });
  eq('Aufgedeckte Karte nicht mehr wählbar', st().votes[r0], undefined);
  decide(t, cardOf(t, team));
  flipOn(t);
  eq('Zahl 1 → nach 2 eigenen Agenten ist der Zug vorbei (Zahl + 1)', [st().sub, st().turn, st().found[team]], ['clue', opp, 2]);
  eq('Treffer im Funkprotokoll', st().log[0].hits, 2);

  console.log('\nFertig, Passant, Gegner-Agent');
  clue(t, 3);
  decide(t, cardOf(t, opp));
  flipOn(t);
  const [b0, b1, b2] = t.guessers(opp);
  g.input(b0, 'vote', { idx: -1 });
  g.input(b1, 'vote', { idx: -1 });
  eq('„Fertig“ mit Mehrheit', st().ready, -1);
  g.input(b2, 'confirm', { idx: -1 });
  eq('… bestätigt nur, wer „Fertig“ gewählt hat', st().sub, 'guess');
  g.input(b0, 'confirm', { idx: -1 });
  eq('„Fertig“ beendet den Zug', [st().sub, st().turn], ['clue', team]);
  clue(t, 2);
  decide(t, cardOf(t, 'n'));
  eq('Passant aufgedeckt', st().last?.c, 'n');
  flipOn(t);
  eq('Passant beendet den Zug', [st().sub, st().turn], ['clue', opp]);
  const before = st().found[team];
  clue(t, 2);
  decide(t, cardOf(t, team));
  flipOn(t);
  eq('Gegnerischen Agenten erwischt: zählt für die anderen, Zug vorbei', [st().found[team], st().turn], [before + 1, team]);
})();

await (async () => {
  console.log('\nALARM und Sieg');
  const t = setup(4);
  const { g, st } = t;
  pickFunkers(t);
  const team = st().turn;
  const opp: Team = team === 'A' ? 'B' : 'A';
  clue(t, 2);
  decide(t, cardOf(t, 'x'));
  eq('ALARM aufgedeckt (1 Rater = Mehrheit allein)', [st().sub, st().last?.c], ['flip', 'x']);
  await sleep(GEHEIM.ALARM_MS + 15);
  eq('ALARM → das andere Team gewinnt sofort', [st().sub, st().winner, st().why], ['over', opp, 'alarm']);
  eq('Am Ende ist der Lageplan offen', st().key?.length, GEHEIM.CARDS);
  await sleep(GEHEIM.OVER_MS + 15);
  const r = t.out.result;
  eq('Ergebnis: Sieger vorn, Verlierer dahinter', r?.groups.map((x) => [...x].sort()), [[...st().teams[opp]].sort(), [...st().teams[team]].sort()]);
  ok('Untertitel nennt den ALARM', !!r?.subtitle.includes('ALARM'), r?.subtitle);

  const w = setup(4);
  pickFunkers(w);
  const wt = w.st().turn;
  for (let k = 0; k < 20 && w.st().sub !== 'over'; k++) {
    if (w.st().sub === 'clue') {
      if (w.st().turn !== wt) {
        w.g.skip();
        continue;
      }
      clue(w, 9);
    }
    if (w.st().sub === 'guess') decide(w, cardOf(w, wt));
    flipOn(w);
  }
  eq('Alle eigenen Agenten gefunden → Sieg', [w.st().winner, w.st().why, w.st().found[wt]], [wt, 'cards', GEHEIM.START_AGENTS]);

  const l = setup(4);
  pickFunkers(l);
  const lt = l.st().turn;
  const lo: Team = lt === 'A' ? 'B' : 'A';
  for (let k = 0; k < 40 && l.st().sub !== 'over'; k++) {
    if (l.st().sub === 'clue') {
      if (l.st().turn !== lt) {
        l.g.skip();
        continue;
      }
      clue(l, 9);
    }
    if (l.st().sub === 'guess') decide(l, cardOf(l, lo));
    flipOn(l);
  }
  eq('Letzten Agenten des Gegners erwischt → Gegner gewinnt', [l.st().winner, l.st().why], [lo, 'cards']);
})();

await (async () => {
  console.log('\nOffline-Funker und Offline-Rater');
  const t = setup(6);
  const { g, st, pv } = t;
  pickFunkers(t);
  const team = st().turn;
  const f = st().funker[team]!;
  eq('Funker da: VIP kann seinen Hinweis überspringen', g.skippable()?.label, `${f}s Hinweis überspringen`);
  t.online.delete(f);
  g.playerDisconnected(f);
  eq('Funker kurz weg: es wird gewartet (kein Automatismus)', [st().sub, st().funker[team]], ['clue', f]);
  eq('VIP sieht „Ersatz-Funker bestimmen“', g.skippable()?.label, 'Ersatz-Funker bestimmen');
  g.skip();
  const nf = st().funker[team]!;
  ok('Ersatz-Funker aus dem eigenen Team', nf !== f && st().teams[team].includes(nf));
  eq('Ersatz bekommt den Plan, Alter wird Ex-Funker', [pv(nf)?.role, pv(nf)?.key?.length, pv(f)?.role, st().ex], ['funker', GEHEIM.CARDS, 'ex', [f]]);
  t.online.add(f);
  clue(t, 2);
  g.input(f, 'vote', { idx: cardOf(t, team) });
  eq('Ex-Funker darf nicht mitraten (kennt den Plan)', st().votes[f], undefined);
  const rest = t.guessers(team);
  eq('Ein Rater bleibt übrig', rest.length, 1);
  g.skip();
  eq('VIP „Zug beenden“ beim Raten', [st().sub, st().turn === team], ['clue', false]);

  const o = setup(6);
  pickFunkers(o);
  const ot = o.st().turn;
  const of = o.st().funker[ot]!;
  for (const id of o.st().teams[ot]) if (id !== of) o.online.delete(id);
  o.online.delete(of);
  eq('Ganzes Team weg: VIP kann den Zug überspringen', o.g.skippable()?.label, 'Zug überspringen');
  o.g.skip();
  eq('… und der Gegner ist dran', o.st().turn === ot, false);

  const r = setup(8);
  pickFunkers(r);
  const rt = r.st().turn;
  clue(r, 2);
  const [x0, x1, x2] = r.guessers(rt);
  r.online.delete(x1);
  r.online.delete(x2);
  r.g.input(x0, 'vote', { idx: cardOf(r, rt) });
  eq('Rater offline: Mehrheit unter den Verbundenen', r.st().ready, r.st().votes[x0]);

  const v = setup(6);
  pickFunkers(v);
  const vt = v.st().turn;
  const vf = v.st().funker[vt]!;
  const vo: Team = vt === 'A' ? 'B' : 'A';
  clue(v, 1);
  decide(v, cardOf(v, 'n'));
  v.gone.add(vf);
  v.online.delete(vf);
  v.g.playerDisconnected(vf);
  flipOn(v); // Zug an den Gegner
  clue(v, 1);
  decide(v, cardOf(v, 'n'));
  flipOn(v); // wieder zurück: Funker entfernt → sofort Ersatz
  ok('Vom VIP entfernter Funker: beim nächsten Zug sofort Ersatz', v.st().turn === vt && v.st().funker[vt] !== vf && v.st().funker[vt] !== null, JSON.stringify(v.st().funker));
  ok('Gegner unverändert', v.st().funker[vo] !== null);

  const p = setup(5);
  eq('Melden: VIP kann auslosen', p.g.skippable()?.label, 'Funker auslosen');
  p.g.input(p.team('A')[0], 'funk', { on: true });
  p.g.skip();
  ok('Ausgelost: gemeldeter Funker bleibt, das andere Team bekommt einen', p.st().sub === 'clue' && p.st().funker.A === p.team('A')[0] && !!p.st().funker.B);
  eq('Aufdecken: VIP „Weiter“', (() => {
    clue(p, 2);
    decide(p, cardOf(p, p.st().turn));
    return p.g.skippable();
  })(), { label: 'Weiter', info: true });
})();

await (async () => {
  console.log('\nDauerläufe (zufällige Teams, zufällige Karten)');
  for (const n of [4, 5, 7, 9, 12]) {
    let finished = 0;
    let alarms = 0;
    for (let run = 0; run < 25; run++) {
      const t = setup(n);
      pickFunkers(t);
      for (let step = 0; step < 400 && t.st().sub !== 'over'; step++) {
        const s = t.st();
        if (s.sub === 'clue') clue(t, 1 + Math.floor(Math.random() * 3), ['Zzzyx', 'Qwopp', 'Blubb'][step % 3]);
        else if (s.sub === 'guess') {
          const covered = s.open.flatMap((o, i) => (o ? [] : [i]));
          const pick = s.guesses >= 1 && Math.random() < 0.25 ? -1 : covered[Math.floor(Math.random() * covered.length)];
          decide(t, pick);
        } else if (s.sub === 'flip') t.g.skip();
      }
      const s = t.st();
      if (s.sub === 'over') finished++;
      if (s.why === 'alarm') alarms++;
      await sleep(GEHEIM.OVER_MS + 5);
      if (!t.out.result || t.out.result.groups.flat().length !== n) ok(`${n} Spieler: Ergebnis mit allen`, false, JSON.stringify(t.out.result));
    }
    eq(`${n} Spieler: 25 Partien bis zum Ende (davon ${alarms}× ALARM)`, finished, 25);
  }
})();

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
