/**
 * Tests ohne Browser für den Fallen-Parcours (`server/parcours.ts`, `shared/parcours.ts`):
 * alle Karten gültig (feste Teile überlappen weder Start noch Ziel, Start/Ziel frei, Bauverbot über Start und
 * Ziel, alles in der Spielfläche), jede Karte ohne Fallen schaffbar (Test-Läufer mit der Bot-Sprunglogik auf der
 * echten Physik, virtuelle Uhr – fehlerfrei immer, mit menschlicher Reaktionszeit fast immer), Kartenwahl
 * (erst alle, nie zweimal dieselbe hintereinander), Eiskanten rutschen, Punkte nach Art (Ziel/Erster/Falle) pro
 * Runde mit stimmenden Summen und kompletter Ablauf bis zum Ende.
 * Aufruf: `npm run test:parcours` (Trefferquoten pro Karte: `PARCOURS_VERBOSE=1 npm run test:parcours`)
 */
import { ParcoursGame, nextParcoursMap } from '../server/parcours';
import type { MiniCtx, MiniResult } from '../server/minigame';
import {
  COURSE,
  GAIN_KINDS,
  PARCOURS as P,
  PARCOURS_MAPS,
  PARCOURS_MAP_IDS,
  type ParcoursMap,
  type ParcoursMapId,
  WATER_Y,
  canPlace,
  gainTotal,
  jumpPlan,
  overlaps,
  runnerRect,
  spawnPos,
} from '../shared/parcours';
import type { ParcoursState } from '../shared/types';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};
const verbose = !!process.env.PARCOURS_VERBOSE;

// Virtuelle Uhr: das Spiel liest Date.now(), die Ticks rufen wir selbst auf
let now = 1_000_000;
Date.now = () => now;
const TICK = 50;

// Reproduzierbarer Zufall (Bot-Reaktion, Haltedauer) – Math.random bleibt fürs Spiel selbst
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function newGame(ids: string[], map: ParcoursMapId, extra: Partial<MiniCtx> = {}) {
  const results: MiniResult[] = [];
  const ctx: MiniCtx = { onChange() {}, finish: (r) => results.push(r), isConnected: () => true, nameOf: (id) => id, mode: 'arcade', ...extra };
  const game = new ParcoursGame(ids, ctx, map);
  const g = game as any;
  g.timers.clear();
  const snap = () => (game.snapshot() as { kind: 'parcours'; state: ParcoursState }).state;
  const tick = (n = 1) => {
    for (let k = 0; k < n; k++) {
      now += TICK;
      g.tick(now, TICK / 1000);
    }
  };
  return { game, g, snap, tick, results };
}

/** Bauphase überspringen (alle setzen aus) → Countdown → Lauf */
function toRun(t: ReturnType<typeof newGame>, ids: string[]) {
  if (t.g.sub === 'intro' || t.g.sub === 'score') t.g.startBuild();
  for (const id of ids) t.game.input(id, 'skip', {});
  t.tick();
  now += P.COUNTDOWN_MS;
  t.tick();
}

interface Skill {
  lag: [number, number];
  sloppy: number;
  miss: number;
}
const PROFI: Skill = { lag: [0, 0], sloppy: 0, miss: 0 };
/** Wie `HUMAN.normal` in server/botclient.ts */
const NORMAL: Skill = { lag: [140, 290], sloppy: 0.12, miss: 0.06 };

/**
 * Lässt Test-Läufer (Bot-Logik aus `jumpPlan`, Eingaben mit Verzögerung wie die Testspieler) eine Runde laufen.
 * Liefert pro Läufer, ob er ankam.
 */
