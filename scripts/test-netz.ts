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
import { FX_WINDOW_MS, FxWindow } from '../server/fxwindow';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { deltaMemo, restoreLive } from '../shared/netdelta';
import type { GameLive, GameMeta, IgelPrivate, IgelReplay, IgelState, MiniSnapshot, PhoneMiniSnapshot, PrivateState, SmashFx, SmashState } from '../shared/types';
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
};
/** Was das eigene Handy per privateFor bekommt */
const PRIV_KEYS: Record<string, string[]> = {
  arena: ['alive', 'wins', 'bombs', 'range', 'speed', 'spec'],
  smash: ['anim', 'pct', 'stocks', 'shield', 'special', 'cd', 'cdMax', 'hold', 'state', 'kos', 'spec'],
  igel: ['weapon', 'fuse', 'ammo'],
  wackel: ['alive', 'wins', 'outs', 'cd', 'grab', 'stun', 'held', 'hits', 'duck', 'x', 'swept'],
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

if (failed) {
  console.log(`\n${failed} Fehler`);
  process.exit(1);
}
console.log('\nAlles ok');
process.exit(0);
