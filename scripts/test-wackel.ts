/**
 * Tests ohne Browser für die Wackel-Prügelei (`server/wackel.ts`, `shared/wackel.ts`, Bot `wackelBot` in `server/botclient.ts`):
 * - Bühnen gültig: Startplätze auf Plattformen, Plattformen im Bild und nicht überlappend, Abgrund unter allem;
 *   Steg und Kutter mit denselben Daten wie vorher und unverändertem Verhalten (Welle, Kran, Flut, kein Ducken).
 * - Ducken (Stick nach unten) auf Gerüst/Zug: Kopf deutlich tiefer.
 * - Baugerüst: Böen kommen angekündigt (≥ 1,5 s), schieben – oben stärker, geduckt kaum, dagegen laufen hält.
 * - Güterzug: Brücke kommt angekündigt, räumt Stehende (und Springende) ab, Geduckte bleiben.
 * - Abgrund = raus (Sturz bzw. in eine Lücke zwischen den Waggons).
 * - Sudden Death auf jeder Bühne (Flut; Bretter brechen weg + mehr Wind; Waggons werden abgekoppelt + mehr Brücken).
 * - Bühnenwahl: VIP/Laptop dürfen in der Aufwärmrunde wählen (im echten Raum über Socket.IO), andere nicht; die Wahl
 *   bleibt über Partien, „Alle im Wechsel“ rotiert, `WACKEL_STAGE` erzwingt.
 * - Dauerlauf 2 und 8 Spieler mit Bots auf jeder Bühne endet.
 * Aufruf: `npm run test:wackel`
 */
import http from 'node:http';
import Matter from 'matter-js';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import { Room } from '../server/room';
import { WackelGame, type WackelChoice } from '../server/wackel';
import { wackelBot } from '../server/botclient';
import type { MiniCtx, MiniResult } from '../server/minigame';
import type { GameLive } from '../shared/types';
import {
  WACKEL,
  WACKEL_PICKS,
  WACKEL_STAGES,
  type WackelFx,
  type WackelPick,
  type WackelStage,
  type WackelStageId,
  type WackelState,
  wackelPlatformUnder,
  wackelSpawns,
  wackelStage,
} from '../shared/wackel';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};
const r1 = (v: number) => Math.round(v * 10) / 10;

// ================================================================== Bühnen (Daten)

