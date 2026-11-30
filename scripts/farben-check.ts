/**
 * Farbsicht-Modus prüfen (`npm run check:farben`): Sind die 12 Spielerfarben und die Teamfarben je Modus
 * für die jeweilige Sehweise klar unterscheidbar – untereinander und gegen typische Hintergründe?
 *
 * Simulation: Machado et al. (2009), Schwere 1,0, im linearen RGB (`shared/farbsicht.ts`, dieselbe Matrix
 * wie der Screenshot-Filter). Abstand: CIEDE2000 (≈ 2 gerade sichtbar, ≥ 10 deutlich, ≥ 20 klar verschieden).
 * Dazu: die 12 Spieler-Symbole müssen auch klein (12 × 12 Pixel) klar verschiedene Umrisse haben.
 */
import { TEAM_INFO } from '../shared/flunky';
import { PLAYER_COLOR_NUMS, playerColor } from '../shared/players';
import { COLOR_MODES, COLOR_MODE_INFO, PLAYER_SYMBOLS, applyColorMode, remapSnapshotColors, SYMBOL_SHAPES, type ColorMode, type Vision, hexToRgb, paletteOf, rgbToLab, simulate, visionDelta } from '../shared/farbsicht';

/** Mindestabstände (CIEDE2000) – Begründung im README, Abschnitt „Farbsicht-Modus“ */
const LIMITS = {
  /** Standardpalette für normale Sicht (war schon vorher so ausgesucht) */
  normal: 20,
  /** Modus-Palette in der Sehweise, für die sie gemacht ist */
  target: 15,
  /** Hoher Kontrast: in jeder Sehweise (normal, Rot-Grün D/P, Blau-Gelb) */
  universal: 13,
  /** Modus-Palette für Mitschauende mit normaler Sicht (der TV-Modus gilt für alle) */
  normalViewers: 14,
  /** Jede Spielerfarbe gegen jeden typischen Hintergrund (Ringe/Schrift haben zusätzlich dunkle Kontur) */
  background: 8,
  /** Team Gelb gegen Team Blau (normal, Rot-Grün, Blau-Gelb) */
  teams: 20,
  /** … und in Graustufen (Helligkeit allein) */
  teamsGray: 10,
  /** Symbole: so viele Pixel (von 144) müssen sich zwischen zwei Umrissen mindestens unterscheiden */
  symbolPixels: 12,
  /** Hoher Kontrast in Graustufen: mindestens so viele Helligkeitsstufen (Abstand ≥ 8 L*) */
  grayBands: 4,
};

/** Typische Hintergründe von TV-Szenen und Handy (client/art/palette.ts, controller/style.css) */
const BACKGROUNDS: [string, string][] = [
  ['Kontur/Holz dunkel', '#2d1b12'],
  ['Tinte', '#3d2414'],
  ['Gras', '#5fa437'],
  ['Sand', '#f1d49a'],
  ['Pergament', '#f7e4b5'],
  ['Wasser', '#4aa2dc'],
  ['Stein', '#a7a39a'],
  ['Holz', '#b8783f'],
  ['Nacht', '#1b2138'],
];

const VISION_NAME: Record<Vision, string> = { normal: 'normal', deutan: 'Deuteranopie', protan: 'Protanopie', tritan: 'Tritanopie', achro: 'Graustufen' };

/** Welche Sehweisen ein Modus abdecken muss, mit Mindestabstand */
function targets(mode: ColorMode): [Vision, number][] {
  if (mode === 'normal') return [['normal', LIMITS.normal]];
  if (mode === 'kontrast') return (['normal', 'deutan', 'protan', 'tritan'] as Vision[]).map((v) => [v, LIMITS.universal]);
  return [
    [mode, LIMITS.target],
    ['normal', LIMITS.normalViewers],
  ];
}

let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.log(`  ✗ ${msg}`);
};
const pass = (msg: string) => console.log(`  ✓ ${msg}`);

function minPair(cols: { hex: string; name: string }[], v: Vision) {
  let min = Infinity;
  let pair = '';
  for (let a = 0; a < cols.length; a++)
    for (let b = a + 1; b < cols.length; b++) {
      const d = visionDelta(cols[a].hex, cols[b].hex, v);
      if (d < min) ((min = d), (pair = `${cols[a].name}/${cols[b].name}`));
    }
  return { min, pair };
}

