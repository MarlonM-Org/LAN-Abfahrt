/**
 * Song-Format v2 für die 8-Bit-Musik (TV + Musik-Werkstatt) – reine Daten und Prüfung,
 * ohne DOM/Node, damit Server (Validierung), TV und Werkstatt dasselbe verwenden.
 *
 * Ein Song besteht aus Takten zu je 16 Schritten (Sechzehntel, 4/4). Melodiekanäle
 * (Lead, Bass, optional Begleitung) enthalten freie Töne als { step, midi, len },
 * das Schlagzeug Listen der Schritte, auf denen Kick/Snare/HiHat spielen.
 */
import { ARCADE_CATEGORIES, MINI_INFO } from './games';
import { PAKET_ASSIGN } from './musicPaket';

export const STEPS_PER_BAR = 16;
/** Höchstens 32 Takte (bei 120 BPM gut eine Minute Loop) */
export const MAX_BARS = 32;
export const MAX_NOTES = 4096;
export const MIDI_MIN = 21;
export const MIDI_MAX = 108;

export type Wave = 'pulse12' | 'pulse25' | 'pulse50' | 'triangle' | 'square' | 'saw';
export const WAVES: { id: Wave; name: string }[] = [
  { id: 'pulse12', name: 'Puls 12,5 %' },
  { id: 'pulse25', name: 'Puls 25 %' },
  { id: 'pulse50', name: 'Rechteck 50 %' },
  { id: 'triangle', name: 'Dreieck' },
  { id: 'saw', name: 'Sägezahn' },
];
export const isWave = (w: unknown): w is Wave => w === 'square' || WAVES.some((x) => x.id === w);
/** Hüllkurve: 'hold' = Ton steht bis zum Ende, 'pluck' = klingt exponentiell aus (wie die alten Loops) */
export type Env = 'hold' | 'pluck';

export interface SongNote {
  /** Startschritt ab Songbeginn (0 … bars·16−1) */
  step: number;
  midi: number;
  /** Länge in Schritten (Werkstatt: ganze Zahlen; eingebaute Loops auch Bruchteile) */
  len: number;
}

export interface MelodicChannel {
  wave: Wave;
  /** Lautstärke als Verstärkung (0 … 0,3) */
  volume: number;
  env: Env;
  notes: SongNote[];
}

export interface DrumChannel {
  /** Faktor für alle Trommeln (0 … 2) */
  volume: number;
  kick: number[];
  snare: number[];
  hat: number[];
}

export type ChannelId = 'lead' | 'bass' | 'harmony';
export const CHANNELS: { id: ChannelId; name: string }[] = [
  { id: 'lead', name: 'Melodie' },
  { id: 'bass', name: 'Bass' },
  { id: 'harmony', name: 'Begleitung' },
];

export type StyleId = 'party' | 'action' | 'chill' | 'romantisch' | 'grusel' | 'bar' | 'retro' | 'episch' | 'magie' | 'krimi' | 'sport' | 'western';
export const STYLES: { id: StyleId; name: string; color: string }[] = [
  { id: 'party', name: 'Party', color: '#e8613c' },
  { id: 'action', name: 'Action', color: '#d8a03c' },
  { id: 'chill', name: 'Chill', color: '#3fa7b5' },
  { id: 'romantisch', name: 'Romantisch', color: '#d66a9a' },
  { id: 'grusel', name: 'Grusel', color: '#7a5aa8' },
  { id: 'bar', name: 'Bar', color: '#a0703c' },
  { id: 'retro', name: 'Retro-Arcade', color: '#5fa437' },
  { id: 'episch', name: 'Episch', color: '#4a6fc8' },
  { id: 'magie', name: 'Magie', color: '#9a5fd0' },
  { id: 'krimi', name: 'Krimi', color: '#4f5d70' },
  { id: 'sport', name: 'Sport', color: '#2f9a5a' },
  { id: 'western', name: 'Western', color: '#b8733a' },
];
export const styleName = (s: string) => STYLES.find((x) => x.id === s)?.name ?? s;

