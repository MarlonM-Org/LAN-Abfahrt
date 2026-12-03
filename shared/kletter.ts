/**
 * Gipfelsturm (Kletter-Parcours, à la Fall Guys): alle springen gleichzeitig einen Turm hoch. Gemeinsame Werte,
 * Karten, Physik und Snapshot-Typen für Server (`server/kletter.ts`), TV (`client/host/KletterScene.ts`), Handy,
 * Bots (`server/kletterbot.ts`) und Tests (`npm run test:kletter`).
 *
 * Seitenansicht, Welt 480 breit, der Turm ist `map.H` hoch (y wächst nach unten, ganz unten der Startboden). Die
 * Kamera fährt nur senkrecht; rechts neben dem Turm (x > `KL.LEVEL_W`) zeigt der TV den Höhen-Turm aller Spieler.
 * Plattformen sind dünn: von unten durchspringen, von oben landen. Dazu Leitern (Stick hoch/runter), Trampoline,
 * Förderbänder, Eis, bröckelnde und fahrende Plattformen; Gefahren (Pendel, Drehbalken, rollende Kugeln, Böen)
 * schubsen nur – niemand scheidet aus. Wer unten aus dem Bild fällt, steigt am nächsten Fähnchen im Bild wieder ein.
 *
 * Steuerung: Stick = laufen (und Leiter), SPRUNG gehalten = höher, zweiter Druck in der Luft = Hechtsprung nach vorn
 * (einmal pro Luftphase, wieder nach Landung, Trampolin oder Leiter).
 */
export const KL = {
  /** Breite des Turms (Füße bleiben in X_MIN … X_MAX), rechts daneben der Höhen-Streifen am TV */
  LEVEL_W: 446,
  X_MIN: 6,
  X_MAX: 440,
  VIEW_H: 270,
  /** Kopfleiste am TV (Uhr, Karte) – der Kamera-Ausschnitt rechnet sie mit ein */
  HUD_H: 18,
  /** Pixel pro Höhenmeter */
  PX_PER_M: 10,
  /** Fester Physik-Schritt (ms) und Server-Takt */
  STEP_MS: 1000 / 120,
  TICK_MS: 33,
  /** Figur: halbe Breite, Höhe der Hitbox (Sprite 16 × 27), Füße dürfen so weit über eine Kante ragen */
  HALF_W: 5,
  FIG_H: 24,
  FOOT: 3,
  LAND_TOL: 2,
  /** Laufen (px/s, Beschleunigung am Boden, in der Luft, auf Eis) */
  RUN: 95,
  GROUND_ACC: 1100,
  AIR_ACC: 650,
  ICE_ACC: 220,
  /** Springen: kurzer Tipp ≈ 27 px, ganz gehalten ≈ 57 px hoch */
  GRAVITY: 900,
  JUMP_V: 320,
  JUMP_CUT: 0.45,
  CUT_MIN_V: 110,
  MIN_HOLD_MS: 80,
  MAX_FALL: 380,
  COYOTE_MS: 110,
  BUFFER_MS: 140,
  /** Hechtsprung: Satz nach vorn, leicht nach oben; danach kurze Bauchlandung (rutscht aus) */
  DIVE_VX: 215,
  DIVE_VY: 150,
  DIVE_ACC: 140,
  SLIDE_MS: 200,
  SLIDE_DEC: 900,
  /** Trampolin */
  SPRING_V: 470,
  /** Leiter: Klettertempo, Breite (Griffbereich um die Mitte) */
  CLIMB_V: 72,
  LADDER_W: 14,
  /** Auf einen Kopf gefallen: federt hoch (mit gehaltenem SPRUNG höher), seitlicher Schubs klingt ab */
  BOUNCE_V: 240,
  BOUNCE_HOLD_V: 320,
  HEAD_DX: 9,
  KICK_V: 70,
  KICK_DECAY: 4,
  /** Schubsen: Abstand der Mitten, höchstens so schnell auseinander (px/s); Hechtsprung-Rempler */
  PUSH_DX: 10,
  PUSH_V: 90,
  DIVE_SHOVE: 150,
  /** Treffer (Pendel, Drehbalken, Kugel): Stoß, kurz benommen, danach kurz geschützt */
  KNOCK_V: 220,
  KNOCK_UP: 170,
  STUN_MS: 380,
  HIT_COOLDOWN_MS: 800,
  /** Böe: schiebt (px/s), Vorwarnung am TV */
  WIND_V: 62,
  /** Bröckeln: so lange wackelt sie, so lange ist sie weg */
  CRUMBLE_SHAKE_MS: 1400,
  CRUMBLE_GONE_MS: 2600,
  /** Kamera: Spitzengruppe – Abstand der Ersten vom oberen Rand, Tempo hoch/runter (px/s) */
  CAM_TOP: 34,
  CAM_UP: 180,
  CAM_DOWN: 240,
  /** Unten aus dem Bild: so weit unter dem Rand (Füße) → Wiedereinstieg; Einfrieren davor (blinkt) */
  OUT_BELOW: 26,
  RESPAWN_MS: 900,
  /** Ablauf */
  COUNTDOWN_MS: 3200,
  PLAY_MS: 150_000,
  KURZ_MS: 90_000,
  /** Nach dem ersten im Ziel bleibt höchstens noch so viel Zeit (Endspurt) */
  FINAL_MS: 30_000,
  OVER_MS: 3800,
  /** Aufwärmrunde: wer oben ist, jubelt kurz und startet unten neu */
  PRACTICE_GOAL_MS: 2200,
  /** Eingaben ohne Nachschub → losgelassen (Handy weggelegt, WLAN weg) */
  STICK_STALE_MS: 700,
  JUMP_STALE_MS: 3000,
} as const;

