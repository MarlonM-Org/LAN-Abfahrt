import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import {
  AV_H, AV_SHEET_ROWS, AV_W, BEARDS, EYEWEAR, HAIRS, HAIR_STYLES, HATS, JEWELS, LOOK_EXTRAS, MARKS, OUTFITS, SHIRTS, SKINS,
  ACCESSORIES, type AvatarPose, accessoryIndex, avatarGrid, lookKey, randomLook, sanitizeLook, withAccessory,
} from '../shared/avatar';
import type { GameMeta, Look } from '../shared/types';

/**
 * Tests ohne Browser für die Figur und ihre Accessoires (`shared/avatar.ts`): `npm run test:avatar`
 * Alte Looks ohne Accessoire-Felder bleiben gültig und pixelgleich (Hash über alle bisherigen Kombinationen bzw. alle
 * Frisuren × Bärte × Farben in jeder Pose, Referenz aus dem Code vor den Accessoires); jede Option jedes Feldes ändert das
 * Bild sichtbar (vorn in jeder Pose, hinten wo sichtbar), nichts ragt aus dem 16 × 27-Raster bzw. wird im Standbild
 * abgeschnitten; `lookKey` eindeutig; `sanitizeLook` mit Unsinn; `randomLook` maßvoll; Texturschlüssel nur über `lookKey`;
 * im echten Raum über Socket.IO: Accessoires kommen an, Unsinn wird umgebrochen, alte Handys ohne Felder bekommen 0.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Grid = (string | null)[][];
const str = (g: Grid) => g.map((row) => row.map((c) => c ?? '.').join(',')).join('|');
const OUTLINE = '#2d1b12';
const diff = (a: Grid, b: Grid) => {
  let n = 0;
  for (let y = 0; y < AV_H; y++) for (let x = 0; x < AV_W; x++) if (a[y][x] !== b[y][x]) n++;
  return n;
};

const POSES: AvatarPose[] = AV_SHEET_ROWS.flatMap((r) => r.poses);
const ALL_POSES: AvatarPose[] = [...POSES, ...POSES.map((p) => ({ ...p, view: 'back' as const }))];
/** Grundfiguren: jede Frisur, alle Bärte, helle und dunkle Haut, jede Shirt-Farbe einmal */
const BASES: Look[] = HAIR_STYLES.flatMap((_, hairStyle) => [
  { skin: hairStyle % SKINS.length, hair: hairStyle, hairStyle, shirt: hairStyle, beard: hairStyle % BEARDS.length },
  { skin: (hairStyle + 3) % SKINS.length, hair: (hairStyle + 5) % HAIRS.length, hairStyle, shirt: (hairStyle + 2) % SHIRTS.length, beard: (hairStyle + 2) % BEARDS.length },
]);