export interface Song {
  v: 2;
  id: string;
  title: string;
  author: string;
  style: StyleId;
  bpm: number;
  /** Verschiebung jedes zweiten Sechzehntels in Schritten (0 … 0,5) */
  swing: number;
  bars: number;
  stepsPerBar: 16;
  /** Tonart fürs Editieren (Skalen-Hervorhebung, Einsingen) */
  key: { root: number; minor: boolean };
  lead: MelodicChannel;
  bass: MelodicChannel;
  harmony: MelodicChannel;
  drums: DrumChannel;
  updated?: number;
  /**
   * Überschreibung eines eingebauten Songs („Direkt bearbeiten“ in der Werkstatt): Wo der
   * eingebaute Song laufen würde, läuft stattdessen dieser eigene Song (`applyOverride`).
   */
  overrides?: string;
}

/** Kurzinfo für Listen */
export interface SongInfo {
  id: string;
  title: string;
  author: string;
  style: StyleId;
  bpm: number;
  bars: number;
  builtin?: boolean;
  /** Eingebaut über das Musik-Paket (`shared/musicPaket.ts`, aus der Werkstatt übernommen) */
  paket?: boolean;
  updated?: number;
  /** ID des eingebauten Songs, den dieser eigene Song ersetzt */
  overrides?: string;
}

export const songInfo = (s: Song, builtin = false): SongInfo => ({
  id: s.id, title: s.title, author: s.author, style: s.style, bpm: s.bpm, bars: s.bars, builtin: builtin || undefined, updated: s.updated,
  overrides: builtin ? undefined : s.overrides,
});

/** ID der eigenen Überschreibung eines eingebauten Songs (eine pro eingebautem Song) */
export const overrideIdFor = (builtinId: string) => `${builtinId.slice(0, 38)}-angepasst`;

/** Läuft statt `id` eine Überschreibung? Dann deren ID, sonst `id` selbst. */
export function applyOverride(id: string, songs: SongInfo[]): string {
  return songs.find((s) => !s.builtin && s.overrides === id)?.id ?? id;
}

/**
 * Ersetzt `s` gerade einen vorhandenen Song? (Eine Überschreibung, deren Original es nicht mehr
 * gibt, zählt wie ein normaler eigener Song.)
 */
export function isActiveOverride(s: SongInfo, songs: SongInfo[]): boolean {
  return !s.builtin && !!s.overrides && s.overrides !== s.id && songs.some((b) => b.id === s.overrides) && applyOverride(s.overrides, songs) === s.id;
}

/** Ein Eintrag der Bibliothek, wie TV-Menü und Werkstatt ihn zeigen: Überschreibungen nur einmal, an der Stelle ihres Originals */
export interface LibraryEntry {
  /** Wert für Zuordnungen – bei Überschreibungen das Original (übersteht „Original wiederherstellen“) */
  id: string;
  /** Was tatsächlich läuft: die Überschreibung oder der Song selbst */
  play: SongInfo;
  /** Eingebautes Original, wenn `play` es ersetzt */
  original?: SongInfo;
}

export function libraryEntries(songs: SongInfo[]): LibraryEntry[] {
  const out: LibraryEntry[] = [];
  for (const s of songs) {
    if (isActiveOverride(s, songs)) continue;
    const ovId = applyOverride(s.id, songs);
    const ov = ovId !== s.id ? songs.find((x) => x.id === ovId) : undefined;
    out.push(ov ? { id: s.id, play: ov, original: s } : { id: s.id, play: s });
  }
  return out;
}

/** Anzeigename: Überschreibungen als „✎ Titel (angepasst)“, alles andere mit seinem Titel */
export function songLabel(s: SongInfo, songs: SongInfo[]): string {
  return isActiveOverride(s, songs) ? `✎ ${s.title} (angepasst)` : s.title;
}

/**
 * Song-IDs eines Stils für die Rotation – überschriebene eingebaute Songs durch ihre Überschreibung
 * ersetzt. Es zählt der Stil dessen, was wirklich läuft: Stellt man in einer Überschreibung einen
 * anderen Stil ein, rotiert sie dort mit (an der Stelle des Originals) und nicht mehr im alten Stil.
 */
export function styleSongIds(style: string, songs: SongInfo[]): string[] {
  return libraryEntries(songs).filter((e) => e.play.style === style).map((e) => e.play.id);
}

