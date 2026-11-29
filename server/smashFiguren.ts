import type { SmashFx } from '../shared/types';
import {
  type AttackDef,
  type AttackId,
  BUMERANG,
  FUERST_HITS,
  FUERST_HOLD,
  FUERST_MOVES,
  type HitData,
  SMASH,
  SPECIALS,
  SPECIAL_HITS,
  type SmashCharId,
  type SmashStage,
  fuerstMoveFor,
  platformPos,
} from '../shared/smash';
import { CHAR_ATTACKS, FIG, FIG_HITS, SMASH_MOVES, type SmashMoveId, kugelHit, kugelLevel, specDir } from '../shared/smashChars';
import type { Attack, Fighter, MoveDef, MoveKind, Projectile } from './smash';

/**
 * Smash-Arena: Spezialmoves aller Figuren (Figuren-Register, Logik-Teil). Jede Figur liefert ihre normalen Schläge
 * und Haken, die `SmashGame` (server/smash.ts) an festen Stellen aufruft: SPEZIAL gedrückt, jeder Tick, Hitbox trifft,
 * Landung, selbst getroffen (Konter), Ausholen/Laden für den Snapshot. Die Arena-Mechanik (Physik, Treffer, Packen,
 * Geschosse) bleibt in `SmashGame` – hier stehen nur die Moves. Namen/Texte/Werte: `shared/smashChars.ts`.
 */

/** Was die Moves von der Arena brauchen (implementiert `SmashGame`) */
export interface Arena {
  readonly fighters: Map<string, Fighter>;
  readonly stage: SmashStage;
  /** ms seit Kampfbeginn (für bewegliche Plattformen) */
  fightTime(now: number): number;
  startMove(f: Fighter, kind: MoveKind, def: MoveDef, now: number, extraBusy?: number): void;
  pushFx(type: SmashFx['type'], x: number, y: number, p: number, id?: string): void;
  hit(o: Fighter, by: Fighter | null, h: HitData, dir: number, now: number): void;
  addProjectile(p: Omit<Projectile, 'id'>): Projectile;
  removeProjectiles(pred: (p: Projectile) => boolean): void;
  /** Festhalten (Finsterfürst) */
  pinHeld(v: Fighter, now: number): void;
  slam(f: Fighter, v: Fighter, h: HitData, now: number, fx: number): void;
}

