/**
 * Tests ohne Browser für die Smash-Arena mit dem Finsterfürsten (`server/smash.ts`, `shared/smash.ts`):
 * Figurenwahl nur in Aufwärmrunde/Countdown und über mehrere Spiele (Raum-Map), langsamer + weniger Luftsprünge,
 * schwerer (weniger Rückstoß), Finsterfaust mit Rüstung (bricht bei sehr starkem Rückstoß), Schattengriff durchs Schild,
 * Schattensprung einmal pro Sprung ohne Abklingzeit, Sturztritt aus der Luft, normale Figuren unverändert,
 * Dauerlauf mit Zufallseingaben (8 Spieler, halb Fürsten): keine kaputten Zahlen, Spiel endet.
 * Aufruf: `npm run test:smash`
 */
import { SmashGame } from '../server/smash';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { FUERST_HITS, FUERST_HOLD, SMASH, SMASH_BODY, type SmashCharId, mainPlatform, SMASH_STAGES } from '../shared/smash';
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
  const btn = (id: string, b: string, x = 0, y = 0) => game.input(id, 'btn', { b, down: true, x, y });
  return { game, g, start, step, F, snap, btn, results, main };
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

console.log('Dauerlauf (8 Spieler, halb Fürsten, Zufallseingaben):');
{
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const t = newGame(ids, new Map(ids.filter((_, i) => i % 2 === 0).map((id) => [id, 'fuerst' as SmashCharId])));
  t.start();
  let bad = 0;
  for (let k = 0; k < Math.ceil(SMASH.TIME_MS / SMASH.TICK_MS) + 5 && !t.results.length && t.g.sub !== 'over'; k++) {
    for (const id of ids) {
      if (Math.random() < 0.2) t.game.input(id, 'stick', { x: Math.random() * 2 - 1, y: Math.random() * 2 - 1 });
      if (Math.random() < 0.08) t.btn(id, ['a', 'b', 'jump'][Math.floor(Math.random() * 3)], Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (Math.random() < 0.02) t.game.input(id, 'btn', { b: 'shield', down: Math.random() < 0.5 });
    }
    t.step(1);
    for (const f of t.g.fighters.values()) if (![f.x, f.y, f.vx, f.vy, f.pct].every(Number.isFinite)) bad++;
  }
  check(bad === 0, 'keine kaputten Zahlen');
  check(t.g.sub === 'over', 'Spiel endet (K.O. oder Zeit)');
  t.game.dispose();
}

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests ok');
process.exit(failed ? 1 : 0);
