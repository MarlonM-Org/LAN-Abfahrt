import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { ProfileResponse, ProfileSummary, ProfileWelcome } from '../shared/profile';
import type { MiniResult } from '../server/minigame';
import type { GameMeta, MiniKind, ResultsState } from '../shared/types';

/**
 * Tests ohne Browser für die Spieler-Profile (`server/profiles.ts`, `data/profiles.json`): `npm run test:profile`
 * Zählen nach Ergebnissen (Spiele, Siege, Punkte, Koop), Abende (Tageswechsel 6 Uhr), Lieblings-/Paradespiel, Siegesserie,
 * Titel des Abends (Abschnitte, verlieren, sammeln), Party/Turnier, Wiedererkennung am Namen, Bots nie, kaputte Datei,
 * neuere Version, atomares Schreiben, Bestleistungen verlinkt – und im echten Raum über Socket.IO: Einzelspiel zählt,
 * Übung und Brett-Minispiele nicht, Bots nie, Titel landen im Profil, Willkommen am TV, Lesen nur für Spieler im Raum,
 * Zurücksetzen nur vom Laptop (nicht VIP, nicht über den Tunnel).
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-'));
const fileIn = (name: string) => path.join(tmp, name);
// Alle Dateien des Raums ins Temp-Verzeichnis – vor dem Laden der Module (die lesen die Pfade beim Import)
process.env.PROFILES_FILE = fileIn('raum-profiles.json');
process.env.ARCADE_FILE = fileIn('raum-arcade.json');
process.env.RECORDS_FILE = fileIn('raum-records.json');
const { PROFILES_VERSION, Profiles, eveningKey } = await import('../server/profiles');
const { Records } = await import('../server/records');
const { Room } = await import('../server/room');

/** Feste Uhr: 1. Dezember, 20 Uhr Ortszeit */
let clock = new Date(2026, 11, 1, 20, 0).getTime();
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const game = (name: string, won: boolean, points = won ? 10 : 3, coop = false) => ({ name, points, won, coop });