export interface FigurImpl {
  /** Normale Schläge */
  attacks: Record<AttackId, MoveDef>;
  /** SPEZIAL gedrückt (x/y = Stick beim Drücken) */
  press(a: Arena, f: Fighter, x: number, y: number, now: number): void;
  /** Jeden Tick vor den Eingaben: Phasen weiterschalten, lenken, abfeuern */
  tick?(a: Arena, f: Fighter, now: number): void;
  /** Hitbox trifft gleich: abweichende Trefferwerte (sonst die des Moves) */
  strike?(a: Arena, f: Fighter, atk: Attack, o: Fighter, now: number): HitData | undefined;
  /** Nach einem Treffer der Hitbox – true = in diesem Tick niemanden mehr treffen */
  onHit?(a: Arena, f: Fighter, atk: Attack, o: Fighter, now: number): boolean | void;
  /** Landung (Sprünge sind schon zurückgesetzt) */
  onLand?(a: Arena, f: Fighter, now: number): void;
  /** Wird getroffen – true = abgefangen (Konter) */
  onHurt?(a: Arena, f: Fighter, by: Fighter | null, h: HitData, now: number): boolean;
  /** Ausholen/Laden 0…1 des laufenden Moves (Snapshot `charge`) */
  charge?(f: Fighter, atk: Attack, now: number): number | undefined;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const NO_BOX = { x: 0, y: 0, w: 0, h: 0 };

function mv(startup: number, active: number, end: number, box: MoveDef['box'], hit: HitData, extra: Partial<MoveDef> = {}): MoveDef {
  return { startup, active, end, box, hit, ...extra };
}

/** Angriffswerte (`AttackDef`) → Moves (Hitbox + Treffer getrennt) */
export function toMoveDefs(src: Record<AttackId, AttackDef>): Record<AttackId, MoveDef> {
  return Object.fromEntries(
    (Object.keys(src) as AttackId[]).map((k) => {
      const { startup, active, end, box, ...hit } = src[k];
      return [k, { startup, active, end, box, hit }];
    }),
  ) as Record<AttackId, MoveDef>;
}

/** Abklingzeit starten (cdMax fürs Handy) */
function cool(f: Fighter, now: number, ms: number) {
  f.cdUntil = now + ms;
  f.cdMax = ms;
}

/** Abheben für Moves, die in der Luft schweben/fliegen (sonst klebt man am Boden) */
function liftOff(f: Fighter) {
  if (f.ground < 0) return;
  f.ground = -1;
  f.y -= 1;
}

/** Laufende Phase eines Moves */
const inStartup = (atk: Attack, now: number) => now < atk.t0 + atk.def.startup;
const inActive = (atk: Attack, now: number) => now >= atk.t0 + atk.def.startup && now < atk.t0 + atk.def.startup + atk.def.active;

/** Lenkbarer Flug (Besen, Düse, Ballon): Tempo nach Stick, Blick in Flugrichtung */
function steer(f: Fighter, vx: number, vy: number, now: number) {
  if (Math.abs(f.sx) > 0.3) f.face = f.sx > 0 ? 1 : -1;
  f.dash = { vx: f.sx * vx, vy, until: now + 80 };
}

// ================================================================== Du (eigener Avatar, ein zugelostes Gadget)

const SELF_MOVES = {
  rucksack: mv(0, 260, 0, { x: -16, y: -46, w: 32, h: 44 }, SPECIAL_HITS.rucksack),
  blitz: mv(80, 170, 170, { x: 6, y: -31, w: 34, h: 20 }, SPECIAL_HITS.blitz),
  blaeser: mv(100, 300, 150, { x: 8, y: -28, w: 94, h: 13 }, SPECIAL_HITS.blaeser),
  slam: mv(0, 2000, 0, { x: -12, y: -22, w: 24, h: 24 }, SPECIAL_HITS.ambossSlam),
};

const self: FigurImpl = {
  attacks: toMoveDefs(CHAR_ATTACKS.self),
  press(a, f, x, _y, now) {
    if (now < f.cdUntil) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    const sp = f.special;
    if (sp === 'rucksack' && f.upUsed) return;
    cool(f, now, SPECIALS[sp].cooldown);
    switch (sp) {
      case 'bumerang':
        a.addProjectile({ type: 'bumerang', x: f.x + f.face * 10, y: f.y - 24, vx: f.face * BUMERANG.SPEED, vy: 0, owner: f.id, grav: 0, dieAt: now + BUMERANG.LIFE_MS, t0: now, hit: SPECIAL_HITS.bumerang, pierce: new Set(), home: now + BUMERANG.TURN_MS });
        f.busyUntil = now + 260;
        f.throwUntil = now + 260;
        f.atkSeq += 1;
        break;
      case 'rucksack':
        f.upUsed = true;
        f.ground = -1;
        f.vy = -520;
        f.vx *= 0.3;
        f.floatUntil = now + 1500;
        a.startMove(f, 'rucksack', SELF_MOVES.rucksack, now, 60);
        break;
      case 'blitz':
        a.startMove(f, 'blitz', SELF_MOVES.blitz, now);
        break;
      case 'blaeser':
        a.startMove(f, 'blaeser', SELF_MOVES.blaeser, now);
        break;
      case 'amboss':
        f.ground = -1;
        f.vy = -360;
        f.amboss = { phase: 'up', at: now };
        f.busyUntil = now + 2000;
        f.atkSeq += 1;
        break;
    }
  },
  tick(a, f, now) {
    // Amboss-Sturz: erst hoch, dann runter krachen
    if (!f.amboss) return;
    if (f.amboss.phase === 'up' && now - f.amboss.at > 240) {
      f.amboss = { phase: 'slam', at: now };
      f.vy = 640;
      f.vx *= 0.3;
      a.startMove(f, 'slam', SELF_MOVES.slam, now, 0);
    } else if (f.amboss.phase === 'slam' && now - f.amboss.at > 1600) {
      f.amboss = null;
      f.attack = null;
      f.busyUntil = now;
    }
  },
  onLand(a, f, now) {
    if (f.amboss?.phase !== 'slam') return;
    // Druckwelle bei der Landung
    f.amboss = null;
    f.attack = null;
    f.busyUntil = now + 200;
    a.pushFx('wave', f.x, f.y, 0.7, f.id);
    for (const o of a.fighters.values()) {
      if (o === f || o.state !== 'fight') continue;
      if (Math.abs(o.x - f.x) < 46 && Math.abs(o.y - f.y) < 26) a.hit(o, f, SPECIAL_HITS.ambossWave, Math.sign(o.x - f.x) || f.face, now);
    }
  },
};

// ================================================================== Finsterfürst

/** Spezialmoves des Finsterfürsten (Hitboxen für die größere Figur, Blick nach rechts) */
const FUERST_SPECIAL = {
  faust: mv(520, 90, 360, { x: 6, y: -34, w: 30, h: 20 }, FUERST_HITS.faust),
  griff: mv(60, 260, 260, { x: 4, y: -38, w: 22, h: 32 }, FUERST_HITS.griff),
  sprung: mv(50, 380, 0, { x: -14, y: -56, w: 28, h: 44 }, FUERST_HITS.sprung),
  tritt: mv(80, 280, 220, { x: 4, y: -14, w: 26, h: 14 }, FUERST_HITS.tritt),
  trittLuft: mv(50, 700, 0, { x: 2, y: -14, w: 24, h: 18 }, FUERST_HITS.trittLuft),
};

const fuerst: FigurImpl = {
  attacks: toMoveDefs(CHAR_ATTACKS.fuerst),
  /**
   * SPEZIAL + Richtung. Faust (ohne Richtung, Rüstung beim Ausholen), Griff (zur Seite, durchs Schild),
   * Sprung (nach oben, einmal pro Sprung, ohne Abklingzeit – fürs Zurückkommen), Tritt (nach unten: Rutsch- bzw. Sturztritt).
   */
  press(a, f, x, y, now) {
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
      a.startMove(f, 'sprung', FUERST_SPECIAL.sprung, now, 100);
      a.pushFx('dark', f.x, f.y - 4, 0.5, f.id);
      return;
    }
    if (now < f.cdUntil) return;
    if (kind === 'griff' && air && f.griffUsed) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    cool(f, now, FUERST_MOVES[kind].cooldown);
    switch (kind) {
      case 'faust': {
        const d = FUERST_SPECIAL.faust;
        a.startMove(f, 'faust', d, now);
        f.armorUntil = now + d.startup;
        // In der Luft: kurz abbremsen, damit die Faust nicht ins Leere fällt
        if (air) f.vy = Math.min(f.vy, 0) * 0.3;
        break;
      }
      case 'griff': {
        const d = FUERST_SPECIAL.griff;
        if (air) f.griffUsed = true;
        a.startMove(f, 'griff', d, now);
        f.dash = { vx: f.face * 320, ...(air ? { vy: 0 } : {}), until: now + d.startup + d.active };
        break;
      }
      case 'tritt': {
        const d = air ? FUERST_SPECIAL.trittLuft : FUERST_SPECIAL.tritt;
        a.startMove(f, 'tritt', d, now);
        f.dash = air ? { vx: f.face * 250, vy: 500, until: now + d.startup + d.active } : { vx: f.face * 290, until: now + d.startup + d.active };
        break;
      }
    }
  },
  tick(_a, f, now) {
    // Finsterfaust umdrehen: gleich nach dem Drücken Stick nach hinten → dreht sich um und haut stärker zu
    const fa = f.attack;
    if (fa?.kind === 'faust' && !fa.rev && now - fa.t0 < FUERST_HOLD.FAUST_TURN_MS && Math.abs(f.sx) > 0.5 && Math.sign(f.sx) !== f.face) {
      fa.rev = true;
      f.face = f.face > 0 ? -1 : 1;
    }
  },
  strike(a, f, atk) {
    if (atk.kind !== 'faust') return undefined;
    const b = boxAt(f, atk.def);
    a.pushFx('dark', b.x + atk.def.box.w / 2, b.y + atk.def.box.h / 2, 1, f.id);
    return atk.rev ? FUERST_HITS.faustRev : atk.def.hit;
  },
  onHit(_a, f, atk, _o, now) {
    if (atk.kind !== 'tritt' || f.dash?.vy === undefined) return;
    // Sturztritt aus der Luft trifft: prallt ab (statt weiter in die Tiefe zu stürzen)
    f.dash = null;
    f.attack = null;
    f.vy = -240;
    f.vx = -f.face * 90;
    f.busyUntil = now + 200;
    return true;
  },
  onLand(a, f, now) {
    const h = f.holding;
    if (h?.kind === 'griff' && h.air) {
      // In der Luft gepackt und mit runtergerissen: Aufschlag
      const v = a.fighters.get(h.id);
      f.dash = null;
      f.attack = null;
      f.vx = 0;
      f.busyUntil = now + 320;
      if (v) {
        a.pinHeld(v, now);
        a.slam(f, v, FUERST_HITS.griffSlamAir, now, 0.9);
      } else f.holding = null;
    }
    if (f.attack?.kind === 'tritt' && f.dash?.vy !== undefined) {
      // Sturztritt schlägt auf: kurze Landeverzögerung, Staub
      f.attack = null;
      f.dash = null;
      f.vx *= 0.3;
      f.busyUntil = now + 160;
      a.pushFx('dark', f.x, f.y, 0.4, f.id);
    }
  },
  charge(_f, atk, now) {
    return atk.kind === 'faust' && now < atk.t0 + atk.def.startup ? (now - atk.t0) / atk.def.startup : undefined;
  },
};

