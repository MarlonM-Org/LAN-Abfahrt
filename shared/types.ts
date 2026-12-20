import type { PropType } from './verstecken';

import type { GrillState } from './grill';
import type { DartsState } from './darts';
import type { AfbState } from './autoball';
import type { KbState } from './kopfball';
import type { WolfPrivate, WolfState } from './werwolf';
import type { WrPrivate, WrState } from './wolfrunde';
import type { WbPrivate, WbState } from './werbinich';
import type { LexPrivate, LexState } from './lexikon';
import type { KingsState } from './kingscup';
import type { WpistoleState } from './wpistole';
import type { AngelnState } from './angeln';
import type { KofferState } from './koffer';
import type { WackelPhone, WackelPrivate, WackelState } from './wackel';
import type { SkiState } from './skisprung';
import type { TepState } from './teppich';
import type { KugelState } from './kugel';
import type { BandState } from './band';
import type { SuessPhone, SuessPrivate, SuessState } from './suess';
import type { UmzugState } from './umzug';
import type { SektState } from './sekt';
import type { MalerPrivate, MalerState } from './maler';
import type { UbootPrivate, UbootState } from './uboot';
import type { AuktionPrivate, AuktionState } from './auktion';
import type { DracheState } from './drache';
import type { StirnPrivate, StirnState } from './stirn';
import type { GcPrivate, GcState } from './geheimcode';
import type { EntPrivate, EntState } from './entschaerfer';
import type { BlitzState } from './blitz';
import type { KfState } from './kartoffel';
import type { KletterPhone, KletterPrivate, KletterState } from './kletter';

export interface Look {
  skin: number;
  hair: number;
  hairStyle: number;
  shirt: number;
  /** 0 = kein Bart */
  beard: number;
  /**
   * Accessoires (Indizes in `HATS`/`EYEWEAR`/`MARKS`/`JEWELS`/`OUTFITS`, `shared/avatar.ts`): optional, fehlend = 0 =
   * nichts bzw. das bisherige T-Shirt – alte Looks (localStorage, Profile, Bots) bleiben gültig. Texturschlüssel immer
   * über `lookKey()` bauen, nie aus Einzel-Feldern.
   */
  hat?: number;
  eyes?: number;
  /** Gesichts-Deko (Nasenring, Tattoo …) – nicht `face`, das ist der Gesichtsausdruck der Pose */
  mark?: number;
  jewel?: number;
  outfit?: number;
}

export interface PlayerPublic {
  id: string;
  name: string;
  look: Look;
  /** Spielerfarbe des Abends (Index in `PLAYER_COLORS`, `shared/players.ts`) – bleibt, solange der Spieler im Raum ist */
  color: number;
  connected: boolean;
  isVip: boolean;
  /** Offline: seit wie vielen ms (Stand dieses Snapshots) */
  offlineMs?: number;
  /** Vom VIP/Laptop entfernt – bleibt nur bis zur Lobby sichtbar, damit laufende Spiele nicht stolpern */
  removed?: boolean;
  /** Testspieler */
  bot?: boolean;
  /** Macht gerade die Handy-Übung für neue Gäste (Onboarding, `player:onboarding`, nur in der Lobby) – TV zeigt „🎓 übt noch“ */
  onboarding?: boolean;
}

export type Team = 'A' | 'B';

export interface Point {
  x: number;
  y: number;
}

export type MiniKind =
  | 'flunky' | 'wwe' | 'sprint' | 'murder'
  | 'descent' | 'rhythm' | 'wrap' | 'stars'
  | 'nhie' | 'hilo' | 'bomb' | 'kingscup'
  | 'sup' | 'tidy'
  | 'flieger' | 'kurve' | 'arena'
  | 'bowling'
  | 'sekt'
  | 'enten'
  | 'ttt'
  | 'verstecken'
  | 'parcours'
  | 'kart'
  | 'turm'
  | 'igel'
  | 'smash'
  | 'stillepost'
  | 'fangen'
  | 'geist'
  | 'grill'
  | 'boule'
  | 'sumo'
  | 'kopfball'
  | 'kopfkorb'
  | 'tourist'
  | 'sprueche'
  | 'bogen'
  | 'darts'
  | 'golf'
  | 'autoball'
  | 'werwolf'
  | 'wolfrunde'
  | 'spion'
  | 'pixel'
  | 'wpistole'
  | 'zauber'
  | 'angeln'
  | 'koffer'
  | 'suess'
  | 'umzug'
  | 'wackel'
  | 'funk'
  | 'schaetz'
  | 'lieder'
  | 'maexchen'
  | 'werwars'
  | 'lexikon'
  | 'skisprung'
  | 'teppich'
  | 'kugel'
  | 'band'
  | 'maler'
  | 'uboot'
  | 'auktion'
  | 'drache'
  | 'stirn'
  | 'geheimcode'
  | 'entschaerfer'
  | 'blitz'
  | 'kartoffel'
  | 'kletter'
  | 'werbinich';

export type GameMode = 'party' | 'date' | 'drink' | 'arcade' | 'turnier';

// ------------------------------------------------------------------ Flunkyball

export interface ThrowResult {
  seq: number;
  throwerId: string;
  team: Team;
  from: Point;
  to: Point;
  hit: boolean;
  /** Flasche beim Wurf */
  bottle: Point;
  /** Richtung inkl. Wurf-Abweichung (rad, + = TV unten), Kraft 0 … 1, Wind beim Wurf */
  aim: number;
  power: number;
  wind: number;
  /** Abweichung von der Flasche (px, Werfersicht): along + = dahinter, lat + = am TV unten */
  along: number;
  lat: number;
}

/** aim → flight → (chug → reset) → aim … → over */
export type FlunkySub = 'aim' | 'flight' | 'chug' | 'reset' | 'over';

export interface FlunkyState {
  teams: Record<Team, string[]>;
  /** Restbier pro Spieler, 100 = volle Flasche, 0 = ausgetrunken */
  beer: Record<string, number>;
  turnTeam: Team;
  throwerId: string;
  sub: FlunkySub;
  /** -1 … 1, positiv = Wind treibt den Ball am TV nach unten */
  wind: number;
  runnerId: string | null;
  runProgress: number;
  winner: Team | null;
  lastThrow: ThrowResult | null;
  /** Wurfpunkt des aktuellen Werfers (jeder Wurf woanders in der Wurfzone) */
  spot: Point;
  /** Flasche – nach jedem Treffer etwas versetzt wieder aufgestellt */
  bottle: Point;
  /** Zielpfeil des Werfers (rad, 0 = geradeaus, + = am TV nach unten) – live vom Handy */
  aim: number;
  /** Runde 1 … rounds (jedes Team wirft einmal pro Runde); > rounds = Verlängerung */
  round: number;
  rounds: number;
  throws: Record<Team, number>;
  hits: Record<Team, number>;
  /** Trinken: bis hierhin darf jeder Trinker in diesem Treffer trinken (Schluck-Limit) */
  sipFloor: Record<string, number>;
  /** Wie das Spiel ausging: ausgetrunken, nach Runden mehr getrunken, Unentschieden, Team weg */
  reason: 'empty' | 'rounds' | 'draw' | 'forfeit' | null;
}

// ------------------------------------------------------------------ Wer würde eher …?

export interface WweState {
  round: number;
  rounds: number;
  question: string;
  sub: 'question' | 'reveal' | 'over';
  /** Restzeit in ms (zum Zeitpunkt des Snapshots) */
  endsIn: number;
  /** Wer schon abgestimmt hat (ohne Ziel – bleibt geheim bis zur Auflösung) */
  voted: string[];
  /** voter → gewählter Spieler, nur in "reveal" */
  votes: Record<string, string> | null;
  tally: Record<string, number> | null;
  points: Record<string, number>;
  /** Trinkspiel-Variante: wer meistgewählt ist, trinkt */
  drinking: boolean;
  /** Schlücke dieser Runde (nur in "reveal") */
  sips: Record<string, number> | null;
}

// ------------------------------------------------------------------ Trinkspiel: Ich hab noch nie

export interface NhieState {
  round: number;
  rounds: number;
  statement: string;
  sub: 'question' | 'reveal' | 'over';
  endsIn: number;
  answered: string[];
  /** Wer es schon getan hat (nur in "reveal") */
  have: string[] | null;
  sips: Record<string, number>;
}

// ------------------------------------------------------------------ Trinkspiel: Busfahrer (MiniKind `hilo`)

/** Zustand und Regeln in `shared/busfahrer.ts` */
export type HiloState = import('./busfahrer').BusState;

// ------------------------------------------------------------------ Trinkspiel: Tick-Tack-Bumm

export interface BombState {
  round: number;
  rounds: number;
  sub: 'pass' | 'boom' | 'over';
  category: string;
  holder: string;
  passes: number;
  passSeq: number;
  sips: Record<string, number>;
}

// ------------------------------------------------------------------ Liegestuhl-Sprint

export interface SprintState {
  round: number;
  rounds: number;
  /** wait = Nacht (nicht tippen!), go = JETZT, reveal = Rundenergebnis */
  sub: 'wait' | 'go' | 'reveal' | 'over';
  goSeq: number;
  /** Reaktionszeit in ms, 'early' = Fehlstart, null = (noch) nicht getippt */
  times: Record<string, number | 'early' | null>;
  points: Record<string, number>;
}

// ------------------------------------------------------------------ Mord im Herrenhaus

export type MurderSub = 'roles' | 'tasks' | 'meeting' | 'vote' | 'ejected' | 'over';

export interface MurderState {
  sub: MurderSub;
  endsIn: number;
  phaseNo: number;
  alive: Record<string, boolean>;
  /** Anzahl lebender Spieler pro Raum (ohne Namen!) */
  roomCounts: number[];
  taskProgress: number;
  taskTarget: number;
  /** Tote, die in dieser Besprechung bekannt gegeben werden */
  deaths: string[];
  reporter: string | null;
  voted: string[];
  voteTally: Record<string, number> | null;
  ejected: string | null;
  ejectedWasMurderer: boolean | null;
  winner: 'murderer' | 'urlauber' | null;
  winReason: string | null;
  /** Erst bei "over" sichtbar */
  murderers: string[] | null;
  /** Zählt hoch, wenn irgendwo ein Schrei zu hören ist */
  screamSeq: number;
}

/** Nur an den jeweiligen Spieler geschickt */
export interface MurderPrivate {
  role: 'murderer' | 'urlauber';
  partners: string[];
  alive: boolean;
  room: number | null;
  taskTaps: number;
  doneRooms: number[];
  killTarget: string | null;
  bodyHere: boolean;
  myVote: string | null;
}

// ------------------------------------------------------------------ Wer ist der Tourist?

export type TourSub = 'intro' | 'play' | 'vote' | 'reveal' | 'over';

export type TourOutcome = 'guess-right' | 'guess-wrong' | 'caught' | 'wrong-accuse' | 'timeout';

/** Öffentlicher Zustand – enthält den Ort erst in der Auflösung, Rollen nie */
export interface TourState {
  sub: TourSub;
  round: number;
  rounds: number;
  /** Zeit bis zum Ende der aktuellen Phase (ms) */
  endsIn: number;
  /** Restzeit der Fragerunde (pausiert während einer Anklage) */
  roundLeft: number;
  roundMs: number;
  /** Zählt jede Phase hoch (für Countdown/Screen-Keys) */
  phaseNo: number;
  points: Record<string, number>;
  touristCount: number;
  /** Wer gerade fragen darf */
  asker: string | null;
  /** Letzte Frage: „from fragt to“ */
  lastAsk: { from: string; to: string } | null;
  askSeq: number;
  /** Wer in dieser Runde schon angeklagt hat */
  accusers: string[];
  vote: {
    accuser: string;
    accused: string;
    voted: string[];
    /** erst nach der Abstimmung gesetzt */
    yes: number | null;
    no: number | null;
    passed: boolean | null;
  } | null;
  reveal: {
    location: string;
    touristen: string[];
    outcome: TourOutcome;
    accuser: string | null;
    accused: string | null;
    guesser: string | null;
    guess: string | null;
    gains: Record<string, number>;
  } | null;
}

export interface TourPrivate {
  round: number;
  tourist: boolean;
  /** Nur für Einheimische */
  location: string | null;
  role: string | null;
  myVote: boolean | null;
}

// ------------------------------------------------------------------ Date Night: Abstieg

export interface DescentRunner {
  s: number;
  /** Restliche Sprungzeit in ms (0 = am Boden) */
  jumpLeft: number;
  stunned: boolean;
  hits: number;
  finished: boolean;
}

export interface DescentState {
  sub: 'countdown' | 'run' | 'over';
  endsIn: number;
  length: number;
  runners: Record<string, DescentRunner>;
  stones: { id: number; s: number }[];
  obstacles: { s: number; type: 'bottle' | 'pigeon' | 'puddle' }[];
}

// ------------------------------------------------------------------ Date Night: Gespräch (Rhythmus) – Zustand in shared/rhythmus.ts

import type { RhythmState } from './rhythmus';
export type { RhythmState };

// ------------------------------------------------------------------ Date Night: Wrap

export interface WrapPlayer {
  step: number;
  mistakes: number;
  done: boolean;
  doneMs: number | null;
  /** Reihenfolge der Zutaten auf dem Rad */
  wheel: string[];
  speed: number;
  lastGrab: { item: string; ok: boolean; seq: number } | null;
}

export interface WrapState {
  sub: 'build' | 'over';
  endsIn: number;
  recipe: string[];
  players: Record<string, WrapPlayer>;
  /** Für wen baut wer? */
  forWhom: Record<string, string>;
}

// ------------------------------------------------------------------ Date Night: Sternbilder

export interface StarsState {
  sub: 'draw' | 'done' | 'over';
  endsIn: number;
  round: number;
  rounds: number;
  name: string;
  hint: string;
  stars: { id: number; x: number; y: number; big: boolean }[];
  edges: [number, number][];
  found: [number, number][];
  /** Anzahl Linien im aktuellen Sternbild */
  edgeTotal: number;
  wrong: number;
  completed: number;
  lastWrong: { a: number; b: number; seq: number } | null;
}

// ------------------------------------------------------------------ Controller-Spiele: SUP

export interface SupBoard {
  id: number;
  /** Mitglieder: [links, rechts] – bei Solo dieselbe ID zweimal */
  left: string;
  right: string;
  x: number;
  y: number;
  heading: number;
  balance: number;
  fallen: boolean;
  finished: boolean;
  finishMs: number | null;
  strokes: { left: number; right: number };
  color: number;
}

export interface SupState {
  sub: 'countdown' | 'race' | 'over';
  endsIn: number;
  length: number;
  boards: SupBoard[];
  /** `gone`: Pfahl/Treibholz wurde gerammt und ist weg (Steine bleiben immer liegen) */
  obstacles: { x: number; y: number; r: number; type: 'buoy' | 'rock' | 'jelly'; gone?: boolean }[];
}

// ------------------------------------------------------------------ Controller-Spiele: Aufräumen

export interface TidyPlayer {
  x: number;
  y: number;
  /** Blickrichtung = Richtung des Besens (rad, 0 = nach rechts, dreht weich zur Stick-Richtung) */
  a: number;
  team: Team;
  /** Figur nach links/rechts gespiegelt (folgt `a`, mit etwas Spiel, damit sie beim Hoch-/Runterlaufen nicht flattert) */
  dir: 1 | -1;
  moving: boolean;
  /** Sprint läuft gerade */
  dash?: boolean;
  /** ms bis SPRINT wieder geht */
  dashLeft: number;
}

export interface TidyState {
  sub: 'countdown' | 'play' | 'over';
  /** Serverzeit des Physik-Takts zu diesem Stand (TV interpoliert damit, `SnapBuffer`) */
  t: number;
  endsIn: number;
  players: Record<string, TidyPlayer>;
  /** Herumliegende Sachen – die Art steckt in der id (`tidyItemType()` in shared/games.ts) */
  items: { id: number; x: number; y: number }[];
  baskets: { team: Team; x: number; y: number; r: number }[];
  score: Record<Team, number>;
  /** Kurzer Jubel, wenn ein Teil im Korb landet */
  lastScore: { team: Team; type: string; seq: number } | null;
}

// ------------------------------------------------------------------ Chaos-Cockpit (flieger)

export type FliegerControlType = 'button' | 'toggle' | 'switch' | 'tap';

/** Ein Bedienelement im Cockpit eines Spielers */
export interface FliegerControl {
  id: string;
  name: string;
  type: FliegerControlType;
  /** Beschriftung der Stellungen (Schalter: z. B. Aus / Mild / Galaktisch, Kippschalter: AUS / AN) */
  labels: string[];
  /** Aktuelle Stellung (Kippschalter 0/1, Schalter Index) */
  value: number;
}

