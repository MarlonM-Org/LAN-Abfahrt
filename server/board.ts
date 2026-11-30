import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  BlitzKind, BoardAsk, BoardAward, BoardBlitz, BoardFx, BoardPrivate, BoardState, BoardStats, DuelPick, ItemKind, MiniKind, MiniTeams,
  PartyResumeInfo, SkipInfo,
} from '../shared/types';
import {
  BAHN_PRICE, BLITZ_FELD, BLITZ_COINS, BLITZ_SPIELE, BLITZ_SPIEL_KINDS, BLITZ_SPENT_COINS, BOARD_TEAM_CHANCE, BOARD_TIMING, DOUBLE_ROUNDS,
  DUEL_PENALTY, DUEL_POT, FIELD_COINS, FINALE_COCKTAILS, FINALE_KINDS, ITEM_INFO, ITEM_KINDS, ITEM_MIN_PRICE, KIOSK_OFFER, KLAU_COINS,
  KURZFORM, MINI_INFO, OVERTAKE, PARTY_PLAN, PARTY_POOLS, SHOWDOWN_COINS, asPartyPool, boardMinutes, cocktailPrice,
  fitsPlayers, miniLabel, teamLabel,
} from '../shared/games';
import { type BoardDef, type BoardId, bahnPartner, boardDef, fieldSteps, isBoardId, prevField } from '../shared/boards';
import { TEAM_INFO } from '../shared/flunky';
import { Timers, shuffle } from './minigame';
import { type PartySettings, boardCandidates, miniBudget, rouletteOffers, tallyVotes, teamCandidates } from './partyplan';
import { blitzPlaces } from './brettblitz';
import { BOARD_EVENTS } from './brettEvents';

const {
  STEP_MS, MOVE_LEAD_MS, TAXI_MS, PAUSE_MS, EVENT_PAUSE_MS, INTRO_MS, BONUS_DRUM_MS, BONUS_SHOW_MS, DUEL_REVEAL_MS, DUEL_DONE_MS,
  ROULETTE_CLOSE_MS, ROULETTE_SPIN_MS, ROULETTE_INTRO_MS, BLITZ_COUNT_MS, BLITZ_DONE_MS, BAHN_MS, SHIFT_MS, STANDINGS_MS,
  RANK_FIRST_MS, RANK_STEP_MS, RANK_LAST_MS,
} = BOARD_TIMING;

export interface BoardCtx {
  onChange(): void;
  /**
   * `teams`: Team-Minispiel nach Feldfarbe (2 gegen 2, 1 gegen 3), sonst Jeder gegen jeden.
   * `kurz`: Kurzform des Spiels (`KURZFORM`, `MiniCtx.kurz`)
   */
  startMini(kind: MiniKind, teams?: MiniTeams | null, kurz?: boolean): void;
  isConnected(id: string): boolean;
  nameOf(id: string): string;
  connectedCount(): number;
  /** Vom VIP/Laptop entfernt → Züge werden übersprungen */
  isGone?(id: string): boolean;
  /** Wer gerade im Raum ist – wer davon noch nicht auf dem Brett steht, steigt zur nächsten Runde ein */
  present?(): string[];
  /** Party vorbei (nach den Bonus-Cocktails und der Rangliste) → Endstand zeigen */
  onFinish(): void;
  /** Spiele, die schon getestet sind (`GameMeta.reviewed`) – für den Pool „Getestete“ */
  reviewed?(): readonly MiniKind[];
  /** Brettstand in data/party.json sichern (Standard an; Tests schalten es aus) */
  persist?: boolean;
}

// ------------------------------------------------------------------ Brettstand speichern (data/party.json)

const dir = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(dir, '../data/party.json');

/** Gespeicherter Brettstand – wird zu Beginn jeder Runde geschrieben, damit ein Server-Neustart die Party nicht beendet. */
export interface PartySave {
  /** 1 = ohne Items (ältere Stände laden weiterhin), 2 = mit Items */
  v: 1 | 2;
  /** Brett (Themenwelt) – ältere Stände ohne Brett = Gartenfest */
  board?: BoardId;
  savedAt: number;
  maxRounds: number;
  longGames: boolean;
  round: number;
  /** Reihenfolge der Spieler (ID + Name; nach einem Neustart werden Spieler über den Namen wiedererkannt) */
  players: { id: string; name: string }[];
  pos: Record<string, number>;
  coins: Record<string, number>;
  cocktails: Record<string, number>;
  stats: Record<string, BoardStats>;
  /** Item im Inventar (ab v2) */
  items: Record<string, ItemKind | null>;
  barField: number;
  lastMini: MiniKind | null;
  /** Party 3.0 (optional, ältere Stände laden weiterhin): Zeitbudget, Pool, Favoriten, Roulette */
  budgetMin?: number | null;
  pool?: string;
  favorites?: MiniKind[];
  roulette?: boolean;
  /** Bisher verbrauchte und geplante Zeit (Zeitbudget) */
  usedMs?: number;
  planMin?: number;
  /** Schon gespielte Minispiele (das Roulette schlägt erst Neues vor) */
  played?: MiniKind[];
}

const num = (v: unknown, def = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : def);
const freshStats = (): BoardStats => ({ miniCoins: 0, red: 0, steps: 0, bought: 0 });
const isItem = (v: unknown): v is ItemKind => typeof v === 'string' && (ITEM_KINDS as string[]).includes(v);
const kinds = (v: unknown): MiniKind[] => (Array.isArray(v) ? v.filter((k): k is MiniKind => typeof k === 'string' && k in MINI_INFO) : []);

/**
 * Gespeicherten Stand prüfen und auffüllen – ältere Stände laden weiterhin (ohne Items, ohne Brett = Gartenfest);
 * Felder, die es auf dem Brett nicht gibt, werden zum Start, eine ungültige Bar zum ersten Bar-Platz. null = unbrauchbar.
 */
export function parseSave(raw: Partial<PartySave> | null | undefined): PartySave | null {
  if (!raw || (raw.v !== 1 && raw.v !== 2) || !Array.isArray(raw.players)) return null;
  const players = raw.players.filter((p) => typeof p?.id === 'string' && typeof p?.name === 'string');
  if (!players.length) return null;
  const board = isBoardId(raw.board) ? raw.board : 'garten';
  const bd = boardDef(board);
  const rec = <T,>(r: Record<string, T> | undefined, def: () => T) => Object.fromEntries(players.map((p) => [p.id, r?.[p.id] ?? def()]));
  const pos = rec(raw.pos, () => bd.start);
  for (const id of Object.keys(pos)) if (!bd.fields[num(pos[id])]) pos[id] = bd.start;
  const stats = rec(raw.stats, freshStats);
  for (const id of Object.keys(stats)) stats[id] = { ...freshStats(), ...stats[id] };
  const items = rec(raw.items, () => null as ItemKind | null);
  for (const id of Object.keys(items)) if (!isItem(items[id])) items[id] = null;
  const bar = Math.abs(Math.floor(num(raw.barField, 5)));
  return {
    v: 2,
    board,
    savedAt: num(raw.savedAt),
    maxRounds: Math.max(1, num(raw.maxRounds, 5)),
    longGames: raw.longGames === true,
    round: Math.max(1, num(raw.round, 1)),
    players,
    pos,
    coins: rec(raw.coins, () => 10),
    cocktails: rec(raw.cocktails, () => 0),
    stats,
    items,
    barField: bd.barFields.includes(bar) ? bar : bd.barFields[0],
    lastMini: typeof raw.lastMini === 'string' && raw.lastMini in MINI_INFO ? (raw.lastMini as MiniKind) : null,
    budgetMin: typeof raw.budgetMin === 'number' && raw.budgetMin > 0 ? raw.budgetMin : null,
    pool: asPartyPool(raw.pool),
    favorites: kinds(raw.favorites),
    roulette: raw.roulette !== false,
    usedMs: Math.max(0, num(raw.usedMs)),
    planMin: Math.max(0, num(raw.planMin)),
    played: kinds(raw.played),
  };
}

function readSave(): PartySave | null {
  try {
    return parseSave(JSON.parse(fs.readFileSync(FILE, 'utf8')) as Partial<PartySave>);
  } catch {
    return null; // keine (lesbare) Party gespeichert
  }
}

let saved: PartySave | null = readSave();

function writeSave(data: PartySave | null, enabled = true) {
  if (!enabled) return;
  saved = data;
  try {
    if (!data) return fs.rmSync(FILE, { force: true });
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.warn('Konnte den Brettstand nicht speichern:', e);
  }
}

/** Gespeicherte Party (für „Party fortsetzen?“ in der Lobby) */
export function partyResumeInfo(): PartyResumeInfo | null {
  if (!saved) return null;
  return { board: saved.board ?? 'garten', round: saved.round, maxRounds: saved.maxRounds, names: saved.players.map((p) => p.name), savedAt: saved.savedAt };
}

/** Gespeicherte Party auf die Spieler im Raum abbilden: gleiche ID, sonst gleicher Name. Wer fehlt, fällt raus. */
export function resumeSave(present: { id: string; name: string }[]): PartySave | null {
  if (!saved) return null;
  const free = new Map(present.map((p) => [p.id, p]));
  const map = new Map<string, string>();
  for (const p of saved.players) {
    if (!free.has(p.id)) continue;
    map.set(p.id, p.id);
    free.delete(p.id);
  }
  for (const p of saved.players) {
    if (map.has(p.id)) continue;
    const hit = [...free.values()].find((o) => o.name.toLowerCase() === p.name.toLowerCase());
    if (!hit) continue;
    map.set(p.id, hit.id);
    free.delete(hit.id);
  }
  if (!map.size) return null;
  const re = <T,>(r: Record<string, T>) => Object.fromEntries([...map].map(([from, to]) => [to, r[from]]));
  return {
    ...saved,
    players: saved.players.filter((p) => map.has(p.id)).map((p) => ({ id: map.get(p.id)!, name: p.name })),
    pos: re(saved.pos),
    coins: re(saved.coins),
    cocktails: re(saved.cocktails),
    stats: re(saved.stats),
    items: re(saved.items),
  };
}

/** Ergebniszeile eines Minispiels, wie der Raum sie ans Brett gibt */
export interface BoardMiniRow {
  playerId: string;
  place: number;
  coins: number;
}

