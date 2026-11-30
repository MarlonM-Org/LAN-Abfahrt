import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Look, MiniKind } from '../shared/types';
import { MINI_INFO } from '../shared/games';
import { sanitizeLook } from '../shared/avatar';
import {
  PARADE_MIN,
  type ProfileGame,
  type ProfileRecord,
  type ProfileSummary,
  type ProfileTitle,
  type ProfileView,
  type ProfileWelcome,
  TOP_GAMES,
  profileKey,
} from '../shared/profile';

const dir = path.dirname(fileURLToPath(import.meta.url));
const FILE = process.env.PROFILES_FILE ?? path.resolve(dir, '../data/profiles.json');

/** Aufbau der Datei – bei Änderungen hochzählen und alte Stände in `load()` umbauen */
export const PROFILES_VERSION = 1;
/** Ein „Abend“ endet erst um 6 Uhr morgens (die Party nach Mitternacht zählt noch zum Vorabend) */
const EVENING_CUT_H = 6;

interface GameStat {
  plays: number;
  wins: number;
  points: number;
  /** Davon Koop-Runden (ohne Sieger) – zählen nicht in die Siegquote */
  coop: number;
  /** Zuletzt gespielt (ms) */
  last: number;
}

interface TitleEntry {
  id: string;
  icon: string;
  title: string;
  text: string;
}

interface Stored {
  name: string;
  look?: Look;
  first: number;
  last: number;
  evenings: number;
  /** Schlüssel des letzten gezählten Abends (`eveningKey`) */
  lastEvening: string;
  games: number;
  wins: number;
  points: number;
  coop: number;
  streak: number;
  bestStreak: number;
  perGame: Partial<Record<MiniKind, GameStat>>;
  party: { plays: number; wins: number };
  turnier: { plays: number; wins: number };
  /** Titel des Abends je Protokoll-Abschnitt (`epoch`: Serverstart bzw. „Leaderboard des Abends zurücksetzen“) */
  titles: Record<string, { at: number; list: TitleEntry[] }>;
}

interface FileShape {
  version: number;
  profiles: Record<string, Stored>;
}

/** Ein Mitspieler in einem gewerteten Einzelspiel */
export interface ProfileGameEntry {
  name: string;
  look?: Look;
  points: number;
  won: boolean;
  /** Koop-Runde (keine Sieger): zählt als gespielt, nicht in Siegquote und Serie */
  coop: boolean;
}

/** Titel, die ein Spieler gerade hält (aus `FxLog.stats()`) */
export interface ProfileTitleHolder {
  name: string;
  look?: Look;
  titles: TitleEntry[];
}

/** Bestleistungen nach Name nachschlagen (`Records.forName`) – getrennt, damit Tests ohne Datei auskommen */
export type RecordLookup = (name: string) => ProfileRecord[];

/** Abend-Schlüssel (Datum, Tageswechsel um 6 Uhr morgens, Ortszeit des Servers) */
export function eveningKey(ms: number) {
  const d = new Date(ms - EVENING_CUT_H * 3_600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Bots nie speichern – Bot-Namen wie in der ewigen Tabelle (`server/leaderboard.ts`) */
const isBotName = (name: string) => /^Bot /.test(name);

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const pair = (v: unknown) => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { plays: num(o.plays), wins: num(o.wins) };
};

/** Einen gelesenen Eintrag prüfen und reparieren (fehlende Felder = 0) – null, wenn er unbrauchbar ist */
function cleanStored(raw: unknown): Stored | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = str(o.name, 24).trim();
  if (!name) return null;
  const perGame: Stored['perGame'] = {};
  if (o.perGame && typeof o.perGame === 'object') {
    for (const [k, g] of Object.entries(o.perGame as Record<string, unknown>)) {
      if (!g || typeof g !== 'object') continue;
      const s = g as Record<string, unknown>;
      // Unbekannte Spiele (umbenannt/entfernt) bleiben gespeichert, das Profil zeigt nur bekannte
      perGame[k as MiniKind] = { plays: num(s.plays), wins: num(s.wins), points: num(s.points), coop: num(s.coop), last: num(s.last) };
    }
  }
  const titles: Stored['titles'] = {};
  if (o.titles && typeof o.titles === 'object') {
    for (const [ep, t] of Object.entries(o.titles as Record<string, unknown>)) {
      const e = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
      const list = Array.isArray(e.list)
        ? e.list
            .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as Record<string, unknown>).id === 'string')
            .map((x) => ({ id: str(x.id, 24), icon: str(x.icon, 16), title: str(x.title, 40), text: str(x.text, 40) }))
        : [];
      if (list.length) titles[ep] = { at: num(e.at), list };
    }
  }
  return {
    name,
    ...(o.look && typeof o.look === 'object' ? { look: sanitizeLook(o.look as Partial<Look>) } : {}),
    first: num(o.first),
    last: num(o.last),
    evenings: num(o.evenings),
    lastEvening: str(o.lastEvening, 10),
    games: num(o.games),
    wins: num(o.wins),
    points: num(o.points),
    coop: num(o.coop),
    streak: num(o.streak),
    bestStreak: num(o.bestStreak),
    perGame,
    party: pair(o.party),
    turnier: pair(o.turnier),
    titles,
  };
}