console.log('Bühnen:');
{
  const ids = WACKEL_STAGES.map((s) => s.id);
  check(ids.join() === 'steg,kutter,geruest,zug' && new Set(ids).size === 4, `vier Bühnen: ${WACKEL_STAGES.map((s) => s.name).join(', ')}`);
  check(
    WACKEL_PICKS[0].id === 'mix' && WACKEL_PICKS.map((p) => p.icon).join('') === '🔀🌊🪝💨🚇' && WACKEL_PICKS.every((p) => p.name && p.blurb),
    'Bühnenwahl: „Alle im Wechsel“ zuerst, dann jede Bühne mit Gefahren-Symbol 🌊 🪝 💨 🚇 und kurzem Satz',
  );
  for (const st of WACKEL_STAGES) {
    const P = st.platforms;
    check(P.every((p) => p.x >= 0 && p.x + p.w <= 480 && p.y >= 40 && p.y + p.h <= 262), `${st.name}: alle Plattformen im Bild (unter dem HUD)`);
    let overlap = false;
    for (let i = 0; i < P.length; i++) {
      for (let j = i + 1; j < P.length; j++) {
        const a = P[i];
        const b = P[j];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap = true;
      }
    }
    check(!overlap, `${st.name}: Plattformen überlappen sich nicht`);
    let onPlat = true;
    let spread = true;
    for (let n = 1; n <= WACKEL.MAX_PLAYERS; n++) {
      const sp = wackelSpawns(st, n);
      for (const [x, y] of sp) {
        const p = wackelPlatformUnder(st, x, y - 1, 0, 4);
        if (!p || Math.abs(p.y - y) > 1 || x < p.x + 10 || x > p.x + p.w - 10) onPlat = false;
      }
      const xs = sp.map(([x]) => x).sort((a, b) => a - b);
      if (xs.some((x, i) => i > 0 && x - xs[i - 1] < 20)) spread = false;
    }
    check(onPlat, `${st.name}: Startplätze für 1–8 Puppen stehen auf einer Plattform (≥ 10 px vor der Kante)`);
    check(spread, `${st.name}: Startplätze mindestens 20 px auseinander`);
    if (st.fallY !== undefined) {
      check(P.every((p) => p.y + p.h + 4 <= st.fallY!) && st.fallY < 270, `${st.name}: Abgrund-Linie (y ${st.fallY}) unter allen Plattformen, noch im Bild`);
      check(!!st.duck && !!st.collapse, `${st.name}: Ducken möglich, eigener Sudden Death (${st.collapse?.dir === 'down' ? 'Bretter brechen' : 'Waggons abgekoppelt'})`);
      const c = st.collapse!;
      const spawnPlats = new Set(wackelSpawns(st, 8).map(([x, y]) => wackelPlatformUnder(st, x, y - 1, 0, 4)));
      const left = P.filter((p) => !c.order.some((i) => P[i] === p));
      check(
        new Set(c.order).size === c.order.length && c.order.every((i) => i >= 0 && i < P.length) && left.length >= 1 && [...spawnPlats].some((p) => left.includes(p!)),
        `${st.name}: Sudden Death lässt ${left.length} Plattform(en) mit Startplätzen stehen`,
      );
    }
  }
  // Steg und Kutter: exakt die Daten von vorher
  const old: Record<string, unknown> = {
    steg: {
      platforms: [
        { x: 118, y: 178, w: 244, h: 12, kind: 'deck' },
        { x: 10, y: 214, w: 92, h: 10, kind: 'low' },
        { x: 378, y: 214, w: 92, h: 10, kind: 'low' },
        { x: 206, y: 128, w: 68, h: 8, kind: 'high' },
      ],
      spawnX: [140, 340],
      spawnY: 178,
      hazard: 'wave',
      waveDeckY: 196,
    },
    kutter: {
      platforms: [
        { x: 110, y: 184, w: 260, h: 14, kind: 'boat', rock: true },
        { x: 30, y: 206, w: 46, h: 10, kind: 'crate' },
        { x: 404, y: 206, w: 46, h: 10, kind: 'crate' },
        { x: 318, y: 146, w: 52, h: 8, kind: 'crate' },
      ],
      spawnX: [134, 346],
      spawnY: 184,
      hazard: 'hook',
      hookPivot: { x: 240, y: 46 },
    },
  };
  for (const id of ['steg', 'kutter'] as const) {
    const { id: _id, name: _n, blurb: _b, ...rest } = wackelStage(id);
    check(JSON.stringify(rest) === JSON.stringify(old[id]), `${wackelStage(id).name}: Daten unverändert (kein Abgrund, kein Ducken, kein neuer Sudden Death)`);
    const sp = wackelSpawns(wackelStage(id), 4).map(([x, y]) => `${r1(x)}/${y}`).join(' ');
    const [x0, x1] = wackelStage(id).spawnX;
    const want = [0, 1, 2, 3].map((i) => `${r1(x0 + ((x1 - x0) * i) / 3)}/${wackelStage(id).spawnY}`).join(' ');
    check(sp === want, `${wackelStage(id).name}: Startplätze wie vorher (gleichmäßig zwischen spawnX)`);
  }
}

// ================================================================== Bühnenwahl im echten Raum (Socket.IO, echte Zeit)

