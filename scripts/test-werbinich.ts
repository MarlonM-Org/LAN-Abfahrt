import type { MiniResult } from '../server/minigame';
import { WerbinichGame, resetWerbinichMemory } from '../server/werbinich';
import {
  WB,
  WB_CAT,
  WB_CATS,
  WB_CHAR,
  WB_CHARS,
  WB_UNI,
  WB_UNIVERSES,
  type WbPrivate,
  type WbState,
  wbCandidates,
  wbCatCounts,
  wbDeal,
  wbDefaultConfig,
  wbFixConfig,
  wbHint,
  wbSwapPick,
  wbToggleCat,
  wbToggleGroup,
  wbToggleUni,
} from '../shared/werbinich';

/**
 * Tests ohne Browser für „Wer bin ich?“: `npm run test:werbinich`
 * Daten (Welten, Kategorien, Figuren), Auswahl (Welten/Gruppen/Kategorien, Unsinn), Austeilen (Kategorie mit genug
 * Figuren, keine Doppelten, Wiederholungen vermeiden, bunt gemischt als Notlösung), Geheimhaltung (Stand/TV ohne
 * verdeckte Figuren, jeder sieht nur die anderen), Zug-Ablauf (Weiter, Erraten, Auflösen, Kennen wir nicht, Offline,
 * Entfernt, VIP), Ende + Wertung und komplette Partien mit 2–12 Spielern.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const yes = (name: string, cond: boolean) => eq(name, cond, true);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Daten
{
  const ids = WB_CHARS.map((c) => c.id);
  eq('Figuren-IDs eindeutig', new Set(ids).size, ids.length);
  yes('Mindestens 500 Figuren', WB_CHARS.length >= 500);
  const unknownTags = WB_CHARS.flatMap((c) => c.tags.filter((t) => !WB_CAT[t]).map((t) => `${c.id}:${t}`));
  eq('Jede Kategorie einer Figur ist bekannt', unknownTags, []);
  eq('Jede Figur hat eine bekannte Welt', WB_CHARS.filter((c) => !WB_UNI[c.u]).map((c) => c.id), []);
  eq('Jede Figur hat Name, Notiz und mindestens eine Kategorie', WB_CHARS.filter((c) => !c.name || !c.note || !c.tags.length).map((c) => c.id), []);
  const all = WB_UNIVERSES.map((u) => u.id);
  const counts = wbCatCounts(all);
  eq('Jede Kategorie hat mindestens 2 Figuren', WB_CATS.filter((c) => (counts[c.id] ?? 0) < 2).map((c) => c.id), []);
  eq('Jeder Tipp beginnt mit „Beide “ und endet mit Punkt', WB_CATS.filter((c) => !/^Beide .+\.$/.test(c.text)).map((c) => c.id), []);
  eq('Jede Welt hat mindestens 6 Figuren', WB_UNIVERSES.filter((u) => WB_CHARS.filter((c) => c.u === u.id).length < 6).map((u) => u.id), []);
  eq('Keine Figur doppelt innerhalb einer Welt (Name)', WB_CHARS.length, new Set(WB_CHARS.map((c) => `${c.u}|${c.name.toLowerCase()}`)).size);
  const def = wbDefaultConfig();
  yes('Standard: Filmwelten an', ['hdr', 'hp', 'sw', 'mv'].every((u) => def.unis.includes(u)));
  yes('Standard: ein bisschen Cartoon an', ['sb', 'si'].every((u) => def.unis.includes(u)));
  yes('Standard: Kindheit/Internet aus', ['sm', 'vi', 'me'].every((u) => !def.unis.includes(u)));
  eq('Standard: Tipp Zufall', def.mode, 'zufall');
  for (const n of [2, 4, 8, 12]) yes(`Standard: genug Kategorien für ${n} Spieler (≥ 10)`, wbCandidates(def, n).length >= 10);
  eq('Tipp bei 2 Spielern: „Beide …“', wbHint('oma', 2), 'Beide sind Omas.');
  eq('Tipp ab 3 Spielern: „Alle …“', wbHint('oma', 5), 'Alle sind Omas.');
  yes('Ohne Kategorie: bunt gemischt', wbHint(null, 4).startsWith('Bunt gemischt'));
}

// ---------------------------------------------------------------- Auswahl
{
  const c = wbDefaultConfig();
  eq('Welt aus', wbToggleUni(c, 'hp').unis.includes('hp'), false);
  eq('Welt wieder an (feste Reihenfolge)', wbToggleUni(wbToggleUni(c, 'hp'), 'hp').unis, c.unis);
  eq('Unbekannte Welt ändert nichts', wbToggleUni(c, 'gibtsnicht'), c);
  const kind = wbToggleGroup(c, 'kindheit');
  yes('Gruppe an: alle Kindheits-Welten', WB_UNIVERSES.filter((u) => u.group === 'kindheit').every((u) => kind.unis.includes(u.id)));
  yes('Gruppe nochmal: alle aus', WB_UNIVERSES.filter((u) => u.group === 'kindheit').every((u) => !wbToggleGroup(kind, 'kindheit').unis.includes(u.id)));
  const one = wbToggleCat(c, 'oma');
  eq('Kategorie antippen → selbst wählen', [one.mode, one.cats], ['wahl', ['oma']]);
  const two = wbToggleCat(one, 'bart');
  eq('Mehrere mischbar (feste Reihenfolge)', two.cats, ['oma', 'bart'].sort((a, b) => WB_CATS.findIndex((x) => x.id === a) - WB_CATS.findIndex((x) => x.id === b)));
  eq('Nochmal antippen = wieder ab', wbToggleCat(two, 'oma').cats, ['bart']);
  eq('Unsinn → Standard', wbFixConfig('kaputt'), wbDefaultConfig());
  eq('Unsinn in Listen fliegt raus', wbFixConfig({ unis: ['hp', 42, 'quatsch'], mode: 'wahl', cats: ['oma', 'nix'] }), { unis: ['hp'], mode: 'wahl', cats: ['oma'] });
  eq('Gewählte Kategorien: nur die mit genug Figuren', wbCandidates({ unis: c.unis, mode: 'wahl', cats: ['oma', 'rose'] }, 4), ['oma']);
}

// ---------------------------------------------------------------- Austeilen
{
  const c = wbDefaultConfig();
  let ok = true;
  for (let i = 0; i < 300; i++) {
    const n = 2 + (i % 11);
    const d = wbDeal(c, n)!;
    if (!d || d.chars.length !== n || new Set(d.chars).size !== n || !d.cat) ok = false;
    else if (!d.chars.every((id) => WB_CHAR[id].tags.includes(d.cat!) && c.unis.includes(WB_CHAR[id].u))) ok = false;
  }
  yes('300× austeilen: n verschiedene Figuren, alle aus der Kategorie und den Welten', ok);
  const wahl = { unis: c.unis, mode: 'wahl' as const, cats: ['oma', 'bart'] };
  yes('Selbst gewählt: nur diese Kategorien', Array.from({ length: 50 }, () => wbDeal(wahl, 3)!.cat).every((k) => k === 'oma' || k === 'bart'));
  const used = wbCandidates(c, 4).filter((k) => k !== 'boese');
  eq('Schon gespielte Kategorien kommen erst, wenn nichts anderes passt', wbDeal(c, 4, { cats: used })!.cat, 'boese');
  const firstDeal = wbDeal({ ...c, mode: 'wahl', cats: ['boese'] }, 4)!;
  const again = wbDeal({ ...c, mode: 'wahl', cats: ['boese'] }, 4, { chars: firstDeal.chars })!;
  eq('Schon gespielte Figuren erst, wenn nichts anderes da ist', again.chars.filter((id) => firstDeal.chars.includes(id)), []);
  const tiny = { unis: ['bbt'], mode: 'zufall' as const, cats: [] };
  const mix = wbDeal(tiny, 7)!;
  eq('Keine Kategorie passt → bunt gemischt', [mix.cat, mix.chars.length], [null, 7]);
  eq('Zu wenige Figuren → kein Austeilen', wbDeal(tiny, 8), null);
  const taken = WB_CHARS.filter((x) => x.tags.includes('rose')).map((x) => x.id);
  eq('Kennen wir nicht: keine freie Figur → null', wbSwapPick({ unis: WB_UNIVERSES.map((u) => u.id), mode: 'zufall', cats: [] }, 'rose', taken, []), null);
}

// ---------------------------------------------------------------- Spiel
function setup(n: number) {
  resetWerbinichMemory();
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const out = { result: null as MiniResult | null, changes: 0, gone: new Set<string>(), off: new Set<string>() };
  const g = new WerbinichGame(ids, {
    onChange: () => out.changes++,
    finish: (r) => (out.result = r),
    isConnected: (id) => !out.off.has(id),
    isGone: (id) => out.gone.has(id),
    nameOf: (id) => id.toUpperCase(),
    mode: 'arcade',
  });
  const st = () => g.snapshot().state as WbState;
  const pv = (id: string) => {
    const p = g.privateFor(id);
    return p?.kind === 'werbinich' ? (p.state as WbPrivate) : null;
  };
  /** Figur von `id` (aus Sicht eines anderen) */
  const charOf = (id: string) => pv(ids.find((x) => x !== id)!)!.others[id];
  return { ids, g, st, pv, out, charOf };
}
WB.OVER_MS = 30;

