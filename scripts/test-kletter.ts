/**
 * Tests ohne Browser für Gipfelsturm (`server/kletter.ts`, Physik/Karten in `shared/kletter.ts` + `shared/kletterMaps.ts`,
 * Sprung-Planer `shared/kletterPlan.ts`, Bot `server/kletterbot.ts`):
 * - jede Karte gültig: alles im Turm, Startboden frei und breit, keine Überlappungen (auch fahrende Plattformen),
 *   Leitern unten/oben auf Plattformen, Fähnchen dicht genug (im Bild liegt immer eins), Ziel ganz oben
 * - jede Karte schaffbar: jeder Weg-Schritt hat einen Sprung-Plan, keine Sackgassen, ein Test-Läufer mit dem Bot-Plan
 *   kommt auf der echten Physik (echtes Spiel, virtuelle Uhr) oben an
 * - Physik: Sprunghöhen, Hechtsprung nur einmal pro Luftphase und weiter als ein normaler Sprung, Druck kurz vor der
 *   Landung = Sprung, Leitern, Trampolin, Förderband, Eis, fahrende Plattform, Böe
 * - Spiel: Countdown, Kopf-Hopser, Schubsen, Hechtsprung-Rempler, Pendel-Treffer, Bröckeln, Fähnchen, Wiedereinstieg im
 *   Bild (Gummiband), Ziel + Endspurt, Platzierung, Zeitlimit, alle oben, Kurzform (kürzer), Aufwärmrunde ohne Ende,
 *   Offline/Entfernt, Eingaben ohne Nachschub, Eingaben zeitgenau (unabhängig vom Takt)
 * - Kartenwahl ohne Wiederholung, `KLETTER_MAP` erzwingt; Dauerlauf mit 2/8/12 Bots endet
 * Aufruf: `npm run test:kletter`
 */
import { KletterGame, nextKletterMap, resetKletterMaps } from '../server/kletter';
import { type KletterBotHost, kletterBot } from '../server/kletterbot';
import type { MiniCtx, MiniResult } from '../server/minigame';
import { OFFLINE_OUT_MS } from '../server/minigame';
import {
  KL,
  KL_EV,
  KL_MAPS,
  KL_MAP_IDS,
  KL_POSE,
  type KlMap,
  type KlMapId,
  type KletterState,
  klBody,
  klCheckpoints,
  klMeters,
  klPendulumAt,
  klPlatOffset,
  klPlatY,
  klRank,
  klRespawnWindow,
  klStep,
  klTime,
  klWindPhase,
} from '../shared/kletter';
import { klNextPlan, klPlan } from '../shared/kletterPlan';
import { ARCADE_GROUPS, BOARD_KINDS, KURZFORM, LENGTH_MIN, MINI_HOWTO, MINI_INFO, MINI_LENGTH, WARMUP_KINDS, boardMinutes } from '../shared/games';
import { KL_THICK } from '../client/art/kletter';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};
const S = KL.STEP_MS;

function newGame(ids: string[], map: KlMapId = 'kran', extra: Partial<MiniCtx> = {}) {
  const results: MiniResult[] = [];
  const logs: string[] = [];
  const ctx: MiniCtx = { onChange() {}, finish: (r) => results.push(r), isConnected: () => true, nameOf: (id) => id, mode: 'arcade', log: (type) => logs.push(type), ...extra };
  const game = new KletterGame(ids, ctx, map);
  const t = game.testApi();
  return { game, t, results, logs, ctx };
}

/** Figur auf eine Plattform stellen (Mitte bzw. x) */
function place(t: ReturnType<typeof newGame>['t'], map: KlMap, id: string, pi: number, x?: number) {
  const r = t.runner(id);
  const p = map.plats[pi];
  Object.assign(r.b, klBody(x ?? (p.x0 + p.x1) / 2, klPlatY(p, t.gt), pi), { jumps: r.b.jumps, dives: r.b.dives, bounces: r.b.bounces, hits: r.b.hits });
  r.frozenUntil = 0;
}

// ================================================================== Registrierung

console.log('Registrierung:');
{
  const info = MINI_INFO.kletter;
  check(info.title === 'Gipfelsturm' && info.orientation === 'landscape' && info.inspiredBy === 'Fall Guys' && !!info.icon, 'MINI_INFO: Gipfelsturm, quer, „à la Fall Guys“, Icon');
  check(!!MINI_HOWTO.kletter && MINI_HOWTO.kletter.controls.length === 3, 'Regelkarte mit 3 Steuer-Zeilen');
  check(WARMUP_KINDS.includes('kletter'), 'Aufwärmrunde statt Regelkarte');
  check(ARCADE_GROUPS.find((g) => g.title === 'Action')!.kinds.includes('kletter'), 'Arcade-Gruppe „Action“');
  check(BOARD_KINDS.includes('kletter') && !!KURZFORM.kletter, 'aufs Spielbrett mit Kurzform');
  check(boardMinutes('kletter', true) < boardMinutes('kletter', false) && boardMinutes('kletter', false) === LENGTH_MIN[MINI_LENGTH.kletter], `Kurzform kürzer (${boardMinutes('kletter', true)} statt ${boardMinutes('kletter', false)} min)`);
}

