import type { MiniSnapshot, SmashAnim, SmashFx, SmashProjectile, SmashState } from '../shared/types';
import {
  ATTACKS,
  type AttackId,
  CHARGE,
  CHARGE_KINDS,
  FUERST_ARMOR_MAX_KB,
  FUERST_ATTACKS,
  FUERST_HITS,
  FUERST_HOLD,
  FUERST_MOVES,
  type FuerstMove,
  type HitData,
  ITEM_HITS,
  ITEM_INFO,
  type ItemKind,
  SMASH,
  SMASH_BODY,
  SMASH_STAGE_IDS,
  type SmashBody,
  type SmashCharId,
  type SmashStage,
  type SmashStageId,
  SPECIALS,
  SPECIAL_HITS,
  SPECIAL_IDS,
  type SpecialId,
  TAP_JUMP,
  WEAPON,
  chargeLevel,
  chargedHit,
  fuerstMoveFor,
  isGun,
  isSmashStage,
  knockback,
  mainPlatform,
  platformPos,
  smashStage,
} from '../shared/smash';
import { type MiniCtx, type MiniGame, Timers, asRecord, groupByScore, shuffle } from './minigame';
import { BetBook } from './spectator';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

interface MoveDef {
  startup: number;
  active: number;
  end: number;
  box: { x: number; y: number; w: number; h: number };
  hit: HitData;
}

type MoveKind = AttackId | 'schirm' | 'cocktail' | 'wasser' | 'slam' | FuerstMove;

const FUERST_KINDS = new Set<MoveKind>(['faust', 'griff', 'sprung', 'tritt']);

interface Attack {
  kind: MoveKind;
  def: MoveDef;
  t0: number;
  hit: Set<string>;
  /** Finsterfaust umgedreht (stärker) */
  rev?: boolean;
  /** Seite/hoch/runter am Boden mit gehaltenem SCHLAG: am Ende des Anlaufs wird entschieden, ob aufgeladen wird */
  chargeable?: boolean;
  /** Lädt gerade auf – seit wann (Hitbox kommt erst beim Loslassen) */
  charging?: number;
  /** Aufgeladen losgegangen: Ladung 0…1 (skaliert Schaden und Rückstoß) */
  level?: number;
}

interface Fighter {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  /** Index der Plattform, auf der man steht (−1 = in der Luft) */
  ground: number;
  jumps: number;
  sx: number;
  sy: number;
  downSince: number;
  shieldHeld: boolean;
  shieldOn: boolean;
  shield: number;
  attack: Attack | null;
  /** Bis dahin keine neuen Aktionen (Angriff + Nachlauf) */
  busyUntil: number;
  hitstunUntil: number;
  stunUntil: number;
  dizzy: boolean;
  dropUntil: number;
  floatUntil: number;
  throwUntil: number;
  schirmUsed: boolean;
  matratze: { phase: 'up' | 'slam'; at: number } | null;
  pct: number;
  stocks: number;
  /** Figur: man selbst oder der Finsterfürst – `body` sind ihre Bewegungswerte */
  char: SmashCharId;
  body: SmashBody;
  special: SpecialId;
  cdUntil: number;
  cdMax: number;
  /** Finsterfürst: Rüstung beim Ausholen der Finsterfaust */
  armorUntil: number;
  /** Finsterfürst: Schattensprung bzw. Schattengriff in der Luft schon benutzt (bis zur Landung) */
  sprungUsed: boolean;
  griffUsed: boolean;
  /** Erzwungene Bewegung (Schattengriff, Sturztritt): vx fest, vy fest falls gesetzt */
  dash: { vx: number; vy?: number; until: number } | null;
  /** Gepackt vom Finsterfürsten (Schattengriff/-sprung): wehrlos, klebt an ihm */
  held: { by: string } | null;
  /** Finsterfürst hält gerade jemanden fest */
  holding: { id: string; kind: 'griff' | 'sprung'; t0: number; air: boolean; ticks: number } | null;
  hold: ItemKind | null;
  /** Munition der gehaltenen Waffe */
  ammo: number;
  /** Schießt gerade (Anzeige) */
  shootUntil: number;
  /** SCHLAG gedrückt (das Handy schickt Drücken und Loslassen) – zum Aufladen */
  aHeld: boolean;
  /** Tap-Sprung: scharf (Stick war seit dem letzten Tap-Sprung wieder weit genug unten) */
  tapArmed: boolean;
  /** Tap-Sprung fällig um (0 = keiner) – verworfen, wenn bis dahin SCHLAG/SPEZIAL/SPRUNG kommt */
  tapAt: number;
  /** Letzter Druck auf SCHLAG/SPEZIAL/SPRUNG (ein Stick-Ruck kurz danach ist kein Sprung) */
  lastPressAt: number;
  invUntil: number;
  state: 'fight' | 'respawn' | 'out';
  respawnAt: number;
  lastHitBy: string | null;
  lastHitAt: number;
  kos: number;
  place: number | null;
  atkSeq: number;
  /** Gepufferte Knopfdrücke (kommen evtl. kurz vor dem Ende eines Angriffs) */
  buf: { b: 'a' | 'b' | 'jump'; until: number; x: number; y: number }[];
}

interface Item {
  id: number;
  type: ItemKind;
  /** Restmunition (fallen gelassene Waffe) – fehlt = voll */
  ammo?: number;
  x: number;
  y: number;
  vy: number;
  ground: number;
  born: number;
}

interface Projectile extends SmashProjectile {
  owner: string;
  grav: number;
  /** Lebensende – Rakete/Granate explodieren dann (Granate: Ende der Zündzeit) */
  dieAt: number;
  /** Abgefeuert/geworfen um (Zündzeit der Granate) */
  t0: number;
  /** Granate liegt auf dieser Plattform */
  ground?: number;
}

const ATTACK_MOVES: Record<AttackId, MoveDef> = Object.fromEntries(
  (Object.keys(ATTACKS) as AttackId[]).map((k) => {
    const { startup, active, end, box, ...hit } = ATTACKS[k];
    return [k, { startup, active, end, box, hit }];
  }),
) as Record<AttackId, MoveDef>;

const FUERST_ATTACK_MOVES: Record<AttackId, MoveDef> = Object.fromEntries(
  (Object.keys(FUERST_ATTACKS) as AttackId[]).map((k) => {
    const { startup, active, end, box, ...hit } = FUERST_ATTACKS[k];
    return [k, { startup, active, end, box, hit }];
  }),
) as Record<AttackId, MoveDef>;

/** Spezialmoves des Finsterfürsten (Hitboxen für die größere Figur, Blick nach rechts) */
const FUERST_SPECIAL = {
  faust: { startup: 520, active: 90, end: 360, box: { x: 6, y: -34, w: 30, h: 20 }, hit: FUERST_HITS.faust },
  griff: { startup: 60, active: 260, end: 260, box: { x: 4, y: -38, w: 22, h: 32 }, hit: FUERST_HITS.griff },
  sprung: { startup: 50, active: 380, end: 0, box: { x: -14, y: -56, w: 28, h: 44 }, hit: FUERST_HITS.sprung },
  tritt: { startup: 80, active: 280, end: 220, box: { x: 4, y: -14, w: 26, h: 14 }, hit: FUERST_HITS.tritt },
  trittLuft: { startup: 50, active: 700, end: 0, box: { x: 2, y: -14, w: 24, h: 18 }, hit: FUERST_HITS.trittLuft },
} satisfies Record<string, MoveDef>;

const SPECIAL_MOVES = {
  schirm: { startup: 0, active: 260, end: 0, box: { x: -16, y: -46, w: 32, h: 44 }, hit: SPECIAL_HITS.schirm },
  cocktail: { startup: 80, active: 170, end: 170, box: { x: 6, y: -31, w: 34, h: 20 }, hit: SPECIAL_HITS.cocktail },
  wasser: { startup: 100, active: 300, end: 150, box: { x: 8, y: -28, w: 94, h: 13 }, hit: SPECIAL_HITS.wasser },
  slam: { startup: 0, active: 2000, end: 0, box: { x: -12, y: -22, w: 24, h: 24 }, hit: SPECIAL_HITS.matratzeSlam },
} satisfies Record<string, MoveDef>;

/**
 * Bühnenwahl: zufällig, aber erst jede Bühne einmal, bevor sich eine wiederholt – und nie zweimal dieselbe
 * hintereinander (auch bei „Nochmal“). Die Aufwärmrunde zieht schon die Bühne des folgenden Kampfs: Übung(en) und
 * echtes Spiel stehen auf derselben Bühne. Gilt für den ganzen Server-Lauf (ein Raum).
 * Zum Testen eine feste Bühne: SMASH_STAGE=burg npx tsx server/index.ts
 */