/** Laufender Zug im Schnelldurchlauf: wird in Etappen gelaufen (bis zur Bar, zum Kiosk, zur Gabelung) */
interface Move {
  id: string;
  value: number;
  /** Noch zu laufende Felder */
  left: number;
  /** Bisher gelaufene Felder (alle Etappen) */
  path: number[];
  /** Wahl an der Gabelung (vom Handy oder Server) */
  choice: 'long' | 'short' | null;
  /** Noch kein Würfel-Popup gezeigt */
  first: boolean;
  /** An der Bar vorbeigekommen, ohne kaufen zu können */
  brokeAtBar: boolean;
  taxi: boolean;
}

/** Platzierung nach Cocktails, dann Münzen – Gleichstand = gleicher Platz (1, 1, 3 …) */
function placesOf(ids: string[], cocktails: Record<string, number>, coins: Record<string, number>): Record<string, number> {
  const sorted = [...ids].sort((a, b) => cocktails[b] - cocktails[a] || coins[b] - coins[a]);
  const out: Record<string, number> = {};
  sorted.forEach((id, i) => {
    const prev = sorted[i - 1];
    out[id] = prev !== undefined && cocktails[prev] === cocktails[id] && coins[prev] === coins[id] ? out[prev] : i + 1;
  });
  return out;
}

/**
 * Das Spielbrett im Mario-Party-Stil – auf einer der Themenwelten aus `shared/boards.ts` (Gartenfest, Hafenstadt,
 * Berghütte; Wege, Gabelung, Teleport und Ereignisse je Brett): Pro Runde würfeln alle gleichzeitig, danach laufen die Züge
 * nacheinander im Schnelldurchlauf, dann folgt ein Minispiel und die Zwischenstand-Zeremonie. Unterwegs gibt es
 * Entscheidungen am Handy: Cocktail an der Bar kaufen (Preisstaffel 10/15/20), Item am Kiosk (wechselndes Sortiment aus
 * 8 Items), Abkürzung oder langer Weg an der Gabelung, Gartenbahn zur anderen Station, Showdown-Gegner wählen, und das
 * Duell „Teilen oder Klauen“. Blitz-Felder starten ein kurzes Spiel für alle, Showdown-Felder ein 1 gegen 1 um einen
 * Cocktail; wer beim Laufen an jemandem vorbeizieht, bekommt eine Münze. Die letzten Runden zählen doppelt, das Finale
 * bringt Cocktails, am Ende gibt es Bonus-Cocktails (Minispiel-Star, Pechvogel, Wanderer), die Rangliste von hinten
 * und erst dann den Endstand.
 *
 * Kein Zeitlimit für Spieler (Marlons Wunsch: in Ruhe zocken): Würfeln, Bar, Kiosk, Gabelung, Gartenbahn,
 * Showdown-Wahl, Duell und der Start eines Blitz-Spiels warten, bis die Spieler selbst so weit sind – auch, wenn ein
 * Handy gerade weg ist (gesperrt, App gewechselt; beim Blitz für alle blockieren Offline-Handys nicht). Der Server
 * entscheidet nur, wenn der VIP/Laptop überspringt; vom VIP entfernte Spieler werden übersprungen. Die Blitz-Spiele
 * selbst haben eine feste Spieldauer.
 */
export class Board {
  state: BoardState;
  private timers = new Timers();
  private lastMini: MiniKind | null = null;
  /** Ist das angesagte Minispiel das Finale? (Sieger bekommen Cocktails) */
  private finaleNow = false;
  private closing = false;
  private move: Move | null = null;
  private askSeq = 0;
  private duelSeq = 0;
  /** Geheime Duell-Wahl (geht nur per `private` an den jeweiligen Spieler) */
  private duelPicks: Record<string, DuelPick> = {};
  /** Einstellungen der Party (Brett, Runden, Lange Spiele, Zeitbudget, Pool, Roulette) */
  private settings: PartySettings;
  /** Das Brett (Wege-Graph, Gabelung, Teleport, Namen) */
  readonly def: BoardDef;
  /** Zeitbudget: Start der Uhr (nach einem Neustart zurückgerechnet) und Ende (nach dem Finale steht sie) */
  private clockStart = Date.now();
  private clockEnd = 0;
  /** Bisher geplante Minuten (Schätzwerte der gelaufenen Abschnitte) – daraus misst der Planer das Tempo der Gruppe */
  private planMin = 0;
  /** Schon gespielte Minispiele dieser Party (Roulette schlägt erst Neues vor) */
  private played: MiniKind[] = [];
  private rouletteSeq = 0;
  /** Alle Verbundenen haben gestimmt – gleich wird aufgelöst */
  private voteClosing = false;
  // Blitz-Spiel / Showdown
  private blitzSeq = 0;
  private lastBlitz: BlitzKind | null = null;
  /** Schon ein Blitz-Spiel in dieser Runde (höchstens eins pro Runde) */
  private blitzThisRound = false;
  /** Serverzeiten: Spielbeginn, Ende der Teilphase, Signal (Schnellziehen) */
  private blitzStart = 0;
  private blitzEnd = 0;
  private blitzGo = 0;
  private blitzClosing = false;
  private fxSeq = 0;
  /** Platzierung zu Rundenbeginn (für Auf-/Absteiger in der Zwischenstand-Zeremonie) */
  private placesBefore: Record<string, number> = {};

  constructor(
    ids: string[],
    /** Runden, „Lange Spiele“ (auch Minispiele über 4 min, keine Kurzformen), Zeitbudget, Pool, Roulette */
    settings: PartySettings,
    private ctx: BoardCtx,
    /** Gespeicherten Stand fortsetzen (IDs schon auf die Spieler im Raum abgebildet, siehe resumeSave) */
    from?: PartySave,
  ) {
    this.settings = from
      ? {
          board: from.board ?? 'garten',
          rounds: from.maxRounds,
          longGames: from.longGames,
          budgetMin: from.budgetMin ?? null,
          pool: asPartyPool(from.pool),
          favorites: from.favorites ?? [],
          roulette: from.roulette !== false,
        }
      : { ...settings, favorites: [...settings.favorites] };
    this.def = boardDef(this.settings.board);
    const def = this.def;
    const maxRounds = this.settings.rounds;
    const order = from ? from.players.map((p) => p.id) : shuffle(ids);
    const each = <T,>(make: (id: string) => T) => Object.fromEntries(order.map((id) => [id, make(id)]));
    const budgetMin = this.settings.budgetMin;
    this.state = {
      board: def.id,
      round: from?.round ?? 1,
      maxRounds: from?.maxRounds ?? maxRounds,
      roulette: null,
      budget: budgetMin ? { totalMs: budgetMin * 60_000, usedMs: from?.usedMs ?? 0, tight: false } : null,
      kurzform: !this.settings.longGames,
      pool: this.settings.pool,
      order,
      turnIdx: 0,
      sub: 'roll',
      pos: from ? { ...from.pos } : each(() => def.start),
      coins: from ? { ...from.coins } : each(() => 10),
      cocktails: from ? { ...from.cocktails } : each(() => 0),
      items: each((id) => from?.items?.[id] ?? null),
      using: {},
      swapWith: {},
      fog: [],
      barField: from?.barField ?? def.barFields[0],
      lastRoll: null,
      ask: null,
      duel: null,
      blitz: null,
      standings: null,
      ranking: null,
      fx: [],
      rolls: {},
      double: false,
      timeOfDay: 0,
      stats: each((id) => ({ ...freshStats(), ...from?.stats[id] })),
      bonus: null,
      joined: [],
      message: from ? `Weiter geht's – Runde ${from.round} von ${from.maxRounds}!` : this.welcome(),
      messageSeq: 1,
      nextMini: null,
    };
    if (from) {
      this.lastMini = from.lastMini;
      this.clockStart = Date.now() - (from.usedMs ?? 0);
      this.planMin = from.planMin ?? 0;
      this.played = [...(from.played ?? [])];
    } else {
      // Erste Bar in Reichweite der ersten Würfe
      this.state.barField = def.firstBar[Math.floor(Math.random() * def.firstBar.length)];
    }
    this.beginRound();
  }

  get finished(): boolean {
    return this.state.round > this.state.maxRounds;
  }

  /** Spieler auf dem Brett, die nicht entfernt wurden */
  get active(): string[] {
    return this.state.order.filter((id) => !this.gone(id));
  }

  addCoins(id: string, delta: number) {
    this.state.coins[id] = Math.max(0, (this.state.coins[id] ?? 0) + delta);
  }

  /** Effekt fürs TV (Überholen, Windstoß, Tauschring, Gartenbahn, Jubeln/Trauern …) – der TV spielt jeden einmal ab */
  fx(kind: BoardFx['kind'], ids: string[], by?: string, n?: number) {
    const list = this.state.fx ?? (this.state.fx = []);
    list.push({ seq: ++this.fxSeq, kind, ids, ...(by ? { by } : {}), ...(n !== undefined ? { n } : {}) });
    if (list.length > 8) list.splice(0, list.length - 8);
  }

  /**
   * Ereignis: Spieler `ids` Felder zurück (Nebelhorn, Steinschlag) – beim Nebelhorn hält sich fest, wer ein Schild hat
   * (das Schild bleibt). Der TV zeigt `kind` (`horn`/`rock`) und lässt die Figuren rutschen.
   */
  pushBack(ids: string[], n: number, kind: 'horn' | 'rock', by?: string) {
    const s = this.state;
    const moved: string[] = [];
    const held: string[] = [];
    for (const o of ids) {
      if (kind === 'horn' && s.items[o] === 'schild') {
        held.push(o);
        continue;
      }
      let p = s.pos[o];
      for (let k = 0; k < n; k++) p = prevField(this.def, p);
      s.pos[o] = p;
      moved.push(o);
    }
    this.fx(kind, moved, by, n);
    if (held.length) this.fx('shield', held);
  }

  /** Ereignis Nebel: der nächste Wurf von `id` geht nur 1–3 */
  addFog(id: string) {
    const s = this.state;
    if (!(s.fog ??= []).includes(id)) s.fog = [...s.fog, id];
    this.fx('fog', [id]);
  }

  /** Geheime Infos (Duell-Wahl) für den Event `private` */
  privateFor(id: string): BoardPrivate | null {
    const d = this.state.duel;
    if (!d || (d.a !== id && d.b !== id)) return null;
    return { duelPick: this.duelPicks[id] ?? null };
  }

  /** Würfeln im Würfelfenster (jeder einmal pro Runde) */
  roll(playerId: string) {
    const s = this.state;
    if (s.sub !== 'roll' || !(playerId in s.pos) || playerId in s.rolls || this.gone(playerId)) return;
    s.rolls[playerId] = this.rollValue(playerId);
    this.ctx.onChange();
    this.checkAllRolled();
  }

