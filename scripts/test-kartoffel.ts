/**
 * Tests ohne Browser für Heiße Kartoffel (`server/kartoffel.ts`, `shared/kartoffel.ts`, `server/kartoffelbot.ts`):
 * Sitzplätze/Wischrichtung, Lunte nie im Snapshot, Weitergeben an den richtigen Nachbarn (auch mit Lücken durch
 * Ausgeschiedene/Offline), Bogenwurf, Flugzeit, Pusten bei glühender Kartoffel, BUMM-Pause, Leben/Ausscheiden/Sieger,
 * zwei Kartoffeln ab 7 Lebenden, Übung (keine Leben, Bots werfen selbst), Offline-Halter blockiert nicht,
 * VIP-Entfernen, Wetten, Dauerlauf 3–12 Spieler mit Bot-Logik auf virtueller Uhr.
 * Aufruf: `npm run test:kartoffel`
 */
import { KartoffelGame, type KfTimers } from '../server/kartoffel';
import { kfBotDelay, kfBotThrow } from '../server/kartoffelbot';
import { type MiniCtx, type MiniResult, OFFLINE_OUT_MS } from '../server/minigame';
import { KF, KF_RING, type KfState, kfAngle, kfHeat, kfLeftDir, kfLives, kfPotatoCount, kfSeat, kfTarget } from '../shared/kartoffel';
import { MINI_HOWTO, MINI_INFO, MINI_LENGTH, WARMUP_KINDS } from '../shared/games';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};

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

// ------------------------------------------------------------------ Virtuelle Uhr

let now = 1_000_000;
Date.now = () => now;

class VTimers implements KfTimers {
  pending: { at: number; fn: () => void; every?: number }[] = [];
  later(ms: number, fn: () => void) {
    this.pending.push({ at: now + ms, fn });
  }
  every(ms: number, fn: () => void) {
    this.pending.push({ at: now + ms, fn, every: ms });
  }
  clear() {
    this.pending.length = 0;
  }
  /** Zeit bis `t` laufen lassen (Timer in Reihenfolge) */
  runTo(t: number) {
    for (;;) {
      this.pending.sort((a, b) => a.at - b.at);
      const next = this.pending[0];
      if (!next || next.at > t) break;
      now = next.at;
      this.pending.shift();
      if (next.every) this.pending.push({ at: now + next.every, fn: next.fn, every: next.every });
      next.fn();
    }
    now = t;
  }
}

interface Harness {
  game: KartoffelGame;
  g: any;
  timers: VTimers;
  results: MiniResult[];
  conn: Map<string, number>;
  gone: Set<string>;
  st(): KfState;
  run(ms: number): void;
  /** Bis zur Phase `sub` laufen (höchstens `max` ms) */
  until(pred: (s: KfState) => boolean, max?: number, step?: number): boolean;
}

function make(n: number, extra: Partial<MiniCtx> = {}, seed = 7): Harness {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  return makeIds(ids, extra, seed);
}

function makeIds(ids: string[], extra: Partial<MiniCtx> = {}, seed = 7): Harness {
  const timers = new VTimers();
  const results: MiniResult[] = [];
  /** Offline seit (0 = verbunden) */
  const conn = new Map<string, number>();
  const gone = new Set<string>();
  const ctx: MiniCtx = {
    onChange: () => {},
    finish: (r) => results.push(r),
    isConnected: (id) => !conn.get(id) || now - conn.get(id)! < 3000,
    offlineMs: (id) => (conn.get(id) ? now - conn.get(id)! : 0),
    isGone: (id) => gone.has(id),
    nameOf: (id) => id,
    mode: 'arcade',
    ...extra,
  };
  const game = new KartoffelGame(ids, ctx, { timers, rnd: seeded(seed) });
  const h: Harness = {
    game,
    g: game as any,
    timers,
    results,
    conn,
    gone,
    st: () => (game.snapshot() as { kind: 'kartoffel'; state: KfState }).state,
    run: (ms) => timers.runTo(now + ms),
    until: (pred, max = 60_000, step = 20) => {
      const end = now + max;
      while (now < end) {
        if (pred(h.st())) return true;
        timers.runTo(now + step);
      }
      return pred(h.st());
    },
  };
  return h;
}

