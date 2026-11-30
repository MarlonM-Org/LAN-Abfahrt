import type { MiniSnapshot, SumoPlayer, SumoState } from '../shared/types';
import { SUMO, SUMO_CX, SUMO_CY, type SumoTile, sumoIdx, sumoRadii, sumoShape, sumoSolidAt, sumoSpawns } from '../shared/sumo';
import { type MiniCtx, type MiniGame, OFFLINE_OUT_MS, PRACTICE_RESPAWN_MS, Timers, asRecord, shuffle } from './minigame';
import { SPECTATOR } from '../shared/spectator';
import { BetBook } from './spectator';

/** Geister-Welle: läuft vom Rand quer über den Steg und gibt jedem, den die Front erreicht, einen kleinen Stoß */
interface Wave {
  seq: number;
  by: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  d: number;
  len: number;
  hit: Set<string>;
}

interface P extends SumoPlayer {
  vx: number;
  vy: number;
  /** Joystick */
  sx: number;
  sy: number;
  /** Letzte Laufrichtung (für Rempler ohne Joystick) */
  lx: number;
  ly: number;
  dashUntil: number;
  readyAt: number;
  stunUntil: number;
  /** Rempler kurz vor Ende von Betäubung/Abklingzeit gedrückt → wird bis hierhin nachgeholt (Eingabepuffer) */
  dashQueuedUntil: number;
  lastHitBy: string | null;
  lastHitAt: number;
  diedAt: number;
  /** Überlebenspunkte über alle Runden */
  survival: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** So kurz vor Ende von Betäubung/Abklingzeit zählt ein Rempler-Druck noch (wird dann nachgeholt) */
const DASH_BUFFER_MS = 150;

/**
 * Sumo-Steg: Alle stehen auf einem Holzsteg im Meer, der nach und nach wegbricht.
 * Joystick zum Laufen, „REMPELN“ für einen kurzen Sprint – wer getroffen wird, fliegt weiter, als
 * der Sprint selbst trägt (beim Frontal-Rempler noch weiter); wer danebenrempelt, bremst am Ende ab,
 * schießt aber trotzdem ein Stück übers Ziel hinaus. Wer zuletzt auf dem Steg steht, gewinnt die Runde;
 * wer zuerst 2 Runden gewinnt (max. 3), ist Steg-Champion.
 * Aufwärmrunde (`ctx.practice`): Der Steg bricht nicht, kein Rundenende – wer reinfällt, steht nach
 * PRACTICE_RESPAWN_MS wieder auf einem Startplatz.
 */
export class SumoGame implements MiniGame {
  readonly kind = 'sumo' as const;
  private players = new Map<string, P>();
  private tiles: SumoTile[] = [];
  /** Bruch-Reihenfolge (Planken-Indizes) */
  private order: number[] = [];
  private broken = 0;
  private nextBreakAt = 0;
  /** Planken, die gerade knacken → Zeitpunkt des Wegbrechens */
  private cracking = new Map<number, number>();
  private sub: SumoState['sub'] = 'countdown';
  private round = 0;
  private deadline = 0;
  private playStart = 0;
  private sudden = false;
  private endAt = 0;
  private roundWinner: string | null = null;
  private deaths: string[] = [];
  private timers = new Timers();
  /** Zuschauer: Wetten der Ausgeschiedenen + Geister-Wellen */
  private bets = new BetBook();
  private ghostReady = new Map<string, number>();
  private waves: Wave[] = [];
  private waveSeq = 0;

  constructor(
    private ids: string[],
    private ctx: MiniCtx,
  ) {
    for (const id of ids) {
      this.players.set(id, {
        x: SUMO_CX, y: SUMO_CY, f: 1, alive: false, dash: false, cd: 0, stun: false, hits: 0, wins: 0, pushes: 0,
        vx: 0, vy: 0, sx: 0, sy: 0, lx: 1, ly: 0, dashUntil: 0, readyAt: 0, stunUntil: 0, dashQueuedUntil: 0,
        lastHitBy: null, lastHitAt: 0, diedAt: 0, survival: 0,
      });
    }
    let last = Date.now();
    this.timers.every(SUMO.TICK_MS, () => {
      const now = Date.now();
      this.tick(now, Math.min(0.1, (now - last) / 1000));
      last = now;
    });
    this.startRound();
  }

