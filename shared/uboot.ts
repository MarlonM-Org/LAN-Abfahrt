/**
 * U-Boot-Jagd (à la Schiffe versenken, in Echtzeit): gemeinsame Konstanten, Karte und Typen für Server, TV, Handy
 * und Bots. Koordinaten in Karten-Einheiten („Meter“), Draufsicht, x nach rechts, y nach unten (wie am TV).
 *
 * Kern: Die U-Boote sind geheim. Der öffentliche Zustand (`UbootState`, TV) kennt keine Positionen – nur Wellenringe
 * an ungefähren Stellen, wenn jemand zu schnell fährt, Torpedo-Blasen, Explosionen und Wracks. Jedes Handy bekommt
 * seine eigene Sonar-Sicht über `privateFor()` (`UbootPrivate`): eigenes Boot, Felsen, Kontakte als verblassende Blips.
 */
import type { SpectatorInfo } from './spectator';

export const UBOOT = {
  TICK_MS: 50,
  COUNTDOWN_MS: 3000,
  /** Spieldauer (danach zählen Rumpf, versenkte Gegner, Treffer) */
  GAME_MS: 150_000,
  /** Nach dem Ende: so lange zeigt der TV die auftauchenden Boote, dann der Ergebnis-Screen */
  END_MS: 4000,
  /** Schlussphase (letzte 40 s): ein Suchschiff ortet alle 8 s jedes Boot für alle (Unschärfe BUOY_E) */
  FINAL_MS: 40_000,
  BUOY_EVERY_MS: 8000,
  BUOY_E: 6,

  HP: 2,
  /** Rumpf-Radius (Zusammenstöße mit Felsen und Booten) */
  R: 5,
  /** Sehr träge: ≈ 4,5 s bis Vollgas, ≈ 5 s Auslaufen, Kurs dreht langsam (mit Dreh-Trägheit) */
  MAX_SPEED: 22,
  ACCEL: 5,
  DECEL: 4.5,
  /** Drehrate (rad/s) bei voller Fahrt bzw. im Stand */
  TURN: 0.7,
  TURN_SLOW: 0.3,
  /** Dreh-Beschleunigung (rad/s²) */
  TURN_ACC: 1.4,
  /** Bis zu diesem Anteil der Höchstfahrt ist man leise („Schleichfahrt“) */
  QUIET: 0.45,

  // --- Passives Sonar (Lauschen)
  /** Alle so viele ms horcht jedes Boot */
  SONAR_MS: 700,
  /** Hörweite für ein Boot an der Lärmschwelle bzw. bei Vollgas/Abschuss */
  HEAR_MIN: 70,
  HEAR_MAX: 190,
  /** Ganz nah hört man auch leise Boote manchmal (ungenau) */
  NEAR: 26,
  /** So lange glimmt ein gehörter Blip nach */
  BLIP_MS: 3200,
  /** Sonar-Schirm am Handy: so weit reicht die Anzeige (weiter weg = Marke am Rand) */
  VIEW: 160,

  // --- Aktives Sonar (PING)
  PING_CD_MS: 9000,
  PING_RANGE: 210,
  /** So lange stehen die genauen Kontakte des eigenen Pings */
  PING_MS: 4000,
  /** … und so lange sehen alle anderen den Pingenden */
  PINGER_MS: 4500,

  // --- Torpedo
  TORP_RELOAD_MS: 4000,
  TORP_SPEED: 70,
  TORP_RANGE: 220,
  /** Erst nach dieser Strecke scharf (das eigene Boot trifft er ohnehin nie) */
  TORP_ARM: 6,
  /** Annäherungszünder: so nah an einem fremden Boot explodiert er */
  TORP_FUSE: 11,
  /** Explosion: jedes fremde Boot in diesem Umkreis verliert einen Rumpfpunkt */
  BLAST_R: 18,
  /** Torpedo-Richtung = Kurs, per Stick bis zu ±35° daneben */
  AIM_MAX: 0.6,
  /** Fremde Torpedos hört man in diesem Umkreis (Handy zeigt sie) */
  TORP_HEAR: 110,
  /** Lärm nach Abschuss bzw. Zusammenstoß (ms) */
  LAUNCH_LOUD_MS: 1200,
  BUMP_LOUD_MS: 700,

  // --- Oberfläche (TV)
  /** Alle so viele ms bekommt ein schnelles Boot vielleicht einen Wellenring */
  WAKE_MS: 800,
  /** Ab diesem Lärm (0…1) gibt es Wellenringe … */
  WAKE_MIN: 0.2,
  /** … ungefähr: so weit daneben (Einheiten) */
  WAKE_JITTER: 14,
  /** So lange stehen Effekte im Zustand */
  FX_MS: 3000,
};

