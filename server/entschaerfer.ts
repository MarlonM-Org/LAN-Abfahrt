import type { MiniSnapshot, PrivateState, SkipInfo } from '../shared/types';
import {
  ENT,
  ENT_DIRS,
  ENT_DIR_ARROW,
  ENT_DIR_STEP,
  ENT_LAMPS,
  ENT_MOD_KINDS,
  type EntBotStep,
  type EntDir,
  type EntFx,
  type EntLamp,
  type EntModKind,
  type EntModView,
  type EntPage,
  type EntPrivate,
  type EntState,
  entBombMs,
  entHoldCount,
  entMorse,
  entMorsePlayMs,
} from '../shared/entschaerfer';
import {
  type EntEdge,
  type EntEdition,
  type EntMod,
  type Rng,
  buttonRule,
  canMove,
  entPages,
  glyphName,
  lampAnswer,
  lampName,
  makeEdge,
  makeEdition,
  makeMod,
  mazePath,
  morseChannel,
  shuffled,
  symbolOrder,
  wireLabel,
  wireRule,
} from './entschaerferRegeln';
import { type MiniCtx, type MiniGame, Timers, asRecord } from './minigame';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Stats {
  /** Als Entschärfer: entschärft / hochgegangen */
  safe: number;
  boom: number;
  /** Handbuch-Seiten vorgelesen (Anzahl verschiedener Seiten über alle Bomben) */
  pages: number;
}

/**
 * Bombenentschärfer – asymmetrisches Koop-Rätsel (à la Keep Talking and Nobody Explodes) im Kellerlabor.
 *
 * Pro Partie 2–3 Bomben (Spielbrett: eine), der Entschärfer wechselt reihum. Die Bombe (3–5 Module, mit jeder Bombe
 * mehr und schwerer) steht am TV für alle sichtbar, bedient wird sie nur am Handy des Entschärfers. Die Regeln stehen
 * im Handbuch, das auf die Handys der Experten verteilt ist – jeder Experte sieht nur seine Seiten (`privateFor`).
 * Fehler = Strike, 3 Strikes oder Uhr abgelaufen = BUMM. Alle gewinnen oder verlieren gemeinsam.
 *
 * Die Uhr ist echte Spieldauer (handelt nicht für Spieler); sie steht, solange das Handy des Entschärfers weg ist.
 * Dann können VIP/Laptop über „Überspringen“ einen neuen Entschärfer bestimmen.
 */