// ---------------------------------------------------------------- Karten

export type KlMapId = 'kran' | 'eis' | 'tempel' | 'wolken';

/** Plattform: Oberkante `y` (Füße beim Draufstehen), von x0 bis x1 */
export interface KlPlat {
  x0: number;
  x1: number;
  y: number;
  /** Optik am TV (`client/art/kletter.ts`) */
  look: string;
  spring?: true;
  /** Förderband: schiebt Draufstehende (px/s, + = rechts) */
  belt?: number;
  ice?: true;
  crumble?: true;
  /** Fährt hin und her: Versatz (dx, dy) · sin(2π(t/ms + ph)) */
  move?: { dx: number; dy: number; ms: number; ph?: number };
  /** Fähnchen (Wiedereinstieg) */
  cp?: true;
  /** Ziel oben */
  goal?: true;
}

/** Leiter: Mitte x, oben (Füße am oberen Ende = Plattform darüber) und unten */
export interface KlLadder {
  x: number;
  top: number;
  bottom: number;
}

/** Pendel (Kranlast, Baumstamm an Lianen, Eiszapfen-Klotz …): Aufhängung, Länge, Ausschlag (rad), Periode, Radius */
export interface KlPendulum {
  x: number;
  y: number;
  len: number;
  amp: number;
  ms: number;
  ph?: number;
  r: number;
  look: string;
}

/** Drehbalken um seine Mitte (Gesamtlänge 2 · len), ms < 0 = gegen den Uhrzeigersinn */
export interface KlSweeper {
  x: number;
  y: number;
  len: number;
  ms: number;
  ph?: number;
  look: string;
}

/** Kugel-Quelle: rollt los (Richtung, Tempo), alle `every` ms eine neue (Schneeball, Fass, Kokosnuss) */
export interface KlRollerSrc {
  x: number;
  y: number;
  dir: 1 | -1;
  every: number;
  ph?: number;
  speed: number;
  r: number;
  look: string;
  /** Kugel zerbricht/schmilzt, sobald sie tiefer als diese Höhe (y) ist – so bleibt sie in ihrem Abschnitt */
  until: number;
}

/** Böen-Zone: alle `every` ms Vorwarnung (`warn`), dann `on` ms Wind in Richtung `dir` */
export interface KlWind {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  dir: 1 | -1;
  every: number;
  warn: number;
  on: number;
  ph?: number;
  /** Stärke (px/s), sonst `KL.WIND_V` */
  v?: number;
}

export interface KlMap {
  id: KlMapId;
  name: string;
  icon: string;
  /** „vom Bauzaun zur Kranspitze“ */
  route: string;
  /** Was oben wartet („die Kranspitze“) */
  top: string;
  H: number;
  plats: KlPlat[];
  ladders: KlLadder[];
  pendulums: KlPendulum[];
  sweepers: KlSweeper[];
  rollers: KlRollerSrc[];
  winds: KlWind[];
  /** Weg für Bots und Tests (Plattform-Indizes vom Startboden bis zum Ziel), siehe `shared/kletterPlan.ts` */
  path: number[];
}

