/**
 * Tests ohne Browser für Blitz-Chaos (`server/blitz.ts`, `shared/blitz.ts`, `server/blitzMicros.ts`,
 * `shared/blitzSolve.ts`): jedes Mikrospiel hat Befehl, Dauer und Erfolgsregel, gültige Parameter auf allen
 * Tempo-Stufen (und als Boss), Lösung schafft es / Patzer schafft es nicht / ohne Eingabe nicht (außer „Nicht
 * drücken“); Server-Entscheidung bei richtiger, falscher, zu später und unplausibler Eingabe; Leben, Ausscheiden,
 * Gnade, Platzierung; Tempo-Steigerung und Boss; Übung ohne Leben-Verlust; Verbindung weg; Wetten; Dauerlauf 2–12.
 * Aufruf: `npm run test:blitz`
 */
import { BlitzGame } from '../server/blitz';
import { blitzMake } from '../server/blitzMicros';
import { blitzBotChance } from '../server/blitzbot';
import { type MiniCtx, type MiniResult, OFFLINE_OUT_MS } from '../server/minigame';
import {
  BLITZ,
  BLITZ_BOSS_IDS,
  BLITZ_H,
  BLITZ_IDS,
  BLITZ_MICROS,
  BLITZ_W,
  BZ,
  type BlitzId,
  type BlitzMicro,
  type BlitzState,
  blitzEmpty,
  blitzIsBoss,
  blitzJudge,
  blitzSanitize,
  blitzTempoFactor,
  eggLand,
  gridCell,
} from '../shared/blitz';
import { blitzSolve } from '../shared/blitzSolve';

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

/** Wie der Server am Ende wertet: Meldung prüfen, dann bis zum Schluss auswerten */
function finalVerdict(m: BlitzMicro, raw: unknown, te: number) {
  const inp = blitzSanitize(m.id, raw, te);
  if (!inp) return 'unplausibel';
  const now = blitzJudge(m, inp, Math.min(te, m.dur), te >= m.dur);
  return now === 'open' ? blitzJudge(m, inp, m.dur, true) : now;
}

// ------------------------------------------------------------------ Mikrospiele

console.log('Mikrospiele: Befehl, Dauer, Regel:');
{
  check(BLITZ_IDS.length >= 12, `${BLITZ_IDS.length} Mikrospiele (mindestens 12)`);
  const bad = BLITZ_IDS.filter((id) => {
    const m = BLITZ_MICROS[id];
    return !/^[A-ZÄÖÜ ]+!$/.test(m.cmd) || m.cmd.length > 15 || !m.hint || m.hint.length > 30 || m.base < 3000 || m.base > 5000 || !m.icon;
  });
  check(!bad.length, `jedes hat Ein-Wort-Befehl (≤ 15 Zeichen, „…!“), kurze Zeile ≤ 30, Grunddauer 3–5 s${bad.length ? ': ' + bad.join(', ') : ''}`);
  check(new Set(BLITZ_IDS.map((id) => BLITZ_MICROS[id].cmd)).size === BLITZ_IDS.length, 'alle Befehle verschieden');
  check(BLITZ_BOSS_IDS.every((id) => BLITZ_IDS.includes(id)) && BLITZ_BOSS_IDS.length >= 4, `${BLITZ_BOSS_IDS.length} Boss-Varianten`);
  check(['flasche', 'kugel'].every((id) => BLITZ_MICROS[id as BlitzId].alt), 'Sensor-Spiele haben einen Hinweis für ohne Sensor');
}

