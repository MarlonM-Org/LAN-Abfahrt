/**
 * Tests ohne Browser für die U-Boot-Jagd (`server/uboot.ts`, `shared/uboot.ts`): Positionen nie im öffentlichen
 * Snapshot, private Sicht pro Spieler, Trägheit, Lärm → Blips und Wellenringe, Ping (genau orten, selbst laut,
 * Abklingzeit), Torpedo (Treffer, Fels, Reichweite, Nachladen, Zielen per Stick), Versenken + Wrack, Ende und
 * Platzierung, Aufwärmrunde ohne Ende mit Wiedereinstieg, Gnadenfrist, Wetten, Suchschiff, Dauerlauf 8 Spieler.
 * Aufruf: `npm run test:uboot`
 */
import { UbootGame } from '../server/uboot';
import { ubootBot } from '../server/ubootbot';
import type { PrivateState } from '../shared/types';
import { type MiniCtx, type MiniResult, OFFLINE_OUT_MS, PRACTICE_RESPAWN_MS } from '../server/minigame';
import { UBOOT, type UbootPrivate, type UbootState, ubootAim, ubootMap, ubootNoise, ubootRockAt, ubootSpawns } from '../shared/uboot';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};

// Virtuelle Uhr: das Spiel liest Date.now(), die Ticks rufen wir selbst auf
let now = 1_000_000;
Date.now = () => now;

/* eslint-disable @typescript-eslint/no-explicit-any */
function newGame(ids: string[], extra: Partial<MiniCtx> = {}) {
  const results: MiniResult[] = [];
  const logs: string[] = [];
  const ctx: MiniCtx = {
    onChange() {},
    finish: (r) => results.push(r),
    isConnected: () => true,
    nameOf: (id) => id,
    mode: 'arcade',
    log: (type) => logs.push(type),
    ...extra,
  };
  const game = new UbootGame(ids, ctx);
  const g = game as any;
  g.timers.clear();
  // Leere Karte (Felsen nur, wo ein Test sie braucht)
  g.map = { w: 460, h: 220, rocks: [] };
  const start = () => {
    now += UBOOT.COUNTDOWN_MS;
    g.start();
  };
  const step = (n = 1) => {
    for (let k = 0; k < n; k++) {
      now += UBOOT.TICK_MS;
      g.tick(now, UBOOT.TICK_MS / 1000);
    }
  };
  /** Zeit vergehen lassen, inklusive Timer, die das Spiel inzwischen angelegt hat (Respawn, Ende) */
  const run = (ms: number) => {
    const end = now + ms;
    while (now < end) {
      step(1);
      flushTimers();
    }
  };
  // Timer des Spiels von Hand abarbeiten (setTimeout läuft ja nicht mit der virtuellen Uhr)
  const pending: { at: number; fn: () => void }[] = [];
  g.timers.later = (ms: number, fn: () => void) => pending.push({ at: now + ms, fn });
  g.timers.every = () => {};
  const flushTimers = () => {
    for (const p of [...pending]) {
      if (p.at > now) continue;
      pending.splice(pending.indexOf(p), 1);
      p.fn();
    }
  };
  const B = (id: string) => g.boats.get(id);
  const place = (id: string, x: number, y: number, hDeg = 0) => Object.assign(B(id), { x, y, h: (hDeg * Math.PI) / 180, v: 0, w: 0 });
  const snap = () => (game.snapshot() as { kind: 'uboot'; state: UbootState }).state;
  const priv = (id: string) => (game.privateFor(id) as { kind: 'uboot'; state: UbootPrivate } | null)?.state ?? null;
  return { game, g, start, step, run, flushTimers, B, place, snap, priv, results, logs };
}

