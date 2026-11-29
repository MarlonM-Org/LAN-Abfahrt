import { QUIP_PROMPTS, QUIP_SAFETY, SPRUECHE } from '../shared/sprueche';
import { POST, POST_PROMPTS } from '../shared/stillepost';

/**
 * Check ohne Browser für die Inhaltslisten von Sprüche-Duell und Stille Post: `npx tsx scripts/test-sprueche-post.ts`
 * Format (genau eine Lücke ___, Längen fürs TV, keine Satzzeichen am Ende der Startsätze), Dubletten und
 * Beinahe-Dubletten (gleiche Inhaltswörter) sowie der Urlaubs-Anteil (Marlon: weg vom Strand-Thema, höchstens ~10 %).
 */
let fails = 0;
const ok = (name: string, cond: boolean, info = '') => {
  if (!cond) fails++;
  console.log(`${cond ? '  ok ' : ' FEHLER'} ${name}${cond || !info ? '' : ` – ${info}`}`);
};

const STOP = new Set(
  'der die das den dem des ein eine einen einem einer eines im in am an auf aus bei mit nach von vom zu zum zur und oder fürs für was wie wer wo so man ich mein meine meinem meiner meines mir mich nie nicht wirklich ganz sehr noch beim dass es er sie ist sind war wird würde hat kann sollte will alle als erstes'.split(' '),
);
/** Inhaltswörter (klein, ohne Umlaute/Satzzeichen, grob ohne Endungen) */
const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/_+/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 5 ? w.replace(/(en|er|es|e|s|n)$/, '') : w));
const jaccard = (a: string[], b: string[]) => {
  const A = new Set(a);
  const B = new Set(b);
  const both = [...A].filter((w) => B.has(w)).length;
  return both / (A.size + B.size - both || 1);
};

/** Urlaub/Strand/Pool/Reise – grob über Stichwörter */
const URLAUB =
  /urlaub|strand|\bpool|ferien|hotel|\bflug|flughafen|pilot|\bKoffer|malle|mallorca|sangria|cocktailbar|animat|sonnen(brand|creme|schirm|hut|liege)|bade(hose|latschen|meister|gäste)|liegestuhl|kreuzfahrt|airline|\bzoll\b|souvenir|tourist|reise|\bcamp|zelt\b|wohnmobil|\bmeer\b|\bwellen?\b|\bsand(burg)?\b|möwe|bikini|luftmatratze|schwimmring|sprungbrett|zehnmeterbrett|\bdreier\b|whirlpool|wasserpark|jetski|surf|limbo|duty-free|sicherheitskontrolle|handgepäck|minibar|rezeption|hostel|postkarte|kokos|palme|landung|abflug|all-inclusive|buffet|schnorch|ballermann|pauschalreise/i;
const MAX_URLAUB = 0.12;

function checkList(name: string, list: string[], opts: { min: number; maxLen: number; check: (s: string) => string | null; near: number }) {
  console.log(`\n${name}: ${list.length} Einträge`);
  ok(`Mindestens ${opts.min} Einträge`, list.length >= opts.min, `${list.length}`);
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const s of list) {
    const bad = (why: string) => problems.push(`„${s}“: ${why}`);
    if (s !== s.trim() || /\s{2}/.test(s)) bad('Leerzeichen am Rand oder doppelt');
    if (!/^[A-ZÄÖÜ0-9„]/.test(s)) bad('beginnt nicht groß');
    if (s.length > opts.maxLen) bad(`zu lang (${s.length} > ${opts.maxLen})`);
    const why = opts.check(s);
    if (why) bad(why);
    const key = tokens(s).join(' ');
    if (seen.has(key)) bad(`doppelt (wie „${seen.get(key)}“)`);
    seen.set(key, s);
  }
  ok('Format sauber, keine Dubletten', !problems.length, `\n    ${problems.join('\n    ')}`);

  const near: string[] = [];
  const toks = list.map(tokens);
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const sim = jaccard(toks[i], toks[j]);
      if (sim >= opts.near) near.push(`${sim.toFixed(2)}  „${list[i]}“ ~ „${list[j]}“`);
    }
  ok(`Keine Beinahe-Dubletten (Ähnlichkeit ≥ ${opts.near})`, !near.length, `\n    ${near.join('\n    ')}`);

  const urlaub = list.filter((s) => URLAUB.test(s));
  const share = urlaub.length / list.length;
  console.log(`  Urlaub/Strand/Reise: ${urlaub.length} von ${list.length} (${Math.round(share * 100)} %)`);
  for (const s of urlaub) console.log(`     · ${s}`);
  ok(`Urlaubs-Anteil höchstens ${Math.round(MAX_URLAUB * 100)} %`, share <= MAX_URLAUB, `${Math.round(share * 100)} %`);
}

// Die zwei Kater-Fragen sind absichtlich ein Paar (beste/schlechteste) – Ähnlichkeit 0,6
checkList('Sprüche-Duell – Fragen', QUIP_PROMPTS, {
  min: 131,
  maxLen: 64,
  near: 0.65,
  check: (s) => {
    if ((s.match(/_{3}/g) ?? []).length !== 1 || /_{4,}/.test(s)) return 'braucht genau eine Lücke ___';
    if (!/___“?$/.test(s)) return 'Lücke gehört ans Ende (ggf. vor „)';
    return null;
  },
});

checkList('Sprüche-Duell – Sicherheits-Sprüche', QUIP_SAFETY, {
  min: 34,
  maxLen: Math.min(40, SPRUECHE.MAX_TEXT),
  near: 0.65,
  check: (s) => (/_/.test(s) ? 'keine Lücke in Antworten' : /[.!?,;:]$/.test(s) ? 'ohne Satzzeichen am Ende' : null),
});

checkList('Stille Post – Startsätze', POST_PROMPTS, {
  min: 86,
  maxLen: Math.min(46, POST.MAX_TEXT),
  near: 0.6,
  check: (s) => (/_/.test(s) ? 'keine Lücke in Startsätzen' : /[.!?,;:]$/.test(s) ? 'ohne Satzzeichen am Ende' : null),
});

// Startsätze und Sprüche-Fragen sollen sich nicht überschneiden
{
  const post = new Set(POST_PROMPTS.map((s) => tokens(s).join(' ')));
  ok('Sprüche-Fragen und Startsätze getrennt', !QUIP_PROMPTS.some((s) => post.has(tokens(s).join(' '))));
}

console.log(fails ? `\n${fails} FEHLER` : '\nAlles grün');
process.exit(fails ? 1 : 0);
