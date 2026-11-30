import type { MiniCtx, MiniResult } from '../server/minigame';
import { AuktionGame, type AuktionLot, auktionHints, auktionLots, auktionTotals, verdictOf } from '../server/auktion';
import { auktionBotBid } from '../server/auktionbot';
import { AUKTION, AUKTION_KATALOG, AUKTION_SERIEN, AUKTION_TIERS, type AuktionHint, type AuktionPrivate, type AuktionState, auktionRounds, hintFits, hintText, setBonus } from '../shared/auktion';
import { MINI_HOWTO, MINI_INFO } from '../shared/games';

/**
 * Tests ohne Browser für die Flohmarkt-Auktion: `npm run test:auktion`
 * Fundstücke (Serie, Klassen, Wertbereiche), geheime Hinweise (immer wahr, gleichmäßig verteilt, nie im Snapshot),
 * verdecktes Bieten bis alle Verbundenen geboten haben, VIP/Laptop überspringen, Offline blockiert nicht, Zahlung,
 * Gleichstand per Los, Ladenhüter, Serien-Bonus, Endwertung – und eine Balance-Simulation mit den Bots.
 */
let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} statt ${JSON.stringify(want)}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reproduzierbarer Zufall */
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- Eintrag im Spielekatalog
{
  console.log('\nEintrag');
  const info = MINI_INFO.auktion;
  ok('MINI_INFO: Icon, Vorbild nur als „à la“, hochkant, 3–8 Spieler', !!info.icon && info.inspiredBy === 'Kuhhandel' && !info.title.includes('Kuhhandel') && info.orientation === 'portrait' && info.minPlayers === 3 && info.maxPlayers === 8);
  ok('MINI_HOWTO: Ziel ≤ 70 Zeichen, 2–3 Steuer-Zeilen ≤ 32 Zeichen', MINI_HOWTO.auktion.goal.length <= 70 && MINI_HOWTO.auktion.controls.length >= 2 && MINI_HOWTO.auktion.controls.length <= 3 && MINI_HOWTO.auktion.controls.every((c) => c.text.length <= 32));
}

// ---------------------------------------------------------------- Fundstücke
{
  console.log('\nFundstücke (je Spielerzahl 300 Spiele)');
  const problems: string[] = [];
  const tierCount: Record<string, number> = {};
  for (let n = 3; n <= 8; n++) {
    for (let k = 0; k < 300; k++) {
      const lots = auktionLots(n, seeded(n * 1000 + k));
      const bad = (why: string) => problems.length < 12 && problems.push(`${n} Spieler, Spiel ${k}: ${why}`);
      if (lots.length !== auktionRounds(n)) bad(`${lots.length} Stücke statt ${auktionRounds(n)}`);
      const set = lots.filter((l) => l.set);
      if (set.length !== AUKTION.SET_SIZE) bad(`${set.length} Serienteile`);
      if (new Set(set.map((l) => l.set)).size !== 1 || !AUKTION_SERIEN.some((s) => s.id === set[0]?.set)) bad('Serienteile aus verschiedenen Serien');
      if (set.map((l) => l.piece).join() !== '1,2,3') bad(`Teil-Nummern ${set.map((l) => l.piece).join()}`);
      const singles = lots.filter((l) => !l.set);
      if (new Set(singles.map((l) => l.art)).size !== singles.length) bad('Sorte doppelt');
      for (const l of lots) {
        const [lo, hi] = AUKTION_TIERS[l.tier];
        if (l.value < lo || l.value > hi || !Number.isInteger(l.value)) bad(`${l.name}: Wert ${l.value} nicht in ${lo}–${hi}`);
        if (!l.set && !AUKTION_KATALOG.find((x) => x.art === l.art)?.names.includes(l.name)) bad(`Name „${l.name}“ nicht im Katalog`);
        if (l.set && l.tier !== 'set') bad('Serienteil mit falscher Klasse');
        tierCount[l.tier] = (tierCount[l.tier] ?? 0) + 1;
      }
      const fakes = singles.filter((l) => l.tier === 'fake').length;
      const schatz = singles.filter((l) => l.tier === 'schatz').length;
      if (fakes < 1 || fakes > (lots.length >= 10 ? 3 : 2)) bad(`${fakes} Nieten`);
      if (schatz < 1 || schatz > 2) bad(`${schatz} Schätze`);
    }
  }
  ok('Alle Spiele: richtige Anzahl, eine Serie mit Teil 1–3, Werte im Bereich, 1–3 Nieten, 1–2 Schätze, keine Sorte doppelt', !problems.length, `\n    ${problems.join('\n    ')}`);
  console.log(`    Klassen: ${Object.entries(tierCount).map(([t, c]) => `${t} ${c}`).join(', ')}`);
  ok('Jede Katalog-Sorte hat Namen, Nieten-Wort je nach Sorte', AUKTION_KATALOG.every((k) => k.names.length >= 2) && verdictOf({ art: 'gemaelde', tier: 'fake' } as AuktionLot) === 'fake' && verdictOf({ art: 'radio', tier: 'fake' } as AuktionLot) === 'plunder');
}