// ---------------------------------------------------------------- Zählen nach Ergebnissen
{
  const file = fileIn('a.json');
  const pr = new Profiles(file, () => clock);
  eq('Noch kein Profil', pr.view('Mia'), null);
  pr.recordGame('sprint', [game('Mia', true), game('Ben', false)]);
  pr.recordGame('sprint', [game('Mia', true), game('Ben', false)]);
  pr.recordGame('kart', [game('Mia', false), game('Ben', true)]);
  let v = pr.view('Mia')!;
  eq('Spiele/Siege/Punkte gesamt', [v.games, v.wins, v.points], [3, 2, 23]);
  eq('Pro Spiel', v.top.map((g) => [g.kind, g.plays, g.wins, g.points]), [['sprint', 2, 2, 20], ['kart', 1, 0, 3]]);
  eq('Siegquote in Prozent', v.rate, 67);
  eq('Serie: 2 Siege, dann verloren', [v.streak, v.bestStreak], [0, 2]);
  pr.recordGame('wrap', [game('Mia', false, 7, true), game('Ben', false, 7, true)]);
  v = pr.view('Mia')!;
  eq('Koop zählt als Spiel, nicht in der Siegquote', [v.games, v.rate, v.top.find((g) => g.kind === 'wrap')?.rate], [4, 67, null]);
  pr.recordGame('sprint', [game('Mia', true)]);
  pr.recordGame('wrap', [game('Mia', false, 5, true)]);
  pr.recordGame('sprint', [game('Mia', true)]);
  v = pr.view('Mia')!;
  eq('Koop unterbricht die Serie nicht', [v.streak, v.bestStreak], [2, 2]);
  pr.recordGame('sprint', [game('Mia', true)]);
  eq('Längste Serie wächst mit', [pr.view('Mia')!.streak, pr.view('Mia')!.bestStreak], [3, 3]);
  eq('Verschiedene Spiele', pr.view('Mia')!.kinds, 3);

  // Abende: Tageswechsel erst um 6 Uhr morgens
  eq('Ein Abend bisher', pr.view('Mia')!.evenings, 1);
  clock = at(2, 1, 30); // nach Mitternacht – zählt noch zum 1.12.
  pr.recordGame('kart', [game('Mia', true)]);
  eq('Nach Mitternacht: derselbe Abend', [pr.view('Mia')!.evenings, eveningKey(clock)], [1, '2026-12-01']);
  clock = at(5, 19);
  pr.recordGame('kart', [game('Mia', true)]);
  eq('Neuer Abend', pr.view('Mia')!.evenings, 2);
  eq('Erste/letzte Teilnahme', [pr.view('Mia')!.first, pr.view('Mia')!.last], [at(1, 20), at(5, 19)]);

  // Lieblingsspiel = meist gespielt, Paradespiel = beste Siegquote ab 3 gewerteten Spielen
  v = pr.view('Mia')!;
  eq('Lieblingsspiel: Sprint (5×)', [v.favorite?.kind, v.favorite?.plays], ['sprint', 5]);
  eq('Paradespiel: Sprint 100 % (Kart 3× mit 2 Siegen weniger)', [v.parade?.kind, v.parade?.rate], ['sprint', 100]);
  const b = pr.view('Ben')!;
  eq('Ben: Kart 1 Sieg, aber erst 1 Spiel → kein Paradespiel', [b.parade, b.favorite?.kind], [null, 'sprint']);
  for (let i = 0; i < 4; i++) pr.recordGame('kart', [game('Ben', i < 3)]);
  eq('Ben: Kart 4 von 5 → Paradespiel, Lieblingsspiel Kart', [pr.view('Ben')!.parade?.kind, pr.view('Ben')!.parade?.rate, pr.view('Ben')!.favorite?.kind], ['kart', 80, 'kart']);
  pr.recordGame('wrap', [game('Lu', false, 5, true), game('Lu', false, 5, true)]);
  pr.recordGame('wrap', [game('Lu', false, 5, true)]);
  eq('Nur Koop: Lieblingsspiel ja, Paradespiel nein', [pr.view('Lu')!.favorite?.kind, pr.view('Lu')!.parade, pr.view('Lu')!.rate], ['wrap', null, null]);
  eq('Gleichstand beim Lieblingsspiel: mehr Siege gewinnt', (() => {
    const p2 = new Profiles(fileIn('tie.json'), () => clock);
    p2.recordGame('sprint', [game('Ida', false)]);
    p2.recordGame('kart', [game('Ida', true)]);
    return p2.view('Ida')!.favorite?.kind;
  })(), 'kart');
  eq('Top-Liste höchstens 5', (() => {
    const p3 = new Profiles(fileIn('top.json'), () => clock);
    for (const k of ['sprint', 'kart', 'sumo', 'arena', 'smash', 'golf', 'darts'] as MiniKind[]) p3.recordGame(k, [game('Ole', true)]);
    return p3.view('Ole')!.top.length;
  })(), 5);

  // Bots nie
  pr.recordGame('sprint', [game('Bot Lena', true)]);
  pr.recordFinal('party', [{ name: 'Bot Tobi', won: true }]);
  eq('Bots werden nie gespeichert', [pr.has('Bot Lena'), pr.has('Bot Tobi'), JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))).includes('Bot ')], [false, false, false]);

  // Wiedererkennung am Namen (ohne Groß-/Kleinschreibung), Name in der neuesten Schreibweise
  pr.recordGame('sumo', [{ ...game('mia ', true), look: { skin: 2, hair: 1, hairStyle: 3, shirt: 4, beard: 0 } }]);
  v = pr.view('MIA')!;
  eq('„mia“ = „Mia“ = „MIA“', [v.games, v.name, v.look?.shirt], [11, 'mia', 4]);
  const again = new Profiles(file, () => clock);
  eq('Nach Neustart wiedererkannt', [again.view('Mia')?.games, again.view('Mia')?.bestStreak], [11, 6]);
  eq('Datei mit Schema-Version', JSON.parse(fs.readFileSync(file, 'utf8')).version, PROFILES_VERSION);
  eq('Atomar geschrieben: keine Reste', fs.readdirSync(tmp).filter((f) => f.includes('.tmp')), []);

  // Party/Turnier
  pr.recordFinal('party', [{ name: 'Mia', won: true }, { name: 'Ben', won: false }]);
  pr.recordFinal('turnier', [{ name: 'Mia', won: false }, { name: 'Ben', won: true }]);
  pr.recordFinal('party', [{ name: 'Mia', won: false }]);
  eq('Party: 2× gespielt, 1× Champion', pr.view('Mia')!.party, { plays: 2, wins: 1 });
  eq('Turnier: Ben gewinnt', pr.view('Ben')!.turnier, { plays: 1, wins: 1 });
  eq('Party/Turnier zählen nicht als Einzelspiel', pr.view('Ben')!.games, 8);

  // Willkommen
  clock = at(5, 22);
  eq('Willkommen am selben Abend: 2. Abend', pr.welcome('mia'), { name: 'mia', look: pr.view('Mia')!.look, evening: 2, favorite: 'sprint' });
  clock = at(12, 20);
  eq('Willkommen eine Woche später: 3. Abend', pr.welcome('Mia')?.evening, 3);
  eq('Unbekannte bekommen kein Willkommen', pr.welcome('Neu'), null);

  // Titel des Abends
  const t = (id: string, text: string) => ({ id, icon: id === 'kos' ? '🥊' : '🔥', title: id === 'kos' ? 'Meiste K.O.s' : 'Längste Siegesserie', text });
  pr.syncTitles('boot1-0', [{ name: 'Mia', titles: [t('kos', '3 K.O.s')] }, { name: 'Ben', titles: [] }]);
  eq('Titel geholt', pr.view('Mia')!.titles.map((x) => [x.id, x.n, x.text]), [['kos', 1, '3 K.O.s']]);
  pr.syncTitles('boot1-0', [{ name: 'Mia', titles: [] }, { name: 'Ben', titles: [t('kos', '4 K.O.s')] }]);
  eq('Im selben Abschnitt überholt → Titel wandert', [pr.view('Mia')!.titles.length, pr.view('Ben')!.titles[0]?.text], [0, '4 K.O.s']);
  pr.syncTitles('boot1-0', [{ name: 'Mia', titles: [t('kos', '6 K.O.s'), t('streak', '3 Siege in Folge')] }]);
  pr.syncTitles('boot2-0', [{ name: 'Mia', titles: [t('kos', '2 K.O.s')] }]);
  v = pr.view('Mia')!;
  eq('Neuer Abschnitt: alter Stand bleibt, Titel sammeln sich', v.titles.map((x) => [x.id, x.n]), [['kos', 2], ['streak', 1]]);
  eq('Titel-Text vom letzten Mal, Summe', [v.titles[0].text, v.titleCount], ['2 K.O.s', 3]);
  eq('Wer gegangen ist (nicht in der Liste), behält seinen Titel', pr.view('Ben')!.titles.length, 1);
  pr.syncTitles('boot2-0', [{ name: 'Neu', titles: [t('streak', '2 Siege in Folge')] }]);
  eq('Titel legt ein Profil an', [pr.view('Neu')?.titles[0]?.id, pr.view('Neu')?.games, pr.view('Neu')?.evenings], ['streak', 0, 1]);

  // Bestleistungen verlinkt
  const rec = new Records(fileIn('records.json'));
  rec.submit('skisprung', 'Ben', 120.5);
  rec.submit('skisprung', 'Mia', 131.5);
  rec.submit('teppich', 'mia', 21.4);
  eq('Bestleistungen: Platz und Text', pr.view('Mia', (n) => rec.forName(n))!.records, [
    { kind: 'skisprung', value: 131.5, text: '131,5 m', rank: 1, of: 2 },
    { kind: 'teppich', value: 21.4, text: '21,4 s', rank: 1, of: 1 },
  ]);
  eq('Bestleistung Platz 2', pr.view('Ben', (n) => rec.forName(n))!.records.map((r) => [r.kind, r.rank, r.of]), [['skisprung', 2, 2]]);

  // Zurücksetzen
  eq('Liste für den Laptop', pr.list().map((p: ProfileSummary) => p.name).sort(), ['Ben', 'Lu', 'Mia', 'Neu']);
  clock = at(13, 20);
  pr.recordGame('sprint', [game('Lu', false)]);
  eq('… zuletzt gesehen zuerst', pr.list()[0].name, 'Lu');
  eq('Zurücksetzen löscht', [pr.reset('BEN'), pr.has('Ben'), new Profiles(file).has('Ben')], [true, false, false]);
  eq('Unbekanntes Profil zurücksetzen', pr.reset('Niemand'), false);
}