console.log('Bühnenwahl im Raum (VIP, Laptop, andere):');
{
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);
  await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  const room = new Room(ioServer, `${url}/`, url);
  ioServer.on('connection', (s) => room.handle(s));
  interface Client {
    id: string;
    s: Socket;
    live: GameLive | null;
  }
  const connect = (headers?: Record<string, string>) => io(url, { transports: ['websocket'], forceNew: true, ...(headers ? { extraHeaders: headers } : {}) });
  async function join(name: string): Promise<Client> {
    const s = connect();
    const c: Client = { id: '', s, live: null };
    s.on('state', (l: GameLive) => (c.live = l));
    c.id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name }, (r: { playerId: string }) => ok(r.playerId))));
    return c;
  }
  const anna = await join('Anna');
  const ben = await join('Ben');
  // TV am Laptop (localhost ohne Proxy) und ein TV über den Online-Tunnel (Proxy-Header)
  const tv = connect();
  const tunnel = connect({ 'x-forwarded-for': '203.0.113.7' });
  await sleep(150);
  tv.emit('host:hello');
  tunnel.emit('host:hello');
  await sleep(100);
  const ws = () => (ben.live?.mini?.kind === 'wackel' ? (ben.live.mini.state as WackelState) : null);
  const start = await new Promise<{ ok: boolean; msg?: string }>((ok) => tv.emit('host:start', 'wackel', ok));
  await sleep(250);
  check(start.ok && ben.live?.phase === 'intro' && !!ws(), 'Laptop startet Wackel-Prügelei → Aufwärmrunde mit Übungsspiel');
  check(ws()?.pick === 'mix' && ws()?.choose === true, 'Standard: „Alle im Wechsel“, Wahl offen');
  const seq0 = ben.live?.miniSeq ?? 0;
  ben.s.emit('vip:mini', 'stage:zug');
  await sleep(200);
  check(ws()?.pick === 'mix', 'Mitspieler (kein VIP) darf nicht wählen');
  tunnel.emit('host:vip', 'stage:zug');
  await sleep(200);
  check(ws()?.pick === 'mix', 'TV über den Online-Tunnel darf nicht wählen');
  anna.s.emit('vip:mini', 'stage:zug');
  await sleep(250);
  check(ws()?.pick === 'zug' && ws()?.stage === 'zug' && (ben.live?.miniSeq ?? 0) > seq0, 'VIP wählt Güterzug → Übung startet frisch auf dem Zug (alle sehen die Wahl)');
  anna.s.emit('vip:mini', 'stage:quatsch');
  await sleep(150);
  check(ws()?.pick === 'zug', 'Unbekannte Bühne wird ignoriert');
  tv.emit('host:vip', 'stage:geruest');
  await sleep(250);
  check(ws()?.pick === 'geruest' && ws()?.stage === 'geruest', 'Laptop wählt Baugerüst (Zahlentaste) → Übung auf dem Gerüst');
  anna.s.emit('vip:continue');
  await sleep(250);
  check(ben.live?.phase === 'mini' && ws()?.stage === 'geruest' && ws()?.choose === false, 'Echtes Spiel startet auf der gewählten Bühne – dort ist die Wahl zu');
  anna.s.emit('vip:mini', 'stage:steg');
  tv.emit('host:vip', 'stage:steg');
  await sleep(200);
  check(ws()?.pick === 'geruest', 'Im echten Spiel ändert niemand mehr die Bühne');
  await new Promise((ok) => tv.emit('host:cmd', 'abort', ok));
  await sleep(150);
  await new Promise((ok) => tv.emit('host:start', 'wackel', ok));
  await sleep(250);
  check(ben.live?.phase === 'intro' && ws()?.pick === 'geruest' && ws()?.stage === 'geruest', 'Nächste Partie: Wahl gilt weiter (Aufwärmrunde schon auf dem Gerüst)');
  anna.s.emit('vip:mini', 'stage:mix');
  await sleep(250);
  check(ws()?.pick === 'mix', 'VIP stellt zurück auf „Alle im Wechsel“');
  await new Promise((ok) => tv.emit('host:cmd', 'abort', ok));
  for (const s of [anna.s, ben.s, tv, tunnel]) s.disconnect();
  ioServer.close();
  httpServer.close();
  await sleep(100);
}

// ================================================================== Ab hier: virtuelle Uhr

let now = 1_000_000;
Date.now = () => now;
type VT = { id: number; at: number; fn: () => void; every?: number };
let vts: VT[] = [];
let vid = 1;
const G = globalThis as unknown as Record<string, unknown>;
G.setTimeout = (fn: () => void, ms?: number) => {
  const t = { id: vid++, at: now + (ms ?? 0), fn };
  vts.push(t);
  return t.id;
};
G.setInterval = (fn: () => void, ms: number) => {
  const t = { id: vid++, at: now + ms, fn, every: ms };
  vts.push(t);
  return t.id;
};
G.clearTimeout = G.clearInterval = (id: number) => {
  vts = vts.filter((t) => t.id !== id);
};
/** Virtuelle Zeit vorspulen (Zeitgeber der Spiele laufen in der richtigen Reihenfolge); `each` nach jedem Zeitgeber */
function advance(ms: number, each?: () => void) {
  const end = now + ms;
  for (;;) {
    let due: VT | null = null;
    for (const t of vts) if (t.at <= end && (!due || t.at < due.at || (t.at === due.at && t.id < due.id))) due = t;
    if (!due) break;
    now = due.at;
    if (due.every) due.at += due.every;
    else vts = vts.filter((t) => t !== due);
    due.fn();
    each?.();
  }
  now = end;
}
// Fester Zufall: jeder Lauf gleich
let seed = 12345;
Math.random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
function newGame(stage: WackelPick, ids = ['a', 'b'], extra: Partial<MiniCtx> = {}, choice: WackelChoice = { stage }) {
  vts = [];
  const results: MiniResult[] = [];
  // Wie der TV: jeder gesendete Stand trägt nur die Effekte der letzten Sekunde – was er dabei sieht, sammeln
  let ref: WackelGame | null = null;
  const seen = new Map<number, WackelFx>();
  const ctx: MiniCtx = {
    onChange() {
      if (ref) for (const f of (ref.snapshot() as { kind: 'wackel'; state: WackelState }).state.fx) seen.set(f.seq, f);
    },
    finish: (r) => results.push(r),
    isConnected: () => true,
    nameOf: (id) => id,
    mode: 'arcade',
    ...extra,
  };
  const game = new WackelGame(ids, ctx, choice);
  ref = game;
  const g = game as any;
  const snap = () => (game.snapshot() as { kind: 'wackel'; state: WackelState }).state;
  const P = (id: string) => g.players.get(id);
  const torso = (id: string) => P(id).doll?.torso.position as { x: number; y: number } | undefined;
  const head = (id: string) => P(id).doll?.head.position as { x: number; y: number } | undefined;
  /** Countdown abwarten, Gefahren erst einmal ruhigstellen, Puppen sich hinstellen lassen */
  const play = (quiet = true) => {
    advance(WACKEL.COUNTDOWN_MS + 50);
    if (quiet) g.nextWindAt = g.nextBridgeAt = g.nextWaveAt = now + 1e9;
    advance(700);
  };
  /** Puppe an eine Stelle setzen (steht dort nach kurzer Zeit) */
  const place = (id: string, x: number, groundY: number) => {
    const d = P(id).doll;
    const dx = x - d.torso.position.x;
    const dy = groundY - WACKEL.STAND_H - d.torso.position.y;
    for (const b of d.parts as Matter.Body[]) {
      Matter.Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
      Matter.Body.setVelocity(b, { x: 0, y: 0 });
    }
  };
  /** Effekte, die der TV zuletzt gesehen hat (so viele wie früher im Ringpuffer jedes Stands) */
  const fx = () => [...seen.values()].slice(-14);
  return { game, g, snap, P, torso, head, play, place, results, fx };
}