function runRound(t: ReturnType<typeof newGame>, ids: string[], skill: Skill, seed: number, maxMs = 25_000) {
  const rnd = rng(seed);
  const rand = (a: number, b: number) => a + rnd() * (b - a);
  const queue: { at: number; id: string; action: string; payload: unknown }[] = [];
  const bot = new Map(ids.map((id) => [id, { sendAt: 0, jumping: false, cool: 0, sloppy: rnd() * skill.sloppy * 2 }]));
  const send = (id: string, action: string, payload: unknown) => {
    const b = bot.get(id)!;
    if (action === 'jump' && (payload as { down: boolean }).down && rnd() < skill.miss) return;
    b.sendAt = Math.max(now + rand(skill.lag[0], skill.lag[1]), b.sendAt);
    queue.push({ at: b.sendAt, id, action, payload });
  };
  for (const id of ids) send(id, 'stick', { x: 1, y: 0 });
  const map = (t.game as ParcoursGame).map;
  const end = now + maxMs;
  while (now < end && t.g.sub === 'run') {
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i];
      if (q.at > now) continue;
      queue.splice(i, 1);
      t.game.input(q.id, q.action, q.payload);
    }
    const st = t.snap();
    for (const id of ids) {
      const r = st.runners[id];
      const b = bot.get(id)!;
      if (b.jumping && now >= b.cool) b.jumping = false;
      if (!r || r.st !== 'run' || b.jumping || !r.ground) continue;
      // wie im Bot: Eingaben kommen der Reihe nach an
      const wait = Math.max(0, b.sendAt - now);
      const lag: [number, number] = [Math.max(skill.lag[0], wait), Math.max(skill.lag[1], wait)];
      const plan = jumpPlan(map, st.parts, st.t, st.nuts, r, lag);
      if (plan !== null && rnd() > b.sloppy) {
        const hold = Math.max(60, plan + rand(-25, 25));
        b.jumping = true;
        b.cool = now + hold + lag[1] + 80;
        send(id, 'jump', { down: true });
        // wie im Bot: Loslassen genau `hold` nach dem Drücken (Reaktionszeit verschiebt beides gleich)
        b.sendAt = Math.max(b.sendAt, now) + hold;
        queue.push({ at: b.sendAt, id, action: 'jump', payload: { down: false } });
      }
    }
    t.tick();
  }
  if (process.env.PARCOURS_DEBUG) {
    for (const id of ids) {
      const r = t.g.runners.get(id);
      if (r?.st !== 'goal') console.log(`      ${map.id} ${id}: ${r?.st} bei x=${r?.x.toFixed(0)} y=${r?.y.toFixed(0)} vx=${r?.vx.toFixed(0)}`);
    }
  }
  return ids.map((id) => t.g.runners.get(id)?.st === 'goal');
}

// ---------------------------------------------------------------- Karten gültig

console.log('Karten:');
check(PARCOURS_MAP_IDS.length >= 5, `${PARCOURS_MAP_IDS.length} Karten (${PARCOURS_MAP_IDS.join(', ')})`);
check(new Set(PARCOURS_MAP_IDS.map((id) => PARCOURS_MAPS[id].name)).size === PARCOURS_MAP_IDS.length, 'jede Karte hat einen eigenen Namen');
for (const id of PARCOURS_MAP_IDS) {
  const m: ParcoursMap = PARCOURS_MAPS[id];
  const errs: string[] = [];
  if (m.id !== id) errs.push('id passt nicht');
  if (!m.name || !m.route || !m.toGoal || !m.atGoal || !m.cheer || !m.fall) errs.push('Text fehlt');
  const inCourse = (r: { x: number; y: number; w: number; h: number }) => r.x >= 0 && r.x + r.w <= COURSE.w && r.y >= COURSE.y && r.y + r.h <= 270;
  for (const s of m.solids) if (!inCourse(s) || s.w <= 0 || s.h <= 0) errs.push(`Teil ${s.look} außerhalb`);
  // Start: alle 12 Startplätze stehen auf festem Boden, frei von anderen Teilen
  const ground = m.solids.find((s) => s.y === m.spawn.y && s.x <= m.spawn.x - P.PW / 2);
  for (let i = 0; i < 12; i++) {
    const sp = spawnPos(m, i);
    const box = runnerRect(sp.x, sp.y);
    if (!ground || sp.x + P.PW / 2 > ground.x + ground.w) errs.push(`Startplatz ${i} ohne Boden`);
    if (m.solids.some((s) => overlaps(box, s))) errs.push(`Startplatz ${i} in einem festen Teil`);
    if (overlaps(box, m.goal)) errs.push(`Startplatz ${i} schon im Ziel`);
    if (!m.noBuild.some((nb) => overlaps({ ...box, y: box.y - 20, h: box.h + 20 }, nb))) errs.push(`über Startplatz ${i} darf gebaut werden`);
  }
  // Ziel: frei, über festem Boden, nicht überbaubar
  if (m.solids.some((s) => overlaps(s, m.goal))) errs.push('Ziel überlappt ein festes Teil');
  if (!inCourse(m.goal)) errs.push('Ziel außerhalb');
  if (!m.solids.some((s) => s.y === m.goal.y + m.goal.h && s.x <= m.goal.x && s.x + s.w >= m.goal.x + m.goal.w)) errs.push('Ziel steht nicht auf festem Boden');
  if (!m.noBuild.some((nb) => nb.x <= m.goal.x && nb.x + nb.w >= m.goal.x + m.goal.w && nb.y <= m.goal.y && nb.y + nb.h >= m.goal.y + m.goal.h)) errs.push('im Ziel darf gebaut werden');
  // Feste Teile überlappen sich nicht (außer Säule genau unter ihrem Träger: darf anstoßen)
  m.solids.forEach((a, i) => m.solids.slice(i + 1).forEach((b) => overlaps(a, b) && errs.push(`${a.look} überlappt ${b.look}`)));
  // Freier Bauplatz: genug Stellen für eine Plattform
  let free = 0;
  for (let x = 20; x < 460; x += 16) for (let y = 40; y < WATER_Y; y += 16) if (canPlace('platform', x, y, 0, [], m)) free++;
  if (free < 150) errs.push(`zu wenig Bauplatz (${free})`);
  check(!errs.length, `${m.name}: ${m.solids.length} feste Teile, ${free} freie Bauplätze${errs.length ? ` – ${[...new Set(errs)].join('; ')}` : ''}`);
}