export interface FliegerState {
  /** intro = neues Cockpit ansehen, fly = Anweisungen, cleared = Etappe geschafft (an der Station angedockt) */
  sub: 'intro' | 'fly' | 'cleared' | 'crash' | 'arrived';
  endsIn: number;
  /** Aktuelle Etappe (0-basiert): von route[stage] nach route[stage + 1] */
  stage: number;
  route: string[];
  progress: number;
  target: number;
  /** Treibstoff 0–100 */
  fuel: number;
  /** Ausgeführte Anweisungen pro Spieler */
  done: Record<string, number>;
  /** Laufschrift auf dem TV (nur erledigte Aktionen, nie offene Anweisungen) */
  ticker: { text: string; ok: boolean; seq: number } | null;
  okCount: number;
  missCount: number;
}

/** Nur an den jeweiligen Spieler geschickt */
export interface FliegerPrivate {
  panel: FliegerControl[];
  order: { text: string; endsIn: number; totalMs: number; seq: number; taps: string | null } | null;
  feedback: { ok: boolean; text: string; seq: number } | null;
  /** Nur für Bots: was auf dem eigenen Panel gerade gebraucht wird */
  botHints?: { c: string; v: number; taps: number }[];
}

// ------------------------------------------------------------------ Controller-Spiele: Kurven-Duell

export type KurvePower = 'turbo' | 'slow';

export interface KurveHead {
  x: number;
  y: number;
  /** Fahrtrichtung in Radiant */
  a: number;
  /** aktuelle Geschwindigkeit (px/s) – zum Glätten auf dem TV */
  v: number;
  alive: boolean;
  /** Spurfarbe: Index in `PLAYER_COLORS` (= Spielerfarbe des Abends, `shared/players.ts`) */
  color: number;
  score: number;
  /** Gerade in einer Lücke (Kopf zieht keine Spur) */
  gap: boolean;
  /** Aktive Power-ups (bei 'slow': man wird gerade ausgebremst) */
  fx: KurvePower[];
  /**
   * Nur das Ende der Spur (die letzten KURVE.TAIL Punkte), flach als [x, y, pen, x, y, pen, …].
   * pen = 1: Linie vom vorigen Punkt bis hierher zeichnen, 0 = Lücke/Sprung.
   * trailStart = Index des ersten Punkts im Gesamtverlauf dieser Runde – TV und Bots hängen daran an.
   */
  trailStart: number;
  trail: number[];
}

export interface KurveState {
  sub: 'countdown' | 'play' | 'roundEnd' | 'over';
  round: number;
  rounds: number;
  endsIn: number;
  /** Sturm: Runde dauert schon lange → alle werden schneller */
  storm: boolean;
  players: Record<string, KurveHead>;
  powerups: { id: number; x: number; y: number; type: KurvePower }[];
  /** Ausgeschiedene dieser Runde (für Effekte auf dem TV) */
  deaths: { id: string; x: number; y: number; seq: number }[];
  pickup: { id: string; type: KurvePower; x: number; y: number; seq: number } | null;
  roundWinner: string | null;
  /** Zuschauer-Ebene: Lebende, Rundensieger, Wetten (siehe shared/spectator.ts) */
  spectator?: import('./spectator').SpectatorInfo;
}

// ------------------------------------------------------------------ Controller-Spiele: Bomben-Arena

export interface ArenaPlayer {
  /** Position in Kacheln (Mitte einer Kachel = ganze Zahl) */
  x: number;
  y: number;
  alive: boolean;
  dir: 'u' | 'd' | 'l' | 'r';
  moving: boolean;
  /** Power-ups: max. gleichzeitige Bomben, Reichweite, Tempo-Stufe */
  bombs: number;
  range: number;
  speed: number;
  wins: number;
  kills: number;
  /** Verbindung weg (Gnadenfrist): eingefroren + unverwundbar, TV zeigt die Figur halbtransparent */
  away?: boolean;
}

export interface ArenaState {
  sub: 'countdown' | 'play' | 'roundOver' | 'over';
  /** Serverzeit (Date.now()) dieses Standes – Wiedergabe-Uhr am TV (`client/host/interp.ts`) */
  t: number;
  /** countdown: bis zum Start · play: bis zum Endspurt (0 = Wände rücken zu) · roundOver: bis zur nächsten Runde */
  endsIn: number;
  round: number;
  winRounds: number;
  /** Feldgröße in Kacheln inkl. Rand (hängt von der Spielerzahl ab, steht pro Spiel fest – `ARENA_SIZES`) */
  cols: number;
  rows: number;
  /** cols × rows Zeichen, siehe ArenaCell in shared/arena.ts */
  grid: string;
  /** Endspurt: Anzahl bereits gefallener Pressblöcke (Index in `arenaGeo(cols, rows).flood`) */
  flood: number;
  floodActive: boolean;
  bombs: { id: number; x: number; y: number; fuse: number; owner: string; range: number }[];
  flames: { x: number; y: number; k: 'c' | 'h' | 'v' }[];
  items: { x: number; y: number; t: 'bomb' | 'range' | 'speed' }[];
  players: Record<string, ArenaPlayer>;
  /** Nur in roundOver/over: Rundensieger (null = Unentschieden) */
  roundWinner: string | null;
  /** Zuschauer-Ebene: Lebende, Rundensieger, Wetten (siehe shared/spectator.ts) */
  spectator?: import('./spectator').SpectatorInfo;
}

// ------------------------------------------------------------------ Controller-Spiele: Bowling

/** Aufzeichnung eines Wurfs (cm, ganzzahlig), damit der TV ihn abspielen kann */
export interface BowlingTrack {
  /** Sekunden zwischen zwei Keyframes */
  dt: number;
  frames: number;
  /** x0, y0, x1, y1, … pro Keyframe */
  ball: number[];
  /** pro Pin: null = stand nicht, [x, y] = blieb liegen/stehen, sonst x, y pro Keyframe */
  pins: (number[] | null)[];
  /** Keyframe, ab dem der Pin umfällt (−1 = bleibt stehen) */
  downAt: number[];
  /** Keyframe, in dem der Ball in die Rinne fällt (−1 = nie) */
  gutterAt: number;
}

export type BowlingMark = 'strike' | 'spare' | 'gutter' | 'miss' | 'pins';

export interface BowlingRoll {
  seq: number;
  playerId: string;
  /** nur während des Abspielens (sub = 'roll') – spart Bandbreite */
  track: BowlingTrack | null;
  knocked: number;
  mark: BowlingMark;
  /** Strikes in Folge (für "Doppel!" / "Truthahn!") */
  streak: number;
  /** Drall des Wurfs −1 (Linksdrall) … 1 (Rechtsdrall) – TV dreht die Kugel und zeigt ↺/↻ */
  spin: number;
}

export interface BowlingState {
  sub: 'intro' | 'aim' | 'roll' | 'over';
  endsIn: number;
  /** Anzahl Frames in diesem Spiel */
  frames: number;
  order: string[];
  turn: string;
  /** aktueller Frame (0-basiert) und Wurf im Frame */
  frame: number;
  ball: number;
  /** zählt bei jedem neuen Zielen hoch */
  aimSeq: number;
  /** Startposition, die der Werfer gerade einstellt (−1 … 1) */
  aimX: number;
  /** stehende Pins vor dem nächsten Wurf */
  rack: boolean[];
  rolls: Record<string, number[]>;
  last: BowlingRoll | null;
}

// ------------------------------------------------------------------ Boule

/** Aufzeichnung eines Boule-Wurfs, damit der TV ihn abspielen kann */
export interface BouleTrack {
  /** Flugzeit bis zur Landung (ms) und Scheitelhöhe des Bogens (px) */
  flightMs: number;
  arc: number;
  from: Point;
  land: Point;
  /** Sekunden zwischen zwei Keyframes (Rollen nach der Landung) */
  dt: number;
  frames: number;
  /** pro Körper (0 = Schweinchen, i + 1 = balls[i], die neue Kugel ist die letzte): [x, y] fest oder x, y pro Keyframe (Zehntel-Pixel) */
  paths: number[][];
  /** Keyframes mit einem Zusammenstoß (Klack!) */
  hits: number[];
}

export interface BouleBall {
  owner: string;
  side: string;
  x: number;
  y: number;
}

export interface BouleSide {
  /** Spieler-ID (Jeder gegen jeden) bzw. 'A'/'B' (Teams) */
  id: string;
  name: string;
  /** Kugelfarbe als Hex-Zahl */
  color: number;
  members: string[];
  score: number;
}

export interface BouleState {
  sub: 'intro' | 'place' | 'aim' | 'roll' | 'measure' | 'over';
  endsIn: number;
  teams: boolean;
  sides: BouleSide[];
  /** Kugeln pro Spieler und Aufnahme bzw. noch übrig in dieser Aufnahme */
  ballsPer: Record<string, number>;
  left: Record<string, number>;
  /** aktuelle Aufnahme (1-basiert) */
  end: number;
  maxEnds: number;
  target: number;
  turn: string | null;
  aimSeq: number;
  /** Werfer hat "Schießen" gewählt */
  aimShoot: boolean;
  jack: Point | null;
  balls: BouleBall[];
  /** Seite, die gerade "liegt" (näheste Kugel) */
  leader: string | null;
  last: { seq: number; playerId: string; shoot: boolean; track: BouleTrack | null } | null;
  /** Wertung der Aufnahme (in sub = 'measure'): Indizes in balls, die zählen, und Radius der besten Gegnerkugel */
  endResult: { side: string | null; points: number; counting: number[]; radius: number } | null;
  /** Punkte pro Aufnahme */
  history: { side: string | null; points: number }[];
}

// ------------------------------------------------------------------ Minigolf

/** Ball eines Spielers (kompakt, wird bis zu ~25×/s gesendet) */
export interface GolfBallPub {
  x: number;
  y: number;
  /** Schläge auf diesem Loch (inkl. Strafschläge) */
  s: number;
  /** 0 = spielt, 1 = eingelocht, 2 = aufgegeben (Schlag-Limit/Zeit) */
  d: 0 | 1 | 2;
  /** rollt gerade (oder steckt in der Röhre / ist ins Wasser gefallen) */
  m: boolean;
  /** in der Looping-Röhre (unsichtbar) */
  tube?: boolean;
  /** rollt, weil ein anderer Ball ihn angestoßen hat */
  k?: boolean;
  /** so oft hat der Computer auf diesem Loch für den Spieler geputtet (Handy war lange offline) */
  auto?: number;
  /** Zielen: Winkel (rad) und Kraft 0 … 1 */
  aim: [number, number] | null;
}

/** knock = Ball trifft Ball (`n` = Aufprall), lucky = angestoßen eingelocht, water: `n` = Strafschläge (0 = angestoßen) */
export type GolfFxKind = 'hole' | 'ace' | 'water' | 'bump' | 'tube' | 'lip' | 'cap' | 'out' | 'knock' | 'lucky';

export interface GolfFx {
  seq: number;
  id: string;
  k: GolfFxKind;
  x: number;
  y: number;
  /** z. B. Schläge beim Einlochen */
  n?: number;
}

export interface GolfState {
  sub: 'intro' | 'tee' | 'play' | 'card' | 'over';
  endsIn: number;
  /** aktuelles Loch (0-basiert) und Anzahl Löcher */
  hole: number;
  holes: number;
  /** Lochzeit in s (bewegliche Hindernisse) */
  t: number;
  order: string[];
  /** Ballfarbe pro Spieler (Hex-Zahl) */
  colors: Record<string, number>;
  balls: Record<string, GolfBallPub>;
  /** Schläge pro Loch (null = noch nicht gespielt) */
  scores: Record<string, (number | null)[]>;
  par: number[];
  fx: GolfFx[];
  /** Loch wurde vom VIP vorzeitig beendet („Nächstes Loch“) */
  ended?: boolean;
}

// ------------------------------------------------------------------ Controller-Spiele: Ententeich

/** duck/gull/flamingo = Vögel (Punkte; `flamingo` = Reiher, ID historisch), float = Angler im Boot (Strafe!) */
export type EntenKind = 'duck' | 'gull' | 'flamingo' | 'float';

export interface EntenTarget {
  id: number;
  kind: EntenKind;
  /** Optik-Variante (z. B. Angler mit Fischerhut, Cap oder Südwester) */
  look: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** fly = unterwegs, down = getroffen (fällt), escape = fliegt davon, hit = Angler wurde getroffen (kurz) */
  st: 'fly' | 'down' | 'escape' | 'hit';
}

export interface EntenPlayer {
  /** Fadenkreuz in Weltkoordinaten */
  x: number;
  y: number;
  ammo: number;
  reloading: boolean;
  score: number;
  hits: number;
  shots: number;
  combo: number;
  /** Farbe des Fadenkreuzes (0xRRGGBB) */
  color: number;
}

export interface EntenShot {
  seq: number;
  pid: string;
  x: number;
  y: number;
  /** Was getroffen wurde (null = daneben) */
  kind: EntenKind | null;
  tid: number | null;
  pts: number;
  combo: number;
}

export interface EntenState {
  sub: 'intro' | 'banner' | 'play' | 'over';
  /** 1-basiert; im Intro 0 */
  wave: number;
  waves: number;
  waveName: string;
  endsIn: number;
  targets: EntenTarget[];
  players: Record<string, EntenPlayer>;
  /** Die letzten Schüsse (für Mündungsfeuer, Federn, Punkte-Popups) */
  shots: EntenShot[];
  /** Zählt hoch, wenn der Frosch im Schilf lacht (Vogel entkommen / Angler getroffen) */
  laughSeq: number;
}

// ------------------------------------------------------------------ Verräter in der Villa

export type TttRole = 'innocent' | 'traitor' | 'detective';
/** `pistol` = Korkenpistole, `coconut` = Kerzenleuchter (IDs historisch) */
export type TttWeapon = 'pistol' | 'coconut';
export type TttItemKind = TttWeapon | 'medkit';
export type TttShopItem = 'trap' | 'cloak' | 'radio' | 'blackout';

/** Öffentlich sichtbare Spielerinfo (unsichtbare Spieler fehlen ganz) */
export interface TttPlayerPub {
  x: number;
  y: number;
  /** Blickrichtung für die Figur */
  dir: 1 | -1;
  moving: boolean;
  hp: number;
  weapon: TttWeapon | null;
  /** Kurz betäubt (z. B. nach der Falle) */
  stunned: boolean;
}

export interface TttAttack {
  seq: number;
  /** null = unsichtbarer Angreifer */
  by: string | null;
  kind: 'noodle' | TttWeapon;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  target: string | null;
  /** Ziel wurde dadurch ausgeknockt */
  ko: boolean;
  /**
   * Im Dunkeln passiert: nur „BONK!“ am Einschlag (x2/y2), ohne Täter, Ziel, Herkunft und K.O.
   * (x1/y1 = x2/y2, by/target = null, kind = 'noodle') – der Server reduziert das schon beim Snapshot.
   */
  dark?: boolean;
}

/** Figur in einem dunklen Raum: nur Umriss, keine ID, kein Name, keine Herzen, keine Waffe */
export interface TttShadow {
  x: number;
  y: number;
  dir: 1 | -1;
  moving: boolean;
}

export interface TttBody {
  id: string;
  x: number;
  y: number;
  /** Rolle erst nach dem Untersuchen sichtbar */
  role: TttRole | null;
  inspectedBy: string | null;
}

/** Ausgeknockte in dunklen Räumen, die noch niemand bei Licht gesehen hat: nur ein Umriss */
export interface TttDarkBody {
  x: number;
  y: number;
}

export interface TttRoundResult {
  round: number;
  winner: 'innocent' | 'traitor';
  reason: string;
  traitors: string[];
  /** Punkte dieser Runde */
  points: Record<string, number>;
}

export interface TttState {
  sub: 'roles' | 'play' | 'roundEnd' | 'over';
  endsIn: number;
  round: number;
  rounds: number;
  /** Nur Figuren in beleuchteten Räumen (und ohne Tarnumhang) */
  players: Record<string, TttPlayerPub>;
  /** Figuren in dunklen Räumen – anonym, nach x sortiert */
  shadows: TttShadow[];
  /** Licht pro Raum (Index wie ROOMS) */
  lights: boolean[];
  /** Wer im Dunkeln ausgeknockt wurde und noch nicht gefunden ist, zählt hier noch als „im Spiel“ */
  alive: Record<string, boolean>;
  detective: string | null;
  traitorCount: number;
  /** Gefundene Ausgeknockte (ihr Raum hatte seitdem Licht) */
  bodies: TttBody[];
  darkBodies: TttDarkBody[];
  items: { id: number; kind: TttItemKind; x: number; y: number }[];
  attacks: TttAttack[];
  /** Laufschrift auf dem TV: Funksprüche, Untersuchungen, Spuren */
  feed: { seq: number; text: string; tone: 'info' | 'radio' | 'clue' | 'alert' }[];
  /** Ausgelöste Fallen (nur zur Animation) */
  traps: { seq: number; x: number; y: number }[];
  scores: Record<string, number>;
  /** Erst am Rundenende gefüllt – während der Runde bleibt alles geheim */
  last: TttRoundResult | null;
  roles: Record<string, TttRole> | null;
}

