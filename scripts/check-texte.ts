import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MiniKind } from '../shared/types';
import { MINI_HOWTO, MINI_INFO, ORIENT_TEXT } from '../shared/games';
import { HOWTO_CTRL_COUNT, HOWTO_CTRL_MAX, HOWTO_GOAL_MAX, howToPlan } from '../shared/howto';

/**
 * Text-Diät (Marlon: „Texte liest keiner“): prüft ohne Browser, dass die Texte vor und nach einem Spiel kurz bleiben.
 *
 *   npm run check:texte             → Verstöße mit Spielname; Exit-Code 1 bei FEHLER
 *   npm run check:texte -- --plan   → zusätzlich je Spiel die Handy-Silhouette der Regelkarte (Art + Knöpfe je Zeile)
 *
 * FEHLER (gilt für jeden Eintrag in `MINI_HOWTO`, auch für neue Spiele – Text-Diät 2, Marlon: „kurz und knackig“):
 * - Ziel-Satz höchstens 50 Zeichen, 1–2 Steuer-Zeilen mit höchstens 32 Zeichen, Icon gesetzt
 * - nur echte Eingaben: keine Tipp-/Regel-Zeilen (Art `info`/`tv` auf der Silhouette) und keine „Ohne/Mit Sensor: …“-Zeilen
 *   (das Spiel bietet den Ersatz selbst an); Bewegung/Zielen ausprobieren lassen statt erklären
 * - Ziel-Piktogramme (falls gesetzt) 2–3 Stück
 * - Untertitel (`tagline`, Roulette/Brett) höchstens 30 Zeichen – ein Aufhänger, keine Bedienung
 * - jedes Spiel aus `MINI_INFO` hat einen `MINI_HOWTO`-Eintrag; Haltungs-Banner (`ORIENT_TEXT`) ≤ 32 Zeichen
 * - Im Spiel (Text-Diät Stufe 4): Banner-Unterzeile der TV-Szenen (`showBanner`/`juice.banner`/`flash`) > 40 Zeichen,
 *   Ergebnis-Untertitel (`subtitle` in `server/`) > 64 Zeichen (mehr als anderthalb Zeilen im Ergebnis)
 * HINWEIS (zählt nicht als Fehler – zum Kürzen, wenn man eh dran ist):
 * - Banner: Titel > 18 Zeichen (24er-Schrift, mehr passt nicht ins Bild), Unterzeile > 32 Zeichen
 * - Ergebnis-Untertitel > 42 Zeichen (= zweite Zeile), Ergebnis-Details > 16 Zeichen (die TV-Zeile schneidet ab)
 * - lange feste Texte in TV-Szenen (> 60 Zeichen, meist Erklärsätze – besser Symbol + Pfeil, Sprecher) und am Handy (> 60)
 * FEHLER am Handy (alle Dateien in `client/controller`, Text-Diät 2): Erklär-Floskeln aus `HANDY_BANNED` –
 *   „Schau auf den Fernseher“ (→ 📺/`watchMsg()`), „Warte auf die anderen“ (→ `waitLine()`), „Daumen irgendwo aufsetzen“,
 *   „Niemand darf mitlesen“ (→ `secretCard()`), „halten, schwingen, loslassen“ (→ „✊ HALTEN“)
 * Texte mit `${…}` werden geschätzt: Namen ≈ 8 Zeichen, Zahlen ≈ 2, Bedingungen = die längste Alternative.
 * `-- --alle` zeigt zusätzlich jede gefundene Stelle mit Länge (Bestandsaufnahme). `-- --plan`: „stick+“ = Stick ohne
 * eigene Zeile (`HowTo.stick`).
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = process.argv.includes('--plan');
const ALL = process.argv.includes('--alle');
/** Untertitel = Aufhänger in 2–5 Wörtern (Roulette, Smash-Wahl) */
const TAGLINE_MAX = 30;
const ORIENT_MAX = 32;
/** Banner-Titel in 24er-Pixelschrift: 480 px / 24 = 20 Zeichen, mit Rand ~18 */
const BANNER_MAX = 18;
const BANNER_SUB_HINT = 32;
const BANNER_SUB_MAX = 40;
/** Ergebnis: Untertitel bricht bei ~42 Zeichen um (340 px), das Feld hat Platz für knapp zwei Zeilen */
const SUBTITLE_HINT = 42;
const SUBTITLE_MAX = 64;
/** Ergebnis-Zeile am TV zeigt höchstens 16 Zeichen Details (`ResultsScene.renderList`) */
const DETAIL_MAX = 16;
const SCENE_TEXT_HINT = 60;
/** Handy-Texte: mehr als ~2 Zeilen am Handy liest keiner (Text-Diät 2) */
const HANDY_TEXT_HINT = 60;

