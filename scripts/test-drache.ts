/**
 * Tests ohne Browser fürs Drachenboot (`server/drache.ts`, `shared/drache.ts`): Schlag-Erkennung aus Sensor-Folgen
 * (Zug vs. Zurückholen, ohne Kreisel, Zittern, Schütteln) und Tipp-Ersatz, Güte und Sync-Bonus, faire Normierung bei
 * ungleichen Teams (auch mit Offline-Paddler), Kommandos (SPURT, RUHE mit Bremse, ENDSPURT), Ende und Wertung
 * (Zielzeit, Fotofinish, Zeitlimit), Aufwärmrunde ohne Ende, Zeitstempel und Dauerlauf mit 2–12 Spielern.
 * Aufruf: `npm run test:drache`
 */
import { DracheGame } from '../server/drache';
import { type MiniCtx, type MiniResult } from '../server/minigame';
import {
  DRACHE,
  type DracheBeat,
  type DracheState,
  PADDEL,
  PaddelErkennung,
  type PaddelSample,
  PaddelTipp,
  drBotStroke,
  drGrade,
  drQuality,
  drTeamBeat,
} from '../shared/drache';

// Kein gespeicherter Ton-Versatz aus dem Gespräch: Tests rechnen mit dem Standard-Versatz
process.env.RHYTHMUS_FILE = '/nonexistent/drache-test-rhythmus.json';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};

// Fester Zufall, damit Läufe reproduzierbar sind
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ================================================================== Schlag-Erkennung

/** Halbe Sinuswelle um `center` (Breite `w` ms) mit Spitze `amp` – ein Schwung */
const burst = (t: number, center: number, w: number, amp: number) => (Math.abs(t - center) < w / 2 ? amp * Math.cos((Math.PI * (t - center)) / w) : 0);

/** Sensor-Folge: Züge (Achse +X) an `pulls`, Zurückholen (−X, schwächer) an `backs`, 60 Hz, etwas Zittern */
function paddleSamples(pulls: number[], backs: number[], o: { pull?: number; back?: number; end?: number; gyro?: boolean; rnd?: () => number } = {}) {
  const rnd = o.rnd ?? seeded(7);
  const end = o.end ?? Math.max(...pulls, ...backs) + 600;
  const out: PaddelSample[] = [];
  for (let t = 0; t <= end; t += 1000 / 60) {
    let x = 0;
    for (const c of pulls) x += burst(t, c, 320, o.pull ?? 460);
    for (const c of backs) x -= burst(t, c, 360, o.back ?? 280);
    const jit = () => (rnd() - 0.5) * 40;
    if (o.gyro === false) {
      // Ohne Kreisel: Beschleunigung (Schwerkraft auf z) + Schwung auf y
      out.push({ t, rot: null, acc: [jit() / 20, (Math.abs(x) / 460) * 16 + jit() / 20, 9.81 + jit() / 20] });
    } else out.push({ t, rot: [x + jit(), jit(), jit()], acc: [0, 0, 9.81] });
  }
  return out;
}

const detect = (samples: PaddelSample[]) => {
  const d = new PaddelErkennung();
  const strokes: number[] = [];
  for (const s of samples) {
    const r = d.push(s);
    if (r) strokes.push(r.t);
  }
  return { d, strokes };
};

