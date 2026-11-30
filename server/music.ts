/**
 * Musik-Bibliothek des Servers: eigene Songs (Song-Format v2) als JSON in `data/music/`,
 * Szenen-Zuordnung in `data/music/assign.json`. REST für TV-Menü und Musik-Werkstatt,
 * Änderungen gehen zusätzlich live per Socket.IO an alle Hosts (`music:songs`, `music:assign`).
 *
 * Eingebaut sind die Songs aus dem Code plus das Musik-Paket (`shared/musicPaket.ts`, `npm run musik:paket`).
 * Lokale Dateien, die schon im Paket stecken, blendet der Speicher aus (`sortLocal`); eine neuere,
 * abweichende lokale Fassung eines Paket-Songs gilt wie eine Überschreibung („Direkt bearbeiten“).
 * Ausgeblendet wird nur im Speicher – gelöscht wird nur über „Löschen“/„Original wiederherstellen“.
 */
import express, { type Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Server } from 'socket.io';
import { type Assignment, type Song, type SongInfo, SONG_ID_RE, overrideIdFor, songInfo, validateAssignment, validateSong } from '../shared/music';
import { LIBRARY, type MusicLibrary, sortLocal } from '../shared/musicBuiltin';
import { viaProxy } from './net';

const dir = path.dirname(fileURLToPath(import.meta.url));
/** Größte erlaubte Anfrage (ein Song mit 4096 Noten liegt weit darunter) */
export const MAX_BODY = 256 * 1024;
const MAX_SONGS = 200;

/** Ordner der eigenen Songs: `MUSIC_DIR` (z. B. ein Test-Ordner) oder `data/music` */
export const musicDir = () => (process.env.MUSIC_DIR ? path.resolve(process.env.MUSIC_DIR) : path.resolve(dir, '../data/music'));

export interface MusicDirContent {
  /** Gültige Songs (Dateiname = ID; IDs der Songs aus dem Code sind gesperrt) */
  songs: Song[];
  /** Inhalt von `assign.json`, noch ungeprüft – `undefined`, wenn es die Datei nicht gibt oder sie kaputt ist */
  assign: unknown;
  /** Übersprungene Dateien mit Grund */
  skipped: { file: string; reason: string }[];
}

/** Liest `data/music/` (Server beim Start, `npm run musik:paket`) – ohne etwas zu verändern */
export function readMusicDir(dataDir: string, baseIds: Set<string> = LIBRARY.base): MusicDirContent {
  const out: MusicDirContent = { songs: [], assign: undefined, skipped: [] };
  let files: string[] = [];
  try {
    files = fs.readdirSync(dataDir).sort();
  } catch {
    return out; // noch kein data/music
  }
  for (const f of files) {
    if (!f.endsWith('.json')) continue;
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
    } catch (e) {
      out.skipped.push({ file: f, reason: `nicht lesbar: ${(e as Error).message}` });
      continue;
    }
    if (f === 'assign.json') {
      out.assign = raw;
      continue;
    }
    const r = validateSong(raw);
    if (!r.ok) out.skipped.push({ file: f, reason: r.error });
    else if (`${r.song.id}.json` !== f) out.skipped.push({ file: f, reason: 'ID passt nicht zum Dateinamen' });
    else if (baseIds.has(r.song.id)) out.skipped.push({ file: f, reason: 'ID eines eingebauten Songs' });
    else out.songs.push(r.song);
  }
  return out;
}

export class MusicStore {
  private songs = new Map<string, Song>();
  /** Aktive Songs aus einer anders benannten Datei: lokale Fassung eines Paket-Songs mit dessen ID (`<id>.json`) */
  private files = new Map<string, string>();
  /** Ausgeblendete lokale Songs → ihr eingebauter Song (damit alte Zuordnungen weiter passen) */
  private alias = new Map<string, string>();
  private assign: Assignment = {};
  readonly dir: string;

  constructor(
    dataDir = musicDir(),
    readonly lib: MusicLibrary = LIBRARY,
  ) {
    this.dir = dataDir;
    this.loadAssign(this.loadSongs());
  }