/** Nur an den jeweiligen Spieler */
export interface TttPrivate {
  role: TttRole;
  /** Eigene Position (auch wenn man gerade unsichtbar ist) */
  x: number;
  y: number;
  partners: string[];
  alive: boolean;
  hp: number;
  weapon: TttWeapon | null;
  ammo: number;
  credits: number;
  /** Was liegt in Reichweite für "Benutzen"? */
  near: string | null;
  cloakLeft: number;
  attackReady: boolean;
  /** Steht in einer Tür (für die Falle) */
  inDoor: boolean;
  /** Eigener Raum (−1 = Tür/Wand) und ob dort gerade Licht ist */
  room: number;
  dark: boolean;
  /** Verräter: ms bis „Licht aus“ wieder geht (0 = bereit) */
  blackoutIn: number;
  info: { seq: number; text: string } | null;
}

// ------------------------------------------------------------------ Versteckspiel mit Möbeln

/** Ein Möbelstück auf dem TV – echte Möbel und verkleidete Spieler sehen gleich aus. */
export interface VsObject {
  /** Zufällige ID pro Runde (verrät nichts) */
  o: number;
  t: PropType;
  v: number;
  x: number;
  y: number;
  /** gespiegelt */
  f: boolean;
}

export interface VsAvatar {
  x: number;
  y: number;
  dir: 1 | -1;
  moving: boolean;
  stunned: boolean;
}

export interface VsCheck {
  seq: number;
  by: string;
  x: number;
  y: number;
  ok: boolean;
  /** Bei Erfolg: wer gefunden wurde */
  found: string | null;
}

export interface VsWhistle {
  seq: number;
  /** ungefähre Position (verwackelt) */
  x: number;
  y: number;
  zone: number;
  forced: boolean;
}

export interface VerstState {
  sub: 'intro' | 'hide' | 'seek' | 'reveal' | 'over';
  endsIn: number;
  round: number;
  rounds: number;
  seekers: string[];
  hiders: string[];
  /** In dieser Runde gefundene Verstecker (Reihenfolge) */
  found: string[];
  objects: VsObject[];
  /** Sichtbare Figuren: Sucher + noch unverkleidete Verstecker */
  avatars: Record<string, VsAvatar>;
  checks: VsCheck[];
  whistles: VsWhistle[];
  scores: Record<string, number>;
  /** Nur in "reveal": wer welches Möbel war */
  reveal: { id: string; x: number; y: number; t: PropType }[] | null;
  /** Wer die Runde gewonnen hat (nur reveal/over) */
  winner: 'seekers' | 'hiders' | null;
}

export interface VerstPrivate {
  role: 'seeker' | 'hider';
  found: boolean;
  foundBy: string | null;
  disguise: { t: PropType; v: number } | null;
  locked: boolean;
  /** Eigene Position (für die eigene Anzeige/Bots) */
  x: number;
  y: number;
  zone: number;
  hint: string;
  hintLevel: 'ok' | 'warn' | 'bad';
  /** Möbel in Reichweite zum Verwandeln */
  canMorph: boolean;
  whistleIn: number;
  stunIn: number;
  score: number;
  finds: number;
  note: { text: string; seq: number } | null;
}

// ------------------------------------------------------------------ Controller-Spiele: Fallen-Parcours

export interface ParcoursRunner {
  x: number;
  y: number;
  face: 1 | -1;
  /** run = läuft, dead = raus, goal = im Ziel */
  st: 'run' | 'dead' | 'goal';
  ground: boolean;
  /** Wer hat mich erwischt? (Besitzer des Teils) */
  by: string | null;
  /** Ziel-Platz (1 = Erster) */
  place: number | null;
  /** > 0: so viele ms noch ohne Eingabe, dann scheidet der Spieler aus (nur in der Warnzeit gesetzt) */
  afk: number;
  /** Wegen Untätigkeit ausgeschieden */
  zzz: boolean;
  /** Selbst aufgegeben (Knopf „Aufgeben“) */
  quit?: boolean;
  /** Verbindung weg (Gnadenfrist): eingefroren + unverwundbar, TV zeigt die Figur halbtransparent */
  away?: boolean;
}

export interface ParcoursBuilder {
  stage: 'pick' | 'place' | 'done';
  choice: import('./parcours').PartType[];
  pick: import('./parcours').PartType | null;
  gx: number;
  gy: number;
  rot: number;
  ok: boolean;
  /** > 0: so viele ms noch ohne Eingabe, dann wird der Spieler übersprungen (nur in der Warnzeit gesetzt) */
  afk: number;
  /** Wegen Untätigkeit übersprungen (kein Teil eingebaut) */
  skipped: boolean;
  /** Selbst ausgesetzt (Knopf „Aussetzen“) */
  pass?: boolean;
}

/** Punkte einer Runde nach Art (Reihenfolge/Farben: `GAIN_KINDS` in shared/parcours.ts) */
export interface ParcoursGain {
  goal: number;
  first: number;
  traps: number;
}

export interface ParcoursState {
  sub: 'intro' | 'build' | 'countdown' | 'run' | 'score' | 'over';
  /** Karte dieser Partie (Grundriss + Optik: `PARCOURS_MAPS`) */
  map: import('./parcours').ParcoursMapId;
  /** Restzeit nur für Intro/Countdown/Wertung – Bauen und Laufen haben kein Zeitlimit (dann 0) */
  endsIn: number;
  round: number;
  rounds: number;
  target: number;
  /** Teile ändern sich selten – rev zählt hoch, damit das TV nur dann neu baut */
  parts: import('./parcours').ParcoursPart[];
  partsRev: number;
  /** Laufzeit (ms) für Schwebeplattformen */
  t: number;
  nuts: { id: number; x: number; y: number }[];
  runners: Record<string, ParcoursRunner>;
  builders: Record<string, ParcoursBuilder>;
  /** Farbindex pro Spieler */
  colors: Record<string, number>;
  points: Record<string, number>;
  /**
   * Punkte pro Spieler und Runde nach Art (Index = Runde − 1, Runden ohne Punkte = Nullen) – Summe = `points`.
   * Für die Balken-Tabelle; nur in Wertung/Ende gefüllt (sonst leer, spart Bandbreite beim Laufen).
   */
  history: Record<string, ParcoursGain[]>;
  /** Ergebnis der letzten Runde */
  last: { verdict: 'ok' | 'easy' | 'hard'; gains: Record<string, ParcoursGain> } | null;
  /** Effekte fürs TV (Explosion, KO, Ziel) */
  fx: { seq: number; kind: 'boom' | 'ko' | 'goal' | 'place'; x: number; y: number; who: string | null }[];
}

// ------------------------------------------------------------------ Controller-Spiele: Kart-Rennen

/** `coconut` = Bombe, `gull` = Krähe (IDs historisch) */
export type KartItem = 'coconut' | 'banana' | 'ice' | 'gull';

export interface KartCar {
  x: number;
  y: number;
  angle: number;
  /** Aktuelle Lenkung (−1…1) – nur für die Optik */
  steer: number;
  /** 0 = noch vor der Startlinie, 1…LAPS = laufende Runde */
  lap: number;
  place: number;
  finished: boolean;
  finishMs: number | null;
  item: KartItem | null;
  /** > 0: dreht sich gerade (Rest in ms) */
  spin: number;
  boost: boolean;
  /** −1/1 = driftet nach links/rechts, 0 = nein; 2 = Mini-Turbo geladen */
  drift: number;
  charged: boolean;
  offroad: boolean;
  /** Für die Vorhersage am Handy: Geschwindigkeit, Drift-Ladung (s), Rest-Turbo (ms) */
  vx: number;
  vy: number;
  dc: number;
  bm: number;
  /** Dieser Spieler sieht seine Verfolger-Ansicht auf dem eigenen Handy (statt im TV-Splitscreen) */
  phoneView: boolean;
  /** Gas eingerastet (einmal GAS angetippt, BREMSE löst es wieder) */
  auto: boolean;
  /** Verbindung weg: Geist ohne Kollision (TV halbtransparent) */
  ghost?: boolean;
}

export interface KartEvent {
  seq: number;
  kind: 'hit' | 'gull' | 'item' | 'finish' | 'turbo';
  who: string;
  /** z. B. Verursacher */
  by: string | null;
  text: string;
}

export interface KartState {
  sub: 'countdown' | 'race' | 'over';
  /** Countdown bzw. Restzeit nach dem Sieger (sonst Notbremse) */
  endsIn: number;
  closing: boolean;
  track: number;
  laps: number;
  /** Was der TV zeigt: split = Verfolger-Ansichten (`panes`), phone = niemand fährt auf dem TV → Draufsicht */
  view: import('./kart').KartView;
  /** Wer im TV-Splitscreen eine Ansicht bekommt (max. 4, in dieser Reihenfolge) – ohne die, die aufs Handy umgeschaltet haben */
  panes: string[];
  /** Gibt es überhaupt TV-Splitscreen? (≤ 4 Menschen) – sonst fahren alle auf dem Handy */
  splitOk: boolean;
  /** Serverzeit des Physik-Schritts zu diesem Stand (für Interpolation/Vorhersage) */
  t: number;
  karts: Record<string, KartCar>;
  boxes: { x: number; y: number; on: boolean }[];
  hazards: { id: number; kind: 'banana' | 'coconut'; x: number; y: number }[];
  gulls: { id: number; x: number; y: number; target: string; from: string }[];
  finishOrder: string[];
  events: KartEvent[];
}

// ------------------------------------------------------------------ Wackelturm

/** Das gerade fallende (gesteuerte) Teil. x/y: Schwerpunkt, y = Höhe über der Plattform (nach oben). */
export interface TurmActive {
  id: number;
  shape: number;
  /** Farbvariante 0–2 */
  v: number;
  x: number;
  y: number;
  /** Anzahl 90°-Drehungen im Uhrzeigersinn */
  rot: number;
  /** Landehöhe des Schwerpunkts (wie y), wenn es jetzt gerade nach unten fiele; null = fällt ins Meer */
  gy: number | null;
  /** Hat aufgesetzt, ist aber noch steuerbar (Lock-Delay) */
  rest: boolean;
}

export interface TurmLane {
  id: string;
  lives: number;
  /** Aktuelle stabile Turmhöhe in Physik-Einheiten */
  height: number;
  /** Bisher beste stabile Höhe */
  best: number;
  /** Platzierung, sobald der Gipfel erreicht ist (1, 2, …), sonst 0 */
  place: number;
  finishMs: number | null;
  /** Keine Leben mehr → Turm eingefroren */
  frozen: boolean;
  /** Fortschritt des "Halten!"-Countdowns über der Ziellinie (0–1) */
  hold: number;
  /** Vorschau: nächstes Teil [Form, Variante] */
  next: [number, number];
  active: TurmActive | null;
  /** Liegende Teile, flach: [id, Form, Variante, x, y, Winkel·100, …] (y nach oben, Winkel im Uhrzeigersinn) */
  pieces: number[];
  /** Windböe: Richtung (−1/1) oder 0 */
  gust: number;
  /** Zählt hoch, wenn ein Teil verloren ging (für Effekte) */
  lostSeq: number;
}

export interface TurmState {
  sub: 'countdown' | 'play' | 'over';
  endsIn: number;
  /** Kurzform vom Spielbrett: 90 s, die Höhe zählt */
  kurz?: boolean;
  /** Ms bis zur nächsten Windböe (nur Anzeige) */
  gustIn: number;
  lanes: TurmLane[];
}

// ------------------------------------------------------------------ Controller-Spiele: Waschbär-Bande (MiniKind `igel`, früher Igel-Krieg)

export type IgelWeapon =
  | 'bazooka' | 'grenade' | 'shotgun' | 'airstrike' | 'dynamite' | 'mine'
  | 'cluster' | 'paddle' | 'holy' | 'punch' | 'teleport' | 'bridge'
  | 'rope' | 'parasol' | 'shovel';

/** Themenkarte einer Partie (siehe `IGEL_THEMES` in `shared/igel.ts`) */
export type IgelThemeId = 'sturm' | 'mond' | 'kisten' | 'spreng' | 'vampir' | 'flut';

/** Terrain-Operation: Krater sprengen (`carve`) oder Fläche aufschütten (`add`, z. B. Brett-Brücke) */
export type IgelOp = [number, number, number, 'carve' | 'add'];

export type IgelProjType = 'bazooka' | 'grenade' | 'cluster' | 'frag' | 'gull' | 'dynamite' | 'holy';

export interface IgelHog {
  id: number;
  owner: string;
  x: number;
  y: number;
  hp: number;
  dir: 1 | -1;
  /** ok = im Spiel, dead = Grabstein, drowned = treibt auf dem Schwimmring davon */
  state: 'ok' | 'dead' | 'drowned';
  flying: boolean;
  walking: boolean;
  /** Angezeigte HP: Schaden zählt erst in der Settle-Phase Punkt für Punkt herunter (wie bei Worms) */
  shown: number;
  /** Hängt an der Wäscheleine: Ankerpunkt (x, y) */
  rope?: [number, number];
  /** Gleitet am Regenschirm */
  chute?: boolean;
}

/** Gegenstände auf der Insel: Mausefallen (`mine`), Gaskartuschen vom Campingkocher (`barrel`), Picknickkörbe an Luftballons (`crate`) */
export interface IgelObj {
  id: number;
  type: 'mine' | 'barrel' | 'crate';
  x: number;
  y: number;
  /** Mine scharf */
  armed?: boolean;
  /** Mine/Kartusche ausgelöst – gleich knallt's */
  lit?: boolean;
  /** Picknickkorb schwebt noch an den Luftballons */
  chute?: boolean;
}

export interface IgelFx {
  seq: number;
  /**
   * taunt = Zuschauer-Spruch als Sprechblase über dem Waschbären `hog`; shot = Wasserstrahl (Gartenschlauch) von (x, y) nach (x2, y2);
   * gull = Tauben fliegen über x; crate = Picknickkorb eingesammelt; land = Korb gelandet; beep = Mausefalle schnappt zu;
   * holy = Heilige Mülltonne geworfen; fire = Abschuss; rope = Wäscheleine schießt bis (x2, y2); dig = Schaufel; tele = Gully auf;
   * quip = Sprecher-Kommentar (`text`, TV zeigt ihn als Laufschrift und sagt ihn an)
   */
  type: 'boom' | 'dmg' | 'splash' | 'pow' | 'tele' | 'ko' | 'water' | 'taunt' | 'shot' | 'gull' | 'crate' | 'land' | 'beep' | 'holy' | 'fire' | 'rope' | 'dig' | 'quip';
  x: number;
  y: number;
  r?: number;
  text?: string;
  /** Waschbär, über dem die Sprechblase hängt (taunt) bzw. der getroffen wurde (dmg – TV zeigt kurz das Aua-Gesicht) */
  hog?: number;
  /** Inhalt des eingesammelten Picknickkorbs (crate) – TV zeigt das Waffen-Icon */
  loot?: IgelWeapon;
  x2?: number;
  y2?: number;
}

/** Live-Zielvorschau: Winkel + Kraft, beim Luftschlag die Ziel-x auf der Karte */
export interface IgelAim {
  angle: number;
  power: number;
  tx?: number;
}

/** Spieler-Team (ab 5 Spielern): Mond, See, Zelt, Tanne */
export interface IgelSquad {
  name: string;
  color: string;
  members: string[];
}

/**
 * Ein Bild der Wiederholung „Schuss des Abends“ (alle 50 ms aufgezeichnet).
 * h: je Waschbär [x, y, dir, Zustand (0 ok · 1 Grabstein · 2 baden), Flags (1 fliegt · 2 Leine · 4 Schirm), Anker-x, Anker-y]
 * p: Geschosse [id, Typ, x, y] · b: Gegenstände [id, Typ, x, y] · o: Anzahl Terrain-Operationen bis hier
 */
export interface IgelRecFrame {
  t: number;
  h: number[][];
  p: [number, IgelProjType, number, number][];
  b: [number, IgelObj['type'], number, number][];
  o: number;
  /** Wasserspiegel */
  w: number;
}

/** „Schuss des Abends“: bester Treffer der Partie zum Abspielen in Zeitlupe */
export interface IgelReplay {
  owner: string;
  weapon: IgelWeapon;
  dmg: number;
  kos: number;
  /** Terrain-Operationen vor der Aufnahme (Terrain = Seed + ops[0 … ops0)) */
  ops0: number;
  frames: IgelRecFrame[];
  /** Effekte der Aufnahme mit Serverzeit */
  fx: (IgelFx & { t: number })[];
  /** Wiedergabe-Tempo (0.5 = halb so schnell) und Dauer der Wiedergabe in ms */
  rate: number;
  ms: number;
  /** Wo der größte Einschlag war (Kamera) */
  fx0: number;
  fy0: number;
}