for (const mode of COLOR_MODES) {
  const pal = paletteOf(mode).map((c) => ({ ...c }));
  console.log(`\n${COLOR_MODE_INFO[mode].label} (${mode}) – ${pal.map((c) => c.name).join(', ')}`);
  if (pal.length !== 12) fail(`Palette hat ${pal.length} statt 12 Farben`);
  if (new Set(pal.map((c) => c.name)).size !== pal.length) fail('Farbnamen doppelt');
  const tgs = targets(mode);
  for (const [v, lim] of tgs) {
    const { min, pair } = minPair(pal, v);
    const msg = `${VISION_NAME[v].padEnd(13)} kleinster Abstand ${min.toFixed(1)} (${pair}) ≥ ${lim}`;
    if (min >= lim) pass(msg);
    else fail(msg);
  }
  // Hintergründe: in jeder Ziel-Sehweise
  let bgMin = Infinity;
  let bgWorst = '';
  for (const [v] of tgs)
    for (const c of pal)
      for (const [bn, bh] of BACKGROUNDS) {
        const d = visionDelta(c.hex, bh, v);
        if (d < bgMin) ((bgMin = d), (bgWorst = `${c.name} auf ${bn}, ${VISION_NAME[v]}`));
      }
  const bgMsg = `gegen Hintergründe mindestens ${bgMin.toFixed(1)} (${bgWorst}) ≥ ${LIMITS.background}`;
  if (mode === 'normal') console.log(`  · ${bgMsg.replace(` ≥ ${LIMITS.background}`, '')} – Standardfarben, nur zur Info`);
  else if (bgMin >= LIMITS.background) pass(bgMsg);
  else fail(bgMsg);
  // Zum Vergleich: wie schlecht wäre die Standardpalette in dieser Sehweise?
  if (mode !== 'normal' && mode !== 'kontrast') {
    const std = minPair(paletteOf('normal').map((c) => ({ ...c })), mode);
    console.log(`  · zum Vergleich Standardfarben in ${VISION_NAME[mode]}: ${std.min.toFixed(1)} (${std.pair})`);
  }
  // Teams: Gelb/Blau bleiben in jedem Modus (Texturen/Trikots hängen daran) – müssen in jeder Sehweise klar verschieden sein
  if (mode === 'normal') {
    const t = { A: TEAM_INFO.A.color, B: TEAM_INFO.B.color };
    for (const v of ['normal', 'deutan', 'protan', 'tritan', 'achro'] as Vision[]) {
      const d = visionDelta(t.A, t.B, v);
      const lim = v === 'achro' ? LIMITS.teamsGray : LIMITS.teams;
      const bgs = BACKGROUNDS.map(([bn, bh]) => [bn, Math.min(visionDelta(t.A, bh, v), visionDelta(t.B, bh, v))] as const).sort((a, b) => a[1] - b[1])[0];
      const msg = `Teams Gelb/Blau ${VISION_NAME[v].padEnd(13)} ${d.toFixed(1)} ≥ ${lim} · knappster Hintergrund ${bgs[0]} ${bgs[1].toFixed(1)} (nur Info – Teams tragen zusätzlich ●/■)`;
      if (d >= lim) pass(msg);
      else fail(msg);
    }
  }
  // Hoher Kontrast in Graustufen: Helligkeitsstufen zählen (Symbole tragen den Rest)
  if (mode === 'kontrast') {
    const ls = pal.map((c) => rgbToLab(simulate(hexToRgb(c.hex), 'achro'))[0]).sort((a, b) => a - b);
    let bands = 1;
    let last = ls[0];
    for (const l of ls) if (l - last >= 8) ((bands += 1), (last = l));
    const msg = `Graustufen: ${bands} Helligkeitsstufen (L* ${ls.map((l) => l.toFixed(0)).join(' ')}) ≥ ${LIMITS.grayBands} – innerhalb einer Stufe unterscheidet das Symbol`;
    if (bands >= LIMITS.grayBands) pass(msg);
    else fail(msg);
  }
}

// ------------------------------------------------------------------ Symbole