console.log('Karte:');
{
  const m = ubootMap(1234, 8);
  check(m === ubootMap(1234, 8), 'gleicher Seed → gleiche Karte (TV, Handy, Bots rechnen sie selbst aus)');
  check(m.rocks.length >= 6 && m.w === 460, `${m.rocks.length} Felsen auf ${m.w} × ${m.h}`);
  check(ubootMap(1234, 2).w < m.w, 'zu zweit kleinere Karte');
  const sp = ubootSpawns(m, 8);
  const minGap = Math.min(...sp.flatMap((a, i) => sp.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
  check(sp.every((p) => !ubootRockAt(m, p.x, p.y, 10)), 'Startplätze frei von Felsen');
  check(minGap > 60, `8 Startplätze weit auseinander (≥ ${minGap.toFixed(0)})`);
}

console.log('Geheim: öffentlicher Snapshot ohne Positionen, private Sicht pro Spieler:');
{
  const t = newGame(['a', 'b', 'c']);
  t.start();
  t.place('a', 100, 100);
  t.place('b', 300, 120);
  t.place('c', 200, 60);
  t.step(2);
  const s = t.snap();
  const keys = new Set(Object.values(s.players).flatMap((p) => Object.keys(p)));
  check(['x', 'y', 'h', 'a', 'v'].every((k) => !keys.has(k)), `Spieler im Snapshot nur mit ${[...keys].join(', ')}`);
  const json = JSON.stringify(s);
  check(!json.includes('"x":100') && !json.includes('"x":300'), 'keine Boot-Koordinate im öffentlichen JSON');
  const pa = t.priv('a')!;
  check(pa.x === 100 && pa.y === 100, 'a sieht sein eigenes Boot');
  check(pa.contacts.length === 0, 'leise Boote: a sieht noch niemanden');
  check(!JSON.stringify(pa).includes('"x":300'), 'a kennt die Position von b nicht');
  check(t.priv('zuschauer') === null, 'Nicht-Mitspieler bekommen keine private Sicht');
  t.game.dispose();
}

console.log('Trägheit:');
{
  const t = newGame(['a']);
  t.start();
  t.place('a', 60, 110, 0);
  t.game.input('a', 'stick', { x: 1, y: 0 });
  t.step(20);
  const v1 = t.B('a').v;
  check(v1 < UBOOT.MAX_SPEED * 0.3, `nach 1 s Vollgas erst ${((v1 / UBOOT.MAX_SPEED) * 100).toFixed(0)} % Fahrt`);
  t.step(120);
  check(t.B('a').v > UBOOT.MAX_SPEED * 0.97, 'nach 7 s volle Fahrt');
  t.game.input('a', 'stick', { x: 0, y: 0 });
  t.step(20);
  check(t.B('a').v > UBOOT.MAX_SPEED * 0.7, `Stick los: läuft weiter aus (${((t.B('a').v / UBOOT.MAX_SPEED) * 100).toFixed(0)} % nach 1 s)`);
  t.step(140);
  check(t.B('a').v === 0, 'irgendwann steht es');
  const a = t.B('a');
  a.x = 200;
  a.y = 110;
  a.h = 0;
  a.v = UBOOT.MAX_SPEED;
  t.game.input('a', 'stick', { x: -1, y: 0 });
  t.step(20);
  const turned = Math.abs((a.h * 180) / Math.PI);
  check(turned > 10 && turned < 60, `Wende auf Gegenkurs: nach 1 s erst ${turned.toFixed(0)}° gedreht`);
  t.step(120);
  check(Math.abs(Math.abs(a.h) - Math.PI) < 0.1, 'nach 7 s auf Gegenkurs');
  t.game.dispose();
}

console.log('Felsen und Rand:');
{
  const t = newGame(['a', 'b']);
  t.g.map = { w: 460, h: 220, rocks: [{ x: 200, y: 110, r: 12 }] };
  t.start();
  t.place('b', 400, 30);
  t.place('a', 150, 110, 0);
  t.B('a').v = UBOOT.MAX_SPEED;
  t.game.input('a', 'stick', { x: 1, y: 0 });
  t.step(60);
  const a = t.B('a');
  check(Math.hypot(a.x - 200, a.y - 110) >= 12 + UBOOT.R - 0.01 && a.x < 184 && a.v <= UBOOT.MAX_SPEED * 0.1 + 0.01, `frontal auf den Fels: bleibt davor stehen (v ${a.v.toFixed(1)})`);
  check(t.snap().fx.some((f) => f.k === 'bump'), 'Rumms ist an der Oberfläche zu sehen');
  t.place('a', 150, 100, 0);
  a.v = UBOOT.MAX_SPEED;
  t.step(120);
  check(a.x > 215 && a.v > UBOOT.MAX_SPEED * 0.5, `schräg gestreift: rutscht daran vorbei (x ${a.x.toFixed(0)})`);
  t.place('a', 440, 60, 0);
  a.v = UBOOT.MAX_SPEED;
  t.step(40);
  check(a.x <= 460 - UBOOT.R + 1e-9 && a.v < 3, 'Rand: kommt nicht raus, drückt nur gedrosselt dagegen');
  t.game.dispose();
}

console.log('Lärm: Blips am Sonar, Wellenringe am TV:');
{
  check(ubootNoise(UBOOT.MAX_SPEED * UBOOT.QUIET) === 0 && ubootNoise(UBOOT.MAX_SPEED) === 1, 'Schleichfahrt leise, Vollgas laut');
  const t = newGame(['a', 'b']);
  t.g.rnd = () => 0.3;
  t.start();
  t.place('a', 100, 110);
  t.place('b', 220, 110);
  // b schleicht: niemand hört ihn
  t.B('b').v = UBOOT.MAX_SPEED * 0.4;
  t.game.input('b', 'stick', { x: 0, y: -0.4 });
  t.step(60);
  check(t.priv('a')!.contacts.length === 0, 'Schleichfahrt in 120 Abstand: kein Blip');
  check(!t.snap().fx.some((f) => f.k === 'wake'), 'Schleichfahrt: keine Wellenringe am TV');
  // b fährt Vollgas
  const b = t.B('b');
  Object.assign(b, { x: 220, y: 110, h: -Math.PI / 2, v: UBOOT.MAX_SPEED });
  t.game.input('b', 'stick', { x: 0, y: 1 });
  b.h = Math.PI / 2;
  t.step(30);
  const cs = t.priv('a')!.contacts.filter((c) => c.k === 'noise');
  check(cs.length > 0, `Vollgas: a hört b (${cs.length} Blips)`);
  const bx = t.B('b').x;
  const by = t.B('b').y;
  check(cs.every((c) => Math.hypot(c.x - bx, c.y - by) < 40), 'Blips ungefähr dort, wo b fährt');
  const wakes = t.snap().fx.filter((f) => f.k === 'wake');
  check(wakes.length > 0, `Vollgas: Wellenringe am TV (${wakes.length})`);
  check(wakes.every((f) => Math.hypot(f.x - bx, f.y - by) < UBOOT.WAKE_JITTER + 30), 'Wellenringe in der Nähe von b');
  check(t.priv('b')!.noise > 0.9, 'b sieht seinen Lärm');
  t.game.dispose();
}

console.log('Ping:');
{
  const t = newGame(['a', 'b', 'c']);
  t.start();
  t.place('a', 100, 110);
  t.place('b', 250, 110);
  t.place('c', 440, 200);
  t.game.input('a', 'ping', null);
  t.step(1);
  const pa = t.priv('a')!;
  const pings = pa.contacts.filter((c) => c.k === 'ping');
  check(pings.length === 1 && Math.abs(pings[0].x - 250) < 0.5 && Math.abs(pings[0].y - 110) < 0.5, 'a ortet b genau');
  check(!pings.some((c) => c.x > 400), `c außerhalb der Reichweite (${UBOOT.PING_RANGE}) bleibt unsichtbar`);
  check(t.priv('b')!.contacts.some((c) => c.k === 'pinger' && Math.hypot(c.x - 100, c.y - 110) < 6), 'b sieht den Pingenden');
  check(t.priv('c')!.contacts.some((c) => c.k === 'pinger'), 'auch c (weit weg) hört den Ping');
  check(t.priv('b')!.fx.some((f) => f.k === 'geortet') && !t.priv('c')!.fx.some((f) => f.k === 'geortet'), 'b bekommt „Geortet!“, c nicht');
  check(t.snap().fx.some((f) => f.k === 'ping' && Math.hypot(f.x - 100, f.y - 110) < 5), 'TV zeigt einen deutlichen Ring beim Pingenden');
  check(pa.ping > UBOOT.PING_CD_MS - 200 && pa.pingAge >= 0, 'Abklingzeit läuft');
  t.game.input('a', 'ping', null);
  t.step(1);
  check(t.priv('a')!.contacts.filter((c) => c.k === 'ping').length === 1, 'zweiter Ping während der Abklingzeit geht nicht');
  t.run(UBOOT.PING_MS + 200);
  check(!t.priv('a')!.contacts.some((c) => c.k === 'ping'), 'Ping-Kontakte verblassen');
  t.game.dispose();
}

console.log('Torpedo:');
{
  const t = newGame(['a', 'b']);
  t.start();
  t.place('a', 100, 110, 0);
  t.place('b', 200, 112, 90);
  t.game.input('a', 'torpedo', null);
  t.step(1);
  check(t.snap().torps.length === 1, 'Torpedo läuft (TV sieht ihn als Blasenspur)');
  check(t.priv('a')!.torps.some((x) => x.own) && t.priv('a')!.torp > UBOOT.TORP_RELOAD_MS - 200, 'a sieht seinen Torpedo, Rohr lädt nach');
  t.game.input('a', 'torpedo', null);
  t.step(1);
  check(t.snap().torps.length === 1, 'kein zweiter Schuss beim Nachladen');
  check(t.priv('a')!.noise === 1, 'Abschuss ist laut');
  t.run(2500);
  check(t.B('b').hp === UBOOT.HP - 1, `Treffer: b hat noch ${t.B('b').hp} Rumpf`);
  check(t.priv('b')!.fx.some((f) => f.k === 'hit') && t.priv('a')!.fx.some((f) => f.k === 'treffer'), 'Rückmeldung: b „Getroffen!“, a „Treffer!“');
  const boom = t.snap().fx.find((f) => f.k === 'boom');
  check(!!boom && boom.s === 1, 'TV: Explosion mit Treffer');
  check(t.snap().torps.length === 0 && t.B('a').hits === 1, 'Torpedo weg, Treffer gezählt');
  t.run(UBOOT.TORP_RELOAD_MS);
  // Zielen: Stick 30° nach unten → Torpedo läuft schräg
  t.place('a', 100, 110, 0);
  t.game.input('a', 'stick', { x: Math.cos(0.5), y: Math.sin(0.5) });
  t.game.input('a', 'torpedo', null);
  t.step(1);
  const tp = t.g.torps[0];
  check(!!tp && Math.abs(Math.atan2(tp.dy, tp.dx) - ubootAim(t.B('a').h, Math.cos(0.5), Math.sin(0.5))) < 0.01 && Math.atan2(tp.dy, tp.dx) > 0.4, 'Stick zielt (±35° um den Kurs)');
  check(Math.abs(ubootAim(0, -1, 0)) <= UBOOT.AIM_MAX + 1e-9, 'nach hinten geht nicht – höchstens ±35°');
  t.game.dispose();
}

console.log('Torpedo an Fels und Reichweite:');
{
  const t = newGame(['a', 'b']);
  t.g.map = { w: 460, h: 220, rocks: [{ x: 160, y: 110, r: 10 }] };
  t.start();
  t.place('a', 100, 110, 0);
  t.place('b', 190, 110, 90);
  t.game.input('a', 'torpedo', null);
  t.run(1500);
  const boom = t.snap().fx.find((f) => f.k === 'boom');
  check(!!boom && Math.abs(boom.x - 150) < 4 && boom.s === 0, `explodiert am Fels (x ${boom?.x}) – daneben`);
  check(t.B('b').hp === UBOOT.HP && t.priv('a')!.fx.some((f) => f.k === 'daneben'), 'b hinter dem Fels bleibt heil, a: „Daneben“');
  const t2 = newGame(['a', 'b']);
  t2.start();
  t2.place('a', 20, 20, 0);
  t2.place('b', 400, 200, 0);
  t2.game.input('a', 'torpedo', null);
  t2.run(5000);
  const b2 = t2.snap().fx.find((f) => f.k === 'boom');
  check(!!b2 && Math.abs(b2.x - (20 + UBOOT.R + 2 + UBOOT.TORP_RANGE)) < 4, `explodiert am Ende der Reichweite (x ${b2?.x})`);
  t.game.dispose();
  t2.game.dispose();
}

console.log('Versenkt, Wrack, Ende:');
{
  const t = newGame(['a', 'b']);
  t.start();
  t.place('a', 100, 110, 0);
  t.place('b', 200, 110, 90);
  for (let k = 0; k < 2; k++) {
    t.place('a', 100, 110, 0);
    t.game.input('a', 'stick', { x: 0, y: 0 });
    t.game.input('a', 'torpedo', null);
    t.run(UBOOT.TORP_RELOAD_MS + 100);
    if (t.g.sub === 'over') break;
  }
  const s = t.snap();
  check(!s.players.b.alive && s.players.a.kills === 1, 'b versenkt, a hat einen versenkt');
  const w = s.wrecks.find((x) => x.id === 'b');
  check(!!w && Math.abs(w.x - 200) < 2 && w.by === 'a', 'Wrack taucht an b’s Stelle auf (öffentlich)');
  check(s.fx.some((f) => f.k === 'sink'), 'TV-Effekt „sink“');
  check(t.priv('a')!.fx.some((f) => f.k === 'versenkt'), 'a: „Versenkt!“');
  check(t.priv('b')!.alive === false && t.priv('b')!.contacts.length === 0 && t.priv('b')!.sunkBy === 'a', 'b sieht als Versenkter keine Kontakte mehr');
  check(s.sub === 'over' && s.winner === 'a', 'nur noch einer taucht → Ende, a gewinnt');
  check(!!s.reveal?.some((r) => r.id === 'a'), 'am Ende tauchen die Überlebenden auf');
  check(t.logs.includes('ko'), 'K.O. fürs Protokoll des Abends');
  t.run(UBOOT.END_MS + 100);
  check(t.results.length === 1 && t.results[0].groups[0][0] === 'a' && t.results[0].groups[1][0] === 'b', 'Ergebnis: a vor b');
  t.game.dispose();
}

console.log('Platzierung nach Ausscheiden, dann Rumpf:');
{
  const t = newGame(['a', 'b', 'c', 'd']);
  t.start();
  ['a', 'b', 'c', 'd'].forEach((id, i) => t.place(id, 60 + i * 110, 110));
  (t.g as any).sink(t.B('c'), 'a', now);
  t.step(10);
  (t.g as any).sink(t.B('b'), 'd', now);
  t.B('d').hp = 1;
  t.run(UBOOT.GAME_MS);
  const s = t.snap();
  check(s.sub === 'over', 'Zeit um → Ende');
  t.run(UBOOT.END_MS + 100);
  const g = t.results[0]?.groups ?? [];
  check(JSON.stringify(g) === JSON.stringify([['a'], ['d'], ['b'], ['c']]), `Reihenfolge a (2 Rumpf), d (1), b, c: ${JSON.stringify(g)}`);
  // Details als Symbol + Zahl: ❤ Rumpf übrig bzw. 💀 gesunken
  check(/^❤2\/2/.test(t.results[0]?.details.a ?? '') && /^💀/.test(t.results[0]?.details.c ?? ''), `Details: „${t.results[0]?.details.a}“ / „${t.results[0]?.details.c}“`);
  t.game.dispose();
}

console.log('Aufwärmrunde:');
{
  const t = newGame(['a', 'b'], { practice: true });
  t.start();
  check(t.snap().endsIn === 0, 'kein Zeitlimit');
  t.place('a', 100, 110);
  t.place('b', 300, 110);
  (t.g as any).sink(t.B('b'), 'a', now);
  t.step(1);
  check(t.snap().sub === 'play' && t.snap().wrecks.length === 1, 'versenkt, aber kein Ende');
  t.run(PRACTICE_RESPAWN_MS + 200);
  check(t.B('b').alive && t.B('b').hp === UBOOT.HP && t.snap().wrecks.length === 0, 'nach 1,5 s wieder abgetaucht, Wrack weg');
  t.run(UBOOT.GAME_MS + 5000);
  check(t.snap().sub === 'play' && !t.results.length && !t.snap().final, 'läuft auch nach 2:30 weiter, kein Suchschiff');
  check(t.game.input('b', 'bet', { on: 'a' }) === undefined && !t.snap().spectator?.open, 'keine Wetten');
  t.game.dispose();
}

console.log('Gnadenfrist bei Verbindungsabbruch:');
{
  let off = 0;
  const t = newGame(['a', 'b', 'c'], { isConnected: (id) => id !== 'b' || !off, offlineMs: (id) => (id === 'b' && off ? now - off : 0) });
  t.start();
  t.place('a', 100, 110, 0);
  t.place('b', 200, 110, 0);
  t.place('c', 400, 50, 0);
  t.B('b').v = UBOOT.MAX_SPEED;
  t.game.input('b', 'stick', { x: 1, y: 0 });
  off = now;
  t.step(1);
  const x0 = t.B('b').x;
  t.step(20);
  check(t.B('b').x === x0 && t.snap().players.b.away === true, 'eingefroren (TV/Handy: away)');
  t.game.input('a', 'torpedo', null);
  t.run(2500);
  check(t.B('b').hp === UBOOT.HP, 'unverwundbar, Torpedo fliegt durch');
  t.run(OFFLINE_OUT_MS);
  check(!t.B('b').alive && t.snap().wrecks.some((w) => w.id === 'b' && w.by === null), 'nach 15 s ohne Verbindung versenkt');
  const t2 = newGame(['a', 'b', 'c'], { isGone: (id) => id === 'c' });
  t2.start();
  t2.game.playerDisconnected('c');
  check(!t2.B('c').alive, 'vom VIP entfernt → sofort raus');
  t.game.dispose();
  t2.game.dispose();
}

console.log('Wetten der Versenkten:');
{
  const t = newGame(['a', 'b', 'c']);
  t.start();
  ['a', 'b', 'c'].forEach((id, i) => t.place(id, 60 + i * 150, 110));
  (t.g as any).sink(t.B('c'), 'a', now);
  t.step(1);
  t.game.input('a', 'bet', { on: 'b' });
  t.game.input('c', 'bet', { on: 'a' });
  const sp = t.snap().spectator!;
  check(sp.bets.c === 'a' && !sp.bets.a, 'nur Versenkte wetten');
  (t.g as any).sink(t.B('b'), 'a', now);
  t.step(1);
  t.run(UBOOT.END_MS + 100);
  check(t.results[0]?.details.c.includes('🎲 +1'), 'richtig getippt: +1');
  t.game.dispose();
}

console.log('Schlussphase: Suchschiff:');
{
  const t = newGame(['a', 'b']);
  t.start();
  t.place('a', 60, 110);
  t.place('b', 400, 110);
  t.run(UBOOT.GAME_MS - UBOOT.FINAL_MS - 500);
  check(!t.snap().final && !t.priv('a')!.contacts.length, 'vorher: nichts');
  t.run(1000);
  check(t.snap().final && t.snap().buoys === 1, 'letzte 40 s: Suchschiff ortet');
  check(t.priv('a')!.contacts.some((c) => c.k === 'buoy' && Math.hypot(c.x - 400, c.y - 110) < 12) && t.priv('a')!.fx.some((f) => f.k === 'suchschiff'), 'a sieht b (ungefähr)');
  t.game.dispose();
}

console.log('Dauerlauf (8 Spieler, Zufallseingaben, echte Karte):');
for (const n of [2, 8]) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const t = newGame(ids);
  t.g.map = ubootMap(t.g.seed, n);
  const sp = ubootSpawns(t.g.map, n);
  ids.forEach((id, i) => t.place(id, sp[i].x, sp[i].y, Math.random() * 360));
  t.start();
  let bad = 0;
  let maxTorps = 0;
  let leak = 0;
  for (let k = 0; k < Math.ceil((UBOOT.GAME_MS + UBOOT.END_MS) / UBOOT.TICK_MS) + 10 && !t.results.length; k++) {
    for (const id of ids) {
      if (Math.random() < 0.1) t.game.input(id, 'stick', { x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 });
      if (Math.random() < 0.03) t.game.input(id, 'torpedo', null);
      if (Math.random() < 0.01) t.game.input(id, 'ping', null);
    }
    t.step(1);
    t.flushTimers();
    for (const b of t.g.boats.values()) {
      if (![b.x, b.y, b.h, b.v, b.w].every(Number.isFinite)) bad++;
      if (b.alive && ubootRockAt(t.g.map, b.x, b.y, UBOOT.R - 0.5)) bad++;
    }
    maxTorps = Math.max(maxTorps, t.g.torps.length);
    if (k % 40 === 0) {
      const s = t.snap();
      for (const p of Object.values(s.players)) if ('x' in p || 'y' in p) leak++;
      for (const id of ids) {
        const p = t.priv(id)!;
        if (![p.x, p.y, p.h, p.v, ...p.contacts.flatMap((c) => [c.x, c.y])].every(Number.isFinite)) bad++;
      }
    }
  }
  check(bad === 0, `${n} Spieler: keine kaputten Zahlen, niemand steckt im Fels`);
  check(leak === 0, `${n} Spieler: nie Positionen im öffentlichen Snapshot`);
  check(t.results.length === 1, `${n} Spieler: Spiel endet (höchstens ${maxTorps} Torpedos gleichzeitig)`);
  check((t.results[0]?.groups.flat().length ?? 0) === n, `${n} Spieler: alle platziert`);
  t.game.dispose();
}

console.log('Bots (nur eigene private Sicht + öffentlicher Zustand):');
{
  let sunk = 0;
  let torps = 0;
  let ended = 0;
  for (let gi = 0; gi < 3; gi++) {
    const ids = ['a', 'b', 'c', 'd'];
    const t = newGame(ids);
    t.g.map = ubootMap(t.g.seed, ids.length);
    const sp = ubootSpawns(t.g.map, ids.length);
    ids.forEach((id, i) => t.place(id, sp[i].x, sp[i].y, i * 90));
    const hosts = ids.map((id) => ({
      id,
      priv: null as PrivateState,
      send: (a: string, p?: unknown) => {
        if (a === 'torpedo') torps++;
        t.game.input(id, a, p ?? null);
      },
    }));
    t.start();
    for (let k = 0; k < Math.ceil((UBOOT.GAME_MS + UBOOT.END_MS) / UBOOT.TICK_MS) + 10 && !t.results.length; k++) {
      t.step(1);
      t.flushTimers();
      if (k % 3) continue;
      const pub = t.snap();
      for (const h of hosts) {
        h.priv = t.game.privateFor(h.id);
        ubootBot(h, pub);
      }
    }
    sunk += Object.values(t.snap().players).filter((p) => !p.alive).length;
    if (t.results.length) ended++;
    t.game.dispose();
  }
  check(torps > 0 && sunk >= 3, `3 Partien à 4 Bots: ${torps} Torpedos, ${sunk} versenkt`);
  check(ended === 3, 'alle Partien enden');
}

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests ok');
process.exit(failed ? 1 : 0);
