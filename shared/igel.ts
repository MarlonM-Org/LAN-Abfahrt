/**
 * Waschbär-Bande (MiniKind `igel`, früher Igel-Krieg): Waschbären-Banden auf einer Campinginsel im See, abends.
 * Gemeinsame Konstanten, Insel-Generator und Physik-Helfer.
 * Server (autoritativ), TV (eigene Terrain-Kopie) und Bots (Zielsimulation)
 * benutzen denselben Code – das Terrain wird nur als Seed + Breite + Kraterliste übertragen.
 * Die Inselbreite wächst mit der Spielerzahl (`igelWidth()`); die Maske kennt ihre Breite (`Mask.w`).
 */
import type { IgelOp, IgelSquad, IgelThemeId, IgelWeapon } from './types';

export const IGEL = {
  /** Grundbreite der Insel (bis 5 Spieler) und Bildbreite am TV – breitere Inseln: `igelWidth()` */
  W: 480,
  H: 270,
  /** Größte Inselbreite (ab 11 Spielern) */
  W_MAX: 960,
  /** Inselbreite pro Spieler ab 6 Spielern */
  W_PER_PLAYER: 90,
  /** Anfangs-Wasserspiegel (y) */
  WATER_Y: 248,
  /** Zugzeit bis 4 Spieler – darüber siehe `igelTurnMs()` */
  TURN_MS: 45000, // großzügiger (vorher 30 s), VIP kann im Menü überspringen
  /** Zugzeit, wenn der Spieler gerade offline ist (kurze Trennung, App gewechselt) */
  OFFLINE_TURN_MS: 5000,
  RETREAT_MS: 3000,
  COUNTDOWN_MS: 6000, // etwas länger: die Themenkarte will gelesen werden
  SETTLE_MIN_MS: 700,
  /** Danach: Sudden Death (Wasser steigt nach jeder vollen Runde) – ab 7 Spielern `SUDDEN_MS_BIG` */
  SUDDEN_MS: 6 * 60_000,
  SUDDEN_MS_BIG: 3 * 60_000,
  /** Absolute Obergrenze, falls sich niemand trifft */
  HARD_CAP_MS: 10 * 60_000,
  WATER_RISE: 20,
  GRAVITY: 260,
  /** Windbeschleunigung bei wind = ±1 (px/s²) */
  WIND_ACC: 75,
  SPEED_MIN: 70,
  SPEED_MAX: 330,
  WALK: 30,
  JUMP_VX: 60,
  JUMP_VY: -125,
  HP: 100,
  /** Ab 8 Spielern weniger Lebenspunkte, damit überhaupt jemand ausscheidet */
  HP_BIG: 60,
  /** Wind ändert sich pro Zug höchstens um ±WIND_DRIFT/2 (driftet statt neu gewürfelt) */
  WIND_DRIFT: 0.4,
  /** Settle-Phase: HP-Anzeige zählt mit mind. so vielen Punkten pro Sekunde herunter */
  HP_TICK_PER_S: 40,
  /** … und braucht dafür höchstens so lange */
  HP_TICK_MAX_MS: 1600,
  /** Zuschauer-Sprüche: Abklingzeit pro Spieler und Anzeigedauer am TV */
  TAUNT_COOLDOWN_MS: 8000,
  TAUNT_SHOW_MS: 2600,
  /** Ab dieser Aufprallgeschwindigkeit gibt es Fallschaden */
  FALL_SAFE: 200,
  FALL_DMG: 0.12,
  TELE_RANGE: 230,
  /** Physik-Teilschritt (s) */
  DT: 0.005,
};

/** Icons der Waffen sind eigene Pixel-Art: `weaponIcon()` in `client/art/igelIcons.ts` (TV-Textur, Handy-Bild-URL) */
export interface IgelWeaponInfo {
  name: string;
  short: string;
  /** Startmunition, −1 = unbegrenzt */
  ammo: number;
  hint: string;
  /** Kurzinfo im Raster (Schaden · Besonderheit) */
  info: string;
  /** Wie wird gezielt? drag = Winkel + Kraft, dir = nur Richtung, map = Ziel auf der Minikarte, none = gleich los */
  aim: 'drag' | 'dir' | 'map' | 'none';
  /** Werkzeug: wirkt sofort und beendet den Zug nicht (danach darf noch geschossen werden) */
  tool?: boolean;
}

