/**
 * Tests ohne Browser für die Spielbretter (Party 3.0, Stufe 2–4): `npm run test:brett`
 * - Bretter als Themenwelten (`shared/boards.ts`): jedes Brett gültig (alle Felder erreichbar, keine Sackgasse ohne
 *   Rückweg, Gabelung trifft sich wieder, Teleport-Paar, Spezialfelder, Bar-Plätze, nichts unter Kopfzeile/Tafel),
 *   ähnlich lang wie das Gartenfest; Gartenfest unverändert (Felder, Wege, Ereignis-Wirkung; Texte seit Text-Diät 2 als
 *   Symbol + Zahl); Kopfzeile kurz (≤ 30 Zeichen, nichts angehängt, Begrüßung mit Ziel); eigene Ereignisse
 *   (Nebelhorn, Möwe, Steinschlag, Nebel), Fähre/Seilbahn, Gabelungen, Zufall ohne Wiederholung, alte Speicherstände,
 *   Brett-Wahl im echten Raum (VIP, Laptop, nicht über den Tunnel, `PARTY_BOARD`)
 * - Brett: Blitz-, Showdown- und Gartenbahn-Felder, Wege-Helfer (`fieldSteps`, `prevField`), Bar nur auf blauen Feldern
 * - Kiosk: 8 Items, wechselndes Sortiment (nur Bezahlbares, nach Preis), Wirkung jedes Items (Glückswürfel 1–3,
 *   Doppelwürfel, Windstoß inkl. Schild, Tauschring mit Ziel, Doppelcocktail an Bar/Papagei/Showdown, Taxi)
 * - Gartenbahn (Teleport gegen Münzen), Überhol-Bonus (+1 je Überholtem, höchstens 3, nicht im Taxi)
 * - Blitz-Spiel für alle: kein Zeitlimit vor dem Start, Offline blockiert nicht, VIP startet; Tipp-Sturm/Stoppuhr/
 *   Schnellziehen mit Wertung, Deckel, Fehlstart, verdeckter Restzeit; höchstens einer pro Runde
 * - Showdown 1 gegen 1: Gegner per Handy (kein Zeitlimit, VIP wählt den Führenden), wartet auf beide, Cocktail bzw.
 *   Münzen, Unentschieden, Gegner entfernt
 * - Zwischenstand-Zeremonie nach jeder Runde, Rangliste von hinten (ab Platz 5 zusammen, dann 4 … 1), VIP überspringt
 * - Moderator-Sprüche, Bot-Entscheidungen, komplette Partien mit 2–12 Spielern auf jedem Brett (virtuelle Uhr)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { BlitzKind, BoardState, GameLive, ItemKind } from '../shared/types';
import { Room } from '../server/room';
import {
  BAHN_PRICE, BLITZ_FELD, BLITZ_COINS, BLITZ_SPIELE, BLITZ_SPIEL_KINDS, BLITZ_SPENT_COINS, BOARD_TIMING, ITEM_INFO, ITEM_KINDS, ITEM_MIN_PRICE, KIOSK_OFFER,
  OVERTAKE, SHOWDOWN_COINS, blitzValue,
} from '../shared/games';
import { BOARDS, BOARD_IDS, type BoardId, PARTY_GOAL, boardProblems, forkInfo, resolveBoardPick } from '../shared/boards';
import * as W from '../shared/boards';
import { MOD_BOARD, MOD_LINES, type ModKey, modLine } from '../shared/moderator';
import { Board, type BoardCtx, type PartySave, parseSave } from '../server/board';
import { BOARD_EVENTS } from '../server/brettEvents';
import { defaultSettings, parsePartySettings } from '../server/partyplan';
import { blitzPlaces } from '../server/brettblitz';
import { botBahn, botBlitzPlan, botShopPick, botShowdownPick, botUseItem } from '../server/brettbot';

// Die Mechanik-Tests unten laufen auf dem Gartenfest (Feldnummern wie seit Stufe 3/4)
const G = BOARDS.garten;
const BOARD_FIELDS = G.fields;
const FIELD_TYPES = G.types;
const BAR_FIELDS = G.barFields;
const BAHN_FIELDS = G.teleport.fields;
const BOARD_SIZE = G.loop.length;
const FORK_FIELD = G.fork.at;
const fieldSteps = (a: number, b: number) => W.fieldSteps(G, a, b);
const prevField = (i: number) => W.prevField(G, i);
const bahnPartner = (i: number) => W.bahnPartner(G, i);

let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} statt ${JSON.stringify(want)}`);
/** Sichtbare Zeichen (Emoji mit Variationszeichen = 1) */
const seg = new Intl.Segmenter('de', { granularity: 'grapheme' });
const chars = (t: string) => [...seg.segment(t)].length;

// ---------------------------------------------------------------- Virtuelle Uhr (setTimeout/setInterval/Date.now)

// Echte Zeitgeber für den Test im echten Raum ganz am Ende
const REAL = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, clearTimeout: globalThis.clearTimeout, clearInterval: globalThis.clearInterval, now: Date.now };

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
const MIN = 60_000;
const T = BOARD_TIMING;

// ---------------------------------------------------------------- Brett-Harness

interface Rig {
  board: Board;
  s: BoardState;
  ids: string[];
  connected: Set<string>;
  gone: Set<string>;
  starts: string[];
  done: () => boolean;
}

/** Brett mit festen Spielern p0 … p(n−1) in dieser Reihenfolge, ohne Speichern; nichts passiert von selbst */
function rig(n = 4, rounds = 3, boardId: BoardId = 'garten'): Rig {
  jobs = [];
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const connected = new Set(ids);
  const gone = new Set<string>();
  const starts: string[] = [];
  let finished = false;
  const ctx: BoardCtx = {
    onChange: () => undefined,
    startMini: (kind) => void starts.push(kind),
    isConnected: (id) => connected.has(id) && !gone.has(id),
    nameOf: (id) => id,
    connectedCount: () => ids.filter((id) => connected.has(id) && !gone.has(id)).length,
    isGone: (id) => gone.has(id),
    present: () => ids.filter((id) => !gone.has(id)),
    onFinish: () => {
      finished = true;
    },
    persist: false,
  };
  const board = new Board(ids, defaultSettings(rounds, false, boardId), ctx);
  board.state.order = [...ids];
  return { board, s: board.state, ids, connected, gone, starts, done: () => finished };
}

/** Aufstellung setzen und die Züge mit festen Augenzahlen starten (VIP „Für alle würfeln“ füllt den Rest) */
function go(r: Rig, rolls: Record<string, number>, setup: Partial<Pick<BoardState, 'pos' | 'coins' | 'items' | 'cocktails'>> & { bar?: number } = {}) {
  const s = r.s;
  if (setup.pos) Object.assign(s.pos, setup.pos);
  if (setup.coins) Object.assign(s.coins, setup.coins);
  if (setup.items) Object.assign(s.items, setup.items);
  if (setup.cocktails) Object.assign(s.cocktails, setup.cocktails);
  if (setup.bar !== undefined) s.barField = setup.bar;
  for (const [id, v] of Object.entries(rolls)) s.rolls[id] = v;
  r.board.skip();
}
/** Bis der Zug von `id` fertig ist (der Nächste ist dran bzw. die Brett-Phase vorbei) – oder etwas wartet auf Eingabe */
function untilDone(r: Rig, id: string, max = 30_000) {
  advance(max, () => r.s.order[r.s.turnIdx] !== id || r.s.sub !== 'moving' || !!r.s.ask || (!!r.s.blitz && r.s.blitz.sub !== 'done'));
}

// ---------------------------------------------------------------- Brett und Helfer
{
  console.log('\nBrett „Gartenfest“: Felder und Wege');
  const count = (t: string) => FIELD_TYPES.filter((x) => x === t).length;
  eq('2 Blitz-, 2 Showdown-, 2 Gartenbahn-Felder, 2 Duelle, 1 Kiosk', [count('blitz'), count('showdown'), count('bahn'), count('duel'), count('shop')], [2, 2, 2, 2, 1]);
  ok('Gartenbahn-Stationen sind Bahn-Felder auf dem Rundweg', BAHN_FIELDS.every((i) => FIELD_TYPES[i] === 'bahn' && i < BOARD_SIZE));
  eq('… eine halbe Runde auseinander: hin 12 Felder (9 über die Abkürzung), zurück 12', [(BAHN_FIELDS[1] - BAHN_FIELDS[0] + BOARD_SIZE) % BOARD_SIZE, fieldSteps(BAHN_FIELDS[0], BAHN_FIELDS[1]), fieldSteps(BAHN_FIELDS[1], BAHN_FIELDS[0])], [12, 9, 12]);
  eq('… Partner-Station', [bahnPartner(BAHN_FIELDS[0]), bahnPartner(BAHN_FIELDS[1])], [BAHN_FIELDS[1], BAHN_FIELDS[0]]);
  ok('Bar nur auf blauen Feldern des Rundwegs (mind. 6)', BAR_FIELDS.length >= 6 && BAR_FIELDS.every((i) => FIELD_TYPES[i] === 'blue' && i < BOARD_SIZE));
  eq('Rückwärts: Start → 23, Abkürzung → Gabelung, 25 → 24, 7 → 6', [prevField(0), prevField(BOARD_SIZE), prevField(BOARD_SIZE + 1), prevField(7)], [BOARD_SIZE - 1, FORK_FIELD, BOARD_SIZE, 6]);
  eq('Wege: 0 → 5 = 5, Gabelung → Einmündung über die Abkürzung = 5', [fieldSteps(0, 5), fieldSteps(FORK_FIELD, 20)], [5, 5]);
  ok('Jedes Feld erreicht jedes andere', BOARD_FIELDS.every((_, a) => BOARD_FIELDS.every((__, b) => fieldSteps(a, b) >= 0)));
  for (let i = 0; i < 30; i++) {
    const r = rig(4);
    if (![5, 8].includes(r.s.barField)) ok('Erste Bar auf Feld 5 oder 8', false, String(r.s.barField));
  }
  ok('Erste Bar in Reichweite (Feld 5 oder 8)', true);
}