let errors = 0;
let hints = 0;
/** Zeichen wie ein Mensch sie zählt (Emoji = 1) */
const len = (s: string) => [...s.replace(/\uFE0F/g, '')].length;
const fail = (what: string, msg: string) => {
  errors++;
  console.log(` FEHLER ${what}: ${msg}`);
};
const hint = (what: string, msg: string) => {
  hints++;
  console.log(` Hinweis ${what}: ${msg}`);
};
const quote = (s: string) => `„${s}“`;

// ------------------------------------------------------------------ Regelkarte (MINI_HOWTO)

const kinds = Object.keys(MINI_INFO) as MiniKind[];
for (const kind of new Set([...kinds, ...(Object.keys(MINI_HOWTO) as MiniKind[])])) {
  const info = MINI_INFO[kind];
  const how = MINI_HOWTO[kind];
  const name = `${kind}${info ? ` (${info.title})` : ''}`;
  if (!info) {
    fail(name, 'MINI_HOWTO-Eintrag ohne Spiel in MINI_INFO');
    continue;
  }
  if (!how) {
    fail(name, 'kein MINI_HOWTO-Eintrag (Regelkarte fehlt)');
    continue;
  }
  if (!how.goal.trim()) fail(name, 'Ziel-Satz fehlt');
  else if (len(how.goal) > HOWTO_GOAL_MAX) fail(name, `Ziel zu lang (${len(how.goal)} > ${HOWTO_GOAL_MAX}): ${quote(how.goal)}`);
  if (!how.controls.length) fail(name, 'keine Steuer-Zeile');
  if (how.controls.length > HOWTO_CTRL_COUNT) fail(name, `${how.controls.length} Steuer-Zeilen (höchstens ${HOWTO_CTRL_COUNT} – Stichpunkte, der Rest wird ausprobiert)`);
  how.controls.forEach((c, i) => {
    if (!c.icon.trim()) fail(name, `Steuer-Zeile ${i + 1} ohne Icon`);
    if (len(c.text) > HOWTO_CTRL_MAX) fail(name, `Steuer-Zeile ${i + 1} zu lang (${len(c.text)} > ${HOWTO_CTRL_MAX}): ${quote(c.text)}`);
    if (/\b(ohne|mit) sensor\b/i.test(c.text)) fail(name, `Steuer-Zeile ${i + 1} ist eine Sensor-Ersatz-Zeile (das Spiel bietet Wischen/Tippen selbst an): ${quote(c.text)}`);
  });
  if (how.picto && (how.picto.length < 2 || how.picto.length > 3)) fail(name, `${how.picto.length} Ziel-Piktogramme (2–3)`);
  const plan = howToPlan(kind);
  plan.steps.forEach((s, i) => {
    if (s.kind === 'info' || s.kind === 'tv') fail(name, `Steuer-Zeile ${i + 1} ist keine Eingabe (Art \`${s.kind}\` – Tipp/Regel-Erinnerung): ${quote(s.text)} – streichen bzw. \`kind\` setzen`);
  });
  if (len(info.tagline) > TAGLINE_MAX) fail(name, `Untertitel zu lang (${len(info.tagline)} > ${TAGLINE_MAX}) – Aufhänger, keine Bedienung: ${quote(info.tagline)}`);
  if (PLAN) {
    const where = plan.device === 'board' ? 'Board' : plan.land ? 'quer' : 'hochkant';
    const steps = plan.steps.map((s) => `${s.kind}${s.keys.length ? `[${s.keys.join(' ')}]` : ''}${s.kind === 'swipe' || s.kind === 'lean' ? `(${s.dir})` : ''}`);
    const stick = plan.stick && plan.stick.step < 0 ? 'stick+ ' : '';
    console.log(`  ${kind.padEnd(11)} ${where.padEnd(9)} ${stick}${steps.join(' · ')}`);
  }
}
for (const [o, t] of Object.entries(ORIENT_TEXT)) if (len(t) > ORIENT_MAX) fail(`Haltung ${o}`, `Banner zu lang (${len(t)} > ${ORIENT_MAX}): ${quote(t)}`);
if (ORIENT_TEXT.any) fail('Haltung any', `„egal“ sagt nichts – leer lassen (wird dann nirgends gezeigt): ${quote(ORIENT_TEXT.any)}`);