{
  const { ids, g, st, pv, out } = setup(4);
  eq('Start: Auswahl', st().sub, 'setup');
  eq('Auswahl: keine private Sicht', pv('p0'), null);
  g.input('p0', 'next', {});
  eq('Eingaben in der Auswahl werden ignoriert', st().sub, 'setup');
  g.vipAction('uni:hp');
  eq('VIP: Welt aus', st().config.unis.includes('hp'), false);
  g.vipAction('cat:oma');
  g.vipAction('cat:bart');
  eq('VIP: Kategorien gewählt', [st().config.mode, st().config.cats.length], ['wahl', 2]);
  g.vipAction('mode:zufall');
  eq('VIP: zurück auf Zufall (Auswahl bleibt gemerkt)', [st().config.mode, st().config.cats.length], ['zufall', 2]);
  g.vipAction('quatsch');
  g.vipAction('start');
  const s = st();
  eq('Los: Spiel läuft', s.sub, 'play');
  eq('Alle 4 spielen mit', [...s.players].sort(), ids);
  yes('Ein Tipp-Satz mit „Alle“', s.hint.startsWith('Alle '));
  eq('Erster Fragender = erster in der Reihenfolge, 1 Zug', [s.turn, s.turns[s.players[0]]], [s.players[0], 1]);

  // Geheimhaltung
  const json = JSON.stringify(g.snapshot());
  const all = Object.values(pv('p0')!.others).concat(pv('p1')!.others.p0);
  eq('Stand/TV enthält keine verdeckte Figur', all.filter((id) => json.includes(id)), []);
  eq('Stand: nichts aufgedeckt', s.shown, {});
  for (const id of ids) {
    const o = pv(id)!.others;
    eq(`${id} sieht die 3 anderen, nicht sich selbst`, [Object.keys(o).length, id in o], [3, false]);
  }
  const chars = ids.map((id) => pv(ids.find((x) => x !== id)!)!.others[id]);
  eq('Alle haben verschiedene Figuren', new Set(chars).size, 4);
  yes('Alle Figuren passen zum Tipp', s.cat !== null && chars.every((id) => WB_CHAR[id].tags.includes(s.cat!)));

  // Weiter
  const [a, b, c] = s.players;
  g.input(b, 'next', {});
  eq('Nur der Fragende gibt ab', st().turn, a);
  g.input(a, 'next', { turn: st().turnNo - 1 });
  eq('Weiter mit alter Zug-Nummer wird ignoriert', st().turn, a);
  g.input(a, 'next', { turn: st().turnNo });
  eq('Weiter → nächster in der Reihenfolge', [st().turn, st().turns[b]], [b, 1]);

  // Erraten
  const tn = st().turnNo;
  g.input(c, 'solved', { target: a, turn: tn });
  eq('Erraten nur für den Fragenden', st().status[a], 'open');
  g.input(c, 'solved', { target: b, turn: tn - 1 });
  eq('Erraten mit alter Zug-Nummer wird ignoriert', st().status[b], 'open');
  const fx0 = out.changes;
  g.input(c, 'solved', { target: b, turn: tn });
  eq('Erraten: Status + Figur aufgedeckt', [st().status[b], st().shown[b]], ['solved', chars[ids.indexOf(b)]]);
  eq('Erraten: Ereignis fürs TV', [st().fx?.type, st().fx?.id], ['solved', b]);
  eq('Erraten: Zug geht weiter', st().turn, c);
  yes('Änderung gemeldet', out.changes > fx0);
  eq(`${b} sieht jetzt die eigene Figur`, pv(b)!.others[b], chars[ids.indexOf(b)]);
  g.input(c, 'solved', { target: b, turn: tn });
  eq('Doppelt erraten ändert nichts', st().turns[b], 1);

  // Kennen wir nicht
  const before = pv(a)!.others[c];
  g.input(c, 'swap', { target: c });
  eq('Eigene Figur kann man nicht tauschen', pv(a)!.others[c], before);
  g.input(a, 'swap', { target: c, char: 'falsch' });
  eq('Tausch mit veralteter Figur wird ignoriert', pv(a)!.others[c], before);
  if (st().spare) {
    g.input(a, 'swap', { target: c, char: before });
    const after = pv(a)!.others[c];
    yes('Kennen wir nicht: neue Figur', after !== before);
    yes('Neue Figur aus derselben Kategorie', WB_CHAR[after].tags.includes(st().cat!));
    yes('Neue Figur hat sonst niemand', ids.filter((id) => id !== c).every((id) => pv(a === id ? b : a)!.others[id] !== after));
    eq('Getauschte Figur bleibt geheim', JSON.stringify(g.snapshot()).includes(after), false);
    eq('Zug bleibt beim Fragenden', st().turn, c);
  }
  // Auflösen
  g.input(a, 'give', {});
  eq('Auflösen: Status aufgelöst + Figur sichtbar', [st().status[a], !!st().shown[a]], ['given', true]);
  g.input(a, 'give', {});
  eq('Aufgelöst kann nicht nochmal', st().status[a], 'given');
  g.input(a, 'next', { turn: st().turnNo });
  eq('Aufgelöster ist nicht dran', st().turn, c);
  // Überspringen (VIP)
  eq('VIP sieht: Zug überspringen', g.skippable()?.label, `${c.toUpperCase()}s Zug überspringen`);
  g.skip();
  const d = s.players[3];
  eq('Überspringen: nächster offener (Erratene/Aufgelöste fallen raus)', st().turn, d);
  g.input(d, 'next', { turn: st().turnNo });
  eq('Weiter überspringt Erratene und Aufgelöste', st().turn, c);
}