export interface IgelState {
  /**
   * Rundlauf (bis 6 Spieler): countdown → aim (Zug) → flight (Geschoss unterwegs) → retreat (Rückzug) → settle → aim … → [replay] → over
   * „Alle gleichzeitig“ (ab 7): countdown → aimAll → flightAll → retreatAll → settle → aimAll … → [replay] → over
   * replay = „Schuss des Abends“ läuft am TV (nur wenn es einen nennenswerten Treffer gab)
   */
  sub: 'countdown' | 'aim' | 'flight' | 'retreat' | 'settle' | 'aimAll' | 'flightAll' | 'retreatAll' | 'replay' | 'over';
  /** Themenkarte dieser Partie */
  theme: IgelThemeId;
  /** Schwerkraft- und Wind-Faktor der Themenkarte (Zielhilfe am TV, Bots) */
  grav: number;
  windMul: number;
  /**
   * Nur in der Phase `replay`: die Aufnahme des besten Treffers. Am Draht nur in den ersten Ständen der Phase –
   * `restoreLive()` (shared/netdelta.ts) hält sie am Empfänger für die ganze Phase fest.
   */
  best: IgelReplay | null;
  /** true = Modus „Alle gleichzeitig“ */
  simul: boolean;
  endsIn: number;
  /** Terrain = genTerrain(seed, w) + alle Operationen in Reihenfolge */
  seed: number;
  /** Inselbreite in Welt-Pixeln (480 bis 5 Spieler, dann mit der Spielerzahl bis 960 – `igelWidth()`); Höhe bleibt 270 */
  w: number;
  /**
   * Terrain-Operationen. Am Draht nur die jüngsten (ab Index `opsFrom`), beim Verbinden bzw. auf Anfrage alle;
   * nach `restoreLive()` (shared/netdelta.ts) – also überall, wo Szenen, Screens und Bots lesen – die ganze Liste.
   */
  ops: IgelOp[];
  /** Index der ersten Operation in `ops` (0 = vollständig) */
  opsFrom: number;
  water: number;
  /** −1 … 1, positiv = nach rechts */
  wind: number;
  /** Spieler-IDs in Zugreihenfolge (bei Teams abwechselnd A1, B1, C1, A2 …) */
  teams: string[];
  /** Spieler-Teams (ab 5 Spielern), sonst null = jeder für sich */
  squads: IgelSquad[] | null;
  hogs: IgelHog[];
  objs: IgelObj[];
  turn: number;
  /** Rundlauf: wer gerade steuert (bei Teams evtl. den Waschbären eines Mitspielers) */
  active: string | null;
  activeHog: number | null;
  next: string | null;
  /** Waffe des aktiven Spielers (Rundlauf) */
  weapon: IgelWeapon;
  /**
   * Alle gleichzeitig (`aimAll`): Waffe zu jeder Ziellinie in `aims` (sonst leer). Eigene Waffe, Munition und Zünder
   * bekommt jedes Handy über `privateFor()` (`IgelPrivate`) – nur bei Änderung.
   */
  weapons: Record<string, IgelWeapon>;
  /** Live-Zielvorschau des aktiven Spielers (für die Ziellinie am TV) */
  aim: IgelAim | null;
  /** Alle gleichzeitig: Zielvorschau pro Spieler */
  aims: Record<string, IgelAim>;
  /** Alle gleichzeitig: wer schon FEUER gedrückt hat */
  locked: string[];
  /** Schrotflinte: Restschüsse im laufenden Zug (Rundlauf) */
  shotsLeft: number;
  projs: { id: number; type: IgelProjType; x: number; y: number; owner: string }[];
  /** Effekte der letzten Sekunde (mindestens der jüngste) – neue erkennt man an `seq` */
  fx: IgelFx[];
  suddenDeath: boolean;
  /** ms bis Sudden Death (0 = läuft schon) */
  suddenIn: number;
  /** Start-HP pro Waschbär (100; nur im Rundlauf ab 8 Spielern 60 – „Alle gleichzeitig“ hat immer 100) */
  maxHp: number;
  /** Zugzeit dieser Partie (nach Spielerzahl) */
  turnMs: number;
  damage: Record<string, number>;
  /** Ausgeschiedene Spieler in Reihenfolge (bei Teams erst, wenn das ganze Team raus ist) */
  out: string[];
}

/** Nur fürs eigene Handy (`privateFor`): gewählte Waffe, Wasserbomben-Zünder (1–5 s), Restmunition (−1 = unbegrenzt) */
export interface IgelPrivate {
  weapon: IgelWeapon;
  fuse: number;
  ammo: Record<IgelWeapon, number>;
}

// ------------------------------------------------------------------ Controller-Spiele: Smash-Arena

export type SmashAnim =
  | 'idle' | 'run' | 'air' | 'crouch' | 'shield' | 'hurt' | 'stun' | 'dizzy'
  | 'jab' | 'side' | 'up' | 'down' | 'nair' | 'dair' | 'spec' | 'throw' | 'shoot';

export interface SmashFighter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  anim: SmashAnim;
  /** Zählt bei jedem neuen Angriff/Spezial hoch (für Effekte am TV) */
  atkSeq: number;
  pct: number;
  stocks: number;
  /** Schild-Energie 0–100 */
  shield: number;
  /** Übrige Luftsprünge */
  jumps: number;
  ground: boolean;
  special: import('./smash').SpecialId;
  /** Restliche Abklingzeit des Spezialmoves in ms */
  cd: number;
  /** Volle Abklingzeit des zuletzt benutzten Spezialmoves (für den Balken am Handy) */
  cdMax: number;
  /** Gewählte Figur – fehlt = man selbst (eigener Avatar mit zugelostem Gadget `special`) */
  char?: Exclude<import('./smash').SmashCharId, 'self'>;
  /** Laufender Spezialmove der Figur (Finsterfürst, Flitz, Mira, Bolzen, Kniff) */
  move?: import('./smashChars').SmashMoveId;
  /** Ausholen bzw. Laden 0…1: Finsterfaust beim Ausholen, Sternkugel beim Aufladen */
  charge?: number;
  /** Rüstung aktiv (Finsterfaust beim Ausholen, Rammbock) */
  armor?: boolean;
  /** Gerade verschwunden (Windsprung) – TV blendet die Figur aus */
  vanish?: boolean;
  /** Vom Finsterfürsten gepackt (Schattengriff/-sprung) */
  held?: boolean;
  /** Schlag wird aufgeladen (SCHLAG gehalten): Ladung 0…1 – nur während des Aufladens */
  load?: number;
  /** Laufender aufgeladener Schlag: mit welcher Ladung er losging (0…1) – für stärkeren Wisch-Effekt/Ton */
  pow?: number;
  hold: import('./smash').ItemKind | null;
  /** Munition der gehaltenen Waffe (Blaster/Raketenwerfer) */
  ammo?: number;
  /** Kurz unverwundbar nach dem Wiedereinstieg */
  inv: boolean;
  state: 'fight' | 'respawn' | 'out';
  kos: number;
  /** Endplatzierung (erst wenn ausgeschieden bzw. am Ende) */
  place: number | null;
  /** Verbindung weg (Gnadenfrist): eingefroren + unverwundbar, TV zeigt die Figur halbtransparent */
  away?: boolean;
}

export interface SmashProjectile {
  id: number;
  /**
   * laser/rakete = Schüsse · granate = geworfene Granate · blaster/werfer = leer weggeworfene Waffe ·
   * bumerang (eigener Avatar) · shuriken (Flitz) · stern/funke (Mira) · faust/welle (Bolzen) · karte/falle (Kniff)
   */
  type: 'bumerang' | 'laser' | 'rakete' | 'granate' | 'blaster' | 'werfer' | 'shuriken' | 'stern' | 'funke' | 'faust' | 'welle' | 'karte' | 'falle';
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Granate: abgelaufene Zündzeit 0…1 (TV blinkt schneller) */
  fuse?: number;
  /** Sternkugel: Ladung 0…1 (Größe) */
  p?: number;
  /** Wem es gehört (Springfalle, Karten, Faust: in der Spielerfarbe) */
  own?: string;
  /** Springfalle scharf */
  armed?: boolean;
}

export interface SmashFx {
  seq: number;
  /**
   * armor = Treffer steckt die Rüstung weg · dark = Schattenflammen (Finsterfürst) · morph = Figur gewechselt ·
   * boom = Explosion (Rakete/Granate) · smash = aufgeladener Schlag geht los (p = Ladung) ·
   * blink = Windsprung (Verschwinden/Auftauchen) · pop = kleine Zauber-Explosion (Funke, Ballon) ·
   * counter = Konter gelungen · spring = Springfalle schnappt zu · stomp = Bodenwelle/Sturzstampfer
   */
  type: 'hit' | 'shield' | 'ko' | 'boom' | 'heal' | 'spawn' | 'break' | 'wave' | 'stun' | 'armor' | 'dark' | 'morph' | 'smash' | 'blink' | 'pop' | 'counter' | 'spring' | 'stomp';
  x: number;
  y: number;
  /** Stärke 0…1 */
  p: number;
  id?: string;
}

export interface SmashState {
  sub: 'countdown' | 'fight' | 'over';
  /** Figurenwahl offen (Aufwärmrunde und Countdown): Handy zeigt die Figuren-Leiste */
  pick?: boolean;
  endsIn: number;
  stage: import('./smash').SmashStageId;
  /** ms seit Kampfbeginn (für bewegliche Plattformen) */
  t: number;
  /** Serverzeit (Date.now()) dieses Standes – Wiedergabe-Uhr am TV (`client/host/interp.ts`) */
  ts: number;
  fighters: Record<string, SmashFighter>;
  /** Kurze Strahl-Angriffe (Laubbläser, Blitzlicht – für die Darstellung) */
  beams: { id: string; type: 'blaeser' | 'blitz'; x: number; y: number; w: number; face: 1 | -1 }[];
  projectiles: SmashProjectile[];
  items: { id: number; type: import('./smash').ItemKind; x: number; y: number }[];
  fx: SmashFx[];
  winner: string | null;
  /** Zuschauer-Ebene: Lebende, Rundensieger, Wetten (siehe shared/spectator.ts) */
  spectator?: import('./spectator').SpectatorInfo;
}

// ------------------------------------------------------------------ Stille Post mit Bildern

/** Ein Pinselstrich: Farbe (Index, 8 = Radierer), Dicke (0–2), Punkte flach [x0, y0, x1, y1, …] im Raster 0–255 */
export interface PostStroke {
  c: number;
  w: number;
  p: number[];
}

export interface PostDrawing {
  s: PostStroke[];
}

export interface PostEntry {
  by: string;
  kind: 'text' | 'drawing';
  text?: string;
  drawing?: PostDrawing;
}

export interface StillepostState {
  /** write/draw/describe = Spielrunde, reveal/vote/tally = Vorführung */
  sub: 'write' | 'draw' | 'describe' | 'reveal' | 'vote' | 'tally' | 'over';
  /** Spielrunde: Schritt 1 … steps · Vorführung: Kette 1 … chains */
  round: number;
  steps: number;
  endsIn: number;
  /** Spieler in Ketten-Reihenfolge (Kette i gehört order[i]) */
  order: string[];
  /** Wer im aktuellen Schritt fertig ist (Inhalt bleibt geheim) */
  done: string[];
  // --- Vorführung (Inhalte sind ab hier öffentlich)
  chain: number;
  chains: number;
  /** Wie viele Einträge der aktuellen Kette schon gezeigt werden */
  shown: number;
  entries: PostEntry[];
  voted: string[];
  /** Likes pro Eintrag der aktuellen Kette (nur in "tally") */
  chainLikes: number[] | null;
  /** Gesamt-Likes pro Spieler */
  likes: Record<string, number>;
}

/** Nur an den jeweiligen Spieler: was er in diesem Schritt bekommt */
export interface StillepostPrivate {
  round: number;
  task: 'write' | 'draw' | 'describe' | 'vote' | 'none';
  /** Satz zum Malen */
  text: string | null;
  /** "Zufällig"-Vorschlag für den Startsatz (seq zählt hoch) */
  suggest: { text: string; seq: number } | null;
  /** Bild zum Beschreiben */
  drawing: PostDrawing | null;
  done: boolean;
  /** Abstimmung: eigene Einträge der aktuellen Kette (dafür darf man nicht stimmen) */
  own: number[];
  myVote: number | null;
}

// ------------------------------------------------------------------ Sprüche-Duell

/** Ein Duell: zwei Antworten auf dieselbe Frage (Autoren erst ab der Auflösung öffentlich) */
export interface SpruecheDuel {
  answers: [string, string];
  /** null während der Abstimmung (anonym) */
  authors: [string, string] | null;
  votes: [number, number] | null;
  voters: [string[], string[]] | null;
  gained: [number, number] | null;
  /** "ABRÄUMER!": Index der Antwort mit allen Stimmen */
  sweep: 0 | 1 | null;
}

export interface SpruecheFinalAnswer {
  text: string;
  /** Autor erst in der Auflösung */
  by: string | null;
  votes: number | null;
  gained: number | null;
}

export interface SpruecheState {
  sub: 'intro' | 'answer' | 'vote' | 'reveal' | 'scores' | 'over';
  /** 1 … rounds, die letzte Runde ist das Finale */
  round: number;
  rounds: number;
  final: boolean;
  multiplier: number;
  endsIn: number;
  players: string[];
  /** Antwortphase: Anzahl beantworteter Fragen pro Spieler / benötigt */
  answered: Record<string, number>;
  need: number;
  /** Duell bzw. Finale: Frage, um die es gerade geht */
  prompt: string;
  match: number;
  matches: number;
  duel: SpruecheDuel | null;
  finalAnswers: SpruecheFinalAnswer[] | null;
  /** Wer abstimmen darf / schon abgestimmt hat */
  voters: string[];
  voted: string[];
  points: Record<string, number>;
  /** Punkte der letzten Runde (für die Zwischenwertung) */
  roundGain: Record<string, number>;
}

/** Nur an den jeweiligen Spieler */
export interface SpruechePrivate {
  round: number;
  sub: SpruecheState['sub'];
  /** Antwortphase: offene Fragen in Reihenfolge (id = Fragenindex der Runde) */
  todo: { id: number; prompt: string }[];
  answered: number;
  /** "Sicherheits-Spruch"-Vorschlag (seq zählt hoch) */
  suggest: { text: string; seq: number } | null;
  /** Abstimmung: eigene Antwort (Index) – dafür darf man nicht stimmen */
  mine: number | null;
  canVote: boolean;
  /** Eigene Stimme(n): Duell 0/1, Finale bis zu 3 Indizes */
  myVotes: number[];
  /** Finale: Abstimmung abgeschlossen */
  voteDone: boolean;
}

// ------------------------------------------------------------------ Pixel-Galerie

/** Ein Bild der Ausstellung (Bild-Kodierung siehe shared/pixel.ts) */
export interface PixelEntry {
  pic: string;
  /** Künstler – erst in der Auflösung öffentlich */
  by: string | null;
  /** Stimmen – erst in der Auflösung */
  votes: number | null;
}

export interface PixelState {
  sub: 'intro' | 'paint' | 'vote' | 'reveal' | 'scores' | 'over';
  round: number;
  rounds: number;
  /** Thema der Runde (alle malen dasselbe) */
  prompt: string;
  endsIn: number;
  players: string[];
  /** Malphase: bemalte Felder pro Spieler – die Bilder selbst bleiben bis zur Ausstellung geheim */
  filled: Record<string, number>;
  done: string[];
  /** Ausstellung (ab "vote"), anonym gemischt */
  gallery: PixelEntry[];
  /** Wer abstimmen darf / schon abgestimmt hat */
  voters: string[];
  voted: string[];
  /** Gesamtstimmen pro Spieler */
  points: Record<string, number>;
  /** Stimmen der letzten Runde */
  roundGain: Record<string, number>;
}

/** Nur an den jeweiligen Spieler */
export interface PixelPrivate {
  round: number;
  sub: PixelState['sub'];
  /** Eigenes Bild der Runde (zum Wiederherstellen nach Neuladen) */
  pic: string | null;
  done: boolean;
  /** Index des eigenen Bildes in der Ausstellung (dafür darf man nicht stimmen) */
  mine: number | null;
  canVote: boolean;
  myVote: number | null;
}

// ------------------------------------------------------------------ Controller-Spiele: Phantom-Jagd

export interface FangenHunter {
  x: number;
  y: number;
  dir: 1 | -1;
  moving: boolean;
  /** Restliche Abklingzeit des Sprints in ms */
  sprintLeft: number;
  sprinting: boolean;
  /** Fährte: 0 = kalt, 1 = lau, 2 = warm, 3 = heiß */
  heat: 0 | 1 | 2 | 3;
}

/** Kurz sichtbare Fußspur – echte und falsche (Ablenkung) sehen gleich aus */
export interface FangenPrint {
  id: number;
  x: number;
  y: number;
  angle: number;
  /** Restliche Sichtbarkeit in ms */
  ttl: number;
}

export interface FangenOutcome {
  runner: string;
  caught: boolean;
  by: string | null;
  survivedMs: number;
  /** Wo der Flüchtling am Ende war (erst nach der Runde öffentlich) */
  x: number;
  y: number;
}