// ---------------------------------------------------------------- Physik-Helfer

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Versatz einer fahrenden Plattform zur Spielzeit t (ms) */
export function klPlatOffset(p: KlPlat, t: number): { dx: number; dy: number } {
  if (!p.move) return { dx: 0, dy: 0 };
  const s = Math.sin(TAU * (t / p.move.ms + (p.move.ph ?? 0)));
  return { dx: p.move.dx * s, dy: p.move.dy * s };
}

export const klPlatY = (p: KlPlat, t: number) => (p.move ? p.y + klPlatOffset(p, t).dy : p.y);
export function klPlatX(p: KlPlat, t: number): [number, number] {
  if (!p.move) return [p.x0, p.x1];
  const dx = klPlatOffset(p, t).dx;
  return [p.x0 + dx, p.x1 + dx];
}
/** Füße (x) über der Plattform – mit etwas Spiel an den Kanten */
export function klFootOver(p: KlPlat, x: number, t: number): boolean {
  const [x0, x1] = klPlatX(p, t);
  return x >= x0 - KL.FOOT && x <= x1 + KL.FOOT;
}

/** Winkel (rad) eines Pendels zur Zeit t und die Lage des Gewichts */
export function klPendulumAt(p: KlPendulum, t: number): { a: number; x: number; y: number; w: number } {
  const ph = TAU * (t / p.ms + (p.ph ?? 0));
  const a = p.amp * Math.sin(ph);
  // Winkelgeschwindigkeit (rad/s) – Vorzeichen = Schwungrichtung
  const w = ((p.amp * TAU) / (p.ms / 1000)) * Math.cos(ph);
  return { a, x: p.x + Math.sin(a) * p.len, y: p.y + Math.cos(a) * p.len, w };
}

/** Winkel (rad) eines Drehbalkens zur Zeit t */
export const klSweeperAngle = (s: KlSweeper, t: number) => TAU * (t / s.ms + (s.ph ?? 0));

/** Böe einer Zone zur Zeit t: 'calm', 'warn' (gleich geht’s los) oder 'on' */
export function klWindPhase(w: KlWind, t: number): 'calm' | 'warn' | 'on' {
  const p = (((t + (w.ph ?? 0) * w.every) % w.every) + w.every) % w.every;
  const start = w.every - w.on - w.warn;
  if (p < start) return 'calm';
  return p < start + w.warn ? 'warn' : 'on';
}

/** Schub durch Böen an der Stelle (Füße x, y) – px/s */
export function klWindAt(map: KlMap, x: number, y: number, t: number): number {
  let v = 0;
  for (const w of map.winds) {
    if (x < w.x0 || x > w.x1 || y < w.y0 || y > w.y1) continue;
    if (klWindPhase(w, t) === 'on') v += w.dir * (w.v ?? KL.WIND_V);
  }
  return v;
}

/** Leiter, an der man mit dem Stick (sy < 0 = hoch, > 0 = runter) gerade greifen kann – −1 = keine */
export function klLadderAt(map: KlMap, x: number, y: number, sy: number, onGround: boolean): number {
  for (let i = 0; i < map.ladders.length; i++) {
    const L = map.ladders[i];
    if (Math.abs(x - L.x) > KL.LADDER_W / 2) continue;
    // Hoch: irgendwo an der Leiter (auch im Sprung), nur nicht schon oben drauf
    if (sy < -0.5 && y > L.top + 2 && y - KL.FIG_H < L.bottom) return i;
    // Runter: oben auf der Leiter stehen
    if (sy > 0.6 && onGround && Math.abs(y - L.top) < 1.5) return i;
  }
  return -1;
}

/** Plattform unter den Füßen (genau auf Höhe y) – −1 = keine */
export function klPlatUnder(map: KlMap, x: number, y: number, t: number, gone?: (i: number) => boolean): number {
  for (let i = 0; i < map.plats.length; i++) {
    const p = map.plats[i];
    if (gone?.(i)) continue;
    if (Math.abs(klPlatY(p, t) - y) < 1.5 && klFootOver(p, x, t)) return i;
  }
  return -1;
}

