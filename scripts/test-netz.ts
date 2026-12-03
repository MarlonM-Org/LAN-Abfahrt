/**
 * Tests ohne Browser fürs Netzformat (Lasttest-Tickets in docs/lasttest.md):
 * - Ticket 2 – Waschbär-Bande schlanker: Krater (`ops`) nur als jüngste Änderung + Index, am Empfänger mit `restoreLive()`
 *   (shared/netdelta.ts) wieder vollständig; Lücke → Schlüsselbild auf Anfrage (TV `host:mini`, Handy/Bot Eingabe `sync`);
 *   Neuankömmlinge (`snapshot({ full })`) bekommen alles. „Schuss des Abends“ (`best`) nur in den ersten Ständen der
 *   Wiederholung, am TV festgehalten. Munition/Zünder/eigene Waffe nur per `privateFor`, `weapons` nur zu Ziellinien.
 * - Ticket 4 – Effekt-Listen: nur die der letzten Sekunde, mindestens der jüngste (`FxWindow`, server/fxwindow.ts).
 * - Ticket 3 – Handy-Fassung: Bomben-Arena, Smash, Waschbär-Bande, Süßigkeiten-Klau, Wackel liefern `phoneSnapshot()` mit
 *   allen Feldern, die Screen und Zuschauer-Leiste lesen (die Typen in `PhoneMiniSnapshot` prüft der Compiler gegen die
 *   Screens), eigene Werte per `privateFor()`; im echten Raum (Socket.IO) bekommen TV und Bots den vollen Stand, Handys die
 *   Handy-Fassung ohne Emotes, `inGame` steht in `meta` (Ticket 5).
 * - Ticket 1 – Party: `board` (≈ 5 KB) nur in der Brett-Phase; Regelkarte, Minispiel und Ergebnis ohne (TV, Handy, Bot),
 *   danach wieder auf dem Brett mit den neuen Münzen.
 * - Ticket 6 – Flusskontrolle (`StateFlow`, server/netflow.ts): Verbindungen, die bestätigen (`state:ack`), bekommen höchstens
 *   `FLOW_WINDOW` unbestätigte Stände; ein gestauter Socket bekommt nach dem Loch nur den neuesten (+ `meta` jederzeit,
 *   `private` als neuester), auch in einer ruhigen Phase; nach langem Stau als Schlüsselbild (Montagsmaler-Striche lückenlos);
 *   wer nie bestätigt (Bots), bekommt wie bisher jeden Stand.
 * Aufruf: `npm run test:netz`
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import { Room } from '../server/room';
import { ArenaGame } from '../server/arena';
import { SuessGame } from '../server/suess';
import { KartGame } from '../server/kart';
import { IgelGame } from '../server/igel';
import { SmashGame } from '../server/smash';
import { WackelGame } from '../server/wackel';
import { KletterGame } from '../server/kletter';
import { FX_WINDOW_MS, FxWindow } from '../server/fxwindow';
import { FLOW_FULL_AFTER_MS, FLOW_WINDOW, StateFlow } from '../server/netflow';
import { type MalerOp, type MalerPrivate, type MalerState, applyInkOp } from '../shared/maler';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { ackState, deltaMemo, restoreLive } from '../shared/netdelta';
import type { GameLive, GameMeta, IgelPrivate, IgelReplay, IgelState, MiniSnapshot, PhoneMiniSnapshot, PostStroke, PrivateState, SmashFx, SmashState } from '../shared/types';
import type { WackelState } from '../shared/wackel';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};
const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v));
/** Wie am Draht: JSON hin und zurück (Empfänger bekommen nie dieselben Objekte wie der Server) */
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// Virtuelle Uhr: die Spiele lesen Date.now(), Ticks und Timer rufen wir selbst auf
let now = 1_000_000;
Date.now = () => now;

/* eslint-disable @typescript-eslint/no-explicit-any */
function fakeCtx(extra: Partial<MiniCtx> = {}): MiniCtx & { results: MiniResult[]; changes: number } {
  const ctx = {
    results: [] as MiniResult[],
    changes: 0,
    onChange() {
      ctx.changes++;
    },
    finish: (r: MiniResult) => ctx.results.push(r),
    isConnected: () => true,
    nameOf: (id: string) => id,
    mode: 'arcade' as const,
    ...extra,
  };
  return ctx;
}

// ================================================================== Ticket 4: FxWindow

console.log('Effekt-Fenster (FxWindow):');
{
  const win = new FxWindow();
  const list: { seq: number }[] = [];
  check(win.recent(list).length === 0, 'leere Liste → keine Effekte');
  for (let i = 1; i <= 5; i++) {
    list.push({ seq: i });
    win.stamp(i);
    now += 100;
  }
  check(win.recent(list).map((f) => f.seq).join() === '1,2,3,4,5', 'alle fünf liegen in der letzten Sekunde');
  now += 650;
  check(win.recent(list).map((f) => f.seq).join() === '3,4,5', 'nach 1,15 s nur noch die der letzten Sekunde');
  now += FX_WINDOW_MS;
  check(win.recent(list).map((f) => f.seq).join() === '5', 'alles älter als das Fenster → nur der jüngste (seq läuft als Zähler weiter)');
  // Ringpuffer: alte fallen vorne raus, Stempel ohne Eintrag stören nicht
  for (let i = 6; i <= 60; i++) {
    list.push({ seq: i });
    if (list.length > 16) list.shift();
    win.stamp(i);
  }
  check(win.recent(list).length === 16 && win.recent(list)[0].seq === 45, 'Salve im selben Moment: höchstens so viele wie im Ringpuffer');
}

// ================================================================== Ticket 2: Waschbär-Bande

