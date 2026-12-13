import type { MiniSnapshot, PrivateState, SkipInfo } from '../shared/types';
import { possessive } from '../shared/players';
import {
  WB,
  type WbConfig,
  type WbPrivate,
  type WbState,
  type WbStatus,
  type WbSub,
  wbDeal,
  wbDefaultConfig,
  wbFixConfig,
  wbHint,
  wbSwapPick,
  wbToggleCat,
  wbToggleGroup,
  wbToggleUni,
} from '../shared/werbinich';
import { type MiniCtx, type MiniGame, Timers, asRecord, endsIn, shuffle } from './minigame';

/**
 * Gedächtnis für den Abend (bis zum Serverneustart): die Auswahl des VIP (gilt auch für „Nochmal“) und was schon
 * dran war – Kategorien und Figuren wiederholen sich erst, wenn nichts Neues mehr passt.
 */
const memory: { config: WbConfig | null; cats: string[]; chars: string[] } = { config: null, cats: [], chars: [] };
const MEMORY_CHARS = 300;

/** Nur für Tests: Gedächtnis leeren */
export function resetWerbinichMemory() {
  Object.assign(memory, { config: null, cats: [], chars: [] });
}

/**
 * Wer bin ich? – jeder bekommt eine Figur, die alle anderen am Handy sehen, nur er selbst nicht.
 *
 * `setup`: Der VIP schaltet Welten an/aus und wählt den Tipp (Zufall oder bestimmte Kategorien, mischbar), dann „Los“.
 * `play`: Reihum fragt einer (`turn`) mit Ja/Nein-Fragen; „Weiter“ gibt ab (der Fragende selbst, VIP/Laptop per
 * Überspringen). „Erraten!“ darf jeder für den Fragenden drücken (auch er selbst, wenn alle Ja rufen), „Auflösen“
 * jeder für sich, „Kennen wir nicht“ tauscht die Figur eines anderen gegen eine aus derselben Kategorie.
 * Offline-Spieler werden beim Weitergeben übersprungen, aber nie automatisch – kein Zeitlimit. `over`: Am TV werden
 * alle Figuren aufgedeckt, dann Ergebnis: wer mit den wenigsten eigenen Zügen erraten hat, gewinnt.
 *
 * Geheim: Wer welche Figur hat, steht nur in `privateFor()` (jeder bekommt die der anderen); der Stand enthält nur
 * aufgedeckte Figuren.
 */
