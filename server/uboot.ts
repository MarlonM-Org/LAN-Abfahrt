import type { MiniSnapshot, PrivateState } from '../shared/types';
import {
  UBOOT,
  type UbootContact,
  type UbootFx,
  type UbootMap,
  type UbootPrivFx,
  type UbootState,
  ubootAim,
  ubootMap,
  ubootNoise,
  ubootRockAt,
  ubootSpawns,
  wrapAngle,
} from '../shared/uboot';
import { type MiniCtx, type MiniGame, OFFLINE_OUT_MS, PRACTICE_RESPAWN_MS, Timers, asRecord, groupByScore, shuffle } from './minigame';
import { BetBook } from './spectator';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const deg = (rad: number) => Math.round((rad * 180) / Math.PI);

interface Contact {
  x: number;
  y: number;
  k: UbootContact['k'];
  at: number;
  life: number;
  e: number;
}

interface Boat {
  id: string;
  x: number;
  y: number;
  /** Kurs (rad), Drehrate (rad/s), Fahrt (Einheiten/s) */
  h: number;
  w: number;
  v: number;
  /** Stick */
  sx: number;
  sy: number;
  hp: number;
  alive: boolean;
  /** Verbindung weg: eingefroren + unverwundbar */
  away: boolean;
  torpAt: number;
  pingReadyAt: number;
  pingAt: number;
  /** Kurzer Lärm nach Abschuss/Zusammenstoß */
  loudUntil: number;
  loudLevel: number;
  lastBump: number;
  /** Lag schon im letzten Tick an Fels oder Rand */
  touching: boolean;
  kills: number;
  hits: number;
  sunkAt: number;
  sunkBy: string | null;
  /** Reihenfolge des Ausscheidens (0 = zuerst; gleichzeitig versenkt = gleiche Zahl) */
  deathRank: number;
  place: number | null;
  /** Private Sonar-Kontakte (nur dieses Boot sieht sie) */
  contacts: Contact[];
  fx: { seq: number; k: UbootPrivFx }[];
}

interface Torp {
  id: number;
  owner: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Zurückgelegte Strecke */
  d: number;
}

/**
 * U-Boot-Jagd: Alle fahren unsichtbar unter Wasser. Der TV zeigt nur die Oberfläche (Wellenringe über schnellen
 * Booten, Blasen von Torpedos, Explosionen, Wracks), jedes Handy ist ein Sonar-Schirm mit der eigenen Sicht
 * (`privateFor`). Lauschen: Wer schnell fährt, schießt oder irgendwo anstößt, ist laut und taucht bei den anderen als
 * ungenauer Blip auf. PING ortet alle in großem Umkreis genau, verrät aber den Pingenden. Torpedos laufen geradeaus
 * (Kurs, per Stick bis ±35° daneben), explodieren an Felsen, nahe an fremden Booten oder am Ende der Reichweite.
 * 2 Treffer = versenkt, das Wrack taucht an der Stelle auf. Wer zuletzt taucht, gewinnt; nach 2:30 zählen Rumpf,
 * versenkte Gegner und Treffer. Platzierung der Versenkten nach Reihenfolge. Letzte 40 s: Suchschiff ortet alle.
 * Aufwärmrunde (`ctx.practice`): kein Zeitlimit, kein Ende, Versenkte sind nach PRACTICE_RESPAWN_MS wieder da.
 */