// ================================================================== Steg und Kutter wie vorher

console.log('Steg und Kutter verhalten sich wie vorher:');
{
  const t = newGame('steg', ['a', 'b']);
  t.play(false);
  check(t.snap().stage === 'steg' && t.snap().wind === null && t.snap().bridge === null && t.snap().drop.length === 0, 'Holzsteg: kein Wind, keine Brücke, nichts bricht weg');
  const y0 = t.torso('a')!.y;
  t.game.input('a', 'stick', { x: 0, y: 1 });
  advance(800);
  check(!t.snap().players.a.duck && Math.abs(t.torso('a')!.y - y0) < 1.5, `Holzsteg: Stick nach unten duckt nicht (Rumpf ${r1(y0)} → ${r1(t.torso('a')!.y)})`);
  t.game.input('a', 'stick', { x: 0, y: 0 });
  // Welle über die tiefen Planken: Puppe auf der linken Planke wird geschoben
  t.place('a', 56, 214);
  advance(600);
  const xw = t.torso('a')!.x;
  t.g.wave = { x: -50, dir: 1 };
  let waveSeen = false;
  advance(1600, () => (waveSeen ||= !!t.snap().wave));
  const moved = (t.torso('a')?.x ?? 999) - xw;
  check(waveSeen && (moved > 15 || !t.snap().players.a.alive), `Holzsteg: Welle rollt und schiebt (${t.snap().players.a.alive ? `${r1(moved)} px` : 'ins Wasser'})`);
  // Flut im Sudden Death
  t.g.playStart = now - WACKEL.ROUND_MS - 8000;
  advance(400);
  check(t.snap().sudden && t.snap().sea < WACKEL.SEA_Y - 40, `Holzsteg: Sudden Death = Flut (Wasser bei y ${t.snap().sea})`);
  t.game.dispose();

  const k = newGame('kutter', ['a', 'b']);
  k.play(false);
  const tilts = new Set<number>();
  const hooks: number[] = [];
  advance(2600, () => {
    tilts.add(k.snap().tilt);
    hooks.push(k.snap().hook![0]);
  });
  check(k.snap().stage === 'kutter' && tilts.size > 10 && Math.max(...hooks) - Math.min(...hooks) > 100, 'Fischkutter: Deck schaukelt, Kranhaken pendelt quer übers Deck');
  k.game.input('b', 'stick', { x: 0, y: 1 });
  advance(600);
  check(!k.snap().players.b.duck, 'Fischkutter: kein Ducken');
  k.g.playStart = now - WACKEL.ROUND_MS - 6000;
  advance(400);
  check(k.snap().sea < WACKEL.SEA_Y - 30, 'Fischkutter: Sudden Death = Flut');
  k.game.dispose();
}

// ================================================================== Ducken

console.log('Ducken (Stick nach unten) auf Gerüst und Zug:');
for (const id of ['geruest', 'zug'] as const) {
  const t = newGame(id, ['a', 'b']);
  t.play();
  t.game.input('b', 'stick', { x: 0, y: 1 });
  advance(700);
  const hs = t.head('a')!.y;
  const hd = t.head('b')!.y;
  check(t.snap().players.b.duck && !t.snap().players.a.duck && hd - hs >= 10, `${wackelStage(id).name}: geduckt ist der Kopf ${r1(hd - hs)} px tiefer`);
  const x0 = t.torso('b')!.x;
  t.game.input('b', 'stick', { x: 0.25, y: 0.97 });
  advance(1000);
  const crawl = t.torso('b')!.x - x0;
  check(t.snap().players.b.duck && crawl > 2 && crawl < 30, `${wackelStage(id).name}: geduckt kriechen geht langsam (${r1(crawl)} px/s)`);
  t.game.dispose();
}