// ================================================================== Flitz: federleichter Wind-Ninja

const FLITZ = {
  schnitt: mv(40, FIG.SCHNITT_MS, 200, { x: -8, y: -26, w: 28, h: 22 }, FIG_HITS.schnitt),
  blink: mv(FIG.BLINK_MS, 110, 120, { x: -18, y: -32, w: 36, h: 36 }, FIG_HITS.blink),
  wirbel: mv(60, 380, 160, { x: -18, y: -30, w: 36, h: 30 }, FIG_HITS.wirbel, { multi: FIG.WIRBEL_EVERY }),
};

/** Windsprung: nach dem Verschwinden ein Stück in Stick-Richtung (sonst gerade hoch) wieder auftauchen */
function teleport(a: Arena, f: Fighter, now: number) {
  let dx = f.sx;
  let dy = f.sy;
  const len = Math.hypot(dx, dy);
  if (len < 0.3) {
    dx = 0;
    dy = -1;
  } else {
    dx /= len;
    dy /= len;
  }
  const B = SMASH.BLAST;
  let nx = clamp(f.x + dx * FIG.BLINK_DIST, B.left + 24, B.right - 24);
  let ny = clamp(f.y + dy * FIG.BLINK_DIST, B.top + 50, B.bottom - 30);
  // Nicht in eine feste Plattform hinein: dann obendrauf
  const t = a.fightTime(now);
  for (const p of a.stage.platforms) {
    if (!p.solid) continue;
    const pos = platformPos(p, t);
    if (nx > pos.x - f.body.w / 2 && nx < pos.x + p.w + f.body.w / 2 && ny > pos.y && ny - f.body.h < pos.y + p.h) {
      ny = pos.y;
      nx = clamp(nx, pos.x + 6, pos.x + p.w - 6);
    }
  }
  a.pushFx('blink', f.x, f.y - f.body.h / 2, 0.5, f.id);
  f.x = nx;
  f.y = ny;
  f.ground = -1;
  f.dash = null;
  f.vx = dx * 90;
  f.vy = dy * 90;
  a.pushFx('blink', f.x, f.y - f.body.h / 2, 1, f.id);
}