console.log('Schlag-Erkennung (Bewegungssensor):');
{
  // 70 Schläge/min: Zug um den Schlag, Zurückholen ≈ 430 ms später
  const pulls = Array.from({ length: 20 }, (_, i) => 500 + i * 860);
  const backs = pulls.map((p) => p + 430);
  const { d, strokes } = detect(paddleSamples(pulls, backs));
  check(d.gyro, 'Kreisel erkannt');
  check(strokes.length === pulls.length, `20 Züge mit Zurückholen → ${strokes.length} Schläge (Zurückholen zählt nicht)`);
  const errs = strokes.map((t, i) => Math.abs(t - pulls[i]));
  check(Math.max(...errs) <= 25, `Zeitpunkt = Spitze des Zugs (höchstens ${Math.max(...errs).toFixed(0)} ms daneben)`);
}
{
  // Erster Schwung war das Zurückholen: einmal falsch, danach lernt die Erkennung die Zug-Richtung
  const pulls = Array.from({ length: 12 }, (_, i) => 900 + i * 860);
  const backs = [470, ...pulls.map((p) => p + 430)];
  const { strokes } = detect(paddleSamples(pulls, backs));
  const late = strokes.filter((t) => t > pulls[2] - 200);
  const lateErr = late.map((t) => Math.min(...pulls.map((p) => Math.abs(t - p))));
  check(strokes.length <= pulls.length + 2, `Start mit Zurückholen: ${strokes.length} Schläge bei ${pulls.length} Zügen`);
  check(late.length === pulls.length - 2 && Math.max(...lateErr) <= 25, `ab dem 3. Zug genau einer pro Zug, auf dem Zug (${late.length}/${pulls.length - 2})`);
}
{
  // Gleich starkes Hin und Her (z. B. Schütteln): Gegenrichtung zählt nur, wenn sie klar kräftiger ist
  const pulls = Array.from({ length: 10 }, (_, i) => 500 + i * 860);
  const backs = pulls.map((p) => p + 430);
  const { strokes } = detect(paddleSamples(pulls, backs, { back: 460 }));
  check(strokes.length === pulls.length, `gleich starkes Zurückholen: trotzdem nur die Züge (${strokes.length})`);
}
{
  const { strokes } = detect(paddleSamples([], [], { end: 5000, pull: 0 }).map((s) => ({ ...s, rot: [s.rot![0] + 60, 20, 10] as [number, number, number] })));
  check(strokes.length === 0, 'Handy ruhig in der Hand (Zittern, ≤ 80 °/s) → kein Schlag');
}
{
  // Schnelles Schütteln: Schwünge alle 150 ms → höchstens einer pro MIN_GAP
  const pulls = Array.from({ length: 30 }, (_, i) => 300 + i * 150);
  const samples: PaddelSample[] = [];
  for (let t = 0; t < 5000; t += 1000 / 60) {
    let x = 0;
    for (const c of pulls) x += burst(t, c, 140, 600);
    samples.push({ t, rot: [x, 0, 0], acc: [0, 0, 9.81] });
  }
  const { strokes } = detect(samples);
  const gaps = strokes.slice(1).map((t, i) => t - strokes[i]);
  check(gaps.every((g) => g >= PADDEL.MIN_GAP_MS), `Schütteln: Mindestabstand ${PADDEL.MIN_GAP_MS} ms zwischen Schlägen (${strokes.length} statt 30)`);
}
{
  // Lange durchgehaltene Drehung: ein Schlag, nicht mehrere
  const samples: PaddelSample[] = [];
  for (let t = 0; t < 2000; t += 1000 / 60) samples.push({ t, rot: [t > 200 && t < 1700 ? 400 : 0, 0, 0], acc: [0, 0, 9.81] });
  const { strokes } = detect(samples);
  check(strokes.length <= 3, `1,5 s Dauerdrehung → ${strokes.length} Schläge (nicht dauernd)`);
}
{
  const pulls = Array.from({ length: 12 }, (_, i) => 500 + i * 860);
  const { d, strokes } = detect(paddleSamples(pulls, pulls.map((p) => p + 430), { gyro: false }));
  check(!d.gyro, 'ohne Kreisel: Beschleunigung');
  const near = strokes.filter((t) => pulls.some((p) => Math.abs(t - p) <= 40)).length;
  check(near === pulls.length, `ohne Kreisel jeder Zug erkannt (${near}/${pulls.length})`);
}

console.log('Ersatz ohne Sensor (Tippen):');
{
  const tipp = new PaddelTipp();
  const taps = Array.from({ length: 10 }, (_, i) => i * 860);
  const ok = taps.filter((t) => tipp.tap(t)).length;
  check(ok === 10, 'Tippen im Takt: jeder Tipp ein Schlag');
  const t2 = new PaddelTipp();
  check(t2.tap(1000) && !t2.tap(1040) && t2.tap(1300), 'zwei Finger fast gleichzeitig zählen einmal');
}

// ================================================================== Güte, Sync