export interface UbootRock {
  x: number;
  y: number;
  r: number;
}

export interface UbootMap {
  w: number;
  h: number;
  rocks: UbootRock[];
}

/** Kartengröße nach Spielerzahl (zu zweit kleiner, sonst findet man sich nie) */
export function ubootSize(n: number): { w: number; h: number } {
  if (n <= 3) return { w: 340, h: 170 };
  if (n <= 5) return { w: 400, h: 200 };
  return { w: 460, h: 220 };
}

function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const mapCache = new Map<string, UbootMap>();

/** Karte mit Riffen (Gruppen aus 1–3 Felsen-Kreisen) – deterministisch aus Seed und Spielerzahl */
export function ubootMap(seed: number, n: number): UbootMap {
  const key = `${seed}:${n}`;
  const hit = mapCache.get(key);
  if (hit) return hit;
  const r = seeded(seed);
  const { w, h } = ubootSize(n);
  const reefs = Math.round((w * h) / 9500);
  const centers: { x: number; y: number }[] = [];
  const rocks: UbootRock[] = [];
  for (let tries = 0; centers.length < reefs && tries < 400; tries++) {
    const x = 34 + r() * (w - 68);
    const y = 30 + r() * (h - 60);
    // Kanäle zwischen den Riffen frei lassen
    if (centers.some((c) => Math.hypot(c.x - x, c.y - y) < 58)) continue;
    centers.push({ x, y });
    const main = 8 + r() * 9;
    rocks.push({ x: round1(x), y: round1(y), r: round1(main) });
    const extra = Math.floor(r() * 3);
    for (let k = 0; k < extra; k++) {
      const a = r() * Math.PI * 2;
      const rr = main * (0.5 + r() * 0.35);
      rocks.push({ x: round1(x + Math.cos(a) * main * 0.9), y: round1(y + Math.sin(a) * main * 0.9), r: round1(rr) });
    }
  }
  const map = { w, h, rocks };
  if (mapCache.size > 32) mapCache.clear();
  mapCache.set(key, map);
  return map;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Erster Fels, der einen Kreis (x, y, rad) berührt – oder null */
export function ubootRockAt(map: UbootMap, x: number, y: number, rad = 0): UbootRock | null {
  for (const k of map.rocks) if (Math.hypot(k.x - x, k.y - y) < k.r + rad) return k;
  return null;
}

/** Freier Punkt? (Abstand zu Felsen und zum Rand) */
export function ubootFree(map: UbootMap, x: number, y: number, clear = 12) {
  return x >= clear && y >= clear && x <= map.w - clear && y <= map.h - clear && !ubootRockAt(map, x, y, clear);
}

/**
 * Startplätze möglichst weit auseinander (und weit weg von `avoid`): Kandidaten auf einem Raster,
 * nacheinander der Punkt mit dem größten Abstand zu allen schon gewählten (mit etwas Zufall).
 */
export function ubootSpawns(map: UbootMap, n: number, rnd: () => number = Math.random, avoid: { x: number; y: number }[] = []): { x: number; y: number }[] {
  const cand: { x: number; y: number }[] = [];
  for (let y = 22; y <= map.h - 22; y += 12) for (let x = 22; x <= map.w - 22; x += 12) if (ubootFree(map, x, y, 14)) cand.push({ x, y });
  const out: { x: number; y: number }[] = [];
  const taken = [...avoid];
  for (let i = 0; i < n; i++) {
    let best = cand[Math.floor(rnd() * cand.length)] ?? { x: map.w / 2, y: map.h / 2 };
    let bestD = -1;
    for (const c of cand) {
      const d = taken.length ? Math.min(...taken.map((t) => Math.hypot(t.x - c.x, t.y - c.y))) : rnd() * 100;
      const score = d + rnd() * 18;
      if (score > bestD) {
        bestD = score;
        best = c;
      }
    }
    out.push({ ...best });
    taken.push(best);
  }
  return out;
}

/** Lärm (0…1) aus der Fahrt: bis QUIET leise, dann steigend bis Vollgas */
export const ubootNoise = (speed: number) => Math.max(0, Math.min(1, (speed / UBOOT.MAX_SPEED - UBOOT.QUIET) / (1 - UBOOT.QUIET)));

/** Winkel auf −π…π */
export const wrapAngle = (a: number) => {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
};

/**
 * Abschussrichtung: Kurs, per Stick (falls ausgelenkt) bis zu AIM_MAX daneben. Server, Handy (Ziellinie) und Bots
 * rechnen gleich.
 */
export function ubootAim(heading: number, sx: number, sy: number): number {
  if (Math.hypot(sx, sy) < 0.3) return heading;
  const d = wrapAngle(Math.atan2(sy, sx) - heading);
  return heading + Math.max(-UBOOT.AIM_MAX, Math.min(UBOOT.AIM_MAX, d));
}

// ------------------------------------------------------------------ Zustand

/** Öffentlich pro Spieler: nur, ob er noch taucht – nie eine Position */
export interface UbootPub {
  alive: boolean;
  hp: number;
  /** Versenkte Gegner */
  kills: number;
  /** Treffer gelandet */
  hits: number;
  /** Am Ende: Platz */
  place: number | null;
  /** Verbindung weg (eingefroren + unverwundbar) */
  away?: boolean;
}

/**
 * Ereignis an der Oberfläche (TV). `wake` = Wellenring über einem schnellen Boot (ungefähre Stelle), `ping` = deutlicher
 * Ring am Pingenden, `launch` = Blasen beim Abschuss, `bump` = Rumms (Fels/Boot), `boom` = Explosion (Fontäne),
 * `sink` = Wrack taucht auf. `s` = Stärke 0…1, bei `boom` 1 = Treffer, 0 = daneben.
 */
export interface UbootFx {
  seq: number;
  k: 'wake' | 'ping' | 'launch' | 'bump' | 'boom' | 'sink';
  x: number;
  y: number;
  s: number;
}

export interface UbootState {
  sub: 'countdown' | 'play' | 'over';
  /** Serverzeit (Date.now()) dieses Standes – Wiedergabe-Uhr am TV */
  t: number;
  endsIn: number;
  /** Karte: `ubootMap(seed, n)` */
  seed: number;
  n: number;
  /** Schlussphase: Suchschiff ortet alle */
  final: boolean;
  /** Wie oft das Suchschiff schon geortet hat (TV-Ansage) */
  buoys: number;
  players: Record<string, UbootPub>;
  /** Torpedos unterwegs (am TV nur als schwache Blasenspur) */
  torps: { id: number; x: number; y: number; a: number }[];
  fx: UbootFx[];
  /** Versenkte Boote: hier tauchen sie kaputt auf (a = Kurs in Grad, by = wer versenkt hat, null = Verbindung weg) */
  wrecks: { id: string; x: number; y: number; a: number; by: string | null }[];
  /** Erst am Ende: die Überlebenden tauchen auf */
  reveal?: { id: string; x: number; y: number; a: number }[];
  winner: string | null;
  /** Zuschauer-Ebene: Lebende, Wetten (siehe shared/spectator.ts) */
  spectator?: SpectatorInfo;
}

/**
 * Ein Sonar-Kontakt am Handy. `noise` = gehört (ungenau, `e` = Unschärfe), `near` = ganz nah, leise, `ping` = eigener
 * Ping (genau), `pinger` = jemand hat gepingt (dort ist er), `buoy` = Suchschiff, `boom` = Explosion in der Nähe.
 */
export interface UbootContact {
  x: number;
  y: number;
  k: 'noise' | 'near' | 'ping' | 'pinger' | 'buoy' | 'boom';
  /** Alter und Lebensdauer (ms) – das Handy lässt ihn verblassen */
  age: number;
  life: number;
  e: number;
}

/** Rückmeldung am Handy: Getroffen / Treffer / Versenkt / Daneben / Suchschiff / Geortet */
export type UbootPrivFx = 'hit' | 'treffer' | 'versenkt' | 'daneben' | 'suchschiff' | 'geortet';

export interface UbootPrivate {
  alive: boolean;
  hp: number;
  /** Eigenes Boot (nur für einen selbst) */
  x: number;
  y: number;
  /** Kurs in Grad (0 = rechts, im Uhrzeigersinn) */
  h: number;
  /** Fahrt 0…1 und Lärm 0…1 */
  v: number;
  noise: number;
  /** ms bis Torpedo bzw. Ping wieder bereit (0 = bereit) */
  torp: number;
  ping: number;
  /** ms seit dem eigenen Ping (−1 = keiner gerade) */
  pingAge: number;
  contacts: UbootContact[];
  /** Torpedos in Hörweite (eigene immer); a = Richtung in Grad */
  torps: { x: number; y: number; a: number; own: boolean }[];
  fx: { seq: number; k: UbootPrivFx }[];
  away?: boolean;
  /** Versenkt von (null = Verbindung weg) */
  sunkBy?: string | null;
}
