import type { KartCar, KartItem, KartPhone } from '../../shared/types';
import { KART, type KartInput, type KartPhys, type Track, getTrack, stepKart, wrapAngle } from '../../shared/kart';
import { rttMs, serverNow } from '../timesync';

/**
 * Client-Seite der Kart-Simulation (Handy und TV gemeinsam):
 * - Andere Karts werden zwischen den Server-Ständen (20/s) interpoliert, gerendert wird „in der Vergangenheit“: im
 *   Heim-WLAN ~100 ms, übers Internet (Cloud, Tunnel) so weit, wie die Stände gerade brauchen (`interpDelay`) – sonst
 *   gäbe es meist keinen neueren Stand, die Karts würden geraten, blieben stehen und sprängen dann (Flackern).
 * - Das eigene Kart (nur Handy) wird mit derselben Physik wie auf dem Server vorhergesagt (`stepKart`), kommt ein
 *   neuer Server-Stand, wird ab dort mit den seitdem gemachten Eingaben neu gerechnet. Der Unterschied zur bisherigen
 *   Vorhersage wird nicht gesprungen, sondern über ~150 ms ausgeblendet (Fehler-Offset, der abklingt).
 */

/** Darstellungs-Zustand eines Karts für den Renderer */
export interface KartPose {
  id: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  drift: number;
  charged: boolean;
  boost: boolean;
  spin: number;
  offroad: boolean;
  finished: boolean;
  item: KartItem | null;
  place: number;
  lap: number;
}

interface Snap {
  t: number;
  karts: Record<string, KartCar>;
}

interface Own {
  id: string;
  phys: KartPhys;
  /** Darstellungs-Fehler, der nach einer Korrektur abklingt */
  ex: number;
  ey: number;
  ea: number;
  hist: { t: number; inp: KartInput; dt: number }[];
  /** Serverzeit des letzten verarbeiteten Standes */
  lastT: number;
}

/** So weit hinter der Serverzeit werden andere Karts mindestens gezeichnet (ms) – im Heim-WLAN reicht das */
const INTERP_MIN = KART.TICK_MS * 2;
/** … und höchstens (Mobilfunk mit Hängern); dahinter wird geraten (extrapoliert) */
const INTERP_MAX = 300;
/** Über so viele Stände (≈ 3 s) wird gemessen, wie weit die Darstellung zurückliegen muss */
const NEED_WINDOW = 60;
/** Länger als so lange wird nicht extrapoliert */
const EXTRAP_MAX = 150;
/** Gemerkte Stände: genug für `INTERP_MAX` bei 20 Ständen/s */
const SNAP_KEEP = Math.ceil(INTERP_MAX / KART.TICK_MS) + 4;

const physOf = (c: KartCar): KartPhys => ({
  x: c.x,
  y: c.y,
  angle: c.angle,
  vx: c.vx,
  vy: c.vy,
  driftDir: c.drift,
  driftCharge: c.dc,
  boostMs: c.bm,
  spinMs: c.spin,
  offroad: c.offroad,
});

export class KartWorld {
  readonly track: Track;
  state: KartPhone | null = null;
  private snaps: Snap[] = [];
  private own: Own | null = null;
  /**
   * Wie weit andere Karts gerade in der Vergangenheit gezeichnet werden (ms). Gemessen wird je Stand, wie lange nach dem
   * vorigen Stand er ankam (Laufzeit + Takt + Wackeln); das 90-%-Quantil der letzten ~3 s ist das Ziel. Die Darstellung
   * gleitet dorthin (nach oben zügig, zurück langsam), damit die Karts dabei nicht sichtbar ruckeln.
   */
  private delay = INTERP_MIN;
  private delayTarget = INTERP_MIN;
  private delayAt = 0;
  private needs: number[] = [];
  /** Glättung der anderen Karts: letzte Lage (ohne Versatz), Versatz, Zeitpunkt */
  private sm = new Map<string, { x: number; y: number; ox: number; oy: number; at: number }>();
  /** Diagnose: Größe der letzten Korrekturen der Vorhersage (Pixel) */
  readonly corrections: number[] = [];
  /** Diagnose: Alter des letzten Standes bei Ankunft (ms) und Zahl der nachgerechneten Eingaben */
  diag = { age: 0, replayed: 0, snaps: 0, interp: 0, extrap: 0, stale: 0, big: [] as { at: number; corr: number; speed: number; spin: number; srvSpeed: number }[] };

  constructor(
    trackIndex: number,
    ownId: string | null = null,
  ) {
    this.track = getTrack(trackIndex);
    if (ownId) this.own = { id: ownId, phys: { x: 0, y: 0, angle: 0, vx: 0, vy: 0, driftDir: 0, driftCharge: 0, boostMs: 0, spinMs: 0, offroad: false }, ex: 0, ey: 0, ea: 0, hist: [], lastT: 0 };
  }

  get ownId() {
    return this.own?.id ?? null;
  }