console.log('Güte und Sync:');
{
  check(drQuality(0) === 1 && drQuality(-90) === 1 && drQuality(90) === 1, 'bis ±90 ms volle Güte');
  check(Math.abs(drQuality(170) - 0.65) < 0.01 && Math.abs(drQuality(-DRACHE.OK_MS) - DRACHE.Q_EDGE) < 1e-9, `linear abfallend bis ${DRACHE.OK_MS} ms`);
  check(drQuality(400) === DRACHE.Q_MISS, 'daneben: kleiner Rest');
  check(drGrade(50) === 'perfekt' && drGrade(-150) === 'gut' && drGrade(250) === 'knapp' && drGrade(-350) === 'daneben', 'Bewertung perfekt/gut/knapp/daneben');
  const perfect = drTeamBeat([0, 5, -5, 10].map((t) => ({ q: 1, t })), 4);
  check(Math.abs(perfect.thrust - 1.8) < 1e-9 && perfect.sync === 1, `4 von 4 im Takt, dicht beieinander → Schub ${perfect.thrust.toFixed(2)} (= 1 + Sync-Bonus 0,8)`);
  const loose = drTeamBeat([-120, -40, 40, 120].map((t) => ({ q: drQuality(t), t })), 4);
  check(loose.thrust < perfect.thrust * 0.85, `4 von 4, aber auseinander (±120 ms) → Schub ${loose.thrust.toFixed(2)}`);
  const half = drTeamBeat([0, 0].map((t) => ({ q: 1, t })), 4);
  check(half.thrust <= perfect.thrust / 3 + 1e-9, `nur 2 von 4 paddeln → Schub ${half.thrust.toFixed(2)} (höchstens ein Drittel)`);
  const rnd = seeded(3);
  let wild = 0;
  for (let k = 0; k < 200; k++) wild += drTeamBeat([0, 1, 2, 3].map(() => (rnd() - 0.5) * 860).map((t) => ({ q: drQuality(t), t })), 4).thrust;
  wild /= 200;
  check(wild < perfect.thrust * 0.4, `wildes Durcheinander (zufällig im Takt verteilt) → Schub ${wild.toFixed(2)} im Mittel`);
  const two = drTeamBeat([0, 0].map((t) => ({ q: 1, t })), 2);
  check(two.thrust === perfect.thrust, 'Kraft pro Kopf: 2 von 2 = 4 von 4');
  check(drTeamBeat([], 3).thrust === 0 && drTeamBeat([{ q: 1, t: 0 }], 0).thrust === 0, 'niemand paddelt / niemand da → kein Schub');
}

// ================================================================== Spiel auf virtueller Uhr

let now = 1_000_000;
Date.now = () => now;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Planner = (id: string, beat: DracheBeat, st: DracheState) => number | number[] | null;

function newGame(ids: string[], extra: Partial<MiniCtx> = {}, teams?: { A: string[]; B: string[] }) {
  const results: MiniResult[] = [];
  const ctx: MiniCtx = {
    onChange() {},
    finish: (r) => results.push(r),
    isConnected: () => true,
    nameOf: (id) => id,
    mode: 'arcade',
    ...(teams ? { teams: { ...teams, label: '' } } : {}),
    ...extra,
  };
  const game = new DracheGame(ids, ctx);
  const g = game as any;
  g.timers.clear();
  const pending: { at: number; fn: () => void }[] = [];
  g.timers.later = (ms: number, fn: () => void) => pending.push({ at: now + ms, fn });
  g.timers.every = () => {};
  const flush = () => {
    for (const p of [...pending]) {
      if (p.at > now) continue;
      pending.splice(pending.indexOf(p), 1);
      p.fn();
    }
  };
  const snap = () => (game.snapshot() as { kind: 'drache'; state: DracheState }).state;
  // Geplante Schläge (Serverzeit) – kommen mit 40 ms Netz-Verzögerung an
  const queue: { at: number; id: string; t: number }[] = [];
  const planned = new Set<string>();
  let planner: Planner | null = null;
  const step = () => {
    now += DRACHE.TICK_MS;
    for (const q of queue.filter((x) => x.at <= now)) {
      queue.splice(queue.indexOf(q), 1);
      game.input(q.id, 'stroke', { t: q.t });
    }
    g.tick(now, DRACHE.TICK_MS / 1000);
    flush();
    if (planner) {
      const st = snap();
      for (const b of st.beats) {
        for (const id of ids) {
          const key = `${id}-${b.i}`;
          if (planned.has(key)) continue;
          planned.add(key);
          const r = planner(id, b, st);
          for (const t of r === null ? [] : Array.isArray(r) ? r : [r]) queue.push({ at: t + 40, id, t });
        }
      }
    }
  };
  const run = (ms: number, until?: () => boolean) => {
    const end = now + ms;
    while (now < end && !(until?.() ?? false)) step();
  };
  const team = (t: 'A' | 'B') => Object.entries(snap().players).filter(([, p]) => p.t === t).map(([id]) => id);
  return {
    game,
    g,
    snap,
    run,
    step,
    results,
    team,
    plan: (p: Planner | null) => (planner = p),
  };
}

