/**
 * Zuschauer-Ebene (für alle Spiele): Emotes, Wetten auf den Rundensieger, Sumo-Wellen.
 * Gemeinsame Konstanten und Typen für Server, TV, Handy und Bots.
 */

/**
 * Die Emotes der Zuschauer-Leiste. Am Draht zählt nur die Kennung `id` (Event `emote`), nie das Zeichen –
 * „deep-fried“ zeigt dasselbe 😂 wie `lach`, nur durch den Meme-Filter (`shared/emoteArt.ts`).
 */
export const EMOTES = [
  { id: 'lach', char: '😂', label: 'Lachen' },
  { id: 'schock', char: '😱', label: 'Schock' },
  { id: 'klatsch', char: '👏', label: 'Applaus' },
  { id: 'tomate', char: '🍅', label: 'Tomate' },
  { id: 'deepfried', char: '😂', label: 'Deep-fried', fried: true },
  { id: 'kacke', char: '💩', label: 'Kackhaufen' },
  { id: 'aubergine', char: '🍆', label: 'Aubergine' },
  { id: 'pfirsich', char: '🍑', label: 'Pfirsich' },
] as const satisfies readonly { id: string; char: string; label: string; fried?: boolean }[];

export type EmoteId = (typeof EMOTES)[number]['id'];
export type EmoteDef = (typeof EMOTES)[number] & { fried?: boolean };

const BY_ID = new Map<string, EmoteDef>(EMOTES.map((e) => [e.id, e]));

/**
 * Kennung aus einem `emote`-Event: bekannte `id` – oder (ältere Handys, die noch den Index schicken) Index in die
 * ersten vier. Alles andere: null (der Server verwirft es).
 */
export function emoteId(raw: unknown): EmoteId | null {
  if (typeof raw === 'string') return BY_ID.has(raw) ? (raw as EmoteId) : null;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < 4) return EMOTES[raw].id;
  return null;
}

export const emoteDef = (id: string): EmoteDef | undefined => BY_ID.get(id);

export const SPECTATOR = {
  /**
   * Keine Abklingzeit – nur ein unsichtbarer Spam-Schutz: höchstens so viele Emotes pro Spieler in einer Sekunde
   * (gleitendes Fenster), der Rest wird still verworfen
   */
  EMOTE_PER_SEC: 8,
  /**
   * So lange steht ein Emote im Zustand. Der TV holt pro Zustand nur die neuen (`seq`) und lässt sie selbst aufsteigen –
   * kurz halten, damit Emote-Salven den Zustand nicht aufblähen
   */
  EMOTE_TTL_MS: 1500,
  /** Ringpuffer: höchstens so viele Emotes gleichzeitig im Zustand (reicht auch, wenn 12 Leute gleichzeitig tippen) */
  EMOTE_MAX: 16,
  /** Sumo-Steg: Geister schicken höchstens alle 5 s eine Welle */
  SUMO_WAVE_MS: 5000,
  /** Sumo-Steg: Tempo der Wellenfront (px/s), halbe Breite (px) und Stoß (px/s) */
  SUMO_WAVE_SPEED: 230,
  SUMO_WAVE_HALF: 42,
  SUMO_WAVE_PUSH: 95,
};

/** Ein kurzlebiges Emote im Zustand (`GameLive.emotes`) */
export interface EmoteEntry {
  seq: number;
  playerId: string;
  /** Kennung aus EMOTES */
  e: EmoteId;
  /** Serverzeit (ms) */
  at: number;
}

/** Auflösung einer Wett-Runde (für Konfetti auf dem TV und „Richtig getippt!“ am Handy) */
export interface BetFx {
  seq: number;
  round: number;
  winner: string;
  /** Wer richtig getippt hat */
  ids: string[];
}

/**
 * Generisches Zuschauer-Feld im Snapshot der Elimination-Spiele (Arena, Sumo, Bogen, Kurve, Smash).
 * Handy (Live-Stand + Wett-Knöpfe), TV-Overlay („🎲 3 Wetten auf Lena“) und Bots lesen nur das.
 */
export interface SpectatorInfo {
  /** Wer in dieser Runde noch lebt */
  alive: string[];
  /** Erst am Rundenende gesetzt (null = Unentschieden) */
  roundWinner?: string | null;
  round: number;
  /** Ausgeschiedene dürfen gerade wetten */
  open: boolean;
  /** Wetten dieser Runde: Wettende(r) → Tipp */
  bets: Record<string, string>;
  /** Richtige Tipps über das ganze Spiel (fließt als Bonus in die Platzierung) */
  bonus: Record<string, number>;
  /** Letzte Auflösungen (neueste zuletzt) */
  fx: BetFx[];
}

/**
 * Handy-Fassung (`phoneSnapshot()`, Lasttest-Ticket 3): ohne die Wetten und Boni aller Spieler (UUID-Paare, bis ≈ 1 KB) –
 * das eigene Handy bekommt seine per `privateFor()` als `SpectatorOwn`. Spiele ohne Handy-Fassung schicken alles.
 */
export type PhoneSpectatorInfo = Omit<SpectatorInfo, 'bets' | 'bonus'> & Partial<Pick<SpectatorInfo, 'bets' | 'bonus'>>;

/** Eigene Wette dieser Runde und eigener Wett-Bonus (per `privateFor()`) */
export interface SpectatorOwn {
  bet: string | null;
  bonus: number;
}