export interface FangenState {
  sub: 'intro' | 'chase' | 'roundEnd' | 'over';
  endsIn: number;
  round: number;
  rounds: number;
  /** Wer gerade Flüchtling ist (die Position bleibt geheim!); bei zwei Phantomen das erste */
  runner: string;
  /** Alle Phantome der Runde (ab 7 Spielern zwei) */
  runners: string[];
  hunters: Record<string, FangenHunter>;
  prints: FangenPrint[];
  points: Record<string, number>;
  /** Nur in "roundEnd" / "over" (das erste Phantom) */
  outcome: FangenOutcome | null;
  /** Ergebnisse pro Phantom – Gefangene erscheinen schon während der Jagd (dann ist die Position egal) */
  outcomes: FangenOutcome[];
}

/** Nur an den Flüchtling: die eigene Position (die Fänger stehen öffentlich im GameState) */
export interface FangenPrivate {
  role: 'runner';
  x: number;
  y: number;
  dir: 1 | -1;
  decoyLeft: number;
  decoyActive: boolean;
  /** Schon gefangen (bei zwei Phantomen läuft die Runde weiter) */
  caught?: boolean;
  /** Das andere Phantom (ab 7 Spielern) */
  mate?: { x: number; y: number; caught: boolean } | null;
}


// ------------------------------------------------------------------ Spion unter Gästen

/** Öffentlich pro Spieler – welcher Gast er ist, steht hier NIE */
export interface SpionPlayer {
  out: boolean;
  outBy: string | null;
  balloons: number;
  /** Erledigte Aufträge – erscheint absichtlich verzögert */
  tasks: number;
  score: number;
  unmasks: number;
}

/** Eine Konfetti-Bombe im Flug (hit = null) bzw. geplatzt */
export interface SpionThrow {
  seq: number;
  by: string;
  /** Ziel-Gast (Index in `guests`) */
  g: number;
  hit: boolean | null;
  /** Getroffener Spieler (nur bei Treffer) */
  victim: string | null;
}

/** Gast mit Namensschild auf dem TV: enttarnt, Fehlwurf (kurz) oder Auflösung am Rundenende */
export interface SpionTag {
  g: number;
  id: string;
  why: 'out' | 'miss' | 'reveal';
}

export interface SpionState {
  sub: 'intro' | 'play' | 'reveal' | 'over';
  endsIn: number;
  round: number;
  rounds: number;
  /** Alle Gäste: [x, y, Flags] – siehe `packGuest()` in shared/spion.ts */
  guests: [number, number, number][];
  players: Record<string, SpionPlayer>;
  throws: SpionThrow[];
  tags: SpionTag[];
  /** Laufschrift oben auf dem TV */
  news: { seq: number; text: string } | null;
  /** Wer in dieser Runde alle Aufträge geschafft hat */
  winner: string | null;
}

/** Geheim – nur für den jeweiligen Spieler */
export interface SpionPrivate {
  /** Eigener Gast (Index in `guests`) */
  g: number;
  done: boolean[];
  /** ms, bis der nächste Auftrag zählt */
  cooldown: number;
  /** Auftragsort in Reichweite (-1 = keiner) */
  near: number;
  /** ms, bis das Erledigen fertig ist (0 = nicht dabei) */
  using: number;
  walking: boolean;
  chatting: boolean;
  out: boolean;
  note: { text: string; seq: number } | null;
}

// ------------------------------------------------------------------ Geisterjagd

export interface GeistHunter {
  x: number;
  y: number;
  /** Blickrichtung = Richtung der Taschenlampe (Radiant) */
  angle: number;
  moving: boolean;
  light: boolean;
  /** Akku 0–1 */
  battery: number;
  /** Akku leer → steht still und lädt */
  empty: boolean;
  /** Erschreckt (liegt am Boden) */
  down: boolean;
  /** Fortschritt der Wiederbelebung 0–1 */
  revive: number;
}

export interface GeistState {
  sub: 'intro' | 'play' | 'roundEnd' | 'over';
  endsIn: number;
  round: number;
  rounds: number;
  /** Wer in dieser Runde der Geist ist (öffentlich – nur die Position ist geheim); bei zwei Geistern der erste */
  ghostId: string;
  /** Alle Geister der Runde (ab 7 Spielern zwei) */
  ghostIds: string[];
  /** Summe der Geister-Leben (HUD) */
  health: number;
  maxHealth: number;
  /** Leben pro Geist (0 = gebannt) */
  ghostHp: Record<string, number>;
  /** Startleben pro Geist */
  ghostMax: number;
  hunters: Record<string, GeistHunter>;
  /** Nur gesetzt, solange der (erste) Geist sichtbar ist (Licht, Blitz, Berührung) */
  ghost: { x: number; y: number; why: 'light' | 'flash' | 'touch' } | null;
  /** Alle gerade sichtbaren Geister */
  ghosts: { id: string; x: number; y: number; why: 'light' | 'flash' | 'touch' }[];
  /** Zählt hoch bei jedem Blitz */
  flashSeq: number;
  /** Letzte Schreck-Aktion */
  lastScare: { victim: string; seq: number; by?: string } | null;
  /** Zuletzt gebannter Geist (Leben auf 0, bei zwei Geistern) */
  lastBanish: { id: string; seq: number } | null;
  lastRevive: { id: string; seq: number } | null;
  roundWinner: 'ghost' | 'hunters' | null;
  roundReason: string | null;
  points: Record<string, number>;
}

// ------------------------------------------------------------------ Sumo-Steg

export interface SumoPlayer {
  x: number;
  y: number;
  /** Blickrichtung für das Sprite */
  f: 1 | -1;
  alive: boolean;
  /** Rempelt gerade */
  dash: boolean;
  /** Restliche Abklingzeit des Remplers (ms) */
  cd: number;
  /** Gerade weggeschubst (rutscht, kann kurz nicht steuern) */
  stun: boolean;
  /** Zählt hoch bei jedem Treffer (Handy vibriert) */
  hits: number;
  wins: number;
  /** Wie oft man jemanden ins Wasser geschubst hat (alle Runden) */
  pushes: number;
  /** Verbindung weg (Gnadenfrist): eingefroren + unverwundbar, TV zeigt die Figur halbtransparent */
  away?: boolean;
}

export interface SumoState {
  sub: 'countdown' | 'play' | 'roundOver' | 'over';
  /** Serverzeit (Date.now()) dieses Standes – Wiedergabe-Uhr am TV (`client/host/interp.ts`) */
  t: number;
  endsIn: number;
  round: number;
  winRounds: number;
  /** COLS × ROWS Zeichen, siehe SumoTile in shared/sumo.ts */
  tiles: string;
  /** Die letzte Insel bricht (Sudden Death) */
  sudden: boolean;
  players: Record<string, SumoPlayer>;
  roundWinner: string | null;
  /** Zuschauer-Ebene: Lebende, Rundensieger, Wetten (siehe shared/spectator.ts) */
  spectator?: import('./spectator').SpectatorInfo;
  /** Geister (Ausgeschiedene): Abklingzeit der Welle (ms) */
  ghosts?: Record<string, { cd: number }>;
  /** Laufende Geister-Wellen: Start (x, y), Richtung (dx, dy), zurückgelegte Strecke d (px) */
  waves?: { seq: number; by: string; x: number; y: number; dx: number; dy: number; d: number }[];
}

// ------------------------------------------------------------------ Zauber-Arena

export interface ZauberPlayer {
  /** Füße, Welt-Koordinaten */
  x: number;
  y: number;
  /** Zielrichtung in Grad (0 = rechts, im Uhrzeigersinn) */
  a: number;
  hp: number;
  alive: boolean;
  /** Eilzauber aktiv */
  sprint: boolean;
  /** Gerade getroffen (fliegt, kann kurz nicht steuern) */
  stun: boolean;
  /** Steht in der Lava */
  lava: boolean;
  /** Restliche Abklingzeit ANGRIFF / EILE (ms) */
  cdA: number;
  cdB: number;
  /** Zählt hoch bei jedem erlittenen Treffer (Handy vibriert) */
  hits: number;
  wins: number;
  /** In die Lava befördert bzw. verpufft (alle Runden) */
  kills: number;
  /** Verursachter Feuerball-Schaden (alle Runden) */
  dmg: number;
}

export interface ZauberBolt {
  id: number;
  x: number;
  y: number;
  /** Flugrichtung in Grad */
  a: number;
  /** Wer ihn geworfen hat (Farbe) */
  o: string;
}

export interface ZauberFx {
  seq: number;
  type: 'hit' | 'puff' | 'clash' | 'fizzle';
  x: number;
  y: number;
  /** Betroffener Spieler */
  id?: string;
  /** Verursacher */
  by?: string;
}

export interface ZauberState {
  sub: 'countdown' | 'play' | 'roundOver' | 'over';
  endsIn: number;
  round: number;
  winRounds: number;
  maxRounds: number;
  /** Plattform: Form + Bröckel-Reihenfolge folgen aus seed + n (siehe shared/zauber.ts) */
  seed: number;
  n: number;
  /** So viele Kacheln der Reihenfolge haben Risse … */
  cracked: number;
  /** … und so viele sind schon in der Lava versunken */
  fallen: number;
  /** Die letzte Insel zerfällt */
  sudden: boolean;
  players: Record<string, ZauberPlayer>;
  bolts: ZauberBolt[];
  fx: ZauberFx[];
  roundWinner: string | null;
}

// ------------------------------------------------------------------ Bogen-Arena

export interface BogenPlayer {
  /** Füße, Arena-Koordinaten (0…480 × 0…250) */
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: 1 | -1;
  /** Zielrichtung 0–7 (siehe BOGEN_DIRS), −1 = geradeaus in Blickrichtung */
  aim: number;
  alive: boolean;
  ground: boolean;
  /** Hängt an einer Wand (rutscht) */
  wall: 0 | 1 | -1;
  /** Weicht gerade aus (fängt Pfeile) */
  dash: boolean;
  /** Restliche Abklingzeit des Ausweichens (ms) */
  cd: number;
  arrows: number;
  /** Übrige Farbbeutel-Pfeile bzw. Doppelpfeil-Schüsse */
  bombs: number;
  double: number;
  shield: boolean;
  /** Kurz unverwundbar (nach geplatztem Schild) */
  inv: boolean;
  /** Zählt bei jedem Schuss hoch (Effekt am TV) */
  shots: number;
  wins: number;
  /** Treffer über alle Runden (Pfeil, Kopfsprung, Bombe) */
  kills: number;
}

export interface BogenArrow {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0 = fliegt, 1 = steckt, 2 = fällt/liegt */
  s: 0 | 1 | 2;
  /** Winkel in Grad (für steckende/liegende Pfeile) */
  a: number;
  bomb: boolean;
}

export interface BogenFx {
  seq: number;
  type: 'hit' | 'stomp' | 'boom' | 'catch' | 'chest' | 'shield' | 'pickup';
  x: number;
  y: number;
  /** Betroffene(r) */
  id?: string;
  /** Verursacher */
  by?: string;
  power?: import('./bogen').BogenPower;
}

export interface BogenState {
  sub: 'countdown' | 'play' | 'roundOver' | 'over';
  /** Serverzeit (Date.now()) dieses Standes – Wiedergabe-Uhr am TV (`client/host/interp.ts`) */
  t: number;
  endsIn: number;
  round: number;
  winRounds: number;
  maxRounds: number;
  /** Index in BOGEN_STAGES */
  stage: number;
  players: Record<string, BogenPlayer>;
  arrows: BogenArrow[];
  chest: { x: number; y: number } | null;
  fx: BogenFx[];
  roundWinner: string | null;
  /** Zuschauer-Ebene: Lebende, Rundensieger, Wetten (siehe shared/spectator.ts) */
  spectator?: import('./spectator').SpectatorInfo;
}

/** Nur an den jeweiligen Spieler */
export type GeistPrivate =
  | { role: 'ghost'; x: number; y: number; lit: boolean; cooldown: number; hp?: number; out?: boolean; mates?: { x: number; y: number; out: boolean }[] }
  | { role: 'hunter'; fear: number };

// ------------------------------------------------------------------ Date Night: Ablauf

export interface DateCard {
  title: string;
  text: string;
  kicker: string;
  final: boolean;
}

export interface DateRunState {
  version: string;
  versionTitle: string;
  chapter: number;
  chapters: { title: string; kind: MiniKind }[];
  hearts: (number | null)[];
  totalHearts: number;
  maxHearts: number;
  card: DateCard | null;
  /** A und B: die beiden Date-Spieler */
  couple: [string, string];
}

// ------------------------------------------------------------------ Spielbrett

/**
 * Felder: dazu `blitz` (Blitz-Spiel für alle), `showdown` (1 gegen 1 um einen Cocktail), `bahn` (Teleport zur anderen
 * Station – Gartenbahn, Fähre bzw. Seilbahn je nach Brett, siehe `shared/boards.ts`)
 */
export type FieldType = 'start' | 'blue' | 'red' | 'event' | 'shop' | 'duel' | 'blitz' | 'showdown' | 'bahn';
/**
 * Items vom Kiosk (siehe ITEM_INFO): Doppelwürfel, Glückswürfel (1–3), Taxi zur Bar, Windstoß (alle anderen zurück),
 * Tauschring (Platz tauschen), Doppelcocktail, Cocktail-Klau, Schutzschild
 */
export type ItemKind = 'dice2' | 'klau' | 'taxi' | 'schild' | 'gluck' | 'wind' | 'ring' | 'doppel';

export interface BoardRoll {
  seq: number;
  playerId: string;
  value: number;
  path: number[];
  /**
   * roll = Würfel aufpoppen + loslaufen, cont = weiter nach einer Entscheidung (ohne Würfel), taxi = ein großer Hüpfer zur Bar,
   * bahn = mit Gartenbahn/Fähre/Seilbahn zur anderen Station
   */
  kind: 'roll' | 'cont' | 'taxi' | 'bahn';
}

/** Statistik pro Spieler über die ganze Party (für die Bonus-Cocktails am Ende) */
export interface BoardStats {
  /** Münzen aus Minispielen */
  miniCoins: number;
  /** Auf roten Feldern gelandet */
  red: number;
  /** Felder gelaufen */
  steps: number;
  /** An der Bar gekaufte Cocktails (Preisstaffel 10/15/20) */
  bought: number;
}

/** Offene Entscheidung des laufenden Spielers am Handy (Bar, Kiosk, Abzweigung, Teleport, Showdown-Gegner) */
export interface BoardAsk {
  seq: number;
  playerId: string;
  kind: 'bar' | 'shop' | 'fork' | 'bahn' | 'showdown';
  /** bar: Preis des Cocktails · bahn: Fahrpreis */
  price?: number;
  /** shop: Angebot (wechselndes Sortiment) */
  offer?: ItemKind[];
  /** fork: steht die Bar gerade am langen Weg? */
  barOnLong?: boolean;
  /** bahn: Zielstation */
  to?: number;
  /** showdown: mögliche Gegner */
  options?: string[];
}

/** Blitz-Spiele (Blitz-Feld für alle, Showdown 1 gegen 1): Tipp-Sturm, Stoppuhr, Schnellziehen – siehe BLITZ_GAMES */
export type BlitzKind = 'tipp' | 'stopp' | 'reflex';

/**
 * Laufendes Blitz-Spiel bzw. Showdown (im Schnelldurchlauf, wie das Duell). Kein Zeitlimit vor dem Start
 * (`ready`: los, wenn alle Verbundenen bereit sind bzw. beim Showdown beide – oder VIP/Laptop), danach Countdown,
 * eine feste Spieldauer und die Auflösung.
 */
export interface BoardBlitz {
  seq: number;
  kind: BlitzKind;
  mode: 'blitz' | 'showdown';
  /** Wer das Feld ausgelöst hat (Blitz) bzw. der Herausforderer (Showdown) */
  by: string;
  /** Wer mitspielt (Showdown: [Herausforderer, Gegner]) */
  ids: string[];
  sub: 'ready' | 'count' | 'play' | 'done';
  ready: string[];
  /** Restzeit der aktuellen Teilphase (ms, beim Senden berechnet; 0 = ohne Zeitlimit) */
  endsIn: number;
  /** reflex: das Signal ist da („JETZT!“) */
  go?: boolean;
  /** Werte: tipp = Anzahl, stopp = gestoppte ms, reflex = Reaktion in ms (−1 = Fehlstart) */
  scores: Record<string, number>;
  /** Ab `done`: Plätze (gleicher Wert = gleicher Platz; ohne Eingabe/Fehlstart nicht dabei) und Münzen */
  places?: string[][];
  coins?: Record<string, number>;
  /** Showdown ab `done`: Sieger (null = unentschieden), Text */
  winner?: string | null;
  result?: string;
}

/** Zwischenstand-Zeremonie nach einer Runde: Platz jetzt und vorher (null = neu dabei) */
export interface BoardStandingsRow {
  id: string;
  place: number;
  prev: number | null;
  cocktails: number;
  coins: number;
}
export interface BoardStandings {
  /** Gerade beendete Runde */
  round: number;
  rows: BoardStandingsRow[];
}