// ---------------------------------------------------------------- Hinweise
{
  console.log('\nHinweise (je Spielerzahl 300 Spiele)');
  const problems: string[] = [];
  const kinds: Record<string, number> = {};
  let spread = 0;
  let exactSpread = 0;
  for (let n = 3; n <= 8; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    for (let k = 0; k < 300; k++) {
      const rnd = seeded(n * 7000 + k);
      const lots = auktionLots(n, rnd);
      const hints = auktionHints(lots, ids, rnd);
      const bad = (why: string) => problems.length < 12 && problems.push(`${n} Spieler, Spiel ${k}: ${why}`);
      for (const [id, hs] of hints) {
        for (const h of hs) {
          const lot = lots[h.item];
          kinds[h.kind] = (kinds[h.kind] ?? 0) + 1;
          if (!lot) bad(`${id}: Hinweis zu unbekanntem Stück`);
          else if (!hintFits(h, lot.value)) bad(`${id}: „${hintText(h)}“ passt nicht zu ${lot.value} €`);
          else if (lot.set) bad('Hinweis zu einem Serienteil');
          else if (h.kind === 'fake' && lot.tier !== 'fake') bad('„Fälschung“ bei echtem Stück');
          if (h.lo !== null && h.hi !== null && h.lo > h.hi) bad(`Spanne verkehrt ${h.lo}–${h.hi}`);
        }
        if (new Set(hs.map((h) => h.item)).size !== hs.length) bad(`${id}: zwei Hinweise zum selben Stück`);
      }
      lots.forEach((lot, i) => {
        if (lot.set) return;
        const holders = ids.filter((id) => hints.get(id)!.some((h) => h.item === i));
        const experts = ids.filter((id) => hints.get(id)!.some((h) => h.item === i && h.kind === 'exact'));
        if (holders.length !== Math.round(n / 2)) bad(`Stück ${i}: ${holders.length} Hinweise statt ${Math.round(n / 2)}`);
        if (experts.length !== (n >= 6 ? 2 : 1)) bad(`Stück ${i}: ${experts.length}× genauer Wert`);
        if (holders.length === n) bad(`Stück ${i}: alle wissen etwas`);
      });
      const counts = ids.map((id) => hints.get(id)!.length);
      const exacts = ids.map((id) => hints.get(id)!.filter((h) => h.kind === 'exact').length);
      spread = Math.max(spread, Math.max(...counts) - Math.min(...counts));
      exactSpread = Math.max(exactSpread, Math.max(...exacts) - Math.min(...exacts));
    }
  }
  ok('Alle Hinweise stimmen mit den Werten überein (nur Einzelstücke, „Fälschung“ nur bei Nieten)', !problems.length, `\n    ${problems.join('\n    ')}`);
  ok(`Gleichmäßig verteilt: Hinweise pro Spieler höchstens 1 auseinander (${spread}), genaue Werte auch (${exactSpread})`, spread <= 1 && exactSpread <= 1);
  ok('Alle Arten kommen vor', ['exact', 'range', 'min', 'max', 'fake', 'echt'].every((k) => kinds[k] > 0), JSON.stringify(kinds));
  console.log(`    Arten: ${Object.entries(kinds).map(([t, c]) => `${t} ${c}`).join(', ')}`);
  eq('Texte', [hintText({ item: 0, kind: 'range', lo: 20, hi: 40 }), hintText({ item: 0, kind: 'fake', lo: null, hi: 4 }, false), hintText({ item: 0, kind: 'exact', lo: 45, hi: 45 })], ['Zwischen 20 und 40 € wert', 'Plunder – fast nichts wert!', 'Genau 45 € wert']);
}