/** Interne Kartoffeln (mit Lunte) */
const spuds = (h: Harness): { id: number; holder: string; fuse: number; burned: number; catchAt: number; blow: number }[] => h.g.spuds;
/** Lunte festlegen (vor `play`) */
function setFuse(h: Harness, ms: number | number[]) {
  spuds(h).forEach((p, i) => (p.fuse = Array.isArray(ms) ? ms[i] ?? ms[0] : ms));
}
/** Bis in `play` laufen, Kartoffel gelandet */
function toPlay(h: Harness) {
  h.until((s) => s.sub === 'ready' || s.sub === 'play');
  const s = h.st();
  if (s.sub === 'ready') h.run(s.endsIn);
}

// ------------------------------------------------------------------ Grundlagen

console.log('Eintrag, Sitzplätze, Richtungen:');
{
  check(MINI_INFO.kartoffel.icon === '🥔' && MINI_INFO.kartoffel.orientation === 'portrait' && MINI_INFO.kartoffel.minPlayers === 3, 'MINI_INFO: 🥔, hochkant, ab 3');
  const ht = MINI_HOWTO.kartoffel;
  check(ht.goal.length <= 70 && ht.controls.length >= 2 && ht.controls.length <= 3 && ht.controls.every((c) => c.text.length <= 32) && (ht.picto?.length ?? 0) >= 2, 'MINI_HOWTO: Ziel ≤ 70, 2–3 Zeilen ≤ 32, Piktogramme');
  check(WARMUP_KINDS.includes('kartoffel') && MINI_LENGTH.kartoffel === 'mittel', 'Aufwärmrunde + Länge mittel');
  check(kfLives(3) === 3 && kfLives(5) === 3 && kfLives(6) === 2 && kfLives(12) === 2, 'Leben: 3 bis 5 Spieler, 2 ab 6');
  check(kfPotatoCount(6) === 1 && kfPotatoCount(7) === 2 && kfPotatoCount(12) === 2, 'eine Kartoffel bis 6 Lebende, ab 7 zwei');
  check(kfHeat(0) === 0 && kfHeat(KF.HEAT_MS[1]) === 1 && kfHeat(KF.HEAT_MS[3] - 1) === 2 && kfHeat(KF.HEAT_MS[3]) === 3 && kfHeat(99_999) === 3, 'Hitzestufen nach Brenndauer');
  // Sitzplätze: alle im Bild, im Uhrzeigersinn, nicht übereinander
  let bad = 0;
  for (let n = 3; n <= 12; n++) {
    const seats = Array.from({ length: n }, (_, i) => kfSeat(i, n));
    for (const s of seats) if (s.x < 16 || s.x > 464 || s.y < 80 || s.y > 250) bad++;
    // Platz am TV: Figur + Ballen + Herzen + Name ≈ 36 × 54 px – übereinander nur mit genug Abstand
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(seats[i].x - seats[j].x) < 44 && Math.abs(seats[i].y - seats[j].y) < 54) bad++;
    // Uhrzeigersinn am Bildschirm: Kreuzprodukt (Platz i → i+1 um die Mitte) positiv (y nach unten)
    for (let i = 0; i < n; i++) {
      const a = seats[i];
      const b = seats[(i + 1) % n];
      const cross = (a.x - KF_RING.cx) * (b.y - KF_RING.cy) - (a.y - KF_RING.cy) * (b.x - KF_RING.cx);
      if (cross <= 0) bad++;
    }
  }
  check(!bad, 'Sitzplätze 3–12: im Bild, überlappen sich nicht, Reihenfolge im Uhrzeigersinn');
  // Wischrichtung „links“ zeigt am TV nach links (bzw. ganz an der Seite nach oben)
  let wrong = 0;
  for (let n = 3; n <= 12; n++) {
    for (let i = 0; i < n; i++) {
      const me = kfSeat(i, n);
      const l = kfSeat((i + kfLeftDir(i, n) + n) % n, n);
      const r = kfSeat((i - kfLeftDir(i, n) + n) % n, n);
      const side = Math.abs(Math.sin(kfAngle(i, n))) < 0.2;
      if (side ? !(l.y < r.y) : !(l.x < r.x)) wrong++;
      void me;
    }
  }
  check(!wrong, 'Handy-links = Nachbar links am TV (an der Seite: oben)');
  // kfTarget mit Lücken
  const order = ['a', 'b', 'c', 'd', 'e'];
  const ok = (id: string) => id !== 'b' && id !== 'd';
  check(kfTarget(order, ok, 'a', 1) === 'c' && kfTarget(order, ok, 'a', -1) === 'e', 'Nachbar überspringt Lücken (Uhrzeigersinn und zurück)');
  check(kfTarget(order, ok, 'a', 1, 1) === 'e' && kfTarget(order, ok, 'c', -1, 1) === 'e', 'Bogen überspringt einen Erreichbaren');
  check(kfTarget(order, (id) => id === 'a' || id === 'c', 'a', 1, 1) === 'c', 'Bogen mit nur einem anderen: landet beim Nachbarn');
  check(kfTarget(order, (id) => id === 'a', 'a', 1) === null, 'niemand sonst erreichbar → null');
}