export const WEAPONS: Record<IgelWeapon, IgelWeaponInfo> = {
  bazooka: { name: 'Silvesterrakete', short: 'Rakete', ammo: -1, hint: 'Fliegt mit dem Wind – knallt beim Aufprall', info: '45 · Wind', aim: 'drag' },
  grenade: { name: 'Dosenbombe', short: 'Dose', ammo: 3, hint: 'Hüpft – knallt nach dem Zünder (1–5 s, kein Wind)', info: '40 · Zünder', aim: 'drag' },
  cluster: { name: 'Platz-Müllsack', short: 'Müllsack', ammo: 1, hint: 'Platzt beim Aufprall in 5 Müllbrocken (mit Wind)', info: '25 + 5×15', aim: 'drag' },
  holy: { name: 'Heilige Mülltonne', short: 'Goldtonne', ammo: 1, hint: 'Nur einmal pro Spiel – riesiger Krater nach 3 s', info: '75 · riesig', aim: 'drag' },
  shotgun: { name: 'Gartenschlauch', short: 'Schlauch', ammo: -1, hint: 'Zwei Wasserstrahlen geradeaus – kein Wind', info: '2 × 18', aim: 'dir' },
  airstrike: { name: 'Tauben-Angriff', short: 'Tauben', ammo: 1, hint: 'Ziel auf der Karte antippen – 3 Tauben werfen ab', info: '3 × 26', aim: 'map' },
  dynamite: { name: 'Riesenböller', short: 'Böller', ammo: 1, hint: 'Ablegen und weglaufen – knallt nach 5 s', info: '60 · 5 s', aim: 'none' },
  mine: { name: 'Mausefalle', short: 'Falle', ammo: 2, hint: 'Aufstellen – nach 2 s scharf, schnappt zu, wenn wer kommt', info: '35 · Falle', aim: 'none' },
  paddle: { name: 'Bratpfanne', short: 'Pfanne', ammo: 1, hint: 'Richtung wischen – KLONG, der Nachbar fliegt weit weg', info: '10 · weit', aim: 'dir' },
  punch: { name: 'Pfotenhieb', short: 'Pfote', ammo: -1, hint: 'Richtung wischen – haut Nachbarn weg', info: '22 · nah', aim: 'dir' },
  teleport: { name: 'Gully-Tunnel', short: 'Gully', ammo: 2, hint: 'Richtung + Weite wischen – rein in den Gully, dort wieder raus', info: 'Abkürzung', aim: 'drag' },
  bridge: { name: 'Brett-Brücke', short: 'Brett', ammo: 2, hint: 'Richtung wischen – legt ein Brett ins Gelände', info: 'Brücke', aim: 'dir' },
  rope: { name: 'Wäscheleine', short: 'Leine', ammo: 3, hint: 'Nach oben wischen – die Leine hakt sich fest. Schwingen, klettern, loslassen', info: 'Werkzeug · schwingen', aim: 'dir', tool: true },
  parasol: { name: 'Regenschirm', short: 'Schirm', ammo: 2, hint: 'Hüpft hoch und gleitet sanft – kein Fallschaden, Wind schiebt', info: 'Werkzeug · gleiten', aim: 'none', tool: true },
  shovel: { name: 'Schaufel', short: 'Schaufel', ammo: 3, hint: 'Richtung wischen – gräbt einen Tunnel (Deckung!)', info: 'Werkzeug · graben', aim: 'dir', tool: true },
};
/** Reihenfolge im Waffenraster (5 × 3): Wurfwaffen · Spezial/Nahkampf · Werkzeuge */
export const WEAPON_ORDER: IgelWeapon[] = ['bazooka', 'grenade', 'cluster', 'holy', 'shotgun', 'airstrike', 'dynamite', 'mine', 'paddle', 'punch', 'teleport', 'bridge', 'rope', 'parasol', 'shovel'];
/** Was in Picknickkörben stecken kann (die Heilige Mülltonne gibt's nur einmal pro Spiel) */
export const CRATE_LOOT: IgelWeapon[] = ['grenade', 'grenade', 'cluster', 'airstrike', 'dynamite', 'mine', 'paddle', 'teleport', 'bridge', 'rope', 'parasol', 'shovel'];
export const isTool = (w: IgelWeapon) => !!WEAPONS[w].tool;