// ---------------------------------------------------------------- Kaputte Datei, falscher Aufbau, neuere Version
{
  const bad = fileIn('kaputt.json');
  fs.writeFileSync(bad, '{"version": 1, "profiles": {"mia": {"name": "Mia", "games": 3');
  const pr = new Profiles(bad, () => 1234);
  eq('Kaputte Datei: leer weiter', pr.list(), []);
  eq('Kaputte Datei liegt daneben', fs.existsSync(fileIn('kaputt.kaputt-1234.json')), true);
  pr.recordGame('sprint', [game('Mia', true)]);
  eq('Danach wird eine gültige Datei geschrieben', JSON.parse(fs.readFileSync(bad, 'utf8')).profiles.mia.games, 1);

  const arr = fileIn('array.json');
  fs.writeFileSync(arr, '[1, 2, 3]');
  eq('Falscher Aufbau: leer weiter', new Profiles(arr, () => 99).list(), []);
  eq('… und beiseitegelegt', fs.existsSync(fileIn('array.kaputt-99.json')), true);

  const odd = fileIn('odd.json');
  fs.writeFileSync(odd, JSON.stringify({ version: 1, profiles: { x: { name: 'Kim', games: -4, wins: 'viele', perGame: { sprint: { plays: 2, wins: 1 } } }, y: { games: 2 }, z: null } }));
  const po = new Profiles(odd);
  eq('Einzelne kaputte Einträge: repariert bzw. übersprungen', [po.list().map((p) => p.name), po.view('Kim')!.games, po.view('Kim')!.wins, po.view('Kim')!.top[0].plays], [['Kim'], 0, 0, 2]);

  const newer = fileIn('neuer.json');
  const text = JSON.stringify({ version: PROFILES_VERSION + 1, profiles: { mia: { name: 'Mia', games: 5, wins: 1, zukunft: true } } });
  fs.writeFileSync(newer, text);
  const pn = new Profiles(newer);
  pn.recordGame('sprint', [game('Mia', true)]);
  eq('Neuere Version: lesen ja, nie überschreiben', [pn.view('Mia')!.games, fs.readFileSync(newer, 'utf8') === text], [6, true]);
}

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
const httpServer = http.createServer();
const ioServer = new Server(httpServer);
await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
const room = new Room(ioServer, `${url}/`, url);
ioServer.on('connection', (s) => room.handle(s));
// Private Felder nur für den Test: Ergebnisse direkt melden (statt ganze Minispiele zu spielen)
const R = room as unknown as {
  singleActive: boolean;
  board: unknown;
  finishMini(kind: MiniKind, r: MiniResult): void;
  miniCtx(kind: MiniKind, opts: undefined, practice: { game: null }): { finish(r: MiniResult): void; log(type: string, data?: object): void };
  profileFinal(type: 'party' | 'turnier', res: ResultsState): void;
  backToLobby(): void;
  resetSession(): void;
};
/** Handys im Heimnetz simulieren: Proxy-Header → nicht „Laptop“ (der Test läuft komplett auf localhost) */
const PHONE = { 'x-forwarded-for': '192.168.0.23' };
interface Client {
  id: string;
  s: Socket;
}
async function join(name: string, opts: { bot?: boolean; laptop?: boolean } = {}): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true, ...(opts.laptop ? {} : { extraHeaders: PHONE }) });
  const id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name, bot: opts.bot }, (r: { playerId: string }) => ok(r.playerId))));
  return { id, s };
}
const ask = <T>(s: Socket, ev: string, ...args: unknown[]) => new Promise<T>((ok) => s.emit(ev, ...args, (r: T) => ok(r)));
const profileOf = async (s: Socket, req: { id?: string; name?: string } = {}) => ask<ProfileResponse>(s, 'profile:get', req);