// ------------------------------------------------------------------ Lunte geheim

console.log('Lunte nie im Snapshot:');
{
  const h = make(5);
  h.until((s) => s.sub === 'ready');
  const keys = new Set<string>();
  const walk = (o: unknown) => {
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (keys.add(k), walk(v));
  };
  walk(h.st());
  check(![...keys].some((k) => /fuse|lunte|explode|boomAt|left/i.test(k)), `keine Lunten-Felder (${[...keys].filter((k) => /fuse|lunte/i.test(k)).join(', ') || 'keins'})`);
  toPlay(h);
  h.run(2345);
  // Gleicher Zustand, andere Lunte → gleicher Snapshot
  const a = JSON.stringify(h.st());
  const old = spuds(h)[0].fuse;
  spuds(h)[0].fuse = old + 3333;
  const b = JSON.stringify(h.st());
  spuds(h)[0].fuse = old;
  check(a === b, 'Snapshot hängt nicht von der Lunte ab');
  check(h.st().potatoes[0].age % 100 === 0 && h.st().potatoes[0].age > 2000, `Brenndauer gerundet (${h.st().potatoes[0].age} ms)`);
  // Lunte zufällig im Bereich
  const fuses: number[] = [];
  for (let s = 1; s <= 200; s++) {
    const x = make(4, {}, s);
    x.until((st) => st.sub === 'ready');
    fuses.push(spuds(x)[0].fuse);
  }
  const lo = Math.min(...fuses);
  const hi = Math.max(...fuses);
  check(lo >= KF.FUSE_MIN_MS && hi <= KF.FUSE_MAX_MS && hi - lo > (KF.FUSE_MAX_MS - KF.FUSE_MIN_MS) * 0.8, `Lunte zufällig ${lo}–${hi} ms`);
}

// ------------------------------------------------------------------ Weitergeben