/** Zugzeit nach Spielerzahl: 30 s bis 4, 20 s bis 8, 15 s darüber */
export const igelTurnMs = (n: number) => (n <= 4 ? IGEL.TURN_MS : n <= 8 ? 20000 : 15000);
export const igelMaxHp = (n: number) => (n >= 8 ? IGEL.HP_BIG : IGEL.HP);
export const igelSuddenMs = (n: number) => (n >= 7 ? IGEL.SUDDEN_MS_BIG : IGEL.SUDDEN_MS);

/**
 * Inselbreite nach Spielerzahl: bis 5 Spieler 480 wie bisher (bis 4 hat jeder 2 Waschbären – also höchstens 8),
 * darüber 90 px pro Spieler (auf 40 gerundet, höchstens 960): 6 → 560, 7 → 640, 8 → 720, 9 → 840, 10 → 920, ab 11 → 960.
 * So bleibt bei „Alle gleichzeitig“ Platz zwischen den Waschbären, obwohl alle zugleich schießen.
 */
export const igelWidth = (n: number) => (n <= 5 ? IGEL.W : Math.min(IGEL.W_MAX, Math.max(IGEL.W, Math.ceil((n * IGEL.W_PER_PLAYER) / 40) * 40)));

/**
 * Kurzform aufs Spielbrett (`MiniCtx.kurz`): kleinere Insel (¾, mindestens Bildbreite), ein Waschbär pro Spieler,
 * 60 LP, Hochwasser schon ab 1:30 und spätestens nach 4 min Schluss (dann gewinnen die meisten LP).
 */
export const IGEL_KURZ = { W_SCALE: 0.75, HP: 60, SUDDEN_MS: 90_000, HARD_CAP_MS: 4 * 60_000 };
export const igelKurzWidth = (n: number) => Math.max(IGEL.W, Math.round((igelWidth(n) * IGEL_KURZ.W_SCALE) / 40) * 40);

/** Zuschauer-Sprüche (Action `taunt` mit `{ i }` = Index in diese Liste) */
export const IGEL_TAUNTS = ['Rache!', 'Feigling!', 'Ups.', 'Für die Bande!', 'Daneben!', 'Volltreffer!'];

/** Waschbär-Sprüche: was die Waschbären von selbst sagen (Sprechblase) */
export const IGEL_QUIPS = {
  /** Zugbeginn (ab und zu) */
  start: ['Jetzt aber!', 'Ich hab einen Plan.', 'Mal sehen ...', 'Riecht nach Pizza ...', 'Aus dem Weg!', 'Ganz ruhig ...'],
  /** Beim Abschuss */
  fire: ['Fang!', 'Mahlzeit!', 'Achtung!', 'Für die Bande!', 'Hoppla ...', 'Lieferung!'],
  /** Getroffen, aber noch da */
  hurt: ['Autsch!', 'Mein Fell!', 'Das gibt Rache!', 'Aua aua!', 'Hey!', 'Mein Ringelschwanz!'],
  /** In den See gefallen */
  drown: ['Blubb ...', 'Ich wollte nur was waschen!', 'Kaltes Wasser!'],
  /** Wäscheleine / Regenschirm / Schaufel */
  rope: ['Tarzan-Waschbär!', 'Huiii!', 'Hoch hinaus!'],
  parasol: ['Abflug!', 'Schön luftig hier.', 'Sanft wie ein Blatt.'],
  shovel: ['Ich grab mich ein.', 'Buddeln!', 'Geheimer Vorratskeller!'],
};