// ---------------------------------------------------------------- Ablauf mit Schein-Spielern
interface Setup {
  ids: string[];
  g: AuktionGame;
  st: () => AuktionState;
  pv: (id: string) => AuktionPrivate;
  out: { result: MiniResult | null };
  online: Set<string>;
  lots: () => AuktionLot[];
}
function setup(n: number, seed = 1, extra: Partial<MiniCtx> = {}): Setup {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const out: { result: MiniResult | null } = { result: null };
  const online = new Set(ids);
  const ctx: MiniCtx = { onChange: () => undefined, finish: (r) => (out.result = r), isConnected: (id) => online.has(id), nameOf: (id) => id.toUpperCase(), mode: 'arcade', ...extra };
  const g = new AuktionGame(ids, ctx, seeded(seed));
  const st = () => g.snapshot().state as AuktionState;
  const pv = (id: string) => (g.privateFor(id) as { state: AuktionPrivate }).state;
  // Nur für die Prüfung: die geheimen Fundstücke des Servers
  const lots = () => (g as unknown as { lots: AuktionLot[] }).lots;
  return { ids, g, st, pv, out, online, lots };
}
const bidAll = (t: Setup, bids: Record<string, number>) => {
  for (const [id, value] of Object.entries(bids)) t.g.input(id, 'bid', { round: t.st().round, value });
};
/** Kein Wert, keine Klasse, kein Hinweis im öffentlichen Zustand? */
function secretFree(t: Setup): string | null {
  const s = t.st();
  const json = JSON.stringify(s);
  if (/"(tier|hints|lo|hi)"/.test(json)) return 'Feld tier/hints/lo/hi im Snapshot';
  for (const id of t.ids) for (const h of t.pv(id).hints) if (json.includes(hintText(h))) return 'Hinweistext im Snapshot';
  const shownTo = s.sub === 'appraise' || s.sub === 'final' || s.sub === 'over' ? Math.min(s.shown, s.rounds) : 0;
  for (const it of s.items) {
    if (it.idx >= shownTo && it.value !== null) return `Wert von Stück ${it.idx} vor der Gutachter-Show`;
    if (it.idx >= shownTo && it.verdict && (it.status !== 'sold' || it.set)) return `Urteil bei Stück ${it.idx} ohne Verkauf`;
  }
  return null;
}