/** Exakt auf den Schlag (bzw. mit fester Abweichung je Spieler) – RUHE wird eingehalten */
const exact = (dev: (id: string) => number = () => 0): Planner => (id, b, st) => (b.k === 'r' ? null : b.at + st.shift + dev(id));
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

console.log('Start, Trommel und Zeitstempel:');
{
  const t = newGame(ids(4));
  const s0 = t.snap();
  check(s0.sub === 'countdown' && s0.endsIn === DRACHE.COUNTDOWN_MS && s0.len === DRACHE.LENGTH, `Countdown ${DRACHE.COUNTDOWN_MS / 1000} s, Strecke ${DRACHE.LENGTH} m`);
  check(s0.beats.length >= 3 && s0.beats[0].at === s0.t0 && s0.beats.every((b) => b.at <= s0.t0 + DRACHE.LOOKAHEAD_MS), `erster Trommelschlag genau beim Start, ${s0.beats.length} Schläge schon im Countdown bekannt`);
  check(s0.shift === DRACHE.SHIFT_DEFAULT, `ohne Soundcheck Versatz ${s0.shift} ms`);
  t.game.input('p1', 'stroke', { t: now });
  check(t.snap().players.p1.n === 1 && t.snap().players.p1.g === null, 'im Countdown probepaddeln: Figur bewegt sich, zählt nicht');
  t.run(DRACHE.COUNTDOWN_MS + 100);
  const s = t.snap();
  check(s.sub === 'race' && s.limit === DRACHE.RACE_MS, 'nach dem Countdown läuft das Rennen');
  const gaps = s.beats.slice(1).map((b, i) => b.at - s.beats[i].at);
  check(gaps.every((g) => g === DRACHE.BEAT_MS), `gleichmäßiger Takt (${DRACHE.BEAT_MS} ms)`);
  // Zeitstempel mitten auf einem kommenden Schlag
  const b = s.beats.find((x) => x.at + s.shift > now + 100)!;
  now = b.at + s.shift - 20;
  t.game.input('p2', 'stroke', { t: b.at + s.shift + 10 });
  check(t.snap().players.p2.g === 'perfekt', 'Schlag 10 ms nach der Trommel (+ Versatz): PERFEKT');
  t.game.input('p3', 'stroke', { t: -5 });
  check(t.snap().players.p3.g !== null, 'unplausibler Zeitstempel → Ankunftszeit zählt');
  t.game.input('p4', 'stroke', { t: now - 1400 });
  check(t.snap().players.p4.g === null, 'Schlag für einen schon gewerteten Takt (zu spät angekommen) zählt nicht');
  t.game.dispose();
}

console.log('Takt- und Sync-Bonus im Rennen:');
{
  // Gelb: alle exakt zusammen; Blau: genauso oft im Takt, aber jeder mit eigener Abweichung (±150 ms)
  const t = newGame(ids(8), {}, { A: ['p1', 'p2', 'p3', 'p4'], B: ['p5', 'p6', 'p7', 'p8'] });
  const devB: Record<string, number> = { p5: -150, p6: -50, p7: 50, p8: 150 };
  t.plan(exact((id) => devB[id] ?? 0));
  t.run(30_000);
  const s = t.snap();
  check(s.boats.A.x > s.boats.B.x * 1.25, `synchron ${s.boats.A.x.toFixed(0)} m vs. auseinander ${s.boats.B.x.toFixed(0)} m nach 27 s`);
  check(s.boats.A.sync > 90 && s.boats.B.sync < 60, `Sync-Balken Gelb ${s.boats.A.sync} %, Blau ${s.boats.B.sync} %`);
  t.game.dispose();
}
{
  const rnd = seeded(11);
  const t = newGame(ids(8), {}, { A: ['p1', 'p2', 'p3', 'p4'], B: ['p5', 'p6', 'p7', 'p8'] });
  // Blau paddelt wild: im eigenen Tempo (≈ 1,3× so schnell), ohne auf die Trommel zu hören
  t.plan((id, b, st) => (id <= 'p4' ? exact()(id, b, st) : b.k === 'r' ? null : b.at + st.shift + (rnd() - 0.5) * 860));
  t.run(30_000);
  const s = t.snap();
  check(s.boats.A.x > s.boats.B.x * 2, `im Takt ${s.boats.A.x.toFixed(0)} m vs. wildes Durcheinander ${s.boats.B.x.toFixed(0)} m`);
  t.game.dispose();
}
{
  // Dauertippen: 6 Schläge pro Takt → HEKTISCH, bringt kaum etwas
  const t = newGame(ids(2), {}, { A: ['p1'], B: ['p2'] });
  t.plan((id, b, st) => (b.k === 'r' ? null : id === 'p1' ? b.at + st.shift : [-300, -180, -60, 60, 180, 300].map((d) => b.at + st.shift + d)));
  let hektisch = 0;
  t.run(20_000, () => {
    if (t.snap().players.p2.g === 'hektisch') hektisch++;
    return false;
  });
  const s = t.snap();
  check(hektisch > 20, 'Dauertippen wird als HEKTISCH gemeldet');
  check(s.boats.A.x > s.boats.B.x * 2.5, `ein Schlag im Takt ${s.boats.A.x.toFixed(0)} m vs. Dauertippen ${s.boats.B.x.toFixed(0)} m`);
  t.game.dispose();
}