/** Themenkarten: eine pro Partie, verändert die Insel-Regeln (Icons: `themeIcon()` in `client/art/igelIcons.ts`) */
export interface IgelTheme {
  name: string;
  /** Kurzregel für Karte, Handy und Sprecher */
  text: string;
}
export const IGEL_THEMES: Record<IgelThemeId, IgelTheme> = {
  sturm: { name: 'Sturmnacht', text: 'Doppelter Wind – Raketen und Müllsäcke fliegen schief!' },
  mond: { name: 'Vollmond', text: 'Wenig Schwerkraft – alles fliegt weiter und höher.' },
  kisten: { name: 'Picknick-Regen', text: 'Jede Runde schweben Picknickkörbe vom Himmel.' },
  spreng: { name: 'Silvesternacht', text: 'Doppelt so viele Gaskartuschen und Mausefallen, jeder hat 2 Böller.' },
  vampir: { name: 'Vampir-Waschbär', text: 'Ein Drittel deines Schadens heilt deinen Waschbären.' },
  flut: { name: 'Hochwasser', text: 'Der See steht höher und steigt doppelt so früh.' },
};
export const IGEL_THEME_IDS = Object.keys(IGEL_THEMES) as IgelThemeId[];
/** Schwerkraft- und Wind-Faktor der Themenkarte */
export const themeGrav = (t: IgelThemeId) => (t === 'mond' ? 0.6 : 1);
export const themeWind = (t: IgelThemeId) => (t === 'sturm' ? 1.8 : 1);

export const BAZOOKA = { R: 21, DMG: 45, ARM_MS: 140 };
export const GRENADE = { R: 19, DMG: 40, FUSE_MS: 3000, SPEED: 0.8, FUSE_MIN: 1, FUSE_MAX: 5 };
export const PUNCH = { REACH: 15, DMG: 22, VX: 170, VY: -170 };
/** Gartenschlauch: Sofortschuss (Wasserstrahl) bis RANGE, SHOTS Schüsse pro Zug */
export const SHOTGUN = { R: 8, DMG: 18, RANGE: 260, SHOTS: 2 };
/** Tauben-Angriff: N Ladungen im Abstand SPREAD, fallen von oben */
export const AIRSTRIKE = { R: 15, DMG: 26, N: 3, SPREAD: 15, VX: 40 };
export const DYNAMITE = { R: 30, DMG: 60, FUSE_MS: 5000 };
/** Mausefalle: scharf nach ARM_MS, schnappt bei Nähe TRIGGER zu und knallt FUSE_MS später */
export const MINE = { R: 18, DMG: 35, ARM_MS: 2000, TRIGGER: 11, FUSE_MS: 800, START_MIN: 3, START_MAX: 6 };
export const CLUSTER = { R: 15, DMG: 25, N: 5, FRAG_R: 10, FRAG_DMG: 15, SPEED: 0.9 };
/** Bratpfanne: wenig Schaden, dafür fliegt der Getroffene weit in Schlagrichtung */
export const PADDLE = { REACH: 16, DMG: 10, SPEED: 330 };
export const HOLY = { R: 52, DMG: 75, FUSE_MS: 3000, SPEED: 0.75 };
/** Brett-Brücke: Planke aus „add“-Scheiben (Länge, Dicke, Schrittweite, max. Neigung) */
export const BRIDGE = { LEN: 34, THICK: 2.5, STEP: 2, MAX_TILT: 0.6 };
/** Gaskartuschen vom Campingkocher: explodieren bei Treffer, Kettenreaktion */
export const BARREL = { R: 22, DMG: 32, MIN: 3, MAX: 5, CHAIN_MS: 180 };
/** Picknickkörbe an Luftballons */
export const CRATE = { CHANCE: 0.3, HP: 25, FALL: 34, MAX: 3, REACH: 9 };
/** Wäscheleine: Reichweite, Leinenlänge (min/max), Klettern px/s, Schwung px/s², Höchsttempo */
export const ROPE = { RANGE: 120, MIN: 12, MAX: 130, CLIMB: 55, PUSH: 160, VMAX: 260 };
/** Regenschirm: Absprung, Sinkrate, Steuern, Windeinfluss (px/s) */
export const PARASOL = { HOP_VY: -150, FALL: 26, STEER: 45, WIND: 30 };
/** Schaufel: Tunnel aus „carve“-Scheiben (Radius, Länge, Schrittweite) */
export const SHOVEL = { R: 6, LEN: 26, STEP: 4 };