console.log('\nSpieler-Symbole (12 × 12 Pixel)');
const R = 12;
function raster(i: number): boolean[] {
  const out: boolean[] = [];
  for (let y = 0; y < R; y++)
    for (let x = 0; x < R; x++) {
      const px = ((x + 0.5) / R) * 2 - 1;
      const py = ((y + 0.5) / R) * 2 - 1;
      // nonzero-Regel über alle Teilpolygone
      let wind = 0;
      for (const poly of SYMBOL_SHAPES[i]) {
        for (let k = 0; k < poly.length; k++) {
          const [x1, y1] = poly[k];
          const [x2, y2] = poly[(k + 1) % poly.length];
          if (y1 <= py) {
            if (y2 > py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) > 0) wind++;
          } else if (y2 <= py && (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1) < 0) wind--;
        }
      }
      out.push(wind !== 0);
    }
  return out;
}
const rasters = PLAYER_SYMBOLS.map((_, i) => raster(i));
if (PLAYER_SYMBOLS.length !== 12 || SYMBOL_SHAPES.length !== 12) fail(`${PLAYER_SYMBOLS.length} Symbole / ${SYMBOL_SHAPES.length} Umrisse statt 12`);
let symMin = Infinity;
let symPair = '';
for (let a = 0; a < rasters.length; a++) {
  const filled = rasters[a].filter(Boolean).length;
  if (filled < 20) fail(`${PLAYER_SYMBOLS[a].name}: nur ${filled} Pixel gefüllt – zu dünn`);
  for (let b = a + 1; b < rasters.length; b++) {
    const diff = rasters[a].reduce((n, v, k) => n + (v !== rasters[b][k] ? 1 : 0), 0);
    if (diff < symMin) ((symMin = diff), (symPair = `${PLAYER_SYMBOLS[a].name}/${PLAYER_SYMBOLS[b].name}`));
  }
}
const symMsg = `ähnlichstes Paar ${symPair}: ${symMin} Pixel verschieden ≥ ${LIMITS.symbolPixels}`;
if (symMin >= LIMITS.symbolPixels) pass(symMsg);
else fail(symMsg);
if (process.argv.includes('--zeigen')) {
  for (let a = 0; a < rasters.length; a++) {
    console.log(`  ${PLAYER_SYMBOLS[a].char} ${PLAYER_SYMBOLS[a].name}`);
    for (let y = 0; y < R; y++) console.log(`    ${rasters[a].slice(y * R, y * R + R).map((v) => (v ? '█' : '·')).join('')}`);
  }
}

// ------------------------------------------------------------------ Umrechnung in der Anzeige

console.log('\nAnzeige-Umrechnung (applyColorMode / remapSnapshotColors)');
{
  const kept = playerColor(4);
  const std = paletteOf('normal');
  let ok = true;
  for (const mode of COLOR_MODES) {
    applyColorMode(mode);
    const pal = paletteOf(mode);
    if (playerColor(4) !== kept || playerColor(4).hex !== pal[4].hex) ok = false;
    if (PLAYER_COLOR_NUMS[7] !== parseInt(pal[7].hex.slice(1), 16)) ok = false;
    // Snapshot mit Standardfarben (wie Golf/Boule): Spielerfarben werden umgerechnet, andere Zahlen bleiben
    const snap = { kind: 'golf', state: { colors: { a: parseInt(std[2].hex.slice(1), 16) }, sides: [{ color: parseInt(std[9].hex.slice(1), 16) }, { color: 0x123456 }] } };
    remapSnapshotColors(snap);
    const st = snap.state;
    if (st.colors.a !== parseInt(pal[2].hex.slice(1), 16) || st.sides[0].color !== parseInt(pal[9].hex.slice(1), 16) || st.sides[1].color !== 0x123456) ok = false;
    if ((TEAM_INFO.B.dot === '🟦') !== (mode !== 'normal')) ok = false;
  }
  applyColorMode('normal');
  if (playerColor(0).hex !== std[0].hex || TEAM_INFO.A.color !== '#f4c542') ok = false;
  if (ok) pass('Spielerfarben, Zahlen-Liste, Snapshot-Farben und Team-Zeichen folgen dem Modus; zurück auf Normal = Standard');
  else fail('Umrechnung in der Anzeige stimmt nicht');
}

console.log(failures ? `\n${failures} Prüfung(en) fehlgeschlagen.` : '\nAlle Farbsicht-Prüfungen bestanden.');
process.exit(failures ? 1 : 0);