// ---------------------------------------------------------------- Bretter als Themenwelten (Stufe 2)
{
  console.log('\nBretter: Wege-Graph, Spezialfelder, Teleport');
  const count = (b: W.BoardDef, t: string) => b.types.filter((x) => x === t).length;
  for (const id of BOARD_IDS) {
    const b = BOARDS[id];
    const probs = boardProblems(b);
    ok(`${b.name}: gültig (alles erreichbar, keine Sackgasse, Gabelung trifft sich wieder, Teleport, Spezialfelder, Bar-Plätze, frei von Kopfzeile und Tafel)`, !probs.length, probs.join('; '));
    eq(`${b.name}: 1 Start, 1 Kiosk, 2 Duelle, 2 Blitz, 2 Showdown, 2 Stationen, 3 Ereignisse`, ['start', 'shop', 'duel', 'blitz', 'showdown', 'bahn', 'event'].map((t) => count(b, t)), [1, 1, 2, 2, 2, 2, 3]);
    ok(`${b.name}: rote Felder 4–6, davon eins auf der Abkürzung`, count(b, 'red') >= 4 && count(b, 'red') <= 6 && b.fork.short.some((i) => b.types[i] === 'red'));
    const [t0, t1] = b.teleport.fields;
    ok(`${b.name}: ${b.teleport.name} ${t0} ↔ ${t1} sind Partner, hin und zurück je etwa eine halbe Runde`, W.bahnPartner(b, t0) === t1 && W.bahnPartner(b, t1) === t0 && Math.abs(W.fieldSteps(b, t0, t1) - W.fieldSteps(b, t1, t0)) <= 4);
    ok(`${b.name}: Rundweg ${b.loop.length} Felder, über die Abkürzung ${b.loop.length - b.fork.long.length + b.fork.short.length} (Gartenfest 24/21, ±2)`, Math.abs(b.loop.length - 24) <= 2 && Math.abs(b.loop.length - b.fork.long.length + b.fork.short.length - 21) <= 2);
    const first = b.loop.slice(0, 13).map((i) => b.types[i]);
    ok(`${b.name}: im ersten Umlauf (Kurzparty) Kiosk, Ereignis, Duell, Blitz, Showdown und Station`, ['shop', 'event', 'duel', 'blitz', 'showdown', 'bahn'].every((t) => first.includes(t as never)));
    ok(`${b.name}: erste Bar auf blauem Feld in Reichweite (≤ 8 Felder vom Start)`, b.firstBar.every((i) => b.types[i] === 'blue' && W.fieldSteps(b, b.start, i) <= 8));
    ok(`${b.name}: Rückwärts vom Start auf den Rundweg, von der Abkürzung zur Gabelung`, W.prevField(b, b.start) === b.loop[b.loop.length - 1] && W.prevField(b, b.fork.short[0]) === b.fork.at);
    ok(`${b.name}: eigene Ereignisse (≥ 6, Text-Diät: Emoji vorn, ≤ 30 Zeichen mit „Ben“, ≤ 40 mit „Maximilian“)`, BOARD_EVENTS[id].length >= 6 && BOARD_EVENTS[id].every((e) => !/^[\p{L}\p{N}]/u.test(e.text('Ben')) && chars(e.text('Ben')) <= 30 && chars(e.text('Maximilian')) <= 40), BOARD_EVENTS[id].map((e) => e.text('Maximilian')).filter((t) => chars(t) > 40).join(' | '));
    ok(`${b.name}: Name, Begrüßung, Gabelung und Teleport benannt`, !!b.name && b.welcome.startsWith(b.icon) && !!b.fork.question && !!b.teleport.name && !!b.teleport.icon);
  }

  // Gartenfest wie seit Stufe 3/4 (Regressionstest gegen den alten Stand)
  const GARTEN_FIELDS = [[36, 80, 'start', [1]], [87, 80, 'blue', [2]], [138, 80, 'shop', [3]], [189, 80, 'event', [4]], [240, 80, 'red', [5]], [291, 80, 'blue', [6]], [342, 80, 'duel', [7]], [393, 80, 'blitz', [8]], [444, 80, 'blue', [9]], [444, 123, 'showdown', [10]], [444, 166, 'bahn', [11]], [444, 209, 'showdown', [12]], [444, 252, 'blue', [13, 24]], [393, 252, 'blue', [14]], [342, 252, 'red', [15]], [291, 252, 'event', [16]], [240, 252, 'blue', [17]], [189, 252, 'duel', [18]], [138, 252, 'blitz', [19]], [87, 252, 'red', [20]], [36, 252, 'blue', [21]], [36, 209, 'event', [22]], [36, 166, 'bahn', [23]], [36, 123, 'blue', [0]], [392, 222, 'blue', [25]], [300, 220, 'red', [26]], [208, 220, 'blue', [27]], [116, 222, 'blue', [20]]];
  eq('Gartenfest: alle 28 Felder (Lage, Typ, Wege) unverändert', G.fields.map((f) => [f.x, f.y, f.type, f.next]), GARTEN_FIELDS);
  eq('… Bar-Plätze und Rückwärts-Wege unverändert', [G.barFields, G.prev], [[1, 5, 8, 12, 13, 16, 20, 23], [23, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 12, 24, 25, 26]]);
  let sum = 0;
  for (let a = 0; a < G.fields.length; a++) for (let b = 0; b < G.fields.length; b++) sum = (sum * 31 + W.fieldSteps(G, a, b) + 7) % 1000000007;
  eq('… alle Weglängen unverändert (Prüfsumme über alle Paare)', sum, 548193334);
  eq('… Gabelung 12 → 20, Gartenbahn 10 ↔ 22, erste Bar 5/8, Start 0', [G.fork.at, G.fork.merge, G.teleport.fields, G.firstBar, G.start], [12, 20, [10, 22], [5, 8], 0]);
  // Text-Diät 2: Gabelung und Ereignisse als Symbole (Marlon hat die neuen Texte freigegeben) – Wirkung wie bisher
  eq('… Knöpfe an der Gabelung wie bisher, darunter Feld-Symbole', [G.fork.shortLabel.title, G.fork.longLabel.title, forkInfo(G)], ['Abkürzung', 'Langer Weg', { short: '−3 Felder · 🟥 · ✗🍹', long: '❓ ⚔️ ⚡ · 🟥🟥' }]);
  eq('… Ereignisse wie bisher (Reihenfolge, Pech), Texte als „Emoji Stichwort! Name ±Zahl“', BOARD_EVENTS.garten.map((e) => [e.text('X'), !!e.bad]), [
    ['🎟️ Tombola! X +5', false], ['🐝 Wespe! X −4', true], ['😠 Nachbar! X −3', true],
    ['♻️ Pfand! X +4', false], ['🍻 Runde! X zahlt allen 1', true], ['🍽️ Spüldienst! X +1 von allen', false],
    ['🪑 Stühlerücken! X ⇄', false],
  ]);
  eq('… Sprüche ohne Brett-Ersatz (Gartenbahn, Gartenfest)', [MOD_LINES.bahn[0]('A', ''), MOD_LINES.champion[0]('A', ''), Object.keys(MOD_BOARD.garten).length], ['A nimmt die Gartenbahn!', 'A gewinnt das Gartenfest!', 0]);
  const gr = rig(3);
  eq('… Begrüßung: Brett + Ziel der Party (statt Zeitplan)', [gr.s.message, gr.s.board], [`🌷 Gartenfest · ${PARTY_GOAL}`, 'garten']);
  ok('Hafen/Berg: eigene Sprüche für Fähre/Seilbahn und Sieger', modLine('bahn', 'A', '', {}, () => 0, 'hafen') === 'A nimmt die Fähre!' && modLine('champion', 'A', '', {}, () => 0, 'berg') === 'A gewinnt den Hüttenabend!');

  // Zufall: nie dasselbe Brett wie zuletzt; feste Wahl bleibt
  let repeat = 0;
  const seen = new Set<string>();
  let lastB: BoardId | null = null;
  for (let i = 0; i < 200; i++) {
    const b = resolveBoardPick('zufall', lastB);
    if (b === lastB) repeat++;
    seen.add(b);
    lastB = b;
  }
  ok(`„Zufall“: nie zweimal dasselbe Brett hintereinander, alle kommen vor (${[...seen].join(', ')})`, !repeat && seen.size === BOARD_IDS.length);
  eq('Feste Wahl bleibt (auch wiederholt)', [resolveBoardPick('berg', 'berg'), resolveBoardPick('hafen', null)], ['berg', 'hafen']);
  eq('Party-Einstellung: Brett aus dem Raum, sonst Wunsch, sonst Gartenfest', [parsePartySettings({ kurzparty: true }, 'hafen').board, parsePartySettings({ board: 'berg' }).board, parsePartySettings({ board: 'quatsch' }).board], ['hafen', 'berg', 'garten']);

  // Gespeicherte Party: Brett merken, alte Stände = Gartenfest
  const base = { v: 2, savedAt: 1, maxRounds: 3, longGames: false, round: 2, players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], coins: { a: 5, b: 6 }, cocktails: { a: 0, b: 1 }, stats: {}, items: {}, lastMini: null };
  const old = parseSave({ ...base, pos: { a: 27, b: 3 }, barField: 20 } as Partial<PartySave>);
  eq('Alter Speicherstand ohne Brett → Gartenfest, Felder und Bar bleiben', [old?.board, old?.pos, old?.barField], ['garten', { a: 27, b: 3 }, 20]);
  const hafen = parseSave({ ...base, board: 'hafen', pos: { a: 26, b: 40 }, barField: 3 } as Partial<PartySave>);
  eq('Hafenstadt-Stand: Brett gemerkt, unbekanntes Feld → Start, Bar nicht auf Bar-Platz → erster', [hafen?.board, hafen?.pos, hafen?.barField], ['hafen', { a: 26, b: 0 }, BOARDS.hafen.barFields[0]]);
  eq('Unbekanntes Brett im Stand → Gartenfest', parseSave({ ...base, board: 'mond', pos: { a: 1, b: 1 }, barField: 5 } as unknown as Partial<PartySave>)?.board, 'garten');
  const ctx0: BoardCtx = { onChange: () => undefined, startMini: () => undefined, isConnected: () => true, nameOf: (id) => id, connectedCount: () => 2, onFinish: () => undefined, persist: false };
  const resumed = new Board(['a', 'b'], defaultSettings(3), ctx0, hafen!);
  ok('Fortsetzen: Brett aus dem Stand (nicht aus der Einstellung)', resumed.state.board === 'hafen' && resumed.def.id === 'hafen' && resumed.state.round === 2);
  resumed.dispose();
  jobs = [];

  console.log('\nBretter: Ereignisse, Fähre/Seilbahn, Gabelungen');
  const H = BOARDS.hafen;
  const B = BOARDS.berg;
  const evt = (board: BoardId, word: string) => BOARD_EVENTS[board].find((e) => e.text('X').includes(word))!;
  // Nebelhorn: alle anderen 1 Feld zurück, wer ein Schild hat, hält sich fest (Schild bleibt)
  const h = rig(4, 3, 'hafen');
  Object.assign(h.s.pos, { p0: 3, p1: 0, p2: 25, p3: 9 });
  h.s.items.p3 = 'schild';
  evt('hafen', 'Nebelhorn').apply(h.board, 'p0');
  eq('Nebelhorn: alle anderen 1 Feld zurück (Start → Einmündung, Kistengasse → Gabelung), Schild hält und bleibt', [h.s.pos.p0, h.s.pos.p1, h.s.pos.p2, h.s.pos.p3, h.s.items.p3], [3, 24, 19, 9, 'schild']);
  ok('… TV-Effekt horn (und Schild)', !!h.s.fx?.some((f) => f.kind === 'horn' && f.ids.length === 2 && f.by === 'p0') && !!h.s.fx?.some((f) => f.kind === 'shield'));
  h.s.coins.p1 = 2;
  evt('hafen', 'Möwe').apply(h.board, 'p1');
  ok('Möwe klaut 3 Münzen (nie unter 0), TV-Effekt gull', h.s.coins.p1 === 0 && !!h.s.fx?.some((f) => f.kind === 'gull'));
  ok('Möwe/Zoll/Fischbrötchen sind Pech (Schild hält), Schnäppchen/Flaschenpost nicht', ['Möwe', 'Zoll', 'Brötchen'].every((t) => evt('hafen', t).bad) && !evt('hafen', 'Fischmarkt').bad && !evt('hafen', 'Flaschenpost').bad);
  // Steinschlag und Nebel (Berghütte)
  const m = rig(3, 3, 'berg');
  m.s.pos.p0 = 9;
  evt('berg', 'Steinschlag').apply(m.board, 'p0');
  eq('Steinschlag: 2 Felder zurück (Serpentinen → Gabelung → davor)', m.s.pos.p0, 7);
  m.s.pos.p1 = 24;
  evt('berg', 'Steinschlag').apply(m.board, 'p1');
  eq('… vom Klettersteig zurück zur Gabelung und davor', m.s.pos.p1, 7);
  ok('… TV-Effekt rock mit 2 Feldern', !!m.s.fx?.some((f) => f.kind === 'rock' && f.n === 2));
  let fogMax = 0;
  let fogLeft = false;
  for (let i = 0; i < 60; i++) {
    const r = rig(2, 3, 'berg');
    evt('berg', 'Nebel').apply(r.board, 'p0');
    r.board.roll('p0');
    fogMax = Math.max(fogMax, r.s.rolls.p0);
    if (r.s.fog?.includes('p0')) fogLeft = true;
    r.board.dispose();
  }
  ok(`Nebel: nächster Wurf nur 1–3 (höchstens ${fogMax}), danach ist der Nebel weg`, fogMax <= 3 && !fogLeft);
  let dice2Max = 0;
  for (let i = 0; i < 60; i++) {
    const r = rig(2, 3, 'berg');
    r.s.items.p0 = 'dice2';
    evt('berg', 'Nebel').apply(r.board, 'p0');
    r.board.useItem('p0');
    r.board.roll('p0');
    dice2Max = Math.max(dice2Max, r.s.rolls.p0);
    r.board.dispose();
  }
  ok(`… mit Doppelwürfel zwei Würfel à 1–3 (höchstens ${dice2Max})`, dice2Max <= 6 && dice2Max > 3);
  let normalMax = 0;
  for (let i = 0; i < 40; i++) {
    const r = rig(2, 3, 'berg');
    r.board.roll('p0');
    normalMax = Math.max(normalMax, r.s.rolls.p0);
    r.board.dispose();
  }
  ok('… ohne Nebel wieder 1–6', normalMax > 3);
  ok('Steinschlag/Nebel/Wanderkarte sind Pech (Schild hält), Murmeltier/Hüttenwirt nicht', ['Steinschlag', 'Nebel', 'Wanderkarte'].every((t) => evt('berg', t).bad) && !evt('berg', 'Murmeltier').bad && !evt('berg', 'Hüttenwirt').bad);
  // Schild hält ein Pech-Ereignis auf dem Ereignisfeld ab (Zufall festgelegt: Nebel)
  {
    const r = rig(2, 3, 'berg');
    const fogIdx = BOARD_EVENTS.berg.findIndex((e) => e.text('X').includes('Nebel'));
    const real = Math.random;
    r.s.items.p0 = 'schild';
    go(r, { p0: 3, p1: 1 }, { pos: { p0: 0, p1: 0 }, bar: 23 });
    Math.random = () => (fogIdx + 0.5) / BOARD_EVENTS.berg.length;
    advance(1600);
    Math.random = real;
    ok('Schild hält den Nebel ab (Ereignisfeld 3)', r.s.pos.p0 === 3 && !r.s.fog?.includes('p0') && r.s.items.p0 === null);
    r.board.dispose();
  }
  // Fähre und Seilbahn
  for (const [id, from, to] of [['hafen', 4, 16], ['hafen', 16, 4], ['berg', 4, 16], ['berg', 16, 4]] as [BoardId, number, number][]) {
    const b = BOARDS[id];
    const r = rig(2, 3, id);
    const start = b.loop[(b.loop.indexOf(from) - 2 + b.loop.length) % b.loop.length];
    go(r, { p0: 2, p1: 1 }, { pos: { p0: start, p1: b.start }, coins: { p0: 10 }, items: { p0: 'schild' }, bar: b.barFields[0] });
    advance(3000, () => !!r.s.ask);
    const a = r.s.ask;
    ok(`${b.teleport.name} ${from} → ${to}: Frage mit Ziel und Preis (Kopfzeile „${r.s.message}“)`, a?.kind === 'bahn' && a.to === to && a.price === BAHN_PRICE && r.s.message.startsWith(b.teleport.icon) && r.s.message.includes(`${BAHN_PRICE} 🪙?`));
    const before = r.s.coins.p0;
    r.board.answer('p0', a!.seq, true);
    advance(T.BAHN_MS + 50);
    ok(`… gefahren (Münzen −${BAHN_PRICE}, TV-Fahrt)`, r.s.pos.p0 === to && r.s.coins.p0 === before - BAHN_PRICE && r.s.lastRoll?.kind === 'bahn');
    r.board.dispose();
  }
  // Gabelungen: Abkürzung und langer Weg
  for (const [id, from, roll, short, long] of [['hafen', 17, 4, 26, 21], ['berg', 6, 4, 25, 10]] as [BoardId, number, number, number, number][]) {
    const b = BOARDS[id];
    for (const choice of ['short', 'long'] as const) {
      const r = rig(2, 3, id);
      go(r, { p0: roll, p1: 1 }, { pos: { p0: from, p1: b.start }, coins: { p0: 2 }, items: { p0: 'schild' }, bar: b.barFields.find((i) => i !== b.fork.at && !b.fork.long.includes(i))! });
      advance(3000, () => !!r.s.ask);
      const a = r.s.ask;
      ok(`${b.name}: Gabelung fragt (Kopfzeile „${r.s.message}“)`, a?.kind === 'fork' && r.s.message === '⇄ p0');
      r.board.answer('p0', a!.seq, choice);
      untilDone(r, 'p0');
      eq(`… ${choice === 'short' ? b.fork.shortLabel.title : b.fork.longLabel.title}: landet auf Feld ${choice === 'short' ? short : long}`, r.s.pos.p0, choice === 'short' ? short : long);
      r.board.dispose();
    }
  }
  const bb = rig(2, 3, 'berg');
  Object.assign(bb.s.pos, { p0: 4 });
  bb.s.barField = 19;
  bb.s.coins.p0 = 20;
  ok('Bot fährt Seilbahn, wenn die Bar oben näher ist', botBahn(bb.s, { seq: 1, playerId: 'p0', kind: 'bahn', price: BAHN_PRICE, to: 16 }));
  bb.board.dispose();
  jobs = [];
}

