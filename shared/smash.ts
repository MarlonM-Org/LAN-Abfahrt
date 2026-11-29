/**
 * Smash-Arena: gemeinsame Konstanten, Bühnen-Geometrie und Angriffswerte.
 * Wird vom Server (Physik), vom TV (Darstellung) und vom Handy (Anzeige) benutzt.
 */

export const SMASH = {
  TICK_MS: 33,
  SUBSTEPS: 4,
  COUNTDOWN_MS: 3500,
  TIME_MS: 180_000,
  END_MS: 3200,

  GRAVITY: 1050,
  MAX_FALL: 390,
  FAST_FALL: 540,
  RUN: 135,
  AIR_SPEED: 120,
  GROUND_ACCEL: 1500,
  AIR_ACCEL: 750,
  JUMP_V: 410,
  AIR_JUMP_V: 360,
  AIR_JUMPS: 2,

  /** Hurtbox (Ursprung = Füße, Mitte) */
  W: 16,
  H: 36,
  /** Darstellungs-Skalierung der Pixel-Avatare (16 × 27 → 24 × 40) */
  SCALE: 1.5,

  /** Wer diese Grenzen überschreitet, verliert ein Leben */
  BLAST: { left: -70, right: 550, top: -80, bottom: 320 },

  /** Rückstoß: horizontales Abbremsen pro Sekunde (Faktor) und Schwerkraft-Faktor im Treffer-Taumel */
  KB_DECAY: 0.42,
  HITSTUN_GRAVITY: 0.45,
  HITSTUN_PER_KB: 1.05,

  RESPAWN_MS: 1700,
  INVINCIBLE_MS: 2200,

  SHIELD_MAX: 100,
  SHIELD_DRAIN: 24,
  SHIELD_REGEN: 15,
  SHIELD_BREAK_MS: 2200,

  ITEM_MIN_MS: 7000,
  ITEM_MAX_MS: 13000,
  ITEM_MAX: 2,
  ITEM_LIFE_MS: 16000,
  MEDIKIT_HEAL: 30,

  /** Ab so vielen Spielern nur 2 statt 3 Leben */
  FEW_STOCKS_FROM: 6,
};

// ------------------------------------------------------------------ Bühnen

/** Plattform-Arten = Grafik am TV (Physik hängt nur an `solid`/`move`) – je Bühne eine eigene Hauptplattform + Ebenen */
export type PlatformKind =
  // Strandbar
  | 'deck'
  | 'plank'
  | 'surf'
  // Gewitterburg
  | 'zinne'
  | 'balken'
  | 'lift'
  // Raumstation
  | 'modul'
  | 'steg'
  | 'drohne'
  // Expresszug
  | 'waggon'
  | 'abnehmer'
  | 'flieger'
  // Vulkanschmiede
  | 'basalt'
  | 'gitter'
  | 'tiegel';

export interface SmashPlatform {
  x: number;
  y: number;
  w: number;
  /** Dicke (nur bei festen Plattformen relevant) */
  h: number;
  /** fest = man kann nicht durchfallen; sonst von unten durchspringbar + mit "runter" durchfallen */
  solid: boolean;
  kind: PlatformKind;
  /** Bewegung: x schwingt mit 2 × period, y mit period */
  move?: { ax: number; ay: number; period: number };
}

export type SmashStageId = 'beach' | 'burg' | 'orbit' | 'zug' | 'schmiede';

export interface SmashStage {
  id: SmashStageId;
  name: string;
  /** Mit Artikel im Akkusativ – „Lena beherrscht die Gewitterburg!“ */
  acc: string;
  /** Genau eine feste Hauptplattform (Spawn, Items, Bots), dazu 2–3 durchspringbare Ebenen */
  platforms: SmashPlatform[];
}

/**
 * Bühnen: jede mit eigenem Stil (Grafik + Ambient in `client/host/smashStages.ts`) und eigenem Grundriss.
 * Die Strandbar ist die erste (Tests rechnen mit ihr); gewählt wird reihum gemischt (`nextSmashStage()` im Server).
 */