const ids = Array.from({ length: 12 }, (_, i) => `spieler-${String(i).padStart(2, '0')}-0000-0000-0000-000000000000`);
function igelGame(n = 12) {
  const ctx = fakeCtx();
  const game = new IgelGame(ids.slice(0, n), ctx);
  const g = game as any;
  g.timers.clear();
  g.timers.later = () => {};
  g.timers.every = () => {};
  const snap = (full = false) => wire((game.snapshot(full ? { full: true } : undefined) as { kind: 'igel'; state: IgelState }).state);
  const boom = (x = 200 + Math.random() * 200) => g.explodeAt(x, 150, 12, 0, null);
  return { game, g, ctx, snap, boom };
}
/** Empfänger wie TV/Handy/Bot: Gedächtnis + restoreLive pro Stand */
function receiver() {
  const memo = deltaMemo();
  let last: IgelState | null = null;
  let missing = false;
  return {
    take(st: IgelState, miniSeq = 1) {
      const live = { mini: { kind: 'igel', state: st } as MiniSnapshot, miniSeq };
      missing = restoreLive(memo, live);
      last = st;
      return missing;
    },
    get st() {
      return last!;
    },
    get missing() {
      return missing;
    },
  };
}

console.log('Waschbär-Bande – Krater nur als Änderung:');
{
  const { g, snap, boom } = igelGame();
  boom();
  boom();
  boom();
  now += 2000;
  boom();
  boom();
  const s = snap();
  check(s.opsFrom === 3 && s.ops.length === 2, `Stand trägt nur die Krater der letzten 1,5 s (opsFrom ${s.opsFrom}, ${s.ops.length} Stück)`);
  const f = snap(true);
  check(f.opsFrom === 0 && f.ops.length === 5, 'Neuankömmling (full) bekommt alle Krater');
  now += 2000;
  const quiet = snap();
  check(quiet.ops.length === 0 && quiet.opsFrom === 5, 'ruhige Phase: keine Krater im Stand, nur der Zähler');
  check(g.ops.length === 5, 'Server führt weiter die ganze Liste');
}

console.log('Waschbär-Bande – Empfänger setzt die Liste zusammen:');
{
  const { g, snap, boom } = igelGame();
  const tv = receiver();
  const late = receiver();
  check(!tv.take(snap(true)), 'TV verbindet (Schlüsselbild) – nichts fehlt');
  let same = true;
  let missed = false;
  for (let t = 0; t < 400; t++) {
    now += 50;
    if (t % 7 === 0) boom();
    if (t % 31 === 0) (boom(), boom(), boom());
    missed = tv.take(snap()) || missed;
    same &&= JSON.stringify(tv.st.ops) === JSON.stringify(g.ops) && tv.st.opsFrom === 0;
  }
  check(same && !missed && g.ops.length > 60, `20 s mit ${g.ops.length} Kratern: nach jedem Stand dieselbe Liste wie am Server`);
  // Bot/Handy, das erst mitten im Spiel kommt: erst das Schlüsselbild beim Verbinden, dann Änderungen
  check(!late.take(snap(true)) && late.st.ops.length === g.ops.length, 'Neuankömmling mitten im Spiel: alle Krater');
  // Lücke (z. B. künftig verworfene Stände): 3 s nichts empfangen
  for (let t = 0; t < 60; t++) {
    now += 50;
    if (t % 5 === 0) boom();
  }
  const gap = tv.take(snap());
  check(gap && tv.st.ops.length < g.ops.length, 'Lücke > 1,5 s → restoreLive meldet „fehlt“ (Schlüsselbild anfordern)');
  g.hostInput('sync');
  now += 30;
  check(!tv.take(snap()) && JSON.stringify(tv.st.ops) === JSON.stringify(g.ops), 'TV fordert per host:mini „sync“ an → nächster Stand trägt alles, Liste wieder vollständig');
  now += 400;
  check(snap().opsFrom > 0, 'Schlüsselbild nur kurz (danach wieder nur Änderungen)');
  for (let t = 0; t < 60; t++) {
    now += 50;
    if (t % 5 === 0) boom();
  }
  check(late.take(snap()), 'Handy mit Lücke merkt es auch');
  g.input(ids[3], 'sync', {});
  check(!late.take(snap()) && late.st.ops.length === g.ops.length, 'Handy/Bot fordert per Eingabe „sync“ an → wieder vollständig');
  // Neue Instanz (miniSeq) → Gedächtnis neu
  const other = igelGame();
  other.boom();
  late.take(other.snap(true), 2);
  check(late.st.ops.length === 1, 'Neue Partie (miniSeq/Seed): Gedächtnis beginnt von vorn');
}

console.log('Waschbär-Bande – „Schuss des Abends“ nur am Anfang der Wiederholung:');
{
  const { g, snap } = igelGame();
  const fake: IgelReplay & { score: number } = {
    owner: ids[0],
    weapon: 'bazooka',
    dmg: 80,
    kos: 1,
    ops0: 0,
    frames: Array.from({ length: 70 }, (_, i) => ({ t: now + i * 50, h: ids.map(() => [100, 100, 1, 0, 0]), p: [], b: [], o: 0, w: 240 })),
    fx: [],
    rate: 0.5,
    ms: 3500,
    fx0: 200,
    fy0: 150,
    score: 110,
  };
  g.best = fake;
  g.sub = 'replay';
  g.replayAt = now;
  const tv = receiver();
  tv.take(snap(true));
  now += 30;
  const first = snap();
  check(!!first.best && bytes(first.best) > 10_000, `erste Stände der Wiederholung tragen die Aufnahme (${Math.round(bytes(first.best) / 1024)} KB)`);
  tv.take(first);
  now += 800;
  const later = snap();
  check(later.best === null, 'danach nicht mehr – die Stände bleiben klein');
  tv.take(later);
  check(!tv.missing && tv.st.best?.owner === ids[0] && tv.st.best.frames.length === 70, 'TV hält die Aufnahme bis zum Ende der Phase fest');
  const tv2 = receiver();
  tv2.take(snap());
  check(tv2.missing && !tv2.st.best, 'TV ohne Aufnahme (verpasst) merkt es …');
  g.hostInput('sync');
  now += 30;
  tv2.take(snap());
  check(!tv2.missing && !!tv2.st.best, '… und bekommt sie per Schlüsselbild');
  g.sub = 'over';
  check(snap().best === null && snap(true).best === null, 'nach der Wiederholung keine Aufnahme mehr');
}