console.log('Weitergeben:');
{
  const h = make(5);
  h.until((s) => s.sub === 'ready');
  setFuse(h, 14_000);
  spuds(h)[0].holder = 'p0';
  check(h.st().potatoes[0].catchIn > 0, 'neue Kartoffel fliegt erst aus dem Feuer (catchIn > 0)');
  h.game.input('p0', 'pass', { dir: 1 });
  check(h.st().potatoes[0].holder === 'p0', 'in `ready` noch kein Weitergeben');
  toPlay(h);
  h.game.input('p1', 'pass', { dir: 1 });
  check(h.st().potatoes[0].holder === 'p0', 'nur der Halter gibt weiter');
  h.game.input('p0', 'pass', { dir: 1 });
  let s = h.st();
  check(s.potatoes[0].holder === 'p1' && s.potatoes[0].from === 'p0' && s.potatoes[0].seq === 1 && s.potatoes[0].catchIn === KF.FLIGHT_MS, 'Wisch (+1) → nächster Platz im Uhrzeigersinn, fliegt');
  check(s.players.p0.passes === 1, 'Wurf gezählt');
  h.game.input('p1', 'pass', { dir: -1 });
  check(h.st().potatoes[0].holder === 'p1', 'vor der Landung kein Weiterwerfen');
  h.run(KF.FLIGHT_MS);
  h.game.input('p1', 'pass', { dir: -1 });
  check(h.st().potatoes[0].holder === 'p0', 'nach der Landung (−1) → zurück zum vorigen Platz');
  h.run(KF.FLIGHT_MS);
  h.game.input('p0', 'pass', { dir: -1 });
  check(h.st().potatoes[0].holder === 'p4', 'von Platz 0 gegen den Uhrzeigersinn → letzter Platz (Kreis)');
  h.run(KF.FLIGHT_MS);
  h.game.input('p4', 'pass', { dir: 1, arc: true });
  s = h.st();
  check(s.potatoes[0].holder === 'p1' && s.potatoes[0].arc && s.potatoes[0].catchIn === KF.ARC_MS, 'Bogenwurf überspringt p0 → p1, fliegt länger');
  h.run(KF.ARC_MS);
  h.game.input('p1', 'pass', { dir: 0 });
  h.game.input('p1', 'pass', { dir: 'links' });
  check(h.st().potatoes[0].holder === 'p1', 'ungültige Richtung wird ignoriert');
  // Lücken: p2 raus, p3 offline
  h.g.seats.get('p2').alive = false;
  h.conn.set('p3', now - 5000);
  h.run(250);
  check(h.st().players.p3.away === true, 'Offline nach der Gnadenfrist: away');
  h.game.input('p1', 'pass', { dir: 1 });
  check(h.st().potatoes[0].holder === 'p4', 'überspringt Ausgeschiedene und Offline (p1 → p4)');
  h.run(KF.FLIGHT_MS);
  h.game.input('p4', 'pass', { dir: 1, arc: true });
  check(h.st().potatoes[0].holder === 'p1', 'Bogen mit Lücken: p4 → (p0) → p1');
  h.run(KF.FLIGHT_MS + KF.ARC_MS);
  h.conn.delete('p3');
  h.run(250);
  check(!h.st().players.p3.away, 'wieder verbunden → nicht mehr away');
}

// ------------------------------------------------------------------ Pusten

console.log('Würze: glühende Kartoffel erst pusten:');
{
  const h = make(4);
  h.until((s) => s.sub === 'ready');
  setFuse(h, 13_900);
  spuds(h)[0].holder = 'p0';
  toPlay(h);
  h.run(KF.HEAT_MS[KF.GLOW] - 1000);
  h.game.input('p0', 'pass', { dir: 1 });
  check(h.st().potatoes[0].blow === 0, 'heiß (nicht glühend) gefangen → kein Pusten');
  h.run(1200);
  check(h.st().potatoes[0].heat === KF.GLOW, `nach ${KF.HEAT_MS[KF.GLOW] / 1000} s glühend`);
  h.game.input('p1', 'pass', { dir: 1 });
  let s = h.st();
  check(s.potatoes[0].holder === 'p2' && s.potatoes[0].blow === KF.BLOW_TAPS, `glühend gefangen → ${KF.BLOW_TAPS}× pusten nötig`);
  h.game.input('p2', 'blow', {});
  check(h.st().potatoes[0].blow === KF.BLOW_TAPS, 'Pusten vor der Landung zählt nicht');
  h.run(KF.FLIGHT_MS);
  h.game.input('p2', 'pass', { dir: 1 });
  check(h.st().potatoes[0].holder === 'p2', 'ohne Pusten kein Weitergeben');
  h.game.input('p1', 'blow', {});
  h.game.input('p2', 'blow', {});
  h.game.input('p2', 'blow', {});
  check(h.st().potatoes[0].blow === 1, 'nur der Halter pustet (2 von 3)');
  h.game.input('p2', 'blow', {});
  h.game.input('p2', 'pass', { dir: -1 });
  s = h.st();
  check(s.potatoes[0].holder === 'p1' && s.potatoes[0].blow === KF.BLOW_TAPS, 'nach 3× Pusten geht sie weiter – und der Nächste muss wieder pusten');
}