// ---------------------------------------------------------------- schaffbar ohne Fallen

console.log('Schaffbar ohne Fallen (echte Physik, Bot-Sprunglogik):');
for (const id of PARCOURS_MAP_IDS.filter((m) => !process.env.PARCOURS_ONLY || m === process.env.PARCOURS_ONLY)) {
  const ids = ['a', 'b', 'c', 'd'];
  let profi = 0;
  let profiAll = 0;
  let normal = 0;
  let normalAll = 0;
  const N = Number(process.env.PARCOURS_N ?? 12);
  for (let k = 0; k < N; k++) {
    const t = newGame(ids, id);
    toRun(t, ids);
    const res = runRound(t, ids, PROFI, 100 + k);
    profi += res.filter(Boolean).length;
    profiAll += ids.length;
    t.game.dispose();
  }
  for (let k = 0; k < N; k++) {
    const t = newGame(ids, id);
    toRun(t, ids);
    const res = runRound(t, ids, NORMAL, 500 + k);
    normal += res.filter(Boolean).length;
    normalAll += ids.length;
    t.game.dispose();
  }
  const pRate = profi / profiAll;
  const nRate = normal / normalAll;
  if (verbose) console.log(`    ${id}: fehlerfrei ${Math.round(pRate * 100)} %, mit Reaktionszeit ${Math.round(nRate * 100)} %`);
  check(pRate === 1, `${PARCOURS_MAPS[id].name}: fehlerfreie Läufer kommen immer an (${profi}/${profiAll})`);
  check(nRate >= 0.45, `${PARCOURS_MAPS[id].name}: mit Reaktionszeit, Verpassern und Zögern wie die Testspieler kommt gut die Hälfte an (${Math.round(nRate * 100)} %)`);
}

// ---------------------------------------------------------------- Kartenwahl

console.log('Kartenwahl:');
{
  const seq: ParcoursMapId[] = [];
  for (let i = 0; i < 40; i++) seq.push(nextParcoursMap());
  check(seq.every((m, i) => i === 0 || m !== seq[i - 1]), 'nie zweimal dieselbe Karte hintereinander');
  const n = PARCOURS_MAP_IDS.length;
  const blocksOk = [0, 1, 2].every((b) => new Set(seq.slice(b * n, b * n + n)).size === n);
  check(blocksOk, `erst alle ${n} Karten, dann wieder von vorn (gemischt)`);
  process.env.PARCOURS_MAP = 'spuk';
  check(nextParcoursMap() === 'spuk' && nextParcoursMap() === 'spuk', 'PARCOURS_MAP erzwingt eine Karte');
  delete process.env.PARCOURS_MAP;
  const t = newGame(['a', 'b'], 'eis');
  check(t.snap().map === 'eis', 'Snapshot nennt die Karte');
  t.game.dispose();
}

// ---------------------------------------------------------------- Eiskanten