const tv = io(url, { transports: ['websocket'], forceNew: true });
const welcomes: ProfileWelcome[] = [];
tv.on('profile:welcome', (w: ProfileWelcome) => welcomes.push(w));
let meta: GameMeta | null = null;
tv.on('meta', (m: GameMeta) => (meta = m));
await new Promise<void>((ok) => tv.on('connect', () => (tv.emit('host:hello'), ok())));

const anna = await join('Anna');
const ben = await join('Ben');
const bot = await join('Bot Lena', { bot: true });
await sleep(80);
eq('Raum: neue Spieler ohne Profil → kein Willkommen', welcomes, []);

// Einzelspiel aus der Lobby: zählt
R.singleActive = true;
R.finishMini('sprint', { groups: [[anna.id], [bot.id], [ben.id]], details: {}, subtitle: '' });
R.backToLobby();
R.singleActive = true;
R.finishMini('sprint', { groups: [[anna.id], [ben.id, bot.id]], details: {}, subtitle: '' });
R.backToLobby();
let me = await profileOf(anna.s);
eq('Raum: Einzelspiel zählt (Spiele, Siege, Punkte wie im Leaderboard)', me.ok && me.profile && [me.profile.games, me.profile.wins, me.profile.points], [2, 2, 20]);
const benP = await profileOf(anna.s, { id: ben.id });
eq('Raum: anderes Profil über die Spielerliste lesen', benP.ok && benP.profile && [benP.name, benP.profile.games, benP.profile.wins], ['Ben', 2, 0]);
eq('Raum: Handy darf nicht zurücksetzen (kein canReset)', me.ok && me.canReset, undefined);
const botP = await profileOf(anna.s, { id: bot.id });
eq('Raum: Bot hat kein Profil', botP.ok && [botP.bot, botP.profile], [true, null]);
const raw = () => fs.readFileSync(process.env.PROFILES_FILE!, 'utf8');
eq('Raum: Bot steht nicht in der Datei', /bot lena/i.test(raw()), false);
eq('Raum: Titel des Abends landen im Profil (Serie 2)', me.ok && me.profile?.titles.map((t) => t.id), ['streak']);