// ---------------------------------------------------------------- Kiosk
{
  console.log('\nKiosk: 8 Items, wechselndes Sortiment');
  eq('8 Items', ITEM_KINDS.length, 8);
  eq('… alle mit eigenem Emoji', new Set(ITEM_KINDS.map((k) => ITEM_INFO[k].icon)).size, 8);
  ok('… nach Preis sortiert, 3–12 Münzen', ITEM_KINDS.every((k, i) => i === 0 || ITEM_INFO[ITEM_KINDS[i - 1]].price <= ITEM_INFO[k].price) && ITEM_MIN_PRICE === 3 && ITEM_INFO.klau.price === 12);
  ok('… Beschreibung als Stichpunkt (≤ 4 Wörter, ≤ 24 Zeichen, Text-Diät 2)', ITEM_KINDS.every((k) => chars(ITEM_INFO[k].desc) <= 24 && ITEM_INFO[k].desc.split(' ').length <= 4 && chars(ITEM_INFO[k].title) <= 15), ITEM_KINDS.map((k) => ITEM_INFO[k].desc).filter((d) => chars(d) > 24 || d.split(' ').length > 4).join(' | '));
  eq('Passiv: Schild und Doppelcocktail', ITEM_KINDS.filter((k) => !ITEM_INFO[k].active), ['schild', 'doppel']);
  const seen = new Set<string>();
  let allOk = true;
  for (let i = 0; i < 60; i++) {
    const r = rig(2);
    const coins = 3 + (i % 11);
    go(r, { p0: 2, p1: 1 }, { pos: { p0: 0, p1: 0 }, coins: { p0: coins }, bar: 20 });
    untilDone(r, 'p0');
    const a = r.s.ask;
    if (a?.kind !== 'shop') {
      allOk = false;
      continue;
    }
    const offer = a.offer ?? [];
    seen.add(offer.join(','));
    if (offer.length > KIOSK_OFFER || offer.some((k) => ITEM_INFO[k].price > coins) || offer.some((k, j) => j > 0 && ITEM_KINDS.indexOf(offer[j - 1]) > ITEM_KINDS.indexOf(k))) allOk = false;
    if (coins >= 12 && offer.length !== KIOSK_OFFER) allOk = false;
  }
  ok(`Am Kiosk vorbei (2 Felder): Frage mit höchstens ${KIOSK_OFFER} bezahlbaren Items, nach Preis sortiert`, allOk);
  ok(`… das Sortiment wechselt (${seen.size} verschiedene)`, seen.size > 10);
  const r = rig(2);
  go(r, { p0: 5, p1: 1 }, { pos: { p0: 0, p1: 0 }, coins: { p0: 2 }, bar: 20 });
  untilDone(r, 'p0');
  ok('Unter 3 Münzen: kein Halt am Kiosk', r.s.ask?.kind !== 'shop' && r.s.pos.p0 === 5);
  const r2 = rig(2);
  go(r2, { p0: 5, p1: 1 }, { pos: { p0: 0, p1: 0 }, coins: { p0: 20 }, items: { p0: 'schild' }, bar: 20 });
  untilDone(r2, 'p0');
  ok('Mit Item im Rucksack: kein Halt am Kiosk', r2.s.ask?.kind !== 'shop' && r2.s.pos.p0 === 5);
  const r3 = rig(2);
  go(r3, { p0: 2, p1: 1 }, { pos: { p0: 0, p1: 0 }, coins: { p0: 20 }, bar: 20 });
  untilDone(r3, 'p0');
  const a3 = r3.s.ask!;
  r3.board.answer('p0', a3.seq, 'gibtsnicht');
  eq('Ungültiges Item: nichts gekauft', [r3.s.items.p0, r3.s.coins.p0], [null, 20]);
  const r4 = rig(2);
  go(r4, { p0: 2, p1: 1 }, { pos: { p0: 0, p1: 0 }, coins: { p0: 20 }, bar: 20 });
  untilDone(r4, 'p0');
  const a4 = r4.s.ask!;
  const buy = a4.offer![a4.offer!.length - 1];
  r4.board.answer('p0', a4.seq, buy);
  eq('Kauf: Item im Rucksack, Preis bezahlt', [r4.s.items.p0, r4.s.coins.p0], [buy, 20 - ITEM_INFO[buy].price]);
}