  // ---------------------------------------------------------------- Runden

  private startRound() {
    this.round += 1;
    this.endAt = 0;
    this.roundWinner = null;
    this.deaths = [];
    this.sudden = false;
    this.cracking.clear();
    this.ghostReady.clear();
    this.waves = [];
    this.bets.newRound(this.round);
    const active = shuffle(this.ids.filter((id) => this.ctx.isConnected(id)));
    const n = Math.max(2, active.length);
    this.tiles = [...sumoShape(n)] as SumoTile[];
    this.buildOrder(n);
    const spawns = sumoSpawns(Math.max(1, active.length));
    for (const [id, p] of this.players) {
      const i = active.indexOf(id);
      p.alive = i >= 0;
      p.away = false;
      if (i >= 0) {
        p.x = spawns[i].x;
        p.y = spawns[i].y;
        // zur Mitte schauen
        p.lx = SUMO_CX - p.x;
        p.ly = SUMO_CY - p.y;
        const l = Math.hypot(p.lx, p.ly) || 1;
        p.lx /= l;
        p.ly /= l;
        p.f = p.lx < 0 ? -1 : 1;
      }
      p.vx = p.vy = 0;
      p.dashUntil = p.readyAt = p.stunUntil = p.dashQueuedUntil = 0;
      p.dash = p.stun = false;
      p.cd = 0;
      p.lastHitBy = null;
      p.lastHitAt = 0;
    }
    this.sub = 'countdown';
    this.deadline = Date.now() + SUMO.COUNTDOWN_MS;
    this.timers.later(SUMO.COUNTDOWN_MS, () => {
      this.sub = 'play';
      this.playStart = Date.now();
      this.nextBreakAt = this.playStart + SUMO.GRACE_MS;
      this.deadline = this.ctx.practice ? 0 : this.playStart + SUMO.ROUND_MS;
      this.ctx.onChange();
    });
    this.ctx.onChange();
  }

  /** Außen zuerst (mit etwas Zufall, damit Löcher entstehen) – die innersten Planken bleiben als letzte Insel */
  private buildOrder(n: number) {
    const [rx, ry] = sumoRadii(n);
    const mc = (SUMO.COLS - 1) / 2;
    const mr = (SUMO.ROWS - 1) / 2;
    const solid: { i: number; d: number }[] = [];
    this.tiles.forEach((t, i) => {
      if (t !== '#') return;
      const c = i % SUMO.COLS;
      const r = Math.floor(i / SUMO.COLS);
      solid.push({ i, d: Math.hypot((c - mc) / rx, (r - mr) / ry) });
    });
    solid.sort((a, b) => a.d - b.d);
    // Die innersten CORE_TILES bleiben bis zum Sudden Death stehen
    const rest = solid.slice(SUMO.CORE_TILES).map((s) => ({ i: s.i, k: s.d + Math.random() * 0.45 }));
    rest.sort((a, b) => b.k - a.k);
    this.order = rest.map((s) => s.i);
    this.broken = 0;
  }