console.log('Waschbär-Bande – Munition und Waffen nur fürs eigene Handy:');
{
  const { game, g, snap, boom } = igelGame();
  const s = snap();
  check(!('ammo' in s) && !('fuse' in s), 'keine Munition/Zünder aller Spieler im Stand');
  const p = game.privateFor(ids[2]) as { kind: 'igel'; state: IgelPrivate } | null;
  check(p?.kind === 'igel' && p.state.weapon === 'bazooka' && p.state.ammo.bazooka === -1 && p.state.fuse >= 1, 'privateFor: eigene Waffe, Munition, Zünder');
  check(game.privateFor('zuschauer') === null, 'Zuschauer bekommen nichts');
  g.weaponOf[ids[2]] = 'grenade';
  check((game.privateFor(ids[2]) as { state: IgelPrivate }).state.weapon === 'grenade', 'gewählte Waffe kommt mit');
  check(Object.keys(s.weapons).length === 0, 'weapons leer außerhalb von „Alle zielen“');
  g.sub = 'aimAll';
  g.aims = { [ids[1]]: { angle: 0, power: 0.5 } };
  g.weaponOf[ids[1]] = 'cluster';
  const a = snap();
  check(JSON.stringify(a.weapons) === JSON.stringify({ [ids[1]]: 'cluster' }), 'Alle zielen: Waffe nur zu jeder Ziellinie (TV)');
  // Größe: 12 Spieler, viele Krater, Effekte
  g.sub = 'aimAll';
  for (let i = 0; i < 120; i++) {
    boom();
    now += 50;
  }
  now += 1500;
  const big = snap();
  check(big.fx.length <= 40 && big.fx.every((f) => f.seq >= big.fx[0].seq), `Effekte: ${big.fx.length} (nur die der letzten Sekunde)`);
  console.log(`  Stand mit 12 Spielern nach 120 Explosionen: ${(bytes(big) / 1024).toFixed(1)} KB (ops ${bytes(big.ops)} B, fx ${bytes(big.fx)} B, hogs ${bytes(big.hogs)} B)`);
  check(bytes(big) < 6000, 'Stand < 6 KB');
}

// ================================================================== Ticket 4: Effekte in Smash und Wackel

console.log('Smash – Effekte nur der letzten Sekunde, Wiederholung spielt trotzdem alle ab:');
{
  const ctx = fakeCtx();
  const ids8 = ids.slice(0, 8);
  const game = new SmashGame(ids8, ctx);
  const g = game as any;
  g.timers.clear();
  const snap = () => wire((game.snapshot() as { kind: 'smash'; state: SmashState }).state);
  // 20 s Kampf mit Effekt-Salven, der TV puffert jeden Stand (30 Hz) wie der SnapBuffer
  const buf: SmashState[] = [];
  const made: { seq: number; at: number }[] = [];
  let maxLen = 0;
  for (let t = 0; t < 600; t++) {
    now += 33;
    if (t % 9 === 0 || (t > 300 && t < 320)) {
      game.pushFx('hit', 100, 100, 0.5, ids8[t % 8]);
      made.push({ seq: g.fxSeq, at: now });
    }
    const st = snap();
    maxLen = Math.max(maxLen, st.fx.length);
    buf.push(st);
  }
  check(buf.every((st) => st.fx.every((f) => made.find((m) => m.seq === f.seq)!.at >= st.ts - FX_WINDOW_MS) || st.fx.length === 1), 'jeder Stand: nur Effekte der letzten Sekunde (oder der jüngste)');
  const lens = buf.map((st) => st.fx.length).sort((x, y) => x - y);
  check(maxLen <= 16 && lens[lens.length >> 1] <= 4 && bytes(buf[200].fx) < 600, `typisch ${lens[lens.length >> 1]} Effekte statt immer 16 (${bytes(buf[200].fx)} B statt ≈ 1,5 KB), in der Salve höchstens ${maxLen}`);
  // Live: der TV spielt jeden Effekt genau einmal (neue an seq)
  let seen = -1;
  const played: number[] = [];
  for (const st of buf) {
    const max = st.fx.reduce((m, f) => Math.max(m, f.seq), 0);
    if (seen < 0) seen = max;
    for (const f of st.fx) if (f.seq > seen) played.push(f.seq);
    seen = Math.max(seen, max);
  }
  const expectLive = made.filter((m) => m.at > buf[0].ts).map((m) => m.seq);
  check(JSON.stringify(played) === JSON.stringify(expectLive), `live: alle ${played.length} Effekte genau einmal`);
  // Wiederholung wie SmashScene.onReplay/replayFx: ab dem Stand vor fromT gilt alles als gesehen, dann Stände bis toT
  for (const [from, to] of [
    [buf[310].ts, buf[340].ts],
    [buf[100].ts, buf[160].ts],
    [buf[400].ts + 5, buf[480].ts],
  ]) {
    const prior = buf.filter((st) => st.ts <= from);
    let rp = prior[prior.length - 1].fx.reduce((m: number, f: SmashFx) => Math.max(m, f.seq), 0);
    const again: number[] = [];
    for (const st of buf.filter((x) => x.ts > from && x.ts <= to)) {
      for (const f of st.fx) {
        if (f.seq <= rp) continue;
        rp = f.seq;
        again.push(f.seq);
      }
    }
    const want = made.filter((m) => m.at > from && m.at <= to).map((m) => m.seq);
    check(JSON.stringify(again) === JSON.stringify(want), `Wiederholung ${Math.round((to - from) / 100) / 10} s: genau die ${want.length} Effekte in diesem Zeitraum, keiner von davor`);
  }
}

