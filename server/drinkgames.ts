import type { BombState, MiniSnapshot, NhieState, SkipInfo } from '../shared/types';
import { BOMB, BOMB_CATEGORIES, NHIE } from '../shared/games';
import { type MiniCtx, type MiniGame, Timers, asRecord, endsIn, groupByScore, phaseTimer, shuffle, waitLabel } from './minigame';

const zeroSips = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 0]));

/** Ergebnis der Trinkspiele – Untertitel nach Muster „🍺 Name · Zahl“ (wer am meisten getrunken hat, Text-Diät 2) */
function sipResult(ids: string[], sips: Record<string, number>, nameOf: (id: string) => string) {
  const most = Math.max(0, ...ids.map((id) => sips[id] ?? 0));
  const top = ids.filter((id) => most && (sips[id] ?? 0) === most).map(nameOf);
  return {
    groups: groupByScore(ids, (id) => sips[id] ?? 0),
    details: Object.fromEntries(ids.map((id) => [id, `${sips[id] ?? 0} Schlücke`])),
    subtitle: top.length ? `🍺 ${top.join(', ')} · ${most}` : '✓ Keiner trinkt',
    sips,
  };
}

// ================================================================== Ich hab noch nie

export class NhieGame implements MiniGame {
  readonly kind = 'nhie' as const;
  private state: NhieState;
  private answers = new Map<string, boolean>();
  private statements: string[];
  private deadline = 0;
  private timers = new Timers();

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    custom: string[],
    defaults: string[],
  ) {
    const own = shuffle(custom);
    this.statements = [...own, ...shuffle(defaults.filter((d) => !own.includes(d)))].slice(0, NHIE.ROUNDS);
    this.state = { round: 0, rounds: this.statements.length, statement: '', sub: 'question', endsIn: 0, answered: [], have: null, sips: zeroSips(ids) };
    this.next();
  }

  private next() {
    const s = this.state;
    if (s.round >= this.statements.length) {
      s.sub = 'over';
      this.ctx.onChange();
      return this.timers.later(500, () => this.ctx.finish(sipResult(this.ids, s.sips, this.ctx.nameOf)));
    }
    s.statement = this.statements[s.round];
    s.round += 1;
    s.sub = 'question';
    s.answered = [];
    s.have = null;
    this.answers.clear();
    this.deadline = phaseTimer(this.timers, NHIE.QUESTION_MS, () => this.reveal());
    this.ctx.onChange();
  }

  private reveal() {
    const s = this.state;
    this.timers.clear();
    s.have = [...this.answers.entries()].filter(([, v]) => v).map(([id]) => id);
    // Wer es als Einziger getan hat, trinkt doppelt – und muss erzählen!
    for (const id of s.have) s.sips[id] += s.have.length === 1 ? 2 : 1;
    s.sub = 'reveal';
    this.deadline = phaseTimer(this.timers, NHIE.REVEAL_MS, () => this.next());
    this.ctx.onChange();
  }

  skippable(): SkipInfo | null {
    const s = this.state;
    if (s.sub === 'question') {
      const missing = this.ids.filter((p) => this.ctx.isConnected(p) && !this.answers.has(p));
      return { label: waitLabel(this.ctx, missing, 'Antwort', 'Jetzt auflösen') };
    }
    if (s.sub === 'reveal') return { label: 'Nächste Aussage', info: true };
    return null;
  }

  /** Fehlende Antworten zählen als „hab ich noch nie“ */
  skip() {
    if (this.state.sub === 'question') this.reveal();
    else if (this.state.sub === 'reveal') {
      this.timers.clear();
      this.next();
    }
  }

  input(id: string, action: string, payload: unknown) {
    const s = this.state;
    if (action !== 'answer' || s.sub !== 'question' || !this.ids.includes(id)) return;
    this.answers.set(id, !!asRecord(payload).have);
    s.answered = [...this.answers.keys()];
    if (this.ids.filter((p) => this.ctx.isConnected(p)).every((p) => this.answers.has(p))) this.reveal();
    else this.ctx.onChange();
  }

  snapshot(): MiniSnapshot {
    return { kind: 'nhie', state: { ...this.state, endsIn: endsIn(this.deadline) } };
  }

  playerDisconnected() {
    // Haben alle anderen schon geantwortet, nicht auf den Timer warten
    if (this.state.sub === 'question' && this.answers.size && this.ids.filter((p) => this.ctx.isConnected(p)).every((p) => this.answers.has(p))) this.reveal();
  }
  dispose() {
    this.timers.clear();
  }
}

// ================================================================== Tick-Tack-Bumm

export class BombGame implements MiniGame {
  readonly kind = 'bomb' as const;
  private state: BombState;
  private timers = new Timers();
  private heldSince = 0;
  private categories = shuffle(BOMB_CATEGORIES);

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    this.state = { round: 0, rounds: BOMB.ROUNDS, sub: 'pass', category: '', holder: ids[0], passes: 0, passSeq: 0, sips: zeroSips(ids) };
    this.next();
  }

  private next() {
    const s = this.state;
    if (s.round >= s.rounds) {
      s.sub = 'over';
      this.ctx.onChange();
      return this.timers.later(500, () => this.ctx.finish(sipResult(this.ids, s.sips, this.ctx.nameOf)));
    }
    s.category = this.categories[s.round % this.categories.length];
    s.round += 1;
    s.sub = 'pass';
    s.passes = 0;
    s.holder = this.ids[Math.floor(Math.random() * this.ids.length)];
    this.heldSince = Date.now();
    const fuse = BOMB.MIN_FUSE_MS + Math.random() * (BOMB.MAX_FUSE_MS - BOMB.MIN_FUSE_MS);
    this.timers.later(fuse, () => this.boom());
    this.ctx.onChange();
  }

  private boom() {
    const s = this.state;
    s.sub = 'boom';
    s.sips[s.holder] += BOMB.SIPS;
    this.ctx.onChange();
    this.timers.later(BOMB.BOOM_MS, () => this.next());
  }

  /** Die Lunte ist Spielzeit – überspringen lässt sich nur die Pause nach dem Knall */
  skippable(): SkipInfo | null {
    return this.state.sub === 'boom' ? { label: 'Nächste Runde', info: true } : null;
  }

  skip() {
    if (this.state.sub !== 'boom') return;
    this.timers.clear();
    this.next();
  }

  input(id: string, action: string) {
    const s = this.state;
    if (action !== 'pass' || s.sub !== 'pass' || id !== s.holder) return;
    if (Date.now() - this.heldSince < BOMB.MIN_HOLD_MS) return;
    const live = this.ids.filter((p) => this.ctx.isConnected(p));
    const order = live.length ? live : this.ids;
    s.holder = order[(order.indexOf(id) + 1) % order.length];
    s.passes += 1;
    s.passSeq += 1;
    this.heldSince = Date.now();
    this.ctx.onChange();
  }

  snapshot(): MiniSnapshot {
    return { kind: 'bomb', state: this.state };
  }

  playerDisconnected(id: string) {
    if (this.state.holder === id && this.state.sub === 'pass') {
      this.heldSince = 0;
      this.input(id, 'pass');
    }
  }

  dispose() {
    this.timers.clear();
  }
}