// ---------------------------------------------------------------- Items
{
  console.log('\nItems wirken');
  // Glückswürfel und Doppelwürfel
  const vals = { gluck: new Set<number>(), dice2: new Set<number>() };
  for (let i = 0; i < 150; i++) {
    for (const k of ['gluck', 'dice2'] as const) {
      const r = rig(2);
      r.s.items.p0 = k;
      r.board.useItem('p0');
      r.board.roll('p0');
      vals[k].add(r.s.rolls.p0);
    }
  }
  eq('Glückswürfel: nur 1–3', [...vals.gluck].sort(), [1, 2, 3]);
  ok('Doppelwürfel: 2–12, auch über 6', Math.min(...vals.dice2) >= 2 && Math.max(...vals.dice2) <= 12 && Math.max(...vals.dice2) > 6);
  const r0 = rig(2);
  r0.s.items.p0 = 'schild';
  r0.board.useItem('p0');
  eq('Passives Item (Schild) lässt sich nicht einsetzen', [r0.s.items.p0, 'p0' in r0.s.using], ['schild', false]);

  // Windstoß
  const w = rig(4);
  go(w, { p0: 1, p1: 1, p2: 1, p3: 1 }, { pos: { p0: 0, p1: 13, p2: 20, p3: BOARD_SIZE + 1 }, items: { p0: 'wind', p2: 'schild' }, bar: 23 });
  // useItem geht nur im Würfelfenster – dort setzen und dann würfeln
  const w2 = rig(4);
  Object.assign(w2.s.pos, { p0: 0, p1: 13, p2: 20, p3: BOARD_SIZE + 1 });
  Object.assign(w2.s.items, { p0: 'wind', p2: 'schild' });
  w2.s.barField = 23;
  w2.board.useItem('p0');
  for (const id of w2.ids) w2.board.roll(id);
  w2.s.rolls.p0 = 1;
  advance(800);
  const wf = (w2.s.fx ?? []).find((f) => f.kind === 'wind');
  const n = wf?.n ?? 0;
  ok(`Windstoß: ${n} Felder zurück (1–3)`, n >= 1 && n <= 3);
  const back = (p: number) => {
    for (let k = 0; k < n; k++) p = prevField(p);
    return p;
  };
  eq('… alle anderen rückwärts (auch auf der Abkürzung), wer ein Schild hat, bleibt', [w2.s.pos.p1, w2.s.pos.p2, w2.s.pos.p3], [back(13), 20, back(BOARD_SIZE + 1)]);
  eq('… das Schild ist dabei verbraucht', w2.s.items.p2, null);
  ok('… Effekte fürs TV: wind + shield', !!wf && wf.by === 'p0' && (w2.s.fx ?? []).some((f) => f.kind === 'shield' && f.ids.includes('p2')));
  void w;

  // Tauschring
  const t = rig(3);
  Object.assign(t.s.pos, { p0: 0, p1: 16, p2: 5 });
  t.s.items.p0 = 'ring';
  t.s.barField = 23;
  t.board.useItem('p0');
  eq('Tauschring ohne Ziel: nicht eingesetzt', [t.s.items.p0, 'p0' in t.s.using], ['ring', false]);
  t.board.useItem('p0', 'p0');
  eq('… mit sich selbst: nicht eingesetzt', t.s.items.p0, 'ring');
  t.board.useItem('p0', 'p1');
  eq('… mit Ziel: eingesetzt', [t.s.items.p0, t.s.using.p0, t.s.swapWith?.p0], [null, 'ring', 'p1']);
  for (const id of t.ids) t.board.roll(id);
  t.s.rolls.p0 = 1;
  advance(760);
  eq('… beim Zug: Plätze getauscht, dann gewürfelt', [t.s.pos.p1, (t.s.fx ?? []).some((f) => f.kind === 'swap' && f.by === 'p0')], [0, true]);
  untilDone(t, 'p0');
  eq('… und vom neuen Platz aus gelaufen (16 + 1)', t.s.pos.p0, 17);

  // Doppelcocktail an der Bar
  const d = rig(2);
  go(d, { p0: 3, p1: 1 }, { pos: { p0: 5, p1: 0 }, coins: { p0: 20 }, items: { p0: 'doppel' }, bar: 8 });
  untilDone(d, 'p0');
  eq('Bar erreicht: Frage', d.s.ask?.kind, 'bar');
  d.board.answer('p0', d.s.ask!.seq, true);
  eq('Doppelcocktail: +2 Cocktails für einen Preis, Item weg', [d.s.cocktails.p0, d.s.coins.p0, d.s.items.p0], [2, 10, null]);
  // Papagei + Doppelcocktail
  const k = rig(3);
  Object.assign(k.s.cocktails, { p1: 2 });
  k.s.items.p0 = 'klau';
  k.board.useItem('p0');
  k.s.items.p0 = 'doppel'; // gerade nachgekauft (Test): wirkt beim Klau
  for (const id of k.ids) k.board.roll(id);
  advance(760);
  eq('Papagei + Doppelcocktail: dem Führenden 1 weg, selbst +2', [k.s.cocktails.p1, k.s.cocktails.p0], [1, 2]);

  // Taxi: kein Überhol-Bonus
  const tx = rig(3);
  Object.assign(tx.s.pos, { p0: 0, p1: 3, p2: 4 });
  tx.s.items.p0 = 'taxi';
  tx.s.barField = 8;
  tx.s.coins.p0 = 20;
  tx.board.useItem('p0');
  eq('Taxi ersetzt den Wurf (0)', tx.s.rolls.p0, 0);
  for (const id of tx.ids) tx.board.roll(id);
  advance(760);
  untilDone(tx, 'p0');
  eq('… fährt zur Bar (Kauf-Frage)', [tx.s.ask?.kind, tx.s.lastRoll?.kind], ['bar', 'taxi']);
  tx.board.answer('p0', tx.s.ask!.seq, false);
  untilDone(tx, 'p0');
  ok('… ohne Überhol-Bonus', !(tx.s.fx ?? []).some((f) => f.kind === 'overtake'));
}

// ---------------------------------------------------------------- Überhol-Bonus
{
  console.log('\nÜberhol-Bonus');
  const r = rig(4);
  go(r, { p0: 5, p1: 1, p2: 1, p3: 1 }, { pos: { p0: 3, p1: 4, p2: 6, p3: 8 }, items: { p0: 'schild' }, coins: { p0: 10 }, bar: 23 });
  untilDone(r, 'p0');
  const f = (r.s.fx ?? []).find((x) => x.kind === 'overtake');
  eq('An p1 und p2 vorbei (p3 steht auf dem Ziel): +2', [f?.ids, f?.n], [['p1', 'p2'], 2 * OVERTAKE.COINS]);
  eq('… Münzen: 10 + 2 (Überholen) + 3 (blaues Feld 8)', r.s.coins.p0, 15);
  const m = rig(6);
  go(m, { p0: 6, p1: 1, p2: 1, p3: 1, p4: 1, p5: 1 }, { pos: { p0: 12, p1: 13, p2: 14, p3: 15, p4: 16, p5: 17 }, items: { p0: 'schild' }, coins: { p0: 10 }, bar: 23 });
  untilDone(m, 'p0');
  if (m.s.ask?.kind === 'fork') {
    m.board.answer('p0', m.s.ask.seq, 'long');
    untilDone(m, 'p0');
  }
  const mf = (m.s.fx ?? []).find((x) => x.kind === 'overtake');
  eq(`Höchstens ${OVERTAKE.MAX} pro Zug`, mf?.n, OVERTAKE.MAX * OVERTAKE.COINS);
  const same = rig(3);
  go(same, { p0: 2, p1: 1, p2: 1 }, { pos: { p0: 5, p1: 5, p2: 6 }, items: { p0: 'schild' }, bar: 23 });
  untilDone(same, 'p0');
  eq('Wer auf dem Startfeld steht, zählt nicht – wer unterwegs steht schon', (same.s.fx ?? []).find((x) => x.kind === 'overtake')?.ids, ['p2']);
}

