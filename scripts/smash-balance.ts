/**
 * Smash-Arena: grobe Balance-Probe der Figuren mit dem Bot-Gehirn (`smashThink` aus server/botclient.ts) auf virtueller Uhr.
 * Jede Paarung 1 gegen 1 (beide Seiten, beide Bühnen), dazu Vierer-Partien quer durch alle Figuren.
 * Aufruf: `npx tsx scripts/smash-balance.ts [Partien pro Paarung, Standard 24]`
 */
import { SmashGame } from '../server/smash';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { type SmashMem, smashThink } from '../server/botclient';
import { SMASH, SMASH_STAGES, type SmashCharId } from '../shared/smash';
import { SMASH_CHARS, SMASH_CHAR_IDS } from '../shared/smashChars';
import type { SmashState } from '../shared/types';

// Virtuelle Uhr inkl. setTimeout (die Bots lassen SCHLAG/SPEZIAL zeitversetzt los)
let now = 1_000_000;
Date.now = () => now;
let timers: { at: number; fn: () => void }[] = [];
(globalThis as { setTimeout: unknown }).setTimeout = (fn: () => void, ms = 0) => {
  timers.push({ at: now + ms, fn });
  return 0;
};
const runTimers = () => {
  const due = timers.filter((t) => t.at <= now);
  timers = timers.filter((t) => t.at > now);
  for (const t of due) t.fn();
};

/** Pro Figur: Leben verloren durch eigenen Absturz bzw. durch Gegner, verteilte K.O.s, Prozente beim Rausfliegen */
const diag: Record<string, { self: number; died: number; kos: number; pctSum: number }> = {};
const D = (c: SmashCharId) => (diag[c] ??= { self: 0, died: 0, kos: 0, pctSum: 0 });

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Eine Partie mit diesen Figuren (Reihenfolge = Startplätze von links) – liefert die Figur des Siegers (null = keiner) */
function match(chars: SmashCharId[], stage: number): { winner: SmashCharId | null; ms: number; kos: number[] } {
  const ids = chars.map((_, i) => `p${i}`);
  const results: MiniResult[] = [];
  const charOf = (id: string) => chars[ids.indexOf(id)];
  let g: any = null;
  const log = (kind: string, d: Record<string, unknown>) => {
    const victim = (kind === 'ko' ? d.o : d.p) as string;
    const v = D(charOf(victim));
    v.pctSum += g.fighters.get(victim).pct;
    if (kind === 'ko') {
      v.died++;
      D(charOf(d.p as string)).kos++;
    } else v.self++;
  };
  const ctx: MiniCtx = { onChange() {}, finish: (r) => results.push(r), isConnected: () => true, nameOf: (id) => id, mode: 'arcade', log };
  const game = new SmashGame(ids, ctx, new Map(ids.map((id, i) => [id, chars[i]])));
  g = game as any;
  g.timers.clear();
  g.stage = SMASH_STAGES[stage];
  const main = g.stage.platforms.find((p: { solid: boolean }) => p.solid);
  ids.forEach((id, i) => {
    const f = g.fighters.get(id);
    f.x = main.x + 40 + (i * (main.w - 80)) / Math.max(1, ids.length - 1);
    f.face = f.x < main.x + main.w / 2 ? 1 : -1;
  });
  now += SMASH.COUNTDOWN_MS;
  g.start();
  g.timers.clear();
  g.last = now;
  timers = [];
  const t0 = now;
  const mems: SmashMem[] = ids.map(() => ({ shieldUntil: 0, lastJump: 0, lastA: 0, lastB: 0, stick: '', stickAt: 0, aUntil: 0, bUntil: 0 }));
  // Jeder Bot denkt wie im echten Spiel etwa alle 50–110 ms (nach einem neuen Stand)
  const nextThink = ids.map(() => now + Math.random() * 100);
  while (g.sub === 'fight' && now - t0 < SMASH.TIME_MS + 1000) {
    now += SMASH.TICK_MS;
    g.tick(now, SMASH.TICK_MS / 1000);
    runTimers();
    const st = (game.snapshot() as { state: SmashState }).state;
    ids.forEach((id, i) => {
      const me = st.fighters[id];
      if (now < nextThink[i] || me?.state !== 'fight') return;
      nextThink[i] = now + 50 + Math.random() * 60;
      smashThink({ id, send: (action, payload) => game.input(id, action, payload) }, mems[i], st, me);
    });
  }
  const ms = now - t0;
  game.dispose();
  const kos = ids.map((id) => g.fighters.get(id).kos);
  const first = g.winner as string | null;
  return { winner: first ? chars[ids.indexOf(first)] : null, ms, kos };
}