const flitz: FigurImpl = {
  attacks: toMoveDefs(CHAR_ATTACKS.flitz),
  press(a, f, x, y, now) {
    const dir = specDir(x, y);
    const air = f.ground < 0;
    if (dir === 'u') {
      if (f.upUsed) return;
      f.upUsed = true;
      a.startMove(f, 'blink', FLITZ.blink, now);
      // Verschwunden: steht still in der Luft und ist unverwundbar
      f.dash = { vx: 0, vy: 0, until: now + FIG.BLINK_MS };
      f.invUntil = Math.max(f.invUntil, now + FIG.BLINK_MS + 40);
      f.vanishUntil = now + FIG.BLINK_MS;
      f.floatUntil = 0;
      return;
    }
    if (now < f.cdUntil) return;
    if (dir === 's' && air && f.sideUsed) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    const move: SmashMoveId = dir === 'n' ? 'stern' : dir === 's' ? 'schnitt' : 'wirbel';
    cool(f, now, SMASH_MOVES[move].cooldown);
    if (dir === 'n') {
      a.addProjectile({ type: 'shuriken', x: f.x + f.face * 8, y: f.y - f.body.h * 0.62, vx: f.face * FIG.STERN_SPEED, vy: 0, owner: f.id, grav: 0, dieAt: now + FIG.STERN_MS, t0: now, hit: FIG_HITS.stern, flat: true });
      f.busyUntil = now + 170;
      f.throwUntil = now + 170;
      f.atkSeq += 1;
    } else if (dir === 's') {
      if (air) f.sideUsed = true;
      a.startMove(f, 'schnitt', FLITZ.schnitt, now);
      f.dash = { vx: f.face * FIG.SCHNITT_V, ...(air ? { vy: 0 } : {}), until: now + FLITZ.schnitt.startup + FLITZ.schnitt.active };
    } else {
      a.startMove(f, 'wirbel', FLITZ.wirbel, now);
      // In der Luft bremst der Wirbel den Fall
      if (air) {
        f.vy = Math.min(f.vy, 40);
        f.floatUntil = now + 500;
      }
    }
  },
  tick(a, f, now) {
    const atk = f.attack;
    if (atk?.kind === 'blink' && !atk.fired && !inStartup(atk, now)) {
      atk.fired = true;
      teleport(a, f, now);
    }
    // Windschnitt vorbei: abbremsen, statt noch weit nachzurutschen
    if (atk?.kind === 'schnitt' && !atk.fired && now >= atk.t0 + atk.def.startup + atk.def.active) {
      atk.fired = true;
      f.vx = f.face * 110;
    }
  },
};

