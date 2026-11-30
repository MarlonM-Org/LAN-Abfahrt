/**
 * Tests ohne Browser für Stirnraten (`npm run test:stirn`):
 * Begriffsliste (Größe, Dubletten, Längen, Zeichen, keine Marken), Kipp-Erkennung (Neigung aus beta/gamma, Ruhezone,
 * Ausschläge, Prellen, Kopf im Nacken), Geheimhaltung (Begriff nie im Snapshot, nur per privateFor), Wertung per
 * Kippen/Tippen/Teamkollege inkl. Doppel-Eingaben, Rater-Reihenfolge, Offline-Rater, VIP-Setup/Überspringen, Ende.
 */
import { STIRN, STIRN_CATS, STIRN_WORDS, type StirnState, stirnAutoRounds, stirnCards, stirnNorm, stirnPitch, stirnTiltInit, stirnTiltStep } from '../shared/stirn';
import { StirnGame } from '../server/stirn';
import type { MiniCtx, MiniResult } from '../server/minigame';
import type { PrivateState } from '../shared/types';

let failed = 0;
const ok = (cond: boolean, msg: string) => {
  console.log(`  ${cond ? 'ok ' : 'FEHLER'} ${msg}`);
  if (!cond) failed++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Wartet, bis `cond` gilt (höchstens `max` ms) */
async function waitFor(cond: () => boolean, max = 3000) {
  const t0 = Date.now();
  while (!cond() && Date.now() - t0 < max) await sleep(10);
  return cond();
}

// ------------------------------------------------------------------ Begriffe

console.log('Begriffe');
const all = stirnCards([]);
ok(all.length >= 250, `${all.length} Begriffe (mind. 250)`);
const seen = new Map<string, string>();
const dupes: string[] = [];
for (const c of all) {
  const n = stirnNorm(c.word);
  if (seen.has(n)) dupes.push(`${c.word} (${seen.get(n)})`);
  seen.set(n, c.cat);
}
ok(!dupes.length, `keine Dubletten (auch ohne Groß/klein, Umlaute, Leerzeichen)${dupes.length ? `: ${dupes.join(', ')}` : ''}`);
const badLen = all.filter((c) => c.word.length < 3 || c.word.length > STIRN.WORD_MAX).map((c) => c.word);
ok(!badLen.length, `Länge 3–${STIRN.WORD_MAX} Zeichen${badLen.length ? `: ${badLen.join(', ')}` : ''}`);
const badChars = all.filter((c) => !/^[A-Za-zÄÖÜäöüß]+( [A-Za-zÄÖÜäöüß]+)*$/.test(c.word)).map((c) => c.word);
ok(!badChars.length, `nur Buchstaben und einzelne Leerzeichen${badChars.length ? `: ${badChars.join(', ')}` : ''}`);
const longWords = all.filter((c) => c.word.split(' ').some((w) => w.length > 19)).map((c) => c.word);
ok(!longWords.length, `kein Einzelwort länger als 19 Zeichen (passt quer aufs Handy)${longWords.length ? `: ${longWords.join(', ')}` : ''}`);
ok(STIRN_CATS.every((c) => STIRN_WORDS[c.id].length >= 30), `jede Kategorie mind. 30 (${STIRN_CATS.map((c) => `${c.name} ${STIRN_WORDS[c.id].length}`).join(', ')})`);
// Stichprobe gegen Markennamen und geschützte Figuren
const BRANDS = ['lego', 'nutella', 'tempo', 'tesa', 'frisbee', 'playmobil', 'barbie', 'monopoly', 'uno', 'jenga', 'memory', 'mickey', 'harry', 'pokemon', 'mario', 'coca', 'cola', 'fanta', 'ikea', 'google', 'iphone', 'tupper', 'edding', 'labello', 'bobbycar', 'zumba', 'hulahoop', 'formel', 'thermos', 'walkman', 'jacuzzi', 'tetris', 'pacman', 'batman', 'spiderman', 'shrek', 'simba', 'elsa', 'yoda'];
const brandHits = all.filter((c) => BRANDS.some((b) => stirnNorm(c.word).includes(b))).map((c) => c.word);
ok(!brandHits.length, `keine Marken/geschützten Figuren aus der Stichprobe${brandHits.length ? `: ${brandHits.join(', ')}` : ''}`);
ok(stirnCards(['tiere']).every((c) => c.cat === 'tiere') && stirnCards(['tiere', 'orte']).length === STIRN_WORDS.tiere.length + STIRN_WORDS.orte.length, 'Kategorie-Filter');
ok(stirnAutoRounds(2, 2) === 2 && stirnAutoRounds(3, 2) === 3 && stirnAutoRounds(4, 4) === 4 && stirnAutoRounds(6, 6) === 4 && stirnAutoRounds(1, 1) === 2, 'Runden je Team: jeder einmal, 2–4');

// ------------------------------------------------------------------ Kipp-Erkennung

console.log('Kippen');
const near = (a: number, b: number, eps = 0.5) => Math.abs(a - b) <= eps;
ok(near(stirnPitch(0, 0), 90), 'flach, Display oben → +90°');
ok(near(stirnPitch(0, -90), 0) && near(stirnPitch(0, 90), 0), 'quer senkrecht (beide Richtungen) → 0°');
ok(near(stirnPitch(90, 0), 0), 'hochkant senkrecht → 0°');
ok(near(stirnPitch(0, -60), 30), 'quer, Display 30° zur Decke → +30°');
ok(near(stirnPitch(180, -60), -30) && near(stirnPitch(-180, 60), -30), 'quer, Display 30° zum Boden (Euler-Sprung über β = 180°) → −30°');
ok(near(stirnPitch(180, 0), -90), 'flach, Display unten → −90°');
// Stetigkeit: echtes Nicken über die Senkrechte – Euler-Winkel springen, die Neigung nicht
{
  let prev = stirnPitch(0, -70);
  let maxJump = 0;
  for (let d = -70; d >= -110; d -= 1) {
    // jenseits von −90 meldet deviceorientation dieselbe Lage als β = 180°, γ' = 180° + γ
    const p = d >= -90 ? stirnPitch(0, d) : stirnPitch(180, 180 + d);
    maxJump = Math.max(maxJump, Math.abs(p - prev));
    prev = p;
  }
  ok(maxJump < 1.5 && near(prev, -20), `Neigung stetig beim Kippen über die Senkrechte (größter Sprung ${maxJump.toFixed(2)}°)`);
}
{
  const t = stirnTiltInit();
  const feed = (pitch: number, from: number, ms: number) => {
    const out: string[] = [];
    for (let k = 0; k <= ms; k += 20) {
      const r = stirnTiltStep(t, pitch, from + k);
      if (r) out.push(r);
    }
    return out;
  };
  ok(feed(85, 0, 400).length === 0 && !t.armed, 'flach in der Hand: nichts, nicht scharf');
  ok(feed(-60, 400, 200).length === 0, 'vor dem Scharfwerden zählt kein Ausschlag');
  ok(feed(0, 600, 100).length === 0 && !t.armed, 'kurz an der Stirn (< 300 ms) → noch nicht scharf');
  ok(feed(0, 700, 300).length === 0 && t.armed, 'ruhig an der Stirn → scharf');
  ok(feed(-30, 1000, 100).length === 0, 'kleiner Nicker (30°) zählt nicht');
  ok(feed(-48, 1100, 200).join() === 'hit', 'nach unten gekippt → erraten (einmal)');
  ok(feed(-70, 1300, 400).length === 0 && !t.armed, 'unten bleiben zählt nicht noch einmal');
  ok(feed(5, 1700, 320).length === 0 && t.armed, 'zurück an die Stirn → wieder scharf');
  ok(feed(50, 2020, 100).join() === 'pass', 'nach oben gekippt → weiter');
  // Kopf im Nacken: Ruhelage +20°
  const h = stirnTiltInit();
  for (let k = 0; k <= 320; k += 20) stirnTiltStep(h, 20, k);
  ok(h.armed && near(h.ref, 20, 1), 'Ruhelage folgt der Haltung (+20°)');
  ok(stirnTiltStep(h, 53, 400) === null, 'im Nacken: 33° Ausschlag zählt noch nicht');
  ok(stirnTiltStep(h, 62, 420) === 'pass', 'im Nacken: 42° nach oben → weiter');
  // Handy schräg in der Hand (zum Draufschauen, ~30–60° zurückgelehnt) wird nicht scharf → Begriff bleibt verdeckt
  const look = stirnTiltInit();
  for (let k = 0; k <= 600; k += 20) stirnTiltStep(look, 32, k);
  ok(!look.armed, 'schräg in der Hand (32°): nicht scharf, Begriff bleibt verdeckt');
}

// ------------------------------------------------------------------ Ablauf

interface Harness {
  game: StirnGame;
  offline: Set<string>;
  result: () => MiniResult | null;
  st: () => StirnState;
  priv: (id: string) => Extract<PrivateState, { kind: 'stirn' }>['state'] | null;
}

function harness(ids: string[], bots: string[] = [], timing = { turnMs: 1500, countMs: 60, doneMs: 80 }): Harness {
  let result: MiniResult | null = null;
  const offline = new Set<string>();
  const ctx: MiniCtx = {
    onChange: () => undefined,
    finish: (r) => (result = r),
    isConnected: (id) => !offline.has(id),
    nameOf: (id) => id.toUpperCase(),
    isBot: (id) => bots.includes(id),
    mode: 'arcade',
  };
  const game = new StirnGame(ids, ctx, timing);
  const st = () => {
    const s = game.snapshot();
    if (s.kind !== 'stirn') throw new Error('falsches Spiel');
    return s.state;
  };
  const priv = (id: string) => {
    const p = game.privateFor(id);
    return p?.kind === 'stirn' ? p.state : null;
  };
  return { game, offline, result: () => result, st, priv };
}

const teamOf = (s: StirnState, id: string) => (s.teams.A.includes(id) ? 'A' : 'B');

console.log('Setup (4 Spieler)');
const ids4 = ['p1', 'p2', 'p3', 'p4'];
const h = harness(ids4);
let s = h.st();
ok(s.sub === 'setup' && s.teams.A.length === 2 && s.teams.B.length === 2, 'Setup, Teams 2 gegen 2');
ok(s.rounds === 2 && s.turns === 4, 'automatisch 2 Runden je Team (jeder rät einmal)');
ok(h.priv('p1')?.word === null && h.priv('p1')?.role === 'none', 'im Setup kein Begriff, keine Rolle');
h.game.vipAction('cats:tiere,orte,quatsch');
ok(h.st().cats.join() === 'tiere,orte', 'VIP wählt Kategorien (Unbekanntes fällt weg)');
h.game.vipAction('rounds:3');
ok(h.st().rounds === 3 && h.st().turns === 6, 'VIP: 3 Runden je Team');
h.game.vipAction('rounds:9');
ok(h.st().rounds === 3, 'Rundenzahl außerhalb 1–6 wird ignoriert');
h.game.vipAction('rounds:2');
ok(h.game.skippable()?.label === 'Los geht’s', 'Setup: VIP/Laptop können starten');
h.game.vipAction('go');
s = h.st();
ok(s.sub === 'ready' && s.turn === 1 && s.teams[s.active].includes(s.rater), 'Runde 1: Rater aus dem aktiven Team, wartet auf LOS');
ok(h.game.deckCatsForTest.every((c) => c === 'tiere' || c === 'orte'), 'Deck nur aus den gewählten Kategorien');
ok(h.game.skippable()?.label.includes('überspringen') === true, 'VIP kann die Runde vor dem LOS überspringen');

async function flow() {
  console.log('Raten & Wertung');
  let st = h.st();
  const rater = st.rater;
  const mate = st.teams[st.active].find((id) => id !== rater)!;
  const foe = st.teams[st.active === 'A' ? 'B' : 'A'][0];
  h.game.input(mate, 'start', { turn: st.turn, mode: 'tilt' });
  ok(h.st().sub === 'ready', 'nur der Rater startet');
  h.game.input(rater, 'start', { turn: st.turn + 1, mode: 'tilt' });
  ok(h.st().sub === 'ready', 'falsche Runde wird ignoriert');
  h.game.input(rater, 'start', { turn: st.turn, mode: 'tap' });
  st = h.st();
  ok(st.sub === 'countdown' && st.mode === 'tap', 'LOS → 3-2-1, Modus Tippen gemerkt');
  ok(h.priv(rater)?.word === null, 'im Countdown noch kein Begriff');
  await sleep(90);
  st = h.st();
  ok(st.sub === 'play' && st.wordNo === 1 && !!st.cat, 'Raten läuft, Begriff 1, Kategorie öffentlich');
  const w1 = h.game.currentWordForTest!;
  ok(!!w1 && h.priv(rater)?.word === w1 && h.priv(rater)?.role === 'rater', 'Rater-Handy bekommt den Begriff (zeigt ihn nach außen)');
  ok(h.priv(mate)?.word === w1 && h.priv(mate)?.role === 'team', 'Erklärer bekommen den Begriff');
  ok(h.priv(foe)?.word === w1 && h.priv(foe)?.role === 'gegner', 'Gegner sehen ihn auch (zum Mitfiebern)');
  ok(!JSON.stringify(h.game.snapshot()).includes(w1), 'Begriff steht nicht im Snapshot');

  h.game.input(foe, 'hit', { turn: st.turn, w: 1 });
  ok(h.st().score[st.active] === 0 && h.st().wordNo === 1, 'Gegner kann nicht werten');
  h.game.input(mate, 'hit', { turn: st.turn, w: 2 });
  ok(h.st().wordNo === 1, 'falsche Begriff-Nummer wird ignoriert');
  h.game.input(mate, 'hit', { turn: st.turn, w: 1 });
  h.game.input(rater, 'hit', { turn: st.turn, w: 1 });
  st = h.st();
  ok(st.score[st.active] === 1 && st.wordNo === 2 && st.log.length === 1 && st.log[0].word === w1 && st.log[0].ok === true, 'Teamkollege wertet „erraten“ – gleichzeitige Eingabe zählt nur einmal');
  ok(st.guessed[rater] === 1, 'Punkt zählt für den Rater');
  const w2 = h.game.currentWordForTest!;
  ok(w2 !== w1 && !JSON.stringify(h.game.snapshot()).includes(w2), 'neuer Begriff, wieder nicht im Snapshot');
  h.game.input(rater, 'pass', { turn: st.turn, w: 2 });
  ok(h.st().wordNo === 2, 'zweite Wertung innerhalb von GAP_MS wird verworfen (Prellen)');
  await sleep(STIRN.GAP_MS + 20);
  h.game.input(rater, 'pass', { turn: st.turn, w: 2 });
  st = h.st();
  ok(st.wordNo === 3 && st.log[1].ok === false && st.score[st.active] === 1, 'Rater kippt „weiter“: kein Punkt, Begriff in der Liste');
  ok(h.game.skippable() === null, 'während des Ratens nichts zu überspringen (Echtzeit)');
  const w3 = h.game.currentWordForTest!;
  await waitFor(() => h.st().sub !== 'play');
  st = h.st();
  ok(st.sub === 'done' && st.log.length === 3 && st.log[2].word === w3 && st.log[2].ok === null, 'Zeit um: letzter Begriff mit ⏱ in der Liste, zählt nicht');
  ok(h.priv(rater)?.word === null && h.priv(mate)?.word === null, 'nach der Runde kein Begriff mehr privat');
  ok(st.best?.id === rater && st.best.n === 1, 'beste Runde gemerkt');
  await waitFor(() => h.st().sub !== 'done');
  const st2 = h.st();
  ok(st2.sub === 'ready' && st2.turn === 2 && st2.active !== st.active, 'Runde 2: das andere Team ist dran');

  console.log('Offline-Rater');
  const r2 = st2.rater;
  h.offline.add(r2);
  await sleep(600);
  const st3 = h.st();
  ok(st3.sub === 'ready' && st3.rater !== r2 && st3.teams[st3.active].includes(st3.rater), 'Rater offline vor dem LOS → Teamkollege übernimmt');
  h.offline.add(st3.rater);
  await sleep(600);
  const st4 = h.st();
  ok(st4.turn === 3 && st4.active === st.active, 'ganzes Team offline → Runde fällt aus, nächstes Team');
  h.offline.clear();

  console.log('Rater-Reihenfolge & Ende');
  ok(st4.rater !== rater, 'im Team rotiert der Rater (nicht zweimal derselbe)');
  h.game.skip();
  ok(h.st().turn === 4, 'VIP überspringt Runde 3');
  const st5 = h.st();
  h.game.input(st5.rater, 'start', { turn: 4, mode: 'tilt' });
  await sleep(90);
  for (let i = 0; i < 3; i++) {
    const cur = h.st();
    h.game.input(cur.rater, 'hit', { turn: 4, w: cur.wordNo });
    await sleep(STIRN.GAP_MS + 10);
  }
  // Ab jetzt Zeit ablaufen lassen
  ok(await waitFor(() => h.st().sub === 'done'), 'Runde 4 vorbei');
  ok(h.game.skippable()?.label === 'Zum Ergebnis', 'letzte Auflösung: „Zum Ergebnis“');
  h.game.vipAction('next');
  ok(h.st().sub === 'over', 'nach der letzten Runde: Ende');
  await sleep(1600);
  const r = h.result();
  const fin = h.st();
  const win = fin.score.A > fin.score.B ? 'A' : fin.score.B > fin.score.A ? 'B' : null;
  ok(!!r && !!win && r.groups.length === 2 && r.groups[0].every((id) => teamOf(fin, id) === win), `Ergebnis: Siegerteam vorn (${fin.score.A} : ${fin.score.B})`);
  ok(!!r && r.subtitle.includes('gewinnt') && Object.keys(r.details).length === 4, `Untertitel + Details: „${r?.subtitle}“`);
  h.game.dispose();

  console.log('Unentschieden, 5 Spieler, Menschen zuerst');
  const t = harness(['a', 'b', 'c', 'd'], [], { turnMs: 150, countMs: 20, doneMs: 20 });
  t.game.vipAction('rounds:1');
  t.game.vipAction('go');
  for (let k = 0; k < 2; k++) {
    const cur = t.st();
    t.game.input(cur.rater, 'start', { turn: cur.turn, mode: 'tilt' });
    await sleep(40);
    t.game.input(cur.rater, 'hit', { turn: cur.turn, w: 1 });
    await sleep(220);
  }
  await sleep(1600);
  ok(t.st().score.A === 1 && t.st().score.B === 1 && t.result()?.groups.length === 1, 'Gleichstand → alle zusammen, „Unentschieden“');
  t.game.dispose();

  const five = harness(['m1', 'm2', 'm3', 'b1', 'b2'], ['b1', 'b2'], { turnMs: 60, countMs: 10, doneMs: 10 });
  const f0 = five.st();
  const big = f0.teams.A.length > f0.teams.B.length ? 'A' : 'B';
  ok(f0.rounds === 3 && f0.turns === 6, '3 gegen 2 → 3 Runden je Team');
  ok(['A', 'B'].every((tm) => f0.teams[tm as 'A' | 'B'].some((id) => id.startsWith('m'))), 'Menschen auf beide Teams verteilt');
  five.game.vipAction('go');
  ok(five.st().active !== big, 'das kleinere Team fängt an');
  const raters: string[] = [];
  for (let k = 0; k < 6; k++) {
    const cur = five.st();
    if (cur.sub !== 'ready') break;
    raters.push(cur.rater);
    five.game.input(cur.rater, 'start', { turn: cur.turn, mode: 'tilt' });
    await sleep(120);
  }
  const fin5 = five.st();
  const per = (tm: 'A' | 'B') => raters.filter((id) => fin5.teams[tm].includes(id));
  ok(raters.length === 6 && new Set(per(big)).size === 3 && new Set(per(big === 'A' ? 'B' : 'A')).size === 2, `jeder rät mindestens einmal (${raters.join(' ')})`);
  const humansFirst = (['A', 'B'] as const).every((tm) => {
    const firsts = [...new Set(per(tm))];
    const firstBot = firsts.findIndex((id) => id.startsWith('b'));
    return firstBot < 0 || firsts.slice(firstBot).every((id) => id.startsWith('b'));
  });
  ok(humansFirst, 'Menschen raten vor den Testspielern');
  ok(per('A').concat(per('B')).filter((id) => id.startsWith('m')).length >= 3, 'alle Menschen kommen dran');
  five.game.dispose();
}

flow().then(() => {
  console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests ok');
  process.exit(failed ? 1 : 0);
});