// ================================================================== Wind

console.log('Baugerüst – Windböen:');
{
  /** Böe auslösen und messen: wie weit werden a (steht still) und b (`bAction` ab Böen-Beginn) während der Böe verschoben? */
  const gust = (bAction: { x: number; y: number } | ((dir: number) => { x: number; y: number })) => {
    const t = newGame('geruest', ['a', 'b']);
    t.play();
    t.place('a', 200, 178);
    t.place('b', 280, 178);
    advance(800);
    t.g.nextWindAt = now;
    advance(50);
    const w0 = t.snap().wind;
    const dir = w0 ? w0[0] : 0;
    const act = typeof bAction === 'function' ? bAction(dir) : bAction;
    if (act.y > 0.5) t.game.input('b', 'stick', act);
    let warnMax = 0;
    let movedInWarn = 0;
    const xa0 = t.torso('a')!.x;
    advance(WACKEL.WIND_WARN_MS - 50, () => {
      const w = t.snap().wind;
      if (w && w[1] > 0) warnMax = Math.max(warnMax, w[1]);
      movedInWarn = Math.max(movedInWarn, Math.abs(t.torso('a')!.x - xa0));
    });
    t.game.input('b', 'stick', act);
    const xa = t.torso('a')!.x;
    const xb = t.torso('b')!.x;
    advance(WACKEL.WIND_MS + 300);
    const da = t.snap().players.a.alive ? (t.torso('a')!.x - xa) * dir : 999;
    const db = t.snap().players.b.alive ? (t.torso('b')!.x - xb) * dir : 999;
    t.game.dispose();
    return { w0, warnMax, movedInWarn, da, db, dir };
  };
  const g1 = gust({ x: 0, y: 1 });
  check(!!g1.w0 && g1.w0[1] >= 1500 && g1.warnMax >= 1500, `Böe wird angekündigt (${g1.w0?.[1]} ms vorher, Richtung ${g1.dir > 0 ? '→' : '←'})`);
  check(g1.movedInWarn < 2, `während der Warnung noch kein Schub (${r1(g1.movedInWarn)} px)`);
  check(g1.da > 40, `Böe schiebt Stehende (${r1(g1.da)} px)`);
  check(g1.db < g1.da * 0.45, `geduckt kaum (${r1(g1.db)} px statt ${r1(g1.da)} px)`);
  const g2 = gust((dir) => ({ x: -dir * 0.6, y: 0 }));
  check(g2.db < g2.da * 0.4, `gegen den Wind laufen hält dagegen (${r1(g2.db)} px statt ${r1(g2.da)} px)`);
  // Oben stärker: a auf dem oberen Brett, b auf dem Hauptdeck – Schub in der ersten Sekunde vergleichen
  const t = newGame('geruest', ['a', 'b']);
  t.play();
  t.place('a', 94, 132);
  t.place('b', 240, 178);
  advance(800);
  const xa = t.torso('a')!.x;
  const xb = t.torso('b')!.x;
  t.g.nextWindAt = now;
  advance(WACKEL.WIND_WARN_MS + 1100);
  const dir = t.snap().wind?.[0] ?? 1;
  const da = (t.torso('a')!.x - xa) * dir;
  const db = (t.torso('b')!.x - xb) * dir;
  check(da > db * 1.15, `oben stärker als auf dem Hauptdeck (${r1(da)} px gegen ${r1(db)} px in 1 s)`);
  t.game.dispose();
}

// ================================================================== Brücke