// ---------------------------------------------------------------- Gartenbahn
{
  console.log('\nGartenbahn (Teleport gegen Münzen)');
  const [A, B] = BAHN_FIELDS;
  const r = rig(2);
  go(r, { p0: 2, p1: 1 }, { pos: { p0: A - 2, p1: 0 }, coins: { p0: 10 }, items: { p0: 'schild' }, bar: 1 });
  untilDone(r, 'p0');
  eq('Auf der Station: Frage mit Preis und Ziel', [r.s.ask?.kind, r.s.ask?.price, r.s.ask?.to], ['bahn', BAHN_PRICE, B]);
  advance(30 * MIN);
  eq('Kein Zeitlimit: nach 30 min noch offen', r.s.ask?.kind, 'bahn');
  r.board.answer('p0', r.s.ask!.seq, true);
  eq('Fahrt: Bahn-Zug fürs TV, Position erst nach der Fahrt', [r.s.lastRoll?.kind, r.s.lastRoll?.path, r.s.pos.p0], ['bahn', [B], A]);
  advance(T.BAHN_MS + 10);
  eq('… angekommen, Fahrpreis bezahlt (10 + 3 Überholen? nein: niemand) − 3', [r.s.pos.p0, r.s.coins.p0], [B, 10 - BAHN_PRICE]);
  untilDone(r, 'p0');
  ok('… am Ziel passiert nichts weiter (keine zweite Frage)', r.s.ask === null && r.s.pos.p0 === B);
  const no = rig(2);
  go(no, { p0: 2, p1: 1 }, { pos: { p0: A - 2, p1: 0 }, coins: { p0: 10 }, items: { p0: 'schild' }, bar: 1 });
  untilDone(no, 'p0');
  no.board.answer('p0', no.s.ask!.seq, false);
  untilDone(no, 'p0');
  eq('Nein: bleibt stehen, zahlt nichts', [no.s.pos.p0, no.s.coins.p0], [A, 10]);
  const broke = rig(2);
  go(broke, { p0: 2, p1: 1 }, { pos: { p0: A - 2, p1: 0 }, coins: { p0: 2 }, items: { p0: 'schild' }, bar: 1 });
  untilDone(broke, 'p0');
  ok('Ohne 3 Münzen: keine Frage', broke.s.ask?.kind !== 'bahn' && broke.s.pos.p0 === A);
  const vip = rig(2);
  go(vip, { p0: 2, p1: 1 }, { pos: { p0: A - 2, p1: 0 }, coins: { p0: 10 }, items: { p0: 'schild' }, bar: B + 1 });
  untilDone(vip, 'p0');
  eq('VIP entscheidet: fährt, wenn die Bar von drüben näher ist', vip.board.skippable()?.label, 'Für p0 entscheiden');
  vip.board.skip();
  advance(T.BAHN_MS + 10);
  eq('… gefahren', vip.s.pos.p0, B);
  const vip2 = rig(2);
  go(vip2, { p0: 2, p1: 1 }, { pos: { p0: A - 2, p1: 0 }, coins: { p0: 10 }, items: { p0: 'schild' }, bar: A + 3 });
  untilDone(vip2, 'p0');
  vip2.board.skip();
  advance(T.BAHN_MS + 10);
  eq('… bleibt, wenn die Bar gleich vorne steht', vip2.s.pos.p0, A);
}

// ---------------------------------------------------------------- Blitz-Spiel
/** Bis ins Blitz-Spiel (p0 landet auf Feld 7) */
function toBlitz(n = 4, kind?: BlitzKind): Rig {
  const r = rig(n);
  const rolls: Record<string, number> = { p0: 2 };
  for (const id of r.ids.slice(1)) rolls[id] = 1;
  go(r, rolls, { pos: { p0: 5 }, items: { p0: 'schild' }, bar: 23 });
  advance(10_000, () => !!r.s.blitz);
  if (kind && r.s.blitz) r.s.blitz.kind = kind;
  return r;
}
const allReady = (r: Rig, ids = r.s.blitz!.ids) => ids.forEach((id) => r.board.blitzInput(id, r.s.blitz!.seq, 'ready'));
{
  console.log('\nBlitz-Spiel für alle');
  const r = toBlitz(4);
  const z = r.s.blitz!;
  ok('Blitz-Feld: Blitz-Spiel für alle, bereit-Phase', !!z && z.mode === 'blitz' && z.sub === 'ready' && z.ids.length === 4 && z.by === 'p0');
  ok('… eines der drei Spiele', BLITZ_SPIEL_KINDS.includes(z.kind));
  eq('Kein Zeitlimit: VIP kann starten', r.board.skippable()?.label, 'Blitz-Spiel starten');
  advance(30 * MIN);
  eq('… nach 30 min ohne BEREIT: wartet', z.sub, 'ready');
  r.board.blitzInput('p0', z.seq, 'ready');
  r.board.blitzInput('p0', z.seq, 'ready');
  r.board.blitzInput('p1', z.seq + 1, 'ready');
  eq('Doppelt/falsche Nummer zählt nicht', z.ready, ['p0']);
  r.board.blitzInput('p1', z.seq, 'ready');
  r.board.blitzInput('p2', z.seq, 'ready');
  advance(2000);
  eq('3 von 4 bereit: wartet', z.sub, 'ready');
  r.connected.delete('p3');
  r.board.playerDisconnected('p3');
  advance(600);
  eq('Der Letzte ist offline: Countdown startet', z.sub, 'count');
  eq('… mit Restzeit', r.board.view().blitz?.endsIn, T.BLITZ_COUNT_MS - 100);

  // Tipp-Sturm
  const tp = toBlitz(4, 'tipp');
  allReady(tp);
  const tz = tp.s.blitz!;
  advance(10_000, () => tz.sub === 'play');
  eq('Tipp-Sturm läuft', [tz.sub, tz.kind], ['play', 'tipp']);
  advance(1000);
  tp.board.blitzInput('p0', tz.seq, 'tap', { n: 500 });
  eq(`Deckel: höchstens ${BLITZ_FELD.TIPP_MAX_HZ} Tipps pro Sekunde`, tz.scores.p0, BLITZ_FELD.TIPP_MAX_HZ + 1);
  advance(2000);
  tp.board.blitzInput('p0', tz.seq, 'tap', { n: 30 });
  tp.board.blitzInput('p0', tz.seq, 'tap', { n: 20 });
  tp.board.blitzInput('p1', tz.seq, 'tap', { n: 25 });
  tp.board.blitzInput('p2', tz.seq, 'tap', { n: 25 });
  eq('Zählt nur nach oben', tz.scores.p0, 30);
  const coins0 = { ...tp.s.coins };
  advance(BLITZ_SPIELE.tipp.playMs);
  eq('Nach der Spieldauer: aufgelöst', tz.sub, 'done');
  eq('Plätze: p0 vor p1 = p2, p3 ohne Tipp fehlt', tz.places, [['p0'], ['p1', 'p2']]);
  eq('Münzen 5 / 3 / 3 / 0', [tp.s.coins.p0 - coins0.p0, tp.s.coins.p1 - coins0.p1, tp.s.coins.p2 - coins0.p2, tp.s.coins.p3 - coins0.p3], [BLITZ_COINS[0], BLITZ_COINS[1], BLITZ_COINS[1], 0]);
  ok('… Sieger jubelt (Effekt fürs TV)', (tp.s.fx ?? []).some((f) => f.kind === 'cheer' && f.ids.includes('p0')));
  advance(T.BLITZ_DONE_MS + 10);
  ok('Danach geht der Zug weiter', tp.s.blitz === null && tp.s.turnIdx >= 1);

  // Stoppuhr
  const st = toBlitz(4, 'stopp');
  allReady(st);
  const sz = st.s.blitz!;
  advance(10_000, () => sz.sub === 'play');
  eq('Stoppuhr: Restzeit verdeckt', st.board.view().blitz?.endsIn, 0);
  advance(4800);
  st.board.blitzInput('p1', sz.seq, 'stop');
  advance(300);
  st.board.blitzInput('p0', sz.seq, 'stop');
  advance(200);
  st.board.blitzInput('p2', sz.seq, 'stop');
  st.board.blitzInput('p2', sz.seq, 'stop');
  eq('Gestoppte Zeiten (einmal)', [sz.scores.p1, sz.scores.p0, sz.scores.p2], [4800, 5100, 5300]);
  advance(1000);
  eq('Einer fehlt: läuft weiter', sz.sub, 'play');
  st.board.blitzInput('p3', sz.seq, 'stop');
  advance(600);
  eq('Alle gestoppt: früher aufgelöst', sz.sub, 'done');
  eq('Plätze nach Abstand zu 5,00 s', sz.places, [['p0'], ['p1'], ['p2'], ['p3']]);
  eq('Anzeige', [blitzValue('stopp', 5100), blitzValue('tipp', 12), blitzValue('reflex', -1), blitzValue('reflex', 245)], ['5,10 s', '12×', 'Fehlstart', '245 ms']);

  // Schnellziehen
  const rf = toBlitz(3, 'reflex');
  allReady(rf);
  advance(600 + T.BLITZ_COUNT_MS);
  const rz = rf.s.blitz!;
  eq('Schnellziehen: vor dem Signal keine Restzeit (sonst verrät sie das Signal)', [rz.go, rf.board.view().blitz?.endsIn], [false, 0]);
  advance(500);
  rf.board.blitzInput('p2', rz.seq, 'draw', { ms: 100 });
  eq('Zu früh = Fehlstart', rz.scores.p2, -1);
  advance(BLITZ_FELD.REFLEX_GO_MAX, () => !!rz.go);
  ok('Signal nach 1,5–4 s', !!rz.go);
  ok('… jetzt mit Restzeit', (rf.board.view().blitz?.endsIn ?? 0) > 0);
  advance(300);
  rf.board.blitzInput('p0', rz.seq, 'draw', { ms: 20 });
  rf.board.blitzInput('p1', rz.seq, 'draw', { ms: 99_999 });
  eq('Reaktion: Handy-Zeit, aber nicht unter 100 ms und nicht über der Serverzeit', [rz.scores.p0, rz.scores.p1], [BLITZ_FELD.MIN_REACT_MS, 300]);
  advance(600);
  eq('Alle haben gezogen: aufgelöst, Fehlstart ohne Platz', [rz.sub, rz.places], ['done', [['p0'], ['p1']]]);
  const all = toBlitz(2, 'reflex');
  allReady(all);
  advance(600 + T.BLITZ_COUNT_MS + 300);
  for (const id of all.ids) all.board.blitzInput(id, all.s.blitz!.seq, 'draw', {});
  advance(600);
  eq('Alle Fehlstart: sofort aufgelöst, niemand gewinnt', [all.s.blitz?.sub, all.s.blitz?.places], ['done', []]);

  // Höchstens einer pro Runde
  const twice = rig(3);
  go(twice, { p0: 2, p1: 2, p2: 1 }, { pos: { p0: 5, p1: 16, p2: 0 }, items: { p0: 'schild', p1: 'schild' }, bar: 23 });
  advance(10_000, () => !!twice.s.blitz);
  allReady(twice);
  advance(60_000, () => twice.s.order[twice.s.turnIdx] === 'p1');
  const c1 = twice.s.coins.p1;
  advance(10_000, () => twice.s.order[twice.s.turnIdx] !== 'p1');
  ok(`Zweites Blitz-Feld in derselben Runde: kein Spiel, +${BLITZ_SPENT_COINS} Münzen`, !twice.s.blitz && twice.s.coins.p1 === c1 + BLITZ_SPENT_COINS && twice.s.pos.p1 === 18);

  // Wertung allein
  eq('Wertung Tipp-Sturm: 0 Tipps zählt nicht', blitzPlaces('tipp', ['a', 'b', 'c'], { a: 3, b: 0, c: 7 }), [['c'], ['a']]);
  eq('Wertung Stoppuhr: Abstand, gleich = gleicher Platz', blitzPlaces('stopp', ['a', 'b', 'c'], { a: 4900, b: 5100, c: 5000 }), [['c'], ['a', 'b']]);
  eq('Wertung Schnellziehen: Fehlstart fehlt', blitzPlaces('reflex', ['a', 'b'], { a: -1, b: 250 }), [['b']]);
}