  /**
   * Item vor dem Würfeln einsetzen (Doppelwürfel, Glückswürfel, Klau, Taxi, Windstoß, Tauschring) – Schild und
   * Doppelcocktail wirken von allein. Der Tauschring braucht ein Ziel (`target` = Spieler-ID).
   */
  useItem(playerId: string, target?: unknown) {
    const s = this.state;
    const item = s.items[playerId];
    if (s.sub !== 'roll' || !item || !ITEM_INFO[item].active || playerId in s.rolls || playerId in s.using || this.gone(playerId)) return;
    if (item === 'ring') {
      if (typeof target !== 'string' || target === playerId || !this.active.includes(target)) return;
      (s.swapWith ??= {})[playerId] = target;
    }
    s.using[playerId] = item;
    s.items[playerId] = null;
    if (item === 'taxi') {
      // Taxi statt Würfel: der Zug ist damit „gewürfelt“
      s.rolls[playerId] = 0;
      this.ctx.onChange();
      this.checkAllRolled();
    } else this.ctx.onChange();
  }

  /** Antwort auf eine offene Entscheidung (Bar/Gartenbahn: ja/nein, Kiosk: Item oder null, Gabelung: long/short, Showdown: Gegner-ID) */
  answer(playerId: string, seq: number, choice: unknown) {
    const a = this.state.ask;
    if (!a || a.playerId !== playerId || a.seq !== seq) return;
    if (a.kind === 'bar' || a.kind === 'bahn') this.resolveAsk(choice === true || choice === 'yes');
    else if (a.kind === 'shop') this.resolveAsk(isItem(choice) && a.offer?.includes(choice) ? choice : null);
    else if (a.kind === 'showdown') this.resolveAsk(typeof choice === 'string' && a.options?.includes(choice) ? choice : this.defaultAnswer());
    else this.resolveAsk(choice === 'short' ? 'short' : choice === 'long' ? 'long' : this.defaultAnswer());
  }

  /** Duell: geheime Wahl */
  duelPick(playerId: string, seq: number, pick: unknown) {
    const d = this.state.duel;
    if (!d || d.sub !== 'choose' || d.seq !== seq || (d.a !== playerId && d.b !== playerId) || this.duelPicks[playerId]) return;
    if (pick !== 'share' && pick !== 'steal') return;
    this.duelPicks[playerId] = pick;
    d.chosen = [...d.chosen, playerId];
    this.ctx.onChange();
    if (d.chosen.length >= 2) this.timers.later(500, () => this.revealDuel());
  }

  /** Spiele-Roulette: Stimme für einen Vorschlag (Index in `offers`) – umentscheiden geht, bis aufgelöst ist */
  vote(playerId: string, seq: number, idx: unknown) {
    const s = this.state;
    const r = s.roulette;
    if (s.sub !== 'roulette' || !r || r.seq !== seq || r.pick !== null || !(playerId in s.pos) || this.gone(playerId)) return;
    const i = Number(idx);
    if (!Number.isInteger(i) || i < 0 || i >= r.offers.length || r.votes[playerId] === i) return;
    r.votes = { ...r.votes, [playerId]: i };
    this.ctx.onChange();
    this.checkVotes();
  }

  /**
   * Blitz-Spiel / Showdown: Eingaben vom Handy. `ready` = BEREIT, `tap` = Tipp-Sturm (`n` = Tipps bisher),
   * `stop` = Stoppuhr, `draw` = Schnellziehen (`ms` = am Handy gemessene Reaktionszeit, wird auf die Serverzeit begrenzt)
   */
  blitzInput(playerId: string, seq: number, action: unknown, payload: Record<string, unknown> = {}) {
    const z = this.state.blitz;
    if (!z || z.seq !== seq || !z.ids.includes(playerId) || this.gone(playerId)) return;
    const now = Date.now();
    if (action === 'ready') {
      if (z.sub !== 'ready' || z.ready.includes(playerId)) return;
      z.ready = [...z.ready, playerId];
      this.ctx.onChange();
      return this.checkBlitzReady();
    }
    if (z.sub !== 'play') return;
    if (z.kind === 'tipp' && action === 'tap') {
      const n = Math.floor(Number(payload.n));
      if (!Number.isFinite(n) || n <= 0) return;
      const cap = Math.ceil((Math.min(now, this.blitzEnd) - this.blitzStart) / 1000 * BLITZ_FELD.TIPP_MAX_HZ) + 1;
      const v = Math.max(z.scores[playerId] ?? 0, Math.min(n, cap));
      if (v === z.scores[playerId]) return;
      z.scores = { ...z.scores, [playerId]: v };
      return this.ctx.onChange();
    }
    if (playerId in z.scores) return;
    if (z.kind === 'stopp' && action === 'stop') {
      z.scores = { ...z.scores, [playerId]: now - this.blitzStart };
    } else if (z.kind === 'reflex' && action === 'draw') {
      if (!z.go) z.scores = { ...z.scores, [playerId]: -1 };
      else {
        const server = now - this.blitzGo;
        const phone = Number(payload.ms);
        const ms = Math.round(Math.min(server, Math.max(BLITZ_FELD.MIN_REACT_MS, Number.isFinite(phone) && phone > 0 ? phone : server)));
        z.scores = { ...z.scores, [playerId]: Math.max(BLITZ_FELD.MIN_REACT_MS, ms) };
      }
    } else return;
    this.ctx.onChange();
    this.checkBlitzDone();
  }

  /** Zustand für TV/Handys – mit aktuellem Stand des Zeitbudgets und der Restzeit im Blitz-Spiel */
  view(): BoardState {
    const b = this.state.budget;
    if (b) b.usedMs = Math.round(this.usedMs() / 1000) * 1000;
    const z = this.state.blitz;
    if (z) {
      // Stoppuhr: keine Restzeit (sonst ließe sich die Zeit ausrechnen); Schnellziehen erst nach dem Signal
      const visible = z.sub === 'count' || (z.sub === 'play' && (z.kind === 'tipp' || (z.kind === 'reflex' && !!z.go)));
      z.endsIn = visible ? Math.max(0, this.blitzEnd - Date.now()) : 0;
    }
    return this.state;
  }

  /**
   * VIP/Laptop: für alle würfeln, die noch nicht gewürfelt haben – bzw. Entscheidung/Duell/Abstimmung auflösen,
   * Blitz-Spiel starten, Minispiel-Ansage, Zwischenstand und Rangliste überspringen
   */
  skippable(): SkipInfo | null {
    const s = this.state;
    if (s.sub === 'roll') return { label: 'Für alle würfeln' };
    if (s.sub === 'moving' && s.ask) return { label: `Für ${this.ctx.nameOf(s.ask.playerId)} entscheiden` };
    if (s.sub === 'moving' && s.duel?.sub === 'choose') return { label: 'Duell auflösen' };
    if (s.sub === 'moving' && s.blitz?.sub === 'ready') return { label: s.blitz.mode === 'showdown' ? 'Showdown starten' : 'Blitz-Spiel starten' };
    if (s.sub === 'roulette' && s.roulette && s.roulette.pick === null) return { label: 'Abstimmung beenden' };
    if (s.sub === 'intro' && s.nextMini) return { label: 'Minispiel starten', info: true };
    if (s.sub === 'standings') return { label: 'Weiter', info: true };
    if (s.sub === 'ranking' && s.ranking && s.ranking.shown < s.ranking.steps.length) return { label: 'Endstand zeigen' };
    return null;
  }

  skip() {
    const s = this.state;
    if (s.sub === 'roll') return this.closeWindow();
    if (s.sub === 'moving' && s.ask) return this.resolveAsk(this.defaultAnswer());
    if (s.sub === 'moving' && s.duel?.sub === 'choose') return this.revealDuel();
    if (s.sub === 'moving' && s.blitz?.sub === 'ready') return this.blitzCount();
    if (s.sub === 'roulette' && s.roulette?.pick === null) return this.resolveRoulette();
    if (s.sub === 'intro' && s.nextMini) {
      this.timers.clear();
      this.ctx.startMini(s.nextMini, s.teams, this.kurzOf(s.nextMini));
    }
    if (s.sub === 'standings') return this.nextRound();
    if (s.sub === 'ranking' && s.ranking) {
      this.timers.clear();
      s.ranking.shown = s.ranking.steps.length;
      this.ctx.onChange();
      this.timers.later(RANK_STEP_MS, () => this.finishParty());
    }
  }

  /**
   * Handy weg: das Brett wartet trotzdem (Marlon: „3 s ist zu schnell“) – weiter geht's, wenn er zurück ist oder der VIP
   * überspringt. Nur die Abstimmung im Roulette und der Start eines Blitz-Spiels für alle warten nicht auf ihn.
   */
  playerDisconnected(_id: string) {
    this.ctx.onChange();
    this.checkVotes();
    this.checkBlitzReady();
    this.checkBlitzDone();
  }

  /** Spieler entfernt: Würfelfenster wartet nicht auf ihn, seine Züge werden übersprungen */
  playerGone(id: string) {
    this.checkAllRolled();
    this.withoutPlayer(id);
    this.checkVotes();
  }

  /** Offene Entscheidung/Duell-Wahl/Blitz eines vom VIP entfernten Spielers sofort auflösen */
  private withoutPlayer(id: string) {
    const s = this.state;
    if (s.ask?.playerId === id) this.resolveAsk(this.defaultAnswer());
    const d = s.duel;
    if (d?.sub === 'choose' && (d.a === id || d.b === id) && !this.duelPicks[id]) {
      this.duelPicks[id] = 'share';
      d.chosen = [...d.chosen, id];
      this.ctx.onChange();
      if (d.chosen.length >= 2) this.timers.later(500, () => this.revealDuel());
    }
    const z = s.blitz;
    if (z && z.ids.includes(id) && z.sub !== 'done') {
      // Showdown ohne Gegner fällt aus; beim Blitz für alle spielen die anderen weiter
      if (z.mode === 'showdown') return this.cancelBlitz(`${this.ctx.nameOf(id)} ist weg – der Showdown fällt aus.`);
      this.checkBlitzReady();
      this.checkBlitzDone();
    }
  }

  /** Kurzform für dieses Spiel? (nur auf dem Brett und ohne „Lange Spiele“) */
  kurzOf(kind: MiniKind): boolean {
    return !this.settings.longGames && !!KURZFORM[kind];
  }

