/**
 * Musik-Paket bauen (`npm run musik:paket`, CLI in `musik-paket.ts`): eigene Songs und Szenen-Zuordnung
 * aus `data/music/` → `shared/musicPaket.ts`. Hier nur Planen und Schreiben als Text – ohne Dateizugriff,
 * damit `test:music` den Rundlauf mit Temp-Ordnern prüfen kann.
 *
 * Regeln:
 * - Lokale Songs, die gelten (eigene und neuere Fassungen eingebauter Songs, `sortLocal`), kommen ins Paket
 *   bzw. aktualisieren es. Eine Überschreibung eines eingebauten Songs X wird im Paket zu X selbst
 *   (ID und Platz von X bleiben, Titel ohne „(angepasst)“).
 * - Paket-Songs, die hier nicht (mehr) in `data/music` liegen, bleiben drin – raus nur mit `--ohne=<id>`.
 *   So leert ein Lauf auf einem anderen Rechner das Paket nicht.
 * - Zuordnung: Das Paket zeigt danach dasselbe wie jetzt die Werkstatt (lokal über Paket). Ohne
 *   `assign.json` bleibt die Paket-Zuordnung, wie sie ist.
 * - Ausgabe deterministisch (nach ID/Szene sortiert, feste Formatierung), damit Git-Diffs sauber bleiben.
 */
import { ASSIGN_SCENES, type Assignment, type Song, flattenAssign, styleName, validateAssignment, validateSong } from '../shared/music';
import { BASE_SONGS, type LocalEntry, buildLibrary, paketForm, songKey, sortLocal } from '../shared/musicBuiltin';

export interface PaketOptions {
  /** Nur diese Songs (lokale ID oder ID im Paket) dazunehmen/aktualisieren – der Rest des Pakets bleibt */
  nur?: string[];
  /** Diese Songs aus dem Paket nehmen (ersetzte Originale kommen zurück) */
  ohne?: string[];
  /** Zuordnung des Pakets nicht anfassen */
  ohneZuordnung?: boolean;
}

export interface PaketLocal {
  /** Gültige lokale Songs (`readMusicDir`) */
  songs: Song[];
  /** Roher Inhalt von `assign.json` – `undefined`, wenn es keine gibt */
  assign?: unknown;
  /** Übersprungene Dateien mit Grund */
  skipped?: { file: string; reason: string }[];
}

