/**
 * Tests ohne Browser fürs Gespräch (`rhythm`): `npm run test:rhythmus`
 * - Song + Spuren: jede Note ist ein Melodieton des Songs und liegt exakt auf dem Sechzehntel-Raster; im
 *   gerenderten Ton setzt an jeder Notenzeit wirklich ein Ton ein; Achtel, Synkopen, Läufe; Story-Aufteilung
 * - Halte-Noten: nur auf langen Tönen (Story sparsam, Wettkampf öfter), Anfang und Ende exakt auf dem Raster, der Ton
 *   klingt beim Halten noch und keine andere Melodie setzt ein, Pause vor der nächsten Note
 * - Wertung (perfekt/gut/zu früh/Fehltipp/verpasst), Loslassen (perfekt/gut/zu früh mit Teilpunkten/zu lang),
 *   Fein-Abgleich
 * - Soundcheck: Versatz aus Tipps (auch nahe der Rastergrenze), Raum-Versatz
 * - Uhrabgleich: Simulation WLAN mit Stromsparmodus, alter gegen neuen Abgleich (Fehler in ms)
 * - Modell „Nachschlag“: wie die alte Wertung einen Spieler behandelt, der nach Gehör spielt, gegen die neue
 * - kompletter Ablauf auf simulierter Uhr: Soundcheck → gespeicherter Versatz → Song → Gewinner nach Trefferquote,
 *   Story mit Herzen, neu einmessen mitten im Song, späte Tipps (WLAN), Fehltipps; Halte-Noten im Ablauf (halten,
 *   zu früh/nie losgelassen, Anschlag verpasst, spätes Loslassen übers WLAN); Bots spielen und halten
 * - Handy-Modus (kein TV, jedes Handy spielt den Ton selbst): eigener Soundcheck je Handy (`kal` mit `eigen`) → eigener
 *   Versatz (`ton`), Raum-Versatz und `data/rhythmus.json` bleiben unberührt; „verpasst“ und Plausibilität je Spieler
 *   mit seinem Versatz (Bluetooth-Kopfhörer + langsames WLAN zählt noch), ohne Messung 0, neu einmessen setzt zurück
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RH, RH_SONGS, RH_SONG_ID, type RhNote, type RhythmState, endeAt, feinAbgleich, haltenVorbei, halteListe, imTakt, kalAuswerten, kalPhase, loslassenWerten,
  markAt, raumVersatz, rhBeatMs, rhSong, rhSongMs, rhStepMs, rhStepTime, rhWertungen, rhythmusNoten, rhythmusPhrasen, spielerVersatz, tippWerten, trefferQuote,
  verpassteNoten,
} from '../shared/rhythmus';
import type { Song } from '../shared/music';
import type { GameState } from '../shared/types';
import { UHR, Uhrabgleich } from '../shared/zeitabgleich';
import { renderSong } from './musicRender';
import type { MiniCtx, MiniResult } from '../server/minigame';

let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} statt ${JSON.stringify(want)}`);

/** Kleiner deterministischer Zufall (mulberry32) */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

// ---------------------------------------------------------------- Song und Spuren
console.log('Song und Spuren');
const song = rhSong();
const stepMs = rhStepMs(song);
ok(`Song: ${song.bpm} BPM, ${song.bars} Takte, ohne Swing`, song.bpm === 100 && song.bars === 24 && song.swing === 0);
ok(`Länge 50–70 s (${(rhSongMs(song) / 1000).toFixed(1)} s)`, rhSongMs(song) >= 50_000 && rhSongMs(song) <= 70_000);
const chart = rhythmusNoten(['a', 'b', 'c'], 'a', true);
ok(`Wettkampf: alle dieselbe Spur`, rhythmusNoten(['a', 'b', 'c'], 'c', true) === chart);
ok(`mindestens 100 Noten (${chart.length})`, chart.length >= 100);
ok('sortiert, ab Takt 1', chart.every((n, i) => n.t >= 0 && (i === 0 || n.t > chart[i - 1].t)));
const leadSteps = new Set(song.lead.notes.map((n) => n.step));
ok('jede Note ist ein Melodieton des Songs (gleicher Schritt)', chart.every((n) => leadSteps.has(n.step)));
ok('jeder Melodieton hat eine Note', leadSteps.size === chart.length);
ok('Zeit = Raster des Songs (rhStepTime), genau auf Sechzehnteln', chart.every((n) => n.t === Math.round(rhStepTime(song, n.step)) && Math.abs(n.t / stepMs - Math.round(n.t / stepMs)) < 1e-9));
ok('Tasten 0–3, alle benutzt', chart.every((n) => n.lane >= 0 && n.lane < RH.LANES && Number.isInteger(n.lane)) && [0, 1, 2, 3].every((l) => chart.some((n) => n.lane === l)));
const gaps = chart.slice(1).map((n, i) => n.t - chart[i].t);
ok(`kleinster Abstand ≥ 150 ms (Sechzehntel bei 100 BPM): ${Math.min(...gaps)} ms`, Math.min(...gaps) >= 150);
const onBeat = chart.filter((n) => n.step % 4 === 0).length;
const offBeat8 = chart.filter((n) => n.step % 4 === 2).length;
const sixteenth = chart.filter((n) => n.step % 2 === 1).length;
ok(`Achtel/Synkopen auf der „und“: ${offBeat8}, Sechzehntel: ${sixteenth}, auf dem Schlag: ${onBeat}`, offBeat8 >= 20 && sixteenth >= 8 && onBeat > offBeat8);
let runs = 0;
for (let i = 0; i + 2 < chart.length; i++) if (chart[i + 1].t - chart[i].t === 150 && chart[i + 2].t - chart[i + 1].t === 150) runs++;
ok(`kurze Läufe (3+ Sechzehntel am Stück): ${runs}`, runs >= 4);
// Synkope im engeren Sinn: Ton auf der „und“, der über den nächsten Schlag klingt
const syncopes = song.lead.notes.filter((n) => n.step % 4 === 2 && n.len > 2).length;
ok(`echte Synkopen (Ton auf der „und“ über den Schlag gehalten): ${syncopes}`, syncopes >= 5);
const perSection = [0, 1, 2, 3, 4, 5].map((sec) => chart.filter((n) => Math.floor(n.step / 64) === sec).length);
ok(`wird schwerer: Noten je 4 Takte ${perSection.join(' / ')}`, perSection[0] < perSection[1] && perSection[1] < perSection[3] && perSection[3] >= perSection[2]);
const quickSame = chart.filter((n, i) => i > 0 && n.lane === chart[i - 1].lane && n.t - chart[i - 1].t <= 150).length;
ok(`kaum gleiche Taste im Sechzehntel-Abstand (${quickSame})`, quickSame <= 2);

