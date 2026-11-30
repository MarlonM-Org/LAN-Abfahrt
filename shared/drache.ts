import type { Team } from './types';

/**
 * Drachenboot (`drache`): Team Gelb gegen Team Blau paddeln je in einem Drachenboot einen Stadtfluss hinauf.
 * Eine Trommel gibt den Takt vor (TV + Ton) – wer im Takt UND gleichzeitig mit dem eigenen Team paddelt, bringt
 * viel Schub, wildes Durcheinander wenig. Paddeln = Handy wie ein Paddel durchziehen (Bewegungssensor) oder im
 * Takt tippen. Alles hier ist rein (ohne DOM/Node): Server, TV, Handy, Bots und `scripts/test-drache.ts` nutzen es.
 *
 * Wertung je Trommelschlag (Server, `drTeamBeat`):
 * - jeder Paddler: bester Schlag im Fenster des Taktes → Güte 0,15 … 1 nach Abstand zum Schlag (`drQuality`);
 *   3+ Schläge im selben Takt = „hektisch“ (Güte × 0,25) – Dauertippen lohnt nicht,
 * - Takt-Anteil = Summe der Güten ÷ Teamgröße (aktive Paddler) → Kraft pro Kopf: 2 gegen 4 ist fair,
 * - Sync = (Anteil im Takt)² × Enge (wie dicht die Schläge beieinanderliegen) → Bonus bis +80 %,
 * - Schub = Takt-Anteil × (1 + 0,8 × Sync); im SPURT kommen die Schläge schneller (mehr Schub pro Sekunde),
 *   in der RUHE schweigt die Trommel – wer dann paddelt, bremst sein Boot.
 */

export const DRACHE = {
  TICK_MS: 50,
  COUNTDOWN_MS: 3000,
  /** Aufwärmrunde: erster Schlag so kurz nach dem Start */
  PRACTICE_LEAD_MS: 1200,
  /** Taktabstand normal (≈ 70 Schläge/min) und im Spurt (≈ 97/min) */
  BEAT_MS: 860,
  FAST_MS: 620,
  /** So weit im Voraus kennen TV, Handys und Bots die Schläge (für Ton, Takt-Leiste, Planung) */
  LOOKAHEAD_MS: 3000,
  /** So lange bleiben vergangene Schläge im Snapshot */
  KEEP_MS: 1600,
  /** Ein Takt wird erst so lange nach seinem Fensterende gewertet (späte WLAN-Pakete) */
  NET_GRACE_MS: 260,
  /** Zeitstempel vom Handy: höchstens so alt bzw. so weit in der Zukunft, sonst gilt die Ankunftszeit */
  STAMP_PAST_MS: 1500,
  STAMP_FUTURE_MS: 150,
  /** Standard-Versatz (ms) zwischen geplantem Schlag und dem Moment, in dem gepaddelt wird – ohne Soundcheck */
  SHIFT_DEFAULT: 60,
  SHIFT_MIN: -80,
  SHIFT_MAX: 320,

  // ---------------------------------------------------------------- Güte eines Schlags
  /** bis hierhin (ms Abstand zum Schlag) volle Güte */
  PERFECT_MS: 90,
  /** „gut“ bis hier */
  GOOD_MS: 180,
  /** bis hierhin fällt die Güte linear auf Q_EDGE, danach „daneben“ */
  OK_MS: 250,
  Q_EDGE: 0.3,
  Q_MISS: 0.1,
  /** Ab dieser Güte zählt ein Schlag als „im Takt“ (für Sync und Quote) */
  GOOD_Q: 0.6,
  /** Ab so vielen Schlägen im selben Takt: hektisch */
  SPAM_COUNT: 3,
  SPAM_Q: 0.25,

  // ---------------------------------------------------------------- Sync
  /** Schläge des Teams so dicht beieinander (ms) = volle Enge, ab LOOSE_MS keine */
  TIGHT_MS: 70,
  LOOSE_MS: 300,
  /** Sync-Bonus: Schub × (1 + SYNC_BONUS × Sync) */
  SYNC_BONUS: 0.8,
  /** Glättung der Anzeige (Anteil des neuen Takts) */
  EMA: 0.35,

  // ---------------------------------------------------------------- Boot
  /** Geschwindigkeitszuwachs (m/s) pro Takt bei vollem Takt-Anteil, ohne Sync-Bonus */
  IMPULSE: 1.3,
  /** Wasserwiderstand (1/s) und Restbremse (m/s²) – ein Boot gleitet ≈ 2 s nach */
  DRAG: 0.45,
  DRAG_C: 0.08,
  /** Paddeln in der RUHE: so viel m/s weniger pro Paddler (geteilt durch die Teamgröße) */
  BRAKE: 1.1,
  MAX_V: 9,

  // ---------------------------------------------------------------- Rennen
  /** Streckenlänge (m): perfekt ≈ 51 s, gutes Team ≈ 60–75 s, mittleres ≈ 85 s (Bots ≈ 55 s) */
  LENGTH: 280,
  /** Spätestens nach so vielen ms ist Schluss – dann entscheidet die Strecke */
  RACE_MS: 100_000,
  /** Nach dem ersten Boot im Ziel: so lange darf das zweite noch ankommen */
  AFTER_FINISH_MS: 6000,
  /** Fotofinish/Jubel am TV, dann Ergebnis */
  END_MS: 3800,
  /** Unter diesem Abstand (ms) heißt es „Fotofinish“ */
  PHOTO_MS: 400,

  // ---------------------------------------------------------------- Kommandos des Trommlers
  /** Erstes Kommando nach so vielen ms Rennen, danach im Abstand von … */
  CMD_FIRST_MS: [9000, 13000] as [number, number],
  CMD_GAP_MS: [11000, 17000] as [number, number],
  SPURT_BEATS: 8,
  RUHE_BEATS: 3,
  /** ENDSPURT, sobald das erste Boot so weit ist (Anteil der Strecke) */
  END_AT: 0.8,
};

