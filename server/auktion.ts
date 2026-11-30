import type { MiniSnapshot, PrivateState, SkipInfo } from '../shared/types';
import {
  AUKTION,
  AUKTION_KATALOG,
  AUKTION_SERIEN,
  AUKTION_TIERS,
  type AuktionArt,
  type AuktionHint,
  type AuktionItem,
  type AuktionState,
  type AuktionTier,
  type AuktionTotal,
  type AuktionVerdict,
  auktionRounds,
  euro,
  fakeWord,
  setBonus,
} from '../shared/auktion';
import { type MiniCtx, type MiniGame, Timers, asRecord, endsIn, groupByScore, waitLabel } from './minigame';

// ---------------------------------------------------------------- Fundstücke und Hinweise (rein, für Tests exportiert)

/** Ein Fundstück mit allem, was nur der Server kennt */
export interface AuktionLot {
  art: AuktionArt;
  name: string;
  tier: AuktionTier;
  value: number;
  set: string | null;
  piece: number;
}

type Rnd = () => number;
const randInt = (rnd: Rnd, a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T>(rnd: Rnd, arr: readonly T[]) => arr[Math.floor(rnd() * arr.length)];
const shuffled = <T>(rnd: Rnd, arr: readonly T[]) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const down5 = (v: number) => Math.max(0, Math.floor(v / 5) * 5);
const up5 = (v: number) => Math.ceil(v / 5) * 5;

/**
 * Fundstücke eines Spiels: eine Serie mit 3 Teilen, dazu Einzelstücke – 1–2 Nieten (bei 10 Stücken 2–3),
 * 1–2 Schätze, der Rest halb normal, halb wertvoll. Reihenfolge gemischt, keine Sorte doppelt.
 */
export function auktionLots(players: number, rnd: Rnd = Math.random): AuktionLot[] {
  const rounds = auktionRounds(players);
  const serie = pick(rnd, AUKTION_SERIEN);
  const singles = rounds - AUKTION.SET_SIZE;
  const fakes = 1 + (rnd() < 0.6 ? 1 : 0) + (rounds >= 10 ? 1 : 0);
  const treasures = 1 + (rnd() < 0.5 ? 1 : 0);
  const tiers: AuktionTier[] = [];
  for (let i = 0; i < singles; i++) tiers.push(i < fakes ? 'fake' : i < fakes + treasures ? 'schatz' : rnd() < 0.5 ? 'normal' : 'wert');
  const kat = shuffled(rnd, AUKTION_KATALOG).slice(0, singles);
  const value = (t: AuktionTier) => randInt(rnd, ...AUKTION_TIERS[t]);
  const lots: AuktionLot[] = kat.map((k, i) => ({ art: k.art, name: pick(rnd, k.names), tier: tiers[i], value: value(tiers[i]), set: null, piece: 0 }));
  for (let i = 1; i <= AUKTION.SET_SIZE; i++) lots.push({ art: serie.art, name: serie.name, tier: 'set', value: value('set'), set: serie.id, piece: i });
  const out = shuffled(rnd, lots);
  // Serienteile in aufsteigender Nummer (1/3 kommt vor 2/3)
  let n = 0;
  for (const l of out) if (l.set) l.piece = ++n;
  return out;
}

/** Ein wahrer, aber unscharfer Hinweis zu einem Wert (je nach Klasse) */
function vagueHint(rnd: Rnd, item: number, lot: AuktionLot): AuktionHint {
  const v = lot.value;
  if (lot.tier === 'fake') return rnd() < 0.55 ? { item, kind: 'fake', lo: null, hi: AUKTION_TIERS.fake[1] } : { item, kind: 'max', lo: null, hi: pick(rnd, [10, 15]) };
  if (lot.tier === 'schatz') {
    if (rnd() < 0.55) return { item, kind: 'min', lo: Math.max(40, down5(v - randInt(rnd, 8, 25))), hi: null };
    const lo = Math.max(30, down5(v - randInt(rnd, 0, 30)));
    return { item, kind: 'range', lo, hi: Math.max(lo + 30, up5(v)) };
  }
  const r = rnd();
  if (r < 0.5) {
    const lo = down5(Math.max(AUKTION_TIERS.normal[0] - 2, v - randInt(rnd, 0, 20)));
    return { item, kind: 'range', lo, hi: Math.max(lo + 20, up5(v)) };
  }
  if (r < 0.7) return { item, kind: 'min', lo: Math.max(10, down5(v - randInt(rnd, 4, 15))), hi: null };
  if (r < 0.85) return { item, kind: 'max', lo: null, hi: up5(v + randInt(rnd, 4, 15)) };
  return { item, kind: 'echt', lo: 10, hi: null };
}

/**
 * Geheime Hinweise: zu jedem Einzelstück bekommt etwa die Hälfte der Spieler einen Hinweis, einer davon (ab 6 Spielern
 * zwei) den genauen Wert. Gleichmäßig verteilt – wer bisher wenig weiß, ist als Nächster dran. Serienteile bekommen
 * keine Hinweise (alle bescheiden, der Bonus ist öffentlich).
 */
export function auktionHints(lots: AuktionLot[], ids: string[], rnd: Rnd = Math.random): Map<string, AuktionHint[]> {
  const out = new Map<string, AuktionHint[]>(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  // Mehrere Versuche, der gleichmäßigste gewinnt (Hinweise und genaue Werte je höchstens 1 auseinander)
  let best: HintPlan | null = null;
  for (let t = 0; t < 12 && (!best || best.spread > 0); t++) {
    const plan = planHints(lots, ids, rnd);
    if (!best || plan.spread < best.spread) best = plan;
  }
  for (const p of best!.items) {
    const lot = lots[p.item];
    for (const id of p.experts) out.get(id)!.push({ item: p.item, kind: 'exact', lo: lot.value, hi: lot.value });
    for (const id of p.vague) out.get(id)!.push(vagueHint(rnd, p.item, lot));
  }
  for (const hs of out.values()) hs.sort((a, b) => a.item - b.item);
  return out;
}

interface HintPlan {
  items: { item: number; experts: string[]; vague: string[] }[];
  /** Wie weit Hinweise bzw. genaue Werte über 1 auseinanderliegen (0 = gleichmäßig) */
  spread: number;
}

/** Wer weiß was: erst die Experten (genauer Wert), dann die übrigen Hinweise – wer bisher wenig weiß, ist dran */
function planHints(lots: AuktionLot[], ids: string[], rnd: Rnd): HintPlan {
  const count = new Map(ids.map((id) => [id, 0]));
  const exact = new Map(ids.map((id) => [id, 0]));
  const per = Math.max(1, Math.min(ids.length, Math.round(ids.length / 2)));
  const exactPer = Math.min(per, ids.length >= 6 ? 2 : 1);
  /** Die `k` mit den wenigsten (erst nach `a`, bei Gleichstand nach `b`, sonst Zufall) */
  const fewest = (pool: string[], a: Map<string, number>, b: Map<string, number>, k: number) =>
    shuffled(rnd, pool)
      .sort((x, y) => a.get(x)! - a.get(y)! || b.get(x)! - b.get(y)!)
      .slice(0, k);
  const items: HintPlan['items'] = [];
  lots.forEach((lot, i) => {
    if (lot.set) return;
    const experts = fewest(ids, exact, count, exactPer);
    const vague = fewest(
      ids.filter((id) => !experts.includes(id)),
      count,
      exact,
      per - experts.length,
    );
    for (const id of [...experts, ...vague]) count.set(id, count.get(id)! + 1);
    for (const id of experts) exact.set(id, exact.get(id)! + 1);
    items.push({ item: i, experts, vague });
  });
  // Ausgleichen: Wer zwei Hinweise mehr hat als ein anderer, gibt einen unscharfen ab (wo der andere noch keinen hat)
  for (let guard = 0; guard < 50; guard++) {
    const sorted = [...ids].sort((a, b) => count.get(a)! - count.get(b)!);
    const lo = sorted[0];
    const hi = sorted[sorted.length - 1];
    if (count.get(hi)! - count.get(lo)! <= 1) break;
    const swap = items.find((p) => p.vague.includes(hi) && !p.vague.includes(lo) && !p.experts.includes(lo));
    if (!swap) break;
    swap.vague[swap.vague.indexOf(hi)] = lo;
    count.set(hi, count.get(hi)! - 1);
    count.set(lo, count.get(lo)! + 1);
  }
  const over = (m: Map<string, number>) => Math.max(0, Math.max(...m.values()) - Math.min(...m.values()) - 1);
  return { items, spread: over(count) + over(exact) };
}

/** Urteil der Gutachterin zu einem Stück */
export function verdictOf(lot: AuktionLot): AuktionVerdict {
  if (lot.tier === 'set') return 'serie';
  if (lot.tier === 'schatz') return 'schatz';
  if (lot.tier === 'fake') return fakeWord(lot.art) ? 'fake' : 'plunder';
  return 'solide';
}

/** Endstand: Kasse + Wert der eigenen Stücke + Serien-Bonus */
export function auktionTotals(ids: string[], money: Record<string, number>, lots: AuktionLot[], owners: (string | null)[]): Record<string, AuktionTotal> {
  return Object.fromEntries(
    ids.map((id) => {
      const mine = lots.filter((_, i) => owners[i] === id);
      const goods = mine.reduce((sum, l) => sum + l.value, 0);
      const bonus = setBonus(mine.filter((l) => l.set).length);
      const cash = money[id] ?? 0;
      return [id, { cash, goods, bonus, total: cash + goods + bonus }];
    }),
  );
}

// ---------------------------------------------------------------- Spiel

/**
 * Flohmarkt-Auktion (à la Kuhhandel).
 * Auf dem Hinterhof-Trödelmarkt kommen 8–10 Fundstücke nacheinander unter den Hammer. Jeder startet mit 100 € Spielgeld
 * und kennt zu manchen Stücken einen geheimen Hinweis („zwischen 20 und 40 €“, „Fälschung!“, bei 1–2 Spielern der genaue
 * Wert). Alle bieten verdeckt am Handy (kein Zeitlimit – weiter, wenn alle Verbundenen geboten haben oder VIP/Laptop
 * weiterschalten; wer fehlt, bietet 0). Das höchste Gebot zahlt, Gleichstand entscheidet das Los. Bei etwa jedem
 * dritten Einzelstück verrät die Gutachterin gleich, ob es ein Schatz, eine Fälschung oder solide Ware ist – die Werte
 * deckt erst die Gutachter-Show am Ende auf. Ergebnis: Kasse + Wert der Fundstücke + Serien-Bonus (2 Teile +15, 3 +45).
 */
export class AuktionGame implements MiniGame {
  readonly kind = 'auktion' as const;
  private state: AuktionState;
  private lots: AuktionLot[];
  private hints: Map<string, AuktionHint[]>;
  private bids = new Map<string, number>();
  /** Bei diesen Stücken urteilt die Gutachterin gleich nach dem Zuschlag */
  private verdictAt: Set<number>;
  private deadline = 0;
  private timers = new Timers();
  private pending: (() => void) | null = null;
  private seq = 0;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    private rnd: Rnd = Math.random,
  ) {
    this.lots = auktionLots(ids.length, rnd);
    this.hints = auktionHints(this.lots, ids, rnd);
    const singles = this.lots.map((l, i) => (l.set ? -1 : i)).filter((i) => i >= 0);
    this.verdictAt = new Set(shuffled(rnd, singles).slice(0, Math.round(singles.length * AUKTION.VERDICT_SHARE)));
    this.state = {
      sub: 'bid',
      round: 0,
      rounds: this.lots.length,
      endsIn: 0,
      players: [...ids],
      money: Object.fromEntries(ids.map((id) => [id, AUKTION.START_MONEY])),
      items: this.lots.map((l, idx): AuktionItem => ({ idx, art: l.art, name: l.name, set: l.set, piece: l.piece, status: 'wait', owner: null, price: null, verdict: null, value: null })),
      set: this.lots.find((l) => l.set)?.set ?? AUKTION_SERIEN[0].id,
      bidDone: [],
      result: null,
      shown: 0,
      bonus: null,
      totals: null,
    };
    this.startRound(1);
  }

  // ---------------------------------------------------------------- Ablaufsteuerung (wie Lügen-Lexikon)

  /** Nächsten Schritt nach `ms` ausführen (null = erst, wenn alle fertig sind) – VIP/Laptop können ihn vorziehen */
  private schedule(ms: number | null, fn: () => void) {
    this.timers.clear();
    this.deadline = ms === null ? 0 : Date.now() + ms;
    const token = ++this.seq;
    const run = () => {
      if (this.seq !== token) return;
      this.seq++;
      this.pending = null;
      this.timers.clear();
      fn();
    };
    this.pending = run;
    if (ms !== null) this.timers.later(ms, run);
  }

  /** Alle fertig → kurz durchatmen, dann weiter */
  private soon(ms: number = AUKTION.ALL_IN_MS) {
    const run = this.pending;
    if (!run) return;
    this.timers.clear();
    this.timers.later(ms, run);
  }

  /**
   * Auf wen gewartet wird: Verbundene (bzw. in der Gnadenfrist) – auf dem Spielbrett auch auf Handys, die gerade
   * weg sind (nur vom VIP Entfernte nicht). Wer fehlt, bietet beim Zuschlag 0.
   */
  private waitsFor = (id: string) => (this.ctx.board ? !this.ctx.isGone?.(id) : this.ctx.isConnected(id));

  // ---------------------------------------------------------------- Bieten

  private startRound(round: number) {
    const s = this.state;
    s.round = round;
    s.sub = 'bid';
    s.bidDone = [];
    s.result = null;
    this.bids.clear();
    const it = s.items[round - 1];
    it.status = 'now';
    this.schedule(AUKTION.BID_MS, () => this.hammer());
    this.ctx.onChange();
    this.checkAllDone();
  }

  private hammer() {
    const s = this.state;
    const i = s.round - 1;
    const it = s.items[i];
    const lot = this.lots[i];
    const bids: Record<string, number> = Object.fromEntries(this.ids.map((id) => [id, this.bids.get(id) ?? 0]));
    const top = Math.max(0, ...Object.values(bids));
    let ms: number = AUKTION.SOLD_MS;
    if (top <= 0) {
      it.status = 'unsold';
      s.result = { winner: null, price: 0, bids, tie: [] };
      ms = AUKTION.UNSOLD_MS;
    } else {
      const best = this.ids.filter((id) => bids[id] === top);
      const winner = best[Math.floor(this.rnd() * best.length)];
      s.money[winner] -= top;
      it.status = 'sold';
      it.owner = winner;
      it.price = top;
      s.result = { winner, price: top, bids, tie: best.length > 1 ? best : [] };
      if (best.length > 1) ms += AUKTION.TIE_MS;
      if (this.verdictAt.has(i)) {
        it.verdict = verdictOf(lot);
        ms += AUKTION.VERDICT_MS;
      }
    }
    s.sub = 'sold';
    s.bidDone = [];
    this.schedule(ms, () => (s.round >= s.rounds ? this.startShow() : this.startRound(s.round + 1)));
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Gutachter-Show

  private startShow() {
    const s = this.state;
    s.sub = 'appraise';
    s.result = null;
    s.shown = 0;
    this.showStep();
  }

  /** Ein Stück mehr aufdecken – nach dem letzten der Serien-Bonus, dann der Endstand */
  private showStep() {
    const s = this.state;
    if (s.shown >= s.rounds + 1) return this.showFinal();
    s.shown += 1;
    if (s.shown <= s.rounds) {
      const it = s.items[s.shown - 1];
      const lot = this.lots[s.shown - 1];
      it.value = lot.value;
      it.verdict = verdictOf(lot);
    } else {
      s.bonus = Object.fromEntries(this.ids.map((id) => [id, setBonus(this.lots.filter((l, i) => l.set && s.items[i].owner === id).length)]));
    }
    this.schedule(s.shown <= s.rounds ? AUKTION.SHOW_MS : AUKTION.SET_MS, () => this.showStep());
    this.ctx.onChange();
  }

  private showFinal() {
    const s = this.state;
    s.sub = 'final';
    s.totals = auktionTotals(this.ids, s.money, this.lots, s.items.map((it) => it.owner));
    this.schedule(AUKTION.FINAL_MS, () => this.finish());
    this.ctx.onChange();
  }

  private finish() {
    const s = this.state;
    s.sub = 'over';
    this.pending = null;
    this.deadline = 0;
    this.timers.clear();
    const totals = s.totals ?? auktionTotals(this.ids, s.money, this.lots, s.items.map((it) => it.owner));
    this.ctx.onChange();
    this.timers.later(600, () =>
      this.ctx.finish({
        groups: groupByScore(this.ids, (id) => totals[id]?.total ?? 0),
        details: Object.fromEntries(
          this.ids.map((id) => {
            const t = totals[id];
            return [id, `${euro(t.total)}${t.bonus ? ' inkl. Serie' : ''}`];
          }),
        ),
        subtitle: this.subtitle(),
      }),
    );
  }

  /** Schnäppchen des Abends (größter Gewinn) – sonst der größte Reinfall */
  private subtitle(): string {
    const deals = this.state.items
      .map((it, i) => ({ it, lot: this.lots[i] }))
      .filter((d) => d.it.owner && d.it.price !== null && !d.lot.set)
      .map((d) => ({ ...d, gain: d.lot.value - d.it.price! }));
    if (!deals.length) return 'Niemand hat etwas ersteigert – die Kasse bleibt voll.';
    const best = deals.reduce((a, b) => (b.gain > a.gain ? b : a));
    if (best.gain > 0) return `Schnäppchen: ${this.ctx.nameOf(best.it.owner!)} – ${best.it.name} für ${euro(best.it.price!)}, wert ${euro(best.lot.value)}!`;
    const worst = deals.reduce((a, b) => (b.gain < a.gain ? b : a));
    return `Reinfall: ${this.ctx.nameOf(worst.it.owner!)} – ${worst.it.name} für ${euro(worst.it.price!)}, wert ${euro(worst.lot.value)}.`;
  }

  private checkAllDone() {
    const s = this.state;
    if (!this.pending || s.sub !== 'bid') return;
    const active = this.ids.filter(this.waitsFor);
    if (active.length && active.every((id) => this.bids.has(id))) this.soon();
  }

  // ---------------------------------------------------------------- Schnittstelle

  snapshot(): MiniSnapshot {
    return { kind: 'auktion', state: { ...this.state, endsIn: endsIn(this.deadline) } };
  }

  privateFor(id: string): PrivateState {
    if (!this.ids.includes(id)) return null;
    const s = this.state;
    return { kind: 'auktion', state: { round: s.round, sub: s.sub, bid: s.sub === 'bid' ? (this.bids.get(id) ?? null) : null, hints: this.hints.get(id) ?? [] } };
  }

  input(id: string, action: string, payload: unknown) {
    const s = this.state;
    if (!this.ids.includes(id) || s.sub !== 'bid') return;
    const p = asRecord(payload);
    if (Number(p.round) !== s.round) return;
    if (action === 'bid') {
      if (this.bids.has(id)) return;
      const v = Number(p.value);
      if (!Number.isInteger(v) || v < 0 || v > Math.min(AUKTION.MAX_BID, s.money[id] ?? 0)) return;
      this.bids.set(id, v);
      s.bidDone = this.ids.filter((x) => this.bids.has(x));
      this.ctx.onChange();
      return this.checkAllDone();
    }
    // Gebot zurücknehmen, solange der Hammer noch nicht gefallen ist
    if (action === 'unbid' && this.bids.has(id) && this.pending) {
      this.bids.delete(id);
      s.bidDone = this.ids.filter((x) => this.bids.has(x));
      // „Alle fertig“ war schon angestoßen → wieder warten
      this.timers.clear();
      this.ctx.onChange();
    }
  }

  /** VIP: Zuschlag, Gutachter-Show und Endstand vorziehen (Bieten nur über „Überspringen“) */
  vipAction(action: string) {
    if (action !== 'next' || !this.pending) return;
    const sub = this.state.sub;
    if (sub === 'sold' || sub === 'appraise' || sub === 'final') this.pending();
  }

  /** VIP/Laptop: jeden Schritt vorziehen – beim Bieten zählen fehlende Gebote als 0 */
  skippable(): SkipInfo | null {
    if (!this.pending) return null;
    const s = this.state;
    if (s.sub === 'bid') {
      const missing = this.ids.filter((id) => this.waitsFor(id) && !this.bids.has(id));
      return { label: waitLabel(this.ctx, missing, 'Gebot', 'Zuschlag erteilen') };
    }
    if (s.sub === 'sold') return { label: s.round >= s.rounds ? 'Zur Gutachter-Show' : 'Nächstes Fundstück', info: true };
    if (s.sub === 'appraise') return { label: 'Weiter', info: true };
    if (s.sub === 'final') return { label: 'Zur Auswertung', info: true };
    return null;
  }

  skip() {
    this.pending?.();
  }

  playerDisconnected(_id: string) {
    this.checkAllDone();
  }

  dispose() {
    this.timers.clear();
    this.pending = null;
  }
}
