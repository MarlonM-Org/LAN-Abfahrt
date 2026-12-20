/**
 * Tests ohne Browser für die Smash-Arena mit Figurenauswahl (`server/smash.ts`, `server/smashFiguren.ts`, `shared/smash.ts`,
 * `shared/smashChars.ts`): jede Figur wählbar (bleibt über die Raum-Map), Körperwerte greifen (Tempo, Luftsprünge, Gewicht,
 * Hurtbox), jeder Spezialmove von Flitz/Mira/Bolzen/Kniff und jedes Gadget des eigenen Avatars tut, was er soll,
 * jeder Rückkehr-Move bringt nach oben und zurück auf die Bühne, Dauerlauf 8 Spieler gemischt über alle Figuren. Dazu der Finsterfürst:
 * Figurenwahl nur in Aufwärmrunde/Countdown und über mehrere Spiele (Raum-Map), langsamer + weniger Luftsprünge,
 * schwerer (weniger Rückstoß), Finsterfaust mit Rüstung (bricht bei sehr starkem Rückstoß), Schattengriff durchs Schild,
 * Schattensprung einmal pro Sprung ohne Abklingzeit, Sturztritt aus der Luft, normale Figuren unverändert,
 * Stick hoch = springen (Flanke, kein Mehrfachsprung, Hoch + SCHLAG/SPEZIAL ohne Sprung), Schläge aufladen
 * (Tippen normal, voll ≈ ×1,5, Auto-Auslösen, Treffer bricht ab, fehlendes Loslassen hängt nicht),
 * Items (Blaster-Schüsse/Munition/Wegwerfen, Rakete mit Flächenschaden, Granate mit Zündzeit, Medikit),
 * Dauerlauf mit Zufallseingaben (8 Spieler, halb Fürsten): keine kaputten Zahlen, Spiel endet.
 * Bühnen: jede gültig (eine feste Hauptplattform in den Blast-Zonen, Ebenen erreichbar, nicht überlappend, Bewegliches
 * bleibt im Bild), Bühnenwahl ohne Wiederholung (Aufwärmrunde und Kampf auf derselben), `SMASH_STAGE` erzwingt eine;
 * Bots (`smashThink`) kommen auf jeder Bühne von beiden Seiten zurück und kämpfen.
 * Aufruf: `npm run test:smash`
 */
import { SmashGame, nextSmashStage } from '../server/smash';
import { type SmashMem, smashThink } from '../server/botclient';
import type { MiniCtx, MiniResult } from '../server/minigame';
import {
  ATTACKS,
  BUMERANG,
  CHARGE,
  FUERST_ATTACKS,
  FUERST_HITS,
  FUERST_HOLD,
  ITEM_HITS,
  ITEM_INFO,
  type ItemKind,
  SMASH,
  SMASH_BODY,
  type SmashCharId,
  SPECIAL_HITS,
  TAP_JUMP,
  WEAPON,
  mainPlatform,
  platformPos,
  SMASH_STAGES,
  SMASH_STAGE_IDS,
  type SmashStage,
  type SmashStageId,
} from '../shared/smash';
import { FIG, FIG_HITS, SMASH_CHARS, SMASH_CHAR_IDS, SMASH_MOVES, SPEC_DIRS } from '../shared/smashChars';
import type { SmashState } from '../shared/types';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};

// Virtuelle Uhr: das Spiel liest Date.now(), die Ticks rufen wir selbst auf
let now = 1_000_000;
Date.now = () => now;

/* eslint-disable @typescript-eslint/no-explicit-any */
function newGame(ids: string[], picks = new Map<string, SmashCharId>(), extra: Partial<MiniCtx> = {}) {
  const results: MiniResult[] = [];
  const ctx: MiniCtx = { onChange() {}, finish: (r) => results.push(r), isConnected: () => true, nameOf: (id) => id, mode: 'arcade', ...extra };
  const game = new SmashGame(ids, ctx, picks);
  const g = game as any;
  g.timers.clear();
  // Immer dieselbe Bühne (Strandbar), damit Positionen vergleichbar sind
  g.stage = SMASH_STAGES[0];
  const main = mainPlatform(g.stage);
  let i = 0;
  for (const f of g.fighters.values()) {
    f.x = main.x + 40 + i++ * 60;
    f.y = main.y;
    f.ground = g.stage.platforms.indexOf(main);
  }
  const start = () => {
    now += SMASH.COUNTDOWN_MS;
    g.start();
    g.timers.clear();
    g.last = now;
  };
  const step = (n = 1) => {
    for (let k = 0; k < n; k++) {
      now += SMASH.TICK_MS;
      g.tick(now, SMASH.TICK_MS / 1000);
    }
  };
  const F = (id: string) => g.fighters.get(id);
  const snap = () => (game.snapshot() as { kind: 'smash'; state: SmashState }).state;
  /** Antippen: Drücken (SCHLAG/SPEZIAL gleich wieder loslassen – kein Aufladen) */
  const btn = (id: string, b: string, x = 0, y = 0) => {
    game.input(id, 'btn', { b, down: true, x, y });
    if (b === 'a' || b === 'b') game.input(id, 'btn', { b, down: false });
  };
  /** Nur drücken (SCHLAG bleibt gehalten) bzw. loslassen */
  const press = (id: string, b: string, x = 0, y = 0) => game.input(id, 'btn', { b, down: true, x, y });
  const release = (id: string, b = 'a') => game.input(id, 'btn', { b, down: false });
  const stick = (id: string, x: number, y: number) => game.input(id, 'stick', { x, y });
  /** Gegenstand direkt auf die Bühne legen (liegt am Boden bei x) */
  const drop = (type: ItemKind, x: number, extra: Record<string, unknown> = {}) => {
    const it = { id: 9000 + g.items.length, type, x, y: main.y, vy: 0, ground: g.stage.platforms.indexOf(main), born: now, ...extra };
    g.items.push(it);
    return it;
  };
  return { game, g, start, step, F, snap, btn, press, release, stick, drop, results, main };
}

// ---------------------------------------------------------------- Bühnen (zuerst: die Bühnenwahl gilt für den ganzen Prozess)

console.log('Bühnen:');
{
  const H = Math.max(SMASH.H, SMASH_BODY.fuerst.h);
  /** Höchster Doppelsprung der schwächsten Figur (v² / 2g je Sprung) */
  const reach = Math.min(...Object.values(SMASH_BODY).map((b) => (b.jumpV ** 2 + b.airJumps * b.airJumpV ** 2) / (2 * SMASH.GRAVITY)));
  /** Bewegliche Plattformen über zwei volle Perioden abtasten */
  const times = Array.from({ length: 400 }, (_, i) => i * 50);
  for (const st of SMASH_STAGES) {
    const solids = st.platforms.filter((p) => p.solid);
    const main = mainPlatform(st);
    const B = SMASH.BLAST;
    check(solids.length === 1 && main.solid && !main.move, `${st.name}: genau eine feste, unbewegte Hauptplattform`);
    check(main.x - B.left >= 120 && B.right - (main.x + main.w) >= 120 && main.y - B.top >= 200 && B.bottom - main.y >= 90, `${st.name}: Hauptplattform weit innerhalb der Blast-Zonen`);
    check(main.x >= 60 && main.x + main.w <= 420 && main.y >= 170 && main.y + main.h <= 236, `${st.name}: Hauptplattform im Bild über dem HUD, Kanten frei zum Runterfallen`);
    const passes = st.platforms.filter((p) => !p.solid);
    check(passes.length >= 2 && passes.length <= 3 && passes.every((p) => p.h <= 8), `${st.name}: ${passes.length} durchspringbare Ebenen`);
    check(st.acc.endsWith(st.name) && /^(die|den|das) /.test(st.acc), `${st.name}: „… beherrscht ${st.acc}!“`);
    let inside = true;
    let high = 0;
    for (const p of passes) {
      for (const t of p.move ? times : [0]) {
        const q = platformPos(p, t);
        if (q.x < 0 || q.x + p.w > 480 || q.y < 40 || q.y > main.y - H) inside = false;
        high = Math.max(high, main.y - q.y);
      }
    }
    check(inside, `${st.name}: alle Ebenen (auch bewegliche) bleiben im Bild und über der Hauptplattform`);
    check(high <= reach, `${st.name}: höchste Ebene ${high} px über der Bühne – mit Doppelsprung erreichbar (${Math.round(reach)} px)`);
    let gap = Infinity;
    for (let i = 0; i < st.platforms.length; i++) {
      for (let j = i + 1; j < st.platforms.length; j++) {
        const a = st.platforms[i];
        const b = st.platforms[j];
        for (const t of a.move || b.move ? times : [0]) {
          const qa = platformPos(a, t);
          const qb = platformPos(b, t);
          if (qa.x < qb.x + b.w && qb.x < qa.x + a.w) gap = Math.min(gap, Math.abs(qa.y - qb.y));
        }
      }
    }
    check(gap >= H, `${st.name}: übereinanderliegende Plattformen nie enger als eine Figur (${gap === Infinity ? '–' : Math.round(gap)} px ≥ ${H})`);
  }
  check(new Set(SMASH_STAGE_IDS).size === SMASH_STAGES.length && SMASH_STAGES.length >= 4 && SMASH_STAGES[0].id === 'beach', `${SMASH_STAGES.length} Bühnen, Strandbar als erste`);

  // Bühnenwahl: gemischt, erst alle einmal, nie zweimal hintereinander
  const n = SMASH_STAGE_IDS.length;
  const seq: SmashStageId[] = [];
  for (let i = 0; i < n * 6; i++) seq.push(nextSmashStage());
  check(seq.every((id, i) => i === 0 || id !== seq[i - 1]), 'nie zweimal dieselbe Bühne hintereinander');
  check([0, 1, 2, 3, 4, 5].every((b) => new Set(seq.slice(b * n, b * n + n)).size === n), `erst alle ${n} Bühnen, dann wieder von vorn`);
  check(new Set([0, 1, 2, 3, 4, 5].map((b) => seq.slice(b * n, b * n + n).join())).size > 1, 'Reihenfolge wird jedes Mal neu gemischt');
  // Aufwärmrunde zieht die Bühne des Kampfs vor
  const warm = nextSmashStage(true);
  check(nextSmashStage(true) === warm && nextSmashStage() === warm, 'Aufwärmrunde (auch eine frische Übung) und echter Kampf auf derselben Bühne');
  check(nextSmashStage() !== warm, '„Nochmal“ danach: andere Bühne');
  // SMASH_STAGE erzwingt eine Bühne (Unsinn wird ignoriert)
  const solo = (extra: Partial<MiniCtx> = {}) => {
    const game = new SmashGame(['a', 'b'], { onChange() {}, finish() {}, isConnected: () => true, nameOf: (id) => id, mode: 'arcade', ...extra });
    const id = (game.snapshot() as { kind: 'smash'; state: SmashState }).state.stage;
    game.dispose();
    return id;
  };
  process.env.SMASH_STAGE = 'zug';
  check(nextSmashStage() === 'zug' && solo() === 'zug' && solo({ practice: true }) === 'zug' && solo() === 'zug', 'SMASH_STAGE=zug erzwingt den Expresszug (Snapshot nennt ihn)');
  process.env.SMASH_STAGE = 'quatsch';
  check(SMASH_STAGE_IDS.includes(solo()), 'unbekannte SMASH_STAGE wird ignoriert');
  delete process.env.SMASH_STAGE;
}

