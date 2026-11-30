/**
 * Eingebaute Songs der Bibliothek – reine Daten (kein DOM, kein Node).
 *
 * Die fünf alten Loops (party/action/romantic/spooky/bar) liegen noch im alten Kurzformat
 * (Akkorde + Melodie als Akkordindex) und werden hier in Song-Format v2 übersetzt – exakt so,
 * wie der alte Sequencer sie gespielt hat (Bass, leises Arpeggio, Melodie, Schlagzeug).
 * Dazu kommen neue Beispiel-Loops in weiteren Stilen, direkt in v2 (freie Tonhöhen), und die
 * längeren Themen-Songs für die Minispiele (`musicThemen.ts`).
 *
 * Eingebaut ist außerdem das **Musik-Paket** (`musicPaket.ts`, erzeugt von `npm run musik:paket`):
 * Songs aus der Werkstatt, die ins Spiel übernommen wurden. Ein Paket-Song mit der ID eines Songs
 * aus dem Code ersetzt dieses Original (gleiche ID, gleicher Platz), alle anderen kommen hinten dazu
 * (`buildLibrary`). Lokale Fassungen in `data/music/` ordnet `sortLocal` dagegen ein.
 */
import { type Song, type SongInfo, type StyleId, type Wave, emptySong, songInfo, validateSong } from './music';
import { hits, seq } from './musicCompose';
import { PAKET_SONGS } from './musicPaket';
import { THEME_SONGS } from './musicThemen';

export { midiOf } from './musicCompose';

// ------------------------------------------------------------------ Altes Format

interface LegacyTrack {
  bpm: number;
  chords: number[][];
  lead: 'pulse25' | 'pulse50' | 'triangle';
  drums: 'four' | 'rock' | 'soft' | 'none';
  melody: number[][];
  swing?: number;
  leadVol: number;
}

const C = [60, 64, 67];
const G = [55, 59, 62];
const Am = [57, 60, 64];
const F = [53, 57, 60];
const Dm = [50, 53, 57];
const Bb = [46, 50, 53];
const Gm = [55, 58, 62];
const A = [57, 61, 64];
const Em = [52, 55, 59];
const D = [50, 54, 57];
const R = -1;