export function emptySong(id = 'neuer-song', title = 'Neuer Song'): Song {
  return {
    v: 2, id, title, author: '', style: 'party', bpm: 120, swing: 0, bars: 4, stepsPerBar: 16,
    key: { root: 0, minor: false },
    lead: { wave: 'pulse25', volume: 0.07, env: 'hold', notes: [] },
    bass: { wave: 'triangle', volume: 0.16, env: 'hold', notes: [] },
    harmony: { wave: 'pulse12', volume: 0.03, env: 'pluck', notes: [] },
    drums: { volume: 1, kick: [], snare: [], hat: [] },
  };
}

// ------------------------------------------------------------------ Zuordnung

/**
 * Musik pro Kategorie: Die Arcade-Kategorien (`ARCADE_CATEGORIES`) sind eigene Zuordnungs-Schlüssel
 * `kategorie:<id>`. Ein Minispiel ohne eigene Zuordnung erbt die seiner Kategorie (die erste Gruppe,
 * in der es steht); Spiele ohne Gruppe und Phasen (Lobby, Spielbrett …) haben keine.
 */
export const CATEGORY_PREFIX = 'kategorie:';
export const categoryKey = (id: string) => `${CATEGORY_PREFIX}${id}`;
export const isCategoryKey = (key: string) => key.startsWith(CATEGORY_PREFIX);
const SCENE_CATEGORY = new Map<string, string>();
for (const g of ARCADE_CATEGORIES) for (const k of g.kinds) if (!SCENE_CATEGORY.has(k)) SCENE_CATEGORY.set(k, g.id);
/** Kategorien für Musik: ID, Name und die Spiele, die von ihr erben */
export const MUSIC_CATEGORIES: { id: string; name: string; kinds: string[] }[] = ARCADE_CATEGORIES.map((g) => ({
  id: g.id,
  name: g.title,
  kinds: g.kinds.filter((k) => SCENE_CATEGORY.get(k) === g.id),
}));
/** Kategorie-ID einer Szene (nur Minispiele aus `ARCADE_GROUPS`), sonst null */
export const sceneCategory = (scene: string): string | null => SCENE_CATEGORY.get(scene) ?? null;
export const categoryName = (id: string) => MUSIC_CATEGORIES.find((c) => c.id === id)?.name ?? id;

/** Szenen, denen man Musik zuordnen kann: Standard, Phasen, Kategorien und alle Minispiele */
export const ASSIGN_SCENES: { id: string; name: string }[] = [
  { id: 'standard', name: 'Standard (alles ohne eigene Zuordnung)' },
  { id: 'lobby', name: 'Lobby' },
  { id: 'board', name: 'Spielbrett' },
  { id: 'results', name: 'Ergebnisse' },
  { id: 'story', name: 'Story (Date Night) – Geschichte' },
  ...MUSIC_CATEGORIES.map((c) => ({ id: categoryKey(c.id), name: `Kategorie: ${c.name}` })),
  ...Object.entries(MINI_INFO).map(([id, info]) => ({ id, name: info.title })),
];

/**
 * Zuordnungswert: Song-ID (eigener oder eingebauter Song), `style:<stil>` (zufälliger Song
 * dieses Stils, wechselt bei jedem Szenenstart) oder `none` (Stille). Fehlt ein Eintrag,
 * gilt der der Kategorie (`kategorie:<id>`, nur Minispiele), dann `standard`, sonst der eingebaute
 * Loop der Szene.
 *
 * Zwei Schichten: die lokale Zuordnung (`data/music/assign.json`, Werkstatt/TV-Menü) und darunter
 * die des Musik-Pakets (`PAKET_ASSIGN`) als eingebauter Standard – siehe `sceneChoice`.
 */
export type Assignment = Record<string, string>;

export const SONG_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;

/** Dateiname-taugliche ID aus einem Titel („Party-Abfahrt!“ → „party-abfahrt“) */
export function slugId(title: string): string {
  const s = title
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return SONG_ID_RE.test(s) ? s : `song-${Date.now().toString(36)}`;
}

