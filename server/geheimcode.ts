import type { MiniSnapshot, PrivateState, SkipInfo, Team } from '../shared/types';
import { TEAM_INFO } from '../shared/flunky';
import { GEHEIM, GEHEIM_WORDS, type GcColor, type GcState, gcCheckClue, gcDealKey, gcMajority, gcMaxGuesses, gcOther } from '../shared/geheimcode';
import { possessive } from '../shared/players';
import { type MiniCtx, type MiniGame, Timers, asRecord, shuffle, splitTeams } from './minigame';

/** Zuletzt gespielte Wörter (Server-Speicher): ein neues Spiel nimmt bevorzugt Wörter, die heute noch nicht dran waren */
const recent = new Set<string>();

/** Wörter für ein neues Spiel – erst ungenutzte, ist der Vorrat fast leer, beginnt die Liste von vorn */
export function gcPickWords(n = GEHEIM.CARDS): string[] {
  let fresh = GEHEIM_WORDS.filter((w) => !recent.has(w));
  if (fresh.length < n) {
    recent.clear();
    fresh = [...GEHEIM_WORDS];
  }
  const out = shuffle(fresh).slice(0, n);
  for (const w of out) recent.add(w);
  return out;
}

/** Testhilfe: Wortgedächtnis des Abends leeren */
export const gcResetAbend = () => recent.clear();

/**
 * Geheimcode (à la Codenames): Team Gelb gegen Team Blau um 20 Codewörter.
 *
 * Ablauf: `pick` – in jedem Team meldet sich ein Funker („ICH FUNKE!“, VIP/Laptop können auslosen). Dann abwechselnd:
 * `clue` – der Funker des Teams am Zug funkt EIN Wort + eine Zahl (Prüfung: keinem verdeckten Kartenwort zu nah);
 * `guess` – die anderen im Team tippen Karten an (Stimme), hat eine Karte die Mehrheit der verbundenen Rater, kann
 * jeder, der dafür gestimmt hat, sie AUFDECKEN (bzw. „Fertig“ mit Mehrheit den Zug beenden – erst nach der ersten Karte);
 * `flip` – die Karte dreht sich (Info, läuft von selbst weiter): eigener Agent → weiter raten (höchstens Zahl + 1
 * Karten), Passant oder gegnerischer Agent → Zug vorbei, ALARM → das ratende Team verliert sofort.
 * Wer zuerst alle eigenen Agenten gefunden hat, gewinnt (auch durch Fehlgriffe des Gegners).
 *
 * Kein Zeitlimit, das für Spieler handelt: Funker und Team haben alle Zeit; VIP/Laptop können überspringen
 * (Hinweis → Zug geht an den Gegner, Raten → Zug beenden, Funker offline → Ersatz-Funker aus dem Team).
 * Der Lageplan steht nie im Snapshot – nur Funker (und Ex-Funker) bekommen ihn über `privateFor()`; erst bei `over`
 * kommt er offen in `key`.
 */