/** Großes Finale: Rangliste von hinten aufdecken (erst alle ab Platz 5, dann 4, 3, 2, 1) */
export interface BoardRanking {
  rows: { id: string; place: number; cocktails: number; coins: number }[];
  /** Aufdeck-Schritte von hinten: je eine Gruppe Spieler-IDs (Gleichstand = zusammen) */
  steps: string[][];
  /** So viele Schritte sind aufgedeckt */
  shown: number;
}

/**
 * Kurze Effekte fürs TV (Animationen, Jubeln/Trauern): laufende Nummer, der TV spielt jede einmal ab.
 * overtake = `by` zieht an `ids` vorbei (+Münzen), wind = Windstoß von `by` schiebt `ids` zurück, swap = Tauschring,
 * bahn = Teleport-Fahrt, cheer/sad = Figuren jubeln/trauern, doppel = Doppelcocktail wirkt, shield = Schild hält.
 * Ereignisse der Bretter: horn = Nebelhorn (`ids` 1 Feld zurück), gull = Möwe klaut, rock = Steinschlag (`n` Felder
 * zurück), fog = Nebel (nächster Wurf nur 1–3)
 */
export interface BoardFx {
  seq: number;
  kind: 'overtake' | 'wind' | 'swap' | 'bahn' | 'cheer' | 'sad' | 'doppel' | 'shield' | 'horn' | 'gull' | 'rock' | 'fog';
  ids: string[];
  by?: string;
  /** overtake: Münzen · wind: Felder zurück */
  n?: number;
}

export type DuelPick = 'share' | 'steal';

/** Duell „Teilen oder Klauen“ um einen Pott aus der Bank */
export interface BoardDuel {
  seq: number;
  /** Herausforderer (ist auf dem Duell-Feld gelandet) und Gegner */
  a: string;
  b: string;
  pot: number;
  /** choose = beide wählen geheim, reveal = TV deckt auf, done = Münzen verteilt */
  sub: 'choose' | 'reveal' | 'done';
  /** Wer schon gewählt hat (ohne Inhalt) */
  chosen: string[];
  /** Ab `reveal`: die Karten */
  picks?: Record<string, DuelPick>;
  /** Ab `done`: Ergebnis als Text */
  result?: string;
}

/** Geheime Infos am Brett (Event `private`): die eigene Duell-Wahl */
export interface BoardPrivate {
  duelPick: DuelPick | null;
}

/** Bonus-Cocktail am Ende („Minispiel-Star“, „Pechvogel“, „Wanderer“) */
export interface BoardAward {
  key: 'star' | 'pech' | 'wander';
  title: string;
  /** z. B. „Meiste Münzen aus Minispielen“ */
  desc: string;
  winners: string[];
  /** Bei Gleichstand: alle mit dem Bestwert – der Award geht an den, der in der Wertung am weitesten hinten liegt */
  tied?: string[];
  /** Wert der Gewinner, z. B. 38 (Münzen) */
  value: number;
  /** Einheit zum Wert, z. B. „Münzen“ */
  unit: string;
}

/**
 * Spiele-Roulette vor jedem Minispiel (nicht im Finale): drei Vorschläge am TV, Abstimmung am Handy (`board:vote`).
 * Kein Zeitlimit – fertig, wenn alle Verbundenen gestimmt haben oder VIP/Laptop beenden; Gleichstand per Los.
 */
export interface BoardRoulette {
  seq: number;
  offers: MiniKind[];
  /** Stimme pro Spieler: Index in `offers` (öffentlich, wie bei Lego Party – umentscheiden geht bis zur Auflösung) */
  votes: Record<string, number>;
  /** Gewinner (Index in `offers`), sobald aufgelöst – dann dreht das Rad am TV */
  pick: number | null;
  /** Gleichstand: unter diesen Vorschlägen hat das Los entschieden */
  tied?: number[];
}

/** Zeitbudget der Kurzparty (null = ohne Budget, z. B. 5/8 Runden) */
export interface BoardBudget {
  totalMs: number;
  /** Bisher verbraucht (der TV zählt zwischen zwei Zuständen selbst weiter) */
  usedMs: number;
  /** Das Budget hat beim letzten Minispiel die Auswahl eingeschränkt („nur noch kurze Spiele“) */
  tight: boolean;
}

export interface BoardState {
  /** Welches Brett (Themenwelt, `shared/boards.ts`) */
  board: import('./boards').BoardId;
  round: number;
  maxRounds: number;
  order: string[];
  /** Im Schnelldurchlauf: wer gerade läuft (Index in `order`) */
  turnIdx: number;
  /**
   * roll = Würfelfenster (alle gleichzeitig), moving = Züge nacheinander, roulette = Spiele-Roulette (Abstimmung),
   * intro = Minispiel-Ansage, standings = Zwischenstand-Zeremonie nach einer Runde, bonus = Bonus-Cocktails am Ende,
   * ranking = großes Finale (Rangliste von hinten)
   */
  sub: 'roll' | 'moving' | 'roulette' | 'intro' | 'standings' | 'bonus' | 'ranking';
  /** Spiele-Roulette (nur in `sub === 'roulette'`) */
  roulette?: BoardRoulette | null;
  /** Zeitbudget (Kurzparty) */
  budget?: BoardBudget | null;
  /** Kurzformen aktiv (`KURZFORM` in shared/games.ts) – aus mit „Lange Spiele“ */
  kurzform?: boolean;
  /** Minispiel-Pool der Party */
  pool?: import('./games').PartyPool;
  pos: Record<string, number>;
  coins: Record<string, number>;
  cocktails: Record<string, number>;
  /** Item im Inventar (höchstens eins) */
  items: Record<string, ItemKind | null>;
  /** Im Würfelfenster: wer sein Item für diesen Zug einsetzt (Doppelwürfel, Glückswürfel, Klau, Taxi, Windstoß, Tauschring) */
  using: Record<string, ItemKind>;
  /** Tauschring: mit wem getauscht wird */
  swapWith?: Record<string, string>;
  /** Nebel (Ereignis der Berghütte): der nächste Wurf dieser Spieler geht nur 1–3 */
  fog?: string[];
  barField: number;
  lastRoll: BoardRoll | null;
  /** Offene Entscheidung am Handy (nur im Schnelldurchlauf) */
  ask: BoardAsk | null;
  /** Laufendes Duell „Teilen oder Klauen“ */
  duel: BoardDuel | null;
  /** Laufendes Blitz-Spiel bzw. Showdown */
  blitz?: BoardBlitz | null;
  /** Zwischenstand-Zeremonie (`sub === 'standings'`) */
  standings?: BoardStandings | null;
  /** Großes Finale (`sub === 'ranking'`) */
  ranking?: BoardRanking | null;
  /** Letzte Effekte fürs TV (höchstens ein paar, jede mit eigener Nummer) */
  fx?: BoardFx[];
  /** Würfeln: Augenzahl pro Spieler, der schon gewürfelt hat (selbst oder – Handy weg, VIP – vom Server) */
  rolls: Record<string, number>;
  /** Endspurt: blaue/rote Felder zählen doppelt */
  double: boolean;
  /** Tageszeit für den TV: 0 = Morgen, ~0.8 = Sonnenuntergang (letzte Runde), 1 = Nacht (Finale, Bonus) */
  timeOfDay: number;
  stats: Record<string, BoardStats>;
  /** Bonus-Cocktails am Ende: `shown` Karten aufgedeckt, `revealed` = Gewinner der aktuellen Karte steht fest */
  bonus: { awards: BoardAward[]; shown: number; revealed: boolean } | null;
  /** Nachzügler, die diese Runde eingestiegen sind */
  joined: string[];
  /** Ereignistext für TV + Handys */
  message: string;
  messageSeq: number;
  nextMini: MiniKind | null;
  /** Ansage: das nächste Minispiel läuft in Teams nach Feldfarbe (sonst Jeder gegen jeden) */
  teams?: MiniTeams | null;
}

// ------------------------------------------------------------------ Ergebnisse

export interface ResultRow {
  playerId: string;
  place: number;
  detail: string;
  coins: number;
}

export interface ResultsState {
  title: string;
  subtitle: string;
  rows: ResultRow[];
  final: boolean;
  /** Einzelspiel (Arcade, Laptop-Auswahl, Einzelspiel aus der Lobby): Leaderboard-Punkte dieses Spiels pro Spieler */
  points?: Record<string, number>;
  /** Nur im Trinkspiel: Schlücke dieser Runde */
  sips?: Record<string, number>;
  /** Nur bei Date Night: gemeinsam verdiente Herzen */
  hearts?: number;
  maxHearts?: number;
}

/**
 * Siegerbühne im Ergebnis (`GameLive.winnerStage`): Die Sieger stehen am TV groß im Spotlight, bis das nächste Spiel
 * startet, und gehen per HOCKE-Knopf am Handy in die Hocke (Event `results:pose` mit `{ down }`, halten = unten bleiben,
 * das Handy wiederholt „unten“ alle 250 ms). Keine Bühne ohne echten Sieger (Date Night, Gemeinschaftsspiel, Trinkrunde).
 */
export interface WinnerStageState {
  /** Auf der Bühne: Platz 1 (Gleichstand: alle), höchstens 4 – verbundene Menschen zuerst */
  ids: string[];
  /** Wer gerade in der Hocke ist */
  down: string[];
  /** Wie oft jeder schon runtergegangen ist – der TV spielt auch Tipps nach, die zwischen zwei Sendungen schon vorbei waren */
  squats: Record<string, number>;
}

// ------------------------------------------------------------------ Gesamtzustand

/** `intro` = Regelkarte vor einem Minispiel (Ziel, Steuerung, „Bereit!“) – bei `WARMUP_KINDS` als Aufwärmrunde */
export type Phase = 'lobby' | 'board' | 'intro' | 'mini' | 'results' | 'story';

/**
 * Regelkarte vor dem Minispiel: Start erst, wenn alle verbundenen Mitspieler bereit sind – oder wenn der VIP
 * („▶ Jetzt starten“) bzw. der Laptop (Enter) ihn erzwingt. Kein Timer.
 * Aufwärmrunde (`warm`, Spiele aus `WARMUP_KINDS`): statt der Karte läuft das echte Spiel im Übungsmodus –
 * `GameLive.mini` ist dann dessen Snapshot, `inGame` die Übenden; TV und Handys zeigen Szene bzw. Controller des Spiels.
 */
export interface IntroState {
  kind: MiniKind;
  /** Wer gleich mitspielt (nur Verbundene – wer offline geht oder entfernt wird, fällt raus und blockiert nicht) */
  ids: string[];
  /** Wer „Bereit!“ gedrückt hat (Bots sofort) – nur Einträge aus `ids` */
  ready: string[];
  /** Laufende Nummer der Regelkarte (neue Karte = neue Nummer) */
  seq: number;
  /**
   * Alle Mitspieler hatten das Spiel heute schon (Abend bis 6 Uhr): Schnellkarte (Icon, Titel, Piktogramme, BEREIT –
   * keine Silhouette, kein Text), Aufwärmrunde ohne Start-Tafel, kürzere Ansage. Gewartet wird trotzdem auf alle.
   */
  short: boolean;
  /** Team-Minispiel vom Spielbrett (2 gegen 2, 1 gegen 3) */
  teams?: MiniTeams | null;
  /** Aufwärmrunde läuft: `mini` ist das Übungsspiel (nichts zählt), sonst die Regelkarte */
  warm?: boolean;
}

export type MiniSnapshot =
  | { kind: 'flunky'; state: FlunkyState }
  | { kind: 'wwe'; state: WweState }
  | { kind: 'sprint'; state: SprintState }
  | { kind: 'murder'; state: MurderState }
  | { kind: 'descent'; state: DescentState }
  | { kind: 'rhythm'; state: RhythmState }
  | { kind: 'wrap'; state: WrapState }
  | { kind: 'stars'; state: StarsState }
  | { kind: 'nhie'; state: NhieState }
  | { kind: 'hilo'; state: HiloState }
  | { kind: 'bomb'; state: BombState }
  | { kind: 'kingscup'; state: KingsState }
  | { kind: 'sup'; state: SupState }
  | { kind: 'tidy'; state: TidyState }
  | { kind: 'flieger'; state: FliegerState }
  | { kind: 'kurve'; state: KurveState }
  | { kind: 'arena'; state: ArenaState }
  | { kind: 'bowling'; state: BowlingState }
  | { kind: 'sekt'; state: SektState }
  | { kind: 'enten'; state: EntenState }
  | { kind: 'ttt'; state: TttState }
  | { kind: 'verstecken'; state: VerstState }
  | { kind: 'parcours'; state: ParcoursState }
  | { kind: 'kart'; state: KartState }
  | { kind: 'turm'; state: TurmState }
  | { kind: 'igel'; state: IgelState }
  | { kind: 'smash'; state: SmashState }
  | { kind: 'stillepost'; state: StillepostState }
  | { kind: 'fangen'; state: FangenState }
  | { kind: 'geist'; state: GeistState }
  | { kind: 'grill'; state: GrillState }
  | { kind: 'boule'; state: BouleState }
  | { kind: 'sumo'; state: SumoState }
  | { kind: 'kopfball'; state: KbState }
  | { kind: 'kopfkorb'; state: KbState }
  | { kind: 'tourist'; state: TourState }
  | { kind: 'sprueche'; state: SpruecheState }
  | { kind: 'bogen'; state: BogenState }
  | { kind: 'darts'; state: DartsState }
  | { kind: 'golf'; state: GolfState }
  | { kind: 'autoball'; state: AfbState }
  | { kind: 'werwolf'; state: WolfState }
  | { kind: 'wolfrunde'; state: WrState }
  | { kind: 'pixel'; state: PixelState }
  | { kind: 'wpistole'; state: WpistoleState }
  | { kind: 'zauber'; state: ZauberState }
  | { kind: 'angeln'; state: AngelnState }
  | { kind: 'koffer'; state: KofferState }
  | { kind: 'suess'; state: SuessState }
  | { kind: 'spion'; state: SpionState }
  | { kind: 'umzug'; state: UmzugState }
  | { kind: 'wackel'; state: WackelState }
  | { kind: 'funk'; state: FunkState }
  | { kind: 'schaetz'; state: SchaetzState }
  | { kind: 'lieder'; state: LiederState }
  | { kind: 'maexchen'; state: MaexState }
  | { kind: 'werwars'; state: WerwarsState }
  | { kind: 'lexikon'; state: LexState }
  | { kind: 'skisprung'; state: SkiState }
  | { kind: 'teppich'; state: TepState }
  | { kind: 'kugel'; state: KugelState }
  | { kind: 'band'; state: BandState }
  | { kind: 'maler'; state: MalerState }
  | { kind: 'uboot'; state: UbootState }
  | { kind: 'auktion'; state: AuktionState }
  | { kind: 'drache'; state: DracheState }
  | { kind: 'stirn'; state: StirnState }
  | { kind: 'geheimcode'; state: GcState }
  | { kind: 'entschaerfer'; state: EntState }
  | { kind: 'blitz'; state: BlitzState }
  | { kind: 'kartoffel'; state: KfState }
  | { kind: 'kletter'; state: KletterState }
  | { kind: 'werbinich'; state: WbState };

// ------------------------------------------------------------------ Handy-Fassung (Lasttest-Ticket 3)

/**
 * Was die Handys vom laufenden Minispiel bekommen (`MiniGame.phoneSnapshot()`): Der TV (Raum `hosts`) und die Bots
 * (`bots`, rechnen mit Positionen) bekommen den vollen `MiniSnapshot`, alle anderen Verbindungen diese Fassung. Spiele
 * ohne `phoneSnapshot()` schicken beiden dasselbe. Was nur der eigene Spieler braucht (Leben, Prozente, Munition …),
 * kommt per `privateFor()` – nur bei Änderung. Die Handy-Screens sind auf diese Typen geschrieben (`client/controller`,
 * `PhoneGameState`), der Compiler merkt also, wenn ein Screen ein Feld liest, das nicht mehr mitkommt.
 */
export type PhoneMiniSnapshot =
  | Exclude<MiniSnapshot, { kind: 'arena' | 'smash' | 'igel' | 'suess' | 'wackel' | 'kart' | 'kletter' }>
  | { kind: 'arena'; state: ArenaPhone }
  | { kind: 'smash'; state: SmashPhone }
  | { kind: 'igel'; state: IgelPhone }
  | { kind: 'suess'; state: SuessPhone }
  | { kind: 'wackel'; state: WackelPhone }
  | { kind: 'kart'; state: KartPhone }
  | { kind: 'kletter'; state: KletterPhone };