/** Schlag der Trommel: Nummer, Serverzeit, Art (normal, Spurt, Ruhe = stumm) */
export type DracheBeatKind = 'n' | 'f' | 'r';
export interface DracheBeat {
  i: number;
  at: number;
  k: DracheBeatKind;
}

/** Rückmeldung zu einem Schlag (Handy + TV) */
export type DracheGrade = 'perfekt' | 'gut' | 'knapp' | 'daneben' | 'hektisch' | 'psst';

export const DRACHE_GRADE_TEXT: Record<DracheGrade, string> = {
  perfekt: 'PERFEKT!',
  gut: 'GUT!',
  knapp: 'KNAPP',
  daneben: 'DANEBEN',
  hektisch: 'HEKTISCH!',
  psst: 'PSST – RUHE!',
};

export const DRACHE_GRADE_COLOR: Record<DracheGrade, string> = {
  perfekt: '#ffd25e',
  gut: '#9ad65a',
  knapp: '#d7d0b4',
  daneben: '#ff8a7a',
  hektisch: '#ff8a7a',
  psst: '#7fd4ff',
};

/** Kommando des Trommlers: gilt für die Schläge `from` … `to` (ENDSPURT: bis zum Schluss, `to` = -1) */
export type DracheCmdKind = 'spurt' | 'ruhe' | 'end';
export interface DracheCmd {
  k: DracheCmdKind;
  seq: number;
  from: number;
  to: number;
}

export const DRACHE_CMD_TEXT: Record<DracheCmdKind, string> = { spurt: 'SPURT!', ruhe: 'RUHE!', end: 'ENDSPURT!' };

export interface DrachePlayer {
  t: Team;
  /** Platz im Boot (0 = vorn beim Trommler) */
  seat: number;
  /** Zähler der Paddelschläge (für die Animation am TV) */
  n: number;
  /** Bewertung des letzten Schlags */
  g: DracheGrade | null;
  /** Takte im Takt (Güte ≥ GOOD_Q) bzw. gewertete Takte, solange verbunden */
  hit: number;
  beats: number;
  off?: true;
}