  /** Party-Finale: so viele Cocktails bekommen die Sieger dieses Minispiels (0 = kein Finale) */
  finaleCocktails(kind: MiniKind): number {
    return this.finaleNow && this.state.nextMini === kind ? FINALE_COCKTAILS : 0;
  }

  /**
   * Nach einem Minispiel: Münzen gutschreiben (Finale: Sieger bekommen Cocktails), dann die Zwischenstand-Zeremonie
   * und die nächste Runde – bzw. nach dem Finale Bonus-Cocktails und Rangliste.
   */
  afterMini(rows: BoardMiniRow[]) {
    const s = this.state;
    const finale = this.finaleNow ? FINALE_COCKTAILS : 0;
    const champs: string[] = [];
    for (const row of rows) {
      if (!(row.playerId in s.coins)) continue;
      this.addCoins(row.playerId, row.coins);
      s.stats[row.playerId].miniCoins += Math.max(0, row.coins);
      if (finale && row.place === 1) {
        s.cocktails[row.playerId] += finale;
        champs.push(row.playerId);
      }
    }
    this.finaleNow = false;
    s.round += 1;
    // Startspieler rotiert: wer diese Runde als Erster gelaufen ist, läuft nächste Runde als Letzter.
    // So kommt nicht immer dieselbe Person zuerst an die Bar.
    if (s.order.length > 1) s.order = [...s.order.slice(1), s.order[0]];
    s.turnIdx = 0;
    s.nextMini = null;
    if (this.finished) {
      this.say(champs.length ? `Finale gewonnen: ${champs.map((id) => this.ctx.nameOf(id)).join(', ')} – je ${finale} Cocktails!` : 'Die Party ist vorbei!');
      return this.startBonus();
    }
    this.startStandings();
  }

  dispose() {
    this.timers.clear();
  }

  // ---------------------------------------------------------------- Runde: Würfelfenster → Schnelldurchlauf

  private gone(id: string) {
    return !!this.ctx.isGone?.(id);
  }

  /** Augenzahl (Glückswürfel 1–3, Doppelwürfel 2×) – im Nebel (Berghütte) zählt jeder Würfel nur 1–3, danach ist er weg */
  private rollValue(id: string) {
    const s = this.state;
    const fog = !!s.fog?.includes(id);
    if (fog) s.fog = s.fog!.filter((o) => o !== id);
    const d3 = () => 1 + Math.floor(Math.random() * 3);
    const die = () => (fog ? d3() : 1 + Math.floor(Math.random() * 6));
    const use = s.using[id];
    if (use === 'gluck') return d3();
    return use === 'dice2' ? die() + die() : die();
  }

  private beginRound() {
    const s = this.state;
    this.timers.clear();
    this.closing = false;
    this.move = null;
    s.ask = null;
    s.duel = null;
    s.blitz = null;
    s.roulette = null;
    s.standings = null;
    s.using = {};
    s.swapWith = {};
    this.duelPicks = {};
    this.voteClosing = false;
    this.blitzThisRound = false;
    s.joined = this.addLatecomers();
    s.sub = 'roll';
    s.rolls = {};
    s.turnIdx = 0;
    s.teams = null;
    s.double = s.maxRounds >= 3 && s.round > s.maxRounds - DOUBLE_ROUNDS;
    s.timeOfDay = this.dayTime();
    this.placesBefore = placesOf(this.active, s.cocktails, s.coins);
    if (s.double) this.say(`${s.message} ${s.round === s.maxRounds ? 'Letzte Runde' : 'Endspurt'}: Blaue und rote Felder zählen doppelt!`);
    if (s.joined.length) {
      const names = s.joined.map((id) => this.ctx.nameOf(id)).join(', ');
      this.say(`${s.message} ${names} ${s.joined.length > 1 ? 'steigen' : 'steigt'} mit ${s.coins[s.joined[0]]} Münzen ein!`);
    }
    this.persist();
    // Kein Zeitlimit: es geht weiter, sobald alle Verbundenen gewürfelt haben (oder der VIP „Für alle würfeln“ drückt)
    this.ctx.onChange();
    this.checkAllRolled();
  }

  /** Nachzügler: Wer im Raum ist, aber noch nicht auf dem Brett steht, steigt am Start mit dem Median der Münzen ein */
  private addLatecomers(): string[] {
    const s = this.state;
    const late = (this.ctx.present?.() ?? []).filter((id) => !(id in s.pos) && !this.gone(id));
    if (!late.length) return [];
    const coins = this.active.map((id) => s.coins[id]).sort((a, b) => a - b);
    const mid = coins.length >> 1;
    const median = !coins.length ? 10 : coins.length % 2 ? coins[mid] : Math.round((coins[mid - 1] + coins[mid]) / 2);
    for (const id of late) {
      s.order.push(id);
      s.pos[id] = this.def.start;
      s.coins[id] = median;
      s.cocktails[id] = 0;
      s.items[id] = null;
      s.stats[id] = freshStats();
    }
    return late;
  }

  /** Haben alle auf dem Brett gewürfelt (auch wer gerade kein Handy hat – auf den wird gewartet)? → kurz danach weiter */
  private checkAllRolled() {
    const s = this.state;
    if (s.sub !== 'roll' || this.closing) return;
    if (this.active.some((id) => !(id in s.rolls))) return;
    this.closing = true;
    this.timers.later(700, () => this.closeWindow());
  }

  /** Würfeln vorbei: Für alle, die (weil der VIP überspringt) nicht gewürfelt haben, würfelt der Server – dann laufen die Züge nacheinander */
  private closeWindow() {
    const s = this.state;
    if (s.sub !== 'roll') return;
    this.timers.clear();
    for (const id of this.active) if (!(id in s.rolls)) s.rolls[id] = this.rollValue(id);
    s.sub = 'moving';
    s.turnIdx = -1;
    this.nextMove();
  }

  private nextMove() {
    const s = this.state;
    this.move = null;
    s.ask = null;
    s.duel = null;
    s.blitz = null;
    s.turnIdx += 1;
    while (s.turnIdx < s.order.length && (this.gone(s.order[s.turnIdx]) || !(s.order[s.turnIdx] in s.rolls))) s.turnIdx += 1;
    if (s.turnIdx >= s.order.length) {
      s.turnIdx = s.order.length - 1;
      this.ctx.onChange();
      this.timers.later(900, () => this.intro());
      return;
    }
    const id = s.order[s.turnIdx];
    const value = s.rolls[id];
    const using = s.using[id];
    this.move = { id, value, left: value, path: [], choice: null, first: true, brokeAtBar: false, taxi: using === 'taxi' };
    // Items mit Wirkung vor dem Laufen: erst der Streich (Klau, Windstoß, Tauschring), dann laufen
    if (using === 'klau' || using === 'wind' || using === 'ring') {
      if (using === 'klau') this.klau(id);
      else if (using === 'wind') this.wind(id);
      else this.swap(id, s.swapWith?.[id]);
      this.ctx.onChange();
      this.timers.later(using === 'klau' ? EVENT_PAUSE_MS : SHIFT_MS + EVENT_PAUSE_MS, () => this.segment());
      return;
    }
    this.segment();
  }

  /** Cocktail vom Führenden klauen – hat niemand einen, gibt es Münzen aus der Bank */
  private klau(id: string) {
    const s = this.state;
    const name = this.ctx.nameOf(id);
    const victims = this.active.filter((o) => o !== id && s.cocktails[o] > 0).sort((a, b) => s.cocktails[b] - s.cocktails[a] || s.coins[b] - s.coins[a]);
    if (!victims.length) {
      this.addCoins(id, KLAU_COINS);
      return this.say(`${name} schickt den Papagei los – aber niemand hat einen Cocktail. Trostpreis: +${KLAU_COINS} Münzen!`);
    }
    const v = victims[0];
    s.cocktails[v] -= 1;
    const got = this.gainCocktail(id, 1);
    this.fx('sad', [v]);
    this.say(`${name}s Papagei klaut ${this.ctx.nameOf(v)} einen Cocktail!${got > 1 ? ' Doppelcocktail: +2!' : ''}`);
  }

  /** Windstoß: alle anderen 1–3 Felder zurück (wer ein Schild hat, bleibt stehen – das Schild ist dann weg) */
  private wind(id: string) {
    const s = this.state;
    const n = 1 + Math.floor(Math.random() * 3);
    const blown: string[] = [];
    const held: string[] = [];
    for (const o of this.active) {
      if (o === id) continue;
      if (s.items[o] === 'schild') {
        s.items[o] = null;
        held.push(o);
        continue;
      }
      let p = s.pos[o];
      for (let k = 0; k < n; k++) p = prevField(this.def, p);
      s.pos[o] = p;
      blown.push(o);
    }
    this.fx('wind', blown, id, n);
    if (held.length) this.fx('shield', held);
    const shield = held.length ? ` ${held.map((o) => this.ctx.nameOf(o)).join(', ')} ${held.length > 1 ? 'halten' : 'hält'} sich am Schild fest.` : '';
    this.say(`💨 Windstoß von ${this.ctx.nameOf(id)}: alle anderen ${n} ${n === 1 ? 'Feld' : 'Felder'} zurück!${shield}`);
  }

  /** Tauschring: Platz tauschen (wurde das Ziel inzwischen entfernt, passiert nichts) */
  private swap(id: string, target: string | undefined) {
    const s = this.state;
    if (!target || !this.active.includes(target)) return this.say(`${this.ctx.nameOf(id)}s Tauschring findet niemanden.`);
    [s.pos[id], s.pos[target]] = [s.pos[target], s.pos[id]];
    this.fx('swap', [target], id);
    this.say(`💍 ${this.ctx.nameOf(id)} tauscht den Platz mit ${this.ctx.nameOf(target)}!`);
  }

  /** Cocktail bekommen (Bar, Showdown, Papagei) – mit Doppelcocktail im Rucksack zählt er doppelt. Liefert die Anzahl. */
  private gainCocktail(id: string, n: number): number {
    const s = this.state;
    if (s.items[id] === 'doppel') {
      s.items[id] = null;
      n += 1;
      this.fx('doppel', [id]);
    }
    s.cocktails[id] += n;
    return n;
  }

