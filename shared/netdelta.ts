/**
 * Netz-Deltas am Empfänger wieder zusammensetzen (Lasttest, Ticket 2): Manche Felder schickt der Server nicht in jedem
 * Stand komplett, sondern nur, was neu ist. TV (`client/host/main.ts`), Handy (`client/controller/main.ts`) und Bots
 * (`server/botclient.ts`) rufen `restoreLive()` für jeden empfangenen `state` auf, bevor Szenen, Screens oder Bot-Logik
 * ihn lesen – deren Code sieht danach dieselben vollständigen Felder wie früher.
 *
 * Waschbär-Bande (`igel`):
 * - `ops` (Krater, Bretter, Schaufel): am Draht nur die jüngsten ab Index `opsFrom`. Wer neu verbindet, bekommt einen
 *   Stand mit allen (`opsFrom` 0, Schlüsselbild – `SnapOpts.full` am Server). Fehlt trotzdem etwas (Lücke), liefert
 *   `restoreLive()` true → Schlüsselbild anfordern: TV per `host:mini` „sync“, Handy/Bot per Eingabe `sync`.
 * - `best` („Schuss des Abends“, bis ≈ 40 KB): nur in den ersten Ständen der Phase `replay` – hier festgehalten, solange
 *   die Phase läuft.
 *
 * Keine Node-/DOM-Imports.
 */
import type { IgelOp, IgelReplay } from './types';

/** Gedächtnis eines Empfängers (eins pro Verbindung) */
export interface DeltaMemo {
  /** Spiel-Instanz (`miniSeq` + Seed), zu der `ops`/`best` gehören */
  key: string;
  ops: IgelOp[];
  best: IgelReplay | null;
}

export const deltaMemo = (): DeltaMemo => ({ key: '', ops: [], best: null });

/** Was `restoreLive()` vom Waschbär-Stand braucht (TV- und Handy-Fassung haben dieselben Felder) */
interface IgelWire {
  sub: string;
  seed: number;
  ops: IgelOp[];
  opsFrom?: number;
  best?: IgelReplay | null;
}

/**
 * Ergänzt `live.mini` an Ort und Stelle zum vollen Stand (`ops` = alle Operationen seit Spielbeginn, `opsFrom` 0;
 * `best` während der Wiederholung). Liefert true, wenn etwas fehlt – dann ein Schlüsselbild anfordern (gedrosselt).
 */
export function restoreLive(memo: DeltaMemo, live: { mini?: { kind: string; state: unknown } | null; miniSeq?: number }): boolean {
  const m = live.mini;
  if (!m || m.kind !== 'igel') return false;
  const st = m.state as IgelWire;
  if (!Array.isArray(st.ops)) return false;
  const key = `${live.miniSeq ?? 0}|${st.seed}`;
  if (memo.key !== key) {
    memo.key = key;
    memo.ops = [];
    memo.best = null;
  }
  let missing = false;
  const from = st.opsFrom ?? 0;
  if (from <= memo.ops.length) {
    // Operationen kommen nur hinzu – was wir schon haben, ist immer der Anfang der Liste am Server
    const add = st.ops.slice(memo.ops.length - from);
    if (add.length) memo.ops = memo.ops.concat(add);
  } else missing = true;
  st.ops = memo.ops;
  st.opsFrom = 0;
  if (st.best) memo.best = st.best;
  else if (st.sub === 'replay' && 'best' in st) {
    if (memo.best) st.best = memo.best;
    else missing = true;
  }
  return missing;
}

/**
 * Flusskontrolle (Lasttest-Ticket 6): jeden empfangenen Stand sofort bestätigen – TV (`client/host/main.ts`) und Handy
 * (`client/controller/main.ts`), als Erstes im `state`-Handler. Bleiben die Bestätigungen aus (WLAN-Loch, eingefrorene
 * Seite), schickt der Server nach ein paar Ständen keine weiteren und danach gleich den neuesten (`server/netflow.ts`).
 * Wer nie bestätigt (Bots, Test-Clients), bekommt wie bisher jeden Stand.
 */
export function ackState(socket: { emit(ev: string, ...args: unknown[]): unknown }, live: { stateSeq?: number }) {
  if (typeof live.stateSeq === 'number') socket.emit('state:ack', live.stateSeq);
}

/** Drossel für Schlüsselbild-Anfragen: höchstens alle `ms` (Standard 800 ms) */
export function syncThrottle(ms = 800): () => boolean {
  let last = -Infinity;
  return () => {
    const now = Date.now();
    if (now - last < ms) return false;
    last = now;
    return true;
  };
}