export const SMASH_STAGES: SmashStage[] = [
  {
    id: 'beach',
    name: 'Strandbar',
    acc: 'die Strandbar',
    platforms: [
      { x: 100, y: 196, w: 280, h: 30, solid: true, kind: 'deck' },
      { x: 118, y: 146, w: 72, h: 6, solid: false, kind: 'plank' },
      { x: 290, y: 146, w: 72, h: 6, solid: false, kind: 'plank' },
      { x: 208, y: 98, w: 64, h: 6, solid: false, kind: 'surf', move: { ax: 78, ay: 3, period: 3600 } },
    ],
  },
  {
    // Burgzinnen im Gewitter: Wehrgang-Balken ragen über die Kanten, in der Mitte fährt ein Lastenaufzug auf und ab
    id: 'burg',
    name: 'Gewitterburg',
    acc: 'die Gewitterburg',
    platforms: [
      { x: 96, y: 194, w: 288, h: 32, solid: true, kind: 'zinne' },
      { x: 64, y: 148, w: 68, h: 6, solid: false, kind: 'balken' },
      { x: 348, y: 148, w: 68, h: 6, solid: false, kind: 'balken' },
      { x: 206, y: 104, w: 68, h: 6, solid: false, kind: 'lift', move: { ax: 0, ay: 22, period: 5200 } },
    ],
  },
  {
    // Aussichtsdeck einer Raumstation vor dem Erd-Fenster: klassisches Dreieck, oben schwebt eine Drohne
    id: 'orbit',
    name: 'Raumstation',
    acc: 'die Raumstation',
    platforms: [
      { x: 108, y: 190, w: 264, h: 30, solid: true, kind: 'modul' },
      { x: 128, y: 142, w: 64, h: 5, solid: false, kind: 'steg' },
      { x: 288, y: 142, w: 64, h: 5, solid: false, kind: 'steg' },
      { x: 208, y: 96, w: 64, h: 6, solid: false, kind: 'drohne', move: { ax: 0, ay: 5, period: 2600 } },
    ],
  },
  {
    // Dach eines fahrenden Zugs: zwei Stromabnehmer, daneben fliegt ein Doppeldecker mit (die Tragfläche trägt)
    id: 'zug',
    name: 'Expresszug',
    acc: 'den Expresszug',
    platforms: [
      { x: 84, y: 192, w: 312, h: 34, solid: true, kind: 'waggon' },
      { x: 116, y: 146, w: 60, h: 5, solid: false, kind: 'abnehmer' },
      { x: 304, y: 146, w: 60, h: 5, solid: false, kind: 'abnehmer' },
      { x: 206, y: 92, w: 68, h: 5, solid: false, kind: 'flieger', move: { ax: 86, ay: 10, period: 7000 } },
    ],
  },
  {
    // Schmiede im Vulkan: Basaltblock über dem Lavasee, Gitter an Ketten, oben fährt die Gießpfanne am Kran
    id: 'schmiede',
    name: 'Vulkanschmiede',
    acc: 'die Vulkanschmiede',
    platforms: [
      { x: 104, y: 198, w: 272, h: 28, solid: true, kind: 'basalt' },
      { x: 72, y: 152, w: 62, h: 5, solid: false, kind: 'gitter' },
      { x: 346, y: 152, w: 62, h: 5, solid: false, kind: 'gitter' },
      { x: 210, y: 100, w: 60, h: 6, solid: false, kind: 'tiegel', move: { ax: 96, ay: 3, period: 8400 } },
    ],
  },
];

export const SMASH_STAGE_IDS = SMASH_STAGES.map((st) => st.id);
export const isSmashStage = (id: unknown): id is SmashStageId => typeof id === 'string' && SMASH_STAGES.some((st) => st.id === id);
/** Bühne zur id (unbekannt → Strandbar) */
export const smashStage = (id: string | undefined) => SMASH_STAGES.find((st) => st.id === id) ?? SMASH_STAGES[0];

/** Aktuelle Position einer (evtl. beweglichen) Plattform zum Zeitpunkt t (ms seit Kampfbeginn) */
export function platformPos(p: SmashPlatform, t: number): { x: number; y: number } {
  if (!p.move) return { x: p.x, y: p.y };
  const a = (t / p.move.period) * Math.PI * 2;
  return { x: p.x + Math.sin(a / 2) * p.move.ax, y: p.y + Math.sin(a) * p.move.ay };
}

/** Die Hauptplattform (für Bots, Spawn, Items) */
export const mainPlatform = (st: SmashStage) => st.platforms.find((p) => p.solid)!;

// ------------------------------------------------------------------ Angriffe

export type AttackId = 'jab' | 'side' | 'up' | 'down' | 'nair' | 'dair';

