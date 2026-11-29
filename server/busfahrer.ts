import type { MiniSnapshot, PrivateState, SkipInfo } from '../shared/types';
import {
  BUS, type BusCard, type BusDriver, type BusState, type BusTipp, busAnswer, busAnswerText, busDeck, busDecksFor, busDriver,
  busDriverSips, busFragenOk, busMatches, busOptions, busPyrSips, busPyrSize, busSips, busSortHand, sipText,
} from '../shared/busfahrer';
import { type MiniCtx, type MiniGame, Timers, asRecord, endsIn, groupByScore, phaseTimer, shuffle, waitLabel } from './minigame';

/**
 * Busfahrer (Trinkspiel, MiniKind `hilo`): vier verdeckte Karten, alle tippen gleichzeitig am Handy.
 * Aufgedeckt wird, sobald alle Verbundenen getippt haben oder der VIP überspringt – kein Zeitlimit.
 * Falsch (oder gar nicht) getippt = so viele Schlücke wie die Nummer der Karte; wer bei der Auflösung
 * offline ist und nicht getippt hat, setzt diese Karte aus.
 *
 * Danach die Pyramide: Handkarten gehen nur per `privateFor()` raus (im Snapshot steht nur die Anzahl), die
 * Pyramidenkarten werden einzeln aufgedeckt. Weiter geht es, sobald alle Verbundenen mit passender Karte
 * abgelegt oder gepasst haben (dann kurz stehen lassen) oder der VIP überspringt – kein Timer entscheidet für
 * Spieler. Am Ende fährt den Bus, wer die meisten Karten übrig hat; der TV zeigt die Ankunft an der Endstation.
 * Regeln: `shared/busfahrer.ts`.
 */
