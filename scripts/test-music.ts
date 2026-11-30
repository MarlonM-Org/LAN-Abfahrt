/**
 * Tests ohne Browser für die Musik-Werkstatt: Tonhöhen-Pipeline (synthetischer Gesang),
 * MIDI-Parser (erzeugte .mid), alle eingebauten Songs (Gültigkeit, Zuordnung, Offline-Rendern – auch die aus dem
 * Musik-Paket), Überschreibungen („Direkt bearbeiten“: Stil-Rotation, Bibliothek, Szenen-Auflösung im echten
 * TV-Modul) und das Musik-Paket (`npm run musik:paket`: Rundlauf data/music → shared/musicPaket.ts → eingebaut).
 * Aufruf: `npm run test:music`
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ASSIGN_SCENES, type Assignment, MAX_BARS, STEPS_PER_BAR, STYLES, type Song, type SongInfo, type SongNote, defaultSongForScene, emptySong, isActiveOverride,
  MUSIC_CATEGORIES, categoryKey, flattenAssign, isCategoryKey, libraryEntries, overrideIdFor, resolveSceneSong, sceneCategory, sceneSource, songInfo,
  songLabel, styleSongIds, validateAssignment, validateSong,
} from '../shared/music';
import { BAND_SONGS, bandSong } from '../shared/band';
import { ARCADE_CATEGORIES, ARCADE_GROUPS, ARCADE_GROUP_IDS } from '../shared/games';
import { BASE_SONGS, BUILTIN_IDS, BUILTIN_SONGS, LIBRARY, baseSong, buildLibrary, songKey } from '../shared/musicBuiltin';
import { hits, seq } from '../shared/musicCompose';
import { PAKET_ASSIGN, PAKET_SONGS } from '../shared/musicPaket';
import { MusicStore, readMusicDir } from '../server/music';
import { THEME_SONGS } from '../shared/musicThemen';
import { planPaket, renderPaket } from './musicPaketBau';
import { db, longestSilence, peakOf, renderSong, rmsOf } from './musicRender';
import { midiToSong, parseMidi, songToMidi } from '../client/music/midi';
import { type PitchFrame, hzToMidi, quantize, rms, segment, yin } from '../client/music/pitch';

let failed = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? '  ok ' : '  FEHLER'} ${msg}`);
  if (!ok) failed++;
};
const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

// ------------------------------------------------------------------ Synthetischer Gesang

interface Note { step: number; midi: number; len: number }

/** Eine Melodie als Audiosignal: Sinus/Sägezahn mit Vibrato, Ansatz-Hüllkurve, kurzer Lücke zwischen Noten, Rauschen */
function synthVoice(notes: Note[], bpm: number, sr: number, wave: 'sine' | 'saw', opts: { vibratoCents?: number; noise?: number; gapMs?: number; detuneCents?: number; seed?: number } = {}) {
  const stepDur = 60 / bpm / 4;
  const total = Math.max(...notes.map((n) => n.step + n.len)) * stepDur + 0.3;
  const buf = new Float32Array(Math.ceil(total * sr));
  const vib = opts.vibratoCents ?? 0, noise = opts.noise ?? 0, gap = (opts.gapMs ?? 30) / 1000, det = opts.detuneCents ?? 0;
  for (const n of notes) {
    const t0 = n.step * stepDur, t1 = (n.step + n.len) * stepDur - gap;
    let phase = 0;
    const base = midiHz(n.midi + det / 100);
    for (let i = Math.floor(t0 * sr); i < Math.floor(t1 * sr); i++) {
      const t = i / sr, rel = t - t0;
      const f = base * 2 ** ((vib * Math.sin(2 * Math.PI * 5.5 * t)) / 1200);
      phase += (2 * Math.PI * f) / sr;
      const env = Math.min(1, rel / 0.03) * Math.min(1, (t1 - t) / 0.03);
      const s = wave === 'sine' ? Math.sin(phase) : ((phase / Math.PI) % 2) - 1;
      buf[i] += 0.3 * env * s;
    }
  }
  // Festes Rauschen (Mulberry32 mit Startwert): mit Math.random() lag der Fall „ohne Lücken“ ab und zu eine Note daneben
  let seed = opts.seed ?? 0x5eed;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  if (noise) for (let i = 0; i < buf.length; i++) buf[i] += noise * (rnd() * 2 - 1);
  return buf;
}

/** Spur wie im Browser: Fenster 2048, Schritt 1024, Zeit = Fenstermitte */
function track(buf: Float32Array, sr: number): PitchFrame[] {
  const frames: PitchFrame[] = [];
  const win = 2048, hop = 1024;
  for (let i = 0; i + win <= buf.length; i += hop) {
    const slice = buf.subarray(i, i + win);
    const p = yin(slice, sr, { minRms: 0.01 });
    frames.push({ t: (i + win / 2) / sr, midi: p && p.clarity > 0.8 ? hzToMidi(p.hz) : null, rms: rms(slice) });
  }
  return frames;
}

function compare(got: Note[], want: Note[]) {
  let pitchOk = 0, timeOk = 0, lenOk = 0;
  for (const w of want) {
    const g = got.find((x) => x.step === w.step) ?? got.find((x) => Math.abs(x.step - w.step) <= 1) ?? got.find((x) => Math.abs(x.step - w.step) <= 2);
    if (!g) continue;
    if (g.midi === w.midi) pitchOk++;
    if (g.step === w.step) timeOk++;
    if (Math.abs(g.len - w.len) <= 1) lenOk++;
  }
  return { pitchOk, timeOk, lenOk, extra: Math.max(0, got.length - want.length), n: want.length };
}

const MELODY: Note[] = [
  { step: 0, midi: 60, len: 4 }, { step: 4, midi: 62, len: 4 }, { step: 8, midi: 64, len: 2 }, { step: 10, midi: 65, len: 2 }, { step: 12, midi: 67, len: 4 },
  { step: 16, midi: 67, len: 2 }, { step: 18, midi: 67, len: 2 }, { step: 20, midi: 69, len: 4 }, { step: 24, midi: 72, len: 6 }, { step: 30, midi: 71, len: 2 },
  { step: 32, midi: 69, len: 3 }, { step: 35, midi: 67, len: 1 }, { step: 36, midi: 65, len: 4 }, { step: 40, midi: 64, len: 2 }, { step: 42, midi: 62, len: 2 }, { step: 44, midi: 60, len: 4 },
];

