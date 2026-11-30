/**
 * Spieler-Profile: dauerhafte Statistik pro Person über alle Abende (`server/profiles.ts`, `data/profiles.json`).
 * Erkannt wird – wie in der ewigen Tabelle (`server/leaderboard.ts`) und bei den Bestleistungen – am Namen,
 * hier ohne Groß-/Kleinschreibung (wie beim Wiederbeitritt mit neuer ID in `Room`). Hier liegen nur die Typen und
 * kleine Helfer, die Server, Handy und TV gemeinsam brauchen.
 */
import type { Look, MiniKind } from './types';
import type { BalanceKind } from './balance';

/** Paradespiel: beste Siegquote erst ab so vielen gewerteten Spielen (Koop-Spiele zählen nicht mit) */
export const PARADE_MIN = 3;
/** So viele Spiele zeigt die Liste „Meistgespielt“ im Profil */
export const TOP_GAMES = 5;

/** Schlüssel eines Profils: Name ohne Leerzeichen am Rand, klein geschrieben */
export const profileKey = (name: string) => name.trim().toLocaleLowerCase('de');

/** Ein Spiel im Profil (Lieblingsspiel, Paradespiel, Meistgespielt) */
export interface ProfileGame {
  kind: MiniKind;
  plays: number;
  wins: number;
  points: number;
  /** Siegquote in Prozent (nur Spiele mit Siegern), null = nur Koop-Runden */
  rate: number | null;
}

/** Gesammelter „Titel des Abends“ (aus `server/fx.ts`) */
export interface ProfileTitle {
  id: string;
  icon: string;
  title: string;
  /** An so vielen Abenden geholt */
  n: number;
  /** Wert-Text vom letzten Mal, z. B. „7 K.O.s“ */
  text: string;
  /** Wann zuletzt (ms) */
  last: number;
}

/** Verlinkte Bestleistung eines Balance-Board-Spiels (`server/records.ts`) */
export interface ProfileRecord {
  kind: BalanceKind;
  value: number;
  /** Fertiger Text, z. B. „131,5 m“ oder „21,4 s“ */
  text: string;
  /** Platz in der ewigen Bestenliste (1 = Rekord) */
  rank: number;
  /** So viele Spieler stehen in der Bestenliste */
  of: number;
}

/** Was das Handy über `profile:get` bekommt (nur lesen) */
export interface ProfileView {
  name: string;
  look: Look | null;
  /** Erste und letzte gewertete Teilnahme (ms) */
  first: number;
  last: number;
  /** Abende mit mindestens einem gewerteten Ergebnis (Tageswechsel um 6 Uhr morgens) */
  evenings: number;
  /** Gewertete Einzelspiele (Arcade, Laptop-Auswahl, Einzelspiel-Liste, Turnier-Spiele) */
  games: number;
  wins: number;
  points: number;
  /** Siegquote in Prozent über alle Spiele mit Siegern (Koop zählt nicht), null = noch keins */
  rate: number | null;
  /** Laufende und längste Siegesserie (gewonnene Spiele in Folge; Koop-Runden unterbrechen nicht) */
  streak: number;
  bestStreak: number;
  /** Verschiedene Spiele, die schon gespielt wurden */
  kinds: number;
  /** Meist gespielt (Gleichstand: mehr Siege, dann zuletzt gespielt) */
  favorite: ProfileGame | null;
  /** Beste Siegquote ab `PARADE_MIN` gewerteten Spielen, mindestens ein Sieg */
  parade: ProfileGame | null;
  /** Meistgespielt, höchstens `TOP_GAMES` */
  top: ProfileGame[];
  party: { plays: number; wins: number };
  turnier: { plays: number; wins: number };
  /** Titel-Sammlung, häufigste zuerst */
  titles: ProfileTitle[];
  /** Titel insgesamt (Summe aller `n`) */
  titleCount: number;
  records: ProfileRecord[];
}

/** Antwort auf `profile:get` */
export type ProfileResponse =
  | { ok: true; name: string; profile: ProfileView | null; bot?: boolean; canReset?: boolean }
  | { ok: false; error: string };

/** Laptop: Übersicht aller gespeicherten Profile (`host:profiles`) */
export interface ProfileSummary {
  name: string;
  games: number;
  evenings: number;
  last: number;
}

/** TV-Toast beim Beitritt (`profile:welcome`, nur an TV-Seiten): „Willkommen zurück, Mia – 12. Abend“ */
export interface ProfileWelcome {
  name: string;
  look: Look | null;
  /** Der wievielte Abend (heute mitgezählt) */
  evening: number;
  favorite: MiniKind | null;
}

/** Bestleistung als Text: Schanzen-Springen in Metern, Teppich/Kugel als Zeit */
export function recordText(kind: BalanceKind, value: number) {
  const v = value.toFixed(1).replace('.', ',');
  return kind === 'skisprung' ? `${v} m` : `${v} s`;
}

/** Datum kurz: „28.11.“ bzw. mit Jahr, wenn es nicht dieses Jahr war */
export function shortDate(ms: number, now = Date.now()) {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `${d.getDate()}.${d.getMonth() + 1}.${sameYear ? '' : String(d.getFullYear()).slice(2)}`;
}