// ================================================================== Mira: Sternhexe (Fernkampf)

const MIRA = {
  kugel: mv(110, 1, 200, NO_BOX, FIG_HITS.kugel, { noBox: true }),
  besen: mv(60, FIG.BESEN_MS, 90, { x: -14, y: -34, w: 28, h: 38 }, FIG_HITS.besen),
  bann: mv(90, 120, 260, { x: -27, y: -40, w: 54, h: 46 }, FIG_HITS.bann),
};

/** Sternkugel abfeuern – Ladung 0…1 macht sie schneller, größer und stärker */
function fireKugel(a: Arena, f: Fighter, atk: Attack, level: number, now: number) {
  atk.fired = true;
  atk.charging = undefined;
  atk.level = level;
  const speed = FIG.KUGEL_SPEED + (FIG.KUGEL_SPEED_FULL - FIG.KUGEL_SPEED) * level;
  a.addProjectile({ type: 'stern', x: f.x + f.face * 12, y: f.y - f.body.h * 0.6, vx: f.face * speed, vy: 0, owner: f.id, grav: 0, dieAt: now + FIG.KUGEL_MS, t0: now, hit: kugelHit(level), flat: true, p: Math.round(level * 100) / 100, r: 4 + level * 6 });
  f.busyUntil = now + 200;
  cool(f, now, SMASH_MOVES.kugel.cooldown);
}