console.log('Wackel – Effekte nur der letzten Sekunde:');
{
  const ctx = fakeCtx();
  const game = new WackelGame(ids.slice(0, 8), ctx, { stage: 'steg' });
  const g = game as any;
  for (let i = 0; i < 14; i++) g.pushFx('hit', 100, 100, ids[i % 8]);
  const a = (game.snapshot() as { kind: 'wackel'; state: WackelState }).state;
  now += 1500;
  const b = (game.snapshot() as { kind: 'wackel'; state: WackelState }).state;
  check(a.fx.length === 14 && b.fx.length === 1 && b.fx[0].seq === a.fx[13].seq, 'frisch alle 14, nach 1,5 s nur noch der jüngste');
  g.pushFx('platsch', 50, 200, ids[2]);
  const c = (game.snapshot() as { kind: 'wackel'; state: WackelState }).state;
  check(c.fx.length === 1 && c.fx[0].type === 'platsch', 'neuer Effekt kommt sofort');
  game.dispose();
}

// ================================================================== Ticket 3: Handy-Fassung pro Spiel

/**
 * Felder, die der jeweilige Handy-Screen bzw. die Zuschauer-Leiste liest (zur Laufzeit – der Compiler prüft die Screens
 * gegen die Typen, hier wird geprüft, dass der Server sie auch wirklich füllt).
 */
const PHONE_KEYS: Record<string, string[]> = {
  arena: ['sub', 'endsIn', 'round', 'winRounds', 'floodActive', 'roundWinner', 'spectator'],
  smash: ['sub', 'endsIn', 'winner', 'spectator'],
  igel: ['sub', 'simul', 'endsIn', 'seed', 'w', 'ops', 'opsFrom', 'water', 'wind', 'teams', 'squads', 'hogs', 'objs', 'projs', 'turn', 'active', 'activeHog', 'next', 'weapon', 'locked', 'shotsLeft', 'suddenDeath', 'suddenIn', 'maxHp', 'theme'],
  suess: ['sub', 'endsIn', 'round', 'rounds', 'target', 'total', 'guards', 'fat', 'points', 'outcome'],
  wackel: ['sub', 'endsIn', 'round', 'winRounds', 'stage', 'sudden', 'wind', 'bridge', 'pick', 'choose', 'players', 'roundWinner'],
  // Kart: Verfolger-Ansicht + Vorhersage am Handy brauchen fast alles
  kart: ['sub', 'endsIn', 'closing', 'track', 'laps', 'splitOk', 't', 'karts', 'boxes', 'hazards', 'gulls', 'events'],
  // Gipfelsturm: keine Positionen – nur Phase, Uhr, Karte, Ziel-Reihenfolge und Höhen (Zuschauer-Leiste)
  kletter: ['sub', 'map', 'endsIn', 'final', 'practice', 'kurz', 'first', 'nDone', 'points'],
};
/** Was das eigene Handy per privateFor bekommt */
const PRIV_KEYS: Record<string, string[]> = {
  arena: ['alive', 'wins', 'bombs', 'range', 'speed', 'spec'],
  smash: ['anim', 'pct', 'stocks', 'shield', 'special', 'cd', 'cdMax', 'hold', 'state', 'kos', 'spec'],
  igel: ['weapon', 'fuse', 'ammo'],
  wackel: ['alive', 'wins', 'outs', 'cd', 'grab', 'stun', 'held', 'hits', 'duck', 'x', 'swept'],
  kletter: ['m', 'best', 'top', 'place', 'done', 'ms', 'cp', 'cps', 'dive', 'stun', 'respawn', 'hits', 'falls'],
};

console.log('Handy-Fassung je Spiel (Felder vollständig, deutlich kleiner):');
{
  const n = 12;
  type G = { kind: string; snapshot(): MiniSnapshot; phoneSnapshot?(): PhoneMiniSnapshot; privateFor?(id: string): PrivateState; dispose(): void };
  const make: Record<string, () => G> = {
    arena: () => new ArenaGame(ids.slice(0, n), fakeCtx()),
    smash: () => new SmashGame(ids.slice(0, 8), fakeCtx()),
    igel: () => new IgelGame(ids.slice(0, n), fakeCtx()),
    suess: () => new SuessGame(ids.slice(0, n), fakeCtx()),
    wackel: () => new WackelGame(ids.slice(0, 8), fakeCtx(), { stage: 'zug' }),
    kart: () => new KartGame(ids.slice(0, n), fakeCtx()),
    kletter: () => new KletterGame(ids.slice(0, n), fakeCtx(), 'kran'),
  };
  for (const [kind, mk] of Object.entries(make)) {
    const game = mk();
    (game as any).timers?.clear?.();
    now += 4000;
    const full = wire(game.snapshot());
    const ph = game.phoneSnapshot ? wire(game.phoneSnapshot()) : null;
    if (!ph) {
      check(false, `${kind}: phoneSnapshot fehlt`);
      continue;
    }
    const st = ph.state as unknown as Record<string, unknown>;
    const missing = PHONE_KEYS[kind].filter((k) => !(k in st));
    check(ph.kind === kind && !missing.length, `${kind}: Handy-Fassung hat alle Felder${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`);
    const ratio = bytes(ph) / bytes(full);
    // Waschbär-Bande: die Handy-Minikarte braucht Terrain, Waschbären, Kisten und Geschosse – dort ist weniger zu holen
    // Kart: nur Splitscreen-Aufteilung und Zieleinlauf fallen weg
    const want = kind === 'kart' ? 1 : kind === 'igel' ? 0.75 : 0.6;
    check(ratio < want, `${kind}: ${bytes(full)} → ${bytes(ph)} B (${Math.round((1 - ratio) * 100)} % kleiner)`);
    if (kind === 'kart') check(!('panes' in st) && !('finishOrder' in st), 'kart: ohne Splitscreen-Aufteilung und Zieleinlauf');
    if (kind === 'kletter') check(!('figs' in st) && !('rollers' in st) && !('cam' in st), 'kletter: Handy ohne Figuren, Kugeln, Kamera (zeigt nur der TV)');
    if (PRIV_KEYS[kind]) {
      const pr = game.privateFor?.(ids[1]) as { kind: string; state: Record<string, unknown> } | null;
      const pm = PRIV_KEYS[kind].filter((k) => !pr || !(k in pr.state));
      check(pr?.kind === kind && !pm.length && game.privateFor?.('zuschauer') === null, `${kind}: privateFor liefert die eigenen Werte (${PRIV_KEYS[kind].length} Felder)${pm.length ? ` – fehlt: ${pm.join(', ')}` : ''}, Zuschauer nichts`);
    }
    if (kind === 'arena' || kind === 'smash') {
      const sp = st.spectator as Record<string, unknown>;
      check(['alive', 'round', 'open', 'fx'].every((k) => k in sp) && !('bets' in sp) && !('bonus' in sp), `${kind}: Zuschauer-Leiste ohne fremde Wetten/Boni (die eigenen kommen per private)`);
    }
    if (kind === 'suess') {
      const pr = game.privateFor?.(ids[1]) as { kind: 'suess'; state: { role: string; stats: unknown } } | null;
      check(!!pr && (pr.state.role === 'thief' || pr.state.role === 'guard') && !!pr.state.stats, 'suess: privateFor sagt die Rolle (Naschkatze/Wächter) + Statistik');
    }
    game.dispose();
  }
}