  /**
   * Eine Etappe des Zugs laufen: bis zur Gabelung (Wahl), zur Bar oder zum Kiosk (Kauf-Frage) oder bis zum Ziel.
   * Danach fragt das Handy bzw. `land()` wertet das Zielfeld aus.
   */
  private segment() {
    const s = this.state;
    const m = this.move!;
    const path: number[] = [];
    let stop: BoardAsk['kind'] | null = null;
    let cur = m.path.length ? m.path[m.path.length - 1] : s.pos[m.id];
    if (m.taxi && m.first) {
      path.push(s.barField);
      m.left = 0;
      if (s.coins[m.id] >= this.price(m.id)) stop = 'bar';
      else m.brokeAtBar = true;
    }
    while (m.left > 0) {
      const nexts = this.def.fields[cur].next;
      let nxt = nexts[0];
      if (nexts.length > 1) {
        if (!m.choice) {
          stop = 'fork';
          break;
        }
        nxt = m.choice === 'short' ? nexts[1] : nexts[0];
        m.choice = null;
      }
      path.push(nxt);
      cur = nxt;
      m.left -= 1;
      if (nxt === s.barField) {
        if (s.coins[m.id] >= this.price(m.id)) {
          stop = 'bar';
          break;
        }
        m.brokeAtBar = true;
      } else if (this.def.types[nxt] === 'shop' && !s.items[m.id] && s.coins[m.id] >= ITEM_MIN_PRICE) {
        stop = 'shop';
        break;
      }
    }
    m.path.push(...path);
    const go = () => (stop ? this.ask(stop) : this.land());
    if (!path.length) return go();
    const kind = m.taxi && m.first ? 'taxi' : m.first ? 'roll' : 'cont';
    s.lastRoll = { seq: (s.lastRoll?.seq ?? 0) + 1, playerId: m.id, value: m.value, path, kind };
    m.first = false;
    this.ctx.onChange();
    this.timers.later(kind === 'taxi' ? TAXI_MS : (kind === 'roll' ? MOVE_LEAD_MS : 0) + path.length * STEP_MS, go);
  }

  private price(id: string) {
    return cocktailPrice(this.state.stats[id]?.bought ?? 0);
  }

  // ---------------------------------------------------------------- Entscheidungen am Handy

  private ask(kind: BoardAsk['kind']) {
    const s = this.state;
    const m = this.move!;
    const name = this.ctx.nameOf(m.id);
    const a: BoardAsk = { seq: ++this.askSeq, playerId: m.id, kind };
    if (kind === 'bar') {
      a.price = this.price(m.id);
      this.say(`${name} steht an der Bar – Cocktail für ${a.price} Münzen?`);
    } else if (kind === 'shop') {
      // Wechselndes Sortiment: bis zu KIOSK_OFFER bezahlbare Items, nach Preis sortiert
      const can = ITEM_KINDS.filter((k) => ITEM_INFO[k].price <= s.coins[m.id]);
      const pick = new Set(shuffle(can).slice(0, KIOSK_OFFER));
      a.offer = can.filter((k) => pick.has(k));
      this.say(`${name} stöbert am Kiosk …`);
    } else if (kind === 'bahn') {
      a.price = BAHN_PRICE;
      a.to = bahnPartner(this.def, s.pos[m.id]);
      this.say(`${name} an der ${this.def.teleport.name}: für ${BAHN_PRICE} Münzen zur anderen Station?`);
    } else if (kind === 'showdown') {
      a.options = this.active.filter((o) => o !== m.id);
      this.say(`Showdown! ${name} wählt einen Gegner – es geht um einen Cocktail.`);
    } else {
      a.barOnLong = this.def.fork.long.includes(s.barField);
      this.say(`${name} an der Gabelung: ${this.def.fork.question}`);
    }
    s.ask = a;
    this.ctx.onChange();
    // Kein Zeitlimit: gewartet wird, bis der Spieler antwortet (auch ohne Handy) – nur per VIP/Laptop wählt der Server
  }

  /** Was der Server wählt, wenn der VIP/Laptop überspringt (oder der Spieler entfernt wurde) */
  private defaultAnswer(): unknown {
    const s = this.state;
    const a = s.ask;
    if (!a) return null;
    if (a.kind === 'bar') return true;
    if (a.kind === 'shop') return null;
    if (a.kind === 'bahn') {
      // Fahren, wenn die Bar von der anderen Station aus näher ist
      const here = fieldSteps(this.def, s.pos[a.playerId], s.barField);
      const there = fieldSteps(this.def, a.to ?? s.pos[a.playerId], s.barField);
      return there >= 0 && (here < 0 || there < here);
    }
    if (a.kind === 'showdown') return this.leaderOf(a.options ?? []);
    // Gabelung: zur Bar, wenn sie am langen Weg steht und der Cocktail bezahlbar ist, sonst Zufall
    if (a.barOnLong && s.coins[a.playerId] >= this.price(a.playerId)) return 'long';
    return Math.random() < 0.5 ? 'long' : 'short';
  }

  /** Der Führende unter `ids` (Cocktails, dann Münzen) – Verbundene zuerst */
  private leaderOf(ids: string[]): string | null {
    const s = this.state;
    const sorted = [...ids].sort((a, b) => Number(this.ctx.isConnected(b)) - Number(this.ctx.isConnected(a)) || s.cocktails[b] - s.cocktails[a] || s.coins[b] - s.coins[a]);
    return sorted[0] ?? null;
  }

  private resolveAsk(choice: unknown) {
    const s = this.state;
    const a = s.ask;
    const m = this.move;
    if (!a || !m) return;
    this.timers.clear();
    s.ask = null;
    const name = this.ctx.nameOf(m.id);
    if (a.kind === 'bahn') return this.resolveBahn(choice === true, a.to ?? bahnPartner(this.def, s.pos[m.id]));
    if (a.kind === 'showdown') {
      const opp = typeof choice === 'string' && this.active.includes(choice) && choice !== m.id ? choice : this.leaderOf(this.active.filter((o) => o !== m.id));
      if (!opp) {
        this.say(`${name} findet niemanden für den Showdown.`);
        this.ctx.onChange();
        return this.timers.later(PAUSE_MS, () => this.nextMove());
      }
      return this.startBlitz('showdown', m.id, [m.id, opp]);
    }
    let pause = EVENT_PAUSE_MS;
    if (a.kind === 'bar') {
      const price = a.price ?? this.price(m.id);
      if (choice === true && s.coins[m.id] >= price) {
        this.addCoins(m.id, -price);
        const got = this.gainCocktail(m.id, 1);
        s.stats[m.id].bought += 1;
        this.fx('cheer', [m.id]);
        this.say(got > 1 ? `${name} kauft einen Cocktail – Doppelcocktail: +2!` : `${name} kauft einen Cocktail für ${price} Münzen!`);
        this.moveBar();
      } else this.say(`${name} spart lieber – kein Cocktail.`);
    } else if (a.kind === 'shop') {
      if (isItem(choice) && !s.items[m.id] && s.coins[m.id] >= ITEM_INFO[choice].price) {
        this.addCoins(m.id, -ITEM_INFO[choice].price);
        s.items[m.id] = choice;
        this.say(`${name} kauft: ${ITEM_INFO[choice].icon} ${ITEM_INFO[choice].title}!`);
      } else {
        this.say(`${name} kauft nichts.`);
        pause = PAUSE_MS;
      }
    } else {
      m.choice = choice === 'short' ? 'short' : 'long';
      this.say(`${name} ${m.choice === 'short' ? this.def.fork.shortSay : this.def.fork.longSay}`);
      pause = 350;
    }
    this.ctx.onChange();
    this.timers.later(pause, () => this.segment());
  }

  /** Teleport (Gartenbahn, Fähre, Seilbahn): zahlen und zur anderen Station fahren (dort passiert nichts weiter) – oder stehen bleiben */
  private resolveBahn(ride: boolean, to: number) {
    const s = this.state;
    const m = this.move!;
    const name = this.ctx.nameOf(m.id);
    if (!ride || s.coins[m.id] < BAHN_PRICE) {
      this.say(`${name} bleibt lieber zu Fuß.`);
      this.ctx.onChange();
      return this.timers.later(PAUSE_MS, () => this.nextMove());
    }
    this.addCoins(m.id, -BAHN_PRICE);
    this.fx('bahn', [m.id], m.id);
    s.lastRoll = { seq: (s.lastRoll?.seq ?? 0) + 1, playerId: m.id, value: 0, path: [to], kind: 'bahn' };
    this.say(`${this.def.teleport.icon} ${name} fährt mit der ${this.def.teleport.name}!`);
    this.ctx.onChange();
    this.timers.later(BAHN_MS, () => {
      s.pos[m.id] = to;
      this.ctx.onChange();
      this.timers.later(PAUSE_MS, () => this.nextMove());
    });
  }

  // ---------------------------------------------------------------- Zielfeld

  /** Überhol-Bonus: an wem man beim Laufen vorbeizieht (Felder unterwegs, nicht Start und Ziel) – je 1 Münze, höchstens 3 */
  private overtake(id: string, path: number[]): string[] {
    const s = this.state;
    const passed = new Set(path.slice(0, -1));
    const who = this.active.filter((o) => o !== id && passed.has(s.pos[o])).slice(0, OVERTAKE.MAX);
    if (!who.length) return [];
    this.addCoins(id, who.length * OVERTAKE.COINS);
    this.fx('overtake', who, id, who.length * OVERTAKE.COINS);
    return who;
  }