/** Zustand einer Figur (Server, Bots, Tests – gleiche Physik) */
export interface KlBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seitlicher Stoß (Kopf-Hopser, Rempler, Treffer) – klingt ab */
  kx: number;
  /** Plattform unter den Füßen (−1 = Luft), Leiter (−1 = keine) */
  ground: number;
  ladder: number;
  face: 1 | -1;
  /** Eingaben: Stick, SPRUNG gehalten, Druck vorgemerkt (Spielzeit, 0 = nichts) */
  sx: number;
  sy: number;
  held: boolean;
  queued: number;
  jumping: boolean;
  jumpAt: number;
  cutDone: boolean;
  coyoteUntil: number;
  /** Hechtsprung frei (einmal pro Luftphase), läuft gerade, Bauchlandung bis */
  diveReady: boolean;
  diving: boolean;
  slideUntil: number;
  stunUntil: number;
  hitUntil: number;
  /** Nach dem Abspringen von der Leiter kurz nicht wieder greifen */
  ladderAt: number;
  /** Füße vor dem letzten Schritt (Kopf-Landung) */
  py: number;
  /** Zähler für TV/Handy: Sprünge, Hechtsprünge, Trampolin/Kopf-Hopser, Treffer */
  jumps: number;
  dives: number;
  bounces: number;
  hits: number;
}

export function klBody(x: number, y: number, ground: number): KlBody {
  return {
    x, y, vx: 0, vy: 0, kx: 0, ground, ladder: -1, face: 1, sx: 0, sy: 0, held: false, queued: 0, jumping: false, jumpAt: 0,
    cutDone: true, coyoteUntil: 0, diveReady: true, diving: false, slideUntil: 0, stunUntil: 0, hitUntil: 0, ladderAt: 0, py: y,
    jumps: 0, dives: 0, bounces: 0, hits: 0,
  };
}

/** Ereignisse eines Physik-Schritts (Bitmaske) */
export const KL_EV = { LAND: 1, JUMP: 2, DIVE: 4, SPRING: 8, LADDER: 16, SLIDE: 32, OUT: 64 } as const;

export interface KlStepOpts {
  /** Bröckel-Plattform gerade weg? */
  gone?: (i: number) => boolean;
  /** Böen anwenden (Planer: aus) */
  wind?: boolean;
  /** Nur diese Plattformen kommen zum Landen in Frage (Planer: die in der Nähe – schneller) */
  near?: readonly number[];
}

/** Alle Plattform-Indizes einer Karte (zwischengespeichert) */
const allIdx = new WeakMap<KlMap, number[]>();
function platIdx(map: KlMap, near?: readonly number[]): readonly number[] {
  if (near) return near;
  let a = allIdx.get(map);
  if (!a) allIdx.set(map, (a = map.plats.map((_, i) => i)));
  return a;
}

/** Landet gleich (Füße knapp über einer Plattform)? Dann ist ein Druck ein vorgemerkter Sprung statt Hechtsprung. */
function landingSoon(b: KlBody, map: KlMap, t: number, gone?: (i: number) => boolean, near?: readonly number[]): boolean {
  if (b.vy <= 0) return false;
  const reach = b.vy * 0.08 + 3;
  for (const i of platIdx(map, near)) {
    const p = map.plats[i];
    if (gone?.(i) || !klFootOver(p, b.x, t)) continue;
    const y = klPlatY(p, t);
    if (y >= b.y - 0.5 && y <= b.y + reach) return true;
  }
  return false;
}

/**
 * Ein fester Physik-Schritt (`KL.STEP_MS`) einer Figur zur Spielzeit `t` (ms, Ende des Schritts). Ohne andere Figuren
 * und ohne Gefahren (die rechnet der Server danach) – so können Bots und Tests mit genau derselben Physik planen.
 * Liefert die Ereignisse (`KL_EV`).
 */