export class UbootGame implements MiniGame {
  readonly kind = 'uboot' as const;
  private boats = new Map<string, Boat>();
  private torps: Torp[] = [];
  private torpSeq = 0;
  private fx: (UbootFx & { at: number })[] = [];
  private fxSeq = 0;
  private privSeq = 0;
  private sub: UbootState['sub'] = 'countdown';
  private deadline = 0;
  private playStart = 0;
  private seed: number;
  private map: UbootMap;
  private nextSonar = 0;
  private nextWake = 0;
  private nextBuoy = Infinity;
  private buoys = 0;
  private wrecks = new Map<string, { x: number; y: number; a: number; by: string | null }>();
  private winner: string | null = null;
  /** Für die Platzierung: Zeitpunkt des letzten Untergangs und wie viele verschiedene es gab */
  private lastDeathAt = -1;
  private deathIdx = -1;
  private bets = new BetBook();
  private timers = new Timers();
  /** Zufall (Tests können ihn festlegen) */
  rnd: () => number = Math.random;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    this.seed = 1 + Math.floor(Math.random() * 1e6);
    this.map = ubootMap(this.seed, ids.length);
    const spawns = ubootSpawns(this.map, ids.length);
    shuffle(ids).forEach((id, i) => {
      const sp = spawns[i];
      const h = Math.atan2(this.map.h / 2 - sp.y, this.map.w / 2 - sp.x);
      this.boats.set(id, {
        id, x: sp.x, y: sp.y, h, w: 0, v: 0, sx: 0, sy: 0, hp: UBOOT.HP, alive: true, away: false,
        torpAt: 0, pingReadyAt: 0, pingAt: -Infinity, loudUntil: 0, loudLevel: 0, lastBump: 0, touching: false,
        kills: 0, hits: 0, sunkAt: 0, sunkBy: null, deathRank: 0, place: null, contacts: [], fx: [],
      });
    });
    this.deadline = Date.now() + UBOOT.COUNTDOWN_MS;
    let last = Date.now();
    this.timers.every(UBOOT.TICK_MS, () => {
      const now = Date.now();
      this.tick(now, Math.min(0.1, (now - last) / 1000));
      last = now;
    });
    this.timers.later(UBOOT.COUNTDOWN_MS, () => this.start());
    this.ctx.onChange();
  }

  private start() {
    const now = Date.now();
    this.sub = 'play';
    this.playStart = now;
    // Aufwärmrunde: kein Zeitlimit, kein Suchschiff
    this.deadline = this.ctx.practice ? 0 : now + UBOOT.GAME_MS;
    this.nextSonar = now + 300;
    this.nextWake = now + UBOOT.WAKE_MS;
    this.nextBuoy = this.ctx.practice ? Infinity : now + UBOOT.GAME_MS - UBOOT.FINAL_MS;
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Spiellogik

  private tick(now: number, dt: number) {
    if (this.sub !== 'play') return;
    // Verbindung weg (nach der 3-s-Gnadenfrist): eingefroren + unverwundbar, nach 15 s versenkt
    for (const b of this.boats.values()) {
      b.away = b.alive && !this.ctx.isConnected(b.id);
      if (b.away) {
        b.v = b.w = 0;
        if ((this.ctx.offlineMs?.(b.id) ?? 0) >= OFFLINE_OUT_MS) this.sink(b, null, now);
      }
    }
    const live = [...this.boats.values()].filter((b) => b.alive);
    for (const b of live) if (!b.away) this.steer(b, dt, now);
    this.separate(live, now);
    this.moveTorps(dt, now);
    if (now >= this.nextSonar) {
      this.nextSonar = Math.max(now, this.nextSonar + UBOOT.SONAR_MS);
      this.listen(now);
    }
    if (now >= this.nextWake) {
      this.nextWake = Math.max(now, this.nextWake + UBOOT.WAKE_MS);
      this.wakes();
    }
    if (now >= this.nextBuoy) {
      this.nextBuoy += UBOOT.BUOY_EVERY_MS;
      this.buoy(now);
    }
    this.prune(now);
    if (!this.ctx.practice) {
      const alive = this.aliveIds().length;
      if ((this.ids.length > 1 && alive <= 1) || alive === 0 || now >= this.deadline) return this.end();
    }
    this.ctx.onChange();
  }

  /** Sehr träge: Stick = Wunschkurs + Wunschfahrt; Kurs dreht mit Dreh-Trägheit, Fahrt nimmt langsam zu und ab */
  private steer(b: Boat, dt: number, now: number) {
    const m = Math.min(1, Math.hypot(b.sx, b.sy));
    let err = 0;
    let targetV = 0;
    if (m > 0.2) {
      err = wrapAngle(Math.atan2(b.sy, b.sx) - b.h);
      // Beim harten Wenden langsamer (aber nie ganz stehen bleiben)
      targetV = m * UBOOT.MAX_SPEED * (0.35 + 0.65 * Math.max(0, Math.cos(err)));
    }
    const turnMax = UBOOT.TURN_SLOW + (UBOOT.TURN - UBOOT.TURN_SLOW) * (b.v / UBOOT.MAX_SPEED);
    const targetW = clamp(err * 1.8, -turnMax, turnMax);
    b.w += clamp(targetW - b.w, -UBOOT.TURN_ACC * dt, UBOOT.TURN_ACC * dt);
    b.h = wrapAngle(b.h + b.w * dt);
    b.v = clamp(b.v + clamp(targetV - b.v, -UBOOT.DECEL * dt, UBOOT.ACCEL * dt), 0, UBOOT.MAX_SPEED);
    b.x += Math.cos(b.h) * b.v * dt;
    b.y += Math.sin(b.h) * b.v * dt;
    // Rand und Felsen: hinausschieben; die Fahrt bricht nur so weit ein, wie man frontal draufzu fuhr
    // (streift man schräg, rutscht man daran entlang)
    const R = UBOOT.R;
    const hx = Math.cos(b.h);
    const hy = Math.sin(b.h);
    let into = 0;
    if (b.x < R || b.x > this.map.w - R) {
      into = Math.max(into, b.x < R ? -hx : hx);
      b.x = clamp(b.x, R, this.map.w - R);
    }
    if (b.y < R || b.y > this.map.h - R) {
      into = Math.max(into, b.y < R ? -hy : hy);
      b.y = clamp(b.y, R, this.map.h - R);
    }
    for (const k of this.map.rocks) {
      const dx = b.x - k.x;
      const dy = b.y - k.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const min = k.r + R;
      if (d >= min) continue;
      const nx = dx / d;
      const ny = dy / d;
      b.x = k.x + nx * min;
      b.y = k.y + ny * min;
      into = Math.max(into, -(hx * nx + hy * ny));
    }
    if (into > 0.15) {
      // Aufprall (erster Kontakt): Rumms und Fahrt weg; danach drückt der Antrieb nur noch gedrosselt dagegen
      if (!b.touching) {
        if (into > 0.5 && b.v > UBOOT.MAX_SPEED * 0.3) this.bump(b, now);
        b.v *= 1 - 0.6 * into;
      }
      b.v = Math.min(b.v, UBOOT.MAX_SPEED * (1.1 - into));
    }
    b.touching = into > 0.15;
  }

  /** Boote stoßen sich ab (eingefrorene bleiben stehen) */
  private separate(live: Boat[], now: number) {
    const R2 = UBOOT.R * 2;
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= R2) continue;
        if (d < 0.001) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        const over = R2 - d;
        const wa = a.away ? 0 : b.away ? 1 : 0.5;
        a.x -= nx * over * wa;
        a.y -= ny * over * wa;
        b.x += nx * over * (1 - wa);
        b.y += ny * over * (1 - wa);
        if (Math.abs(a.v - b.v) > 4 || a.v + b.v > UBOOT.MAX_SPEED * 0.5) {
          for (const x of [a, b]) if (!x.away) this.bump(x, now);
        }
        a.v *= 0.6;
        b.v *= 0.6;
      }
    }
  }

  /** Rumms: kurz laut, an der Oberfläche ein kleiner Ring */
  private bump(b: Boat, now: number) {
    b.loudLevel = now < b.loudUntil ? Math.max(b.loudLevel, 0.8) : 0.8;
    b.loudUntil = Math.max(b.loudUntil, now + UBOOT.BUMP_LOUD_MS);
    if (now - b.lastBump < 600) return;
    b.lastBump = now;
    const j = this.jitter(b.x, b.y, 6);
    this.pushFx('bump', j.x, j.y, 0.6);
  }

  /** Lärm jetzt (0…1): Fahrt oder kurzer Lärm nach Abschuss/Rumms */
  private loud(b: Boat, now: number) {
    return Math.max(ubootNoise(b.v), now < b.loudUntil ? b.loudLevel : 0);
  }

  private moveTorps(dt: number, now: number) {
    const keep: Torp[] = [];
    const step = (UBOOT.TORP_SPEED * dt) / 2;
    for (const t of this.torps) {
      let boom = false;
      for (let s = 0; s < 2 && !boom; s++) {
        t.x += t.dx * step;
        t.y += t.dy * step;
        t.d += step;
        if (t.x < 0 || t.y < 0 || t.x > this.map.w || t.y > this.map.h) {
          t.x = clamp(t.x, 0, this.map.w);
          t.y = clamp(t.y, 0, this.map.h);
          boom = true;
        } else if (ubootRockAt(this.map, t.x, t.y, 1)) boom = true;
        else if (t.d >= UBOOT.TORP_ARM && [...this.boats.values()].some((b) => b.alive && !b.away && b.id !== t.owner && Math.hypot(b.x - t.x, b.y - t.y) < UBOOT.TORP_FUSE)) boom = true;
        else if (t.d >= UBOOT.TORP_RANGE) boom = true;
      }
      if (boom) this.explode(t, now);
      else keep.push(t);
    }
    this.torps = keep;
  }

  private explode(t: Torp, now: number) {
    const victims = [...this.boats.values()].filter((b) => b.alive && !b.away && b.id !== t.owner && Math.hypot(b.x - t.x, b.y - t.y) <= UBOOT.BLAST_R);
    let sunk = 0;
    for (const v of victims) if (this.damage(v, t.owner, now)) sunk++;
    this.pushFx('boom', t.x, t.y, victims.length ? 1 : 0);
    const owner = this.boats.get(t.owner);
    if (owner && victims.length > sunk) this.privFx(owner, 'treffer');
    else if (owner && !victims.length) this.privFx(owner, 'daneben');
    // Die Explosion hört jeder in der Nähe (genau)
    for (const b of this.boats.values()) {
      if (b.alive && Math.hypot(b.x - t.x, b.y - t.y) <= UBOOT.VIEW) this.addContact(b, t.x, t.y, 'boom', 1500, 0, now);
    }
  }

  /** Ein Rumpfpunkt weniger – true, wenn das Boot damit versenkt ist */
  private damage(v: Boat, by: string, now: number): boolean {
    v.hp -= 1;
    this.privFx(v, 'hit');
    const k = this.boats.get(by);
    if (k && k !== v) k.hits += 1;
    if (v.hp > 0) return false;
    this.sink(v, by, now);
    return true;
  }

  private sink(b: Boat, by: string | null, now: number) {
    if (!b.alive) return;
    if (now !== this.lastDeathAt) {
      this.lastDeathAt = now;
      this.deathIdx += 1;
    }
    Object.assign(b, { alive: false, away: false, v: 0, w: 0, sx: 0, sy: 0, hp: 0, sunkAt: now, sunkBy: by, deathRank: this.deathIdx });
    this.wrecks.set(b.id, { x: r1(b.x), y: r1(b.y), a: deg(b.h), by });
    this.pushFx('sink', b.x, b.y, 1);
    const k = by ? this.boats.get(by) : undefined;
    if (k && k !== b) {
      k.kills += 1;
      this.privFx(k, 'versenkt');
      this.ctx.log?.('ko', { p: k.id, o: b.id });
    }
    if (this.ctx.practice) this.timers.later(PRACTICE_RESPAWN_MS, () => this.respawn(b.id));
  }

  /** Aufwärmrunde: wieder abtauchen – möglichst weit weg von den anderen */
  private respawn(id: string) {
    const b = this.boats.get(id);
    if (!b || b.alive || this.sub !== 'play' || this.ctx.isGone?.(id)) return;
    if (!this.ctx.isConnected(id)) return void this.timers.later(1000, () => this.respawn(id));
    const others = [...this.boats.values()].filter((o) => o.alive);
    const sp = ubootSpawns(this.map, 1, this.rnd, others)[0];
    const now = Date.now();
    Object.assign(b, {
      x: sp.x, y: sp.y, h: Math.atan2(this.map.h / 2 - sp.y, this.map.w / 2 - sp.x), w: 0, v: 0, hp: UBOOT.HP, alive: true, away: false,
      torpAt: now + 1000, loudUntil: 0, contacts: [], sunkBy: null,
    });
    this.wrecks.delete(id);
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Sonar

  /** Lauschen: laute Boote (schnell, Abschuss, Rumms) tauchen in Hörweite als ungenauer Blip auf; ganz nah auch leise */
  private listen(now: number) {
    const live = [...this.boats.values()].filter((b) => b.alive);
    for (const a of live) {
      if (a.away) continue;
      for (const b of live) {
        if (b === a || b.away) continue;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const L = this.loud(b, now);
        if (L > 0 && d < UBOOT.HEAR_MIN + L * (UBOOT.HEAR_MAX - UBOOT.HEAR_MIN) && this.rnd() < 0.35 + 0.65 * L) {
          const e = 4 + (16 * d) / UBOOT.HEAR_MAX;
          const j = this.jitter(b.x, b.y, e);
          this.addContact(a, j.x, j.y, 'noise', UBOOT.BLIP_MS, e, now);
        } else if (d < UBOOT.NEAR && this.rnd() < 0.4) {
          const j = this.jitter(b.x, b.y, 10);
          this.addContact(a, j.x, j.y, 'near', UBOOT.BLIP_MS, 10, now);
        }
      }
    }
  }

  /** Oberfläche: über schnellen Booten ab und zu ein Wellenring – nur ungefähr an der Stelle */
  private wakes() {
    for (const b of this.boats.values()) {
      if (!b.alive || b.away) continue;
      const L = ubootNoise(b.v);
      if (L < UBOOT.WAKE_MIN || this.rnd() > 0.5 + 0.5 * L) continue;
      const j = this.jitter(b.x, b.y, UBOOT.WAKE_JITTER);
      this.pushFx('wake', j.x, j.y, Math.round(L * 100) / 100);
    }
  }

  /** Schlussphase: das Suchschiff ortet jedes Boot für alle (ungenau) */
  private buoy(now: number) {
    this.buoys += 1;
    const live = [...this.boats.values()].filter((b) => b.alive);
    for (const a of live) {
      this.privFx(a, 'suchschiff');
      for (const b of live) {
        if (b === a) continue;
        const j = this.jitter(b.x, b.y, UBOOT.BUOY_E);
        this.addContact(a, j.x, j.y, 'buoy', 3500, UBOOT.BUOY_E, now);
      }
    }
  }

  private addContact(b: Boat, x: number, y: number, k: Contact['k'], life: number, e: number, now: number) {
    b.contacts.push({ x, y, k, at: now, life, e });
    if (b.contacts.length > 48) b.contacts.shift();
  }

  private jitter(x: number, y: number, e: number) {
    const a = this.rnd() * Math.PI * 2;
    const r = e * Math.sqrt(this.rnd());
    return { x: clamp(x + Math.cos(a) * r, 0, this.map.w), y: clamp(y + Math.sin(a) * r, 0, this.map.h) };
  }

  private prune(now: number) {
    for (const b of this.boats.values()) if (b.contacts.length && now - b.contacts[0].at > 1000) b.contacts = b.contacts.filter((c) => now - c.at < c.life);
    if (this.fx.length && now - this.fx[0].at > UBOOT.FX_MS) this.fx = this.fx.filter((f) => now - f.at <= UBOOT.FX_MS);
  }

  private pushFx(k: UbootFx['k'], x: number, y: number, s: number) {
    this.fx.push({ seq: ++this.fxSeq, k, x: r1(x), y: r1(y), s, at: Date.now() });
    if (this.fx.length > 32) this.fx.shift();
  }

  private privFx(b: Boat, k: UbootPrivFx) {
    b.fx.push({ seq: ++this.privSeq, k });
    if (b.fx.length > 6) b.fx.shift();
  }

  // ---------------------------------------------------------------- Waffen

  private fire(b: Boat, now: number) {
    if (this.sub !== 'play' || !b.alive || b.away || now < b.torpAt) return;
    const a = ubootAim(b.h, b.sx, b.sy);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    this.torps.push({ id: ++this.torpSeq, owner: b.id, x: b.x + dx * (UBOOT.R + 2), y: b.y + dy * (UBOOT.R + 2), dx, dy, d: 0 });
    b.torpAt = now + UBOOT.TORP_RELOAD_MS;
    // Abschuss ist laut
    b.loudUntil = now + UBOOT.LAUNCH_LOUD_MS;
    b.loudLevel = 1;
    const j = this.jitter(b.x, b.y, 5);
    this.pushFx('launch', j.x, j.y, 0.5);
    this.ctx.onChange();
  }

  /** Aktives Sonar: alle Boote im Umkreis genau orten – dafür hört jeder den Pingenden */
  private ping(b: Boat, now: number) {
    if (this.sub !== 'play' || !b.alive || b.away || now < b.pingReadyAt) return;
    b.pingReadyAt = now + UBOOT.PING_CD_MS;
    b.pingAt = now;
    for (const o of this.boats.values()) {
      if (o === b || !o.alive) continue;
      if (Math.hypot(o.x - b.x, o.y - b.y) <= UBOOT.PING_RANGE) {
        this.addContact(b, o.x, o.y, 'ping', UBOOT.PING_MS, 2, now);
        this.privFx(o, 'geortet');
      }
      const j = this.jitter(b.x, b.y, 4);
      this.addContact(o, j.x, j.y, 'pinger', UBOOT.PINGER_MS, 4, now);
    }
    const j = this.jitter(b.x, b.y, 3);
    this.pushFx('ping', j.x, j.y, 1);
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Ende

  private aliveIds() {
    return [...this.boats.values()].filter((b) => b.alive).map((b) => b.id);
  }

  private end() {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.timers.clear();
    this.torps = [];
    const score = (id: string) => {
      const b = this.boats.get(id)!;
      // Versenkte nach Reihenfolge (früher = weiter hinten, gleichzeitig = gleicher Platz), Überlebende davor.
      // Ganze Schritte, damit ein richtiger Tipp (Wett-Bonus +1) genau einen Platz wert ist
      if (!b.alive) return b.deathRank;
      return 1e9 + b.hp * 1e6 + b.kills * 1e3 + b.hits;
    };
    const plain = groupByScore(this.ids, score);
    this.bets.resolve(plain[0]?.length === 1 ? plain[0][0] : null);
    const groups = this.bets.rank(this.ids, score);
    groups.forEach((g, gi) => g.forEach((id) => (this.boats.get(id)!.place = gi + 1)));
    this.winner = groups[0]?.length === 1 ? groups[0][0] : null;
    this.ctx.onChange();
    const timeUp = this.aliveIds().length > 1;
    const shots = (n: number) => (n === 1 ? '1 Abschuss' : `${n} Abschüsse`);
    this.timers.later(UBOOT.END_MS, () =>
      this.ctx.finish({
        groups,
        details: Object.fromEntries(
          this.ids.map((id) => {
            const b = this.boats.get(id)!;
            const base = b.alive ? `überlebt ${b.hp}/${UBOOT.HP}` : 'gesunken';
            return [id, `${base} · ${shots(b.kills)} · ${b.hits} Treffer${this.bets.detail(id)}`];
          }),
        ),
        subtitle: this.winner
          ? `${this.ctx.nameOf(this.winner)} beherrscht die Tiefe!`
          : timeUp
            ? 'Zeit um! Mehr Rumpf und Treffer gewinnen.'
            : 'Alle versenkt – Unentschieden!',
      }),
    );
  }

  // ---------------------------------------------------------------- Eingaben

  input(id: string, action: string, payload: unknown) {
    const b = this.boats.get(id);
    if (!b) return;
    const now = Date.now();
    if (action === 'bet') {
      if (this.bets.place(id, payload, this.ids, this.aliveIds(), this.sub === 'play' && !this.ctx.practice)) this.ctx.onChange();
      return;
    }
    if (action === 'stick') {
      const pl = asRecord(payload);
      let x = clamp(Number(pl.x) || 0, -1, 1);
      let y = clamp(Number(pl.y) || 0, -1, 1);
      const l = Math.hypot(x, y);
      if (l > 1) {
        x /= l;
        y /= l;
      }
      b.sx = x;
      b.sy = y;
    } else if (action === 'torpedo') this.fire(b, now);
    else if (action === 'ping') this.ping(b, now);
  }

  playerDisconnected(id: string) {
    const b = this.boats.get(id);
    if (!b) return;
    b.sx = b.sy = 0;
    // Nur wer entfernt wurde, ist sofort raus – sonst eingefroren (siehe tick), bis er zurück ist oder 15 s um sind
    if (this.sub === 'play' && this.ctx.isGone?.(id)) this.sink(b, null, Date.now());
  }

  // ---------------------------------------------------------------- Zustand

  /** Öffentlich (TV, alle Handys): keine Positionen von U-Booten – nur Oberflächen-Ereignisse und Wracks */
  snapshot(): MiniSnapshot {
    const now = Date.now();
    return {
      kind: 'uboot',
      state: {
        sub: this.sub,
        t: now,
        endsIn: Math.max(0, this.deadline - now),
        seed: this.seed,
        n: this.ids.length,
        final: !this.ctx.practice && this.sub === 'play' && now >= this.playStart + UBOOT.GAME_MS - UBOOT.FINAL_MS,
        buoys: this.buoys,
        players: Object.fromEntries(
          [...this.boats.values()].map((b) => [b.id, { alive: b.alive, hp: b.hp, kills: b.kills, hits: b.hits, place: b.place, ...(b.away ? { away: true } : {}) }]),
        ),
        torps: this.torps.map((t) => ({ id: t.id, x: r1(t.x), y: r1(t.y), a: deg(Math.atan2(t.dy, t.dx)) })),
        fx: this.fx.map(({ seq, k, x, y, s }) => ({ seq, k, x, y, s })),
        wrecks: [...this.wrecks.entries()].map(([id, w]) => ({ id, ...w })),
        ...(this.sub === 'over'
          ? { reveal: [...this.boats.values()].filter((b) => b.alive).map((b) => ({ id: b.id, x: r1(b.x), y: r1(b.y), a: deg(b.h) })) }
          : {}),
        winner: this.winner,
        spectator: this.bets.info(this.aliveIds(), 1, this.sub === 'play' && !this.ctx.practice, this.sub === 'over' ? this.winner : undefined),
      },
    };
  }

  /** Nur für den einen Spieler: eigenes Boot, Sonar-Kontakte, Torpedos in Hörweite, Rückmeldungen */
  privateFor(id: string): PrivateState {
    const b = this.boats.get(id);
    if (!b) return null;
    const now = Date.now();
    const contacts = b.alive
      ? b.contacts.filter((c) => now - c.at < c.life).map((c) => ({ x: r1(c.x), y: r1(c.y), k: c.k, age: now - c.at, life: c.life, e: Math.round(c.e) }))
      : [];
    const torps = b.alive
      ? this.torps
          .filter((t) => t.owner === id || Math.hypot(t.x - b.x, t.y - b.y) <= UBOOT.TORP_HEAR)
          .map((t) => ({ x: r1(t.x), y: r1(t.y), a: deg(Math.atan2(t.dy, t.dx)), own: t.owner === id }))
      : [];
    return {
      kind: 'uboot',
      state: {
        alive: b.alive,
        hp: b.hp,
        x: r1(b.x),
        y: r1(b.y),
        h: deg(b.h),
        v: Math.round((b.v / UBOOT.MAX_SPEED) * 100) / 100,
        noise: Math.round(this.loud(b, now) * 100) / 100,
        torp: Math.max(0, b.torpAt - now),
        ping: Math.max(0, b.pingReadyAt - now),
        pingAge: now - b.pingAt < 3000 ? now - b.pingAt : -1,
        contacts,
        torps,
        fx: b.fx,
        ...(b.away ? { away: true } : {}),
        ...(!b.alive ? { sunkBy: b.sunkBy } : {}),
      },
    };
  }

  dispose() {
    this.timers.clear();
  }
}