// ================================================================== Karten gültig

console.log('\nKarten gültig:');
check(KL_MAP_IDS.length >= 4, `mindestens 4 Karten (${KL_MAP_IDS.join(', ')})`);
for (const map of Object.values(KL_MAPS)) {
  const problems: string[] = [];
  const P = map.plats;
  const floor = P[0];
  if (floor.x0 !== 0 || floor.x1 !== KL.LEVEL_W || !floor.cp || floor.y !== map.H - 10) problems.push('Startboden nicht ganz unten/ganz breit/Fähnchen');
  const goals = P.filter((p) => p.goal);
  if (goals.length !== 1) problems.push('nicht genau ein Ziel');
  const goal = goals[0];
  if (P.some((p) => p !== goal && p.y <= goal.y)) problems.push('Ziel ist nicht ganz oben');
  for (const [i, p] of P.entries()) {
    const dx = Math.abs(p.move?.dx ?? 0);
    const dy = Math.abs(p.move?.dy ?? 0);
    if (p.x0 - dx < 0 || p.x1 + dx > KL.LEVEL_W || p.y - dy < 40 || p.y + dy > map.H) problems.push(`#${i} ${p.look} ragt aus dem Turm`);
    if (p.x1 - p.x0 < (p.spring ? 26 : 44)) problems.push(`#${i} ${p.look} zu schmal`);
    if (!(p.look in KL_THICK)) problems.push(`#${i}: Optik „${p.look}“ fehlt in client/art/kletter.ts`);
  }
  // Keine Überlappungen: Plattform (Oberkante bis Dicke) inkl. Fahrweg; übereinander mindestens Kopfhöhe Platz
  const box = (p: (typeof P)[number]) => {
    const dx = Math.abs(p.move?.dx ?? 0);
    const dy = Math.abs(p.move?.dy ?? 0);
    return { x0: p.x0 - dx, x1: p.x1 + dx, y0: p.y - dy, y1: p.y + dy + (KL_THICK[p.look] ?? 8) };
  };
  for (let i = 0; i < P.length; i++) {
    for (let j = i + 1; j < P.length; j++) {
      const a = box(P[i]);
      const b = box(P[j]);
      if (a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0) problems.push(`#${i} ${P[i].look} überlappt #${j} ${P[j].look}`);
    }
  }
  // Leitern: unten und oben auf einer Plattform
  for (const L of map.ladders) {
    const on = (y: number) => P.some((p) => !p.move && Math.abs(p.y - y) < 1 && L.x >= p.x0 && L.x <= p.x1);
    if (!on(L.top) || !on(L.bottom)) problems.push(`Leiter x ${L.x} hängt in der Luft`);
  }
  // Fähnchen: dicht genug – in jedem Kamera-Ausschnitt liegt eins zum Wiedereinsteigen
  const cps = klCheckpoints(map);
  const ys = cps.map((i) => P[i].y);
  for (let cam = 0; cam <= map.H - KL.VIEW_H; cam += 2) {
    const [lo, hi] = klRespawnWindow(cam);
    if (!ys.some((y) => y >= lo && y <= hi)) {
      problems.push(`kein Fähnchen im Bild bei Kamera ${cam}`);
      break;
    }
  }
  for (const i of cps) if (P[i].move || P[i].crumble || P[i].spring || P[i].belt || P[i].x1 - P[i].x0 < 86) problems.push(`Fähnchen #${i} nicht sicher/breit genug`);
  // Startbereich frei: nichts über dem Boden in Kopfhöhe, keine Gefahr in Reichweite
  for (const [i, p] of P.entries()) if (i > 0 && p.y > floor.y - KL.FIG_H - 6) problems.push(`#${i} im Startbereich (Kopfhöhe)`);
  const hazardLow = Math.max(...map.pendulums.map((p) => p.y + p.len + p.r), ...map.sweepers.map((s) => s.y + s.len));
  if (hazardLow > floor.y - 60) problems.push('Gefahr reicht in den Startbereich');
  for (const ro of map.rollers) if (ro.until <= ro.y || ro.until >= floor.y - 30) problems.push('Kugel-Quelle: until unpassend');
  // Weg: vom Boden zum Ziel, alle Fähnchen liegen auf dem Weg
  if (map.path[0] !== 0 || map.path[map.path.length - 1] !== P.indexOf(goal)) problems.push('Weg beginnt nicht am Boden/endet nicht am Ziel');
  if (new Set(map.path).size !== map.path.length) problems.push('Weg mit Doppelten');
  for (const i of cps) if (!map.path.includes(i)) problems.push(`Fähnchen #${i} nicht auf dem Weg`);
  if (map.path.some((i) => P[i].spring)) problems.push('Trampolin als Weg-Punkt (dort steht man nicht)');
  check(!problems.length, `${map.name}: ${P.length} Plattformen, ${cps.length} Fähnchen, ${map.ladders.length} Leitern, ${map.pendulums.length + map.sweepers.length} Pendel/Balken, ${map.rollers.length} Kugel-Quellen, ${map.winds.length} Böen-Zonen${problems.length ? ` – ${problems.slice(0, 6).join('; ')}` : ''}`);
  // Jede Karte hat ihre Hindernisse
  const kinds = [P.some((p) => p.move) && 'fahrend', P.some((p) => p.spring) && 'Trampolin', P.some((p) => p.belt) && 'Förderband', P.some((p) => p.crumble) && 'bröckelnd', P.some((p) => p.ice) && 'Eis', map.ladders.length && 'Leiter', map.pendulums.length && 'Pendel', map.sweepers.length && 'Drehbalken', map.rollers.length && 'Kugeln', map.winds.length && 'Böen'].filter(Boolean);
  check(kinds.length >= 4, `${map.name}: ${kinds.length} Hindernis-Arten (${kinds.join(', ')})`);
}

