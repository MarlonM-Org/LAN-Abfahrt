/**
 * Tests ohne Browser für den Bombenentschärfer (`npm run test:bombe`, MiniKind `entschaerfer`):
 * - Generatoren/Löser: jedes Modul jeder Ausgabe ist eindeutig lösbar (viele Zufallsbomben), jede Regel kommt vor
 * - Geheimhaltung: Handbuch-Seiten nur über privateFor() an Experten, nie im Snapshot, nicht beim Entschärfer
 * - Ablauf auf virtueller Uhr: Strikes, BUMM (Fehler/Zeit), ENTSCHÄRFT, Entschärfer-Wechsel, Offline-Entschärfer
 *   (Uhr steht, VIP/Laptop bestimmen einen neuen), Zurufe der Bot-Experten, Ende und Koop-Wertung
 */
import {
  ENT,
  ENT_DIRS,
  ENT_DIR_STEP,
  ENT_GLYPHS,
  ENT_LAMPS,
  ENT_MOD_KINDS,
  ENT_MORSE,
  ENT_WALL,
  type EntDir,
  type EntModKind,
  type EntPrivate,
  type EntState,
  entBombMs,
  entFlashAt,
  entHoldCount,
  entMorse,
  entMorsePlayMs,
  entMorseRx,
  entMorseTimeline,
} from '../shared/entschaerfer';
import {
  BUTTON_RULES,
  ENT_WORDS,
  type EntEdge,
  type EntEdition,
  type EntMod,
  WIRE_RULES,
  buttonRule,
  lampAnswer,
  makeEdge,
  makeEdition,
  makeMaze,
  makeMod,
  mazePath,
  morseChannel,
  symbolOrder,
  wireRule,
} from '../server/entschaerferRegeln';
import { EntschaerferGame } from '../server/entschaerfer';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { MINI_HOWTO, MINI_INFO } from '../shared/games';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};

// ------------------------------------------------------------------ Generatoren und Löser

console.log('Ausgaben des Handbuchs:');
{
  const eds = Array.from({ length: 200 }, () => makeEdition());
  check(eds.every((ed) => new Set(Object.values(ed.release)).size === 4 && Object.values(ed.release).every((n) => n >= 2 && n <= 6)), 'Not-Aus: 4 verschiedene Loslass-Zahlen 2–6 (nie 1 – das wäre Tippen)');
  check(eds.every((ed) => ed.symCols.every((col) => [...col].sort((a, b) => a - b).join() === ENT_GLYPHS.map((_, i) => i + 1).join())), 'Symbol-Spalten: jede eine Permutation 1–12 (keine gleichen Zahlen → Reihenfolge eindeutig)');
  check(eds.every((ed) => ENT_LAMPS.every((c) => ed.lampMap.vokal[c] !== c && ed.lampMap.ohne[c] !== c) && new Set(Object.values(ed.lampMap.vokal)).size === 4 && new Set(Object.values(ed.lampMap.ohne)).size === 4), 'Lampen-Echo: beide Spalten Permutationen ohne „gleiche Farbe“');
  check(eds.every((ed) => ENT_LAMPS.some((c) => ed.lampMap.vokal[c] !== ed.lampMap.ohne[c])), 'Lampen-Echo: Vokal-Spalte ≠ Ohne-Spalte');
  check(new Set(ENT_WORDS.map((w) => w.slice(0, 2))).size === ENT_WORDS.length, `Funk-Wörter: alle ${ENT_WORDS.length} unterscheiden sich in den ersten zwei Buchstaben`);
  check(ENT_WORDS.every((w) => /^[A-Z]{4,6}$/.test(w)), 'Funk-Wörter: 4–6 Buchstaben ohne Umlaute');
  check(eds.every((ed) => ed.words.length === 8 && new Set(ed.words.map((w) => w.ch)).size === 8 && ed.words.every((w) => w.ch >= ENT.DIAL_MIN && w.ch <= ENT.DIAL_MAX)), 'Funk: 8 Wörter mit verschiedenen Kanälen 1–16');
  const codes = new Map(Object.entries(ENT_MORSE).map(([k, v]) => [v, k]));
  check(codes.size === 26, 'Morse-Tabelle eindeutig (26 Codes)');
  check(ENT_WORDS.every((w) => entMorse(w).split(' ').map((c) => codes.get(c)).join('') === w), 'Morse: jedes Wort lässt sich eindeutig zurücklesen');
  const tl = entMorseTimeline(entMorse('NEON'));
  check(tl.cycle > tl.on[tl.on.length - 1][1] + 5, 'Morse: lange Pause nach dem Wort (Wortanfang erkennbar)');
  const L = ENT.MORSE_LEAD_MS;
  check(!entMorseRx('.', 10).lit && entMorseRx('.', 10).playing && entMorseRx('.', L + 10).lit && !entMorseRx('.', L + ENT.MORSE_UNIT_MS * 1.5).lit, 'Morse: nach EMPFANGEN erst Ruhe, dann blinkt das Lämpchen nach Zeitplan');
  const code = entMorse('NEON');
  const play = entMorsePlayMs(code);
  const litAt = (ms: number) => entMorseRx(code, ms).lit;
  const onUnits = tl.on.reduce((n, [a, b]) => n + (b - a), 0);
  let litMs = 0;
  for (let ms = 0; ms < play; ms += 10) if (litAt(ms)) litMs += 10;
  check(Math.abs(litMs - onUnits * ENT.MORSE_UNIT_MS) <= tl.on.length * 10, 'Morse: das Wort läuft genau einmal (Leuchtdauer = ein Durchlauf)');
  let after = false;
  for (let ms = play; ms < play * 3; ms += 10) if (litAt(ms) || entMorseRx(code, ms).playing) after = true;
  check(!after && entMorseRx(code, play).progress === 1 && !entMorseRx(code, -5).lit, 'Morse: danach bleibt das Lämpchen aus (kein Endlos-Blinken), vor dem Druck auch');
  check(entFlashAt(['rot', 'blau'], 10) === 'rot' && entFlashAt(['rot', 'blau'], ENT.FLASH_ON_MS + ENT.FLASH_OFF_MS + 10) === 'blau' && entFlashAt(['rot'], ENT.FLASH_ON_MS + 50) === null, 'Lampen-Echo: Blinkfolge nach Zeitplan');
}

