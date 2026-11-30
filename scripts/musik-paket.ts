/**
 * Eigene Musik ins Spiel übernehmen: liest `data/music/` (Songs aus der Musik-Werkstatt + `assign.json`) und
 * schreibt `shared/musicPaket.ts` – danach mit Git committen und pushen. Regeln in `musicPaketBau.ts`.
 *
 * Aufruf: `npm run musik:paket` · Optionen (nach `--`): `--nur=<id,id>`, `--ohne=<id,id>`, `--ohne-zuordnung`,
 * `--trocken`, `--ordner=<pfad>` (sonst `MUSIC_DIR` bzw. `data/music`), `--ziel=<datei>`, `--hilfe`
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Assignment, Song } from '../shared/music';
import { musicDir, readMusicDir } from '../server/music';
import { planPaket, renderPaket } from './musicPaketBau';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ZIEL = path.join(root, 'shared', 'musicPaket.ts');

const HILFE = `Eigene Musik aus der Musik-Werkstatt ins Spiel übernehmen (shared/musicPaket.ts).

  npm run musik:paket                      alle eigenen Songs + Szenen-Zuordnung übernehmen
  npm run musik:paket -- --trocken         nur anzeigen, was passieren würde
  npm run musik:paket -- --nur=a,b         nur diese Songs (ID wie in data/music) dazunehmen/aktualisieren
  npm run musik:paket -- --ohne=a,b        diese Songs aus dem Paket nehmen (ersetzte Originale kommen zurück)
  npm run musik:paket -- --ohne-zuordnung  Szenen-Zuordnung des Pakets nicht ändern
  --ordner=<pfad>   Songs von woanders lesen (sonst MUSIC_DIR bzw. data/music)
  --ziel=<datei>    in eine andere Datei schreiben (Tests)

Deine Dateien in data/music bleiben, wie sie sind. Danach: git add shared/musicPaket.ts, git commit, git push.`;

// Optionen: nach `--` als Argumente; ohne `--` (z. B. in PowerShell, die `--` gern verschluckt) setzt npm sie als npm_config_*
const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const a = args.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (a) return a.includes('=') ? a.slice(a.indexOf('=') + 1) : 'true';
  const env = process.env[`npm_config_${name.replace(/-/g, '_')}`];
  return env === undefined || env === '' ? undefined : env;
};
const list = (v: string | undefined) => (v && v !== 'true' ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
const flag = (name: string) => {
  const v = opt(name);
  return v !== undefined && v !== 'false';
};

const KNOWN = ['nur', 'ohne', 'ohne-zuordnung', 'trocken', 'ordner', 'ziel', 'hilfe', 'help'];
const unknown = args.filter((a) => a !== '-h' && !KNOWN.some((k) => a === `--${k}` || a.startsWith(`--${k}=`)));
if (flag('hilfe') || flag('help') || args.includes('-h')) {
  console.log(HILFE);
  process.exit(0);
}
if (unknown.length) {
  console.error(`Unbekannte Option: ${unknown.join(' ')}\n\n${HILFE}`);
  process.exit(1);
}
for (const name of ['nur', 'ohne']) {
  if (opt(name) !== undefined && !list(opt(name))?.length) {
    console.error(`--${name} braucht Song-IDs, z. B. --${name}=mein-song`);
    process.exit(1);
  }
}

const ordner = opt('ordner') && opt('ordner') !== 'true' ? path.resolve(opt('ordner')!) : musicDir();
const ziel = opt('ziel') && opt('ziel') !== 'true' ? path.resolve(opt('ziel')!) : DEFAULT_ZIEL;
const trocken = flag('trocken');
const show = (p: string) => {
  const rel = path.relative(process.cwd(), p);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : p;
};

// Aktuelles Paket (die Zieldatei selbst – fehlt sie, ist es leer)
let current: { songs: Song[]; assign: Assignment } = { songs: [], assign: {} };
let before = '';
if (fs.existsSync(ziel)) {
  before = fs.readFileSync(ziel, 'utf8').replace(/\r\n/g, '\n');
  const mod = (await import(pathToFileURL(ziel).href)) as { PAKET_SONGS?: Song[]; PAKET_ASSIGN?: Assignment };
  current = { songs: mod.PAKET_SONGS ?? [], assign: mod.PAKET_ASSIGN ?? {} };
}

const local = readMusicDir(ordner);
console.log(`Musik-Paket: ${show(ordner)} → ${show(ziel)}${trocken ? '  (Probelauf, schreibt nichts)' : ''}\n`);
if (!fs.existsSync(ordner)) console.log(`  (den Ordner ${show(ordner)} gibt es nicht – noch keine eigenen Songs gespeichert?)\n`);
const plan = planPaket(local, current, { nur: list(opt('nur')), ohne: list(opt('ohne')), ohneZuordnung: flag('ohne-zuordnung') });
console.log(plan.lines.join('\n'));
if (plan.errors.length) {
  console.error(`\nFehler – nichts geschrieben:\n${plan.errors.map((e) => `  ${e}`).join('\n')}`);
  process.exit(1);
}

const text = renderPaket(plan.songs, plan.assign);
const summary = `${plan.songs.length} Song${plan.songs.length === 1 ? '' : 's'}, ${Object.keys(plan.assign).length} Zuordnung${Object.keys(plan.assign).length === 1 ? '' : 'en'}`;
if (text === before) {
  console.log(`\nNichts zu tun – ${show(ziel)} ist schon aktuell (${summary}).`);
  process.exit(0);
}
if (trocken) {
  console.log(`\nProbelauf: ${show(ziel)} würde sich ändern (danach ${summary}). Ohne --trocken wird geschrieben.`);
  process.exit(0);
}
fs.mkdirSync(path.dirname(ziel), { recursive: true });
fs.writeFileSync(ziel, text);

const titles = plan.touched.map((t) => t.replace(/"/g, "'"));
const msg = titles.length
  ? `Musik: ${titles.slice(0, 3).join(', ')}${titles.length > 3 ? ` und ${titles.length - 3} weitere` : ''}`
  : plan.assignChanged ? 'Musik: Szenen-Zuordnung' : 'Musik-Paket aktualisiert';
const file = ziel === DEFAULT_ZIEL ? 'shared/musicPaket.ts' : show(ziel);
console.log(`
Geschrieben: ${show(ziel)} (${summary})

Nächste Schritte:
  1. Anhören: Läuft „npm run dev“, startet der Server von selbst neu – Werkstatt und TV neu laden.
     Die Songs stehen jetzt als „aus dem Paket“ in der Werkstatt, deine Dateien in data/music bleiben liegen.
  2. Prüfen:  npm run test:music
  3. git add ${file}
  4. git commit -m "${msg}"
  5. git push`);
