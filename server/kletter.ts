import type { MiniSnapshot, PhoneMiniSnapshot, PrivateState } from '../shared/types';
import {
  KL,
  KL_EV,
  KL_MAP_IDS,
  KL_POSE,
  type KlBody,
  type KlCrumble,
  type KlFig,
  type KlMap,
  type KlMapId,
  type KlPose,
  type KlRoller,
  type KletterState,
  isKlMap,
  klBody,
  klCheckpoints,
  klGoalSide,
  klMap,
  klMeters,
  klPlatX,
  klPlatY,
  klRank,
  klRespawnWindow,
  klRollerHits,
  klRollerStep,
  klSpawnRow,
  klStep,
  klTime,
  klTopMeters,
} from '../shared/kletter';
import { klHazardHit } from '../shared/kletterPlan';
import { type MiniCtx, type MiniGame, OFFLINE_OUT_MS, Timers, asRecord, shuffle } from './minigame';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Kartenwahl: zufällig, aber erst alle Karten einmal, bevor sich eine wiederholt – und nie zweimal dieselbe
 * hintereinander (auch bei „Nochmal“). Zum Testen eine feste Karte: KLETTER_MAP=eis npm run dev
 */
let mapBag: KlMapId[] = [];
let lastMap: KlMapId | null = null;
export function nextKletterMap(): KlMapId {
  const forced = process.env.KLETTER_MAP;
  if (isKlMap(forced)) return (lastMap = forced);
  if (!mapBag.length) {
    mapBag = shuffle(KL_MAP_IDS);
    if (mapBag[0] === lastMap && mapBag.length > 1) mapBag.push(mapBag.shift()!);
  }
  return (lastMap = mapBag.shift()!);
}
/** Nur für Tests: Kartenwahl zurücksetzen */
export function resetKletterMaps() {
  mapBag = [];
  lastMap = null;
}

interface Runner {
  id: string;
  b: KlBody;
  /** Erreichtes Fähnchen (Index in `cps`), beste Höhe (m) */
  cp: number;
  best: number;
  /** Nach einem Wiedereinstieg zählt erst eine Höhe über dieser (Füße y) als „erreicht“ */
  credit: number;
  /** Im Ziel: Platz (1 …) und Zeit (ms ab Start) – 0 = noch nicht */
  place: number;
  ms: number;
  /** Aufwärmrunde: wann es nach dem Ziel wieder unten losgeht */
  againAt: number;
  /** Im Ziel: Platz auf dem Siegerpodest (x), dorthin schlendert die Figur */
  slotX: number;
  /** Eingefroren bis (Wiedereinstieg, blinkt) */
  frozenUntil: number;
  falls: number;
  /** Letzte Stick-/Sprung-Eingabe (Serverzeit) – ohne Nachschub wird losgelassen */
  stickAt: number;
  jumpAt: number;
  off: boolean;
  gone: boolean;
  /** Eingaben mit Spielzeit – werden im passenden Physik-Schritt angewendet (Takt-unabhängig genau) */
  inbox: Input[];
}

interface Input {
  at: number;
  stick?: [number, number];
  down?: boolean;
}

interface CrumbleState {
  state: 1 | 2;
  until: number;
}

/**
 * Gipfelsturm (à la Fall Guys): alle springen gleichzeitig einen Turm hoch – Baustellen-Kran, Eis-Gipfel,
 * Dschungel-Tempel oder Wolken-Schloss. Stick = laufen/klettern, SPRUNG (gehalten = höher), zweiter Druck in der Luft =
 * Hechtsprung nach vorn. Figuren schubsen sich, wer auf einen Kopf fällt, federt ab; Pendel, Drehbalken und rollende
 * Kugeln stoßen weg. Niemand scheidet aus: wer unten aus dem Bild fällt, steigt am nächsten Fähnchen im Bild wieder ein.
 * Wer zuerst oben ist, gewinnt; danach zählt die Ankunft, dann die erreichte Höhe. 2:30 Spielzeit (Kurzform fürs Brett:
 * halbe Strecke ab dem mittleren Fähnchen, 1:30); ist der Erste oben, bleiben höchstens noch 30 s.
 *
 * Physik in `shared/kletter.ts` (fester Schritt, gleich für Bots und Tests), Kamera auf dem Server (folgt der
 * Spitzengruppe – TV und Wiedereinstieg nutzen denselben Ausschnitt). Aufwärmrunde: ohne Uhr, wer oben ist, startet
 * unten neu.
 */