console.log('Faire Normierung bei ungleichen Teams:');
for (const [a, b] of [[2, 4], [3, 2], [1, 5], [5, 6]] as [number, number][]) {
  const all = ids(a + b);
  const t = newGame(all, {}, { A: all.slice(0, a), B: all.slice(a) });
  t.plan(exact());
  t.run(25_000);
  const s = t.snap();
  const d = Math.abs(s.boats.A.x - s.boats.B.x) / Math.max(s.boats.A.x, s.boats.B.x);
  check(d < 0.01, `${a} gegen ${b}, beide perfekt: ${s.boats.A.x.toFixed(1)} m / ${s.boats.B.x.toFixed(1)} m`);
  t.game.dispose();
}
{
  // Ein Paddler im großen Team ist offline: zählt nicht mit (sonst wäre das Team bestraft)
  const all = ids(6);
  const t = newGame(all, { isConnected: (id) => id !== 'p6' }, { A: all.slice(0, 2), B: all.slice(2) });
  t.plan(exact());
  t.run(25_000);
  const s = t.snap();
  check(Math.abs(s.boats.A.x - s.boats.B.x) / s.boats.A.x < 0.01 && s.boats.B.n === 3, `2 gegen 4 (davon 1 offline): ${s.boats.A.x.toFixed(1)} m / ${s.boats.B.x.toFixed(1)} m, aktiv ${s.boats.B.n}`);
  check(s.players.p6.off === true, 'Offline-Paddler am TV markiert');
  t.game.dispose();
}
{
  // Wer nicht paddelt, fehlt seinem Team
  const all = ids(4);
  const t = newGame(all, {}, { A: ['p1', 'p2'], B: ['p3', 'p4'] });
  t.plan((id, b, st) => (id === 'p4' ? null : exact()(id, b, st)));
  t.run(25_000);
  const s = t.snap();
  check(s.boats.B.x < s.boats.A.x * 0.6, `einer im Team paddelt nicht: ${s.boats.B.x.toFixed(0)} m statt ${s.boats.A.x.toFixed(0)} m`);
  t.game.dispose();
}