// Hörbar: an jeder Notenzeit setzt im gerenderten Melodiekanal ein Ton ein
{
  const r = renderSong(song, 22050);
  const lead = r.channels.lead;
  const rms = (a: number, b: number) => {
    let s = 0;
    const i0 = Math.max(0, Math.floor(a * r.sr));
    const i1 = Math.min(lead.length, Math.floor(b * r.sr));
    for (let i = i0; i < i1; i++) s += lead[i] * lead[i];
    return Math.sqrt(s / Math.max(1, i1 - i0));
  };
  let good = 0;
  for (const n of chart) {
    const t = n.t / 1000;
    if (rms(t + 0.003, t + 0.03) > 1.3 * rms(t - 0.03, t - 0.003)) good++;
  }
  ok(`gerenderter Ton: Einsatz an ${good}/${chart.length} Notenzeiten`, good >= chart.length * 0.97);
  let peak = 0;
  for (const v of r.mix) peak = Math.max(peak, Math.abs(v));
  ok(`Mix übersteuert nicht (Spitze ${peak.toFixed(2)})`, peak < 1 && peak > 0.1);
}

// Story
{
  const order = ['A', 'B'];
  const a = rhythmusNoten(order, 'A', false);
  const b = rhythmusNoten(order, 'B', false);
  const phr = rhythmusPhrasen(order);
  ok(`Story: ${phr.length} Abschnitte à ${RH.PHRASE_BARS} Takte, abwechselnd`, phr.length === song.bars / RH.PHRASE_BARS && phr.every((p, i) => p.speaker === order[i % 2]));
  const kick = new Set(song.drums.kick);
  const last = (song.bars - 1) * 16;
  const okSplit = (notes: typeof a, who: string) =>
    notes.every((n) => {
      const sp = phr.find((p) => n.t >= p.from && n.t < p.to)!.speaker;
      return n.step >= last ? leadSteps.has(n.step) : sp === who ? leadSteps.has(n.step) : kick.has(n.step);
    });
  ok('Story: wer redet, spielt die Melodie, der andere nickt auf der Bassdrum', okSplit(a, 'A') && okSplit(b, 'B'));
  ok('Story: jede Note auf dem Raster', [...a, ...b].every((n) => n.t === Math.round(rhStepTime(song, n.step))));
  ok(`Story: beide haben zu tun (${a.length} / ${b.length} Noten)`, a.length >= 60 && b.length >= 60);
}

// ---------------------------------------------------------------- Halte-Noten
console.log('Halte-Noten');
/** Längster Melodieton, der an diesem Schritt beginnt (Sechzehntel) – wie die Spur ihn sieht (höchster Ton) */
const tonAt = (sg: Song, step: number) => {
  const ns = sg.lead.notes.filter((n) => n.step === step);
  return ns.length ? ns.reduce((a, b) => (b.midi > a.midi ? b : a)).len : 0;
};
function halteCheck(sg: Song, name: string, c: RhNote[], wettkampf: boolean) {
  const steps = new Set(sg.lead.notes.map((n) => n.step));
  const sorted = [...steps].sort((x, y) => x - y);
  const sm = rhStepMs(sg);
  const hs = halteListe(c);
  ok(`${name}: Halte-Noten durchnummeriert, Wertungen = Noten + Halte-Noten`, hs.every((n, k) => n.h === k) && rhWertungen(c) === c.length + hs.length);
  ok(
    `${name}: nur auf langen Melodietönen (ab 2 Schlägen${wettkampf ? ', oder 1 Schlag mit Pause danach' : ''})`,
    hs.every((n) => {
      const i = c.indexOf(n);
      const ton = tonAt(sg, n.step);
      const next = c[i + 1]?.step ?? sg.bars * 16;
      return steps.has(n.step) && (ton >= RH.HOLD_STEPS || (wettkampf && ton >= RH.HOLD_STEPS_W && next >= n.step + ton + RH.HOLD_PAUSE_STEPS));
    }),
  );
  ok(`${name}: Anfang und Ende exakt auf dem Sechzehntel-Raster`, hs.every((n) => Number.isInteger(n.endStep) && n.t === Math.round(rhStepTime(sg, n.step)) && n.t + n.len! === Math.round(rhStepTime(sg, n.endStep!))));
  ok(
    `${name}: halten 1 Schlag bis 1 Takt (${Math.min(...hs.map((n) => n.len!))}–${Math.max(...hs.map((n) => n.len!))} ms)`,
    hs.every((n) => n.len! >= RH.HOLD_MIN_STEPS * sm - 1 && n.len! <= RH.HOLD_MAX_STEPS * sm + 1),
  );
  ok(`${name}: der Ton klingt bis zum Loslassen (Ende ≤ Tonende)`, hs.every((n) => n.endStep! <= n.step + tonAt(sg, n.step)));
  ok(`${name}: beim Halten setzt kein anderer Melodieton ein`, hs.every((n) => !sorted.some((st) => st > n.step && st < n.endStep!)));
  ok(`${name}: mindestens eine Achtel Luft bis zur nächsten eigenen Note`, hs.every((n) => {
    const next = c[c.indexOf(n) + 1];
    return !next || next.step - n.endStep! >= RH.HOLD_PAUSE_STEPS;
  }));
  return hs;
}
/** Gerenderter Melodiekanal: setzt an jeder Notenzeit ein Ton ein, klingt er in der Mitte jeder Halte-Note noch? */
function hoerbar(sg: Song, c: RhNote[]) {
  const r = renderSong(sg, 22050);
  const lead = r.channels.lead;
  const rms = (a: number, b: number) => {
    let s = 0;
    const i0 = Math.max(0, Math.floor(a * r.sr));
    const i1 = Math.min(lead.length, Math.floor(b * r.sr));
    for (let i = i0; i < i1; i++) s += lead[i] * lead[i];
    return Math.sqrt(s / Math.max(1, i1 - i0));
  };
  const einsatz = c.filter((n) => rms(n.t / 1000 + 0.003, n.t / 1000 + 0.03) > 1.3 * rms(n.t / 1000 - 0.03, n.t / 1000 - 0.003)).length;
  const hs = halteListe(c);
  const klingt = hs.filter((n) => {
    const mid = (n.t + n.len! / 2) / 1000;
    return rms(mid - 0.01, mid + 0.01) > 0.02 * rms(n.t / 1000 + 0.003, n.t / 1000 + 0.03);
  }).length;
  let peak = 0;
  for (const v of r.mix) peak = Math.max(peak, Math.abs(v));
  return { einsatz, klingt, holds: hs.length, peak };
}
const holdsW = halteCheck(song, 'Wettkampf', chart, true);
const longTones = (sg: Song) => sg.lead.notes.filter((n) => n.len >= RH.HOLD_STEPS && tonAt(sg, n.step) === n.len).length;
ok(`Wettkampf: ${holdsW.length} Halte-Noten, moderat (≤ 15 % von ${chart.length} Noten), jeder Ton ab 2 Schlägen dabei (${longTones(song)})`, holdsW.length >= longTones(song) && holdsW.length >= 6 && holdsW.length <= chart.length * 0.15);
{
  const order = ['A', 'B'];
  const ha = halteCheck(song, 'Story A', rhythmusNoten(order, 'A', false), false);
  const hb = halteCheck(song, 'Story B', rhythmusNoten(order, 'B', false), false);
  ok(`Story sparsamer: A ${ha.length}, B ${hb.length} Halte-Noten (Wettkampf ${holdsW.length})`, ha.length >= 2 && hb.length >= 2 && ha.length < holdsW.length && hb.length < holdsW.length);
  const solo = halteListe(rhythmusNoten(['A'], 'A', false));
  ok(`Story allein: nur Töne ab 2 Schlägen (${solo.length})`, solo.length === longTones(song));
}
{
  const h = hoerbar(song, chart);
  ok(`gerenderter Ton: klingt in der Mitte von ${h.klingt}/${h.holds} Halte-Noten noch`, h.klingt === h.holds);
}