// ---------------------------------------------------------------- Alte Looks: gültig und pixelgleich
{
  // Referenz: erzeugt mit dem Code vor den Accessoires (gleicher Algorithmus wie unten)
  const REF: Record<string, string> = {
    all: '63d751a29fc8cfab76f9',
    '{}': '3a2d11066f5071a047b5',
    '{"face":"blink"}': '4bbaf00c868b9da7542d',
    '{"legs":"liftL","arms":"swingR"}': 'dda6631e9edb311bb950',
    '{"dy":1}': '9fa4af74030a5be4372e',
    '{"legs":"liftR","arms":"swingL"}': 'f719acc83aeb9d8fa38a',
    '{"legs":"tuck","arms":"out","dy":-1}': 'ef237c0fef1f00d9b957',
    '{"arms":"out","face":"hit"}': 'f45c393e538084f84900',
    '{"arms":"up","face":"happy"}': '51194c9f3ff6acd3702a',
    '{"arms":"up","face":"happy","dy":-1,"legs":"tuck"}': '6f36acbcf7af58c6c2a6',
    '{"view":"back"}': 'fa96665f4048e2becbcd',
    '{"face":"blink","view":"back"}': '320c6ce1580f8d35655e',
    '{"legs":"liftL","arms":"swingR","view":"back"}': 'a354c8e1056a1bddd95a',
    '{"dy":1,"view":"back"}': '2ffe9874f4234c62b188',
    '{"legs":"liftR","arms":"swingL","view":"back"}': '2cb018f2537845c7d59b',
    '{"legs":"tuck","arms":"out","dy":-1,"view":"back"}': 'fdf8a4b0e0000f78c9a0',
    '{"arms":"out","face":"hit","view":"back"}': '17edb6e9bb0a8145c57b',
    '{"arms":"up","face":"happy","view":"back"}': '20f135a1d2ad3b9e230d',
    '{"arms":"up","face":"happy","dy":-1,"legs":"tuck","view":"back"}': '288fe2d6d4b3c495fdd3',
  };
  const hashes = (withZeros: boolean) => {
    const z = withZeros ? { hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 } : {};
    const out: Record<string, string> = {};
    const h1 = createHash('sha256');
    for (let st = 0; st < HAIR_STYLES.length; st++)
      for (let sk = 0; sk < SKINS.length; sk++)
        for (let hc = 0; hc < HAIRS.length; hc++)
          for (let sh = 0; sh < SHIRTS.length; sh++)
            for (let b = 0; b < BEARDS.length; b++) h1.update(str(avatarGrid({ skin: sk, hair: hc, hairStyle: st, shirt: sh, beard: b, ...z })) + '\n');
    out.all = h1.digest('hex').slice(0, 20);
    for (const pose of ALL_POSES) {
      const h = createHash('sha256');
      for (let st = 0; st < HAIR_STYLES.length; st++)
        for (let b = 0; b < BEARDS.length; b++)
          for (let i = 0; i < 10; i++)
            h.update(str(avatarGrid({ skin: i % SKINS.length, hair: i % HAIRS.length, hairStyle: st, shirt: (i * 3 + 1) % SHIRTS.length, beard: b, ...z }, pose)) + '\n');
      out[JSON.stringify(pose)] = h.digest('hex').slice(0, 20);
    }
    return out;
  };
  const old = hashes(false);
  const bad = Object.keys(REF).filter((k) => old[k] !== REF[k]);
  eq(`Alte Looks ohne Accessoire-Felder: pixelgleich (Standbild alle ${HAIR_STYLES.length * SKINS.length * HAIRS.length * SHIRTS.length * BEARDS.length} Kombinationen, ${ALL_POSES.length} Posen)`, bad, []);
  eq('Accessoire-Felder = 0: dasselbe Bild wie ohne Felder', hashes(true), old);
  const legacy = { skin: 2, hair: 1, hairStyle: 3, shirt: 4, beard: 0 } as Look;
  eq('Alter Look → sanitizeLook ergänzt die neuen Felder mit 0', sanitizeLook(legacy), { ...legacy, hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 });
  eq('Alter Look behält seinen Texturschlüssel', lookKey(legacy), '2_1_3_4_0');
  eq('Alter Look ohne Bart-Feld (ganz alte Profile)', sanitizeLook({ skin: 1, hair: 2, hairStyle: 3, shirt: 4 }), { skin: 1, hair: 2, hairStyle: 3, shirt: 4, beard: 0, hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 });
}

// ---------------------------------------------------------------- Listen
{
  eq('Listen: Kopf 10, Augen 6, Gesicht 8, Schmuck 8, Outfit 9', [HATS.length, EYEWEAR.length, MARKS.length, JEWELS.length, OUTFITS.length], [10, 6, 8, 8, 9]);
  eq('LOOK_EXTRAS in Editor-Reihenfolge', LOOK_EXTRAS.map((f) => f.key), ['hat', 'eyes', 'mark', 'jewel', 'outfit']);
  const names = LOOK_EXTRAS.flatMap((f) => f.names);
  eq('Keine doppelten Namen', names.length, new Set(names).size);
  eq('Namen passen in die Editor-Zeile (≤ 14 Zeichen)', names.filter((n) => n.length > 14), []);
  eq('Option 0 heißt „nichts“ bzw. T-Shirt', LOOK_EXTRAS.map((f) => f.names[0]), ['Kein Hut', 'Keine', 'Nichts', 'Kein Schmuck', 'T-Shirt']);
}

