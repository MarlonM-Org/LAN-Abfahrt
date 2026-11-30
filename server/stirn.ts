import type { MiniSnapshot, PrivateState, SkipInfo, Team } from '../shared/types';
import { TEAM_INFO, otherTeam } from '../shared/flunky';
import {
  STIRN, type StirnCard, type StirnCat, type StirnMode, type StirnPrivate, type StirnState, isStirnCat, stirnAutoRounds,
  stirnCards, stirnTally,
} from '../shared/stirn';
import { possessive } from '../shared/players';
import { type MiniCtx, type MiniGame, Timers, asRecord, endsIn, shuffle, splitTeams } from './minigame';

/** Zeiten (Tests kürzen sie; `STIRN_TURN_MS=20000 npm run dev` für schnelle Probeläufe) */
export interface StirnTiming {
  turnMs: number;
  countMs: number;
  doneMs: number;
}

const envTurn = Number(process.env.STIRN_TURN_MS);

/**
 * Stirnraten (à la Heads Up): Team Gelb gegen Team Blau, die Teams wechseln sich ab.
 *
 * `setup`: Der VIP wählt Kategorien und Runden je Team (`vipAction('cats:…' | 'rounds:N' | 'go')`, Laptop: Enter).
 * `ready`: Der Rater des Teams hält sein Handy quer bereit und drückt LOS (`start`) – kein Zeitlimit; ist er offline,
 * übernimmt ein anderer aus dem Team, ohne Verbundene wird die Runde übersprungen (VIP kann ebenfalls überspringen).
 * `countdown` 3 s, dann `play` 60 s: Rater (Kippen/Tippen) oder ein Teamkollege werten den aktuellen Begriff mit
 * `hit`/`pass` – jede Eingabe nennt Runde und Begriff-Nummer, damit gleichzeitige Eingaben nur einmal zählen.
 * `done` zeigt die Liste der Runde, nach dem letzten Zug `over` → Team-Wertung.
 *
 * Geheimhaltung: Der aktuelle Begriff steht nie im Snapshot (nur seine Kategorie); Rater, Erklärer und Gegner bekommen
 * ihn über `privateFor()`, der TV erst nach der Wertung über `log`.
 */