export class EntschaerferGame implements MiniGame {
  readonly kind = 'entschaerfer' as const;
  private ed: EntEdition;
  private book: Record<EntModKind, EntPage>;
  private state: EntState;
  private mods: EntMod[] = [];
  private edge: EntEdge = { serial: 'AAA-000', batteries: 0 };
  /** Reihenfolge der Entschärfer (Menschen zuerst, dann Bots) */
  private order: string[];
  /** Experte → Seiten dieser Bombe */
  private pages = new Map<string, EntModKind[]>();
  private stats = new Map<string, Stats>();
  private read = new Map<string, Set<EntModKind>>();
  private deadline = 0;
  private lastTick = Date.now();
  private fxSeq = 0;
  private tipSeq = 0;
  private tipKey = '';
  private tipAt = 0;
  private timers = new Timers();
  private ended = false;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    private rng: Rng = Math.random,
  ) {
    this.ed = makeEdition(rng);
    this.book = entPages(this.ed);
    const bot = (id: string) => !!ctx.isBot?.(id);
    this.order = [...shuffled(ids.filter((id) => !bot(id)), rng), ...shuffled(ids.filter(bot), rng)];
    for (const id of ids) {
      this.stats.set(id, { safe: 0, boom: 0, pages: 0 });
      this.read.set(id, new Set());
    }
    const bombs = ctx.board ? 1 : ids.length >= 3 ? 3 : 2;
    this.state = {
      sub: 'brief',
      endsIn: 0,
      bomb: 0,
      bombs,
      results: [],
      players: [...ids],
      defuser: this.order[0],
      experts: [],
      holders: {},
      clock: 0,
      clockTotal: 0,
      paused: false,
      strikes: 0,
      serial: '',
      batteries: 0,
      mods: [],
      sel: 0,
      why: null,
      fx: [],
      tip: null,
    };
    this.startBomb(0);
    this.timers.every(ENT.TICK_MS, () => this.tick());
  }

  // ---------------------------------------------------------------- Ablauf

  /**
   * Modul-Arten einer Bombe: 3, 4, 5 Module; die erste ohne Funk und Schacht, später mindestens eins davon.
   * Zum Testen erzwingt `ENT_MODULE=knopf,morse,schacht` diese Module (Rest zufällig aufgefüllt).
   */
  private pickKinds(level: number, n: number): EntModKind[] {
    const forced = (process.env.ENT_MODULE ?? '').split(',').filter((k): k is EntModKind => (ENT_MOD_KINDS as string[]).includes(k));
    if (forced.length) {
      const kinds = [...new Set([...forced, ...shuffled(ENT_MOD_KINDS, this.rng)])].slice(0, n);
      return ENT_MOD_KINDS.filter((k) => kinds.includes(k));
    }
    if (level === 0) {
      const rest = shuffled(['knopf', 'symbole', 'lampen'] as EntModKind[], this.rng);
      return ['draehte' as EntModKind, ...rest].slice(0, n);
    }
    for (;;) {
      const kinds = shuffled(ENT_MOD_KINDS, this.rng).slice(0, n);
      if (kinds.includes('morse') || kinds.includes('schacht')) return ENT_MOD_KINDS.filter((k) => kinds.includes(k));
    }
  }

  private startBomb(b: number) {
    const s = this.state;
    const level = this.ctx.board ? 1 : b;
    const n = this.ctx.board ? 4 : Math.min(5, 3 + b);
    this.edge = makeEdge(this.rng);
    this.mods = this.pickKinds(level, n).map((k) => makeMod(k, level, this.ed, this.rng));
    s.bomb = b;
    s.serial = this.edge.serial;
    s.batteries = this.edge.batteries;
    s.strikes = 0;
    s.sel = 0;
    s.why = null;
    s.tip = null;
    s.fx = [];
    this.tipKey = '';
    this.tipAt = 0;
    // Entschärfer reihum – wer gerade nicht verbunden ist, wird übersprungen
    const planned = this.order[b % this.order.length];
    s.defuser = this.ctx.isConnected(planned) ? planned : (this.nextDefuser(planned) ?? planned);
    this.deal();
    s.clockTotal = entBombMs(this.mods.map((m) => m.kind), s.experts.length);
    s.clock = s.clockTotal;
    s.paused = false;
    s.sub = 'brief';
    const ms = b === 0 ? ENT.FIRST_BRIEF_MS : ENT.BRIEF_MS;
    this.deadline = Date.now() + ms;
    this.timers.later(ms, () => this.toCountdown());
    this.ctx.onChange();
  }

  private toCountdown() {
    if (this.ended || this.state.sub !== 'brief') return;
    this.state.sub = 'countdown';
    this.deadline = Date.now() + ENT.COUNTDOWN_MS;
    this.timers.later(ENT.COUNTDOWN_MS, () => this.toDefuse());
    this.ctx.onChange();
  }

  private toDefuse() {
    if (this.ended || this.state.sub !== 'countdown') return;
    this.state.sub = 'defuse';
    this.deadline = 0;
    this.lastTick = Date.now();
    this.ctx.onChange();
  }

  /** Nächster verbundener Spieler nach `from` in der Reihenfolge (nicht `from` selbst) */
  private nextDefuser(from: string): string | null {
    const i = this.order.indexOf(from);
    for (let k = 1; k <= this.order.length; k++) {
      const id = this.order[(i + k) % this.order.length];
      if (id !== from && this.ctx.isConnected(id) && !this.ctx.isGone?.(id)) return id;
    }
    return null;
  }

  /**
   * Handbuch-Seiten auf die Experten verteilen: jede Seite mindestens einmal, jeder Experte mindestens eine Seite
   * (gibt es mehr Experten als Seiten, haben manche dieselbe). Verbundene Experten zuerst.
   */
  private deal() {
    const s = this.state;
    s.experts = this.ids.filter((id) => id !== s.defuser && !this.ctx.isGone?.(id));
    this.pages.clear();
    const active = s.experts.filter((id) => this.ctx.isConnected(id));
    const pool = shuffled(active.length ? active : s.experts, this.rng);
    const kinds = shuffled(this.mods.map((m) => m.kind), this.rng);
    const slots = Math.max(kinds.length, pool.length);
    for (let i = 0; i < slots && pool.length; i++) {
      const id = pool[i % pool.length];
      const k = kinds[i % kinds.length];
      const list = this.pages.get(id) ?? [];
      if (!list.includes(k)) list.push(k);
      this.pages.set(id, list);
    }
    for (const [id, list] of this.pages) list.sort((a, b) => ENT_MOD_KINDS.indexOf(a) - ENT_MOD_KINDS.indexOf(b));
    this.syncHolders();
  }

  private syncHolders() {
    const h: Partial<Record<EntModKind, string[]>> = {};
    for (const [id, list] of this.pages) for (const k of list) (h[k] ??= []).push(id);
    this.state.holders = h;
  }

  /** Seite ohne verbundenen Besitzer (Experte weg) → dem verbundenen Experten mit den wenigsten Seiten geben */
  private rescuePages(): boolean {
    const online = this.state.experts.filter((id) => this.ctx.isConnected(id));
    if (!online.length) return false;
    let changed = false;
    for (const m of this.mods) {
      const holders = this.state.holders[m.kind] ?? [];
      if (holders.some((id) => this.ctx.isConnected(id))) continue;
      const to = [...online].sort((a, b) => (this.pages.get(a)?.length ?? 0) - (this.pages.get(b)?.length ?? 0))[0];
      const list = this.pages.get(to) ?? [];
      list.push(m.kind);
      list.sort((a, b) => ENT_MOD_KINDS.indexOf(a) - ENT_MOD_KINDS.indexOf(b));
      this.pages.set(to, list);
      changed = true;
      this.syncHolders();
    }
    return changed;
  }

  private tick() {
    if (this.ended) return;
    const s = this.state;
    const now = Date.now();
    const dt = now - this.lastTick;
    this.lastTick = now;
    let changed = false;
    if (s.sub === 'brief' || s.sub === 'countdown' || s.sub === 'defuse') {
      if (this.rescuePages()) changed = true;
    }
    if (s.sub === 'defuse') {
      const away = !this.ctx.isConnected(s.defuser);
      if (away !== s.paused) {
        s.paused = away;
        changed = true;
        // Handy weg, während der Knopf gedrückt war → ohne Wertung loslassen
        if (away) for (const m of this.mods) if (m.kind === 'knopf' && m.held) Object.assign(m, { held: false, ring: null });
      }
      if (!s.paused) {
        s.clock = Math.max(0, s.clock - dt);
        if (s.clock <= 0) return this.explode('zeit');
      }
      if (this.botTips(now)) changed = true;
    }
    if (changed) this.ctx.onChange();
  }

  private fx(t: EntFx['t'], m: number, c?: string) {
    const s = this.state;
    s.fx.push({ seq: ++this.fxSeq, t, m, ...(c ? { c } : {}) });
    if (s.fx.length > ENT.FX_KEEP) s.fx.splice(0, s.fx.length - ENT.FX_KEEP);
  }

  private strike(m: number) {
    const s = this.state;
    const mod = this.mods[m];
    if (mod) mod.misses += 1;
    s.strikes += 1;
    this.fx('strike', m);
    if (s.strikes >= ENT.MAX_STRIKES) this.explode('fehler');
  }

  private solved(m: number) {
    this.mods[m].done = true;
    this.fx('solved', m);
    if (this.mods.every((x) => x.done)) return this.defused();
    // Nächstes offenes Modul vorwählen
    const next = this.mods.findIndex((x, i) => !x.done && i > m);
    this.state.sel = next >= 0 ? next : this.mods.findIndex((x) => !x.done);
  }

  private explode(why: 'zeit' | 'fehler') {
    const s = this.state;
    if (s.sub !== 'defuse') return;
    s.sub = 'boom';
    s.why = why;
    s.results.push('boom');
    this.stats.get(s.defuser)!.boom += 1;
    this.ctx.log?.('bombe_bumm', { p: s.defuser });
    this.afterBomb();
  }

  private defused() {
    const s = this.state;
    s.sub = 'safe';
    s.results.push('safe');
    this.stats.get(s.defuser)!.safe += 1;
    this.ctx.log?.('bombe_entschaerft', { p: s.defuser });
    this.afterBomb();
  }

  private afterBomb() {
    const s = this.state;
    s.tip = null;
    for (const m of this.mods) if (m.kind === 'knopf') Object.assign(m, { held: false, ring: null });
    for (const [id, list] of this.pages) for (const k of list) this.read.get(id)?.add(k);
    this.deadline = Date.now() + ENT.RESULT_MS;
    this.timers.later(ENT.RESULT_MS, () => {
      if (this.ended) return;
      if (s.bomb + 1 < s.bombs) this.startBomb(s.bomb + 1);
      else this.end();
    });
    this.ctx.onChange();
  }

  private end() {
    const s = this.state;
    s.sub = 'over';
    this.ended = true;
    this.deadline = Date.now() + ENT.END_MS;
    this.ctx.onChange();
    const safe = s.results.filter((r) => r === 'safe').length;
    const subtitle =
      safe === s.bombs
        ? s.bombs === 1
          ? 'Bombe entschärft – das Labor steht noch!'
          : `Alle ${s.bombs} Bomben entschärft – das Labor steht noch!`
        : safe === 0
          ? s.bombs === 1
            ? 'BUMM! Die Bombe ist hochgegangen.'
            : 'Keine Bombe entschärft – vom Labor ist nicht viel übrig.'
          : `${safe} von ${s.bombs} Bomben entschärft!`;
    // Koop: alle gemeinsam auf Platz 1; Münzen (Spielbrett) nach Anteil entschärfter Bomben
    const coins = [Math.round(2 + (8 * safe) / s.bombs)];
    const details = Object.fromEntries(
      this.ids.map((id) => {
        const st = this.stats.get(id)!;
        // kurz – der Ergebnis-Screen hat nur Platz für ~16 Zeichen
        const parts: string[] = [];
        if (st.safe) parts.push(st.safe > 1 ? `${st.safe}× entschärft` : 'Entschärft');
        if (st.boom) parts.push(st.boom > 1 ? `${st.boom}× BUMM` : 'BUMM');
        const pages = this.read.get(id)?.size ?? 0;
        if (pages) parts.push(`📖 ${pages}`);
        return [id, parts.join(' · ') || 'dabei'];
      }),
    );
    this.timers.clear();
    this.timers.later(ENT.END_MS, () => this.ctx.finish({ groups: [this.ids], details, subtitle, coins }));
  }

  // ---------------------------------------------------------------- Eingaben (nur der Entschärfer)

  input(id: string, action: string, payload: unknown) {
    const s = this.state;
    if (this.ended || id !== s.defuser) return;
    const p = asRecord(payload);
    const m = Number(p.m);
    const mod = Number.isInteger(m) ? this.mods[m] : undefined;
    if (!mod) return;
    if (action === 'sel') {
      if (s.sub === 'boom' || s.sub === 'safe') return;
      if (s.sel !== m) {
        s.sel = m;
        this.ctx.onChange();
      }
      return;
    }
    if (s.sub !== 'defuse' || mod.done) return;
    s.sel = m;
    const now = Date.now();
    switch (mod.kind) {
      case 'draehte': {
        if (action !== 'cut') return;
        const w = Number(p.w);
        if (!Number.isInteger(w) || w < 0 || w >= mod.wires.length || mod.cut[w]) return;
        mod.cut[w] = true;
        this.fx('cut', m, String(w));
        if (w === wireRule(mod.wires, this.edge).cut) this.solved(m);
        else this.strike(m);
        break;
      }
      case 'knopf': {
        if (action === 'press' && !mod.held) {
          mod.held = true;
          mod.holdStart = now;
          mod.ring = ENT_LAMPS[Math.floor(Math.random() * ENT_LAMPS.length)];
          this.fx('press', m);
        } else if (action === 'release' && mod.held) {
          const held = now - mod.holdStart;
          const ring = mod.ring!;
          mod.held = false;
          mod.ring = null;
          this.fx('release', m);
          const { tap } = buttonRule(mod.color, mod.label, this.edge);
          let ok: boolean;
          if (tap) ok = held < ENT.TAP_MAX_MS;
          else {
            const target = this.ed.release[ring];
            const c = entHoldCount(held);
            ok = held >= ENT.TAP_MAX_MS && (c === target || (c - 1 === target && held % ENT.HOLD_STEP_MS < ENT.HOLD_GRACE_MS));
          }
          if (ok) this.solved(m);
          else this.strike(m);
        } else return;
        break;
      }
      case 'symbole': {
        if (action !== 'sym') return;
        const i = Number(p.i);
        if (!Number.isInteger(i) || i < 0 || i > 3 || mod.pressed[i]) return;
        const next = symbolOrder(mod.syms, this.edge, this.ed).find((x) => !mod.pressed[x]);
        if (i === next) {
          mod.pressed[i] = true;
          this.fx('press', m, String(i));
          if (mod.pressed.every(Boolean)) this.solved(m);
        } else this.strike(m);
        break;
      }
      case 'lampen': {
        if (action !== 'lamp') return;
        const c = String(p.c) as EntLamp;
        if (!ENT_LAMPS.includes(c)) return;
        this.fx('lamp', m, c);
        const want = lampAnswer(mod.seq, mod.stage, this.edge, this.ed);
        if (c === want[mod.got]) {
          mod.got += 1;
          if (mod.got >= want.length) {
            mod.got = 0;
            if (mod.stage + 1 >= mod.seq.length) this.solved(m);
            else {
              mod.stage += 1;
              mod.flashSeq += 1;
            }
          }
        } else {
          mod.got = 0;
          mod.flashSeq += 1;
          this.strike(m);
        }
        break;
      }
      case 'morse': {
        if (action === 'rx') {
          // EMPFANGEN: das Lämpchen morst das Wort einmal (nochmal drücken = von vorn)
          if (mod.rx && now - mod.rxAt < ENT.MORSE_RX_DEBOUNCE_MS) return;
          mod.rx += 1;
          mod.rxAt = now;
          this.fx('rx', m);
        } else if (action === 'dial') {
          const d = Math.sign(Number(p.d));
          if (!d) return;
          const v = Math.max(ENT.DIAL_MIN, Math.min(ENT.DIAL_MAX, mod.dial + d));
          if (v === mod.dial) return;
          mod.dial = v;
          this.fx('dial', m);
        } else if (action === 'tx') {
          this.fx('tx', m);
          if (mod.dial === morseChannel(mod.word, this.ed)) this.solved(m);
          else this.strike(m);
        } else return;
        break;
      }
      case 'schacht': {
        if (action !== 'move') return;
        const d = String(p.d) as EntDir;
        if (!ENT_DIRS.includes(d)) return;
        const [x, y] = mod.pos;
        const [dx, dy] = ENT_DIR_STEP[d];
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= ENT.MAZE || ny >= ENT.MAZE || !canMove(this.ed.mazes[mod.maze].walls, x, y, d)) {
          this.strike(m);
          break;
        }
        mod.pos = [nx, ny];
        this.fx('step', m);
        if (nx === mod.goal[0] && ny === mod.goal[1]) this.solved(m);
        break;
      }
    }
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Bot-Experten rufen zu

  /** Fortschritt eines Moduls, bei dem ein neuer Zuruf sinnvoll ist */
  private progressKey(m: EntMod): string {
    if (m.kind === 'knopf') return `${m.misses}-${m.held ? `h${m.ring}` : 'u'}`;
    if (m.kind === 'lampen') return `${m.misses}-${m.stage}`;
    if (m.kind === 'morse') return `${m.misses}-${m.rx}`;
    return String(m.misses);
  }

  private botTips(now: number): boolean {
    const s = this.state;
    const bot = (id: string) => !!this.ctx.isBot?.(id);
    const m = this.mods[s.sel];
    if (!m || m.done || bot(s.defuser)) return false;
    const holders = (s.holders[m.kind] ?? []).filter((id) => this.ctx.isConnected(id));
    const bots = holders.filter(bot);
    if (!bots.length || holders.some((id) => !bot(id))) return false;
    const key = `${s.bomb}-${s.sel}-${this.progressKey(m)}`;
    if (key !== this.tipKey) {
      this.tipKey = key;
      const fast = m.kind === 'knopf' && m.held;
      // Funk: erst nach dem Empfang weiß der Experte das Wort (vorher ruft er nur „Drück EMPFANGEN!“)
      const after = m.kind === 'morse' && m.rx ? Math.max(0, m.rxAt + entMorsePlayMs(entMorse(m.word)) - now) + rand(1200, 2500) : 0;
      this.tipAt = now + (after || (fast ? rand(900, 1600) : rand(ENT.TIP_MS[0], ENT.TIP_MS[1])));
      return false;
    }
    if (!this.tipAt || now < this.tipAt) return false;
    this.tipAt = 0;
    const text = this.tipText(m, Math.random() < ENT.TIP_OK);
    if (!text) return false;
    s.tip = { by: bots[Math.floor(Math.random() * bots.length)], text, seq: ++this.tipSeq };
    return true;
  }

  /** Zuruf zum Modul – mit `right = false` ein plausibler Fehler (Bots verlesen sich auch mal) */
  private tipText(m: EntMod, right: boolean): string {
    const e = this.edge;
    switch (m.kind) {
      case 'draehte': {
        let i = wireRule(m.wires, e).cut;
        if (!right) i = (i + 1 + Math.floor(Math.random() * (m.wires.length - 1))) % m.wires.length;
        return `Den ${wireLabel(m.wires, i)} schneiden!`;
      }
      case 'knopf': {
        const tap = buttonRule(m.color, m.label, e).tap !== !right;
        if (!m.held) return tap ? 'Kurz antippen!' : 'Gedrückt halten!';
        if (tap) return 'Sofort loslassen!';
        const n = this.ed.release[m.ring!] + (right ? 0 : 1);
        return `Ring ${lampName(m.ring!)}: bei ${n} loslassen!`;
      }
      case 'symbole': {
        const order = symbolOrder(m.syms, e, this.ed);
        if (!right) [order[1], order[2]] = [order[2], order[1]];
        return `Reihenfolge: ${order.map((i) => glyphName(m.syms[i])).join(', ')}`;
      }
      case 'lampen': {
        const want = lampAnswer(m.seq, m.stage, e, this.ed);
        if (!right) want[want.length - 1] = ENT_LAMPS.find((c) => c !== want[want.length - 1])!;
        return `Drück: ${want.map(lampName).join(', ')}`;
      }
      case 'morse': {
        if (!m.rx) return 'Drück EMPFANGEN – ich brauch das Signal!';
        const ch = morseChannel(m.word, this.ed) + (right ? 0 : 1);
        return `Das ist ${m.word}! Kanal ${ch}, dann FUNKEN.`;
      }
      case 'schacht': {
        const path = mazePath(this.ed.mazes[m.maze].walls, m.pos, m.goal) ?? [];
        if (!right && path.length > 1) path[1] = ENT_DIRS.find((d) => d !== path[1])!;
        return `Weg: ${path.map((d) => ENT_DIR_ARROW[d]).join(' ')}`;
      }
    }
  }

  // ---------------------------------------------------------------- Zustand

  private view(m: EntMod, now: number): EntModView {
    switch (m.kind) {
      case 'draehte':
        return { kind: m.kind, done: m.done, wires: m.wires, cut: m.cut };
      case 'knopf':
        return { kind: m.kind, done: m.done, color: m.color, label: m.label, held: m.held, heldMs: m.held ? now - m.holdStart : 0, ring: m.held ? m.ring : null };
      case 'symbole':
        return { kind: m.kind, done: m.done, syms: m.syms, pressed: m.pressed };
      case 'lampen':
        return { kind: m.kind, done: m.done, stage: m.stage, stages: m.seq.length, flash: m.done ? [] : m.seq.slice(0, m.stage + 1), got: m.got, flashSeq: m.flashSeq };
      case 'morse':
        return { kind: m.kind, done: m.done, code: entMorse(m.word), dial: m.dial, rx: m.rx, rxAge: m.rx ? now - m.rxAt : 0 };
      case 'schacht':
        return { kind: m.kind, done: m.done, pos: m.pos, goal: m.goal, marks: this.ed.mazes[m.maze].marks };
    }
  }

  snapshot(): MiniSnapshot {
    const now = Date.now();
    const s = this.state;
    return {
      kind: 'entschaerfer',
      state: {
        ...s,
        endsIn: this.deadline ? Math.max(0, this.deadline - now) : 0,
        mods: this.mods.map((m) => this.view(m, now)),
        fx: [...s.fx],
        results: [...s.results],
        experts: [...s.experts],
      },
    };
  }

  privateFor(id: string): PrivateState {
    const s = this.state;
    if (!this.ids.includes(id)) return null;
    const role: EntPrivate['role'] = id === s.defuser ? 'defuser' : s.experts.includes(id) ? 'expert' : null;
    const priv: EntPrivate = {
      bomb: s.bomb,
      role,
      pages: role === 'expert' && s.sub !== 'over' ? (this.pages.get(id) ?? []).map((k) => this.book[k]) : [],
    };
    if (role === 'defuser' && this.ctx.isBot?.(id) && s.sub === 'defuse') priv.bot = this.mods.map((m) => this.botStep(m));
    return { kind: 'entschaerfer', state: priv };
  }

  /** Bots können nicht zuhören – der Entschärfer-Bot bekommt die Lösung direkt (und verliest sich trotzdem mal) */
  private botStep(m: EntMod): EntBotStep | null {
    if (m.done) return null;
    const e = this.edge;
    switch (m.kind) {
      case 'draehte':
        return { kind: 'draehte', cut: wireRule(m.wires, e).cut };
      case 'knopf':
        return { kind: 'knopf', tap: buttonRule(m.color, m.label, e).tap, release: { ...this.ed.release } };
      case 'symbole':
        return { kind: 'symbole', order: symbolOrder(m.syms, e, this.ed) };
      case 'lampen':
        return { kind: 'lampen', press: lampAnswer(m.seq, m.stage, e, this.ed) };
      case 'morse':
        return { kind: 'morse', ch: morseChannel(m.word, this.ed) };
      case 'schacht':
        return { kind: 'schacht', path: mazePath(this.ed.mazes[m.maze].walls, m.pos, m.goal) ?? [] };
    }
  }

  // ---------------------------------------------------------------- VIP / Verbindung

  /** Entschärfer weg → VIP/Laptop können einen neuen bestimmen (die Uhr steht so lange) */
  skippable(): SkipInfo | null {
    const s = this.state;
    if (this.ended || !(s.sub === 'brief' || s.sub === 'countdown' || s.sub === 'defuse')) return null;
    if (this.ctx.isConnected(s.defuser) && !this.ctx.isGone?.(s.defuser)) return null;
    if (!this.nextDefuser(s.defuser)) return null;
    return { label: 'Neuen Entschärfer bestimmen' };
  }

  skip() {
    const s = this.state;
    const next = this.nextDefuser(s.defuser);
    if (!next) return;
    for (const m of this.mods) if (m.kind === 'knopf') Object.assign(m, { held: false, ring: null });
    s.defuser = next;
    s.tip = null;
    this.tipKey = '';
    this.deal();
    this.lastTick = Date.now();
    this.ctx.onChange();
  }

  playerDisconnected(id: string) {
    if (id === this.state.defuser) for (const m of this.mods) if (m.kind === 'knopf' && m.held) Object.assign(m, { held: false, ring: null });
  }

  dispose() {
    this.ended = true;
    this.timers.clear();
  }
}