console.log('Labyrinthe:');
{
  let symmetric = true;
  let border = true;
  let connected = true;
  for (let k = 0; k < 300; k++) {
    const w = makeMaze(Math.random);
    const N = ENT.MAZE;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const c = w[y * N + x];
        if (x === 0 && !(c & ENT_WALL.w)) border = false;
        if (y === 0 && !(c & ENT_WALL.n)) border = false;
        if (x === N - 1 && !(c & ENT_WALL.o)) border = false;
        if (y === N - 1 && !(c & ENT_WALL.s)) border = false;
        if (x < N - 1 && !!(c & ENT_WALL.o) !== !!(w[y * N + x + 1] & ENT_WALL.w)) symmetric = false;
        if (y < N - 1 && !!(c & ENT_WALL.s) !== !!(w[(y + 1) * N + x] & ENT_WALL.n)) symmetric = false;
      }
    }
    for (let i = 1; i < N * N; i++) if (!mazePath(w, [0, 0], [i % N, Math.floor(i / N)])) connected = false;
  }
  check(border, 'Rand ist überall zu');
  check(symmetric, 'Wände passen von beiden Seiten zusammen');
  check(connected, 'jedes Feld ist von jedem erreichbar (300 Labyrinthe)');
  const eds = Array.from({ length: 200 }, () => makeEdition());
  check(eds.every((ed) => new Set(ed.mazes.flatMap((m) => m.marks.map(([x, y]) => y * 6 + x))).size === 8), 'je Ausgabe 4 Pläne mit 8 verschiedenen Kennzeichen (Plan eindeutig erkennbar)');
}