// ---------------------------------------------------------------- Showdown
/** p0 landet auf dem Showdown-Feld 11 */
function toShowdown(n = 3): Rig {
  const r = rig(n);
  const rolls: Record<string, number> = { p0: 3 };
  for (const id of r.ids.slice(1)) rolls[id] = 1;
  go(r, rolls, { pos: { p0: 8 }, items: { p0: 'schild' }, bar: 23 });
  advance(10_000, () => r.s.ask?.kind === 'showdown');
  return r;
}
{
  console.log('\nShowdown 1 gegen 1');
  const r = toShowdown(3);
  const a = r.s.ask!;
  eq('Showdown-Feld: Gegner wählen (alle anderen)', [a.kind, a.options], ['showdown', ['p1', 'p2']]);
  advance(30 * MIN);
  eq('Kein Zeitlimit: nach 30 min noch offen', r.s.ask?.kind, 'showdown');
  r.board.answer('p0', a.seq, 'p2');
  const z = r.s.blitz!;
  eq('Gewählt: Showdown p0 gegen p2', [z.mode, z.ids, z.sub], ['showdown', ['p0', 'p2'], 'ready']);
  r.connected.delete('p2');
  r.board.playerDisconnected('p2');
  r.board.blitzInput('p0', z.seq, 'ready');
  advance(10 * MIN);
  eq('Wartet auf beide – auch wenn einer offline ist', z.sub, 'ready');
  eq('… VIP kann starten', r.board.skippable()?.label, 'Showdown starten');
  r.board.skip();
  eq('… Countdown', z.sub, 'count');

  // Cocktail wechselt den Besitzer
  const c = toShowdown(3);
  c.s.cocktails.p1 = 2;
  c.board.answer('p0', c.s.ask!.seq, 'p1');
  c.s.blitz!.kind = 'stopp';
  allReady(c);
  advance(600 + T.BLITZ_COUNT_MS + 5000);
  c.board.blitzInput('p0', c.s.blitz!.seq, 'stop');
  advance(800);
  c.board.blitzInput('p1', c.s.blitz!.seq, 'stop');
  advance(600);
  eq('Sieger nimmt dem Verlierer einen Cocktail ab', [c.s.blitz?.winner, c.s.cocktails.p0, c.s.cocktails.p1], ['p0', 1, 1]);
  ok('… Jubel und Trauer fürs TV', (c.s.fx ?? []).some((f) => f.kind === 'cheer' && f.ids.includes('p0')) && (c.s.fx ?? []).some((f) => f.kind === 'sad' && f.ids.includes('p1')));
  advance(T.BLITZ_DONE_MS + 10);
  ok('… danach weiter', c.s.blitz === null);

  // Ohne Cocktail: Münzen
  const m = toShowdown(2);
  m.s.coins.p0 = 5;
  m.s.coins.p1 = 10;
  m.board.answer('p0', m.s.ask!.seq, 'p1');
  m.s.blitz!.kind = 'tipp';
  allReady(m);
  advance(600 + T.BLITZ_COUNT_MS + 2000);
  m.board.blitzInput('p1', m.s.blitz!.seq, 'tap', { n: 20 });
  m.board.blitzInput('p0', m.s.blitz!.seq, 'tap', { n: 10 });
  advance(BLITZ_SPIELE.tipp.playMs);
  eq(`Verlierer ohne Cocktail zahlt bis zu ${SHOWDOWN_COINS} Münzen (hier nur 5)`, [m.s.blitz?.winner, m.s.coins.p0, m.s.coins.p1], ['p1', 0, 15]);

  // Unentschieden
  const u = toShowdown(2);
  u.board.answer('p0', u.s.ask!.seq, 'p1');
  u.s.blitz!.kind = 'reflex';
  allReady(u);
  advance(600 + T.BLITZ_COUNT_MS + 300);
  u.board.blitzInput('p0', u.s.blitz!.seq, 'draw', {});
  u.board.blitzInput('p1', u.s.blitz!.seq, 'draw', {});
  advance(600);
  eq('Beide Fehlstart: unentschieden, nichts wechselt', [u.s.blitz?.winner, u.s.cocktails.p0 + u.s.cocktails.p1], [null, 0]);

  // Doppelcocktail beim Showdown
  const dc = toShowdown(2);
  dc.s.cocktails.p1 = 1;
  dc.s.items.p0 = 'doppel';
  dc.board.answer('p0', dc.s.ask!.seq, 'p1');
  dc.s.blitz!.kind = 'tipp';
  allReady(dc);
  advance(600 + T.BLITZ_COUNT_MS + 2000);
  dc.board.blitzInput('p0', dc.s.blitz!.seq, 'tap', { n: 20 });
  advance(BLITZ_SPIELE.tipp.playMs);
  eq('Doppelcocktail: Showdown-Sieg zählt doppelt', [dc.s.cocktails.p0, dc.s.cocktails.p1, dc.s.items.p0], [2, 0, null]);

  // VIP wählt den Führenden
  const v = toShowdown(4);
  Object.assign(v.s.cocktails, { p1: 0, p2: 3, p3: 1 });
  v.board.skip();
  eq('VIP: Server wählt den Führenden', v.s.blitz?.ids, ['p0', 'p2']);
  const v2 = toShowdown(3);
  v2.board.answer('p0', v2.s.ask!.seq, 'gibtsnicht');
  ok('Ungültiger Gegner: Server wählt einen', !!v2.s.blitz && v2.s.blitz.ids[0] === 'p0' && ['p1', 'p2'].includes(v2.s.blitz.ids[1]));

  // Gegner entfernt
  const gn = toShowdown(3);
  gn.board.answer('p0', gn.s.ask!.seq, 'p1');
  gn.gone.add('p1');
  gn.board.playerGone('p1');
  eq('Gegner entfernt: Showdown fällt aus', gn.s.blitz, null);
  advance(T.PAUSE_MS + 10);
  ok('… der Zug geht weiter', gn.s.order[gn.s.turnIdx] !== 'p0');
}

// ---------------------------------------------------------------- Zwischenstand und Rangliste
{
  console.log('\nZwischenstand-Zeremonie und großes Finale');
  const r = rig(4, 3);
  for (const id of r.ids) r.board.roll(id);
  advance(5 * MIN, () => r.s.sub === 'roulette' || r.s.sub === 'intro' || !!r.s.ask || !!r.s.blitz || !!r.s.duel);
  // Brett-Phase im Schnelldurchlauf: Fragen/Blitz/Duell per VIP
  advance(10 * MIN, () => {
    if (r.s.sub === 'moving' && (r.s.ask || r.s.blitz?.sub === 'ready' || r.s.duel?.sub === 'choose')) r.board.skip();
    if (r.s.sub === 'roulette' && r.s.roulette?.pick === null) r.board.skip();
    return r.starts.length > 0;
  });
  eq('Runde 1 gespielt, Minispiel gestartet', r.starts.length, 1);
  Object.assign(r.s.cocktails, { p0: 0, p1: 1, p2: 0, p3: 0 });
  Object.assign(r.s.coins, { p0: 30, p1: 5, p2: 12, p3: 12 });
  r.board.afterMini([]);
  const st = r.s.standings!;
  eq('Nach dem Minispiel: Zwischenstand', [r.s.sub, st.round], ['standings', 1]);
  eq('… Plätze (Cocktails vor Münzen, Gleichstand = gleicher Platz)', st.rows.map((x) => `${x.id}:${x.place}`), ['p1:1', 'p0:2', 'p2:3', 'p3:3']);
  ok('… Runde 1: vorher alle gleichauf → keine Pfeile', st.rows.every((x) => x.prev === null));
  eq('… VIP kann weiter', r.board.skippable(), { label: 'Weiter', info: true });
  advance(T.STANDINGS_MS + 10);
  eq('… danach Runde 2: Würfeln', [r.s.sub, r.s.round, r.s.standings], ['roll', 2, null]);
  // Runde 2: Auf-/Absteiger
  r.board.skip();
  advance(10 * MIN, () => {
    if (r.s.sub === 'moving' && (r.s.ask || r.s.blitz?.sub === 'ready' || r.s.duel?.sub === 'choose')) r.board.skip();
    if (r.s.sub === 'roulette' && r.s.roulette?.pick === null) r.board.skip();
    return r.starts.length > 1;
  });
  const before = Object.fromEntries(r.ids.map((id) => [id, { c: r.s.cocktails[id], m: r.s.coins[id] }]));
  r.s.cocktails.p3 = 5;
  r.board.afterMini([]);
  const p3 = r.s.standings!.rows.find((x) => x.id === 'p3')!;
  ok('Aufsteiger: p3 jetzt Platz 1, vorher weiter hinten', p3.place === 1 && p3.prev !== null && p3.prev > 1);
  void before;
  r.board.skip();
  eq('VIP: gleich weiter', [r.s.sub, r.s.round], ['roll', 3]);

  // Finale-Rangliste mit 6 Spielern
  const f = rig(6, 1);
  for (const id of f.ids) f.board.roll(id);
  advance(10 * MIN, () => {
    if (f.s.sub === 'moving' && (f.s.ask || f.s.blitz?.sub === 'ready' || f.s.duel?.sub === 'choose')) f.board.skip();
    if (f.s.sub === 'intro') f.board.skip();
    return f.starts.length > 0;
  });
  Object.assign(f.s.cocktails, { p0: 3, p1: 1, p2: 1, p3: 0, p4: 0, p5: 2 });
  Object.assign(f.s.coins, { p0: 1, p1: 9, p2: 9, p3: 50, p4: 2, p5: 0 });
  f.board.afterMini([]);
  eq('Nach dem Finale: Bonus-Cocktails', f.s.sub, 'bonus');
  advance(5 * MIN, () => f.s.sub === 'ranking');
  const rk = f.s.ranking!;
  const ordered = rk.rows.map((x) => x.id);
  ok('Dann die Rangliste (sortiert, alle dabei)', f.s.sub === 'ranking' && ordered.length === 6 && rk.shown === 0);
  const lastStep = rk.steps[rk.steps.length - 1];
  ok('… letzter Schritt = Platz 1', lastStep.every((id) => rk.rows.find((x) => x.id === id)!.place === 1));
  ok('… erster Schritt: alle ab Platz 5 zusammen', rk.steps[0].every((id) => rk.rows.find((x) => x.id === id)!.place > 4) && rk.steps[0].length >= 1);
  ok('… dann Platz für Platz nach vorn', rk.steps.slice(1).every((s, i, arr) => i === 0 || rk.rows.find((x) => x.id === s[0])!.place < rk.rows.find((x) => x.id === arr[i - 1][0])!.place));
  advance(T.RANK_FIRST_MS + 10);
  eq('… nach kurzer Pause: erster Schritt aufgedeckt', rk.shown, 1);
  ok('… Endstand noch nicht', !f.done());
  advance(T.RANK_STEP_MS * rk.steps.length + T.RANK_LAST_MS + 100, f.done);
  ok('… nach dem Sieger: Endstand (onFinish)', f.done() && rk.shown === rk.steps.length);
  const f2 = rig(3, 1);
  for (const id of f2.ids) f2.board.roll(id);
  advance(10 * MIN, () => {
    if (f2.s.sub === 'moving' && (f2.s.ask || f2.s.blitz?.sub === 'ready' || f2.s.duel?.sub === 'choose')) f2.board.skip();
    if (f2.s.sub === 'roulette' && f2.s.roulette?.pick === null) f2.board.skip();
    if (f2.s.sub === 'intro') f2.board.skip();
    return f2.starts.length > 0;
  });
  f2.board.afterMini([]);
  advance(5 * MIN, () => f2.s.sub === 'ranking');
  ok('3 Spieler: Rangliste Platz für Platz (kein „ab Platz 5“)', f2.s.ranking!.steps.every((s) => s.length >= 1) && f2.s.ranking!.rows.every((x) => x.place <= 3));
  eq('VIP: „Endstand zeigen“ (kein Info-Screen: Bot-VIPs schauen zu)', f2.board.skippable(), { label: 'Endstand zeigen' });
  f2.board.skip();
  advance(T.RANK_STEP_MS + 10);
  ok('… springt zum Endstand', f2.done());
}