console.log('Eiskanten rutschen:');
{
  // Auf einer Eisscholle der Eishöhle: losrennen dauert lange, Bremsen auch
  const t = newGame(['a'], 'eis');
  toRun(t, ['a']);
  const floe = PARCOURS_MAPS.eis.solids.find((s) => s.ice && s.look === 'floe')!;
  const r = t.g.runners.get('a');
  Object.assign(r, { x: floe.x + 6, y: floe.y, vx: 0, vy: 0, ground: true });
  t.game.input('a', 'stick', { x: 1, y: 0 });
  t.tick(4);
  const iceV = t.g.runners.get('a').vx;
  t.game.dispose();
  const t2 = newGame(['a'], 'strand');
  toRun(t2, ['a']);
  t2.game.input('a', 'stick', { x: 1, y: 0 });
  t2.tick(4);
  const sandV = t2.g.runners.get('a').vx;
  t2.game.dispose();
  check(iceV < sandV * 0.5, `nach 0,2 s: auf Eis ${Math.round(iceV)} px/s, auf Sand ${Math.round(sandV)} px/s`);
}

// ---------------------------------------------------------------- Punkte nach Art

console.log('Punkte nach Art:');
{
  const ids = ['a', 'b', 'c'];
  const t = newGame(ids, 'baustelle');
  t.g.startBuild();
  // Runde 1: a kommt als Erster an, b als Zweiter, c fällt in b's Falle
  for (const id of ids) t.game.input(id, 'skip', {});
  t.tick();
  now += P.COUNTDOWN_MS;
  t.tick();
  const goal = PARCOURS_MAPS.baustelle.goal;
  const R = (id: string) => t.g.runners.get(id);
  Object.assign(R('a'), { x: goal.x + 10, y: goal.y + goal.h, vx: 0, vy: 0 });
  t.tick();
  Object.assign(R('b'), { x: goal.x + 10, y: goal.y + goal.h, vx: 0, vy: 0 });
  t.g.knockOut('c', R('c'), 'b');
  t.tick();
  let st = t.snap();
  check(st.sub === 'score' && st.last?.verdict === 'ok', 'Runde 1: einige im Ziel → Wertung');
  check(JSON.stringify(st.history.a) === JSON.stringify([{ goal: 4, first: 2, traps: 0 }]), 'a: Ziel 4 + Erster 2');
  check(JSON.stringify(st.history.b) === JSON.stringify([{ goal: 4, first: 0, traps: 1 }]), 'b: Ziel 4 + Falle 1');
  check(JSON.stringify(st.history.c) === JSON.stringify([{ goal: 0, first: 0, traps: 0 }]), 'c: nichts');
  // Runde 2: alle kommen an → zu leicht, keine Punkte (Runde steht trotzdem mit Nullen in der Tabelle)
  t.g.startBuild();
  for (const id of ids) t.game.input(id, 'skip', {});
  t.tick();
  check(Object.keys(t.snap().history).length === 0, 'beim Bauen/Laufen ist die Tabelle nicht im Snapshot');
  now += P.COUNTDOWN_MS;
  t.tick();
  for (const id of ids) Object.assign(R(id), { x: goal.x + 10, y: goal.y + goal.h, vx: 0, vy: 0 });
  t.tick();
  st = t.snap();
  check(st.last?.verdict === 'easy' && ids.every((id) => st.history[id].length === 2 && gainTotal(st.history[id][1]) === 0), 'Runde 2 zu leicht: Nullen in der Tabelle');
  // Runde 3: c erwischt drei – zählt höchstens 2
  t.g.startBuild();
  for (const id of ids) t.game.input(id, 'skip', {});
  t.tick();
  now += P.COUNTDOWN_MS;
  t.tick();
  t.g.kills.c = 3;
  Object.assign(R('c'), { x: goal.x + 10, y: goal.y + goal.h, vx: 0, vy: 0 });
  t.g.knockOut('a', R('a'), null);
  t.g.knockOut('b', R('b'), null);
  t.tick();
  st = t.snap();
  check(JSON.stringify(st.history.c[2]) === JSON.stringify({ goal: 4, first: 2, traps: 2 }), 'c: Falle höchstens 2');
  const sums = ids.every((id) => st.history[id].reduce((s, g) => s + gainTotal(g), 0) === st.points[id]);
  check(sums, `Summen stimmen (${ids.map((id) => `${id} ${st.points[id]}`).join(', ')})`);
  check(GAIN_KINDS.map((k) => k.key).join(',') === 'goal,first,traps', 'Punktarten: Ziel, Erster, Falle');
  t.game.dispose();
}

