/**
 * Gipfelsturm: Bot-Verhalten (auch der Test-Läufer in `npm run test:kletter`). Der Bot kennt die Karte und rechnet
 * mit dem Sprung-Planer (`shared/kletterPlan.ts`, gleiche Physik wie der Server), wie er von seiner Plattform zum
 * nächsten Weg-Punkt kommt: hinlaufen, kurz ruhig stehen, dann SPRUNG (Haltedauer), Stick-Richtung und ggf.
 * Hechtsprung – Loslassen und Hechtsprung gehen in festem Abstand zum Druck raus, der Druck selbst mit menschlicher
 * Reaktionszeit (er kann auch mal ganz ausbleiben). Vor Pendeln, Drehbalken, Böen und Bröckel-Plattformen wartet er,
 * über heranrollende Kugeln hüpft er. Wer schubst, kommt ihm in die Quere – dann fällt er eben mal und plant neu.
 * In der Aufwärmrunde steht er still (der Bot-Client ruft das nur in Phase `mini` auf).
 */
import { KL, KL_POSE, type KletterState, type KlMap, klMap, klPlatUnder, klPlatX, klPlatY, klWindAt, klWindPhase } from '../shared/kletter';
import { type KlPlan, klNextPlan, klPlanHits, klPlatLeft, klSimJump } from '../shared/kletterPlan';

export interface KletterBotHost {
  id: string;
  /** Eingabe mit menschlicher Reaktionszeit (in Reihenfolge) */
  send(action: string, payload?: unknown): void;
  /** Wie `send`, liefert die geplante Ankunftszeit (lokale Uhr, ms) – null = Druck verpasst */
  sendTimed(action: string, payload?: unknown): number | null;
  /** Genau zur lokalen Zeit `at` senden (ohne Reaktionszeit) – Loslassen/Hechtsprung in festem Abstand zum Druck */
  sendAt(action: string, payload: unknown, at: number): void;
  /** Reaktionszeit (von–bis, ms) */
  lag(): [number, number];
  /** Lokale Uhr (Tests: virtuell) */
  now(): number;
}

interface Mem {
  plan: KlPlan | null;
  /** Höchster erreichter Weg-Index */
  done: number;
  /** Bis dahin (lokale Uhr) nichts Neues anfangen: Sprung läuft */
  busyUntil: number;
  waitUntil: number;
  stick: [number, number];
  stickAt: number;
  /** Zuletzt gesehene Position + Spielzeit (Tempo schätzen), seit wann ruhig */
  lx: number;
  lgt: number;
  v: number;
  stillSince: number;
  /** Kugeln: letzte Position je id (Richtung schätzen) */
  rollers: Map<number, number>;
  /** Auf derselben Plattform seit (lokale Uhr) – hängt er fest, nimmt er einen anderen Weg */
  onPlat: number;
  onSince: number;
  /** Gewählter Zeitpunkt (fahrende Plattform) und wann der Druck ankommen soll (Spielzeit) */
  pick: KlPlan | null;
  pickOf: KlPlan | null;
  pickAt: number;
  /** Eigene Vorliebe im Absprung-Bereich (−1 … 1) – so drängeln sich zwei Bots nicht auf denselben Punkt */
  slop: number;
  /** Seit wann im Absprung-Bereich (wird es zu lange, springt er auch ohne ganz ruhig zu stehen) */
  readySince: number;
  key: string;
}

const mems = new WeakMap<KletterBotHost, Mem>();
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function mem(bot: KletterBotHost, key: string): Mem {
  let m = mems.get(bot);
  if (!m || m.key !== key) {
    m = { plan: null, done: -1, busyUntil: 0, waitUntil: 0, stick: [0, 0], stickAt: 0, lx: 0, lgt: 0, v: 0, stillSince: 0, rollers: new Map(), onPlat: -1, onSince: 0, pick: null, pickOf: null, pickAt: 0, slop: Math.random() * 2 - 1, readySince: 0, key };
    mems.set(bot, m);
  }
  return m;
}

/** Stick setzen (nur bei Änderung bzw. alle 400 ms – der Server lässt nach 700 ms ohne Nachschub los) */
function stick(bot: KletterBotHost, m: Mem, x: number, y = 0) {
  const now = bot.now();
  const rx = Math.round(x * 100) / 100;
  const ry = Math.round(y * 100) / 100;
  if (rx === m.stick[0] && ry === m.stick[1] && now - m.stickAt < 400) return;
  m.stick = [rx, ry];
  m.stickAt = now;
  bot.send('stick', { x: rx, y: ry });
}

