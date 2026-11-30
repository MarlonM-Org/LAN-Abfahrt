import type { MiniKind } from '../shared/types';
import {
  KURZPARTY, LENGTH_MIN, MINI_INFO, PARTY_PLAN, PARTY_ROUND_OPTIONS, ROULETTE_OFFERS, type PartyPool, TEAM_KINDS, UNEVEN_TEAM_KINDS, asPartyPool, boardMinutes,
  fitsPlayers, partyPoolKinds,
} from '../shared/games';
import { type BoardId, isBoardId } from '../shared/boards';
import { shuffle } from './minigame';

/**
 * Party-Modus 3.0: Zeitplan der Kurzparty, Minispiel-Pool und Roulette-Vorschläge – reine Funktionen
 * (das Brett ruft sie auf, `scripts/test-party.ts` prüft sie ohne Browser).
 */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Einstellungen einer Party (VIP in der Lobby) */
export interface PartySettings {
  /** Brett (Themenwelt, `shared/boards.ts`) – „Zufall“ ist hier schon aufgelöst */
  board: BoardId;
  rounds: number;
  /** „Lange Spiele“: auch Spiele über 4 min, alles in voller Länge (keine Kurzformen) */
  longGames: boolean;
  /** Zeitbudget in Minuten (Kurzparty) – null = ohne Budget */
  budgetMin: number | null;
  pool: PartyPool;
  /** Favoriten des VIP-Geräts (nur für den Pool „Favoriten“) */
  favorites: MiniKind[];
  /** Spiele-Roulette vor jedem Minispiel */
  roulette: boolean;
}

export const defaultSettings = (rounds: number, longGames = false, board: BoardId = 'garten'): PartySettings => ({
  board,
  rounds,
  longGames,
  budgetMin: null,
  pool: 'alle',
  favorites: [],
  roulette: true,
});

/**
 * Start-Wunsch des VIP (`vip:start` mit `mode: 'party'`) → Einstellungen. Kurzparty = 3 Runden mit Zeitbudget, ohne
 * „Lange Spiele“; sonst 3/5/8 Runden ohne Budget (Standard 5). Favoriten nur bekannte Spiele, Roulette standardmäßig an.
 * Das Brett wählt der Raum (Brett-Wahl der Lobby, „Zufall“, `PARTY_BOARD`) und gibt es mit – sonst `req.board` bzw. Gartenfest.
 */
export function parsePartySettings(req: Record<string, unknown>, board?: BoardId): PartySettings {
  const kurz = req.kurzparty === true;
  const rounds = kurz ? KURZPARTY.ROUNDS : PARTY_ROUND_OPTIONS.includes(Number(req.rounds)) ? Number(req.rounds) : 5;
  const favorites = Array.isArray(req.favorites) ? [...new Set(req.favorites.filter((k): k is MiniKind => typeof k === 'string' && k in MINI_INFO))].slice(0, 100) : [];
  return {
    board: board ?? (isBoardId(req.board) ? req.board : 'garten'),
    rounds,
    longGames: !kurz && req.longGames === true,
    // Zum Testen kürzer (z. B. „knapp“ sehen): KURZPARTY_MIN=8 npm run dev
    budgetMin: kurz ? Number(process.env.KURZPARTY_MIN) || KURZPARTY.BUDGET_MIN : null,
    pool: asPartyPool(req.pool),
    favorites,
    roulette: req.roulette !== false,
  };
}

/**
 * Tempo der Gruppe: verbrauchte Zeit / geplante Zeit bis jetzt (1 = wie geschätzt, 1,3 = 30 % langsamer).
 * Begrenzt, damit ein einzelner Ausreißer (lange Pause, ein Handy, das nicht wach wird) nicht alles umwirft.
 */
export function partyPace(usedMin: number, plannedMin: number): number {
  if (plannedMin <= 0.5) return 1;
  return clamp(usedMin / plannedMin, 0.75, 1.75);
}

export interface BudgetInput {
  budgetMin: number | null;
  /** Bisher verbraucht (echte Uhr) */
  usedMin: number;
  /** Bisher geplant (Schätzwerte der gelaufenen Abschnitte) – daraus das Tempo */
  plannedMin: number;
  /** Runde, deren Minispiel jetzt gewählt wird */
  round: number;
  maxRounds: number;
  /** Spieler auf dem Brett */
  n: number;
  /** Wird die letzte Runde ein Finale (Mord/Verräter)? */
  finale: boolean;
  /** Zuschlag des Bretts auf die Brett-Phase jeder Runde (`BoardDef.planExtraMin`) */
  boardExtra?: number;
}

/**
 * Wie viele Minuten darf das Minispiel dieser Runde höchstens dauern, damit der Rest der Party noch ins Budget passt?
 * Für die restlichen Runden wird das kürzeste übliche Spiel (bzw. das Finale) eingeplant, alles mit dem gemessenen
 * Tempo der Gruppe hochgerechnet. Infinity = kein Budget.
 */
