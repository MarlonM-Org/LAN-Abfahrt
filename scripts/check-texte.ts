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
 * FEHLER (gilt für jeden Eintrag in `MINI_HOWTO`, auch für neue Spiele):
 * - Ziel-Satz höchstens 70 Zeichen, 1–3 Steuer-Zeilen mit höchstens 32 Zeichen, Icon gesetzt
 * - Ziel-Piktogramme (falls gesetzt) 2–3 Stück
 * - jedes Spiel aus `MINI_INFO` hat einen `MINI_HOWTO`-Eintrag; Haltungs-Banner (`ORIENT_TEXT`) ≤ 32 Zeichen
 * HINWEIS (zählt nicht als Fehler – zum Kürzen, wenn man eh dran ist):
 * - Untertitel (`tagline`, Brett-Karte/Arcade) über 70 Zeichen
 * - Banner der TV-Szenen mit festem Text (`showBanner('…', '…')`): Titel > 24, Unterzeile > 50 Zeichen
 * - feste Ergebnis-Untertitel im Server (`subtitle: '…'`) über 70 Zeichen
 * - Steuer-Zeilen, die auf der Silhouette nichts zeigen (Art `info`), wenn ALLE Zeilen eines Spiels so sind
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = process.argv.includes('--plan');
const TAGLINE_MAX = 70;
const BANNER_MAX = 24;
const BANNER_SUB_MAX = 50;
const SUBTITLE_MAX = 70;
const ORIENT_MAX = 32;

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
  if (how.controls.length > HOWTO_CTRL_COUNT) fail(name, `${how.controls.length} Steuer-Zeilen (höchstens ${HOWTO_CTRL_COUNT} – der Rest wird nie gezeigt)`);
  how.controls.forEach((c, i) => {
    if (!c.icon.trim()) fail(name, `Steuer-Zeile ${i + 1} ohne Icon`);
    if (len(c.text) > HOWTO_CTRL_MAX) fail(name, `Steuer-Zeile ${i + 1} zu lang (${len(c.text)} > ${HOWTO_CTRL_MAX}): ${quote(c.text)}`);
  });
  if (how.picto && (how.picto.length < 2 || how.picto.length > 3)) fail(name, `${how.picto.length} Ziel-Piktogramme (2–3)`);
  const plan = howToPlan(kind);
  if (plan.steps.length && plan.steps.every((s) => s.kind === 'info')) hint(name, 'keine Steuer-Zeile zeigt etwas auf der Handy-Silhouette (alle `info`) – `kind` setzen?');
  if (len(info.tagline) > TAGLINE_MAX) hint(name, `Untertitel lang (${len(info.tagline)} > ${TAGLINE_MAX}): ${quote(info.tagline)}`);
  if (PLAN) {
    const where = plan.device === 'board' ? 'Board' : plan.land ? 'quer' : 'hochkant';
    const steps = plan.steps.map((s) => `${s.kind}${s.keys.length ? `[${s.keys.join(' ')}]` : ''}${s.kind === 'swipe' || s.kind === 'lean' ? `(${s.dir})` : ''}`);
    console.log(`  ${kind.padEnd(11)} ${where.padEnd(9)} ${steps.join(' · ')}`);
  }
}
for (const [o, t] of Object.entries(ORIENT_TEXT)) if (len(t) > ORIENT_MAX) fail(`Haltung ${o}`, `Banner zu lang (${len(t)} > ${ORIENT_MAX}): ${quote(t)}`);

// ------------------------------------------------------------------ Banner der TV-Szenen + Ergebnis-Untertitel (nur feste Texte)

const scan = (dir: string, re: RegExp, each: (file: string, m: RegExpMatchArray) => void) => {
  for (const f of fs.readdirSync(path.join(root, dir)).filter((n) => n.endsWith('.ts')).sort()) {
    const src = fs.readFileSync(path.join(root, dir, f), 'utf8');
    for (const m of src.matchAll(re)) each(f.replace(/\.ts$/, ''), m);
  }
};
scan('client/host', /showBanner\(\s*'([^'\n]*)'\s*,\s*'([^'\n]*)'/g, (file, m) => {
  if (len(m[1]) > BANNER_MAX) hint(file, `Banner-Titel lang (${len(m[1])} > ${BANNER_MAX}): ${quote(m[1])}`);
  if (len(m[2]) > BANNER_SUB_MAX) hint(file, `Banner-Unterzeile lang (${len(m[2])} > ${BANNER_SUB_MAX}): ${quote(m[2])}`);
});
scan('server', /subtitle:\s*'([^'\n]*)'/g, (file, m) => {
  if (len(m[1]) > SUBTITLE_MAX) hint(file, `Ergebnis-Untertitel lang (${len(m[1])} > ${SUBTITLE_MAX}): ${quote(m[1])}`);
});

console.log(`\n${Object.keys(MINI_HOWTO).length} Regelkarten geprüft – ${errors ? `${errors} Fehler` : 'keine Fehler'}${hints ? `, ${hints} Hinweise` : ''}`);
process.exit(errors ? 1 : 0);