export class KletterGame implements MiniGame {
  readonly kind = 'kletter' as const;
  readonly map: KlMap;
  private sub: KletterState['sub'];
  private runners = new Map<string, Runner>();
  private readonly cps: number[];
  private readonly goal: number;
  private readonly startCp: number;
  /** Spielzeit (ms seit Beginn, nie 0) – fahrende Plattformen, Pendel, Böen; `t0` = Serverzeit bei gt 0 */
  private gt = 1;
  private t0 = Date.now();
  private simT = 0;
  /** Spielbeginn (gt) – Zeiten im Ziel zählen ab hier; Ende (gt, 0 = keine Uhr) */
  private startGt = 0;
  private endGt = 0;
  private final = false;
  private overAt = 0;
  private finished = false;
  private cam: number;
  private crumbles = new Map<number, CrumbleState>();
  private rollers: KlRoller[] = [];
  private rollerSeq = 0;
  private nextRoll: number[];
  private done: [string, number][] = [];
  private lastNow = Date.now();
  private timers = new Timers();

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    map?: KlMapId,
  ) {
    this.map = klMap(map ?? nextKletterMap());
    this.cps = klCheckpoints(this.map);
    this.goal = this.map.plats.findIndex((p) => p.goal);
    // Kurzform fürs Brett: halbe Strecke – Start am mittleren Fähnchen
    this.startCp = ctx.kurz && !ctx.practice ? Math.floor(this.cps.length / 2) : 0;
    const start = this.map.plats[this.cps[this.startCp]];
    const xs = klSpawnRow(start, ids.length);
    shuffle(ids).forEach((id, i) => {
      const b = klBody(xs[i], start.y, this.cps[this.startCp]);
      b.face = xs[i] < 223 ? 1 : -1;
      this.runners.set(id, {
        id, b, cp: this.startCp, best: klMeters(this.map, start.y), credit: start.y, place: 0, ms: 0, againAt: 0, slotX: 0, frozenUntil: 0, falls: 0,
        stickAt: 0, jumpAt: 0, off: false, gone: false, inbox: [],
      });
    });
    this.cam = clamp(start.y - KL.VIEW_H + 46, 0, this.map.H - KL.VIEW_H);
    this.nextRoll = this.map.rollers.map((r) => Math.round(r.every * (1 - (r.ph ?? 0))) + 1500);
    if (ctx.practice) {
      this.sub = 'play';
      this.startGt = this.gt;
    } else {
      this.sub = 'countdown';
      this.startGt = KL.COUNTDOWN_MS;
    }
    this.timers.every(KL.TICK_MS, () => this.tick(Date.now()));
  }

  // ---------------------------------------------------------------- Takt

  /** Ein Takt: Spielzeit nachziehen, feste Physik-Schritte, Kamera, Ablauf */
  tick(now: number) {
    if (this.finished) return;
    this.lastNow = now;
    if (this.sub === 'over') {
      if (now >= this.overAt) this.finishGame();
      return;
    }
    this.presence(now);
    const target = now - this.t0;
    if (!this.simT) this.simT = this.gt;
    // Höchstens 0,25 s nachholen (Server hing) – sonst springt alles
    if (target - this.simT > 250) this.simT = target - 250;
    while (this.simT + KL.STEP_MS <= target) {
      this.simT += KL.STEP_MS;
      this.gt = Math.round(this.simT);
      this.step(this.simT);
    }
    if (this.sub === 'countdown' && this.gt >= this.startGt) {
      this.sub = 'play';
      this.endGt = this.startGt + (this.ctx.kurz ? KL.KURZ_MS : KL.PLAY_MS);
    }
    if (this.sub === 'play' && !this.ctx.practice) {
      const left = [...this.runners.values()].filter((r) => !r.gone && !r.place && !this.isOut(r));
      if (this.gt >= this.endGt || (this.done.length && !left.length)) this.end(now);
    }
    this.ctx.onChange();
  }

  /** Zu lange offline (zählt dann nicht mehr fürs „alle oben“) */
  private isOut(r: Runner) {
    return r.off && (this.ctx.offlineMs?.(r.id) ?? 0) >= OFFLINE_OUT_MS;
  }

  /** Verbindung weg: eingefroren (Stick los); vom VIP entfernt: weg */
  private presence(now: number) {
    for (const r of this.runners.values()) {
      const on = this.ctx.isConnected(r.id);
      r.off = !on;
      r.gone = !!this.ctx.isGone?.(r.id);
      if (!on || r.gone) this.release(r);
      // Eingaben ohne Nachschub vergessen (Handy weggelegt, WLAN weg)
      if ((r.b.sx || r.b.sy) && now - r.stickAt > KL.STICK_STALE_MS) r.b.sx = r.b.sy = 0;
      if (r.b.held && now - r.jumpAt > KL.JUMP_STALE_MS) r.b.held = false;
    }
  }

  private release(r: Runner) {
    r.b.sx = r.b.sy = 0;
    r.b.held = false;
    r.b.queued = 0;
    r.inbox = [];
  }

  /** Eingaben bis zur Spielzeit t anwenden */
  private applyInputs(r: Runner, t: number) {
    const b = r.b;
    while (r.inbox.length && r.inbox[0].at <= t) {
      const e = r.inbox.shift()!;
      if (e.stick) [b.sx, b.sy] = e.stick;
      if (e.down !== undefined) {
        if (e.down && !b.held) b.queued = Math.max(1, e.at);
        b.held = e.down;
      }
    }
  }

  private gone = (i: number) => this.crumbles.get(i)?.state === 2;

  /** Ein fester Physik-Schritt (Spielzeit t) */
  private step(t: number) {
    const map = this.map;
    // Bröckel-Plattformen: wackeln → weg → wieder da
    for (const [i, c] of this.crumbles) {
      if (t < c.until) continue;
      if (c.state === 1) this.crumbles.set(i, { state: 2, until: t + KL.CRUMBLE_GONE_MS });
      else this.crumbles.delete(i);
    }
    // Kugeln: neue losrollen lassen, alle bewegen
    map.rollers.forEach((src, i) => {
      if (t < this.nextRoll[i]) return;
      this.nextRoll[i] += src.every;
      this.rollers.push({ id: ++this.rollerSeq, x: src.x, y: src.y, vx: src.dir * src.speed, vy: 0, r: src.r, ground: -1, born: t, until: src.until });
    });
    this.rollers = this.rollers.filter((ro) => klRollerStep(ro, map, t, this.gone));
    if (this.sub === 'countdown') {
      for (const r of this.runners.values()) this.applyInputs(r, t);
      return;
    }

    const play = this.sub === 'play';
    const list = [...this.runners.values()];
    for (const r of list) {
      const b = r.b;
      if (r.gone) continue;
      this.applyInputs(r, t);
      if (r.place) {
        // Im Ziel: zum eigenen Podestplatz schlendern und jubeln (Aufwärmrunde: danach wieder unten los)
        const d = r.slotX - b.x;
        b.vx = Math.abs(d) > 0.5 ? Math.sign(d) * 60 : 0;
        if (b.vx) b.face = b.vx > 0 ? 1 : -1;
        b.x += Math.sign(d) * Math.min(Math.abs(d), (60 * KL.STEP_MS) / 1000);
        if (this.ctx.practice && t >= r.againAt) this.backToStart(r);
        continue;
      }
      if (r.off || t < r.frozenUntil || !play) continue;
      const ev = klStep(b, map, t, { gone: this.gone, wind: true });
      // Auf einer Bröckel-Plattform → sie fängt an zu wackeln
      if (b.ground >= 0 && map.plats[b.ground].crumble && !this.crumbles.has(b.ground)) this.crumbles.set(b.ground, { state: 1, until: t + KL.CRUMBLE_SHAKE_MS });
      // Fähnchen und Höhe: zählt im Stand (bzw. an der Leiter)
      if (b.ground >= 0 || b.ladder >= 0) this.reach(r, b.y);
      if (b.ground === this.goal) this.arrive(r, t);
      else if (ev & KL_EV.OUT) this.respawn(r, t, true);
    }
    this.interact(list, t);
    this.hazards(list, t);
    this.stepCamera(t);
    // Unten aus dem Bild → am nächsten Fähnchen im Bild wieder einsteigen (auch eingefrorene/offline Figuren)
    const bottom = this.cam + KL.VIEW_H + KL.OUT_BELOW;
    for (const r of list) {
      if (r.gone || r.place || t < r.frozenUntil) continue;
      if (r.b.y > bottom) this.respawn(r, t, r.b.ground < 0 && r.b.ladder < 0 && !r.off);
    }
  }

  /** Höhe/Fähnchen nachführen (Füße y im Stand) */
  private reach(r: Runner, y: number) {
    while (r.cp + 1 < this.cps.length && y <= this.map.plats[this.cps[r.cp + 1]].y + 1) r.cp++;
    if (y < r.credit - 1) {
      r.credit = y;
      r.best = Math.max(r.best, klMeters(this.map, y));
    }
  }

  /** Oben angekommen */
  private arrive(r: Runner, t: number) {
    const b = r.b;
    r.best = Math.max(r.best, klMeters(this.map, b.y));
    r.cp = this.cps.length - 1;
    b.vx = b.vy = b.kx = 0;
    this.release(r);
    if (this.ctx.practice) {
      r.place = 1;
      r.slotX = b.x;
      r.againAt = t + KL.PRACTICE_GOAL_MS;
      return;
    }
    r.ms = Math.max(0, Math.round(t - this.startGt));
    this.done.push([r.id, r.ms]);
    r.place = this.done.length;
    // Podest: der Erste ganz hinten (weg von der Kante, über die man ankommt), die nächsten daneben
    const g = this.map.plats[this.goal];
    const far = -klGoalSide(this.map);
    const k = r.place - 1;
    r.slotX = Math.max(g.x0 + 8, Math.min(g.x1 - 8, (g.x0 + g.x1) / 2 + far * ((g.x1 - g.x0) * 0.3 - (k % 9) * 11 - (k >= 9 ? 5 : 0))));
    // Endspurt: der Erste ist oben – höchstens noch FINAL_MS
    if (r.place === 1) {
      this.final = true;
      this.endGt = Math.min(this.endGt, t + KL.FINAL_MS);
    }
  }

  /** Aufwärmrunde: nach dem Jubel wieder auf den Startboden */
  private backToStart(r: Runner) {
    const p = this.map.plats[this.cps[0]];
    r.place = 0;
    r.cp = 0;
    r.credit = p.y;
    r.best = 0;
    const b = r.b;
    Object.assign(b, klBody(p.x0 + 20 + Math.random() * (p.x1 - p.x0 - 40), p.y, this.cps[0]), { jumps: b.jumps, dives: b.dives, bounces: b.bounces, hits: b.hits });
    r.frozenUntil = this.simT + KL.RESPAWN_MS;
  }

  /**
   * Wiedereinstieg am nächsten Fähnchen im Bild (mindestens dem eigenen) – Gummiband: niemand geht verloren.
   * `fell` = echter Absturz (zählt fürs Protokoll), sonst nur von der Kamera zurückgeholt.
   */
  private respawn(r: Runner, t: number, fell: boolean) {
    const [lo, hi] = klRespawnWindow(this.cam);
    const ys = this.cps.map((i) => this.map.plats[i].y);
    let k = -1;
    for (let i = r.cp; i < ys.length; i++) {
      if (ys[i] >= lo && ys[i] <= hi) {
        k = i;
        break;
      }
    }
    if (k < 0) {
      // Keins im Fenster: das dem Ausschnitt nächste (ab dem eigenen)
      let bestD = Infinity;
      for (let i = r.cp; i < ys.length; i++) {
        const d = Math.abs(ys[i] - (lo + hi) / 2);
        if (d < bestD) {
          bestD = d;
          k = i;
        }
      }
    }
    if (k < 0) k = r.cp;
    r.cp = k;
    const pi = this.cps[k];
    const p = this.map.plats[pi];
    const [x0, x1] = klPlatX(p, t);
    const b = r.b;
    const keep = { jumps: b.jumps, dives: b.dives, bounces: b.bounces, hits: b.hits, face: b.face, sx: b.sx, sy: b.sy, held: b.held };
    Object.assign(b, klBody(x0 + 12 + Math.random() * Math.max(1, x1 - x0 - 24), klPlatY(p, t), pi), keep);
    r.credit = Math.min(r.credit, b.y);
    r.frozenUntil = t + KL.RESPAWN_MS;
    r.falls++;
    if (fell) this.ctx.log?.('kletterfall', { p: r.id });
  }

  /** Figuren untereinander: auf Köpfe fallen (federn), schubsen, Hechtsprung-Rempler */
  private interact(list: Runner[], t: number) {
    const dt = KL.STEP_MS / 1000;
    const live = list.filter((r) => !r.gone && !r.place && !r.off && t >= r.frozenUntil && r.b.ladder < 0);
    // Kopf-Hopser
    for (const a of live) {
      const A = a.b;
      if (A.ground >= 0 || A.vy <= 0) continue;
      for (const o of live) {
        if (o === a) continue;
        const B = o.b;
        const head = B.y - KL.FIG_H;
        if (Math.abs(A.x - B.x) >= KL.HEAD_DX || A.py > head + 1 || A.y < head) continue;
        let dir = Math.abs(A.x - B.x) > 0.5 ? Math.sign(A.x - B.x) : a.id < o.id ? -1 : 1;
        if (A.x + dir * 14 < KL.X_MIN || A.x + dir * 14 > KL.X_MAX) dir = -dir;
        A.y = head;
        A.vy = -(A.held ? KL.BOUNCE_HOLD_V : KL.BOUNCE_V);
        A.kx = dir * KL.KICK_V;
        A.jumping = A.held;
        A.jumpAt = t;
        A.cutDone = !A.held;
        A.diving = false;
        A.bounces++;
        break;
      }
    }
    // Schubsen (gleiche Höhe, Körper überlappen) bzw. Hechtsprung-Rempler
    const maxPush = KL.PUSH_V * dt;
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const A = live[i].b;
        const B = live[j].b;
        const dx = B.x - A.x;
        if (Math.abs(dx) >= KL.PUSH_DX || Math.abs(A.y - B.y) >= KL.FIG_H * 0.7) continue;
        const dir = Math.abs(dx) > 0.01 ? Math.sign(dx) : live[i].id < live[j].id ? 1 : -1;
        if (A.diving !== B.diving) {
          const [diver, hit, d] = A.diving ? [A, B, dir] : [B, A, -dir];
          if (t >= hit.hitUntil) {
            hit.kx = d * KL.DIVE_SHOVE;
            if (hit.ground >= 0) {
              hit.vy = -90;
              hit.ground = -1;
            }
            hit.stunUntil = t + 220;
            hit.hitUntil = t + 600;
            hit.hits++;
            diver.vx *= 0.55;
          }
          continue;
        }
        const push = Math.min(maxPush, (KL.PUSH_DX - Math.abs(dx)) / 2);
        A.x = clamp(A.x - dir * push, KL.X_MIN, KL.X_MAX);
        B.x = clamp(B.x + dir * push, KL.X_MIN, KL.X_MAX);
      }
    }
  }

  /** Pendel, Drehbalken, Kugeln: Stoß + kurz benommen */
  private hazards(list: Runner[], t: number) {
    const map = this.map;
    if (!map.pendulums.length && !map.sweepers.length && !this.rollers.length) return;
    for (const r of list) {
      const b = r.b;
      if (r.gone || r.place || r.off || t < r.frozenUntil || t < b.hitUntil) continue;
      let dir = klHazardHit(map, b.x, b.y, t);
      if (!dir) {
        const ro = this.rollers.find((x) => klRollerHits(x, b.x, b.y));
        if (ro) dir = ro.vx > 0 ? 1 : -1;
      }
      if (!dir) continue;
      b.kx = dir * KL.KNOCK_V;
      b.vy = -KL.KNOCK_UP;
      b.vx = 0;
      b.ground = -1;
      b.ladder = -1;
      b.ladderAt = t + 400;
      b.diving = false;
      b.jumping = false;
      b.diveReady = true;
      b.stunUntil = t + KL.STUN_MS;
      b.hitUntil = t + KL.HIT_COOLDOWN_MS;
      b.hits++;
    }
  }

  /**
   * Kamera folgt der Spitzengruppe: Passen alle (noch Kletternden) ins Bild, stehen sie in der Mitte; sonst bleibt der
   * Erste knapp unter der Kopfleiste. Weich nachgeführt (hoch schneller als runter gebremst).
   */
  private stepCamera(t: number) {
    const dt = KL.STEP_MS / 1000;
    const act = [...this.runners.values()].filter((r) => !r.gone && !r.place && !r.off && t >= r.frozenUntil);
    if (!act.length) return;
    let top = Infinity;
    let bottom = -Infinity;
    for (const r of act) {
      top = Math.min(top, r.b.y - KL.FIG_H);
      bottom = Math.max(bottom, r.b.y);
    }
    const band = KL.VIEW_H - KL.HUD_H - KL.CAM_TOP - 20;
    const want = bottom - top <= band ? (top + bottom) / 2 - (KL.HUD_H + KL.VIEW_H) / 2 : top - KL.HUD_H - KL.CAM_TOP;
    const goal = clamp(want, 0, this.map.H - KL.VIEW_H);
    const d = goal - this.cam;
    const mv = d * (1 - Math.exp(-4.5 * dt));
    this.cam += clamp(mv, -KL.CAM_UP * dt, KL.CAM_DOWN * dt);
  }

  private end(now: number) {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.overAt = now + KL.OVER_MS;
    for (const r of this.runners.values()) this.release(r);
    this.ctx.onChange();
  }

  private finishGame() {
    if (this.finished) return;
    this.finished = true;
    const best: Record<string, number> = {};
    for (const [id, r] of this.runners) best[id] = r.best;
    const doneIds = this.done.map(([id]) => id);
    const groups = klRank(this.ids, doneIds, best);
    const details: Record<string, string> = {};
    for (const id of this.ids) {
      const r = this.runners.get(id)!;
      details[id] = r.place ? `🏁 ${klTime(r.ms)}` : `⬆ ${r.best} m`;
    }
    const w = groups[0]?.[0];
    const wr = w ? this.runners.get(w) : undefined;
    const subtitle = wr?.place
      ? `🏆 ${this.ctx.nameOf(w!)} · ⏱ ${klTime(wr.ms)} · ${this.map.name}`
      : w
        ? `${groups[0].length === 1 ? `🏆 ${this.ctx.nameOf(w)}` : '🤝 Gleichstand'} · ⬆ ${wr?.best ?? 0} m · ${this.map.name}`
        : this.map.name;
    this.ctx.finish({ groups, details, subtitle });
  }

  // ---------------------------------------------------------------- Eingaben

  input(id: string, action: string, payload: unknown) {
    const r = this.runners.get(id);
    if (!r || r.gone || this.sub === 'over' || !this.ctx.isConnected(id)) return;
    const pl = asRecord(payload);
    const now = Date.now();
    // Ankunft in Spielzeit: frühestens nach dem zuletzt gerechneten Schritt
    const at = Math.max(this.simT + 0.001, now - this.t0);
    if (r.inbox.length > 40) r.inbox.shift();
    if (action === 'stick') {
      let x = clamp(Number(pl.x) || 0, -1, 1);
      let y = clamp(Number(pl.y) || 0, -1, 1);
      const m = Math.hypot(x, y);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      r.stickAt = now;
      r.inbox.push({ at, stick: [x, y] });
    } else if (action === 'jump') {
      r.jumpAt = now;
      r.inbox.push({ at, down: pl.down !== false });
    }
  }

  playerDisconnected(id: string) {
    const r = this.runners.get(id);
    if (r) this.release(r);
  }

  // ---------------------------------------------------------------- Zustand

  private poseOf(r: Runner, t: number): KlPose {
    const b = r.b;
    if (r.place) return Math.abs(b.vx) > 1 ? KL_POSE.Walk : KL_POSE.Cheer;
    if (t < r.frozenUntil) return KL_POSE.Respawn;
    if (t < b.stunUntil) return KL_POSE.Hit;
    if (b.ladder >= 0) return KL_POSE.Climb;
    if (b.diving) return KL_POSE.Dive;
    if (t < b.slideUntil) return KL_POSE.Slide;
    if (b.ground >= 0) return Math.abs(b.vx) > 8 ? KL_POSE.Walk : KL_POSE.Stand;
    return b.vy < 0 ? KL_POSE.Up : KL_POSE.Fall;
  }

  private fig(r: Runner): KlFig {
    const b = r.b;
    return [r1(b.x), r1(b.y), b.face, this.poseOf(r, this.simT), b.jumps, b.dives, b.bounces, b.hits, r.cp, r.best, (r.off ? 1 : 0) | (r.gone ? 2 : 0)];
  }

  private endsIn(): number {
    if (this.ctx.practice) return 0;
    if (this.sub === 'countdown') return Math.max(0, this.startGt - (this.lastNow - this.t0));
    if (this.sub === 'play') return Math.max(0, this.endGt - (this.lastNow - this.t0));
    return 0;
  }

  snapshot(): MiniSnapshot {
    const crumbles: KlCrumble[] = [...this.crumbles].map(([i, c]) => [i, c.state, Math.max(0, Math.round(c.until - this.simT))]);
    return {
      kind: 'kletter',
      state: {
        sub: this.sub,
        map: this.map.id,
        t: this.t0 + Math.round(this.simT || this.gt),
        gt: Math.round(this.simT || this.gt),
        endsIn: this.endsIn(),
        final: this.final,
        practice: !!this.ctx.practice,
        kurz: !!this.ctx.kurz && !this.ctx.practice,
        cam: r1(this.cam),
        figs: Object.fromEntries([...this.runners].map(([id, r]) => [id, this.fig(r)])),
        rollers: this.rollers.map((r) => [r.id, r1(r.x), r1(r.y)]),
        crumbles,
        done: this.done.map(([id, ms]) => [id, ms]),
      },
    };
  }

  /** Handy: Phase, Uhr, Karte, Ziel-Reihenfolge und Höhe aller (Zuschauer-Leiste) – keine Positionen */
  phoneSnapshot(): PhoneMiniSnapshot {
    return {
      kind: 'kletter',
      state: {
        sub: this.sub,
        map: this.map.id,
        endsIn: this.endsIn(),
        final: this.final,
        practice: !!this.ctx.practice,
        kurz: !!this.ctx.kurz && !this.ctx.practice,
        first: this.done[0]?.[0] ?? null,
        nDone: this.done.length,
        points: Object.fromEntries(
          [...this.runners]
            .filter(([, r]) => !r.gone)
            .sort((a, b) => (b[1].place ? 1000 - b[1].place : b[1].best) - (a[1].place ? 1000 - a[1].place : a[1].best))
            .slice(0, 3)
            .map(([id, r]) => [id, r.best]),
        ),
      },
    };
  }

  /** Platz gerade: im Ziel nach Ankunft, sonst nach Höhe (gleiche Höhe = gleicher Platz) */
  private placeOf(id: string): number {
    const r = this.runners.get(id)!;
    if (r.place && !this.ctx.practice) return r.place;
    const m = klMeters(this.map, r.b.y);
    let ahead = this.done.length;
    for (const o of this.runners.values()) {
      if (o === r || o.gone || o.place) continue;
      if (klMeters(this.map, o.b.y) > m) ahead++;
    }
    return ahead + 1;
  }

  privateFor(id: string): PrivateState {
    const r = this.runners.get(id);
    if (!r) return null;
    const t = this.simT;
    return {
      kind: 'kletter',
      state: {
        m: klMeters(this.map, r.b.y),
        best: r.best,
        top: klTopMeters(this.map),
        place: this.placeOf(id),
        done: this.ctx.practice ? (r.place ? 1 : 0) : r.place,
        ms: r.ms,
        cp: r.cp,
        cps: this.cps.length - 1,
        dive: r.b.diveReady && r.b.ground < 0 && r.b.ladder < 0 && !r.place,
        stun: t < r.b.stunUntil,
        respawn: t < r.frozenUntil,
        hits: r.b.hits,
        falls: r.falls,
      },
    };
  }

  dispose() {
    this.timers.clear();
    this.finished = true;
  }

  // ---------------------------------------------------------------- Tests

  /** Für Tests: eigene Uhr – Timer aus, `step(ms)` rechnet vor */
  testApi() {
    const g = this;
    g.timers.clear();
    let now = g.t0;
    return {
      get now() {
        return now;
      },
      get sub() {
        return g.sub;
      },
      get gt() {
        return g.gt;
      },
      get cam() {
        return g.cam;
      },
      get done() {
        return g.done;
      },
      get finished() {
        return g.finished;
      },
      get cps() {
        return g.cps;
      },
      get endGt() {
        return g.endGt;
      },
      get rollers() {
        return g.rollers;
      },
      runner: (id: string) => g.runners.get(id)!,
      /** Eingabe mit Testuhr */
      input(id: string, action: string, payload: unknown) {
        const real = Date.now;
        Date.now = () => now;
        try {
          g.input(id, action, payload);
        } finally {
          Date.now = real;
        }
      },
      /** `ms` weiterrechnen (Takt für Takt) */
      step(ms: number) {
        const end = now + ms;
        while (now < end) {
          now = Math.min(end, now + KL.TICK_MS);
          g.tick(now);
        }
      },
      snapshot: () => g.snapshot().state as KletterState,
      phone: () => g.phoneSnapshot().state,
      priv: (id: string) => g.privateFor(id),
      /** Countdown überspringen */
      begin() {
        const left = g.startGt - g.gt;
        if (left > 0) this.step(left + KL.TICK_MS);
      },
    };
  }
}