const LEGACY: Record<string, { title: string; style: StyleId; key: { root: number; minor: boolean }; track: LegacyTrack }> = {
  party: {
    title: 'Party-Abfahrt', style: 'party', key: { root: 0, minor: false },
    track: {
      bpm: 124, chords: [C, G, Am, F], lead: 'pulse25', drums: 'four', leadVol: 0.07,
      melody: [
        [2, R, 1, R, 0, R, 1, 2, R, 2, R, 3, 2, R, 1, R],
        [1, R, 2, R, 1, R, 0, R, 1, 2, 1, R, 0, R, R, R],
        [0, R, 1, R, 2, R, 3, R, 2, R, 1, R, 2, R, 0, R],
        [1, R, 0, R, 1, 2, R, 3, R, 4, R, 3, 2, R, R, R],
      ],
    },
  },
  action: {
    title: 'Vollgas', style: 'action', key: { root: 9, minor: true },
    track: {
      bpm: 150, chords: [Am, F, C, G], lead: 'pulse50', drums: 'rock', leadVol: 0.06,
      melody: [
        [0, 0, 2, 0, 3, 0, 2, 1, 0, 0, 2, 0, 4, 3, 2, 1],
        [0, 0, 2, 0, 3, 0, 2, 1, 0, 1, 2, 3, 4, R, 3, R],
        [2, 2, 3, 2, 1, 0, 1, 2, 3, R, 2, R, 1, R, 0, R],
        [1, 1, 2, 1, 0, R, 1, 2, 4, 3, 2, 1, 2, R, R, R],
      ],
    },
  },
  romantic: {
    title: 'Abendrot', style: 'romantisch', key: { root: 5, minor: false },
    track: {
      bpm: 84, chords: [F, Dm, Bb, C], lead: 'triangle', drums: 'soft', leadVol: 0.12, swing: 0.12,
      melody: [
        [2, R, R, 1, 2, R, 3, R, 2, R, R, R, 1, R, R, R],
        [0, R, R, 1, 2, R, 1, R, 0, R, R, R, R, R, R, R],
        [1, R, R, 2, 3, R, 2, R, 1, R, 0, R, 1, R, R, R],
        [2, R, R, R, 1, R, R, R, 0, R, R, R, R, R, R, R],
      ],
    },
  },
  spooky: {
    title: 'Stromausfall', style: 'grusel', key: { root: 2, minor: true },
    track: {
      bpm: 92, chords: [Dm, Bb, Gm, A], lead: 'triangle', drums: 'soft', leadVol: 0.1,
      melody: [
        [0, R, R, 7, R, R, 2, R, 1, R, R, R, 0, R, R, R],
        [R, R, 2, R, R, 1, R, R, 0, R, R, R, R, R, R, R],
        [0, R, R, 7, R, R, 2, R, 3, R, R, 2, R, 1, R, R],
        [1, R, R, R, 0, R, R, R, R, R, R, R, R, R, R, R],
      ],
    },
  },
  bar: {
    title: 'Hausbar', style: 'bar', key: { root: 7, minor: false },
    track: {
      bpm: 108, chords: [G, Em, C, D], lead: 'pulse25', drums: 'four', leadVol: 0.06, swing: 0.18,
      melody: [
        [2, R, 2, 1, 2, R, 3, R, 2, R, 1, R, 0, R, R, R],
        [1, R, 1, 0, 1, R, 2, R, 1, R, 0, R, R, R, R, R],
        [0, R, 1, R, 2, R, 3, 4, 3, R, 2, R, 1, R, R, R],
        [2, R, 1, R, 0, R, 1, R, 2, R, R, R, R, R, R, R],
      ],
    },
  },
};

/** Übersetzt einen alten Loop 1:1 in Song v2 (gleiche Töne, Längen und Lautstärken wie früher) */
export function fromLegacy(id: string, title: string, style: StyleId, key: { root: number; minor: boolean }, t: LegacyTrack): Song {
  const s = emptySong(id, title);
  s.author = 'LAN-Abfahrt';
  s.style = style;
  s.key = key;
  s.bpm = t.bpm;
  s.swing = t.swing ?? 0;
  s.bars = t.chords.length;
  s.lead = { wave: t.lead, volume: t.leadVol, env: 'pluck', notes: [] };
  s.bass = { wave: 'triangle', volume: 0.16, env: 'pluck', notes: [] };
  s.harmony = t.lead === 'triangle'
    ? { wave: 'triangle', volume: 0.04, env: 'pluck', notes: [] }
    : { wave: 'pulse25', volume: 0.025, env: 'pluck', notes: [] };
  // Hats waren bei „soft“ halb so laut; Kick/Snare gibt es dort nicht
  s.drums = { volume: t.drums === 'soft' ? 0.5 : 1, kick: [], snare: [], hat: [] };
  for (let bar = 0; bar < t.chords.length; bar++) {
    const chord = t.chords[bar];
    for (let i = 0; i < 16; i++) {
      const step = bar * 16 + i;
      if (i % 4 === 0 || (t.drums === 'rock' && i % 2 === 0)) s.bass.notes.push({ step, midi: chord[0] - 12, len: 1.8 });
      if (t.lead !== 'triangle' && i % 2 === 0) s.harmony.notes.push({ step, midi: chord[(i / 2) % 3] + 12, len: 0.8 });
      if (t.lead === 'triangle' && i % 4 === 2) s.harmony.notes.push({ step, midi: chord[Math.floor(i / 4) % 3] + 12, len: 3 });
      const note = t.melody[bar % t.melody.length][i];
      if (note >= 0) {
        const pitch = note >= 7 ? chord[(note - 7) % 3] + 24 : chord[note % 3] + 12 + (note >= 3 ? 12 : 0);
        s.lead.notes.push({ step, midi: pitch, len: t.lead === 'triangle' ? 3 : 1.6 });
      }
      if (t.drums === 'four' && i % 4 === 0) s.drums.kick.push(step);
      if (t.drums === 'rock' && (i === 0 || i === 8 || i === 10)) s.drums.kick.push(step);
      if ((t.drums === 'four' || t.drums === 'rock') && i % 8 === 4) s.drums.snare.push(step);
      if (t.drums !== 'none' && i % 2 === 1) s.drums.hat.push(step);
    }
  }
  return s;
}