export interface HitData {
  dmg: number;
  /** Grad, 0 = waagerecht nach vorn, 90 = nach oben, negativ = nach unten */
  angle: number;
  base: number;
  scale: number;
  /** Fester Rückstoß ohne %-Skalierung */
  fixed?: boolean;
  /** Betäubt statt wegzuschleudern (ms) */
  stun?: number;
  /** Zupacken (Schattengriff): geht durchs Schild und durch Rüstung */
  grab?: boolean;
}

export interface AttackDef extends HitData {
  startup: number;
  active: number;
  end: number;
  /** Hitbox relativ zu den Füßen, für Blick nach rechts */
  box: { x: number; y: number; w: number; h: number };
}

export const ATTACKS: Record<AttackId, AttackDef> = {
  jab: { startup: 50, active: 100, end: 110, dmg: 4, angle: 32, base: 95, scale: 1.3, box: { x: 6, y: -26, w: 20, h: 13 } },
  side: { startup: 110, active: 100, end: 230, dmg: 9, angle: 38, base: 160, scale: 3.1, box: { x: 6, y: -27, w: 26, h: 15 } },
  up: { startup: 80, active: 130, end: 200, dmg: 8, angle: 86, base: 150, scale: 2.9, box: { x: -14, y: -52, w: 28, h: 20 } },
  down: { startup: 80, active: 100, end: 210, dmg: 7, angle: 22, base: 125, scale: 2.1, box: { x: -24, y: -10, w: 48, h: 11 } },
  nair: { startup: 50, active: 160, end: 120, dmg: 7, angle: 45, base: 120, scale: 1.9, box: { x: -15, y: -34, w: 30, h: 30 } },
  dair: { startup: 100, active: 130, end: 200, dmg: 10, angle: -78, base: 115, scale: 1.8, box: { x: -11, y: -8, w: 22, h: 15 } },
};

// ------------------------------------------------------------------ Stick hoch = springen, Schläge aufladen

/**
 * Tap-Sprung: Stick schnell nach oben (unter `Y`, vorher darüber) springt wie der SPRUNG-Knopf.
 * Erst nach `DELAY_MS` – kommt bis dahin (oder `BEFORE_MS` davor) SCHLAG/SPEZIAL/SPRUNG, war es Hoch + Knopf und es gibt keinen Sprung.
 * Neu scharf erst, wenn der Stick wieder über `REARM` ist (Halten oben oder Zittern an der Schwelle springt nicht mehrfach).
 */
export const TAP_JUMP = { Y: -0.7, REARM: -0.4, DELAY_MS: 50, BEFORE_MS: 70 };

/**
 * Aufladen: SCHLAG am Boden mit Richtung seitlich/hoch/runter gedrückt halten. Am Ende des Anlaufs friert der Schlag ein,
 * bis man loslässt (spätestens nach `MAX_MS` löst er von selbst aus). Kurz getippt (bis `GRACE_MS` Ladung) = normaler Schlag;
 * volle Ladung: Schaden × `DMG`, Rückstoß (Grundwert und Skalierung) × `KB`.
 */
export const CHARGE = { MAX_MS: 1000, GRACE_MS: 80, DMG: 1.5, KB: 1.4 };

export const CHARGE_KINDS: ReadonlySet<AttackId> = new Set<AttackId>(['side', 'up', 'down']);

/** Ladung 0…1 aus der Haltezeit (ms seit Beginn des Aufladens) */
export const chargeLevel = (ms: number) => Math.max(0, Math.min(1, (ms - CHARGE.GRACE_MS) / (CHARGE.MAX_MS - CHARGE.GRACE_MS)));

/** Treffer eines aufgeladenen Schlags (Ladung 0…1) */
export function chargedHit(h: HitData, level: number): HitData {
  if (level <= 0) return h;
  const kb = 1 + (CHARGE.KB - 1) * level;
  return { ...h, dmg: Math.round(h.dmg * (1 + (CHARGE.DMG - 1) * level)), base: h.base * kb, scale: h.scale * kb };
}

// ------------------------------------------------------------------ Spezialmoves des eigenen Avatars („Du“)

/**
 * Wer sich selbst spielt, bekommt pro Spiel eines von fünf Gadgets zugelost (gleichmäßig verteilt):
 * Wurfgeschoss, Rückkehr nach oben, Blenden (betäubt), Druckwelle, Schub. Die anderen Figuren haben
 * stattdessen vier feste Spezialmoves (SPEZIAL + Richtung, `shared/smashChars.ts`).
 */
export type SpecialId = 'bumerang' | 'rucksack' | 'blitz' | 'amboss' | 'blaeser';