// ---------------------------------------------------------------- Weitere Songs (nur Wettkampf)
console.log('Weitere Songs');
ok(`Songs: ${RH_SONGS.join(', ')} – der erste ist das Gespräch der Story`, RH_SONGS.length >= 2 && RH_SONGS[0] === RH_SONG_ID && rhSong('gibts-nicht') === song);
for (const id of RH_SONGS.slice(1)) {
  const sg = rhSong(id);
  const sm = rhStepMs(sg);
  const c = rhythmusNoten(['a', 'b'], 'a', true, sg);
  const steps = new Set(sg.lead.notes.map((n) => n.step));
  const name = `„${sg.title}“`;
  ok(`${name}: ${sg.bpm} BPM, ${sg.bars} Takte, ${(rhSongMs(sg) / 1000).toFixed(1)} s, ohne Swing`, sg.id === id && sg.swing === 0 && rhSongMs(sg) >= 50_000 && rhSongMs(sg) <= 70_000);
  ok(`${name}: jeder Melodieton eine Note (${c.length}), sortiert, Zeit exakt aus dem Raster`, c.length === steps.size && c.every((n, i) => steps.has(n.step) && n.t === Math.round(rhStepTime(sg, n.step)) && (i === 0 || n.t > c[i - 1].t)));
  ok(`${name}: Tasten 0–3, alle benutzt; kleinster Abstand ≥ eine Sechzehntel`, [0, 1, 2, 3].every((l) => c.some((n) => n.lane === l)) && c.slice(1).every((n, i) => n.t - c[i].t >= Math.floor(sm)));
  const hs = halteCheck(sg, `${name} Wettkampf`, c, true);
  ok(`${name}: zum Halten gemacht – ${hs.length} Halte-Noten (mehr als im Gespräch: ${holdsW.length}), höchstens 15 %`, hs.length > holdsW.length && hs.length <= c.length * 0.15 && hs.length >= longTones(sg));
  const h = hoerbar(sg, c);
  ok(`${name}: gerenderter Ton setzt an ${h.einsatz}/${c.length} Notenzeiten ein, klingt in ${h.klingt}/${h.holds} Halte-Noten, Spitze ${h.peak.toFixed(2)}`, h.einsatz >= c.length * 0.97 && h.klingt === h.holds && h.peak < 1 && h.peak > 0.1);
}

// ---------------------------------------------------------------- Wertung
console.log('Wertung');
{
  const c = [
    { t: 1000, lane: 0, step: 0 },
    { t: 1150, lane: 0, step: 1 },
    { t: 1300, lane: 1, step: 2 },
    { t: 2000, lane: 2, step: 3 },
  ];
  const m = () => new Uint8Array(c.length);
  eq('genau auf der Note → perfekt', tippWerten(c, m(), 0, 1000)?.mark, 3);
  eq('+60 ms → perfekt', tippWerten(c, m(), 0, 1060)?.mark, 3);
  eq('−61 ms → gut', tippWerten(c, m(), 0, 939)?.mark, 2);
  eq('+130 ms → gut (früheste offene Note zuerst)', tippWerten(c, m(), 0, 1130), { i: 0, mark: 2, d: 130 });
  eq('−200 ms → zu früh (Note verbraucht)', tippWerten(c, m(), 2, 1800)?.mark, 1);
  eq('−230 ms → Fehltipp (nichts in Reichweite)', tippWerten(c, m(), 2, 1770), null);
  eq('falsche Taste → Fehltipp', tippWerten(c, m(), 3, 2000), null);
  const mm = m();
  mm[0] = 3;
  eq('zweite Note derselben Taste, wenn die erste erledigt ist', tippWerten(c, mm, 0, 1150)?.i, 1);
  eq('+131 ms nach Note 1 → nächste Note (1150) ist gemeint', tippWerten(c, m(), 0, 1131)?.i, 1);
  eq('verpasst nach Fenster + Frist', verpassteNoten(c, m(), 1000 + RH.GOOD_MS + 50, 40), [0]);
  eq('noch nicht verpasst innerhalb der Frist', verpassteNoten(c, m(), 1000 + RH.GOOD_MS + 30, 40), []);
  eq('Trefferquote 87 %', trefferQuote(50, 37, 100), 87);
  ok('im Takt (Story): perfekt 2, gut 1', Math.abs(imTakt(10, 10, 20) - 0.75) < 1e-9);
  eq('Fein-Abgleich: ohne Tipps = Start', feinAbgleich([], 30), 30);
  eq('Fein-Abgleich: Median der Abweichungen', feinAbgleich([40, 42, 38, 41, 39, 40], 0), 40);
  eq('Fein-Abgleich: höchstens ±80 ms', feinAbgleich([200, 200, 200, 200, 200, 200], 0), RH.FEIN_MAX);
  eq('Fein-Abgleich: wenige Tipps nur anteilig', feinAbgleich([60], 0), 10);

  // Loslassen: Halte-Note 1000 → 2200 ms (zwei Schläge), Achtel = 300 ms
  const hn: RhNote = { t: 1000, lane: 1, step: 0, len: 1200, endStep: 8, h: 0 };
  const los = (t: number) => loslassenWerten(song, hn, t);
  eq('Loslassen genau am Ende → perfekt, 4 Achtel gehalten', [los(2200).ende, los(2200).ticks, los(2200).teil], ['p', 4, 0]);
  eq('±90 ms → perfekt (großzügiger als der Anschlag)', [los(2290).ende, los(2110).ende], ['p', 'p']);
  eq('±180 ms → gut', [los(2380).ende, los(2020).ende, los(2020).ticks], ['g', 'g', 4]);
  const k = los(2019);
  eq('181 ms zu früh → zu früh losgelassen, Teilpunkte nach gehaltenem Anteil (0,8 × 1019/1200)', [k.ende, k.teil, k.ticks], ['k', 0.68, 3]);
  eq('nach einer Achtel losgelassen → 0,2 Teilpunkte, 1 Achtel', [los(1300).ende, los(1300).teil, los(1300).ticks], ['k', 0.2, 1]);
  eq('sofort losgelassen → keine Teilpunkte', [los(1000).teil, los(990).teil, los(990).ticks], [0, 0, 0]);
  const l = los(2381);
  eq('181 ms zu lang gehalten → zu lang, halbe Wertung, alle Achtel', [l.ende, l.teil, l.ticks], ['l', RH.TEIL_LANG, 4]);
  eq('„zu lang“ erst nach dem Fenster', [haltenVorbei(hn, 2380), haltenVorbei(hn, 2381), haltenVorbei(hn, 2500, 200)], [false, true, false]);
  eq('Trefferquote mit Teilpunkten', trefferQuote(10, 5, 20, 1.6), 83);
  ok('im Takt mit Teilpunkten (wie „gut“ anteilig)', Math.abs(imTakt(10, 10, 20, 2) - 0.8) < 1e-9);
  eq('Wertungen: Note + Halte-Note zählt doppelt', rhWertungen([hn, { t: 3000, lane: 0, step: 16 }]), 3);
  eq('endeAt liest die Zeichen', ['.xklgp'].flatMap((s) => [0, 1, 2, 3, 4, 5].map((h) => endeAt(s, h))), [null, 'x', 'k', 'l', 'g', 'p']);
}