export interface DracheBoat {
  /** Bug-Position (m ab Start) und Tempo (m/s) */
  x: number;
  v: number;
  /** geglättet, 0–100 */
  sync: number;
  takt: number;
  /** Zielzeit (ms nach dem Start) oder null */
  fin: number | null;
  /** aktive (verbundene) Paddler */
  n: number;
  /** zuletzt gewerteter Takt: Nummer + Sync dieses Takts (0–100) – TV zeigt „GLEICHSCHLAG!“ */
  bi: number;
  bs: number;
}

export interface DracheState {
  sub: 'countdown' | 'race' | 'over';
  /** Serverzeit dieses Standes */
  t: number;
  endsIn: number;
  practice?: true;
  /** Streckenlänge (m), 0 = endlos (Aufwärmrunde) */
  len: number;
  /** Serverzeit des Starts (erster Trommelschlag) */
  t0: number;
  /** Zeitlimit des Rennens (ms ab Start, 0 = keins) */
  limit: number;
  /** Versatz (ms): gewertet wird um `at + shift` */
  shift: number;
  beats: DracheBeat[];
  cmd: DracheCmd | null;
  endspurt: boolean;
  boats: Record<Team, DracheBoat>;
  players: Record<string, DrachePlayer>;
  winner: Team | 'draw' | null;
  /** Fotofinish: Bug-Positionen, als das erste Boot die Linie kreuzte, und der Abstand in ms (-1 = zweites nicht im Ziel) */
  photo: { A: number; B: number; ms: number } | null;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ Güte eines Schlags

/** Güte eines Schlags nach Abstand zum Trommelschlag (ms, ± egal): 1 … Q_EDGE linear, danach Q_MISS */
export function drQuality(errMs: number): number {
  const e = Math.abs(errMs);
  const D = DRACHE;
  if (e <= D.PERFECT_MS) return 1;
  if (e > D.OK_MS) return D.Q_MISS;
  return 1 - ((1 - D.Q_EDGE) * (e - D.PERFECT_MS)) / (D.OK_MS - D.PERFECT_MS);
}

export function drGrade(errMs: number): DracheGrade {
  const e = Math.abs(errMs);
  if (e <= DRACHE.PERFECT_MS) return 'perfekt';
  if (e <= DRACHE.GOOD_MS) return 'gut';
  if (e <= DRACHE.OK_MS) return 'knapp';
  return 'daneben';
}

/**
 * Wertung eines Takts für ein Team: `strokes` = bester Schlag je Paddler (Güte, Zeit), `n` = Teamgröße (aktive
 * Paddler – auch die, die nicht gepaddelt haben). Liefert Takt-Anteil, Sync und Schub-Faktor (0 … 1,8).
 */
export function drTeamBeat(strokes: { q: number; t: number }[], n: number): { takt: number; sync: number; thrust: number } {
  if (n <= 0 || !strokes.length) return { takt: 0, sync: 0, thrust: 0 };
  const D = DRACHE;
  const takt = Math.min(1, strokes.reduce((s, x) => s + x.q, 0) / n);
  const good = strokes.filter((s) => s.q >= D.GOOD_Q);
  const p = Math.min(1, good.length / n);
  let spread = 0;
  if (good.length >= 2) {
    const ts = good.map((s) => s.t);
    spread = Math.max(...ts) - Math.min(...ts);
  }
  const tight = clamp(1 - (spread - D.TIGHT_MS) / (D.LOOSE_MS - D.TIGHT_MS), 0, 1);
  const sync = p * p * (0.5 + 0.5 * tight);
  return { takt, sync, thrust: takt * (1 + D.SYNC_BONUS * sync) };
}

/**
 * Wertungsfenster eines Schlags (Serverzeit, inkl. Versatz): von der Mitte zum vorigen bis zur Mitte zum nächsten
 * Schlag. Ohne Nachbarn gilt der normale Taktabstand.
 */
export function drWindow(beats: DracheBeat[], idx: number, shift: number): { from: number; to: number; at: number } {
  const b = beats[idx];
  const prev = beats[idx - 1];
  const next = beats[idx + 1];
  const before = prev && prev.i === b.i - 1 ? b.at - prev.at : DRACHE.BEAT_MS;
  const after = next && next.i === b.i + 1 ? next.at - b.at : b.k === 'f' ? DRACHE.FAST_MS : DRACHE.BEAT_MS;
  const at = b.at + shift;
  return { from: at - before / 2, to: at + after / 2, at };
}

/** Nächster Schlag zu einem Zeitpunkt (Serverzeit) samt Abstand – Handy (sofortige Rückmeldung) und Bots */
export function drNearest(beats: DracheBeat[], t: number, shift: number): { beat: DracheBeat; err: number } | null {
  for (let k = 0; k < beats.length; k++) {
    const w = drWindow(beats, k, shift);
    if (t >= w.from && t < w.to) return { beat: beats[k], err: t - w.at };
  }
  return null;
}

/** Normale Schlagfolge: Abstand zum nächsten Schlag nach der Art dieses Schlags */
export const drPeriod = (k: DracheBeatKind) => (k === 'f' ? DRACHE.FAST_MS : DRACHE.BEAT_MS);

/** „0:42“ */
export const drClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** „1,4 s“ bzw. „0,08 s“ */
export const drSeconds = (ms: number) => `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1).replace('.', ',')} s`;

// ------------------------------------------------------------------ Bots

/**
 * Bot-Planung für einen Schlag: wann (Serverzeit) der Bot paddelt – oder null (verpasst bzw. in der RUHE brav still).
 * `sigma` = Takt-Ungenauigkeit (ms, Normalverteilung), `miss` = verpasste Schläge, `oops` = paddelt trotz RUHE.
 */
export function drBotStroke(beat: DracheBeat, shift: number, o: { sigma: number; miss: number; oops: number }, rnd: () => number = Math.random): number | null {
  if (beat.k === 'r' ? rnd() >= o.oops : rnd() < o.miss) return null;
  // Box-Muller
  const u = Math.max(1e-9, rnd());
  const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  return beat.at + shift + clamp(g, -3, 3) * o.sigma;
}

// ------------------------------------------------------------------ Paddelschlag am Handy erkennen

/** Ein Sensor-Messwert: Zeit (ms, z. B. performance.now()), Drehrate (°/s, null = kein Kreisel), Beschleunigung inkl. Schwerkraft (m/s²) */
export interface PaddelSample {
  t: number;
  rot: [number, number, number] | null;
  acc: [number, number, number];
}

export const PADDEL = {
  /** Kreisel: ab hier beginnt ein Schwung, darunter ist er vorbei (°/s) */
  ROT_HIGH: 210,
  ROT_LOW: 90,
  /** Ohne Kreisel: Beschleunigung ohne Schwerkraft (m/s²) */
  ACC_HIGH: 6.5,
  ACC_LOW: 2.5,
  /** Ein Schwung dauert höchstens so lange (ms) */
  MAX_BURST_MS: 450,
  /** Zwischen zwei Schlägen mindestens (ms) */
  MIN_GAP_MS: 260,
  /** Gegenschwung zählt erst als „eigentlicher Zug“, wenn er so viel kräftiger ist als die bisherigen Züge */
  FLIP: 1.25,
  /** Schwungstärke = Spitze ÷ REF (für die Anzeige) */
  ROT_REF: 500,
  ACC_REF: 14,
};

/**
 * Erkennt Paddelschläge aus Sensor-Messwerten: ein Schwung = Drehrate (bzw. ohne Kreisel Beschleunigung) über
 * der Schwelle; gemeldet wird beim Abklingen, mit dem Zeitpunkt der Spitze. Mit Kreisel lernt die Erkennung die
 * Zug-Richtung: Das Zurückholen dreht das Handy in die Gegenrichtung (meist schwächer) und zählt nicht. War der
 * allererste Schwung das Zurückholen, kippt die Erkennung, sobald die Gegenrichtung deutlich kräftiger ist.
 */
export class PaddelErkennung {
  private inBurst = false;
  private burstStart = 0;
  private peak = 0;
  private peakT = 0;
  private peakVec: [number, number, number] = [0, 0, 0];
  private lastStroke = -Infinity;
  /** Nach einem zu langen Schwung erst wieder bereit, wenn das Handy kurz zur Ruhe kommt */
  private armed = true;
  private dir: [number, number, number] | null = null;
  private pullAvg = 0;
  private backAvg = 0;
  /** Hat das Handy einen Kreisel geliefert? */
  gyro = false;
  /** Letzte Schwungstärke (0 … ~2) – für die Anzeige am Handy */
  level = 0;