console.log('Parameter gültig auf allen Tempo-Stufen (+ Boss):');
{
  const problems: string[] = [];
  for (const id of BLITZ_IDS) {
    for (let tempo = 0; tempo <= BLITZ.TEMPO_MAX; tempo++) {
      for (const boss of BLITZ_BOSS_IDS.includes(id) ? [false, true] : [false]) {
        for (let seed = 1; seed <= 40; seed++) {
          const m = blitzMake(id, seeded(seed * 97 + tempo), tempo, boss, 1);
          const tag = `${id} T${tempo}${boss ? ' Boss' : ''} #${seed}`;
          const want = Math.round(BLITZ_MICROS[id].base * blitzTempoFactor(tempo) * (boss ? BLITZ.BOSS_DUR : 1));
          if (m.dur !== want || m.dur < 1700) problems.push(`${tag}: Dauer ${m.dur}`);
          const inField = (x: number, y: number) => x >= 4 && x <= BLITZ_W - 4 && y >= 4 && y <= BLITZ_H - 4;
          switch (m.id) {
            case 'birnen': {
              const b = m.p.bulbs;
              const gap = Math.min(...b.flatMap((a, i) => b.slice(i + 1).map((c) => Math.hypot(a.x - c.x, a.y - c.y))));
              if (b.length < 3 || !b.every((q) => inField(q.x, q.y)) || gap < 2 * BZ.BULB_HIT - 4) problems.push(`${tag}: Birnen ${b.length}, Abstand ${gap.toFixed(0)}`);
              break;
            }
            case 'fangen':
              if (!m.p.eggs.every((e) => eggLand(e) <= m.dur - 150 && e.t0 >= 100 && inField(e.x, 50))) problems.push(`${tag}: Ei landet zu spät`);
              break;
            case 'toast':
              if (!(m.p.lo < m.p.hi && m.p.hi < 1 && m.p.hi / m.p.speed + 500 < m.dur)) problems.push(`${tag}: Toast nicht schaffbar (${(m.p.hi / m.p.speed).toFixed(0)} ms)`);
              break;
            case 'foto':
              if (!(m.p.at >= 800 && m.p.at + m.p.win <= m.dur - 300 && m.p.fakes.every((f) => f < m.p.at - 400))) problems.push(`${tag}: Blitz bei ${m.p.at} (+${m.p.win})`);
              break;
            case 'groesser':
              if (m.p.va === m.p.vb) problems.push(`${tag}: gleich groß`);
              break;
            case 'zaehlen':
              if (!m.p.opts.includes(m.p.ducks.length) || new Set(m.p.opts).size !== 3) problems.push(`${tag}: Antworten ${m.p.opts}`);
              break;
            case 'farbe':
              if (m.p.word === m.p.ink || !m.p.opts.includes(m.p.ink) || new Set(m.p.opts).size !== m.p.opts.length) problems.push(`${tag}: Farben`);
              break;
            case 'kugel':
              if (Math.hypot(m.p.hx - m.p.bx, m.p.hy - m.p.by) < 55) problems.push(`${tag}: Loch zu nah`);
              break;
            case 'putzen':
              if (!m.p.dirt.length || (boss && m.p.dirt.length !== BZ.GRID.cols * BZ.GRID.rows) || !m.p.dirt.every((i) => inField(gridCell(i).x + 12, gridCell(i).y + 12))) problems.push(`${tag}: Schmutz`);
              break;
            case 'socken':
              if (!m.p.socks.includes(0) || !m.p.socks.includes(1)) problems.push(`${tag}: nur eine Sorte Socken`);
              break;
            default:
              break;
          }
        }
      }
    }
  }
  check(!problems.length, `alle Parameter gültig${problems.length ? ': ' + problems.slice(0, 6).join(' | ') : ''}`);
  // Boss: mehr Teile und länger
  const nb = blitzMake('socken', seeded(3), 0, false, 1);
  const bb = blitzMake('socken', seeded(3), 0, true, 1);
  check(bb.dur > nb.dur * 1.5 && bb.id === 'socken' && nb.id === 'socken' && bb.p.socks.length > nb.p.socks.length, `Boss länger (${bb.dur} vs ${nb.dur} ms) und mehr Socken`);
  const t0 = blitzMake('birnen', seeded(4), 0, false, 1);
  const t5 = blitzMake('birnen', seeded(4), 5, false, 1);
  check(t5.dur < t0.dur * 0.6 && t5.id === 'birnen' && t0.id === 'birnen' && t5.p.bulbs.length > t0.p.bulbs.length, `Tempo 5: kürzer (${t5.dur} vs ${t0.dur} ms) und mehr Birnen`);
}