// ================================================================== Schaffbar

console.log('\nSchaffbar (Sprung-Planer auf der echten Physik):');
for (const map of Object.values(KL_MAPS)) {
  const missing: string[] = [];
  let dives = 0;
  for (let k = 0; k + 1 < map.path.length; k++) {
    const plan = klPlan(map, map.path[k], map.path[k + 1]);
    if (!plan) missing.push(`#${map.path[k]}→#${map.path[k + 1]}`);
    else if (plan.dive >= 0) dives++;
  }
  check(!missing.length, `${map.name}: jeder der ${map.path.length - 1} Weg-Schritte hat einen Plan (${dives}× mit Hechtsprung)${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`);
  const dead = map.plats.map((p, i) => ({ p, i })).filter(({ p, i }) => !p.spring && !p.goal && !klNextPlan(map, i, -1));
  check(!dead.length, `${map.name}: keine Sackgassen${dead.length ? ` – ${dead.map(({ p, i }) => `#${i} ${p.look}@${p.y}`).join(', ')}` : ''}`);
}

/** Bot-Wirt auf virtueller Uhr: Eingaben mit (optionaler) Reaktionszeit, verpasste Drücke */
function botHosts(game: KletterGame, t: ReturnType<KletterGame['testApi']>, ids: string[], lag: [number, number], miss: number) {
  const queue: { at: number; id: string; action: string; payload: unknown }[] = [];
  const hosts: KletterBotHost[] = ids.map((id) => {
    let last = 0;
    const lagAt = () => (last = Math.max(t.now + lag[0] + Math.random() * (lag[1] - lag[0]), last));
    return {
      id,
      now: () => t.now,
      lag: () => lag,
      send: (action, payload) => void queue.push({ at: lagAt(), id, action, payload }),
      sendTimed(action, payload) {
        if (action === 'jump' && (payload as { down?: boolean })?.down && Math.random() < miss) return null;
        const at = lagAt();
        queue.push({ at, id, action, payload });
        return at;
      },
      sendAt: (action, payload, at) => void queue.push({ at, id, action, payload }),
    };
  });
  const realNow = Date.now;
  return {
    hosts,
    /** Einen Takt: Bots entscheiden, fällige Eingaben zur genauen Zeit zustellen, Spiel rechnet */
    tick() {
      const st = t.snapshot();
      Date.now = () => t.now;
      try {
        for (const h of hosts) kletterBot(h, st);
      } finally {
        Date.now = realNow;
      }
      const next = t.now + KL.TICK_MS;
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= next) {
        const q = queue.shift()!;
        Date.now = () => q.at;
        try {
          game.input(q.id, q.action, q.payload);
        } finally {
          Date.now = realNow;
        }
      }
      t.step(KL.TICK_MS);
    },
  };
}

for (const map of Object.values(KL_MAPS)) {
  // Aufwärmrunde: ohne Uhr – oben angekommen zählt (danach geht es unten wieder los)
  const { game, t } = newGame(['läufer'], map.id, { practice: true });
  const run = botHosts(game, t, ['läufer'], [0, 0], 0);
  let top = 0;
  let maxM = 0;
  const t0 = t.now;
  while (t.now - t0 < 260_000 && !top) {
    run.tick();
    const r = t.runner('läufer');
    maxM = Math.max(maxM, r.best);
    if (r.place) top = t.now - t0;
  }
  check(top > 0, `${map.name}: Test-Läufer (Bot-Plan, echte Physik) kommt oben an${top ? ` – nach ${klTime(top)}` : ` – nur ${maxM} m`}`);
  game.dispose();
}

// ================================================================== Physik