const mira: FigurImpl = {
  attacks: toMoveDefs(CHAR_ATTACKS.mira),
  press(a, f, x, y, now) {
    const dir = specDir(x, y);
    const air = f.ground < 0;
    if (dir === 'u') {
      if (f.upUsed) return;
      f.upUsed = true;
      if (Math.abs(x) > 0.2) f.face = x > 0 ? 1 : -1;
      liftOff(f);
      a.startMove(f, 'besen', MIRA.besen, now);
      f.dash = { vx: 0, vy: 0, until: now + MIRA.besen.startup };
      f.floatUntil = 0;
      return;
    }
    if (now < f.cdUntil) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    if (dir === 'n') {
      // Abklingzeit erst beim Abfeuern
      a.startMove(f, 'kugel', MIRA.kugel, now);
      return;
    }
    cool(f, now, SMASH_MOVES[dir === 's' ? 'funke' : 'bann'].cooldown);
    if (dir === 's') {
      a.addProjectile({ type: 'funke', x: f.x + f.face * 10, y: f.y - f.body.h * 0.7, vx: f.face * 190, vy: -250, owner: f.id, grav: 720, dieAt: now + 1600, t0: now, burst: { r: FIG.FUNKE_R, hit: FIG_HITS.funke }, bounces: FIG.FUNKE_BOUNCES });
      f.busyUntil = now + 240;
      f.throwUntil = now + 240;
      f.atkSeq += 1;
    } else {
      a.startMove(f, 'bann', MIRA.bann, now);
      if (air) f.vy = Math.min(f.vy, 0) * 0.3;
    }
  },
  tick(a, f, now) {
    const atk = f.attack;
    if (!atk) return;
    if (atk.kind === 'kugel' && !atk.fired) {
      // SPEZIAL gehalten: am Ende des Anlaufs laden, bis losgelassen wird (spätestens nach KUGEL_MAX_MS)
      if (atk.charging === undefined) {
        if (inStartup(atk, now)) return;
        if (f.bHeld) {
          atk.charging = now;
          f.busyUntil = now + FIG.KUGEL_MAX_MS + 600;
          return;
        }
        return fireKugel(a, f, atk, 0, now);
      }
      if (f.bHeld && now - atk.charging < FIG.KUGEL_MAX_MS) return;
      return fireKugel(a, f, atk, kugelLevel(now - atk.charging), now);
    }
    if (atk.kind === 'besen' && inActive(atk, now)) steer(f, FIG.BESEN_VX, FIG.BESEN_VY, now);
  },
  charge(_f, atk, now) {
    if (atk.kind !== 'kugel' || atk.fired) return undefined;
    return atk.charging === undefined ? 0 : kugelLevel(now - atk.charging);
  },
};

// ================================================================== Bolzen: Schrottkoloss

const BOLZEN = {
  rfaust: mv(240, 1, 280, NO_BOX, FIG_HITS.rfaust, { noBox: true }),
  ramme: mv(180, FIG.RAMME_MS, 280, { x: 4, y: -38, w: 24, h: 34 }, FIG_HITS.ramme),
  duese: mv(80, FIG.DUESE_MS, 120, { x: -14, y: -8, w: 28, h: 18 }, FIG_HITS.duese, { multi: 130 }),
  stampf: mv(220, 90, 300, { x: -22, y: -12, w: 44, h: 14 }, FIG_HITS.stampf),
  stampfLuft: mv(120, 1600, 0, { x: -13, y: -14, w: 26, h: 16 }, FIG_HITS.stampfLuft),
};

/** Bodenwelle: zwei Druckwellen laufen von den Füßen aus über die Plattform */
function stompWaves(a: Arena, f: Fighter, now: number) {
  a.pushFx('stomp', f.x, f.y, 1, f.id);
  if (f.ground < 0) return;
  const p = a.stage.platforms[f.ground];
  const y = platformPos(p, a.fightTime(now)).y - 3;
  for (const dir of [-1, 1]) {
    a.addProjectile({ type: 'welle', x: f.x + dir * 12, y, vx: dir * FIG.WELLE_V, vy: 0, owner: f.id, grav: 0, dieAt: now + FIG.WELLE_MS, t0: now, hit: FIG_HITS.welle, pierce: new Set(), wave: f.ground });
  }
}