// ------------------------------------------------------------------ BUMM, Leben, Pause

console.log('BUMM, Leben, Ausscheiden, Sieger:');
{
  const h = make(3);
  h.until((s) => s.sub === 'ready');
  setFuse(h, 6000);
  spuds(h)[0].holder = 'p1';
  toPlay(h);
  h.run(3000);
  h.game.input('p1', 'pass', { dir: 1 });
  h.run(2999);
  check(h.st().sub === 'play', 'kurz vor Ablauf der Lunte noch im Spiel');
  h.run(10);
  let s = h.st();
  check(s.sub === 'boom' && s.boom?.holder === 'p2' && s.players.p2.lives === 2 && s.players.p2.burns === 1, 'BUMM bei p2: −1 Leben');
  check(s.potatoes.length === 0 && !s.boom?.out, 'Kartoffel weg, noch nicht raus');
  h.until((x) => x.sub === 'ready');
  check(h.st().round === 2, 'nach dem BUMM: neue Runde, neue Kartoffel');
  // p2 noch zweimal verbrennen lassen
  for (let k = 0; k < 2; k++) {
    h.until((x) => x.sub === 'ready');
    setFuse(h, 5000);
    spuds(h)[0].holder = 'p2';
    h.until((x) => x.sub === 'boom');
  }
  s = h.st();
  check(!s.players.p2.alive && s.players.p2.out === s.round && s.boom?.out === true, 'drittes Mal: p2 ist raus');
  // Kartoffeln gehen nur noch an Lebende
  h.until((x) => x.sub === 'ready');
  check(h.st().potatoes.every((p) => p.holder !== 'p2'), 'neue Kartoffel nie bei Ausgeschiedenen');
  toPlay(h);
  const holder = h.st().potatoes[0].holder;
  h.game.input(holder, 'pass', { dir: 1 });
  check(h.st().potatoes[0].holder !== 'p2' && h.st().potatoes[0].holder !== holder, 'Weitergeben überspringt Ausgeschiedene');
  // p0 dreimal → Ende, p1 gewinnt
  for (let k = 0; k < 3 && !h.results.length; k++) {
    h.until((x) => x.sub === 'ready' || x.sub === 'over');
    if (h.st().sub === 'over') break;
    setFuse(h, 5000);
    spuds(h)[0].holder = 'p0';
    h.until((x) => x.sub === 'boom');
  }
  h.until((x) => x.sub === 'over');
  s = h.st();
  check(s.sub === 'over' && s.winner === 'p1' && s.players.p1.place === 1 && s.players.p0.place === 2 && s.players.p2.place === 3, `Sieger p1, Platz 2 p0 (später raus), Platz 3 p2`);
  h.run(KF.END_MS + 10);
  const r = h.results[0];
  check(!!r && r.groups[0][0] === 'p1' && r.groups.length === 3 && /überlebt/.test(r.details.p1) && /raus in Runde/.test(r.details.p2), `finish: ${r?.subtitle}`);
}