console.log('Erfolgsregel: Lösung schafft es, Patzer nicht, ohne Eingabe nicht:');
{
  for (const id of BLITZ_IDS) {
    let okHits = 0;
    let okRuns = 0;
    let failHits = 0;
    let emptyOk = 0;
    let runs = 0;
    const slow: string[] = [];
    for (let tempo = 0; tempo <= BLITZ.TEMPO_MAX; tempo++) {
      for (const boss of BLITZ_BOSS_IDS.includes(id) ? [false, true] : [false]) {
        for (let seed = 1; seed <= 25; seed++) {
          const m = blitzMake(id, seeded(seed * 31 + tempo * 7 + (boss ? 999 : 0)), tempo, boss, 1);
          const rnd = seeded(seed + 5);
          const good = blitzSolve(m, true, rnd);
          okRuns++;
          if (finalVerdict(m, good.i, good.te) === 'ok') okHits++;
          else if (slow.length < 3) slow.push(`T${tempo}${boss ? 'B' : ''}#${seed}`);
          const badPlan = blitzSolve(m, false, rnd);
          if (finalVerdict(m, badPlan.i, badPlan.te) === 'fail') failHits++;
          if (blitzJudge(m, blitzEmpty(m.id), m.dur, true) === 'ok') emptyOk++;
          runs++;
        }
      }
    }
    const want = id === 'kugel' ? 0.95 : 1;
    check(okHits / okRuns >= want && failHits === runs && (id === 'knopf' ? emptyOk === runs : emptyOk === 0),
      `${BLITZ_MICROS[id].icon} ${id} „${BLITZ_MICROS[id].cmd}“: Lösung ${okHits}/${okRuns}, Patzer ${failHits}/${runs}, ohne Eingabe ${id === 'knopf' ? 'geschafft' : 'daneben'} ${id === 'knopf' ? emptyOk : runs - emptyOk}/${runs}${slow.length ? ' – nicht geschafft: ' + slow.join(', ') : ''}`);
  }
  // Einzelregeln
  const fo = blitzMake('foto', seeded(9), 3, false, 1);
  if (fo.id === 'foto') {
    const at = fo.p.at;
    check(blitzJudge(fo, { taps: [at + 50] }, at + 60, false) === 'fail', 'Knipsen: schneller als 80 ms nach dem Blitz = zu früh');
    check(blitzJudge(fo, { taps: [at + 200] }, at + 210, false) === 'ok', 'Knipsen: 200 ms nach dem Blitz = Foto!');
    check(blitzJudge(fo, { taps: [at + fo.p.win + 30] }, at + fo.p.win + 40, false) === 'fail', 'Knipsen: zu spät');
  }
  const kn = blitzMake('knopf', seeded(2), 0, false, 1);
  check(blitzJudge(kn, { taps: [[5, 10, 500]] }, 600, false) === 'open' && blitzJudge(kn, { taps: [[BZ.KNOPF.x, BZ.KNOPF.y, 500]] }, 600, false) === 'fail', 'Nicht drücken: daneben tippen ist egal, auf den Knopf = raus');
  const bl = blitzMake('ballon', seeded(2), 0, false, 1);
  if (bl.id === 'ballon') {
    const burst = Array.from({ length: Math.ceil(bl.p.need + bl.p.slack) + 2 }, (_, i) => 200 + i * 120);
    check(blitzJudge(bl, { taps: burst }, 3000, false) === 'fail', `Ballon: ${burst.length} schnelle Tipps = geplatzt`);
  }
  const to = blitzMake('toast', seeded(2), 0, false, 1);
  if (to.id === 'toast') {
    const burnt = Math.round(300 + (to.p.hi + 0.05) / to.p.speed);
    check(blitzJudge(to, { d: 300, u: null }, burnt, false) === 'fail', 'Toast: zu lange gehalten = verbrannt (schon vor dem Loslassen)');
  }
}