  private endRound(now: number) {
    const alive = this.alive();
    if (alive.length === 1) this.roundWinner = alive[0];
    else if (alive.length === 0 && this.deaths.length >= 1) {
      // Alle im Wasser: wer klar als Letzte(r) gefallen ist, gewinnt trotzdem
      const lastId = this.deaths[this.deaths.length - 1];
      const prevId = this.deaths[this.deaths.length - 2];
      const lastAt = this.players.get(lastId)!.diedAt;
      const prevAt = prevId ? this.players.get(prevId)!.diedAt : 0;
      this.roundWinner = lastAt - prevAt >= 400 ? lastId : null;
    } else this.roundWinner = null;
    const n = this.deaths.length + alive.length;
    this.deaths.forEach((id, i) => (this.players.get(id)!.survival += i));
    for (const id of alive) this.players.get(id)!.survival += n - 1;
    if (this.roundWinner) this.players.get(this.roundWinner)!.wins += 1;
    this.bets.resolve(this.roundWinner);
    this.waves = [];
    this.sub = 'roundOver';
    this.deadline = now + SUMO.ROUND_OVER_MS;
    this.ctx.onChange();
    const best = Math.max(...[...this.players.values()].map((p) => p.wins));
    const done = best >= SUMO.WIN_ROUNDS || this.round >= SUMO.MAX_ROUNDS || this.ids.filter((id) => this.ctx.isConnected(id)).length < 2;
    this.timers.later(SUMO.ROUND_OVER_MS, () => (done ? this.end() : this.startRound()));
  }

  private end() {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.timers.clear();
    this.ctx.onChange();
    const score = (id: string) => {
      const p = this.players.get(id)!;
      return p.wins * 1000 + p.survival;
    };
    const groups = this.bets.rank(this.ids, score);
    const top = groups[0] ?? [];
    const champ = top.length === 1 ? this.ctx.nameOf(top[0]) : null;
    this.timers.later(1500, () =>
      this.ctx.finish({
        groups,
        details: Object.fromEntries(
          this.ids.map((id) => {
            const p = this.players.get(id)!;
            // Ergebnis-Zeile am TV: 🏆 Rundensiege · 💦 ins Wasser geschubst
            return [id, `🏆${p.wins} · 💦${p.pushes}${this.bets.detail(id)}`];
          }),
        ),
        subtitle: champ ? `🏆 ${champ} – Steg-Champion!` : '💦 Alle im Wasser – unentschieden',
      }),
    );
  }

  // ---------------------------------------------------------------- Spiellogik

  private alive() {
    return [...this.players.entries()].filter(([, p]) => p.alive).map(([id]) => id);
  }