/**
 * Spieler-Profile: Statistik pro Person über alle Abende in `data/profiles.json` – gespielte Abende, Spiele und Siege
 * pro Spiel, Siegesserie, Party-/Turnier-Siege und die gesammelten „Titel des Abends“. Gezählt wird nur, was auch
 * fürs Leaderboard zählt (das entscheidet der Raum); Bots nie. Erkannt wird am Namen (ohne Groß-/Kleinschreibung).
 * Schreiben: atomar (temporäre Datei + Umbenennen). Kaputte Datei → wird als `*.kaputt-<Zeit>.json` beiseitegelegt,
 * es geht leer weiter; eine Datei aus einer neueren Version wird nur gelesen, nie überschrieben.
 */
export class Profiles {
  private data = new Map<string, Stored>();
  /** Datei stammt aus einer neueren Version → nichts zurückschreiben, sonst gingen deren Felder verloren */
  private readOnly = false;

  constructor(
    private file = FILE,
    private now: () => number = Date.now,
  ) {
    this.load();
  }

  private load() {
    let text: string;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch {
      return; // noch keine Daten
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return this.quarantine('kein gültiges JSON');
    }
    const shape = (raw && typeof raw === 'object' ? raw : null) as Partial<FileShape> | null;
    if (!shape || typeof shape.version !== 'number' || !shape.profiles || typeof shape.profiles !== 'object') return this.quarantine('unbekannter Aufbau');
    if (shape.version > PROFILES_VERSION) {
      this.readOnly = true;
      console.warn(`Profile: ${this.file} stammt aus einer neueren Version (${shape.version}) – wird nur gelesen.`);
    }
    for (const entry of Object.values(shape.profiles)) {
      const p = cleanStored(entry);
      if (p && !isBotName(p.name)) this.data.set(profileKey(p.name), p);
    }
  }

  /** Kaputte Datei nicht überschreiben, sondern daneben legen – dann geht es mit leeren Profilen weiter */
  private quarantine(why: string) {
    const parsed = path.parse(this.file);
    const backup = path.join(parsed.dir, `${parsed.name}.kaputt-${this.now()}${parsed.ext}`);
    try {
      fs.renameSync(this.file, backup);
      console.warn(`Profile: ${this.file} ist kaputt (${why}) – beiseitegelegt als ${backup}, starte leer.`);
    } catch {
      console.warn(`Profile: ${this.file} ist kaputt (${why}) – starte leer.`);
    }
  }