// ---------------------------------------------------------------- Soundcheck
console.log('Soundcheck');
{
  const rnd = prng(7);
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const beat = RH.KAL_BEAT_MS;
  const taps = (k: number, sd: number, n = 10) => Array.from({ length: n }, (_, i) => kalPhase(10_000 + i * beat + k + g() * sd, 10_000, beat));
  for (const k of [0, 120, 250, 400, 520, -100]) {
    const r = kalAuswerten(taps(k, 18, 12), beat)!;
    ok(`Versatz ${k} ms (12 Tipps, ±18 ms Streuung) → ${r.wert} ms, stabil`, Math.abs(r.wert - k) <= 20 && r.stabil);
  }
  const wild = kalAuswerten(taps(200, 160), beat)!;
  ok(`unruhige Tipps (±160 ms) → nicht stabil (Streuung ${wild.streu} ms)`, !wild.stabil);
  ok('zu wenige Tipps → nicht stabil', !kalAuswerten(taps(200, 10, 5), beat)!.stabil);
  eq('Raum-Versatz = Median der Handys', raumVersatz([230, 260, 900, 240]), 250);
  eq('Raum-Versatz ohne Messung', raumVersatz([]), null);
}

// ---------------------------------------------------------------- Uhrabgleich (Simulation)
console.log('Uhrabgleich – Simulation Handy im WLAN (Stromsparmodus, Ausreißer)');
interface SimResult { mean: number; p95: number; max: number; jumps: number }
function simulate(kind: 'alt' | 'neu', seed: number): SimResult {
  const rnd = prng(seed);
  const exp = (m: number) => -Math.log(1 - rnd()) * m;
  const TRUE = -5000; // Serverzeit − Gerätezeit
  const up = () => 2 + exp(3) + (rnd() < 0.08 ? 20 + rnd() * 230 : 0);
  const down = () => 2 + exp(3) + (rnd() < 0.7 ? rnd() * 102 : 0) + (rnd() < 0.08 ? 20 + rnd() * 230 : 0);
  // Ereignisse in echter Zeit T (ms)
  const events: { at: number; fn: () => void }[] = [];
  const push = (at: number, fn: () => void) => events.push({ at, fn });
  let oldOffset = 0;
  let oldBest = Infinity;
  const neu = new Uhrabgleich();
  const local = (T: number) => T - TRUE;
  const ping = (T: number) => {
    const t0 = local(T);
    const u = up();
    const server = T + u;
    const back = T + u + down();
    push(back, () => {
      const t1 = local(back);
      if (kind === 'alt') {
        const rtt = t1 - t0;
        if (rtt <= oldBest * 1.2) {
          oldBest = Math.min(oldBest, rtt);
          oldOffset = server - (t0 + rtt / 2);
        }
      } else neu.probe(t0, server, t1);
    });
  };
  const END = 180_000;
  if (kind === 'alt') {
    for (let b = 0; b < END; b += 15_000) {
      push(b, () => (oldBest = Infinity));
      for (let i = 0; i < 6; i++) push(b + i * 120, () => ping(b + i * 120));
    }
  } else {
    for (let i = 0; i < 8; i++) push(i * 150, () => ping(i * 150));
    for (let t = 2000; t < END; t += 2000) push(t, () => ping(t));
  }
  const errs: number[] = [];
  let prev: number | null = null;
  let jumps = 0;
  for (let T = 0; T < END; T += 20) {
    if (T >= 3000) {
      push(T, () => {
        const est = kind === 'alt' ? oldOffset : neu.offset(local(T));
        errs.push(Math.abs(est - TRUE));
        if (prev !== null && Math.abs(est - prev) > 10) jumps++;
        prev = est;
      });
    }
  }
  events.sort((a, b) => a.at - b.at);
  // Antworten werden während des Laufs eingereiht → als Warteschlange abarbeiten
  while (events.length) {
    events.sort((a, b) => a.at - b.at);
    events.shift()!.fn();
  }
  return { mean: errs.reduce((s, e) => s + e, 0) / errs.length, p95: quantile(errs, 0.95), max: Math.max(...errs), jumps };
}
{
  const alt: SimResult[] = [];
  const neu: SimResult[] = [];
  for (let s = 1; s <= 5; s++) {
    alt.push(simulate('alt', s));
    neu.push(simulate('neu', s));
  }
  const avg = (rs: SimResult[], k: keyof SimResult) => rs.reduce((s, r) => s + r[k], 0) / rs.length;
  const fmt = (rs: SimResult[]) => `Ø ${avg(rs, 'mean').toFixed(1)} ms, 95 % ≤ ${avg(rs, 'p95').toFixed(1)} ms, max ${Math.max(...rs.map((r) => r.max)).toFixed(0)} ms, Sprünge > 10 ms: ${avg(rs, 'jumps').toFixed(0)} in 3 min`;
  console.log(`   vorher (6 Pings alle 15 s, letzter guter gewinnt): ${fmt(alt)}`);
  console.log(`   nachher (Fenster ${UHR.FENSTER}, schnellste 25 %, Median, Gleiten): ${fmt(neu)}`);
  ok('neuer Abgleich: 95 % der Zeit ≤ 15 ms daneben', avg(neu, 'p95') <= 15);
  ok('neuer Abgleich genauer als der alte', avg(neu, 'mean') < avg(alt, 'mean') && avg(neu, 'p95') < avg(alt, 'p95'));
  ok('neuer Abgleich springt nicht mitten im Song', avg(neu, 'jumps') <= 1);
}

// ---------------------------------------------------------------- Modell „Nachschlag“
console.log('Modell: Spieler tippt nach Gehör (auf den Ton vom TV), Touch-Verzögerung 30 ms');
{
  const touch = 30;
  // Alte Wertung: perfekt ±70, gut ±140, ohne Versatz-Ausgleich
  const alt = (d: number) => (Math.abs(d) <= 70 ? 'perfekt' : Math.abs(d) <= 140 ? 'gut' : 'daneben');
  const neu = (d: number) => (Math.abs(d) <= RH.PERFECT_MS ? 'perfekt' : Math.abs(d) <= RH.GOOD_MS ? 'gut' : 'daneben');
  const beat96 = 60000 / 96;
  for (const lag of [20, 100, 200, 300]) {
    const dAlt = lag + touch;
    // neu: Soundcheck misst lag + touch, Fein-Abgleich fängt den Rest
    const k = lag + touch;
    const dNeu = lag + touch - k;
    const need = Math.round((dAlt / (beat96 / 2)) * 100);
    console.log(`   TV-Verzögerung ${String(lag).padStart(3)} ms: vorher ${alt(dAlt).padEnd(7)} (Tipp ${dAlt} ms zu spät – für „perfekt“ hätte man ${dAlt} ms = ${need} % einer Achtel VOR dem gehörten Schlag tippen müssen) · nachher ${neu(dNeu)}`);
  }
  ok('Modell: nach dem Soundcheck trifft ein Gehör-Spieler auch bei 300 ms AirPlay-Verzögerung perfekt', neu(0) === 'perfekt');
}