/**
 * Schwebender Stick links am Handy (Werte wie von `stickZone()`: −1 … 1, y < 0 = oben, Totzone schon abgezogen):
 * waagerecht = laufen (analog – wenig Ausschlag = langsam, zum genauen Hinstellen), deutlich nach oben = Sprung
 * (einmal pro Hochdrücken), an der Wäscheleine senkrecht = klettern und waagerecht = schwingen, am Schirm waagerecht = steuern.
 */
export const IGEL_STICK = {
  /** Ab dieser waagerechten Auslenkung wird gelaufen */
  WALK: 0.12,
  /** Lauftempo bei kleinstem Ausschlag (Anteil von IGEL.WALK) … */
  SLOW: 0.35,
  /** … volles Tempo ab diesem Ausschlag (gilt auch fürs Klettern) */
  FULL: 0.8,
  /** Stick so weit nach oben = Sprung; scharf erst wieder, wenn er unter REARM zurück ist */
  JUMP: 0.65,
  REARM: 0.35,
  /** An der Wäscheleine: ab dieser senkrechten Auslenkung klettern */
  CLIMB: 0.3,
};

const stickRamp = (a: number, from: number, slow: number) => slow + (1 - slow) * Math.min(1, (a - from) / (IGEL_STICK.FULL - from));

/** Laufen aus der waagerechten Auslenkung: Vorzeichen = Richtung, Betrag = Tempo-Anteil (0 = stehen bleiben) */
export function stickWalk(x: number): number {
  const a = Math.abs(x);
  if (!Number.isFinite(x) || a < IGEL_STICK.WALK) return 0;
  return Math.sign(x) * stickRamp(a, IGEL_STICK.WALK, IGEL_STICK.SLOW);
}

/** Klettern an der Wäscheleine aus der senkrechten Auslenkung: > 0 = hoch (Stick oben), < 0 = runter */
export function stickClimb(y: number): number {
  const a = Math.abs(y);
  if (!Number.isFinite(y) || a < IGEL_STICK.CLIMB) return 0;
  return -Math.sign(y) * stickRamp(a, IGEL_STICK.CLIMB, 0.4);
}

/** Stick „deutlich nach oben“ (= Sprung) bzw. wieder weit genug zurück (Sprung wieder scharf) */
export const stickUp = (y: number) => y <= -IGEL_STICK.JUMP;
export const stickRearmed = (y: number) => y > -IGEL_STICK.REARM;
/** „Schuss des Abends“: Mindestwert (Schaden + 30 je K.O.), Zeitlupe, längstes Stück Echtzeit */
export const REPLAY = { MIN_SCORE: 30, KO_BONUS: 30, RATE: 0.5, MAX_MS: 3600, PRE_MS: 450, POST_MS: 900, LEAD_MS: 1800, TAIL_MS: 900 };
/** Modus „Alle gleichzeitig“ */
export const SIMUL = { MIN_PLAYERS: 7, AIM_MS: 15000, FLIGHT_MAX_MS: 12000 };

/** Spieler-Teams ab 5 Spielern */
export const IGEL_SQUADS = [
  { name: 'Mond', color: '#f2c33a' },
  { name: 'See', color: '#3f8fe0' },
  { name: 'Zelt', color: '#e0a868' },
  { name: 'Tanne', color: '#46b04a' },
];
/** 2–4 Teams: 5–6 Spieler → 2, 7–9 → 3, 10–12 → 4; darunter jeder für sich */
export const igelSquadCount = (n: number) => (n < 5 ? 0 : n <= 6 ? 2 : n <= 9 ? 3 : 4);
/** Ab 7 Spielern: alle zielen gleichzeitig */
export const igelSimul = (n: number) => n >= SIMUL.MIN_PLAYERS;
/** Teamnummer eines Spielers (oder −1) */
export const squadOf = (st: { squads: IgelSquad[] | null }, id: string) => (st.squads ? st.squads.findIndex((s) => s.members.includes(id)) : -1);
/** Gehören zwei Spieler zur selben Seite (gleiches Team oder dieselbe Person)? */
export const sameSide = (st: { squads: IgelSquad[] | null }, a: string, b: string) => a === b || (squadOf(st, a) >= 0 && squadOf(st, a) === squadOf(st, b));

// ------------------------------------------------------------------ Terrain

/** Terrain-Bitmaske (1 = fest), zeilenweise `w` breit und `IGEL.H` hoch */
export type Mask = Uint8Array & { w: number };

