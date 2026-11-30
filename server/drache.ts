import type { MiniSnapshot, Team } from '../shared/types';
import { TEAM_INFO } from '../shared/flunky';
import {
  DRACHE,
  type DracheBeat,
  type DracheBoat,
  type DracheCmd,
  type DracheCmdKind,
  type DracheGrade,
  type DrachePlayer,
  type DracheState,
  drGrade,
  drPeriod,
  drQuality,
  drSeconds,
  drTeamBeat,
  drWindow,
} from '../shared/drache';
import { type MiniCtx, type MiniGame, Timers, asRecord, splitTeams } from './minigame';
import { ladeVersatz } from './rhythmusVersatz';

const TEAMS: Team[] = ['A', 'B'];
const other = (t: Team): Team => (t === 'A' ? 'B' : 'A');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r2 = (v: number) => Math.round(v * 100) / 100;

interface P {
  id: string;
  t: Team;
  seat: number;
  n: number;
  g: DracheGrade | null;
  hit: number;
  beats: number;
  lastT: number;
  off: boolean;
}

interface Boat {
  x: number;
  v: number;
  sync: number;
  takt: number;
  fin: number | null;
  n: number;
  bi: number;
  bs: number;
}

/** Schläge eines Spielers in einem Takt: bester (Güte, Zeit), Anzahl, schon gebremst (RUHE) */
interface Entry {
  q: number;
  t: number;
  count: number;
  brake: boolean;
}

/**
 * Drachenboot: Team Gelb gegen Team Blau, je ein Boot. Der Server schlägt die Trommel (Schläge mit Serverzeit,
 * `LOOKAHEAD_MS` im Voraus im Snapshot – TV spielt den Ton, Handys zeigen den Takt, Bots planen), nimmt Paddelschläge
 * mit Zeitstempel (Serverzeit, vom Handy umgerechnet) an und wertet jeden Takt nach Ablauf seines Fensters
 * (`drTeamBeat`: Takt-Anteil pro Kopf × Sync-Bonus → Schub). Kommandos des Trommlers: SPURT (schnellerer Takt),
 * RUHE (Trommel schweigt, Paddeln bremst), ENDSPURT ab 80 % der Strecke. Wer zuerst mit dem Bug über die Linie
 * kommt, gewinnt (Zielzeit auf die ms interpoliert, Fotofinish); nach `RACE_MS` entscheidet die Strecke.
 * Aufwärmrunde (`ctx.practice`): kein Countdown, keine Ziellinie, kein Zeitlimit, kein Ende.
 */
