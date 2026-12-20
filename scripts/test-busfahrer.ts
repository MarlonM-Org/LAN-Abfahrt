import type { MiniCtx, MiniResult } from '../server/minigame';
import { BusfahrerGame } from '../server/busfahrer';
import {
  BUS, BUS_FRAGEN, type BusCard, type BusFrage, type BusPrivate, type BusState, type BusTipp, busAnswer, busBotTipp, busChancen, busDeck,
  busDecksFor, busDriver, busDriverSips, busFrageText, busFragenOk, busMatches, busOptions, busPyrPos, busPyrSips, busPyrSize, busRankEine,
  busSips, busSortHand, busTippHint,
} from '../shared/busfahrer';
import { MINI_HOWTO, MINI_INFO } from '../shared/games';

/**
 * Tests ohne Browser für den Busfahrer (MiniKind `hilo`): `npm run test:busfahrer`
 * Kartenvergleiche, Schluckzahlen, „gleich“, „dazwischen/außerhalb“ (auch Karte 1 = Karte 2), „Symbol schon gesehen“,
 * angebotene Tipps, Bot-Tipps und ein kompletter Ablauf mit Schein-Spielern (Aufdecken erst, wenn alle getippt haben,
 * kein Zeitlimit, VIP überspringt, Offline-Spieler setzen aus, mehrere Durchgänge, Ergebnis).
 * Pyramide: Handkarten nur per privateFor (nie im Snapshot), Ablegen nur bei gleichem Wert, Schlücke je Reihe,
 * mehrfach ablegen, passen, weiter erst wenn alle entschieden haben bzw. per VIP, Offline blockiert nicht,
 * Busfahrer-Regel (meiste Karten, Gleichstand, keiner, offline setzt aus) und der komplette Ablauf bis zum Ergebnis.
 */