  private land() {
    const s = this.state;
    const m = this.move!;
    const id = m.id;
    const name = this.ctx.nameOf(id);
    const msgs: string[] = [];
    let slow = false;
    s.stats[id].steps += m.taxi ? 0 : m.path.length;
    if (m.brokeAtBar) msgs.push(`${name} kommt an der Bar vorbei, hat aber keine ${this.price(id)} Münzen.`);
    const passed = m.taxi ? [] : this.overtake(id, m.path);
    if (passed.length) msgs.push(`Überholt: ${passed.map((o) => this.ctx.nameOf(o)).join(', ')} (+${passed.length * OVERTAKE.COINS})`);

    if (m.path.length) s.pos[id] = m.path[m.path.length - 1];
    const field = this.def.fields[s.pos[id]];
    const mult = s.double ? 2 : 1;
    const shield = s.items[id] === 'schild';
    const flush = () => {
      this.say(msgs.join(' '));
      this.ctx.onChange();
    };
    if (field.type === 'blue' || field.type === 'start' || field.type === 'shop') {
      this.addCoins(id, FIELD_COINS.blue * mult);
      msgs.push(`${name}: +${FIELD_COINS.blue * mult} Münzen`);
    } else if (field.type === 'red') {
      if (shield) {
        s.items[id] = null;
        this.fx('shield', [id]);
        msgs.push(`${name} ist geschützt – das rote Feld prallt ab!`);
        slow = true;
      } else {
        this.addCoins(id, FIELD_COINS.red * mult);
        s.stats[id].red += 1;
        this.fx('sad', [id]);
        msgs.push(`${name}: ${FIELD_COINS.red * mult} Münzen`);
      }
    } else if (field.type === 'event') {
      slow = true;
      const events = BOARD_EVENTS[this.def.id];
      const ev = events[Math.floor(Math.random() * events.length)];
      if (ev.bad && shield) {
        s.items[id] = null;
        this.fx('shield', [id]);
        msgs.push(`Pech-Ereignis – aber ${name} ist geschützt. Nichts passiert!`);
      } else {
        const before = s.coins[id];
        ev.apply(this, id);
        if (s.coins[id] > before) this.fx('cheer', [id]);
        else if (s.coins[id] < before) this.fx('sad', [id]);
        msgs.push(ev.text(name));
      }
    } else if (field.type === 'duel') {
      const opp = this.pickOpponent(id);
      if (opp) {
        msgs.push(`${name} fordert ${this.ctx.nameOf(opp)} zum Duell: Teilen oder Klauen?`);
        flush();
        return this.timers.later(EVENT_PAUSE_MS, () => this.startDuel(id, opp));
      }
      msgs.push(`${name} findet niemanden fürs Duell.`);
    } else if (field.type === 'blitz') {
      // Höchstens ein Blitz-Spiel pro Runde (sonst wird die Brett-Phase zu lang)
      if (!this.blitzThisRound && this.active.length >= 2) {
        this.blitzThisRound = true;
        msgs.push(`⚡ ${name} löst ein Blitz-Spiel aus!`);
        flush();
        return this.timers.later(EVENT_PAUSE_MS, () => this.startBlitz('blitz', id, [...this.active]));
      }
      this.addCoins(id, BLITZ_SPENT_COINS);
      msgs.push(`${name}: Der Blitz hat diese Runde schon eingeschlagen – +${BLITZ_SPENT_COINS} Münzen`);
    } else if (field.type === 'showdown') {
      if (this.active.length >= 2) {
        msgs.push(`${name} landet auf dem Showdown-Feld!`);
        flush();
        return this.timers.later(PAUSE_MS, () => this.ask('showdown'));
      }
      msgs.push(`${name} findet niemanden für den Showdown.`);
    } else if (field.type === 'bahn') {
      if (s.coins[id] >= BAHN_PRICE) {
        msgs.push(`${name} steht an der ${this.def.teleport.name}.`);
        flush();
        return this.timers.later(PAUSE_MS, () => this.ask('bahn'));
      }
      msgs.push(`${name} hat keine ${BAHN_PRICE} Münzen für die ${this.def.teleport.name}.`);
    }
    this.say(msgs.join(' '));
    this.ctx.onChange();
    this.timers.later(slow ? EVENT_PAUSE_MS : PAUSE_MS, () => this.nextMove());
  }

  // ---------------------------------------------------------------- Duell „Teilen oder Klauen“

  /** Gegner: meist der Führende (Cocktails, dann Münzen), sonst jemand Zufälliges */
  private pickOpponent(id: string): string | null {
    const s = this.state;
    const others = this.active.filter((o) => o !== id);
    if (!others.length) return null;
    const sorted = [...others].sort((a, b) => s.cocktails[b] - s.cocktails[a] || s.coins[b] - s.coins[a]);
    return Math.random() < 0.65 ? sorted[0] : others[Math.floor(Math.random() * others.length)];
  }

  private startDuel(a: string, b: string) {
    const s = this.state;
    this.duelPicks = {};
    s.duel = { seq: ++this.duelSeq, a, b, pot: DUEL_POT, sub: 'choose', chosen: [] };
    this.say(`Duell um ${DUEL_POT} Münzen: ${this.ctx.nameOf(a)} gegen ${this.ctx.nameOf(b)} – beide wählen geheim!`);
    this.ctx.onChange();
    // Kein Zeitlimit: aufgedeckt wird, wenn beide gewählt haben – auch ohne Handy wird gewartet; der VIP kann auflösen (fehlende Wahl = Teilen)
  }

  /** Beide haben gewählt (oder der VIP löst auf): Karten aufdecken – der TV dreht sie nacheinander um */
  private revealDuel() {
    const s = this.state;
    const d = s.duel;
    if (!d || d.sub !== 'choose') return;
    this.timers.clear();
    const picks: Record<string, DuelPick> = { [d.a]: this.duelPicks[d.a] ?? 'share', [d.b]: this.duelPicks[d.b] ?? 'share' };
    d.sub = 'reveal';
    d.picks = picks;
    d.chosen = [d.a, d.b];
    this.say('Die Karten werden aufgedeckt …');
    this.ctx.onChange();
    this.timers.later(DUEL_REVEAL_MS, () => this.finishDuel());
  }

  private finishDuel() {
    const s = this.state;
    const d = s.duel;
    if (!d || d.sub !== 'reveal' || !d.picks) return;
    const na = this.ctx.nameOf(d.a), nb = this.ctx.nameOf(d.b);
    const pa = d.picks[d.a], pb = d.picks[d.b];
    if (pa === 'share' && pb === 'share') {
      this.addCoins(d.a, d.pot / 2);
      this.addCoins(d.b, d.pot / 2);
      this.fx('cheer', [d.a, d.b]);
      d.result = `Beide teilen: je ${d.pot / 2} Münzen!`;
    } else if (pa === 'steal' && pb === 'steal') {
      this.addCoins(d.a, -DUEL_PENALTY);
      this.addCoins(d.b, -DUEL_PENALTY);
      this.fx('sad', [d.a, d.b]);
      d.result = `Beide klauen – der Pott ist weg, und beide zahlen ${DUEL_PENALTY} Münzen Strafe!`;
    } else {
      const thief = pa === 'steal' ? d.a : d.b;
      this.addCoins(thief, d.pot);
      this.fx('cheer', [thief]);
      this.fx('sad', [thief === d.a ? d.b : d.a]);
      d.result = `${thief === d.a ? na : nb} klaut – und kassiert alle ${d.pot} Münzen!`;
    }
    d.sub = 'done';
    this.say(d.result);
    this.ctx.onChange();
    this.timers.later(DUEL_DONE_MS, () => this.nextMove());
  }

  // ---------------------------------------------------------------- Blitz-Spiel (für alle) und Showdown (1 gegen 1)

  /** Blitz-Spiel ansagen: erst BEREIT am Handy (kein Zeitlimit), dann Countdown, Spiel, Auflösung */
  private startBlitz(mode: BoardBlitz['mode'], by: string, ids: string[]) {
    const s = this.state;
    this.timers.clear();
    const pool = BLITZ_SPIEL_KINDS.filter((k) => k !== this.lastBlitz);
    const kind = pool[Math.floor(Math.random() * pool.length)];
    this.lastBlitz = kind;
    this.blitzClosing = false;
    this.blitzStart = 0;
    this.blitzEnd = 0;
    this.blitzGo = 0;
    s.blitz = { seq: ++this.blitzSeq, kind, mode, by, ids, sub: 'ready', ready: [], endsIn: 0, scores: {} };
    const info = BLITZ_SPIELE[kind];
    this.say(
      mode === 'showdown'
        ? `Showdown: ${this.ctx.nameOf(ids[0])} gegen ${this.ctx.nameOf(ids[1])} – ${info.icon} ${info.title}! Es geht um einen Cocktail.`
        : `⚡ Blitz-Spiel für alle: ${info.icon} ${info.title}!`,
    );
    this.ctx.onChange();
    this.checkBlitzReady();
  }

  /**
   * Bereit? Blitz für alle: alle Verbundenen (Offline-Handys blockieren nicht – sie spielen eben nicht mit).
   * Showdown: beide – auch ohne Handy wird gewartet (der VIP kann starten).
   */
  private checkBlitzReady() {
    const z = this.state.blitz;
    if (!z || z.sub !== 'ready' || this.blitzClosing) return;
    const need = z.ids.filter((id) => !this.gone(id) && (z.mode === 'showdown' || this.ctx.isConnected(id)));
    if (!need.length || need.some((id) => !z.ready.includes(id))) return;
    this.blitzClosing = true;
    this.timers.later(500, () => this.blitzCount());
  }

  private blitzCount() {
    const z = this.state.blitz;
    if (!z || z.sub !== 'ready') return;
    this.timers.clear();
    this.blitzClosing = false;
    z.sub = 'count';
    this.blitzEnd = Date.now() + BLITZ_COUNT_MS;
    this.ctx.onChange();
    this.timers.later(BLITZ_COUNT_MS, () => this.blitzPlay());
  }

  private blitzPlay() {
    const z = this.state.blitz;
    if (!z || z.sub !== 'count') return;
    const now = Date.now();
    z.sub = 'play';
    z.scores = {};
    this.blitzStart = now;
    if (z.kind === 'reflex') {
      // Signal zufällig – erst dann ist die Restzeit sichtbar (sonst ließe sich das Signal ausrechnen)
      this.blitzGo = now + BLITZ_FELD.REFLEX_GO_MIN + Math.random() * (BLITZ_FELD.REFLEX_GO_MAX - BLITZ_FELD.REFLEX_GO_MIN);
      this.blitzEnd = this.blitzGo + BLITZ_FELD.REFLEX_AFTER_MS;
      z.go = false;
      this.timers.later(this.blitzGo - now, () => {
        if (this.state.blitz !== z || z.sub !== 'play') return;
        z.go = true;
        this.ctx.onChange();
        this.checkBlitzDone();
      });
    } else this.blitzEnd = now + BLITZ_SPIELE[z.kind].playMs;
    this.ctx.onChange();
    // Tipp-Sturm: die letzten Tipps vom Handy brauchen einen Moment übers WLAN
    this.timers.later(this.blitzEnd - now + (z.kind === 'tipp' ? 350 : 0), () => this.finishBlitz());
  }

  /** Stoppuhr/Schnellziehen: alle Verbundenen haben gedrückt (oder Fehlstart) → kurz danach auflösen */
  private checkBlitzDone() {
    const z = this.state.blitz;
    if (!z || z.sub !== 'play' || z.kind === 'tipp' || this.blitzClosing) return;
    const need = z.ids.filter((id) => !this.gone(id) && this.ctx.isConnected(id));
    if (need.some((id) => !(id in z.scores))) return;
    // Schnellziehen: vor dem Signal erst auflösen, wenn wirklich alle einen Fehlstart haben
    if (z.kind === 'reflex' && !z.go && need.some((id) => z.scores[id] !== -1)) return;
    this.blitzClosing = true;
    this.timers.clear();
    this.timers.later(500, () => this.finishBlitz());
  }