// ---------------------------------------------------------------- Eine Auswahl „Accessoire“ (wie Haut oder Bart)
{
  eq('ACCESSORIES: „Keins“ + alle Accessoires aus allen Feldern (36)', [ACCESSORIES.length, ACCESSORIES[0].name, ACCESSORIES[0].key], [1 + 9 + 5 + 7 + 7 + 8, 'Keins', null]);
  eq('ACCESSORIES: Namen eindeutig und kurz (≤ 14)', [new Set(ACCESSORIES.map((a) => a.name)).size, ACCESSORIES.filter((a) => a.name.length > 14).map((a) => a.name)], [ACCESSORIES.length, []]);
  eq('ACCESSORIES: Monokel, Zylinder, Nasenring, Ohrstecker/Kreolen, Tribal-Tattoo, Sommerkleid dabei', ['Monokel', 'Zylinder', 'Nasenring', 'Ohrstecker', 'Kreolen', 'Tribal-Tattoo', 'Sommerkleid'].every((n) => ACCESSORIES.some((a) => a.name === n)), true);
  const round = ACCESSORIES.map((_, i) => accessoryIndex(withAccessory(BASES[0], i)));
  eq('withAccessory → accessoryIndex: jede Auswahl kommt zurück', round, ACCESSORIES.map((_, i) => i));
  const extras = (l: Look) => LOOK_EXTRAS.filter((f) => (l[f.key] ?? 0) !== 0).length;
  eq('withAccessory: immer höchstens ein Feld gesetzt', ACCESSORIES.every((_, i) => extras(withAccessory({ ...BASES[0], hat: 3, eyes: 2, outfit: 4 }, i)) === (i ? 1 : 0)), true);
  eq('withAccessory lässt Haut/Haare/Frisur/Shirt/Bart in Ruhe', withAccessory(BASES[2], 5), { ...BASES[2], ...withAccessory(BASES[2], 5) });
  const multi = sanitizeLook({ ...BASES[0], hat: 1, eyes: 1, jewel: 2, outfit: 1 });
  eq('sanitizeLook: mehrere Accessoires → nur das erste der Liste bleibt (hier Zylinder)', [multi.hat, multi.eyes, multi.jewel, multi.outfit, ACCESSORIES[accessoryIndex(multi)].name], [1, 0, 0, 0, 'Zylinder']);
  eq('sanitizeLook: nur Outfit → bleibt', sanitizeLook({ ...BASES[0], outfit: 1 }).outfit, 1);
  eq('Figur ohne Accessoire → Auswahl „Keins“', accessoryIndex(BASES[1]), 0);
}