const bolzen: FigurImpl = {
  attacks: toMoveDefs(CHAR_ATTACKS.bolzen),
  press(a, f, x, y, now) {
    const dir = specDir(x, y);
    const air = f.ground < 0;
    if (dir === 'u') {
      if (f.upUsed) return;
      f.upUsed = true;
      liftOff(f);
      a.startMove(f, 'duese', BOLZEN.duese, now);
      f.dash = { vx: 0, vy: 0, until: now + BOLZEN.duese.startup };
      f.floatUntil = 0;
      return;
    }
    if (now < f.cdUntil) return;
    if (dir === 's' && air && f.sideUsed) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    cool(f, now, SMASH_MOVES[dir === 'n' ? 'rfaust' : dir === 's' ? 'ramme' : 'stampf'].cooldown);
    if (dir === 'n') a.startMove(f, 'rfaust', BOLZEN.rfaust, now);
    else if (dir === 's') {
      if (air) f.sideUsed = true;
      const d = BOLZEN.ramme;
      a.startMove(f, 'ramme', d, now);
      // Gepanzert schon beim Anlauf; erst steht er (Dampf), dann stürmt er los (tick)
      f.armorUntil = now + d.startup + d.active;
      f.dash = { vx: 0, ...(air ? { vy: 0 } : {}), until: now + d.startup };
    } else if (air) {
      a.startMove(f, 'stampf', BOLZEN.stampfLuft, now);
      f.dash = { vx: 0, vy: 0, until: now + BOLZEN.stampfLuft.startup };
    } else a.startMove(f, 'stampf', BOLZEN.stampf, now);
  },
  tick(a, f, now) {
    const atk = f.attack;
    if (atk?.kind === 'duese') {
      if (inActive(atk, now)) steer(f, FIG.DUESE_VX, FIG.DUESE_VY, now);
      return;
    }
    if (!atk || atk.fired || inStartup(atk, now)) return;
    switch (atk.kind) {
      case 'rfaust':
        atk.fired = true;
        a.addProjectile({ type: 'faust', x: f.x + f.face * 14, y: f.y - f.body.h * 0.62, vx: f.face * FIG.RFAUST_SPEED, vy: 0, owner: f.id, grav: 0, dieAt: now + FIG.RFAUST_MS, t0: now, hit: FIG_HITS.rfaust, flat: true, accel: { max: FIG.RFAUST_MAX, rate: FIG.RFAUST_ACCEL } });
        // Rückstoß
        if (f.ground >= 0) f.dash = { vx: -f.face * 90, until: now + 90 };
        break;
      case 'ramme':
        atk.fired = true;
        f.dash = { vx: f.face * FIG.RAMME_V, ...(f.ground < 0 ? { vy: 0 } : {}), until: now + atk.def.active };
        break;
      case 'stampf':
        atk.fired = true;
        // Am Boden: Wellen sofort · aus der Luft: Sturz bis zur Landung (Wellen dann in onLand)
        if (atk.def === BOLZEN.stampf) stompWaves(a, f, now);
        else f.dash = { vx: 0, vy: 640, until: now + 1600 };
        break;
    }
  },
  onHit(_a, f, atk, _o, now) {
    if (atk.kind !== 'ramme') return;
    // Rammbock trifft: bleibt stehen, Rüstung weg, Nachlauf
    f.dash = null;
    f.vx = 0;
    f.armorUntil = 0;
    atk.t0 = now - atk.def.startup - atk.def.active;
    f.busyUntil = now + 300;
    return true;
  },
  onLand(a, f, now) {
    const atk = f.attack;
    if (atk?.kind !== 'stampf' || atk.def !== BOLZEN.stampfLuft) return;
    f.attack = null;
    f.dash = null;
    f.vx = 0;
    f.busyUntil = now + 280;
    stompWaves(a, f, now);
  },
};

// ================================================================== Kniff: Gaukler (Trickser)

const KNIFF = {
  konter: mv(40, FIG.KONTER_MS, 380, NO_BOX, FIG_HITS.konter, { noBox: true }),
  ballon: mv(60, FIG.BALLON_MS, 80, NO_BOX, FIG_HITS.ballon, { noBox: true }),
};

/** Ballon platzt über dem Kopf: kleiner Knall trifft, wer daneben ist */
function popBalloon(a: Arena, f: Fighter, now: number) {
  const bx = f.x;
  const by = f.y - f.body.h - 10;
  a.pushFx('pop', bx, by, 0.5, f.id);
  for (const o of a.fighters.values()) {
    if (o === f || o.state !== 'fight') continue;
    if (Math.hypot(o.x - bx, o.y - o.body.h / 2 - by) < 30) a.hit(o, f, FIG_HITS.ballon, Math.sign(o.x - bx) || f.face, now);
  }
}