{
  // Offline-Spieler werden beim Weitergeben übersprungen, blockieren aber nichts
  const { g, st, out } = setup(4);
  g.vipAction('start');
  const [a, b, c] = st().players;
  out.off.add(b);
  g.input(a, 'next', { turn: st().turnNo });
  eq('Offline wird übersprungen', st().turn, c);
  out.off.add(c);
  out.off.add(st().players[3]);
  g.input(c, 'next', { turn: st().turnNo });
  eq('Alle anderen offline: Zug bleibt beim einzigen Verbundenen', st().turn, a);
  out.off.add(a);
  g.vipAction('next');
  yes('Alle offline: VIP gibt trotzdem weiter', st().turn !== a);
}

{
  // Entfernte Spieler: Zug geht weiter, Spiel endet ohne sie
  const { g, st, out } = setup(3);
  g.vipAction('start');
  const [a, b, c] = st().players;
  out.gone.add(a);
  g.playerDisconnected(a);
  eq('Entfernter Fragender → Zug geht weiter', st().turn, b);
  g.input(c, 'solved', { target: b, turn: st().turnNo });
  eq('Weiter zum letzten', st().turn, c);
  g.input(b, 'solved', { target: c, turn: st().turnNo });
  eq('Alle (verbliebenen) erraten → Ende', st().sub, 'over');
}