/** Leere Maske der Breite w */
export const newMask = (w: number): Mask => Object.assign(new Uint8Array(w * IGEL.H), { w });

/** Deterministischer Zufall (mulberry32) */
export function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function isSolid(m: Mask, x: number, y: number): boolean {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || xi >= m.w || yi < 0) return false;
  if (yi >= IGEL.H) return true;
  return m[yi * m.w + xi] === 1;
}

/** Sprengt einen Kreis aus dem Terrain */
export function carve(m: Mask, cx: number, cy: number, r: number) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(m.w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(IGEL.H - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) m[y * m.w + x] = 0;
    }
  }
}

/**
 * Campinginsel aus Höhenprofil + Höhlen. Manchmal zwei Inseln mit einer Bucht dazwischen,
 * auf breiten Inseln (`w` > 480) bis zu drei – Höhlen und Felsbrocken wachsen mit der Breite.
 * Bei 480 entsteht aus demselben Seed genau die bisherige Insel. Unterhalb des Wassers bleibt alles fest.
 */
export function genTerrain(seed: number, w: number = IGEL.W): Mask {
  const { H, WATER_Y } = IGEL;
  const W = Math.round(w);
  const wide = W > IGEL.W;
  const r = seeded(seed);
  const m = newMask(W);
  const left = 18 + r() * 30;
  const right = W - 18 - r() * 30;
  const twoIslands = r() < 0.45;
  const gapX = left + (right - left) * (0.4 + r() * 0.2);
  const gapW = 22 + r() * 18;
  const waves = Array.from({ length: 4 }, (_, i) => ({ a: (28 - i * 6) * (0.6 + r() * 0.6), f: (i + 1) * (0.012 + r() * 0.01), p: r() * Math.PI * 2 }));
  const base = 150 + r() * 25;
  let gaps = twoIslands ? [{ x: gapX, w: gapW }] : [];
  if (wide) {
    // Breite Insel: 0–2 Buchten, gleichmäßig verteilt (so entstehen bis zu drei Inseln)
    const k = r() < 0.25 ? 0 : W >= 800 && r() < 0.55 ? 2 : 1;
    gaps = Array.from({ length: k }, (_, i) => ({ x: left + (right - left) * ((i + 1) / (k + 1) + (r() - 0.5) * 0.12), w: 22 + r() * 18 }));
  }
  const heights: number[] = [];
  for (let x = 0; x < W; x++) {
    let h = base;
    for (const wv of waves) h += Math.sin(x * wv.f + wv.p) * wv.a;
    // Ränder fallen ins Meer ab
    const edge = Math.min(x - left, right - x);
    if (edge < 50) h += ((50 - edge) / 50) ** 1.6 * 140;
    for (const g of gaps) {
      const d = Math.abs(x - g.x);
      if (d < g.w) h += ((g.w - d) / g.w) ** 0.8 * 130;
    }
    heights.push(Math.max(70, Math.min(H + 5, h)));
  }
  for (let x = 0; x < W; x++) for (let y = Math.floor(heights[x]); y < H; y++) if (y >= 0) m[y * W + x] = 1;
  // Höhlen und Tunnel (mehr auf breiten Inseln)
  const caves = Math.round((2 + Math.floor(r() * 4)) * (W / IGEL.W));
  for (let i = 0; i < caves; i++) {
    const cx = left + 40 + r() * (right - left - 80);
    const top = heights[Math.max(0, Math.min(W - 1, Math.floor(cx)))];
    if (top > WATER_Y - 40) continue;
    const cy = top + 22 + r() * Math.max(4, WATER_Y - top - 40);
    const len = 2 + Math.floor(r() * 4);
    let x = cx;
    let y = cy;
    for (let k = 0; k < len; k++) {
      carve(m, x, y, 7 + r() * 6);
      x += (r() - 0.5) * 26;
      y += (r() - 0.5) * 10;
    }
  }
  // Ein paar schwebende Felsbrocken / Überhänge (je 480 px Breite ein Versuch)
  for (let k = Math.max(1, Math.round(W / IGEL.W)); k > 0; k--) {
    if (r() >= 0.6) continue;
    const cx = left + 60 + r() * (right - left - 120);
    const cy = 60 + r() * 40;
    const rx = 14 + r() * 14;
    for (let y = Math.floor(cy - 6); y <= cy + 6; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / 6;
        if (dx * dx + dy * dy <= 1 && x >= 0 && x < W) m[y * W + x] = 1;
      }
    }
  }
  return m;
}