console.log('Bots auf allen Bühnen:');
{
  // setTimeout der Bots (SCHLAG loslassen) auf die virtuelle Uhr legen
  const realTimeout = globalThis.setTimeout;
  let queue: { at: number; fn: () => void }[] = [];
  (globalThis as any).setTimeout = (fn: () => void, ms = 0) => (queue.push({ at: now + ms, fn }), 0);
  const runQueue = () => {
    const due = queue.filter((q) => q.at <= now);
    queue = queue.filter((q) => q.at > now);
    for (const q of due) q.fn();
  };
  /** Kampf auf einer Bühne: `think` = welche Fighter die Bot-Logik steuert (alle 3 Ticks ≈ 100 ms, wie die echten Bots) */
  const arena = (stage: SmashStage, ids: string[], picks: Map<string, SmashCharId>, think: string[]) => {
    const log: { type: string }[] = [];
    const t = newGame(ids, picks, { log: (type) => log.push({ type }) });
    t.g.stage = stage;
    const main = mainPlatform(stage);
    const mi = stage.platforms.indexOf(main);
    ids.forEach((id, i) => Object.assign(t.F(id), { x: main.x + 30 + (i * (main.w - 60)) / Math.max(1, ids.length - 1), y: main.y, ground: mi }));
    t.start();
    const mems = new Map<string, SmashMem>(think.map((id) => [id, { shieldUntil: 0, lastJump: 0, lastA: 0, lastB: 0, stick: '', stickAt: 0, aUntil: 0, bUntil: 0 }]));
    let k = 0;
    const tick = () => {
      if (k++ % 3 === 0) {
        const st = t.snap();
        for (const id of think) {
          const me = st.fighters[id];
          if (me?.state === 'fight') smashThink({ id, send: (a, pl) => t.game.input(id, a, pl) }, mems.get(id)!, st, me);
        }
      }
      t.step(1);
      runQueue();
    };
    return { t, main, mi, log, tick };
  };

  for (const stage of SMASH_STAGES) {
    // Zurückkommen: von links und rechts, unter der Kante, beide Figuren
    let back = 0;
    let tries = 0;
    for (const char of ['self', 'fuerst'] as SmashCharId[]) {
      for (const side of [-1, 1]) {
        for (const [dx, dy] of [[40, 10], [60, 30]]) {
          tries++;
          const a = arena(stage, ['a', 'z'], new Map([['a', char]]), ['a']);
          const f = a.t.F('a');
          a.t.F('z').x = a.main.x + a.main.w / 2 - side * 60;
          Object.assign(f, { x: side < 0 ? a.main.x - dx : a.main.x + a.main.w + dx, y: a.main.y + dy, vx: 0, vy: 0, ground: -1, jumps: f.body.airJumps });
          let ok = false;
          for (let i = 0; i < 150 && !ok; i++) {
            a.tick();
            ok = f.state === 'fight' && f.ground === a.mi && f.stocks === 3;
          }
          if (ok) back++;
          a.t.game.dispose();
        }
      }
    }
    check(back === tries, `${stage.name}: Bots kommen von beiden Seiten zurück (${back}/${tries})`);

    // Kampf: 4 Bots (2 Fürsten), 3 × 45 s – sie treffen sich und fallen selten von allein runter
    let hurt = 0;
    let kos = 0;
    let selfouts = 0;
    let onPlat = 0;
    let samples = 0;
    for (let run = 0; run < 3; run++) {
      const ids = ['a', 'b', 'c', 'd'];
      const a = arena(stage, ids, new Map([['a', 'fuerst'], ['c', 'fuerst']]), ids);
      for (let i = 0; i < Math.round(45_000 / SMASH.TICK_MS) && a.t.g.sub === 'fight'; i++) {
        a.tick();
        if (i % 10 === 0) {
          for (const f of a.t.g.fighters.values()) {
            if (f.state !== 'fight') continue;
            samples++;
            if (f.ground >= 0) onPlat++;
          }
        }
      }
      for (const f of a.t.g.fighters.values()) hurt += f.pct > 0 || f.stocks < 3 ? 1 : 0;
      kos += a.log.filter((l) => l.type === 'ko').length;
      selfouts += a.log.filter((l) => l.type === 'selfout').length;
      a.t.game.dispose();
    }
    console.log(`    ${stage.name}: ${kos} K.O.s, ${selfouts} von selbst runter, ${Math.round((onPlat / samples) * 100)} % der Zeit auf einer Plattform`);
    check(hurt >= 8 && kos > 0, `${stage.name}: Bots kämpfen (${hurt}/12 haben eingesteckt, ${kos} K.O.s)`);
    check(selfouts <= Math.max(3, kos), `${stage.name}: Bots fallen selten von allein runter (${selfouts} in 3 × 45 s)`);
  }
  (globalThis as any).setTimeout = realTimeout;
}

console.log('Figurenwahl:');
{
  const picks = new Map<string, SmashCharId>();
  const t = newGame(['a', 'b'], picks);
  check(t.snap().pick === true, 'im Countdown ist die Wahl offen');
  t.game.input('a', 'char', { c: 'fuerst' });
  check(t.F('a').char === 'fuerst' && t.snap().fighters.a.char === 'fuerst', 'a wird zum Finsterfürsten (Snapshot: char)');
  check(picks.get('a') === 'fuerst', 'Wahl landet in der Raum-Map');
  check(!t.snap().fighters.b.char, 'b bleibt er selbst');
  check(t.snap().fx.some((x) => x.type === 'morph' && x.id === 'a'), 'Verwandlungs-Effekt am TV');
  t.start();
  check(!t.snap().pick, 'im Kampf ist die Wahl zu');
  t.game.input('a', 'char', { c: 'self' });
  check(t.F('a').char === 'fuerst', 'Umwählen im Kampf wird ignoriert');
  t.game.dispose();

  const t2 = newGame(['a', 'b'], picks);
  check(t2.F('a').char === 'fuerst' && t2.F('a').body === SMASH_BODY.fuerst, 'nächstes Spiel (z. B. nach der Aufwärmrunde): Wahl bleibt');
  t2.game.input('a', 'char', { c: 'self' });
  check(t2.F('a').char === 'self' && !picks.has('a'), 'zurück zu sich selbst – auch in der Map');
  t2.game.dispose();

  const t3 = newGame(['a', 'b'], new Map(), { practice: true });
  t3.start();
  check(t3.snap().pick === true, 'Aufwärmrunde: Wahl auch während des Kampfs offen');
  t3.game.input('b', 'char', { c: 'fuerst' });
  check(t3.F('b').char === 'fuerst', 'Aufwärmrunde: Wechsel sofort');
  t3.game.dispose();
}

console.log('Bewegung:');
{
  const run = (c: SmashCharId) => {
    const t = newGame(['a'], new Map([['a', c]]));
    t.start();
    const x0 = t.F('a').x;
    t.game.input('a', 'stick', { x: 1, y: 0 });
    t.step(12);
    const d = t.F('a').x - x0;
    t.game.dispose();
    return d;
  };
  const dSelf = run('self');
  const dFu = run('fuerst');
  check(dFu < dSelf * 0.85 && dFu > dSelf * 0.6, `Fürst läuft langsamer (${dFu.toFixed(0)} statt ${dSelf.toFixed(0)} px in 0,4 s)`);

  const jumps = (c: SmashCharId) => {
    const t = newGame(['a'], new Map([['a', c]]));
    t.start();
    // Viermal kurz hintereinander springen (bevor er wieder landet) – wie viele Sprünge zünden?
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const vy0 = t.F('a').vy;
      t.btn('a', 'jump');
      t.step(1);
      if (t.F('a').vy < Math.min(-100, vy0 - 50)) n++;
      t.step(4);
    }
    t.game.dispose();
    return n;
  };
  check(jumps('self') === 1 + SMASH.AIR_JUMPS, `normale Figur: Boden + ${SMASH.AIR_JUMPS} Luftsprünge`);
  check(jumps('fuerst') === 1 + SMASH_BODY.fuerst.airJumps, `Fürst: Boden + ${SMASH_BODY.fuerst.airJumps} Luftsprung`);
}

console.log('Gewicht:');
{
  const t = newGame(['a', 'b'], new Map([['b', 'fuerst']]));
  t.start();
  t.F('a').pct = 80;
  t.F('b').pct = 80;
  t.g.hit(t.F('a'), null, FUERST_HITS.tritt, 1, now);
  t.g.hit(t.F('b'), null, FUERST_HITS.tritt, 1, now);
  const sa = Math.hypot(t.F('a').vx, t.F('a').vy);
  const sb = Math.hypot(t.F('b').vx, t.F('b').vy);
  check(sb < sa * 0.85, `gleicher Treffer: Fürst fliegt weniger weit (${sb.toFixed(0)} statt ${sa.toFixed(0)})`);
  check(t.g.hurtbox(t.F('b')).h === SMASH_BODY.fuerst.h && t.g.hurtbox(t.F('a')).h === SMASH.H, 'größere Hurtbox');
  t.game.dispose();
}

