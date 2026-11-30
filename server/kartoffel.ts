import type { MiniSnapshot } from '../shared/types';
import { KF, type KfBoom, type KfPlayer, type KfState, type KfSub, kfHeat, kfLives, kfPotatoCount, kfTarget } from '../shared/kartoffel';
import { type MiniCtx, type MiniGame, OFFLINE_OUT_MS, Timers, asRecord, groupByScore } from './minigame';
import { BetBook } from './spectator';

/** Was der Server über eine Kartoffel weiß – die Lunte (`fuse`) verlässt ihn nie */
interface Spud {
  id: number;
  holder: string;
  from: string | null;
  seq: number;
  arc: boolean;
  dir: 1 | -1;
  /** Landung beim Halter (Serverzeit) – vorher kann er nicht weitergeben */
  catchAt: number;
  /** Geheime Lunte: so lange brennt sie insgesamt (ms) */
  fuse: number;
  /** Bisher gebrannt (ohne die laufende Strecke) */
  burned: number;
  /** Brennt gerade seit (Serverzeit), 0 = steht (Bereit-/BUMM-Pause) */
  runFrom: number;
  blow: number;
  /** Zuletzt gemeldet: Hitzestufe und „gelandet“ – ändert sich eins, schickt `tick` einen neuen Zustand */
  shown: string;
}

interface Seat extends KfPlayer {
  id: string;
  /** Reihenfolge des Ausscheidens (später = besser) */
  outOrder: number;
}

/** Zeitgeber, den Tests durch eine virtuelle Uhr ersetzen können */
export interface KfTimers {
  later(ms: number, fn: () => void): void;
  every(ms: number, fn: () => void): void;
  clear(): void;
}

/**
 * Heiße Kartoffel (`MiniKind` kartoffel): Ablauf pro Runde `ready` (der Bauer wirft 1–2 neue Kartoffeln aus dem Feuer
 * zu zufälligen Spielern) → `play` (Lunten brennen, Wischen gibt weiter) → `boom` (eine platzt: Halter −1 Leben, alle
 * anderen Lunten stehen kurz) → weiter mit der übrigen Kartoffel oder nächste Runde. Letzter Überlebender gewinnt.
 *
 * Server-autoritativ: Lunte (zufällig 5–15 s) und Ziel jedes Wurfs rechnet nur der Server; im Snapshot stehen nur
 * Brenndauer und Hitzestufe. Weitergeben erst nach der Landung (Flugzeit) und – glühend gefangen – nach 3× Pusten.
 * Ausgeschiedene und Abwesende werden beim Weitergeben übersprungen; hält jemand ohne Verbindung die Kartoffel, springt
 * sie zum Nächsten weiter (nach 15 s ohne Verbindung ist man raus, vom VIP entfernt sofort). Ausgeschiedene wetten auf
 * den Sieger. Aufwärmrunde (`ctx.practice`): endlos, niemand verliert Leben, Bots geben von selbst weiter.
 */