export const SPECIALS: Record<SpecialId, { name: string; text: string; cooldown: number }> = {
  bumerang: { name: 'Bumerang', text: 'Fliegt geradeaus und kommt zu dir zurück – trifft hin und zurück.', cooldown: 1100 },
  rucksack: { name: 'Raketenrucksack', text: 'Schießt dich nach oben, danach gleitest du langsam runter – perfekt zum Zurückkommen!', cooldown: 1600 },
  blitz: { name: 'Blitzlicht', text: 'Greller Kamerablitz nach vorn – wer getroffen wird, ist kurz geblendet.', cooldown: 2200 },
  amboss: { name: 'Amboss-Sturz', text: 'Hüpfer hoch, dann kracht ein Amboss runter – Druckwelle bei der Landung!', cooldown: 2800 },
  blaeser: { name: 'Laubbläser', text: 'Langer Luftstrahl – schubst Gegner weg, ideal am Rand.', cooldown: 1700 },
};

export const SPECIAL_IDS = Object.keys(SPECIALS) as SpecialId[];

export const SPECIAL_HITS = {
  bumerang: { dmg: 6, angle: 40, base: 90, scale: 1.2 } as HitData,
  rucksack: { dmg: 6, angle: 82, base: 120, scale: 1.4 } as HitData,
  blitz: { dmg: 3, angle: 20, base: 60, scale: 0, fixed: true, stun: 1000 } as HitData,
  ambossSlam: { dmg: 7, angle: -70, base: 100, scale: 1.2 } as HitData,
  ambossWave: { dmg: 11, angle: 50, base: 160, scale: 2.3 } as HitData,
  blaeser: { dmg: 2, angle: 12, base: 250, scale: 0.4 } as HitData,
};

/** Bumerang: fliegt los, dreht nach `TURN_MS` um und fliegt zum Werfer zurück (fängt ihn dort auf) */
export const BUMERANG = { SPEED: 320, TURN_MS: 380, BACK_SPEED: 340, STEER: 1500, LIFE_MS: 1800, CATCH: 14 };

// ------------------------------------------------------------------ Items („Knarren“)

/**
 * Blaster und Raketenwerfer: aufheben mit SCHLAG, solange Munition drin ist, schießt SCHLAG geradeaus;
 * leer fliegt die Waffe beim nächsten SCHLAG weg. Granate: werfen, explodiert bei Treffer oder nach der Zündzeit.
 * Medikit: beim Berühren −30 %.
 */
export type ItemKind = 'blaster' | 'werfer' | 'granate' | 'medikit';

export const ITEM_INFO: Record<ItemKind, { name: string; weight: number; /** Schuss pro Waffe */ ammo?: number }> = {
  blaster: { name: 'Blaster', weight: 3, ammo: 8 },
  werfer: { name: 'Raketenwerfer', weight: 2, ammo: 2 },
  granate: { name: 'Granate', weight: 3 },
  medikit: { name: 'Medikit', weight: 2 },
};

/** Waffe mit Munition (schießt statt geworfen zu werden, solange etwas drin ist) */
export const isGun = (k: ItemKind | null | undefined): k is 'blaster' | 'werfer' => k === 'blaster' || k === 'werfer';

export const ITEM_HITS = {
  /** Laserschuss: wenig Schaden, kleiner Rückstoß */
  laser: { dmg: 3, angle: 18, base: 70, scale: 0.6 } as HitData,
  rakete: { dmg: 14, angle: 50, base: 175, scale: 2.4 } as HitData,
  granate: { dmg: 13, angle: 55, base: 170, scale: 2.3 } as HitData,
  /** Leere Waffe geworfen */
  wurf: { dmg: 8, angle: 40, base: 130, scale: 1.8 } as HitData,
};

export const WEAPON = {
  LASER_SPEED: 560,
  LASER_MS: 520,
  /** Pause zwischen zwei Laserschüssen */
  BLASTER_MS: 170,
  /** Rakete startet langsam und beschleunigt */
  ROCKET_SPEED: 150,
  ROCKET_MAX: 340,
  ROCKET_ACCEL: 420,
  ROCKET_MS: 1800,
  WERFER_MS: 450,
  /** Rückstoß für den Schützen */
  WERFER_RECOIL: 170,
  GRENADE_FUSE_MS: 1500,
  /** Explosionsradius (Mitte der Figur muss drin liegen) */
  RADIUS: { rakete: 38, granate: 38 },
};

// ------------------------------------------------------------------ Figuren