// ================================================================== Im echten Raum: wer bekommt welchen Stand

console.log('Im Raum (Socket.IO): TV/Bots voll, Handys schlank, inGame in meta:');
{
  const realNow = Date.now;
  Date.now = () => performance.timeOrigin + performance.now();
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);
  await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  const room = new Room(ioServer, `${url}/`, url);
  ioServer.on('connection', (sock) => room.handle(sock));
  interface Client {
    id: string;
    s: Socket;
    live: GameLive | null;
    meta: GameMeta | null;
    priv: PrivateState;
    states: number;
  }
  const client = (): Client => {
    const s = io(url, { transports: ['websocket'], forceNew: true });
    const c: Client = { id: '', s, live: null, meta: null, priv: null, states: 0 };
    s.on('state', (l: GameLive) => ((c.live = l), c.states++));
    s.on('meta', (m: GameMeta) => (c.meta = m));
    s.on('private', (p: PrivateState) => (c.priv = p));
    return c;
  };
  const join = async (name: string, bot = false, playerId?: string) => {
    const c = client();
    c.id = await new Promise<string>((ok) => c.s.on('connect', () => c.s.emit('player:join', { name, bot, playerId }, (r: { playerId: string }) => ok(r.playerId))));
    return c;
  };
  const anna = await join('Anna');
  const ben = await join('Ben');
  const bot = await join('Bot Lena', true);
  const tv = client();
  const lurker = client();
  await sleep(150);
  tv.s.emit('host:hello');
  await sleep(100);
  const start = await new Promise<{ ok: boolean }>((ok) => tv.s.emit('host:start', 'arena', ok));
  await sleep(300);
  const st = (c: Client) => c.live?.mini?.state as unknown as Record<string, unknown> | undefined;
  check(start.ok && anna.live?.phase === 'intro' && !!st(anna) && !('grid' in st(anna)!) && 'spectator' in st(anna)!, 'Aufwärmrunde: Handy bekommt die Handy-Fassung (kein Feld, aber Zuschauer-Leiste)');
  check(typeof st(tv)?.grid === 'string' && typeof st(bot)?.grid === 'string', 'TV und Bot bekommen den vollen Stand (Feld, Figuren)');
  check(anna.priv?.kind === 'arena' && (anna.priv.state as { bombs: number }).bombs >= 1, 'Handy bekommt eigene Werte per private');
  tv.s.emit('host:cmd', 'continue');
  await sleep(400);
  check(anna.live?.phase === 'mini' && !!anna.meta?.inGame?.includes(ben.id) && !('inGame' in (anna.live ?? {})), 'inGame steht in meta, nicht im Stand');
  // Emote → nur der TV bekommt es im Stand
  ben.s.emit('emote', 'lach');
  await sleep(150);
  check((tv.live?.emotes?.length ?? 0) > 0 && !anna.live?.emotes && !lurker.live?.emotes, 'Emotes nur am TV (Handys zeigen sie nicht)');
  check(!!st(lurker) && !('players' in st(lurker)!), 'Verbindung ohne Beitritt (Handy beim Namen-Eingeben) bekommt auch die Handy-Fassung');
  const t0 = { tv: tv.states, anna: anna.states, bot: bot.states };
  await sleep(1000);
  const nTv = tv.states - t0.tv;
  const nAnna = anna.states - t0.anna;
  check(nTv > 15 && Math.abs(nTv - nAnna) <= 2 && Math.abs(nTv - (bot.states - t0.bot)) <= 2, `jeder bekommt jeden Takt (TV ${nTv}, Handy ${nAnna}, Bot ${bot.states - t0.bot} Stände/s)`);
  const tvBytes = bytes(tv.live);
  const phBytes = bytes(anna.live);
  check(phBytes < tvBytes / 2, `Stand im Raum: TV ${tvBytes} B, Handy ${phBytes} B`);
  // Neuverbindung mitten im Spiel: erst Handy-Fassung, nach dem Beitritt eigene Werte
  ben.s.disconnect();
  await sleep(100);
  const ben2 = await join('Ben', false, ben.id);
  await sleep(200);
  check(ben2.id === ben.id && ben2.priv?.kind === 'arena', 'Wieder verbunden (gleiche ID): eigene Werte kommen wieder');
  check(!!st(ben2) && !('grid' in st(ben2)!), '… und die Handy-Fassung');
  await new Promise((ok) => tv.s.emit('host:cmd', 'abort', ok));
  for (const c of [anna, ben2, bot, tv, lurker]) c.s.disconnect();
  ioServer.close();
  httpServer.close();
  await sleep(100);
  Date.now = realNow;
}

// ================================================================== Ticket 6: Flusskontrolle ohne Netz