{
  // Ende und Wertung
  const { g, st, out } = setup(5);
  g.vipAction('start');
  const order = st().players;
  const [a, b, c, d, e] = order;
  const pass = () => g.input(st().turn!, 'next', { turn: st().turnNo });
  // a erräten im 1. Zug, b im 2., c im 2., d löst auf, e bleibt offen bis VIP beendet
  g.input(b, 'solved', { target: a, turn: st().turnNo });
  pass(); // b
  pass(); // c
  pass(); // d
  pass(); // e
  g.input(a, 'solved', { target: b, turn: st().turnNo });
  g.input(a, 'solved', { target: c, turn: st().turnNo });
  g.input(d, 'give', {});
  eq('Noch offen: nur e, e ist dran', [st().turn, st().sub], [e, 'play']);
  g.vipAction('end');
  eq('VIP beendet → Auflösung', st().sub, 'over');
  eq('Am Ende sind alle Figuren aufgedeckt', Object.keys(st().shown).sort(), [...order].sort());
  await sleep(WB.OVER_MS + 30);
  const r = out.result!;
  eq('Ergebnis: a vor b+c, dann d+e', r.groups, [[a], [b, c].sort((x, y) => order.indexOf(x) - order.indexOf(y)), [d, e]]);
  eq('Details', [r.details[a], r.details[b], r.details[d], r.details[e]], ['🎯 1 Zug', '🎯 2 Züge', '🏳️ aufgelöst', '❓ offen']);
  eq('Untertitel', r.subtitle, `🏆 ${a.toUpperCase()} · 1 Zug`);
  yes('Details ≤ 16 Zeichen', Object.values(r.details).every((t) => [...t].length <= 16));
}