/** Weht eine Böe zwischen Absprung und Ziel, solange der Sprung dauert (plus etwas zum Ankommen)? */
function windy(map: KlMap, plan: KlPlan, gt: number): boolean {
  if (!map.winds.length) return false;
  const a = map.plats[plan.from];
  const b = map.plats[plan.to];
  const y0 = Math.min(a.y, b.y) - KL.FIG_H;
  const y1 = Math.max(a.y, b.y);
  const span = Math.max(plan.land, plan.dive + 80) + 500;
  return map.winds.some((w) => {
    if (w.y1 < y0 || w.y0 > y1) return false;
    for (let t = gt - 100; t <= gt + span; t += 100) if (klWindPhase(w, t) === 'on') return true;
    return false;
  });
}

export function kletterBot(bot: KletterBotHost, st: KletterState) {
  const map = klMap(st.map);
  const m = mem(bot, `${st.map}-${st.practice}`);
  const f = st.figs[bot.id];
  const now = bot.now();
  if (!f || st.sub !== 'play') {
    if (m.stick[0] || m.stick[1]) stick(bot, m, 0);
    return;
  }
  const [x, y, , pose] = f;
  // Spielzeit jetzt (der Stand ist ein paar ms alt)
  const gt = st.gt + Math.max(0, now - st.t);
  const gone = new Set(st.crumbles.filter((c) => c[1] === 2).map((c) => c[0]));
  const shaking = new Set(st.crumbles.filter((c) => c[1] === 1).map((c) => c[0]));
  const [lag0, lag1] = bot.lag();
  const lagMean = (lag0 + lag1) / 2;

  // Tempo schätzen
  if (st.gt - m.lgt >= 60) {
    m.v = m.lgt ? ((x - m.lx) / (st.gt - m.lgt)) * 1000 : 0;
    m.lx = x;
    m.lgt = st.gt;
  }

  if (pose === KL_POSE.Cheer || pose === KL_POSE.Respawn || pose === KL_POSE.Hit) {
    m.plan = null;
    m.busyUntil = 0;
    if (m.stick[0] || m.stick[1]) stick(bot, m, 0);
    return;
  }
  // An der Leiter: weiter hoch (bzw. runter), bis oben
  if (pose === KL_POSE.Climb) {
    const p = m.plan;
    stick(bot, m, 0, p?.kind === 'ladder' && map.plats[p.to].y > y ? 1 : -1);
    return;
  }
  if (now < m.busyUntil) return;
  const standing = pose === KL_POSE.Stand || pose === KL_POSE.Walk || pose === KL_POSE.Slide;
  if (!standing) return;
  const cur = klPlatUnder(map, x, y, st.gt, (i) => gone.has(i));
  if (cur < 0) return;
  const pi = map.path.indexOf(cur);
  if (pi > m.done) m.done = pi;
  if (cur !== m.onPlat) {
    m.onPlat = cur;
    m.onSince = now;
    m.readySince = 0;
  }
  if (!m.plan || m.plan.from !== cur) m.plan = klNextPlan(map, cur, m.done);
  // Festgehangen (z. B. immer wieder weggeschubst): ab und zu einen anderen Weg probieren
  if (m.plan && now - m.onSince > 9000) {
    m.onSince = now;
    const alt = klNextPlan(map, cur, Math.min(map.path.length - 2, Math.max(m.done, map.path.indexOf(m.plan.to))));
    if (alt) m.plan = alt;
  }
  if (!m.plan) {
    stick(bot, m, 0);
    return;
  }
  // Fahrende Plattform: einen Zeitpunkt wählen und dabei bleiben, bis er verpasst ist
  if (!m.pick || m.pickOf !== m.plan || gt > m.pickAt + 150) {
    const pk = pickPhase(map, m.plan, x, gt, lagMean);
    m.pick = pk.plan;
    m.pickOf = m.plan;
    m.pickAt = pk.at;
  }
  const plan = m.pick;

  // Heranrollende Kugel auf derselben Höhe: hochhüpfen
  for (const [id, rx, ry] of st.rollers) {
    const last = m.rollers.get(id);
    m.rollers.set(id, rx);
    if (last === undefined || Math.abs(ry - (y - 6)) > 8) continue;
    const vx = rx - last;
    const d = x - rx;
    if (Math.abs(d) < 60 && Math.abs(d) > 8 && Math.sign(vx) === Math.sign(d)) {
      const at = bot.sendTimed('jump', { down: true });
      if (at !== null) {
        bot.sendAt('jump', { down: false }, at + 200);
        m.busyUntil = at + 500;
      }
      return;
    }
  }
  if (m.rollers.size > 40) m.rollers.clear();

  const A = map.plats[plan.from];
  // Ziel-Plattform bröckelt gerade weg (oder ist weg): warten; die eigene wackelt: schnell weiter
  const hurry = shaking.has(cur);
  if (!hurry && (gone.has(plan.to) || shaking.has(plan.to))) {
    stick(bot, m, 0);
    return;
  }

  // Absprung-Stelle (fahrende Plattform: relativ zur linken Kante)
  const left = plan.phase !== undefined && A.move ? klPlatLeft(A, gt) : 0;
  const xa = plan.xa + left;
  const xb = plan.xb + left;
  // Lieber etwas innen im Absprung-Bereich (Reaktionszeit, Rutschen) – schmale Bereiche: Mitte
  const tol = Math.min(4, Math.max(1, (xb - xa) / 2 - 1));
  // Eile (die eigene Plattform bröckelt): der nächste Punkt im Bereich, ohne Sicherheitsabstand
  const inner = hurry ? 2 : Math.min(8, (xb - xa) / 2 - 2);
  const half = (xb - xa) / 2 - inner;
  const xt = xb - xa > 12 ? (hurry ? clamp(x, xa + inner, xb - inner) : (xa + xb) / 2 + m.slop * half) : (xa + xb) / 2;
  const belt = A.belt ?? 0;
  // Schub unter den Füßen: Förderband + Böe (zum Gegenhalten)
  const drift = belt + klWindAt(map, x, y, gt);

  if (plan.kind === 'ladder') {
    if (Math.abs(x - xt) <= 3) {
      stick(bot, m, 0, -1);
      m.busyUntil = now + lag1 + 200;
      return;
    }
    walkTo(bot, m, xt, x, lagMean);
    return;
  }

  // Sprung: hin, ruhig stehen (auf fahrender Plattform: relativ zu ihr), dann drücken
  const vPlat = A.move ? (klPlatLeft(A, gt + 50) - klPlatLeft(A, gt - 50)) * 10 : 0;
  const rel = m.v - vPlat;
  // Förderband: still stehen heißt dagegen laufen (so rechnet auch der Planer)
  const hold0 = drift ? clamp(-drift / (KL.RUN * 1.3), -1, 1) : 0;
  if (Math.abs(x - xt) > tol + 1 && !(m.readySince && now - m.readySince > 2500 && x >= xa && x <= xb)) {
    m.stillSince = 0;
    return walkTo(bot, m, xt, x, lagMean, drift, !!A.ice);
  }
  if (!m.readySince) m.readySince = now;
  // Lange gewartet (z. B. jemand schubst): dann eben nicht ganz ruhig
  const impatient = now - m.readySince > 2500;
  if (Math.abs(m.stick[0] - hold0) > 0.04 || m.stick[1] !== 0) stick(bot, m, hold0);
  if (Math.abs(rel) > (hurry || impatient ? 40 : 10)) {
    m.stillSince = 0;
    return;
  }
  if (!m.stillSince) m.stillSince = now;
  if (!hurry && !impatient && (now - m.stillSince < Math.min(lag1, 260) || now - m.stickAt < lag1)) return;
  if (now < m.waitUntil) return;
  const arrive = gt + lagMean;
  // Fahrende Plattform: Druck soll zur Phase ankommen
  if (plan.phase !== undefined && plan.period) {
    const d = (((arrive - plan.phase) % plan.period) + plan.period) % plan.period;
    if (d > 25 && d < plan.period - 25) return;
  }
  // Gefahr auf dem Weg (Pendel, Drehbalken) oder Böe: kurz warten
  if (!hurry && (klPlanHits(map, plan, x, arrive) || windy(map, plan, arrive))) return;
  // Von genau hier nachrechnen (Landezeit hängt beim Loslaufen vom Weg bis zur Kante ab); klappt es nicht: zur Mitte
  const sim = klSimJump(map, plan.from, x, arrive, plan.dir, plan.hold, plan.dive);
  let landMs = plan.land;
  if (sim.land !== plan.to) {
    if (Math.abs(x - (xa + xb) / 2) > 2) return walkTo(bot, m, (xa + xb) / 2, x, lagMean, drift, !!A.ice);
  } else landMs = Math.round(sim.ms);
  // Von der Kante laufen (kein Sprung): der Stick ist der „Druck“
  const at = plan.kind === 'walk' ? bot.sendTimed('stick', { x: plan.dir, y: 0 }) : bot.sendTimed('jump', { down: true });
  if (at === null) {
    // Verpasst (Daumen abgerutscht): gleich nochmal
    m.waitUntil = now + 250;
    return;
  }
  // Stick bis zur Landung halten – und nachschieben (der Server lässt nach 700 ms ohne Nachschub los)
  const land = Math.max(landMs, plan.dive + 80);
  if (plan.dir) for (let k = at + 300; k < at + land - 50; k += 300) bot.sendAt('stick', { x: plan.dir, y: 0 }, k);
  m.readySince = 0;
  if (plan.kind === 'walk') {
    bot.sendAt('stick', { x: 0, y: 0 }, at + landMs);
    m.stick = [0, 0];
    m.stickAt = at + landMs;
    m.busyUntil = at + landMs + 120;
    m.stillSince = 0;
    m.plan = null;
    return;
  }
  if (plan.dir || belt) bot.sendAt('stick', { x: plan.dir, y: 0 }, at);
  bot.sendAt('jump', { down: false }, at + plan.hold);
  if (plan.dive >= 0) {
    bot.sendAt('jump', { down: true }, at + plan.dive);
    bot.sendAt('jump', { down: false }, at + plan.dive + 60);
  }
  bot.sendAt('stick', { x: 0, y: 0 }, at + land);
  m.stick = [0, 0];
  m.stickAt = at + land;
  m.busyUntil = at + land + 120;
  m.stillSince = 0;
  m.plan = null;
}