export function klStep(b: KlBody, map: KlMap, t: number, o: KlStepOpts = {}): number {
  const dt = KL.STEP_MS / 1000;
  const tPrev = t - KL.STEP_MS;
  const gone = o.gone;
  let ev = 0;
  const stunned = t < b.stunUntil;
  const slide = t < b.slideUntil;
  b.py = b.y;
  if (b.queued && t - b.queued > KL.BUFFER_MS && !slide) b.queued = 0;

  // ---- Leiter: greifen (Stick hoch an der Leiter, Stick runter oben drauf)
  if (b.ladder < 0 && !stunned && t >= b.ladderAt) {
    const li = klLadderAt(map, b.x, b.y, b.sy, b.ground >= 0);
    if (li >= 0) {
      b.ladder = li;
      if (b.ground >= 0) b.y += 2;
      b.ground = -1;
      b.vx = b.vy = b.kx = 0;
      b.diving = false;
      b.diveReady = true;
      b.jumping = false;
      b.x = map.ladders[li].x + clamp(b.x - map.ladders[li].x, -2, 2);
      ev |= KL_EV.LADDER;
    }
  }
  if (b.ladder >= 0) {
    const L = map.ladders[b.ladder];
    if (b.queued && !stunned) {
      // Absprung von der Leiter (in Stick-Richtung)
      b.ladder = -1;
      b.ladderAt = t + 280;
      b.vy = -KL.JUMP_V * 0.85;
      b.vx = Math.abs(b.sx) > 0.2 ? Math.sign(b.sx) * KL.RUN * Math.min(1, Math.abs(b.sx) * 1.3) : 0;
      if (b.vx) b.face = b.vx > 0 ? 1 : -1;
      b.jumping = true;
      b.jumpAt = t;
      b.cutDone = false;
      b.queued = 0;
      b.jumps++;
      ev |= KL_EV.JUMP;
    } else if (Math.abs(b.sx) > 0.75 && Math.abs(b.sy) < 0.35) {
      // Seitlich weg: loslassen und fallen
      b.ladder = -1;
      b.ladderAt = t + 300;
      b.vx = Math.sign(b.sx) * 45;
      b.face = b.sx > 0 ? 1 : -1;
    } else {
      const vy = Math.abs(b.sy) > 0.3 ? Math.sign(b.sy) * KL.CLIMB_V * Math.min(1, Math.abs(b.sy) * 1.3) : 0;
      b.y += vy * dt;
      b.x = clamp(b.x + b.sx * 20 * dt, L.x - 2, L.x + 2);
      if (b.y <= L.top) {
        b.y = L.top;
        const pi = klPlatUnder(map, b.x, L.top, t, gone);
        if (pi >= 0 && vy < 0) {
          b.ladder = -1;
          b.ground = pi;
          b.ladderAt = t + 300;
          ev |= KL_EV.LAND;
        }
      } else if (b.y >= L.bottom) {
        b.y = L.bottom;
        const pi = klPlatUnder(map, b.x, L.bottom, t, gone);
        if (pi >= 0 && vy > 0) {
          b.ladder = -1;
          b.ground = pi;
          b.ladderAt = t + 300;
          ev |= KL_EV.LAND;
        }
      }
      if (b.ladder >= 0) return ev;
    }
  }

  // ---- Laufen
  const plat = b.ground >= 0 ? map.plats[b.ground] : null;
  let target = 0;
  if (!stunned && Math.abs(b.sx) > 0.2) target = Math.sign(b.sx) * KL.RUN * Math.min(1, Math.abs(b.sx) * 1.3);
  let acc: number = plat ? (plat.ice ? KL.ICE_ACC : KL.GROUND_ACC) : b.diving ? KL.DIVE_ACC : KL.AIR_ACC;
  if (slide) {
    target = 0;
    acc = KL.SLIDE_DEC;
  }
  if (b.vx < target) b.vx = Math.min(target, b.vx + acc * dt);
  else if (b.vx > target) b.vx = Math.max(target, b.vx - acc * dt);
  if (!b.diving && !slide && Math.abs(target) > 1) b.face = target > 0 ? 1 : -1;

  // ---- Springen (Puffer + Coyote-Zeit) bzw. Hechtsprung (zweiter Druck in der Luft)
  if (b.queued && !stunned && !slide) {
    if (plat || t < b.coyoteUntil) {
      b.vy = -KL.JUMP_V;
      b.ground = -1;
      b.jumping = true;
      b.jumpAt = t;
      b.cutDone = false;
      b.queued = 0;
      b.coyoteUntil = 0;
      b.diveReady = true;
      b.jumps++;
      ev |= KL_EV.JUMP;
    } else if (b.diveReady && !landingSoon(b, map, t, gone, o.near)) {
      const dir: 1 | -1 = Math.abs(b.sx) > 0.3 ? (b.sx > 0 ? 1 : -1) : b.face;
      b.face = dir;
      b.vx = dir * KL.DIVE_VX;
      b.vy = -KL.DIVE_VY;
      b.diving = true;
      b.diveReady = false;
      b.jumping = false;
      b.cutDone = true;
      b.queued = 0;
      b.dives++;
      ev |= KL_EV.DIVE;
    }
  }
  // Früh losgelassen → einmal bremsen (mindestens MIN_HOLD_MS zählt als gehalten)
  if (b.jumping && !b.cutDone && !b.held && t - b.jumpAt >= KL.MIN_HOLD_MS) {
    if (b.vy < -KL.CUT_MIN_V) b.vy *= KL.JUMP_CUT;
    b.cutDone = true;
  }
  if (b.vy >= 0) b.jumping = false;

  // ---- Waagerecht: Lauf + Stoß + Förderband + Böe + mitfahren
  let shift = b.vx + b.kx;
  if (plat?.belt) shift += plat.belt;
  if (o.wind && map.winds.length) shift += klWindAt(map, b.x, b.y, t);
  b.x += shift * dt;
  if (plat?.move) b.x += klPlatOffset(plat, t).dx - klPlatOffset(plat, tPrev).dx;
  b.kx = Math.abs(b.kx) < 2 ? 0 : b.kx * Math.exp(-KL.KICK_DECAY * dt);
  if (b.x < KL.X_MIN || b.x > KL.X_MAX) {
    b.x = clamp(b.x, KL.X_MIN, KL.X_MAX);
    b.vx = 0;
    b.kx = 0;
  }

  // ---- Noch auf der Fläche? (Kante → fallen, kurz noch springen)
  if (b.ground >= 0) {
    const p = map.plats[b.ground];
    if (!gone?.(b.ground) && klFootOver(p, b.x, t)) b.y = klPlatY(p, t);
    else {
      b.ground = -1;
      if (!b.jumping) b.coyoteUntil = t + KL.COYOTE_MS;
    }
  }

  // ---- Senkrecht: Schwerkraft, landen (zuerst erreichte Fläche)
  if (b.ground < 0) {
    b.vy = Math.min(KL.MAX_FALL, b.vy + KL.GRAVITY * dt);
    const prevY = b.y;
    b.y += b.vy * dt;
    if (b.vy >= 0) {
      let best = -1;
      let bestY = Infinity;
      for (const i of platIdx(map, o.near)) {
        const p = map.plats[i];
        if (gone?.(i) || !klFootOver(p, b.x, t)) continue;
        const yNow = klPlatY(p, t);
        const yPrev = p.move ? klPlatY(p, tPrev) : yNow;
        if (prevY <= Math.max(yPrev, yNow) + KL.LAND_TOL && b.y >= yNow && yNow < bestY) {
          best = i;
          bestY = yNow;
        }
      }
      if (best >= 0) {
        const p = map.plats[best];
        b.y = bestY;
        b.vy = 0;
        b.kx *= 0.3;
        b.jumping = false;
        b.diveReady = true;
        if (p.spring) {
          b.vy = -KL.SPRING_V;
          b.diving = false;
          b.bounces++;
          ev |= KL_EV.SPRING;
        } else {
          b.ground = best;
          if (b.diving) {
            b.diving = false;
            b.slideUntil = t + KL.SLIDE_MS;
            ev |= KL_EV.SLIDE;
          }
          ev |= KL_EV.LAND;
        }
      }
    }
    // Oben ist der Turm zu Ende
    if (b.y - KL.FIG_H < 0) {
      b.y = KL.FIG_H;
      b.vy = Math.max(0, b.vy);
    }
    if (b.y > map.H + 30) ev |= KL_EV.OUT;
  }
  return ev;
}