export class DracheGame implements MiniGame {
  readonly kind = 'drache' as const;
  private sub: DracheState['sub'];
  private deadline = 0;
  private ps = new Map<string, P>();
  private boats: Record<Team, Boat>;
  private beats: DracheBeat[] = [];
  /** Takte, die schon gewertet sind (alles bis einschließlich) */
  private closedTo = -1;
  private nextIdx = 0;
  private nextAt = 0;
  private entries = new Map<number, Map<string, Entry>>();
  private cmd: DracheCmd | null = null;
  private cmdSeq = 0;
  private nextCmdAt = Infinity;
  private lastCmd: DracheCmdKind | null = null;
  private endspurt = false;
  private t0: number;
  private readonly len: number;
  private readonly shift: number;
  private winner: Team | 'draw' | null = null;
  private photo: DracheState['photo'] = null;
  private firstFinAt = 0;
  private lastTick = 0;
  private timers = new Timers();
  /** Zufall (Tests können ihn festlegen) */
  rnd: () => number = Math.random;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    // Vom Spielbrett vorgegebene Teams, sonst die Aufteilung der Aufwärmrunde bzw. zufällig
    const split = splitTeams(ids, ctx.teams ?? ctx.warmTeams);
    for (const t of TEAMS) split[t].forEach((id, seat) => this.ps.set(id, { id, t, seat, n: 0, g: null, hit: 0, beats: 0, lastT: -Infinity, off: false }));
    const boat = (): Boat => ({ x: 0, v: 0, sync: 0, takt: 0, fin: null, n: 0, bi: -1, bs: 0 });
    this.boats = { A: boat(), B: boat() };
    // Gewertet wird um den Ton-Versatz des TVs verschoben (Soundcheck aus dem Gespräch, sonst ein üblicher Wert)
    this.shift = Math.round(clamp(ladeVersatz()?.versatz ?? DRACHE.SHIFT_DEFAULT, DRACHE.SHIFT_MIN, DRACHE.SHIFT_MAX));
    this.len = ctx.practice ? 0 : DRACHE.LENGTH;
    const now = Date.now();
    if (ctx.practice) {
      // Aufwärmrunde: gleich los, ohne 3-2-1
      this.sub = 'race';
      this.t0 = now + DRACHE.PRACTICE_LEAD_MS;
      this.deadline = 0;
    } else {
      this.sub = 'countdown';
      this.t0 = now + DRACHE.COUNTDOWN_MS;
      this.deadline = this.t0;
    }
    this.nextAt = this.t0;
    this.nextCmdAt = this.t0 + this.between(DRACHE.CMD_FIRST_MS);
    this.genBeats(now);
    this.lastTick = now;
    this.timers.every(DRACHE.TICK_MS, () => {
      const t = Date.now();
      this.tick(t, Math.min(0.1, (t - this.lastTick) / 1000));
      this.lastTick = t;
    });
    this.ctx.onChange();
  }

  private between([a, b]: [number, number]) {
    return a + this.rnd() * (b - a);
  }

  // ---------------------------------------------------------------- Trommel

  /** Schläge bis `now + LOOKAHEAD_MS` erzeugen – Art nach Kommando bzw. Endspurt */
  private genBeats(now: number) {
    // Schon im Countdown kennen alle die ersten Schläge (Takt-Leiste am TV, Ring am Handy)
    while (this.nextAt <= Math.max(now, this.t0) + DRACHE.LOOKAHEAD_MS) {
      const i = this.nextIdx++;
      const c = this.cmd;
      const inCmd = !!c && i >= c.from && (c.to < 0 || i <= c.to);
      const k: DracheBeat['k'] = this.endspurt && !(inCmd && c!.k === 'ruhe') ? 'f' : inCmd ? (c!.k === 'ruhe' ? 'r' : 'f') : 'n';
      this.beats.push({ i, at: Math.round(this.nextAt), k });
      this.nextAt += drPeriod(k);
    }
    // Alte Schläge (gewertet und aus dem Snapshot-Fenster) vergessen
    while (this.beats.length > 2 && this.beats[0].i < this.closedTo - 1 && this.beats[0].at < now - DRACHE.KEEP_MS - 1000) {
      this.entries.delete(this.beats[0].i);
      this.beats.shift();
    }
  }

  /** Kommando des Trommlers: gilt ab dem nächsten noch nicht erzeugten Schlag (≈ 3 s Vorlauf = Ansage) */
  private commands(now: number) {
    if (this.cmd && (this.cmd.to < 0 || this.cmd.to >= this.nextIdx)) return;
    if (this.cmd && this.beats.some((b) => b.i === this.cmd!.to && b.at > now)) return;
    if (!this.ctx.practice && !this.endspurt && this.leadShare() >= DRACHE.END_AT) {
      this.endspurt = true;
      this.cmd = { k: 'end', seq: ++this.cmdSeq, from: this.nextIdx, to: -1 };
      return;
    }
    if (this.endspurt || now < this.nextCmdAt) return;
    // Meist abwechselnd SPURT und RUHE, ab und zu zweimal dasselbe
    const k: DracheCmdKind = this.lastCmd === null ? (this.rnd() < 0.6 ? 'spurt' : 'ruhe') : this.rnd() < 0.75 ? (this.lastCmd === 'spurt' ? 'ruhe' : 'spurt') : this.lastCmd;
    const n = k === 'spurt' ? DRACHE.SPURT_BEATS : DRACHE.RUHE_BEATS;
    this.cmd = { k, seq: ++this.cmdSeq, from: this.nextIdx, to: this.nextIdx + n - 1 };
    this.lastCmd = k;
    this.nextCmdAt = now + this.between(DRACHE.CMD_GAP_MS);
  }

  private leadShare() {
    return this.len ? Math.max(this.boats.A.x, this.boats.B.x) / this.len : 0;
  }

  // ---------------------------------------------------------------- Ablauf

  private tick(now: number, dt: number) {
    if (this.sub === 'over') return;
    for (const p of this.ps.values()) p.off = !this.ctx.isConnected(p.id) || !!this.ctx.isGone?.(p.id);
    for (const t of TEAMS) this.boats[t].n = this.active(t).length;
    if (this.sub === 'countdown' && now >= this.deadline) {
      this.sub = 'race';
      this.deadline = this.ctx.practice ? 0 : this.t0 + DRACHE.RACE_MS;
    }
    if (this.sub === 'race') {
      this.commands(now);
      this.closeBeats(now);
      this.physics(now, dt);
      if (!this.ctx.practice) {
        const fins = TEAMS.filter((t) => this.boats[t].fin !== null);
        if (fins.length === 2 || (fins.length && now >= this.firstFinAt + DRACHE.AFTER_FINISH_MS) || now >= this.t0 + DRACHE.RACE_MS) return this.end(now);
      }
    }
    this.genBeats(now);
    this.ctx.onChange();
  }

  private active(t: Team) {
    return [...this.ps.values()].filter((p) => p.t === t && !p.off);
  }

  /** Takte werten, deren Fenster (+ Netz-Puffer) vorbei ist */
  private closeBeats(now: number) {
    for (let k = 0; k < this.beats.length; k++) {
      const b = this.beats[k];
      if (b.i <= this.closedTo) continue;
      if (k + 1 >= this.beats.length) break;
      const w = drWindow(this.beats, k, this.shift);
      if (now < w.to + DRACHE.NET_GRACE_MS) break;
      this.closedTo = b.i;
      if (b.at < this.t0) continue;
      this.scoreBeat(b);
    }
  }

  private scoreBeat(b: DracheBeat) {
    const es = this.entries.get(b.i) ?? new Map<string, Entry>();
    for (const t of TEAMS) {
      const boat = this.boats[t];
      const team = [...this.ps.values()].filter((p) => p.t === t);
      const act = team.filter((p) => !p.off);
      if (b.k === 'r') continue;
      const strokes: { q: number; t: number }[] = [];
      for (const p of team) {
        const e = es.get(p.id);
        if (!p.off) p.beats++;
        if (!e) continue;
        const q = e.count >= DRACHE.SPAM_COUNT ? e.q * DRACHE.SPAM_Q : e.q;
        strokes.push({ q, t: e.t });
        if (q >= DRACHE.GOOD_Q) p.hit++;
      }
      // Kraft pro Kopf: geteilt durch alle aktiven Paddler (wer gerade weg ist, zählt nicht – wer trotzdem paddelt, schon)
      const n = Math.max(act.length, strokes.length);
      const r = drTeamBeat(strokes, n);
      boat.v = Math.min(DRACHE.MAX_V, boat.v + DRACHE.IMPULSE * r.thrust);
      boat.sync += (r.sync * 100 - boat.sync) * DRACHE.EMA;
      boat.takt += (r.takt * 100 - boat.takt) * DRACHE.EMA;
      boat.bi = b.i;
      boat.bs = Math.round(r.sync * 100);
    }
  }

  private physics(now: number, dt: number) {
    const prev = { A: this.boats.A.x, B: this.boats.B.x };
    for (const t of TEAMS) {
      const b = this.boats[t];
      if (now < this.t0) continue;
      b.v = Math.max(0, b.v - (b.v * DRACHE.DRAG + DRACHE.DRAG_C) * dt);
      b.x += b.v * dt;
    }
    if (!this.len) return;
    // Zieleinlauf: Zeitpunkt auf die ms genau zwischen zwei Ticks interpolieren
    const cross: { t: Team; f: number }[] = [];
    for (const t of TEAMS) {
      const b = this.boats[t];
      if (b.fin !== null || b.x < this.len) continue;
      const f = b.x > prev[t] ? clamp((this.len - prev[t]) / (b.x - prev[t]), 0, 1) : 1;
      cross.push({ t, f });
    }
    cross.sort((a, b) => a.f - b.f);
    for (const c of cross) {
      const at = now - dt * 1000 * (1 - c.f);
      this.boats[c.t].fin = Math.max(0, Math.round(at - this.t0));
      if (this.winner === null) {
        // Erster im Ziel: Fotofinish-Bild = beide Bug-Positionen in diesem Moment
        const o = other(c.t);
        const ox = prev[o] + (this.boats[o].x - prev[o]) * c.f;
        this.photo = { A: 0, B: 0, ms: -1, [c.t]: r2(this.len), [o]: r2(Math.min(this.len, ox)) } as DracheState['photo'];
        this.firstFinAt = now;
        this.winner = c.t;
        // Gleichzeitig (auf die ms) = totes Rennen
        const same = cross.find((x) => x.t === o);
        if (same && Math.round(now - dt * 1000 * (1 - same.f) - this.t0) === this.boats[c.t].fin) this.winner = 'draw';
      }
    }
    if (this.photo && this.boats.A.fin !== null && this.boats.B.fin !== null) this.photo.ms = Math.abs(this.boats.A.fin - this.boats.B.fin);
  }

  // ---------------------------------------------------------------- Eingaben

  input(id: string, action: string, payload: unknown) {
    if (action !== 'stroke') return;
    const p = this.ps.get(id);
    // Im Countdown darf schon probegepaddelt werden (bewegt die Figur, zählt aber nicht – kein Fehlstart)
    if (!p || this.sub === 'over') return;
    const now = Date.now();
    // Zeitstempel vom Handy (Serverzeit) – unplausibel (Uhr noch nicht abgeglichen) → Ankunftszeit
    let t = Number(asRecord(payload).t);
    if (!Number.isFinite(t) || t < now - DRACHE.STAMP_PAST_MS || t > now + DRACHE.STAMP_FUTURE_MS) t = now - 40;
    p.n++;
    p.lastT = t;
    const k = this.beats.findIndex((b, idx) => {
      if (b.i <= this.closedTo || idx + 1 >= this.beats.length) return false;
      const w = drWindow(this.beats, idx, this.shift);
      return t >= w.from && t < w.to;
    });
    if (k < 0) {
      p.g = null;
      this.ctx.onChange();
      return;
    }
    const b = this.beats[k];
    if (b.at < this.t0) {
      // Vor dem Start gepaddelt: zählt nicht (kein Fehlstart)
      p.g = null;
      this.ctx.onChange();
      return;
    }
    const w = drWindow(this.beats, k, this.shift);
    let es = this.entries.get(b.i);
    if (!es) this.entries.set(b.i, (es = new Map()));
    const e = es.get(id) ?? { q: 0, t, count: 0, brake: false };
    es.set(id, e);
    e.count++;
    if (b.k === 'r') {
      // RUHE: wer paddelt, bremst sein Boot (einmal pro Takt, Kraft pro Kopf)
      if (!e.brake) {
        e.brake = true;
        const boat = this.boats[p.t];
        boat.v = Math.max(0, boat.v - DRACHE.BRAKE / Math.max(1, this.active(p.t).length));
      }
      p.g = 'psst';
      this.ctx.onChange();
      return;
    }
    const err = t - w.at;
    const q = drQuality(err);
    if (q > e.q) {
      e.q = q;
      e.t = t;
    }
    p.g = e.count >= DRACHE.SPAM_COUNT ? 'hektisch' : drGrade(err);
    this.ctx.onChange();
  }

  playerDisconnected() {}

  // ---------------------------------------------------------------- Ende

  private end(now: number) {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.deadline = now + DRACHE.END_MS;
    const A = this.boats.A;
    const B = this.boats.B;
    if (this.winner === null) {
      // Zeit um: die Strecke entscheidet
      const gap = A.x - B.x;
      this.winner = Math.abs(gap) < 0.05 ? 'draw' : gap > 0 ? 'A' : 'B';
    }
    this.ctx.onChange();
    const result = this.result();
    this.timers.later(DRACHE.END_MS, () => {
      this.timers.clear();
      this.ctx.finish(result);
    });
  }

  private result() {
    const w = this.winner;
    const ids = this.ids.filter((id) => this.ps.has(id));
    const details: Record<string, string> = {};
    // 🥁 = Anteil der Trommelschläge, auf die man im Takt gepaddelt hat
    for (const p of this.ps.values()) details[p.id] = p.beats ? `🥁 ${Math.round((100 * p.hit) / p.beats)} % im Takt` : '🥁 –';
    const A = this.boats.A;
    const B = this.boats.B;
    if (w === 'draw' || w === null) return { groups: [ids], details, subtitle: '🤝 Totes Rennen – gleichauf!', coins: [6] };
    const l = other(w);
    const wb = this.boats[w];
    const lb = this.boats[l];
    let subtitle: string;
    if (wb.fin !== null && lb.fin !== null) {
      const ms = lb.fin - wb.fin;
      subtitle = ms <= DRACHE.PHOTO_MS ? `📸 Fotofinish! ${TEAM_INFO[w].name} vorn – ${drSeconds(ms)}` : `🏆 ${TEAM_INFO[w].name} · ${drSeconds(ms)} Vorsprung`;
    } else if (wb.fin !== null) {
      // Abstand im Moment des Zieleinlaufs (Zielfoto), nicht beim Abpfiff
      const behind = this.photo ? this.len - this.photo[l] : this.len - lb.x;
      subtitle = `🏆 ${TEAM_INFO[w].name} · ${Math.max(1, Math.round(behind))} m vorn`;
    } else {
      subtitle = `⏱ Zeit um – ${TEAM_INFO[w].name} ${Math.max(1, Math.round(Math.abs(A.x - B.x)))} m vorn`;
    }
    const teamOf = (id: string) => this.ps.get(id)!.t;
    return {
      groups: [ids.filter((id) => teamOf(id) === w), ids.filter((id) => teamOf(id) !== w)].filter((g) => g.length),
      details,
      subtitle,
      coins: [10, 3],
    };
  }

  // ---------------------------------------------------------------- Snapshot

  snapshot(): MiniSnapshot {
    const now = Date.now();
    const players: Record<string, DrachePlayer> = {};
    for (const p of this.ps.values()) players[p.id] = { t: p.t, seat: p.seat, n: p.n, g: p.g, hit: p.hit, beats: p.beats, ...(p.off ? { off: true as const } : {}) };
    const boat = (b: Boat): DracheBoat => ({ x: r2(b.x), v: r2(b.v), sync: Math.round(b.sync), takt: Math.round(b.takt), fin: b.fin, n: b.n, bi: b.bi, bs: b.bs });
    const state: DracheState = {
      sub: this.sub,
      t: now,
      endsIn: this.sub === 'race' && this.ctx.practice ? 0 : this.deadline ? Math.max(0, this.deadline - now) : 0,
      ...(this.ctx.practice ? { practice: true as const } : {}),
      len: this.len,
      t0: this.t0,
      limit: this.ctx.practice ? 0 : DRACHE.RACE_MS,
      shift: this.shift,
      beats: this.beats.filter((b) => b.at >= now - DRACHE.KEEP_MS),
      cmd: this.cmd,
      endspurt: this.endspurt,
      boats: { A: boat(this.boats.A), B: boat(this.boats.B) },
      players,
      winner: this.winner,
      photo: this.photo,
    };
    return { kind: 'drache', state };
  }

  dispose() {
    this.timers.clear();
  }
}