let stageBag: SmashStageId[] = [];
let lastStage: SmashStageId | null = null;
/** Von der Aufwärmrunde gezogen – gilt, bis der echte Kampf sie übernimmt */
let warmStage: SmashStageId | null = null;
export function nextSmashStage(practice = false): SmashStageId {
  const forced = process.env.SMASH_STAGE;
  if (isSmashStage(forced)) return forced;
  if (warmStage) {
    const id = warmStage;
    if (!practice) warmStage = null;
    return id;
  }
  if (!stageBag.length) {
    stageBag = shuffle(SMASH_STAGE_IDS);
    if (stageBag[0] === lastStage && stageBag.length > 1) stageBag.push(stageBag.shift()!);
  }
  lastStage = stageBag.shift()!;
  if (practice) warmStage = lastStage;
  return lastStage;
}

/**
 * Smash-Arena: 2D-Plattform-Prügelei mit Prozent-System.
 * Treffer erhöhen die Prozente, je höher, desto weiter fliegt man.
 * Wer über die Bildschirmränder fliegt, verliert ein Leben.
 */
export class SmashGame implements MiniGame {
  readonly kind = 'smash' as const;
  private stage: SmashStage;
  private fighters = new Map<string, Fighter>();
  private items: Item[] = [];
  private projectiles: Projectile[] = [];
  private fx: SmashFx[] = [];
  private fxSeq = 0;
  private nextId = 1;
  private sub: SmashState['sub'] = 'countdown';
  private deadline = Date.now() + SMASH.COUNTDOWN_MS;
  private fightStart = 0;
  private nextItem = 0;
  private outOrder: string[] = [];
  private winner: string | null = null;
  /** Zuschauer: Wer raus ist, tippt auf den Sieger des Kampfs (eine „Runde“) */
  private bets = new BetBook();
  private timers = new Timers();
  private last = Date.now();

  /**
   * @param picks Figurenwahl des Abends (gehört dem Raum, überlebt Aufwärmrunde → echtes Spiel → „Nochmal“);
   *              wird hier beim Umwählen fortgeschrieben
   */
  constructor(
    private ids: string[],
    private ctx: MiniCtx,
    private picks: Map<string, SmashCharId> = new Map(),
  ) {
    this.stage = smashStage(nextSmashStage(!!ctx.practice));
    const stocks = ids.length >= SMASH.FEW_STOCKS_FROM ? 2 : 3;
    // Spezialmoves möglichst gleichmäßig verteilen
    let pool: SpecialId[] = [];
    const main = mainPlatform(this.stage);
    const order = shuffle(ids);
    order.forEach((id, i) => {
      if (!pool.length) pool = shuffle(SPECIAL_IDS);
      const n = order.length;
      const x = n === 1 ? main.x + main.w / 2 : main.x + 26 + (i * (main.w - 52)) / (n - 1);
      const char = picks.get(id) ?? 'self';
      this.fighters.set(id, {
        id,
        x,
        y: main.y,
        vx: 0,
        vy: 0,
        face: x < main.x + main.w / 2 ? 1 : -1,
        ground: this.stage.platforms.indexOf(main),
        jumps: SMASH_BODY[char].airJumps,
        sx: 0,
        sy: 0,
        downSince: 0,
        shieldHeld: false,
        shieldOn: false,
        shield: SMASH.SHIELD_MAX,
        attack: null,
        busyUntil: 0,
        hitstunUntil: 0,
        stunUntil: 0,
        dizzy: false,
        dropUntil: 0,
        floatUntil: 0,
        throwUntil: 0,
        schirmUsed: false,
        matratze: null,
        pct: 0,
        stocks,
        char,
        body: SMASH_BODY[char],
        special: pool.pop()!,
        cdUntil: 0,
        cdMax: 0,
        armorUntil: 0,
        sprungUsed: false,
        griffUsed: false,
        dash: null,
        held: null,
        holding: null,
        hold: null,
        ammo: 0,
        shootUntil: 0,
        aHeld: false,
        tapArmed: true,
        tapAt: 0,
        lastPressAt: 0,
        invUntil: 0,
        state: 'fight',
        respawnAt: 0,
        lastHitBy: null,
        lastHitAt: 0,
        kos: 0,
        place: null,
        atkSeq: 0,
        buf: [],
      });
    });
    this.timers.later(SMASH.COUNTDOWN_MS, () => this.start());
  }

  private start() {
    this.sub = 'fight';
    this.fightStart = Date.now();
    // Aufwärmrunde: kein Zeitlimit (und unbegrenzt Leben, siehe checkBlast)
    this.deadline = this.ctx.practice ? 0 : this.fightStart + SMASH.TIME_MS;
    this.nextItem = this.fightStart + 5000 + Math.random() * 4000;
    this.last = Date.now();
    this.timers.every(SMASH.TICK_MS, () => {
      const now = Date.now();
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.tick(now, dt);
    });
    this.ctx.onChange();
  }

  // ---------------------------------------------------------------- Eingaben

  input(id: string, action: string, payload: unknown) {
    const f = this.fighters.get(id);
    if (!f) return;
    if (action === 'bet') {
      if (this.bets.place(id, payload, this.ids, this.aliveIds(), this.sub === 'fight')) this.ctx.onChange();
      return;
    }
    const pl = asRecord(payload);
    const num = (v: unknown) => clamp(Number(v) || 0, -1, 1);
    if (action === 'char') {
      // Figur wählen: nur in der Aufwärmrunde und im Countdown, danach steht sie fest
      const c: SmashCharId = pl.c === 'fuerst' ? 'fuerst' : 'self';
      if (!this.canPick() || f.char === c) return;
      if (c === 'self') this.picks.delete(id);
      else this.picks.set(id, c);
      this.setChar(f, c);
      this.ctx.onChange();
      return;
    }
    if (action === 'stick') {
      this.setStick(f, num(pl.x), num(pl.y));
    } else if (action === 'btn') {
      const b = pl.b;
      const down = pl.down !== false;
      // Knopf-Events bringen die Stick-Richtung mit – ein Ruck nach oben darin wird gleich unten wieder verworfen
      if ('x' in pl || 'y' in pl) this.setStick(f, num(pl.x), num(pl.y));
      if (b === 'shield') f.shieldHeld = down;
      else if (b === 'a' && !down) f.aHeld = false;
      else if ((b === 'a' || b === 'b' || b === 'jump') && down) {
        if (b === 'a') f.aHeld = true;
        const now = Date.now();
        // Hoch + SCHLAG/SPEZIAL (bzw. SPRUNG-Knopf): der Stick-Ruck nach oben war kein eigener Sprung
        f.tapAt = 0;
        f.lastPressAt = now;
        if (this.sub === 'fight') this.bufferPress(f, b, now, f.sx, f.sy);
      }
    }
  }

  /** Knopfdruck merken – er kommt evtl. kurz vor dem Ende eines Angriffs und wird dann nachgeholt */
  private bufferPress(f: Fighter, b: 'a' | 'b' | 'jump', now: number, x: number, y: number) {
    f.buf = f.buf.filter((e) => e.b !== b);
    let until = now + 160;
    if (b === 'jump' && now < f.busyUntil) {
      // Sprung während eines Angriffs: bis kurz nach dem frühesten Sprung-Abbruch merken (max. ~0,5 s), sonst geht er verloren
      const a = f.attack;
      const cancelAt = a && a.kind !== 'slam' && a.charging === undefined ? a.t0 + a.def.startup + a.def.active : f.busyUntil;
      until = Math.max(until, Math.min(cancelAt, now + 500) + 80);
    }
    f.buf.push({ b, until, x, y });
  }

  private canPick() {
    return !!this.ctx.practice || this.sub === 'countdown';
  }

  private setChar(f: Fighter, c: SmashCharId) {
    if (f.holding) this.release(f, Date.now());
    f.char = c;
    f.body = SMASH_BODY[c];
    f.jumps = Math.min(f.jumps, f.body.airJumps);
    f.attack = null;
    f.busyUntil = 0;
    f.dash = null;
    f.armorUntil = 0;
    f.cdUntil = 0;
    f.matratze = null;
    f.floatUntil = 0;
    if (f.state === 'fight') this.pushFx('morph', f.x, f.y - f.body.h / 2, 1, f.id);
  }

  // ---------------------------------------------------------------- Finsterfürst: Packen und Festhalten