/**
 * Wer man in der Arena ist: man selbst (eigener Avatar, zufällig zugelostes Gadget-Spezial) oder eine der Figuren –
 * Finsterfürst (schwer, packt zu), Flitz (federleicht, flink, Teleport), Mira (Fernkampf mit aufladbarer Sternkugel),
 * Bolzen (tonnenschwerer Schrottroboter mit Rammbock) und Kniff (Trickser mit Konter und Springfalle).
 * Jede Figur hat eigene Körperwerte (`SMASH_BODY`), eigene Schläge und vier Spezialmoves (SPEZIAL + Stick-Richtung) –
 * Namen, Texte und Werte im Figuren-Register `shared/smashChars.ts`.
 * Gewählt wird am Handy in der Aufwärmrunde (und im Countdown); die Wahl gilt für den ganzen Abend.
 */
export type SmashCharId = 'self' | 'fuerst' | 'flitz' | 'mira' | 'bolzen' | 'kniff';

export interface SmashBody {
  run: number;
  air: number;
  jumpV: number;
  airJumpV: number;
  airJumps: number;
  maxFall: number;
  fastFall: number;
  /** Hurtbox (Ursprung = Füße, Mitte) */
  w: number;
  h: number;
  /** Faktor auf den eingesteckten Rückstoß (kleiner = schwerer, fliegt später weg) */
  weight: number;
}

export const SMASH_BODY: Record<SmashCharId, SmashBody> = {
  self: { run: SMASH.RUN, air: SMASH.AIR_SPEED, jumpV: SMASH.JUMP_V, airJumpV: SMASH.AIR_JUMP_V, airJumps: SMASH.AIR_JUMPS, maxFall: SMASH.MAX_FALL, fastFall: SMASH.FAST_FALL, w: SMASH.W, h: SMASH.H, weight: 1 },
  fuerst: { run: 104, air: 98, jumpV: 395, airJumpV: 350, airJumps: 1, maxFall: 440, fastFall: 610, w: 20, h: 42, weight: 0.8 },
  /** Federleicht und flink: drei Luftsprünge, schwebt langsam, fliegt aber früh weg */
  flitz: { run: 168, air: 148, jumpV: 395, airJumpV: 335, airJumps: 3, maxFall: 335, fastFall: 520, w: 14, h: 30, weight: 1.25 },
  /** Etwas leichter als normal, eher gemächlich am Boden */
  mira: { run: 122, air: 116, jumpV: 400, airJumpV: 350, airJumps: 2, maxFall: 350, fastFall: 520, w: 15, h: 35, weight: 1.04 },
  /** Tonnenschwer: am langsamsten, nur ein Luftsprung, fällt schnell – fliegt aber am spätesten weg */
  bolzen: { run: 90, air: 88, jumpV: 385, airJumpV: 330, airJumps: 1, maxFall: 450, fastFall: 640, w: 22, h: 40, weight: 0.72 },
  /** Fast normal, springt etwas höher */
  kniff: { run: 140, air: 126, jumpV: 420, airJumpV: 370, airJumps: 2, maxFall: 380, fastFall: 540, w: 15, h: 34, weight: 1.03 },
};

export const FUERST = {
  name: 'Finsterfürst',
  short: 'Fürst',
};

/** Normale Schläge des Finsterfürsten: mehr Schaden und Wucht, dafür langsamer (Hitboxen passend zur größeren Figur) */
export const FUERST_ATTACKS: Record<AttackId, AttackDef> = {
  jab: { startup: 70, active: 100, end: 150, dmg: 6, angle: 34, base: 105, scale: 1.6, box: { x: 7, y: -31, w: 22, h: 14 } },
  side: { startup: 180, active: 110, end: 300, dmg: 14, angle: 36, base: 180, scale: 3.6, box: { x: 6, y: -32, w: 30, h: 17 } },
  up: { startup: 110, active: 140, end: 240, dmg: 12, angle: 84, base: 165, scale: 3.2, box: { x: -16, y: -60, w: 32, h: 22 } },
  down: { startup: 120, active: 110, end: 260, dmg: 11, angle: 24, base: 140, scale: 2.5, box: { x: -28, y: -10, w: 56, h: 12 } },
  nair: { startup: 80, active: 160, end: 160, dmg: 10, angle: 42, base: 130, scale: 2.2, box: { x: -17, y: -40, w: 34, h: 34 } },
  dair: { startup: 140, active: 120, end: 260, dmg: 14, angle: -80, base: 120, scale: 2.1, box: { x: -12, y: -8, w: 24, h: 16 } },
};