// ---------------------------------------------------------------- Jede Option ändert das Bild sichtbar
{
  /** Von hinten sichtbar: alle Hüte, Ohrschmuck + Schal, alle Outfits – Augen und Gesicht nicht */
  const backVisible = (key: string, i: number) => key === 'hat' || key === 'outfit' || (key === 'jewel' && (i === 1 || i === 2 || i === 7));
  for (const f of LOOK_EXTRAS) {
    const weak: string[] = [];
    const leaks: string[] = [];
    for (let i = 1; i < f.names.length; i++) {
      for (const base of BASES) {
        for (const pose of ALL_POSES) {
          const n = diff(avatarGrid({ ...base, [f.key]: i }, pose), avatarGrid(base, pose));
          const back = pose.view === 'back';
          if (back && !backVisible(f.key, i)) {
            if (n) leaks.push(`${f.names[i]} hinten`);
          } else if (n < 2) weak.push(`${f.names[i]} ${JSON.stringify(pose)} Frisur ${HAIR_STYLES[base.hairStyle]}: ${n}`);
        }
      }
    }
    eq(`${f.label}: jede Option ändert das Bild (≥ 2 Pixel) in jeder Pose und Frisur`, [...new Set(weak)].slice(0, 6), []);
    eq(`${f.label}: von hinten nur, was hinten sichtbar ist`, [...new Set(leaks)], []);
  }
  // Standbild: jede Option deutlich (Ohrstecker sind klein – alles andere ≥ 4 Pixel)
  const small: string[] = [];
  for (const f of LOOK_EXTRAS)
    for (let i = 1; i < f.names.length; i++) {
      const min = Math.min(...BASES.map((b) => diff(avatarGrid({ ...b, [f.key]: i }), avatarGrid(b))));
      if (min < (f.key === 'jewel' && i === 1 ? 2 : 4)) small.push(`${f.names[i]}: ${min}`);
    }
  eq('Standbild: jede Option deutlich sichtbar', small, []);
  // Verschiedene Optionen eines Feldes sehen verschieden aus
  const same: string[] = [];
  for (const f of LOOK_EXTRAS)
    for (const b of BASES.slice(0, 4)) {
      const seen = new Map<string, number>();
      for (let i = 0; i < f.names.length; i++) {
        const s = str(avatarGrid({ ...b, [f.key]: i }));
        if (seen.has(s)) same.push(`${f.names[seen.get(s)!]} = ${f.names[i]}`);
        seen.set(s, i);
      }
    }
  eq('Optionen eines Feldes unterscheiden sich', same, []);
  // Brille sitzt auch beim Blinzeln/Treffer: Augen-Accessoire zeichnet über den Gesichtsausdruck
  const g = avatarGrid({ ...BASES[0], eyes: 3 }, { face: 'blink' });
  eq('Sonnenbrille beim Blinzeln: Gläser bleiben', [g[3 + 8][5], g[3 + 7][10]].every((c) => c !== null && c !== '#f9d8bd'), true);
  // Hüte, die den Oberkopf bedecken: Cap/Stacheln/Dutt verschwinden darunter (Kopfhörer lassen die Cap)
  const capHat = avatarGrid({ ...BASES[0], hairStyle: 3, hat: 1 });
  const shortHat = avatarGrid({ ...BASES[0], hairStyle: 0, hat: 1 });
  eq('Cap + Zylinder = Kurzhaar + Zylinder (kein Schirm unter der Krempe)', str(capHat), str(shortHat));
  eq('Dutt + Strickmütze = Kurzhaar + Strickmütze', str(avatarGrid({ ...BASES[0], hairStyle: 4, hat: 4 })), str(avatarGrid({ ...BASES[0], hairStyle: 0, hat: 4 })));
  eq('Cap + Kopfhörer: Cap bleibt', str(avatarGrid({ ...BASES[0], hairStyle: 3, hat: 9 })) !== str(avatarGrid({ ...BASES[0], hairStyle: 0, hat: 9 })), true);
}

// ---------------------------------------------------------------- Raster: nichts ragt heraus, Standbild nicht abgeschnitten
{
  const problems: string[] = [];
  const check = (look: Look, pose: AvatarPose, label: string) => {
    const g = avatarGrid(look, pose);
    const fill = (x: number, y: number) => g[y][x] !== null && g[y][x] !== OUTLINE;
    const still = !pose.dy || pose.dy >= 0;
    for (let y = 0; y < AV_H; y++) if (fill(0, y) || fill(AV_W - 1, y)) problems.push(`${label} ${JSON.stringify(pose)}: Rand links/rechts (y ${y})`);
    for (let x = 0; x < AV_W; x++) {
      if (fill(x, AV_H - 1)) problems.push(`${label} ${JSON.stringify(pose)}: Boden`);
      // oben: nur gestreckte Posen (Sprung) dürfen bis in Zeile 0 – dort fehlt höchstens die Kontur darüber
      if (still && fill(x, 0)) problems.push(`${label} ${JSON.stringify(pose)}: oben abgeschnitten`);
    }
  };
  for (const f of LOOK_EXTRAS)
    for (let i = 0; i < f.names.length; i++) for (const b of BASES) for (const pose of ALL_POSES) check({ ...b, [f.key]: i }, pose, `${f.names[i]}/${HAIR_STYLES[b.hairStyle]}`);
  // Volle Montur: alles auf einmal, alle Kombinationen von Hut × Schmuck × Outfit
  for (let h = 0; h < HATS.length; h++)
    for (let j = 0; j < JEWELS.length; j++)
      for (let o = 0; o < OUTFITS.length; o++)
        for (const b of [BASES[2], BASES[9]]) for (const pose of ALL_POSES) check({ ...b, hat: h, jewel: j, outfit: o, eyes: (h + j) % EYEWEAR.length, mark: (o + h) % MARKS.length }, pose, `Kombi ${h}/${j}/${o}`);
  eq('Nichts ragt über den Rand, das Standbild hat eine vollständige Kontur', [...new Set(problems)].slice(0, 6), []);
  // Standbild: Zeile 0 bleibt frei (Platz für die Kontur über dem Zylinder)
  eq('Zylinder passt über den Kopf (Zeile 0 frei, Krone ab Zeile 1)', avatarGrid({ ...BASES[0], hat: 1 })[1].some((c) => c && c !== OUTLINE), true);
}