  /** Neuer Stand vom Server */
  onSnapshot(st: KartPhone) {
    const last = this.snaps[this.snaps.length - 1];
    if (last && st.t <= last.t) {
      // Gleicher Physik-Schritt (z. B. Item-Event dazwischen): nur Flags übernehmen
      this.state = st;
      last.karts = st.karts;
      return;
    }
    const arrived = serverNow();
    // Nur während des Rennens messen (im Countdown kommen Stände nur bei Änderungen); Funklöcher > 1 s zählen nicht –
    // dagegen hilft keine Verzögerung, die Karts springen dann eben einmal
    if (last && st.sub === 'race' && this.state?.sub === 'race' && st.t - last.t < 1000) {
      this.needs.push(arrived - last.t);
      if (this.needs.length > NEED_WINDOW) this.needs.shift();
      const sorted = [...this.needs].sort((a, b) => a - b);
      const p90 = sorted[Math.floor(0.9 * (sorted.length - 1))];
      this.delayTarget = Math.max(INTERP_MIN, Math.min(INTERP_MAX, p90 + 10));
    }
    this.state = st;
    this.snaps.push({ t: st.t, karts: st.karts });
    if (this.snaps.length > SNAP_KEEP) this.snaps.shift();
    this.diag.snaps++;
    this.diag.age = arrived - st.t;
    this.reconcile(st);
  }

  /** Eigenes Kart: ab dem Server-Stand mit den Eingaben seit damals neu rechnen */
  private reconcile(st: KartPhone) {
    const o = this.own;
    if (!o) return;
    const car = st.karts[o.id];
    if (!car) return;
    if (st.sub !== 'race' || car.finished || o.lastT === 0) {
      // Noch kein Rennen (oder Ehrenrunde): einfach übernehmen
      o.phys = physOf(car);
      o.ex = o.ey = o.ea = 0;
      o.hist = [];
      o.lastT = st.t;
      return;
    }
    o.lastT = st.t;
    const server = physOf(car);
    // Eingaben, die der Server zu diesem Stand noch nicht kannte: alles ab (Stand − Laufzeit − halber Takt)
    const from = st.t - rttMs() / 2 - KART.TICK_MS / 2;
    o.hist = o.hist.filter((h) => h.t > from);
    this.diag.replayed = o.hist.length;
    for (const h of o.hist) stepKart(server, h.inp, h.dt, this.track);
    // Darstellung bleibt stetig: alter Fehler + (alte Vorhersage − neue Vorhersage)
    const corr = Math.hypot(o.phys.x - server.x, o.phys.y - server.y);
    this.corrections.push(corr);
    if (this.corrections.length > 200) this.corrections.shift();
    if (corr > 5) this.diag.big.push({ at: Math.round(st.t % 100000), corr: Math.round(corr), speed: Math.round(Math.hypot(server.vx, server.vy)), spin: server.spinMs, srvSpeed: Math.round(Math.hypot(car.vx, car.vy)) });
    if (this.diag.big.length > 50) this.diag.big.shift();
    o.ex += o.phys.x - server.x;
    o.ey += o.phys.y - server.y;
    o.ea = wrapAngle(o.ea + wrapAngle(o.phys.angle - server.angle));
    if (Math.hypot(o.ex, o.ey) > 80 || Math.abs(o.ea) > 1.6) o.ex = o.ey = o.ea = 0;
    o.phys = server;
  }

  /**
   * Eigenes Kart einen Frame vorhersagen (nur Handy). Liefert true, wenn gerade ein Mini-Turbo gezündet wurde.
   */
  predict(inp: KartInput, dtMs: number): boolean {
    const o = this.own;
    const st = this.state;
    if (!o || !st || st.sub !== 'race') return false;
    const car = st.karts[o.id];
    if (!car || car.finished) return false;
    // Seit 1,5 s kein Stand (Verbindung weg): Der Server hält das Kart dann an – hier auch, statt allein weiterzufahren
    if (serverNow() - o.lastT > 1500) return false;
    const dt = Math.min(0.05, Math.max(0.001, dtMs / 1000));
    o.hist.push({ t: serverNow(), inp: { ...inp }, dt });
    if (o.hist.length > 120) o.hist.shift();
    const fired = stepKart(o.phys, inp, dt, this.track);
    // Korrektur-Offset abklingen lassen (~150 ms)
    const k = Math.exp(-dt / 0.15);
    o.ex *= k;
    o.ey *= k;
    o.ea *= k;
    return fired;
  }

  /** Vorhergesagter Zustand des eigenen Karts (für HUD/Funken) */
  get ownPhys(): KartPhys | null {
    return this.own?.phys ?? null;
  }