{
  // Gedächtnis: Auswahl gilt für „Nochmal“, gespielte Kategorie kommt nicht direkt wieder
  const a = setup(3);
  a.g.vipAction('ugroup:kindheit');
  a.g.vipAction('start');
  const cat = a.st().cat;
  const b = new WerbinichGame(['x', 'y', 'z'], { onChange() {}, finish() {}, isConnected: () => true, nameOf: (id) => id, mode: 'arcade' });
  const bs = () => b.snapshot().state as WbState;
  eq('Nochmal: Auswahl übernommen', bs().config, a.st().config);
  b.vipAction('start');
  yes('Nochmal: andere Kategorie', bs().cat !== cat);
}

{
  // Unter 2 Spielern kein Start; Zuschauer sehen alles, spielen aber nicht mit
  const { g, st, out, pv } = setup(2);
  out.gone.add('p1');
  g.vipAction('start');
  eq('Mit 1 Spieler kein Start', st().sub, 'setup');
  out.gone.clear();
  g.vipAction('start');
  eq('Zuschauer bekommt alle Figuren', Object.keys(pv('zuschauer')!.others).length, 2);
  g.input('zuschauer', 'give', {});
  g.input('zuschauer', 'solved', { target: st().turn });
  eq('Zuschauer kann nichts auslösen', Object.values(st().status), ['open', 'open']);
}

// ---------------------------------------------------------------- Komplette Partien
for (const n of [2, 3, 6, 9, 12]) {
  const { g, st, out, pv } = setup(n);
  g.vipAction('start');
  let steps = 0;
  let leak = false;
  while (st().sub === 'play' && steps < 2000) {
    steps++;
    const s = st();
    const t = s.turn!;
    const other = s.players.find((id) => id !== t)!;
    const hidden = s.players.filter((id) => s.status[id] === 'open').map((id) => pv(other === id ? t : other)!.others[id]);
    if (hidden.some((ch) => ch && JSON.stringify(g.snapshot()).includes(ch))) leak = true;
    const r = Math.random();
    if (r < 0.2) g.input(other, 'solved', { target: t, turn: s.turnNo });
    else if (r < 0.23) g.input(t, 'give', {});
    else if (r < 0.26 && s.spare) g.input(other, 'swap', { target: t, char: pv(other)!.others[t] });
    else g.input(t, 'next', { turn: s.turnNo });
  }
  await sleep(WB.OVER_MS + 30);
  yes(`${n} Spieler: Partie endet`, !!out.result);
  eq(`${n} Spieler: alle in der Wertung`, out.result?.groups.flat().length, n);
  eq(`${n} Spieler: nie eine verdeckte Figur im Stand`, leak, false);
}

console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