/**
 * Eingebaute Zuordnung Szene → eingebauter Song, wenn nichts anderes eingestellt ist.
 * Szenen sind Phasen (lobby, board, …) oder MiniKinds; noch nicht vorhandene Spiele
 * (z. B. 'zauber', 'wpistole', 'angeln') dürfen schon hier stehen.
 */
export function defaultSongForScene(scene: string): string {
  switch (scene) {
    case 'lobby': case 'board': case 'results': case 'sekt': case 'lexikon':
      return 'party';
    // Wer war's?/Montagsmaler: Party-Stil, aber nicht derselbe Loop wie Lobby und Spielbrett
    case 'werwars': case 'maler':
    // Stirnraten: Spieleabend-Wohnzimmer, Party-Stil
    case 'stirn': case 'werbinich':
      return 'poolparty';
    // Flohmarkt-Auktion: lockerer Party-Groove auf dem Hinterhof (statt „Vollgas“ als Standard)
    case 'auktion':
      return 'poolparty';
    // Blitz-Chaos: hektisch und schnell – „Turbo-Runde“ (statt „Vollgas“, das schon viele Szenen haben)
    case 'blitz':
      return 'rennen';
    case 'story': case 'stars': case 'rhythm':
      return 'romantic';
    // Stille Post: in Ruhe malen und raten
    case 'stillepost':
    // Band: nur bei der Instrument-Wahl – im Song spielt die Szene selbst (Hintergrundmusik geduckt)
    case 'band':
    // Geheimcode: lange Beratungen am Kartentisch – ruhiger Loop statt „Vollgas“ (Krimi hat schon 7 Szenen)
    case 'geheimcode':
      return 'strandpromenade';
    case 'sprint': case 'tidy': case 'kurve': case 'koffer': case 'umzug': case 'pixel': case 'schaetz':
      return 'pixel-arcade';
    case 'grill':
      return 'action';
    // Gipfelsturm (Kletter-Parcours): der Name sagt es schon
    case 'flieger': case 'turm': case 'kletter':
      return 'gipfelsturm';
    // Trinkspiele (DRINK_KINDS) samt Mäxchen und Sprüche-Duell
    case 'wwe': case 'nhie': case 'hilo': case 'bomb': case 'kingscup': case 'maexchen': case 'sprueche':
      return 'bar';
    // Bombenentschärfer: Kellerlabor unter der Neonröhre – Spannung statt Party
    case 'geist': case 'fangen': case 'werwolf': case 'wolfrunde': case 'entschaerfer':
      return 'spooky';
    // U-Boot-Jagd: Schleichfahrt im Dunkeln – leise Spannung statt Arena-Krach
    case 'murder': case 'ttt': case 'tourist': case 'verstecken': case 'suess': case 'spion': case 'uboot':
      return 'krimi';
    case 'zauber':
      return 'zauber';
    case 'igel':
      return 'igelkrieg';
    case 'kart': case 'autoball':
      return 'rennen';
    case 'arena': case 'smash': case 'sumo': case 'bogen': case 'wackel':
      return 'arena';
    case 'skisprung':
      return 'gipfelsturm';
    case 'teppich': case 'kugel':
      return 'zauber';
    // Heiße Kartoffel: Kartoffelfeuer auf dem Acker bei Abendrot – Showdown-Spannung, bis es knallt
    case 'wpistole': case 'enten': case 'kartoffel':
      return 'western';
    case 'kopfball': case 'kopfkorb': case 'bowling': case 'darts': case 'golf': case 'boule': case 'flunky':
      return 'sport';
    case 'angeln': case 'sup':
      return 'wasser';
    // Guess the Song: läuft nur bei der Genre-Wahl – in den Runden spielt die Szene selbst (Hintergrundmusik geduckt)
    case 'lieder':
      return 'strandpromenade';
    default: // descent, wrap, parcours, …
      return 'action';
  }
}

/**
 * Rohwert der Zuordnung einer Szene samt Herkunft. Zwei Schichten mit derselben Reihenfolge
 * Szene → Kategorie → „standard“: erst die lokale Zuordnung (Werkstatt/TV-Menü), dann die des
 * Musik-Pakets, zuletzt der eingebaute Loop. Das Paket ist also der eingebaute Standard – alles,
 * was lokal eingestellt ist (auch eine Kategorie oder „standard“), gewinnt. `kat`: geerbt von dieser
 * Kategorie. Kategorie-Schlüssel selbst erben nichts (ohne Eintrag: jedes Spiel nimmt sein eigenes).
 */