  /** Schattengriff/-sprung erwischt jemanden: festhalten (geht durchs Schild und durch Rüstung) */
  private grab(f: Fighter, o: Fighter, kind: 'griff' | 'sprung', now: number) {
    if (now < o.invUntil || !this.ctx.isConnected(o.id) || o.held || o.holding) return false;
    Object.assign(o, {
      held: { by: f.id },
      attack: null,
      dash: null,
      matratze: null,
      buf: [],
      shieldOn: false,
      armorUntil: 0,
      floatUntil: 0,
      busyUntil: 0,
      hitstunUntil: 0,
      stunUntil: 0,
      dizzy: false,
      vx: 0,
      vy: 0,
      lastHitBy: f.id,
      lastHitAt: now,
    });
    const air = f.ground < 0;
    f.holding = { id: o.id, kind, t0: now, air, ticks: 0 };
    if (kind === 'griff') {
      f.vx = 0;
      // Am Boden: kurz festhalten, dann hinschmettern. In der Luft: zusammen in die Tiefe bis zum Aufschlag
      f.dash = air ? { vx: f.face * 40, vy: 560, until: now + 10_000 } : null;
      f.busyUntil = air ? now + 10_000 : now + FUERST_HOLD.GRIFF_MS + 400;
    }
    this.pushFx('dark', o.x, o.y - o.body.h / 2, 0.6, o.id);
    this.pinHeld(o, now);
    return true;
  }

  /** Läuft jeden Tick für den Fürsten: Bodengriff hinschmettern, Schattensprung zapfen + Explosion */
  private updateHold(f: Fighter, now: number) {
    const h = f.holding;
    if (!h) return;
    const v = this.fighters.get(h.id);
    if (!v || v.state !== 'fight' || v.held?.by !== f.id) {
      f.holding = null;
      return;
    }
    const since = now - h.t0;
    if (h.kind === 'griff') {
      if (!h.air && since >= FUERST_HOLD.GRIFF_MS) {
        f.attack = null;
        f.busyUntil = now + 320;
        this.slam(f, v, FUERST_HITS.griffSlam, now, 0.8);
      }
      return;
    }
    while (h.ticks < FUERST_HOLD.SPRUNG_TICKS.length && since >= FUERST_HOLD.SPRUNG_TICKS[h.ticks]) {
      h.ticks += 1;
      v.pct = Math.min(999, v.pct + FUERST_HOLD.SPRUNG_TICK);
      this.pushFx('dark', v.x, v.y - v.body.h / 2, 0.3, v.id);
    }
    if (since >= FUERST_HOLD.SPRUNG_MS) this.slam(f, v, FUERST_HITS.sprungBoom, now, 0.9);
  }

  /** Gepackten loslassen und den Treffer verpassen (Hinschmettern, Aufschlag, Explosion) */
  private slam(f: Fighter, v: Fighter, h: HitData, now: number, fx: number) {
    f.holding = null;
    v.held = null;
    v.vx = 0;
    v.vy = 0;
    this.pushFx('dark', v.x, v.y - v.body.h / 2, fx, v.id);
    this.hit(v, f, h, f.face, now);
  }

  /** Gepackter klebt am Fürsten: am Boden vor ihm, beim Schattensprung vor seinem Kopf */
  private pinHeld(v: Fighter, now: number) {
    const f = v.held ? this.fighters.get(v.held.by) : undefined;
    if (!f || f.state !== 'fight' || f.holding?.id !== v.id) return this.letGo(v, now);
    if (f.holding.kind === 'griff') {
      v.x = f.x + f.face * (f.body.w / 2 + v.body.w / 2 - 4);
      v.y = f.y;
      v.ground = f.ground;
    } else {
      v.x = f.x + f.face * 10;
      v.y = f.y - f.body.h + 10;
      v.ground = -1;
    }
    v.vx = f.vx;
    v.vy = f.vy;
    v.face = f.face > 0 ? -1 : 1;
  }

  /** Fürst lässt los (getroffen, raus) */
  private release(f: Fighter, now: number) {
    const v = f.holding ? this.fighters.get(f.holding.id) : undefined;
    f.holding = null;
    if (v?.held?.by === f.id) this.letGo(v, now);
  }

  /** Gepackter kommt frei (Fürst getroffen/raus, selbst getroffen) */
  private letGo(v: Fighter, now: number) {
    const f = v.held ? this.fighters.get(v.held.by) : undefined;
    v.held = null;
    if (f?.holding?.id !== v.id) return;
    f.holding = null;
    if (f.dash?.vy !== undefined) f.dash = null;
    f.busyUntil = Math.min(f.busyUntil, now + 200);
  }

  private setStick(f: Fighter, x: number, y: number) {
    const now = Date.now();
    if (y > 0.6 && f.sy <= 0.6) f.downSince = now;
    // Tap-Sprung: Stick ruckartig nach oben → gleich springen (kurz verzögert, siehe TAP_JUMP)
    if (y > TAP_JUMP.REARM) f.tapArmed = true;
    else if (y < TAP_JUMP.Y && f.tapArmed) {
      f.tapArmed = false;
      if (this.sub === 'fight' && now - f.lastPressAt > TAP_JUMP.BEFORE_MS) f.tapAt = now + TAP_JUMP.DELAY_MS;
    }
    f.sx = x;
    f.sy = y;
  }

  playerDisconnected(id: string) {
    const f = this.fighters.get(id);
    if (!f) return;
    f.sx = f.sy = 0;
    f.shieldHeld = false;
    // Loslassen kommt nicht mehr: Aufladen löst beim nächsten Tick aus, kein Tap-Sprung mehr
    f.aHeld = false;
    f.tapAt = 0;
    f.tapArmed = true;
  }

  // ---------------------------------------------------------------- Hauptschleife

  private tick(now: number, dt: number) {
    if (this.sub !== 'fight') return;
    const t = now - this.fightStart;
    const live = [...this.fighters.values()].filter((f) => f.state === 'fight');

    for (const f of this.fighters.values()) {
      if (f.state === 'respawn' && now >= f.respawnAt) this.respawn(f, now);
    }
    for (const f of live) this.control(f, now, dt);
    for (const f of live) if (f.state === 'fight') this.updateHold(f, now);

    // Physik in Teilschritten, damit niemand durch dünne Plattformen fällt
    const steps = SMASH.SUBSTEPS;
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) {
      const ts = t - dt * 1000 + ((i + 1) * dt * 1000) / steps;
      for (const f of live) if (f.state === 'fight') this.physics(f, sdt, now, ts);
    }
    for (const f of live) if (f.held && f.state === 'fight') this.pinHeld(f, now);
    this.separate(live, dt);

    for (const f of live) if (f.state === 'fight') this.checkAttack(f, now);
    this.updateProjectiles(now, dt, t);
    this.updateItems(now, dt, t);
    // Gepackte zuerst: reißt der Fürst jemanden mit in die Tiefe, fliegt das Opfer zuerst raus
    for (const f of live) if (f.held && f.state === 'fight') this.checkBlast(f, now);
    for (const f of live) if (f.state === 'fight') this.checkBlast(f, now);