console.log('Flusskontrolle (StateFlow):');
{
  const f = new StateFlow(4);
  let seq = 0;
  /** Wie Room.flush(): erst anhalten, wer voll ist, dann an alle anderen senden */
  const flush = (t: number) => {
    const held = f.hold(t);
    f.sent(++seq);
    return held;
  };
  for (let i = 0; i < 10; i++) flush(0);
  check(f.hold(0).size === 0 && f.pending('a') === 0, 'ohne Bestätigung keine Bremse (Bots, Test-Clients bekommen alles wie bisher)');
  check(f.ack('a', seq, 0) === null && f.pending('a') === 0, 'erste Bestätigung schaltet die Flusskontrolle ein');
  const skipped: number[] = [];
  for (let i = 0; i < 6; i++) if (flush(100 + i).has('a')) skipped.push(seq);
  check(f.pending('a') === 4 && skipped.join() === '15,16' && f.isHeld('a'), `höchstens 4 unbestätigt unterwegs, danach angehalten (ausgelassen: ${skipped.join(', ')})`);
  const r = f.ack('a', 11, 300);
  check(!!r && r.heldMs === 196 && !f.isHeld('a') && f.pending('a') === 3, 'Bestätigung → wieder frei, meldet die Stau-Dauer (→ neuester Stand als Nachschub)');
  f.sentTo('a', seq);
  check(f.pending('a') === 4, 'Nachschub zählt als unterwegs');
  check(f.ack('a', seq, 310) === null && f.pending('a') === 0, 'alles bestätigt → leer, kein zweiter Nachschub');
  check(f.ack('a', Number.NaN, 320) === null && f.ack('a', 3, 330) === null && f.pending('a') === 0, 'Unsinn und alte Bestätigungen ändern nichts');
  f.drop('a');
  for (let i = 0; i < 6; i++) flush(400);
  check(f.hold(500).size === 0, 'getrennt → vergessen');
  check(FLOW_WINDOW >= 1 && FLOW_FULL_AFTER_MS >= 1000, `Fenster ${FLOW_WINDOW} Stände (NET_WINDOW), Schlüsselbild nach ${FLOW_FULL_AFTER_MS} ms Stau`);
}

// ================================================================== Im echten Raum: Party (Ticket 1) und Flusskontrolle (Ticket 6)

/** Eigener Server + Raum pro Abschnitt (echte Uhr) */
async function realRoom() {
  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);
  await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  const room = new Room(ioServer, `${url}/`, url);
  ioServer.on('connection', (sock) => room.handle(sock));
  return {
    url,
    room: room as any,
    close: () => {
      ioServer.close();
      httpServer.close();
    },
  };
}
type Ev = 'state' | 'meta' | 'private';
/**
 * Empfänger mit Stau-Schalter: `ack` = bestätigt wie TV/Handy (`ackState`); `stalled` = beim Programm kommt nichts an
 * (WLAN-Loch, eingefrorene Seite) – Nachrichten stauen sich in `queue`, `release()` arbeitet sie danach ab wie TCP.
 */
interface FlowClient {
  s: Socket;
  id: string;
  live: GameLive | null;
  meta: GameMeta | null;
  priv: PrivateState;
  n: Record<Ev, number>;
  stalled: boolean;
  queue: { ev: Ev; data: unknown }[];
  onState?: (l: GameLive) => void;
  release(): void;
}
function flowClient(url: string, ack: boolean): FlowClient {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c: FlowClient = { s, id: '', live: null, meta: null, priv: null, n: { state: 0, meta: 0, private: 0 }, stalled: false, queue: [], release() {} };
  const take = (ev: Ev, data: unknown) => {
    c.n[ev]++;
    if (ev === 'state') {
      const l = data as GameLive;
      if (ack) ackState(s, l);
      c.live = l;
      c.onState?.(l);
    } else if (ev === 'meta') c.meta = data as GameMeta;
    else c.priv = data as PrivateState;
  };
  for (const ev of ['state', 'meta', 'private'] as const) s.on(ev, (d: unknown) => (c.stalled ? c.queue.push({ ev, data: d }) : take(ev, d)));
  c.release = () => {
    c.stalled = false;
    const q = c.queue;
    c.queue = [];
    for (const x of q) take(x.ev, x.data);
  };
  return c;
}
async function flowJoin(url: string, name: string, ack: boolean, bot = false) {
  const c = flowClient(url, ack);
  c.id = await new Promise<string>((ok) => c.s.on('connect', () => c.s.emit('player:join', { name, bot }, (r: { playerId: string }) => ok(r.playerId))));
  return c;
}
const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000) {
  const end = performance.now() + ms;
  while (performance.now() < end && !cond()) await sleepMs(20);
  return cond();
}
const cmd = (c: FlowClient, ev: 'host:cmd' | 'host:start', what: string) => new Promise((ok) => c.s.emit(ev, what, ok));
const realNowNetz = Date.now;
Date.now = () => performance.timeOrigin + performance.now();

console.log('Im Raum: Brett nur in der Brett-Phase (Ticket 1):');
{
  const { url, room, close } = await realRoom();
  const anna = await flowJoin(url, 'Anna', true);
  const ben = await flowJoin(url, 'Ben', true);
  const bot = await flowJoin(url, 'Bot Lena', false, true);
  const tv = flowClient(url, true);
  const lurker = flowClient(url, false);
  await sleepMs(150);
  tv.s.emit('host:hello');
  await sleepMs(100);
  anna.s.emit('vip:start', { mode: 'party', kurzparty: true });
  await until(() => anna.live?.phase === 'board' && !!tv.live?.board);
  const all = [anna, ben, bot, tv, lurker];
  check(all.every((c) => c.live?.phase === 'board' && !!c.live.board), 'Brett-Phase: TV, Handys, Bot und Zuschauer bekommen das Brett');
  const boardBytes = bytes(tv.live!.board);
  const coins0 = tv.live!.board!.coins[anna.id] ?? 0;
  room.startMini('sprint');
  await until(() => tv.live?.phase === 'intro');
  check(all.every((c) => c.live?.phase === 'intro' && c.live.board === null && c.live.partyActive), 'Regelkarte einer Party: ohne Brett, partyActive bleibt');
  for (let i = 0; i < 4 && tv.live?.phase !== 'mini'; i++) {
    tv.s.emit('host:cmd', 'continue');
    await until(() => tv.live?.phase === 'mini', 800);
  }
  await sleepMs(600);
  check(
    all.every((c) => c.live?.phase === 'mini' && c.live.board === null && c.live.partyActive),
    `Party-Minispiel: kein Brett im Stand (TV ${bytes(tv.live)} B, Handy ${bytes(anna.live)} B – das Brett allein sind ${boardBytes} B) [${all.map((c) => `${c.live?.phase}/${c.live?.board === null ? '-' : 'Brett'}`).join(' ')}]`,
  );
  room.finishMini('sprint', { groups: [[anna.id], [ben.id, bot.id]], details: {}, subtitle: '🏆 Anna' } satisfies MiniResult);
  await until(() => tv.live?.phase === 'results');
  const gain = tv.live?.results?.rows.find((r) => r.playerId === anna.id)?.coins ?? 0;
  check(all.every((c) => c.live?.phase === 'results' && c.live.board === null && c.live.partyActive) && gain > 0, `Ergebnis einer Party: ohne Brett, Münzen stehen im Ergebnis (+${gain})`);
  tv.s.emit('host:cmd', 'continue');
  await until(() => tv.live?.phase === 'board' && !!anna.live?.board);
  check(all.every((c) => c.live?.phase === 'board' && !!c.live.board), 'zurück auf dem Brett: Brett wieder im Stand');
  check(tv.live?.board?.coins[anna.id] === coins0 + gain && anna.live?.board?.coins[anna.id] === coins0 + gain, `… mit den neuen Münzen (${coins0} → ${coins0 + gain})`);
  await cmd(tv, 'host:cmd', 'abort');
  for (const c of all) c.s.disconnect();
  close();
  await sleepMs(100);
}