console.log('Plausibilität (Server):');
{
  const g = blitzMake('groesser', seeded(1), 0, false, 1);
  check(blitzSanitize('groesser', { pick: 0, t: 40 }, 500) === null, 'Antwort nach 40 ms (unter 80 ms Reaktionszeit) → unplausibel');
  check(blitzSanitize('groesser', { pick: 0, t: 400 }, 500) !== null && g.id === 'groesser', 'Antwort nach 400 ms → in Ordnung');
  check(blitzSanitize('groesser', { pick: 0, t: 900 }, 500) === null, 'Antwort-Zeit nach dem Sendezeitpunkt → unplausibel');
  check(blitzSanitize('groesser', { pick: 5, t: 400 }, 500) === null, 'Antwort außerhalb der Karten → unplausibel');
  check(blitzSanitize('birnen', { taps: Array.from({ length: 90 }, (_, i) => [60, 80, i * 10]) }, 1000) === null, '90 Tipps in 1 s → unplausibel');
  check(blitzSanitize('ballon', { taps: [300, 200] }, 1000) === null, 'Zeiten rückwärts → unplausibel');
  check(blitzSanitize('fliege', { sw: [[[0, 80, 100], [110, 80, 101]]] }, 1000) === null, 'Wischen 110 px in 1 ms → unplausibel');
  check(blitzSanitize('socken', { s: [[-1, 300], [1, 330]] }, 1000) === null, 'zwei Socken 30 ms nacheinander → unplausibel');
  check(blitzSanitize('flasche', { e: [0, 0, 5] }, 1000) === null && blitzSanitize('flasche', { e: Array(40).fill(1) }, 1000) === null, 'Schüttel-Stärke 5 bzw. 40 Messwerte in 1 s → unplausibel');
  check(blitzSanitize('toast', { d: 600, u: 400 }, 1000) === null, 'Toast: losgelassen vor dem Drücken → unplausibel');
  check(blitzSanitize('kugel', { s: [[3, 0, 100]], m: 's' }, 1000) === null, 'Neigung 3 (> 1) → unplausibel');
  check(blitzSanitize('fangen', { s: [[500, 100]] }, 1000) === null, 'Korb außerhalb des Felds → unplausibel');
  check(blitzSanitize('birnen', 'quatsch', 1000) === null && blitzSanitize('birnen', null, 1000) === null, 'Unsinn → unplausibel');
}

// ------------------------------------------------------------------ Server mit virtueller Uhr

let now = 1_000_000;
Date.now = () => now;

/* eslint-disable @typescript-eslint/no-explicit-any */
function newGame(ids: string[], extra: Partial<MiniCtx> = {}) {
  const results: MiniResult[] = [];
  let changes = 0;
  const ctx: MiniCtx = {
    onChange: () => changes++,
    finish: (r) => results.push(r),
    isConnected: () => true,
    nameOf: (id) => id,
    mode: 'arcade',
    ...extra,
  };
  const pending: { at: number; fn: () => void; every?: number }[] = [];
  // Timer selbst abarbeiten (setTimeout läuft ja nicht mit der virtuellen Uhr)
  const game = new BlitzGame(ids, ctx);
  const g = game as any;
  g.timers.clear();
  g.timers.later = (ms: number, fn: () => void) => pending.push({ at: now + ms, fn });
  g.timers.every = (ms: number, fn: () => void) => pending.push({ at: now + ms, fn, every: ms });
  g.timers.clear = () => (pending.length = 0);
  // Countdown + Verbindungs-Wächter wie im Konstruktor neu anlegen
  g.timers.later(BLITZ.COUNTDOWN_MS, () => g.nextRound());
  g.timers.every(500, () => g.watch());
  g.rnd = seeded(77);
  /** Zeit bis `t` laufen lassen (Timer in Reihenfolge) */
  const runTo = (t: number) => {
    for (;;) {
      pending.sort((a, b) => a.at - b.at);
      const next = pending[0];
      if (!next || next.at > t) break;
      now = next.at;
      pending.shift();
      if (next.every) pending.push({ at: now + next.every, fn: next.fn, every: next.every });
      next.fn();
    }
    now = t;
  };
  const run = (ms: number) => runTo(now + ms);
  const snap = () => (game.snapshot() as { kind: 'blitz'; state: BlitzState }).state;
  /** Bis zur nächsten Phase `sub` laufen (höchstens 60 s) */
  const until = (sub: BlitzState['sub'], max = 60_000) => {
    const end = now + max;
    while (snap().sub !== sub && now < end) run(25);
    return snap().sub === sub;
  };
  const send = (id: string, plan: { i: unknown; te: number }, seq = snap().micro!.seq) => game.input(id, 'res', { seq, te: plan.te, i: plan.i });
  const seat = (id: string) => g.seats.get(id);
  /** Eine Runde spielen: jeder Spieler schickt seinen Plan, sobald sein Finger fertig wäre (null = nichts schicken) */
  const playRound = (who: Record<string, boolean | null>, seed = 1) => {
    if (!until('play')) return false;
    const m = snap().micro!;
    const start = g.playStart as number;
    const plans = Object.entries(who)
      .filter(([id, ok]) => ok !== null && snap().players[id]?.alive)
      .map(([id, ok], k) => ({ id, p: blitzSolve(m, !!ok, seeded(seed * 17 + k)) }))
      .filter((x) => !(m.id === 'knopf' && who[x.id]))
      .sort((a, b) => a.p.te - b.p.te);
    for (const { id, p } of plans) {
      if (snap().sub !== 'play') break;
      runTo(Math.max(now, start + p.te + 5));
      send(id, p, m.seq);
    }
    return until('result');
  };
  return { game, g, ctx, results, run, runTo, snap, until, send, seat, playRound, changes: () => changes };
}