export class StirnGame implements MiniGame {
  readonly kind = 'stirn' as const;
  private state: StirnState;
  private timers = new Timers();
  private deadline = 0;
  private gen = 0;
  private timing: StirnTiming;
  /** Begriffe in Ziehreihenfolge (ohne Wiederholung, solange der Vorrat reicht) */
  private deck: StirnCard[] = [];
  private card: StirnCard | null = null;
  /** Rater-Reihenfolge je Team (Menschen zuerst) und wie weit sie schon ist */
  private order: Record<Team, string[]>;
  private next: Record<Team, number> = { A: 0, B: 0 };
  private start: Team;
  private lastAt = 0;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    timing: Partial<StirnTiming> = {},
  ) {
    this.timing = {
      turnMs: timing.turnMs ?? (envTurn > 0 ? envTurn : STIRN.TURN_MS),
      countMs: timing.countMs ?? STIRN.COUNT_MS,
      doneMs: timing.doneMs ?? STIRN.DONE_MS,
    };
    const teams = this.makeTeams();
    const human = (id: string) => !ctx.isBot?.(id);
    this.order = {
      A: [...shuffle(teams.A.filter(human)), ...shuffle(teams.A.filter((id) => !human(id)))],
      B: [...shuffle(teams.B.filter(human)), ...shuffle(teams.B.filter((id) => !human(id)))],
    };
    // Das kleinere Team fängt an (bei gleich großen das Los)
    this.start = teams.A.length === teams.B.length ? (Math.random() < 0.5 ? 'A' : 'B') : teams.A.length < teams.B.length ? 'A' : 'B';
    const rounds = stirnAutoRounds(teams.A.length, teams.B.length);
    const zero = () => Object.fromEntries(ids.map((id) => [id, 0]));
    this.state = {
      sub: 'setup',
      endsIn: 0,
      total: 0,
      teams,
      score: { A: 0, B: 0 },
      turn: 0,
      turns: rounds * 2,
      rounds,
      active: this.start,
      rater: this.order[this.start][0] ?? ids[0],
      mode: null,
      cats: [],
      cat: null,
      wordNo: 0,
      log: [],
      guessed: zero(),
      rated: zero(),
      best: null,
    };
    // Aufpasser: Rater weg, während alle auf sein LOS warten → jemand anderes oder überspringen
    this.timers.every(500, () => this.watch());
  }

  /**
   * Teams: vom Spielbrett/aus der Aufwärmrunde übernehmen, sonst Menschen und Testspieler je für sich abwechselnd
   * verteilen – so landen nicht alle Menschen im selben Team.
   */
  private makeTeams(): Record<Team, string[]> {
    const given = this.ctx.teams ?? this.ctx.warmTeams;
    if (given) return splitTeams(this.ids, given);
    const teams: Record<Team, string[]> = { A: [], B: [] };
    const humans = shuffle(this.ids.filter((id) => !this.ctx.isBot?.(id)));
    const bots = shuffle(this.ids.filter((id) => this.ctx.isBot?.(id)));
    let t: Team = Math.random() < 0.5 ? 'A' : 'B';
    for (const id of [...humans, ...bots]) {
      teams[t].push(id);
      t = otherTeam(t);
    }
    return teams;
  }

  // ---------------------------------------------------------------- Ablauf

  private here(id: string) {
    return this.ctx.isConnected(id) && !this.ctx.isGone?.(id);
  }

  private teamOf(id: string): Team | null {
    const s = this.state;
    return s.teams.A.includes(id) ? 'A' : s.teams.B.includes(id) ? 'B' : null;
  }

  /** Phasen-Timer: nur der jüngste zählt (Überspringen kommt ihm sonst zuvor) */
  private schedule(ms: number, fn: () => void) {
    const gen = ++this.gen;
    this.deadline = Date.now() + ms;
    this.state.total = ms;
    this.timers.later(ms, () => {
      if (gen === this.gen) fn();
    });
  }

  private noTimer() {
    this.gen++;
    this.deadline = 0;
    this.state.total = 0;
  }

  /** VIP ist fertig mit der Auswahl → erste Runde */
  private begin() {
    const s = this.state;
    if (s.sub !== 'setup') return;
    this.deck = shuffle(stirnCards(s.cats));
    this.nextTurn();
  }

  /** Nächster, der aus dem Team dran ist und da ist (Reihenfolge rotiert) – sonst null */
  private pickRater(team: Team, skip?: string): string | null {
    const list = this.order[team];
    for (let k = 0; k < list.length; k++) {
      const id = list[(this.next[team] + k) % list.length];
      if (id === skip || !this.here(id)) continue;
      this.next[team] = this.next[team] + k + 1;
      return id;
    }
    return null;
  }

  private nextTurn() {
    const s = this.state;
    while (s.turn < s.turns) {
      s.turn += 1;
      s.active = s.turn % 2 === 1 ? this.start : otherTeam(this.start);
      const rater = this.pickRater(s.active);
      // Niemand aus dem Team da → Runde fällt aus
      if (!rater) continue;
      s.rater = rater;
      s.sub = 'ready';
      s.mode = null;
      s.cat = null;
      s.wordNo = 0;
      s.log = [];
      this.card = null;
      this.noTimer();
      this.ctx.onChange();
      return;
    }
    this.finish();
  }

  private startCount(mode: StirnMode) {
    const s = this.state;
    if (s.sub !== 'ready') return;
    s.sub = 'countdown';
    s.mode = mode;
    s.rated[s.rater] = (s.rated[s.rater] ?? 0) + 1;
    this.schedule(this.timing.countMs, () => this.startPlay());
    this.ctx.onChange();
  }

  private startPlay() {
    const s = this.state;
    s.sub = 'play';
    this.lastAt = 0;
    this.drawCard();
    this.schedule(this.timing.turnMs, () => this.endTurn());
    this.ctx.onChange();
  }

  private drawCard() {
    const s = this.state;
    if (!this.deck.length) this.deck = shuffle(stirnCards(s.cats));
    this.card = this.deck.shift() ?? null;
    s.cat = this.card?.cat ?? null;
    s.wordNo += 1;
  }

  /** Rater oder Teamkollege werten den aktuellen Begriff */
  private resolve(ok: boolean) {
    const s = this.state;
    if (s.sub !== 'play' || !this.card) return;
    const now = Date.now();
    if (now - this.lastAt < STIRN.GAP_MS) return;
    this.lastAt = now;
    s.log.push({ word: this.card.word, ok });
    if (s.log.length > STIRN.LOG_MAX) s.log.splice(0, s.log.length - STIRN.LOG_MAX);
    if (ok) {
      s.score[s.active] += 1;
      s.guessed[s.rater] = (s.guessed[s.rater] ?? 0) + 1;
    }
    this.drawCard();
    this.ctx.onChange();
  }

  private endTurn() {
    const s = this.state;
    if (s.sub !== 'play') return;
    // Der Begriff, bei dem die Zeit abläuft, wird gezeigt, zählt aber nicht
    if (this.card) s.log.push({ word: this.card.word, ok: null });
    this.card = null;
    s.cat = null;
    s.sub = 'done';
    const { ok } = stirnTally(s.log);
    if (ok > 0 && (!s.best || ok > s.best.n)) s.best = { id: s.rater, n: ok };
    this.schedule(this.timing.doneMs, () => this.nextTurn());
    this.ctx.onChange();
  }

  private finish() {
    const s = this.state;
    if (s.sub === 'over') return;
    s.sub = 'over';
    this.card = null;
    s.cat = null;
    this.noTimer();
    this.ctx.onChange();
    const { A, B } = s.score;
    const win: Team | null = A > B ? 'A' : B > A ? 'B' : null;
    const best = s.best ? ` Beste Runde: ${this.ctx.nameOf(s.best.id)} mit ${s.best.n}.` : '';
    this.timers.later(1500, () =>
      this.ctx.finish({
        groups: win ? [s.teams[win], s.teams[otherTeam(win)]].filter((g) => g.length) : [[...this.ids]],
        details: Object.fromEntries(
          this.ids.map((id) => {
            const t = this.teamOf(id) ?? 'A';
            const n = s.guessed[id] ?? 0;
            return [id, `${TEAM_INFO[t].short}: ${s.score[t]}${s.rated[id] ? ` · selbst ${n} erraten` : ''}`];
          }),
        ),
        subtitle: (win ? `${TEAM_INFO[win].name} gewinnt ${Math.max(A, B)} : ${Math.min(A, B)}!` : `Unentschieden – ${A} : ${B}!`) + best,
      }),
    );
  }

  /** Läuft alle 500 ms: Rater vor dem LOS weg → anderer aus dem Team, sonst Runde überspringen */
  private watch() {
    const s = this.state;
    if (s.sub !== 'ready' || this.here(s.rater)) return;
    const alt = this.pickRater(s.active, s.rater);
    if (alt) {
      s.rater = alt;
      this.ctx.onChange();
    } else this.nextTurn();
  }

  // ---------------------------------------------------------------- Schnittstelle

  snapshot(): MiniSnapshot {
    return { kind: 'stirn', state: { ...this.state, endsIn: endsIn(this.deadline) } };
  }

  privateFor(id: string): PrivateState {
    const s = this.state;
    if (!this.ids.includes(id)) return null;
    const team = this.teamOf(id);
    const role: StirnPrivate['role'] = s.turn === 0 || !team ? 'none' : id === s.rater ? 'rater' : team === s.active ? 'team' : 'gegner';
    return {
      kind: 'stirn',
      state: { turn: s.turn, wordNo: s.wordNo, role, word: s.sub === 'play' && this.card ? this.card.word : null },
    };
  }

  input(id: string, action: string, payload: unknown) {
    const s = this.state;
    if (!this.ids.includes(id)) return;
    const p = asRecord(payload);
    if (Number(p.turn) !== s.turn) return;
    if (action === 'start' && id === s.rater && s.sub === 'ready') {
      return this.startCount(p.mode === 'tap' ? 'tap' : 'tilt');
    }
    if ((action === 'hit' || action === 'pass') && s.sub === 'play' && Number(p.w) === s.wordNo) {
      // Werten dürfen der Rater und sein Team (der Gegner schaut nur zu)
      if (id !== s.rater && this.teamOf(id) !== s.active) return;
      this.resolve(action === 'hit');
    }
  }

  /** VIP-Handy (Setup): `cats:tiere,essen` · `rounds:3` · `go`; Laptop-Enter/„Weiter“ = `next` */
  vipAction(action: string) {
    const s = this.state;
    if (s.sub === 'setup') {
      if (action.startsWith('cats:')) {
        const cats = action.slice(5).split(',').filter(isStirnCat);
        s.cats = [...new Set(cats)];
        this.ctx.onChange();
      } else if (action.startsWith('rounds:')) {
        const n = Math.round(Number(action.slice(7)));
        if (n >= STIRN.ROUNDS_MIN && n <= STIRN.ROUNDS_MAX) {
          s.rounds = n;
          s.turns = n * 2;
          this.ctx.onChange();
        }
      } else if (action === 'go' || action === 'next') this.begin();
      return;
    }
    if (action === 'next' && s.sub === 'done') this.nextTurn();
  }

  playerDisconnected() {
    this.watch();
  }

  skippable(): SkipInfo | null {
    const s = this.state;
    if (s.sub === 'setup') return { label: 'Los geht’s', info: true };
    if (s.sub === 'ready') return { label: `${possessive(this.ctx.nameOf(s.rater))} Runde überspringen` };
    if (s.sub === 'done') return { label: s.turn >= s.turns ? 'Zum Ergebnis' : 'Nächste Runde', info: true };
    return null;
  }

  skip() {
    const s = this.state;
    if (s.sub === 'setup') this.begin();
    else if (s.sub === 'ready' || s.sub === 'done') this.nextTurn();
  }

  dispose() {
    this.timers.clear();
  }

  /** Nur für Tests: aktueller Begriff (nie in Snapshot oder Ausgabe) */
  get currentWordForTest(): string | null {
    return this.card?.word ?? null;
  }

  /** Nur für Tests: gewählte Kategorie-Liste des Decks */
  get deckCatsForTest(): StirnCat[] {
    return [...new Set(this.deck.map((c) => c.cat))];
  }
}