console.log('Finsterfaust:');
{
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  b.x = a.x + 22;
  a.face = 1;
  t.btn('a', 'b', 0, 0);
  t.step(2);
  const s = t.snap().fighters.a;
  check(s.move === 'faust' && s.anim === 'spec', 'Snapshot: move = faust');
  check((s.charge ?? 0) > 0 && (s.charge ?? 1) < 1 && s.armor === true, `holt aus (charge ${s.charge}) mit Rüstung`);
  // Gegner haut beim Ausholen dazwischen → Prozente ja, Ausholen läuft weiter
  t.g.hit(a, b, { dmg: 7, angle: 40, base: 120, scale: 1.9 }, -1, now);
  check(a.pct === 7 && a.attack?.kind === 'faust' && now >= a.hitstunUntil, 'Treffer beim Ausholen: 7 %, aber kein Taumel – Faust läuft weiter');
  t.step(20);
  check(b.pct === FUERST_HITS.faust.dmg, `Faust trifft: ${b.pct} % (Soll ${FUERST_HITS.faust.dmg})`);
  check(b.ground < 0 && b.vx > 150, 'Gegner fliegt weit weg');
  check(t.snap().fighters.a.cd > 0 && t.snap().fighters.a.cdMax === 2400, 'Abklingzeit 2,4 s (cdMax fürs Handy)');
  t.game.dispose();

  // Rüstung bricht bei sehr starkem Rückstoß
  const t2 = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t2.start();
  t2.btn('a', 'b', 0, 0);
  t2.step(2);
  t2.F('a').pct = 250;
  t2.g.hit(t2.F('a'), t2.F('b'), FUERST_HITS.faust, -1, now);
  check(t2.F('a').attack === null && now < t2.F('a').hitstunUntil, 'bei 250 % bricht die Rüstung – er fliegt');
  t2.game.dispose();
}