await (async () => {
  console.log('\nAblauf (4 Spieler)');
  const t = setup(4, 42);
  const { g, st, pv } = t;
  eq('Start: Bieten, Stück 1/8, jeder 100 €', [st().sub, st().round, st().rounds, st().money.p0, st().items[0].status], ['bid', 1, 8, AUKTION.START_MONEY, 'now']);
  eq('Kein Zeitlimit beim Bieten', st().endsIn, 0);
  ok('Snapshot verrät keine Werte/Hinweise', secretFree(t) === null, secretFree(t) ?? '');
  // Private Hinweise: nur die eigenen
  const all = t.ids.map((id) => pv(id).hints);
  ok('Jeder bekommt eigene Hinweise (privateFor)', all.some((h) => h.length > 0) && JSON.stringify(all[0]) !== JSON.stringify(all[1]));
  ok('Zuschauer bekommen nichts', g.privateFor('fremd') === null);
  const lots = t.lots();
  ok('Hinweise passen zu den Werten im Spiel', all.flat().every((h) => hintFits(h, lots[h.item].value)));
  // Ungültige Gebote
  g.input('p0', 'bid', { round: 1, value: -5 });
  g.input('p0', 'bid', { round: 1, value: 12.5 });
  g.input('p0', 'bid', { round: 1, value: 101 });
  g.input('p0', 'bid', { round: 2, value: 10 });
  g.input('p0', 'bid', { round: 1, value: '1e9' });
  eq('Ungültige Gebote (negativ, Komma, mehr als die Kasse, falsche Runde) werden ignoriert', [pv('p0').bid, st().bidDone], [null, []]);
  g.input('p0', 'bid', { round: 1, value: 30 });
  g.input('p0', 'bid', { round: 1, value: 50 });
  eq('Gebot angenommen, nur eins pro Stück', [pv('p0').bid, st().bidDone], [30, ['p0']]);
  ok('Beträge bleiben bis zum Zuschlag geheim (nur „hat geboten“)', st().result === null && !('bids' in st()) && st().money.p0 === 100);
  g.input('p0', 'unbid', { round: 1 });
  eq('Gebot zurückgenommen', [pv('p0').bid, st().bidDone], [null, []]);
  bidAll(t, { p0: 40, p1: 25, p2: 0 });
  eq('Drei von vier geboten → es wird weiter gewartet', [st().sub, st().bidDone], ['bid', ['p0', 'p1', 'p2']]);
  eq('Überspringen möglich (Gebot fehlt)', g.skippable()?.label, 'P3s Gebot überspringen');
  g.vipAction('next');
  eq('VIP-„Weiter“ schaltet das Bieten nicht weiter', st().sub, 'bid');
  bidAll(t, { p3: 39 });
  await sleep(AUKTION.ALL_IN_MS + 200);
  let s = st();
  eq('Alle geboten → Zuschlag an den Höchstbietenden', [s.sub, s.result?.winner, s.result?.price, s.result?.tie], ['sold', 'p0', 40, []]);
  eq('Alle Gebote aufgedeckt', s.result?.bids, { p0: 40, p1: 25, p2: 0, p3: 39 });
  eq('Gewinner zahlt, die anderen nicht', [s.money.p0, s.money.p1, s.money.p3], [60, 100, 100]);
  eq('Stück gehört p0', [s.items[0].status, s.items[0].owner, s.items[0].price], ['sold', 'p0', 40]);
  ok('Nach dem Zuschlag: Wert weiter geheim', secretFree(t) === null && s.items[0].value === null, secretFree(t) ?? '');
  ok('Zuschlag ist ein Info-Schritt mit Zeit', !!g.skippable()?.info && s.endsIn > 0);
  g.vipAction('next');
  eq('VIP „Weiter“ → nächstes Stück', [st().sub, st().round, st().items[1].status], ['bid', 2, 'now']);
  // Gebot über die Kasse nach dem Kauf
  g.input('p0', 'bid', { round: 2, value: 61 });
  eq('Gebot über der Restkasse wird ignoriert', pv('p0').bid, null);
  // Offline blockiert nicht
  t.online.delete('p3');
  bidAll(t, { p0: 10, p1: 10, p2: 5 });
  await sleep(AUKTION.ALL_IN_MS + 200);
  s = st();
  eq('Offline-Spieler blockiert nicht (bietet 0)', [s.sub, s.result?.bids.p3], ['sold', 0]);
  ok('Gleichstand per Los zwischen p0 und p1', ['p0', 'p1'].includes(s.result!.winner!) && JSON.stringify(s.result?.tie) === '["p0","p1"]');
  t.online.add('p3');
  g.skip();
  // VIP überspringt das Bieten: fehlende Gebote = 0
  bidAll(t, { p2: 7 });
  g.skip();
  s = st();
  eq('Überspringen beim Bieten: fehlende Gebote zählen 0', [s.sub, s.result?.winner, s.result?.price, s.result?.bids.p0], ['sold', 'p2', 7, 0]);
  g.skip();
  // Keiner bietet
  bidAll(t, { p0: 0, p1: 0, p2: 0, p3: 0 });
  g.skip();
  s = st();
  eq('Keiner bietet → Ladenhüter, niemand zahlt', [s.items[3].status, s.items[3].owner, s.result?.winner, s.money.p2], ['unsold', null, null, 93]);
  ok('Ladenhüter: kein Urteil, Wert geheim', s.items[3].verdict === null && s.items[3].value === null);
  // Gutachter-Urteile: nur bei verkauften Einzelstücken, etwa ein Drittel
  g.skip();
  while (st().sub === 'bid') {
    const r = st().round;
    // p1 ersteigert die übrigen Serienteile, sonst bietet p3 knapp
    const it = st().items[r - 1];
    if (it.set) bidAll(t, { p1: 5, p0: 1 });
    else bidAll(t, { p3: 2 });
    g.skip();
    ok(`Stück ${r}: nichts verraten`, secretFree(t) === null, secretFree(t) ?? '');
    g.skip();
  }
  s = st();
  eq('Nach dem letzten Stück: Gutachter-Show beginnt mit Stück 1', [s.sub, s.shown, s.items[0].value], ['appraise', 1, lots[0].value]);
  ok('Show: nur aufgedeckte Stücke mit Wert', s.items.slice(1).every((it) => it.value === null));
  const verdicts = s.items.slice(1).filter((it) => it.verdict).length;
  const singles = lots.filter((l) => !l.set).length;
  ok(`Urteile vor der Show höchstens bei einem Drittel der Einzelstücke (${verdicts} von ${singles})`, verdicts <= Math.round(singles * AUKTION.VERDICT_SHARE));
  while (st().sub === 'appraise' && st().shown <= st().rounds) g.vipAction('next');
  s = st();
  const p1Pieces = s.items.filter((it) => it.set && it.owner === 'p1').length;
  eq('Alle Werte aufgedeckt, dann Serien-Bonus', [s.items.every((it, i) => it.value === lots[i].value && !!it.verdict), s.bonus?.p1], [true, setBonus(p1Pieces)]);
  g.skip();
  s = st();
  eq('Endstand', s.sub, 'final');
  const want = auktionTotals(t.ids, s.money, lots, s.items.map((it) => it.owner));
  eq('Endstand = Kasse + Wert + Serie', s.totals, want);
  const p1 = s.totals!.p1;
  eq(`p1: ${p1Pieces} Serienteile → +${setBonus(p1Pieces)}`, [p1.bonus, p1.cash, p1.goods], [setBonus(p1Pieces), s.money.p1, lots.filter((_, i) => s.items[i].owner === 'p1').reduce((a, l) => a + l.value, 0)]);
  g.skip();
  await sleep(700);
  const r = t.out.result!;
  ok('ctx.finish aufgerufen', !!r);
  const order = r.groups.flat().map((id) => want[id].total);
  ok('Platzierung nach Gesamtwert', r.groups.flat().length === 4 && order.every((v, i) => i === 0 || v <= order[i - 1]), JSON.stringify(order));
  ok('Gleichstand teilt sich einen Platz', r.groups.every((gr) => gr.every((id) => want[id].total === want[gr[0]].total)));
  ok('Details: Gesamtwert (+ Hinweis auf die Serie)', t.ids.every((id) => r.details[id].startsWith(`${want[id].total} €`) && r.details[id].includes('Serie') === want[id].bonus > 0), JSON.stringify(r.details));
  ok('Untertitel', /Schnäppchen|Reinfall|Niemand/.test(r.subtitle), r.subtitle);
  g.dispose();
})();