// ------------------------------------------------------------------ Im Spiel: Banner, lange Szenen-Texte, Ergebnis (Text-Diät Stufe 4)

/** Ein String-/Template-Literal im Quelltext: Text (Platzhalter = „…“), geschätzte Länge, Ende (Index des schließenden Zeichens) */
interface Lit {
  text: string;
  est: number;
  end: number;
}
interface Expr {
  code: string;
  lits: Lit[];
  /** Index des Zeichens, an dem der Ausdruck endet (Komma, Klammer, Semikolon …) */
  end: number;
}
/** Platzhalter `${…}` ohne Text darin: sieht nach Name aus → 8 Zeichen, sonst Zahl → 2 */
const NAME_RE = /name|names|who|winner|champ|loser|title|label|text/i;
const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

function readLit(src: string, i: number): Lit {
  const q = src[i];
  let j = i + 1;
  let text = '';
  let extra = 0;
  while (j < src.length && src[j] !== q) {
    const c = src[j];
    if (c === '\\') {
      text += src[j + 1] === 'n' ? '\n' : src[j + 1];
      j += 2;
      continue;
    }
    if (q === '`' && c === '$' && src[j + 1] === '{') {
      const e = readExpr(src, j + 2, '}');
      const best = e.lits.length ? Math.max(...e.lits.map((l) => l.est)) : 0;
      extra += NAME_RE.test(e.code) ? Math.max(8, best) : best || 2;
      text += '…';
      j = e.end + 1;
      continue;
    }
    if (q !== '`' && c === '\n') break;
    text += c;
    j++;
  }
  return { text, est: len(text.replace(/[…\n]/g, '')) + extra, end: j };
}

/** Liest einen Ausdruck bis zu einem der Zeichen in `stop` auf oberster Ebene; sammelt die Literale darin */
function readExpr(src: string, i: number, stop: string): Expr {
  const lits: Lit[] = [];
  const stack: string[] = [];
  let j = i;
  for (; j < src.length && j - i < 4000; j++) {
    const c = src[j];
    if (!stack.length && stop.includes(c)) break;
    if (c === '/' && (src[j + 1] === '/' || src[j + 1] === '*')) {
      const e = src[j + 1] === '/' ? src.indexOf('\n', j) : src.indexOf('*/', j) + 1;
      j = e < 1 ? src.length : e;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const l = readLit(src, j);
      lits.push(l);
      j = l.end;
      continue;
    }
    if (OPEN[c]) stack.push(OPEN[c]);
    else if (c === stack[stack.length - 1]) stack.pop();
    else if (')]}'.includes(c)) break;
  }
  return { code: src.slice(i, j), lits, end: j };
}
const longest = (e: Expr) => e.lits.reduce<Lit | null>((a, l) => (!a || l.est > a.est ? l : a), null);
const lineOf = (src: string, i: number) => src.slice(0, i).split('\n').length;
const show = (l: Lit) => quote(l.text.replace(/\n/g, ' ⏎ ').slice(0, 90));
const tsFiles = (dir: string) => fs.readdirSync(path.join(root, dir)).filter((n) => n.endsWith('.ts')).sort();
const read = (dir: string, f: string) => fs.readFileSync(path.join(root, dir, f), 'utf8');
const listed = (what: string, l: Lit) => ALL && console.log(`   · ${what}: ≈${l.est} ${show(l)}`);
const hasWords = (l: Lit) => /[a-zäöü]{2}/i.test(l.text.replace(/…/g, ''));

/** Szenen außerhalb der Minispiele (Brett, Lobby, Ergebnis …): Banner dort nur als Hinweis, keine langen Texte gemeldet */
const NOT_IN_GAME = new Set(['BoardScene', 'LobbyScene', 'ResultsScene', 'IntroScene', 'WarmupScene', 'ReplayScene', 'PickFlashScene']);