/**
 * Fahrende Plattform: von allen brauchbaren Zeitpunkten den nehmen, der am wenigsten kostet (hinlaufen + warten)
 */
function pickPhase(map: KlMap, plan: KlPlan, x: number, gt: number, lagMean: number): { plan: KlPlan; at: number } {
  if (!plan.period) return { plan, at: Infinity };
  const A = map.plats[plan.from];
  let best = plan;
  let bestCost = Infinity;
  let bestAt = Infinity;
  for (const p of [plan, ...(plan.alts ?? [])]) {
    const left = A.move ? klPlatLeft(A, gt) : 0;
    const c = (p.xa + p.xb) / 2 + left;
    const walk = Math.max(0, Math.abs(x - c) - (p.xb - p.xa) / 2);
    // Hinlaufen + ruhig stehen + Reaktionszeit
    const readyMs = (walk / 60) * 1000 + (walk > 0 ? 300 : 0) + 350 + lagMean;
    const wait = ((((p.phase ?? 0) - (gt + readyMs)) % p.period!) + p.period!) % p.period!;
    const cost = readyMs + wait;
    if (cost < bestCost) {
      bestCost = cost;
      best = p;
      bestAt = gt + cost;
    }
  }
  return { plan: best, at: bestAt };
}

/**
 * Zur Stelle laufen – nahe dran langsamer, mit der eigenen Reaktionszeit rechtzeitig loslassen; ein Förderband
 * (`belt`, px/s) wird eingerechnet (hilft es, einfach treiben lassen).
 */