// ---------------------------------------------------------------- Rollende Kugeln

/** Rollende Kugel (Schneeball, Steinkugel): rollt über Plattformen, fällt über Kanten, prallt an den Wänden ab */
export interface KlRoller {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  ground: number;
  born: number;
  /** Zerbricht unterhalb dieser Höhe (`KlRollerSrc.until`) */
  until: number;
}

/** So lange rollt eine Kugel höchstens (ms) – unten am Startboden ist sie gleich weg */
export const KL_ROLLER_LIFE = 24_000;

/** Ein Physik-Schritt einer Kugel; false = weg (Startboden erreicht, zu alt, aus dem Turm) */
export function klRollerStep(r: KlRoller, map: KlMap, t: number, gone?: (i: number) => boolean): boolean {
  const dt = KL.STEP_MS / 1000;
  r.x += r.vx * dt;
  if (r.x < KL.X_MIN || r.x > KL.X_MAX) {
    r.x = clamp(r.x, KL.X_MIN, KL.X_MAX);
    r.vx = -r.vx;
  }
  if (r.ground >= 0) {
    const p = map.plats[r.ground];
    if (!gone?.(r.ground) && klFootOver(p, r.x, t)) r.y = klPlatY(p, t) - r.r;
    else r.ground = -1;
  }
  if (r.ground < 0) {
    r.vy = Math.min(KL.MAX_FALL, r.vy + KL.GRAVITY * dt);
    const prev = r.y + r.r;
    r.y += r.vy * dt;
    for (let i = 0; i < map.plats.length; i++) {
      const p = map.plats[i];
      if (p.spring || gone?.(i) || !klFootOver(p, r.x, t)) continue;
      const y = klPlatY(p, t);
      if (prev <= y + KL.LAND_TOL && r.y + r.r >= y) {
        r.y = y - r.r;
        r.vy = 0;
        r.ground = i;
        break;
      }
    }
  }
  return r.ground !== 0 && t - r.born < KL_ROLLER_LIFE && r.y < Math.min(map.H, r.until);
}