let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} statt ${JSON.stringify(want)}`);

// Karten kurz schreiben: 'h7' = Herz 7, 'sA' = Pik Ass (h ♥, d ♦, c ♣, s ♠; B D K A)
const RANKS: Record<string, number> = { B: 11, D: 12, K: 13, A: 14 };
const k = (t: string): BusCard => ({ suit: 'hdcs'.indexOf(t[0]), rank: RANKS[t.slice(1)] ?? Number(t.slice(1)) });
const ks = (...t: string[]) => t.map(k);

// ---------------------------------------------------------------- Grundlagen
{
  console.log('\nGrundlagen');
  eq('Vier Karten: Rot/Schwarz, Höher/Tiefer, Dazwischen, Symbol', BUS.FRAGEN, ['farbe', 'hoehe', 'zwischen', 'symbol']);
  ok('Reihenfolge der Fragen gültig', busFragenOk(BUS.FRAGEN));
  ok('„Dazwischen“ als erste Karte geht nicht', !busFragenOk(['zwischen', 'farbe']));
  ok('„Höher“ braucht eine Karte davor', !busFragenOk(['hoehe']));
  eq('Ein Durchgang als Standard', BUS.DURCHGAENGE, 1);
  eq('Kein Zeitlimit beim Tippen', BUS.GUESS_MS, null);
  const deck = busDeck();
  eq('Stapel: 52 Karten', deck.length, 52);
  eq('Stapel: keine doppelten', new Set(deck.map((c) => `${c.suit}-${c.rank}`)).size, 52);
  eq('Werte 2 … 14 (Ass hoch)', [Math.min(...deck.map((c) => c.rank)), Math.max(...deck.map((c) => c.rank))], [2, 14]);
  eq('Titel „Busfahrer“', MINI_INFO.hilo.title, 'Busfahrer');
  ok('Regelkarte: höchstens 2 Steuer-Zeilen, Ziel nennt den Bus', MINI_HOWTO.hilo.controls.length <= 2 && MINI_HOWTO.hilo.goal.includes('Bus'));
  ok('Regelkarte erwähnt die Pyramide', MINI_HOWTO.hilo.controls.some((c) => c.text.includes('Pyramide')));
}

// ---------------------------------------------------------------- Karte 1: Rot oder Schwarz
{
  console.log('\nKarte 1 – Rot oder Schwarz (1 Schluck)');
  eq('Herz ist rot', busAnswer('farbe', [], k('h5')), 'rot');
  eq('Karo ist rot', busAnswer('farbe', [], k('dK')), 'rot');
  eq('Kreuz ist schwarz', busAnswer('farbe', [], k('c2')), 'schwarz');
  eq('Pik ist schwarz', busAnswer('farbe', [], k('sA')), 'schwarz');
  eq('Optionen', busOptions('farbe', []), ['rot', 'schwarz']);
  eq('Richtig = 0', busSips(0, 'rot', 'rot'), 0);
  eq('Falsch = 1 Schluck', busSips(0, 'schwarz', 'rot'), 1);
  eq('Kein Tipp = 1 Schluck', busSips(0, undefined, 'rot'), 1);
}

// ---------------------------------------------------------------- Karte 2: Höher, tiefer, gleich
{
  console.log('\nKarte 2 – Höher, tiefer oder gleich (2 Schlücke)');
  const c = ks('h7');
  eq('9 nach 7: höher', busAnswer('hoehe', c, k('s9')), 'hoeher');
  eq('3 nach 7: tiefer', busAnswer('hoehe', c, k('d3')), 'tiefer');
  eq('7 nach 7: gleich (Symbol egal)', busAnswer('hoehe', c, k('c7')), 'gleich');
  eq('Ass schlägt König', busAnswer('hoehe', ks('cK'), k('hA')), 'hoeher');
  eq('Bube unter Dame', busAnswer('hoehe', ks('cD'), k('hB')), 'tiefer');
  eq('10 unter Bube', busAnswer('hoehe', ks('cB'), k('h10')), 'tiefer');
  eq('Optionen mit „gleich“', busOptions('hoehe', c), ['hoeher', 'gleich', 'tiefer']);
  eq('Gegen Ass kein „höher“', busOptions('hoehe', ks('sA')), ['gleich', 'tiefer']);
  eq('Gegen 2 kein „tiefer“', busOptions('hoehe', ks('s2')), ['hoeher', 'gleich']);
  eq('Falsch = 2 Schlücke', busSips(1, 'tiefer', 'hoeher'), 2);
  eq('„Gleich“ getippt, höher gekommen = 2 Schlücke', busSips(1, 'gleich', 'hoeher'), 2);
  eq('Frage nennt die Vergleichskarte', busFrageText('hoehe', c), 'Höher oder tiefer als die 7 – oder gleich?');
  eq('… auch bei Bildern', busFrageText('hoehe', ks('cD')), 'Höher oder tiefer als die Dame – oder gleich?');
  eq('… gegen Ass nur tiefer', busFrageText('hoehe', ks('cA')), 'Tiefer als das Ass – oder gleich?');
}

// ---------------------------------------------------------------- Karte 3: Dazwischen, außerhalb, gleich
{
  console.log('\nKarte 3 – Dazwischen, außerhalb oder gleich (3 Schlücke)');
  const c = ks('h4', 'sB');
  eq('8 zwischen 4 und B', busAnswer('zwischen', c, k('d8')), 'zwischen');
  eq('2 außerhalb', busAnswer('zwischen', c, k('c2')), 'ausserhalb');
  eq('Ass außerhalb', busAnswer('zwischen', c, k('cA')), 'ausserhalb');
  eq('4 = untere Grenze: gleich', busAnswer('zwischen', c, k('c4')), 'gleich');
  eq('B = obere Grenze: gleich', busAnswer('zwischen', c, k('dB')), 'gleich');
  eq('Reihenfolge der Grenzen egal (B vor 4)', busAnswer('zwischen', ks('sB', 'h4'), k('d8')), 'zwischen');
  eq('Optionen', busOptions('zwischen', c), ['zwischen', 'gleich', 'ausserhalb']);
  eq('Falsch = 3 Schlücke', busSips(2, 'zwischen', 'gleich'), 3);
  eq('Frage nennt die Grenzen', busFrageText('zwischen', c), 'Zwischen 4 und Bube, außerhalb oder gleich?');
  // Sonderfall Karte 1 = Karte 2
  const same = ks('h9', 'c9');
  eq('Karte 1 = Karte 2: kein „dazwischen“', busOptions('zwischen', same), ['gleich', 'ausserhalb']);
  eq('… 9 ist gleich', busAnswer('zwischen', same, k('s9')), 'gleich');
  eq('… alles andere außerhalb', [busAnswer('zwischen', same, k('s2')), busAnswer('zwischen', same, k('sA'))], ['ausserhalb', 'ausserhalb']);
  eq('… Frage ohne „dazwischen“', busFrageText('zwischen', same), 'Außerhalb oder gleich (9)?');
  eq('… Hinweis „alles außer 9“', busTippHint('zwischen', 'ausserhalb', same), 'alles außer 9');
  // Nachbarn: nichts liegt dazwischen
  eq('7 und 8: kein „dazwischen“', busOptions('zwischen', ks('h7', 'c8')), ['gleich', 'ausserhalb']);
  eq('7 und 9: nur die 8 liegt dazwischen', busTippHint('zwischen', 'zwischen', ks('h7', 'c9')), 'nur 8');
  // 2 und Ass: nichts liegt außerhalb
  eq('2 und Ass: kein „außerhalb“', busOptions('zwischen', ks('h2', 'cA')), ['zwischen', 'gleich']);
  eq('… Frage ohne „außerhalb“', busFrageText('zwischen', ks('h2', 'cA')), 'Dazwischen oder gleich (2 / Ass)?');
  eq('Grenzen = Karte 1 und 2 (die letzten beiden)', busAnswer('zwischen', ks('h3', 'cD'), k('s5')), 'zwischen');
}

// ---------------------------------------------------------------- Karte 4: Symbol schon gehabt?
{
  console.log('\nKarte 4 – Symbol schon dabei? (4 Schlücke)');
  const c = ks('h4', 'sB', 'h9');
  eq('Herz lag schon: ja', busAnswer('symbol', c, k('hK')), 'ja');
  eq('Pik lag schon: ja', busAnswer('symbol', c, k('s2')), 'ja');
  eq('Karo ist neu: nein', busAnswer('symbol', c, k('d7')), 'nein');
  eq('Kreuz ist neu: nein', busAnswer('symbol', c, k('c7')), 'nein');
  eq('Optionen', busOptions('symbol', c), ['ja', 'nein']);
  eq('Falsch = 4 Schlücke', busSips(3, 'nein', 'ja'), 4);
  eq('Hinweis „ja“ zeigt die gesehenen Symbole', busTippHint('symbol', 'ja', c), '♥ ♠');
  eq('Hinweis „nein“ die fehlenden', busTippHint('symbol', 'nein', c), '♦ ♣');
}

// ---------------------------------------------------------------- Chancen und Bots
{
  console.log('\nChancen und Bots');
  const cases: [BusFrage, BusCard[]][] = [
    ['farbe', []], ['hoehe', ks('h7')], ['hoehe', ks('hA')], ['hoehe', ks('h2')], ['zwischen', ks('h4', 'sB')],
    ['zwischen', ks('h9', 'c9')], ['zwischen', ks('h7', 'c8')], ['zwischen', ks('h2', 'cA')], ['symbol', ks('h4', 'sB', 'h9')], ['symbol', ks('h4', 'h5', 'h9')],
  ];
  const bad: string[] = [];
  for (const [f, c] of cases) {
    const ch = busChancen(f, c);
    const sum = Object.values(ch).reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 1) > 1e-9) bad.push(`${f} ${JSON.stringify(c)}: Summe ${sum}`);
    for (const t of BUS_FRAGEN[f].tipps) {
      const offered = busOptions(f, c).includes(t);
      if (offered !== ch[t] > 0) bad.push(`${f} ${JSON.stringify(c)}: ${t} ${offered ? 'angeboten, aber unmöglich' : 'möglich, aber nicht angeboten'}`);
    }
  }
  ok('Angeboten wird genau, was möglich ist; Chancen ergeben 1', !bad.length, bad.join('; '));
  eq('Gleiche Werte: „gleich“ = 2 von 50 Karten', +busChancen('zwischen', ks('h9', 'c9')).gleich.toFixed(4), +(2 / 50).toFixed(4));
  eq('Rot/Schwarz 50:50', busChancen('farbe', []), { rot: 0.5, schwarz: 0.5 });
  let r = 0;
  const seq = [0.9, 0.1, 0.9, 0.1, 0.9, 0.1];
  const rnd = () => seq[r++ % seq.length];
  eq('Bot nimmt meist das Wahrscheinlichste (gegen 3: höher)', busBotTipp('hoehe', ks('h3'), busOptions('hoehe', ks('h3')), () => 0.9), 'hoeher');
  eq('… gegen König: tiefer', busBotTipp('hoehe', ks('hK'), busOptions('hoehe', ks('hK')), () => 0.9), 'tiefer');
  eq('… 3 bis K: dazwischen', busBotTipp('zwischen', ks('h3', 'cK'), busOptions('zwischen', ks('h3', 'cK')), () => 0.9), 'zwischen');
  eq('… 7 bis 9: außerhalb', busBotTipp('zwischen', ks('h7', 'c9'), busOptions('zwischen', ks('h7', 'c9')), () => 0.9), 'ausserhalb');
  eq('… drei Herzen: Symbol neu (nein)', busBotTipp('symbol', ks('h4', 'h5', 'h9'), ['ja', 'nein'], () => 0.9), 'nein');
  const tipps = new Set<BusTipp>();
  for (let i = 0; i < 6; i++) tipps.add(busBotTipp('hoehe', ks('h8'), busOptions('hoehe', ks('h8')), rnd));
  ok('Bot-Tipps sind immer angebotene', [...tipps].every((t) => busOptions('hoehe', ks('h8')).includes(t)), [...tipps].join(','));
}

// ---------------------------------------------------------------- Ablauf mit Schein-Spielern
function setup(n: number, deck: string[], opts: { passes?: number; online?: Set<string>; pyramid?: number[]; hand?: number; pyrDeck?: string[] } = {}) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const online = opts.online ?? new Set(ids);
  const out: { result: MiniResult | null; changes: number } = { result: null, changes: 0 };
  const ctx: MiniCtx = { onChange: () => out.changes++, finish: (r) => (out.result = r), isConnected: (id) => online.has(id), nameOf: (id) => id.toUpperCase(), mode: 'drink' };
  const g = new BusfahrerGame(ids, ctx, {
    passes: opts.passes, deck: () => ks(...deck), pyramid: opts.pyramid, hand: opts.hand,
    pyrDeck: opts.pyrDeck ? () => ks(...opts.pyrDeck!) : undefined,
  });
  const st = () => g.snapshot().state as BusState;
  const tip = (id: string, tipp: BusTipp) => g.input(id, 'guess', { round: st().round, tipp });
  const priv = (id: string) => (g.privateFor(id) as { kind: 'hilo'; state: BusPrivate } | null)?.state ?? null;
  const lay = (id: string, to: string, suit?: number, idx = st().pyr?.idx) => g.input(id, 'lay', { idx, to, suit });
  const pass = (id: string, idx = st().pyr?.idx) => g.input(id, 'pass', { idx });
  /** Die vier Karten durchspielen: alle tippen den ersten angebotenen Tipp, VIP schaltet weiter */
  const fourCards = () => {
    for (let i = 0; i < 4; i++) {
      for (const id of ids) tip(id, st().options[0]);
      g.skip();
    }
  };
  return { ids, g, st, tip, out, online, priv, lay, pass, fourCards };
}

{
  console.log('\nAblauf der vier Karten (3 Spieler, ohne Pyramide)');
  // Karten: ♥7, ♠9, ♦B, ♣5
  const t = setup(3, ['h7', 's9', 'dB', 'c5'], { pyramid: [] });
  const { g, st, tip, out } = t;
  eq('Start: Karte 1, Tippen, keine Karte offen', [st().sub, st().step, st().round, st().rounds, st().cards.length], ['guess', 0, 1, 4, 0]);
  eq('Kein Zeitlimit (endsIn 0)', st().endsIn, 0);
  eq('Optionen Karte 1', st().options, ['rot', 'schwarz']);
  ok('Snapshot verrät keine Karte vorab', !JSON.stringify(st()).includes('"rank"'));
  tip('p0', 'rot');
  tip('p0', 'schwarz');
  eq('Tipp gilt, zweiter Tipp wird ignoriert', st().chosen, ['p0']);
  g.input('p1', 'guess', { round: st().round, tipp: 'hoeher' });
  eq('Unpassender Tipp wird ignoriert', st().chosen, ['p0']);
  g.input('p1', 'guess', { round: 99, tipp: 'rot' });
  eq('Tipp für eine andere Karte wird ignoriert', st().chosen, ['p0']);
  g.input('zz', 'guess', { round: st().round, tipp: 'rot' });
  eq('Fremde ID wird ignoriert', st().chosen, ['p0']);
  tip('p1', 'schwarz');
  eq('Noch nicht alle → noch verdeckt', st().sub, 'guess');
  ok('VIP kann aufdecken', g.skippable()?.label === 'P2s Tipp überspringen', g.skippable()?.label);
  tip('p2', 'rot');
  eq('Alle getippt → aufgedeckt', [st().sub, st().cards.length, st().answer], ['reveal', 1, 'rot']);
  eq('Falsch = 1 Schluck, richtig = 0', st().roundSips, { p0: 0, p1: 1, p2: 0 });
  eq('Tipps sichtbar nach dem Aufdecken', st().guesses, { p0: 'rot', p1: 'schwarz', p2: 'rot' });
  eq('Auflösung als Satz', st().answerText, 'Herz ist rot');
  ok('Auflösung schaltet von selbst weiter (Timer)', st().endsIn > 0);
  eq('VIP: „Nächste Karte“', g.skippable(), { label: 'Nächste Karte', info: true });
  g.skip();
  eq('Karte 2: Höher/Tiefer gegen ♥7', [st().sub, st().step, st().options], ['guess', 1, ['hoeher', 'gleich', 'tiefer']]);
  tip('p0', 'hoeher');
  tip('p1', 'gleich');
  tip('p2', 'tiefer');
  eq('♠9 ist höher: Falsche trinken 2', [st().answer, st().roundSips], ['hoeher', { p0: 0, p1: 2, p2: 2 }]);
  g.skip();
  eq('Karte 3: zwischen 7 und 9', [st().step, st().options], [2, ['zwischen', 'gleich', 'ausserhalb']]);
  tip('p0', 'zwischen');
  // p1 tippt nicht, VIP deckt auf → p1 trinkt
  tip('p2', 'ausserhalb');
  g.skip();
  eq('♦B außerhalb: Falsche + Nicht-Tipper trinken 3', [st().answer, st().roundSips], ['ausserhalb', { p0: 3, p1: 3, p2: 0 }]);
  g.skip();
  eq('Karte 4: Symbol schon dabei?', [st().step, st().options], [3, ['ja', 'nein']]);
  // p2 geht offline ohne Tipp → setzt aus, die anderen reichen zum Aufdecken
  t.online.delete('p2');
  tip('p0', 'ja');
  tip('p1', 'nein');
  eq('Offline-Spieler blockiert nicht', st().sub, 'reveal');
  eq('♣5 ist neu: „ja“ trinkt 4, Offline setzt aus', [st().answer, st().roundSips, st().out], ['nein', { p0: 4, p1: 0, p2: 0 }, ['p2']]);
  eq('Summen', st().sips, { p0: 7, p1: 6, p2: 2 });
  eq('Letzte Auflösung ohne Pyramide: „Zur Endstation“', g.skippable()?.label, 'Zur Endstation');
  g.skip();
  eq('Endstation', [st().sub, st().cards.length, st().pyr], ['over', 4, null]);
  eq('Ohne Pyramide fährt, wer die meisten Schlücke hat', st().driver, { ids: ['p0'], cards: 0, sips: 0 });
  ok('Endstation schaltet von selbst zum Ergebnis (Animation am TV)', st().endsIn > BUS.OVER_MS);
  eq('VIP: „Zum Ergebnis“', g.skippable()?.label, 'Zum Ergebnis');
  ok('Noch kein Ergebnis', out.result === null);
  g.skip();
  const r = out.result!;
  ok('Ergebnis gemeldet', !!r);
  eq('Schlücke im Ergebnis', r.sips, { p0: 7, p1: 6, p2: 2 });
  eq('Gruppen: meiste Schlücke zuerst (Raum dreht für die Wertung um)', r.groups, [['p0'], ['p1'], ['p2']]);
  eq('Details', r.details, { p0: '7 Schlücke', p1: '6 Schlücke', p2: '2 Schlücke' });
  eq('Untertitel nennt den Busfahrer', r.subtitle, 'P0 fährt den Bus (7 Schlücke).');
  g.dispose();
}

{
  console.log('\nSonderfälle');
  // Karte 1 = Karte 2: ♥9, ♣9 → Karte 3 ohne „dazwischen“
  const t = setup(2, ['h9', 'c9', 's9', 'd2'], { pyramid: [] });
  const { g, st, tip } = t;
  tip('p0', 'rot');
  tip('p1', 'rot');
  g.skip();
  tip('p0', 'gleich');
  tip('p1', 'hoeher');
  eq('♣9 nach ♥9: gleich', [st().answer, st().roundSips], ['gleich', { p0: 0, p1: 2 }]);
  g.skip();
  eq('Karte 3 nach zwei Neunen: nur außerhalb/gleich', st().options, ['gleich', 'ausserhalb']);
  tip('p0', 'gleich');
  tip('p1', 'ausserhalb');
  eq('Dritte 9: gleich', [st().answer, st().roundSips], ['gleich', { p0: 0, p1: 3 }]);
  g.skip();
  tip('p0', 'ja');
  tip('p1', 'nein');
  eq('Karo nach ♥♣♠: neu', [st().answer, st().roundSips], ['nein', { p0: 4, p1: 0 }]);
  g.dispose();

  // Alle offline: nichts wird automatisch aufgedeckt, keiner trinkt ungefragt
  const t2 = setup(2, ['h9', 'c9', 's9', 'd2']);
  t2.online.clear();
  t2.g.playerDisconnected('p0');
  eq('Ohne Verbundene wird nicht von selbst aufgedeckt', t2.st().sub, 'guess');
  t2.g.skip();
  eq('VIP deckt auf: Offline ohne Tipp setzen aus', [t2.st().roundSips, t2.st().out], [{ p0: 0, p1: 0 }, ['p0', 'p1']]);
  t2.g.dispose();

  // Keiner trinkt
  const t3 = setup(2, ['h9', 'cK', 's3', 'h2'], { pyramid: [] });
  for (const tipps of [['rot', 'rot'], ['hoeher', 'hoeher'], ['ausserhalb', 'ausserhalb'], ['ja', 'ja']] as BusTipp[][]) {
    t3.tip('p0', tipps[0]);
    t3.tip('p1', tipps[1]);
    t3.g.skip();
  }
  t3.g.skip();
  eq('Alle richtig: keiner trinkt', t3.out.result?.sips, { p0: 0, p1: 0 });
  eq('… Untertitel', t3.out.result?.subtitle, 'Keiner musste trinken – der Bus fährt nüchtern weiter!');
  t3.g.dispose();

  // Zwei Durchgänge: frischer Stapel, Karten von vorn
  const t4 = setup(2, ['h9', 'cK', 's3', 'h2'], { passes: 2 });
  eq('Zwei Durchgänge: 8 Karten + 10 Pyramide', t4.st().rounds, 18);
  for (let i = 0; i < 4; i++) {
    t4.tip('p0', t4.st().options[0]);
    t4.tip('p1', t4.st().options[0]);
    t4.g.skip();
  }
  eq('Nach Karte 4: Durchgang 2 beginnt mit leerem Tisch', [t4.st().sub, t4.st().pass, t4.st().step, t4.st().cards.length, t4.st().round], ['guess', 2, 0, 0, 5]);
  for (let i = 0; i < 4; i++) {
    t4.tip('p0', t4.st().options[0]);
    t4.tip('p1', t4.st().options[0]);
    t4.g.skip();
  }
  eq('Danach die Pyramide (nach allen Durchgängen)', [t4.st().sub, t4.st().rounds], ['deal', 18]);
  t4.g.dispose();
}

// ---------------------------------------------------------------- Pyramide: Regeln
{
  console.log('\nPyramide – Regeln');
  eq('Reihen 4-3-2-1 (unten anfangen)', BUS.PYRAMIDE, [4, 3, 2, 1]);
  eq('10 Karten', busPyrSize(), 10);
  eq('4 Handkarten', BUS.HAND, 4);
  eq('Schlücke je Karte: Reihe 1 = 1 … Spitze = 4', Array.from({ length: 10 }, (_, i) => busPyrSips(i)), [1, 1, 1, 1, 2, 2, 2, 3, 3, 4]);
  eq('Lage: 0 unten links, 4 zweite Reihe, 9 Spitze', [busPyrPos(0), busPyrPos(3), busPyrPos(4), busPyrPos(9)], [{ row: 0, col: 0 }, { row: 0, col: 3 }, { row: 1, col: 0 }, { row: 3, col: 0 }]);
  eq('Ein Blatt bis 10 Spieler, dann zwei', [busDecksFor(2), busDecksFor(10), busDecksFor(11), busDecksFor(12)], [1, 1, 2, 2]);
  eq('Passend = gleicher Wert, Symbol egal', busMatches(ks('h7', 's9', 'c7', 'dK'), k('d7')), [0, 2]);
  eq('Nichts Passendes', busMatches(ks('h2', 'sA'), k('d7')), []);
  eq('Bilder: Dame auf Dame', busMatches(ks('cD'), k('hD')), [0]);
  eq('Hand sortiert nach Wert, dann Symbol', busSortHand(ks('sK', 'c7', 'd2', 'h7')), ks('d2', 'h7', 'c7', 'sK'));
  eq('Busfahrer: meiste Karten übrig', busDriver({ a: 1, b: 3, c: 2 }, ['a', 'b', 'c']), { ids: ['b'], cards: 3 });
  eq('Gleichstand: alle fahren', busDriver({ a: 2, b: 2, c: 1 }, ['a', 'b', 'c']), { ids: ['a', 'b'], cards: 2 });
  eq('Keiner hat mehr Karten: keiner fährt', busDriver({ a: 0, b: 0 }, ['a', 'b']), null);
  eq('Wer am Ende offline ist, setzt aus', busDriver({ a: 4, b: 1 }, ['b']), { ids: ['b'], cards: 1 });
  eq('Strafe: 1 Schluck pro übriger Karte', [busDriverSips(1), busDriverSips(4)], [1, 4]);
  eq('„Wer hat …?“', [busRankEine(7), busRankEine(11), busRankEine(12), busRankEine(14), busRankEine(7, true)], ['eine 7', 'einen Buben', 'eine Dame', 'ein Ass', 'eine Sieben']);
}

// ---------------------------------------------------------------- Pyramide: kompletter Ablauf
{
  console.log('\nPyramide – kompletter Ablauf (3 Spieler)');
  // Vier Karten: ♦10 ♣3 ♠6 ♥8 → mit dem jeweils ersten Tipp: rot ✓, höher ✗ (2), dazwischen ✓, ja ✗ (4) = je 6 Schlücke
  // Handkarten: P0 ♥7 ♣7 ♠K ♦2 · P1 ♠3 ♥5 ♦B ♣A · P2 ♥9 ♦9 ♠9 ♣4
  // Pyramide (unten links → Spitze): ♠7 ♥3 ♣8 ♣9 | ♦7 ♥D ♦A | ♣2 ♥4 | ♥K
  const hands = ['h7', 'c7', 'sK', 'd2', 's3', 'h5', 'dB', 'cA', 'h9', 'd9', 's9', 'c4'];
  const t = setup(3, ['d10', 'c3', 's6', 'h8'], { pyrDeck: [...hands, 's7', 'h3', 'c8', 'c9', 'd7', 'hD', 'dA', 'c2', 'h4', 'hK'] });
  const { g, st, priv, lay, pass, out } = t;
  eq('Insgesamt 4 + 10 Karten', st().rounds, 14);
  t.fourCards();
  eq('Nach den vier Karten: je 6 Schlücke', st().sips, { p0: 6, p1: 6, p2: 6 });
  // Keine Karte, die noch in einer Hand liegt, darf im Snapshot stehen
  const leaks = () => {
    const json = JSON.stringify(g.snapshot());
    return t.ids.flatMap((id) => (priv(id)?.hand ?? []).filter((c) => json.includes(JSON.stringify(c))).map((c) => `${id}:${JSON.stringify(c)}`));
  };
  eq('Austeilen', [st().sub, st().pyr?.idx, st().pyr?.cards.every((c) => c === null), st().pyr?.hand], ['deal', -1, true, { p0: 4, p1: 4, p2: 4 }]);
  eq('Handkarten nur privat (sortiert): P0', priv('p0')?.hand, ks('d2', 'h7', 'c7', 'sK'));
  eq('… P2', priv('p2')?.hand, ks('c4', 'h9', 'd9', 's9'));
  eq('Zuschauer bekommt keine Karten', g.privateFor('zz'), null);
  ok('Snapshot enthält keine Handkarte (nur die Anzahl)', !leaks().length, leaks().join(' '));
  ok('Pyramide verdeckt: noch keine Pyramidenkarte im Snapshot', !JSON.stringify(st().pyr).includes('rank'));
  ok('Austeilen schaltet von selbst weiter (reine Anzeige)', st().endsIn > 0);
  eq('VIP: „Erste Karte aufdecken“', g.skippable(), { label: 'Erste Karte aufdecken', info: true });
  g.skip();

  // Karte 1 (♠7, Reihe 1): P0 hat zwei Siebenen
  eq('♠7 aufgedeckt', [st().sub, st().pyr?.idx, st().pyr?.cards[0], st().pyr?.cards[1], st().round], ['pyr', 0, k('s7'), null, 5]);
  eq('Nur P0 überlegt (ohne Namen im Snapshot)', [st().pyr?.waiting, st().pyr?.next, st().endsIn], [1, false, 0]);
  eq('P0 privat: beide Siebenen passen', priv('p0')?.match, [1, 2]);
  eq('P1 privat: nichts passt', priv('p1')?.match, []);
  eq('VIP kann weiter (überspringt P0s Entscheidung)', g.skippable(), { label: 'Nächste Karte', info: false });
  lay('p1', 'p0');
  eq('Ohne passende Karte ablegen geht nicht', [st().pyr?.lays.length, st().sips.p0, st().pyr?.hand.p1], [0, 6, 4]);
  lay('p0', 'p0');
  eq('An sich selbst verteilen geht nicht', st().pyr?.lays.length, 0);
  lay('p0', 'zz');
  eq('An Fremde verteilen geht nicht', st().pyr?.lays.length, 0);
  lay('p0', 'p1', 2, 5);
  eq('Ablegen auf eine andere Pyramidenkarte geht nicht', st().pyr?.lays.length, 0);
  lay('p0', 'p1', 2);
  eq('P0 legt ♣7 ab → P1 trinkt 1', [st().pyr?.lays, st().sips.p1, st().pyr?.hand.p0], [[{ idx: 0, by: 'p0', to: 'p1', card: k('c7'), sips: 1 }], 7, 3]);
  eq('… hat noch die ♥7 → überlegt weiter', [st().pyr?.waiting, st().pyr?.next, priv('p0')?.match, priv('p0')?.hand], [1, false, [1], ks('d2', 'h7', 'sK')]);
  ok('Abgelegte Karte ist offen, die Hand bleibt geheim', !leaks().length, leaks().join(' '));
  pass('p0');
  eq('P0 passt (behält ♥7) → alle entschieden, nächste Karte kommt', [st().pyr?.waiting, st().pyr?.next, priv('p0')?.decided], [0, true, true]);
  ok('… nach kurzer Anzeige (Timer)', st().endsIn > 0 && st().endsIn <= BUS.PYR_NEXT_MS);
  eq('… VIP: „Nächste Karte“ als Info', g.skippable(), { label: 'Nächste Karte', info: true });
  lay('p0', 'p1', 0);
  eq('Nach dem Passen kein Ablegen mehr zu dieser Karte', [st().pyr?.lays.length, st().pyr?.hand.p0], [1, 3]);
  g.skip();

  // Karte 2 (♥3): P1 legt ♠3 ab
  eq('♥3: P1 überlegt', [st().pyr?.idx, st().pyr?.waiting], [1, 1]);
  eq('P0 ist für die neue Karte wieder offen', priv('p0')?.decided, false);
  lay('p1', 'p2');
  eq('P1 → P2: 1 Schluck, keine 3 mehr → fertig', [st().sips.p2, st().pyr?.hand.p1, st().pyr?.waiting, st().pyr?.next], [7, 3, 0, true]);
  g.skip();

  // Karte 3 (♣8): keiner hat eine 8 → geht von selbst weiter
  eq('♣8: keiner überlegt → nächste Karte kommt von selbst', [st().pyr?.idx, st().pyr?.waiting, st().pyr?.next], [2, 0, true]);
  ok('… Timer läuft', st().endsIn > 0);
  g.skip();

  // Karte 4 (♣9): P2 hat drei Neunen → dreimal ablegen
  eq('♣9: P2 überlegt', [st().pyr?.idx, priv('p2')?.match], [3, [1, 2, 3]]);
  lay('p2', 'p0', 0);
  lay('p2', 'p1', 1);
  eq('Nach zwei Neunen noch eine übrig', [st().pyr?.waiting, priv('p2')?.match], [1, [1]]);
  lay('p2', 'p0', 3);
  eq('Dreimal abgelegt (Symbol gewählt): P0 +2, P1 +1', [st().sips, st().pyr?.lays.slice(-3).map((l) => [l.to, l.card, l.sips])], [
    { p0: 8, p1: 8, p2: 7 }, [['p0', k('h9'), 1], ['p1', k('d9'), 1], ['p0', k('s9'), 1]],
  ]);
  eq('… P2 hat nur noch die ♣4', [st().pyr?.hand.p2, priv('p2')?.hand, st().pyr?.next], [1, ks('c4'), true]);
  g.skip();

  // Karte 5 (♦7, Reihe 2): P0 hätte die ♥7 – ist aber offline → blockiert nicht
  eq('♦7 (Reihe 2): P0 überlegt', [st().pyr?.idx, st().pyr?.waiting], [4, 1]);
  t.online.delete('p0');
  g.playerDisconnected('p0');
  eq('P0 offline → keiner wartet mehr', [st().pyr?.waiting, st().pyr?.next], [0, true]);
  g.skip();
  t.online.add('p0');
  eq('P0 behält die ♥7', priv('p0')?.hand, ks('d2', 'h7', 'sK'));

  // Karte 6 (♥D): keiner
  eq('♥D: keiner', [st().pyr?.idx, st().pyr?.waiting], [5, 0]);
  g.skip();

  // Karte 7 (♦A): P1 hat ♣A, VIP überspringt
  eq('♦A: P1 überlegt', [st().pyr?.idx, st().pyr?.waiting, g.skippable()?.info], [6, 1, false]);
  g.skip();
  eq('VIP überspringt: P1 behält das Ass, nächste Karte', [st().pyr?.idx, st().pyr?.hand.p1, st().pyr?.lays.length], [7, 3, 5]);

  // Karte 8 (♣2, Reihe 3 = 3 Schlücke): P0 (wieder da) legt ♦2 ab
  eq('♣2 (Reihe 3): P0 wieder dabei', [st().pyr?.waiting, priv('p0')?.match], [1, [0]]);
  lay('p0', 'p2');
  eq('P0 → P2: 3 Schlücke', [st().sips.p2, st().pyr?.lays.at(-1)?.sips], [10, 3]);
  g.skip();

  // Karte 9 (♥4, Reihe 3): P2 legt die letzte Karte ab
  lay('p2', 'p1');
  eq('♥4: P2 → P1 3 Schlücke, P2 hat keine Karte mehr', [st().pyr?.idx, st().sips.p1, st().pyr?.hand.p2], [8, 11, 0]);
  eq('P2 privat: leere Hand', priv('p2')?.hand, []);
  g.skip();

  // Karte 10 (♥K, Spitze = 4 Schlücke): P0 legt ♠K ab
  eq('Spitze ♥K, alle Karten offen', [st().pyr?.idx, st().pyr?.cards.every((c) => c !== null)], [9, true]);
  lay('p0', 'p2');
  eq('P0 → P2: 4 Schlücke', [st().sips.p2, st().pyr?.lays.at(-1)?.sips], [14, 4]);
  eq('Letzte Karte: VIP „Zur Endstation“', g.skippable()?.label, 'Zur Endstation');
  eq('Übrig: P0 1, P1 3, P2 0', st().pyr?.hand, { p0: 1, p1: 3, p2: 0 });
  g.skip();

  eq('Endstation', st().sub, 'over');
  eq('Busfahrer: P1 mit 3 Karten → +3 Schlücke', st().driver, { ids: ['p1'], cards: 3, sips: 3 });
  eq('Schlücke gesamt (Karten + Pyramide + Busfahrer)', st().sips, { p0: 8, p1: 14, p2: 14 });
  ok('Endstation dauert mit mehr Spielern länger', st().endsIn > BUS.OVER_MS && st().endsIn <= BUS.OVER_MS + 3 * BUS.OVER_PER_PLAYER_MS);
  eq('VIP: „Zum Ergebnis“', g.skippable(), { label: 'Zum Ergebnis', info: true });
  ok('Noch kein Ergebnis während der Ankunft', out.result === null);
  g.skip();
  const r = out.result;
  ok('Ergebnis gemeldet', !!r);
  eq('Schlücke im Ergebnis', r?.sips, { p0: 8, p1: 14, p2: 14 });
  eq('Gruppen: meiste Schlücke zuerst (Raum dreht um)', r?.groups, [['p1', 'p2'], ['p0']]);
  eq('Details', r?.details, { p0: '8 Schlücke', p1: '14 Schlücke', p2: '14 Schlücke' });
  eq('Untertitel nennt den Busfahrer', r?.subtitle, 'P1 fährt den Bus (3 Karten übrig, +3 Schlücke).');
  g.dispose();
}

{
  console.log('\nPyramide – Sonderfälle');
  // Alle werden ihre Karten los → keiner fährt
  const t = setup(2, ['h9', 'cK', 's3', 'h2'], { pyramid: [1], hand: 1, pyrDeck: ['h5', 'c5', 'd5'] });
  t.fourCards();
  t.g.skip();
  eq('Mini-Pyramide (1 Karte, 1 Handkarte): beide überlegen', [t.st().sub, t.st().pyr?.waiting], ['pyr', 2]);
  t.lay('p0', 'p1');
  eq('Einer hat abgelegt, der andere überlegt noch', [t.st().pyr?.waiting, t.st().pyr?.next], [1, false]);
  t.lay('p1', 'p0');
  t.g.skip();
  eq('Keiner hat Karten übrig: kein Busfahrer', [t.st().sub, t.st().driver], ['over', null]);
  t.g.skip();
  eq('… Untertitel', t.out.result?.subtitle, 'Alle Karten los – keiner muss Bus fahren!');
  t.g.dispose();

  // Gleichstand: beide behalten → beide fahren, je ein Schluck pro Karte
  const t2 = setup(2, ['h9', 'cK', 's3', 'h2'], { pyramid: [2], hand: 2, pyrDeck: ['h5', 'h6', 'c7', 'c8', 'dA', 'sA'] });
  t2.fourCards();
  t2.g.skip();
  eq('Keiner hat ein Ass', [t2.st().pyr?.idx, t2.st().pyr?.waiting, t2.st().pyr?.next], [0, 0, true]);
  t2.g.skip();
  t2.g.skip();
  eq('Gleichstand: beide fahren den Bus', t2.st().driver, { ids: ['p0', 'p1'], cards: 2, sips: 2 });
  eq('… je +2 Schlücke', t2.st().sips, { p0: 5, p1: 5 });
  t2.g.skip();
  eq('… Untertitel', t2.out.result?.subtitle, 'Busfahrer: P0, P1 (je 2 Karten übrig, +2 Schlücke).');
  t2.g.dispose();

  // Wer am Ende offline ist, setzt die Busfahrer-Strafe aus
  const t3 = setup(2, ['h9', 'cK', 's3', 'h2'], { pyramid: [1], hand: 2, pyrDeck: ['h5', 'h6', 'c5', 'c8', 'd5'] });
  t3.fourCards();
  t3.g.skip();
  eq('♦5: beide überlegen', t3.st().pyr?.waiting, 2);
  t3.lay('p1', 'p0');
  t3.online.delete('p0');
  t3.g.playerDisconnected('p0');
  eq('P0 geht offline → keiner wartet mehr', t3.st().pyr?.next, true);
  t3.g.skip();
  eq('P0 hätte 2 Karten, ist aber weg → P1 (1 Karte) fährt', t3.st().driver, { ids: ['p1'], cards: 1, sips: 1 });
  t3.g.dispose();

  // Ohne Verbundene bleibt die Pyramide stehen, bis der VIP weiterschaltet (kein Timer für fremde Entscheidungen)
  const t4 = setup(2, ['h9', 'cK', 's3', 'h2'], { pyramid: [2], hand: 1, pyrDeck: ['h5', 'c6', 'd5', 'd6'] });
  t4.fourCards();
  t4.g.skip();
  eq('♦5: P0 überlegt, kein Timer', [t4.st().pyr?.waiting, t4.st().endsIn], [1, 0]);
  t4.g.input('p0', 'pass', { idx: 99 });
  eq('Passen für eine andere Karte zählt nicht', t4.st().pyr?.waiting, 1);
  t4.pass('p1');
  eq('Passen ohne passende Karte ändert nichts', t4.st().pyr?.waiting, 1);
  t4.pass('p0');
  eq('P0 passt → weiter', [t4.st().pyr?.waiting, t4.st().pyr?.next], [0, true]);
  t4.g.dispose();
}

console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