// ------------------------------------------------------------------ Neue Loops (v2)

function song(o: {
  id: string; title: string; style: StyleId; bpm: number; swing?: number; key: { root: number; minor: boolean };
  lead: { wave: Wave; volume: number; env?: 'hold' | 'pluck'; notes: string };
  bass: { wave?: Wave; volume?: number; env?: 'hold' | 'pluck'; notes: string };
  harmony?: { wave: Wave; volume: number; env?: 'hold' | 'pluck'; notes: string };
  drums: { volume?: number; kick: string; snare: string; hat: string };
}): Song {
  const s = emptySong(o.id, o.title);
  s.author = 'LAN-Abfahrt';
  s.style = o.style;
  s.bpm = o.bpm;
  s.swing = o.swing ?? 0;
  s.key = o.key;
  s.lead = { wave: o.lead.wave, volume: o.lead.volume, env: o.lead.env ?? 'hold', notes: seq(o.lead.notes) };
  s.bass = { wave: o.bass.wave ?? 'triangle', volume: o.bass.volume ?? 0.16, env: o.bass.env ?? 'hold', notes: seq(o.bass.notes) };
  s.harmony = o.harmony ? { wave: o.harmony.wave, volume: o.harmony.volume, env: o.harmony.env ?? 'pluck', notes: seq(o.harmony.notes) } : s.harmony;
  s.drums = { volume: o.drums.volume ?? 1, kick: hits(o.drums.kick), snare: hits(o.drums.snare), hat: hits(o.drums.hat) };
  const total = Math.max(...[...s.lead.notes, ...s.bass.notes, ...s.harmony.notes].map((n) => n.step + 1), ...s.drums.kick, ...s.drums.snare, ...s.drums.hat, 1);
  s.bars = Math.max(1, Math.ceil(total / 16));
  return s;
}