// Übung (Aufwärmrunde) zählt nicht
const practice = R.miniCtx('sprint', undefined, { game: null });
practice.finish({ groups: [[ben.id], [anna.id]], details: {}, subtitle: '' });
practice.log('win', { p: ben.id });
await sleep(30);
me = await profileOf(ben.s);
eq('Raum: Aufwärmrunde zählt nicht', me.ok && me.profile && [me.profile.games, me.profile.wins], [2, 0]);

// Brett-Minispiel (Party) zählt nicht als Einzelspiel, das Party-Ende schon
R.singleActive = false;
R.board = { finaleCocktails: () => 0, dispose: () => undefined, afterMini: () => undefined };
R.finishMini('kart', { groups: [[ben.id], [anna.id]], details: {}, subtitle: '' });
R.board = null;
R.backToLobby();
me = await profileOf(ben.s);
eq('Raum: Minispiel auf dem Brett zählt nicht', me.ok && me.profile && [me.profile.games, me.profile.top.some((g) => g.kind === 'kart')], [2, false]);
R.profileFinal('party', { title: 'Party-Champion', subtitle: '', final: true, rows: [{ playerId: ben.id, place: 1, detail: '', coins: 0 }, { playerId: anna.id, place: 2, detail: '', coins: 0 }, { playerId: bot.id, place: 3, detail: '', coins: 0 }] });
me = await profileOf(ben.s);
eq('Raum: Party-Ende zählt (Ben Champion)', me.ok && me.profile?.party, { plays: 1, wins: 1 });