export class WerbinichGame implements MiniGame {
  readonly kind = 'werbinich' as const;
  private sub: WbSub = 'setup';
  private config: WbConfig;
  /** Mitspieler in Zug-Reihenfolge (fest ab dem Austeilen) */
  private order: string[] = [];
  private cat: string | null = null;
  private chars = new Map<string, string>();
  /** Figuren, die diese Runde per „Kennen wir nicht“ rausgeflogen sind */
  private rejected = new Set<string>();
  private status: Record<string, WbStatus> = {};
  private turns: Record<string, number> = {};
  private turn: string | null = null;
  private turnNo = 0;
  private fx: WbState['fx'] = null;
  private fxN = 0;
  private deal = 0;
  private deadline = 0;
  private finished = false;
  private timers = new Timers();

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    this.config = memory.config ? wbFixConfig(memory.config) : wbDefaultConfig();
  }

  /** Wer mitspielt bzw. mitspielen wird (nicht vom VIP entfernt) */
  private active() {
    return (this.sub === 'setup' ? this.ids : this.order).filter((id) => !this.ctx.isGone?.(id));
  }

  private isOpen(id: string) {
    return this.status[id] === 'open' && !this.ctx.isGone?.(id);
  }

  snapshot(): MiniSnapshot {
    const shown: Record<string, string> = {};
    for (const [id, ch] of this.chars) if (this.sub === 'over' || this.status[id] !== 'open') shown[id] = ch;
    const state: WbState = {
      sub: this.sub,
      config: this.config,
      players: this.sub === 'setup' ? this.active() : [...this.order],
      cat: this.cat,
      hint: this.sub === 'setup' ? '' : wbHint(this.cat, this.order.length),
      turn: this.turn,
      turnNo: this.turnNo,
      status: this.status,
      turns: this.turns,
      shown,
      fx: this.fx,
      spare: this.sub === 'play' && this.swapPick() !== null,
      deal: this.deal,
      endsIn: endsIn(this.deadline),
    };
    return { kind: 'werbinich', state };
  }

  privateFor(id: string): PrivateState {
    if (this.sub === 'setup') return null;
    const others: Record<string, string> = {};
    const own = this.order.includes(id);
    for (const [pid, ch] of this.chars) {
      if (pid === id && this.sub !== 'over' && this.status[pid] === 'open') continue;
      others[pid] = ch;
    }
    // Zuschauer (kam erst später dazu) sehen alle Figuren – sie spielen nicht mit
    const state: WbPrivate = { deal: this.deal, others: own || this.sub === 'over' ? others : Object.fromEntries(this.chars) };
    return { kind: 'werbinich', state };
  }

  /** Nur VIP/Laptop (prüft der Raum): Auswahl in `setup`, Zug weitergeben bzw. Spiel beenden in `play` */
  vipAction(action: string) {
    if (this.sub === 'setup') {
      if (action === 'start' || action === 'next') return this.start();
      let c = this.config;
      if (action.startsWith('uni:')) c = wbToggleUni(c, action.slice(4));
      else if (action.startsWith('ugroup:')) c = wbToggleGroup(c, action.slice(7));
      else if (action.startsWith('cat:')) c = wbToggleCat(c, action.slice(4));
      else if (action === 'mode:zufall' || action === 'mode:wahl') c = wbFixConfig({ ...c, mode: action.slice(5) });
      else if (action === 'reset') c = wbDefaultConfig();
      else return;
      this.config = c;
      memory.config = c;
      this.ctx.onChange();
      return;
    }
    if (this.sub !== 'play') return;
    if (action === 'next') this.passTurn();
    else if (action === 'end') this.over();
    else return;
    this.ctx.onChange();
  }

  input(id: string, action: string, payload: unknown) {
    if (this.sub !== 'play' || !this.order.includes(id)) return;
    const p = asRecord(payload);
    const target = typeof p.target === 'string' ? p.target : '';
    // Zug-Nummer bzw. gesehene Figur mitschicken: ein Tipp kurz nach dem Wechsel trifft sonst den Falschen
    const sameTurn = p.turn === undefined || p.turn === this.turnNo;
    if (action === 'next') {
      if (id !== this.turn || !sameTurn) return;
      this.passTurn();
    } else if (action === 'solved') {
      if (target !== this.turn || !this.isOpen(target) || !sameTurn) return;
      this.reveal(target, 'solved');
    } else if (action === 'give') {
      if (!this.isOpen(id)) return;
      this.reveal(id, 'given');
    } else if (action === 'swap') {
      if (target === id || !this.isOpen(target)) return;
      if (typeof p.char === 'string' && p.char !== this.chars.get(target)) return;
      if (!this.swap(target)) return;
    } else return;
    this.ctx.onChange();
  }

  skippable(): SkipInfo | null {
    if (this.sub !== 'play' || !this.turn) return null;
    return { label: `${possessive(this.ctx.nameOf(this.turn))} Zug überspringen` };
  }

  skip() {
    if (this.sub === 'play') this.passTurn();
  }

  playerDisconnected(id: string) {
    // Vom VIP entfernt → kommt nicht wieder: sein Zug geht weiter, ohne ihn ist das Spiel evtl. vorbei
    if (this.sub === 'play' && this.ctx.isGone?.(id)) {
      if (!this.order.some((pid) => this.isOpen(pid))) this.over();
      else if (this.turn === id) this.passTurn();
    }
    this.ctx.onChange();
  }

  dispose() {
    this.timers.clear();
  }

  // ---------------------------------------------------------------- Ablauf

  private start() {
    const players = this.active();
    if (players.length < WB.MIN_PLAYERS) return;
    const d = wbDeal(this.config, players.length, { cats: memory.cats, chars: memory.chars });
    if (!d) return;
    this.order = shuffle(players);
    this.chars.clear();
    this.order.forEach((id, i) => this.chars.set(id, d.chars[i]));
    this.cat = d.cat;
    this.rejected.clear();
    this.status = Object.fromEntries(this.order.map((id) => [id, 'open' as const]));
    this.turns = Object.fromEntries(this.order.map((id) => [id, 0]));
    this.sub = 'play';
    this.deal += 1;
    memory.config = this.config;
    if (d.cat) memory.cats.push(d.cat);
    this.remember(d.chars);
    this.setTurn(this.nextAfter(null));
    this.ctx.onChange();
  }

  private remember(chars: string[]) {
    memory.chars.push(...chars);
    if (memory.chars.length > MEMORY_CHARS) memory.chars.splice(0, memory.chars.length - MEMORY_CHARS);
  }

  /** Nächster offener Spieler nach `cur` in der Reihenfolge – verbundene zuerst, sonst irgendein offener */
  private nextAfter(cur: string | null): string | null {
    const n = this.order.length;
    const start = cur ? this.order.indexOf(cur) : -1;
    let fallback: string | null = null;
    for (let k = 1; k <= n; k++) {
      const id = this.order[(start + k + n) % n];
      if (!this.isOpen(id)) continue;
      if (this.ctx.isConnected(id)) return id;
      fallback ??= id;
    }
    return fallback;
  }

  private setTurn(id: string | null) {
    this.turn = id;
    if (!id) return;
    this.turns[id] = (this.turns[id] ?? 0) + 1;
    this.turnNo += 1;
  }

  private passTurn() {
    if (this.sub !== 'play') return;
    const next = this.nextAfter(this.turn);
    if (!next) return this.over();
    this.setTurn(next);
  }

  private reveal(id: string, type: 'solved' | 'given') {
    this.status[id] = type;
    this.fx = { n: ++this.fxN, type, id };
    if (!this.order.some((pid) => this.isOpen(pid))) return this.over();
    if (this.turn === id) this.passTurn();
  }

  private swapPick() {
    return wbSwapPick(this.config, this.cat, this.chars.values(), this.rejected);
  }

  private swap(target: string): boolean {
    const old = this.chars.get(target);
    const pick = this.swapPick();
    if (!old || !pick) return false;
    this.rejected.add(old);
    this.chars.set(target, pick);
    this.remember([pick]);
    this.fx = { n: ++this.fxN, type: 'swap', id: target };
    return true;
  }

  private over() {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.turn = null;
    this.deadline = Date.now() + WB.OVER_MS;
    this.timers.later(WB.OVER_MS, () => this.finish());
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    const ids = this.order.filter((id) => !this.ctx.isGone?.(id));
    const solved = ids.filter((id) => this.status[id] === 'solved').sort((a, b) => this.turns[a] - this.turns[b]);
    const groups: string[][] = [];
    for (const id of solved) {
      const last = groups[groups.length - 1];
      if (last && this.turns[last[0]] === this.turns[id]) last.push(id);
      else groups.push([id]);
    }
    const rest = ids.filter((id) => this.status[id] !== 'solved');
    if (rest.length) groups.push(rest);
    const zuege = (n: number) => `${n} ${n === 1 ? 'Zug' : 'Züge'}`;
    const details: Record<string, string> = {};
    for (const id of ids) details[id] = this.status[id] === 'solved' ? `🎯 ${zuege(this.turns[id])}` : this.status[id] === 'given' ? '🏳️ aufgelöst' : '❓ offen';
    const best = solved.length ? groups[0] : [];
    const who = best.length > 2 ? `${best.length} Sieger` : best.map((id) => this.ctx.nameOf(id)).join(' & ');
    const subtitle = best.length ? `🏆 ${who} · ${zuege(this.turns[best[0]])}` : '🏳️ Keiner hat sich erraten';
    this.ctx.finish({ groups, details, subtitle });
  }
}