console.log('Güterzug – Brücken:');
{
  const t = newGame('zug', ['a', 'b', 'c']);
  t.play();
  t.place('a', 290, 172);
  t.place('b', 200, 172);
  t.place('c', 420, 172);
  advance(600);
  t.game.input('b', 'stick', { x: 0, y: 1 });
  advance(600);
  t.g.nextBridgeAt = now;
  advance(50);
  const b0 = t.snap().bridge;
  check(!!b0 && b0[1] >= 1500, `Brücke wird angekündigt (${b0?.[1]} ms vorher)`);
  advance(WACKEL.BRIDGE_WARN_MS - 300);
  check(t.snap().players.a.alive && t.snap().players.c.alive && (t.snap().bridge?.[1] ?? 0) > 0, 'während der Warnung passiert nichts');
  // c springt genau, wenn die Brücke da ist
  let jumped = false;
  advance(2000, () => {
    const br = t.snap().bridge;
    if (!jumped && br && br[1] === 0 && br[0] < 470) {
      jumped = true;
      t.game.input('c', 'btn', { b: 'jump', down: true, x: 0, y: -1 });
    }
  });
  const types = t.fx().map((f) => `${f.type}:${f.id}`);
  check(!t.snap().players.a.alive && types.includes('swept:a') && types.includes('bridge:a'), 'Stehende Puppe wird abgeräumt (raus, aus dem Bild geräumt)');
  check(!t.snap().players.c.alive, 'Springende Puppe wird auch erwischt');
  check(t.snap().players.b.alive && !types.includes('bridge:b'), 'Geduckte Puppe bleibt');
  check(t.snap().bridge === null || t.snap().bridge![0] < 0, 'Brücke ist durch');
  t.game.dispose();
  // Benommen am Boden liegend: bleibt auch
  const u = newGame('zug', ['a', 'b']);
  u.play();
  u.place('a', 300, 172);
  advance(400);
  u.g.stun(u.P('a'), now, 6000, { x: 0, y: 0 }, null);
  advance(1500);
  u.g.nextBridgeAt = now;
  advance(WACKEL.BRIDGE_WARN_MS + 1500);
  check(u.snap().players.a.alive, 'Wer flach liegt, bleibt');
  u.game.dispose();
}

// ================================================================== Abgrund

console.log('Abgrund = raus:');
{
  const t = newGame('geruest', ['a', 'b']);
  t.play();
  // a läuft links vom unteren Brett runter
  t.place('a', 30, 222);
  advance(400);
  t.game.input('a', 'stick', { x: -1, y: 0 });
  advance(3000);
  const types = t.fx().map((f) => `${f.type}:${f.id}`);
  check(!t.snap().players.a.alive && types.includes('sturz:a'), 'Baugerüst: vom Brett gelaufen → Sturz in die Tiefe, raus');
  check(t.snap().sea === WACKEL.SEA_Y, 'kein Wasser');
  t.game.dispose();
  const z = newGame('zug', ['a', 'b', 'c']);
  z.play();
  // a steht knapp vor der Lücke zwischen Waggon 2 und 3 und läuft hinein
  z.place('a', 138, 172);
  advance(400);
  z.game.input('a', 'stick', { x: 1, y: 0 });
  advance(500);
  z.game.input('a', 'stick', { x: 0, y: 0 });
  advance(2000);
  const zt = z.fx().map((f) => `${f.type}:${f.id}`);
  const fell = !z.snap().players.a.alive && zt.includes('sturz:a');
  const crossed = z.snap().players.a.alive && z.torso('a')!.x > 168;
  check(fell || crossed, `Güterzug: in die Lücke gelaufen → ${fell ? 'runtergefallen, raus' : 'drübergestolpert (Lücke ist schmal)'}`);
  z.place('b', 159, 140);
  advance(1500);
  check(!z.snap().players.b.alive && z.fx().some((f) => f.type === 'sturz' && f.id === 'b'), 'Güterzug: genau über der Lücke → fällt runter, raus');
  z.game.dispose();
}

// ================================================================== Sudden Death