/** Spezialmoves des Finsterfürsten – SPEZIAL ohne Richtung, zur Seite, nach oben, nach unten */
export type FuerstMove = 'faust' | 'griff' | 'sprung' | 'tritt';

export const FUERST_MOVES: Record<FuerstMove, { name: string; short: string; dir: string; text: string; cooldown: number }> = {
  faust: { name: 'Finsterfaust', short: 'Faust', dir: '●', text: 'Holt aus und haut gewaltig zu, steckt dabei Treffer weg. Gleich Stick zurück = umdrehen.', cooldown: 2400 },
  griff: { name: 'Schattengriff', short: 'Griff', dir: '◀▶', text: 'Stürmt vor und packt, auch durchs Schild: am Boden hinschmettern, in der Luft mitreißen.', cooldown: 1800 },
  sprung: { name: 'Schattensprung', short: 'Sprung', dir: '▲', text: 'Schießt hoch, packt, wen er erwischt, und sprengt ihn weg. Einmal pro Sprung.', cooldown: 0 },
  tritt: { name: 'Sturztritt', short: 'Tritt', dir: '▼', text: 'Flammentritt nach vorn, in der Luft schräg runter – trifft er, prallt er ab.', cooldown: 1500 },
};

export const FUERST_MOVE_IDS = Object.keys(FUERST_MOVES) as FuerstMove[];

export const FUERST_HITS = {
  faust: { dmg: 24, angle: 38, base: 200, scale: 3.9 } as HitData,
  /** Umgedrehte Faust (gleich nach dem Drücken Stick nach hinten): noch etwas stärker */
  faustRev: { dmg: 28, angle: 38, base: 215, scale: 4.3 } as HitData,
  /** Griff-Hitbox packt nur – Schaden kommt beim Hinschmettern */
  griff: { dmg: 0, angle: 0, base: 0, scale: 0, grab: true } as HitData,
  /** Am Boden hingeschmettert: kaum Rückstoß, liegt kurz benommen (Zeit für einen Nachschlag) */
  griffSlam: { dmg: 12, angle: 90, base: 0, scale: 0, fixed: true, stun: 700, grab: true } as HitData,
  /** In der Luft gepackt, mit nach unten gerissen und aufgeschlagen */
  griffSlamAir: { dmg: 14, angle: 80, base: 150, scale: 1.6, grab: true } as HitData,
  /** Schattensprung packt nur – dann zwei Schattenstöße (je SPRUNG_TICK %) und die Explosion */
  sprung: { dmg: 0, angle: 0, base: 0, scale: 0, grab: true } as HitData,
  sprungBoom: { dmg: 7, angle: 78, base: 155, scale: 1.8, grab: true } as HitData,
  tritt: { dmg: 12, angle: 32, base: 140, scale: 2.3 } as HitData,
  trittLuft: { dmg: 12, angle: 42, base: 140, scale: 2.2 } as HitData,
};

/** Festhalten: Schattengriff am Boden bis zum Hinschmettern, Schattensprung bis zur Explosion (ms) */
export const FUERST_HOLD = { GRIFF_MS: 260, SPRUNG_MS: 300, SPRUNG_TICKS: [100, 200], SPRUNG_TICK: 2, FAUST_TURN_MS: 220 };

/** Ab diesem Rückstoß bricht die Rüstung der Finsterfaust doch (sonst steckt er alles weg) */
export const FUERST_ARMOR_MAX_KB = 380;

/** SPEZIAL + Stick → welcher Move (gleiche Schwellen wie bei den normalen Schlägen) */
export function fuerstMoveFor(x: number, y: number): FuerstMove {
  if (y < -0.5 && -y >= Math.abs(x)) return 'sprung';
  if (y > 0.5 && y >= Math.abs(x)) return 'tritt';
  if (Math.abs(x) > 0.35) return 'griff';
  return 'faust';
}

/** Rückstoß-Stärke nach dem Treffer (Prozent nach Schaden) */
export function knockback(h: HitData, pctAfter: number) {
  return h.fixed ? h.base : h.base + h.scale * pctAfter;
}

/** Farbe der Prozentanzeige: weiß → gelb → rot → dunkelrot */
export function pctColor(pct: number): string {
  if (pct < 35) return '#fff4d6';
  if (pct < 70) return '#ffd25e';
  if (pct < 110) return '#f0973a';
  if (pct < 150) return '#e04a3f';
  return '#b52a2a';
}