console.log('Module (4000 Zufallsbomben):');
{
  const wireHits = new Map<string, number>();
  const btnHits = new Set<number>();
  let ok = { draehte: true, knopf: true, symbole: true, lampen: true, morse: true, schacht: true };
  for (let k = 0; k < 4000; k++) {
    const ed = makeEdition();
    const e = makeEdge();
    const level = k % 3;
    for (const kind of ENT_MOD_KINDS) {
      const m = makeMod(kind, level, ed);
      switch (m.kind) {
        case 'draehte': {
          const r = wireRule(m.wires, e);
          if (!(m.wires.length >= 3 && m.wires.length <= 6 && r.rule >= 0 && r.cut >= 0 && r.cut < m.wires.length)) ok.draehte = false;
          wireHits.set(`${m.wires.length}-${r.rule}`, (wireHits.get(`${m.wires.length}-${r.rule}`) ?? 0) + 1);
          break;
        }
        case 'knopf':
          btnHits.add(buttonRule(m.color, m.label, e).rule);
          break;
        case 'symbole': {
          const o = symbolOrder(m.syms, e, ed);
          if (new Set(m.syms).size !== 4 || [...o].sort().join() !== '0,1,2,3') ok.symbole = false;
          break;
        }
        case 'lampen':
          if (m.seq.length !== Math.min(4, 2 + level) || lampAnswer(m.seq, m.seq.length - 1, e, ed).length !== m.seq.length) ok.lampen = false;
          break;
        case 'morse':
          if (morseChannel(m.word, ed) < 0 || m.dial === morseChannel(m.word, ed)) ok.morse = false;
          break;
        case 'schacht': {
          const maze = ed.mazes[m.maze];
          const p = mazePath(maze.walls, m.pos, m.goal);
          const marked = maze.marks.some(([x, y]) => (x === m.pos[0] && y === m.pos[1]) || (x === m.goal[0] && y === m.goal[1]));
          if (!p || p.length < 4 + level || marked) ok = { ...ok, schacht: false };
          break;
        }
      }
    }
  }
  for (const k of ENT_MOD_KINDS) check(ok[k], `${k}: Generator liefert nur lösbare Module mit genau einer Lösung`);
  const missing = [3, 4, 5, 6].flatMap((n) => WIRE_RULES[n].map((_, i) => `${n}-${i}`)).filter((key) => !wireHits.get(key));
  check(!missing.length, `Drähte: jede Regel kommt vor${missing.length ? ` (fehlt: ${missing.join(', ')})` : ''}`);
  check(btnHits.size === BUTTON_RULES.length, `Not-Aus-Knopf: jede der ${BUTTON_RULES.length} Regeln kommt vor`);
}

console.log('Regelkarte & Info:');
{
  const info = MINI_INFO.entschaerfer;
  check(info.minPlayers === 2 && info.orientation === 'portrait' && info.inspiredBy === 'Keep Talking and Nobody Explodes' && info.title !== info.inspiredBy, 'MINI_INFO: ab 2, hochkant, „à la …“ statt Originalname');
  check(MINI_HOWTO.entschaerfer.controls.length === 2 && (MINI_HOWTO.entschaerfer.picto?.length ?? 0) === 3, 'MINI_HOWTO mit 2 Zeilen + Piktogrammen');
  check(entBombMs(['draehte', 'knopf', 'symbole'], 3) === 130_000 && entBombMs(['draehte', 'knopf', 'symbole'], 1) === 155_000, 'Bombenuhr: 40 s + je Modul, allein +20 %');
}

// ------------------------------------------------------------------ Ablauf (virtuelle Uhr)

let now = 1_000_000;
Date.now = () => now;

