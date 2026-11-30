import type { MiniKind } from './types';

/**
 * Lobby-Halle (Arcade-Auswahl am TV): Automaten an der Rückwand, davor laufen die Spieler-Figuren frei herum.
 * Gemeinsame Geometrie für Server (`server/lobbyHall.ts`), TV (`client/host/LobbyScene.ts`), Handy (Mini-Karte) und Bots.
 *
 * Der Boden ist ein schmaler Streifen zwischen Automaten und Auswahl-Tafel (Welt 480 × 270): hinten (kleines y) stehen
 * die Figuren direkt an einem Automaten – das ist die Stimme für sein Spiel –, vorne ist der Gang zum Vorbeilaufen.
 */

/** Mitten (x) der sechs Automaten an der Rückwand */
export const LOBBY_CABINET_X = [172, 226, 280, 334, 388, 442] as const;

export const LOBBY = {
  /** Lauf-Bereich (Füße der Figuren): rechts vom QR-Automaten, über der Auswahl-Tafel */
  X_MIN: 132,
  X_MAX: 470,
  /** Ganz hinten bleibt der Kopf (Figur ×1,25 = 34 px) knapp unter dem Automaten-Bildschirm */
  Y_MIN: 111,
  /** Ganz vorne endet das Namensschild (unter den Füßen) knapp über der Tafel */
  Y_MAX: 126,
  /** Füße höchstens hier (hinten) und waagerecht nah an der Automaten-Mitte = „steht vor dem Automaten“ */
  ZONE_Y: 116,
  ZONE_DX: 16,
  /** Startreihe im Gang (wer noch nicht gelaufen ist): vorne bzw. ab 7 Spielern im Zickzack etwas weiter hinten */
  ROW_Y: 124,
  ROW_ZIG: 6,
  /** Figuren am TV */
  SCALE: 1.25,
  /** Tempo (px/s): quer zügig, in die Tiefe langsamer – der Streifen ist nur ~15 px tief */
  SPEED_X: 80,
  SPEED_Y: 38,
  /** Startreihe: zurück an den Platz schlendern (Anteil vom Tempo) */
  STROLL: 0.6,
  /** Server-Takt (nur in der Lobby, nur wenn sich etwas bewegt) */
  TICK_MS: 50,
  /** So lange muss man vor einem Automaten stehen, bis es zählt (Vorbeilaufen ist keine Stimme: 32 px Zone ≈ 400 ms) */
  DWELL_MS: 500,
  /** Stick ohne Nachschub so lange → losgelassen (Handy weggelegt, WLAN weg) */
  STICK_STALE_MS: 700,
  /** Hüpfer: Dauer in der Luft; bei der Landung werden Nachbarn leicht weggeschubst (Reichweite, Stoß in px/s, Abklingen 1/s → ~7 px) */
  HOP_MS: 420,
  HOP_SHOVE_R: 26,
  HOP_SHOVE_V: 60,
  SHOVE_DECAY: 8,
  /** Figuren-„Körper“ als flache Ellipse (Halbachsen in px) – überlappen sie, schieben sie sich sanft auseinander */
  BODY_RX: 10,
  BODY_RY: 4,
  /** Rampenlicht wandert alle paar Sekunden weiter (freier Automat blättert dabei zum nächsten Spiel) */
  SPOT_MS: 3200,
  /** Automat umschalten (🪙): höchstens so oft pro Spieler */
  SWITCH_MS: 350,
} as const;

/**
 * Eine Figur im Snapshot (kompakt): x, y (Füße, 1 Nachkommastelle), Blickrichtung, Automat, vor dem sie steht
 * (−1 = keiner; erst nach `DWELL_MS`), Hüpfer-Zähler (steigt bei jedem Hüpfer), läuft gerade (1/0).
 */
export type LobbyFig = [x: number, y: number, face: 1 | -1, at: number, hop: number, moving: 0 | 1];

export interface LobbyWalkState {
  /** Serverzeit des Standes (TV glättet über `SnapBuffer`) */
  t: number;
  /** Spieler-ID → Figur (nur Spieler, die gerade in der Halle stehen; Offline-Spieler bleiben grau stehen) */
  figs: Record<string, LobbyFig>;
}

/** Lobby-Halle im `state` (nur Phase `lobby`) */
export interface LobbyHallState {
  /** Spiel auf jedem Automaten (Index wie `LOBBY_CABINET_X`) */
  cabs: MiniKind[];
  /** Automat im Rampenlicht (Schild mit dem Titel darüber) */
  spot: number;
  /** Zählt bei jedem Rampenlicht-Wechsel hoch → TV blendet das Schild neu ein */
  spotSeq: number;
  /** Laufen aktiv (Arcade-Auswahl am TV: Arcade-Modus ohne Leaderboard) – sonst null */
  walk: LobbyWalkState | null;
}

/** Automat, vor dem diese Fußposition steht (−1 = keiner) */
export function lobbyZone(x: number, y: number): number {
  if (y > LOBBY.ZONE_Y) return -1;
  for (let i = 0; i < LOBBY_CABINET_X.length; i++) if (Math.abs(x - LOBBY_CABINET_X[i]) <= LOBBY.ZONE_DX) return i;
  return -1;
}

/**
 * Startreihe im Gang für `n` Spieler (Reihenfolge = Spielerliste): gleichmäßig verteilt, ab 7 Spielern im Zickzack
 * (jede zweite Figur etwas weiter hinten, damit sich die Namensschilder nicht überdecken). Nie in einer Automaten-Zone.
 */
export function lobbySlots(n: number): { x: number; y: number }[] {
  const span = LOBBY.X_MAX - LOBBY.X_MIN;
  const zig = n > 6;
  const step = zig ? span / n : Math.min(62, span / Math.max(1, n));
  const x0 = (LOBBY.X_MIN + LOBBY.X_MAX) / 2 - (step * (n - 1)) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(x0 + i * step), y: LOBBY.ROW_Y - (zig && i % 2 === 0 ? LOBBY.ROW_ZIG : 0) }));
}