console.log('\nTonhöhen-Pipeline (Melodie mit 16 Noten, 100 BPM, Sechzehntel-Raster):');
const sr = 48000, bpm = 100;
const cases: [string, Float32Array][] = [
  ['Sinus, sauber', synthVoice(MELODY, bpm, sr, 'sine')],
  ['Sinus + Vibrato ±40 Cent', synthVoice(MELODY, bpm, sr, 'sine', { vibratoCents: 40 })],
  ['Sägezahn + Vibrato ±40 Cent + Rauschen (−26 dB)', synthVoice(MELODY, bpm, sr, 'saw', { vibratoCents: 40, noise: 0.015 })],
  ['Sägezahn, 30 Cent zu tief, Vibrato, Rauschen, ohne Lücken', synthVoice(MELODY, bpm, sr, 'saw', { vibratoCents: 30, noise: 0.01, detuneCents: -30, gapMs: 0 })],
];
let worst = 1;
for (const [name, buf] of cases) {
  const frames = track(buf, sr);
  const segs = segment(frames);
  const notes = quantize(segs, { bpm });
  const r = compare(notes, MELODY);
  const acc = r.pitchOk / r.n;
  worst = Math.min(worst, acc);
  console.log(`  ${name}: ${notes.length} Noten erkannt (erwartet ${r.n}) – Tonhöhe ${r.pitchOk}/${r.n}, Start exakt ${r.timeOk}/${r.n}, Länge ±1 ${r.lenOk}/${r.n}`);
  check(acc >= 0.9 && notes.length >= r.n - 1 && notes.length <= r.n + 2, `${name}: ≥ 90 % Tonhöhen richtig, Notenzahl passt`);
}
// Einzelne Frequenzen
for (const m of [48, 60, 69, 76, 84]) {
  const buf = new Float32Array(2048);
  for (let i = 0; i < buf.length; i++) buf[i] = 0.3 * Math.sin((2 * Math.PI * midiHz(m) * i) / sr);
  const p = yin(buf, sr);
  check(!!p && Math.abs(hzToMidi(p.hz) - m) < 0.05, `YIN: MIDI ${m} → ${p ? hzToMidi(p.hz).toFixed(3) : 'null'}`);
}
check(yin(new Float32Array(2048), sr) === null, 'YIN: Stille → null');
const noiseBuf = new Float32Array(2048).map(() => Math.random() * 0.4 - 0.2);
check(yin(noiseBuf, sr) === null || yin(noiseBuf, sr)!.clarity < 0.8, 'YIN: Rauschen → kein klarer Ton');
// Tonart-Snap und Offset
{
  const segs = segment(track(synthVoice([{ step: 0, midi: 61, len: 4 }, { step: 4, midi: 66, len: 4 }], bpm, sr, 'sine', { detuneCents: 20 }), sr));
  const q = quantize(segs, { bpm, key: { root: 0, minor: false } });
  check(q.length === 2 && (q[0].midi === 60 || q[0].midi === 62) && (q[1].midi === 65 || q[1].midi === 67), `Skalen-Snap C-Dur: ${q.map((n) => n.midi).join(',')}`);
  const q2 = quantize(segs, { bpm, startStep: 32, maxStep: 36 });
  check(q2.length === 1 && q2[0].step === 32 && q2[0].len === 4, `Startschritt + Begrenzung: ${JSON.stringify(q2)}`);
}

// ------------------------------------------------------------------ MIDI

console.log('\nMIDI-Parser:');
{
  // Hin und zurück: eingebauter Song → MIDI → Song
  const song = baseSong('poolparty')!;
  const bytes = songToMidi(song);
  const file = parseMidi(bytes);
  check(file.format === 1 && file.ticksPerBeat === 96 && Math.round(file.bpm) === song.bpm, `Header: Format ${file.format}, ${file.ticksPerBeat} Ticks, ${file.bpm} BPM`);
  check(file.parts.length === 4 && file.parts[3].drums, `Stimmen: ${file.parts.map((p) => `${p.name}(${p.notes.length})`).join(', ')}`);
  const back = midiToSong(file, { lead: 0, bass: 1, harmony: 2, drums: 3 });
  const same = (a: { step: number; midi: number; len: number }[], b: { step: number; midi: number; len: number }[]) =>
    a.length === b.length && a.every((n, i) => n.step === b[i].step && n.midi === b[i].midi && Math.round(n.len) === Math.round(b[i].len));
  check(same(back.song.lead.notes, song.lead.notes), 'Melodie identisch nach Import');
  check(same(back.song.bass.notes, song.bass.notes), 'Bass identisch nach Import');
  check(JSON.stringify(back.song.drums.kick) === JSON.stringify(song.drums.kick) && JSON.stringify(back.song.drums.hat) === JSON.stringify(song.drums.hat), 'Schlagzeug identisch nach Import');
  check(back.song.bars === song.bars, `Takte: ${back.song.bars}`);
  check(validateSong(back.song).ok, 'Importierter Song ist gültig');
}
{
  // Format 0, laufender Status, Note-On mit Velocity 0, 480 Ticks, Tempo 90, Noten zwischen den Sechzehnteln, 2 leere Takte vorweg
  const v = (n: number) => (n < 128 ? [n] : [((n >> 7) & 0x7f) | 0x80, n & 0x7f]);
  const ev: number[] = [];
  const us = Math.round(60_000_000 / 90);
  ev.push(0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255);
  ev.push(0, 0xff, 0x03, 5, ...[...'Floet'].map((c) => c.charCodeAt(0)));
  ev.push(...v(2 * 4 * 480), 0x90, 60, 90); // Takt 3, Schlag 1 (laufender Status ab hier)
  ev.push(...v(230), 60, 0, ...v(10), 64, 90, ...v(240), 64, 0); // leicht neben dem Raster
  ev.push(...v(0), 0x99, 36, 100, ...v(60), 36, 0, ...v(180), 42, 100, ...v(60), 42, 0, ...v(180), 38, 100, ...v(60), 38, 0, ...v(60), 75, 100, ...v(60), 75, 0);
  ev.push(0, 0xf0, 2, 1, 0xf7); // SysEx überspringen
  ev.push(0, 0xb0, 7, 100); // Controller
  ev.push(0, 0xff, 0x2f, 0);
  const len = ev.length;
  const bytes = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, (len >> 8) & 255, len & 255, ...ev]);
  const f = parseMidi(bytes);
  check(f.format === 0 && f.ticksPerBeat === 480 && f.bpm === 90, `Format 0: ${f.ticksPerBeat} Ticks, ${f.bpm} BPM`);
  check(f.parts.length === 2 && f.parts[0].name === 'Floet' && f.parts[1].drums && f.parts[1].name === 'Schlagzeug', `Stimmen: ${f.parts.map((p) => p.name).join(' / ')}`);
  const r = midiToSong(f, { lead: 0, bass: null, drums: 1 });
  check(r.song.lead.notes.length === 2 && r.song.lead.notes[0].step === 0 && r.song.lead.notes[0].len === 2 && r.song.lead.notes[1].step === 2 && r.song.lead.notes[1].len === 2, `Quantisierung: ${JSON.stringify(r.song.lead.notes)}`);
  // Schlagzeug beginnt nach der Melodie (Tick 4320 = Schritt 36 − 32 Versatz = 4)
  check(r.song.drums.kick[0] === 4 && r.song.drums.hat[0] === 6 && r.song.drums.snare[0] === 8, `Schlagzeug-Zuordnung: ${JSON.stringify(r.song.drums)}`);
  check(r.notes.some((n) => n.includes('2 leere Takte')) && r.notes.some((n) => n.includes('ohne Entsprechung')), `Hinweise: ${r.notes.join(' | ')}`);
}
{
  let err = '';
  try {
    parseMidi(new Uint8Array([1, 2, 3]));
  } catch (e) {
    err = (e as Error).message;
  }
  check(err.includes('MThd'), `Kaputte Datei abgelehnt: ${err}`);
  const s = emptySong();
  check(validateSong(s).ok, 'Leerer Song gültig');
}

// ------------------------------------------------------------------ Eingebaute Songs

/**
 * Prüfungen eines eingebauten Songs (auch Paket-Songs): Gültigkeit, Tonumfang, Offline-Rendern (Übersteuerung,
 * stumme Kanäle, Stille). Für Songs aus dem Paket sind nur echte Fehler Pflicht – Geschmack (laut, Pausen,
 * sehr hohe Töne) meldet der Test als Hinweis, damit eigene Musik `test:music` nicht rot macht.
 */
