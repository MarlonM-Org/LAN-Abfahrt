import type { BlitzKind } from '../shared/types';
import { BLITZ_FELD } from '../shared/games';

/**
 * Wertung der Blitz-Spiele auf dem Brett (Blitz-Feld für alle, Showdown 1 gegen 1) – reine Funktionen, getestet in
 * `scripts/test-brett.ts`.
 *
 * - Tipp-Sturm: mehr Tipps = besser, 0 Tipps zählt nicht
 * - Stoppuhr: näher an 5,00 s = besser, wer nicht gestoppt hat, zählt nicht
 * - Schnellziehen: schneller = besser, Fehlstart (−1) und nicht gezogen zählen nicht
 */
export function blitzMetric(kind: BlitzKind, v: number | undefined): number | null {
  if (v === undefined || !Number.isFinite(v)) return null;
  if (kind === 'tipp') return v > 0 ? -v : null;
  if (kind === 'stopp') return Math.abs(v - BLITZ_FELD.STOPP_TARGET_MS);
  return v >= 0 ? v : null;
}

/** Plätze als Gruppen (gleicher Wert = gleicher Platz), beste zuerst; wer nicht zählt, fehlt */
export function blitzPlaces(kind: BlitzKind, ids: string[], scores: Record<string, number>): string[][] {
  const valid = ids
    .map((id) => ({ id, m: blitzMetric(kind, scores[id]) }))
    .filter((e): e is { id: string; m: number } => e.m !== null)
    .sort((a, b) => a.m - b.m);
  const groups: string[][] = [];
  let last: number | null = null;
  for (const e of valid) {
    if (last !== null && e.m === last) groups[groups.length - 1].push(e.id);
    else groups.push([e.id]);
    last = e.m;
  }
  return groups;
}