  /** Auflösen: Plätze, Münzen (Blitz) bzw. Cocktail/Münzen für den Sieger (Showdown) – dann geht der Zug weiter */
  private finishBlitz() {
    const s = this.state;
    const z = s.blitz;
    if (!z || z.sub !== 'play') return;
    this.timers.clear();
    this.blitzClosing = false;
    const ids = z.ids.filter((id) => !this.gone(id));
    const places = blitzPlaces(z.kind, ids, z.scores);
    z.places = places;
    z.coins = {};
    if (z.mode === 'blitz') {
      places.forEach((group, gi) => {
        const c = BLITZ_COINS[gi] ?? 0;
        for (const id of group) {
          if (!c) continue;
          z.coins![id] = c;
          this.addCoins(id, c);
        }
      });
      const top = places[0] ?? [];
      if (top.length) this.fx('cheer', top);
      z.result = top.length ? `${top.map((id) => this.ctx.nameOf(id)).join(' & ')} ${top.length > 1 ? 'gewinnen' : 'gewinnt'} den Blitz (+${BLITZ_COINS[0]})!` : 'Niemand hat getroffen – keine Münzen.';
      z.winner = top.length === 1 ? top[0] : null;
    } else {
      const [a, b] = z.ids;
      const winner = places[0]?.length === 1 ? places[0][0] : null;
      z.winner = winner;
      if (!winner) z.result = 'Unentschieden – keiner gewinnt etwas.';
      else {
        const loser = winner === a ? b : a;
        const wn = this.ctx.nameOf(winner), ln = this.ctx.nameOf(loser);
        if (s.cocktails[loser] > 0) {
          s.cocktails[loser] -= 1;
          const got = this.gainCocktail(winner, 1);
          z.result = `${wn} gewinnt und nimmt ${ln} einen Cocktail ab!${got > 1 ? ' Doppelcocktail: +2!' : ''}`;
        } else {
          const pay = Math.min(SHOWDOWN_COINS, s.coins[loser]);
          this.addCoins(loser, -pay);
          this.addCoins(winner, pay);
          z.coins = { [winner]: pay };
          z.result = pay ? `${wn} gewinnt – ${ln} hat keinen Cocktail und zahlt ${pay} Münzen!` : `${wn} gewinnt – aber bei ${ln} ist nichts zu holen.`;
        }
        this.fx('cheer', [winner]);
        this.fx('sad', [loser]);
      }
    }
    z.sub = 'done';
    this.say(z.result ?? '');
    this.ctx.onChange();
    this.timers.later(BLITZ_DONE_MS, () => this.nextMove());
  }

  /** Blitz/Showdown fällt aus (z. B. Gegner entfernt) – der Zug geht weiter */
  private cancelBlitz(msg: string) {
    this.timers.clear();
    this.blitzClosing = false;
    this.state.blitz = null;
    this.say(msg);
    this.ctx.onChange();
    this.timers.later(PAUSE_MS, () => this.nextMove());
  }

  // ---------------------------------------------------------------- Minispiel-Ansage

  /** 0 = Morgen … 0.8 = Sonnenuntergang (letzte Runde) … 1 = Nacht (Finale, Bonus) */
  private dayTime() {
    const s = this.state;
    if (s.round > s.maxRounds) return 1;
    if (s.maxRounds <= 1) return 0.8;
    return Math.round(((0.8 * (s.round - 1)) / (s.maxRounds - 1)) * 100) / 100;
  }

  /**
   * Brett-Phase vorbei → nächstes Minispiel: Finale (Mord/Verräter) in der letzten Runde, sonst Kandidaten aus dem Pool
   * (Spielerzahl, Länge, Zeitbudget – `server/partyplan.ts`), ggf. als Team-Spiel nach Feldfarbe, und dann das
   * Spiele-Roulette (drei Vorschläge, alle stimmen ab) bzw. ohne Roulette direkt per Zufall.
   * Zum Testen: `BRETT_SPIELE=sekt,sumo` beschränkt die normalen Minispiele (das Finale bleibt).
   */
  private intro() {
    const s = this.state;
    this.move = null;
    s.ask = null;
    s.duel = null;
    s.blitz = null;
    const n = this.ctx.connectedCount();
    this.planMin += PARTY_PLAN.boardMin(n, this.def.planExtraMin);
    const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
    // Finale: eines der Versteckte-Rollen-Spiele (Mord oder Verräter)
    const finales = FINALE_KINDS.filter((k) => fitsPlayers(k, n));
    if (s.round === s.maxRounds && finales.length > 0) return this.announce(pick(finales), null, { finale: true });
    // Was passt noch? Spielerzahl, Länge (ohne „Lange Spiele“ höchstens mittel), Pool, Zeitbudget
    const maxMin = miniBudget({
      budgetMin: this.settings.budgetMin,
      usedMin: this.usedMs() / 60_000,
      plannedMin: this.planMin,
      round: s.round,
      maxRounds: s.maxRounds,
      n,
      finale: finales.length > 0,
      boardExtra: this.def.planExtraMin,
    });
    const input = { n, settings: this.settings, reviewed: this.ctx.reviewed?.() ?? [], last: this.lastMini, maxMin };
    let { kinds, tight } = boardCandidates(input);
    // Fallback, falls zu wenige übrig sind (z. B. nach Entfernen von Spielern)
    if (!kinds.length) ({ kinds, tight } = boardCandidates({ ...input, last: null }));
    if (!kinds.length) kinds = ['sprint'];
    const only = (process.env.BRETT_SPIELE ?? '').split(',').map((k) => k.trim()).filter((k): k is MiniKind => k in MINI_INFO && fitsPlayers(k as MiniKind, n));
    if (only.length) kinds = only;
    if (s.budget) s.budget.tight = tight;
    // Team-Minispiel nach Feldfarbe (Rot gegen Blau): nur Spiele, die zu den Teamgrößen passen – mit Roulette mindestens zwei zur Wahl
    let teams = Math.random() >= BOARD_TEAM_CHANCE ? null : this.teamsByField();
    const teamPool = teams ? teamCandidates(kinds, teams.A.length === teams.B.length) : [];
    if (teamPool.length < (this.settings.roulette ? 2 : 1)) teams = null;
    const pool = teams ? teamPool : kinds;
    const offers = rouletteOffers(pool, this.played);
    if (this.settings.roulette && offers.length >= 2) return this.startRoulette(offers, teams);
    this.announce(offers[0] ?? pick(pool), teams);
  }

  /** Spiele-Roulette: drei Vorschläge – kein Zeitlimit, fertig, wenn alle Verbundenen gestimmt haben (oder VIP/Laptop beenden) */
  private startRoulette(offers: MiniKind[], teams: MiniTeams | null) {
    const s = this.state;
    s.sub = 'roulette';
    s.teams = teams;
    s.nextMini = null;
    s.roulette = { seq: ++this.rouletteSeq, offers, votes: {}, pick: null };
    this.voteClosing = false;
    this.say(teams ? `${teams.label} nach Feldfarbe – welches Team-Spiel? Stimmt am Handy ab!` : 'Spiele-Roulette: Welches Minispiel? Stimmt am Handy ab!');
    this.ctx.onChange();
    this.checkVotes();
  }

  /** Haben alle Verbundenen gestimmt? Wer gerade kein Handy hat, blockiert die Abstimmung nicht (seine Stimme fehlt dann). */
  private checkVotes() {
    const s = this.state;
    const r = s.roulette;
    if (s.sub !== 'roulette' || !r || r.pick !== null || this.voteClosing) return;
    const voters = this.active.filter((id) => this.ctx.isConnected(id));
    if (!voters.length || voters.some((id) => !(id in r.votes))) return;
    this.voteClosing = true;
    this.timers.later(ROULETTE_CLOSE_MS, () => this.resolveRoulette());
  }

  /** Auszählen (Gleichstand per Los), dann dreht das Rad am TV bis zum Sieger – danach die Ansage */
  private resolveRoulette() {
    const s = this.state;
    const r = s.roulette;
    if (s.sub !== 'roulette' || !r || r.pick !== null) return;
    this.timers.clear();
    this.voteClosing = false;
    const votes = Object.fromEntries(Object.entries(r.votes).filter(([id]) => !this.gone(id)));
    const { pick, tied } = tallyVotes(r.offers.length, votes);
    r.pick = pick;
    if (tied.length > 1) r.tied = tied;
    const none = !Object.keys(votes).length;
    this.say(none ? 'Keine Stimmen – das Los entscheidet …' : tied.length > 1 ? 'Gleichstand – das Los entscheidet …' : 'Das Rad dreht sich …');
    this.ctx.onChange();
    const kind = r.offers[pick];
    this.timers.later(ROULETTE_SPIN_MS, () => this.announce(kind, s.teams ?? null, { roulette: true }));
  }

  /** Minispiel ansagen (TV-Karte), danach startet es – die Ansage kann der VIP überspringen */
  private announce(kind: MiniKind, teams: MiniTeams | null, o: { finale?: boolean; roulette?: boolean } = {}) {
    const s = this.state;
    const kurz = this.kurzOf(kind);
    this.lastMini = kind;
    this.played.push(kind);
    this.finaleNow = !!o.finale;
    this.planMin += PARTY_PLAN.AROUND_MIN + (o.finale ? PARTY_PLAN.FINALE_MIN : boardMinutes(kind, kurz));
    s.sub = 'intro';
    s.nextMini = kind;
    s.teams = teams;
    if (o.finale) s.timeOfDay = 1;
    const label = `${miniLabel(kind)}${kurz ? ` (Kurzform: ${KURZFORM[kind]!.desc})` : ''}`;
    this.say(
      o.finale
        ? `FINALE: ${miniLabel(kind)}! Die Sieger bekommen ${FINALE_COCKTAILS} Cocktails.`
        : teams && !o.roulette
          ? `${teams.label} nach Feldfarbe – rote Felder als ${TEAM_INFO.A.name}, blaue als ${TEAM_INFO.B.name}: ${label}!`
          : teams
            ? `${label}! Rote Felder als ${TEAM_INFO.A.name}, blaue als ${TEAM_INFO.B.name}.`
            : `Minispiel: ${label}!`,
    );
    this.ctx.onChange();
    this.timers.later(o.roulette ? ROULETTE_INTRO_MS : INTRO_MS, () => this.ctx.startMini(kind, teams, kurz));
  }