// Banner der TV-Szenen: showBanner(Titel, Unterzeile) / juice.banner(…) / this.flash(…) – Unterzeile ≤ 40 (Ziel ≤ 32)
for (const f of tsFiles('client/host')) {
  const src = read('client/host', f);
  const inGame = !NOT_IN_GAME.has(f.replace(/\.ts$/, ''));
  for (const m of src.matchAll(/\b(?:showBanner|juice\.banner|this\.flash)\(/g)) {
    const at = `${f.replace(/\.ts$/, '')}:${lineOf(src, m.index!)}`;
    const a = readExpr(src, m.index! + m[0].length, ',)');
    const title = longest(a);
    if (title) {
      listed(`${at} Banner`, title);
      if (title.est > BANNER_MAX) hint(at, `Banner-Titel lang (≈${title.est} > ${BANNER_MAX}): ${show(title)}`);
    }
    if (src[a.end] !== ',') continue;
    const sub = longest(readExpr(src, a.end + 1, ',)'));
    if (!sub || !hasWords(sub)) continue;
    listed(`${at} Unterzeile`, sub);
    if (sub.est > BANNER_SUB_MAX && inGame) fail(at, `Banner-Unterzeile zu lang (≈${sub.est} > ${BANNER_SUB_MAX}) – kürzen, Symbol/Pfeil im Bild oder say(): ${show(sub)}`);
    else if (sub.est > BANNER_SUB_HINT) hint(at, `Banner-Unterzeile lang (≈${sub.est} > ${BANNER_SUB_HINT}): ${show(sub)}`);
  }
}

// Lange feste Texte in den Spiel-Szenen (Erklärsätze im Bild) – nur Hinweis
for (const f of tsFiles('client/host').filter((n) => /Scenes?\.ts$/.test(n) && !NOT_IN_GAME.has(n.replace(/\.ts$/, '')))) {
  const src = read('client/host', f);
  for (let j = 0; j < src.length; j++) {
    const c = src[j];
    if (c === '/' && (src[j + 1] === '/' || src[j + 1] === '*')) {
      j = src[j + 1] === '/' ? src.indexOf('\n', j) : src.indexOf('*/', j) + 1;
      if (j < 1) break;
      continue;
    }
    if (c !== "'" && c !== '`') continue;
    const l = readLit(src, j);
    const plain = l.text.replace(/…/g, '');
    if (l.est > SCENE_TEXT_HINT && / /.test(plain) && /[a-zäöü]{3}/.test(plain) && !/px|rgba/.test(plain)) {
      hint(`${f.replace(/\.ts$/, '')}:${lineOf(src, j)}`, `langer Text im Spiel (≈${l.est} > ${SCENE_TEXT_HINT}) – Symbol + Pfeil, Sprecher oder Regelkarte?: ${show(l)}`);
    }
    j = l.end;
  }
}

// Handy-Texte (alle Dateien in client/controller, Screens + Rahmen): Erklär-Floskeln = FEHLER, lange Sätze = Hinweis
/** Text-Diät 2: diese Sätze gibt es am Handy nicht mehr – das Ersatzmittel steht dabei */
const HANDY_BANNED: [RegExp, string][] = [
  [/\bschau(?:t)? (?:auf den|zum|aufs?) (?:fernseher|tv)\b/i, '📺 bzw. watchMsg()/overMsg() aus core.ts statt Satz'],
  [/\bwarte(?:n)? auf (?:die )?(?:anderen|andere|alle)\b/i, 'waitLine() aus core.ts („✓ · ⏳ 2“) statt Satz'],
  [/\bdaumen irgendwo\b/i, 'der Stick erklärt sich beim Ausprobieren'],
  [/\b(?:niemand|keiner) darf (?:mit|zu)?(?:lesen|gucken|sehen)\b/i, 'secretCard() (gedrückt halten) statt Warnsatz'],
  [/\bhalten?\b.{0,40}\b(?:schwing|beweg).{0,40}\blo(?:s|ß)lass/i, '„✊ HALTEN“ reicht – Zielen/Schwingen wird ausprobiert'],
];
const handyFiles = [
  ...tsFiles('client/controller').map((f) => ['client/controller', f] as const),
  ...tsFiles('client/controller/screens').map((f) => ['client/controller/screens', f] as const),
];
for (const [dir, f] of handyFiles) {
  const src = read(dir, f);
  const name = `Handy ${dir.endsWith('screens') ? '' : 'controller/'}${f.replace(/\.ts$/, '')}`;
  for (let j = 0; j < src.length; j++) {
    const c = src[j];
    if (c === '/' && (src[j + 1] === '/' || src[j + 1] === '*')) {
      j = src[j + 1] === '/' ? src.indexOf('\n', j) : src.indexOf('*/', j) + 1;
      if (j < 1) break;
      continue;
    }
    if (c === '"') {
      j = readLit(src, j).end;
      continue;
    }
    if (c !== "'" && c !== '`') continue;
    const l = readLit(src, j);
    const plain = l.text.replace(/…/g, '');
    const at = `${name}:${lineOf(src, j)}`;
    // sichtbarer Text: ohne HTML-Tags und CSS-Kommentare
    const seen = plain.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    const banned = HANDY_BANNED.map(([re, fix]) => [seen.match(re), fix] as const).find(([m]) => m);
    if (banned) fail(at, `Erklär-Floskel ${quote(banned[0]![0])} – ${banned[1]}`);
    else if (l.est > HANDY_TEXT_HINT && / /.test(plain) && /[a-zäöü]{3}/.test(plain) && !/[<>]|px|rgba/.test(plain)) {
      hint(at, `langer Hinweis (≈${l.est} > ${HANDY_TEXT_HINT}) – Symbol + Stichwort?: ${show(l)}`);
    }
    j = l.end;
  }
}

// Ergebnis: Untertitel (Ziel eine Zeile ≤ 42, Fehler > 64) und Details (TV schneidet nach 16 Zeichen ab)
for (const f of tsFiles('server')) {
  const src = read('server', f);
  const file = f.replace(/\.ts$/, '');
  const checkSub = (e: Expr, i: number) => {
    const at = `${file}:${lineOf(src, i)}`;
    for (const l of e.lits) {
      if (!hasWords(l)) continue;
      listed(`${at} Untertitel`, l);
      if (l.est > SUBTITLE_MAX) fail(at, `Ergebnis-Untertitel zu lang (≈${l.est} > ${SUBTITLE_MAX}) – Zahl + Symbol statt Satz: ${show(l)}`);
      else if (l.est > SUBTITLE_HINT) hint(at, `Ergebnis-Untertitel zweizeilig (≈${l.est} > ${SUBTITLE_HINT}): ${show(l)}`);
    }
  };
  for (const m of src.matchAll(/\bsubtitle\s*(?::(?!\s*string\b)|=(?![=>]))\s*/g)) checkSub(readExpr(src, m.index! + m[0].length, ',;}'), m.index!);
  // Methoden, die den Untertitel bauen (`private subtitle(…) { … return … }`)
  for (const m of src.matchAll(/\bsubtitle\([^)]*\)[^{;]*\{/g)) {
    const from = m.index! + m[0].length;
    const body = readExpr(src, from, '}');
    for (const r of body.code.matchAll(/\breturn\s+/g)) checkSub(readExpr(src, from + r.index! + r[0].length, ';}'), from + r.index!);
  }
  // Details: `details[id] = …` bzw. die Werte `[id, …]` in `details: Object.fromEntries(…)`
  for (const m of src.matchAll(/\bdetails\s*(\[[^\]\n]*\]\s*=(?!=)|:|=(?![=>]))\s*/g)) {
    const e = readExpr(src, m.index! + m[0].length, ',;}');
    const vals = m[1].startsWith('[') ? [e] : [...e.code.matchAll(/\[\s*[\w$.]+\s*,\s*/g)].map((t) => readExpr(e.code, t.index! + t[0].length, ']'));
    for (const v of vals) {
      const l = longest(v);
      if (!l || !hasWords(l)) continue;
      const at = `${file}:${lineOf(src, m.index!)}`;
      listed(`${at} Detail`, l);
      if (l.est > DETAIL_MAX) hint(at, `Ergebnis-Detail lang (≈${l.est} > ${DETAIL_MAX}, TV schneidet ab): ${show(l)}`);
    }
  }
}

console.log(`\n${Object.keys(MINI_HOWTO).length} Regelkarten geprüft – ${errors ? `${errors} Fehler` : 'keine Fehler'}${hints ? `, ${hints} Hinweise` : ''}`);
process.exit(errors ? 1 : 0);