await (async () => {
  console.log('\nSerien-Bonus und Gleichstand');
  eq('Bonus: 0/1/2/3 Teile', [0, 1, 2, 3].map(setBonus), [0, 0, 15, 45]);
  // Los: über viele Spiele gewinnt mal der eine, mal der andere
  const wins = new Map<string, number>();
  for (let k = 0; k < 60; k++) {
    const t = setup(3, 500 + k);
    bidAll(t, { p0: 20, p1: 20, p2: 5 });
    t.g.skip();
    const w = t.st().result!.winner!;
    wins.set(w, (wins.get(w) ?? 0) + 1);
    t.g.dispose();
  }
  ok(`Los fair verteilt (${[...wins].map(([k, v]) => `${k} ${v}`).join(', ')})`, (wins.get('p0') ?? 0) > 15 && (wins.get('p1') ?? 0) > 15 && !wins.has('p2'));
  // Ganze Serie bei einem Spieler – im echten Ablauf
  const t = setup(3, 77);
  while (t.st().sub === 'bid') {
    const it = t.st().items[t.st().round - 1];
    bidAll(t, it.set ? { p1: 4 } : { p0: 3 });
    t.g.skip();
    t.g.skip();
  }
  while (t.st().sub === 'appraise') t.g.skip();
  eq('Alle 3 Teile → +45, nichts → 0', [t.st().totals!.p1.bonus, t.st().totals!.p2.bonus, t.st().totals!.p2.total], [45, 0, AUKTION.START_MONEY]);
  t.g.dispose();
  // Zwei Teile bei verschiedenen Spielern: 2 + 1 → nur der mit 2 bekommt 15
  const lots: AuktionLot[] = [
    { art: 'teller', name: 'T', tier: 'set', value: 10, set: 'teller', piece: 1 },
    { art: 'teller', name: 'T', tier: 'set', value: 8, set: 'teller', piece: 2 },
    { art: 'teller', name: 'T', tier: 'set', value: 12, set: 'teller', piece: 3 },
    { art: 'vase', name: 'V', tier: 'schatz', value: 80, set: null, piece: 0 },
  ];
  eq('Endwertung mit 2+1 Teilen', auktionTotals(['a', 'b'], { a: 50, b: 70 }, lots, ['a', 'b', 'a', 'b']), { a: { cash: 50, goods: 22, bonus: 15, total: 87 }, b: { cash: 70, goods: 88, bonus: 0, total: 158 } });
})();