  /** Songs von der Platte einordnen (eigen / gilt / steckt schon im Paket …); gibt den Rohinhalt von assign.json zurück */
  private loadSongs(quiet = false): unknown {
    const c = readMusicDir(this.dir, this.lib.base);
    this.songs.clear();
    this.files.clear();
    this.alias.clear();
    const entries = sortLocal(c.songs, this.lib);
    for (const e of entries) {
      if (e.state === 'eigen' || (e.state === 'aktiv' && e.song.id !== e.target)) this.songs.set(e.song.id, e.song);
    }
    for (const e of entries) {
      if (e.state !== 'aktiv' || !e.target || e.song.id !== e.target) continue;
      // Datei mit der ID eines Paket-Songs, danach weiterbearbeitet → gilt als dessen Überschreibung
      const id = overrideIdFor(e.target);
      if (this.songs.has(id)) {
        if (!quiet) console.warn(`Musik: ${e.song.id}.json ausgeblendet (${id} gibt es schon)`);
        continue;
      }
      this.songs.set(id, { ...e.song, id, overrides: e.target });
      this.files.set(id, `${e.song.id}.json`);
    }
    for (const e of entries) {
      if (e.target && !this.songs.has(e.song.id) && !this.lib.ids.has(e.song.id)) this.alias.set(e.song.id, e.target);
    }
    if (!quiet) {
      for (const s of c.skipped) console.warn(`Musik: ${s.file} übersprungen (${s.reason})`);
      const same = entries.filter((e) => e.state === 'gleich').length;
      if (same) console.log(`Musik: ${same} lokale${same === 1 ? 'r Song steckt' : ' Songs stecken'} schon im Musik-Paket (ausgeblendet)`);
      for (const e of entries) if (e.state === 'aelter') console.warn(`Musik: ${e.song.id}.json ausgeblendet – im Musik-Paket steht eine neuere Fassung`);
    }
    return c.assign;
  }

  /** Zuordnung Eintrag für Eintrag übernehmen – ein unbekannter Song kostet nur seinen Eintrag */
  private loadAssign(raw: unknown) {
    this.assign = {};
    if (raw === undefined) return;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return void console.warn('Musik: assign.json ungültig (kein Objekt)');
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const r = validateAssignment({ [k]: typeof v === 'string' ? (this.alias.get(v) ?? v) : v }, (id) => this.exists(id));
      if (r.ok) Object.assign(this.assign, r.assign);
      else console.warn(`Musik: Zuordnung „${k}“ übersprungen (${r.error})`);
    }
  }

  exists(id: string) {
    return this.lib.ids.has(id) || this.songs.has(id);
  }

  list(): SongInfo[] {
    const own = [...this.songs.values()].map((s) => songInfo(s)).sort((a, b) => a.title.localeCompare(b.title, 'de'));
    return [...this.lib.infos, ...own];
  }

  get(id: string): Song | undefined {
    return this.songs.get(id);
  }

  get assignment(): Assignment {
    return { ...this.assign };
  }

  save(raw: unknown): { ok: true; song: Song } | { ok: false; error: string } {
    const r = validateSong(raw);
    if (!r.ok) return r;
    if (this.lib.ids.has(r.song.id)) return { ok: false, error: 'Eingebaute Songs kann man nicht überschreiben – unter neuem Namen speichern' };
    if (!this.songs.has(r.song.id) && this.songs.size >= MAX_SONGS) return { ok: false, error: `Höchstens ${MAX_SONGS} eigene Songs` };
    if (r.song.overrides !== undefined) {
      if (!this.lib.ids.has(r.song.overrides)) return { ok: false, error: 'Überschreiben geht nur bei eingebauten Songs' };
      const other = [...this.songs.values()].find((s) => s.overrides === r.song.overrides && s.id !== r.song.id);
      if (other) return { ok: false, error: `„${other.title}“ ersetzt diesen Song schon` };
    }
    r.song.updated = Date.now();
    this.songs.set(r.song.id, r.song);
    // Ab jetzt in <id>.json – eine ältere Datei mit der ID des Paket-Songs ist damit verdeckt
    this.files.delete(r.song.id);
    this.write(`${r.song.id}.json`, r.song);
    return { ok: true, song: r.song };
  }

  delete(id: string): boolean {
    const old = this.songs.get(id);
    if (!old) return false;
    const target = old.overrides && this.lib.ids.has(old.overrides) ? old.overrides : null;
    this.unlink(this.files.get(id) ?? `${id}.json`);
    // Weitere lokale Fassungen desselben eingebauten Songs würden jetzt nachrücken – sie gehören zu den
    // verworfenen Änderungen. Was schon im Paket steckt (gleich oder älter), bleibt liegen.
    for (let i = 0; target && i < 20; i++) {
      const next = sortLocal(readMusicDir(this.dir, this.lib.base).songs, this.lib).find((e) => e.target === target && e.state === 'aktiv');
      if (!next) break;
      this.unlink(`${next.song.id}.json`);
    }
    this.loadSongs(true);
    // Zuordnungen auf den gelöschten Song entfernen (Überschreibung: zurück auf das Original)
    let changed = false;
    for (const [k, v] of Object.entries(this.assign)) {
      if (v !== id) continue;
      if (target) this.assign[k] = target;
      else delete this.assign[k];
      changed = true;
    }
    if (changed) this.write('assign.json', this.assign);
    return true;
  }

  /** Einzelne Szenen umstellen (leerer String = Eintrag löschen); unbekannte Szenen/Songs → Fehler */
  patchAssignment(raw: unknown): { ok: true; assign: Assignment } | { ok: false; error: string } {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Zuordnung muss ein Objekt sein' };
    const r = validateAssignment(raw, (id) => this.exists(id));
    if (!r.ok) return r;
    const next = { ...this.assign, ...r.assign };
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (v === '' || v === null) delete next[k];
    this.assign = next;
    this.write('assign.json', this.assign);
    return { ok: true, assign: this.assignment };
  }

  private unlink(file: string) {
    try {
      fs.unlinkSync(path.join(this.dir, file));
    } catch {
      /* schon weg */
    }
  }

  private write(file: string, data: unknown) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(path.join(this.dir, file), JSON.stringify(data, null, 2));
    } catch (e) {
      console.warn('Musik: konnte nicht speichern:', (e as Error).message);
    }
  }
}

