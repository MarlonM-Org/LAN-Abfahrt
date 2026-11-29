/**
 * Kleiner Check ohne Browser für die Inhaltslisten von Pixel-Galerie, Wer war’s?, Wer würde eher …? und
 * Wer ist der Tourist?: Dubletten, Format (wie es die eigenen Fragen der Spieler auch bekommen), Mindestmengen
 * und ein grober Urlaubs-/Strand-Anteil über Stichwörter. Aufruf: `npx tsx scripts/check-listen.ts`
 */
import { DEFAULT_QUESTIONS } from '../shared/games';
import { PIXEL_PROMPTS } from '../shared/pixel';
import { TOUR_LOCATIONS } from '../shared/tourist';
import { WERWARS, WERWARS_QUESTIONS, WERWARS_SAFETY } from '../shared/werwars';

let fails = 0;
function check(ok: boolean, msg: string) {
  if (!ok) {
    fails++;
    console.log(`  ✗ ${msg}`);
  }
}

/** Für den Dubletten-Vergleich: Groß/Klein, Satzzeichen und Leerraum egal */
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();

function noDupes(name: string, list: string[]) {
  const seen = new Map<string, string>();
  for (const t of list) {
    const k = norm(t);
    check(!seen.has(k), `${name}: doppelt „${t}“ (≈ „${seen.get(k)}“)`);
    seen.set(k, t);
  }
}

/** Stichwörter für Urlaub/Reise/Strand – grob, nur als Wächter gegen ein neues Übergewicht */
const URLAUB = /urlaub|strand|pool|meer|sonnenbr|sonnencreme|bikini|badehose|liegestuhl|koffer|palme|möwe|flug|souvenir|ferienhaus|schnorchel|surf|cocktail|sandburg|planschbecken|luftmatratze|schwimm|tauch|einheimisch|auswander|insel|mallorca|sandale|hotel/i;
function share(name: string, list: string[], max: number, re = URLAUB) {
  const hits = list.filter((t) => re.test(t));
  const p = hits.length / list.length;
  console.log(`  ${name}: ${list.length} Einträge, Urlaub/Strand ${hits.length} (${Math.round(p * 100)} %)${hits.length ? ` – ${hits.join(' · ')}` : ''}`);
  check(p <= max, `${name}: Urlaubsanteil ${Math.round(p * 100)} % > ${Math.round(max * 100)} %`);
}

console.log('Pixel-Galerie');
noDupes('Pixel', PIXEL_PROMPTS);
check(PIXEL_PROMPTS.length >= 40, `Pixel: nur ${PIXEL_PROMPTS.length} Themen (vorher 40)`);
for (const t of PIXEL_PROMPTS) {
  check(t.trim() === t && t.length >= 4 && t.length <= 32, `Pixel: Länge/Leerzeichen „${t}“`);
  check(!/[.!?]$/.test(t), `Pixel: Satzzeichen am Ende „${t}“`);
}
share('Pixel', PIXEL_PROMPTS, 0.1);

console.log('Wer war’s?');
noDupes('Wer war’s? Fragen', WERWARS_QUESTIONS);
noDupes('Wer war’s? Zufallsantworten', WERWARS_SAFETY);
check(WERWARS_QUESTIONS.length >= 48, `Wer war’s?: nur ${WERWARS_QUESTIONS.length} Fragen (vorher 48)`);
check(WERWARS_SAFETY.length >= 30, `Wer war’s?: nur ${WERWARS_SAFETY.length} Zufallsantworten (vorher 30)`);
for (const q of WERWARS_QUESTIONS) {
  // wie QuestionStore('werwars'): höchstens 80 Zeichen, kein :/./! am Ende, erster Buchstabe groß
  check(q.length >= 4 && q.length <= 80 && q.trim() === q, `Wer war’s?: Länge „${q}“`);
  check(!/[:.!?]$/.test(q), `Wer war’s?: Satzzeichen am Ende „${q}“`);
  check(q.charAt(0) === q.charAt(0).toUpperCase(), `Wer war’s?: klein geschrieben „${q}“`);
}
for (const a of WERWARS_SAFETY) check(a.length >= 2 && a.length <= WERWARS.MAX_TEXT && a.trim() === a, `Wer war’s?: Zufallsantwort „${a}“`);
share('Wer war’s? Fragen', WERWARS_QUESTIONS, 0.1);
share('Wer war’s? Zufallsantworten', WERWARS_SAFETY, 0.1);

console.log('Wer würde eher …?');
noDupes('Wer würde eher', DEFAULT_QUESTIONS);
check(DEFAULT_QUESTIONS.length >= 20, `Wer würde eher: nur ${DEFAULT_QUESTIONS.length} Fragen (vorher 20)`);
for (const q of DEFAULT_QUESTIONS) {
  // wie QuestionStore('wwe'): „... “ vorne, „?“ hinten
  check(q.startsWith('... ') && q.endsWith('?') && q.length <= 120, `Wer würde eher: Format „${q}“`);
  check(!/^\.\.\. wer würde eher/i.test(q), `Wer würde eher: doppelter Anfang „${q}“`);
}
share('Wer würde eher', DEFAULT_QUESTIONS, 0.1);

console.log('Wer ist der Tourist?');
const names = TOUR_LOCATIONS.map((l) => l.name);
noDupes('Tourist-Orte', names);
check(TOUR_LOCATIONS.length >= 34, `Tourist: nur ${TOUR_LOCATIONS.length} Orte (vorher 34)`);
const sorted = [...names].sort((a, b) => a.localeCompare(b, 'de'));
check(sorted.every((n, i) => n === names[i]), 'Tourist: Orte nicht alphabetisch (Handy-Liste)');
for (const l of TOUR_LOCATIONS) {
  // TV zeigt den Ort groß bis 18 Zeichen
  check(l.name.length >= 3 && l.name.length <= 18, `Tourist: Ortsname „${l.name}“ zu lang für die große TV-Schrift`);
  check(l.roles.length >= 7, `Tourist: „${l.name}“ hat nur ${l.roles.length} Rollen`);
  noDupes(`Tourist-Rollen ${l.name}`, l.roles);
  for (const r of l.roles) check(r.length >= 2 && r.length <= 40 && r.trim() === r, `Tourist: Rolle „${r}“ (${l.name})`);
}
const STRAND = /strand|pool|bade|ballermann|kreuzfahrt|fischmarkt|boot|jacht|fähre|watt|tauch|wasserpark|surf|meer/i;
const REISE = /flughafen|hotel|souvenir|camping|reisebus|ski|hostel|koffer|gipfel|safari|mietwagen/i;
const strand = names.filter((n) => STRAND.test(n));
const reise = names.filter((n) => REISE.test(n));
console.log(`  Tourist: ${names.length} Orte, Strand/Meer ${strand.length} (${Math.round((strand.length / names.length) * 100)} %: ${strand.join(', ')}), sonstige Reise ${reise.length}, Alltag/Freizeit ${names.length - strand.length - reise.length}`);
check(strand.length / names.length <= 0.12, 'Tourist: zu viele Strand-/Meer-Orte');
check((strand.length + reise.length) / names.length <= 0.5, 'Tourist: Reise-Orte in der Mehrheit');

console.log(fails ? `\n${fails} Fehler` : '\nAlles in Ordnung.');
process.exit(fails ? 1 : 0);