await (async () => {
  console.log('\nVerbindung & Spielbrett');
  // Alle offline: kein automatisches Weiterschalten (der Raum geht ohnehin in die Lobby)
  const t = setup(3, 9);
  t.online.clear();
  t.g.playerDisconnected('p0');
  await sleep(AUKTION.ALL_IN_MS + 200);
  eq('Niemand verbunden → kein Durchrauschen', t.st().sub, 'bid');
  t.online.add('p1');
  t.g.playerDisconnected('p0');
  bidAll(t, { p1: 3 });
  await sleep(AUKTION.ALL_IN_MS + 200);
  eq('Einziger Verbundener hat geboten → Zuschlag', [t.st().sub, t.st().result?.winner], ['sold', 'p1']);
  t.g.dispose();
  // Spielbrett: auf Handys warten, die gerade weg sind – nur Entfernte nicht
  const gone = new Set<string>();
  const b = setup(3, 10, { board: true, isGone: (id) => gone.has(id) });
  b.online.delete('p2');
  bidAll(b, { p0: 3, p1: 4 });
  await sleep(AUKTION.ALL_IN_MS + 200);
  eq('Brett: wartet auf das weggelegte Handy', b.st().sub, 'bid');
  gone.add('p2');
  b.g.playerDisconnected('p2');
  await sleep(AUKTION.ALL_IN_MS + 200);
  eq('Brett: vom VIP entfernt → wird nicht mehr gewartet', b.st().sub, 'sold');
  b.g.dispose();
})();