export function miniBudget(o: BudgetInput): number {
  if (o.budgetMin == null) return Infinity;
  const pace = partyPace(o.usedMin, o.plannedMin);
  let rest = PARTY_PLAN.BONUS_MIN;
  for (let r = o.round + 1; r <= o.maxRounds; r++) {
    rest += PARTY_PLAN.boardMin(o.n, o.boardExtra) + PARTY_PLAN.AROUND_MIN + (r === o.maxRounds && o.finale ? PARTY_PLAN.FINALE_MIN : LENGTH_MIN.kurz);
  }
  return (o.budgetMin - o.usedMin) / pace - PARTY_PLAN.AROUND_MIN - rest;
}

export interface PoolInput {
  n: number;
  settings: Pick<PartySettings, 'pool' | 'longGames' | 'favorites'>;
  reviewed: readonly MiniKind[];
  /** Zuletzt gespielt – kommt nicht direkt nochmal */
  last: MiniKind | null;
  /** Höchstdauer aus dem Zeitbudget (Infinity = egal) */
  maxMin: number;
}

/**
 * Kandidaten fürs nächste Minispiel: Pool → passt zur Spielerzahl → Länge (ohne „Lange Spiele“ höchstens mittel,
 * Kurzformen zählen mit ihrer Kurzform-Länge) → nicht das letzte Spiel → Zeitbudget (nur, was noch reinpasst).
 * Bleiben weniger als drei (z. B. 2 Favoriten, oder das Budget ist knapp), wird aus „Alle“ aufgefüllt – mit Spielen, die
 * ebenfalls ins Budget passen: Die Zeit geht vor den Pool. Passt gar nichts mehr, bleiben die kürzesten (≤ 2 min).
 * `tight` = das Budget hat etwas aussortiert.
 */
export function boardCandidates(o: PoolInput): { kinds: MiniKind[]; tight: boolean } {
  const kurzform = !o.settings.longGames;
  const mins = (k: MiniKind) => boardMinutes(k, kurzform);
  const usable = (k: MiniKind) => fitsPlayers(k, o.n) && (o.settings.longGames || mins(k) <= LENGTH_MIN.mittel) && k !== o.last;
  const inBudget = (k: MiniKind) => mins(k) <= o.maxMin;
  const base = partyPoolKinds(o.settings.pool, { kurzform, reviewed: o.reviewed, favorites: o.settings.favorites }).filter(usable);
  const alle = partyPoolKinds('alle', { kurzform }).filter(usable);
  /** Erst der Pool, fehlt etwas bis drei, zufällig aus `more` dazu */
  const fill = (first: MiniKind[], more: MiniKind[]) =>
    first.length >= ROULETTE_OFFERS ? first : [...first, ...shuffle(more.filter((k) => !first.includes(k))).slice(0, ROULETTE_OFFERS - first.length)];
  const want = Math.min(ROULETTE_OFFERS, base.length || alle.length);
  if (!Number.isFinite(o.maxMin)) return { kinds: fill(base, alle), tight: false };
  const tight = base.some((k) => !inBudget(k)) || (base.length < ROULETTE_OFFERS && alle.some((k) => !inBudget(k)));
  const kinds = fill(base.filter(inBudget), alle.filter(inBudget));
  if (kinds.length >= want) return { kinds, tight };
  // Passt (fast) nichts mehr: kurze Spiele (≤ 2 min) – Pool zuerst; reicht auch das nicht, die kürzesten überhaupt
  const short = (k: MiniKind) => mins(k) <= LENGTH_MIN.kurz;
  const quick = fill(base.filter(short), alle.filter(short));
  if (quick.length >= want) return { kinds: quick, tight: true };
  const shortest = shuffle([...new Set([...base, ...alle])]).sort((a, b) => mins(a) - mins(b));
  return { kinds: shortest.slice(0, ROULETTE_OFFERS), tight: shortest.length > 0 };
}

/** Team-Spiele unter den Kandidaten (gleich große Teams: alle Team-Spiele, ungleiche: nur die mit Handicap) */
export function teamCandidates(kinds: readonly MiniKind[], even: boolean): MiniKind[] {
  return (even ? TEAM_KINDS : UNEVEN_TEAM_KINDS).filter((k) => kinds.includes(k));
}

/**
 * Drei Vorschläge fürs Roulette: zufällig aus den Kandidaten, bisher Ungespieltes zuerst
 * (erst wenn das nicht reicht, kommen schon gespielte Spiele dazu).
 */
export function rouletteOffers(kinds: readonly MiniKind[], played: readonly MiniKind[], count = ROULETTE_OFFERS): MiniKind[] {
  const fresh = shuffle(kinds.filter((k) => !played.includes(k)));
  const again = shuffle(kinds.filter((k) => played.includes(k)));
  return [...fresh, ...again].slice(0, count);
}

/**
 * Stimmen auszählen: meiste Stimmen gewinnt, Gleichstand per Los (ohne Stimmen: Los unter allen Vorschlägen).
 * `rnd` ist für Tests austauschbar.
 */
export function tallyVotes(offers: number, votes: Record<string, number>, rnd = Math.random): { pick: number; tied: number[] } {
  const counts = Array.from({ length: offers }, () => 0);
  for (const v of Object.values(votes)) if (Number.isInteger(v) && v >= 0 && v < offers) counts[v] += 1;
  const best = Math.max(...counts);
  const tied = counts.map((c, i) => (c === best ? i : -1)).filter((i) => i >= 0);
  return { pick: tied[Math.floor(rnd() * tied.length)] ?? 0, tied };
}