export class GeheimcodeGame implements MiniGame {
  readonly kind = 'geheimcode' as const;
  private state: GcState;
  private key: GcColor[];
  /** Haben den Lageplan gesehen (aktuelle und frühere Funker) – raten nie mehr mit */
  private saw = new Set<string>();
  private rejects = new Map<string, { seq: number; text: string }>();
  private rejectSeq = 0;
  private flipSeq = 0;
  private timers = new Timers();
  /** Nächster Schritt nach dem Aufdecken (Info-Moment) */
  private after: (() => void) | null = null;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    let teams = splitTeams(ids, ctx.teams ?? ctx.warmTeams);
    // Jedes Team braucht Funker + mindestens einen Rater
    if (teams.A.length < 2 || teams.B.length < 2) teams = splitTeams(ids, null);
    const start: Team = Math.random() < 0.5 ? 'A' : 'B';
    this.key = gcDealKey(start);
    const words = gcPickWords();
    this.state = {
      sub: 'pick',
      phaseNo: 1,
      endsIn: 0,
      words,
      open: words.map(() => null),
      key: null,
      teams,
      funker: { A: null, B: null },
      ex: [],
      start,
      total: { [start]: GEHEIM.START_AGENTS, [gcOther(start)]: GEHEIM.OTHER_AGENTS } as Record<Team, number>,
      found: { A: 0, B: 0 },
      turn: start,
      turnNo: 0,
      clue: null,
      guesses: 0,
      votes: {},
      ready: null,
      last: null,
      log: [],
      winner: null,
      why: null,
    };
  }

  snapshot(): MiniSnapshot {
    return { kind: 'geheimcode', state: { ...this.state, ready: this.ready() } };
  }

  privateFor(id: string): PrivateState {
    if (!this.ids.includes(id)) return null;
    const s = this.state;
    const team = this.teamOf(id);
    const reject = this.rejects.get(id) ?? null;
    if (s.sub === 'pick') return { kind: 'geheimcode', state: { role: 'team', team, key: null, reject: null } };
    const role = s.funker[team] === id ? 'funker' : this.saw.has(id) ? 'ex' : 'team';
    return { kind: 'geheimcode', state: { role, team, key: role === 'team' ? null : [...this.key], reject } };
  }

  input(id: string, action: string, payload: unknown) {
    if (!this.ids.includes(id) || this.ctx.isGone?.(id)) return;
    const s = this.state;
    const p = asRecord(payload);
    const team = this.teamOf(id);

    if (action === 'funk' && s.sub === 'pick') {
      if (p.on === false) {
        if (s.funker[team] === id) s.funker[team] = null;
      } else if (!s.funker[team]) s.funker[team] = id;
      if (s.funker.A && s.funker.B) return this.startGame();
      this.ctx.onChange();
      return;
    }

    if (action === 'clue' && s.sub === 'clue' && s.funker[s.turn] === id) {
      const covered = s.words.filter((_, i) => !s.open[i]);
      const check = gcCheckClue(p.word, covered);
      if (!check.ok) {
        this.rejects.set(id, { seq: ++this.rejectSeq, text: check.text });
        this.ctx.onChange();
        return;
      }
      const n = Math.max(1, Math.min(GEHEIM.MAX_NUM, Math.round(Number(p.n)) || 1));
      this.rejects.delete(id);
      const clue = { word: check.word, n, team: s.turn, by: id, hits: 0 };
      s.clue = clue;
      s.log.push(clue);
      s.guesses = 0;
      s.votes = {};
      s.sub = 'guess';
      s.phaseNo += 1;
      this.ctx.onChange();
      return;
    }

    if (action === 'vote' && s.sub === 'guess' && this.guessers(s.turn).includes(id)) {
      const idx = Math.round(Number(p.idx));
      const okCard = Number.isInteger(idx) && idx >= 0 && idx < s.words.length && !s.open[idx];
      const okPass = idx === -1 && s.guesses >= 1;
      if (!okCard && !okPass) return;
      if (s.votes[id] === idx) delete s.votes[id];
      else s.votes[id] = idx;
      this.ctx.onChange();
      return;
    }

    if (action === 'confirm' && s.sub === 'guess' && this.guessers(s.turn).includes(id)) {
      const idx = Math.round(Number(p.idx));
      if (s.votes[id] !== idx || this.ready() !== idx) return;
      if (idx === -1) return this.endTurn();
      this.reveal(idx);
    }
  }

  playerDisconnected(id: string) {
    const s = this.state;
    if (s.sub === 'pick') {
      for (const t of ['A', 'B'] as Team[]) if (s.funker[t] === id) s.funker[t] = null;
    }
    // Vom VIP entfernt → kommt nicht zurück: Ersatz-Funker sofort (auf ein nur kurz weg gewesenes Handy wird gewartet)
    if (s.sub === 'clue' && s.funker[s.turn] === id && this.ctx.isGone?.(id)) this.replaceFunker(s.turn);
    this.ctx.onChange();
  }

  dispose() {
    this.timers.clear();
    this.after = null;
  }

  // ---------------------------------------------------------------- Helfer

  private teamOf(id: string): Team {
    return this.state.teams.A.includes(id) ? 'A' : 'B';
  }

  private live(id: string) {
    return this.ctx.isConnected(id) && !this.ctx.isGone?.(id);
  }

  /** Wer im Team mitraten darf: alle außer (Ex-)Funkern und Entfernten */
  private guessers(team: Team): string[] {
    return this.state.teams[team].filter((id) => !this.saw.has(id) && !this.ctx.isGone?.(id));
  }

  /** Karte (−1 = Fertig) mit Mehrheit der verbundenen Rater des Teams am Zug */
  private ready(): number | null {
    const s = this.state;
    if (s.sub !== 'guess') return null;
    const live = this.guessers(s.turn).filter((id) => this.live(id));
    if (!live.length) return null;
    const need = gcMajority(live.length);
    const count = new Map<number, number>();
    for (const id of live) {
      const v = s.votes[id];
      if (v === undefined) continue;
      count.set(v, (count.get(v) ?? 0) + 1);
    }
    for (const [v, n] of count) if (n >= need) return v;
    return null;
  }

  private syncEx() {
    const s = this.state;
    s.ex = [...this.saw].filter((id) => id !== s.funker.A && id !== s.funker.B);
  }

  // ---------------------------------------------------------------- Ablauf

  private startGame() {
    const s = this.state;
    for (const t of ['A', 'B'] as Team[]) if (s.funker[t]) this.saw.add(s.funker[t]!);
    this.syncEx();
    s.turn = s.start;
    s.turnNo = 1;
    this.startClue();
  }

  private startClue() {
    const s = this.state;
    s.sub = 'clue';
    s.phaseNo += 1;
    s.clue = null;
    s.guesses = 0;
    s.votes = {};
    const f = s.funker[s.turn];
    if (!f || this.ctx.isGone?.(f)) this.replaceFunker(s.turn);
    this.ctx.onChange();
  }

  /** Ersatz-Funker: wer den Plan schon kennt (Ex-Funker) zuerst, sonst ein verbundener Rater des Teams */
  private replacement(team: Team): string | null {
    const s = this.state;
    const mates = s.teams[team].filter((id) => id !== s.funker[team] && this.live(id));
    return mates.find((id) => this.saw.has(id)) ?? (mates.length ? mates[Math.floor(Math.random() * mates.length)] : null);
  }

  private replaceFunker(team: Team): boolean {
    const s = this.state;
    const next = this.replacement(team);
    if (!next) return false;
    s.funker[team] = next;
    this.saw.add(next);
    this.rejects.delete(next);
    delete s.votes[next];
    this.syncEx();
    return true;
  }

  private reveal(idx: number) {
    const s = this.state;
    const team = s.turn;
    const other = gcOther(team);
    const c = this.key[idx];
    const by = Object.keys(s.votes).filter((id) => s.votes[id] === idx);
    s.open[idx] = c;
    s.votes = {};
    s.guesses += 1;
    if (c === 'A' || c === 'B') s.found[c] += 1;
    if (c === team && s.clue) s.clue.hits += 1;
    s.last = { idx, c, team, by, seq: ++this.flipSeq };

    let next: () => void;
    if (c === 'x') next = () => this.finishGame(other, 'alarm');
    else if (s.found[team] >= s.total[team]) next = () => this.finishGame(team, 'cards');
    else if (s.found[other] >= s.total[other]) next = () => this.finishGame(other, 'cards');
    else if (c === team && s.guesses < gcMaxGuesses(s.clue?.n ?? 0)) next = () => this.backToGuess();
    else next = () => this.endTurn();

    s.sub = 'flip';
    s.phaseNo += 1;
    this.timers.clear();
    const go = () => {
      if (this.after !== go) return;
      this.after = null;
      next();
    };
    this.after = go;
    this.timers.later(c === 'x' ? GEHEIM.ALARM_MS : GEHEIM.FLIP_MS, go);
    this.ctx.onChange();
  }

  private backToGuess() {
    const s = this.state;
    s.sub = 'guess';
    s.phaseNo += 1;
    s.votes = {};
    this.ctx.onChange();
  }

  private endTurn() {
    const s = this.state;
    this.timers.clear();
    this.after = null;
    s.turn = gcOther(s.turn);
    s.turnNo += 1;
    this.startClue();
  }

  private finishGame(winner: Team, why: 'cards' | 'alarm') {
    const s = this.state;
    this.timers.clear();
    this.after = null;
    s.winner = winner;
    s.why = why;
    s.sub = 'over';
    s.phaseNo += 1;
    s.votes = {};
    s.key = [...this.key];
    this.ctx.onChange();
    const loser = gcOther(winner);
    const subtitle =
      why === 'alarm'
        ? `${TEAM_INFO[loser].name} löst den ALARM aus – ${TEAM_INFO[winner].name} gewinnt!`
        : `${TEAM_INFO[winner].name} hat alle ${s.total[winner]} Agenten gefunden!`;
    this.timers.later(GEHEIM.OVER_MS, () =>
      this.ctx.finish({
        groups: [s.teams[winner], s.teams[loser]].filter((g) => g.length),
        // Ergebnis-Screen zeigt höchstens 16 Zeichen: „Gelb 6/6 Agenten“, „Blau 7/7 Funker“
        details: Object.fromEntries(
          this.ids.map((id) => {
            const t = this.teamOf(id);
            const role = s.funker[t] === id ? 'Funker' : this.saw.has(id) ? 'Ex' : 'Agenten';
            return [id, `${TEAM_INFO[t].short} ${s.found[t]}/${s.total[t]} ${role}`];
          }),
        ),
        subtitle,
      }),
    );
  }

  // ---------------------------------------------------------------- VIP / Laptop

  vipAction(action: string) {
    if (action === 'next' && this.state.sub === 'flip') this.after?.();
  }

  skippable(): SkipInfo | null {
    const s = this.state;
    if (s.sub === 'pick') return { label: 'Funker auslosen' };
    if (s.sub === 'clue') {
      const f = s.funker[s.turn];
      if (!f || !this.live(f)) return { label: this.replacement(s.turn) ? 'Ersatz-Funker bestimmen' : 'Zug überspringen' };
      return { label: `${possessive(this.ctx.nameOf(f))} Hinweis überspringen` };
    }
    if (s.sub === 'guess') return { label: 'Zug beenden' };
    if (s.sub === 'flip') return { label: 'Weiter', info: true };
    return null;
  }

  skip() {
    const s = this.state;
    if (s.sub === 'pick') {
      for (const t of ['A', 'B'] as Team[]) {
        if (s.funker[t]) continue;
        const live = s.teams[t].filter((id) => this.live(id));
        const pool = live.length ? live : s.teams[t];
        s.funker[t] = pool[Math.floor(Math.random() * pool.length)] ?? null;
      }
      return this.startGame();
    }
    if (s.sub === 'clue') {
      const f = s.funker[s.turn];
      if ((!f || !this.live(f)) && this.replaceFunker(s.turn)) return this.ctx.onChange();
      return this.endTurn();
    }
    if (s.sub === 'guess') return this.endTurn();
    if (s.sub === 'flip') this.after?.();
  }
}