/** Express-Router unter /api/music; `io` bekommt Live-Updates für die TVs */
export function musicRouter(store: MusicStore, io: Server): Router {
  const r = express.Router();
  r.use(express.json({ limit: MAX_BODY }));
  // JSON-Fehler (zu groß, kaputt) sauber als 400/413 statt HTML-Fehlerseite
  r.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Song zu groß (max. 256 KB)' });
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Kein gültiges JSON' });
    next(err);
  });
  // Über den Online-Tunnel nur anhören: Speichern/Löschen/Zuordnen bleibt dem Heimnetz vorbehalten
  r.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && viaProxy(req.headers)) {
      return res.status(403).json({ error: 'Über den Online-Link lässt sich die Musik nur anhören – speichern geht im Heimnetz.' });
    }
    next();
  });
  const pushSongs = () => io.to('hosts').emit('music:songs', store.list());
  const pushAssign = () => io.to('hosts').emit('music:assign', store.assignment);

  r.get('/songs', (_req, res) => res.json({ songs: store.list() }));
  r.get('/songs/:id', (req, res) => {
    const id = String(req.params.id);
    if (!SONG_ID_RE.test(id)) return res.status(400).json({ error: 'Ungültige ID' });
    const song = store.get(id);
    if (!song) return res.status(404).json({ error: 'Song nicht gefunden' });
    res.json({ song });
  });
  r.put('/songs/:id', (req, res) => {
    const id = String(req.params.id);
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || body.id !== id) return res.status(400).json({ error: 'ID in Adresse und Song müssen übereinstimmen' });
    const out = store.save(body);
    if (!out.ok) return res.status(400).json({ error: out.error });
    pushSongs();
    res.json({ song: out.song });
  });
  r.delete('/songs/:id', (req, res) => {
    const id = String(req.params.id);
    if (store.lib.ids.has(id)) return res.status(400).json({ error: 'Eingebaute Songs kann man nicht löschen' });
    if (!store.delete(id)) return res.status(404).json({ error: 'Song nicht gefunden' });
    pushSongs();
    pushAssign();
    res.json({ ok: true });
  });
  r.get('/assign', (_req, res) => res.json({ assign: store.assignment }));
  r.patch('/assign', (req, res) => {
    const out = store.patchAssignment(req.body);
    if (!out.ok) return res.status(400).json({ error: out.error });
    pushAssign();
    res.json({ assign: out.assign });
  });
  // Alles andere unter /api/music → JSON-404 (statt Vite-HTML)
  r.use((_req, res) => res.status(404).json({ error: 'Unbekannte Adresse' }));
  return r;
}