const N = Number(process.argv[2] ?? 24);
const C = SMASH_CHAR_IDS;
const name = (c: SmashCharId) => SMASH_CHARS[c].short.padEnd(6);
const wins = new Map<string, number>();
const games = new Map<string, number>();
const total = Object.fromEntries(C.map((c) => [c, { w: 0, n: 0 }])) as Record<SmashCharId, { w: number; n: number }>;
let draws = 0;
let dur = 0;
let played = 0;
for (let i = 0; i < C.length; i++) {
  for (let j = i + 1; j < C.length; j++) {
    for (let k = 0; k < N; k++) {
      const pair = k % 2 ? [C[j], C[i]] : [C[i], C[j]];
      const r = match(pair, (k >> 1) % SMASH_STAGES.length);
      played++;
      dur += r.ms;
      for (const c of pair) total[c].n++;
      if (!r.winner) {
        draws++;
        continue;
      }
      total[r.winner].w++;
      const other = r.winner === C[i] ? C[j] : C[i];
      wins.set(`${r.winner}>${other}`, (wins.get(`${r.winner}>${other}`) ?? 0) + 1);
    }
    games.set(`${C[i]}|${C[j]}`, N);
  }
}
console.log(`1 gegen 1: ${played} Partien (${N} je Paarung), ${draws} ohne Sieger, Ø ${(dur / played / 1000).toFixed(0)} s\n`);
console.log(`Siegquote Zeile gegen Spalte:\n        ${C.map(name).join(' ')}`);
for (const a of C) {
  const row = C.map((b) => {
    if (a === b) return '  –   ';
    const w = wins.get(`${a}>${b}`) ?? 0;
    const l = wins.get(`${b}>${a}`) ?? 0;
    return `${String(Math.round((100 * w) / Math.max(1, w + l))).padStart(3)} % `;
  });
  console.log(`${name(a)}  ${row.join(' ')}`);
}
console.log('\nGesamt (1 gegen 1):');
for (const c of [...C].sort((x, y) => total[y].w / total[y].n - total[x].w / total[x].n)) console.log(`  ${name(c)} ${String(Math.round((100 * total[c].w) / total[c].n)).padStart(3)} % von ${total[c].n}`);

// Vierer-Partien: zufällige Figuren, wer gewinnt wie oft (erwartet ≈ 25 % pro Teilnahme)
const ffa = Object.fromEntries(C.map((c) => [c, { w: 0, n: 0 }])) as Record<SmashCharId, { w: number; n: number }>;
const M = N * 5;
for (let k = 0; k < M; k++) {
  const chars = Array.from({ length: 4 }, () => C[Math.floor(Math.random() * C.length)]);
  const r = match(chars, k % SMASH_STAGES.length);
  for (const c of chars) ffa[c].n++;
  if (r.winner) ffa[r.winner].w += 1;
}
console.log(`\nVierer-Partien (${M}, Siege pro Teilnahme, fair ≈ 25 %):`);
for (const c of [...C].sort((x, y) => ffa[y].w / ffa[y].n - ffa[x].w / ffa[x].n)) console.log(`  ${name(c)} ${String(Math.round((100 * ffa[c].w) / Math.max(1, ffa[c].n))).padStart(3)} % von ${ffa[c].n}`);

console.log('\nLeben verloren (alle Partien): durch Gegner / selbst abgestürzt · verteilte K.O.s · Ø Prozente beim Rausfliegen');
for (const c of C) {
  const d = D(c);
  console.log(`  ${name(c)} ${String(d.died).padStart(4)} / ${String(d.self).padStart(4)} · ${String(d.kos).padStart(4)} K.O.s · Ø ${Math.round(d.pctSum / Math.max(1, d.died + d.self))} %`);
}