function walkTo(bot: KletterBotHost, m: Mem, xt: number, x: number, lagMean: number, belt = 0, ice = false) {
  const dx = xt - x;
  // Bremsweg: Reaktionszeit + (auf Eis) Rutschen
  const brake = Math.abs(m.v) * (lagMean / 1000) * 0.9 + (ice ? (m.v * m.v) / (2 * KL.ICE_ACC) : 0);
  // Wunsch-Tempo über Grund (nahe dran langsamer, auf Eis vorsichtig), Förderband abgezogen
  let want = Math.sign(dx) * clamp(Math.abs(dx) * (ice ? 1.6 : 3), ice ? 24 : 32, ice ? 70 : KL.RUN);
  if (Math.abs(dx) <= 2 || (Math.abs(dx) <= 2 + brake && Math.sign(m.v) === Math.sign(dx))) want = 0;
  let s = (want - belt) / (KL.RUN * 1.3);
  if (Math.abs(s) < 0.22) s = Math.abs(want - belt) < 12 ? 0 : 0.22 * Math.sign(s);
  stick(bot, m, clamp(s, -1, 1));
}

/** Für den Test-Läufer: Absprung-Plattform eines Plans (Hilfe für Meldungen) */
export function kletterPlanText(map: KlMap, plan: KlPlan | null): string {
  if (!plan) return 'kein Plan';
  const a = map.plats[plan.from];
  const b = map.plats[plan.to];
  const [bx0, bx1] = klPlatX(b, 0);
  return `${a.look}@${a.y} → ${b.look}@${klPlatY(b, 0)} (${bx0}–${bx1}) ${plan.kind} hold ${plan.hold} dive ${plan.dive}`;
}
