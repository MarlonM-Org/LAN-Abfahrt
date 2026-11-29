/**
 * Tests ohne Browser für die Smash-Arena mit dem Finsterfürsten (`server/smash.ts`, `shared/smash.ts`):
 * Figurenwahl nur in Aufwärmrunde/Countdown und über mehrere Spiele (Raum-Map), langsamer + weniger Luftsprünge,
 * schwerer (weniger Rückstoß), Finsterfaust mit Rüstung (bricht bei sehr starkem Rückstoß), Schattengriff durchs Schild,
 * Schattensprung einmal pro Sprung ohne Abklingzeit, Sturztritt aus der Luft, normale Figuren unverändert,
 * Stick hoch = springen (Flanke, kein Mehrfachsprung, Hoch + SCHLAG/SPEZIAL ohne Sprung), Schläge aufladen
 * (Tippen normal, voll ≈ ×1,5, Auto-Auslösen, Treffer bricht ab, fehlendes Loslassen hängt nicht),
 * Items (Blaster-Schüsse/Munition/Wegwerfen, Rakete mit Flächenschaden, Granate mit Zündzeit, Medikit),
 * Dauerlauf mit Zufallseingaben (8 Spieler, halb Fürsten): keine kaputten Zahlen, Spiel endet.
 * Aufruf: `npm run test:smash`
 */
import { SmashGame } from '../server/smash';
import type { MiniCtx, MiniResult } from '../server/minigame';
import {
  ATTACKS,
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
  TAP_JUMP,
  WEAPON,
  mainPlatform,
  SMASH_STAGES,
} from '../shared/smash';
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
  /** Antippen: Drücken (bei SCHLAG gleich wieder loslassen – kein Aufladen) */
  const btn = (id: string, b: string, x = 0, y = 0) => {
    game.input(id, 'btn', { b, down: true, x, y });
    if (b === 'a') game.input(id, 'btn', { b: 'a', down: false });
  };
  /** Nur drücken (SCHLAG bleibt gehalten) bzw. loslassen */
  const press = (id: string, b: string, x = 0, y = 0) => game.input(id, 'btn', { b, down: true, x, y });
  const release = (id: string) => game.input(id, 'btn', { b: 'a', down: false });
  const stick = (id: string, x: number, y: number) => game.input(id, 'stick', { x, y });
  /** Gegenstand direkt auf die Bühne legen (liegt am Boden bei x) */
  const drop = (type: ItemKind, x: number, extra: Record<string, unknown> = {}) => {
    const it = { id: 9000 + g.items.length, type, x, y: main.y, vy: 0, ground: g.stage.platforms.indexOf(main), born: now, ...extra };
    g.items.push(it);
    return it;
  };
  return { game, g, start, step, F, snap, btn, press, release, stick, drop, results, main };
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
    if (lucky && !lucky.hold && Math.random() < 0.03) {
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