// ---------------------------------------------------------------- Balance-Simulation
type Strategy = 'hint' | 'naive' | 'random' | 'pass';
interface SimStats {
  totals: Record<Strategy, number[]>;
  wins: Record<Strategy, number>;
  sold: number;
  items: number;
  fakesBought: number;
  fakes: number;
  /** Nieten, die jemand ohne Hinweis zu diesem Stück gekauft hat */
  fakesBlind: number;
  fakePrice: number[];
  treasurePrice: number[];
  /** Spiele, in denen jemand 2 bzw. 3 Serienteile hat */
  set2: number;
  set3: number;
  expertWins: number;
  expertItems: number;
  ratio: number[];
  verdicts: number;
  games: number;
}
function simulate(strats: Strategy[], games: number, seed: number): SimStats {
  const stats: SimStats = { totals: { hint: [], naive: [], random: [], pass: [] }, wins: { hint: 0, naive: 0, random: 0, pass: 0 }, sold: 0, items: 0, fakesBought: 0, fakes: 0, fakesBlind: 0, fakePrice: [], treasurePrice: [], set2: 0, set3: 0, expertWins: 0, expertItems: 0, ratio: [], verdicts: 0, games };
  const rnd = seeded(seed);
  for (let k = 0; k < games; k++) {
    // Strategien reihum auf die Plätze, damit die Hinweis-Verteilung nichts bevorzugt
    const order = strats.map((_, i) => strats[(i + k) % strats.length]);
    const t = setup(strats.length, seed * 10_000 + k);
    const strat = new Map(t.ids.map((id, i) => [id, order[i]]));
    const lots = t.lots();
    while (t.st().sub === 'bid') {
      const s = t.st();
      for (const id of t.ids) {
        const how = strat.get(id)!;
        const money = s.money[id];
        let v = 0;
        if (how === 'hint') v = auktionBotBid(s, id, t.pv(id).hints, rnd);
        else if (how === 'naive') v = auktionBotBid(s, id, [], rnd);
        else if (how === 'random') v = rnd() < 0.3 ? 0 : Math.floor(rnd() * (Math.min(money, 50) + 1));
        t.g.input(id, 'bid', { round: s.round, value: v });
      }
      t.g.skip();
      const after = t.st();
      const i = after.round - 1;
      const res = after.result!;
      stats.items++;
      if (res.winner) {
        stats.sold++;
        if (!lots[i].set && lots[i].tier !== 'fake') stats.ratio.push(res.price / lots[i].value);
        if (lots[i].tier === 'schatz') stats.treasurePrice.push(res.price);
      }
      if (lots[i].tier === 'fake') {
        stats.fakes++;
        if (res.winner) {
          stats.fakesBought++;
          stats.fakePrice.push(res.price);
          if (!t.pv(res.winner).hints.some((h) => h.item === i)) stats.fakesBlind++;
        }
      }
      const experts = t.ids.filter((id) => t.pv(id).hints.some((h) => h.item === i && h.kind === 'exact'));
      if (experts.length && res.winner) {
        stats.expertItems++;
        if (experts.includes(res.winner)) stats.expertWins++;
      }
      if (after.items[i].verdict) stats.verdicts++;
      t.g.skip();
    }
    while (t.st().sub === 'appraise') t.g.skip();
    const totals = t.st().totals!;
    const pieces = Math.max(...t.ids.map((id) => t.st().items.filter((it) => it.set && it.owner === id).length));
    if (pieces === 2) stats.set2++;
    if (pieces === 3) stats.set3++;
    const best = Math.max(...t.ids.map((id) => totals[id].total));
    const winners = t.ids.filter((id) => totals[id].total === best);
    for (const id of t.ids) {
      stats.totals[strat.get(id)!].push(totals[id].total);
      if (winners.includes(id)) stats.wins[strat.get(id)!] += 1 / winners.length;
    }
    t.g.dispose();
  }
  return stats;
}
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))} %`;
function report(name: string, st: SimStats) {
  const parts = (Object.keys(st.totals) as Strategy[]).filter((k) => st.totals[k].length).map((k) => `${k} Ø ${avg(st.totals[k]).toFixed(1)} € (Siege ${pct(st.wins[k], st.games)})`);
  console.log(`    ${name}: ${parts.join(' · ')}`);
  console.log(`      verkauft ${pct(st.sold, st.items)}, Preis/Wert (echte Einzelstücke) Ø ${avg(st.ratio).toFixed(2)}, Experte gewinnt sein Stück ${pct(st.expertWins, st.expertItems)}, Urteile/Spiel ${(st.verdicts / st.games).toFixed(1)}`);
  console.log(`      Nieten gekauft ${pct(st.fakesBought, st.fakes)} (Ø ${avg(st.fakePrice).toFixed(1)} €, davon ohne Hinweis ${pct(st.fakesBlind, st.fakesBought)}), Schätze Ø ${avg(st.treasurePrice).toFixed(1)} €, Serie 2/3 ${pct(st.set2, st.games)}, 3/3 ${pct(st.set3, st.games)}`);
}

{
  console.log('\nBalance-Simulation (Bots auf Server-Logik, ohne Timer)');
  const G = Number(process.env.AUKTION_SIM ?? 400);
  const a = simulate(['hint', 'hint', 'random', 'random'], G, 11);
  report('4 Spieler: 2 Hinweis-Bots vs. 2 Zufallsbieter', a);
  ok('Hinweis-Bots schlagen Zufallsbieter im Schnitt', avg(a.totals.hint) > avg(a.totals.random) + 5);
  ok('… und gewinnen öfter', a.wins.hint > a.wins.random);
  const b = simulate(['hint', 'hint', 'hint', 'naive', 'naive', 'naive'], G, 12);
  report('6 Spieler: 3 Hinweis-Bots vs. 3 ohne Hinweise', b);
  ok('Hinweise lohnen sich (gleiche Strategie, nur blind)', avg(b.totals.hint) > avg(b.totals.naive) + 3);
  const c = simulate(['hint', 'hint', 'hint', 'pass'], G, 13);
  report('4 Spieler: 3 Hinweis-Bots vs. 1 Nie-Bieter', c);
  ok('Nichts kaufen ist keine Gewinnstrategie (Nie-Bieter gewinnt < 25 %)', c.wins.pass / c.games < 0.25);
  ok('Mitbieten lohnt sich: Hinweis-Bots im Schnitt über dem Startgeld', avg(c.totals.hint) > AUKTION.START_MONEY + 5);
  for (const n of [3, 5, 8]) {
    const d = simulate(Array.from({ length: n }, () => 'hint' as Strategy), Math.round(G / 2), 20 + n);
    report(`${n} Hinweis-Bots`, d);
    ok(`${n} Spieler: Nieten kauft fast nur, wer nichts über sie weiß (> 80 %)`, d.fakesBlind / Math.max(1, d.fakesBought) > 0.8);
    ok(`${n} Spieler: Schätze gehen teurer weg als Nieten (×3)`, avg(d.treasurePrice) > 3 * avg(d.fakePrice));
    ok(`${n} Spieler: der Experte gewinnt sein Stück oft, aber nicht immer (35–90 %)`, d.expertWins / d.expertItems > 0.35 && d.expertWins / d.expertItems < 0.9);
    ok(`${n} Spieler: meist wird verkauft (> 75 %)`, d.sold / d.items > 0.75);
  }
}

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