console.log('BUMM-Pause: die zweite Kartoffel brennt nicht weiter:');
{
  const h = make(8);
  h.until((s) => s.sub === 'ready');
  check(h.st().potatoes.length === 2, '8 Spieler: zwei Kartoffeln');
  const hs = h.st().potatoes.map((p) => p.holder);
  check(hs[0] !== hs[1], `zwei verschiedene Halter (${hs.join(', ')})`);
  setFuse(h, [5000, 12_000]);
  toPlay(h);
  h.until((s) => s.sub === 'boom');
  const age0 = h.st().potatoes[0].age;
  h.run(KF.BOOM_MS - 100);
  check(h.st().potatoes[0].age === age0 && h.st().potatoes.length === 1, `während BUMM steht die zweite (${age0} ms)`);
  h.until((s) => s.sub === 'play');
  h.run(1000);
  check(h.st().potatoes[0].age >= age0 + 900, 'danach brennt sie weiter');
  h.until((s) => s.sub === 'boom');
  const total = h.g.spuds.length;
  check(total === 0, 'zweite platzt nach insgesamt 12 s Brenndauer');
  h.until((s) => s.sub === 'ready');
  check(h.st().round === 2, 'erst wenn beide geplatzt sind: neue Runde');
  // Halter beider Kartoffeln: hält zwei, gibt eine nach der anderen weiter
  setFuse(h, [14_000, 14_000]);
  spuds(h)[0].holder = 'p3';
  spuds(h)[1].holder = 'p3';
  toPlay(h);
  h.game.input('p3', 'pass', { dir: 1, p: spuds(h)[1].id });
  let s = h.st();
  check(s.potatoes[1].holder === 'p4' && s.potatoes[0].holder === 'p3', 'zwei gehalten: die genannte geht weiter');
  h.game.input('p3', 'pass', { dir: -1 });
  s = h.st();
  check(s.potatoes[0].holder === 'p2', 'dann die andere');
}

console.log('Rundenstart: zwei Kartoffeln nur ab 7 Lebenden:');
{
  const h = make(7);
  h.until((s) => s.sub === 'ready');
  check(h.st().potatoes.length === 2, '7 Lebende: zwei');
  h.g.seats.get('p6').alive = false;
  setFuse(h, [5000, 5200]);
  h.until((s) => s.sub === 'ready' && s.round === 2, 30_000);
  check(h.st().potatoes.length === 1, '6 Lebende: eine');
}

// ------------------------------------------------------------------ Übung

console.log('Aufwärmrunde (Übung):');
{
  const bots = new Set(['p1', 'p2']);
  const h = make(4, { practice: true, isBot: (id) => bots.has(id) });
  h.until((s) => s.sub === 'ready');
  setFuse(h, 15_000);
  spuds(h)[0].holder = 'p1';
  toPlay(h);
  h.run(KF.PRACTICE_BOT_MS + 400);
  const s = h.st();
  check(s.practice && s.potatoes[0].holder !== 'p1', `Übung: Bot wirft von selbst weiter (jetzt bei ${s.potatoes[0].holder})`);
  // viele BUMMs: niemand verliert Leben, kein Ende
  for (let k = 0; k < 6; k++) {
    h.until((x) => x.sub === 'ready');
    setFuse(h, 5000);
    spuds(h)[0].holder = 'p0';
    h.until((x) => x.sub === 'boom');
  }
  const t = h.st();
  check(Object.values(t.players).every((p) => p.alive && p.lives === kfLives(4)) && t.sub === 'boom' && !h.results.length, 'Übung: 6× BUMM, keine Leben weg, kein Ende');
  check(Object.values(t.players).every((p) => p.passes === 0), 'Übung: Würfe zählen nicht');
  h.game.input('p0', 'bet', { on: 'p1' });
  check(!Object.keys(t.spectator.bets).length && !t.spectator.open, 'Übung: keine Wetten');
  // Offline in der Übung: nicht raus
  h.conn.set('p3', now - 1000);
  h.run(OFFLINE_OUT_MS + 2000);
  check(h.st().players.p3.alive, 'Übung: lange offline → nicht raus');
}

// ------------------------------------------------------------------ Verbindung