console.log('\nPhysik:');
{
  const flat: KlMap = { ...KL_MAPS.kran, plats: [{ x0: 0, x1: 446, y: 990, look: 'ground', cp: true }, { x0: 380, x1: 440, y: 900, look: 'goal', goal: true }], ladders: [], pendulums: [], sweepers: [], rollers: [], winds: [], H: 1000, path: [] };
  /** Sprung aus dem Stand: Haltedauer, Stick, Hechtsprung nach … ms (−1 = keiner), zweiter Hechtsprung-Druck */
  const jump = (hold: number, dir: number, dive: number, dive2 = -1, m: KlMap = flat) => {
    const b = klBody(50, 990, 0);
    let t = 10_000;
    b.sx = dir;
    b.queued = t;
    b.held = true;
    const t0 = t;
    let maxH = 0;
    let pressed = 0;
    for (let i = 0; i < 400; i++) {
      t += S;
      if (t - t0 >= hold) b.held = false;
      if (dive >= 0 && pressed === 0 && t - t0 >= dive) (b.queued = t), pressed++;
      if (dive2 >= 0 && pressed === 1 && t - t0 >= dive2) (b.queued = t), pressed++;
      klStep(b, m, t);
      maxH = Math.max(maxH, 990 - b.y);
      if (t - t0 > 40 && b.ground >= 0) break;
    }
    return { dx: b.x - 50, h: maxH, dives: b.dives, slide: b.slideUntil > 0 };
  };
  const tap = jump(30, 0, -1);
  const full = jump(400, 0, -1);
  check(tap.h > 22 && tap.h < 32 && full.h > 52 && full.h < 60, `Sprunghöhe: kurzer Tipp ${tap.h.toFixed(0)} px, ganz gehalten ${full.h.toFixed(0)} px`);
  const far = jump(400, 1, -1);
  const dive = jump(400, 1, 300);
  check(dive.dives === 1 && dive.dx > far.dx * 1.6 && dive.slide, `Hechtsprung weiter als normaler Sprung (${dive.dx.toFixed(0)} statt ${far.dx.toFixed(0)} px), danach Bauchlandung`);
  const twice = jump(400, 1, 250, 420);
  check(twice.dives === 1 && Math.abs(twice.dx - jump(400, 1, 250).dx) < 0.5, 'Hechtsprung nur einmal pro Luftphase (zweiter Druck in der Luft bewirkt nichts)');
  // Nach der Landung wieder frei
  {
    const b = klBody(50, 990, 0);
    let t = 10_000;
    b.sx = 1;
    let ev = 0;
    // Sprung, Hechtsprung, nach der Landung (+ Bauchlandung) wieder Sprung und Hechtsprung
    let stage = 0;
    let at = t;
    for (let i = 0; i < 400 && stage < 4; i++) {
      t += S;
      b.held = false;
      if ((stage === 0 || stage === 2) && b.ground >= 0 && t >= b.slideUntil && t - at > 50) (b.queued = t), (at = t), stage++;
      else if ((stage === 1 || stage === 3) && b.ground < 0 && t - at > 250) (b.queued = t), (at = t), stage++;
      ev |= klStep(b, flat, t);
    }
    check(b.dives === 2 && b.jumps === 2 && !!(ev & KL_EV.SLIDE), 'nach der Landung: neuer Sprung, neuer Hechtsprung');
  }
  // Druck kurz vor der Landung = vorgemerkter Sprung, kein Hechtsprung
  {
    const b = klBody(50, 930, -1);
    b.vy = 200;
    let t = 10_000;
    let pressed = false;
    for (let i = 0; i < 80 && b.ground < 0; i++) {
      t += S;
      // 12 px über dem Boden drücken
      if (!pressed && b.y > 990 - 12) (b.queued = t), (pressed = true);
      klStep(b, flat, t);
    }
    let jumped = false;
    for (let i = 0; i < 4; i++) {
      t += S;
      klStep(b, flat, t);
      if (b.vy < 0) jumped = true;
    }
    check(b.dives === 0 && jumped, 'Druck knapp vor der Landung: Sprung bei der Landung statt Hechtsprung');
  }
  // Leiter (Baustellen-Kran: vom Boden auf das Gerüst)
  {
    const map = KL_MAPS.kran;
    const L = map.ladders[0];
    const b = klBody(L.x, L.bottom, 0);
    let t = 10_000;
    b.sy = -1;
    let climbed = false;
    for (let i = 0; i < 600 && !(b.ground >= 0 && b.y === L.top); i++) {
      t += S;
      klStep(b, map, t);
      if (b.ladder >= 0) climbed = true;
    }
    const top = map.plats[b.ground];
    check(climbed && !!top && top.y === L.top, `Leiter: Stick hoch klettert ${L.bottom - L.top} px bis aufs Gerüst (${((t - 10_000) / 1000).toFixed(1)} s)`);
    b.sy = 1;
    for (let i = 0; i < 60; i++) {
      t += S;
      klStep(b, map, t);
    }
    check(b.ladder >= 0 && b.y > L.top, 'Leiter: oben Stick runter = wieder an der Leiter');
  }
  // Trampolin (Baustellen-Kran: Matratzen)
  {
    const map = KL_MAPS.kran;
    const si = map.plats.findIndex((p) => p.spring);
    const sp = map.plats[si];
    const b = klBody((sp.x0 + sp.x1) / 2, sp.y - 30, -1);
    let t = 10_000;
    let minY = Infinity;
    let ev = 0;
    for (let i = 0; i < 120; i++) {
      t += S;
      ev |= klStep(b, map, t);
      if (ev & KL_EV.SPRING) minY = Math.min(minY, b.y);
    }
    check(!!(ev & KL_EV.SPRING) && sp.y - minY > 110 && b.bounces === 1, `Trampolin schleudert ${(sp.y - minY).toFixed(0)} px hoch`);
  }
  // Förderband
  {
    const map = KL_MAPS.kran;
    const bi = map.plats.findIndex((p) => p.belt);
    const bp = map.plats[bi];
    const b = klBody((bp.x0 + bp.x1) / 2, bp.y, bi);
    let t = 10_000;
    const x0 = b.x;
    for (let i = 0; i < 60; i++) {
      t += S;
      klStep(b, map, t);
    }
    const want = (bp.belt! * 60 * S) / 1000;
    check(Math.abs(b.x - x0 - want) < 1, `Förderband trägt mit (${(b.x - x0).toFixed(1)} px in 0,5 s, Band ${bp.belt} px/s)`);
  }
  // Eis: lange Bremswege
  {
    const slideOn = (ice: boolean) => {
      const m: KlMap = { ...flat, plats: [{ ...flat.plats[0], ice: ice || undefined }, flat.plats[1]] };
      const b = klBody(50, 990, 0);
      b.vx = KL.RUN;
      let t = 10_000;
      for (let i = 0; i < 200; i++) {
        t += S;
        klStep(b, m, t);
      }
      return b.x - 50;
    };
    check(slideOn(true) > slideOn(false) * 3, `Eis: Bremsweg ${slideOn(true).toFixed(0)} px statt ${slideOn(false).toFixed(0)} px`);
  }
  // Fahrende Plattform: man fährt mit
  {
    const map = KL_MAPS.kran;
    const mi = map.plats.findIndex((p) => p.move && p.move.dx);
    const mp = map.plats[mi];
    let t = 10_000;
    const b = klBody((mp.x0 + mp.x1) / 2 + klPlatOffset(mp, t).dx, klPlatY(mp, t), mi);
    const rel0 = b.x - klPlatOffset(mp, t).dx;
    for (let i = 0; i < 120; i++) {
      t += S;
      klStep(b, map, t);
    }
    check(b.ground === mi && Math.abs(b.x - klPlatOffset(mp, t).dx - rel0) < 0.5, 'fahrende Plattform nimmt mit');
  }
  // Böe schiebt
  {
    const map = KL_MAPS.eis;
    const w = map.winds[0];
    let t = 10_000;
    while (klWindPhase(w, t) !== 'on') t += 50;
    const pi = map.plats.findIndex((p) => !p.ice && p.y > w.y0 && p.y < w.y1);
    const p = map.plats[pi];
    const b = klBody((p.x0 + p.x1) / 2, p.y, pi);
    const x0 = b.x;
    for (let i = 0; i < 30; i++) {
      t += S;
      klStep(b, map, t, { wind: true });
    }
    check(Math.sign(b.x - x0) === w.dir && Math.abs(b.x - x0) > 8, `Böe schiebt (${(b.x - x0).toFixed(1)} px in 0,25 s)`);
  }
}