/* eslint-disable @typescript-eslint/no-explicit-any */
function newGame(ids: string[], extra: Partial<MiniCtx> = {}, opts: { bots?: string[]; offline?: Set<string> } = {}) {
  const results: MiniResult[] = [];
  const offline = opts.offline ?? new Set<string>();
  const ctx: MiniCtx = {
    onChange() {},
    finish: (r) => results.push(r),
    isConnected: (id) => !offline.has(id),
    nameOf: (id) => id,
    isBot: (id) => !!opts.bots?.includes(id),
    mode: 'arcade',
    ...extra,
  };
  const game = new EntschaerferGame(ids, ctx);
  const g = game as any;
  g.timers.clear();
  const pending: { at: number; fn: () => void }[] = [];
  g.timers.later = (ms: number, fn: () => void) => pending.push({ at: now + ms, fn });
  g.timers.every = () => {};
  g.timers.clear = () => (pending.length = 0);
  // Der Konstruktor hat die Zwischenphasen schon geplant – neu planen
  pending.push({ at: now + ENT.FIRST_BRIEF_MS, fn: () => g.toCountdown() });
  const flush = () => {
    for (const p of [...pending]) {
      if (p.at > now) continue;
      pending.splice(pending.indexOf(p), 1);
      p.fn();
    }
  };
  const run = (ms: number) => {
    const end = now + ms;
    while (now < end) {
      now += ENT.TICK_MS;
      g.tick();
      flush();
    }
  };
  const snap = () => (game.snapshot() as { kind: 'entschaerfer'; state: EntState }).state;
  const priv = (id: string) => (game.privateFor(id) as { kind: 'entschaerfer'; state: EntPrivate } | null)?.state ?? null;
  /** Bis zur Uhr der aktuellen Bombe */
  const toDefuse = () => {
    for (let i = 0; i < 200 && snap().sub !== 'defuse'; i++) run(ENT.TICK_MS);
  };
  const mods = (): EntMod[] => g.mods;
  const ed = (): EntEdition => g.ed;
  const edge = (): EntEdge => g.edge;
  const def = () => snap().defuser;
  const inp = (action: string, payload: unknown, who = def()) => game.input(who, action, payload);
  /** Modul m richtig lösen (wie ein Mensch, der genau zuhört) */
  const solve = (m: number) => {
    const mod = mods()[m];
    const e = edge();
    switch (mod.kind) {
      case 'draehte':
        inp('cut', { m, w: wireRule(mod.wires, e).cut });
        break;
      case 'knopf': {
        inp('press', { m });
        if (buttonRule(mod.color, mod.label, e).tap) now += 200;
        else now += (ed().release[mod.ring!] - 1) * ENT.HOLD_STEP_MS + 500;
        inp('release', { m });
        break;
      }
      case 'symbole':
        for (const i of symbolOrder(mod.syms, e, ed())) inp('sym', { m, i });
        break;
      case 'lampen':
        while (!mod.done) for (const c of lampAnswer(mod.seq, mod.stage, e, ed())) inp('lamp', { m, c });
        break;
      case 'morse': {
        const ch = morseChannel(mod.word, ed());
        while (mod.dial !== ch) inp('dial', { m, d: Math.sign(ch - mod.dial) });
        inp('tx', { m });
        break;
      }
      case 'schacht':
        for (const d of mazePath(ed().mazes[mod.maze].walls, mod.pos, mod.goal)!) inp('move', { m, d });
        break;
    }
  };
  /** Eine falsche Handlung am Modul m (→ Strike) */
  const blunder = (m: number) => {
    const mod = mods()[m];
    const e = edge();
    switch (mod.kind) {
      case 'draehte': {
        const right = wireRule(mod.wires, e).cut;
        inp('cut', { m, w: mod.cut.findIndex((c, i) => !c && i !== right) });
        break;
      }
      case 'knopf':
        inp('press', { m });
        now += buttonRule(mod.color, mod.label, e).tap ? 2500 : 200;
        inp('release', { m });
        break;
      case 'symbole': {
        const o = symbolOrder(mod.syms, e, ed());
        inp('sym', { m, i: o.find((i) => !mod.pressed[i] && i !== o.find((x) => !mod.pressed[x]))! });
        break;
      }
      case 'lampen': {
        const want = lampAnswer(mod.seq, mod.stage, e, ed())[mod.got];
        inp('lamp', { m, c: ENT_LAMPS.find((c) => c !== want) });
        break;
      }
      case 'morse': {
        const ch = morseChannel(mod.word, ed());
        if (mod.dial === ch) inp('dial', { m, d: ch > ENT.DIAL_MIN ? -1 : 1 });
        inp('tx', { m });
        break;
      }
      case 'schacht': {
        const [x, y] = mod.pos;
        const bad = ENT_DIRS.find((d: EntDir) => {
          const [dx, dy] = ENT_DIR_STEP[d];
          const nx = x + dx;
          const ny = y + dy;
          return nx < 0 || ny < 0 || nx >= ENT.MAZE || ny >= ENT.MAZE || !!(ed().mazes[mod.maze].walls[y * ENT.MAZE + x] & ENT_WALL[d]);
        })!;
        inp('move', { m, d: bad });
        break;
      }
    }
  };
  return { game, g, run, flush, snap, priv, toDefuse, mods, ed, edge, def, inp, solve, blunder, results, offline, pending };
}