// ---------------------------------------------------------------- lookKey
{
  const keys = new Map<string, string>();
  let clash = 0;
  const add = (l: Look) => {
    const s = JSON.stringify(sanitizeLook(l));
    const k = lookKey(l);
    if (keys.has(k) && keys.get(k) !== s) clash++;
    keys.set(k, s);
  };
  for (const b of BASES)
    for (let h = 0; h < HATS.length; h++)
      for (let e = 0; e < EYEWEAR.length; e++)
        for (let m = 0; m < MARKS.length; m++)
          for (let j = 0; j < JEWELS.length; j++) for (let o = 0; o < OUTFITS.length; o += 4) add({ ...b, hat: h, eyes: e, mark: m, jewel: j, outfit: o });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 20000; i++) add(sanitizeLook(Object.fromEntries(['skin', 'hair', 'hairStyle', 'shirt', 'beard', 'hat', 'eyes', 'mark', 'jewel', 'outfit'].map((k) => [k, Math.floor(rnd() * 12)])) as Partial<Look>));
  eq(`lookKey eindeutig (${keys.size} verschiedene Looks)`, clash, 0);
  eq('lookKey: fehlende Felder = 0', lookKey({ skin: 1, hair: 2, hairStyle: 3, shirt: 4, beard: 1 }), lookKey({ skin: 1, hair: 2, hairStyle: 3, shirt: 4, beard: 1, hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 }));
  eq('lookKey: jedes Accessoire-Feld steckt im Schlüssel', LOOK_EXTRAS.map((f) => lookKey({ ...BASES[0], [f.key]: 1 }) !== lookKey(BASES[0])), LOOK_EXTRAS.map(() => true));
  eq('lookKey: Felder nicht vertauschbar', lookKey({ ...BASES[0], hat: 1 }) !== lookKey({ ...BASES[0], eyes: 1 }), true);
}

// ---------------------------------------------------------------- sanitizeLook mit Unsinn
{
  const junk = sanitizeLook({ skin: -1, hair: 'x', hairStyle: 3.9, shirt: 1e9, beard: null, hat: 12, eyes: -7, mark: '2', jewel: [3], outfit: Infinity, foo: 'bar' } as unknown as Partial<Look>);
  eq('Unsinn wird umgebrochen bzw. 0 (und nur ein Accessoire bleibt)', junk, { skin: 5, hair: 0, hairStyle: 3, shirt: 0, beard: 0, hat: 2, eyes: 0, mark: 0, jewel: 0, outfit: 0 });
  eq('undefined → Grundfigur', sanitizeLook(undefined), { skin: 0, hair: 0, hairStyle: 0, shirt: 0, beard: 0, hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 });
  eq('Jeder gültige Wert bleibt', LOOK_EXTRAS.every((f) => f.names.every((_, i) => sanitizeLook({ ...BASES[0], [f.key]: i })[f.key] === i)), true);
  let threw = false;
  try {
    for (const f of LOOK_EXTRAS) avatarGrid({ ...BASES[0], [f.key]: 99 });
  } catch {
    threw = true;
  }
  eq('Zeichnen mit unbekanntem Index wirft nicht', threw, false);
}