// ---------------------------------------------------------------- Ablauf auf simulierter Uhr
console.log('Ablauf (simulierte Uhr)');

/** Simulierte Zeit: Date.now, setTimeout, setInterval laufen über `advance()` */
const clock = (() => {
  let now = 1_700_000_000_000;
  let id = 1;
  const timers = new Map<number, { at: number; fn: () => void; every?: number }>();
  const realNow = Date.now;
  Date.now = () => now;
  const g = globalThis as unknown as Record<string, unknown>;
  g.setTimeout = ((fn: () => void, ms = 0) => {
    const h = id++;
    timers.set(h, { at: now + Math.max(0, ms), fn });
    return h;
  }) as unknown;
  g.clearTimeout = ((h: number) => timers.delete(h)) as unknown;
  g.setInterval = ((fn: () => void, ms = 0) => {
    const h = id++;
    timers.set(h, { at: now + ms, fn, every: Math.max(1, ms) });
    return h;
  }) as unknown;
  g.clearInterval = ((h: number) => timers.delete(h)) as unknown;
  return {
    get now() {
      return now;
    },
    realNow,
    advanceTo(t: number) {
      for (;;) {
        let next: [number, { at: number; fn: () => void; every?: number }] | null = null;
        for (const e of timers) if (e[1].at <= t && (!next || e[1].at < next[1].at)) next = e;
        if (!next) break;
        const [h, tm] = next;
        now = tm.at;
        if (tm.every) tm.at += tm.every;
        else timers.delete(h);
        tm.fn();
      }
      now = t;
    },
    advance(ms: number) {
      this.advanceTo(now + ms);
    },
  };
})();

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rhythmus-'));
process.env.RHYTHMUS_FILE = path.join(tmp, 'rhythmus.json');
const { RhythmGame } = await import('../server/rhythm');
const { ladeVersatz, versatzNeuLaden } = await import('../server/rhythmusVersatz');

function makeCtx(mode: 'arcade' | 'date', bots: string[] = []) {
  const out: { result: MiniResult | null; changes: number } = { result: null, changes: 0 };
  const ctx: MiniCtx = {
    onChange: () => void out.changes++,
    finish: (r) => (out.result = r),
    isConnected: () => true,
    nameOf: (id) => id,
    isBot: (id) => bots.includes(id),
    mode,
  };
  return { ctx, out };
}
const stateOf = (g: InstanceType<typeof RhythmGame>) => (g.snapshot() as { state: RhythmState }).state;

{
  versatzNeuLaden();
  ok('noch kein gespeicherter Versatz', ladeVersatz() === null);
  const ids = ['Ana', 'Ben', 'Cem'];
  const { ctx, out } = makeCtx('arcade');
  const game = new RhythmGame(ids, ctx);
  let s = stateOf(game);
  ok('Wettkampf außerhalb der Story', s.wettkampf && s.sub === 'ready' && s.versatzQuelle === 'keiner');
  // Soundcheck: Ana und Ben hören den TV 260 ms (AirPlay) + Touch, Cem tippt nicht
  const rnd = prng(3);
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  for (let k = 2; k < 14; k++) {
    clock.advanceTo(s.kalAt + k * s.kalBeat + 250);
    game.input('Ana', 'kal', { at: s.kalAt + k * s.kalBeat + 265 + g() * 15 });
    game.input('Ben', 'kal', { at: s.kalAt + k * s.kalBeat + 285 + g() * 20 });
  }
  s = stateOf(game);
  ok(`Soundcheck: Raum-Versatz ${s.versatz} ms gemessen (Ana ${s.players.Ana.kal.wert}, Ben ${s.players.Ben.kal.wert})`, s.versatzQuelle === 'gemessen' && Math.abs(s.versatz - 275) <= 15);
  game.input('Bot', 'kal', { at: Date.now() });
  for (const id of ids) game.input(id, 'ready', {});
  s = stateOf(game);
  ok('alle bereit → Song startet', s.sub === 'play' && s.startAt > Date.now());
  const saved = ladeVersatz();
  ok(`Versatz raumweit gespeichert (${saved?.versatz} ms aus ${saved?.handys} Handys)`, saved?.versatz === s.versatz && saved?.handys === 2 && fs.existsSync(process.env.RHYTHMUS_FILE!));

  // Song: Ana präzise (±20 ms), Ben schlampig (±70 ms, manchmal falsche Taste oder zu früh losgelassen), Cem spielt
  // nur die erste Hälfte, seine Tipps und sein Loslassen kommen 300 ms später an (WLAN)
  const V = s.versatz;
  const notes = rhythmusNoten(s.order, 'Ana', true, rhSong(s.song));
  const plan: { at: number; id: string; l: number; t: number; los?: number }[] = [];
  notes.forEach((n, i) => {
    const err = (sd: number) => Math.max(-250, Math.min(250, g() * sd));
    const end = n.t + (n.len ?? 0);
    const a = err(20);
    plan.push({ at: s.startAt + V + n.t + a, id: 'Ana', l: n.lane, t: n.t + a });
    if (n.len) {
      const ae = err(25);
      plan.push({ at: s.startAt + V + end + ae, id: 'Ana', l: n.lane, t: end + ae, los: i });
    }
    const b = err(70);
    plan.push({ at: s.startAt + V + n.t + b, id: 'Ben', l: rnd() < 0.08 ? (n.lane + 1) % 4 : n.lane, t: n.t + b });
    if (n.len) {
      const be = n.h! % 3 === 1 ? -n.len * 0.4 : err(80);
      plan.push({ at: s.startAt + V + end + be, id: 'Ben', l: n.lane, t: end + be, los: i });
    }
    if (n.t < s.duration / 2) {
      plan.push({ at: s.startAt + V + n.t + 300 /* WLAN: kommt 300 ms später an */, id: 'Cem', l: n.lane, t: n.t + err(25) });
      if (n.len) {
        const ce = err(25);
        plan.push({ at: s.startAt + V + end + ce + 300, id: 'Cem', l: n.lane, t: end + ce, los: i });
      }
    }
    if (i % 20 === 5) plan.push({ at: s.startAt + V + n.t + 40, id: 'Ana', l: (n.lane + 2) % 4, t: n.t + 40 }); // Fehltipp
  });
  plan.sort((x, y) => x.at - y.at);
  for (const p of plan) {
    clock.advanceTo(p.at);
    if (p.los !== undefined) game.input(p.id, 'los', { i: p.los, t: p.t });
    else game.input(p.id, 'tipp', { l: p.l, t: p.t });
  }
  // Tipp aus der „Zukunft“ wird verworfen
  const before = JSON.stringify(stateOf(game).players.Ana);
  game.input('Ana', 'tipp', { l: 0, t: Date.now() - s.startAt - V + 5000 });
  eq('Zeitstempel aus der Zukunft wird verworfen', JSON.stringify(stateOf(game).players.Ana), before);
  clock.advanceTo(s.startAt + s.duration + RH.END_MS + RH.NET_GRACE_MS + 100);
  s = stateOf(game);
  ok('Song vorbei', s.sub === 'over');
  const total = rhWertungen(notes);
  const q = (id: string) => trefferQuote(s.players[id].perfect, s.players[id].good, total, s.players[id].teil);
  console.log(`   Ana ${q('Ana')} % (${s.players.Ana.perfect} perfekt, ${s.players.Ana.fehl} Fehltipps, Halten ${s.players.Ana.ends}) · Ben ${q('Ben')} % (Halten ${s.players.Ben.ends}, Teilpunkte ${s.players.Ben.teil}) · Cem ${q('Cem')} % (Halten ${s.players.Cem.ends})`);
  ok(
    `jede Note und jedes Loslassen bewertet (${total} Wertungen)`,
    ids.every((id) => !s.players[id].marks.includes('.') && !s.players[id].ends.includes('.') && s.players[id].perfect + s.players[id].good + s.players[id].miss === total),
  );
  ok('präzise Ana ≥ 95 %, meist perfekt, alles gehalten', q('Ana') >= 95 && s.players.Ana.perfect > total * 0.9 && /^[pg]+$/.test(s.players.Ana.ends) && s.players.Ana.halt === -1);
  ok(`Ben lässt manchmal zu früh los → Teilpunkte (${s.players.Ben.teil})`, s.players.Ben.ends.includes('k') && s.players.Ben.teil > 0);
  ok(`Fehltipps gezählt, kosten keine Note (${s.players.Ana.fehl})`, s.players.Ana.fehl >= 5);
  ok('späte Tipps (300 ms WLAN) zählen noch', q('Cem') >= 40 && q('Cem') <= 60);
  ok('spätes Loslassen (300 ms WLAN) zählt noch: erste Hälfte gehalten, zweite verpasst', /^[pg]+x+$/.test(s.players.Cem.ends));
  clock.advance(3000);
  const r = out.result;
  ok('Ergebnis gemeldet', !!r);
  if (r) {
    eq('Platzierung nach Trefferquote', r.groups, [['Ana'], ['Ben'], ['Cem']]);
    eq('Details „% Treffer“', r.details.Ana, `${q('Ana')} % Treffer`);
    ok(`Untertitel nennt Siegerin: „${r.subtitle}“`, r.subtitle.startsWith('Ana trifft'));
    ok('keine Herzen außerhalb der Story', r.hearts === undefined);
  }
  game.dispose();
}