console.log('Im Raum: Flusskontrolle – gestaute Sockets bekommen danach nur den neuesten Stand (Ticket 6):');
{
  const { url, room, close } = await realRoom();
  const anna = await flowJoin(url, 'Anna', true);
  const ben = await flowJoin(url, 'Ben', true);
  const cleo = await flowJoin(url, 'Cleo', true);
  const bot = await flowJoin(url, 'Bot Lena', false, true);
  const tv = flowClient(url, true);
  const lurker = flowClient(url, false);
  await sleepMs(150);
  tv.s.emit('host:hello');
  await sleepMs(100);
  const seqOf = (c: FlowClient) => c.live?.stateSeq ?? -1;
  const queued = (c: FlowClient, ev: Ev) => c.queue.filter((x) => x.ev === ev);

  // --- Echtzeit-Spiel (Bomben-Arena, Aufwärmrunde, 30 Hz)
  await cmd(tv, 'host:start', 'arena');
  await until(() => tv.live?.phase === 'intro' && !!tv.live.mini);
  await sleepMs(300);
  let c0 = { anna: anna.n.state, tv: tv.n.state, bot: bot.n.state, lurker: lurker.n.state };
  await sleepMs(1000);
  const rate = lurker.n.state - c0.lurker;
  const near = (a: number) => Math.abs(a - rate) <= 2;
  check(
    rate > 20 && near(anna.n.state - c0.anna) && near(tv.n.state - c0.tv) && near(bot.n.state - c0.bot),
    `ohne Stau keine Bremse: Handy ${anna.n.state - c0.anna}, TV ${tv.n.state - c0.tv}, Bot ${bot.n.state - c0.bot}, ohne Bestätigung ${rate} Stände/s`,
  );
  anna.stalled = true;
  c0 = { anna: anna.n.state, tv: tv.n.state, bot: bot.n.state, lurker: lurker.n.state };
  await sleepMs(2000);
  const stuck = queued(anna, 'state').length;
  const all2s = lurker.n.state - c0.lurker;
  check(stuck <= FLOW_WINDOW && all2s > 40 && bot.n.state - c0.bot > 40, `2 s Stau: höchstens ${FLOW_WINDOW} Stände unterwegs (${stuck}) – ohne Bestätigung ${all2s}, Bot ${bot.n.state - c0.bot}`);
  check(room.flow.isHeld(anna.s.id) && !room.flow.isHeld(tv.s.id), 'nur der gestaute Socket ist angehalten');
  anna.release();
  await sleepMs(25);
  check(seqOf(anna) >= seqOf(lurker) - 1 && anna.live?.phase === 'intro', `nach dem Loch sofort der neueste Stand (Handy #${seqOf(anna)}, aktuell #${seqOf(lurker)})`);
  check(anna.n.state - c0.anna <= FLOW_WINDOW + 2, `kein Schwall: ${anna.n.state - c0.anna} Stände statt ${lurker.n.state - c0.lurker}`);
  const st = anna.live?.mini?.state as unknown as Record<string, unknown> | undefined;
  check(!!st && !('grid' in st) && 'spectator' in st, '… in der Handy-Fassung');
  c0 = { anna: anna.n.state, tv: tv.n.state, bot: bot.n.state, lurker: lurker.n.state };
  await sleepMs(1000);
  check(Math.abs(anna.n.state - c0.anna - (lurker.n.state - c0.lurker)) <= 2 && !room.flow.isHeld(anna.s.id), `danach fließt es wieder normal (${anna.n.state - c0.anna}/${lurker.n.state - c0.lurker} Stände/s)`);
  // TV gestaut: Nachschub ist der volle Stand
  tv.stalled = true;
  await sleepMs(1500);
  const tvStuck = queued(tv, 'state').length;
  tv.release();
  await sleepMs(25);
  const tst = tv.live?.mini?.state as unknown as Record<string, unknown> | undefined;
  check(tvStuck <= FLOW_WINDOW && seqOf(tv) >= seqOf(lurker) - 1 && typeof tst?.grid === 'string', `TV gestaut (${tvStuck} Stände in 1,5 s): danach der neueste volle Stand (Feld, Figuren)`);
  // meta geht auch im Stau raus (wird nie verworfen): Cleo verliert die Verbindung → Spielerliste ändert sich
  anna.stalled = true;
  await sleepMs(600);
  cleo.s.disconnect();
  await sleepMs(300);
  const cleoOff = (m: GameMeta | null | undefined) => m?.players.find((p) => p.id === cleo.id)?.connected === false;
  check(queued(anna, 'meta').some((x) => cleoOff(x.data as GameMeta)), 'meta kommt auch beim gestauten Socket an (wird nicht angehalten)');
  anna.release();
  await sleepMs(25);
  check(cleoOff(anna.meta) && seqOf(anna) >= seqOf(lurker) - 1, '… und danach der neueste Stand');
  cleo.s.connect();
  cleo.s.emit('player:join', { name: 'Cleo', playerId: cleo.id });
  await until(() => lurker.meta?.players.find((p) => p.id === cleo.id)?.connected === true);
  await cmd(tv, 'host:cmd', 'abort');
  await until(() => lurker.live?.phase === 'lobby');

  // --- Ruhige Phase (Lobby): der letzte Stand geht nicht verloren
  await sleepMs(300);
  anna.stalled = true;
  for (let i = 0; i < FLOW_WINDOW + 3; i++) {
    await cmd(tv, 'host:cmd', 'board');
    await sleepMs(70);
  }
  await sleepMs(500);
  const want = lurker.live?.showBoard;
  const inQueue = queued(anna, 'state').map((x) => x.data as GameLive);
  check(inQueue.length <= FLOW_WINDOW && inQueue[inQueue.length - 1]?.showBoard !== want, `ruhige Phase: ${FLOW_WINDOW + 3} Änderungen im Stau, ${inQueue.length} unterwegs – der letzte fehlt noch`);
  const lurkerBefore = lurker.n.state;
  anna.release();
  await until(() => anna.live?.showBoard === want, 500);
  check(anna.live?.showBoard === want && seqOf(anna) === seqOf(lurker), 'nach dem Loch kommt der letzte Stand nach (ohne neue Änderung am Server)');
  check(lurker.n.state === lurkerBefore, '… nur an den Gestauten (kein zusätzlicher Stand für alle)');
  if (want) await cmd(tv, 'host:cmd', 'board');

  // --- Montagsmaler: Delta-Striche + private im Stau
  await cmd(tv, 'host:start', 'maler');
  for (let i = 0; i < 4 && tv.live?.phase !== 'mini'; i++) {
    tv.s.emit('host:cmd', 'continue');
    await until(() => tv.live?.phase === 'mini', 800);
  }
  const game = room.mini;
  const m0 = tv.live?.mini?.state as unknown as MalerState;
  game.input(m0.drawer, 'choose', { round: m0.round, index: 0 });
  await until(() => (tv.live?.mini?.state as unknown as MalerState)?.sub === 'draw');
  const round = m0.round;
  const guesser = [anna, ben, cleo].find((c) => c.id !== m0.drawer)!;
  const mirror = { strokes: [] as PostStroke[], applied: 0, gaps: 0 };
  // Wie MalerScene.syncInk am TV: Ops anhängen, bei Lücke das Schlüsselbild nehmen – fehlt es, wäre ein „sync“ nötig
  guesser.onState = (l) => {
    if (l.mini?.kind !== 'maler') return;
    const ink = (l.mini.state as MalerState).ink;
    if (ink.seq <= mirror.applied) return;
    if (ink.from <= mirror.applied) {
      for (let i = mirror.applied - ink.from; i < ink.ops.length; i++) applyInkOp(mirror.strokes, ink.ops[i]);
      mirror.applied = ink.seq;
    } else if (ink.full) {
      mirror.strokes = wire(ink.full);
      mirror.applied = ink.seq;
    } else mirror.gaps++;
  };
  let opN = 0;
  const draw = (ops: MalerOp[]) => {
    game.input(m0.drawer, 'ink', { round, n: opN, ops });
    opN += ops.length;
  };
  draw([{ t: 's', c: 0, w: 2, p: [10, 10, 20, 20] }]);
  await sleepMs(150);
  check(mirror.applied === game.seq && mirror.gaps === 0, 'Montagsmaler: Striche kommen beim Rater an');
  guesser.stalled = true;
  const p0 = guesser.n.private;
  for (let i = 0; i < 30; i++) {
    draw([{ t: 'a', p: [20 + i, 20 + (i % 7)] }]);
    // alle 700 ms: Timer feuern manchmal 1 ms zu früh, 6 × 100 ms läge dann unter dem Mindestabstand (MALER.GUESS_GAP_MS 600)
    if (i % 7 === 0) game.input(guesser.id, 'guess', { round, text: `falsch${i}` });
    await sleepMs(100);
  }
  const qs = queued(guesser, 'state').length;
  const qp = queued(guesser, 'private').length;
  check(qs <= FLOW_WINDOW && qp <= 2, `3 s Stau mit 30 Strich-Ops und 5 Tipps: ${qs} Stände, ${qp} private unterwegs`);
  const pBefore = guesser.n.private + qp;
  guesser.release();
  // Unter Last (parallele Tests) kann der Nachschub etwas dauern: bis zu 2 s warten statt fest 150 ms
  const caughtUp = () => mirror.applied === game.seq && guesser.priv?.kind === 'maler' && (guesser.priv.state as MalerPrivate).tries === 5;
  for (let w = 0; w < 40 && !caughtUp(); w++) await sleepMs(50);
  await sleepMs(100);
  check(mirror.gaps === 0 && mirror.applied === game.seq && JSON.stringify(mirror.strokes) === JSON.stringify(game.strokes), `Nachschub als Schlüsselbild: Striche lückenlos ohne „sync“ (${game.seq} Ops)`);
  const mp = guesser.priv?.kind === 'maler' ? (guesser.priv.state as MalerPrivate) : null;
  check(mp?.tries === 5 && guesser.n.private - pBefore === 1, `private: nur der neueste kommt nach (${mp?.tries ?? '?'} Tipps, ${guesser.n.private - pBefore}× nach dem Loch, ${p0} vorher)`);
  await cmd(tv, 'host:cmd', 'abort');
  for (const c of [anna, ben, cleo, bot, tv, lurker]) c.s.disconnect();
  close();
  await sleepMs(100);
}
Date.now = realNowNetz;

if (failed) {
  console.log(`\n${failed} Fehler`);
  process.exit(1);
}
console.log('\nAlles ok');
process.exit(0);