// ---------------------------------------------------------------- randomLook maßvoll
{
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const N = 20000;
  const seen = new Set<number>();
  let withAcc = 0;
  let maxAcc = 0;
  let invalid = 0;
  for (let i = 0; i < N; i++) {
    const l = randomLook(rnd);
    if (JSON.stringify(sanitizeLook(l)) !== JSON.stringify(l)) invalid++;
    const acc = LOOK_EXTRAS.filter((f) => (l[f.key] ?? 0) !== 0).length;
    maxAcc = Math.max(maxAcc, acc);
    if (acc) withAcc++;
    seen.add(accessoryIndex(l));
  }
  const pct = Math.round((withAcc / N) * 100);
  console.log(`      Anteil mit Accessoire: ${pct} %`);
  eq('randomLook: immer gültig', invalid, 0);
  eq('randomLook: höchstens ein Accessoire (wie im Editor)', maxAcc, 1);
  eq('randomLook: Accessoire in 35–55 % der Fälle', pct >= 35 && pct <= 55, true);
  eq('randomLook: jedes Accessoire kommt vor', seen.size, ACCESSORIES.length);
  const plain = Array.from({ length: 200 }, () => randomLook());
  eq('randomLook ohne Zufallsquelle (Math.random) gültig', plain.every((l) => JSON.stringify(sanitizeLook(l)) === JSON.stringify(l)), true);
}

// ---------------------------------------------------------------- Texturschlüssel nur über lookKey
{
  const root = fileURLToPath(new URL('..', import.meta.url));
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts') && !p.endsWith(path.join('shared', 'avatar.ts')))
        fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          const fromFields = /\$\{[^}]*\blook\??\.(skin|hair|hairStyle|shirt|beard)\b/i.test(line) && /ensureTex|cached\(|[kK]ey\b|[kK]ey =|`[a-z]+_\$\{/.test(line);
          const fromJson = /JSON\.stringify\([\w.]*[lL]ook\)/.test(line) && (/[kK]ey/.test(line) || /\$\{JSON\.stringify/.test(line)) && !/localStorage/.test(line);
          if (fromFields || fromJson) bad.push(`${path.relative(root, p)}:${i + 1}`);
        });
    }
  };
  for (const d of ['client', 'server', 'shared']) walk(path.join(root, d));
  eq('Kein Texturschlüssel aus Einzel-Feldern oder JSON (immer lookKey)', bad, []);
}

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-'));
  process.env.PROFILES_FILE = path.join(tmp, 'profiles.json');
  process.env.ARCADE_FILE = path.join(tmp, 'arcade.json');
  process.env.RECORDS_FILE = path.join(tmp, 'records.json');
  const { Room } = await import('../server/room');
  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);
  await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  const room = new Room(ioServer, `${url}/`, url);
  ioServer.on('connection', (s) => room.handle(s));
  let meta: GameMeta | null = null;
  const sockets: ReturnType<typeof io>[] = [];
  const join = (name: string, look: unknown) =>
    new Promise<string>((ok) => {
      const s = io(url, { transports: ['websocket'], forceNew: true });
      sockets.push(s);
      s.on('meta', (m: GameMeta) => (meta = m));
      s.on('connect', () => s.emit('player:join', { name, look }, (r: { playerId: string }) => ok(r.playerId)));
    });
  const fancy: Look = { skin: 3, hair: 2, hairStyle: 1, shirt: 9, beard: 0, hat: 1, eyes: 1, mark: 2, jewel: 7, outfit: 1 };
  const a = await join('Anna', fancy);
  const b = await join('Ben', { skin: 1, hair: 1, hairStyle: 1, shirt: 1, beard: 1 });
  const c = await join('Cleo', { ...fancy, hat: 99, eyes: -1, outfit: 'Kleid' });
  await sleep(150);
  const lookOf = (id: string) => (meta as GameMeta | null)?.players.find((p) => p.id === id)?.look;
  eq('Raum: Accessoire kommt an – nur eins (das erste der Liste)', lookOf(a), withAccessory(fancy, accessoryIndex(fancy)));
  eq('Raum: altes Handy ohne Felder → 0', lookOf(b), { skin: 1, hair: 1, hairStyle: 1, shirt: 1, beard: 1, hat: 0, eyes: 0, mark: 0, jewel: 0, outfit: 0 });
  eq('Raum: Unsinn wird umgebrochen (und nur ein Accessoire)', lookOf(c), withAccessory(fancy, accessoryIndex({ hat: 99 % HATS.length })));
  for (const s of sockets) s.disconnect();
  ioServer.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