console.log('Zielpunktzahl erreicht:');
{
  const ids = ['a', 'b'];
  const t = newGame(ids, 'dach');
  // Runde 1 schon gespielt: a hat 12 Punkte
  t.g.points.a = P.TARGET - 3;
  t.g.history.a = [{ goal: P.TARGET - 3, first: 0, traps: 0 }];
  t.g.history.b = [{ goal: 0, first: 0, traps: 0 }];
  t.g.round = 1;
  t.g.startBuild();
  for (const id of ids) t.game.input(id, 'skip', {});
  t.tick();
  now += P.COUNTDOWN_MS;
  t.tick();
  const goal = PARCOURS_MAPS.dach.goal;
  Object.assign(t.g.runners.get('a'), { x: goal.x + 10, y: goal.y + goal.h, vx: 0, vy: 0 });
  t.g.knockOut('b', t.g.runners.get('b'), null);
  t.tick();
  let st = t.snap();
  check(st.sub === 'score' && st.points.a === P.TARGET + 3 && st.history.a.length === 2, `a kommt über die Ziellinie (${st.points.a} von ${st.target})`);
  check(st.history.a.reduce((s, g) => s + gainTotal(g), 0) === st.points.a, 'Tabelle passt zur Summe');
  now += P.SCORE_MS;
  t.tick();
  st = t.snap();
  check(st.sub === 'over' && st.round === 2 && Object.keys(st.history).length === 2, 'Spiel endet vor Runde 6, Endstand mit Tabelle');
  t.game.dispose();
}

// ---------------------------------------------------------------- Kompletter Ablauf

console.log('Kompletter Ablauf (Bots auf jeder Karte, mit Fallen):');
for (const id of PARCOURS_MAP_IDS) {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const t = newGame(ids, id, { isBot: () => true });
  let rounds = 0;
  let ok = true;
  const rnd = rng(77);
  for (let guard = 0; guard < 20 && t.g.sub !== 'over'; guard++) {
    if (t.g.sub === 'intro' || t.g.sub === 'score') t.g.startBuild();
    rounds = t.g.round;
    // Jeder baut ein Teil an eine zufällige freie Stelle (wie die Bots)
    const st0 = t.snap();
    for (const pid of ids) {
      const b = st0.builders[pid];
      const type = b.choice.find((c) => c !== 'bomb') ?? b.choice[0];
      t.game.input(pid, 'pick', { type });
      const bb = t.g.builders.get(pid);
      for (let i = 0; i < 80; i++) {
        const x = Math.round((100 + rnd() * 290) / 4) * 4;
        const y = Math.round((70 + rnd() * 170) / 4) * 4;
        if (canPlace(type, x, y, 0, t.g.parts, t.g.map)) {
          bb.gx = x;
          bb.gy = y;
          break;
        }
      }
      t.game.input(pid, 'place', {});
      if (bb.stage !== 'done') t.game.input(pid, 'skip', {});
    }
    t.tick();
    now += P.COUNTDOWN_MS;
    t.tick();
    runRound(t, ids, NORMAL, 900 + guard, 31_000);
    // Hängt jemand fest: AFK-Grenze für Bots (BOT_RUN_MS) beendet die Runde
    for (let k = 0; k < 800 && t.g.sub === 'run'; k++) t.tick();
    const st = t.snap();
    if (st.sub !== 'score') ok = false;
    const sums = ids.every((pid) => (st.history[pid] ?? []).reduce((s, g) => s + gainTotal(g), 0) === st.points[pid]);
    if (!sums || ids.some((pid) => st.history[pid]?.length !== st.round)) ok = false;
    now += P.SCORE_MS;
    t.tick();
  }
  now += 3000;
  const st = t.snap();
  // Ende: finish() kommt per Timer (gelöscht) – direkt prüfen, dass das Spiel vorbei ist
  check(ok && st.sub === 'over' && rounds >= 1, `${PARCOURS_MAPS[id].name}: ${st.round} Runden, Punkte ${ids.map((pid) => st.points[pid]).join('/')}, Tabelle passt`);
  t.game.dispose();
}

console.log(failed ? `\n${failed} FEHLER` : '\nAlles ok');
process.exit(failed ? 1 : 0);