console.log('Kommandos des Trommlers:');
{
  const t = newGame(ids(4), {}, { A: ['p1', 'p2'], B: ['p3', 'p4'] });
  (t.game as any).rnd = seeded(5);
  t.plan(exact());
  const seen = new Map<number, DracheBeat>();
  const cmds = new Map<number, { k: string; from: number; to: number }>();
  t.run(70_000, () => {
    const s = t.snap();
    for (const b of s.beats) seen.set(b.i, b);
    if (s.cmd) cmds.set(s.cmd.seq, s.cmd);
    return s.sub === 'over';
  });
  const list = [...cmds.values()];
  const spurt = list.find((c) => c.k === 'spurt');
  const ruhe = list.find((c) => c.k === 'ruhe');
  check(!!spurt && !!ruhe, `Kommandos im Rennen: ${list.map((c) => c.k).join(', ')}`);
  if (spurt) {
    const bs = [...seen.values()].filter((b) => b.i >= spurt.from && b.i <= spurt.to).sort((a, b) => a.i - b.i);
    const gaps = bs.slice(1).map((b, i) => b.at - bs[i].at);
    check(bs.length === DRACHE.SPURT_BEATS && bs.every((b) => b.k === 'f') && gaps.every((g) => g === DRACHE.FAST_MS), `SPURT: ${bs.length} schnelle Schläge im Abstand ${DRACHE.FAST_MS} ms`);
  }
  if (ruhe) {
    const bs = [...seen.values()].filter((b) => b.i >= ruhe.from && b.i <= ruhe.to);
    check(bs.length === DRACHE.RUHE_BEATS && bs.every((b) => b.k === 'r'), `RUHE: ${bs.length} stumme Schläge`);
  }
  const end = list.find((c) => c.k === 'end');
  check(!!end && end.to === -1, 'ENDSPURT kommt (ab 80 % der Strecke)');
  if (end) {
    const after = [...seen.values()].filter((b) => b.i >= end.from);
    check(after.length > 3 && after.every((b) => b.k === 'f'), `nach dem ENDSPURT nur noch schnelle Schläge (${after.length})`);
  }
  t.game.dispose();
}
{
  // RUHE: wer paddelt, bremst
  const t = newGame(ids(2), {}, { A: ['p1'], B: ['p2'] });
  const g = t.g;
  t.plan(exact());
  t.run(DRACHE.COUNTDOWN_MS + 8000);
  // Ruhe-Kommando von Hand für die nächsten Schläge
  g.cmd = { k: 'ruhe', seq: 99, from: g.nextIdx, to: g.nextIdx + DRACHE.RUHE_BEATS - 1 };
  g.nextCmdAt = Infinity;
  // p2 paddelt in der Ruhe trotzdem
  t.plan((id, b, st) => (b.k === 'r' ? (id === 'p2' ? b.at + st.shift : null) : b.at + st.shift));
  let psst = false;
  t.run(8000, () => {
    psst ||= t.snap().players.p2.g === 'psst';
    return false;
  });
  const s = t.snap();
  check(psst, 'Paddeln in der RUHE: Handy/TV zeigen PSST');
  check(s.boats.A.x > s.boats.B.x + 2, `still gehalten ${s.boats.A.x.toFixed(1)} m vs. in der Ruhe gepaddelt ${s.boats.B.x.toFixed(1)} m`);
  t.game.dispose();
}

console.log('Ende und Wertung:');
{
  const all = ids(6);
  const t = newGame(all, {}, { A: all.slice(0, 3), B: all.slice(3) });
  const rnd = seeded(21);
  t.plan((id, b, st) => (b.k === 'r' ? null : b.at + st.shift + (id <= 'p3' ? 0 : (rnd() - 0.5) * 300)));
  t.run(DRACHE.RACE_MS + 20_000, () => t.results.length > 0);
  const s = t.snap();
  const r = t.results[0];
  check(s.sub === 'over' && s.winner === 'A', `Gelb im Ziel nach ${((s.boats.A.fin ?? 0) / 1000).toFixed(1)} s, Blau ${s.boats.B.fin === null ? 'nicht im Ziel' : `${((s.boats.B.fin ?? 0) / 1000).toFixed(1)} s`}`);
  check(!!s.photo && s.photo.A === DRACHE.LENGTH && s.photo.B < DRACHE.LENGTH, `Fotofinish-Bild: Gelb an der Linie, Blau bei ${s.photo?.B.toFixed(1)} m`);
  check(!!r && r.groups.length === 2 && r.groups[0].join() === 'p1,p2,p3' && r.coins?.[0] === 10, `Ergebnis: Sieger Gelb (${r?.groups[0].join(', ')}), Münzen ${r?.coins?.join('/')}`);
  check(!!r && /Team Gelb/.test(r.subtitle), `Untertitel: ${r?.subtitle}`);
  check(!!r && Object.values(r.details).every((d) => d.length <= 16), `Details ≤ 16 Zeichen (${r?.details.p1} / ${r?.details.p4})`);
  t.game.dispose();
}
{
  // Zwei gleich gute Teams: knapp – Fotofinish (oder totes Rennen)
  const all = ids(4);
  const t = newGame(all, {}, { A: ['p1', 'p2'], B: ['p3', 'p4'] });
  // Blau: ein Paddler drei Schläge lang 100 ms zu spät – sonst gleich
  t.plan((id, b, st) => (b.k === 'r' ? null : b.at + st.shift + (id === 'p4' && b.i >= 10 && b.i < 13 ? 100 : 0)));
  t.run(DRACHE.RACE_MS + 20_000, () => t.results.length > 0);
  const s = t.snap();
  const r = t.results[0];
  check(s.photo !== null && s.photo.ms >= 0 && s.photo.ms <= DRACHE.PHOTO_MS, `knappes Rennen: ${s.photo?.ms} ms Abstand`);
  check(!!r && (/Fotofinish/.test(r.subtitle) || /Totes Rennen/.test(r.subtitle)), `Untertitel: ${r?.subtitle}`);
  t.game.dispose();
}
{
  // Niemand paddelt: nach dem Zeitlimit entscheidet die Strecke (beide 0 m → totes Rennen)
  const t = newGame(ids(3));
  t.run(DRACHE.COUNTDOWN_MS + DRACHE.RACE_MS + DRACHE.END_MS + 500, () => t.results.length > 0);
  const r = t.results[0];
  check(t.snap().winner === 'draw' && !!r && r.groups.length === 1 && r.coins?.[0] === 6, `ohne Paddeln nach ${DRACHE.RACE_MS / 1000} s: ${r?.subtitle}`);
  t.game.dispose();
}
{
  // Zeitlimit mit Vorsprung
  const t = newGame(ids(2), {}, { A: ['p1'], B: ['p2'] });
  t.plan((id, b, st) => (b.k === 'r' || b.i % 3 ? null : b.at + st.shift + (id === 'p2' ? 200 : 0)));
  t.run(DRACHE.COUNTDOWN_MS + DRACHE.RACE_MS + DRACHE.END_MS + 500, () => t.results.length > 0);
  const s = t.snap();
  const r = t.results[0];
  check(s.boats.A.fin === null && s.winner === 'A' && !!r && /Zeit um/.test(r.subtitle), `Zeit um, keiner im Ziel: ${r?.subtitle}`);
  t.game.dispose();
}