export function sceneChoice(scene: string, assign: Assignment, base: Assignment = PAKET_ASSIGN): SceneChoice {
  const kat = sceneCategory(scene);
  const ownOnly = isCategoryKey(scene);
  for (const [layer, paket] of [[assign, false], [base, true]] as const) {
    if (layer[scene]) return { raw: layer[scene], via: paket ? 'paket' : 'szene' };
    if (kat && layer[categoryKey(kat)]) return { raw: layer[categoryKey(kat)], via: paket ? 'paket' : 'kategorie', kat };
    if (layer.standard) {
      if (!ownOnly) return { raw: layer.standard, via: paket ? 'paket' : 'standard' };
      // Eine Kategorie ohne eigenen Eintrag unter einer lokalen Standard-Wahl: die Paket-Schicht ist verdeckt
      break;
    }
  }
  return { raw: defaultSongForScene(scene), via: 'eingebaut' };
}
export interface SceneChoice {
  raw: string;
  via: SceneVia;
  /** Geerbt von dieser Kategorie (lokal oder aus dem Paket) */
  kat?: string;
}

/**
 * Zwei Zuordnungs-Schichten zu einer zusammenfassen, die für jede Szene dasselbe ergibt wie „lokal über
 * Paket“ (für `npm run musik:paket`): Paket-Einträge, die lokal verdeckt sind, fallen weg.
 */
export function flattenAssign(local: Assignment, base: Assignment): Assignment {
  if (local.standard) return { ...local };
  const out: Assignment = { ...local };
  for (const [k, v] of Object.entries(base)) {
    if (k in out) continue;
    const kat = sceneCategory(k);
    if (kat && local[categoryKey(kat)]) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Welcher Song soll für eine Szene laufen? Reihenfolge wie `sceneChoice` (lokal → Paket →
 * eingebauter Loop). Bei `style:…` wird reihum ein Song des Stils gewählt (`pick` bekommt die
 * Kandidaten und liefert einen davon). Ergebnis `null` = Stille.
 */
export function resolveSceneSong(scene: string, assign: Assignment, songs: SongInfo[], pick: (ids: string[]) => string, base: Assignment = PAKET_ASSIGN): string | null {
  const raw = sceneChoice(scene, assign, base).raw;
  if (raw === 'none') return null;
  if (raw.startsWith('style:')) {
    const ids = styleSongIds(raw.slice(6), songs);
    return ids.length ? pick(ids) : applyOverride(defaultSongForScene(scene), songs);
  }
  return applyOverride(songs.some((s) => s.id === raw) ? raw : defaultSongForScene(scene), songs);
}

/**
 * Was läuft in einer Szene – für die Übersicht der Werkstatt (ohne Zufall): ein bestimmter Song,
 * ein Stil (Rotation über `ids`), Stille oder – nur bei „standard“ ohne Eintrag – der eingebaute
 * Song jeder Szene (bei Kategorien: jedes Spiel sein eigener). `via`: eigene Zuordnung der Szene,
 * geerbt von der Kategorie (`kat`) bzw. „standard“, aus dem Musik-Paket oder eingebaut.
 */
export type SceneSource =
  | { kind: 'song'; id: string; via: SceneVia; kat?: string }
  | { kind: 'style'; style: StyleId; ids: string[]; via: SceneVia; kat?: string }
  | { kind: 'none'; via: SceneVia; kat?: string }
  | { kind: 'perScene'; via: 'eingebaut' };
export type SceneVia = 'szene' | 'kategorie' | 'standard' | 'paket' | 'eingebaut';

export function sceneSource(scene: string, assign: Assignment, songs: SongInfo[], base: Assignment = PAKET_ASSIGN): SceneSource {
  const { raw, via, kat } = sceneChoice(scene, assign, base);
  // „standard“ und Kategorien ohne Eintrag: jede Szene nimmt ihr eigenes
  if ((scene === 'standard' || isCategoryKey(scene)) && via === 'eingebaut') return { kind: 'perScene', via: 'eingebaut' };
  const from = kat ? { kat } : {};
  if (raw === 'none') return { kind: 'none', via, ...from };
  if (raw.startsWith('style:')) {
    const style = raw.slice(6) as StyleId;
    const ids = styleSongIds(style, songs);
    if (ids.length) return { kind: 'style', style, ids, via, ...from };
    return { kind: 'song', id: applyOverride(defaultSongForScene(scene), songs), via: 'eingebaut' };
  }
  const id = songs.some((s) => s.id === raw) ? raw : defaultSongForScene(scene);
  return id === raw ? { kind: 'song', id: applyOverride(id, songs), via, ...from } : { kind: 'song', id: applyOverride(id, songs), via: 'eingebaut' };
}

export function validateAssignment(raw: unknown, songExists: (id: string) => boolean): { ok: true; assign: Assignment } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Zuordnung muss ein Objekt sein' };
  const out: Assignment = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ASSIGN_SCENES.some((s) => s.id === k)) return { ok: false, error: `Unbekannte Szene: ${k}` };
    if (v === '' || v === null || v === undefined) continue;
    if (typeof v !== 'string') return { ok: false, error: `Ungültiger Wert für ${k}` };
    if (v === 'none') out[k] = v;
    else if (v.startsWith('style:')) {
      if (!STYLES.some((s) => `style:${s.id}` === v)) return { ok: false, error: `Unbekannter Stil: ${v}` };
      out[k] = v;
    } else if (SONG_ID_RE.test(v) && songExists(v)) out[k] = v;
    else return { ok: false, error: `Unbekannter Song: ${v}` };
  }
  return { ok: true, assign: out };
}