console.log('Geheimhaltung:');
{
  const t = newGame(['a', 'b', 'c', 'd']);
  t.toDefuse();
  const s = t.snap();
  const json = JSON.stringify(s);
  const pages = s.experts.flatMap((id) => t.priv(id)!.pages);
  const secrets = pages.flatMap((p) => [p.lead, ...(p.blocks ?? []).flatMap((b) => b.rules), ...(p.table?.rows ?? []).flatMap((r) => r.filter((c) => typeof c === 'string' && c.length > 3) as string[])]);
  check(secrets.length > 5 && secrets.every((txt) => !json.includes(txt)), `kein Handbuch-Text im öffentlichen Snapshot (${secrets.length} Texte geprüft)`);
  check(t.ed().words.every((w) => !json.includes(`"${w.word}"`)) && !json.includes('walls') && !json.includes('release') && !json.includes('symCols'), 'keine Funk-Wörter, Wände, Loslass-Zahlen, Symbol-Spalten im Snapshot');
  const d = t.priv(s.defuser)!;
  check(d.role === 'defuser' && d.pages.length === 0 && !d.bot, 'Entschärfer (Mensch) bekommt keine Seiten und keine Lösung');
  const kinds = new Set(t.mods().map((m) => m.kind));
  const dealt = new Set(pages.map((p) => p.mod));
  check([...kinds].every((k) => dealt.has(k)) && dealt.size === kinds.size, 'jede Seite der Bombe liegt bei mindestens einem Experten (und keine fremde)');
  check(s.experts.length === 3 && s.experts.every((id) => t.priv(id)!.role === 'expert' && t.priv(id)!.pages.length >= 1), 'jeder Experte hat mindestens eine Seite');
  check(s.experts.every((id) => JSON.stringify(t.priv(id)!.pages.map((p) => p.mod).sort()) === JSON.stringify((Object.entries(s.holders) as [EntModKind, string[]][]).filter(([, h]) => h.includes(id)).map(([k]) => k).sort())), '„holders“ im Snapshot nennt nur, wer welche Seite hat');
  check(t.priv('zuschauer') === null, 'Nicht-Mitspieler bekommen nichts');
  t.game.dispose();

  const many = newGame(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  many.toDefuse();
  const ms = many.snap();
  check(ms.experts.every((id) => many.priv(id)!.pages.length === 1), '8 Spieler, 3 Module: jeder der 7 Experten hat genau eine Seite (Seiten doppelt verteilt)');
  many.game.dispose();

  const two = newGame(['a', 'b']);
  two.toDefuse();
  const ex = two.snap().experts[0];
  check(two.priv(ex)!.pages.length === two.mods().length, 'zu zweit hat der eine Experte alle Seiten');
  check(two.snap().clockTotal === entBombMs(two.mods().map((m) => m.kind), 1), 'zu zweit 20 % mehr Zeit');
  two.game.dispose();
}

console.log('Strikes, BUMM, ENTSCHÄRFT:');
{
  const t = newGame(['a', 'b', 'c']);
  check(t.snap().sub === 'brief' && t.snap().bombs === 3 && t.mods().length === 3, '3 Spieler: 3 Bomben, die erste mit 3 Modulen');
  check(t.mods()[0].kind === 'draehte' && t.mods().every((m) => m.kind !== 'morse' && m.kind !== 'schacht'), 'erste Bombe: Drähte + leichte Module');
  const d1 = t.def();
  t.inp('cut', { m: 0, w: 0 });
  check(t.snap().strikes === 0 && !t.mods()[0].done && t.mods()[0].kind === 'draehte' && !(t.mods()[0] as any).cut[0], 'vor dem Countdown ändert sich an der Bombe nichts');
  t.toDefuse();
  const other = t.snap().experts[0];
  t.game.input(other, 'cut', { m: 0, w: 0 });
  check((t.mods()[0] as any).cut.every((c: boolean) => !c), 'Experten können die Bombe nicht bedienen');
  t.blunder(0);
  check(t.snap().strikes === 1 && t.snap().fx.some((f) => f.t === 'strike'), 'falscher Draht = Strike');
  t.solve(0);
  check(t.mods()[0].done && t.snap().fx.some((f) => f.t === 'solved'), 'richtiger Draht löst das Modul');
  const clock0 = t.snap().clock;
  t.run(2000);
  check(Math.abs(clock0 - t.snap().clock - 2000) <= ENT.TICK_MS, 'Uhr läuft');
  t.solve(1);
  t.solve(2);
  check(t.snap().sub === 'safe' && t.snap().results[0] === 'safe', 'alle Module gelöst → ENTSCHÄRFT');
  t.run(ENT.RESULT_MS + 200);
  check(t.snap().bomb === 1 && t.snap().sub === 'brief' && t.mods().length === 4 && t.def() !== d1, 'nächste Bombe: 4 Module, anderer Entschärfer');
  check(t.mods().some((m) => m.kind === 'morse' || m.kind === 'schacht'), 'ab Bombe 2 mit Funk oder Schacht');
  t.toDefuse();
  const m = t.mods().findIndex((x) => x.kind !== 'knopf');
  for (let i = 0; i < 3 && t.snap().sub === 'defuse'; i++) t.blunder(m);
  check(t.snap().sub === 'boom' && t.snap().why === 'fehler' && t.snap().results[1] === 'boom', '3 Strikes → BUMM');
  t.run(ENT.RESULT_MS + 200);
  t.toDefuse();
  check(t.snap().bomb === 2 && t.mods().length === 5, 'dritte Bombe mit 5 Modulen');
  t.run(t.snap().clock + 500);
  check(t.snap().sub === 'boom' && t.snap().why === 'zeit', 'Uhr abgelaufen → BUMM');
  t.run(ENT.RESULT_MS + ENT.END_MS + 500);
  check(t.snap().sub === 'over' && t.results.length === 1, 'nach der letzten Bombe: Ende');
  const r = t.results[0];
  check(r.groups.length === 1 && r.groups[0].length === 3, 'Koop: alle gemeinsam in einer Gruppe');
  check(r.coins?.[0] === Math.round(2 + 8 / 3) && /1 von 3/.test(r.subtitle), `Münzen nach Anteil (${r.coins?.[0]}), Untertitel „${r.subtitle}“`);
  check(Object.keys(r.details).length === 3 && /Entschärft/.test(r.details[d1]) && Object.values(r.details).every((d) => [...d].length <= 18), `Details pro Spieler, kurz („${r.details[d1]}“)`);
  t.game.dispose();
}

console.log('Jedes Modul einzeln (alle Arten, alle Stufen):');
{
  let allOk = true;
  for (let k = 0; k < 60; k++) {
    const t = newGame(['a', 'b', 'c']);
    for (let b = 0; b < 3; b++) {
      t.toDefuse();
      t.mods().forEach((_, i) => t.solve(i));
      if (t.snap().sub !== 'safe' || t.snap().strikes !== 0) allOk = false;
      t.run(ENT.RESULT_MS + 200);
    }
    t.run(ENT.END_MS + 200);
    if (t.results[0]?.coins?.[0] !== 10 || !/Alle 3/.test(t.results[0]?.subtitle ?? '')) allOk = false;
    t.game.dispose();
  }
  check(allOk, '60 Partien × 3 Bomben richtig gelöst: immer ENTSCHÄRFT ohne Strike, 10 Münzen');
}

console.log('Not-Aus-Knopf im Detail:');
{
  const findKnopf = () => {
    for (;;) {
      const t = newGame(['a', 'b', 'c']);
      const m = t.mods().findIndex((x) => x.kind === 'knopf');
      if (m >= 0) return { t, m };
      t.game.dispose();
    }
  };
  let tapOk = true;
  let holdOk = true;
  let graceOk = true;
  let wrongCount = true;
  let ringShown = true;
  let countAhead = true;
  for (let k = 0; k < 40; k++) {
    const { t, m } = findKnopf();
    t.toDefuse();
    const mod = t.mods()[m] as Extract<EntMod, { kind: 'knopf' }>;
    const tap = buttonRule(mod.color, mod.label, t.edge()).tap;
    if (tap) {
      t.inp('press', { m });
      if (!(t.snap().mods[m] as any).ring) ringShown = false;
      now += ENT.TAP_MAX_MS + 100;
      t.inp('release', { m });
      if (t.snap().strikes !== 1 || mod.done) tapOk = false;
      t.inp('press', { m });
      now += 150;
      t.inp('release', { m });
      if (!mod.done) tapOk = false;
    } else {
      t.inp('press', { m });
      const target = t.ed().release[mod.ring!];
      now += target * ENT.HOLD_STEP_MS + ENT.HOLD_GRACE_MS + 200;
      t.inp('release', { m });
      if (t.snap().strikes !== 1 || mod.done) wrongCount = false;
      t.inp('press', { m });
      now += 150;
      t.inp('release', { m });
      if (t.snap().strikes !== 2) holdOk = false;
      t.inp('press', { m });
      const target2 = t.ed().release[mod.ring!];
      now += target2 * ENT.HOLD_STEP_MS + 100;
      if (entHoldCount(target2 * ENT.HOLD_STEP_MS + 100) !== target2 + 1) countAhead = false;
      t.inp('release', { m });
      if (!mod.done) graceOk = false;
    }
    t.game.dispose();
  }
  check(ringShown, 'beim Drücken leuchtet ein Ring (sichtbar am TV)');
  check(tapOk, '„tippen“: zu lang gehalten = Strike, kurz = gelöst');
  check(wrongCount && holdOk, '„halten“: falsche Zahl = Strike, nur getippt = Strike');
  check(graceOk && countAhead, '„halten“: knapp nach dem Weiterzählen losgelassen zählt noch (WLAN-Verzögerung)');
}

console.log('Funkgerät: EMPFANGEN-Knopf:');
{
  process.env.ENT_MODULE = 'morse';
  const t = newGame(['a', 'b', 'c']);
  delete process.env.ENT_MODULE;
  const m = t.mods().findIndex((x) => x.kind === 'morse');
  const view = () => t.snap().mods[m] as Extract<EntState['mods'][number], { kind: 'morse' }>;
  check(view().rx === 0 && view().rxAge === 0, 'Lämpchen aus, bis jemand EMPFANGEN drückt');
  t.inp('rx', { m });
  check(view().rx === 0, 'vor dem Start der Uhr kein Empfang');
  t.toDefuse();
  const other = t.snap().experts[0];
  t.inp('rx', { m }, other);
  check(view().rx === 0, 'Experten können nicht empfangen (nur der Entschärfer)');
  t.inp('rx', { m });
  const fx = t.snap().fx.at(-1);
  check(view().rx === 1 && view().rxAge === 0 && fx?.t === 'rx' && fx.m === m, 'EMPFANGEN startet den Empfang (Zähler + TV-Effekt)');
  now += 1000;
  check(view().rxAge === 1000, 'rxAge = Zeit seit dem Druck (TV/Handy setzen damit ein)');
  t.inp('rx', { m });
  check(view().rx === 2 && view().rxAge === 0, 'nochmal drücken = von vorn');
  now += ENT.MORSE_RX_DEBOUNCE_MS - 100;
  t.inp('rx', { m });
  check(view().rx === 2, 'Doppeltipp zählt nicht doppelt');
  check(t.snap().strikes === 0, 'EMPFANGEN kostet keinen Strike');
  t.solve(m);
  t.inp('rx', { m });
  check(t.mods()[m].done && view().rx === 2, 'gelöstes Funkgerät empfängt nicht mehr');
  t.game.dispose();

  // Bot-Experten: erst „Drück EMPFANGEN“, das Wort erst nach dem Signal
  process.env.ENT_MODULE = 'morse';
  const hb = newGame(['mensch', 'bot1', 'bot2'], {}, { bots: ['bot1', 'bot2'] });
  delete process.env.ENT_MODULE;
  hb.toDefuse();
  const mm = hb.mods().findIndex((x) => x.kind === 'morse');
  const word = (hb.mods()[mm] as Extract<EntMod, { kind: 'morse' }>).word;
  hb.inp('sel', { m: mm });
  hb.run(ENT.TIP_MS[1] + 1000);
  const t1 = hb.snap().tip;
  check(!!t1 && t1.text.includes('EMPFANGEN') && !t1.text.includes(word), `ohne Empfang ruft der Bot-Experte: „${t1?.text}“`);
  hb.inp('rx', { m: mm });
  const playMs = entMorsePlayMs(entMorse(word));
  hb.run(playMs - 400);
  check(hb.snap().tip?.seq === t1?.seq, 'während des Signals kein neuer Zuruf');
  hb.run(4000);
  const t2 = hb.snap().tip;
  check(!!t2 && t2.seq !== t1?.seq && t2.text.includes('Kanal'), `nach dem Signal: „${t2?.text}“`);
  hb.game.dispose();
}

console.log('Offline-Entschärfer, neuer Entschärfer, Rückkehr:');
{
  const t = newGame(['a', 'b', 'c', 'd']);
  t.toDefuse();
  const d = t.def();
  check(t.game.skippable!() === null, 'Entschärfer da: nichts zu überspringen');
  t.offline.add(d);
  t.run(1000);
  const c0 = t.snap().clock;
  t.run(3000);
  check(t.snap().paused && t.snap().clock === c0, 'Entschärfer weg: Uhr steht');
  check(t.game.skippable!()?.label === 'Neuen Entschärfer bestimmen', 'VIP/Laptop: „Neuen Entschärfer bestimmen“');
  t.game.skip!();
  const d2 = t.def();
  check(d2 !== d && !t.offline.has(d2), `neuer Entschärfer ${d2} (verbunden)`);
  check(t.priv(d2)!.role === 'defuser' && t.priv(d2)!.pages.length === 0, 'neuer Entschärfer hat keine Seiten mehr');
  const pages = t.snap().experts.filter((id) => !t.offline.has(id)).flatMap((id) => t.priv(id)!.pages.map((p) => p.mod));
  check(t.mods().every((m) => pages.includes(m.kind)), 'Seiten neu verteilt – alle bei verbundenen Experten');
  t.run(1000);
  check(!t.snap().paused && t.snap().clock < c0, 'Uhr läuft mit dem neuen Entschärfer weiter');
  t.offline.delete(d);
  check(t.snap().experts.includes(d), 'der alte Entschärfer ist jetzt Experte');
  t.game.dispose();

  // Experte geht → seine Seite wandert zu einem verbundenen Experten
  const u = newGame(['a', 'b', 'c']);
  u.toDefuse();
  const ex = u.snap().experts[0];
  const mine = u.priv(ex)!.pages.map((p) => p.mod);
  u.offline.add(ex);
  u.run(ENT.TICK_MS * 2);
  const rest = u.snap().experts.find((id) => id !== ex)!;
  check(mine.every((k) => u.priv(rest)!.pages.some((p) => p.mod === k)), 'Experte weg: seine Seiten bekommt ein verbundener Experte');
  u.game.dispose();

  // Knopf gedrückt, dann Handy weg → loslassen ohne Wertung
  for (;;) {
    const w = newGame(['a', 'b', 'c']);
    const m = w.mods().findIndex((x) => x.kind === 'knopf');
    if (m < 0) {
      w.game.dispose();
      continue;
    }
    w.toDefuse();
    w.inp('press', { m });
    w.offline.add(w.def());
    w.game.playerDisconnected(w.def());
    w.run(ENT.TICK_MS);
    check(!(w.mods()[m] as any).held && w.snap().strikes === 0, 'Knopf gehalten und Handy weg: losgelassen ohne Strike');
    w.game.dispose();
    break;
  }
}

console.log('Spielbrett, zu zweit, Bots:');
{
  const b = newGame(['a', 'b', 'c', 'd'], { board: true, mode: 'party' });
  check(b.snap().bombs === 1 && b.mods().length === 4, 'Spielbrett: eine Bombe mit 4 Modulen');
  b.toDefuse();
  b.mods().forEach((_, i) => b.solve(i));
  b.run(ENT.RESULT_MS + ENT.END_MS + 400);
  check(b.results[0]?.coins?.[0] === 10 && b.results[0].groups.length === 1, 'Spielbrett: entschärft = 10 Münzen für alle');
  b.game.dispose();

  const two = newGame(['a', 'b']);
  check(two.snap().bombs === 2, 'zu zweit: 2 Bomben (jeder entschärft einmal)');
  two.toDefuse();
  const first = two.def();
  two.mods().forEach((_, i) => two.solve(i));
  two.run(ENT.RESULT_MS + 200);
  check(two.def() !== first, 'zu zweit: Rollen getauscht');
  two.game.dispose();

  // Menschen entschärfen zuerst, Bots danach
  const hb = newGame(['bot1', 'mensch', 'bot2'], {}, { bots: ['bot1', 'bot2'] });
  check(hb.def() === 'mensch', 'Mensch entschärft vor den Bots');
  hb.toDefuse();
  const m0 = hb.snap().sel;
  const holders = hb.snap().holders[hb.mods()[m0].kind] ?? [];
  check(holders.every((id) => id.startsWith('bot')), 'Seiten liegen bei Bot-Experten');
  hb.run(ENT.TIP_MS[1] + 1000);
  const tip = hb.snap().tip;
  check(!!tip && tip.by.startsWith('bot') && tip.text.length > 4, `Bot-Experte ruft zu: „${tip?.text}“`);
  check(!hb.priv('mensch')!.bot, 'menschlicher Entschärfer bekommt trotzdem keine Lösung');
  hb.game.dispose();

  // Bot als Entschärfer bekommt die Lösung
  const bb = newGame(['bot1', 'bot2'], {}, { bots: ['bot1', 'bot2'] });
  bb.toDefuse();
  const plan = bb.priv(bb.def())!.bot;
  check(!!plan && plan.length === bb.mods().length && plan.every((p) => p !== null), 'Bot-Entschärfer bekommt je Modul einen Plan');
  check(bb.priv(bb.snap().experts[0])!.bot == null, 'Bot-Experten bekommen keinen Plan');
  bb.game.dispose();

  // Mensch hat die Seite → kein Bot-Zuruf
  const mix = newGame(['mensch1', 'mensch2'], {}, { bots: [] });
  mix.toDefuse();
  mix.run(ENT.TIP_MS[1] + 1000);
  check(mix.snap().tip === null, 'nur Menschen: keine Zurufe');
  mix.game.dispose();
}

console.log('ENT_MODULE (Testhilfe):');
{
  process.env.ENT_MODULE = 'schacht,morse';
  const t = newGame(['a', 'b', 'c']);
  const k1 = t.mods().map((m) => m.kind);
  check(k1.includes('schacht') && k1.includes('morse') && k1.length === 3, `ENT_MODULE erzwingt Module (${k1.join(', ')})`);
  t.game.dispose();
  delete process.env.ENT_MODULE;
}

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests bestanden');
process.exit(failed ? 1 : 0);