// ================================================================== Spiel

console.log('\nSpiel:');
{
  // Countdown: niemand bewegt sich
  const { game, t } = newGame(['a', 'b']);
  const x0 = t.runner('a').b.x;
  t.input('a', 'stick', { x: 1, y: 0 });
  t.step(2000);
  check(t.sub === 'countdown' && t.runner('a').b.x === x0, 'Countdown: Figuren stehen still');
  t.begin();
  t.input('a', 'stick', { x: 1, y: 0 });
  t.step(300);
  check(t.sub === 'play' && t.runner('a').b.x > x0 + 15, 'danach läuft es');
  // Eingaben ohne Nachschub: nach 700 ms losgelassen
  t.step(900);
  const x1 = t.runner('a').b.x;
  t.step(500);
  check(Math.abs(t.runner('a').b.x - x1) < 1, 'Stick ohne Nachschub: nach 0,7 s losgelassen');
  game.dispose();
}
{
  // Eingaben zeitgenau: Druck + Loslassen zwischen zwei Takten → gleiche Sprunghöhe, egal wo im Takt
  const heights: number[] = [];
  for (const off of [3, 11, 19, 27]) {
    const { game, t } = newGame(['a']);
    t.begin();
    const map = game.map;
    place(t, map, 'a', 0, 200);
    t.step(100);
    const y0 = t.runner('a').b.y;
    const realNow = Date.now;
    const at = t.now + off;
    Date.now = () => at;
    game.input('a', 'jump', { down: true });
    Date.now = () => at + 90;
    game.input('a', 'jump', { down: false });
    Date.now = realNow;
    let minY = y0;
    for (let i = 0; i < 30; i++) {
      t.step(KL.TICK_MS);
      minY = Math.min(minY, t.runner('a').b.y);
    }
    heights.push(y0 - minY);
    game.dispose();
  }
  check(Math.max(...heights) - Math.min(...heights) < 2.5, `Eingaben zeitgenau (Sprunghöhe ${heights.map((h) => h.toFixed(1)).join(' / ')} px bei verschiedenem Takt-Versatz)`);
}
{
  // Kopf-Hopser
  const { game, t } = newGame(['a', 'b']);
  t.begin();
  place(t, game.map, 'b', 0, 200);
  const A = t.runner('a').b;
  Object.assign(A, klBody(200, game.map.plats[0].y - KL.FIG_H - 20, -1));
  let bounced = false;
  for (let i = 0; i < 20 && !bounced; i++) {
    t.step(KL.TICK_MS);
    if (A.bounces > 0) bounced = true;
  }
  check(bounced && A.vy < 0 && A.y < game.map.plats[0].y - KL.FIG_H, 'Kopf-Hopser: wer auf einen Kopf fällt, federt ab');
  game.dispose();
}
{
  // Schubsen + Hechtsprung-Rempler
  const { game, t } = newGame(['a', 'b']);
  t.begin();
  place(t, game.map, 'a', 0, 200);
  place(t, game.map, 'b', 0, 202);
  t.step(400);
  check(Math.abs(t.runner('a').b.x - t.runner('b').b.x) >= KL.PUSH_DX - 0.5, `Schubsen: Figuren schieben sich auseinander (${Math.abs(t.runner('a').b.x - t.runner('b').b.x).toFixed(1)} px)`);
  place(t, game.map, 'b', 0, 260);
  const A = t.runner('a').b;
  Object.assign(A, klBody(240, game.map.plats[0].y - 2, -1), { diving: true, vx: KL.DIVE_VX, vy: 0, face: 1 });
  t.step(200);
  check(t.runner('b').b.hits === 1 && t.runner('b').b.x > 262, 'Hechtsprung-Rempler: wer getroffen wird, fliegt ein Stück');
  game.dispose();
}
{
  // Pendel trifft
  const { game, t } = newGame(['a'], 'kran');
  t.begin();
  const map = game.map;
  const pd = map.pendulums[0];
  // Wo ist das Gewicht gleich? Figur genau dorthin (frei schwebend, eingefroren wäre unverwundbar)
  const at = klPendulumAt(pd, t.gt + 50);
  const r = t.runner('a');
  Object.assign(r.b, klBody(at.x, at.y + KL.FIG_H / 2, -1));
  t.step(KL.TICK_MS * 2);
  check(r.b.hits === 1 && t.snapshot().figs.a[3] === KL_POSE.Hit, 'Pendel (Kranlast) stößt weg, kurz benommen');
  game.dispose();
}
{
  // Bröckeln: drauf → wackelt → weg → wieder da
  const { game, t } = newGame(['a'], 'kran');
  t.begin();
  const map = game.map;
  const ci = map.plats.findIndex((p) => p.crumble);
  place(t, map, 'a', ci);
  t.step(KL.TICK_MS * 2);
  const s1 = t.snapshot().crumbles.find((c) => c[0] === ci);
  t.step(KL.CRUMBLE_SHAKE_MS);
  const s2 = t.snapshot().crumbles.find((c) => c[0] === ci);
  const fell = t.runner('a').b.y > map.plats[ci].y + 5 || t.runner('a').b.ground !== ci;
  t.step(KL.CRUMBLE_GONE_MS + 200);
  const s3 = t.snapshot().crumbles.find((c) => c[0] === ci);
  check(s1?.[1] === 1 && s2?.[1] === 2 && fell && !s3, 'Bröckel-Plattform: wackelt, bricht weg (man fällt), kommt wieder');
  game.dispose();
}
{
  // Fähnchen + Wiedereinstieg im Bild (Gummiband)
  const { game, t, logs } = newGame(['a', 'b'], 'kran');
  t.begin();
  const map = game.map;
  const cps = klCheckpoints(map);
  place(t, map, 'a', cps[3]);
  t.step(KL.TICK_MS * 2);
  check(t.runner('a').cp === 3, 'Fähnchen: oben angekommen zählt');
  // a bleibt oben, b unten am Boden → Kamera folgt a, b fällt aus dem Bild und steigt im Bild wieder ein
  place(t, map, 'b', 0, 100);
  for (let i = 0; i < 200 && t.runner('b').falls === 0; i++) t.step(KL.TICK_MS);
  const rb = t.runner('b');
  const [lo, hi] = klRespawnWindow(t.cam);
  check(rb.falls === 1 && rb.b.y >= lo - 30 && rb.b.y <= hi + 30 && rb.cp >= 1, `Wiedereinstieg am Fähnchen im Bild (Fähnchen ${rb.cp}, y ${rb.b.y.toFixed(0)} im Ausschnitt ${t.cam.toFixed(0)}…)`);
  check(t.snapshot().figs.b[3] === KL_POSE.Respawn, 'Wiedereinstieg: kurz eingefroren (blinkt)');
  check(rb.best === 0 && !logs.includes('kletterfall'), 'vom Gummiband geholt: zählt nicht als Höhe, nicht als Absturz');
  game.dispose();
}
{
  // Ziel, Endspurt, Platzierung
  const ids = ['a', 'b', 'c', 'd'];
  const { game, t, results } = newGame(ids, 'kran');
  t.begin();
  const map = game.map;
  const goal = map.plats.findIndex((p) => p.goal);
  const cps = klCheckpoints(map);
  place(t, map, 'b', goal);
  t.step(500);
  place(t, map, 'd', goal);
  t.step(KL.TICK_MS * 2);
  place(t, map, 'a', cps[cps.length - 1]);
  place(t, map, 'c', cps[1]);
  t.step(KL.TICK_MS * 2);
  const st = t.snapshot();
  check(st.done.map(([id]) => id).join() === 'b,d' && st.final && t.endGt <= t.gt + KL.FINAL_MS, 'Ziel: Reihenfolge, Endspurt (höchstens noch 30 s)');
  t.step(KL.FINAL_MS + KL.OVER_MS + 500);
  const r = results[0];
  check(!!r && r.groups.map((g) => g.join('+')).join(' | ') === 'b | d | a | c', `Platzierung: erst Ziel-Reihenfolge, dann Höhe (${r?.groups.map((g) => g.join('+')).join(' | ')})`);
  check(!!r && r.details.b.startsWith('🏁') && r.details.a.startsWith('⬆') && r.details.a.length <= 16 && r.subtitle.startsWith('🏆 b'), `Ergebnis: ${r ? `${r.details.b} · ${r.details.a} · „${r.subtitle}“` : '–'}`);
  game.dispose();
}
{
  // Alle oben → Ende ohne Warten
  const { game, t, results } = newGame(['a', 'b'], 'eis');
  t.begin();
  const goal = game.map.plats.findIndex((p) => p.goal);
  place(t, game.map, 'a', goal);
  place(t, game.map, 'b', goal, game.map.plats[goal].x0 + 30);
  t.step(KL.TICK_MS * 3);
  check(t.sub === 'over', 'alle oben: Spiel endet sofort');
  t.step(KL.OVER_MS + 200);
  check(results.length === 1, 'Ergebnis kommt nach dem Jubel');
  game.dispose();
}
{
  // Zeitlimit ohne Ziel
  const { game, t, results } = newGame(['a', 'b'], 'tempel');
  t.begin();
  place(t, game.map, 'a', klCheckpoints(game.map)[2]);
  t.step(KL.PLAY_MS - 1000);
  check(t.sub === 'play', 'vor Ablauf der Zeit läuft es');
  t.step(1500 + KL.OVER_MS);
  check(t.sub === 'over' && results[0]?.groups[0][0] === 'a' && results[0].details.a === `⬆ ${klMeters(game.map, game.map.plats[klCheckpoints(game.map)[2]].y)} m`, `Zeitlimit ${KL.PLAY_MS / 1000} s: Ende, Höchster gewinnt (${results[0]?.details.a})`);
  game.dispose();
}
{
  // Kurzform: halbe Strecke, kürzer
  const { game, t } = newGame(['a', 'b'], 'wolken', { kurz: true });
  const cps = klCheckpoints(game.map);
  const start = game.map.plats[cps[Math.floor(cps.length / 2)]];
  check(Math.abs(t.runner('a').b.y - start.y) < 0.1 && t.runner('a').cp === Math.floor(cps.length / 2), `Kurzform: Start am mittleren Fähnchen (${klMeters(game.map, start.y)} m)`);
  t.begin();
  check(t.endGt - t.gt <= KL.KURZ_MS && KL.KURZ_MS < KL.PLAY_MS && t.snapshot().kurz, `Kurzform: ${KL.KURZ_MS / 1000} s statt ${KL.PLAY_MS / 1000} s`);
  game.dispose();
}
{
  // Aufwärmrunde: kein Ende, oben → wieder unten
  const { game, t, results } = newGame(['a', 'b'], 'kran', { practice: true });
  check(t.sub === 'play' && t.snapshot().endsIn === 0, 'Aufwärmrunde: sofort los, ohne Uhr');
  t.step(KL.PLAY_MS + 60_000);
  check(t.sub === 'play' && !results.length, 'Aufwärmrunde: kein Ende, auch nach Ablauf der Spielzeit');
  const goal = game.map.plats.findIndex((p) => p.goal);
  place(t, game.map, 'a', goal);
  t.step(KL.TICK_MS * 2);
  const cheering = t.snapshot().figs.a[3] === KL_POSE.Cheer;
  t.step(KL.PRACTICE_GOAL_MS + 200);
  check(cheering && t.runner('a').b.ground === 0 && !t.done.length, 'Aufwärmrunde: oben jubeln, dann wieder unten los (zählt nicht)');
  game.dispose();
}
{
  // Offline/Entfernt
  const off = new Set<string>();
  const gone = new Set<string>();
  let offMs = 0;
  const { game, t, results } = newGame(['a', 'b', 'c'], 'kran', { isConnected: (id) => !off.has(id), offlineMs: (id) => (off.has(id) ? offMs : 0), isGone: (id) => gone.has(id) });
  t.begin();
  off.add('c');
  t.input('c', 'stick', { x: 1, y: 0 });
  const xc = t.runner('c').b.x;
  t.step(1000);
  check(t.runner('c').b.x === xc && (t.snapshot().figs.c[10] & 1) === 1, 'offline: Figur eingefroren, halbdurchsichtig');
  gone.add('b');
  t.step(100);
  check((t.snapshot().figs.b[10] & 2) === 2, 'vom VIP entfernt: Figur weg');
  offMs = OFFLINE_OUT_MS + 1;
  const goal = game.map.plats.findIndex((p) => p.goal);
  place(t, game.map, 'a', goal);
  t.step(KL.TICK_MS * 3);
  check(t.sub === 'over', 'wer oben ist, gewinnt – zu lange Offline und Entfernte blockieren nicht');
  t.step(KL.OVER_MS + 200);
  check(results[0]?.groups.flat().length === 3, 'alle in der Wertung');
  game.dispose();
}
{
  // Kugeln (Eis-Gipfel): rollen los, zerbrechen unten an ihrer Grenze
  const { game, t } = newGame(['a'], 'eis');
  t.begin();
  let maxN = 0;
  let maxY = 0;
  for (let i = 0; i < 40_000 / KL.TICK_MS; i++) {
    t.step(KL.TICK_MS);
    maxN = Math.max(maxN, t.rollers.length);
    for (const r of t.rollers) maxY = Math.max(maxY, r.y);
  }
  const until = Math.max(...game.map.rollers.map((r) => r.until));
  check(maxN >= 1 && maxN <= 10 && maxY <= until + 10, `Kugeln rollen (höchstens ${maxN} gleichzeitig, nie tiefer als ${until})`);
  game.dispose();
}