export class KartoffelGame implements MiniGame {
  readonly kind = 'kartoffel' as const;
  private sub: KfSub = 'countdown';
  private deadline = 0;
  private round = 0;
  private spuds: Spud[] = [];
  private spudId = 0;
  private seats = new Map<string, Seat>();
  private outCount = 0;
  private boom: KfBoom | null = null;
  private boomSeq = 0;
  private winner: string | null = null;
  private bets = new BetBook();
  /** Zählt Phasenwechsel – alte Timer erkennen daran, dass sie nicht mehr gelten */
  private epoch = 0;
  private lives: number;
  private timers: KfTimers;
  /** Zufall (Tests legen ihn fest) */
  rnd: () => number;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    opts: { timers?: KfTimers; rnd?: () => number } = {},
  ) {
    this.timers = opts.timers ?? new Timers();
    this.rnd = opts.rnd ?? Math.random;
    this.lives = kfLives(ids.length);
    for (const id of ids) this.seats.set(id, { id, lives: this.lives, alive: true, passes: 0, burns: 0, out: 0, place: null, outOrder: 0 });
    this.deadline = Date.now() + KF.COUNTDOWN_MS;
    this.timers.later(KF.COUNTDOWN_MS, () => this.startRound());
    this.timers.every(200, () => this.tick());
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Hilfen

  private aliveIds() {
    return this.ids.filter((id) => this.seats.get(id)!.alive);
  }

  /** Kann die Kartoffel bekommen: lebt und ist verbunden */
  private reachable = (id: string) => {
    const s = this.seats.get(id);
    return !!s && s.alive && !s.away && this.ctx.isConnected(id);
  };

  private burnedAt(p: Spud, now: number) {
    return p.burned + (p.runFrom ? now - p.runFrom : 0);
  }

  private fuse() {
    return Math.round(KF.FUSE_MIN_MS + this.rnd() * (KF.FUSE_MAX_MS - KF.FUSE_MIN_MS));
  }

  private pickRandom<T>(arr: readonly T[]): T | undefined {
    return arr.length ? arr[Math.floor(this.rnd() * arr.length)] : undefined;
  }

  // ---------------------------------------------------------------- Ablauf

  private startRound() {
    if (this.sub === 'over') return;
    const now = Date.now();
    this.epoch++;
    this.round++;
    this.boom = null;
    const alive = this.aliveIds();
    const pool = alive.filter(this.reachable);
    const from = pool.length ? pool : alive;
    const count = Math.min(kfPotatoCount(alive.length), Math.max(1, from.length - 1));
    const first = this.pickRandom(from)!;
    const holders = [first];
    if (count > 1) {
      // Zweite Kartoffel: etwa gegenüber im Kreis (nächster Erreichbarer ab dem halben Kreis)
      const order = this.ids;
      const i = order.indexOf(first);
      for (let k = Math.floor(order.length / 2); k < order.length + Math.floor(order.length / 2); k++) {
        const id = order[(i + k) % order.length];
        if (id !== first && from.includes(id)) {
          holders.push(id);
          break;
        }
      }
    }
    this.spuds = holders.map((holder) => ({
      id: ++this.spudId,
      holder,
      from: null,
      seq: 0,
      arc: false,
      dir: this.rnd() < 0.5 ? 1 : -1,
      catchAt: now + KF.READY_MS,
      fuse: this.fuse(),
      burned: 0,
      runFrom: 0,
      blow: 0,
      shown: '',
    }));
    this.sub = 'ready';
    this.deadline = now + KF.READY_MS;
    const ep = this.epoch;
    this.timers.later(KF.READY_MS, () => ep === this.epoch && this.resume());
    this.ctx.onChange();
  }

  /** Lunten (wieder) anzünden: `play` */
  private resume() {
    if (this.sub === 'over') return;
    const now = Date.now();
    this.epoch++;
    this.sub = 'play';
    this.deadline = 0;
    this.boom = null;
    const ep = this.epoch;
    for (const p of this.spuds) {
      p.runFrom = now;
      const left = Math.max(0, p.fuse - p.burned);
      this.timers.later(left, () => ep === this.epoch && this.explode(p.id));
    }
    this.ctx.onChange();
  }

  /** Alle Lunten anhalten (BUMM-Pause, Ende) */
  private pauseAll(now: number) {
    for (const p of this.spuds) {
      p.burned = this.burnedAt(p, now);
      p.runFrom = 0;
    }
  }

  private explode(spudId: number) {
    if (this.sub !== 'play') return;
    const p = this.spuds.find((x) => x.id === spudId);
    if (!p) return;
    const now = Date.now();
    this.epoch++;
    this.pauseAll(now);
    this.spuds = this.spuds.filter((x) => x !== p);
    const s = this.seats.get(p.holder)!;
    let out = false;
    if (!this.ctx.practice && s.alive) {
      s.lives--;
      s.burns++;
      this.ctx.log?.('kartoffel', { p: s.id });
      if (s.lives <= 0) {
        this.knockOut(s, false);
        out = true;
      }
    }
    this.boom = { seq: ++this.boomSeq, potato: p.id, holder: p.holder, out, air: now < p.catchAt };
    this.sub = 'boom';
    this.deadline = now + KF.BOOM_MS;
    const ep = this.epoch;
    this.timers.later(KF.BOOM_MS, () => ep === this.epoch && this.afterBoom());
    this.ctx.onChange();
  }

  private afterBoom() {
    if (this.sub !== 'boom') return;
    if (!this.ctx.practice && this.shouldEnd()) return this.end();
    // Kartoffeln bei Ausgeschiedenen/Abwesenden springen weiter
    for (const p of this.spuds) if (!this.reachable(p.holder)) this.jump(p, Date.now());
    if (this.spuds.length) this.resume();
    else this.startRound();
  }

  private knockOut(s: Seat, change = true) {
    if (!s.alive) return;
    s.alive = false;
    s.lives = 0;
    s.out = Math.max(1, this.round);
    s.outOrder = ++this.outCount;
    // Hält er noch eine Kartoffel (Spiel läuft), springt sie weiter
    if (this.sub === 'play' || this.sub === 'ready') for (const p of this.spuds) if (p.holder === s.id) this.jump(p, Date.now());
    if (change) this.ctx.onChange();
  }

  /** Kartoffel springt vom (abwesenden/ausgeschiedenen) Halter zum nächsten Erreichbaren weiter */
  private jump(p: Spud, now: number) {
    const to = kfTarget(this.ids, this.reachable, p.holder, p.dir, 0);
    if (!to) return;
    p.from = p.holder;
    p.holder = to;
    p.seq++;
    p.arc = false;
    p.blow = 0;
    p.catchAt = now + KF.FLIGHT_MS;
  }

  private shouldEnd() {
    const alive = this.aliveIds().length;
    return (this.ids.length > 1 && alive <= 1) || alive === 0 || this.round >= KF.MAX_ROUNDS;
  }

  /** Alle 200 ms: Verbindungen (aussetzen, Kartoffel springt, nach 15 s raus) und Übungs-Bots */
  private tick() {
    if (this.sub === 'over') return;
    const now = Date.now();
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
    // Abwesender Halter blockiert nicht: Kartoffel springt weiter
    if (this.sub === 'play' || this.sub === 'ready') {
      for (const p of this.spuds) {
        if (this.reachable(p.holder)) continue;
        const before = p.holder;
        this.jump(p, now);
        if (p.holder !== before) changed = true;
      }
    }
    // Landung und neue Hitzestufe melden (sonst ändert sich der Zustand ja nur bei Eingaben)
    if (this.sub === 'play') {
      for (const p of this.spuds) {
        const shown = `${kfHeat(this.burnedAt(p, now))}${now >= p.catchAt ? 'L' : ''}`;
        if (shown !== p.shown) {
          p.shown = shown;
          changed = true;
        }
      }
    }
    // Übung: Bots stehen sonst still – sie werfen von selbst weiter
    if (this.ctx.practice && this.sub === 'play') {
      for (const p of this.spuds) {
        if (!this.ctx.isBot?.(p.holder) || now < p.catchAt + KF.PRACTICE_BOT_MS) continue;
        p.blow = 0;
        if (this.pass(p, this.rnd() < 0.5 ? 1 : -1, this.rnd() < 0.15, now)) changed = true;
      }
    }
    if (!changed) return;
    if (!this.ctx.practice && this.sub !== 'boom' && this.shouldEnd()) return this.end();
    this.ctx.onChange();
  }

  /** Wurf ausführen (geprüft wird vorher) */
  private pass(p: Spud, dir: 1 | -1, arc: boolean, now: number): boolean {
    const to = kfTarget(this.ids, this.reachable, p.holder, dir, arc ? 1 : 0);
    if (!to) return false;
    const thrower = this.seats.get(p.holder)!;
    // Bogen nur, wenn er wirklich jemanden überspringt
    const skipped = arc && to !== kfTarget(this.ids, this.reachable, p.holder, dir, 0);
    p.from = p.holder;
    p.holder = to;
    p.seq++;
    p.arc = skipped;
    p.dir = dir;
    p.catchAt = now + (skipped ? KF.ARC_MS : KF.FLIGHT_MS);
    // Glühend gefangen → erst pusten
    p.blow = kfHeat(this.burnedAt(p, now)) >= KF.GLOW ? KF.BLOW_TAPS : 0;
    if (!this.ctx.practice) thrower.passes++;
    return true;
  }

  private end() {
    if (this.sub === 'over') return;
    const now = Date.now();
    this.pauseAll(now);
    this.sub = 'over';
    this.epoch++;
    this.timers.clear();
    this.spuds = [];
    this.boom = null;
    const score = (id: string) => {
      const s = this.seats.get(id)!;
      // Überlebende vorn (mehr Leben, dann Würfe), Ausgeschiedene nach Reihenfolge des Ausscheidens, dann Würfe
      return s.alive ? 1e9 + s.lives * 1e6 + s.passes : s.outOrder * 1e4 + s.passes;
    };
    const plain = groupByScore(this.ids, score);
    this.bets.resolve(plain[0]?.length === 1 ? plain[0][0] : null);
    const groups = this.bets.rank(this.ids, score);
    groups.forEach((g, gi) => g.forEach((id) => (this.seats.get(id)!.place = gi + 1)));
    this.winner = groups[0]?.length === 1 ? groups[0][0] : null;
    this.deadline = now + KF.END_MS;
    this.ctx.onChange();
    const capped = this.aliveIds().length > 1;
    const wuerfe = (n: number) => (n === 1 ? '1 Wurf' : `${n} Würfe`);
    this.timers.later(KF.END_MS, () =>
      this.ctx.finish({
        groups,
        details: Object.fromEntries(
          this.ids.map((id) => {
            const s = this.seats.get(id)!;
            // Ergebnis-Liste zeigt nur die ersten 16 Zeichen: das Wichtigste vorn
            const base = s.alive ? `überlebt ${'❤'.repeat(s.lives)}` : `raus in Runde ${s.out}`;
            return [id, `${base} · ${wuerfe(s.passes)}${this.bets.detail(id)}`];
          }),
        ),
        subtitle: this.winner
          ? `${this.ctx.nameOf(this.winner)} hat als Einzige(r) noch kühle Finger!`
          : capped
            ? 'Rundenlimit – Leben und Würfe entscheiden.'
            : 'Alle verbrannt – Unentschieden!',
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
    if (action !== 'pass' && action !== 'blow') return;
    if (this.sub !== 'play' || !s.alive) return;
    const now = Date.now();
    const pl = asRecord(payload);
    // Welche Kartoffel? Die genannte – sonst die erste, die schon gelandet ist
    const mine = this.spuds.filter((p) => p.holder === id && now >= p.catchAt);
    const p = mine.find((x) => x.id === pl.p) ?? mine[0];
    if (!p) return;
    if (s.away) s.away = undefined;
    if (action === 'blow') {
      if (p.blow > 0) {
        p.blow--;
        this.ctx.onChange();
      }
      return;
    }
    if (p.blow > 0) return;
    const dir = pl.dir === 1 || pl.dir === -1 ? pl.dir : null;
    if (!dir) return;
    if (this.pass(p, dir, pl.arc === true, now)) this.ctx.onChange();
  }

  playerDisconnected(id: string) {
    const s = this.seats.get(id);
    if (!s || !s.alive || this.sub === 'over') return;
    // Vom VIP entfernt: sofort raus (sonst setzt man aus und die Kartoffel springt weiter, siehe tick)
    if (this.ctx.isGone?.(id) && !this.ctx.practice) {
      this.knockOut(s);
      if (this.sub !== 'boom' && this.shouldEnd()) this.end();
    }
  }

  // ---------------------------------------------------------------- Zustand

  snapshot(): MiniSnapshot {
    const now = Date.now();
    const state: KfState = {
      sub: this.sub,
      endsIn: this.deadline ? Math.max(0, this.deadline - now) : 0,
      round: this.round,
      practice: !!this.ctx.practice,
      order: this.ids,
      lives: this.lives,
      potatoes: this.spuds.map((p) => {
        const age = Math.floor(this.burnedAt(p, now) / 100) * 100;
        return { id: p.id, holder: p.holder, from: p.from, seq: p.seq, arc: p.arc, dir: p.dir, catchIn: Math.max(0, p.catchAt - now), age, heat: kfHeat(age), blow: p.blow };
      }),
      boom: this.boom,
      players: Object.fromEntries(
        [...this.seats.values()].map((s) => [
          s.id,
          { lives: s.lives, alive: s.alive, passes: s.passes, burns: s.burns, out: s.out, place: s.place, ...(s.away ? { away: true } : {}) },
        ]),
      ),
      winner: this.winner,
      spectator: this.bets.info(this.aliveIds(), 1, this.sub !== 'over' && !this.ctx.practice, this.sub === 'over' ? this.winner : undefined),
    };
    return { kind: 'kartoffel', state };
  }

  dispose() {
    this.epoch++;
    this.timers.clear();
  }
}
