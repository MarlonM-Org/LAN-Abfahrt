/**
 * Tests ohne Browser fürs Netzformat (Lasttest-Tickets in docs/lasttest.md):
 * - Ticket 2 – Waschbär-Bande schlanker: Krater (`ops`) nur als jüngste Änderung + Index, am Empfänger mit `restoreLive()`
 *   (shared/netdelta.ts) wieder vollständig; Lücke → Schlüsselbild auf Anfrage (TV `host:mini`, Handy/Bot Eingabe `sync`);
 *   Neuankömmlinge (`snapshot({ full })`) bekommen alles. „Schuss des Abends“ (`best`) nur in den ersten Ständen der
 *   Wiederholung, am TV festgehalten. Munition/Zünder/eigene Waffe nur per `privateFor`, `weapons` nur zu Ziellinien.
 * - Ticket 4 – Effekt-Listen: nur die der letzten Sekunde, mindestens der jüngste (`FxWindow`, server/fxwindow.ts).
 * Aufruf: `npm run test:netz`
 */
import { IgelGame } from '../server/igel';
import { FX_WINDOW_MS, FxWindow } from '../server/fxwindow';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { deltaMemo, restoreLive } from '../shared/netdelta';
import type { IgelPrivate, IgelReplay, IgelState, MiniSnapshot } from '../shared/types';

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

if (failed) {
  console.log(`\n${failed} Fehler`);
  process.exit(1);
}
console.log('\nAlles ok');
process.exit(0);