  private tick(now: number, dt: number) {
    for (const p of this.players.values()) {
      // Gepufferter Rempler: sobald Betäubung und Abklingzeit vorbei sind
      if (p.dashQueuedUntil && now >= p.readyAt && now >= p.stunUntil) {
        if (now <= p.dashQueuedUntil && this.sub === 'play' && p.alive && !p.away) this.dash(p, now);
        p.dashQueuedUntil = 0;
      }
      p.dash = now < p.dashUntil;
      p.stun = now < p.stunUntil;
      p.cd = Math.max(0, p.readyAt - now);
    }
    if (this.sub !== 'play') {
      if (this.sub === 'countdown' || this.sub === 'roundOver') this.ctx.onChange();
      return;
    }

    // Aufwärmrunde: der Steg bleibt ganz
    if (!this.ctx.practice) this.shrink(now);

    // Verbindung weg (nach der 3-s-Gnadenfrist): eingefroren, keine Rempler, fällt nicht – nach 15 s raus
    for (const [id, p] of this.players) {
      p.away = p.alive && !this.ctx.isConnected(id);
      if (p.away && (this.ctx.offlineMs?.(id) ?? 0) >= OFFLINE_OUT_MS) this.fall(id, now);
    }
    const live = [...this.players.entries()].filter(([, p]) => p.alive && !p.away);
    for (const [, p] of live) this.move(p, now, dt);
    this.moveWaves(live, now, dt);
    // Zusammenstöße (zweimal auflösen, damit Knäuel nicht ineinander stecken)
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) this.collide(live[i], live[j], now, pass === 0);
      }
    }
    // Wer über dem Wasser steht, fällt rein
    const tiles = this.tiles.join('');
    for (const [id, p] of live) {
      p.x = clamp(p.x, 4, 476);
      p.y = clamp(p.y, 36, 266);
      if (!sumoSolidAt(tiles, p.x, p.y)) this.fall(id, now);
    }

    if (!this.endAt && !this.ctx.practice && this.alive().length <= 1) this.endAt = now + SUMO.END_DELAY_MS;
    if (this.endAt && now >= this.endAt) return this.endRound(now);
    this.ctx.onChange();
  }

  private shrink(now: number) {
    for (const [i, at] of this.cracking) {
      if (now >= at) {
        this.tiles[i] = '.';
        this.cracking.delete(i);
      }
    }
    const m = this.order.length;
    while (this.broken < m && now >= this.nextBreakAt) {
      const i = this.order[this.broken++];
      if (this.tiles[i] === '#') {
        this.tiles[i] = '!';
        this.cracking.set(i, now + SUMO.CRACK_MS);
      }
      // Wird mit der Zeit schneller (Mittelwert = SHRINK_MS / m)
      const progress = this.broken / m;
      this.nextBreakAt += (SUMO.SHRINK_MS / Math.max(1, m)) * (1.5 - progress);
    }
    // Sudden Death: auch die letzte Insel bricht
    if (!this.sudden && now >= this.playStart + SUMO.ROUND_MS) {
      this.sudden = true;
      this.tiles.forEach((t, i) => {
        if (t === '#') {
          this.tiles[i] = '!';
          this.cracking.set(i, now + SUMO.CRACK_MS + Math.random() * 2500);
        }
      });
    }
  }

  private move(p: P, now: number, dt: number) {
    const stunned = now < p.stunUntil;
    const dashing = now < p.dashUntil;
    if (p.dashUntil && !dashing) {
      // Sprint vorbei, ohne jemanden zu treffen: kräftig abbremsen (sonst schießt man weit übers Ziel hinaus)
      p.dashUntil = 0;
      if (!stunned) {
        p.vx *= SUMO.DASH_BRAKE;
        p.vy *= SUMO.DASH_BRAKE;
      }
    }
    let ax = 0;
    let ay = 0;
    if (!stunned && !dashing) {
      ax = p.sx * SUMO.ACCEL;
      ay = p.sy * SUMO.ACCEL;
    }
    p.vx += ax * dt;
    p.vy += ay * dt;
    const fr = dashing ? SUMO.DASH_FRICTION : stunned ? SUMO.FRICTION_HIT : SUMO.FRICTION;
    const k = Math.exp(-fr * dt);
    p.vx *= k;
    p.vy *= k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (Math.abs(p.sx) > 0.15 && !stunned) p.f = p.sx < 0 ? -1 : 1;
  }

  /** Kreis-Kreis-Stoß mit Masse; Rempler geben dem Getroffenen einen kräftigen Schubs */
  private collide([ida, a]: [string, P], [idb, b]: [string, P], now: number, effects: boolean) {
    const R2 = SUMO.RADIUS * 2;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let d = Math.hypot(dx, dy);
    if (d >= R2) return;
    if (d < 0.001) {
      dx = Math.random() - 0.5;
      dy = Math.random() - 0.5;
      d = Math.hypot(dx, dy);
    }
    const nx = dx / d;
    const ny = dy / d;
    const aDash = now < a.dashUntil;
    const bDash = now < b.dashUntil;
    const ma = aDash ? 1.7 : 1;
    const mb = bDash ? 1.7 : 1;
    // auseinanderschieben
    const overlap = R2 - d;
    const wa = mb / (ma + mb);
    a.x -= nx * overlap * wa;
    a.y -= ny * overlap * wa;
    b.x += nx * overlap * (1 - wa);
    b.y += ny * overlap * (1 - wa);
    const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (vn <= 0 || !effects) return;
    const hit = (victim: P, from: string, sx: number, sy: number, force: number) => {
      // Getroffene fliegen in Stoßrichtung – eigene Geschwindigkeit zählt nur noch wenig
      victim.vx = victim.vx * 0.25 + sx * force;
      victim.vy = victim.vy * 0.25 + sy * force;
      victim.stunUntil = now + SUMO.STUN_MS;
      victim.dashUntil = 0;
      victim.lastHitBy = from;
      victim.lastHitAt = now;
      victim.hits += 1;
    };
    if (aDash || bDash) {
      // Frontal-Rempler: beide fliegen weit
      if (aDash) hit(b, ida, nx, ny, SUMO.KNOCK * (bDash ? SUMO.KNOCK_DASHING : 1));
      if (bDash) hit(a, idb, -nx, -ny, SUMO.KNOCK * (aDash ? SUMO.KNOCK_DASHING : 1));
      // Der Rempler bleibt fast stehen – sein Schwung steckt jetzt im Getroffenen
      if (aDash && !bDash) {
        a.dashUntil = 0;
        a.vx *= SUMO.KNOCK_RECOIL;
        a.vy *= SUMO.KNOCK_RECOIL;
      }
      if (bDash && !aDash) {
        b.dashUntil = 0;
        b.vx *= SUMO.KNOCK_RECOIL;
        b.vy *= SUMO.KNOCK_RECOIL;
      }
      return;
    }
    // Normales Anrempeln: weicher Stoß mit Masse plus kleiner Abpraller
    const j = (1.2 * vn) / (1 / ma + 1 / mb);
    a.vx -= (j / ma) * nx;
    a.vy -= (j / ma) * ny;
    b.vx += (j / mb) * nx;
    b.vy += (j / mb) * ny;
    if (vn > 25) {
      a.vx -= nx * SUMO.BUMP;
      a.vy -= ny * SUMO.BUMP;
      b.vx += nx * SUMO.BUMP;
      b.vy += ny * SUMO.BUMP;
      a.lastHitBy = idb;
      a.lastHitAt = now;
      b.lastHitBy = ida;
      b.lastHitAt = now;
    }
  }

  private fall(id: string, now: number) {
    const p = this.players.get(id);
    if (!p || !p.alive) return;
    p.alive = false;
    p.away = false;
    p.vx = p.vy = 0;
    p.sx = p.sy = 0;
    p.dashUntil = p.dashQueuedUntil = 0;
    p.diedAt = now;
    this.deaths.push(id);
    // Ab jetzt Geist: nach kurzer Pause darf man alle 5 s eine Welle schicken
    this.ghostReady.set(id, now + 2000);
    if (p.lastHitBy && p.lastHitBy !== id && now - p.lastHitAt < SUMO.CREDIT_MS) {
      const k = this.players.get(p.lastHitBy);
      if (k) k.pushes += 1;
      this.ctx.log?.('out', { p: p.lastHitBy, o: id });
    }
    if (this.ctx.practice) this.timers.later(PRACTICE_RESPAWN_MS, () => this.respawn(id));
  }

  /** Aufwärmrunde: wieder auf den Steg – auf den Startplatz, der am weitesten von den anderen weg ist */
  private respawn(id: string) {
    const p = this.players.get(id);
    if (!p || p.alive || this.sub !== 'play' || this.ctx.isGone?.(id)) return;
    if (!this.ctx.isConnected(id)) return void this.timers.later(1000, () => this.respawn(id));
    const others = [...this.players.values()].filter((o) => o.alive);
    const tiles = this.tiles.join('');
    const spots = sumoSpawns(Math.max(2, this.ids.length)).filter((sp) => sumoSolidAt(tiles, sp.x, sp.y));
    const sp = spots.length ? spots.reduce((a, b) => (this.gap(b, others) > this.gap(a, others) ? b : a)) : { x: SUMO_CX, y: SUMO_CY };
    Object.assign(p, { x: sp.x, y: sp.y, alive: true, away: false, vx: 0, vy: 0, dashUntil: 0, readyAt: 0, stunUntil: 0, dashQueuedUntil: 0, dash: false, stun: false, lastHitBy: null, lastHitAt: 0 });
    p.f = p.x > SUMO_CX ? -1 : 1;
    this.ghostReady.delete(id);
    this.ctx.onChange();
  }

  /** Abstand zum nächsten Spieler (für den Respawn-Platz) */
  private gap(sp: { x: number; y: number }, others: P[]) {
    return Math.min(999, ...others.map((o) => Math.hypot(o.x - sp.x, o.y - sp.y)));
  }

  // ---------------------------------------------------------------- Geister-Wellen

  /** Welle von der Stelle aus, an der der Geist ins Wasser fiel, quer über den Steg zur anderen Seite */
  private sendWave(id: string, p: P, now: number) {
    if (this.sub !== 'play' || now < (this.ghostReady.get(id) ?? Infinity)) return;
    this.ghostReady.set(id, now + SPECTATOR.SUMO_WAVE_MS);
    let ox = p.x - SUMO_CX;
    let oy = p.y - SUMO_CY;
    if (Math.hypot(ox, oy) < 1) {
      const a = Math.random() * Math.PI * 2;
      ox = Math.cos(a);
      oy = Math.sin(a);
    }
    // Start außen auf der Ellipse um das Raster (die Welle kommt immer vom Wasser her)
    const ex = (SUMO.COLS * SUMO.TILE) / 2 + 12;
    const ey = (SUMO.ROWS * SUMO.TILE) / 2 + 12;
    const k = 1 / Math.hypot(ox / ex, oy / ey);
    const x = SUMO_CX + ox * k;
    const y = SUMO_CY + oy * k;
    const len = Math.hypot(ox * k, oy * k);
    this.waves.push({ seq: ++this.waveSeq, by: id, x, y, dx: -ox * k / len, dy: -oy * k / len, d: 0, len: len * 2, hit: new Set() });
    if (this.waves.length > 8) this.waves.shift();
    this.ctx.onChange();
  }

  private moveWaves(live: [string, P][], now: number, dt: number) {
    if (!this.waves.length) return;
    const step = SPECTATOR.SUMO_WAVE_SPEED * dt;
    for (const w of this.waves) {
      const d0 = w.d;
      w.d += step;
      for (const [id, p] of live) {
        if (w.hit.has(id)) continue;
        const rx = p.x - w.x;
        const ry = p.y - w.y;
        const along = rx * w.dx + ry * w.dy;
        const side = Math.abs(rx * -w.dy + ry * w.dx);
        if (along < d0 - SUMO.RADIUS || along > w.d + SUMO.RADIUS || side > SPECTATOR.SUMO_WAVE_HALF) continue;
        w.hit.add(id);
        p.vx += w.dx * SPECTATOR.SUMO_WAVE_PUSH;
        p.vy += w.dy * SPECTATOR.SUMO_WAVE_PUSH;
        p.stunUntil = Math.max(p.stunUntil, now + 160);
        p.hits += 1;
        p.lastHitBy = w.by;
        p.lastHitAt = now;
      }
    }
    this.waves = this.waves.filter((w) => w.d < w.len);
  }

  // ---------------------------------------------------------------- Eingaben

  input(id: string, action: string, payload: unknown) {
    const p = this.players.get(id);
    if (!p) return;
    if (action === 'bet') {
      const open = this.sub === 'play' && !this.endAt;
      if (this.bets.place(id, payload, this.ids, this.alive(), open)) this.ctx.onChange();
      return;
    }
    if (action === 'wave' || (action === 'dash' && !p.alive)) {
      if (!p.alive && this.ids.includes(id)) this.sendWave(id, p, Date.now());
      return;
    }
    if (action === 'stick') {
      const pl = asRecord(payload);
      let x = clamp(Number(pl.x) || 0, -1, 1);
      let y = clamp(Number(pl.y) || 0, -1, 1);
      const l = Math.hypot(x, y);
      if (l > 1) {
        x /= l;
        y /= l;
      }
      p.sx = x;
      p.sy = y;
      if (l > 0.2) {
        p.lx = x / l;
        p.ly = y / l;
      }
    } else if (action === 'dash') {
      const now = Date.now();
      if (this.sub !== 'play' || !p.alive) return;
      const ready = Math.max(p.readyAt, p.stunUntil);
      if (now < ready) {
        // Kurz zu früh gedrückt (Rettungs-Rempler am Rand): merken statt verschlucken
        if (ready - now <= DASH_BUFFER_MS) p.dashQueuedUntil = ready + 100;
        return;
      }
      this.dash(p, now);
    }
  }

  private dash(p: P, now: number) {
    p.dashQueuedUntil = 0;
    p.dashUntil = now + SUMO.DASH_MS;
    p.readyAt = now + SUMO.DASH_COOLDOWN_MS;
    p.vx = p.lx * SUMO.DASH_SPEED + p.vx * 0.25;
    p.vy = p.ly * SUMO.DASH_SPEED + p.vy * 0.25;
    p.f = p.lx < 0 ? -1 : 1;
    this.ctx.onChange();
  }

  playerDisconnected(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.sx = p.sy = 0;
    p.vx = p.vy = 0;
    // Nur wer entfernt wurde, fällt sofort – sonst eingefroren (siehe tick), bis er zurück ist oder 15 s um sind
    if (this.sub === 'play' && this.ctx.isGone?.(id)) this.fall(id, Date.now());
  }

  snapshot(): MiniSnapshot {
    const now = Date.now();
    const r1 = (v: number) => Math.round(v * 10) / 10;
    return {
      kind: 'sumo',
      state: {
        sub: this.sub,
        t: now,
        endsIn: Math.max(0, this.deadline - now),
        round: this.round,
        winRounds: SUMO.WIN_ROUNDS,
        tiles: this.tiles.join(''),
        sudden: this.sudden,
        players: Object.fromEntries(
          [...this.players.entries()].map(([id, p]) => [
            id,
            { x: r1(p.x), y: r1(p.y), f: p.f, alive: p.alive, dash: p.dash, cd: Math.round(p.cd), stun: p.stun, hits: p.hits, wins: p.wins, pushes: p.pushes, ...(p.away ? { away: true } : {}) },
          ]),
        ),
        roundWinner: this.roundWinner,
        spectator: this.bets.info(this.alive(), this.round, this.sub === 'play' && !this.endAt, this.sub === 'play' || this.sub === 'countdown' ? undefined : this.roundWinner),
        ghosts: Object.fromEntries([...this.ghostReady.entries()].map(([id, at]) => [id, { cd: Math.max(0, at - now) }])),
        waves: this.waves.map((w) => ({ seq: w.seq, by: w.by, x: r1(w.x), y: r1(w.y), dx: Math.round(w.dx * 100) / 100, dy: Math.round(w.dy * 100) / 100, d: Math.round(w.d) })),
      },
    };
  }

  /** Nur für `scripts/test-physik.ts`: Spiel ohne Timer steuern (Uhr und Ticks von außen) */
  testApi() {
    const g = this;
    let t = Date.now();
    return {
      /** Runde läuft sofort, Steg ganz; Spieler an feste Plätze */
      begin(at: Record<string, { x: number; y: number }>) {
        g.timers.clear();
        g.sub = 'play';
        g.playStart = t;
        g.nextBreakAt = Infinity;
        g.tiles = [...'#'.repeat(SUMO.COLS * SUMO.ROWS)] as SumoTile[];
        for (const [id, p] of g.players) {
          const pos = at[id];
          p.alive = !!pos;
          if (pos) {
            p.x = pos.x;
            p.y = pos.y;
          }
          p.vx = p.vy = p.sx = p.sy = 0;
          p.dashUntil = p.readyAt = p.stunUntil = p.dashQueuedUntil = 0;
        }
      },
      player: (id: string) => g.players.get(id)!,
      /** Rempler in Richtung (dx, dy) */
      dash(id: string, dx: number, dy: number) {
        const p = g.players.get(id)!;
        const l = Math.hypot(dx, dy) || 1;
        p.lx = dx / l;
        p.ly = dy / l;
        g.dash(p, t);
      },
      /** n Ticks à TICK_MS */
      step(n = 1) {
        for (let k = 0; k < n; k++) {
          t += SUMO.TICK_MS;
          g.tick(t, SUMO.TICK_MS / 1000);
        }
      },
    };
  }

  dispose() {
    this.timers.clear();
  }
}
