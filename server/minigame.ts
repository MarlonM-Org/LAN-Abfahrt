import type { MiniKind, MiniSnapshot, MiniTeams, PhoneMiniSnapshot, PrivateState, SkipInfo, Team } from '../shared/types';
import { possessive } from '../shared/players';

export interface MiniResult {
  /** Platzierungsgruppen: [[Sieger...], [Zweite...], ...] */
  groups: string[][];
  /** Text pro Spieler für den Ergebnis-Screen, z. B. "5 Punkte" */
  details: Record<string, string>;
  subtitle: string;
  /** Optional: Münzen pro Gruppe (sonst Standard-Staffel) */
  coins?: number[];
  /** Date Night: gemeinsam verdiente Herzen (0–10) */
  hearts?: number;
  /** Trinkspiel: Schlücke pro Spieler */
  sips?: Record<string, number>;
}

export interface MiniCtx {
  onChange(): void;
  finish(result: MiniResult): void;
  /** Verbunden – oder erst seit < 3 s weg (Gnadenfrist des Raums: kurze Wackler merkt das Spiel nicht) */
  isConnected(id: string): boolean;
  /** Seit wie vielen ms ohne Verbindung (0 = verbunden). Eingefrorene Figuren scheiden nach OFFLINE_OUT_MS aus. */
  offlineMs?(id: string): number;
  /** Vom VIP/Laptop entfernt (kommt in diesem Spiel nicht mehr zurück) */
  isGone?(id: string): boolean;
  nameOf(id: string): string;
  /** Testspieler? (z. B. für Hinweise, die Menschen per Zuruf bekommen) */
  isBot?(id: string): boolean;
  /** Aussehen eines Spielers (z. B. Shirt-Farbe als Spur) */
  lookOf?(id: string): import('../shared/types').Look | undefined;
  /** Spielerfarbe des Abends (Index in `PLAYER_COLORS`, `shared/players.ts`) */
  colorOf?(id: string): number | undefined;
  mode: import('../shared/types').GameMode;
  /** Läuft das Spiel auf dem Spielbrett (Münzen aus `MiniResult.coins`)? Sonst gibt es Arcade-Punkte nach Platz.
   *  Nicht dasselbe wie `mode === 'party'` – das gilt auch für Einzelspiele aus der Party-Lobby. */
  board?: boolean;
  /** Vom Spielbrett vorgegebene Teams (2 gegen 2, 1 gegen 3) – Team-Spiele übernehmen sie über `splitTeams()` */
  teams?: MiniTeams | null;
  /**
   * Aufteilung aus der Aufwärmrunde (ohne Brett: zufällig, gilt für Übung UND echtes Spiel) – ohne Handicap und
   * ohne Münz-Bonus wie bei `teams`. Team-Spiele nehmen `splitTeams(ids, ctx.teams ?? ctx.warmTeams)`.
   */
  warmTeams?: MiniTeams | null;
  /**
   * Aufwärmrunde vor dem echten Spiel (Raum-Phase `intro`, `WARMUP_KINDS`): nichts zählt. `finish()` startet still
   * eine frische Übungsrunde, `log`/`record` sind No-ops, Wetten gibt es keine. Spiele mit Ausscheiden lassen
   * Ausgeschiedene nach `PRACTICE_RESPAWN_MS` wieder einsteigen und verzichten auf Rundenende, Zeitlimit und
   * Schrumpfen (sonst startet der Raum nach `PRACTICE_OUT_MS` ohne Mensch im Spiel eine frische Übungsrunde).
   */
  practice?: boolean;
  /**
   * Kurzform fürs Spielbrett (`KURZFORM` in shared/games.ts, z. B. Wackelturm 90 s, Minigolf 3 Löcher): nur das Brett
   * setzt das (ohne „Lange Spiele“) – Arcade, Turnier und Einzelspiele laufen immer in voller Länge.
   */
  kurz?: boolean;
  /** Handy-Modus: kein TV verbunden – jedes Handy zeigt die Welt selbst (Kart: kein TV-Splitscreen) */
  handy?: boolean;
  /**
   * Markantes Ereignis fürs Protokoll des Abends („Titel des Abends“, server/fx.ts): `p` = Spieler,
   * `n` = Menge (Standard 1), `o` = zweiter Beteiligter. Typen siehe `FxEvent` in shared/types.ts.
   */
  log?(type: string, data?: { p?: string; n?: number; o?: string }): void;
  /** Board-Spiele: Leistung melden (Weite/Zeit) → neuer Rekord / persönliche Bestleistung / nichts; Bots zählen nicht */
  record?(kind: import('../shared/balance').BalanceKind, id: string, value: number, detail?: string): import('../shared/balance').RecordResult | null;
  /** Wie viele TV-Seiten (`/tv.html`) gerade verbunden sind – z. B. um nicht auf einen TV zu warten, der gar nicht offen ist */
  hosts?(): number;
  /** Board-Spiele: Top-Liste der ewigen Bestenliste */
  records?(kind: import('../shared/balance').BalanceKind): import('../shared/balance').BoardRecord[];
}

/**
 * Optionen für `snapshot()`. `full`: Stand für einen einzelnen Neuankömmling (Verbinden, TV-Anmeldung, Bot-Beitritt) –
 * Felder, die sonst nur als Änderung im Stand stehen (Waschbär-Bande: Krater `ops`, Aufnahme `best`), komplett.
 * Die Empfänger setzen solche Felder mit `restoreLive()` (shared/netdelta.ts) wieder zusammen.
 */
export interface SnapOpts {
  full?: boolean;
}