console.log('Ablauf einer Runde (richtig / falsch / nichts / zu spät / unplausibel):');
{
  const t = newGame(['a', 'b', 'c', 'd', 'e']);
  t.g.forced = ['groesser'];
  check(t.snap().sub === 'countdown' && t.snap().micro === null, 'beginnt mit Countdown');
  t.until('cmd');
  const m = t.snap().micro!;
  check(m.id === 'groesser' && t.snap().round === 1, `Runde 1: ${m.id} „${BLITZ_MICROS[m.id].cmd}“ – Befehl wird gezeigt`);
  const good = blitzSolve(m, true, seeded(1));
  t.send('a', good);
  check(t.seat('a').v === null, 'Eingabe während des Befehls zählt noch nicht');
  t.until('play');
  const start = now;
  t.run(good.te + 30);
  t.send('a', good);
  check(t.snap().players.a.v === 'ok', `a tippt richtig → sofort ✓ (Live-Blick am TV)`);
  t.send('b', blitzSolve(m, false, seeded(2)));
  check(t.snap().players.b.v === 'fail', 'b tippt falsch → sofort ✗');
  t.send('d', { i: { pick: 0, t: 30 }, te: 40 });
  check(t.snap().players.d.v === 'fail' && t.seat('d').why === 'unplausibel', 'd antwortet nach 30 ms → unplausibel = ✗');
  t.send('e', { i: { pick: 0, t: 400 }, te: now - start + 2000 }, m.seq);
  check(t.snap().players.e.v === 'fail' && t.seat('e').why === 'unplausibel', 'e schickt Zeitstempel aus der Zukunft → unplausibel = ✗');
  t.send('c', good, m.seq + 7);
  check(t.snap().players.c.v === null, 'Meldung mit falscher Rundennummer wird ignoriert');
  // Zu spät: nach Ablauf + Spielraum (Timer der Auswertung noch nicht gelaufen)
  now = start + m.dur + BLITZ.GRACE_MS + 5;
  t.send('c', good);
  check(t.snap().players.c.v === null, 'c meldet sich nach Ablauf + 600 ms → zählt nicht');
  t.until('result');
  const s = t.snap();
  check(s.players.c.v === 'fail' && t.seat('c').why === 'keine Eingabe', 'Auswertung: c ohne Eingabe = ✗');
  check(s.players.a.lives === 3 && s.players.a.pts === 1 && s.players.b.lives === 2 && s.players.c.lives === 2 && s.players.d.lives === 2, 'a behält 3 ❤ (+1 Punkt), b/c/d verlieren je ein Leben');
  check(s.lost.length === 4 && !s.outNow.length, 'lost: 4 Spieler, niemand raus');
  t.send('c', good);
  check(t.snap().players.c.v === 'fail', 'Meldung nach der Auswertung ändert nichts');
}