// ================================================================== Kartenwahl

console.log('\nKartenwahl:');
{
  const saved = process.env.KLETTER_MAP;
  delete process.env.KLETTER_MAP;
  resetKletterMaps();
  const seq = Array.from({ length: KL_MAP_IDS.length * 6 }, () => nextKletterMap());
  let bagsOk = true;
  for (let i = 0; i < seq.length; i += KL_MAP_IDS.length) if (new Set(seq.slice(i, i + KL_MAP_IDS.length)).size !== KL_MAP_IDS.length) bagsOk = false;
  const repeats = seq.some((m, i) => i > 0 && m === seq[i - 1]);
  check(bagsOk && !repeats, `erst alle Karten, nie zweimal hintereinander (${seq.slice(0, 8).join(', ')} …)`);
  process.env.KLETTER_MAP = 'tempel';
  check(nextKletterMap() === 'tempel' && nextKletterMap() === 'tempel', 'KLETTER_MAP=tempel erzwingt die Karte');
  if (saved === undefined) delete process.env.KLETTER_MAP;
  else process.env.KLETTER_MAP = saved;
}

// ================================================================== Dauerlauf mit Bots

console.log('\nDauerlauf mit Bots (normale Reaktionszeit, verpasste Drücke):');
for (const [n, mapId] of [[2, 'kran'], [8, 'eis'], [12, 'tempel'], [8, 'wolken']] as [number, KlMapId][]) {
  const ids = Array.from({ length: n }, (_, i) => `bot${i}`);
  const { game, t, results } = newGame(ids, mapId);
  const run = botHosts(game, t, ids, [140, 290], 0.06);
  const t0 = t.now;
  let maxState = 0;
  const limit = KL.COUNTDOWN_MS + KL.PLAY_MS + KL.OVER_MS + 2000;
  while (!t.finished && t.now - t0 < limit + 5000) {
    run.tick();
    if ((t.now / KL.TICK_MS) % 30 < 1) maxState = Math.max(maxState, Buffer.byteLength(JSON.stringify(t.snapshot())));
  }
  const r = results[0];
  const st: KletterState = t.snapshot();
  const best = ids.map((id) => t.runner(id).best);
  check(
    !!r && r.groups.flat().length === n && t.now - t0 <= limit + 100,
    `${n} Bots auf ${KL_MAPS[mapId].name}: Spiel endet nach ${klTime(t.now - t0)} – ${st.done.length}/${n} oben, Höhen ${Math.min(...best)}–${Math.max(...best)} m, Stand ≤ ${maxState} B`,
  );
  game.dispose();
}

console.log(failed ? `\n${failed} Test(s) FEHLGESCHLAGEN` : '\nAlle Tests bestanden.');
process.exit(failed ? 1 : 0);