export interface MiniGame {
  readonly kind: MiniKind;
  snapshot(opts?: SnapOpts): MiniSnapshot;
  /**
   * Handy-Fassung des Stands (Lasttest-Ticket 3): nur, was der Controller-Screen liest – inklusive Zuschauer-Leiste
   * (`spectator`, `players`/`points` …) und Phase/Uhr. Der Raum schickt sie allen Verbindungen außer TV (`hosts`) und
   * Bots (`bots`); die bekommen `snapshot()`. Ohne die Methode bekommen alle `snapshot()`. Was nur ein Spieler braucht,
   * gehört in `privateFor()` (geht nur bei Änderung raus). Typen: `PhoneMiniSnapshot` in shared/types.ts.
   */
  phoneSnapshot?(opts?: SnapOpts): PhoneMiniSnapshot;
  privateFor?(playerId: string): PrivateState;
  input(playerId: string, action: string, payload: unknown): void;
  /** Rückmeldung vom TV (`host:mini`, nur aus dem Heimnetz) – z. B. „Ton geladen“ bei Guess the Song */
  hostInput?(action: string, payload: unknown): void;
  /** Balance Board (nur Board-Spiele): Messwert vom Laptop für den Spieler, der gerade dran ist */
  balance?(sample: import('../shared/balance').BalanceSample): void;
  playerDisconnected(playerId: string): void;
  /** Nur der VIP: z. B. Diskussion überspringen */
  vipAction?(action: string): void;
  /**
   * Was VIP/Laptop gerade überspringen können (Zug eines Spielers, Schreib-/Abstimmungsphase, Info-Screen) –
   * null, wenn nichts. Echtzeit-Spiele implementieren das nicht.
   * Fehlende Eingaben zählen beim Überspringen als „passen“ bzw. werden automatisch ergänzt.
   */
  skippable?(): SkipInfo | null;
  /** Überspringen ausführen (der Raum ruft das nur auf, wenn skippable() etwas liefert) */
  skip?(): void;
  dispose(): void;
}

/** So lange bleibt eine Figur ohne Verbindung eingefroren + unverwundbar im Spiel, dann scheidet sie aus. */
export const OFFLINE_OUT_MS = 15_000;

/** Aufwärmrunde (`ctx.practice`): so schnell steigt ein Ausgeschiedener wieder ein */
export const PRACTICE_RESPAWN_MS = 1500;
/** Aufwärmrunde ohne eigenes Respawn: ist ein Mensch so lange raus, startet der Raum still eine frische Übungsrunde */
export const PRACTICE_OUT_MS = 3500;

/**
 * Optionaler Phasen-Timer: `ms === null` heißt „kein Zeitlimit“ (der VIP kann überspringen).
 * Liefert die Deadline (0 = keine → `endsIn: 0`, Handy/TV zeigen dann keinen Countdown).
 */
export function phaseTimer(timers: Timers, ms: number | null, fn: () => void): number {
  if (ms == null) return 0;
  timers.later(ms, fn);
  return Date.now() + ms;
}

/** Restzeit für den Snapshot (0 = kein Zeitlimit bzw. abgelaufen) */
export const endsIn = (deadline: number) => (deadline ? Math.max(0, deadline - Date.now()) : 0);

/**
 * Knopftext für „auf Eingaben warten“: fehlt genau einer → „Bens Antwort überspringen“, sonst der allgemeine Text.
 */
export function waitLabel(ctx: MiniCtx, missing: string[], what: string, general: string): string {
  return missing.length === 1 ? `${possessive(ctx.nameOf(missing[0]))} ${what} überspringen` : general;
}

/** Kleine Helferklasse, damit beim Beenden eines Spiels keine Timer weiterlaufen. */
export class Timers {
  private set = new Set<NodeJS.Timeout>();

  later(ms: number, fn: () => void) {
    const t = setTimeout(() => {
      this.set.delete(t);
      fn();
    }, ms);
    this.set.add(t);
  }

  private intervals = new Set<NodeJS.Timeout>();

  every(ms: number, fn: () => void) {
    const t = setInterval(fn, ms);
    this.intervals.add(t);
  }

  clear() {
    for (const t of this.set) clearTimeout(t);
    this.set.clear();
    for (const t of this.intervals) clearInterval(t);
    this.intervals.clear();
  }
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Teams eines Team-Spiels: die vorgegebenen (`ctx.teams`, nur Spieler aus `ids`; wer darin fehlt, kommt ins kleinere
 * Team), sonst zufällig abwechselnd aufgeteilt. Wäre eine vorgegebene Seite leer, wird ebenfalls zufällig geteilt.
 */
export function splitTeams(ids: string[], teams?: MiniTeams | null): Record<Team, string[]> {
  if (teams) {
    const A = ids.filter((id) => teams.A.includes(id));
    const B = ids.filter((id) => teams.B.includes(id));
    for (const id of ids) if (!A.includes(id) && !B.includes(id)) (A.length <= B.length ? A : B).push(id);
    if (A.length && B.length) return { A, B };
  }
  const order = shuffle(ids);
  return { A: order.filter((_, i) => i % 2 === 0), B: order.filter((_, i) => i % 2 === 1) };
}

/** Gruppiert Spieler nach Punkten (absteigend) → Platzierungsgruppen. */
export function groupByScore(ids: string[], score: (id: string) => number): string[][] {
  const sorted = [...ids].sort((a, b) => score(b) - score(a));
  const groups: string[][] = [];
  let last: number | null = null;
  for (const id of sorted) {
    const s = score(id);
    if (last === s) groups[groups.length - 1].push(id);
    else groups.push([id]);
    last = s;
  }
  return groups;
}

export const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