export class BusfahrerGame implements MiniGame {
  readonly kind = 'hilo' as const;
  private state: BusState;
  private guesses = new Map<string, BusTipp>();
  private deck: BusCard[] = [];
  private deadline = 0;
  private timers = new Timers();
  /** Neuer, gemischter Stapel (Tests geben einen festen vor) */
  private newDeck: () => BusCard[];
  /** Pyramide: Reihen, Stapel fürs Austeilen (Handkarten der Reihe nach, dann die Pyramide), Handkarten, Entscheidungen */
  private rows: number[];
  private hand: number;
  private newPyrDeck: () => BusCard[];
  private hands = new Map<string, BusCard[]>();
  private pyrCards: BusCard[] = [];
  /** Hat zur aktuellen Pyramidenkarte entschieden (gepasst oder nichts Passendes mehr) */
  private decided = new Set<string>();

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    opts: {
      fragen?: BusState['fragen'];
      passes?: number;
      deck?: () => BusCard[];
      /** Reihen der Pyramide ([] = ohne Pyramide) */
      pyramid?: number[];
      hand?: number;
      /** Stapel fürs Austeilen: erst `hand` Karten je Spieler (in `ids`-Reihenfolge), dann die Pyramide */
      pyrDeck?: () => BusCard[];
    } = {},
  ) {
    const fragen = opts.fragen && busFragenOk(opts.fragen) ? opts.fragen : BUS.FRAGEN;
    const passes = Math.max(1, opts.passes ?? BUS.DURCHGAENGE);
    this.newDeck = opts.deck ?? (() => shuffle(busDeck()));
    this.rows = (opts.pyramid ?? BUS.PYRAMIDE).filter((n) => n > 0);
    this.hand = Math.max(1, opts.hand ?? BUS.HAND);
    // Ein Blatt reicht bis 10 Spieler (4 × 10 + 10), sonst zwei zusammengemischt
    this.newPyrDeck = opts.pyrDeck ?? (() => shuffle(Array.from({ length: busDecksFor(ids.length, this.rows, this.hand) }, () => busDeck()).flat()));
    this.state = {
      pass: 1, passes, step: 0, fragen, round: 0, rounds: fragen.length * passes + busPyrSize(this.rows), sub: 'guess', endsIn: 0,
      cards: [], options: [], chosen: [], guesses: null, answer: null, answerText: '', roundSips: null, out: [],
      sips: Object.fromEntries(ids.map((id) => [id, 0])), pyr: null, driver: null,
    };
    this.deck = this.newDeck();
    this.ask();
  }

  private live() {
    return this.ids.filter((p) => this.ctx.isConnected(p));
  }

  /** Nächste verdeckte Karte: Tipps sammeln */
  private ask() {
    const s = this.state;
    s.round += 1;
    s.sub = 'guess';
    s.options = busOptions(s.fragen[s.step], s.cards);
    s.chosen = [];
    s.guesses = null;
    s.answer = null;
    s.answerText = '';
    s.roundSips = null;
    s.out = [];
    this.guesses.clear();
    this.deadline = phaseTimer(this.timers, BUS.GUESS_MS, () => this.reveal());
    this.ctx.onChange();
  }

  /** Karte umdrehen und abrechnen */
  private reveal() {
    const s = this.state;
    if (s.sub !== 'guess') return;
    this.timers.clear();
    const frage = s.fragen[s.step];
    const next = this.deck.shift() ?? this.newDeck()[0];
    const answer = busAnswer(frage, s.cards, next);
    s.answerText = busAnswerText(frage, s.cards, next, answer);
    s.cards = [...s.cards, next];
    s.answer = answer;
    s.guesses = Object.fromEntries(this.guesses);
    s.roundSips = {};
    s.out = [];
    for (const id of this.ids) {
      const g = this.guesses.get(id);
      // Handy weg und kein Tipp: diese Karte aussetzen (nicht für ihn wählen, nicht trinken lassen)
      if (!g && !this.ctx.isConnected(id)) {
        s.out.push(id);
        s.roundSips[id] = 0;
        continue;
      }
      const n = busSips(s.step, g, answer);
      s.roundSips[id] = n;
      s.sips[id] = (s.sips[id] ?? 0) + n;
    }
    s.sub = 'reveal';
    this.deadline = phaseTimer(this.timers, BUS.REVEAL_MS, () => this.advance());
    this.ctx.onChange();
  }

  /** Nach der Auflösung: nächste Karte, nächster Durchgang, Pyramide oder Endstation */
  private advance() {
    const s = this.state;
    if (s.sub !== 'reveal') return;
    this.timers.clear();
    if (s.step + 1 < s.fragen.length) {
      s.step += 1;
      return this.ask();
    }
    if (s.pass < s.passes) {
      s.pass += 1;
      s.step = 0;
      s.cards = [];
      this.deck = this.newDeck();
      return this.ask();
    }
    s.options = [];
    if (this.rows.length) return this.deal();
    // Ohne Pyramide fährt, wer die meisten Schlücke hat
    const most = Math.max(0, ...this.ids.map((id) => s.sips[id] ?? 0));
    s.driver = most ? { ids: this.ids.filter((id) => s.sips[id] === most), cards: 0, sips: 0 } : null;
    this.over();
  }

  // ---------------------------------------------------------------- Pyramide

  /** Handkarten austeilen (nur privat), Pyramide verdeckt hinlegen */
  private deal() {
    const s = this.state;
    const size = busPyrSize(this.rows);
    const need = this.ids.length * this.hand + size;
    const stapel = [...this.newPyrDeck()];
    while (stapel.length < need) stapel.push(...shuffle(busDeck()));
    this.hands.clear();
    for (const id of this.ids) this.hands.set(id, busSortHand(stapel.splice(0, this.hand)));
    this.pyrCards = stapel.splice(0, size);
    this.decided.clear();
    s.sub = 'deal';
    s.chosen = [];
    s.guesses = null;
    s.answer = null;
    s.answerText = '';
    s.roundSips = null;
    s.out = [];
    s.pyr = {
      rows: [...this.rows], cards: Array.from({ length: size }, () => null), idx: -1,
      hand: Object.fromEntries(this.ids.map((id) => [id, this.hand])), lays: [], waiting: 0, next: false,
    };
    this.deadline = phaseTimer(this.timers, BUS.DEAL_MS, () => this.flipPyr());
    this.ctx.onChange();
  }

  /** Nächste Pyramidenkarte aufdecken – nach der Spitze: Busfahrer bestimmen */
  private flipPyr() {
    const s = this.state;
    const p = s.pyr;
    if (!p || (s.sub !== 'deal' && s.sub !== 'pyr')) return;
    this.timers.clear();
    this.deadline = 0;
    if (p.idx + 1 >= p.cards.length) return this.endPyramid();
    p.idx += 1;
    p.cards[p.idx] = this.pyrCards[p.idx];
    p.next = false;
    s.round += 1;
    s.sub = 'pyr';
    this.decided.clear();
    this.checkPyr();
    this.ctx.onChange();
  }

  private pyrCard(): BusCard | null {
    const p = this.state.pyr;
    return this.state.sub === 'pyr' && p && p.idx >= 0 ? p.cards[p.idx] : null;
  }

  /** Wer zur aufgedeckten Karte noch entscheiden muss: verbunden, passende Karte, weder gepasst noch alles abgelegt */
  private pending(): string[] {
    const card = this.pyrCard();
    if (!card) return [];
    return this.ids.filter((id) => this.ctx.isConnected(id) && !this.decided.has(id) && busMatches(this.hands.get(id) ?? [], card).length > 0);
  }

  /** Wartezähler aktualisieren; haben alle entschieden, bleibt die Karte kurz stehen, dann die nächste */
  private checkPyr() {
    const p = this.state.pyr;
    if (!p || this.state.sub !== 'pyr') return;
    p.waiting = this.pending().length;
    if (!p.waiting && !p.next) {
      p.next = true;
      this.deadline = phaseTimer(this.timers, BUS.PYR_NEXT_MS, () => this.flipPyr());
    }
  }

  /** Pyramide fertig: Busfahrer = meiste Handkarten übrig (unter den Verbundenen), trinkt pro Karte einen Schluck */
  private endPyramid() {
    const s = this.state;
    const p = s.pyr!;
    const d = busDriver(p.hand, this.live());
    s.driver = d ? { ...d, sips: busDriverSips(d.cards) } : null;
    for (const id of s.driver?.ids ?? []) s.sips[id] = (s.sips[id] ?? 0) + s.driver!.sips;
    p.waiting = 0;
    p.next = false;
    this.over();
  }

  /** Endstation: der TV zeigt, wie der Bus hält und alle aussteigen – dann das Ergebnis */
  private over() {
    const s = this.state;
    s.sub = 'over';
    s.options = [];
    this.deadline = phaseTimer(this.timers, BUS.OVER_MS + BUS.OVER_PER_PLAYER_MS * this.ids.length, () => this.end());
    this.ctx.onChange();
  }

  private end() {
    this.timers.clear();
    const s = this.state;
    const sips = Object.fromEntries(this.ids.map((id) => [id, s.sips[id] ?? 0]));
    this.ctx.finish({
      groups: groupByScore(this.ids, (id) => sips[id]),
      details: Object.fromEntries(this.ids.map((id) => [id, sipText(sips[id])])),
      subtitle: this.subtitle(s.driver, sips),
      sips,
    });
  }

  private subtitle(d: BusDriver | null, sips: Record<string, number>) {
    const names = (ids: string[]) => ids.map((id) => this.ctx.nameOf(id)).join(', ');
    if (!d) {
      if (this.rows.length) return 'Alle Karten los – keiner muss Bus fahren!';
      return 'Keiner musste trinken – der Bus fährt nüchtern weiter!';
    }
    if (!d.cards) {
      const most = sips[d.ids[0]] ?? 0;
      return d.ids.length === 1 ? `${names(d.ids)} fährt den Bus (${sipText(most)}).` : `Busfahrer: ${names(d.ids)} (je ${sipText(most)}).`;
    }
    const rest = `${d.cards === 1 ? '1 Karte' : `${d.cards} Karten`} übrig, +${sipText(d.sips)}`;
    return d.ids.length === 1 ? `${names(d.ids)} fährt den Bus (${rest}).` : `Busfahrer: ${names(d.ids)} (je ${rest}).`;
  }

  // ---------------------------------------------------------------- VIP / Eingaben

  skippable(): SkipInfo | null {
    const s = this.state;
    if (s.sub === 'guess') {
      const missing = this.live().filter((p) => !this.guesses.has(p));
      return { label: waitLabel(this.ctx, missing, 'Tipp', 'Karte jetzt aufdecken') };
    }
    if (s.sub === 'reveal') {
      const more = s.step + 1 < s.fragen.length || s.pass < s.passes;
      return { label: more ? 'Nächste Karte' : this.rows.length ? 'Zur Pyramide' : 'Zur Endstation', info: true };
    }
    if (s.sub === 'deal') return { label: 'Erste Karte aufdecken', info: true };
    if (s.sub === 'pyr') {
      const p = s.pyr!;
      const last = p.idx + 1 >= p.cards.length;
      // Wer noch überlegt, wird bewusst nicht genannt (sonst wüssten alle, wer eine passende Karte hat)
      return { label: last ? 'Zur Endstation' : 'Nächste Karte', info: this.pending().length === 0 };
    }
    if (s.sub === 'over') return { label: 'Zum Ergebnis', info: true };
    return null;
  }

  /** VIP überspringt: beim Tippen liegt daneben, wer nicht getippt hat; in der Pyramide behält man seine Karten */
  skip() {
    const s = this.state;
    if (s.sub === 'guess') this.reveal();
    else if (s.sub === 'reveal') this.advance();
    else if (s.sub === 'deal' || s.sub === 'pyr') this.flipPyr();
    else if (s.sub === 'over') this.end();
  }

  input(id: string, action: string, payload: unknown) {
    if (action === 'lay') return this.lay(id, asRecord(payload));
    if (action === 'pass') return this.pass(id, asRecord(payload));
    const s = this.state;
    if (action !== 'guess' || s.sub !== 'guess' || !this.ids.includes(id) || this.guesses.has(id)) return;
    const p = asRecord(payload);
    // Tipp nur für die aktuelle Karte (ein verspäteter Tipp von der vorigen zählt nicht)
    if (p.round !== undefined && p.round !== s.round) return;
    const tipp = p.tipp as BusTipp;
    if (!s.options.includes(tipp)) return;
    this.guesses.set(id, tipp);
    s.chosen = [...this.guesses.keys()];
    if (this.allIn()) this.reveal();
    else this.ctx.onChange();
  }

  /** Handkarte mit gleichem Wert ablegen und die Schlücke der Reihe an `to` verteilen */
  private lay(id: string, p: Record<string, unknown>) {
    const s = this.state;
    const pyr = s.pyr;
    const card = this.pyrCard();
    if (!pyr || !card || p.idx !== pyr.idx || !this.ids.includes(id) || this.decided.has(id)) return;
    const to = String(p.to ?? '');
    if (to === id || !this.ids.includes(to)) return;
    const hand = this.hands.get(id) ?? [];
    const match = busMatches(hand, card);
    if (!match.length) return;
    const i = match.find((k) => hand[k].suit === p.suit) ?? match[0];
    const [laid] = hand.splice(i, 1);
    const n = busPyrSips(pyr.idx, pyr.rows);
    s.sips[to] = (s.sips[to] ?? 0) + n;
    pyr.lays = [...pyr.lays, { idx: pyr.idx, by: id, to, card: laid, sips: n }];
    pyr.hand[id] = hand.length;
    if (!busMatches(hand, card).length) this.decided.add(id);
    this.checkPyr();
    this.ctx.onChange();
  }

  /** Passen: übrige passende Karten behalten (vielleicht kommt der Wert weiter oben noch mal) */
  private pass(id: string, p: Record<string, unknown>) {
    const pyr = this.state.pyr;
    if (!pyr || !this.pyrCard() || p.idx !== pyr.idx || !this.ids.includes(id) || this.decided.has(id)) return;
    this.decided.add(id);
    this.checkPyr();
    this.ctx.onChange();
  }

  /** Alle Verbundenen haben getippt (und mindestens einer überhaupt) */
  private allIn() {
    const live = this.live();
    return this.guesses.size > 0 && live.every((p) => this.guesses.has(p));
  }

  snapshot(): MiniSnapshot {
    return { kind: 'hilo', state: { ...this.state, endsIn: endsIn(this.deadline) } };
  }

  /** Nur die eigenen Handkarten – nie im Snapshot */
  privateFor(id: string): PrivateState {
    const hand = this.hands.get(id);
    if (!hand) return null;
    const p = this.state.pyr;
    return { kind: 'hilo', state: { idx: p?.idx ?? -1, hand: [...hand], match: busMatches(hand, this.pyrCard()), decided: this.decided.has(id) } };
  }

  playerDisconnected(_id: string) {
    if (this.state.sub === 'guess' && this.allIn()) return this.reveal();
    this.checkPyr();
    this.ctx.onChange();
  }

  dispose() {
    this.timers.clear();
  }
}