/** Bomben-Arena am Handy: Phase, Runde, Endspurt, Zuschauer-Leiste (ohne fremde Wetten) – kein Feld, keine Positionen */
export type ArenaPhone = Pick<ArenaState, 'sub' | 'endsIn' | 'round' | 'winRounds' | 'floodActive' | 'roundWinner'> & {
  spectator?: import('./spectator').PhoneSpectatorInfo;
};
/** Bomben-Arena: eigene Werte (`privateFor`) – Leben, Siege, Power-ups, eigene Wette/Bonus */
export type ArenaPrivate = Pick<ArenaPlayer, 'alive' | 'wins' | 'bombs' | 'range' | 'speed'> & { spec: import('./spectator').SpectatorOwn };

/** Smash-Arena am Handy: Phase, Figurenwahl offen, Uhr, Sieger, Zuschauer-Leiste (ohne fremde Wetten) */
export type SmashPhone = Pick<SmashState, 'sub' | 'pick' | 'endsIn' | 'winner'> & { spectator?: import('./spectator').PhoneSpectatorInfo };
/** Smash-Arena: eigener Kämpfer (`privateFor`) – Prozente, Leben, Abklingzeit, Aufladen, Waffe …, eigene Wette/Bonus */
export type SmashPrivate = Pick<
  SmashFighter,
  'anim' | 'pct' | 'stocks' | 'shield' | 'special' | 'cd' | 'cdMax' | 'char' | 'move' | 'charge' | 'held' | 'load' | 'hold' | 'ammo' | 'state' | 'kos'
> & { spec: import('./spectator').SpectatorOwn };

/** Waschbär-Bande am Handy: alles für Minikarte, Zug und Teams – ohne Effekte, Ziellinien, Schaden, Aufnahme */
export type IgelPhone = Pick<
  IgelState,
  | 'sub' | 'simul' | 'endsIn' | 'seed' | 'w' | 'ops' | 'opsFrom' | 'water' | 'wind' | 'teams' | 'squads' | 'turn' | 'active' | 'activeHog'
  | 'next' | 'weapon' | 'locked' | 'shotsLeft' | 'suddenDeath' | 'suddenIn' | 'maxHp' | 'theme'
> & {
  hogs: Pick<IgelHog, 'id' | 'owner' | 'x' | 'y' | 'hp' | 'state' | 'rope' | 'chute'>[];
  objs: Pick<IgelObj, 'type' | 'x' | 'y'>[];
  projs: { x: number; y: number }[];
};

/** Kart-Rennen am Handy: die Verfolger-Ansicht braucht fast alles – nur Splitscreen-Aufteilung und Zieleinlauf fallen weg */
export type KartPhone = Omit<KartState, 'panes' | 'view' | 'finishOrder'>;

/** Laufender Zustand, wie ihn ein Handy bekommt */
export type PhoneLive = Omit<GameLive, 'mini'> & {
  mini: PhoneMiniSnapshot | null;
  /**
   * Handy-Modus (kein TV) bei Spielen mit TV-Welt (`handyTvPicture()`): der volle Stand wie am TV – das Handy zeigt damit
   * die TV-Szene selbst (`client/controller/miniTv.ts`). Fehlt sonst – und bei Spielen ohne Handy-Fassung, deren `mini`
   * schon der volle Stand ist: dann steht nur `tvSame` (nicht doppelt senden), das Handy setzt `tvMini = mini`.
   */
  tvMini?: MiniSnapshot;
  tvSame?: true;
};
/** `meta` + Handy-Stand – das, was die Handy-Screens lesen (`store.state`) */
export type PhoneGameState = GameMeta & PhoneLive;

/**
 * Selten wechselnde Daten (Spielerliste, Leaderboards, Beitritts-Link, Zähler).
 * Kommt als eigenes Event `meta` – nur bei Änderung, beim Verbinden einmal komplett.
 */
export interface GameMeta {
  players: PlayerPublic[];
  joinUrl: string;
  /** Online-Adresse über den Cloudflare-Tunnel (`npm run online` bzw. ONLINE_URL), sonst null */
  onlineUrl: string | null;
  customNhieCount: number;
  botCount: number;
  /** Stärke der Lobby-Bots (VIP schaltet um) */
  botSkill: import('./players').BotSkill;
  /** Farbsicht-Modus des TVs (VIP/Laptop-Taste F) – TV und Handys rechnen die Spielerfarben selbst um (`shared/farbsicht.ts`) */
  colorMode?: import('./farbsicht').ColorMode;
  /** Ewige Tabelle: Punkte pro Spielername über alle Abende (dauerhaft gespeichert, ohne Bots) */
  leaderboard: LeaderEntry[];
  customQuestionCount: number;
  /** Eigene Startsätze für Stille Post */
  customPostCount: number;
  /** Eigene Fragen fürs Sprüche-Duell */
  customQuipCount: number;
  /** Eigene Fragen für „Wer war's?“ */
  customWerwarsCount: number;
  /** Leaderboard des Abends: Punkte über alle Einzelspiele seit Serverstart bzw. letztem Zurücksetzen */
  session: SessionState;
  /**
   * Tageszeit 0…1 (0 Morgen, 0.35 Mittag, 0.8 Sonnenuntergang, 1 Nacht) für Himmel/Licht in allen Szenen –
   * im Party-Modus vom Spielbrett, sonst von der echten Uhrzeit (`shared/daytime.ts`)
   */
  timeOfDay: number;
  /** Abend-Statistik: „Titel des Abends“ aus dem Ereignisprotokoll (server/fx.ts) – ändert sich nur nach einem Spiel */
  evening?: EveningStats;
  /** Spiele mit Feedback von Marlon (`docs/status.json`) – Arcade-Sortierung „Getestet zuerst“ (`arcadeSections()`) */
  reviewed: MiniKind[];
  /**
   * Handy-Modus (unterwegs ohne TV): kein TV verbunden (bzw. `HANDY_MODUS=1`) → die Lobby bietet nur `HANDY_KINDS` an,
   * kein Spielbrett/keine Story, und die Screens zeigen am Handy, was sonst nur der TV zeigt (`handyMode()`).
   */
  handy?: boolean;
  /**
   * Wer im laufenden Minispiel (bzw. in der Aufwärmrunde) mitspielt (wer später zurückkommt, schaut zu).
   * Steht in `meta`, weil es sich nur beim Spielstart ändert (Lasttest-Ticket 5) – die Clients lesen es aus dem
   * zusammengesetzten `GameState`.
   */
  inGame?: string[] | null;
}

/** Antwort auf `host:hello`: darf diese TV-Seite den Laptop steuern, und läuft sie über den Online-Tunnel? */
export interface HostInfo {
  local: boolean;
  online: boolean;
}

/** Laufender Zustand (Phase, Minispiel, Brett, Ergebnis) – Event `state`, bis zu 25-mal pro Sekunde. */
export interface GameLive {
  phase: Phase;
  partyActive: boolean;
  /** Im Lobby-Menü gewählter Spielmodus */
  mode: GameMode;
  date: DateRunState | null;
  /** Trinkspiel läuft */
  drinkActive: boolean;
  arcadeActive: boolean;
  /**
   * Spielbrett – nur in Phase `board` (Lasttest-Ticket 1: ≈ 5 KB, gelesen nur von Brett-Szene, Brett-Screens und Bots auf
   * dem Brett). Während Regelkarte, Minispiel und Ergebnis einer Party null – dort zählt `partyActive`.
   */
  board: BoardState | null;
  /**
   * Laufende Nummer des Stands (Lasttest-Ticket 6, Flusskontrolle): TV und Handys bestätigen sie mit `state:ack`.
   * Wer mit `FLOW_WINDOW` Ständen im Rückstand ist (WLAN-Loch, App im Hintergrund), bekommt keine weiteren – nach der
   * Bestätigung gleich den neuesten (server/room.ts).
   */
  stateSeq?: number;
  /** Laufendes Minispiel – in Phase `intro` mit `intro.warm` das Übungsspiel der Aufwärmrunde */
  mini: MiniSnapshot | null;
  /**
   * Laufende Nummer der Minispiel-Instanz (Aufwärmrunde, frische Übungsrunde, echtes Spiel): Wechselt sie, startet
   * der TV die Szene neu (`create()` setzt alles zurück) und das Handy baut den Screen neu.
   */
  miniSeq?: number;
  results: ResultsState | null;
  /** Siegerbühne (nur in Phase `results`, wenn es einen Sieger gibt) – wer oben steht und wer gerade hockt */
  winnerStage?: WinnerStageState | null;
  /** Arcade: „Alle dürfen wählen“ – Stimmen der Spieler für das nächste Spiel (null = aus) */
  arcadeVote?: ArcadeVoteState | null;
  /** Lobby-Halle (nur Phase `lobby`): Spiele auf den Automaten, Rampenlicht, im Arcade-Modus die laufenden Figuren */
  lobby?: import('./lobby').LobbyHallState | null;
  /** Kann der VIP (bzw. der Laptop) gerade etwas überspringen? (Zug, Phase, Info-Screen) – sonst null */
  skippable?: SkipInfo | null;
  /** Ergebnis eines Einzelspiels: „Nochmal“ möglich? (null = kein Einzelspiel bzw. nicht im Ergebnis) */
  nochmal: NochmalState | null;
  /** Regelkarte (nur in Phase `intro`) */
  intro?: IntroState | null;
  /** Lobby: Leaderboard des Abends groß auf dem TV */
  showBoard: boolean;
  /** Lobby: gespeicherte Party (data/party.json), die der VIP fortsetzen kann */
  partyResume?: PartyResumeInfo | null;
  /** Lobby: Brett-Wahl für die nächste Party (VIP am Handy, Laptop per Zahlentaste) – bleibt den Abend über */
  partyBoard?: import('./boards').BoardPick;
  /** Zuschauer-Emotes der letzten Sekunden (Ringpuffer, siehe shared/spectator.ts) */
  emotes?: import('./spectator').EmoteEntry[];
  /** Laufendes Turnier (Playlist mit Gesamtwertung) – null, wenn keins läuft */
  turnier?: TurnierState | null;
}

/** Kurzinfo zur gespeicherten Party für den „Party fortsetzen?“-Knopf */
export interface PartyResumeInfo {
  /** Brett der gespeicherten Party (alte Stände ohne Brett = Gartenfest) */
  board?: import('./boards').BoardId;
  round: number;
  maxRounds: number;
  names: string[];
  savedAt: number;
}

/** Was TV, Handy und Bots lesen: `meta` + `state` zusammengeführt ({ ...meta, ...live }). */
export interface GameState extends GameMeta, GameLive {}

/** Eine Zeile im Leaderboard des Abends */
export interface SessionRow {
  id: string;
  name: string;
  look: Look;
  points: number;
  games: number;
  wins: number;
  /** Aktueller Platz (Gleichstand = gleicher Platz) */
  rank: number;
  /** Platz vor dem zuletzt gewerteten Spiel (null = erstes Spiel des Abends bzw. neu dazugekommen) */
  prevRank: number | null;
  /** Punkte aus dem zuletzt gewerteten Spiel (null = war nicht dabei) */
  last: number | null;
  /** online · offline (Handy kurz weg). Wer ganz weg ist (entfernt / Frist abgelaufen), steht nicht in der Tabelle. */
  status: 'online' | 'offline';
  bot?: boolean;
}

/** Gleiches Spiel mehrmals hintereinander (z. B. Kart-Grand-Prix): Zwischenstand der Serie */
export interface SessionSeries {
  kind: MiniKind;
  /** Wie viele Spiele dieser Serie gewertet sind (1 = erstes) */
  round: number;
  /** z. B. „Rennen 3“ */
  label: string;
  /** Spieler-ID → Punkte in dieser Serie */
  totals: Record<string, number>;
}

export interface SessionState {
  rows: SessionRow[];
  /** Gewertete Spiele des Abends */
  games: number;
  series: SessionSeries | null;
}

/** VIP/Laptop im Ergebnis eines Einzelspiels: dasselbe Spiel nochmal */
export interface NochmalState {
  kind: MiniKind;
  /** z. B. „Rennen 4“ (nächstes Spiel der Serie) */
  next: string;
  /** Zusatz, z. B. „Strecke: Hafen“ */
  detail?: string;
  /** Warum gerade nicht möglich (z. B. zu wenige Spieler) */
  disabled?: string;
  /** Arcade-Modus: „Zufälliges Spiel“ anbieten */
  random: boolean;
}

/**
 * Überspringen per VIP-Menü (Handy) bzw. Taste S am Laptop – nur in Zug-/Warte-Phasen, nie in Echtzeit-Spielen.
 * `label` ist der fertige Knopftext („Bens Wurf überspringen“, „Abstimmung beenden“).
 */
export interface SkipInfo {
  label: string;
  /** Reiner Info-Screen (Auflösung, Intro, Zwischenstand) – niemand muss etwas tun */
  info?: boolean;
}

/** Arcade-Abstimmung in der Lobby: jeder Spieler hat höchstens eine Stimme */
export interface ArcadeVoteState {
  /** Spieler-ID → gewähltes Spiel (nur verbundene Spieler) */
  votes: Record<string, MiniKind>;
}

export interface LeaderEntry {
  name: string;
  points: number;
  games: number;
  wins: number;
  perGame: Partial<Record<MiniKind, { points: number; plays: number; wins: number }>>;
}

export type PrivateState =
  | { kind: 'murder'; state: MurderPrivate }
  | { kind: 'flieger'; state: FliegerPrivate }
  | { kind: 'ttt'; state: TttPrivate }
  | { kind: 'verstecken'; state: VerstPrivate }
  | { kind: 'stillepost'; state: StillepostPrivate }
  | { kind: 'fangen'; state: FangenPrivate }
  | { kind: 'geist'; state: GeistPrivate }
  | { kind: 'tourist'; state: TourPrivate }
  | { kind: 'sprueche'; state: SpruechePrivate }
  | { kind: 'werwolf'; state: WolfPrivate }
  | { kind: 'wolfrunde'; state: WrPrivate }
  | { kind: 'pixel'; state: PixelPrivate }
  | { kind: 'spion'; state: SpionPrivate }
  | { kind: 'funk'; state: FunkPrivate }
  | { kind: 'schaetz'; state: SchaetzPrivate }
  | { kind: 'lieder'; state: LiederPrivate }
  | { kind: 'maexchen'; state: MaexPrivate }
  | { kind: 'werwars'; state: WerwarsPrivate }
  | { kind: 'maler'; state: MalerPrivate }
  | { kind: 'lexikon'; state: LexPrivate }
  | { kind: 'hilo'; state: import('./busfahrer').BusPrivate }
  | { kind: 'uboot'; state: UbootPrivate }
  | { kind: 'auktion'; state: AuktionPrivate }
  | { kind: 'stirn'; state: StirnPrivate }
  | { kind: 'geheimcode'; state: GcPrivate }
  | { kind: 'entschaerfer'; state: EntPrivate }
  | { kind: 'igel'; state: IgelPrivate }
  | { kind: 'arena'; state: ArenaPrivate }
  | { kind: 'smash'; state: SmashPrivate }
  | { kind: 'suess'; state: SuessPrivate }
  | { kind: 'wackel'; state: WackelPrivate }
  | { kind: 'kletter'; state: KletterPrivate }
  | { kind: 'werbinich'; state: WbPrivate }
  | { kind: 'board'; state: BoardPrivate }
  | null;

export interface JoinRequest {
  name: string;
  look: Look;
  playerId?: string;
  /** Testspieler (Bots) melden sich so an – manche Spiele geben ihnen Hinweise */
  bot?: boolean;
  /** Kart-Rennen: gespeicherte Ansichts-Wahl des Handys (TV-Splitscreen oder eigene Ansicht am Handy) */
  kartView?: 'phone' | 'tv';
}

export interface JoinResponse {
  ok: boolean;
  playerId?: string;
  error?: string;
  /** Dieser Spieler wurde entfernt → Handy zeigt „Du wurdest aus der Runde entfernt“ */
  kicked?: boolean;
}

/** Antwort auf Kick-Befehle (VIP-Handy / Laptop) */
export interface KickResponse {
  ok: boolean;
  error?: string;
  removed?: number;
}

/** Erstes Event nach dem Verbinden: Server-Start-ID + alle Minispiele, die der Server kennt */
export interface ServerHello {
  boot: string;
  kinds: string[];
}

export interface StartRequest {
  /** 'top' = meiste Stimmen, 'favorites' = Zufall aus den gewählten Spielen (Arcade-Abstimmung), 'turnier' = Playlist mit Gesamtwertung */
  mode: 'party' | 'date' | 'drink' | 'random' | 'top' | 'favorites' | 'turnier' | MiniKind;
  /** Turnier: ID der Playlist aus `TURNIER_PLAYLISTS` bzw. 'custom' */
  playlist?: string;
  /** Turnier „Eigene“: 3–6 Spiele in Reihenfolge */
  kinds?: MiniKind[];
  rounds?: number;
  /** Party-Modus: auch lange Minispiele (> 4 min) aufs Brett – und alle Spiele in voller Länge (keine Kurzformen) */
  longGames?: boolean;
  /** Party-Modus: Kurzparty (3 Runden, Zeitbudget 45 min, siehe `KURZPARTY`) */
  kurzparty?: boolean;
  /** Party-Modus: Minispiel-Pool (Standard „alle“) */
  pool?: import('./games').PartyPool;
  /** Party-Modus: Favoriten des VIP-Geräts (☆ in der Arcade-Übersicht, nur für den Pool „Favoriten“) */
  favorites?: MiniKind[];
  /** Party-Modus: Spiele-Roulette vor jedem Minispiel (Standard an) */
  roulette?: boolean;
  /** Party-Modus: gespeicherten Brettstand (data/party.json) fortsetzen */
  resume?: boolean;
  /** Party-Modus: Brett erzwingen (Bots `--board=`; sonst gilt die Brett-Wahl der Lobby, `GameLive.partyBoard`) */
  board?: import('./boards').BoardPick;
  version?: string;
}