  push(s: PaddelSample): { t: number; power: number } | null {
    const rot = s.rot && (s.rot[0] || s.rot[1] || s.rot[2]) ? s.rot : null;
    if (rot) this.gyro = true;
    const P = PADDEL;
    let lv: number;
    let high: number;
    let low: number;
    if (this.gyro) {
      lv = rot ? Math.hypot(rot[0], rot[1], rot[2]) : 0;
      high = P.ROT_HIGH;
      low = P.ROT_LOW;
      this.level = lv / P.ROT_REF;
    } else {
      lv = Math.abs(Math.hypot(s.acc[0], s.acc[1], s.acc[2]) - 9.81);
      high = P.ACC_HIGH;
      low = P.ACC_LOW;
      this.level = lv / P.ACC_REF;
    }
    if (!this.inBurst) {
      if (lv < low) this.armed = true;
      if (this.armed && lv >= high && s.t - this.lastStroke >= P.MIN_GAP_MS) {
        this.inBurst = true;
        this.burstStart = s.t;
        this.peak = lv;
        this.peakT = s.t;
        this.peakVec = rot ? [rot[0], rot[1], rot[2]] : [0, 0, 0];
      }
      return null;
    }
    if (lv > this.peak) {
      this.peak = lv;
      this.peakT = s.t;
      if (rot) this.peakVec = [rot[0], rot[1], rot[2]];
    }
    if (lv >= low && s.t - this.burstStart < P.MAX_BURST_MS) return null;
    this.inBurst = false;
    this.armed = lv < low;
    return this.classify();
  }