console.log('Ende der Zeit, frühes Weiter, „Nicht drücken“:');
{
  const t = newGame(['a', 'b']);
  t.g.forced = ['knopf', 'birnen', 'ballon'];
  t.until('play');
  const m = t.snap().micro!;
  const start = now;
  t.until('result');
  check(now - start >= m.dur + BLITZ.GRACE_MS && t.snap().players.a.v === 'ok' && t.snap().players.b.v === 'ok', 'Nicht drücken: keiner drückt → nach Ablauf + 600 ms beide ✓');
  t.until('play');
  const m2 = t.snap().micro!;
  const s2 = now;
  const plan = blitzSolve(m2, true, seeded(3));
  t.run(plan.te + 10);
  t.send('a', plan);
  t.send('b', plan);
  t.until('result');
  check(now - s2 < m2.dur && t.snap().players.a.v === 'ok', `alle entschieden → weiter nach ${now - s2} ms statt ${m2.dur + BLITZ.GRACE_MS} ms`);
  t.until('play');
  const m3 = t.snap().micro!;
  const s3 = now;
  // Ballon: zwischendurch gemeldet, letzte Meldung geht verloren → Server wertet die letzte bekannte bis zum Ende
  const p3 = blitzSolve(m3, true, seeded(4));
  t.run(p3.te + 5);
  t.send('a', p3);
  check(t.snap().players.a.v === null, 'Ballon: vor Ablauf noch offen (könnte noch platzen)');
  t.until('result');
  check(t.snap().players.a.v === 'ok' && now - s3 >= m3.dur, 'Ballon: am Ende im grünen Bereich → ✓');
}

console.log('Leben, Ausscheiden, Platzierung, Gnade:');
{
  const t = newGame(['a', 'b', 'c']);
  // Runde für Runde: wer „falsch“ in der Liste steht, patzt; die anderen schaffen es
  const plan: string[][] = [['c'], ['c'], ['c', 'b'], ['b'], [], ['b']];
  t.g.forced = ['groesser', 'farbe', 'socken', 'birnen', 'socken', 'zaehlen', 'groesser'];
  let r = 0;
  while (t.results.length === 0 && r < 12 && t.snap().sub !== 'over') {
    const bad = plan[r] ?? [];
    if (!t.playRound({ a: true, b: !bad.includes('b'), c: !bad.includes('c') }, r + 1)) break;
    r++;
    if (r === 3) check(!t.snap().players.c.alive && t.snap().players.c.out === 3 && t.snap().outNow.includes('c'), 'c nach drei Patzern in Runde 3 raus');
    if (r === 5) check(t.snap().micro!.boss && t.snap().players.a.pts === 1 + 1 + 1 + 1 + BLITZ.BOSS_PTS, `Runde 5 ist Boss: +${BLITZ.BOSS_PTS} Punkte für a`);
  }
  t.until('over');
  const s = t.snap();
  check(s.sub === 'over' && s.winner === 'a' && s.players.b.out === 6, `b fliegt in Runde 6 – a gewinnt (Runden: ${r})`);
  t.run(BLITZ.END_MS + 100);
  const res = t.results[0];
  check(t.results.length === 1 && JSON.stringify(res.groups) === JSON.stringify([['a'], ['b'], ['c']]), `Platzierung nach Ausscheide-Runde: ${JSON.stringify(res?.groups)}`);
  check(!!res && res.subtitle.includes('a') && res.details.c.includes('Runde 3'), `Ergebnis: „${res?.subtitle}“, c: „${res?.details.c}“`);
}
{
  // Gleiche Runde raus → mehr Punkte vorn; Gnade, wenn alle Übrigen gleichzeitig raus wären
  const t = newGame(['a', 'b', 'c']);
  t.g.seats.get('b').lives = 1;
  t.g.seats.get('c').lives = 1;
  t.g.seats.get('b').pts = 5;
  t.g.seats.get('c').pts = 2;
  t.g.forced = ['groesser'];
  t.playRound({ a: true, b: false, c: false });
  t.until('over');
  t.run(BLITZ.END_MS + 100);
  check(JSON.stringify(t.results[0]?.groups) === JSON.stringify([['a'], ['b'], ['c']]), `b und c in derselben Runde raus → mehr Punkte (b) vorn: ${JSON.stringify(t.results[0]?.groups)}`);
}
{
  const t = newGame(['a', 'b', 'c']);
  t.g.seats.get('a').lives = 1;
  t.g.seats.get('b').lives = 1;
  t.g.seats.get('c').lives = 0;
  t.g.seats.get('c').alive = false;
  t.g.seats.get('c').out = 1;
  t.g.forced = ['farbe'];
  t.playRound({ a: false, b: false });
  const s = t.snap();
  check(s.mercy && s.players.a.alive && s.players.b.alive && s.players.a.lives === 1 && !s.outNow.length, 'Gnade: beide Letzten gleichzeitig daneben → niemand fliegt, je 1 ❤');
}

