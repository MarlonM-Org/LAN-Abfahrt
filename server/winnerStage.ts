import type { ResultsState, WinnerStageState } from '../shared/types';

/** Höchstens so viele Sieger-Figuren passen auf die Bühne (TV: zwei pro Seite bzw. vier aufs Podest) */
export const WINNER_STAGE_MAX = 4;
/** Hocke halten: das Handy wiederholt „unten“ alle 250 ms – bleibt das so lange aus, steht die Figur wieder auf */
export const POSE_HOLD_MS = 700;

/** Was der Raum über einen Spieler weiß (für die Auswahl der Sieger) */
export interface StageCandidate {
  connected: boolean;
  removed?: boolean;
  isBot?: boolean;
}

/**
 * Wer auf die Siegerbühne darf: alle auf Platz 1 – aber nur, wenn es einen echten Sieger gibt.
 *   - Date Night (gemeinsame Herzen) und Gemeinschaftsspiele (alle auf Platz 1, auch kompletter Gleichstand): keine Bühne
 *   - Trinkrunde (Platz 1 = wer am meisten trinken musste) samt Schluck-Statistik: keine Bühne
 *   - Spieler, die weg sind (entfernt bzw. nicht mehr im Raum), fehlen
 *   - mehr als `WINNER_STAGE_MAX` Sieger (großes Sieger-Team): verbundene Menschen zuerst, dann in Ergebnis-Reihenfolge
 */
export function stageWinners(r: ResultsState, players: ReadonlyMap<string, StageCandidate>, opts: { drinkRun?: boolean } = {}): string[] {
  if (r.hearts !== undefined || opts.drinkRun) return [];
  if (r.rows.every((row) => row.place === 1)) return [];
  const winners = r.rows
    .filter((row) => {
      const p = players.get(row.playerId);
      return row.place === 1 && !!p && !p.removed;
    })
    .map((row) => row.playerId);
  const rank = (id: string) => {
    const p = players.get(id)!;
    return p.connected && !p.isBot ? 0 : 1;
  };
  return winners
    .map((id, i) => ({ id, i }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i)
    .slice(0, WINNER_STAGE_MAX)
    .map((e) => e.id);
}

/**
 * Siegerbühne im Ergebnis: Wer steht oben, wer hockt gerade? Der Raum besetzt sie neu, sobald ein neues
 * Ergebnis da ist (`sync`), und räumt sie beim Verlassen der Ergebnis-Phase (`clear`).
 * Die Sieger schicken `results:pose` (`{ down }`) – jedes Runtergehen zählt mit (`squats`), damit der TV auch
 * einen Tipp nachspielt, der zwischen zwei Sendungen (30 ms) schon wieder vorbei war.
 */
export class WinnerStage {
  private ids: string[] = [];
  /** Spieler in der Hocke → wann zuletzt „unten“ gemeldet (Halte-Nachschub) */
  private down = new Map<string, number>();
  private squats = new Map<string, number>();
  private forResults: ResultsState | null = null;

  /** Neues Ergebnis (anderes Objekt) → Bühne neu besetzen; dasselbe Ergebnis lässt alles, wie es ist */
  sync(r: ResultsState, pick: () => string[]) {
    if (r === this.forResults) return;
    this.forResults = r;
    this.ids = pick();
    this.down.clear();
    this.squats.clear();
  }

  /** Ergebnis-Phase vorbei → leer (Hocke-Zustand bleibt nicht fürs nächste Mal hängen) */
  clear() {
    this.forResults = null;
    this.ids = [];
    this.down.clear();
    this.squats.clear();
  }

  has(id: string) {
    return this.ids.includes(id);
  }

  /** Eingabe vom Handy: in die Hocke (`down`) bzw. aufstehen. Liefert true, wenn sich sichtbar etwas ändert. */
  pose(id: string, down: boolean, now = Date.now()): boolean {
    if (!this.has(id)) return false;
    if (!down) return this.down.delete(id);
    const was = this.down.has(id);
    this.down.set(id, now);
    if (was) return false; // nur Nachschub beim Halten
    this.squats.set(id, (this.squats.get(id) ?? 0) + 1);
    return true;
  }

  /** Handy weg (Verbindung verloren) → aufstehen */
  release(id: string): boolean {
    return this.down.delete(id);
  }

  /** Halten ohne Nachschub (Handy gesperrt, während der Daumen draufblieb) → aufstehen. True = etwas geändert. */
  sweep(now = Date.now()): boolean {
    let changed = false;
    for (const [id, at] of this.down) {
      if (now - at < POSE_HOLD_MS) continue;
      this.down.delete(id);
      changed = true;
    }
    return changed;
  }

  state(): WinnerStageState | null {
    if (!this.ids.length) return null;
    return { ids: [...this.ids], down: [...this.down.keys()], squats: Object.fromEntries(this.squats) };
  }
}
