import type { MiniSnapshot } from '../shared/types';
import {
  BLITZ,
  BLITZ_BOSS_IDS,
  BLITZ_IDS,
  type BlitzId,
  type BlitzInput,
  type BlitzMicro,
  type BlitzPlayer,
  type BlitzState,
  type BlitzSub,
  blitzCmdMs,
  blitzEmpty,
  blitzIsBoss,
  blitzJudge,
  blitzResultMs,
  blitzSanitize,
} from '../shared/blitz';
import { blitzMake } from './blitzMicros';
import { type MiniCtx, type MiniGame, OFFLINE_OUT_MS, Timers, asRecord, groupByScore } from './minigame';
import { BetBook } from './spectator';

interface Seat extends BlitzPlayer {
  id: string;
  /** Letzte geprüfte Eingabe dieser Runde (wird am Ende ausgewertet, falls keine Entscheidung kam) */
  last: BlitzInput | null;
  /** Warum die Runde so ausging (für Tests/Fehlersuche): 'Ende', 'unplausibel', 'aussetzen' … */
  why: string;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Blitz-Chaos: Alle spielen gleichzeitig dieselben 3–5-s-Mikrospiele am Handy. Ablauf pro Runde:
 * `cmd` (Befehl groß, Handy baut das Spiel schon auf) → `play` (Eingaben zählen; das Handy schickt seine Eingaben
 * mit Zeitstempeln, sobald es selbst eine Entscheidung sieht, alle 600 ms und am Ende) → `result` (✓/✗, Herzen).
 * Der Server prüft jede Meldung (`blitzSanitize`: Zeiten, Anzahl, Tempo, Reaktion ≥ 80 ms) und wertet sie mit
 * derselben Regel aus wie das Handy (`blitzJudge`) – das Handy rechnet nur vor. Wer bis Ablauf + 600 ms nichts
 * Entscheidendes geschickt hat, wird mit der letzten Meldung (bzw. ohne Eingabe) gewertet. Haben alle Aktiven
 * entschieden, geht es früher weiter. Jede 5. Runde ist eine Boss-Runde (länger, mehr Teile, +3 Punkte), danach
 * `speed` und eine Tempo-Stufe mehr (kürzer, schwerer).
 *
 * Leben: 3. Daneben = −1. Wären alle Übrigen gleichzeitig raus, fliegt niemand (Gnade). Letzter Überlebender
 * gewinnt; Platzierung nach Ausscheide-Runde, dann Punkten. Ohne Verbindung setzt man aus (verliert nichts),
 * nach 15 s ist man raus; vom VIP entfernt = sofort raus. Ausgeschiedene wetten auf den Sieger.
 * Aufwärmrunde (`ctx.practice`): endlos, kein Tempo, kein Boss, keine Leben weg.
 */
export class BlitzGame implements MiniGame {
  readonly kind = 'blitz' as const;
  private sub: BlitzSub = 'countdown';
  private deadline = 0;
  private round = 0;
  private tempo = 0;
  private seq = 0;
  private micro: BlitzMicro | null = null;
  private playStart = 0;
  private playEnd = 0;
  /** Runde schon ausgewertet (spätere Meldungen zählen nicht) */
  private resolved = true;
  private earlyQueued = false;
  private bag: BlitzId[] = [];
  private bossBag: BlitzId[] = [];
  private lastId: BlitzId | null = null;
  private seats = new Map<string, Seat>();
  private lost: string[] = [];
  private outNow: string[] = [];
  private mercy = false;
  private winner: string | null = null;
  private bets = new BetBook();
  private timers = new Timers();
  /** Zufall (Tests können ihn festlegen) */
  rnd: () => number = Math.random;
  /** Tests: nächste Mikrospiele erzwingen (wird der Reihe nach verbraucht) */
  forced: BlitzId[] = [];

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    for (const id of ids) this.seats.set(id, { id, lives: BLITZ.LIVES, alive: true, pts: 0, v: null, streak: 0, out: 0, place: null, last: null, why: '' });
    this.deadline = Date.now() + BLITZ.COUNTDOWN_MS;
    this.timers.later(BLITZ.COUNTDOWN_MS, () => this.nextRound());
    this.timers.every(500, () => this.watch());
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Ablauf