  private classify(): { t: number; power: number } | null {
    const P = PADDEL;
    const emit = () => {
      this.lastStroke = this.peakT;
      return { t: this.peakT, power: Math.round((this.peak / (this.gyro ? P.ROT_REF : P.ACC_REF)) * 100) / 100 };
    };
    if (!this.gyro) return emit();
    const m = Math.hypot(...this.peakVec) || 1;
    const d: [number, number, number] = [this.peakVec[0] / m, this.peakVec[1] / m, this.peakVec[2] / m];
    if (!this.dir) {
      this.dir = d;
      this.pullAvg = this.peak;
      return emit();
    }
    const dot = d[0] * this.dir[0] + d[1] * this.dir[1] + d[2] * this.dir[2];
    if (dot >= 0) {
      const nx = this.dir[0] * 0.7 + d[0] * 0.3;
      const ny = this.dir[1] * 0.7 + d[1] * 0.3;
      const nz = this.dir[2] * 0.7 + d[2] * 0.3;
      const nm = Math.hypot(nx, ny, nz) || 1;
      this.dir = [nx / nm, ny / nm, nz / nm];
      this.pullAvg = this.pullAvg * 0.7 + this.peak * 0.3;
      return emit();
    }
    // Gegenrichtung: Zurückholen – außer sie ist auf Dauer klar kräftiger (dann war der erste Schwung das Zurückholen)
    this.backAvg = this.backAvg ? this.backAvg * 0.6 + this.peak * 0.4 : this.peak;
    if (this.backAvg > this.pullAvg * P.FLIP) {
      this.dir = d;
      [this.pullAvg, this.backAvg] = [this.backAvg, this.pullAvg];
      return emit();
    }
    return null;
  }
}

/**
 * Ersatz ohne Sensor: Tippen (oder Wischen – zählt beim Aufsetzen) = ein Schlag. Mehrere Finger fast gleichzeitig
 * zählen nur einmal.
 */
export class PaddelTipp {
  static readonly GAP_MS = 110;
  private last = -Infinity;

  tap(t: number): boolean {
    if (t - this.last < PaddelTipp.GAP_MS) return false;
    this.last = t;
    return true;
  }
}