{
  // Zweites Spiel: gespeicherter Versatz gilt sofort; neu einmessen mitten im Song
  const { ctx } = makeCtx('arcade');
  const game = new RhythmGame(['Ana'], ctx);
  let s = stateOf(game);
  ok(`gespeicherter Versatz gilt (${s.versatz} ms, gespeichert)`, s.versatzQuelle === 'gespeichert' && s.versatz === ladeVersatz()!.versatz);
  game.input('Ana', 'ready', {});
  s = stateOf(game);
  ok('allein → Song', s.sub === 'play');
  clock.advanceTo(s.startAt + 3000);
  game.input('Ana', 'tipp', { l: 0, t: 2990 });
  game.hostInput!('kalibrieren', null);
  s = stateOf(game);
  ok('Laptop „neu einmessen“ mitten im Song → zurück zum Soundcheck, alles zurückgesetzt', s.sub === 'ready' && s.pflicht && !s.players.Ana.ready && s.players.Ana.fehl + s.players.Ana.perfect + s.players.Ana.good === 0);
  game.vipAction!('next');
  ok('VIP/Laptop „weiter“ startet den Song', stateOf(game).sub === 'play');
  game.dispose();
}

{
  // Story: zu zweit, gemeinsam, Herzen
  const { ctx, out } = makeCtx('date', ['Bot']);
  const game = new RhythmGame(['Mara', 'Bot'], ctx);
  let s = stateOf(game);
  ok('Story: gemeinsam, mit Abschnitten und Themen', !s.wettkampf && s.phrases.length === 12 && s.phrases.every((p) => p.topic));
  game.input('Bot', 'kal', { at: Date.now() });
  ok('Bots messen nichts', stateOf(game).players.Bot.kal.n === 0);
  game.input('Mara', 'ready', {});
  game.input('Bot', 'ready', {});
  s = stateOf(game);
  const V = s.versatz;
  const plan = ['Mara', 'Bot']
    .flatMap((id) =>
      rhythmusNoten(s.order, id, false, rhSong(s.song)).flatMap((n, i) => [
        { id, n, i, los: false, at: s.startAt + V + n.t + 10 },
        ...(n.len ? [{ id, n, i, los: true, at: s.startAt + V + n.t + n.len + 20 }] : []),
      ]),
    )
    .sort((x, y) => x.at - y.at);
  for (const p of plan) {
    clock.advanceTo(p.at);
    if (p.los) game.input(p.id, 'los', { i: p.i, t: p.n.t + p.n.len! + 20 });
    else game.input(p.id, 'tipp', { l: p.n.lane, t: p.n.t + 10 });
  }
  clock.advanceTo(s.startAt + s.duration + 6000);
  s = stateOf(game);
  ok(`Sympathie ${s.sympathy} % bei sauberem Spiel`, s.sympathy >= 95);
  ok(`Story: Halte-Noten beider gehalten (${s.players.Mara.ends} / ${s.players.Bot.ends})`, /^p+$/.test(s.players.Mara.ends + s.players.Bot.ends));
  const r = out.result;
  ok('Story: eine Gruppe (gemeinsam) + Herzen', !!r && r.groups.length === 1 && r.groups[0].length === 2 && r.hearts === 10);
  ok('Story: Details „% im Takt“', !!r && r.details.Mara.endsWith('% im Takt'));
  game.dispose();
}