    const alive = [...this.fighters.values()].filter((f) => f.state !== 'out');
    if (!this.ctx.practice && ((this.fighters.size > 1 && alive.length <= 1) || alive.length === 0 || now >= this.deadline)) this.end();
    else this.ctx.onChange();
  }

  /** Eingaben in Bewegung, Angriffe und Spezialmoves übersetzen */
  private control(f: Fighter, now: number, dt: number) {
    f.buf = f.buf.filter((b) => b.until >= now);
    // Tap-Sprung fällig (kein SCHLAG/SPEZIAL dazwischen): wie ein Druck auf SPRUNG, mit der Stick-Richtung von jetzt
    if (f.tapAt && now >= f.tapAt) {
      f.tapAt = 0;
      this.bufferPress(f, 'jump', now, f.sx, f.sy);
    }
    const helpless = now < f.hitstunUntil || now < f.stunUntil || !!f.held;
    if (f.dizzy && now >= f.stunUntil) f.dizzy = false;
    const busy = now < f.busyUntil;
    if (f.attack && now >= f.busyUntil && f.attack.kind !== 'slam') f.attack = null;
    if (f.dash && now >= f.dash.until) f.dash = null;
    // Finsterfaust umdrehen: gleich nach dem Drücken Stick nach hinten → dreht sich um und haut stärker zu
    const fa = f.attack;
    if (fa?.kind === 'faust' && !fa.rev && now - fa.t0 < FUERST_HOLD.FAUST_TURN_MS && Math.abs(f.sx) > 0.5 && Math.sign(f.sx) !== f.face) {
      fa.rev = true;
      f.face = f.face > 0 ? -1 : 1;
    }

    // Luftmatratze: erst hoch, dann runter klatschen
    if (f.matratze) {
      if (f.matratze.phase === 'up' && now - f.matratze.at > 240) {
        f.matratze = { phase: 'slam', at: now };
        f.vy = 640;
        f.vx *= 0.3;
        this.startMove(f, 'slam', SPECIAL_MOVES.slam, now, 0);
      } else if (f.matratze.phase === 'slam' && now - f.matratze.at > 1600) {
        f.matratze = null;
        f.attack = null;
        f.busyUntil = now;
      }
    }

    // Schild
    const grounded = f.ground >= 0;
    f.shieldOn = f.shieldHeld && grounded && !helpless && !busy && f.shield > 0;
    if (f.shieldOn) {
      f.shield -= SMASH.SHIELD_DRAIN * dt;
      if (f.shield <= 0) this.breakShield(f, now);
    } else f.shield = Math.min(SMASH.SHIELD_MAX, f.shield + SMASH.SHIELD_REGEN * dt);

    // Wer jemanden festhält, kann nichts anderes tun (auch nicht wegspringen)
    if (helpless || f.holding) return;

    this.updateCharge(f, now);

    // Durch weiche Plattformen fallen: "runter" kurz gedrückt halten
    if (f.ground >= 0 && !busy && !f.shieldOn && f.sy > 0.6 && Math.abs(f.sx) < 0.6 && now - f.downSince > 170 && !this.stage.platforms[f.ground].solid) {
      f.dropUntil = now + 280;
      f.ground = -1;
      f.y += 1;
      f.vy = 40;
    }

    for (const b of [...f.buf]) {
      if (b.b === 'jump') {
        // Sprung bricht einen Angriff erst nach seiner aktiven Phase ab – nie beim Aufladen
        const a = f.attack;
        if (busy && !(a && a.kind !== 'slam' && a.charging === undefined && now > a.t0 + a.def.startup + a.def.active)) continue;
        if (f.matratze) continue;
        if (f.ground >= 0) {
          f.vy = -f.body.jumpV;
          f.ground = -1;
        } else if (f.jumps > 0) {
          f.jumps -= 1;
          f.vy = -f.body.airJumpV;
          if (Math.abs(b.x) > 0.2) f.vx = b.x * f.body.air;
        } else continue;
        f.floatUntil = 0;
        f.attack = null;
        f.dash = null;
        f.busyUntil = now;
        this.consume(f, b);
      } else if (busy || f.shieldOn) {
        // Angriffe während des Schilds: erst loslassen
        if (f.shieldOn) this.consume(f, b);
      } else if (b.b === 'a') {
        this.consume(f, b);
        this.pressA(f, b.x, b.y, now);
      } else if (b.b === 'b') {
        this.consume(f, b);
        this.pressB(f, b.x, b.y, now);
      }
    }
  }

  private consume(f: Fighter, b: Fighter['buf'][number]) {
    f.buf = f.buf.filter((x) => x !== b);
  }

  /**
   * Aufladen: Am Ende des Anlaufs (kurz bevor die Hitbox kommt) – SCHLAG noch gedrückt → der Schlag friert ein und lädt.
   * Loslassen, Boden verlieren oder volle Ladezeit → er geht los, Schaden und Rückstoß nach Ladung (CHARGE).
   */
  private updateCharge(f: Fighter, now: number) {
    const a = f.attack;
    if (!a) return;
    if (a.chargeable && now >= a.t0 + a.def.startup) {
      a.chargeable = false;
      if (f.aHeld && f.ground >= 0) {
        a.charging = now;
        f.busyUntil = now + CHARGE.MAX_MS + a.def.active + a.def.end + 200;
      }
    }
    if (a.charging === undefined) return;
    if (f.aHeld && f.ground >= 0 && now - a.charging < CHARGE.MAX_MS) return;
    const level = chargeLevel(now - a.charging);
    a.charging = undefined;
    a.level = level;
    // Hitbox ab jetzt (wie nach dem Anlauf), danach der normale Nachlauf
    a.t0 = now - a.def.startup;
    f.busyUntil = now + a.def.active + a.def.end;
    f.atkSeq += 1;
    if (level > 0) this.pushFx('smash', f.x + f.face * 12, f.y - f.body.h * 0.6, level, f.id);
  }

  private startMove(f: Fighter, kind: MoveKind, def: MoveDef, now: number, extraBusy = 0) {
    f.attack = { kind, def, t0: now, hit: new Set() };
    f.busyUntil = now + def.startup + def.active + def.end + extraBusy;
    f.atkSeq += 1;
  }

  private pressA(f: Fighter, x: number, y: number, now: number) {
    // Waffe mit Munition: schießen – leer (oder Granate): werfen
    if (f.hold) return isGun(f.hold) && f.ammo > 0 ? this.shoot(f, x, now) : this.throwItem(f, x, y, now);
    // Gegenstand aufheben (das Medikit wirkt schon beim Berühren)
    const item = this.items.find((it) => it.type !== 'medikit' && Math.abs(it.x - f.x) < 16 && Math.abs(it.y - (f.y - 4)) < 22);
    if (item) {
      this.items = this.items.filter((it) => it !== item);
      f.hold = item.type;
      f.ammo = item.ammo ?? ITEM_INFO[item.type].ammo ?? 0;
      f.throwUntil = now + 150;
      f.busyUntil = now + 150;
      return;
    }
    const air = f.ground < 0;
    let kind: AttackId;
    if (y < -0.5 && -y >= Math.abs(x)) kind = 'up';
    else if (y > 0.5 && y >= Math.abs(x)) kind = air ? 'dair' : 'down';
    else if (Math.abs(x) > 0.35) {
      kind = 'side';
      f.face = x > 0 ? 1 : -1;
    } else kind = air ? 'nair' : 'jab';
    this.startMove(f, kind, (f.char === 'fuerst' ? FUERST_ATTACK_MOVES : ATTACK_MOVES)[kind], now);
    // Seite/hoch/runter am Boden mit gehaltenem SCHLAG: aufladbar (entschieden am Ende des Anlaufs)
    if (!air && f.aHeld && CHARGE_KINDS.has(kind)) f.attack!.chargeable = true;
  }

  /** Blaster: schneller Laserschuss geradeaus · Raketenwerfer: langsame Rakete, schubst den Schützen zurück */
  private shoot(f: Fighter, x: number, now: number) {
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    f.ammo -= 1;
    const y = f.y - f.body.h * 0.6;
    if (f.hold === 'blaster') {
      this.projectiles.push({ id: this.nextId++, type: 'laser', x: f.x + f.face * 10, y, vx: f.face * WEAPON.LASER_SPEED, vy: 0, owner: f.id, grav: 0, dieAt: now + WEAPON.LASER_MS, t0: now });
      f.busyUntil = now + WEAPON.BLASTER_MS;
    } else {
      this.projectiles.push({ id: this.nextId++, type: 'rakete', x: f.x + f.face * 12, y, vx: f.face * WEAPON.ROCKET_SPEED, vy: 0, owner: f.id, grav: 0, dieAt: now + WEAPON.ROCKET_MS, t0: now });
      if (f.ground >= 0) f.dash = { vx: -f.face * WEAPON.WERFER_RECOIL, until: now + 110 };
      else f.vx = -f.face * WEAPON.WERFER_RECOIL;
      f.busyUntil = now + WEAPON.WERFER_MS;
    }
    f.shootUntil = now + 160;
    f.atkSeq += 1;
  }

  private pressB(f: Fighter, x: number, y: number, now: number) {
    if (f.char === 'fuerst') return this.pressFuerst(f, x, y, now);
    if (now < f.cdUntil) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    const sp = f.special;
    if (sp === 'schirm' && f.schirmUsed) return;
    f.cdUntil = now + SPECIALS[sp].cooldown;
    f.cdMax = SPECIALS[sp].cooldown;
    switch (sp) {
      case 'flipflop':
        this.projectiles.push({ id: this.nextId++, type: 'flipflop', x: f.x + f.face * 10, y: f.y - 24, vx: f.face * 310, vy: -20, owner: f.id, grav: 60, dieAt: now + 850, t0: now });
        f.busyUntil = now + 260;
        f.throwUntil = now + 260;
        f.atkSeq += 1;
        break;
      case 'schirm':
        f.schirmUsed = true;
        f.ground = -1;
        f.vy = -520;
        f.vx *= 0.3;
        f.floatUntil = now + 1500;
        this.startMove(f, 'schirm', SPECIAL_MOVES.schirm, now, 60);
        break;
      case 'cocktail':
        this.startMove(f, 'cocktail', SPECIAL_MOVES.cocktail, now);
        break;
      case 'wasser':
        this.startMove(f, 'wasser', SPECIAL_MOVES.wasser, now);
        break;
      case 'matratze':
        f.ground = -1;
        f.vy = -360;
        f.matratze = { phase: 'up', at: now };
        f.busyUntil = now + 2000;
        f.atkSeq += 1;
        break;
    }
  }

  /**
   * Finsterfürst: SPEZIAL + Richtung. Faust (ohne Richtung, Rüstung beim Ausholen), Griff (zur Seite, durchs Schild),
   * Sprung (nach oben, einmal pro Sprung, ohne Abklingzeit – fürs Zurückkommen), Tritt (nach unten: Rutsch- bzw. Sturztritt).
   */
  private pressFuerst(f: Fighter, x: number, y: number, now: number) {
    const kind = fuerstMoveFor(x, y);
    const air = f.ground < 0;
    if (kind === 'sprung') {
      if (f.sprungUsed) return;
      f.sprungUsed = true;
      if (Math.abs(x) > 0.2) f.face = x > 0 ? 1 : -1;
      f.ground = -1;
      f.vy = -560;
      f.vx = f.face * 50;
      f.floatUntil = 0;
      this.startMove(f, 'sprung', FUERST_SPECIAL.sprung, now, 100);
      this.pushFx('dark', f.x, f.y - 4, 0.5, f.id);
      return;
    }
    if (now < f.cdUntil) return;
    if (kind === 'griff' && air && f.griffUsed) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    const cd = FUERST_MOVES[kind].cooldown;
    f.cdUntil = now + cd;
    f.cdMax = cd;
    switch (kind) {
      case 'faust': {
        const d = FUERST_SPECIAL.faust;
        this.startMove(f, 'faust', d, now);
        f.armorUntil = now + d.startup;
        // In der Luft: kurz abbremsen, damit die Faust nicht ins Leere fällt
        if (air) f.vy = Math.min(f.vy, 0) * 0.3;
        break;
      }
      case 'griff': {
        const d = FUERST_SPECIAL.griff;
        if (air) f.griffUsed = true;
        this.startMove(f, 'griff', d, now);
        f.dash = { vx: f.face * 320, ...(air ? { vy: 0 } : {}), until: now + d.startup + d.active };
        break;
      }
      case 'tritt': {
        const d = air ? FUERST_SPECIAL.trittLuft : FUERST_SPECIAL.tritt;
        this.startMove(f, 'tritt', d, now);
        f.dash = air ? { vx: f.face * 250, vy: 500, until: now + d.startup + d.active } : { vx: f.face * 290, until: now + d.startup + d.active };
        break;
      }
    }
  }

  private throwItem(f: Fighter, x: number, y: number, now: number) {
    const type = f.hold as 'granate' | 'blaster' | 'werfer';
    f.hold = null;
    f.ammo = 0;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    let vx = f.face * 330;
    let vy = -90;
    if (y < -0.5 && -y > Math.abs(x)) {
      vx = f.face * 40;
      vy = -420;
    } else if (y > 0.5 && y > Math.abs(x) && f.ground < 0) {
      vx = 0;
      vy = 380;
    }
    const grenade = type === 'granate';
    // Granate: Zündzeit läuft ab dem Wurf – explodiert bei Treffer oder danach (auch am Boden liegend)
    this.projectiles.push({ id: this.nextId++, type, x: f.x + f.face * 8, y: f.y - 26, vx, vy, owner: f.id, grav: grenade ? 600 : 520, dieAt: now + (grenade ? WEAPON.GRENADE_FUSE_MS : 3000), t0: now });
    f.throwUntil = now + 220;
    f.busyUntil = now + 220;
    f.atkSeq += 1;
  }

  // ---------------------------------------------------------------- Physik

  private physics(f: Fighter, dt: number, now: number, t: number) {
    // Gepackt: klebt am Fürsten (pinHeld nach der Physik)
    if (f.held) return;
    const B = f.body;
    const dash = f.dash && now < f.dash.until ? f.dash : null;
    const stunned = now < f.hitstunUntil;
    const helpless = stunned || now < f.stunUntil;
    const grounded = f.ground >= 0;
    const groundBusy = grounded && now < f.busyUntil && !!f.attack;
    const crouch = grounded && f.sy > 0.6 && Math.abs(f.sx) < 0.6;

    if (grounded) {
      let target = 0;
      if (!helpless && !f.shieldOn && !groundBusy && !crouch && Math.abs(f.sx) > 0.2) {
        target = f.sx * B.run;
        if (now >= f.busyUntil) f.face = f.sx > 0 ? 1 : -1;
      }
      f.vx = dash ? dash.vx : approach(f.vx, target, SMASH.GROUND_ACCEL * dt);
    } else if (dash) {
      f.vx = dash.vx;
    } else if (stunned) {
      f.vx *= Math.pow(SMASH.KB_DECAY, dt);
    } else {
      const target = helpless ? 0 : Math.abs(f.sx) > 0.2 ? f.sx * B.air : 0;
      // Schwung aus Treffern baut sich langsamer ab als normale Luftsteuerung
      const fast = Math.abs(f.vx) > B.air && Math.sign(target - f.vx) !== Math.sign(f.vx) ? 0.45 : 1;
      f.vx = approach(f.vx, target, SMASH.AIR_ACCEL * fast * dt);
    }

    if (!grounded && dash?.vy !== undefined) {
      f.vy = dash.vy;
    } else if (!grounded) {
      f.vy += SMASH.GRAVITY * (stunned ? SMASH.HITSTUN_GRAVITY : 1) * dt;
      let maxFall = B.maxFall;
      if (f.matratze?.phase === 'slam') maxFall = 660;
      else if (now < f.floatUntil && f.sy < 0.6 && !stunned) maxFall = 95;
      else if (!helpless && f.sy > 0.6 && f.vy > 0) maxFall = B.fastFall;
      if (f.vy > maxFall) f.vy = stunned ? Math.max(maxFall, f.vy - 1200 * dt) : maxFall;
    }

    const prevY = f.y;
    const prevHead = f.y - B.h;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    const plats = this.stage.platforms;
    // Mitfahren auf beweglichen Plattformen
    if (f.ground >= 0) {
      const p = plats[f.ground];
      if (p.move) {
        const a = platformPos(p, t - dt * 1000);
        const b = platformPos(p, t);
        f.x += b.x - a.x;
      }
      const pos = platformPos(p, t);
      f.y = pos.y;
      f.vy = 0;
      if (f.x + 5 <= pos.x || f.x - 5 >= pos.x + p.w) {
        f.ground = -1;
      }
      return;
    }

    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      const pos = platformPos(p, t);
      const prevPos = platformPos(p, t - dt * 1000);
      const overlapX = f.x + 5 > pos.x && f.x - 5 < pos.x + p.w;
      // Landen
      if (f.vy >= 0 && overlapX && prevY <= prevPos.y + 1 && f.y >= pos.y && (p.solid || now >= f.dropUntil)) {
        if (stunned && f.vy > 330) {
          // Abprallen beim harten Aufschlag im Taumel
          f.y = pos.y - 0.5;
          f.vy = -f.vy * 0.38;
          continue;
        }
        this.land(f, i, pos.y, now);
        return;
      }
      if (!p.solid) continue;
      // Kante greifen (großzügig, damit das Zurückkommen am Handy klappt)
      if (!stunned && f.vy > -160 && f.y >= pos.y - 1 && f.y <= pos.y + 22) {
        const nearLeft = f.x >= pos.x - B.w / 2 - 10 && f.x <= pos.x + 2 && f.sx > -0.3;
        const nearRight = f.x <= pos.x + p.w + B.w / 2 + 10 && f.x >= pos.x + p.w - 2 && f.sx < 0.3;
        if (nearLeft || nearRight) {
          f.x = nearLeft ? pos.x + 5 : pos.x + p.w - 5;
          this.land(f, i, pos.y, now);
          return;
        }
      }
      // Feste Plattform: von der Seite / von unten
      const inX = f.x + B.w / 2 > pos.x && f.x - B.w / 2 < pos.x + p.w;
      if (inX && f.y > pos.y + 0.5 && f.y - B.h < pos.y + p.h) {
        if (prevHead >= pos.y + p.h - 1) {
          f.y = pos.y + p.h + B.h;
          f.vy = Math.max(f.vy, 0);
        } else {
          f.x = f.x < pos.x + p.w / 2 ? pos.x - B.w / 2 : pos.x + p.w + B.w / 2;
          f.vx = stunned ? -f.vx * 0.4 : 0;
        }
      }
    }
  }

  private land(f: Fighter, i: number, y: number, now: number) {
    f.ground = i;
    f.y = y;
    f.vy = 0;
    f.jumps = f.body.airJumps;
    f.schirmUsed = false;
    f.sprungUsed = false;
    f.griffUsed = false;
    f.floatUntil = 0;
    const h = f.holding;
    if (h?.kind === 'griff' && h.air) {
      // In der Luft gepackt und mit runtergerissen: Aufschlag
      const v = this.fighters.get(h.id);
      f.dash = null;
      f.attack = null;
      f.vx = 0;
      f.busyUntil = now + 320;
      if (v) {
        this.pinHeld(v, now);
        this.slam(f, v, FUERST_HITS.griffSlamAir, now, 0.9);
      } else f.holding = null;
    }
    if (f.attack?.kind === 'tritt' && f.dash?.vy !== undefined) {
      // Sturztritt schlägt auf: kurze Landeverzögerung, Staub
      f.attack = null;
      f.dash = null;
      f.vx *= 0.3;
      f.busyUntil = now + 160;
      this.pushFx('dark', f.x, f.y, 0.4, f.id);
    }
    if (f.dash?.vy !== undefined) f.dash = { vx: f.dash.vx, until: f.dash.until };
    if (f.attack && (f.attack.kind === 'nair' || f.attack.kind === 'dair' || f.attack.kind === 'side' || f.attack.kind === 'up' || f.attack.kind === 'sprung') && now < f.busyUntil) {
      // kurze Landeverzögerung statt kompletter Nachlauf
      f.attack = null;
      f.busyUntil = Math.min(f.busyUntil, now + 90);
    }
    if (f.matratze?.phase === 'slam') {
      f.matratze = null;
      f.attack = null;
      f.busyUntil = now + 200;
      this.pushFx('wave', f.x, f.y, 0.7, f.id);
      for (const o of this.fighters.values()) {
        if (o === f || o.state !== 'fight') continue;
        if (Math.abs(o.x - f.x) < 46 && Math.abs(o.y - f.y) < 26) this.hit(o, f, SPECIAL_HITS.matratzeWave, Math.sign(o.x - f.x) || f.face, now);
      }
    }
  }

  /** Leichtes Auseinanderschieben, damit 8 Figuren nicht auf einem Pixel stehen */
  private separate(list: Fighter[], dt: number) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.state !== 'fight' || b.state !== 'fight') continue;
        const dx = b.x - a.x;
        if (Math.abs(dx) < 11 && Math.abs(a.y - b.y) < 20) {
          const s = (dx >= 0 ? 1 : -1) * 40 * dt;
          if (a.ground >= 0) a.x -= s;
          if (b.ground >= 0) b.x += s;
        }
      }
    }
  }

  // ---------------------------------------------------------------- Treffer

  private hurtbox(f: Fighter) {
    const crouch = f.ground >= 0 && f.sy > 0.6 && !f.attack;
    const h = crouch ? f.body.h * 0.68 : f.body.h;
    return { x: f.x - f.body.w / 2, y: f.y - h, w: f.body.w, h };
  }

  private checkAttack(f: Fighter, now: number) {
    const a = f.attack;
    if (!a) return;
    const { def } = a;
    if (a.charging !== undefined || now < a.t0 + def.startup || now > a.t0 + def.startup + def.active) return;
    // Schattengriff und -sprung packen nur einen
    const grabbing = a.kind === 'griff' || a.kind === 'sprung';
    if (grabbing && (a.hit.size || f.holding)) return;
    const bx = f.face > 0 ? f.x + def.box.x : f.x - def.box.x - def.box.w;
    const by = f.y + def.box.y;
    const centered = def.box.x < 0;
    for (const o of this.fighters.values()) {
      if (o === f || o.state !== 'fight' || a.hit.has(o.id)) continue;
      const hb = this.hurtbox(o);
      if (bx < hb.x + hb.w && bx + def.box.w > hb.x && by < hb.y + hb.h && by + def.box.h > hb.y) {
        if (grabbing) {
          if (!this.grab(f, o, a.kind as 'griff' | 'sprung', now)) continue;
          a.hit.add(o.id);
          break;
        }
        a.hit.add(o.id);
        const dir = centered ? Math.sign(o.x - f.x) || f.face : f.face;
        if (a.kind === 'faust') this.pushFx('dark', bx + def.box.w / 2, by + def.box.h / 2, 1, f.id);
        this.hit(o, f, a.kind === 'faust' && a.rev ? FUERST_HITS.faustRev : a.level ? chargedHit(def.hit, a.level) : def.hit, dir, now);
        if (a.kind === 'tritt' && f.dash?.vy !== undefined) {
          // Sturztritt aus der Luft trifft: prallt ab (statt weiter in die Tiefe zu stürzen)
          f.dash = null;
          f.attack = null;
          f.vy = -240;
          f.vx = -f.face * 90;
          f.busyUntil = now + 200;
          break;
        }
      }
    }
  }

  private hit(o: Fighter, by: Fighter | null, h: HitData, dir: number, now: number) {
    // Ohne Verbindung (nach der 3-s-Gnadenfrist) unverwundbar – TV zeigt den Kämpfer halbtransparent
    if (now < o.invUntil || o.state !== 'fight' || !this.ctx.isConnected(o.id)) return;
    const cx = o.x;
    const cy = o.y - o.body.h / 2;
    if (o.shieldOn && !h.grab) {
      o.shield -= h.dmg * 2.4 + 4;
      o.vx = dir * 110;
      this.pushFx('shield', cx, cy, Math.min(1, h.dmg / 12), o.id);
      if (o.shield <= 0) this.breakShield(o, now);
      return;
    }
    o.pct = Math.min(999, o.pct + h.dmg);
    if (by) {
      o.lastHitBy = by.id;
      o.lastHitAt = now;
    }
    // Rüstung (Finsterfaust beim Ausholen): Prozente ja, Wegfliegen nein – außer Zupacken oder sehr starker Rückstoß
    if (now < o.armorUntil && !h.grab && knockback(h, o.pct) * o.body.weight < FUERST_ARMOR_MAX_KB) {
      this.pushFx('armor', cx, cy, Math.min(1, h.dmg / 12), o.id);
      return;
    }
    o.armorUntil = 0;
    o.dash = null;
    // Getroffen: Fürst lässt los bzw. Gepackter kommt frei
    if (o.holding) this.release(o, now);
    if (o.held) this.letGo(o, now);
    o.attack = null;
    o.matratze = null;
    o.floatUntil = 0;
    o.busyUntil = 0;
    o.buf = [];
    if (o.hold) {
      // Fallen gelassene Waffe behält ihre Restmunition
      this.items.push({ id: this.nextId++, type: o.hold, ...(isGun(o.hold) ? { ammo: o.ammo } : {}), x: o.x, y: o.y - 10, vy: -120, ground: -1, born: now });
      o.hold = null;
      o.ammo = 0;
    }
    if (h.stun) {
      o.stunUntil = now + h.stun;
      o.vx = dir * h.base;
      this.pushFx('stun', cx, cy - 10, 0.4, o.id);
      return;
    }
    const crouch = o.ground >= 0 && o.sy > 0.6;
    const kb = knockback(h, o.pct) * (crouch ? 0.85 : 1) * o.body.weight;
    const ang = (h.angle * Math.PI) / 180;
    o.vx = Math.cos(ang) * kb * dir;
    o.vy = -Math.sin(ang) * kb;
    if (o.ground >= 0 && o.vy > 0) o.vy = -Math.min(220, o.vy * 0.45);
    if (o.vy < -30) o.ground = -1;
    else if (o.ground >= 0) o.vy = 0;
    o.hitstunUntil = now + Math.min(1300, kb * SMASH.HITSTUN_PER_KB);
    o.stunUntil = 0;
    o.dizzy = false;
    this.pushFx('hit', cx, cy, Math.min(1, kb / 520), o.id);
  }

  private breakShield(f: Fighter, now: number) {
    f.shield = 0;
    f.shieldOn = false;
    f.shieldHeld = false;
    f.dizzy = true;
    f.stunUntil = now + SMASH.SHIELD_BREAK_MS;
    f.vy = -260;
    f.ground = -1;
    f.dash = null;
    f.armorUntil = 0;
    this.pushFx('break', f.x, f.y - f.body.h / 2, 1, f.id);
    // Nach dem Platzen startet das Schild halb voll
    this.timers.later(SMASH.SHIELD_BREAK_MS, () => (f.shield = Math.max(f.shield, 40)));
  }

  private checkBlast(f: Fighter, now: number) {
    const B = SMASH.BLAST;
    if (f.x > B.left && f.x < B.right && f.y > B.top && f.y < B.bottom) return;
    // Aufwärmrunde: Leben gehen nicht verloren – man steigt einfach wieder ein
    if (!this.ctx.practice) f.stocks -= 1;
    this.pushFx('ko', clamp(f.x, 0, 480), clamp(f.y - f.body.h / 2, 0, 270), 1, f.id);
    if (f.lastHitBy && now - f.lastHitAt < 8000) {
      const k = this.fighters.get(f.lastHitBy);
      if (k && k !== f) {
        k.kos += 1;
        this.ctx.log?.('ko', { p: k.id, o: f.id });
      }
    } else this.ctx.log?.('selfout', { p: f.id });
    f.lastHitBy = null;
    if (f.holding) this.release(f, now);
    if (f.held) this.letGo(f, now);
    f.attack = null;
    f.matratze = null;
    f.dash = null;
    f.armorUntil = 0;
    f.hold = null;
    f.ammo = 0;
    f.vx = f.vy = 0;
    if (f.stocks <= 0) {
      f.state = 'out';
      this.outOrder.push(f.id);
    } else {
      f.state = 'respawn';
      f.respawnAt = now + SMASH.RESPAWN_MS;
    }
  }

  private respawn(f: Fighter, now: number) {
    const main = mainPlatform(this.stage);
    const others = [...this.fighters.values()].filter((o) => o.state === 'fight');
    // Möglichst weit weg von den anderen wieder einsteigen
    const spots = [0.5, 0.3, 0.7, 0.2, 0.8].map((k) => main.x + main.w * k);
    const x = spots.sort((a, b) => Math.min(...others.map((o) => Math.abs(o.x - b)), 999) - Math.min(...others.map((o) => Math.abs(o.x - a)), 999))[0];
    Object.assign(f, {
      state: 'fight',
      x,
      y: 40,
      vx: 0,
      vy: 0,
      ground: -1,
      pct: 0,
      jumps: f.body.airJumps,
      shield: SMASH.SHIELD_MAX,
      invUntil: now + SMASH.INVINCIBLE_MS,
      floatUntil: now + 1300,
      hitstunUntil: 0,
      stunUntil: 0,
      dizzy: false,
      busyUntil: 0,
      schirmUsed: false,
      sprungUsed: false,
      griffUsed: false,
      dash: null,
      held: null,
      holding: null,
      armorUntil: 0,
      tapAt: 0,
      buf: [],
    });
    this.pushFx('spawn', x, 40, 0.5, f.id);
  }

  // ---------------------------------------------------------------- Wurfgeschosse & Items

  /**
   * Geschosse: Flip-Flop, Laser (schnell, gerade), Rakete (beschleunigt, explodiert), geworfene Granate
   * (prallt auf, bleibt liegen, explodiert bei Berührung oder nach der Zündzeit) und leer geworfene Waffen.
   */
  private updateProjectiles(now: number, dt: number, t: number) {
    const B = SMASH.BLAST;
    const plats = this.stage.platforms;
    const main = mainPlatform(this.stage);
    const keep: Projectile[] = [];
    for (const pr of this.projectiles) {
      const prevX = pr.x;
      const prevY = pr.y;
      if (pr.ground !== undefined) {
        // Liegende Granate fährt mit ihrer Plattform mit
        const p = plats[pr.ground];
        const a = platformPos(p, t - dt * 1000);
        const b = platformPos(p, t);
        pr.x += b.x - a.x;
        pr.y = b.y - 5;
      } else {
        if (pr.type === 'rakete') pr.vx = Math.sign(pr.vx) * Math.min(WEAPON.ROCKET_MAX, Math.abs(pr.vx) + WEAPON.ROCKET_ACCEL * dt);
        pr.vy += pr.grav * dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
      }
      const boom = pr.type === 'rakete' || pr.type === 'granate';
      if (pr.x < B.left || pr.x > B.right || pr.y > B.bottom || pr.y < B.top - 100) continue;
      if (now > pr.dieAt) {
        if (boom) this.explode(pr, now);
        continue;
      }
      // Fighter treffen (über die ganze Strecke dieses Ticks, damit der schnelle Laser niemanden überspringt)
      let gone = false;
      const x0 = Math.min(prevX, pr.x) - 5;
      const x1 = Math.max(prevX, pr.x) + 5;
      const y0 = Math.min(prevY, pr.y) - 5;
      const y1 = Math.max(prevY, pr.y) + 5;
      for (const o of this.fighters.values()) {
        if (o.id === pr.owner || o.state !== 'fight') continue;
        const hb = this.hurtbox(o);
        if (x1 > hb.x && x0 < hb.x + hb.w && y1 > hb.y && y0 < hb.y + hb.h) {
          if (boom) this.explode(pr, now);
          else {
            const owner = this.fighters.get(pr.owner) ?? null;
            const h = pr.type === 'laser' ? ITEM_HITS.laser : pr.type === 'flipflop' ? SPECIAL_HITS.flipflop : ITEM_HITS.wurf;
            this.hit(o, owner, h, Math.sign(pr.vx) || Math.sign(o.x - pr.x) || 1, now);
          }
          gone = true;
          break;
        }
      }
      if (gone) continue;
      // Flach Fliegendes (Flip-Flop, Laser, Rakete) prallt an der Hauptbühne ab, durch dünne Plattformen geht es durch
      if (pr.type === 'flipflop' || pr.type === 'laser' || pr.type === 'rakete') {
        if (pr.x > main.x && pr.x < main.x + main.w && pr.y > main.y && pr.y < main.y + main.h) {
          if (pr.type === 'rakete') this.explode(pr, now);
          else if (pr.type === 'laser') this.pushFx('hit', pr.x, pr.y, 0.05);
          continue;
        }
        keep.push(pr);
        continue;
      }
      // Geworfenes landet: Granate prallt kurz auf und bleibt liegen, leere Waffe zerbricht
      if (pr.ground === undefined && pr.vy > 0) {
        for (let i = 0; i < plats.length; i++) {
          const p = plats[i];
          const pos = platformPos(p, t);
          if (pr.x > pos.x && pr.x < pos.x + p.w && prevY <= pos.y && pr.y >= pos.y - 5) {
            if (pr.type !== 'granate') {
              this.pushFx('hit', pr.x, pos.y - 4, 0.1);
              gone = true;
            } else if (pr.vy > 160) {
              pr.y = pos.y - 5;
              pr.vy = -pr.vy * 0.35;
              pr.vx *= 0.5;
            } else {
              pr.y = pos.y - 5;
              pr.vx = pr.vy = 0;
              pr.ground = i;
            }
            break;
          }
        }
      }
      if (!gone) keep.push(pr);
    }
    this.projectiles = keep.slice(-30);
  }

  /** Rakete/Granate: Explosion mit Flächenschaden (der Schütze selbst bleibt heil) */
  private explode(pr: Projectile, now: number) {
    const kind = pr.type === 'rakete' ? 'rakete' : 'granate';
    this.pushFx('boom', pr.x, pr.y, kind === 'rakete' ? 1 : 0.9);
    const owner = this.fighters.get(pr.owner) ?? null;
    for (const o of this.fighters.values()) {
      if (o.id === pr.owner || o.state !== 'fight') continue;
      if (Math.hypot(o.x - pr.x, o.y - o.body.h / 2 - pr.y) < WEAPON.RADIUS[kind]) this.hit(o, owner, ITEM_HITS[kind], Math.sign(o.x - pr.x) || 1, now);
    }
  }

  private updateItems(now: number, dt: number, t: number) {
    if (now >= this.nextItem) {
      this.nextItem = now + SMASH.ITEM_MIN_MS + Math.random() * (SMASH.ITEM_MAX_MS - SMASH.ITEM_MIN_MS);
      if (this.items.length < SMASH.ITEM_MAX) {
        const kinds = Object.keys(ITEM_INFO) as ItemKind[];
        const total = kinds.reduce((s, k) => s + ITEM_INFO[k].weight, 0);
        let r = Math.random() * total;
        const type = kinds.find((k) => (r -= ITEM_INFO[k].weight) < 0) ?? 'blaster';
        const main = mainPlatform(this.stage);
        this.items.push({ id: this.nextId++, type, x: main.x + 20 + Math.random() * (main.w - 40), y: -10, vy: 0, ground: -1, born: now });
      }
    }
    const plats = this.stage.platforms;
    this.items = this.items.filter((it) => {
      if (now - it.born > SMASH.ITEM_LIFE_MS || it.y > SMASH.BLAST.bottom) return false;
      if (it.ground >= 0) {
        const p = plats[it.ground];
        const a = platformPos(p, t - dt * 1000);
        const b = platformPos(p, t);
        it.x += b.x - a.x;
        it.y = b.y;
      } else {
        const prevY = it.y;
        it.vy = Math.min(300, it.vy + 700 * dt);
        it.y += it.vy * dt;
        for (let i = 0; i < plats.length; i++) {
          const pos = platformPos(plats[i], t);
          if (it.x > pos.x && it.x < pos.x + plats[i].w && prevY <= pos.y + 1 && it.y >= pos.y) {
            it.y = pos.y;
            it.vy = 0;
            it.ground = i;
            break;
          }
        }
      }
      // Medikit wirkt beim Berühren sofort
      if (it.type === 'medikit') {
        for (const f of this.fighters.values()) {
          if (f.state === 'fight' && Math.abs(f.x - it.x) < 13 && it.y > f.y - f.body.h - 4 && it.y < f.y + 6) {
            f.pct = Math.max(0, f.pct - SMASH.MEDIKIT_HEAL);
            this.pushFx('heal', f.x, f.y - f.body.h, 1, f.id);
            return false;
          }
        }
      }
      return true;
    });
  }

  private pushFx(type: SmashFx['type'], x: number, y: number, p: number, id?: string) {
    this.fx.push({ seq: ++this.fxSeq, type, x: r1(x), y: r1(y), p: Math.round(p * 100) / 100, ...(id ? { id } : {}) });
    if (this.fx.length > 16) this.fx.shift();
  }

  // ---------------------------------------------------------------- Ende

  private end() {
    if (this.sub === 'over') return;
    this.sub = 'over';
    this.timers.clear();
    const all = [...this.fighters.values()];
    const score = (id: string) => {
      const f = this.fighters.get(id)!;
      if (f.state === 'out') return this.outOrder.indexOf(id);
      return 1e6 + f.stocks * 1000 - Math.min(999, f.pct);
    };
    // Wetten auflösen: Sieger nach dem reinen Kampfstand, danach zählt der Bonus (nie über Platz 1)
    const plain = groupByScore(this.ids, score);
    this.bets.resolve(plain[0]?.length === 1 ? plain[0][0] : null);
    const groups = this.bets.rank(this.ids, score);
    groups.forEach((g, gi) =>
      g.forEach((id) => {
        const f = this.fighters.get(id);
        if (f) f.place = gi + 1;
      }),
    );
    this.winner = groups[0]?.length === 1 ? groups[0][0] : null;
    this.ctx.onChange();
    const timeUp = all.filter((f) => f.state !== 'out').length > 1;
    const ko = (n: number) => (n === 1 ? '1 K.O.' : `${n} K.O.s`);
    this.timers.later(SMASH.END_MS, () =>
      this.ctx.finish({
        groups,
        details: Object.fromEntries(
          all.map((f) => [f.id, (f.state === 'out' ? `raus · ${ko(f.kos)}` : `${f.stocks} Leben, ${Math.round(f.pct)}% · ${ko(f.kos)}`) + this.bets.detail(f.id)]),
        ),
        subtitle: this.winner
          ? `${this.ctx.nameOf(this.winner)} beherrscht ${this.stage.acc}!`
          : timeUp
            ? 'Zeit um! Die meisten Leben gewinnen.'
            : 'Unentschieden!',
      }),
    );
  }

  // ---------------------------------------------------------------- Zustand

  private aliveIds() {
    return [...this.fighters.values()].filter((f) => f.state !== 'out').map((f) => f.id);
  }

  private anim(f: Fighter, now: number): SmashAnim {
    if (f.held) return 'stun';
    if (f.dizzy && now < f.stunUntil) return 'dizzy';
    if (now < f.stunUntil) return 'stun';
    if (now < f.hitstunUntil) return 'hurt';
    if (now < f.shootUntil) return 'shoot';
    if (now < f.throwUntil) return f.hold ? 'idle' : 'throw';
    if (f.matratze) return 'spec';
    if (f.attack && now < f.busyUntil) {
      const k = f.attack.kind;
      return k === 'schirm' || k === 'cocktail' || k === 'wasser' || k === 'slam' || FUERST_KINDS.has(k) ? 'spec' : (k as AttackId);
    }
    if (f.shieldOn) return 'shield';
    if (f.ground < 0) return 'air';
    if (f.sy > 0.6 && Math.abs(f.sx) < 0.6) return 'crouch';
    return Math.abs(f.vx) > 20 ? 'run' : 'idle';
  }

  snapshot(): MiniSnapshot {
    const now = Date.now();
    const beams: SmashState['beams'] = [];
    for (const f of this.fighters.values()) {
      const a = f.attack;
      if (f.state !== 'fight' || !a || (a.kind !== 'wasser' && a.kind !== 'cocktail')) continue;
      if (now < a.t0 + a.def.startup || now > a.t0 + a.def.startup + a.def.active) continue;
      beams.push({ id: f.id, type: a.kind, x: r1(f.x + f.face * a.def.box.x), y: r1(f.y + a.def.box.y + a.def.box.h / 2), w: a.def.box.w, face: f.face });
    }
    return {
      kind: 'smash',
      state: {
        sub: this.sub,
        ...(this.canPick() && this.sub !== 'over' ? { pick: true } : {}),
        endsIn: Math.max(0, this.deadline - now),
        stage: this.stage.id,
        t: this.sub === 'fight' ? now - this.fightStart : this.sub === 'over' ? this.last - this.fightStart : 0,
        ts: now,
        fighters: Object.fromEntries(
          [...this.fighters.values()].map((f) => [
            f.id,
            {
              x: r1(f.x),
              y: r1(f.y),
              vx: Math.round(f.vx),
              vy: Math.round(f.vy),
              face: f.face,
              anim: this.anim(f, now),
              atkSeq: f.atkSeq,
              pct: Math.round(f.pct),
              stocks: Math.max(0, f.stocks),
              shield: Math.round(f.shield),
              jumps: f.jumps,
              ground: f.ground >= 0,
              special: f.special,
              cd: Math.max(0, f.cdUntil - now),
              cdMax: f.cdMax,
              ...this.charSnap(f, now),
              ...this.loadSnap(f, now),
              hold: f.hold,
              ...(isGun(f.hold) ? { ammo: f.ammo } : {}),
              inv: now < f.invUntil,
              ...(f.held ? { held: true } : {}),
              ...(f.state === 'fight' && !this.ctx.isConnected(f.id) ? { away: true } : {}),
              state: f.state,
              kos: f.kos,
              place: f.place,
            },
          ]),
        ),
        beams,
        projectiles: this.projectiles.map(({ id, type, x, y, vx, vy, t0 }) => ({
          id,
          type,
          x: r1(x),
          y: r1(y),
          vx: Math.round(vx),
          vy: Math.round(vy),
          ...(type === 'granate' ? { fuse: Math.round(clamp((now - t0) / WEAPON.GRENADE_FUSE_MS, 0, 1) * 100) / 100 } : {}),
        })),
        items: this.items.map(({ id, type, x, y }) => ({ id, type, x: r1(x), y: r1(y) })),
        fx: this.fx,
        winner: this.winner,
        spectator: this.bets.info(this.aliveIds(), 1, this.sub === 'fight', this.sub === 'over' ? this.winner : undefined),
      },
    };
  }

  /** Aufladen im Snapshot: `load` beim Halten, `pow` solange der aufgeladene Schlag läuft */
  private loadSnap(f: Fighter, now: number): Partial<import('../shared/types').SmashFighter> {
    const a = f.attack;
    if (!a || f.state !== 'fight' || now >= f.busyUntil) return {};
    if (a.charging !== undefined) return { load: Math.round(chargeLevel(now - a.charging) * 100) / 100 };
    return a.level ? { pow: Math.round(a.level * 100) / 100 } : {};
  }

  /** Finsterfürst im Snapshot: Figur, laufender Spezialmove, Ausholen der Faust, Rüstung */
  private charSnap(f: Fighter, now: number): Partial<import('../shared/types').SmashFighter> {
    if (f.char !== 'fuerst') return {};
    const a = f.attack;
    const move = a && now < f.busyUntil && FUERST_KINDS.has(a.kind) ? (a.kind as FuerstMove) : undefined;
    return {
      char: 'fuerst',
      ...(move ? { move } : {}),
      ...(a && move === 'faust' && now < a.t0 + a.def.startup ? { charge: Math.round(((now - a.t0) / a.def.startup) * 100) / 100 } : {}),
      ...(now < f.armorUntil ? { armor: true } : {}),
    };
  }

  dispose() {
    this.timers.clear();
  }
}