/** Schüttet einen Kreis auf (Brett-Brücke) */
export function fill(m: Mask, cx: number, cy: number, r: number) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(m.w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(IGEL.H - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) m[y * m.w + x] = 1;
    }
  }
}

export function applyOp(m: Mask, op: IgelOp) {
  if (op[3] === 'add') fill(m, op[0], op[1], op[2]);
  else carve(m, op[0], op[1], op[2]);
}

/** Terrain = Seed + Breite + alle Operationen (Krater und Bretter, Reihenfolge wichtig!) */
export function buildTerrain(seed: number, ops: IgelOp[], w: number = IGEL.W): Mask {
  const m = genTerrain(seed, w);
  for (const op of ops) applyOp(m, op);
  return m;
}

/** Brett-Brücke vor dem Waschbären (Fußpunkt x/y): „add“-Scheiben entlang der Zielrichtung, Neigung höchstens ±MAX_TILT */
export function plankOps(x: number, y: number, angle: number, w: number = IGEL.W): IgelOp[] {
  const dir = Math.cos(angle) >= 0 ? 1 : -1;
  let tilt = dir > 0 ? angle : Math.PI - angle;
  tilt = Math.atan2(Math.sin(tilt), Math.cos(tilt));
  tilt = Math.max(-BRIDGE.MAX_TILT, Math.min(BRIDGE.MAX_TILT, tilt));
  const ux = Math.cos(tilt) * dir;
  const uy = Math.sin(tilt);
  const sx = x + ux * 6;
  const sy = y + 2 + uy * 6;
  const ops: IgelOp[] = [];
  for (let d = 0; d <= BRIDGE.LEN; d += BRIDGE.STEP) {
    const px = Math.round((sx + ux * d) * 2) / 2;
    const py = Math.round((sy + uy * d) * 2) / 2;
    if (px < 1 || px > w - 1 || py < 4) break;
    ops.push([px, py, BRIDGE.THICK, 'add']);
  }
  return ops;
}

/** Schaufel: Tunnel vor dem Waschbären (Körpermitte x/y) in Grabrichtung */
export function shovelOps(x: number, y: number, angle: number, w: number = IGEL.W): IgelOp[] {
  const ops: IgelOp[] = [];
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  for (let d = 2; d <= SHOVEL.LEN; d += SHOVEL.STEP) {
    const px = Math.round(x + ux * d);
    const py = Math.round(y + uy * d);
    if (px < 0 || px > w || py < 0 || py > IGEL.H) break;
    ops.push([px, py, SHOVEL.R, 'carve']);
  }
  return ops;
}

/** Wäscheleine: erster fester Punkt in Zielrichtung (bis ROPE.RANGE), sonst null */
export function ropeAnchor(m: Mask, x: number, y: number, angle: number): { x: number; y: number } | null {
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  for (let d = 6; d <= ROPE.RANGE; d += 1) {
    const px = x + ux * d;
    const py = y + uy * d;
    if (px < 0 || px >= m.w || py < 0) return null;
    if (isSolid(m, px, py)) return { x: Math.round((px - ux) * 10) / 10, y: Math.round((py - uy) * 10) / 10 };
  }
  return null;
}

/** Oberste feste Zeile in Spalte x (oder H) */
export function surfaceY(m: Mask, x: number): number {
  for (let y = 0; y < IGEL.H; y++) if (isSolid(m, x, y)) return y;
  return IGEL.H;
}

// ------------------------------------------------------------------ Waschbär-Körper

/** Waschbär-Position = Fußpunkt (unterste Körperzeile). Kollision über ein paar Messpunkte. */
export function bodyHits(m: Mask, x: number, y: number): boolean {
  return isSolid(m, x, y) || isSolid(m, x, y - 7) || isSolid(m, x - 3, y - 3) || isSolid(m, x + 3, y - 3) || isSolid(m, x - 2, y - 6) || isSolid(m, x + 2, y - 6);
}