console.log('Offline-Halter blockiert nicht:');
{
  const h = make(5);
  h.until((s) => s.sub === 'ready');
  setFuse(h, 15_000);
  spuds(h)[0].holder = 'p2';
  toPlay(h);
  h.conn.set('p2', now);
  h.run(2000);
  check(h.st().potatoes[0].holder === 'p2', 'kurzer Wackler (< 3 s): Kartoffel bleibt');
  h.run(1400);
  let s = h.st();
  const dir = spuds(h)[0] as unknown as { dir: 1 | -1 };
  check(s.potatoes[0].holder !== 'p2' && s.players.p2.away === true && s.potatoes[0].from === 'p2', `nach der Gnadenfrist springt sie weiter (→ ${s.potatoes[0].holder}, Richtung ${dir.dir})`);
  check(s.players.p2.passes === 0, 'Sprung zählt nicht als Wurf');
  const holder = s.potatoes[0].holder;
  h.run(KF.FLIGHT_MS);
  const back: 1 | -1 = h.g.ids.indexOf(holder) === (h.g.ids.indexOf('p2') + 1) % 5 ? -1 : 1;
  h.game.input(holder, 'pass', { dir: back });
  check(h.st().potatoes[0].holder !== 'p2', 'Zurückwerfen zum Offline-Spieler überspringt ihn');
  h.run(OFFLINE_OUT_MS);
  s = h.st();
  check(!s.players.p2.alive && s.players.p2.out > 0, 'nach 15 s offline: raus');
  // Neue Runde: niemand Offline bekommt die Kartoffel
  const h2 = make(4);
  h2.conn.set('p0', now - 10_000);
  h2.conn.set('p1', now - 10_000);
  let never = true;
  for (let k = 0; k < 4; k++) {
    h2.until((x) => x.sub === 'ready');
    if (h2.st().potatoes.some((p) => p.holder === 'p0' || p.holder === 'p1')) never = false;
    setFuse(h2, 5000);
    h2.until((x) => x.sub === 'boom' || x.sub === 'over');
    if (h2.st().sub === 'over') break;
  }
  check(never, 'Rundenstart nur bei Verbundenen');
}

console.log('Vom VIP entfernt:');
{
  const h = make(4);
  h.until((s) => s.sub === 'ready');
  setFuse(h, 15_000);
  spuds(h)[0].holder = 'p3';
  toPlay(h);
  h.gone.add('p3');
  h.conn.set('p3', now);
  h.game.playerDisconnected('p3');
  const s = h.st();
  check(!s.players.p3.alive && s.potatoes[0].holder !== 'p3', 'sofort raus, Kartoffel springt weiter');
  // Alle bis auf einen entfernt → Ende
  for (const id of ['p0', 'p1']) {
    h.gone.add(id);
    h.conn.set(id, now);
    h.game.playerDisconnected(id);
  }
  check(h.st().sub === 'over' && h.st().winner === 'p2', 'nur noch einer übrig → Ende, p2 gewinnt');
}

// ------------------------------------------------------------------ Wetten

console.log('Wetten der Ausgeschiedenen:');
{
  const h = make(4);
  h.until((s) => s.sub === 'ready');
  h.game.input('p0', 'bet', { on: 'p1' });
  check(!Object.keys(h.st().spectator.bets).length, 'wer lebt, wettet nicht');
  for (let k = 0; k < 3; k++) {
    h.until((x) => x.sub === 'ready');
    setFuse(h, 5000);
    spuds(h)[0].holder = 'p0';
    h.until((x) => x.sub === 'boom');
  }
  check(!h.st().players.p0.alive, 'p0 raus');
  h.game.input('p0', 'bet', { on: 'p2' });
  h.game.input('p0', 'bet', { on: 'p1' });
  check(h.st().spectator.bets.p0 === 'p2', 'Tipp auf p2 (einmal, nicht änderbar)');
  h.game.input('p0', 'bet', { on: 'p0' });
  for (const v of ['p1', 'p3']) {
    for (let k = 0; k < 3 && h.st().sub !== 'over'; k++) {
      h.until((x) => x.sub === 'ready' || x.sub === 'over');
      if (h.st().sub === 'over') break;
      setFuse(h, 5000);
      spuds(h)[0].holder = v;
      h.until((x) => x.sub === 'boom');
    }
  }
  h.until((x) => x.sub === 'over');
  const s = h.st();
  check(s.winner === 'p2' && s.spectator.bonus.p0 === 1, 'p2 gewinnt, p0 lag richtig: +1');
  h.run(KF.END_MS + 10);
  check(/🎲 \+1/.test(h.results[0]?.details.p0 ?? ''), `Ergebnis zeigt den Bonus („${h.results[0]?.details.p0}“)`);
}