console.log('Schattengriff:');
{
  // Am Boden: stürmt vor, packt durchs Schild, hält kurz fest, schmettert hin → Gegner liegt benommen
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 60;
  t.game.input('b', 'btn', { b: 'shield', down: true, x: 0, y: 0 });
  t.step(2);
  check(b.shieldOn, 'b blockt');
  const x0 = a.x;
  t.btn('a', 'b', 1, 0);
  for (let k = 0; k < 15 && !b.held; k++) t.step(1);
  check(a.x - x0 > 25, `Fürst stürmt vor (${(a.x - x0).toFixed(0)} px)`);
  check(!!b.held && a.holding?.id === 'b' && b.pct === 0, 'packt durchs Schild und hält fest (noch kein Schaden)');
  check(t.snap().fighters.b.held === true && t.snap().fighters.b.anim === 'stun', 'Snapshot: Gegner gepackt');
  check(Math.abs(b.x - a.x) < 22 && b.y === a.y, 'Gegner klebt vor dem Fürsten');
  t.game.input('b', 'btn', { b: 'jump', down: true, x: 0, y: 0 });
  t.step(1);
  check(!!b.held && b.vy === 0, 'Gepackter kann nicht wegspringen');
  for (let k = 0; k < 15 && b.held; k++) t.step(1);
  check(!b.held && !a.holding, 'nach ≈ 0,26 s losgelassen');
  check(b.pct === FUERST_HITS.griffSlam.dmg && now < b.stunUntil && b.ground >= 0, `hingeschmettert: ${b.pct} %, liegt benommen am Boden`);
  t.game.dispose();
}
{
  // In der Luft: packt und reißt den Gegner mit nach unten bis zum Aufschlag
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.x = t.main.x + 120;
  a.face = 1;
  b.x = a.x + 30;
  a.y = b.y = t.main.y - 70;
  a.ground = b.ground = -1;
  a.vy = b.vy = 0;
  b.floatUntil = now + 5000;
  t.btn('a', 'b', 1, 0);
  for (let k = 0; k < 15 && !b.held; k++) t.step(1);
  check(!!b.held && a.holding?.air === true, 'in der Luft gepackt');
  const y0 = a.y;
  t.step(2);
  check(a.y > y0 + 20 && b.held && Math.abs(b.y - a.y) < 1, 'beide stürzen zusammen nach unten');
  for (let k = 0; k < 30 && b.held; k++) t.step(1);
  check(!b.held && a.ground >= 0, 'Aufschlag auf der Bühne');
  check(b.pct === FUERST_HITS.griffSlamAir.dmg && b.vy < 0, `Aufschlag: ${b.pct} %, Gegner prallt hoch`);
  t.game.dispose();
}
{
  // Packt er überm Abgrund, stürzen beide raus – das Opfer zuerst
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.x = t.main.x - 60;
  a.face = -1;
  b.x = a.x - 30;
  a.y = b.y = t.main.y + 20;
  a.ground = b.ground = -1;
  b.floatUntil = now + 5000;
  t.btn('a', 'b', -1, 0);
  for (let k = 0; k < 15 && !b.held; k++) t.step(1);
  const sa = a.stocks;
  const sb = b.stocks;
  for (let k = 0; k < 40 && (a.state === 'fight' || b.state === 'fight'); k++) t.step(1);
  check(a.stocks === sa - 1 && b.stocks === sb - 1, 'überm Abgrund: beide verlieren ein Leben');
  check(a.kos === 1, 'K.O. zählt für den Fürsten');
  t.game.dispose();
}
{
  // Wird der Fürst beim Festhalten getroffen, kommt das Opfer frei
  const t = newGame(['a', 'b', 'c'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 20;
  t.F('c').x = a.x - 40;
  t.btn('a', 'b', 1, 0);
  for (let k = 0; k < 10 && !b.held; k++) t.step(1);
  t.g.hit(a, t.F('c'), { dmg: 8, angle: 40, base: 160, scale: 2 }, 1, now);
  check(!a.holding && !b.held, 'Fürst getroffen → lässt los');
  t.game.dispose();
}

console.log('Schattensprung:');
{
  const t = newGame(['a'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  t.btn('a', 'jump');
  t.step(4);
  t.btn('a', 'jump');
  t.step(4);
  check(a.jumps === 0, 'Luftsprung verbraucht');
  a.cdUntil = now + 5000;
  t.btn('a', 'b', 0, -1);
  t.step(1);
  check(a.vy < -450 && a.attack?.kind === 'sprung', `Sprung trotz Abklingzeit (vy ${a.vy.toFixed(0)})`);
  t.step(18);
  const vy = a.vy;
  t.btn('a', 'b', 0, -1);
  t.step(1);
  check(a.vy > vy, 'zweites Mal in derselben Luft: nichts');
  t.step(80);
  check(a.ground >= 0 && !a.sprungUsed, 'nach der Landung wieder frei');
  t.game.dispose();
}

{
  // Erwischt er beim Hochschießen jemanden: packen, zwei Schattenstöße, Explosion
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 6;
  b.y = a.y - 50;
  b.ground = -1;
  b.floatUntil = now + 5000;
  t.btn('a', 'b', 0, -1);
  for (let k = 0; k < 10 && !b.held; k++) t.step(1);
  check(!!b.held && a.holding?.kind === 'sprung', 'Schattensprung packt den Gegner über sich');
  for (let k = 0; k < 15 && b.held; k++) t.step(1);
  const want = FUERST_HOLD.SPRUNG_TICKS.length * FUERST_HOLD.SPRUNG_TICK + FUERST_HITS.sprungBoom.dmg;
  check(!b.held && b.pct === want, `zwei Schattenstöße + Explosion: ${b.pct} % (Soll ${want})`);
  check(b.vy < -100, 'Gegner fliegt nach oben weg');
  t.game.dispose();
}

console.log('Sturztritt:');
{
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  a.x = t.main.x + 120;
  t.F('b').x = t.main.x + t.main.w - 20;
  a.face = 1;
  t.btn('a', 'jump', 0, 0);
  t.step(6);
  const y0 = a.y;
  t.btn('a', 'b', 0, 1);
  t.step(3);
  check(a.y > y0 && a.vy === 500 && a.vx > 200, 'in der Luft: schräg nach unten');
  t.step(30);
  check(a.ground >= 0 && a.attack === null, 'landet und ist schnell wieder frei');
  t.step(50);
  a.x = t.main.x + 120;
  a.face = 1;
  const x0 = a.x;
  t.btn('a', 'b', 0, 1);
  t.step(8);
  check(Math.abs(a.x - x0) > 40 && a.ground >= 0, `am Boden: Rutschtritt (${Math.abs(a.x - x0).toFixed(0)} px)`);
  t.game.dispose();
}

console.log('Finsterfaust umgedreht:');
{
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x - 22;
  t.btn('a', 'b', 0, 0);
  t.step(2);
  t.game.input('a', 'stick', { x: -1, y: 0 });
  t.step(1);
  t.game.input('a', 'stick', { x: 0, y: 0 });
  check(a.face === -1 && a.attack?.rev === true, 'Stick gleich nach hinten → dreht sich um');
  t.step(20);
  check(b.pct === FUERST_HITS.faustRev.dmg, `umgedrehte Faust trifft hinter ihm: ${b.pct} % (Soll ${FUERST_HITS.faustRev.dmg})`);
  t.game.dispose();

  const t2 = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t2.start();
  t2.F('a').face = 1;
  t2.btn('a', 'b', 0, 0);
  t2.step(9);
  t2.game.input('a', 'stick', { x: -1, y: 0 });
  t2.step(1);
  check(t2.F('a').face === 1, 'zu spät nach hinten: kein Umdrehen');
  t2.game.dispose();
}

console.log('Sturztritt trifft in der Luft:');
{
  const t = newGame(['a', 'b'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.x = t.main.x + 120;
  a.face = 1;
  // x 220 liegt neben den Planken; Gegner schwebt schräg unter ihm
  a.y = t.main.y - 90;
  a.ground = -1;
  b.x = a.x + 24;
  b.y = a.y + 50;
  b.ground = -1;
  b.floatUntil = now + 5000;
  t.btn('a', 'b', 0, 1);
  for (let k = 0; k < 15 && !b.pct; k++) t.step(1);
  t.step(1);
  check(b.pct === FUERST_HITS.trittLuft.dmg, `trifft: ${b.pct} %`);
  check(a.vy < 0 && a.vx < 0 && a.dash === null, 'prallt nach hinten oben ab');
  t.game.dispose();
}

console.log('Normale Figur unverändert:');
{
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  b.x = a.x + 14;
  a.face = 1;
  t.btn('a', 'a', 1, 0);
  t.step(10);
  check(b.pct === 9, `Seitwärts-Schlag: 9 % wie bisher (${b.pct})`);
  t.game.dispose();
}

console.log('Stick hoch = springen:');
{
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  t.stick('a', 0, -1);
  t.step(1);
  check(a.ground >= 0, `wartet kurz (${TAP_JUMP.DELAY_MS} ms), ob noch SCHLAG/SPEZIAL kommt`);
  t.step(1);
  check(a.ground < 0 && Math.abs(a.vy + SMASH.JUMP_V) < 60, `Flanke springt wie der SPRUNG-Knopf (vy ${a.vy.toFixed(0)})`);
  // Oben halten – das Handy wiederholt den Wert alle 250 ms – springt weder nochmal in der Luft noch nach der Landung
  let minJumps = a.jumps;
  for (let k = 0; k < 60; k++) {
    if (k % 8 === 0) t.stick('a', 0, -1);
    t.step(1);
    minJumps = Math.min(minJumps, a.jumps);
  }
  check(a.ground >= 0 && minJumps === SMASH.AIR_JUMPS, 'oben halten springt nicht mehrfach (auch nicht nach der Landung)');
  t.stick('a', 0, -0.69);
  t.step(1);
  t.stick('a', 0, -0.73);
  t.step(3);
  check(a.ground >= 0, 'Zittern an der Schwelle zählt nicht');
  t.stick('a', 0, 0);
  t.step(1);
  t.stick('a', 0, -1);
  t.step(2);
  check(a.ground < 0, 'Stick zurück und wieder hoch: springt erneut');
  t.step(5);
  t.stick('a', 0, 0);
  t.step(1);
  t.stick('a', -0.6, -0.8);
  t.step(2);
  check(a.jumps === SMASH.AIR_JUMPS - 1 && a.vx < -50 && a.vy < -200, `in der Luft: Luftsprung mit Richtung (vx ${a.vx.toFixed(0)})`);
  t.game.dispose();
}
{
  // Bot-Art: Knopf-Event bringt y −1 mit, der Stick stand vorher neutral
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  b.x = a.x + 4;
  t.btn('a', 'a', 0, -1);
  t.step(1);
  const kind = a.attack?.kind;
  let air = false;
  for (let k = 0; k < 15; k++) {
    t.step(1);
    if (a.ground < 0) air = true;
  }
  check(kind === 'up' && !air && b.pct === ATTACKS.up.dmg, `Hoch + SCHLAG im selben Event: Aufwärtsschlag (${b.pct} %), kein Sprung`);
  // Mensch: erst Stick hoch, 30 ms später SCHLAG
  t.stick('a', 0, 0);
  t.step(3);
  t.stick('a', 0, -1);
  now += 30;
  t.btn('a', 'a', 0, -1);
  t.step(1);
  const kind2 = a.attack?.kind;
  air = false;
  for (let k = 0; k < 15; k++) {
    t.step(1);
    if (a.ground < 0) air = true;
  }
  check(kind2 === 'up' && !air, 'Stick hoch, kurz danach SCHLAG: Aufwärtsschlag, kein Sprung');
  // Erst SCHLAG (Stick noch neutral), 30 ms später reißt der Stick hoch: auch kein Sprung
  t.stick('a', 0, 0);
  t.step(15);
  t.btn('a', 'a', 0, 0);
  now += 30;
  t.stick('a', 0, -1);
  air = false;
  for (let k = 0; k < 15; k++) {
    t.step(1);
    if (a.ground < 0) air = true;
  }
  check(!air, 'SCHLAG kurz vor dem Stick-Ruck: kein Sprung');
  // SPRUNG-Knopf und Stick hoch zusammen: nur ein Sprung
  t.stick('a', 0, 0);
  t.step(20);
  t.stick('a', 0, -1);
  now += 10;
  t.btn('a', 'jump', 0, -1);
  let jumps = a.jumps;
  for (let k = 0; k < 12; k++) {
    t.step(1);
    jumps = Math.min(jumps, a.jumps);
  }
  check(a.ground < 0 && jumps === SMASH.AIR_JUMPS, 'SPRUNG-Knopf + Stick hoch: ein Sprung, kein Luftsprung extra');
  t.game.dispose();
}
{
  // Finsterfürst: Stick hoch, dann SPEZIAL → Schattensprung, ohne dass vorher ein Bodensprung zündet
  const t = newGame(['a'], new Map([['a', 'fuerst']]));
  t.start();
  const a = t.F('a');
  t.stick('a', 0, -1);
  t.step(1);
  check(a.ground >= 0, 'Fürst: Stick hoch – noch kein Sprung');
  now += 12;
  t.btn('a', 'b', 0, -1);
  t.step(1);
  check(a.attack?.kind === 'sprung' && a.vy < -500, `Hoch + SPEZIAL = Schattensprung (vy ${a.vy.toFixed(0)})`);
  check(a.tapAt === 0 && !a.buf.some((x: { b: string }) => x.b === 'jump'), 'Tap-Sprung verworfen');
  let jumps = a.jumps;
  for (let k = 0; k < 20; k++) {
    t.step(1);
    jumps = Math.min(jumps, a.jumps);
  }
  check(jumps === SMASH_BODY.fuerst.airJumps, 'auch nach dem Schattensprung kein Luftsprung hinterher');
  t.game.dispose();
}

console.log('Aufladen:');
/** Seitwärtsschlag mit gehaltener Taste: `hold` ms halten (undefined = nie loslassen), Gegner mit `pct` % */
function sideSmash(hold: number | undefined, pct = 0, char?: SmashCharId) {
  const t = newGame(['a', 'b'], new Map(char ? [['a', char]] : []));
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 16;
  b.pct = pct;
  t.press('a', 'a', 1, 0);
  const loads: number[] = [];
  let pow = 0;
  let v = 0;
  const t0 = now;
  for (let k = 0; k < 70 && b.pct === pct; k++) {
    if (hold !== undefined && now - t0 >= hold) t.release('a');
    t.step(1);
    const s = t.snap().fighters.a;
    if (s.load !== undefined) loads.push(s.load);
    if (s.pow !== undefined) pow = s.pow;
    v = Math.hypot(b.vx, b.vy);
  }
  const res = { dmg: b.pct - pct, loads, pow, v, t: now - t0 };
  t.game.dispose();
  return res;
}
{
  const tap = sideSmash(66);
  check(tap.dmg === ATTACKS.side.dmg && !tap.loads.length && !tap.pow, `kurz getippt (66 ms): normaler Schlag ${tap.dmg} % ohne Aufladen`);
  const tapUp = (() => {
    const t = newGame(['a', 'b']);
    t.start();
    t.F('b').x = t.F('a').x + 4;
    t.press('a', 'a', 0, -1);
    t.step(2);
    t.release('a');
    t.step(12);
    const d = t.F('b').pct;
    t.game.dispose();
    return d;
  })();
  check(tapUp === ATTACKS.up.dmg, `Aufwärtsschlag getippt: ${tapUp} % (normal)`);
  const full = sideSmash(undefined);
  const want = Math.round(ATTACKS.side.dmg * CHARGE.DMG);
  check(full.dmg === want, `nie losgelassen: löst nach max. ${CHARGE.MAX_MS} ms selbst aus, volle Ladung ${full.dmg} % (Soll ${want} ≈ ×${CHARGE.DMG})`);
  check(full.t < ATTACKS.side.startup + CHARGE.MAX_MS + 250, `Treffer nach ${full.t} ms – hängt nicht`);
  const rising = full.loads.every((l, i) => i === 0 || l >= full.loads[i - 1]);
  check(full.loads.length > 20 && full.loads[0] < 0.1 && rising && Math.max(...full.loads) >= 0.95, `Snapshot load steigt 0 → 1 (${full.loads.length} Stände)`);
  check(full.pow === 1, 'Snapshot pow = 1 beim vollen Schlag (TV: großer Wisch)');
  const half = sideSmash(ATTACKS.side.startup + 600);
  check(half.dmg > ATTACKS.side.dmg && half.dmg < want, `halb geladen: ${half.dmg} % (zwischen ${ATTACKS.side.dmg} und ${want})`);
  const kbTap = sideSmash(40, 60);
  const kbFull = sideSmash(undefined, 60);
  const ratio = kbFull.v / kbTap.v;
  check(ratio > 1.3 && ratio < 1.7, `Rückstoß bei 60 %: ×${ratio.toFixed(2)} (${kbTap.v.toFixed(0)} → ${kbFull.v.toFixed(0)})`);
  const fu = sideSmash(undefined, 0, 'fuerst');
  check(fu.dmg === Math.round(FUERST_ATTACKS.side.dmg * CHARGE.DMG), `Finsterfürst voll geladen: ${fu.dmg} % (normal ${FUERST_ATTACKS.side.dmg})`);
}
{
  // Treffer beim Aufladen: Ladung weg, kein Schlag mehr
  const t = newGame(['a', 'b', 'c']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 16;
  t.F('c').x = a.x - 30;
  t.press('a', 'a', 1, 0);
  t.step(10);
  check(a.attack?.charging !== undefined && t.snap().fighters.a.load! > 0, 'lädt auf');
  t.g.hit(a, t.F('c'), { dmg: 6, angle: 40, base: 120, scale: 1.5 }, 1, now);
  check(a.attack === null && t.snap().fighters.a.load === undefined, 'getroffen → Ladung weg');
  t.release('a');
  t.step(20);
  check(b.pct === 0, 'kein Schlag nach dem Treffer');
  t.game.dispose();
}
{
  // Loslassen geht verloren: nach max. Ladezeit frei, nächster Druck lädt wieder und löst wieder aus; Verbindungsverlust löst aus
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  t.press('a', 'a', 1, 0);
  t.step(60);
  check(a.attack === null && now >= a.busyUntil, 'ohne Loslassen: nach dem Schlag wieder frei');
  const x0 = a.x;
  t.stick('a', 1, 0);
  t.step(6);
  check(a.x > x0 + 10, 'kann wieder laufen');
  t.stick('a', 0, 0);
  t.step(6);
  t.press('a', 'a', -1, 0);
  t.step(10);
  check(a.attack?.charging !== undefined, 'nächster Druck lädt wieder');
  t.game.playerDisconnected('a');
  t.step(1);
  check(a.attack && a.attack.charging === undefined && a.attack.level !== undefined, 'Verbindung weg: Schlag geht sofort los');
  t.game.dispose();
}
{
  // In der Luft wird nicht aufgeladen
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  t.btn('a', 'jump');
  t.step(4);
  t.press('a', 'a', 1, 0);
  let charged = false;
  for (let k = 0; k < 10; k++) {
    t.step(1);
    if (a.attack?.charging !== undefined) charged = true;
  }
  check(!charged, 'Seitwärts in der Luft: kein Aufladen');
  t.release('a');
  t.game.dispose();
}

console.log('Items:');
{
  // Blaster: aufheben, 8 Laserschüsse, leer → wegwerfen
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 100;
  t.drop('blaster', a.x);
  t.btn('a', 'a', 0, 0);
  t.step(1);
  check(a.hold === 'blaster' && a.ammo === ITEM_INFO.blaster.ammo && t.snap().fighters.a.ammo === 8, `Blaster aufgehoben: ${a.ammo} Schuss`);
  t.step(5);
  let lasers = 0;
  let shootAnim = false;
  for (let k = 0; k < 8; k++) {
    t.btn('a', 'a', 0, 0);
    t.step(1);
    if (t.g.projectiles.some((p: { type: string }) => p.type === 'laser')) lasers++;
    if (t.snap().fighters.a.anim === 'shoot') shootAnim = true;
    t.step(5);
  }
  t.step(10);
  check(shootAnim, 'Snapshot: anim shoot (TV: Rückstoß + Mündungsblitz)');
  check(lasers === 8 && b.pct === 8 * ITEM_HITS.laser.dmg, `8 Laserschüsse treffen: ${b.pct} % (Soll ${8 * ITEM_HITS.laser.dmg})`);
  check(b.ground >= 0 && Math.abs(b.x - a.x) < 130, 'kleiner Rückstoß – Gegner bleibt stehen');
  check(a.hold === 'blaster' && a.ammo === 0 && t.snap().fighters.a.ammo === 0, 'leer, aber noch in der Hand');
  t.btn('a', 'a', 0, 0);
  t.step(1);
  check(a.hold === null && t.g.projectiles.some((p: { type: string }) => p.type === 'blaster'), 'nächster SCHLAG wirft ihn weg');
  for (let k = 0; k < 20 && b.pct === 24; k++) t.step(1);
  check(b.pct === 24 + ITEM_HITS.wurf.dmg, `geworfener Blaster trifft: +${b.pct - 24} %`);
  t.game.dispose();
}
{
  // Raketenwerfer: 2 Raketen, Rückstoß für den Schützen, Explosion mit Flächenschaden
  const t = newGame(['a', 'b', 'c']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  const c = t.F('c');
  a.face = 1;
  b.x = a.x + 110;
  c.x = b.x + 14;
  t.drop('werfer', a.x);
  t.btn('a', 'a', 0, 0);
  t.step(6);
  check(a.hold === 'werfer' && a.ammo === 2, 'Raketenwerfer: 2 Raketen');
  const x0 = a.x;
  t.btn('a', 'a', 0, 0);
  t.step(1);
  const r = t.g.projectiles.find((p: { type: string }) => p.type === 'rakete');
  check(!!r && Math.abs(r.vx) < 220, `Rakete startet langsam (${r ? Math.abs(r.vx).toFixed(0) : '–'} px/s)`);
  t.step(3);
  check(a.x < x0 - 8, `Schütze wird zurückgeschubst (${(x0 - a.x).toFixed(0)} px)`);
  for (let k = 0; k < 40 && !b.pct; k++) t.step(1);
  check(b.pct === ITEM_HITS.rakete.dmg && c.pct === ITEM_HITS.rakete.dmg, `Explosion: b ${b.pct} %, c dahinter ${c.pct} % (Flächenschaden)`);
  check(a.pct === 0 && t.snap().fx.some((x) => x.type === 'boom'), 'Schütze bleibt heil, TV bekommt boom');
  check(a.ammo === 1, 'noch 1 Rakete');
  t.game.dispose();
}
{
  // Granate: werfen, prallt auf, bleibt liegen, explodiert erst nach der Zündzeit
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  // Wurf nach rechts landet ≈ 190 px weiter – von hier aus noch auf der Bühne
  a.x = t.main.x + 40;
  b.x = t.main.x + 10;
  t.drop('granate', a.x);
  t.btn('a', 'a', 0, 0);
  t.step(6);
  check(a.hold === 'granate', 'Granate aufgehoben');
  const thrown = now;
  t.btn('a', 'a', 1, 0);
  t.step(1);
  const gr = t.g.projectiles.find((p: { type: string }) => p.type === 'granate');
  for (let k = 0; k < 40 && gr && gr.ground === undefined; k++) t.step(1);
  check(!!gr && gr.ground !== undefined && gr.vx === 0, 'liegt auf der Bühne');
  b.x = gr.x + 24;
  b.vx = 0;
  t.stick('b', 0, 0);
  while (now < thrown + WEAPON.GRENADE_FUSE_MS - 80) t.step(1);
  check(t.g.projectiles.includes(gr) && b.pct === 0, `vor Ablauf der Zündzeit (${WEAPON.GRENADE_FUSE_MS} ms): noch nichts`);
  const f = t.snap().projectiles.find((p) => p.type === 'granate');
  check((f?.fuse ?? 0) > 0.85, `Snapshot fuse ${f?.fuse} (TV blinkt)`);
  t.step(5);
  check(!t.g.projectiles.includes(gr) && b.pct === ITEM_HITS.granate.dmg, `danach Explosion: b ${b.pct} % aus 24 px Abstand`);
  check(a.pct === 0, 'Werfer bleibt heil');
  t.game.dispose();
}
{
  // Granate trifft direkt: sofort Explosion
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 50;
  t.drop('granate', a.x);
  t.btn('a', 'a', 0, 0);
  t.step(6);
  const thrown = now;
  t.btn('a', 'a', 1, 0);
  for (let k = 0; k < 20 && !b.pct; k++) t.step(1);
  check(b.pct === ITEM_HITS.granate.dmg && now - thrown < 500, `direkter Treffer: Explosion nach ${now - thrown} ms`);
  t.game.dispose();
}
{
  // Medikit: beim Berühren −30 %, lässt sich nicht aufheben
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  a.pct = 50;
  t.drop('medikit', a.x);
  t.step(1);
  check(a.pct === 50 - SMASH.MEDIKIT_HEAL && !t.g.items.length && t.snap().fx.some((x) => x.type === 'heal'), `Medikit: ${a.pct} %`);
  t.game.dispose();
}
{
  // Fallen gelassene Waffe behält ihre Munition
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  const b = t.F('b');
  a.hold = 'blaster';
  a.ammo = 5;
  t.g.hit(a, b, { dmg: 5, angle: 80, base: 60, scale: 0 }, 1, now);
  const it = t.g.items.find((i: { type: string }) => i.type === 'blaster');
  check(a.hold === null && it?.ammo === 5, 'getroffen: Blaster fällt mit 5 Schuss runter');
  t.step(20);
  b.x = it.x;
  t.btn('b', 'a', 0, 0);
  t.step(1);
  check(b.hold === 'blaster' && b.ammo === 5, 'wer ihn aufhebt, hat 5 Schuss');
  t.game.dispose();
}
{
  // Nachschub: nur die neuen Items, höchstens 2 gleichzeitig
  const t = newGame(['a', 'b']);
  t.start();
  const seen = new Set<string>();
  let max = 0;
  for (let k = 0; k < 2000; k++) {
    if (k % 3 === 0) t.g.nextItem = now;
    t.step(1);
    for (const i of t.g.items) seen.add(i.type);
    max = Math.max(max, t.g.items.length);
    if (k % 60 === 0) t.g.items = [];
  }
  check([...seen].every((k) => k in ITEM_INFO) && seen.size === 4, `Items: ${[...seen].join(', ')}`);
  check(max <= SMASH.ITEM_MAX, `höchstens ${SMASH.ITEM_MAX} Items gleichzeitig`);
  t.game.dispose();
}

// ================================================================== Figurenauswahl und neue Figuren

/** Spiel mit Figur `c` für a (und normalen Gegnern), Kampf läuft schon */
function charGame(c: SmashCharId, others = ['b']) {
  const t = newGame(['a', ...others], new Map([['a', c]]));
  // feste Plätze (die Startreihenfolge ist sonst zufällig): a links, die anderen rechts daneben
  t.F('a').x = t.main.x + 40;
  others.forEach((id, i) => (t.F(id).x = t.main.x + 100 + i * 60));
  t.start();
  return t;
}
/** a schwebt neben der Bühne (links unten), ohne Luftsprünge */
function offstage(t: ReturnType<typeof newGame>, x = t.main.x - 50, y = t.main.y + 40) {
  const a = t.F('a');
  Object.assign(a, { x, y, vx: 0, vy: 0, ground: -1, jumps: 0, face: 1 });
  return a;
}

console.log('Schild platzt mit Stick unten:');
{
  // Alter Absturz: Schild platzt im selben Tick, in dem „runter halten = durchfallen“ geprüft wird → platforms[-1]
  const t = newGame(['a', 'b']);
  t.start();
  const a = t.F('a');
  t.game.input('a', 'btn', { b: 'shield', down: true, x: 0, y: 1 });
  t.step(8);
  check(a.shieldOn && a.sy > 0.6, 'hält Schild, Stick unten');
  a.shield = 0.3;
  let err: unknown = null;
  try {
    t.step(3);
  } catch (e) {
    err = e;
  }
  check(!err && a.dizzy && a.ground < 0, `Schild platzt ohne Fehler${err ? ` (${String(err)})` : ''}, benommen in der Luft`);
  t.game.dispose();
}

console.log('Figurenauswahl (alle Figuren):');
{
  check(SMASH_CHAR_IDS.length === 6 && new Set(SMASH_CHAR_IDS).size === 6, `${SMASH_CHAR_IDS.length} Figuren: ${SMASH_CHAR_IDS.map((c) => SMASH_CHARS[c].name).join(', ')}`);
  const picks = new Map<string, SmashCharId>();
  for (const c of SMASH_CHAR_IDS) {
    const t = newGame(['a', 'b'], picks);
    // erst woandershin, dann auf c – so gibt es immer einen Wechsel
    t.game.input('a', 'char', { c: c === 'flitz' ? 'mira' : 'flitz' });
    t.game.input('a', 'char', { c });
    const f = t.F('a');
    const s = t.snap().fighters.a;
    const ok = f.char === c && f.body === SMASH_BODY[c] && (c === 'self' ? !s.char && !picks.has('a') : s.char === c && picks.get('a') === c);
    check(ok, `${SMASH_CHARS[c].name}: wählbar, Körperwerte gesetzt, Snapshot und Raum-Map`);
    check(t.snap().fx.some((x) => x.type === 'morph' && x.id === 'a'), `${SMASH_CHARS[c].name}: Verwandlungs-Effekt`);
    t.game.dispose();
    const t2 = newGame(['a', 'b'], picks);
    check(t2.F('a').char === c && t2.F('a').jumps === SMASH_BODY[c].airJumps, `${SMASH_CHARS[c].name}: bleibt im nächsten Spiel (volle Luftsprünge)`);
    t2.game.dispose();
  }
  const t = newGame(['a', 'b'], new Map([['a', 'mira']]));
  t.game.input('a', 'char', { c: 'gibtsnicht' });
  t.game.input('a', 'char', { c: 42 });
  check(t.F('a').char === 'mira', 'unbekannte Figur wird ignoriert');
  t.game.dispose();
  // Balken in der Auswahl passen zu den Werten
  const byRun = [...SMASH_CHAR_IDS].sort((x, y) => SMASH_BODY[x].run - SMASH_BODY[y].run);
  const byWeight = [...SMASH_CHAR_IDS].sort((x, y) => SMASH_BODY[y].weight - SMASH_BODY[x].weight);
  check(byRun.every((c, i) => i === 0 || SMASH_CHARS[c].stats.tempo >= SMASH_CHARS[byRun[i - 1]].stats.tempo), 'Tempo-Balken nach Laufgeschwindigkeit');
  check(byWeight.every((c, i) => i === 0 || SMASH_CHARS[c].stats.gewicht >= SMASH_CHARS[byWeight[i - 1]].stats.gewicht), 'Gewicht-Balken nach Rückstoß-Faktor');
  check(SMASH_CHAR_IDS.every((c) => c === 'self' || SPEC_DIRS.every((d) => !!SMASH_MOVES[SMASH_CHARS[c].moves![d]]?.short)), 'jede Figur hat vier Spezialmoves mit Kurzname');
}

console.log('Körperwerte:');
{
  const dist = (c: SmashCharId) => {
    const t = charGame(c, []);
    const x0 = t.F('a').x;
    t.stick('a', 1, 0);
    t.step(12);
    const d = t.F('a').x - x0;
    t.game.dispose();
    return d;
  };
  const d = Object.fromEntries(SMASH_CHAR_IDS.map((c) => [c, dist(c)])) as Record<SmashCharId, number>;
  check(d.flitz > d.self && d.self > d.mira && d.mira > d.bolzen && d.bolzen < d.fuerst, `Laufen in 0,4 s: ${SMASH_CHAR_IDS.map((c) => `${SMASH_CHARS[c].short} ${d[c].toFixed(0)}`).join(', ')} px`);
  const jumps = (c: SmashCharId) => {
    const t = charGame(c, []);
    let n = 0;
    for (let k = 0; k < 5; k++) {
      const vy0 = t.F('a').vy;
      t.btn('a', 'jump');
      t.step(1);
      if (t.F('a').vy < Math.min(-100, vy0 - 50)) n++;
      t.step(4);
    }
    t.game.dispose();
    return n;
  };
  check(SMASH_CHAR_IDS.every((c) => jumps(c) === 1 + SMASH_BODY[c].airJumps), `Sprünge: ${SMASH_CHAR_IDS.map((c) => `${SMASH_CHARS[c].short} 1+${SMASH_BODY[c].airJumps}`).join(', ')}`);
  const fly = (c: SmashCharId) => {
    const t = newGame(['x', 'a'], new Map([['a', c]]));
    t.start();
    t.F('a').pct = 80;
    t.g.hit(t.F('a'), null, FUERST_HITS.tritt, 1, now);
    const v = Math.hypot(t.F('a').vx, t.F('a').vy);
    const hb = t.g.hurtbox(t.F('a'));
    t.game.dispose();
    return { v, hb };
  };
  const v = Object.fromEntries(SMASH_CHAR_IDS.map((c) => [c, fly(c)])) as Record<SmashCharId, { v: number; hb: { w: number; h: number } }>;
  check(v.flitz.v > v.mira.v && v.mira.v > v.self.v && v.self.v > v.fuerst.v && v.fuerst.v > v.bolzen.v, `gleicher Treffer: ${SMASH_CHAR_IDS.map((c) => `${SMASH_CHARS[c].short} ${v[c].v.toFixed(0)}`).join(', ')}`);
  check(SMASH_CHAR_IDS.every((c) => v[c].hb.w === SMASH_BODY[c].w && v[c].hb.h === SMASH_BODY[c].h), 'Hurtbox nach Figur');
  // Normale Schläge: Bolzen haut härter, Flitz schneller
  const sideHit = (c: SmashCharId) => {
    const t = charGame(c);
    const b = t.F('b');
    b.x = t.F('a').x + 18;
    t.F('a').face = 1;
    const t0 = now;
    t.btn('a', 'a', 1, 0);
    for (let k = 0; k < 20 && !b.pct; k++) t.step(1);
    const r = { dmg: b.pct, ms: now - t0 };
    t.game.dispose();
    return r;
  };
  const sb = sideHit('bolzen');
  const sf = sideHit('flitz');
  const ss = sideHit('self');
  check(sb.dmg > ss.dmg && ss.dmg > sf.dmg && sf.ms < ss.ms && sb.ms > ss.ms, `Seitwärtsschlag: Bolzen ${sb.dmg} % nach ${sb.ms} ms, Du ${ss.dmg} % nach ${ss.ms} ms, Flitz ${sf.dmg} % nach ${sf.ms} ms`);
}

console.log('Gadgets des eigenen Avatars:');
{
  // Bumerang: trifft auf dem Hinweg, kommt zurück, trifft nochmal, wird aufgefangen
  const t = charGame('self');
  const a = t.F('a');
  const b = t.F('b');
  a.special = 'bumerang';
  a.face = 1;
  b.x = a.x + 60;
  t.btn('a', 'b', 1, 0);
  t.step(1);
  check(t.g.projectiles.some((p: { type: string }) => p.type === 'bumerang'), 'Bumerang fliegt');
  for (let k = 0; k < 12 && !b.pct; k++) t.step(1);
  check(b.pct === SPECIAL_HITS.bumerang.dmg, `Hinweg trifft: ${b.pct} %`);
  t.step(3);
  Object.assign(b, { x: a.x + 60, y: t.main.y, vx: 0, vy: 0, ground: t.g.stage.platforms.indexOf(t.main), hitstunUntil: 0 });
  const pr = t.g.projectiles.find((p: { type: string }) => p.type === 'bumerang');
  let back = false;
  let caught = false;
  for (let k = 0; k < 60; k++) {
    t.step(1);
    b.x = a.x + 60;
    if (pr.vx < 0) back = true;
    if (!t.g.projectiles.includes(pr)) {
      caught = true;
      break;
    }
  }
  check(back && b.pct === 2 * SPECIAL_HITS.bumerang.dmg, `kehrt um und trifft auf dem Rückweg nochmal: ${b.pct} %`);
  check(caught && now - pr.t0 < BUMERANG.LIFE_MS && Math.abs(pr.x - a.x) < 20, `beim Werfer aufgefangen nach ${now - pr.t0} ms`);
  t.game.dispose();
}
{
  const t = charGame('self');
  const a = t.F('a');
  a.special = 'rucksack';
  const y0 = a.y;
  t.btn('a', 'b', 0, 0);
  let minY = a.y;
  for (let k = 0; k < 15; k++) {
    t.step(1);
    minY = Math.min(minY, a.y);
  }
  check(y0 - minY > 100 && a.upUsed, `Raketenrucksack: ${(y0 - minY).toFixed(0)} px hoch`);
  a.cdUntil = 0;
  const vy = a.vy;
  t.btn('a', 'b', 0, 0);
  t.step(1);
  check(a.vy >= vy, 'zweites Mal in derselben Luft: nichts');
  t.game.dispose();
}
{
  const t = charGame('self');
  const a = t.F('a');
  const b = t.F('b');
  a.special = 'blitz';
  a.face = 1;
  b.x = a.x + 22;
  t.btn('a', 'b', 1, 0);
  t.step(8);
  check(b.pct === SPECIAL_HITS.blitz.dmg && now < b.stunUntil && t.snap().fighters.b.anim === 'stun', `Blitzlicht: ${b.pct} %, geblendet`);
  t.game.dispose();
}
{
  const t = charGame('self');
  const a = t.F('a');
  const b = t.F('b');
  a.special = 'amboss';
  // zwischen den Planken, sonst landet er oben drauf
  a.x = t.main.x + 120;
  b.x = a.x + 30;
  t.btn('a', 'b', 0, 0);
  t.step(4);
  check(a.ground < 0 && a.amboss !== null, 'Amboss-Sturz: erst hoch');
  for (let k = 0; k < 40 && !b.pct; k++) t.step(1);
  check(b.pct === SPECIAL_HITS.ambossWave.dmg && t.snap().fx.some((x) => x.type === 'wave'), `Druckwelle bei der Landung: ${b.pct} %`);
  t.game.dispose();
}
{
  const t = charGame('self');
  const a = t.F('a');
  const b = t.F('b');
  a.special = 'blaeser';
  a.face = 1;
  b.x = a.x + 70;
  t.btn('a', 'b', 1, 0);
  t.step(5);
  check(b.pct === SPECIAL_HITS.blaeser.dmg && b.vx > 150 && t.snap().beams.some((x) => x.type === 'blaeser'), `Laubbläser: ${b.pct} %, weggepustet (vx ${b.vx.toFixed(0)})`);
  t.game.dispose();
}

console.log('Flitz:');
{
  const t = charGame('flitz');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 100;
  t.btn('a', 'b', 0, 0);
  t.step(1);
  check(t.g.projectiles.some((p: { type: string; own?: string }) => p.type === 'shuriken') && t.snap().projectiles[0]?.own === 'a', 'Wurfstern fliegt (in der Spielerfarbe)');
  for (let k = 0; k < 12 && !b.pct; k++) t.step(1);
  check(b.pct === FIG_HITS.stern.dmg && t.snap().fighters.a.cdMax === SMASH_MOVES.stern.cooldown, `trifft: ${b.pct} %, kurze Abklingzeit`);
  t.game.dispose();
}
{
  const t = charGame('flitz');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 40;
  const x0 = a.x;
  t.btn('a', 'b', 1, 0);
  t.step(1);
  check(t.snap().fighters.a.move === 'schnitt', 'Snapshot: move = schnitt');
  t.step(10);
  check(b.pct === FIG_HITS.schnitt.dmg && a.x - x0 > 60, `Windschnitt: ${(a.x - x0).toFixed(0)} px vor, trifft ${b.pct} %`);
  t.game.dispose();
}
{
  const t = charGame('flitz');
  const a = offstage(t);
  const y0 = a.y;
  t.btn('a', 'b', 0, -1);
  t.step(1);
  const s = t.snap().fighters.a;
  check(s.vanish === true && s.move === 'blink' && now < a.invUntil, 'Windsprung: verschwunden und unverwundbar');
  for (let k = 0; k < 6 && a.y > y0 - 40; k++) t.step(1);
  check(Math.abs(a.y - (y0 - FIG.BLINK_DIST)) < 6 && !t.snap().fighters.a.vanish, `taucht ${(y0 - a.y).toFixed(0)} px weiter oben wieder auf`);
  check(t.snap().fx.filter((x) => x.type === 'blink').length >= 2, 'TV: Wirbel beim Verschwinden und Auftauchen');
  t.step(8);
  const y1 = a.y;
  t.btn('a', 'b', 0, -1);
  t.step(6);
  check(a.y >= y1, 'zweites Mal in derselben Luft: nichts');
  t.game.dispose();
  // Nicht in die Bühne hinein: unter der Hauptbühne nach oben → landet obendrauf
  const t2 = charGame('flitz');
  const a2 = offstage(t2, t2.main.x + 100, t2.main.y + t2.main.h + 40);
  t2.btn('a', 'b', 0, -1);
  t2.step(5);
  check(a2.y <= t2.main.y + 0.5, `unter der Bühne: taucht obendrauf auf (y ${a2.y.toFixed(0)})`);
  t2.game.dispose();
}
{
  const t = charGame('flitz');
  const a = t.F('a');
  const b = t.F('b');
  b.x = a.x + 10;
  t.btn('a', 'b', 0, 1);
  t.step(14);
  check(b.pct >= 3 * FIG_HITS.wirbel.dmg, `Wirbelwind trifft mehrmals: ${b.pct} % (${b.pct / FIG_HITS.wirbel.dmg} Treffer)`);
  t.game.dispose();
}

console.log('Mira:');
{
  const t = charGame('mira');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 120;
  t.btn('a', 'b', 0, 0);
  for (let k = 0; k < 30 && !b.pct; k++) t.step(1);
  check(b.pct === FIG_HITS.kugel.dmg, `Sternkugel getippt: kleine Kugel, ${b.pct} %`);
  t.game.dispose();
}
{
  const t = charGame('mira');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 120;
  t.press('a', 'b', 0, 0);
  const charges: number[] = [];
  let p = -1;
  const t0 = now;
  for (let k = 0; k < 80 && !b.pct; k++) {
    t.step(1);
    const s = t.snap();
    if (s.fighters.a.charge !== undefined) charges.push(s.fighters.a.charge);
    if (s.fighters.a.load !== undefined) p = -99;
    const pr = s.projectiles.find((x) => x.type === 'stern');
    if (pr && p < 0) p = pr.p ?? 0;
  }
  const rising = charges.every((c, i) => i === 0 || c >= charges[i - 1]);
  check(charges.length > 20 && rising && Math.max(...charges) >= 0.95, `gehalten: Snapshot charge steigt 0 → 1 (${charges.length} Stände, kein SCHLAG-load)`);
  check(p === 1 && b.pct === FIG_HITS.kugelFull.dmg && now - t0 < FIG.KUGEL_MAX_MS + 800, `nie losgelassen: Schuss nach max. Ladezeit, volle Kugel ${b.pct} %`);
  t.game.dispose();
  // halb geladen: Loslassen feuert
  const t2 = charGame('mira');
  const b2 = t2.F('b');
  t2.F('a').face = 1;
  b2.x = t2.F('a').x + 120;
  t2.press('a', 'b', 0, 0);
  t2.step(20);
  t2.release('a', 'b');
  for (let k = 0; k < 30 && !b2.pct; k++) t2.step(1);
  check(b2.pct > FIG_HITS.kugel.dmg && b2.pct < FIG_HITS.kugelFull.dmg, `halb geladen und losgelassen: ${b2.pct} %`);
  t2.game.dispose();
}
{
  const t = charGame('mira');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 140;
  t.btn('a', 'b', 1, 0);
  let bounced = false;
  for (let k = 0; k < 40 && !b.pct; k++) {
    t.step(1);
    const pr = t.g.projectiles.find((p: { type: string }) => p.type === 'funke');
    if (pr && pr.bounces < FIG.FUNKE_BOUNCES) bounced = true;
  }
  check(b.pct === FIG_HITS.funke.dmg && t.snap().fx.some((x) => x.type === 'pop'), `Funkenbogen: zerplatzt am Gegner, ${b.pct} %${bounced ? ' (nach Aufprall)' : ''}`);
  t.game.dispose();
}
{
  const t = charGame('mira', ['b', 'c']);
  const a = t.F('a');
  const b = t.F('b');
  const c = t.F('c');
  b.x = a.x - 16;
  c.x = a.x + 16;
  t.btn('a', 'b', 0, 1);
  t.step(6);
  check(b.pct === FIG_HITS.bann.dmg && c.pct === FIG_HITS.bann.dmg && b.vx < 0 && c.vx > 0, `Bannkreis: beide Seiten ${b.pct}/${c.pct} %, fliegen weg`);
  t.game.dispose();
}

console.log('Bolzen:');
{
  const t = charGame('bolzen');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 170;
  t.btn('a', 'b', 0, 0);
  t.step(6);
  check(!t.g.projectiles.length, 'Raketenfaust: holt erst aus');
  t.step(3);
  const pr = t.g.projectiles.find((p: { type: string }) => p.type === 'faust');
  const v0 = pr ? Math.abs(pr.vx) : 0;
  for (let k = 0; k < 30 && !b.pct; k++) t.step(1);
  check(!!pr && v0 < 220 && Math.abs(pr.vx) > v0 + 80, `startet langsam (${v0.toFixed(0)} → ${Math.abs(pr?.vx ?? 0).toFixed(0)} px/s)`);
  check(b.pct === FIG_HITS.rfaust.dmg, `trifft: ${b.pct} %`);
  t.game.dispose();
}
{
  const t = charGame('bolzen', ['b', 'c']);
  const a = t.F('a');
  const b = t.F('b');
  const c = t.F('c');
  a.face = 1;
  b.x = a.x + 100;
  c.x = a.x - 60;
  const x0 = a.x;
  t.btn('a', 'b', 1, 0);
  t.step(3);
  check(t.snap().fighters.a.armor === true && Math.abs(a.x - x0) < 4, 'Rammbock: Anlauf auf der Stelle, gepanzert');
  t.step(4);
  t.g.hit(a, c, { dmg: 8, angle: 40, base: 160, scale: 2 }, 1, now);
  check(a.pct === 8 && a.attack?.kind === 'ramme' && now >= a.hitstunUntil, 'Treffer beim Stürmen: 8 %, aber er stürmt weiter');
  for (let k = 0; k < 15 && !b.pct; k++) t.step(1);
  check(b.pct === FIG_HITS.ramme.dmg && a.x - x0 > 40, `rammt: ${b.pct} % nach ${(a.x - x0).toFixed(0)} px`);
  t.step(2);
  check(a.dash === null && a.armorUntil === 0, 'nach dem Treffer: bleibt stehen, Panzer weg');
  t.game.dispose();
}
{
  const t = charGame('bolzen', ['b', 'c']);
  const a = t.F('a');
  const b = t.F('b');
  const c = t.F('c');
  a.x = t.main.x + 100;
  b.x = a.x + 80;
  c.x = a.x - 80;
  c.y = t.main.y - 60;
  c.ground = -1;
  c.floatUntil = now + 5000;
  t.btn('a', 'b', 0, 1);
  t.step(8);
  check(t.g.projectiles.filter((p: { type: string }) => p.type === 'welle').length === 2 && t.snap().fx.some((x) => x.type === 'stomp'), 'Bodenwelle: zwei Wellen laufen los');
  for (let k = 0; k < 20 && !b.pct; k++) t.step(1);
  check(b.pct === FIG_HITS.welle.dmg && b.vy < 0, `trifft am Boden: ${b.pct} %, wirft hoch`);
  t.step(15);
  check(c.pct === 0 && !t.g.projectiles.some((p: { type: string }) => p.type === 'welle'), 'wer in der Luft ist, bleibt verschont; Wellen laufen aus');
  t.game.dispose();
}
{
  const t = charGame('bolzen');
  const a = t.F('a');
  Object.assign(a, { x: t.main.x + 100, y: t.main.y - 80, ground: -1, vy: 0 });
  t.F('b').x = t.main.x + 250;
  t.btn('a', 'b', 0, 1);
  t.step(5);
  check(a.vy > 500, `Sturzstampfer: rauscht runter (vy ${a.vy.toFixed(0)})`);
  for (let k = 0; k < 20 && a.ground < 0; k++) t.step(1);
  check(a.ground >= 0 && t.g.projectiles.filter((p: { type: string }) => p.type === 'welle').length === 2, 'Landung: Wellen');
  t.game.dispose();
}

console.log('Kniff:');
{
  const t = charGame('kniff');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 20;
  t.btn('a', 'b', 0, 0);
  t.step(2);
  check(t.snap().fighters.a.move === 'konter', 'Konter-Haltung');
  t.btn('b', 'a', -1, 0);
  t.step(10);
  check(a.pct === 0 && b.pct === Math.max(FIG.KONTER_MIN, Math.round(ATTACKS.side.dmg * FIG.KONTER_K)) && t.snap().fx.some((x) => x.type === 'counter'), `Seitwärtsschlag gekontert: Kniff 0 %, Angreifer ${b.pct} %`);
  t.game.dispose();
  // Zu spät: Haltung vorbei → normal getroffen
  const t2 = charGame('kniff');
  t2.F('b').x = t2.F('a').x + 20;
  t2.btn('a', 'b', 0, 0);
  t2.step(25);
  t2.g.hit(t2.F('a'), t2.F('b'), { dmg: 9, angle: 38, base: 160, scale: 3 }, -1, now);
  check(t2.F('a').pct === 9, 'nach der Haltung: Treffer zählt normal');
  t2.game.dispose();
}
{
  const t = charGame('kniff');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = a.x + 60;
  t.btn('a', 'b', 1, 0);
  t.step(1);
  check(t.g.projectiles.filter((p: { type: string }) => p.type === 'karte').length === 3, 'Kartenfächer: drei Karten');
  t.step(8);
  check(b.pct >= FIG_HITS.karte.dmg && b.pct % FIG_HITS.karte.dmg === 0, `treffen: ${b.pct} % (${b.pct / FIG_HITS.karte.dmg} Karten)`);
  t.game.dispose();
}
{
  const t = charGame('kniff');
  const a = t.F('a');
  const b = t.F('b');
  a.face = 1;
  b.x = t.main.x + 250;
  t.btn('a', 'b', 0, 1);
  t.step(8);
  const trap = t.g.projectiles.find((p: { type: string }) => p.type === 'falle');
  check(!!trap && trap.ground !== undefined && !t.snap().projectiles.find((p) => p.type === 'falle')?.armed, 'Springfalle liegt, noch nicht scharf');
  a.x = trap.x;
  t.step(10);
  check(a.pct === 0 && t.g.projectiles.includes(trap) && t.snap().projectiles.find((p) => p.type === 'falle')?.armed === true, 'scharf – der Besitzer selbst löst sie nicht aus');
  a.x = t.main.x + 30;
  Object.assign(b, { x: trap.x, vx: 0 });
  t.step(1);
  check(b.pct === FIG_HITS.falle.dmg && b.vy < -150 && !t.g.projectiles.includes(trap) && t.snap().fx.some((x) => x.type === 'spring'), `Gegner tritt drauf: ${b.pct} %, fliegt hoch (vy ${b.vy.toFixed(0)})`);
  a.cdUntil = 0;
  t.btn('a', 'b', 0, 1);
  t.step(2);
  a.cdUntil = 0;
  a.x += 40;
  t.btn('a', 'b', 0, 1);
  t.step(2);
  check(t.g.projectiles.filter((p: { type: string }) => p.type === 'falle').length === 1, 'immer nur eine Falle');
  t.game.dispose();
}

console.log('Rückkehr nach oben:');
for (const c of SMASH_CHAR_IDS) {
  const t = charGame(c, []);
  if (c === 'self') t.F('a').special = 'rucksack';
  const a = offstage(t);
  const y0 = a.y;
  const stocks = a.stocks;
  // Flitz zielt mit dem Stick (Richtung zählt beim Auftauchen), die anderen drücken ▲ und lenken dann zur Bühne
  if (c === 'flitz') t.btn('a', 'b', 0.6, -0.8);
  else t.btn('a', 'b', c === 'self' ? 0 : 0.3, -1);
  t.step(c === 'flitz' ? 5 : 1);
  t.stick('a', 1, 0);
  let minY = a.y;
  for (let k = 0; k < 120 && a.ground < 0; k++) {
    t.step(1);
    minY = Math.min(minY, a.y);
  }
  const name = c === 'self' ? 'Du (Raketenrucksack)' : `${SMASH_CHARS[c].name} (${SMASH_MOVES[SMASH_CHARS[c].moves!.u].name})`;
  check(y0 - minY >= 60 && a.ground >= 0 && a.stocks === stocks && a.state === 'fight', `${name}: ${(y0 - minY).toFixed(0)} px hoch, zurück auf der Bühne`);
  t.game.dispose();
}

console.log('Dauerlauf (8 Spieler gemischt über alle Figuren, Zufallseingaben):');
/** Zufallseingaben für alle; prüft Zahlen in Spiel und Snapshot, sammelt Geschosse und Moves */
function mixedRun(practice: boolean, ms: number) {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const t = newGame(ids, new Map(ids.map((id, i) => [id, SMASH_CHAR_IDS[i % SMASH_CHAR_IDS.length]])), { practice });
  // Die beiden „Du“ bekommen sicher den Bumerang bzw. den Amboss
  t.F('a').special = 'bumerang';
  t.F('g').special = 'amboss';
  t.start();
  let bad = 0;
  let stuck = 0;
  const kinds = new Set<string>();
  const moves = new Set<string>();
  for (let k = 0; k < Math.ceil(ms / SMASH.TICK_MS) && !t.results.length && t.g.sub !== 'over'; k++) {
    for (const id of ids) {
      if (Math.random() < 0.2) t.stick(id, Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (Math.random() < 0.03) t.stick(id, Math.random() * 0.6 - 0.3, -1);
      if (Math.random() < 0.06) t.btn(id, ['a', 'b', 'jump'][Math.floor(Math.random() * 3)], Math.random() * 2 - 1, Math.random() * 2 - 1);
      // SPEZIAL ohne Richtung bzw. nach unten extra (Sternkugel, Raketenfaust, Bodenwelle, Falle …)
      if (Math.random() < 0.015) t.btn(id, 'b', 0, 0);
      if (Math.random() < 0.01) t.btn(id, 'b', 0, 1);
      if (Math.random() < 0.04) t.press(id, Math.random() < 0.5 ? 'a' : 'b', Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (Math.random() < 0.03) t.release(id, Math.random() < 0.5 ? 'a' : 'b');
      if (Math.random() < 0.02) t.game.input(id, 'btn', { b: 'shield', down: Math.random() < 0.5 });
      if (Math.random() < 0.001) t.game.playerDisconnected(id);
    }
    t.step(1);
    for (const f of t.g.fighters.values()) {
      if (![f.x, f.y, f.vx, f.vy, f.pct, f.ammo, f.shield].every(Number.isFinite)) bad++;
      if (f.attack?.charging !== undefined && now - f.attack.charging > FIG.KUGEL_MAX_MS + 50) stuck++;
      if (f.attack && f.char !== 'self') moves.add(f.attack.kind);
    }
    for (const p of t.g.projectiles) {
      if (![p.x, p.y, p.vx, p.vy].every(Number.isFinite)) bad++;
      kinds.add(p.type);
    }
    const s = t.snap();
    for (const f of Object.values(s.fighters)) if (![f.x, f.y, f.vx, f.vy, f.pct].every(Number.isFinite)) bad++;
  }
  const over = t.g.sub === 'over';
  t.game.dispose();
  return { bad, stuck, kinds, moves, over };
}
{
  // Aufwärmrunde (endet nie, man steigt wieder ein): eine Minute lang alle Moves und Geschosse
  const r = mixedRun(true, 60_000);
  check(r.bad === 0 && r.stuck === 0, 'Aufwärmrunde, 60 s: keine kaputten Zahlen, niemand lädt zu lange');
  const figProj = ['shuriken', 'stern', 'funke', 'faust', 'welle', 'karte', 'falle', 'bumerang'].filter((k) => r.kinds.has(k));
  check(figProj.length === 8, `Geschosse der Figuren: ${figProj.join(', ')}`);
  check(r.moves.size >= 16, `${r.moves.size} verschiedene Moves benutzt`);
  // Echtes Spiel bis zum Ende
  const r2 = mixedRun(false, SMASH.TIME_MS + 200);
  check(r2.bad === 0 && r2.stuck === 0 && r2.over, 'echtes Spiel: keine kaputten Zahlen, endet (K.O. oder Zeit)');
}

console.log('Dauerlauf (8 Spieler, halb Fürsten, Zufallseingaben):');
{
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const t = newGame(ids, new Map(ids.filter((_, i) => i % 2 === 0).map((id) => [id, 'fuerst' as SmashCharId])));
  t.start();
  let bad = 0;
  let stuck = 0;
  const kinds = new Set<string>();
  for (let k = 0; k < Math.ceil(SMASH.TIME_MS / SMASH.TICK_MS) + 5 && !t.results.length && t.g.sub !== 'over'; k++) {
    for (const id of ids) {
      if (Math.random() < 0.2) t.game.input(id, 'stick', { x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 });
      // Stick-Rucke nach oben (Tap-Sprung) und gehaltene/losgelassene SCHLAG-Knöpfe (Aufladen, auch ohne Loslassen)
      if (Math.random() < 0.03) t.stick(id, Math.random() * 0.6 - 0.3, -1);
      if (Math.random() < 0.06) t.btn(id, ['a', 'b', 'jump'][Math.floor(Math.random() * 3)], Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (Math.random() < 0.03) t.press(id, 'a', Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (Math.random() < 0.02) t.release(id);
      if (Math.random() < 0.02) t.game.input(id, 'btn', { b: 'shield', down: Math.random() < 0.5 });
      if (Math.random() < 0.001) t.game.playerDisconnected(id);
    }
    // Ab und zu Waffen vor die Füße bzw. direkt in die Hand, damit sicher geschossen und gesprengt wird
    const live = [...t.g.fighters.values()].filter((f) => f.state === 'fight');
    const lucky = live[Math.floor(Math.random() * live.length)];
    if (lucky && Math.random() < 0.01 && t.g.items.length < SMASH.ITEM_MAX && lucky.ground >= 0) t.drop((['blaster', 'werfer', 'granate', 'medikit'] as const)[Math.floor(Math.random() * 4)], lucky.x);
    // Gleich zu Beginn (das Spiel kann noch nicht vorbei sein) sicher einmal Granate werfen, Rakete und Laser abfeuern –
    // sonst hängt es am Zufall, ob jedes Geschoss im Dauerlauf vorkommt
    if (k >= 20 && k < 23 && live[0]) {
      const f = live[0];
      f.hold = (['granate', 'werfer', 'blaster'] as const)[k - 20];
      f.ammo = ITEM_INFO[f.hold as ItemKind].ammo ?? 0;
      if (f.hold === 'granate') t.g.throwItem(f, 1, 0, now);
      else t.g.shoot(f, 1, now);
    } else if (lucky && !lucky.hold && Math.random() < 0.03) {
      lucky.hold = (['blaster', 'werfer', 'granate'] as const)[Math.floor(Math.random() * 3)];
      lucky.ammo = ITEM_INFO[lucky.hold as ItemKind].ammo ?? 0;
    }
    t.step(1);
    for (const f of t.g.fighters.values()) {
      if (![f.x, f.y, f.vx, f.vy, f.pct, f.ammo].every(Number.isFinite)) bad++;
      if (f.attack?.charging !== undefined && now - f.attack.charging > CHARGE.MAX_MS + 50) stuck++;
      if (f.ammo < 0) bad++;
    }
    for (const p of t.g.projectiles) if (![p.x, p.y, p.vx, p.vy].every(Number.isFinite)) bad++;
    for (const p of t.g.projectiles) kinds.add(p.type);
  }
  check(bad === 0, 'keine kaputten Zahlen');
  check(stuck === 0, 'niemand lädt länger als die maximale Ladezeit');
  check(kinds.has('laser') && kinds.has('rakete') && kinds.has('granate'), `Geschosse im Dauerlauf: ${[...kinds].join(', ')}`);
  check(t.g.sub === 'over', 'Spiel endet (K.O. oder Zeit)');
  t.game.dispose();
}

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests ok');
process.exit(failed ? 1 : 0);