{
  // Halte-Noten im Ablauf: Ana hält genau, Dora lässt nie los, Eli lässt nach der Hälfte los, Gabi verpasst jeden Anschlag
  console.log('Halte-Noten im Ablauf');
  const ids = ['Ana', 'Dora', 'Eli', 'Gabi'];
  const { ctx, out } = makeCtx('arcade');
  const game = new RhythmGame(ids, ctx);
  for (const id of ids) game.input(id, 'ready', {});
  let s = stateOf(game);
  const V = s.versatz;
  const notes = rhythmusNoten(s.order, 'Ana', true, rhSong(s.song));
  const hs = halteListe(notes);
  const plan: { at: number; id: string; i: number; t: number; los: boolean }[] = [];
  notes.forEach((n, i) => {
    for (const id of ids) if (!(id === 'Gabi' && n.len)) plan.push({ at: s.startAt + V + n.t, id, i, t: n.t, los: false });
    if (n.len) {
      plan.push({ at: s.startAt + V + n.t + n.len, id: 'Ana', i, t: n.t + n.len, los: true });
      plan.push({ at: s.startAt + V + n.t + n.len / 2, id: 'Eli', i, t: n.t + n.len / 2, los: true });
    }
  });
  plan.sort((x, y) => x.at - y.at || Number(x.los) - Number(y.los));
  let haltSichtbar = 0;
  let haltWeg = 0;
  for (const p of plan) {
    clock.advanceTo(p.at);
    if (p.los) {
      game.input(p.id, 'los', { i: p.i, t: p.t });
      if (p.id === 'Ana' && stateOf(game).players.Ana.halt === -1) haltWeg++;
    } else {
      game.input(p.id, 'tipp', { l: notes[p.i].lane, t: p.t });
      if (p.id === 'Ana' && notes[p.i].len && stateOf(game).players.Ana.halt === p.i) haltSichtbar++;
    }
  }
  ok(`während des Haltens sieht der TV, wer welche Note hält (${haltSichtbar}/${hs.length}), danach nicht mehr`, haltSichtbar === hs.length && haltWeg === hs.length);
  clock.advanceTo(s.startAt + s.duration + RH.END_MS + RH.NET_GRACE_MS + 100);
  s = stateOf(game);
  const P = s.players;
  const voll = hs.reduce((sum, n) => sum + loslassenWerten(rhSong(s.song), n, n.t + n.len!).ticks, 0);
  eq('Ana: alles perfekt gehalten', P.Ana.ends, 'p'.repeat(hs.length));
  eq(`Ana: Serie = Noten + Loslassen + gehaltene Achtel (${notes.length} + ${hs.length} + ${voll})`, P.Ana.best, notes.length + hs.length + voll);
  ok(`Dora: nie losgelassen → zu lang, halbe Wertung (${P.Dora.ends}, Teilpunkte ${P.Dora.teil})`, P.Dora.ends === 'l'.repeat(hs.length) && Math.abs(P.Dora.teil - hs.length * RH.TEIL_LANG) < 1e-9 && P.Dora.halt === -1);
  ok(`Eli: nach der Hälfte losgelassen → zu früh, Teilpunkte 0,4 je Note (${P.Eli.ends}, ${P.Eli.teil})`, P.Eli.ends === 'k'.repeat(hs.length) && Math.abs(P.Eli.teil - hs.length * 0.4) < 1e-6);
  ok(`Gabi: Anschlag verpasst → Halten auch weg (${P.Gabi.ends})`, P.Gabi.ends === 'x'.repeat(hs.length) && P.Gabi.teil === 0);
  clock.advance(3000);
  eq('Platzierung: genau gehalten > zu lang > zu früh > verpasst', out.result?.groups, [['Ana'], ['Dora'], ['Eli'], ['Gabi']]);
  game.dispose();
}

{
  // Handy-Modus: kein TV – jedes Handy spielt Klick und Song selbst. Ida trägt Bluetooth-Kopfhörer (≈ 500 ms) und hat
  // langsames WLAN (Tipps kommen 400 ms später an), Jo spielt über den Lautsprecher und misst nicht (Versatz 0), Kim hört
  // den TV (kein `ton`, Raum-Versatz) und tippt nie
  console.log('Handy-Modus: Ton am Handy');
  const vorher = ladeVersatz();
  const ids = ['Ida', 'Jo', 'Kim'];
  const { ctx, out } = makeCtx('arcade');
  const game = new RhythmGame(ids, ctx);
  let s = stateOf(game);
  const V0 = s.versatz;
  ok(`TV-Versatz gespeichert (${V0} ms)`, s.versatzQuelle === 'gespeichert' && V0 > 100);
  game.input('Ida', 'ton', {});
  game.input('Jo', 'ton', {});
  s = stateOf(game);
  ok('„ton“: Handy spielt selbst → eigener Versatz 0, ohne „ton“ keiner', s.players.Ida.ton === 0 && s.players.Jo.ton === 0 && s.players.Kim.ton === undefined);
  eq('spielerVersatz: eigener, sonst der des TVs', [spielerVersatz(s, 'Jo'), spielerVersatz(s, 'Kim')], [0, V0]);
  const rnd = prng(11);
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  for (let k = 2; k < 14; k++) {
    clock.advanceTo(s.kalAt + k * s.kalBeat + 520);
    game.input('Ida', 'kal', { at: s.kalAt + k * s.kalBeat + 500 + g() * 12, eigen: 1 });
  }
  s = stateOf(game);
  ok(`eigener Soundcheck zum Klick aus dem Handy: Idas Versatz ${s.players.Ida.ton} ms`, s.players.Ida.kal.stabil && Math.abs(s.players.Ida.ton! - 500) <= 15);
  ok('Raum-Versatz bleibt der des TVs', s.versatz === V0 && s.versatzQuelle === 'gespeichert');
  const idaTon = s.players.Ida.ton!;
  game.input('Ida', 'ton', {});
  ok('„ton“ überschreibt eine Messung nicht', stateOf(game).players.Ida.ton === idaTon);
  // Ein einzelner Ausreißer danach macht die Messung unruhig – der letzte stabile Wert bleibt
  game.input('Ida', 'kal', { at: Date.now() + 300 });
  ok('Ausreißer: letzter stabiler Versatz bleibt', stateOf(game).players.Ida.ton === idaTon);
  for (const id of ids) game.input(id, 'ready', {});
  s = stateOf(game);
  ok('Song startet', s.sub === 'play');
  const nachher = ladeVersatz();
  ok('nichts nach data/rhythmus.json geschrieben', nachher?.versatz === vorher?.versatz && nachher?.at === vorher?.at);

  const notes = rhythmusNoten(s.order, 'Ida', true, rhSong(s.song));
  const n0 = notes[0];
  // Gegenprobe: zur Serverzeit Start + Note + 1000 ms ist Kims erste Note (TV-Versatz) verpasst, Idas noch offen
  clock.advanceTo(s.startAt + n0.t + 1000);
  s = stateOf(game);
  ok(`„verpasst“ je Spieler mit seinem Versatz (Kim ${s.players.Kim.marks[0]}, Ida ${s.players.Ida.marks[0]})`, s.players.Kim.marks[0] === 'x' && s.players.Ida.marks[0] === '.');
  const plan: { at: number; id: string; i: number; t: number; los: boolean }[] = [];
  notes.forEach((n, i) => {
    const err = () => Math.max(-40, Math.min(40, g() * 15));
    for (const [id, v, netz] of [['Ida', idaTon, 400], ['Jo', 0, 30]] as const) {
      const a = err();
      plan.push({ at: s.startAt + v + n.t + a + netz, id, i, t: n.t + a, los: false });
      if (n.len) {
        const e = err();
        plan.push({ at: s.startAt + v + n.t + n.len + e + netz, id, i, t: n.t + n.len + e, los: true });
      }
    }
  });
  plan.sort((x, y) => x.at - y.at || Number(x.los) - Number(y.los));
  for (const p of plan) {
    clock.advanceTo(Math.max(clock.now, p.at));
    if (p.los) game.input(p.id, 'los', { i: p.i, t: p.t });
    else game.input(p.id, 'tipp', { l: notes[p.i].lane, t: p.t });
  }
  // Tipp aus der Zukunft (für Jos eigene Songzeit) wird weiter verworfen
  const jo = JSON.stringify(stateOf(game).players.Jo);
  game.input('Jo', 'tipp', { l: 0, t: Date.now() - s.startAt + RH.FEIN_MAX + 400 });
  eq('Zeitstempel aus der Zukunft (eigener Versatz) verworfen', JSON.stringify(stateOf(game).players.Jo), jo);
  clock.advanceTo(s.startAt + s.duration + RH.END_MS + RH.NET_GRACE_MS + 600);
  s = stateOf(game);
  const total = rhWertungen(notes);
  const q = (id: string) => trefferQuote(s.players[id].perfect, s.players[id].good, total, s.players[id].teil);
  console.log(`   Ida ${q('Ida')} % (Halten ${s.players.Ida.ends}) · Jo ${q('Jo')} % · Kim ${q('Kim')} %`);
  ok('Ida: Bluetooth + langsames WLAN – jede Note und jedes Halten zählt', q('Ida') >= 98 && !s.players.Ida.marks.includes('x') && /^[pg]+$/.test(s.players.Ida.ends));
  ok('Jo: Lautsprecher, ohne Messung – alles getroffen', q('Jo') >= 98 && /^[pg]+$/.test(s.players.Jo.ends));
  ok('Kim: nie getippt → alles verpasst', q('Kim') === 0 && !s.players.Kim.marks.includes('.'));
  clock.advance(3000);
  eq('Platzierung', out.result?.groups.at(-1), ['Kim']);
  game.dispose();
  ok('auch beim Aufräumen nichts gespeichert', ladeVersatz()?.at === vorher?.at);

  // Neu einmessen (VIP) setzt den eigenen Versatz zurück – das Handy meldet sich danach neu
  const g2 = new RhythmGame(['Ida'], makeCtx('arcade').ctx);
  g2.input('Ida', 'ton', {});
  g2.vipAction!('kalibrieren');
  ok('neu einmessen: eigener Versatz zurückgesetzt', stateOf(g2).players.Ida.ton === undefined && stateOf(g2).pflicht);
  g2.input('Ida', 'ton', {});
  ok('… und wieder gemeldet', stateOf(g2).players.Ida.ton === 0);
  g2.dispose();
}