export interface PaketPlan {
  songs: Song[];
  assign: Assignment;
  /** Bericht (Deutsch, eine Zeile pro Punkt) */
  lines: string[];
  /** Fehler in den Optionen → nichts schreiben */
  errors: string[];
  /** Titel neuer/geänderter Songs (für den Commit-Vorschlag) */
  touched: string[];
  /** Zuordnung geändert? */
  assignChanged: boolean;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sceneLabel = (id: string) => (id === 'standard' ? 'Standard' : (ASSIGN_SCENES.find((s) => s.id === id)?.name ?? id));

export function planPaket(local: PaketLocal, current: { songs: Song[]; assign: Assignment }, opts: PaketOptions = {}, base: Song[] = BASE_SONGS): PaketPlan {
  const lines: string[] = [];
  const errors: string[] = [];
  const touched: string[] = [];
  const cur = buildLibrary(base, current.songs);
  const entries = sortLocal(local.songs, cur);
  const finalOf = (e: LocalEntry) => e.target ?? e.song.id;
  const byLocal = new Map(entries.map((e) => [e.song.id, e]));
  const baseById = new Map(base.map((s) => [s.id, s]));
  const info = (s: Song) => `„${s.title}“ (${s.id}) · ${styleName(s.style)} · ${s.bpm} BPM · ${s.bars} Takte`;

  // ---------------------------------------------------------------- Optionen prüfen
  const nur = opts.nur?.length ? new Set(opts.nur) : null;
  if (nur) {
    for (const id of nur) if (!entries.some((e) => e.song.id === id || finalOf(e) === id)) errors.push(`--nur: „${id}“ liegt nicht in data/music`);
  }
  const ohne = new Set<string>();
  for (const id of opts.ohne ?? []) {
    const t = cur.paket.has(id) ? id : byLocal.get(id)?.target;
    if (t && cur.paket.has(t)) ohne.add(t);
    else errors.push(`--ohne: „${id}“ ist nicht im Paket`);
  }
  for (const id of ohne) if (nur?.has(id)) errors.push(`„${id}“ steht in --nur und --ohne`);

  // ---------------------------------------------------------------- Songs
  const next = new Map(cur.paket);
  for (const id of ohne) {
    const s = next.get(id)!;
    next.delete(id);
    lines.push(`  - entfernt        „${s.title}“ (${id})${baseById.has(id) ? ` – das Original „${baseById.get(id)!.title}“ ist wieder eingebaut` : ''}`);
    if (byLocal.has(id) || entries.some((e) => e.target === id)) lines.push(`                    (deine Datei in data/music bleibt – auf diesem Rechner gilt sie weiter als eigene Fassung)`);
  }
  const titleOwner = (title: string, except: string) => {
    for (const s of base) {
      const now = next.get(s.id) ?? s;
      if (now.id !== except && now.title === title) return now;
    }
    for (const s of next.values()) if (s.id !== except && !baseById.has(s.id) && s.title === title) return s;
    return null;
  };
  const picked = new Set<string>();
  // Erst Änderungen an schon eingebauten Songs (können Titel freimachen), dann neue – jeweils nach ID
  const isNew = (e: LocalEntry) => (next.has(finalOf(e)) || baseById.has(finalOf(e)) ? 0 : 1);
  const cands = entries
    .filter((e) => !nur || nur.has(e.song.id) || nur.has(finalOf(e)))
    .sort((a, b) => isNew(a) - isNew(b) || cmp(finalOf(a), finalOf(b)) || cmp(a.song.id, b.song.id));
  let same = 0;
  for (const e of cands) {
    const file = `${e.song.id}.json`;
    if (e.state === 'gleich') {
      same++;
      picked.add(finalOf(e));
      continue;
    }
    if (e.state === 'aelter') {
      lines.push(`  ! übersprungen    ${file} – im Paket steht eine neuere Fassung von „${cur.paket.get(e.target!)!.title}“`);
      continue;
    }
    if (e.state === 'verdeckt') {
      if (nur) lines.push(`  ! übersprungen    ${file} – ältere lokale Fassung (es gibt eine neuere)`);
      continue;
    }
    const s = paketForm(e.song, cur.ids);
    if (ohne.has(s.id)) continue;
    const v = validateSong(s);
    if (!v.ok) {
      lines.push(`  ! übersprungen    ${file} – ${v.error}`);
      continue;
    }
    const clash = titleOwner(s.title, s.id);
    if (clash) {
      lines.push(`  ! übersprungen    ${file} – den Titel „${s.title}“ hat schon ${clash.id}; in der Werkstatt umbenennen`);
      continue;
    }
    picked.add(s.id);
    const old = next.get(s.id);
    if (old && songKey(old) === songKey(s)) {
      same++;
      continue;
    }
    next.set(s.id, s);
    touched.push(s.title);
    const from = e.song.id !== s.id ? ` – aus ${file}` : '';
    const was = baseById.get(s.id)?.title;
    if (was !== undefined) lines.push(`  ~ ${old ? 'aktualisiert    ' : 'ersetzt Original'} ${info(s)}${from}${old || was === s.title ? '' : ` (statt „${was}“)`}`);
    else lines.push(`  ${old ? '~ aktualisiert    ' : '+ neu            '}${info(s)}${from}`);
  }
  if (same) lines.push(`  = unverändert     ${same} Song${same === 1 ? '' : 's'} (schon im Paket)`);
  if (!nur) {
    for (const s of [...next.values()].sort((a, b) => cmp(a.id, b.id))) {
      if (picked.has(s.id) || entries.some((e) => finalOf(e) === s.id)) continue;
      lines.push(`  · bleibt          „${s.title}“ (${s.id}) – liegt hier nicht in data/music (raus damit: --ohne=${s.id})`);
    }
  }
  for (const f of local.skipped ?? []) if (f.file !== 'assign.json') lines.push(`  ! übersprungen    ${f.file} – ${f.reason}`);
  const songs = [...next.values()].sort((a, b) => cmp(a.id, b.id));

  // ---------------------------------------------------------------- Zuordnung
  const finalIds = new Set([...base.map((s) => s.id), ...next.keys()]);
  const allSongs = new Map([...base.map((s) => [s.id, s] as const), ...[...next].map(([id, s]) => [id, s] as const)]);
  const label = (v: string | undefined) =>
    v === undefined ? '–' : v === 'none' ? 'Stille' : v.startsWith('style:') ? `Stil ${styleName(v.slice(6))}` : `„${allSongs.get(v)?.title ?? cur.song(v)?.title ?? v}“`;
  const aLines: string[] = [];
  let assign: Assignment = { ...current.assign };
  const assignFile = local.skipped?.find((f) => f.file === 'assign.json');
  if (opts.ohneZuordnung) {
    aLines.push('  (--ohne-zuordnung: Zuordnung des Pakets bleibt, wie sie ist)');
  } else if (local.assign === undefined) {
    aLines.push(assignFile ? `  ! assign.json übersprungen – ${assignFile.reason}; Zuordnung des Pakets bleibt` : '  (keine assign.json – Zuordnung des Pakets bleibt, wie sie ist)');
  } else if (!local.assign || typeof local.assign !== 'object' || Array.isArray(local.assign)) {
    aLines.push('  ! assign.json ist kein Objekt – Zuordnung des Pakets bleibt');
  } else {
    const mapped: Assignment = {};
    for (const [k, v] of Object.entries(local.assign as Record<string, unknown>).sort(([a], [b]) => cmp(a, b))) {
      if (!ASSIGN_SCENES.some((s) => s.id === k)) {
        aLines.push(`  ! übersprungen    ${k} – unbekannte Szene`);
        continue;
      }
      if (typeof v !== 'string' || !v) continue;
      if (v === 'none' || v.startsWith('style:')) {
        if (validateAssignment({ [k]: v }, () => false).ok) mapped[k] = v;
        else aLines.push(`  ! übersprungen    ${sceneLabel(k)} – ${v} gibt es nicht`);
        continue;
      }
      const e = byLocal.get(v);
      const id = e ? finalOf(e) : v;
      if (finalIds.has(id)) mapped[k] = id;
      else if (!nur) aLines.push(`  ! bleibt lokal    ${sceneLabel(k)} → ${e ? `„${e.song.title}“` : v} (Song ist nicht im Paket)`);
    }
    if (nur) {
      for (const [k, v] of Object.entries(mapped)) if (picked.has(v)) assign[k] = v;
    } else {
      // Wie jetzt in der Werkstatt (lokal über Paket): Paket-Einträge, die lokal verdeckt sind (durch „standard“ oder eine Kategorie), fallen weg
      assign = flattenAssign(mapped, current.assign);
    }
  }
  for (const [k, v] of Object.entries(assign)) {
    if (v === 'none' || v.startsWith('style:') || finalIds.has(v)) continue;
    delete assign[k];
  }
  const sorted: Assignment = {};
  for (const k of Object.keys(assign).sort(cmp)) sorted[k] = assign[k];
  const check = validateAssignment(sorted, (id) => finalIds.has(id));
  if (!check.ok) errors.push(`Zuordnung: ${check.error}`);
  let assignChanged = false;
  for (const k of [...new Set([...Object.keys(current.assign), ...Object.keys(sorted)])].sort(cmp)) {
    const a = current.assign[k], b = sorted[k];
    if (a === b) continue;
    assignChanged = true;
    if (a === undefined) aLines.push(`  + ${sceneLabel(k)}: ${label(b)}`);
    else if (b === undefined) aLines.push(`  - ${sceneLabel(k)} (war ${label(a)})`);
    else aLines.push(`  ~ ${sceneLabel(k)}: ${label(a)} → ${label(b)}`);
  }
  if (!assignChanged && !opts.ohneZuordnung && local.assign !== undefined) aLines.push(`  = unverändert (${Object.keys(sorted).length} Szene${Object.keys(sorted).length === 1 ? '' : 'n'})`);

  return { songs, assign: sorted, lines: ['Songs:', ...(lines.length ? lines : ['  (keine)']), '', 'Szenen-Zuordnung:', ...aLines], errors, touched, assignChanged };
}

// ------------------------------------------------------------------ Schreiben

/** TS-Stringliteral in einfachen Anführungszeichen */
function q(s: string): string {
  let out = "'";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "'" || ch === '\\') out += `\\${ch}`;
    else if (c < 0x20 || c === 0x2028 || c === 0x2029 || c === 0x7f) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}'`;
}
const key = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : q(k));
const num = (n: number) => String(n);
/** Kommentartext ohne Zeilenumbrüche und Kommentar-Ende */
const plain = (s: string) => [...s].map((ch) => (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x2028 || ch.charCodeAt(0) === 0x2029 ? ' ' : ch)).join('').replace(/\*\//g, '* /');

/** Taktweise Zeilen: Noten bzw. Schläge eines Takts stehen in einer Zeile */
function byBar<T>(items: T[], step: (x: T) => number): T[][] {
  const rows = new Map<number, T[]>();
  for (const x of items) {
    const bar = Math.floor(step(x) / 16);
    rows.set(bar, [...(rows.get(bar) ?? []), x]);
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r);
}

function channel(name: string, c: Song['lead'], pad: string): string[] {
  const head = `${pad}${name}: {`;
  const meta = `${pad}  wave: ${q(c.wave)}, volume: ${num(c.volume)}, env: ${q(c.env)},`;
  if (!c.notes.length) return [head, meta, `${pad}  notes: [],`, `${pad}},`];
  const rows = byBar(c.notes, (n) => n.step).map((r) => `${pad}    ${r.map((n) => `{ step: ${num(n.step)}, midi: ${num(n.midi)}, len: ${num(n.len)} }`).join(', ')},`);
  return [head, meta, `${pad}  notes: [`, ...rows, `${pad}  ],`, `${pad}},`];
}

function hitsLine(name: string, steps: number[], pad: string): string[] {
  const rows = byBar(steps, (x) => x);
  if (rows.length <= 1) return [`${pad}${name}: [${steps.map(num).join(', ')}],`];
  return [`${pad}${name}: [`, ...rows.map((r) => `${pad}  ${r.map(num).join(', ')},`), `${pad}],`];
}

function songLines(s: Song, base: Map<string, Song>): string[] {
  const p = '    ';
  const orig = base.get(s.id);
  const out = [
    `  // ${plain(orig ? `ersetzt das eingebaute Original „${orig.title}“` : `„${s.title}“`)}`,
    '  {',
    `${p}v: 2, id: ${q(s.id)}, title: ${q(s.title)}, author: ${q(s.author)}, style: ${q(s.style)},`,
    `${p}bpm: ${num(s.bpm)}, swing: ${num(s.swing)}, bars: ${num(s.bars)}, stepsPerBar: 16, key: { root: ${num(s.key.root)}, minor: ${s.key.minor} },${typeof s.updated === 'number' ? ` updated: ${num(s.updated)},` : ''}`,
    ...channel('lead', s.lead, p),
    ...channel('bass', s.bass, p),
    ...channel('harmony', s.harmony, p),
    `${p}drums: {`,
    `${p}  volume: ${num(s.drums.volume)},`,
    ...hitsLine('kick', s.drums.kick, `${p}  `),
    ...hitsLine('snare', s.drums.snare, `${p}  `),
    ...hitsLine('hat', s.drums.hat, `${p}  `),
    `${p}},`,
    '  },',
  ];
  return out;
}

/** Inhalt von `shared/musicPaket.ts` – gleiche Eingabe, gleiche Bytes */
export function renderPaket(songs: Song[], assign: Assignment, base: Song[] = BASE_SONGS): string {
  const baseById = new Map(base.map((s) => [s.id, s]));
  const sorted = [...songs].sort((a, b) => cmp(a.id, b.id));
  const keys = Object.keys(assign).sort(cmp);
  return [
    '// erzeugt von npm run musik:paket – nicht von Hand bearbeiten',
    '/**',
    ' * Musik-Paket: eigene Songs und Szenen-Zuordnung aus der Musik-Werkstatt, fest ins Spiel übernommen',
    ' * (`npm run musik:paket` liest `data/music/`). Eingebunden in `musicBuiltin.ts`: Paket-Songs sind eingebaut,',
    ' * ein Song mit der ID eines eingebauten Songs ersetzt dieses Original. `PAKET_ASSIGN` ist die eingebaute',
    ' * Standard-Zuordnung – was lokal in Werkstatt/TV-Menü eingestellt ist, geht vor.',
    ' */',
    "import type { Assignment, Song } from './music';",
    '',
    sorted.length ? 'export const PAKET_SONGS: Song[] = [' : 'export const PAKET_SONGS: Song[] = [];',
    ...(sorted.length ? [...sorted.flatMap((s) => songLines(s, baseById)), '];'] : []),
    '',
    keys.length ? 'export const PAKET_ASSIGN: Assignment = {' : 'export const PAKET_ASSIGN: Assignment = {};',
    ...(keys.length ? [...keys.map((k) => `  ${key(k)}: ${q(assign[k])},`), '};'] : []),
    '',
  ].join('\n');
}