console.log('Sudden Death auf jeder Bühne:');
for (const st of WACKEL_STAGES) {
  const t = newGame(st.id, ['a', 'b']);
  advance(WACKEL.COUNTDOWN_MS + 100);
  // gleich bis kurz vor den Sudden Death springen (die Puppen stehen still)
  t.g.playStart = now - WACKEL.ROUND_MS + 200;
  if (st.hazard === 'wind') t.g.nextWindAt = now + 1e9;
  if (st.hazard === 'bridge') t.g.nextBridgeAt = now + 1e9;
  // Puppen bleiben drin: auf Gerüst/Zug geduckt in der Mitte der sicheren Plattform (wird jede Sekunde nachgestellt)
  const keep = st.fallY !== undefined;
  const safe = st.platforms.find((_, i) => !st.collapse?.order.includes(i))!;
  let lastPlace = 0;
  if (keep) for (const id of ['a', 'b']) t.game.input(id, 'stick', { x: 0, y: 1 });
  let gusts = 0;
  let bridges = 0;
  let lastWind: unknown = null;
  let lastBridge: unknown = null;
  let minSea = WACKEL.SEA_Y;
  let maxDx = 0;
  let maxDy = 0;
  let offs = 0;
  let over = false;
  advance(WACKEL.ROUND_CAP_MS - WACKEL.ROUND_MS + 1500, () => {
    if (keep && now - lastPlace > 500 && t.snap().sub === 'play') {
      lastPlace = now;
      ([['a', 0.4], ['b', 0.6]] as const).forEach(([id, f]) => {
        const x = safe.x + safe.w * f;
        if (t.torso(id) && Math.abs(t.torso(id)!.x - x) > 30) t.place(id, x, safe.y);
      });
    }
    const s = t.snap();
    if (s.wind && !lastWind) gusts++;
    if (s.bridge && !lastBridge) bridges++;
    lastWind = s.wind;
    lastBridge = s.bridge;
    minSea = Math.min(minSea, s.sea);
    for (const d of s.drop) {
      maxDx = Math.min(maxDx, d.dx);
      maxDy = Math.max(maxDy, d.dy);
    }
    offs = t.g.platBodies.filter((p: { off?: boolean }) => p.off).length;
    if (s.sub !== 'play') over = true;
  });
  if (keep) check(t.snap().players.a.alive || t.snap().players.b.alive, `${st.name}: geduckt in der Mitte übersteht man den Sudden Death`);
  const sd = (WACKEL.ROUND_CAP_MS - WACKEL.ROUND_MS) / 1000;
  if (st.fallY === undefined) check(minSea < WACKEL.SEA_Y - 50, `${st.name}: Wasser steigt (bis y ${r1(minSea)})`);
  else check(minSea === WACKEL.SEA_Y, `${st.name}: keine Flut`);
  if (st.hazard === 'wind') {
    check(gusts >= 4, `${st.name}: Böen häufiger (${gusts} in ${sd} s)`);
    check(offs === st.collapse!.order.length && maxDy > 100, `${st.name}: alle ${offs} vorgesehenen Bretter brechen weg und fallen`);
  }
  if (st.hazard === 'bridge') {
    check(bridges >= 4, `${st.name}: Brücken häufiger (${bridges} in ${sd} s)`);
    check(offs === st.collapse!.order.length && maxDx < -150, `${st.name}: ${offs} Waggons abgekoppelt, rollen nach hinten weg (${maxDx} px)`);
  }
  check(over, `${st.name}: Runde endet spätestens nach ${WACKEL.ROUND_CAP_MS / 1000} s`);
  t.game.dispose();
}
{
  // Bretter brechen mit Vorwarnung; wer drauf steht, fällt
  const t = newGame('geruest', ['a', 'b']);
  t.play();
  t.place('a', 60, 222);
  advance(500);
  t.g.playStart = now - WACKEL.ROUND_MS - 10;
  t.g.nextWindAt = now + 1e9;
  advance(WACKEL.WIND_WARN_MS + 2600);
  const d = t.snap().drop[0];
  check(!!d && d.i === 1, 'Baugerüst: zuerst bricht das untere linke Brett');
  let warned = 0;
  advance(4000, () => {
    const x = t.snap().drop[0];
    if (x && x.warn > 0) warned = Math.max(warned, x.warn);
  });
  check(!t.snap().players.a.alive && t.fx().some((f) => f.type === 'break'), 'wer darauf stand, stürzt mit ab');
  t.game.dispose();
  // Waggon abgekoppelt: wer draufsteht, fährt mit nach hinten
  const z = newGame('zug', ['a', 'b']);
  z.play();
  z.place('a', 60, 172);
  advance(500);
  z.g.playStart = now - WACKEL.ROUND_MS - 10;
  z.g.nextBridgeAt = now + 1e9;
  advance(WACKEL.DROP_WARN_MS + 3300);
  const w = z.snap().drop[0];
  check(!!w && w.i === 0 && w.dx < 0 && (!z.snap().players.a.alive || z.torso('a')!.x < 60), `Güterzug: hinterer Waggon abgekoppelt, nimmt mit (${w?.dx} px)`);
  z.game.dispose();
}

// ================================================================== Bühnenwahl (Spiel)