export const grounded = (m: Mask, x: number, y: number) => isSolid(m, x, y + 1) || isSolid(m, x - 2, y + 1) || isSolid(m, x + 2, y + 1);

/** Steht auf etwas – oder klemmt so fest, dass er nicht weiter fallen kann (z. B. in einer engen Spalte) */
export const supported = (m: Mask, x: number, y: number) => grounded(m, x, y) || bodyHits(m, x, y + 1);

// ------------------------------------------------------------------ Geschosse

export interface Ballistic {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export function launch(x: number, y: number, angle: number, power: number, scale = 1): Ballistic {
  const v = (IGEL.SPEED_MIN + Math.max(0, Math.min(1, power)) * (IGEL.SPEED_MAX - IGEL.SPEED_MIN)) * scale;
  return { x: x + Math.cos(angle) * 7, y: y + Math.sin(angle) * 7, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v };
}

/** `grav` = Schwerkraft-Faktor der Themenkarte (Vollmond 0.6) */
export function stepBallistic(p: Ballistic, dt: number, wind: number, grav = 1) {
  p.vx += wind * IGEL.WIND_ACC * dt;
  p.vy += IGEL.GRAVITY * grav * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

/**
 * Simuliert eine Bazooka-Kugel bis zum Einschlag (für Bots).
 * Gibt den Einschlagpunkt zurück oder null, wenn sie im Meer / außerhalb landet.
 */
export function simulateBazooka(
  m: Mask,
  from: { x: number; y: number },
  angle: number,
  power: number,
  wind: number,
  water: number,
  hogs: { x: number; y: number; self?: boolean }[],
  opts: { scale?: number; path?: { x: number; y: number }[]; grav?: number } = {},
): { x: number; y: number } | null {
  const p = launch(from.x, from.y, angle, power, opts.scale ?? 1);
  const path = opts.path;
  let k = 0;
  for (let t = 0; t < 8; t += IGEL.DT) {
    stepBallistic(p, IGEL.DT, wind, opts.grav ?? 1);
    if (path && k++ % 4 === 0) path.push({ x: p.x, y: p.y });
    if (p.x < -60 || p.x > m.w + 60 || p.y > water) return null;
    if (isSolid(m, p.x, p.y)) return { x: p.x, y: p.y };
    for (const h of hogs) {
      if (h.self && t * 1000 < BAZOOKA.ARM_MS) continue;
      if (Math.hypot(h.x - p.x, h.y - 4 - p.y) < 5) return { x: p.x, y: p.y };
    }
  }
  return null;
}

/** Wie stark wirkt der Wind auf diese Waffe? (Rakete und Müllsack ja, Wurfwaffen nicht) */
export const windFactor = (w: IgelWeapon) => (w === 'bazooka' || w === 'cluster' ? 1 : 0);
/** Startgeschwindigkeits-Faktor der Wurfwaffen */
export const speedScale = (w: IgelWeapon) => (w === 'grenade' ? GRENADE.SPEED : w === 'holy' ? HOLY.SPEED : w === 'cluster' ? CLUSTER.SPEED : 1);
/** Wurfwaffen mit Flugbahn (Zielhilfe am TV) */
export const isThrown = (w: IgelWeapon) => w === 'bazooka' || w === 'grenade' || w === 'cluster' || w === 'holy';

/**
 * Zielhilfe: Flugbahn bis zum ersten Aufprall – der TV zeichnet davon die ersten 20 % gestrichelt.
 * Hüpfer und Zünder werden nicht simuliert, es geht nur um Richtung und Bogen.
 */
export function aimPath(m: Mask, from: { x: number; y: number }, angle: number, power: number, wind: number, water: number, w: IgelWeapon, grav = 1) {
  const path: { x: number; y: number }[] = [];
  simulateBazooka(m, from, angle, power, wind * windFactor(w), water, [], { scale: speedScale(w), path, grav });
  return path;
}

/** Gibt die Wind-Stärke als Pfeiltext zurück, z. B. ">>" */
export function windArrows(w: number): string {
  const n = Math.round(Math.abs(w) * 3);
  return n === 0 ? '–' : (w < 0 ? '<' : '>').repeat(n);
}