/** Trifft eine Kugel die Figur (Füße x, y)? */
export function klRollerHits(r: KlRoller, x: number, y: number): boolean {
  const cx = clamp(r.x, x - KL.HALF_W, x + KL.HALF_W);
  const cy = clamp(r.y, y - KL.FIG_H, y);
  return (cx - r.x) ** 2 + (cy - r.y) ** 2 < r.r * r.r;
}

// ---------------------------------------------------------------- Höhe, Fähnchen, Wertung

/** Startboden = erste Plattform */
export const klFloorY = (map: KlMap) => map.plats[0].y;
/** Höhe in Metern (Füße y) */
export const klMeters = (map: KlMap, y: number) => Math.max(0, Math.round((klFloorY(map) - y) / KL.PX_PER_M));
/** Gipfelhöhe (Ziel-Plattform) in Metern */
export const klGoalIndex = (map: KlMap) => map.plats.findIndex((p) => p.goal);
export const klTopMeters = (map: KlMap) => klMeters(map, map.plats[klGoalIndex(map)].y);
/** Von welcher Seite kommt man oben an? (−1 = von links, die Figuren jubeln dann rechts; +1 = von rechts) */
export function klGoalSide(map: KlMap): -1 | 1 {
  const g = map.plats[klGoalIndex(map)];
  const prev = map.plats[map.path[map.path.length - 2]];
  return (prev.x0 + prev.x1) / 2 < (g.x0 + g.x1) / 2 ? -1 : 1;
}

/** Fähnchen (Plattform-Indizes) von unten nach oben – Index 0 ist der Startboden */
export function klCheckpoints(map: KlMap): number[] {
  return map.plats
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.cp)
    .sort((a, b) => b.p.y - a.p.y)
    .map(({ i }) => i);
}

/** Wiedereinstieg: Fähnchen (Füße y) müssen in diesem Bereich des Kamera-Ausschnitts liegen (unter der Kopfleiste, über dem Rand) */
export const klRespawnWindow = (cam: number): [number, number] => [cam + KL.HUD_H + 30, cam + KL.VIEW_H - 16];

/** Startplätze auf einer Plattform: gleichmäßig verteilt (höchstens 10 px Abstand), Mitte = Plattform-Mitte */
export function klSpawnRow(p: KlPlat, n: number): number[] {
  const w = p.x1 - p.x0 - 12;
  const step = Math.min(18, w / Math.max(1, n - 1));
  const mid = (p.x0 + p.x1) / 2;
  return Array.from({ length: n }, (_, i) => Math.round((mid + (i - (n - 1) / 2) * step) * 10) / 10);
}