console.log('Tempo und Boss:');
{
  const t = newGame(['a', 'b']);
  const seen: { round: number; boss: boolean; tempo: number; id: BlitzId; dur: number; cmd: number }[] = [];
  let speedSeen = 0;
  let lastSub = '';
  while (t.snap().round < 16) {
    t.run(25);
    const s = t.snap();
    if (s.sub !== lastSub && s.sub === 'cmd') seen.push({ round: s.round, boss: s.micro!.boss, tempo: s.tempo, id: s.micro!.id, dur: s.micro!.dur, cmd: s.endsIn });
    if (s.sub !== lastSub && s.sub === 'speed') speedSeen++;
    lastSub = s.sub;
    // Alle schaffen alles (sonst wäre das Spiel vorbei)
    if (s.sub === 'play' && s.micro) for (const id of ['a', 'b']) if (s.players[id].v === null) {
      const p = blitzSolve(s.micro, true, seeded(s.round * 3 + id.length));
      if (p.te <= now - (t.g.playStart as number)) t.send(id, p);
    }
  }
  const bosses = seen.filter((x) => x.boss).map((x) => x.round);
  check(JSON.stringify(bosses) === JSON.stringify([5, 10, 15]) && seen.filter((x) => x.boss).every((x) => BLITZ_BOSS_IDS.includes(x.id)), `Boss in Runde ${bosses.join(', ')} (jede ${BLITZ.BOSS_EVERY}.), nur Boss-taugliche Spiele`);
  check(speedSeen === 3 && seen.find((x) => x.round === 6)!.tempo === 1 && seen.find((x) => x.round === 11)!.tempo === 2, `nach jedem Boss „SCHNELLER!“ und Tempo +1 (Runde 6: ${seen.find((x) => x.round === 6)?.tempo}, Runde 11: ${seen.find((x) => x.round === 11)?.tempo})`);
  const r1 = seen.find((x) => x.round === 1)!;
  const r11 = seen.find((x) => x.round === 11)!;
  check(r11.cmd < r1.cmd, `Befehl kürzer bei Tempo 2 (${r11.cmd} vs ${r1.cmd} ms)`);
  check(seen.filter((x) => !x.boss && x.tempo === 2).every((x) => x.dur < BLITZ_MICROS[x.id].base * 0.8), 'Mikrospiele bei Tempo 2 kürzer als 80 % der Grunddauer');
  const bossDur = seen.find((x) => x.round === 5)!;
  check(bossDur.dur >= BLITZ_MICROS[bossDur.id].base * 1.6, `Boss dauert länger (${bossDur.dur} ms)`);
  check(blitzIsBoss(5) && !blitzIsBoss(4) && blitzIsBoss(20), 'blitzIsBoss: jede 5. Runde');
  const ids = seen.slice(0, 15).filter((x) => !x.boss).map((x) => x.id);
  check(ids.every((id, i) => i === 0 || id !== ids[i - 1]), 'nie zweimal dasselbe Spiel hintereinander');
}

console.log('Übung (Aufwärmrunde):');
{
  const t = newGame(['a', 'b'], { practice: true });
  let rounds = 0;
  let boss = false;
  let lastSeq = -1;
  while (rounds < 25) {
    t.run(50);
    const s = t.snap();
    if (s.micro && s.micro.seq !== lastSeq) {
      lastSeq = s.micro.seq;
      rounds++;
      boss ||= s.micro.boss;
    }
  }
  const s = t.snap();
  check(s.practice && s.players.a.lives === 3 && s.players.b.lives === 3 && s.players.a.alive, `25 Runden ohne Eingabe: keine Leben weg`);
  check(s.tempo === 0 && !boss && t.results.length === 0, 'kein Tempo, kein Boss, kein Ende');
  check(!s.spectator.open, 'keine Wetten in der Übung');
}