{
  // Bots (server/rhythmusbot.ts) spielen den ganzen Song auf der simulierten Uhr – und halten die Halte-Noten
  console.log('Bots');
  const { rhythmusBot } = await import('../server/rhythmusbot');
  const noise: Record<string, number> = { Profi: 0, Normal: 0.1, Leicht: 0.22 };
  const ids = Object.keys(noise);
  const { ctx, out } = makeCtx('arcade', ids);
  const game = new RhythmGame(ids, ctx);
  const los: Record<string, number> = { Profi: 0, Normal: 0, Leicht: 0 };
  const hosts = ids.map((id) => {
    const busy = new Set<string>();
    return {
      id,
      state: { mini: game.snapshot() } as unknown as GameState,
      send(action: string, payload?: unknown) {
        if (action === 'los') los[id]++;
        game.input(id, action, payload);
      },
      once(key: string, fn: () => Promise<void> | void) {
        if (busy.has(key)) return;
        busy.add(key);
        void Promise.resolve(fn()).finally(() => busy.delete(key));
      },
    };
  });
  const flush = async () => {
    for (let k = 0; k < 8; k++) await Promise.resolve();
  };
  const t0 = clock.now;
  while (!out.result && clock.now - t0 < 120_000) {
    for (const h of hosts) {
      h.state = { mini: game.snapshot() } as unknown as GameState;
      rhythmusBot(h, stateOf(game), noise[h.id]);
    }
    clock.advance(5);
    await flush();
  }
  const s = stateOf(game);
  const notes = rhythmusNoten(s.order, 'Profi', true, rhSong(s.song));
  const hs = halteListe(notes);
  const total = rhWertungen(notes);
  const q = (id: string) => trefferQuote(s.players[id].perfect, s.players[id].good, total, s.players[id].teil);
  const gehalten = (id: string) => [...s.players[id].ends].filter((c) => c === 'p' || c === 'g').length;
  console.log(`   ${ids.map((id) => `${id} ${q(id)} % (Halten ${s.players[id].ends}, ${los[id]}× losgelassen)`).join(' · ')}`);
  ok('Bots spielen bis zum Ergebnis', !!out.result && s.sub === 'over');
  ok('alle Wertungen der Bots vergeben', ids.every((id) => !s.players[id].marks.includes('.') && !s.players[id].ends.includes('.')));
  ok(`Profi-Bot ≥ 93 % und hält fast alles (${gehalten('Profi')}/${hs.length})`, q('Profi') >= 93 && gehalten('Profi') >= hs.length - 1);
  ok(`normaler Bot hält die meisten Halte-Noten (${gehalten('Normal')}/${hs.length})`, gehalten('Normal') >= hs.length * 0.5 && los.Normal > 0);
  ok(`Bot-Stärken in der richtigen Reihenfolge (Profi ${q('Profi')}, Normal ${q('Normal')} > Leicht ${q('Leicht')})`, q('Profi') > q('Leicht') && q('Normal') > q('Leicht'));
  game.dispose();
}

{
  // Songs: Story immer das Gespräch, Wettkampf reihum („Nochmal“ = nächster Song), RHYTHMUS_SONG erzwingt einen
  console.log('Songwahl');
  const songOf = (mode: 'arcade' | 'date', ids = ['A', 'B']) => {
    const g = new RhythmGame(ids, makeCtx(mode).ctx);
    const s = stateOf(g);
    g.dispose();
    return s;
  };
  const folge = [songOf('arcade'), songOf('arcade'), songOf('arcade')].map((s) => s.song);
  ok(`Wettkampf: Songs reihum ohne Wiederholung (${folge.join(' → ')})`, folge.every((id, i) => i === 0 || id === RH_SONGS[(RH_SONGS.indexOf(folge[i - 1]) + 1) % RH_SONGS.length]) && folge[0] !== folge[1]);
  const story = songOf('date');
  ok('Story: immer „Das erste Gespräch“, Titel im Zustand', story.song === RH_SONG_ID && story.songTitle === 'Das erste Gespräch' && story.bpm === rhSong().bpm);
  const st2 = songOf('arcade');
  ok(`Titel, Tempo und Länge kommen aus dem gewählten Song (${st2.songTitle}, ${st2.bpm} BPM)`, st2.songTitle === rhSong(st2.song).title && st2.bpm === rhSong(st2.song).bpm && st2.duration === Math.round(rhSongMs(rhSong(st2.song))));
  process.env.RHYTHMUS_SONG = RH_SONGS[1];
  ok(`RHYTHMUS_SONG=${RH_SONGS[1]} erzwingt den Song`, songOf('arcade').song === RH_SONGS[1] && songOf('arcade').song === RH_SONGS[1]);
  delete process.env.RHYTHMUS_SONG;
}

eq('markAt liest die Zeichen', [markAt('.xgp', 0), markAt('.xgp', 1), markAt('.xgp', 2), markAt('.xgp', 3)], [0, 1, 2, 3]);
ok(`Beat 600 ms bei 100 BPM`, rhBeatMs(song) === 600);

fs.rmSync(tmp, { recursive: true, force: true });
Date.now = clock.realNow;
console.log(fails ? `\n${fails} Fehler` : '\nAlles grün');
process.exit(fails ? 1 : 0);