  private save() {
    if (this.readOnly) return;
    const out: FileShape = { version: PROFILES_VERSION, profiles: Object.fromEntries([...this.data].sort(([a], [b]) => a.localeCompare(b))) };
    const tmp = `${this.file}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(out, null, 1));
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.warn('Konnte Profile nicht speichern:', e);
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* egal */
      }
    }
  }

  /** Profil holen bzw. anlegen und die Teilnahme zählen (Abend, erste/letzte Teilnahme, Name/Aussehen) */
  private touch(name: string, look: Look | undefined, at: number): Stored | null {
    const clean = name.trim();
    if (!clean || isBotName(clean)) return null;
    const key = profileKey(clean);
    let p = this.data.get(key);
    if (!p) {
      p = {
        name: clean,
        first: at,
        last: at,
        evenings: 0,
        lastEvening: '',
        games: 0,
        wins: 0,
        points: 0,
        coop: 0,
        streak: 0,
        bestStreak: 0,
        perGame: {},
        party: { plays: 0, wins: 0 },
        turnier: { plays: 0, wins: 0 },
        titles: {},
      };
      this.data.set(key, p);
    }
    p.name = clean;
    if (look) p.look = sanitizeLook(look);
    if (!p.first || at < p.first) p.first = at;
    if (at > p.last) p.last = at;
    const ev = eveningKey(at);
    if (ev !== p.lastEvening) {
      p.evenings += 1;
      p.lastEvening = ev;
    }
    return p;
  }

  /** Gewertetes Einzelspiel (Arcade, Laptop-Auswahl, Einzelspiel-Liste, Turnier-Spiel) – nur Menschen übergeben */
  recordGame(kind: MiniKind, entries: ProfileGameEntry[], at = this.now()) {
    let any = false;
    for (const e of entries) {
      const p = this.touch(e.name, e.look, at);
      if (!p) continue;
      any = true;
      const pts = num(e.points);
      const g = (p.perGame[kind] ??= { plays: 0, wins: 0, points: 0, coop: 0, last: 0 });
      g.plays += 1;
      g.points += pts;
      g.last = at;
      p.games += 1;
      p.points += pts;
      if (e.coop) {
        // Koop: gespielt, aber ohne Sieger – Siegquote und Serie bleiben unberührt
        g.coop += 1;
        p.coop += 1;
      } else if (e.won) {
        g.wins += 1;
        p.wins += 1;
        p.streak += 1;
        p.bestStreak = Math.max(p.bestStreak, p.streak);
      } else p.streak = 0;
    }
    if (any) this.save();
  }

  /** Endstand einer Party (Party-Champion) bzw. eines Turniers (Siegerehrung) – nur Menschen übergeben */
  recordFinal(type: 'party' | 'turnier', entries: { name: string; look?: Look; won: boolean }[], at = this.now()) {
    let any = false;
    for (const e of entries) {
      const p = this.touch(e.name, e.look, at);
      if (!p) continue;
      any = true;
      p[type].plays += 1;
      if (e.won) p[type].wins += 1;
    }
    if (any) this.save();
  }

  /**
   * Titel des Abends abgleichen: `holders` = alle Menschen, die gerade im Raum sind, mit den Titeln, die sie in diesem
   * Protokoll-Abschnitt (`epoch`) gerade halten. Wer einen Titel verliert (jemand zieht vorbei), verliert ihn auch hier;
   * ist der Abschnitt vorbei (Neustart, Zurücksetzen), bleibt der letzte Stand stehen. Wer gegangen ist, behält seinen.
   */
  syncTitles(epoch: string, holders: ProfileTitleHolder[], at = this.now()) {
    let changed = false;
    for (const h of holders) {
      const key = profileKey(h.name);
      const had = this.data.get(key)?.titles[epoch]?.list ?? [];
      const now = h.titles.map((t) => ({ id: t.id, icon: t.icon, title: t.title, text: t.text }));
      if (JSON.stringify(had) === JSON.stringify(now)) continue;
      if (!now.length) {
        const p = this.data.get(key);
        if (p) delete p.titles[epoch];
        changed = true;
        continue;
      }
      const p = this.touch(h.name, h.look, at);
      if (!p) continue;
      p.titles[epoch] = { at, list: now };
      changed = true;
    }
    if (changed) this.save();
  }

  has(name: string) {
    return this.data.has(profileKey(name));
  }

  /** Profil löschen (Laptop) – Bestleistungen und ewige Tabelle bleiben, die haben ihr eigenes Zurücksetzen */
  reset(name: string): boolean {
    const ok = this.data.delete(profileKey(name));
    if (ok) this.save();
    return ok;
  }

  /** Laptop: alle Profile, zuletzt gesehene zuerst */
  list(): ProfileSummary[] {
    return [...this.data.values()].map((p) => ({ name: p.name, games: p.games, evenings: p.evenings, last: p.last })).sort((a, b) => b.last - a.last || a.name.localeCompare(b.name));
  }

  /** TV-Toast beim Beitritt – nur für bekannte Spieler */
  welcome(name: string, at = this.now()): ProfileWelcome | null {
    const p = this.data.get(profileKey(name));
    if (!p) return null;
    const evening = p.lastEvening === eveningKey(at) ? p.evenings : p.evenings + 1;
    // Begrüßt wird mit dem Namen, wie er gerade eingetippt wurde
    return { name: name.trim() || p.name, look: p.look ?? null, evening, favorite: this.games(p).favorite?.kind ?? null };
  }

  /** Lieblingsspiel, Paradespiel und Meistgespielt aus der Statistik pro Spiel */
  private games(p: Stored) {
    /** `rated` = Spiele mit Siegern (ohne Koop), `last` = zuletzt gespielt – nur zum Sortieren */
    const list: (ProfileGame & { rated: number; last: number })[] = [];
    for (const [k, g] of Object.entries(p.perGame) as [MiniKind, GameStat][]) {
      if (!MINI_INFO[k] || !g.plays) continue;
      const rated = Math.max(0, g.plays - g.coop);
      list.push({ kind: k, plays: g.plays, wins: g.wins, points: g.points, rate: rated > 0 ? Math.round((g.wins / rated) * 100) : null, rated, last: g.last });
    }
    const byPlays = [...list].sort((a, b) => b.plays - a.plays || b.wins - a.wins || b.last - a.last);
    const parade =
      list
        .filter((g) => g.wins > 0 && g.rated >= PARADE_MIN)
        .sort((a, b) => b.wins / b.rated - a.wins / a.rated || b.wins - a.wins || b.plays - a.plays || b.last - a.last)[0] ?? null;
    const strip = (g: (typeof list)[number] | null | undefined): ProfileGame | null => (g ? { kind: g.kind, plays: g.plays, wins: g.wins, points: g.points, rate: g.rate } : null);
    return { favorite: strip(byPlays[0]), parade: strip(parade), top: byPlays.slice(0, TOP_GAMES).map((g) => strip(g)!), kinds: list.length };
  }

  /** Titel-Sammlung: pro Titel, an wie vielen Abenden (Abschnitten) geholt, häufigste zuerst */
  private titles(p: Stored): ProfileTitle[] {
    const byId = new Map<string, ProfileTitle>();
    for (const { at, list } of Object.values(p.titles)) {
      for (const t of list) {
        const cur = byId.get(t.id);
        if (!cur) byId.set(t.id, { id: t.id, icon: t.icon, title: t.title, n: 1, text: t.text, last: at });
        else {
          cur.n += 1;
          if (at >= cur.last) Object.assign(cur, { icon: t.icon, title: t.title, text: t.text, last: at });
        }
      }
    }
    return [...byId.values()].sort((a, b) => b.n - a.n || b.last - a.last);
  }

  /** Profil zum Anzeigen (nur lesen) – null, wenn es noch keins gibt */
  view(name: string, records?: RecordLookup): ProfileView | null {
    const p = this.data.get(profileKey(name));
    if (!p) return null;
    const rated = p.games - p.coop;
    const titles = this.titles(p);
    return {
      name: p.name,
      look: p.look ?? null,
      first: p.first,
      last: p.last,
      evenings: p.evenings,
      games: p.games,
      wins: p.wins,
      points: p.points,
      rate: rated > 0 ? Math.round((p.wins / rated) * 100) : null,
      streak: p.streak,
      bestStreak: p.bestStreak,
      ...this.games(p),
      party: { ...p.party },
      turnier: { ...p.turnier },
      titles,
      titleCount: titles.reduce((s, t) => s + t.n, 0),
      records: records?.(p.name) ?? [],
    };
  }
}