  /**
   * Teams nach Feldfarbe (Mario-Party-Prinzip): Rot = Team Gelb (A), Blau/Start = Team Blau (B), auf einem neutralen Feld
   * (Ereignis, Kiosk, Duell, Blitz, Showdown, Gartenbahn) kommt man in die kleinere Seite (bei Gleichstand per Los). Null,
   * wenn weniger als 4 Spieler auf dem Brett stehen oder eine Seite leer bliebe – dann wie bisher Jeder gegen jeden.
   */
  teamsByField(): MiniTeams | null {
    const s = this.state;
    const ids = this.active;
    if (ids.length < 4) return null;
    const A: string[] = [];
    const B: string[] = [];
    const undecided: string[] = [];
    for (const id of ids) {
      const t = this.def.types[s.pos[id]];
      if (t === 'red') A.push(id);
      else if (t === 'blue' || t === 'start') B.push(id);
      else undecided.push(id); // neutrale Felder: kleinere Seite
    }
    for (const id of shuffle(undecided)) (A.length < B.length || (A.length === B.length && Math.random() < 0.5) ? A : B).push(id);
    if (!A.length || !B.length) return null;
    return { A, B, label: teamLabel(A.length, B.length) };
  }

  // ---------------------------------------------------------------- Zwischenstand-Zeremonie nach jeder Runde

  /** Podest mit Cocktails/Münzen, Auf-/Absteiger seit Rundenbeginn – kurz, dann die nächste Runde (VIP: „Weiter“) */
  private startStandings() {
    const s = this.state;
    this.timers.clear();
    const ids = this.active;
    const now = placesOf(ids, s.cocktails, s.coins);
    // Vorher alle gleichauf (z. B. Runde 1: alle 10 Münzen) → keine Pfeile
    const before = this.placesBefore;
    const flat = new Set(Object.values(before)).size <= 1;
    s.standings = {
      round: s.round - 1,
      rows: ids
        .map((id) => ({ id, place: now[id], prev: flat || before[id] === undefined ? null : before[id], cocktails: s.cocktails[id], coins: s.coins[id] }))
        .sort((a, b) => a.place - b.place || s.order.indexOf(a.id) - s.order.indexOf(b.id)),
    };
    s.sub = 'standings';
    s.ask = null;
    s.duel = null;
    s.blitz = null;
    s.rolls = {};
    const lead = s.standings.rows.filter((r) => r.place === 1).map((r) => this.ctx.nameOf(r.id));
    this.say(`Zwischenstand nach Runde ${s.round - 1}: ${lead.join(' & ')} ${lead.length > 1 ? 'führen' : 'führt'}!`);
    this.ctx.onChange();
    this.timers.later(STANDINGS_MS, () => this.nextRound());
  }

  private nextRound() {
    const s = this.state;
    if (s.sub !== 'standings') return;
    this.say(`Runde ${s.round} von ${s.maxRounds}!`);
    this.beginRound();
  }

  // ---------------------------------------------------------------- Bonus-Cocktails und Rangliste am Ende

  /**
   * Die drei Bonus-Karten. Gleichstand beim Bestwert: der Cocktail geht an den, der in der Wertung (Cocktails, dann Münzen)
   * am weitesten hinten liegt – Aufholhilfe; steht auch das gleich, entscheidet die aktuelle Startreihenfolge.
   * `tied` nennt alle mit dem Bestwert, damit der TV den Gleichstand zeigen kann.
   */
  private awards(): BoardAward[] {
    const s = this.state;
    const ids = this.active;
    const behind = (a: string, b: string) => s.cocktails[a] - s.cocktails[b] || s.coins[a] - s.coins[b] || s.order.indexOf(a) - s.order.indexOf(b);
    const make = (key: BoardAward['key'], title: string, desc: string, unit: string, val: (st: BoardStats) => number): BoardAward | null => {
      const max = Math.max(0, ...ids.map((id) => val(s.stats[id])));
      if (max <= 0) return null;
      const tied = ids.filter((id) => val(s.stats[id]) === max);
      const winner = [...tied].sort(behind)[0];
      return { key, title, desc, unit, value: max, winners: [winner], tied: tied.length > 1 ? tied : undefined };
    };
    return [
      make('star', 'Minispiel-Star', 'Meiste Münzen aus Minispielen', 'Münzen', (st) => st.miniCoins),
      make('pech', 'Pechvogel', 'Am öftesten auf Rot gelandet', 'rote Felder', (st) => st.red),
      make('wander', 'Wanderer', 'Die meisten Felder gelaufen', 'Felder', (st) => st.steps),
    ].filter((a): a is BoardAward => !!a);
  }

  /** Nach dem Finale: drei Bonus-Karten nacheinander (Trommelwirbel → Gewinner, je +1 Cocktail), dann die Rangliste */
  private startBonus() {
    const s = this.state;
    this.timers.clear();
    s.sub = 'bonus';
    s.timeOfDay = 1;
    s.rolls = {};
    s.ask = null;
    s.duel = null;
    s.blitz = null;
    s.bonus = { awards: this.awards(), shown: 0, revealed: false };
    // Die Party ist durch – nichts mehr fortzusetzen
    writeSave(null, this.ctx.persist !== false);
    this.ctx.onChange();
    this.timers.later(2400, () => this.bonusStep());
  }

  private bonusStep() {
    const s = this.state;
    const b = s.bonus!;
    if (b.shown > 0 && !b.revealed) {
      b.revealed = true;
      const a = b.awards[b.shown - 1];
      for (const id of a.winners) s.cocktails[id] += 1;
      this.say(`${a.title}: ${a.winners.map((id) => this.ctx.nameOf(id)).join(', ')} – +1 Cocktail!`);
      this.ctx.onChange();
      this.timers.later(BONUS_SHOW_MS, () => this.bonusStep());
    } else if (b.shown < b.awards.length) {
      b.shown += 1;
      b.revealed = false;
      this.say(`Bonus-Cocktail: ${b.awards[b.shown - 1].title} …`);
      this.ctx.onChange();
      this.timers.later(BONUS_DRUM_MS, () => this.bonusStep());
    } else this.startRanking();
  }

  /** Großes Finale: Rangliste von hinten – erst alle ab Platz 5 zusammen, dann 4, 3, 2 und der Sieger mit Fanfare */
  private startRanking() {
    const s = this.state;
    this.timers.clear();
    const ids = this.active;
    const places = placesOf(ids, s.cocktails, s.coins);
    const rows = ids.map((id) => ({ id, place: places[id], cocktails: s.cocktails[id], coins: s.coins[id] })).sort((a, b) => a.place - b.place);
    const steps: string[][] = [];
    const rest = rows.filter((r) => r.place > 4).map((r) => r.id).reverse();
    if (rest.length) steps.push(rest);
    for (const p of [...new Set(rows.map((r) => r.place).filter((p) => p <= 4))].sort((a, b) => b - a)) steps.push(rows.filter((r) => r.place === p).map((r) => r.id));
    s.ranking = { rows, steps, shown: 0 };
    s.sub = 'ranking';
    s.bonus = null;
    this.say('Und jetzt: die Rangliste!');
    this.ctx.onChange();
    this.timers.later(RANK_FIRST_MS, () => this.rankStep());
  }

  private rankStep() {
    const s = this.state;
    const r = s.ranking;
    if (!r || s.sub !== 'ranking') return;
    if (r.shown >= r.steps.length) return this.finishParty();
    r.shown += 1;
    const step = r.steps[r.shown - 1];
    const place = r.rows.find((row) => row.id === step[0])?.place ?? 0;
    const names = step.map((id) => this.ctx.nameOf(id)).join(', ');
    this.say(place === 1 ? `Party-Champion: ${names}!` : place > 4 ? `Ab Platz 5: ${names}` : `Platz ${place}: ${names}`);
    this.ctx.onChange();
    this.timers.later(r.shown >= r.steps.length ? RANK_LAST_MS : RANK_STEP_MS, () => this.rankStep());
  }

  private finishParty() {
    this.timers.clear();
    // Zeitbudget: die Uhr bleibt beim Endstand stehen
    this.clockEnd = Date.now();
    this.ctx.onFinish();
  }

  // ---------------------------------------------------------------- Helfer

  /** Begrüßung: Kurzparty mit Zeitbudget bzw. große Party, dazu der Pool */
  private welcome(): string {
    const set = this.settings;
    const pool = set.pool !== 'alle' ? ` Minispiele: ${PARTY_POOLS.find((p) => p.id === set.pool)?.label ?? set.pool}.` : '';
    const plan = set.budgetMin ? ` Kurzparty: ${set.rounds} Runden in ca. ${set.budgetMin} Minuten.` : ` ${set.rounds} Runden.`;
    return `${this.def.welcome}${plan}${pool} Alle starten mit 10 Münzen.`;
  }

  /** Verbrauchte Zeit der Party (ms) – steht nach dem Finale */
  private usedMs(): number {
    const now = this.clockEnd ? Math.min(Date.now(), this.clockEnd) : Date.now();
    return Math.max(0, now - this.clockStart);
  }

  /** Brettstand zu Rundenbeginn sichern (data/party.json) */
  private persist() {
    const s = this.state;
    writeSave({
      v: 2,
      board: this.def.id,
      savedAt: Date.now(),
      maxRounds: s.maxRounds,
      longGames: this.settings.longGames,
      round: s.round,
      players: this.active.map((id) => ({ id, name: this.ctx.nameOf(id) })),
      pos: s.pos,
      coins: s.coins,
      cocktails: s.cocktails,
      stats: s.stats,
      items: s.items,
      barField: s.barField,
      lastMini: this.lastMini,
      budgetMin: this.settings.budgetMin,
      pool: this.settings.pool,
      favorites: this.settings.favorites,
      roulette: this.settings.roulette,
      usedMs: this.usedMs(),
      planMin: this.planMin,
      played: this.played,
    }, this.ctx.persist !== false);
  }

  /** Bar wandert nach einem Kauf auf ein anderes blaues Feld des Rundwegs – der lange Weg ist doppelt so wahrscheinlich */
  private moveBar() {
    const taken = new Set(Object.values(this.state.pos));
    const bars = this.def.barFields;
    const free = bars.filter((i) => i !== this.state.barField && !taken.has(i));
    const pool = free.length ? free : bars.filter((i) => i !== this.state.barField);
    const weighted = pool.flatMap((i) => (this.def.fork.long.includes(i) ? [i, i] : [i]));
    this.state.barField = weighted[Math.floor(Math.random() * weighted.length)] ?? bars[0];
  }

  private say(msg: string) {
    this.state.message = msg;
    this.state.messageSeq += 1;
  }
}