// ------------------------------------------------------------------ Prüfung

type Res = { ok: true; song: Song } | { ok: false; error: string };

const isNum = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;

function checkChannel(raw: unknown, name: string, totalSteps: number): MelodicChannel | string {
  if (!raw || typeof raw !== 'object') return `${name}: fehlt`;
  const c = raw as Record<string, unknown>;
  if (!isWave(c.wave)) return `${name}: unbekannte Wellenform`;
  if (!isNum(c.volume, 0, 0.3)) return `${name}: Lautstärke 0 … 0,3`;
  const env = c.env === 'pluck' ? 'pluck' : c.env === 'hold' || c.env === undefined ? 'hold' : null;
  if (!env) return `${name}: unbekannte Hüllkurve`;
  if (!Array.isArray(c.notes) || c.notes.length > MAX_NOTES) return `${name}: Notenliste fehlt oder zu lang`;
  const notes: SongNote[] = [];
  for (const n of c.notes as unknown[]) {
    const o = n as Record<string, unknown>;
    if (!o || !isNum(o.step, 0, totalSteps - 1) || !Number.isInteger(o.step)) return `${name}: ungültiger Schritt`;
    if (!isNum(o.midi, MIDI_MIN, MIDI_MAX) || !Number.isInteger(o.midi)) return `${name}: Ton außerhalb ${MIDI_MIN}–${MIDI_MAX}`;
    if (!isNum(o.len, 0.05, totalSteps)) return `${name}: ungültige Länge`;
    notes.push({ step: o.step, midi: o.midi, len: o.len });
  }
  notes.sort((a, b) => a.step - b.step || a.midi - b.midi);
  return { wave: c.wave as Wave, volume: c.volume as number, env, notes };
}

function checkSteps(raw: unknown, name: string, totalSteps: number): number[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > totalSteps) return `Schlagzeug ${name}: ungültig`;
  const s = new Set<number>();
  for (const x of raw) {
    if (!Number.isInteger(x) || x < 0 || x >= totalSteps) return `Schlagzeug ${name}: ungültiger Schritt`;
    s.add(x);
  }
  return [...s].sort((a, b) => a - b);
}