const NEW_SONGS: Song[] = [
  song({
    id: 'strandpromenade', title: 'Abendspaziergang', style: 'chill', bpm: 96, swing: 0.15, key: { root: 0, minor: false },
    lead: {
      wave: 'triangle', volume: 0.11,
      notes: 'E5 - - . G5 - - . A5 - G5 - E5 - - . | C5 - - . E5 - - . D5 - C5 - A4 - - - | A4 - C5 - F5 - - . E5 - D5 - C5 - - . | D5 - - . B4 - - . G4 - A4 - B4 - D5 -',
    },
    bass: { volume: 0.15, notes: 'C3 - - - - - . . G2 - - - - - . . | A2 - - - - - . . E3 - - - - - . . | F2 - - - - - . . C3 - - - - - . . | G2 - - - - - . . D3 - - - - - . .' },
    harmony: {
      wave: 'pulse12', volume: 0.03,
      notes: '. . E4 . . . G4 . . . E4 . . . G4 . | . . C4 . . . E4 . . . C4 . . . E4 . | . . A3 . . . C4 . . . A3 . . . C4 . | . . B3 . . . D4 . . . B3 . . . D4 .',
    },
    drums: { volume: 0.6, kick: 'x.........x.....|x.........x.....|x.........x.....|x.........x.....', snare: '........x.......|........x.......|........x.......|........x.......', hat: '..x...x...x...x.|..x...x...x...x.|..x...x...x...x.|..x...x...x...x.' },
  }),
  song({
    id: 'pixel-arcade', title: 'Pixel-Arcade', style: 'retro', bpm: 140, key: { root: 9, minor: true },
    lead: {
      wave: 'pulse12', volume: 0.07, env: 'pluck',
      notes: 'A5 . A5 . C6 . A5 . E5 . G5 . A5 - - . | F5 . A5 . C6 . A5 . F5 . E5 . D5 - - . | E5 . G5 . C6 . G5 . E5 . C5 . D5 . E5 . | D5 . D5 . G5 . B5 . D6 - - . B5 . G5 .',
    },
    bass: {
      volume: 0.16, env: 'pluck',
      notes: 'A2 . A3 . A2 . A3 . A2 . A3 . A2 . A3 . | F2 . F3 . F2 . F3 . F2 . F3 . F2 . F3 . | C3 . C4 . C3 . C4 . C3 . C4 . C3 . C4 . | G2 . G3 . G2 . G3 . G2 . G3 . G2 . G3 .',
    },
    harmony: {
      wave: 'pulse25', volume: 0.02,
      notes: 'A4 . C5 . E5 . C5 . A4 . C5 . E5 . C5 . | F4 . A4 . C5 . A4 . F4 . A4 . C5 . A4 . | C5 . E5 . G5 . E5 . C5 . E5 . G5 . E5 . | G4 . B4 . D5 . B4 . G4 . B4 . D5 . B4 .',
    },
    drums: { kick: 'x.......x.x.....|x.......x.x.....|x.......x.x.....|x.......x.x.....', snare: '....x.......x...|....x.......x...|....x.......x...|....x.......x..x', hat: '.x.x.x.x.x.x.x.x|.x.x.x.x.x.x.x.x|.x.x.x.x.x.x.x.x|.x.x.x.x.x.x.x.x' },
  }),
  song({
    id: 'gipfelsturm', title: 'Gipfelsturm', style: 'episch', bpm: 112, key: { root: 2, minor: true },
    lead: {
      wave: 'pulse50', volume: 0.065,
      notes: 'D5 - - - F5 - - - A5 - - - - - - - | A#4 - - - D5 - - - F5 - - - G5 - A5 - | C6 - - - A5 - - - F5 - - - E5 - D5 - | E5 - - - - - - - D5 - - - - - - .',
    },
    bass: {
      volume: 0.17, env: 'pluck',
      notes: 'D2 . D2 . D2 . D2 . D2 . D2 . D2 . D2 . | A#1 . A#1 . A#1 . A#1 . A#1 . A#1 . A#1 . A#1 . | F2 . F2 . F2 . F2 . F2 . F2 . F2 . F2 . | C2 . C2 . C2 . C2 . C2 . C2 . C2 . C2 .',
    },
    harmony: {
      wave: 'pulse25', volume: 0.03, env: 'hold',
      notes: 'A3 - - - - - - - - - - - - - - - | F3 - - - - - - - - - - - - - - - | C4 - - - - - - - - - - - - - - - | G3 - - - - - - - - - - - - - - -',
    },
    drums: { kick: 'x..x..x.x..x..x.|x..x..x.x..x..x.|x..x..x.x..x..x.|x..x..x.x..x..x.', snare: '....x.......x...|....x.......x...|....x.......x...|....x.......x.xx', hat: '..x...x...x...x.|..x...x...x...x.|..x...x...x...x.|..x...x...x...x.' },
  }),
  song({
    id: 'poolparty', title: 'Bass-Party', style: 'party', bpm: 128, key: { root: 0, minor: false },
    lead: {
      wave: 'pulse25', volume: 0.07, env: 'pluck',
      notes: 'A5 . A5 . C6 . A5 . F5 . G5 . A5 . . . | G5 . G5 . B5 . G5 . D5 . E5 . G5 . . . | E5 . G5 . C6 . G5 . E5 . C5 . E5 . G5 . | A5 - - . E5 - - . C5 . D5 . E5 - - .',
    },
    bass: {
      volume: 0.16, env: 'pluck',
      notes: 'F2 - . F2 . . F3 . F2 - . F2 . . F3 . | G2 - . G2 . . G3 . G2 - . G2 . . G3 . | C3 - . C3 . . C4 . C3 - . C3 . . C4 . | A2 - . A2 . . A3 . A2 - . A2 . . A3 .',
    },
    harmony: {
      wave: 'pulse12', volume: 0.025,
      notes: '. . F4 . . . A4 . . . C5 . . . A4 . | . . G4 . . . B4 . . . D5 . . . B4 . | . . E4 . . . G4 . . . C5 . . . G4 . | . . A4 . . . C5 . . . E5 . . . C5 .',
    },
    drums: { kick: 'x...x...x...x...|x...x...x...x...|x...x...x...x...|x...x...x...x...', snare: '....x.......x...|....x.......x...|....x.......x...|....x.......x.x.', hat: '..x...x...x...x.|..x...x...x...x.|..x...x...x...x.|..x...x...x...x.' },
  }),
];