console.log('Bühnenwahl im Spiel:');
{
  const choice: WackelChoice = { stage: 'mix' };
  const p = newGame('mix', ['a', 'b'], { practice: true }, choice);
  check(p.snap().choose && p.snap().pick === 'mix', 'Aufwärmrunde: Wahl offen, Standard „Alle im Wechsel“');
  p.game.vipAction?.('stage:zug');
  check(choice.stage === 'zug' && p.results.length === 1, 'Wahl landet im Raum-Objekt, Übung wird neu gestartet (finish in der Übung)');
  p.game.dispose();
  const q = newGame('zug', ['a', 'b'], { practice: true }, choice);
  check(q.snap().stage === 'zug' && q.snap().pick === 'zug', 'Neue Übung steht auf dem Güterzug');
  q.game.dispose();
  // Echtes Spiel: alle Runden auf der Bühne, Wahl zu
  const r = newGame('zug', ['a', 'b'], {}, choice);
  const stages = new Set<WackelStageId>();
  for (let i = 0; i < 4; i++) {
    r.g.startRound();
    stages.add(r.snap().stage);
  }
  r.game.vipAction?.('stage:steg');
  check([...stages].join() === 'zug' && !r.snap().choose && choice.stage === 'zug', 'Echtes Spiel: jede Runde auf dem Güterzug, keine Wahl mehr');
  r.game.dispose();
  // „Nochmal“ / nächste Partie mit demselben Raum-Objekt
  const r2 = newGame('zug', ['a', 'b'], {}, choice);
  check(r2.snap().stage === 'zug', 'Nächste Partie: Wahl gilt weiter');
  r2.game.dispose();
  // Alle im Wechsel
  const m = newGame('mix', ['a', 'b']);
  const seen: WackelStageId[] = [m.snap().stage];
  for (let i = 0; i < 4; i++) {
    m.g.startRound();
    seen.push(m.snap().stage);
  }
  check(new Set(seen.slice(0, 4)).size === 4 && seen[4] === seen[0], `„Alle im Wechsel“ rotiert über alle vier (${seen.join(' → ')})`);
  m.game.dispose();
  // Ungültiges und Erzwungenes
  const n = newGame('mix', ['a', 'b'], { practice: true });
  n.game.vipAction?.('stage:mond');
  n.game.vipAction?.('weiter');
  check(n.results.length === 0 && n.snap().pick === 'mix', 'Unbekannte Aktionen werden ignoriert');
  n.game.dispose();
  process.env.WACKEL_STAGE = 'kutter';
  const f = newGame('zug', ['a', 'b'], { practice: true });
  f.game.vipAction?.('stage:steg');
  const fs = new Set<string>([f.snap().stage]);
  for (let i = 0; i < 3; i++) {
    f.g.startRound();
    fs.add(f.snap().stage);
  }
  check([...fs].join() === 'kutter' && !f.snap().choose && f.results.length === 0, 'WACKEL_STAGE=kutter erzwingt den Kutter (Wahl gesperrt)');
  f.game.dispose();
  delete process.env.WACKEL_STAGE;
}

// ================================================================== Dauerlauf mit Bots

console.log('Dauerlauf mit Bots (virtuelle Uhr):');
for (const st of WACKEL_STAGES) {
  for (const n of [2, 8]) {
    const ids = Array.from({ length: n }, (_, i) => `bot${i}`);
    const t = newGame(st.id, ids);
    const bots = ids.map((id) => ({ id, send: (action: string, payload?: unknown) => t.game.input(id, action, payload) }));
    const t0 = now;
    let bad = false;
    let firstOut: number[] = [];
    let roundStart = 0;
    let roundSeen = 0;
    let firstDone = false;
    /** Ohne Treffer/Griff der anderen in den ersten 5 s einer Runde runtergefallen */
    let selfEarly = 0;
    const causes: Record<string, number> = {};
    let fxSeen = 0;
    while (!t.results.length && now - t0 < 10 * 60_000) {
      advance(40, () => {
        const s = t.snap();
        if (s.round !== roundSeen) {
          roundSeen = s.round;
          firstDone = false;
        }
        if (s.sub === 'play' && !roundStart) roundStart = now;
        if (s.sub !== 'play') roundStart = 0;
        for (const f of s.fx) {
          if (f.seq <= fxSeen) continue;
          fxSeen = f.seq;
          if (f.type === 'platsch' || f.type === 'sturz' || f.type === 'swept') {
            causes[f.type] = (causes[f.type] ?? 0) + 1;
            const p = t.P(f.id!);
            if (roundStart && now - roundStart < 5000 && !(p.lastHitBy && now - p.lastHitAt < WACKEL.CREDIT_MS)) selfEarly++;
            if (!firstDone && roundStart) {
              firstDone = true;
              firstOut.push(now - roundStart);
            }
          }
          if (f.type === 'bridge' || f.type === 'break') causes[f.type] = (causes[f.type] ?? 0) + 1;
        }
        for (const b of bots) wackelBot(b, s);
        for (const p of Object.values(s.players)) if (p.parts.some((v) => !Number.isFinite(v))) bad = true;
      });
    }
    const r = t.results[0];
    firstOut = firstOut.sort((a, b) => a - b);
    const median = firstOut.length ? firstOut[Math.floor(firstOut.length / 2)] : 0;
    const ok = !!r && r.groups.flat().sort().join() === [...ids].sort().join() && !bad;
    check(
      ok && selfEarly <= 3 && median > 1000,
      `${st.name}, ${n} Bots: endet nach ${r1((now - t0) / 60000)} min, ${t.snap().round} Runden, erster Sturz im Mittel nach ${r1(median / 1000)} s, ${selfEarly}× in den ersten 5 s ohne Fremdeinwirkung (${Object.entries(causes).map(([k, v]) => `${k} ${v}`).join(', ')})`,
    );
    t.game.dispose();
  }
}

console.log(failed ? `\n${failed} FEHLER` : '\nAlles ok');
process.exit(failed ? 1 : 0);