/** Prüft und normalisiert einen Song (z. B. aus dem Netz). Lehnt Ungültiges ab statt zu raten. */
export function validateSong(raw: unknown): Res {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Song muss ein Objekt sein' };
  const r = raw as Record<string, unknown>;
  if (r.v !== 2) return { ok: false, error: 'Nur Song-Format v2' };
  if (typeof r.id !== 'string' || !SONG_ID_RE.test(r.id)) return { ok: false, error: 'Ungültige ID (a–z, 0–9, - und _, max. 48 Zeichen)' };
  if (typeof r.title !== 'string' || !r.title.trim() || r.title.length > 60) return { ok: false, error: 'Titel fehlt oder ist zu lang' };
  const author = typeof r.author === 'string' ? r.author.slice(0, 40) : '';
  const style = STYLES.some((s) => s.id === r.style) ? (r.style as StyleId) : null;
  if (!style) return { ok: false, error: 'Unbekannter Stil' };
  if (!isNum(r.bpm, 40, 260)) return { ok: false, error: 'Tempo 40 … 260 BPM' };
  const swing = r.swing === undefined ? 0 : r.swing;
  if (!isNum(swing, 0, 0.5)) return { ok: false, error: 'Swing 0 … 0,5' };
  if (!isNum(r.bars, 1, MAX_BARS) || !Number.isInteger(r.bars)) return { ok: false, error: `Takte 1 … ${MAX_BARS}` };
  if (r.stepsPerBar !== undefined && r.stepsPerBar !== 16) return { ok: false, error: 'Nur 16 Schritte pro Takt' };
  const k = r.key as Record<string, unknown> | undefined;
  const key = k && isNum(k.root, 0, 11) && Number.isInteger(k.root) ? { root: k.root, minor: !!k.minor } : { root: 0, minor: false };
  if (r.overrides !== undefined && (typeof r.overrides !== 'string' || !SONG_ID_RE.test(r.overrides) || r.overrides === r.id)) return { ok: false, error: 'Ungültige Überschreibung' };
  const total = r.bars * STEPS_PER_BAR;
  const lead = checkChannel(r.lead, 'Melodie', total);
  if (typeof lead === 'string') return { ok: false, error: lead };
  const bass = checkChannel(r.bass, 'Bass', total);
  if (typeof bass === 'string') return { ok: false, error: bass };
  const harmony = r.harmony === undefined ? emptySong().harmony : checkChannel(r.harmony, 'Begleitung', total);
  if (typeof harmony === 'string') return { ok: false, error: harmony };
  const d = r.drums as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return { ok: false, error: 'Schlagzeug fehlt' };
  const dv = d.volume === undefined ? 1 : d.volume;
  if (!isNum(dv, 0, 2)) return { ok: false, error: 'Schlagzeug-Lautstärke 0 … 2' };
  const kick = checkSteps(d.kick, 'Kick', total);
  const snare = checkSteps(d.snare, 'Snare', total);
  const hat = checkSteps(d.hat, 'HiHat', total);
  for (const x of [kick, snare, hat]) if (typeof x === 'string') return { ok: false, error: x };
  return {
    ok: true,
    song: {
      v: 2, id: r.id, title: r.title.trim(), author, style, bpm: r.bpm, swing, bars: r.bars, stepsPerBar: 16, key,
      lead, bass, harmony, drums: { volume: dv, kick: kick as number[], snare: snare as number[], hat: hat as number[] },
      updated: typeof r.updated === 'number' ? r.updated : undefined,
      ...(typeof r.overrides === 'string' ? { overrides: r.overrides } : {}),
    },
  };
}

// ------------------------------------------------------------------ Tonarten & Notennamen

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'];
export const noteName = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
export function scaleSet(key: { root: number; minor: boolean }): Set<number> {
  return new Set((key.minor ? MINOR : MAJOR).map((s) => (key.root + s) % 12));
}
export const inScale = (midi: number, key: { root: number; minor: boolean }) => scaleSet(key).has(((midi % 12) + 12) % 12);
/** Nächster Skalenton (bei Gleichstand der tiefere) */
export function snapToScale(pitch: number, key: { root: number; minor: boolean }): number {
  const s = scaleSet(key);
  let best = Math.round(pitch), d = Infinity;
  for (let k = Math.floor(pitch) - 2; k <= Math.ceil(pitch) + 2; k++) {
    if (!s.has(((k % 12) + 12) % 12)) continue;
    const dd = Math.abs(k - pitch);
    if (dd < d - 1e-9) { d = dd; best = k; }
  }
  return best;
}