/** Die Songs aus dem Code (ohne Musik-Paket) */
export const BASE_SONGS: Song[] = [
  ...Object.entries(LEGACY).map(([id, l]) => fromLegacy(id, l.title, l.style, l.key, l.track)),
  ...NEW_SONGS,
  ...THEME_SONGS,
];
/** Song aus dem Code – unabhängig vom Musik-Paket (z. B. für die Garagen-Band, deren Spuren auf diese Songs abgestimmt sind) */
export const baseSong = (id: string) => BASE_SONGS.find((s) => s.id === id);

// ------------------------------------------------------------------ Bibliothek = Code + Musik-Paket

/** Alle eingebauten Songs: Code-Songs, im Paket ersetzte Originale an ihrem Platz, neue Paket-Songs dahinter */
export interface MusicLibrary {
  songs: Song[];
  ids: Set<string>;
  infos: SongInfo[];
  /** IDs aus dem Code (auch wenn das Paket sie ersetzt) */
  base: Set<string>;
  /** Songs aus dem Paket (neue und ersetzte Originale) nach ID */
  paket: Map<string, Song>;
  song(id: string): Song | undefined;
}

/** Titel ohne den Anzeige-Zusatz „(angepasst)“ der Werkstatt */
export const paketTitle = (title: string) => title.replace(/\s*\(angepasst\)\s*$/i, '').trim() || title.trim();

/**
 * Song so, wie er als eingebauter Song im Paket steht: Eine Überschreibung (`overrides: X`, X eingebaut)
 * wird zu X selbst (ID von X, Titel ohne „(angepasst)“), alles andere behält seine ID. Ohne `overrides`.
 */
export function paketForm(s: Song, builtinIds: Set<string>): Song {
  const target = s.overrides && s.overrides !== s.id && builtinIds.has(s.overrides) ? s.overrides : s.id;
  const out: Song = { ...s, id: target, title: target === s.id ? s.title : paketTitle(s.title) };
  delete out.overrides;
  return out;
}

/** Inhalt eines Songs als Vergleichsschlüssel – ohne `id`, `overrides` und `updated` (feste Feld-Reihenfolge) */
export function songKey(s: Song): string {
  const ch = (c: Song['lead']) => ({ wave: c.wave, volume: c.volume, env: c.env, notes: c.notes.map((n) => [n.step, n.midi, n.len]) });
  return JSON.stringify({
    title: s.title, author: s.author, style: s.style, bpm: s.bpm, swing: s.swing, bars: s.bars, key: [s.key.root, s.key.minor],
    lead: ch(s.lead), bass: ch(s.bass), harmony: ch(s.harmony),
    drums: { volume: s.drums.volume, kick: s.drums.kick, snare: s.drums.snare, hat: s.drums.hat },
  });
}