function songCheck(s: Song, median: number | null) {
  const hard: string[] = [];
  const soft: string[] = [];
  const v = validateSong(JSON.parse(JSON.stringify(s)));
  if (!v.ok) hard.push(v.error);
  else if (JSON.stringify(v.song.lead.notes) !== JSON.stringify(s.lead.notes)) hard.push('Validierung verändert Noten');
  if (!STYLES.some((x) => x.id === s.style)) hard.push(`Stil ${s.style}`);
  if (s.bars > MAX_BARS) hard.push(`${s.bars} Takte`);
  const total = s.bars * STEPS_PER_BAR;
  for (const c of [s.lead, s.bass, s.harmony]) {
    if (c.notes.some((n) => n.midi < 28 || n.midi > 96)) soft.push('Ton außerhalb 28–96');
    // Was über das Loop-Ende hinausklingt, darf höchstens einen Takt lang sein
    if (c.notes.some((n) => n.step + n.len > total + STEPS_PER_BAR)) soft.push('Note ragt weit über das Ende');
  }
  const r = renderSong(s);
  const peak = peakOf(r.mix), rms = db(rmsOf(r.mix)), silent = longestSilence(r.mix, r.sr);
  if (peak >= 0.95) soft.push(`übersteuert (Spitze ${peak.toFixed(2)})`);
  for (const [k, a] of Object.entries(r.channels)) {
    const used = k === 'drums' ? s.drums.kick.length + s.drums.snare.length + s.drums.hat.length > 0 : s[k as 'lead'].notes.length > 0;
    if (used && rmsOf(a) < 1e-4) soft.push(`Kanal ${k} stumm`);
  }
  if (silent > 1) soft.push(`${silent.toFixed(1)} s Stille`);
  if (median !== null && THEME_SONGS.includes(s)) {
    if (r.seconds < 45 || r.seconds > 90) soft.push(`Loop ${r.seconds.toFixed(1)} s (soll 45–90 s)`);
    if ([s.lead, s.bass, s.harmony].some((c) => c.notes.length === 0) || !s.drums.kick.length) soft.push('nicht alle Kanäle belegt');
    if (Math.abs(rms - median) > 6) soft.push(`Pegel ${rms.toFixed(1)} dB weicht > 6 dB von den alten Loops (${median.toFixed(1)} dB) ab`);
  }
  return { hard, soft, r, peak, rms, text: `${s.bars} Takte, ${r.seconds.toFixed(1)} s, Spitze ${peak.toFixed(2)}, RMS ${rms.toFixed(1)} dBFS` };
}

console.log('\nEingebaute Songs:');
{
  check(BUILTIN_IDS.size === BUILTIN_SONGS.length, `${BUILTIN_SONGS.length} Songs, IDs eindeutig`);
  const titles = new Set(BUILTIN_SONGS.map((s) => s.title));
  check(titles.size === BUILTIN_SONGS.length, 'Titel eindeutig');
  const old = BASE_SONGS.filter((s) => !THEME_SONGS.includes(s));
  const oldRms = old.map((s) => db(rmsOf(renderSong(s).mix))).sort((a, b) => a - b);
  const median = oldRms[Math.floor(oldRms.length / 2)];
  for (const s of BUILTIN_SONGS) {
    const fromPaket = LIBRARY.paket.has(s.id);
    const c = songCheck(s, median);
    // Songs aus dem Code: alles Pflicht. Paket-Songs: nur echte Fehler, der Rest als Hinweis
    const problems = fromPaket ? c.hard : [...c.hard, ...c.soft];
    check(!problems.length, `${s.id} „${s.title}“ (${styleOf(s.style)}${fromPaket ? ', aus dem Paket' : ''}): ${c.text}${problems.length ? ' – ' + problems.join('; ') : ''}`);
    if (fromPaket && c.soft.length) console.log(`  Hinweis ${s.id}: ${c.soft.join('; ')}`);
  }
  // Jede Szene (und angekündigte Spiele) bekommt einen vorhandenen Song; Themen-Songs sind zugeordnet
  const scenes = [...ASSIGN_SCENES.map((x) => x.id).filter((x) => x !== 'standard' && !isCategoryKey(x)), 'zauber', 'wpistole', 'angeln'];
  const missing = scenes.filter((x) => !BUILTIN_IDS.has(defaultSongForScene(x)));
  check(!missing.length, `Standard-Song für alle ${scenes.length} Szenen vorhanden${missing.length ? ': fehlt für ' + missing.join(', ') : ''}`);
  const used = new Set(scenes.map(defaultSongForScene));
  const unused = THEME_SONGS.filter((s) => !used.has(s.id)).map((s) => s.id);
  check(!unused.length, `Alle Themen-Songs einer Szene zugeordnet${unused.length ? ': ' + unused.join(', ') : ''}`);
  const counts = new Map<string, number>();
  for (const x of scenes) counts.set(defaultSongForScene(x), (counts.get(defaultSongForScene(x)) ?? 0) + 1);
  check(Math.max(...counts.values()) <= 7, `Abwechslung: höchstens 7 Szenen pro Song (${[...counts].map(([k, n]) => `${k} ${n}`).join(', ')})`);
  const want: Record<string, string> = { zauber: 'zauber', igel: 'igelkrieg', kart: 'rennen', autoball: 'rennen', smash: 'arena', wpistole: 'western', kopfball: 'sport', kopfkorb: 'sport', murder: 'krimi', angeln: 'wasser', sup: 'wasser' };
  const wrong = Object.entries(want).filter(([k, v]) => defaultSongForScene(k) !== v);
  check(!wrong.length, `Themen-Zuordnung${wrong.length ? ' falsch: ' + wrong.map(([k]) => k).join(', ') : ''}`);
}