/** Zeit fürs Ergebnis: „58,3 s“ bzw. „1:12,4“ */
export function klTime(ms: number): string {
  const s = Math.floor(ms / 100) / 10;
  if (s < 60) return `${s.toFixed(1).replace('.', ',')} s`;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).replace('.', ',').padStart(4, '0')}`;
}

/**
 * Platzierung: erst alle im Ziel (nach Ankunft), dann nach erreichter Höhe (Meter, gleiche Höhe = gleicher Platz).
 * `done` = Ziel-Reihenfolge, `best` = beste Höhe je Spieler.
 */
export function klRank(ids: string[], done: string[], best: Record<string, number>): string[][] {
  const groups: string[][] = done.filter((id) => ids.includes(id)).map((id) => [id]);
  const rest = ids.filter((id) => !done.includes(id)).sort((a, b) => (best[b] ?? 0) - (best[a] ?? 0));
  for (const id of rest) {
    const last = groups[groups.length - 1];
    if (last && !done.includes(last[0]) && (best[last[0]] ?? 0) === (best[id] ?? 0)) last.push(id);
    else groups.push([id]);
  }
  return groups;
}

// ---------------------------------------------------------------- Snapshot

/** Pose einer Figur im Snapshot */
export const KL_POSE = { Stand: 0, Walk: 1, Up: 2, Fall: 3, Dive: 4, Slide: 5, Climb: 6, Cheer: 7, Hit: 8, Respawn: 9 } as const;
export type KlPose = (typeof KL_POSE)[keyof typeof KL_POSE];

/**
 * Eine Figur (kompakt): x, y (Füße, 1 Nachkommastelle), Blickrichtung, Pose, Zähler Sprünge / Hechtsprünge /
 * Hopser (Trampolin, Kopf) / Treffer, erreichtes Fähnchen (Index in `klCheckpoints`), beste Höhe (m), Flags
 * (1 = offline, 2 = entfernt).
 */
export type KlFig = [x: number, y: number, face: 1 | -1, pose: KlPose, jumps: number, dives: number, bounces: number, hits: number, cp: number, best: number, flags: number];

/** Bröckel-Plattform: [Plattform-Index, Zustand 1 = wackelt / 2 = weg, Restzeit ms] (nur, wenn nicht ganz) */
export type KlCrumble = [plat: number, state: 1 | 2, ms: number];

export interface KletterState {
  sub: 'countdown' | 'play' | 'over';
  map: KlMapId;
  /** Serverzeit des Standes (TV glättet über `SnapBuffer`) und Spielzeit (fahrende Plattformen, Pendel, Böen) */
  t: number;
  gt: number;
  /** Restzeit (0 = ohne Zeitlimit: Aufwärmrunde) */
  endsIn: number;
  /** Endspurt: der Erste ist oben, die Uhr läuft höchstens noch `FINAL_MS` */
  final: boolean;
  practice: boolean;
  kurz: boolean;
  /** Kamera: Oberkante des Ausschnitts (Welt-y) */
  cam: number;
  figs: Record<string, KlFig>;
  /** Rollende Kugeln: [id, x, y] */
  rollers: [number, number, number][];
  crumbles: KlCrumble[];
  /** Im Ziel: [Spieler, Zeit ms] in Ankunfts-Reihenfolge */
  done: [string, number][];
}

/** Handy: Phase, Uhr, Karte, wer zuerst oben war und für die Zuschauer-Leiste die Spitze (m) – keine Positionen */
export type KletterPhone = Pick<KletterState, 'sub' | 'map' | 'endsIn' | 'final' | 'practice' | 'kurz'> & {
  /** Erster im Ziel (null = noch keiner) und wie viele schon oben sind */
  first: string | null;
  nDone: number;
  /** Die drei Höchsten (beste Höhe in m) – Zuschauer-Leiste „Spitze“; die eigene Höhe kommt per `private` */
  points: Record<string, number>;
};

/** Eigene Werte am Handy (`privateFor`, nur bei Änderung) */
export interface KletterPrivate {
  /** Aktuelle Höhe, beste Höhe, Gipfel (m) */
  m: number;
  best: number;
  top: number;
  /** Platz gerade (1 = vorn), Ziel-Platz (0 = noch nicht oben), Zeit im Ziel */
  place: number;
  done: number;
  ms: number;
  /** Fähnchen erreicht / gesamt */
  cp: number;
  cps: number;
  /** Hechtsprung gerade frei? (Anzeige am Knopf), benommen, gerade Wiedereinstieg */
  dive: boolean;
  stun: boolean;
  respawn: boolean;
  /** Zähler (Haptik): Treffer, Wiedereinstiege */
  hits: number;
  falls: number;
}

export { KL_MAPS, KL_MAP_IDS, isKlMap, klMap } from './kletterMaps';