  private interp(id: string): { x: number; y: number; angle: number; vx: number; vy: number; car: KartCar } | null {
    const S = this.snaps;
    if (!S.length) return null;
    const rt = serverNow() - this.delay;
    let a = S[0];
    let b: Snap | null = null;
    for (let i = S.length - 1; i >= 0; i--) {
      if (S[i].t <= rt) {
        a = S[i];
        b = S[i + 1] ?? null;
        break;
      }
    }
    const ca = a.karts[id];
    if (!ca) return null;
    const cb = b?.karts[id];
    const racing = this.state?.sub === 'race';
    if (racing) this.diag.interp++;
    if (b && cb) {
      const f = Math.max(0, Math.min(1, (rt - a.t) / Math.max(1, b.t - a.t)));
      return { x: ca.x + (cb.x - ca.x) * f, y: ca.y + (cb.y - ca.y) * f, angle: ca.angle + wrapAngle(cb.angle - ca.angle) * f, vx: cb.vx, vy: cb.vy, car: cb };
    }
    // Kein neuerer Stand: kurz extrapolieren
    const last = S[S.length - 1];
    if (racing) this.diag.extrap++;
    if (racing && rt - last.t > EXTRAP_MAX) this.diag.stale++;
    const cl = last.karts[id] ?? ca;
    const ahead = Math.min(EXTRAP_MAX, Math.max(0, rt - last.t)) / 1000;
    const moving = this.state?.sub === 'race' ? 1 : 0;
    return { x: cl.x + cl.vx * ahead * moving, y: cl.y + cl.vy * ahead * moving, angle: cl.angle, vx: cl.vx, vy: cl.vy, car: cl };
  }

  /** Darstellungs-Zustand eines Karts (eigenes: Vorhersage, andere: Interpolation) */
  poseOf(id: string): KartPose | null {
    const st = this.state;
    if (!st) return null;
    const car = st.karts[id];
    if (!car) return null;
    const o = this.own;
    if (o && o.id === id && st.sub === 'race' && !car.finished && o.lastT) {
      const p = o.phys;
      return {
        id,
        x: p.x + o.ex,
        y: p.y + o.ey,
        angle: wrapAngle(p.angle + o.ea),
        speed: Math.hypot(p.vx, p.vy),
        drift: p.driftDir,
        charged: p.driftDir !== 0 && p.driftCharge >= KART.DRIFT_CHARGE_S,
        boost: p.boostMs > 0,
        spin: p.spinMs,
        offroad: p.offroad,
        finished: false,
        item: car.item,
        place: car.place,
        lap: car.lap,
      };
    }
    const i = this.interp(id);
    if (!i) return null;
    const c = i.car;
    const sm = this.smooth(id, i.x, i.y, i.vx, i.vy);
    return {
      id,
      x: sm.x,
      y: sm.y,
      angle: i.angle,
      speed: Math.hypot(i.vx, i.vy),
      drift: c.drift,
      charged: c.charged,
      boost: c.boost,
      spin: c.spin,
      offroad: c.offroad,
      finished: c.finished,
      item: c.item,
      place: c.place,
      lap: c.lap,
    };
  }

  /**
   * Andere Karts ohne Sprünge: Weicht die neue Lage um mehr als 1 px von „alte Lage + Tempo × Zeit“ ab (Stand kam spät,
   * Raten war vorbei, Funkloch zu Ende), wird der Sprung nicht gezeigt, sondern als Versatz über ~120 ms ausgeblendet –
   * wie bei der Korrektur des eigenen Karts. Über 40 px (Neustart am Streckenrand) wird gesprungen.
   */
  private smooth(id: string, x: number, y: number, vx: number, vy: number): { x: number; y: number } {
    const t = performance.now();
    const s = this.sm.get(id);
    if (!s) {
      this.sm.set(id, { x, y, ox: 0, oy: 0, at: t });
      return { x, y };
    }
    const dt = (t - s.at) / 1000;
    if (dt <= 0) return { x: x + s.ox, y: y + s.oy };
    if (dt < 0.2) {
      const rx = x - (s.x + vx * dt);
      const ry = y - (s.y + vy * dt);
      if (Math.hypot(rx, ry) > 1) {
        s.ox -= rx;
        s.oy -= ry;
      }
      const k = Math.exp(-dt / 0.12);
      s.ox *= k;
      s.oy *= k;
      if (Math.hypot(s.ox, s.oy) > 40) s.ox = s.oy = 0;
    } else s.ox = s.oy = 0;
    s.x = x;
    s.y = y;
    s.at = t;
    return { x: x + s.ox, y: y + s.oy };
  }

  /** Aktuelle Darstellungs-Verzögerung der anderen Karts (ms) */
  get interpDelay() {
    return this.delay;
  }

  /** Verzögerung einen Frame Richtung Ziel schieben: die Zeit der anderen Karts läuft dabei höchstens 30 % langsamer bzw. 10 % schneller */
  private glide() {
    const t = performance.now();
    const dt = this.delayAt ? Math.min(100, t - this.delayAt) : 0;
    this.delayAt = t;
    const d = this.delayTarget - this.delay;
    this.delay += d > 0 ? Math.min(d, dt * 0.3) : Math.max(d, -dt * 0.1);
  }

  /** Alle Karts (Reihenfolge wie im Stand) – einmal pro Frame */
  poses(): KartPose[] {
    const st = this.state;
    if (!st) return [];
    this.glide();
    const out: KartPose[] = [];
    for (const id of Object.keys(st.karts)) {
      const p = this.poseOf(id);
      if (p) out.push(p);
    }
    return out;
  }
}