console.log('\nMusik-Paket im Repo (shared/musicPaket.ts):');
{
  const ids = PAKET_SONGS.map((s) => s.id);
  check(ids.every((id, i) => !i || ids[i - 1] < id), `${ids.length} Paket-Song(s), nach ID sortiert und eindeutig`);
  const bad = PAKET_SONGS.filter((s) => {
    const v = validateSong(JSON.parse(JSON.stringify(s)));
    return !v.ok || songKey(v.song) !== songKey(s) || s.overrides !== undefined;
  });
  check(!bad.length, `Paket-Songs gültig, ohne overrides${bad.length ? ': ' + bad.map((s) => s.id).join(', ') : ''}`);
  check(PAKET_SONGS.every((s) => LIBRARY.paket.has(s.id)) && BUILTIN_SONGS.length === BASE_SONGS.length + PAKET_SONGS.filter((s) => !LIBRARY.base.has(s.id)).length, 'alle Paket-Songs eingebaut, ersetzte Originale nicht doppelt');
  const pa = validateAssignment(PAKET_ASSIGN, (id) => BUILTIN_IDS.has(id));
  check(pa.ok && Object.keys(pa.assign).length === Object.keys(PAKET_ASSIGN).length, `Paket-Zuordnung gültig (${Object.keys(PAKET_ASSIGN).length} Szenen)${pa.ok ? '' : ': ' + pa.error}`);
  const file = fs.readFileSync(new URL('../shared/musicPaket.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  check(file === renderPaket(PAKET_SONGS, PAKET_ASSIGN), 'Datei ist unverändert die Ausgabe von npm run musik:paket (nicht von Hand bearbeitet)');
  check(BAND_SONGS.every((id) => bandSong(id) !== null && baseSong(id)), 'Garagen-Band spielt die Songs aus dem Code (unabhängig vom Paket)');
}

function styleOf(id: string) {
  return STYLES.find((x) => x.id === id)?.name ?? id;
}

/** Bibliothek nur aus dem Code: Die Tests der Werkstatt-Logik gelten unabhängig davon, was im Musik-Paket steht */
const CODE = buildLibrary(BASE_SONGS, []);
const NO_PAKET: Assignment = {};

// ------------------------------------------------------------------ Überschreibungen („Direkt bearbeiten“)

console.log('\nÜberschreibungen & Szenen-Übersicht:');
{
  const songs = [...CODE.infos];
  const rennen = CODE.song('rennen')!;
  const ov: Song = { ...structuredClone(rennen), id: overrideIdFor('rennen'), title: 'Turbo-Runde', overrides: 'rennen' };
  check(validateSong(ov).ok && (validateSong(ov) as { song: Song }).song.overrides === 'rennen', 'validateSong behält overrides');
  check(!validateSong({ ...ov, overrides: ov.id }).ok && !validateSong({ ...ov, overrides: 'A B' }).ok, 'validateSong lehnt kaputte overrides ab');
  const withOv = [...songs, songInfo(ov)];
  const first = (ids: string[]) => ids[0];
  const res = (scene: string, a: Assignment, s: SongInfo[], pick = first) => resolveSceneSong(scene, a, s, pick, NO_PAKET);
  check(res('kart', {}, songs) === 'rennen', 'ohne Überschreibung: Kart → eingebaut');
  check(res('kart', {}, withOv) === ov.id && res('autoball', {}, withOv) === ov.id, 'Überschreibung ersetzt den eingebauten Song in allen seinen Szenen');
  check(res('kart', { kart: 'rennen' }, withOv) === ov.id, '… auch bei fester Zuordnung auf den eingebauten Song');
  check(res('kart', { kart: 'party' }, withOv) === 'party', 'andere Zuordnung bleibt unberührt');
  const action = res('kart', { kart: `style:${rennen.style}` }, withOv, (ids) => ids.join(','));
  check(!!action && action.split(',').includes(ov.id) && !action.split(',').includes('rennen'), 'Stil-Rotation nimmt die Überschreibung statt des Originals');
  const src = sceneSource('kart', {}, withOv, NO_PAKET);
  check(src.kind === 'song' && src.id === ov.id && src.via === 'eingebaut', 'sceneSource: Kart → Überschreibung (eingebaut)');
  check(sceneSource('standard', {}, songs, NO_PAKET).kind === 'perScene' && sceneSource('lobby', { standard: 'none' }, songs, NO_PAKET).via === 'standard', 'sceneSource: Standard je Szene / geerbt');
  check(sceneSource('lobby', { lobby: 'style:party' }, songs, NO_PAKET).kind === 'style', 'sceneSource: Stil');

  // Server-Speicher in einem Temp-Ordner
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'musik-test-'));
  try {
    const store = new MusicStore(tmp, CODE);
    check(store.save(ov).ok, 'Server speichert Überschreibung');
    check(!store.save({ ...ov, id: 'zweite', title: 'Zweite' }).ok, 'nur eine Überschreibung pro eingebautem Song');
    check(!store.save({ ...ov, id: 'falsch', overrides: 'gibtsnicht' }).ok, 'Überschreibung nur für eingebaute Songs');
    check(store.patchAssignment({ autoball: ov.id }).ok, 'Zuordnung auf die Überschreibung');
    const again = new MusicStore(tmp, CODE);
    check(again.get(ov.id)?.overrides === 'rennen' && again.list().find((s) => s.id === ov.id)?.overrides === 'rennen', 'Überschreibung übersteht Neustart (Datei + Liste)');
    check(again.delete(ov.id) && again.assignment.autoball === 'rennen', '„Original wiederherstellen“: Zuordnung zeigt wieder aufs Original');
    check(res('kart', again.assignment, again.list()) === 'rennen', 'danach läuft wieder das Original');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ Stil der Überschreibung, Bibliothek, TV-Auflösung

console.log('\nStil der Überschreibung & Bibliothek:');
{
  const base = [...CODE.infos];
  const party = CODE.song('party')!;
  const ovId = overrideIdFor('party');
  const ovSame: Song = { ...structuredClone(party), id: ovId, overrides: 'party' };
  const ovRetro: Song = { ...structuredClone(ovSame), style: 'retro' };
  const same = [...base, songInfo(ovSame)];
  const moved = [...base, songInfo(ovRetro)];
  const ofStyle = (st: string) => base.filter((s) => s.style === st).map((s) => s.id);
  const eq = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

  check(eq(styleSongIds('party', same), ofStyle('party').map((id) => (id === 'party' ? ovId : id))), 'gleicher Stil: Überschreibung rotiert an der Stelle des Originals');
  const partyMoved = styleSongIds('party', moved), retroMoved = styleSongIds('retro', moved);
  check(!partyMoved.includes(ovId) && !partyMoved.includes('party') && partyMoved.length === ofStyle('party').length - 1, 'Stil geändert: weder Überschreibung noch Original rotieren im alten Stil');
  check(retroMoved.includes(ovId) && retroMoved.length === ofStyle('retro').length + 1 && ofStyle('retro').every((id) => retroMoved.includes(id)), 'Stil geändert: Überschreibung rotiert im neuen Stil mit');
  const all = (ids: string[]) => ids.join(',');
  const res = (scene: string, a: Assignment, s: SongInfo[]) => resolveSceneSong(scene, a, s, all, NO_PAKET);
  check(res('lobby', { lobby: 'style:retro' }, moved)!.split(',').includes(ovId), 'resolveSceneSong: Stil-Zuordnung des neuen Stils enthält die Überschreibung');
  check(!res('lobby', { lobby: 'style:party' }, moved)!.split(',').includes(ovId), 'resolveSceneSong: alter Stil enthält sie nicht mehr');
  check(res('lobby', {}, moved) === ovId && res('lobby', { lobby: 'party' }, moved) === ovId, 'feste Zuordnung aufs Original spielt die Überschreibung – egal welcher Stil');
  const src = sceneSource('board', { standard: 'style:retro' }, moved, NO_PAKET);
  check(src.kind === 'style' && src.ids.includes(ovId) && src.via === 'standard', 'sceneSource: Stil über Standard zählt die Überschreibung im neuen Stil');
  // Stil ohne eigene Songs mehr (einziger Song weggezogen) → eingebauter Song der Szene
  const rom = { ...structuredClone(CODE.song('romantic')!), id: overrideIdFor('romantic'), overrides: 'romantic', style: 'party' as const };
  const romMoved = [...base, songInfo(rom)];
  check(styleSongIds('romantisch', romMoved).length === ofStyle('romantisch').length - 1, 'Stil, dessen Song weggezogen wurde, wird kleiner');

  // Bibliothek (TV-Menü, Werkstatt-Listen): jede Überschreibung genau einmal, an der Stelle des Originals
  const lib = libraryEntries(moved);
  check(lib.length === base.length && new Set(lib.map((e) => e.play.id)).size === lib.length, 'Bibliothek: Überschreibung nicht doppelt gelistet');
  const e = lib.find((x) => x.id === 'party');
  check(!!e && e.play.id === ovId && e.original?.id === 'party' && e.play.style === 'retro' && lib.indexOf(e) === base.findIndex((s) => s.id === 'party'), 'Bibliothek: Eintrag „party“ spielt die Überschreibung (mit ihrem Stil, an alter Stelle)');
  check(songLabel(songInfo(ovRetro), moved) === `✎ ${party.title} (angepasst)` && songLabel(base[0], moved) === base[0].title, `Anzeigename: „✎ ${party.title} (angepasst)“, eingebaute ohne Zusatz`);
  // Überschreibung ohne Original (z. B. eingebauter Song umbenannt) zählt wie ein eigener Song
  const orphan: SongInfo = { ...songInfo(ovRetro), id: 'waise', overrides: 'gibtsnicht', title: 'Waise' };
  const withOrphan = [...base, orphan];
  check(!isActiveOverride(orphan, withOrphan) && styleSongIds('retro', withOrphan).includes('waise') && libraryEntries(withOrphan).some((x) => x.id === 'waise' && !x.original), 'verwaiste Überschreibung zählt wie ein eigener Song');
  check(songLabel(orphan, withOrphan) === 'Waise', '… und heißt ohne ✎');
}

console.log('\nMusik pro Kategorie (kategorie:<id>):');
{
  const ids = ARCADE_CATEGORIES.map((c) => c.id);
  check(new Set(ids).size === ids.length && ARCADE_GROUPS.every((g) => ARCADE_GROUP_IDS[g.title]), `jede Arcade-Gruppe hat eine feste, eindeutige ID: ${ids.join(', ')}`);
  check(MUSIC_CATEGORIES.every((c) => ASSIGN_SCENES.some((s) => s.id === categoryKey(c.id))), 'jede Kategorie ist ein Zuordnungs-Schlüssel (ASSIGN_SCENES)');
  const lost = ARCADE_GROUPS.flatMap((g) => g.kinds.filter((k) => sceneCategory(k) !== ARCADE_CATEGORIES[ARCADE_GROUPS.findIndex((x) => x.kinds.includes(k))].id));
  check(!lost.length, `jedes Spiel aus ARCADE_GROUPS findet seine Kategorie (die erste Gruppe)${lost.length ? ': ' + lost.join(', ') : ''}`);
  check(['standard', 'lobby', 'board', 'results', 'story', 'lieder', categoryKey('action')].every((sc) => sceneCategory(sc) === null), 'Phasen, Spiele ohne Gruppe und Kategorien selbst haben keine Kategorie');
  check(MUSIC_CATEGORIES.reduce((n, c) => n + c.kinds.length, 0) === new Set(ARCADE_GROUPS.flatMap((g) => g.kinds)).size, 'jedes Spiel erbt von genau einer Kategorie');

  const songs = CODE.infos;
  const first = (ids2: string[]) => ids2[0];
  const all = (ids2: string[]) => ids2.join(',');
  const res = (scene: string, a: Assignment, base = NO_PAKET, pick = first) => resolveSceneSong(scene, a, songs, pick, base);
  const A = categoryKey('action'), Z = categoryKey('zielen'), R = categoryKey('rollen');
  check(sceneCategory('kart') === 'action' && sceneCategory('darts') === 'zielen' && sceneCategory('murder') === 'rollen', 'Kart → Action, Darts → Zielen & Werfen, Mord → Geheime Rollen');
  // Reihenfolge Szene → Kategorie → Standard → eingebaut
  check(res('kart', {}) === 'rennen', 'ohne alles: eingebauter Song');
  check(res('kart', { standard: 'party' }) === 'party', 'Standard');
  check(res('kart', { standard: 'party', [A]: 'bar' }) === 'bar' && res('sumo', { standard: 'party', [A]: 'bar' }) === 'bar', 'Kategorie schlägt Standard – für alle Spiele der Kategorie');
  check(res('kart', { standard: 'party', [A]: 'bar', kart: 'western' }) === 'western', 'eigene Szene schlägt Kategorie');
  check(res('darts', { [A]: 'bar' }) === defaultSongForScene('darts') && res('lobby', { [A]: 'bar' }) === defaultSongForScene('lobby'), 'andere Kategorien und Phasen bleiben unberührt');
  const rot = res('darts', { [Z]: 'style:sport' }, NO_PAKET, all)!.split(',');
  check(rot.length === styleSongIds('sport', songs).length && rot.includes('sport'), `Kategorie mit Stil reihum: ${rot.join(', ')}`);
  check(res('murder', { [R]: 'none' }) === null && res('geist', { [R]: 'none', geist: 'spooky' }) === 'spooky', 'Kategorie auf Stille (eigene Szene geht vor)');
  // Herkunft für die Übersicht
  const sKart = sceneSource('kart', { [A]: 'bar' }, songs, NO_PAKET);
  check(sKart.kind === 'song' && sKart.id === 'bar' && sKart.via === 'kategorie' && sKart.kat === 'action', 'sceneSource: via „kategorie“ samt Kategorie');
  const sDarts = sceneSource('darts', { [Z]: 'style:sport' }, songs, NO_PAKET);
  check(sDarts.kind === 'style' && sDarts.via === 'kategorie' && sDarts.kat === 'zielen' && sceneSource('murder', { [R]: 'none' }, songs, NO_PAKET).via === 'kategorie', 'sceneSource: Stil und Stille aus der Kategorie');
  check(sceneSource(A, {}, songs, NO_PAKET).kind === 'perScene' && sceneSource(A, { standard: 'party' }, songs, NO_PAKET).kind === 'perScene', 'Kategorie ohne Eintrag: jedes Spiel sein eigener (erbt nicht vom Standard)');
  const sCat = sceneSource(A, { [A]: 'bar' }, songs, NO_PAKET);
  check(sCat.kind === 'song' && sCat.id === 'bar' && sCat.via === 'szene', 'Kategorie-Zeile mit eigenem Eintrag');
  // validateAssignment
  const exists = (id: string) => CODE.ids.has(id);
  check(validateAssignment({ [A]: 'bar', [Z]: 'style:sport', [R]: 'none' }, exists).ok, 'validateAssignment: Kategorie mit Song, Stil, Stille');
  check(!validateAssignment({ 'kategorie:gibtsnicht': 'bar' }, exists).ok && !validateAssignment({ [A]: 'gibtsnicht' }, exists).ok && !validateAssignment({ [A]: 'style:gibtsnicht' }, exists).ok, 'validateAssignment: unbekannte Kategorie / Song / Stil abgelehnt');
  // Zusammenspiel mit dem Musik-Paket: erst alles Lokale (Szene → Kategorie → Standard), dann das Paket
  check(res('kart', { [A]: 'bar' }, { kart: 'western' }) === 'bar', 'lokale Kategorie schlägt Paket-Szene');
  check(res('kart', {}, { [A]: 'bar' }) === 'bar' && sceneSource('kart', {}, songs, { [A]: 'bar' }).via === 'paket' && (sceneSource('kart', {}, songs, { [A]: 'bar' }) as { kat?: string }).kat === 'action', 'Paket-Kategorie greift ohne lokale Wahl (via „paket“, Kategorie bekannt)');
  check(res('kart', {}, { kart: 'western', [A]: 'bar' }) === 'western' && res('kart', { standard: 'party' }, { [A]: 'bar' }) === 'party', 'im Paket: Szene vor Kategorie; lokaler Standard vor Paket-Kategorie');
  // Paket zusammenfassen (npm run musik:paket): für jede Szene dasselbe wie lokal über Paket
  const combos: [Assignment, Assignment][] = [
    [{ [A]: 'bar' }, { kart: 'western', sumo: 'party', [Z]: 'style:sport' }],
    [{ kart: 'party', [R]: 'none' }, { [A]: 'bar', murder: 'krimi', standard: 'style:chill' }],
    [{ standard: 'style:retro', darts: 'sport' }, { [A]: 'bar', lobby: 'none' }],
    [{}, { [A]: 'bar', kart: 'western' }],
  ];
  const bad = combos.flatMap(([l, p], i) => ASSIGN_SCENES.filter((sc) => res(sc.id, l, p, all) !== res(sc.id, {}, flattenAssign(l, p), all)).map((sc) => `${i}:${sc.id}`));
  check(!bad.length, `flattenAssign: Paket allein klingt wie lokal über Paket (${combos.length} Fälle × ${ASSIGN_SCENES.length} Szenen)${bad.length ? ' – anders: ' + bad.join(', ') : ''}`);
  // Speicher: Kategorie zuordnen, übersteht Neustart
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'musik-kat-'));
  try {
    const store = new MusicStore(tmp, CODE);
    check(store.patchAssignment({ [A]: 'bar', [Z]: 'style:sport' }).ok && !store.patchAssignment({ 'kategorie:nix': 'bar' }).ok, 'Server: Kategorie zuordnen, unbekannte Kategorie abgelehnt');
    const again = new MusicStore(tmp, CODE);
    check(again.assignment[A] === 'bar' && again.assignment[Z] === 'style:sport', 'Kategorie-Zuordnung übersteht Neustart');
    check(again.patchAssignment({ [A]: '' }).ok && !(A in again.assignment) && res('kart', again.assignment) === 'rennen', '„jedes Spiel sein eigener“ = Eintrag entfernt');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

console.log('\nTV-Auflösung (client/host/music.ts ohne Browser):');
{
  // Das echte TV-Modul laden (localStorage-Ersatz; Ton braucht es erst nach unlockMusic)
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const tv = await import('../client/host/music');
  const handlers = new Map<string, (x: unknown) => void>();
  const socket = { on: (ev: string, fn: (x: unknown) => void) => void handlers.set(ev, fn) };
  tv.connectMusic(socket as never);
  await new Promise((r) => setTimeout(r, 50)); // erster REST-Abruf (ohne Server) ist durch
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'musik-tv-'));
  try {
    const store = new MusicStore(tmp, CODE);
    const ov = { ...structuredClone(CODE.song('party')!), id: overrideIdFor('party'), overrides: 'party', title: 'Party-Abfahrt (neu)' };
    check(store.save(ov).ok, 'Werkstatt-Speicher: Überschreibung von „party“ angelegt');
    // Feste Zuordnungen wie die eingebauten (lokal gewinnt immer – so hängt der Test nicht am Musik-Paket)
    check(store.patchAssignment({ lobby: 'party', board: 'party', kart: 'rennen' }).ok, 'Lobby/Spielbrett → party, Kart → rennen');
    handlers.get('music:songs')!(store.list());
    handlers.get('music:assign')!(store.assignment);
    check(tv.trackForScene('lobby') === ov.id && tv.trackForScene('board') === ov.id, 'TV wählt in Lobby und Spielbrett die Überschreibung');
    check(tv.trackForScene('kart') === 'rennen', 'andere Szenen unverändert');
    // Stil der Überschreibung ändern → TV-Rotation im neuen Stil
    check(store.save({ ...ov, style: 'western' }).ok && store.patchAssignment({ lobby: 'style:western', board: 'style:party' }).ok, 'Stil auf Western, Lobby = Stil Western, Spielbrett = Stil Party');
    handlers.get('music:songs')!(store.list());
    handlers.get('music:assign')!(store.assignment);
    const western = styleSongIds('western', store.list());
    check(western.includes(ov.id) && CODE.infos.filter((s) => s.style === 'western').every((s) => western.includes(s.id)), `Rotation Western: ${western.join(', ')}`);
    const partyNow = styleSongIds('party', store.list());
    check(tv.trackForScene('lobby') === western[0], `TV: Lobby (Stil Western) startet mit ${western[0]}`);
    check(tv.trackForScene('board') === partyNow[0] && !partyNow.includes(ov.id) && !partyNow.includes('party'), `TV: Spielbrett (Stil Party) ohne Überschreibung und Original (${partyNow.join(', ')})`);
    check(tv.trackForScene('lobby') !== null && tv.getSongs().filter((s) => s.id === ov.id).length === 1, 'TV-Bibliothek kennt die Überschreibung genau einmal');
    // Musik pro Kategorie: Spiele ohne eigene Zuordnung erben live
    check(store.patchAssignment({ [categoryKey('action')]: 'bar', [categoryKey('zielen')]: 'style:sport', [categoryKey('rollen')]: 'none' }).ok, 'Kategorien: Action → Hausbar, Zielen & Werfen → Stil Sport, Geheime Rollen → Stille');
    handlers.get('music:assign')!(store.assignment);
    const sport = styleSongIds('sport', store.list());
    check(tv.trackForScene('sumo') === 'bar' && tv.trackForScene('kart') === 'rennen', 'TV: Sumo erbt Hausbar von Action, Kart behält seine eigene Zuordnung');
    check(sport.includes(tv.trackForScene('darts')!) && tv.trackForScene('murder') === null && tv.trackForScene('lobby') !== 'bar', `TV: Darts aus Stil Sport (${tv.trackForScene('darts')}), Mord still, Lobby unberührt`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ Musik-Paket: Rundlauf data/music → shared/musicPaket.ts → eingebaut

/** Beispiel wie aus der Werkstatt: 8 Takte, alle Kanäle und Schlagzeug belegt */
function exampleSong(id: string, title: string, style: Song['style'], transpose = 0, updated = 1_764_000_000_000): Song {
  const s = emptySong(id, title);
  s.author = 'Marlon';
  s.style = style;
  s.bpm = 126;
  s.bars = 8;
  const t = (notes: SongNote[]) => notes.map((n) => ({ ...n, midi: n.midi + transpose }));
  const twice = (p: string) => `${p} | ${p}`;
  s.lead.notes = t(seq(twice('C5 - E5 - G5 - E5 - C6 - - . G5 - E5 - | D5 - F5 - A5 - F5 - D6 - - . A5 - F5 - | E5 - G5 - C6 - G5 - E5 - D5 - C5 - - . | B4 - D5 - G5 - - . F5 - E5 - D5 - - .')));
  s.bass.notes = t(seq(twice('C3 - . C3 . . C4 . C3 - . C3 . . C4 . | D3 - . D3 . . D4 . D3 - . D3 . . D4 . | A2 - . A2 . . A3 . A2 - . A2 . . A3 . | G2 - . G2 . . G3 . G2 - . G2 . . G3 .')));
  s.harmony.notes = t(seq(twice('. . E4 . . . G4 . . . E4 . . . G4 . | . . F4 . . . A4 . . . F4 . . . A4 . | . . E4 . . . A4 . . . C5 . . . A4 . | . . D4 . . . G4 . . . B4 . . . G4 .')));
  s.drums = { volume: 1, kick: hits(Array(8).fill('x...x...x...x...').join('|')), snare: hits(Array(8).fill('....x.......x...').join('|')), hat: hits(Array(8).fill('..x...x...x...x.').join('|')) };
  s.updated = updated;
  return validateSong(s).ok ? (validateSong(s) as { song: Song }).song : s;
}

console.log('\nMusik-Paket (npm run musik:paket): Rundlauf mit Temp-Ordnern:');
{
  const T0 = 1_764_000_000_000;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'musik-paket-'));
  const dataDir = path.join(tmp, 'music');
  fs.mkdirSync(dataDir);
  const put = (data: unknown, file = `${(data as Song).id}.json`) => fs.writeFileSync(path.join(dataDir, file), JSON.stringify(data, null, 2));
  const first = (ids: string[]) => ids[0];
  const asSet = (ids: string[]) => [...ids].sort().join(',');
  let n = 0;
  /** Erzeugten Text als echte TS-Datei laden (wie Server/TV es später tun) */
  const load = async (text: string) => {
    const f = path.join(tmp, `musicPaket-${++n}.ts`);
    fs.writeFileSync(f, text);
    return (await import(pathToFileURL(f).href)) as { PAKET_SONGS: Song[]; PAKET_ASSIGN: Assignment };
  };
  try {
    // --- data/music wie auf Marlons PC: neuer Song, Überschreibung eines eingebauten, Zuordnung, Kaputtes
    const hymne = exampleSong('abfahrt-hymne', 'Abfahrt-Hymne', 'party', 0, T0);
    const rennen = CODE.song('rennen')!;
    const rennenOv: Song = { ...structuredClone(rennen), id: overrideIdFor('rennen'), overrides: 'rennen', title: `${rennen.title} (angepasst)`, bpm: rennen.bpm + 6, updated: T0 };
    put(hymne);
    put(rennenOv);
    put({ v: 2, id: 'kaputt', title: 'Kaputt', bpm: 999 });
    put(exampleSong('doppelt', CODE.song('action')!.title, 'action', 2, T0));
    put({ kart: 'abfahrt-hymne', autoball: rennenOv.id, lobby: 'style:party', results: 'none', board: 'kaputt', 'kategorie:zielen': 'style:sport' }, 'assign.json');
    const before = new MusicStore(dataDir, CODE); // Werkstatt vor dem Übernehmen

    const local = readMusicDir(dataDir, CODE.base);
    check(local.songs.length === 3 && local.skipped.some((f) => f.file === 'kaputt.json'), `data/music gelesen: ${local.songs.map((s) => s.id).join(', ')} (kaputt.json übersprungen)`);
    const plan = planPaket(local, { songs: [], assign: {} });
    check(!plan.errors.length && plan.songs.map((s) => s.id).join(',') === 'abfahrt-hymne,rennen', `Plan: ${plan.songs.map((s) => s.id).join(', ')}${plan.errors.length ? ' – ' + plan.errors.join('; ') : ''}`);
    const report = plan.lines.join('\n');
    check(/\+ neu .*Abfahrt-Hymne/.test(report) && /ersetzt Original .*rennen/.test(report), 'Bericht: neu / ersetzt Original');
    check(/kaputt\.json – \S/.test(report) && /doppelt\.json – den Titel/.test(report), 'Bericht: ungültiger Song und doppelter Titel übersprungen, mit Grund');
    check(/bleibt lokal .*Spielbrett/.test(report) && /\+ Kart-Rennen: „Abfahrt-Hymne“/.test(report), 'Bericht: Zuordnungen (neu, bleibt lokal)');
    const text = renderPaket(plan.songs, plan.assign);
    check(text === renderPaket(planPaket(readMusicDir(dataDir, CODE.base), { songs: [], assign: {} }).songs, plan.assign), 'zweimal erzeugt = gleiche Bytes');
    check(text.startsWith('// erzeugt von npm run musik:paket – nicht von Hand bearbeiten') && !/^import (?!type)/m.test(text) && !/node:|document|window/.test(text), 'Kopfkommentar, nur Typ-Import (reine Daten für shared/)');
    const mod = await load(text);
    check(mod.PAKET_SONGS.length === 2 && mod.PAKET_SONGS.every((s) => validateSong(s).ok && s.overrides === undefined), 'erzeugte Datei lädt: 2 gültige Songs ohne overrides');
    check(songKey(mod.PAKET_SONGS[0]) === songKey(hymne) && mod.PAKET_SONGS[0].updated === T0, 'Song kommt Note für Note an (samt updated)');
    check(JSON.stringify(mod.PAKET_ASSIGN) === JSON.stringify({ autoball: 'rennen', kart: 'abfahrt-hymne', 'kategorie:zielen': 'style:sport', lobby: 'style:party', results: 'none' }), `Paket-Zuordnung (mit Kategorie): ${JSON.stringify(mod.PAKET_ASSIGN)}`);
    check(text.includes("  'kategorie:zielen': 'style:sport',") && /\+ Kategorie: Zielen & Werfen: Stil Sport/.test(report), 'Kategorie-Zuordnung landet im Paket (und im Bericht)');

    // --- Einbinden
    const lib = buildLibrary(BASE_SONGS, mod.PAKET_SONGS);
    const PA = mod.PAKET_ASSIGN;
    const info = lib.infos.find((s) => s.id === 'abfahrt-hymne');
    check(!!info?.builtin && !!info?.paket && lib.songs.length === BASE_SONGS.length + 1, 'neuer Song ist eingebaut (aus dem Paket)');
    check(styleSongIds('party', lib.infos).includes('abfahrt-hymne'), 'neuer Song rotiert im Stil Party mit');
    const r2 = lib.song('rennen')!;
    check(r2.bpm === rennen.bpm + 6 && r2.title === rennen.title && !lib.ids.has(rennenOv.id), `Original ersetzt: „${r2.title}“ (ohne „(angepasst)“), ${r2.bpm} BPM`);
    check(lib.songs.findIndex((s) => s.id === 'rennen') === BASE_SONGS.findIndex((s) => s.id === 'rennen') && !!lib.infos.find((s) => s.id === 'rennen')?.paket, 'ersetztes Original behält ID und Platz');
    check(buildLibrary(BASE_SONGS, [{ ...rennenOv }]).song('rennen')?.bpm === rennen.bpm + 6, 'Paket-Song mit overrides ersetzt ebenfalls das Original');
    check(resolveSceneSong('kart', {}, lib.infos, first, PA) === 'abfahrt-hymne' && sceneSource('kart', {}, lib.infos, PA).via === 'paket', 'Paket-Zuordnung ist der Standard (via „paket“)');
    check(resolveSceneSong('autoball', {}, lib.infos, first, PA) === 'rennen' && resolveSceneSong('results', {}, lib.infos, first, PA) === null, 'Zuordnung auf die Überschreibung → ersetztes Original; Stille bleibt Stille');
    check(resolveSceneSong('kart', { kart: 'party' }, lib.infos, first, PA) === 'party', 'lokale Zuordnung der Szene gewinnt');
    check(resolveSceneSong('kart', { standard: 'action' }, lib.infos, first, PA) === 'action', 'lokale Standard-Wahl gewinnt auch');
    check(resolveSceneSong('sprint', {}, lib.infos, first, PA) === defaultSongForScene('sprint'), 'Szenen ohne Paket-Eintrag: eingebauter Song');
    check(resolveSceneSong('kart', {}, lib.infos, first, { standard: 'none' }) === null && sceneSource('standard', {}, lib.infos, { standard: 'style:party' }).via === 'paket', 'Paket-„standard“ greift, wenn lokal nichts gesetzt ist');

    // --- Werkstatt dasselbe wie vorher: für jede Szene läuft nach dem Übernehmen (frischer Rechner) dasselbe wie vorher bei Marlon
    const toFinal = (id: string | null) => (id === rennenOv.id ? 'rennen' : id);
    const diff = ASSIGN_SCENES.map((x) => x.id).filter((sc) => {
      const pre = resolveSceneSong(sc, before.assignment, before.list(), (ids) => asSet(ids.map((x) => toFinal(x)!).filter((x) => x !== 'doppelt')), NO_PAKET);
      const post = resolveSceneSong(sc, {}, lib.infos, asSet, PA);
      return toFinal(pre) !== post;
    });
    check(!diff.length, `frischer Rechner hört in allen ${ASSIGN_SCENES.length} Szenen dasselbe wie die Werkstatt vorher${diff.length ? ' – anders: ' + diff.join(', ') : ''}`);

    // --- Nach dem Neustart auf Marlons PC: keine Dubletten, Dateien bleiben
    const after = new MusicStore(dataDir, lib);
    const list = after.list();
    check(list.filter((s) => s.id === 'abfahrt-hymne').length === 1 && !!list.find((s) => s.id === 'abfahrt-hymne')?.builtin && !list.some((s) => s.id === rennenOv.id), 'gleiche lokale Kopien ausgeblendet (Song nur noch eingebaut, Überschreibung weg)');
    const entries = libraryEntries(list);
    check(new Set(entries.map((e) => e.id)).size === entries.length && new Set(entries.map((e) => e.play.id)).size === entries.length && entries.filter((e) => e.play.title === 'Abfahrt-Hymne').length === 1, `libraryEntries ohne Dubletten (${entries.length} Einträge)`);
    check(['abfahrt-hymne.json', `${rennenOv.id}.json`, 'assign.json'].every((f) => fs.existsSync(path.join(dataDir, f))), 'Dateien in data/music bleiben liegen');
    check(after.assignment.autoball === 'rennen' && after.assignment.kart === 'abfahrt-hymne' && after.assignment.lobby === 'style:party' && !('board' in after.assignment), `lokale Zuordnung bleibt gültig (ausgeblendete Überschreibung → Original): ${JSON.stringify(after.assignment)}`);
    check(resolveSceneSong('kart', after.assignment, list, first, PA) === 'abfahrt-hymne' && resolveSceneSong('autoball', after.assignment, list, first, PA) === 'rennen', 'Szenen spielen die eingebauten Paket-Fassungen');
    check(planPaket(readMusicDir(dataDir, CODE.base), { songs: mod.PAKET_SONGS, assign: PA }).songs.length === 2 && renderPaket(planPaket(readMusicDir(dataDir, CODE.base), { songs: mod.PAKET_SONGS, assign: PA }).songs, PA) === text, 'nochmal laufen lassen: nichts zu tun (gleiche Bytes)');

    // --- Danach weitergearbeitet: geänderte lokale Fassung gewinnt bei ihm
    const hymne2 = { ...exampleSong('abfahrt-hymne', 'Abfahrt-Hymne', 'party', 2, T0 + 60_000), bpm: 132 };
    put(hymne2);
    const mine = new MusicStore(dataDir, lib);
    const ovId = overrideIdFor('abfahrt-hymne');
    check(mine.list().some((s) => s.id === ovId && s.overrides === 'abfahrt-hymne') && mine.get(ovId)?.bpm === 132, 'geänderte lokale Kopie gilt als Überschreibung des Paket-Songs');
    check(resolveSceneSong('kart', mine.assignment, mine.list(), first, PA) === ovId && libraryEntries(mine.list()).filter((e) => e.id === 'abfahrt-hymne').length === 1, 'sie läuft in der Szene, ein Eintrag in der Bibliothek');
    const plan2 = planPaket(readMusicDir(dataDir, CODE.base), { songs: mod.PAKET_SONGS, assign: PA });
    check(plan2.songs.find((s) => s.id === 'abfahrt-hymne')?.bpm === 132 && /~ aktualisiert .*Abfahrt-Hymne/.test(plan2.lines.join('\n')), 'Befehl übernimmt die neuere Fassung („aktualisiert“)');
    const lib2 = buildLibrary(BASE_SONGS, (await load(renderPaket(plan2.songs, plan2.assign))).PAKET_SONGS);
    check(!new MusicStore(dataDir, lib2).list().some((s) => !s.builtin && s.overrides === 'abfahrt-hymne'), 'danach wieder ausgeblendet');
    put({ ...hymne2, bpm: 140, updated: T0 + 30_000 });
    check(!new MusicStore(dataDir, lib2).list().some((s) => s.overrides === 'abfahrt-hymne'), 'ältere abweichende lokale Kopie bleibt ausgeblendet (Paket ist neuer)');
    put({ ...hymne2, bpm: 140, updated: T0 + 90_000 });

    // --- Werkstatt: „Paket-Fassung wiederherstellen“ und Direkt bearbeiten eines Paket-Songs
    const ws = new MusicStore(dataDir, lib2);
    check(ws.get(ovId)?.bpm === 140, 'neuere Kopie mit der ID des Paket-Songs gilt');
    check(!ws.save({ ...hymne2, bpm: 150 }).ok, 'Speichern unter der ID eines Paket-Songs geht nicht (eingebaut)');
    check(ws.save({ ...ws.get(ovId)!, bpm: 144 }).ok && fs.existsSync(path.join(dataDir, `${ovId}.json`)), 'Weiterbearbeiten speichert als <id>-angepasst.json');
    check(new MusicStore(dataDir, lib2).get(ovId)?.bpm === 144, '… und gilt auch nach dem Neustart (neueste lokale Fassung)');
    check(ws.patchAssignment({ sprint: ovId }).ok && ws.delete(ovId), '„↺ Paket-Fassung“ löscht die lokale Fassung');
    check(!ws.list().some((s) => s.overrides === 'abfahrt-hymne') && ws.assignment.sprint === 'abfahrt-hymne' && resolveSceneSong('kart', ws.assignment, ws.list(), first, PA) === 'abfahrt-hymne', '→ wieder die Paket-Fassung, Zuordnung zeigt auf den Paket-Song');
    check(!new MusicStore(dataDir, lib2).list().some((s) => s.overrides === 'abfahrt-hymne'), 'nach dem Neustart rückt keine ältere lokale Fassung nach');
    check(!ws.delete('abfahrt-hymne') && ws.list().filter((s) => s.id === 'abfahrt-hymne').length === 1, 'Paket-Song selbst lässt sich nicht löschen');
    const direct = { ...structuredClone(lib2.song('rennen')!), id: rennenOv.id, overrides: 'rennen', bpm: 99 };
    check(ws.save(direct).ok && resolveSceneSong('kart', { kart: 'rennen' }, ws.list(), first, PA) === rennenOv.id, 'Direkt bearbeiten eines ersetzten Originals = neue lokale Fassung');
    check(ws.delete(rennenOv.id) && !fs.existsSync(path.join(dataDir, `${rennenOv.id}.json`)) && lib2.song('rennen')!.bpm === rennen.bpm + 6, '… „↺ Paket-Fassung“ verwirft sie wieder');

    // --- Optionen
    put(exampleSong('zweiter-song', 'Zweiter Song', 'chill', -3, T0 + 120_000));
    put({ ...structuredClone(rennen), id: rennenOv.id, overrides: 'rennen', bpm: rennen.bpm + 9, updated: T0 + 120_000 });
    put({ kart: 'abfahrt-hymne', autoball: rennenOv.id, lobby: 'zweiter-song', results: 'none', story: 'style:chill' }, 'assign.json');
    const cur = { songs: mod.PAKET_SONGS, assign: PA };
    const nur = planPaket(readMusicDir(dataDir, CODE.base), cur, { nur: ['zweiter-song'] });
    check(!nur.errors.length && nur.songs.map((s) => s.id).join(',') === 'abfahrt-hymne,rennen,zweiter-song' && nur.songs.find((s) => s.id === 'rennen')!.bpm === rennen.bpm + 6, '--nur: nur dieser Song dazu, der Rest des Pakets bleibt');
    check(nur.assign.lobby === 'zweiter-song' && !('story' in nur.assign) && nur.assign.autoball === 'rennen', '--nur: nur Zuordnungen auf diesen Song');
    check(planPaket(readMusicDir(dataDir, CODE.base), cur, { nur: ['gibtsnicht'] }).errors.length === 1, '--nur mit unbekanntem Song → Fehler, nichts schreiben');
    const oz = planPaket(readMusicDir(dataDir, CODE.base), cur, { ohneZuordnung: true });
    check(JSON.stringify(oz.assign) === JSON.stringify(PA) && oz.songs.length === 3 && oz.songs.find((s) => s.id === 'rennen')!.bpm === rennen.bpm + 9, '--ohne-zuordnung: Songs aktualisiert, Zuordnung unverändert');
    const full = planPaket(readMusicDir(dataDir, CODE.base), cur);
    check(full.assign.lobby === 'zweiter-song' && full.assign.story === 'style:chill' && full.assign.kart === 'abfahrt-hymne', 'ohne Optionen: Zuordnung wie in der Werkstatt');
    const ohne = planPaket(readMusicDir(dataDir, CODE.base), cur, { ohne: ['abfahrt-hymne', rennenOv.id] });
    check(!ohne.errors.length && ohne.songs.map((s) => s.id).join(',') === 'zweiter-song' && !('kart' in ohne.assign) && ohne.assign.autoball === 'rennen', '--ohne: Songs raus (Original kommt zurück), Zuordnungen darauf auch');
    check(planPaket(readMusicDir(dataDir, CODE.base), cur, { ohne: ['zweiter-song'] }).errors.length === 1, '--ohne mit Song, der nicht im Paket ist → Fehler');
    // Lokale Standard-Wahl verdeckt alle Paket-Zuordnungen – das Paket übernimmt genau das
    put({ standard: 'style:chill', kart: 'zweiter-song' }, 'assign.json');
    const flat = planPaket(readMusicDir(dataDir, CODE.base), cur);
    check(JSON.stringify(flat.assign) === JSON.stringify({ kart: 'zweiter-song', standard: 'style:chill' }), `lokale Standard-Wahl: Paket-Zuordnung = lokale (${JSON.stringify(flat.assign)})`);

    // --- Anderer Rechner / leerer Ordner leert das Paket nicht
    const elsewhere = planPaket(readMusicDir(path.join(tmp, 'gibtsnicht'), CODE.base), cur);
    check(renderPaket(elsewhere.songs, elsewhere.assign) === text && /bleibt .*abfahrt-hymne/.test(elsewhere.lines.join('\n')), 'ohne data/music: Paket bleibt, wie es ist („bleibt … raus damit: --ohne“)');
    const empty = planPaket(readMusicDir(path.join(tmp, 'gibtsnicht'), CODE.base), { songs: [], assign: {} });
    const emptyMod = await load(renderPaket(empty.songs, empty.assign));
    check(!empty.errors.length && emptyMod.PAKET_SONGS.length === 0 && Object.keys(emptyMod.PAKET_ASSIGN).length === 0, 'leeres data/music + leeres Paket = leere gültige Datei');
    check(!PAKET_SONGS.length && !Object.keys(PAKET_ASSIGN).length ? renderPaket(empty.songs, empty.assign) === fs.readFileSync(new URL('../shared/musicPaket.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n') : true, 'leeres Paket im Repo = Ausgabe des Befehls');

    // --- Paket-Songs laufen durch dieselben Prüfungen wie eingebaute (Offline-Rendern)
    for (const s of lib.songs.filter((x) => lib.paket.has(x.id))) {
      const c = songCheck(s, null);
      check(!c.hard.length && !c.soft.length && c.rms > -40, `Paket-Song ${s.id} gerendert: ${c.text}${[...c.hard, ...c.soft].length ? ' – ' + [...c.hard, ...c.soft].join('; ') : ''}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

console.log(failed ? `\n${failed} Test(s) fehlgeschlagen` : '\nAlle Tests bestanden');
process.exit(failed ? 1 : 0);