/** Bibliothek aus Code-Songs und Paket bauen (Paket-Songs dürfen auch noch `overrides` tragen) */
export function buildLibrary(base: Song[], paket: Song[]): MusicLibrary {
  const baseIds = new Set(base.map((s) => s.id));
  const pk = new Map<string, Song>();
  for (const raw of paket) {
    const v = validateSong(raw);
    if (!v.ok) continue; // kaputter Eintrag (von Hand bearbeitet?) – test:music meldet ihn
    const s = paketForm(v.song, baseIds);
    if (!pk.has(s.id)) pk.set(s.id, s);
  }
  const songs = [...base.map((s) => pk.get(s.id) ?? s), ...[...pk.values()].filter((s) => !baseIds.has(s.id))];
  const byId = new Map(songs.map((s) => [s.id, s]));
  return {
    songs,
    ids: new Set(byId.keys()),
    infos: songs.map((s) => (pk.has(s.id) ? { ...songInfo(s, true), paket: true } : songInfo(s, true))),
    base: baseIds,
    paket: pk,
    song: (id) => byId.get(id),
  };
}

export const LIBRARY = buildLibrary(BASE_SONGS, PAKET_SONGS);
export const BUILTIN_SONGS: Song[] = LIBRARY.songs;
export const BUILTIN_IDS = LIBRARY.ids;
export const builtinSong = (id: string) => LIBRARY.song(id);
export const BUILTIN_INFOS: SongInfo[] = LIBRARY.infos;

// ------------------------------------------------------------------ Lokale Fassungen (data/music) gegen das Paket

/**
 * Was ein lokaler Song neben den eingebauten ist:
 * - `eigen`: eigener Song (auch eine Überschreibung, deren Original es nicht gibt)
 * - `aktiv`: lokale Fassung eines eingebauten Songs, die gilt (Überschreibung wie „Direkt bearbeiten“)
 * - `gleich`: steckt mit gleichem Inhalt schon im Paket → ausgeblendet
 * - `aelter`: älter als die Fassung im Paket → ausgeblendet (das Paket ist neuer)
 * - `verdeckt`: eine neuere lokale Fassung desselben Songs gilt → ausgeblendet
 */
export type LocalState = 'eigen' | 'aktiv' | 'gleich' | 'aelter' | 'verdeckt';
export interface LocalEntry {
  song: Song;
  /** Eingebauter Song, für den dieser lokale Song steht (Überschreibung oder gleiche ID wie ein Paket-Song) */
  target: string | null;
  state: LocalState;
}

/**
 * Lokale Songs einordnen. Für jeden eingebauten Song gilt höchstens eine lokale Fassung: die neueste
 * (`updated`). Steht der Song im Paket, wird sie ausgeblendet, wenn sie inhaltlich gleich oder älter
 * ist – sonst gilt sie (seine neueren Änderungen gewinnen). Eine lokale Datei mit der ID eines
 * Paket-Songs (er hat sie vor dem Übernehmen gebaut) zählt dabei wie eine Überschreibung.
 */
export function sortLocal(songs: Song[], lib: MusicLibrary): LocalEntry[] {
  const out: LocalEntry[] = [];
  const groups = new Map<string, LocalEntry[]>();
  for (const song of songs) {
    const target = song.overrides && song.overrides !== song.id && lib.ids.has(song.overrides) ? song.overrides : lib.paket.has(song.id) ? song.id : null;
    const e: LocalEntry = { song, target, state: target ? 'verdeckt' : 'eigen' };
    out.push(e);
    if (target) groups.set(target, [...(groups.get(target) ?? []), e]);
  }
  for (const [target, group] of groups) {
    group.sort((a, b) => (b.song.updated ?? 0) - (a.song.updated ?? 0) || (a.song.id < b.song.id ? -1 : a.song.id > b.song.id ? 1 : 0));
    const top = group[0];
    const pk = lib.paket.get(target);
    if (!pk) top.state = 'aktiv';
    else if (songKey(paketForm(top.song, lib.ids)) === songKey(pk)) top.state = 'gleich';
    else if (top.song.updated && pk.updated && top.song.updated < pk.updated) top.state = 'aelter';
    else top.state = 'aktiv';
  }
  return out;
}