// Willkommen zurück: neuer Beitritt mit bekanntem Namen (z. B. Handy gewechselt), nur einmal pro Serverstart
anna.s.disconnect();
await sleep(80);
const anna2 = await join('anna');
await sleep(80);
eq('Raum: Willkommen zurück am TV', welcomes.map((w) => [w.name, w.evening, w.favorite]), [['anna', 1, 'sprint']]);
anna2.s.disconnect();
await sleep(80);
const anna3 = await join('Anna');
await sleep(80);
eq('Raum: nur einmal pro Serverstart', welcomes.length, 1);

// Lesen: Fremde (Online-Gast ohne Beitritt) nur mit Laptop-Rechten per Name
const guest = io(url, { transports: ['websocket'], forceNew: true, extraHeaders: { 'cf-connecting-ip': '8.8.8.8' } });
await new Promise<void>((ok) => guest.on('connect', () => ok()));
eq('Raum: ohne Beitritt kein Profil per Name', await profileOf(guest, { name: 'Ben' }), { ok: false, error: 'Spieler nicht gefunden.' });
const laptop = io(url, { transports: ['websocket'], forceNew: true });
await new Promise<void>((ok) => laptop.on('connect', () => ok()));
const lp = await profileOf(laptop, { name: 'Ben' });
eq('Raum: Laptop liest jedes Profil per Name, darf zurücksetzen', lp.ok && [lp.profile?.games, lp.canReset], [2, true]);
eq('Raum: Laptop-Liste', ((await ask<{ ok: boolean; list?: ProfileSummary[] }>(laptop, 'host:profiles')).list ?? []).map((p) => p.name).sort(), ['Anna', 'Ben']);
eq('Raum: Liste nicht für Handys', (await ask<{ ok: boolean }>(ben.s, 'host:profiles')).ok, false);

// Zurücksetzen nur vom Laptop: nicht vom VIP-Handy, nicht über den Tunnel
const vip = [anna3, ben].find((c) => meta?.players.find((p) => p.isVip)?.id === c.id);
eq('Raum: ein Handy ist VIP', !!vip, true);
eq('Raum: VIP-Handy darf nicht zurücksetzen', vip && (await ask(vip.s, 'host:profileReset', 'Ben')), { ok: false, error: 'Nur direkt am Laptop (localhost) erlaubt.' });
eq('Raum: über den Tunnel nicht', await ask(guest, 'host:profileReset', 'Ben'), { ok: false, error: 'Nur direkt am Laptop (localhost) erlaubt.' });
eq('Raum: … Profil noch da', /"ben"/.test(raw()), true);
eq('Raum: Laptop setzt zurück', await ask(laptop, 'host:profileReset', 'ben'), { ok: true });
me = await profileOf(ben.s);
eq('Raum: danach leer (bis zum nächsten Spiel)', me.ok && me.profile, null);
eq('Raum: auch in der Datei weg', /"ben"/.test(raw()), false);
eq('Raum: Ewige Tabelle bleibt (eigenes Zurücksetzen)', /"Ben"/.test(fs.readFileSync(process.env.ARCADE_FILE!, 'utf8')), true);

for (const s of [anna3.s, ben.s, bot.s, tv, guest, laptop]) s.disconnect();
ioServer.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