  private mix<T>(arr: readonly T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Mikrospiel ziehen: alle einmal, bevor sich eins wiederholt (nie zweimal hintereinander) */
  private pick(boss: boolean): BlitzId {
    const f = this.forced.shift();
    if (f) return f;
    if (boss) {
      if (!this.bossBag.length) this.bossBag = this.mix(BLITZ_BOSS_IDS);
      return this.bossBag.pop()!;
    }
    if (!this.bag.length) {
      this.bag = this.mix(BLITZ_IDS);
      const n = this.bag.length;
      if (n > 1 && this.bag[n - 1] === this.lastId) [this.bag[0], this.bag[n - 1]] = [this.bag[n - 1], this.bag[0]];
    }
    const id = this.bag.pop()!;
    this.lastId = id;
    return id;
  }

  private nextRound() {
    const now = Date.now();
    this.round++;
    const boss = !this.ctx.practice && blitzIsBoss(this.round);
    const id = this.pick(boss);
    this.seq++;
    this.micro = blitzMake(id, this.rnd, this.ctx.practice ? 0 : this.tempo, boss, this.seq);
    for (const s of this.seats.values()) {
      s.v = null;
      s.last = null;
      s.why = '';
    }
    this.lost = [];
    this.outNow = [];
    this.mercy = false;
    this.resolved = false;
    this.earlyQueued = false;
    this.sub = 'cmd';
    const ms = blitzCmdMs(this.ctx.practice ? 0 : this.tempo, boss);
    this.deadline = now + ms;
    const seq = this.seq;
    this.timers.later(ms, () => this.seq === seq && this.startPlay());
    this.ctx.onChange();
  }

  private startPlay() {
    const m = this.micro;
    if (!m) return;
    const now = Date.now();
    this.sub = 'play';
    this.playStart = now;
    this.playEnd = now + m.dur;
    this.deadline = this.playEnd;
    const seq = this.seq;
    this.timers.later(m.dur + BLITZ.GRACE_MS, () => this.seq === seq && this.resolve());
    this.ctx.onChange();
  }

  /** Wer gerade mitspielt (lebt und ist verbunden) */
  private active() {
    return [...this.seats.values()].filter((s) => s.alive && !s.away);
  }

  private decide(s: Seat, v: 'ok' | 'fail', why: string) {
    s.v = v;
    s.why = why;
    this.ctx.onChange();
    // Alle Aktiven entschieden → kurz den ✓/✗-Regen zeigen, dann weiter
    const act = this.active();
    if (!this.earlyQueued && act.length && act.every((x) => x.v !== null)) {
      this.earlyQueued = true;
      const seq = this.seq;
      this.timers.later(BLITZ.EARLY_MS, () => this.seq === seq && this.resolve());
    }
  }

  private resolve() {
    const m = this.micro;
    if (this.resolved || !m || this.sub !== 'play') return;
    this.resolved = true;
    const now = Date.now();
    const alive = [...this.seats.values()].filter((s) => s.alive);
    for (const s of alive) {
      if (s.v !== null) continue;
      // Ohne Verbindung (nach der Gnadenfrist des Raums): setzt diese Runde aus
      if (!this.ctx.isConnected(s.id)) {
        s.away = true;
        s.why = 'aussetzen';
        continue;
      }
      const v = blitzJudge(m, s.last ?? blitzEmpty(m.id), m.dur, true);
      s.v = v === 'ok' ? 'ok' : 'fail';
      s.why = s.last ? 'Ende' : 'keine Eingabe';
    }
    const fails = alive.filter((s) => s.v === 'fail');
    for (const s of alive) {
      if (s.v === 'ok') {
        s.pts += m.boss ? BLITZ.BOSS_PTS : 1;
        s.streak++;
      } else if (s.v === 'fail') s.streak = 0;
    }
    if (!this.ctx.practice) {
      const dying = fails.filter((s) => s.lives <= 1);
      // Gnade: wären alle Übrigen gleichzeitig raus, bleibt jeder mit einem Leben drin
      this.mercy = this.ids.length > 1 && dying.length > 0 && dying.length === alive.length;
      for (const s of fails) {
        if (this.mercy) continue;
        s.lives--;
        this.lost.push(s.id);
        if (s.lives <= 0) this.knockOut(s, false);
      }
    }
    this.sub = 'result';
    const ms = blitzResultMs(this.ctx.practice ? 0 : this.tempo) + (this.mercy ? BLITZ.MERCY_MS : 0) + (this.outNow.length ? 300 : 0);
    this.deadline = now + ms;
    const seq = this.seq;
    this.timers.later(ms, () => this.seq === seq && this.afterResult());
    this.ctx.onChange();
  }

  private knockOut(s: Seat, change = true) {
    if (!s.alive) return;
    s.alive = false;
    s.lives = 0;
    s.out = Math.max(1, this.round);
    this.outNow.push(s.id);
    if (change) this.ctx.onChange();
  }

  private afterResult() {
    if (!this.ctx.practice && this.shouldEnd()) return this.end();
    if (!this.ctx.practice && this.micro?.boss) {
      // Nach dem Boss: schneller!
      this.tempo = Math.min(BLITZ.TEMPO_MAX, this.tempo + 1);
      this.sub = 'speed';
      this.deadline = Date.now() + BLITZ.SPEED_MS;
      this.lost = [];
      this.outNow = [];
      for (const s of this.seats.values()) s.v = null;
      this.timers.later(BLITZ.SPEED_MS, () => this.nextRound());
      this.ctx.onChange();
      return;
    }
    this.nextRound();
  }

  private aliveIds() {
    return [...this.seats.values()].filter((s) => s.alive).map((s) => s.id);
  }

  private shouldEnd() {
    const alive = this.aliveIds().length;
    return (this.ids.length > 1 && alive <= 1) || alive === 0 || this.round >= BLITZ.MAX_ROUNDS;
  }

  /** Verbindungen: aussetzen, nach 15 s ohne Verbindung raus */
  private watch() {
    if (this.sub === 'over') return;
    let changed = false;
    for (const s of this.seats.values()) {
      if (!s.alive) continue;
      const away = !this.ctx.isConnected(s.id);
      if (away !== !!s.away) {
        s.away = away || undefined;
        changed = true;
      }
      if (away && !this.ctx.practice && (this.ctx.offlineMs?.(s.id) ?? 0) >= OFFLINE_OUT_MS) {
        this.knockOut(s, false);
        changed = true;
      }
    }
    if (!changed) return;
    if (!this.ctx.practice && this.sub !== 'play' && this.sub !== 'cmd' && this.shouldEnd()) return this.end();
    this.ctx.onChange();
  }

  private end() {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.timers.clear();
    this.lost = [];
    this.outNow = [];
    const score = (id: string) => {
      const s = this.seats.get(id)!;
      // Überlebende vorn (mehr Leben, dann Punkte), Ausgeschiedene nach Runde des Ausscheidens, dann Punkte
      return s.alive ? 1e9 + s.lives * 1e5 + s.pts : s.out * 1e3 + s.pts;
    };
    const plain = groupByScore(this.ids, score);
    this.bets.resolve(plain[0]?.length === 1 ? plain[0][0] : null);
    const groups = this.bets.rank(this.ids, score);
    groups.forEach((g, gi) => g.forEach((id) => (this.seats.get(id)!.place = gi + 1)));
    this.winner = groups[0]?.length === 1 ? groups[0][0] : null;
    const now = Date.now();
    this.deadline = now + BLITZ.END_MS;
    this.ctx.onChange();
    const capped = this.aliveIds().length > 1;
    const pts = (n: number) => (n === 1 ? '1 Punkt' : `${n} Punkte`);
    this.timers.later(BLITZ.END_MS, () =>
      this.ctx.finish({
        groups,
        details: Object.fromEntries(
          this.ids.map((id) => {
            const s = this.seats.get(id)!;
            const base = s.alive ? `überlebt ${'❤'.repeat(s.lives)}` : `raus in Runde ${s.out}`;
            return [id, `${base} · ${pts(s.pts)}${this.bets.detail(id)}`];
          }),
        ),
        subtitle: this.winner
          ? `${this.ctx.nameOf(this.winner)} übersteht das Blitz-Chaos!`
          : capped
            ? 'Rundenlimit – Leben und Punkte entscheiden.'
            : 'Alle gleichzeitig raus – Unentschieden!',
      }),
    );
  }

  // ---------------------------------------------------------------- Eingaben

  input(id: string, action: string, payload: unknown) {
    const s = this.seats.get(id);
    if (!s) return;
    if (action === 'bet') {
      if (this.bets.place(id, payload, this.ids, this.aliveIds(), this.sub !== 'over' && !this.ctx.practice)) this.ctx.onChange();
      return;
    }
    if (action !== 'res') return;
    const m = this.micro;
    // Nur in der laufenden Runde, nur wer lebt und noch nicht entschieden ist
    if (!m || this.sub !== 'play' || this.resolved || !s.alive || s.v !== null) return;
    const pl = asRecord(payload);
    if (pl.seq !== m.seq) return;
    const now = Date.now();
    // Zu spät (nach Ablauf + Spielraum fürs WLAN): zählt nicht mehr
    if (now > this.playEnd + BLITZ.GRACE_MS) return;
    if (s.away) s.away = undefined;
    const el = now - this.playStart;
    const te = pl.te;
    // Die Uhr des Handys startet erst mit der Meldung „play“ – sie kann der Server-Uhr nicht vorausgehen
    if (!isNum(te) || te < 0 || te > m.dur + 50 || te > el + BLITZ.CLOCK_SLACK_MS) return this.decide(s, 'fail', 'unplausibel');
    const inp = blitzSanitize(m.id, pl.i, te);
    if (!inp) return this.decide(s, 'fail', 'unplausibel');
    s.last = inp;
    const fin = te >= m.dur;
    const v = blitzJudge(m, inp, Math.min(te, m.dur), fin);
    if (v !== 'open') this.decide(s, v, fin ? 'Ende' : 'sofort');
  }

  playerDisconnected(id: string) {
    const s = this.seats.get(id);
    if (!s || !s.alive || this.sub === 'over') return;
    // Vom VIP entfernt: sofort raus (sonst setzt man aus, siehe watch)
    if (this.ctx.isGone?.(id) && !this.ctx.practice) {
      this.knockOut(s);
      if (this.sub !== 'play' && this.sub !== 'cmd' && this.shouldEnd()) this.end();
    }
  }

  // ---------------------------------------------------------------- Zustand

  snapshot(): MiniSnapshot {
    const now = Date.now();
    const state: BlitzState = {
      sub: this.sub,
      endsIn: Math.max(0, this.deadline - now),
      round: this.round,
      tempo: this.tempo,
      practice: !!this.ctx.practice,
      micro: this.micro,
      players: Object.fromEntries(
        [...this.seats.values()].map((s) => [
          s.id,
          { lives: s.lives, alive: s.alive, pts: s.pts, v: s.v, streak: s.streak, out: s.out, place: s.place, ...(s.away ? { away: true } : {}) },
        ]),
      ),
      lost: this.lost,
      outNow: this.outNow,
      mercy: this.mercy,
      winner: this.winner,
      spectator: this.bets.info(this.aliveIds(), 1, this.sub !== 'over' && !this.ctx.practice, this.sub === 'over' ? this.winner : undefined),
    };
    return { kind: 'blitz', state };
  }

  dispose() {
    this.timers.clear();
  }
}