console.log('Aufwärmrunde:');
{
  const t = newGame(ids(4), { practice: true });
  const s0 = t.snap();
  check(s0.sub === 'race' && s0.practice === true && s0.len === 0 && s0.limit === 0 && s0.endsIn === 0, 'gleich los, ohne Countdown, ohne Ziel und ohne Uhr');
  t.plan(exact());
  const kinds = new Set<string>();
  t.run(170_000, () => {
    const c = t.snap().cmd;
    if (c) kinds.add(c.k);
    return false;
  });
  const s = t.snap();
  check(s.sub === 'race' && t.results.length === 0 && s.boats.A.x > DRACHE.LENGTH, `nach 170 s noch im Rennen, ${s.boats.A.x.toFixed(0)} m – kein Ende`);
  check(kinds.has('spurt') && kinds.has('ruhe') && !kinds.has('end'), `Kommandos zum Üben: ${[...kinds].join(', ')} (kein Endspurt)`);
  t.game.dispose();
}

console.log('Dauerlauf 2–12 Spieler (Bots mit leichter Takt-Ungenauigkeit):');
{
  const times: string[] = [];
  let okAll = true;
  for (let n = 2; n <= 12; n++) {
    const rnd = seeded(100 + n);
    const t = newGame(ids(n));
    (t.game as any).rnd = rnd;
    const feel = new Map(ids(n).map((id) => [id, { sigma: 45 + rnd() * 55, miss: 0.02 + rnd() * 0.04, oops: 0.03 + rnd() * 0.07 }]));
    t.plan((id, b, st) => drBotStroke(b, st.shift, feel.get(id)!, rnd));
    t.run(DRACHE.COUNTDOWN_MS + DRACHE.RACE_MS + DRACHE.END_MS + 2000, () => t.results.length > 0);
    const s = t.snap();
    const r = t.results[0];
    const fin = [s.boats.A.fin, s.boats.B.fin].filter((f): f is number => f !== null);
    const first = fin.length ? Math.min(...fin) / 1000 : NaN;
    const sizes = `${t.team('A').length}:${t.team('B').length}`;
    const ok = !!r && r.groups.flat().length === n && first >= 45 && first <= 95 && Number.isFinite(s.boats.A.x + s.boats.B.x);
    okAll &&= ok;
    times.push(`${n} (${sizes}) ${first.toFixed(0)} s`);
    t.game.dispose();
  }
  check(okAll, `jedes Rennen endet mit Ergebnis, Sieger nach 45–95 s: ${times.join(' · ')}`);
}

console.log(failed ? `\n${failed} FEHLER` : '\nAlles ok');
process.exit(failed ? 1 : 0);