// ------------------------------------------------------------------ Dauerlauf mit Bot-Logik

console.log('Dauerlauf 3–12 Spieler (Bot-Logik, virtuelle Uhr):');
{
  const HUMAN = { lag: [140, 290] as [number, number], miss: 0.06 };
  const rows: string[] = [];
  let allOk = true;
  const mins: Record<number, number[]> = {};
  for (let n = 3; n <= 12; n++) {
    for (let run = 0; run < 6; run++) {
      const r = seeded(n * 100 + run);
      const h = make(n, {}, n * 31 + run);
      const t0 = now;
      const plan = new Map<string, { at: number; blowAt: number }>();
      let guard = 0;
      while (!h.results.length && guard++ < 200_000) {
        h.run(40);
        const s = h.st();
        if (s.sub !== 'play') continue;
        for (const p of s.potatoes) {
          const key = `${p.id}-${p.seq}`;
          let q = plan.get(key);
          if (!q) plan.set(key, (q = { at: now + p.catchIn + kfBotDelay(HUMAN, r), blowAt: 0 }));
          if (now < q.at) continue;
          if (p.blow > 0) {
            if (now >= q.blowAt) {
              q.blowAt = now + 120 + r() * 50;
              h.game.input(p.holder, 'blow', { p: p.id });
            }
            continue;
          }
          const t = kfBotThrow(s, p.holder, p, r);
          h.game.input(p.holder, 'pass', { p: p.id, ...t });
        }
      }
      const s = h.st();
      const min = (now - t0) / 60_000;
      (mins[n] ??= []).push(min);
      const placed = Object.values(s.players).every((p) => p.place !== null);
      const passes = Object.values(s.players).reduce((a, p) => a + p.passes, 0);
      const ok = h.results.length === 1 && placed && (s.winner !== null || s.round >= KF.MAX_ROUNDS) && passes > 0;
      if (!ok) {
        allOk = false;
        rows.push(`${n} Spieler #${run}: Ende ${h.results.length}, Platz ${placed}, Sieger ${s.winner}, Runde ${s.round}`);
      }
    }
  }
  check(allOk, `alle Partien enden mit Sieger und Platzierung${rows.length ? ': ' + rows.join(' | ') : ''}`);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const line = Object.entries(mins).map(([n, a]) => `${n}: ${avg(a).toFixed(1)}`).join(' · ');
  console.log(`     Dauer in min (Schnitt): ${line}`);
  const worst = Math.max(...Object.values(mins).map(avg));
  const best = Math.min(...Object.values(mins).map(avg));
  check(worst <= 4.5 && best >= 1, `Dauer im Rahmen „mittel“ (1–4,5 min, Schnitt ${best.toFixed(1)}–${worst.toFixed(1)})`);
}

console.log('Bot-Logik:');
{
  const r = seeded(5);
  const d = Array.from({ length: 300 }, () => kfBotDelay({ lag: [140, 290], miss: 0.06 }, r));
  check(Math.min(...d) >= 300 && Math.max(...d) <= 2000, `Reaktionszeit ${Math.min(...d)}–${Math.max(...d)} ms`);
  const st = make(5).st();
  st.players = Object.fromEntries(st.order.map((id) => [id, { lives: 3, alive: true, passes: 0, burns: 0, out: 0, place: null }]));
  let back = 0;
  for (let k = 0; k < 300; k++) {
    const t = kfBotThrow(st, 'p2', { dir: 1, from: 'p1' }, r);
    if (kfTarget(st.order, () => true, 'p2', t.dir) === 'p1') back++;
  }
  check(back === 0, 'Bot wirft nicht direkt zum Werfer zurück');
}

console.log(failed ? `\n${failed} FEHLER` : '\nAlles ok');
process.exit(failed ? 1 : 0);