// ---------------------------------------------------------------- Moderator und Bots
{
  console.log('\nModerator-Sprüche und Bot-Entscheidungen');
  const keys = Object.keys(MOD_LINES) as ModKey[];
  ok('Jeder Anlass hat mindestens 2 Sprüche', keys.every((k) => MOD_LINES[k].length >= 2));
  const long = keys.flatMap((k) => MOD_LINES[k].map((f) => f('Maximilian', 'Josephine'))).filter((l) => [...l].length > 44);
  ok('Sprüche kurz (≤ 44 Zeichen mit langen Namen)', !long.length, long.join(' | '));
  const last = {};
  let rep = 0;
  let prev = '';
  for (let i = 0; i < 200; i++) {
    const l = modLine('red', 'Ben', '', last);
    if (l === prev) rep++;
    prev = l;
  }
  eq('Kein Spruch zweimal hintereinander', rep, 0);

  const r = rig(3);
  Object.assign(r.s.pos, { p0: 3, p1: 4, p2: 7 });
  r.s.barField = 5;
  r.s.coins.p0 = 25;
  const offer: ItemKind[] = ['gluck', 'dice2', 'taxi', 'doppel', 'klau'];
  const picks = new Set<string>();
  for (let i = 0; i < 200; i++) picks.add(String(botShopPick(r.s, 'p0', offer)));
  ok(`Bot kauft am Kiosk nur Angebotenes (${[...picks].join(', ')})`, [...picks].every((p) => p === 'null' || offer.includes(p as ItemKind)) && picks.size >= 2);
  r.s.items.p0 = 'ring';
  Object.assign(r.s.pos, { p0: 10, p1: 4, p2: 1 });
  const ring = botUseItem(r.s, 'p0');
  eq('Bot setzt den Tauschring ein – mit dem, der an der Bar steht', ring, { use: true, target: 'p1' });
  const ask = { seq: 1, playerId: 'p0', kind: 'bahn' as const, price: BAHN_PRICE, to: 22 };
  r.s.pos.p0 = 10;
  r.s.barField = 23;
  r.s.coins.p0 = 10;
  ok('Bot fährt Gartenbahn, wenn die Bar dann näher ist', botBahn(r.s, ask));
  r.s.coins.p0 = 1;
  ok('… nicht ohne Geld', !botBahn(r.s, ask));
  const sd = botShowdownPick(r.s, { seq: 1, playerId: 'p0', kind: 'showdown', options: ['p1', 'p2'] });
  ok('Bot wählt einen Showdown-Gegner aus der Liste', sd === 'p1' || sd === 'p2');
  const plan = botBlitzPlan();
  ok('Bot-Plan fürs Blitz-Spiel: Tippen 6–11 Hz, Stopp um 5 s (±0,8 s), Reaktion 230–450 ms', plan.tapHz >= 6 && plan.tapHz <= 11 && Math.abs(plan.stopAt - 5000) <= 800 && plan.reactMs >= 230 && plan.reactMs <= 450);
}