const kniff: FigurImpl = {
  attacks: toMoveDefs(CHAR_ATTACKS.kniff),
  press(a, f, x, y, now) {
    const dir = specDir(x, y);
    const air = f.ground < 0;
    if (dir === 'u') {
      if (f.upUsed) return;
      f.upUsed = true;
      liftOff(f);
      a.startMove(f, 'ballon', KNIFF.ballon, now);
      f.dash = { vx: 0, vy: 0, until: now + KNIFF.ballon.startup };
      f.floatUntil = 0;
      return;
    }
    if (now < f.cdUntil) return;
    if (Math.abs(x) > 0.35) f.face = x > 0 ? 1 : -1;
    cool(f, now, SMASH_MOVES[dir === 'n' ? 'konter' : dir === 's' ? 'karten' : 'falle'].cooldown);
    if (dir === 'n') {
      a.startMove(f, 'konter', KNIFF.konter, now);
      if (air) f.vy = Math.min(f.vy, 60);
    } else if (dir === 's') {
      for (const deg of [FIG.KARTE_SPREAD, 0, -FIG.KARTE_SPREAD]) {
        const r = (deg * Math.PI) / 180;
        a.addProjectile({ type: 'karte', x: f.x + f.face * 8, y: f.y - f.body.h * 0.6, vx: f.face * Math.cos(r) * FIG.KARTE_SPEED, vy: -Math.sin(r) * FIG.KARTE_SPEED, owner: f.id, grav: 0, dieAt: now + FIG.KARTE_MS, t0: now, hit: FIG_HITS.karte, flat: true });
      }
      f.busyUntil = now + 260;
      f.throwUntil = now + 260;
      f.atkSeq += 1;
    } else {
      // Immer nur eine Falle: die alte verschwindet
      a.removeProjectiles((p) => p.type === 'falle' && p.owner === f.id);
      a.addProjectile({ type: 'falle', x: f.x + f.face * 14, y: f.y - 6, vx: air ? f.face * 30 : 0, vy: air ? 40 : -60, owner: f.id, grav: 700, dieAt: now + FIG.FALLE_MS, t0: now, hit: FIG_HITS.falle, armAt: now + FIG.FALLE_ARM_MS, r: 6 });
      f.busyUntil = now + 220;
      f.throwUntil = now + 220;
      f.atkSeq += 1;
    }
  },
  tick(a, f, now) {
    const atk = f.attack;
    if (atk?.kind !== 'ballon' || atk.fired || inStartup(atk, now)) return;
    if (inActive(atk, now)) return steer(f, FIG.BALLON_VX, FIG.BALLON_VY, now);
    atk.fired = true;
    f.dash = null;
    popBalloon(a, f, now);
  },
  onHurt(a, f, by, h, now) {
    const atk = f.attack;
    if (!atk || atk.kind !== 'konter' || h.grab || !inActive(atk, now)) return false;
    // Konter: Treffer abgefangen, Angreifer (wenn nah genug) kriegt es stärker zurück
    f.attack = null;
    f.busyUntil = now + 220;
    f.invUntil = Math.max(f.invUntil, now + 260);
    a.pushFx('counter', f.x, f.y - f.body.h / 2, 1, f.id);
    if (by && by !== f && by.state === 'fight' && Math.hypot(by.x - f.x, by.y - f.y) < FIG.KONTER_REACH) {
      const dir = Math.sign(by.x - f.x) || f.face;
      f.face = dir > 0 ? 1 : -1;
      a.hit(by, f, { ...FIG_HITS.konter, dmg: Math.max(FIG.KONTER_MIN, Math.round(h.dmg * FIG.KONTER_K)) }, dir, now);
    }
    return true;
  },
};

// ================================================================== Register

/** Hitbox eines Moves in Weltkoordinaten (Blickrichtung beachtet) */
export function boxAt(f: Fighter, def: MoveDef) {
  return { x: f.face > 0 ? f.x + def.box.x : f.x - def.box.x - def.box.w, y: f.y + def.box.y };
}

export const FIGUREN: Record<SmashCharId, FigurImpl> = { self, fuerst, flitz, mira, bolzen, kniff };

/** Moves, die bei der Landung in eine kurze Landeverzögerung übergehen (statt den ganzen Nachlauf zu spielen) */
export const LAND_CANCEL: ReadonlySet<MoveKind> = new Set<MoveKind>(['nair', 'dair', 'side', 'up', 'sprung', 'blink', 'wirbel', 'schnitt', 'besen', 'bann', 'duese', 'ballon', 'konter']);