// ------------------------------------------------------------------ Funkfrequenz

/** intro (Rundenbanner) → clue (Funker überlegt) → tune (Team dreht) → bet (Gegner wetten) → reveal → … → over */
export type FunkSub = 'intro' | 'clue' | 'tune' | 'bet' | 'reveal' | 'over';

export type FunkSide = 'left' | 'right';

export interface FunkReveal {
  /** Das geheime Ziel (0–100) – erst in der Auflösung öffentlich */
  target: number;
  dial: number;
  /** Punkte fürs funkende Team (0/2/3/4) */
  points: number;
  /** Mehrheitswette des Gegnerteams (null = Gleichstand/keine Stimmen) */
  bet: FunkSide | null;
  betRight: boolean | null;
  gains: Record<Team, number>;
}

/** Öffentlicher Zustand – das Ziel steht erst in `reveal` */
export interface FunkState {
  sub: FunkSub;
  round: number;
  rounds: number;
  endsIn: number;
  /** Zählt jede Phase hoch (Screen-Keys) */
  phaseNo: number;
  teams: Record<Team, string[]>;
  score: Record<Team, number>;
  /** Team, das gerade funkt */
  active: Team;
  funker: string;
  /** Bestätigt den Tipp (aus dem funkenden Team, nicht der Funker) */
  captain: string | null;
  /** Pole [links, rechts] */
  pair: [string, string];
  /** Optional getippter Hinweis des Funkers */
  clue: string | null;
  /** Zeiger = Mittelwert der Regler (0–100) */
  dial: number;
  /** Regler der Team-Mitglieder, die schon gedreht haben */
  dials: Record<string, number>;
  /** Tipp steht */
  locked: boolean;
  /** Wetten des Gegnerteams */
  bets: Record<string, FunkSide>;
  reveal: FunkReveal | null;
  winScore: number;
  /** Wie oft jemand schon Funker war */
  funkCount: Record<string, number>;
}

export interface FunkPrivate {
  round: number;
  role: 'funker' | 'team' | 'gegner';
  /** Nur für den Funker */
  target: number | null;
  /** Nur für Testspieler im funkenden Team: „gehörter“ Hinweis (das Ziel; der Bot streut selbst) */
  botHint?: number;
}

// ------------------------------------------------------------------ Schätzkönig (à la Wits & Wagers)

/** Eine Karte auf dem Zahlenstrahl: gleiche Antworten teilen sich eine Karte */
export interface SchaetzCard {
  value: number;
  /** Wer diese Zahl geschätzt hat */
  by: string[];
  /** Quote pro Chip (Mitte ×2, außen ×3/×4) */
  odds: number;
}

export interface SchaetzState {
  /**
   * guess = Zahl eintippen · line = Karten fliegen auf den Zahlenstrahl · bet = Chips setzen ·
   * truth = Gruppenfrage: VIP tippt die richtige Zahl ein · drum = Trommelwirbel · reveal = Auflösung ·
   * scores = Zwischenstand · over = Ende
   */
  sub: 'guess' | 'line' | 'bet' | 'truth' | 'drum' | 'reveal' | 'scores' | 'over';
  round: number;
  rounds: number;
  endsIn: number;
  question: string;
  unit: string;
  /** Gruppenfrage über diesen Spieler (sonst null) */
  subject: string | null;
  players: string[];
  /** Wer schon geschätzt hat (Zahlen bleiben bis `line` geheim) */
  guessed: string[];
  /** Aufsteigend sortiert, ab `line` */
  cards: SchaetzCard[] | null;
  /** Quote des Felds „Alle zu hoch“ (Index −1, ganz links) */
  lowOdds: number;
  /** Gesetzte Chips pro Spieler: Kartenindizes (−1 = „Alle zu hoch“), höchstens `SCHAETZ.CHIPS` */
  chips: Record<string, number[]>;
  /** Wer alle Chips gesetzt hat */
  betDone: string[];
  /** Richtige Antwort – erst ab `reveal` */
  answer: number | null;
  /** Gruppenfrage ohne Eingabe des VIP: Median der Schätzungen zählt */
  answerByMedian: boolean;
  /** Gewinnerkarte (−1 = „Alle zu hoch“), ab `reveal` */
  winner: number | null;
  /** Punkte dieser Runde pro Spieler (ab `reveal`) */
  gain: Record<string, number> | null;
  points: Record<string, number>;
}

export interface SchaetzPrivate {
  round: number;
  /** Eigene Schätzung dieser Runde */
  guess: number | null;
}

// ------------------------------------------------------------------ Guess the Song (à la SongPop, intern „lieder“)

/** Woher der Ton einer Runde kommt: eingebauter 8-Bit-Song, eigene Datei (`data/lieder/`) oder Hörprobe (Deezer, nur mit LIEDER_VORSCHAU=deezer) */
export type LiederQuelle = 'synth' | 'datei' | 'vorschau';

/** Ein wählbares Genre (eingebaut oder eigener Ordner unter `data/lieder/`) */
export interface LiederGenreInfo {
  id: string;
  name: string;
  icon: string;
  /** So viele Lieder (mit Ton-Quelle) stehen zur Wahl */
  n: number;
}

export interface LiederAnswer {
  title: string;
  artist: string;
  year: number | null;
  /** Index der richtigen Antwort in `options` */
  index: number;
}

export interface LiederState {
  /**
   * pick = Genres wählen · genres = Übersicht, wer was gewählt hat · prep = Ansage der Runde (TV lädt den Song) ·
   * play = Song läuft, alle tippen · reveal = Auflösung · over = Ende
   */
  sub: 'pick' | 'genres' | 'prep' | 'play' | 'reveal' | 'over';
  round: number;
  rounds: number;
  endsIn: number;
  players: string[];
  /** So viele Genres wählt jeder (1 gegen 1: 4) */
  perPlayer: number;
  /** Wählbare Genres */
  genres: LiederGenreInfo[];
  /** Wer seine Genres schon bestätigt hat (die Wahl selbst bleibt bis `genres` geheim) */
  picked: string[];
  /** Ab `genres`: Wahl aller Spieler */
  picks: Record<string, string[]> | null;
  /** Ab `genres`: Rundenplan – welches Genre von wem */
  plan: { genre: string; owner: string }[] | null;
  /** Genre der aktuellen Runde (bei leerem Genre ein Ersatz) und wessen Wahl es war */
  genre: string | null;
  owner: string | null;
  /** Titel zum Antippen (ab `play`, 4 → 6 → 8) */
  options: string[];
  /** Wer schon getippt hat (was, bleibt bis `reveal` geheim) */
  answered: string[];
  /**
   * Ton für den TV (ab `prep`, sobald gefunden): `/api/lieder/ton/<token>` liefert die Datei bzw. leitet zur Hörprobe
   * weiter (ab Sekunde `start`) – bei `synth` (eingebaute 8-Bit-Songs) kommt dort nur die Song-ID als JSON.
   * Der Token verrät den Titel nicht.
   */
  audio: { token: string; start: number; kind: LiederQuelle } | null;
  /** Ab `reveal` */
  answer: LiederAnswer | null;
  /** Ab `reveal`: Spieler → gewählter Index */
  choices: Record<string, number> | null;
  /** Ab `reveal`: Spieler → benötigte Zeit (ms) */
  times: Record<string, number> | null;
  /** Ab `reveal`: Punkte dieser Runde */
  gain: Record<string, number> | null;
  /** Ab `reveal`: schnellste richtige Antwort */
  first: string | null;
  points: Record<string, number>;
  /** Quellenhinweis des Tons (z. B. „Hörprobe: Apple Music“), null bei eigenen Dateien */
  credit: string | null;
  /** Kurzer Hinweis auf dem TV („Song hakt – der nächste!“, „Kein Ton gefunden“) */
  note: string | null;
}

export interface LiederPrivate {
  round: number;
  /** Eigene, bestätigte Genre-Wahl */
  picks: string[];
  /** Eigene Antwort dieser Runde */
  choice: number | null;
  /** Nur für Testspieler: Index der richtigen Antwort (der Bot „erkennt“ den Song nicht immer) */
  botAnswer?: number;
}

// ------------------------------------------------------------------ Mäxchen (Würfel-Bluff)

/** Eine Ansage: wer, welcher Wert (Rangfolge in `shared/maexchen.ts`) */
export interface MaexClaim {
  by: string;
  value: number;
}

/** Auflösung einer Kette: Aufdecken (Phase `lift` → `reveal`) oder geglaubtes Mäxchen */
export interface MaexReveal {
  /** Wer angesagt hat */
  by: string;
  /** Wer aufdeckt bzw. das Mäxchen glaubt */
  doubter: string;
  claimed: number;
  /** null = noch unter dem Becher (Phase `lift`) bzw. nie aufgedeckt (Mäxchen geglaubt) */
  dice: [number, number] | null;
  actual: number | null;
  /** Ansage war höher als der echte Wurf (null = noch offen / nicht aufgedeckt) */
  lied: boolean | null;
  loser: string | null;
  /** Leben bzw. Schlücke */
  cost: number;
  /** Mäxchen geglaubt, ohne aufzudecken */
  accepted: boolean;
  /** Verlierer ist dadurch ausgeschieden (Arcade) */
  out: boolean;
}

export interface MaexState {
  /** Sitzordnung im Uhrzeigersinn */
  order: string[];
  /** Wer gerade dran ist (würfelt/zweifelt bzw. sagt an) */
  turn: string;
  /**
   * roll = glauben (schütteln) oder aufdecken, announce = Wert ansagen,
   * lift = Becher wird gehoben (Trommelwirbel), reveal = Würfel offen
   */
  sub: 'roll' | 'announce' | 'lift' | 'reveal' | 'over';
  /** Zählt jede Phase hoch (Screen-Keys, Countdown) */
  phaseNo: number;
  endsIn: number;
  /** Runde um den Tisch (1-basiert) */
  round: number;
  rounds: number;
  /** Letzte Ansage der laufenden Kette (null = neue Kette, jeder Wert erlaubt) */
  claim: MaexClaim | null;
  /** Alle Ansagen der laufenden Kette (für den TV-Verlauf) */
  chain: MaexClaim[];
  /** Becher geschüttelt (TV: Klackern) */
  rollSeq: number;
  reveal: MaexReveal | null;
  /** Trinkspiel: Schlücke statt Leben */
  drink: boolean;
  /** Arcade: Leben pro Spieler (Trinkspiel: alle bleiben dabei, `lives` bleibt voll) */
  lives: Record<string, number>;
  sips: Record<string, number>;
  /** Ausgeschiedene in Reihenfolge (Arcade) */
  out: string[];
  /** Erfolgreiche Bluffs (geglaubt, obwohl gelogen) – nur fürs Ergebnis */
  bluffs: Record<string, number>;
  /** Zuschauer-Ebene: Lebende, Wetten (siehe shared/spectator.ts) */
  spectator?: import('./spectator').SpectatorInfo;
}

/** Nur für den, der gerade unter seinen Becher schaut */
export interface MaexPrivate {
  phaseNo: number;
  dice: [number, number];
  value: number;
}

// ------------------------------------------------------------------ Wer war's?

/** Auflösung einer Runde: wer war's, wer hat wen getippt, wer bekommt was */
export interface WerwarsReveal {
  author: string;
  /** Tipper → getippter Spieler (nur echte Tipps, nicht die Schein-Tipps des Autors) */
  guesses: Record<string, string>;
  /** Wer richtig lag */
  correct: string[];
  /** Punkte dieser Runde pro Spieler */
  gains: Record<string, number>;
  /** 'hidden' = niemand hat den Autor erraten, 'sneaky' = höchstens ein Drittel lag richtig */
  bonus: 'hidden' | 'sneaky' | null;
}

export interface WerwarsState {
  sub: 'intro' | 'answer' | 'guess' | 'reveal' | 'scores' | 'over';
  endsIn: number;
  players: string[];
  /** Fragen pro Spieler (2, ab 7 Spielern 1) */
  need: number;
  /** Schreibphase: beantwortete Fragen pro Spieler */
  answered: Record<string, number>;
  /** Raten: aktuelle Antwort (1 … rounds) */
  round: number;
  rounds: number;
  question: string;
  answer: string;
  /**
   * Wie viele schon getippt haben / tippen können – nur Zahlen, keine Namen: Der Autor tippt zum Schein mit,
   * sonst verriete ihn die Liste derer, die (nicht) abstimmen.
   */
  votedCount: number;
  voterCount: number;
  reveal: WerwarsReveal | null;
  points: Record<string, number>;
}

/** Nur an den jeweiligen Spieler */
export interface WerwarsPrivate {
  sub: WerwarsState['sub'];
  round: number;
  /** Schreibphase: offene Fragen (id = Fragenindex) */
  todo: { id: number; question: string }[];
  answered: number;
  /** „Zufallsantwort“-Vorschlag (seq zählt hoch) */
  suggest: { text: string; seq: number } | null;
  /** Raten: Das ist meine eigene Antwort (dann ist der eigene Tipp nur Schein) */
  mine: boolean;
  myGuess: string | null;
}

// ------------------------------------------------------------------ Team-Minispiele vom Spielbrett

/**
 * Vorgegebene Teams für ein Minispiel („2 gegen 2“, „1 gegen 3“). Das Spielbrett leitet sie aus der Feldfarbe ab
 * (`Board.teamsByField()`): Rot = Team Gelb (A), Blau/Start = Team Blau (B), Ereignisfeld = kleinere Seite.
 * Bei ungleichen Teams startet das kleinere mit Vorsprung (`teamHandicap()` in `shared/games.ts`) und bekommt
 * bei Sieg doppelte Münzen.
 */
export interface MiniTeams {
  A: string[];
  B: string[];
  /** Anzeige, kleineres Team zuerst: „2 gegen 2“, „1 gegen 3“ */
  label: string;
}

// ------------------------------------------------------------------ Abend-Statistik („Titel des Abends“) & Turnier

/**
 * Ereignis im Protokoll des Abends (`FxLog`, server/fx.ts). Die Minispiele melden markante Momente über
 * `ctx.log(type, { p, n })`, der Raum zählt Siege, Serien, Münzen und Wetten dazu.
 *   ko · selfout (Smash) · hit (Arena) · goal · owngoal (Autoball) · igelhit · selfhit (Waschbär-Bande) · out (Sumo) ·
 *   kartwin · place (Kart) · hidden (Versteckspiel, n = ms) · win · streak · last · coingain · coinloss · bet · play
 */
export interface FxEvent {
  seq: number;
  at: number;
  type: string;
  kind: MiniKind | null;
  /** Spieler, um den es geht */
  p?: string;
  /** Menge (Standard 1) – bei `hidden` Millisekunden */
  n?: number;
  /** Zweiter Beteiligter (Opfer, Torschütze …) */
  o?: string;
}

/** Ein „Titel des Abends“, z. B. „Meiste K.O.s – Ben (7)“ */
export interface EveningTitle {
  /** Schlüssel des Titels (kos, owngoals, kamikaze, hidden, pechvogel, streak, favorite, bets, …) */
  id: string;
  title: string;
  icon: string;
  /** Träger des Titels (bei „Lieblingsspiel“ leer) */
  playerId: string | null;
  /** Lieblingsspiel der Gruppe */
  kind?: MiniKind;
  value: number;
  /** Fertiger Wert-Text, z. B. „7 K.O.s“ oder „2:35 min“ */
  text: string;
}

export interface EveningStats {
  /** Höchstens 5 Titel, nur zu denen es Daten gibt – in Reveal-Reihenfolge */
  titles: EveningTitle[];
  /** Gespielte Minispiele des Abends */
  games: number;
}

/** Turnier: Playlist aus 3–6 Spielen, die nacheinander laufen – Gesamtwertung mit Arcade-Punkten */
export interface TurnierState {
  /** 'sport' | 'arena' | 'kopf' | 'custom' */
  playlist: string;
  name: string;
  icon: string;
  kinds: MiniKind[];
  /** Index des laufenden bzw. zuletzt gespielten Spiels (0-basiert) */
  index: number;
  /** Schon gewertete Spiele */
  played: number;
  /** Zwischenstand (gleiche Tabelle wie das Leaderboard des Abends, nur für dieses Turnier) */
  table: SessionState;
  /** Siegerehrung läuft (Endstand in `results`) */
  final: boolean;
}