// ---------------------------------------------------------------- Komplette Partien
const allItems = new Set<string>();
for (const boardId of BOARD_IDS) {
  const bName = BOARDS[boardId].name;
  console.log(`\nKomplette Partien auf „${bName}“ (alle Mechaniken, virtuelle Uhr, Spieler handeln wie Bots)`);
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const msgs = new Set<string>();
  const tally = { blitz: 0, showdown: 0, bahn: 0, overtake: 0, wind: 0, swap: 0, doppel: 0, horn: 0, gull: 0, rock: 0, fog: 0, standings: 0, ranking: 0, items: new Set<string>(), short: new Set<string>() };
  let finishedAll = true;
  let offlineOk = true;
  let onBoard = true;
  const def = BOARDS[boardId];
  for (const n of [2, 3, 4, 6, 8, 12]) {
    for (let run = 0; run < 4; run++) {
      jobs = [];
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const connected = new Set(ids);
      // Einer hat ab und zu kein Handy (blockiert Blitz/Roulette nicht; beim Würfeln/Entscheiden springt der VIP ein)
      const flaky = n >= 4 && run % 2 === 0 ? ids[n - 1] : null;
      let finished = false;
      const planned = new Set<string>();
      const once = (key: string, ms: number, fn: () => void) => {
        if (planned.has(key)) return;
        planned.add(key);
        setTimeout(fn, ms);
      };
      const seenFx = new Set<number>();
      const board: Board = new Board(ids, parsePartySettings({ kurzparty: true }, boardId), {
        onChange: () => void setTimeout(drive, 1),
        startMini: (_kind) => {
          setTimeout(() => board.afterMini(board.state.order.map((id, i) => ({ playerId: id, place: i + 1, coins: Math.max(1, 10 - i * 2) }))), 3 * MIN);
        },
        isConnected: (id) => connected.has(id),
        nameOf: (id) => id,
        connectedCount: () => connected.size,
        present: () => ids,
        onFinish: () => {
          finished = true;
        },
        persist: false,
      });
      function drive() {
        const s = board.state;
        if (s.message) msgs.add(s.message);
        for (const f of s.fx ?? []) {
          if (seenFx.has(f.seq)) continue;
          seenFx.add(f.seq);
          if (f.kind in tally) (tally as unknown as Record<string, number>)[f.kind] += 1;
        }
        for (const id of ids) if (s.items[id]) tally.items.add(s.items[id]!);
        for (const id of ids) if (def.fork.short.includes(s.pos[id])) tally.short.add(`${n}-${run}-${s.round}-${id}`);
        if (s.sub === 'roll') {
          for (const id of s.order) {
            if (id === flaky && !connected.has(id)) continue;
            once(`roll-${s.round}-${id}`, rnd(500, 3000), () => {
              const plan = botUseItem(board.state, id);
              if (plan.use) board.useItem(id, plan.target);
              board.roll(id);
            });
          }
          if (flaky && !connected.has(flaky)) once(`vip-roll-${s.round}`, 20_000, () => board.state.sub === 'roll' && board.skip());
        }
        if (s.sub === 'moving' && s.ask) {
          const a = s.ask;
          const pick = () =>
            a.kind === 'bar' ? true : a.kind === 'shop' ? botShopPick(board.state, a.playerId, a.offer ?? []) : a.kind === 'bahn' ? botBahn(board.state, a) : a.kind === 'showdown' ? botShowdownPick(board.state, a) : a.barOnLong || Math.random() < 0.5 ? 'long' : 'short';
          if (a.playerId === flaky && !connected.has(flaky)) once(`vip-ask-${a.seq}`, 15_000, () => board.state.ask?.seq === a.seq && board.skip());
          else once(`ask-${a.seq}`, rnd(500, 2000), () => board.answer(a.playerId, a.seq, pick()));
        }
        if (s.sub === 'moving' && s.duel?.sub === 'choose') {
          const d = s.duel;
          for (const id of [d.a, d.b]) {
            if (id === flaky && !connected.has(id)) once(`vip-duel-${d.seq}`, 15_000, () => board.state.duel?.seq === d.seq && board.skip());
            else once(`duel-${d.seq}-${id}`, rnd(500, 2000), () => board.duelPick(id, d.seq, Math.random() < 0.5 ? 'share' : 'steal'));
          }
        }
        const z = s.blitz;
        if (s.sub === 'moving' && z) {
          if (z.sub === 'ready') {
            if (z.mode === 'blitz') tally.blitz += planned.has(`bz-${z.seq}`) ? 0 : 1;
            else tally.showdown += planned.has(`bz-${z.seq}`) ? 0 : 1;
            planned.add(`bz-${z.seq}`);
            for (const id of z.ids) if (connected.has(id)) once(`bzr-${z.seq}-${id}`, rnd(300, 1500), () => board.blitzInput(id, z.seq, 'ready'));
            if (z.mode === 'showdown' && z.ids.some((id) => !connected.has(id))) once(`vip-bz-${z.seq}`, 15_000, () => board.state.blitz?.sub === 'ready' && board.skip());
          }
          if (z.sub === 'play') {
            for (const id of z.ids) {
              if (!connected.has(id)) continue;
              const p = botBlitzPlan();
              if (z.kind === 'tipp') once(`bzt-${z.seq}-${id}`, 4800, () => board.blitzInput(id, z.seq, 'tap', { n: Math.floor(p.tapHz * 4.8) }));
              else if (z.kind === 'stopp') once(`bzs-${z.seq}-${id}`, p.stopAt, () => board.blitzInput(id, z.seq, 'stop'));
              else if (z.go) once(`bzg-${z.seq}-${id}`, p.reactMs, () => board.blitzInput(id, z.seq, 'draw', { ms: p.reactMs }));
            }
          }
        }
        if (s.sub === 'roulette' && s.roulette?.pick === null) {
          const r = s.roulette;
          for (const id of s.order) if (connected.has(id)) once(`vote-${r.seq}-${id}`, rnd(500, 3000), () => board.vote(id, r.seq, Math.floor(Math.random() * r.offers.length)));
        }
        if (s.sub === 'standings') tally.standings += planned.has(`st-${s.round}`) ? 0 : 1, planned.add(`st-${s.round}`);
        if (s.sub === 'ranking') tally.ranking += planned.has('rk') ? 0 : 1, planned.add('rk');
      }
      board.state.order = [...ids];
      if (board.state.board !== boardId) onBoard = false;
      drive();
      // Handy des Wackelkandidaten geht immer wieder kurz weg
      if (flaky) {
        for (let k = 1; k < 60; k++) {
          setTimeout(() => {
            if (k % 2) connected.delete(flaky);
            else connected.add(flaky);
            board.playerDisconnected(flaky);
            drive();
          }, k * 20_000);
        }
      }
      advance(3 * 60 * MIN, () => finished);
      if (!finished) {
        finishedAll = false;
        console.log(`      hängt: ${n} Spieler, Lauf ${run}: sub=${board.state.sub} ask=${board.state.ask?.kind} blitz=${board.state.blitz?.sub} runde=${board.state.round}`);
      }
      if (flaky && !finished) offlineOk = false;
      board.dispose();
    }
  }
  ok('Alle Partien (2–12 Spieler) laufen bis zum Endstand – auf diesem Brett', finishedAll && onBoard);
  ok('… auch mit einem Handy, das immer wieder weg ist', offlineOk);
  console.log(`      in 24 Partien: ${tally.blitz} Blitz-Spiele, ${tally.showdown} Showdowns, ${tally.bahn}× ${def.teleport.name}, ${tally.overtake}× überholt, ${tally.wind} Windstöße, ${tally.swap} Platztausche, ${tally.doppel} Doppelcocktails, ${tally.short.size}× ${def.fork.shortLabel.title}, Ereignisse: ${tally.horn} Nebelhorn, ${tally.gull} Möwe, ${tally.rock} Steinschlag, ${tally.fog} Nebel`);
  // Text-Diät 2: Kopfzeile = eine Meldung (≤ 30 Zeichen bei kurzen Namen), beim Landen höchstens die Teile dieses Zugs mit „ · “;
  // ausgenommen Begrüßung (Brett + Ziel) und die Namensliste „Ab Platz 5: …“ der Rangliste
  const longMsgs = [...msgs].filter((m) => m.split(' · ').some((part) => chars(part) > 30) && !m.startsWith(def.welcome) && !m.startsWith('Ab Platz 5:'));
  ok(`Kopfzeile kurz: jeder Teil ≤ 30 Zeichen (${msgs.size} verschiedene Meldungen)`, longMsgs.length === 0, longMsgs.slice(0, 6).join(' | '));
  const MSG_DEBUG = process.env.BRETT_MELDUNGEN; if (MSG_DEBUG) for (const m of [...msgs].sort((x, y) => chars(y) - chars(x)).slice(0, 25)) console.log(`        ${chars(m)} ${m}`);
  ok('Blitz-Spiele und Showdowns kommen vor', tally.blitz > 5 && tally.showdown > 5);
  // Die Gabelung der Hafenstadt liegt spät (Feld 19) – in der Kurzparty selten erreicht, geprüft wird sie oben gezielt
  ok(`${def.teleport.name}, Überholen, Windstoß${boardId === 'hafen' ? '' : ` und ${def.fork.shortLabel.title}`} kommen vor`, tally.bahn > 0 && tally.overtake > 10 && tally.wind > 0 && (boardId === 'hafen' || tally.short.size > 0));
  if (boardId === 'hafen') ok('Hafen-Ereignisse kommen vor (Nebelhorn oder Möwe)', tally.horn + tally.gull > 0);
  if (boardId === 'berg') ok('Berg-Ereignisse kommen vor (Steinschlag oder Nebel)', tally.rock + tally.fog > 0);
  if (boardId === 'garten') ok('Gartenfest ohne Ereignisse der anderen Bretter', tally.horn + tally.gull + tally.rock + tally.fog === 0);
  // Zufall: pro Brett mal 5, mal 8 Sorten – geprüft wird pro Brett locker, über alle Bretter streng
  ok(`Bots kaufen verschiedene Items (${[...tally.items].join(', ')})`, tally.items.size >= 4);
  for (const it of tally.items) allItems.add(it);
  eq('Zwischenstand nach Runde 1 und 2, Rangliste einmal je Partie', [tally.standings, tally.ranking], [48, 24]);
}
ok(`Über alle Bretter kaufen Bots fast jedes Item (${allItems.size}/8)`, allItems.size >= 7);

// ---------------------------------------------------------------- Brett-Wahl im echten Raum (Socket.IO, echte Zeit)
{
  const g2 = globalThis as unknown as Record<string, unknown>;
  Object.assign(g2, { setTimeout: REAL.setTimeout, setInterval: REAL.setInterval, clearTimeout: REAL.clearTimeout, clearInterval: REAL.clearInterval });
  Date.now = REAL.now;
  jobs = [];
  console.log('\nBrett-Wahl im echten Raum (VIP, Laptop, Tunnel, PARTY_BOARD)');
  // Der Raum speichert den Brettstand – vorhandene data/party.json danach wiederherstellen
  const file = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../data/party.json');
  const backup = fs.existsSync(file) ? fs.readFileSync(file) : null;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);
  await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  const room = new Room(ioServer, `${url}/`, url);
  ioServer.on('connection', (s) => room.handle(s));
  const connect = (headers?: Record<string, string>) => io(url, { transports: ['websocket'], forceNew: true, ...(headers ? { extraHeaders: headers } : {}) });
  async function join(name: string): Promise<{ s: Socket; live: () => GameLive | null }> {
    const s = connect();
    let live: GameLive | null = null;
    s.on('state', (l: GameLive) => (live = l));
    await new Promise<string>((done) => s.on('connect', () => s.emit('player:join', { name }, (r: { playerId: string }) => done(r.playerId))));
    return { s, live: () => live };
  }
  const anna = await join('Anna');
  const ben = await join('Ben');
  const tv = connect();
  const tunnel = connect({ 'x-forwarded-for': '203.0.113.7' });
  await sleep(150);
  tv.emit('host:hello');
  tunnel.emit('host:hello');
  await sleep(150);
  const pick = () => ben.live()?.partyBoard;
  const abort = async () => {
    await new Promise((done) => tv.emit('host:cmd', 'abort', done));
    await sleep(150);
  };
  const start = async (extra: Record<string, unknown> = {}) => {
    anna.s.emit('vip:start', { mode: 'party', kurzparty: true, ...extra });
    await sleep(250);
    return ben.live()?.board?.board;
  };
  eq('Lobby: Standard-Wahl „Zufall“', pick(), 'zufall');
  ben.s.emit('vip:mini', 'brett:hafen');
  await sleep(150);
  eq('Mitspieler (kein VIP) darf nicht wählen', pick(), 'zufall');
  tunnel.emit('host:vip', 'brett:hafen');
  await sleep(150);
  eq('TV über den Online-Tunnel darf nicht wählen', pick(), 'zufall');
  anna.s.emit('vip:mini', 'brett:hafen');
  await sleep(150);
  eq('VIP wählt die Hafenstadt (alle sehen die Wahl)', [pick(), anna.live()?.partyBoard], ['hafen', 'hafen']);
  anna.s.emit('vip:mini', 'brett:mond');
  await sleep(150);
  eq('Unbekanntes Brett wird ignoriert', pick(), 'hafen');
  tv.emit('host:vip', 'brett:berg');
  await sleep(150);
  eq('Laptop wählt die Berghütte (Zahlentaste)', pick(), 'berg');
  eq('Party startet auf der Berghütte', await start(), 'berg');
  ok('… Wahl steht nur in der Lobby im Zustand', ben.live()?.phase === 'board' && ben.live()?.partyBoard === undefined);
  tv.emit('host:vip', 'brett:garten');
  await sleep(150);
  await abort();
  eq('Während der Party ändert niemand die Wahl – sie gilt den Abend über', pick(), 'berg');
  const saved = ben.live()?.partyResume;
  eq('Gespeicherte Party merkt sich das Brett', saved?.board, 'berg');
  anna.s.emit('vip:mini', 'brett:zufall');
  await sleep(150);
  const z = await start();
  ok(`„Zufall“: nicht wieder die Berghütte (${z})`, !!z && z !== 'berg');
  await abort();
  eq('Bots: Brett im Start-Wunsch (--board=hafen)', await start({ board: 'hafen' }), 'hafen');
  await abort();
  process.env.PARTY_BOARD = 'garten';
  anna.s.emit('vip:mini', 'brett:hafen');
  await sleep(150);
  eq('PARTY_BOARD=garten erzwingt das Gartenfest (Test-Schalter am Server)', await start({ board: 'berg' }), 'garten');
  delete process.env.PARTY_BOARD;
  await abort();
  anna.s.emit('vip:start', { mode: 'party', resume: true });
  await sleep(250);
  eq('Fortsetzen: Brett aus dem Speicherstand (nicht die aktuelle Wahl)', ben.live()?.board?.board, 'garten');
  await abort();
  for (const s of [anna.s, ben.s, tv, tunnel]) s.disconnect();
  ioServer.close();
  httpServer.close();
  await sleep(100);
  if (backup) fs.writeFileSync(file, backup);
  else fs.rmSync(file, { force: true });
}

console.log(fails ? `\n${fails} FEHLER` : '\nAlles ok');
process.exit(fails ? 1 : 0);