console.log('Verbindung weg, entfernt, Wetten:');
{
  let offline = false;
  let offSince = 0;
  const gone = new Set<string>();
  const t = newGame(['a', 'b', 'c'], {
    isConnected: (id) => id !== 'c' || !offline,
    offlineMs: (id) => (id === 'c' && offline ? now - offSince : 0),
    isGone: (id) => gone.has(id),
  });
  t.g.forced = ['groesser', 'groesser', 'groesser', 'groesser', 'groesser', 'groesser'];
  t.until('play');
  offline = true;
  offSince = now;
  t.until('result');
  check(t.snap().players.c.away === true && t.snap().players.c.lives === 3 && t.snap().players.c.v === null, 'c ohne Verbindung: setzt aus, verliert kein Leben');
  t.run(OFFLINE_OUT_MS);
  check(!t.snap().players.c.alive, 'nach 15 s ohne Verbindung raus');
  // b wird vom VIP entfernt → sofort raus → a gewinnt
  t.until('play');
  gone.add('b');
  t.game.playerDisconnected('b');
  check(!t.snap().players.b.alive, 'vom VIP entfernt → sofort raus');
  t.until('over', 20_000);
  check(t.snap().winner === 'a', 'a bleibt allein übrig und gewinnt');
}
{
  const t = newGame(['a', 'b', 'c']);
  t.g.seats.get('c').lives = 1;
  t.g.forced = ['groesser', 'farbe', 'farbe', 'farbe'];
  t.playRound({ a: true, b: true, c: false });
  check(!t.snap().players.c.alive && t.snap().spectator.open, 'c raus, Wetten offen');
  t.game.input('c', 'bet', { on: 'a' });
  check(t.snap().spectator.bets.c === 'a', 'c tippt auf a');
  t.game.input('a', 'bet', { on: 'b' });
  check(!t.snap().spectator.bets.a, 'Lebende dürfen nicht wetten');
  // b patzt dreimal → a gewinnt, c bekommt den Wett-Bonus
  for (let k = 0; k < 3; k++) t.playRound({ a: true, b: false }, 10 + k);
  t.until('over');
  t.run(BLITZ.END_MS + 100);
  check(t.results[0]?.groups[0][0] === 'a' && (t.results[0]?.details.c ?? '').includes('🎲 +1'), `Wette richtig → c: „${t.results[0]?.details.c}“`);
}

console.log('Dauerlauf 2–12 Spieler (Bots mit sinkender Trefferquote):');
{
  for (const n of [2, 3, 5, 8, 12]) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const t = newGame(ids);
    const t0 = now;
    const rnd = seeded(n * 13);
    let lastSeq = -1;
    const plans = new Map<string, { i: unknown; te: number; seq: number }>();
    const end = now + 20 * 60_000;
    let maxTempo = 0;
    while (!t.results.length && now < end) {
      t.run(40);
      const s = t.snap();
      maxTempo = Math.max(maxTempo, s.tempo);
      if (s.sub === 'play' && s.micro && s.micro.seq !== lastSeq) {
        lastSeq = s.micro.seq;
        plans.clear();
        for (const id of ids) {
          if (!s.players[id].alive) continue;
          const ok = rnd() < blitzBotChance(s.tempo, s.micro.boss, 0.06);
          const p = blitzSolve(s.micro, ok, rnd);
          if (s.micro.id === 'knopf' && ok) continue;
          plans.set(id, { ...p, seq: s.micro.seq });
        }
      }
      if (s.sub === 'play' && s.micro) {
        const el = now - (t.g.playStart as number);
        for (const [id, p] of [...plans]) {
          if (p.te + 60 <= el) {
            t.game.input(id, 'res', { seq: p.seq, te: Math.min(p.te, el), i: p.i });
            plans.delete(id);
          }
        }
      }
    }
    const r = t.results[0];
    const all = r ? r.groups.flat().sort().join() : '';
    check(t.results.length === 1 && all === [...ids].sort().join() && t.snap().round <= BLITZ.MAX_ROUNDS,
      `${n} Spieler: Ende nach ${t.snap().round} Runden (${((now - t0) / 60000).toFixed(1)} min virtuell, Tempo bis ${maxTempo}), Sieger ${t.snap().winner ?? '–'}, ${r?.groups.length} Plätze`);
  }
}

console.log(failed ? `\n${failed} FEHLER` : '\nAlles ok');
process.exit(failed ? 1 : 0);
