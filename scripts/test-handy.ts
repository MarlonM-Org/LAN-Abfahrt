import http from 'node:http';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameLive, GameMeta, MiniKind } from '../shared/types';
import { Room } from '../server/room';
import {
  ARCADE_KINDS,
  DRINK_KINDS,
  HANDY_ALL,
  HANDY_KINDS,
  HANDY_BAND_KINDS,
  HANDY_OWN_VIEW,
  HANDY_TISCH,
  HANDY_TV_KINDS,
  MINI_INFO,
  TURNIER_PLAYLISTS,
  arcadeSections,
  handyForced,
  handyTvPicture,
  isHandyKind,
} from '../shared/games';
import { BALANCE_KINDS } from '../shared/balance';

/**
 * Tests ohne Browser für den Handy-Modus (unterwegs ohne TV): `npm run test:handy`
 * Listen `HANDY_KINDS` (ganz am Handy) und `HANDY_TV_KINDS` (TV-Bild am Handy): gültig, getrennt, alle Arcade-Spiele
 * außer Balance-Board und Guess the Song, jede TV-Szene registriert, Bild-Leiste `HANDY_BAND_KINDS` (Bowling, Darts …:
 * Teil von `HANDY_KINDS`, mit Szene), Trinkrunde komplett, Arcade-Abschnitte gefiltert;
 * Handy-Screens ohne festen „Schau auf den TV“-Text (nur über `tvHint()`/`tvBild()`/`handyMode()`), und im echten Raum über
 * Socket.IO: ohne TV nach der Gnadenfrist an, mit TV sofort aus, kurze Wackler schalten nicht um, Sperren (Einzelspiel,
 * Zufall, Abstimmung, Turnier, Spielbrett, Story), voller Stand fürs Spielbild nur im Handy-Modus bei TV-Welt- und Bild-Leisten-Spielen
 * (`tvMini` bei eigener Handy-Fassung, sonst nur `tvSame`), Kart
 * ohne Splitscreen, kein Laufen am Turm, `HANDY_MODUS=1|0` erzwingt.
 */

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Liste
const known = Object.keys(MINI_INFO) as MiniKind[];
eq('Handy-Spiele ohne Dubletten', HANDY_KINDS.length, new Set(HANDY_KINDS).size);
eq('Nur bekannte Spiele', HANDY_KINDS.filter((k) => !known.includes(k)), []);
eq('Alle stehen in der Arcade-Übersicht', HANDY_KINDS.filter((k) => !ARCADE_KINDS.includes(k)), []);
eq('Keine Balance-Board-Spiele (Messwerte nur vom Laptop)', HANDY_KINDS.filter((k) => (BALANCE_KINDS as readonly string[]).includes(k)), []);
eq('Trinkrunde läuft komplett ohne TV', DRINK_KINDS.filter((k) => !isHandyKind(k)), []);
eq('„Nur am Tisch“ sind Handy-Spiele', HANDY_TISCH.filter((k) => !isHandyKind(k)), []);
// Spiele, deren Welt nur der TV zeigt – nie in `HANDY_KINDS` (dort reicht der Handy-Screen), sondern in `HANDY_TV_KINDS`
const TV_WELT: MiniKind[] = ['kart', 'smash', 'arena', 'sumo', 'bogen', 'zauber', 'wackel', 'kletter', 'parcours', 'autoball', 'kopfball', 'kopfkorb', 'golf', 'igel', 'turm', 'koffer', 'grill', 'umzug', 'tidy', 'suess', 'kurve', 'ttt', 'verstecken', 'fangen', 'geist', 'sup', 'descent', 'enten', 'lieder'];
eq('Keine Spiele mit TV-Welt', HANDY_KINDS.filter((k) => TV_WELT.includes(k)), []);
eq('Mindestens 40 Spiele ohne TV', HANDY_KINDS.length >= 40, true);
eq('TV-Bild-Spiele ohne Dubletten', HANDY_TV_KINDS.length, new Set(HANDY_TV_KINDS).size);
eq('… nur bekannte Arcade-Spiele', HANDY_TV_KINDS.filter((k) => !ARCADE_KINDS.includes(k)), []);
eq('… nicht zugleich in HANDY_KINDS', HANDY_TV_KINDS.filter((k) => HANDY_KINDS.includes(k)), []);
eq('… keine Balance-Board-Spiele', HANDY_TV_KINDS.filter((k) => (BALANCE_KINDS as readonly string[]).includes(k)), []);
eq('Eigene Ansicht nur bei TV-Bild-Spielen (Kart)', [HANDY_OWN_VIEW.filter((k) => !HANDY_TV_KINDS.includes(k)), HANDY_OWN_VIEW.map(handyTvPicture)], [[], [false]]);
eq('Alle Arcade-Spiele im Handy-Modus außer Balance-Board', ARCADE_KINDS.filter((k) => !isHandyKind(k)).sort(), [...BALANCE_KINDS].sort());
eq('Guess the Song nicht (Ton kommt vom TV)', isHandyKind('lieder'), false);
eq('HANDY_ALL = beide Listen', HANDY_ALL.length, HANDY_KINDS.length + HANDY_TV_KINDS.length);
// Das Handy startet die TV-Szene über ihren Schlüssel (client/host/embed.ts → sceneList.ts)
const sceneList = readFileSync(new URL('../client/host/sceneList.ts', import.meta.url), 'utf8');
const sceneKeys = /SCENE_KEYS = \[([\s\S]*?)\]/.exec(sceneList)?.[1] ?? '';
eq('Jedes TV-Bild-Spiel hat eine registrierte Szene', HANDY_TV_KINDS.filter((k) => handyTvPicture(k) && !sceneKeys.includes(`'${k}'`)), []);
// Bild-Leiste: Handy-Spiele, bei denen der TV zeigt, was passiert (Bahn, Scheibe, Wurf) – Spielbild oben, Screen darunter
eq('Bild-Leiste ohne Dubletten', HANDY_BAND_KINDS.length, new Set(HANDY_BAND_KINDS).size);
eq('… nur Spiele aus HANDY_KINDS', HANDY_BAND_KINDS.filter((k) => !HANDY_KINDS.includes(k)), []);
eq('… bekommen das Spielbild', HANDY_BAND_KINDS.filter((k) => !handyTvPicture(k)), []);
eq('… mit registrierter Szene', HANDY_BAND_KINDS.filter((k) => !sceneKeys.includes(`'${k}'`)), []);
eq('Bowling zeigt die Bahn', HANDY_BAND_KINDS.includes('bowling'), true);
eq('Andere Handy-Spiele ohne Spielbild', HANDY_KINDS.filter((k) => !HANDY_BAND_KINDS.includes(k) && handyTvPicture(k)), []);
eq('Eine fertige Turnier-Playlist passt ganz aufs Handy', TURNIER_PLAYLISTS.some((p) => p.kinds.every(isHandyKind)), true);

const secs = arcadeSections('az', [], ['skisprung', 'schaetz'], HANDY_ALL);
eq('Arcade-Abschnitte nur mit Handy-Spielen', secs.flatMap((s) => s.kinds).filter((k) => !isHandyKind(k)), []);
eq('Favorit fürs Handy bleibt oben, Balance-Board-Favorit fällt weg', secs[0], { title: '⭐ Favoriten (1)', kinds: ['schaetz'] });
eq('Jedes Handy-Spiel genau einmal', secs.flatMap((s) => s.kinds).length, HANDY_ALL.length);
const tested = arcadeSections('getestet', ['darts', 'teppich'], [], HANDY_ALL);
eq('Zähler im Abschnitt zählen nur Handy-Spiele', tested[0].title, '✅ Schon getestet (1)');
eq('Ohne Filter unverändert alle', arcadeSections('az').flatMap((s) => s.kinds).length, ARCADE_KINDS.length);

eq('HANDY_MODUS lesen', ['1', 'an', 'immer', '0', 'aus', 'nie', '', undefined, 'vielleicht'].map((v) => handyForced(v)), [true, true, true, false, false, false, null, null, null]);

// ---------------------------------------------------------------- Handy-Screens: kein fester „Schau auf den TV“-Text
// Screen-Datei je Spiel aus controller/main.ts (case 'kind': … pickX → import { pickX } from './screens/datei')
const main = readFileSync(new URL('../client/controller/main.ts', import.meta.url), 'utf8');
const fileOf = new Map<string, string>();
for (const m of main.matchAll(/import \{([^}]+)\} from '\.\/screens\/(\w+)'/g)) for (const n of m[1].split(',')) fileOf.set(n.trim().replace(/^type\s+/, ''), m[2]);
const screenOf = (kind: MiniKind): string | null => {
  const i = main.indexOf(`case '${kind}':`);
  if (i < 0) return null;
  const pick = /\b(pick\w+)\(/.exec(main.slice(i, i + 400))?.[1];
  return pick ? (fileOf.get(pick) ?? null) : null;
};
const TV_TEXT = /([Aa]uf den|[Aa]uf dem|zum|am|vor dem|der) (TV|Fernseher)\b|Fernseher!|TV!|TV-Mitte/;
const offenders: string[] = [];
for (const file of new Set(HANDY_ALL.map(screenOf))) {
  if (!file) continue;
  const lines = readFileSync(new URL(`../client/controller/screens/${file}.ts`, import.meta.url), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    // Nur Text in Anführungszeichen/Backticks (Kommentare am Zeilenende zählen nicht)
    const code = t.replace(/\/\/.*$/, '');
    const strings = [...code.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
    if (!strings.some((s) => TV_TEXT.test(s))) return;
    const near = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
    if (/tvHint\(|tvBild\(|handyMode\(\)/.test(near)) return;
    offenders.push(`${file}.ts:${i + 1}`);
  });
}
eq('Handy-Spiele: TV-Hinweise nur über tvHint()/tvBild()/handyMode()', offenders, []);
eq('Jedes Handy-Spiel hat einen Screen', HANDY_ALL.filter((k) => !screenOf(k)), []);

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
process.env.HANDY_GRACE_MS = '200';
const httpServer = http.createServer();
const ioServer = new Server(httpServer);
await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
let room = new Room(ioServer, `${url}/`, url);
ioServer.on('connection', (s) => room.handle(s));
type R = { phase: string; mode: string; intro: { kind: MiniKind } | null; startSingle(kind: string): string | null; startRandom(): void; backToLobby(): void; walkActive(): boolean };
const R = () => room as unknown as R;

interface Client {
  id: string;
  s: Socket;
  meta: GameMeta | null;
  live: GameLive | null;
  toasts: string[];
}
async function join(name: string): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c: Client = { id: '', s, meta: null, live: null, toasts: [] };
  s.on('meta', (m: GameMeta) => (c.meta = m));
  s.on('state', (l: GameLive) => (c.live = l));
  s.on('toast', (t: string) => c.toasts.push(t));
  c.id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name }, (r: { playerId: string }) => ok(r.playerId))));
  return c;
}
async function tv(): Promise<Socket> {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  await new Promise<void>((ok) => s.on('connect', () => ok()));
  s.emit('host:hello');
  await sleep(60);
  return s;
}

const anna = await join('Anna'); // VIP
const ben = await join('Ben');
const cem = await join('Cem');
const dana = await join('Dana');
await sleep(60);
eq('Gleich nach dem Start noch kein Handy-Modus (TV hat Zeit)', !!anna.meta?.handy, false);
await sleep(250);
eq('Ohne TV nach der Gnadenfrist: Handy-Modus', anna.meta?.handy, true);
eq('Ohne TV kein Laufen am Turm', [R().walkActive(), anna.live?.lobby?.walk ?? false], [false, false]);

eq('Balance-Board-Spiel als Einzelspiel gesperrt', R().startSingle('skisprung'), 'Schanzen-Springen braucht den TV – im Handy-Modus nicht dabei.');
eq('… und bleibt in der Lobby', R().phase, 'lobby');
anna.s.emit('vip:start', { mode: 'party' });
anna.s.emit('vip:start', { mode: 'date', version: 'x' });
await sleep(80);
eq('Spielbrett und Story gesperrt', [R().phase, anna.toasts.filter((t) => t.includes('braucht den TV')).length], ['lobby', 2]);
anna.s.emit('vip:mode', 'party');
await sleep(60);
eq('Party-Reiter lässt sich nicht wählen', R().mode, 'arcade');

anna.s.emit('vip:arcadeVote', true);
await sleep(40);
ben.s.emit('arcade:vote', 'teppich');
cem.s.emit('arcade:vote', 'schaetz');
dana.s.emit('arcade:vote', 'smash');
await sleep(60);
eq(
  'Stimme fürs Balance-Board wird abgelehnt, TV-Bild-Spiel zählt',
  [anna.live?.arcadeVote?.votes?.[ben.id] ?? null, anna.live?.arcadeVote?.votes?.[cem.id] ?? null, anna.live?.arcadeVote?.votes?.[dana.id] ?? null, ben.toasts.length],
  [null, 'schaetz', 'smash', 1],
);

const randomKinds = new Set<MiniKind>();
for (let i = 0; i < 40; i++) {
  R().startRandom();
  if (R().intro) randomKinds.add(R().intro!.kind);
  R().backToLobby();
}
eq('Zufall nimmt nur Handy-Spiele', [...randomKinds].filter((k) => !isHandyKind(k)), []);
eq('… aber verschiedene', randomKinds.size > 5, true);

anna.s.emit('vip:start', { mode: 'turnier', playlist: 'sport' });
await sleep(80);
eq('Turnier mit Minigolf (TV-Bild am Handy) läuft', R().phase !== 'lobby', true);
R().backToLobby();
await sleep(60);
anna.s.emit('vip:start', { mode: 'turnier', playlist: 'kopf' });
await sleep(80);
eq('Turnier nur mit Handy-Spielen läuft', R().phase !== 'lobby', true);
R().backToLobby();
await sleep(60);

eq('Handy-Spiel startet', R().startSingle('schaetz'), null);
await sleep(60);
eq('… ohne vollen Stand für das TV-Bild', [anna.live?.mini?.kind ?? anna.live?.intro?.kind, 'tvMini' in (anna.live ?? {}), 'tvSame' in (anna.live ?? {})], ['schaetz', false, false]);
R().backToLobby();
await sleep(60);

// TV-Bild am Handy: Wackelturm hat eine Aufwärmrunde (echte Übungsinstanz) – schon dort kommt der volle Stand mit
// Ohne eigene Handy-Fassung ist `mini` schon der volle Stand: dann nur `tvSame` statt ihn doppelt zu schicken
type TvLive = GameLive & { tvMini?: { kind: string; state: Record<string, unknown> }; tvSame?: true };
eq('Wackelturm startet ohne TV', R().startSingle('turm'), null);
await sleep(80);
const tl = anna.live as TvLive | null;
eq('Wackelturm: voller Stand fürs TV-Bild (einmal, als tvSame)', [tl?.mini?.kind, tl?.tvSame, 'tvMini' in (tl ?? {})], ['turm', true, false]);
R().backToLobby();
await sleep(60);
// Mit Handy-Fassung (Süßigkeiten-Klau hat `phoneSnapshot()`) geht der volle Stand zusätzlich als tvMini mit
eq('Süßigkeiten-Klau startet ohne TV', R().startSingle('suess'), null);
await sleep(80);
const sl = anna.live as TvLive | null;
eq('… Handy-Fassung + voller Stand fürs TV-Bild', [sl?.tvMini?.kind, 'tvSame' in (sl ?? {})], ['suess', false]);
R().backToLobby();
await sleep(60);
eq('Bowling (Bild-Leiste) startet ohne TV', R().startSingle('bowling'), null);
await sleep(60);
anna.s.emit('vip:continue'); // Regelkarte überspringen
await sleep(80);
const bl = anna.live as TvLive | null;
eq('… mit Spielbild', [bl?.mini?.kind ?? bl?.intro?.kind, !!(bl?.tvSame || bl?.tvMini)], ['bowling', true]);
R().backToLobby();
await sleep(60);
eq('Kart startet ohne TV', R().startSingle('kart'), null);
await sleep(80);
const kl = anna.live as TvLive | null;
const karts = (kl?.mini?.state as { karts?: Record<string, { phoneView?: boolean }> } | undefined)?.karts ?? {};
eq('Kart: eigene Verfolger-Ansicht statt TV-Bild, kein Splitscreen', [kl?.mini?.kind, 'tvMini' in (kl ?? {}), karts[anna.id]?.phoneView], ['kart', false, true]);
R().backToLobby();
await sleep(60);

// TV kommt → sofort aus; TV geht → erst nach der Gnadenfrist wieder an; kurzer Wackler schaltet nicht um
const t1 = await tv();
eq('TV verbunden: Handy-Modus sofort aus', !!anna.meta?.handy, false);
eq('… Feld fehlt ganz im meta', anna.meta && 'handy' in anna.meta, false);
eq('Mit TV wieder Laufen am Turm', R().walkActive(), true);
eq('Mit TV ist das TV-Spiel erlaubt', R().startSingle('kart'), null);
R().backToLobby();
eq('Mit TV: Wackelturm startet', R().startSingle('turm'), null);
await sleep(80);
eq('… ohne vollen Stand an die Handys (den zeigt der TV)', [anna.live?.mini?.kind, 'tvMini' in (anna.live ?? {})], ['turm', false]);
R().backToLobby();
anna.s.emit('vip:mode', 'party');
await sleep(60);
eq('Mit TV darf der Party-Reiter', R().mode, 'party');
t1.disconnect();
await sleep(80);
eq('TV weg: in der Gnadenfrist noch kein Handy-Modus', !!anna.meta?.handy, false);
const t2 = await tv();
await sleep(250);
eq('TV lädt neu (kommt in der Frist zurück): bleibt aus', !!anna.meta?.handy, false);
t2.disconnect();
await sleep(320);
eq('TV endgültig weg: Handy-Modus', anna.meta?.handy, true);
eq('Party-Reiter springt zurück auf Arcade', R().mode, 'arcade');
const t3 = await tv();
const t4 = await tv();
t3.disconnect();
await sleep(320);
eq('Zwei TVs, einer geht: kein Handy-Modus', !!anna.meta?.handy, false);
t4.disconnect();
await sleep(320);
eq('Letzter TV weg: Handy-Modus', anna.meta?.handy, true);

// Erzwungen per Umgebungsvariable
process.env.HANDY_MODUS = '1';
room = new Room(ioServer, `${url}/`, url);
const t5 = await tv();
const eva = await join('Eva');
await sleep(80);
eq('HANDY_MODUS=1: an, auch mit TV', eva.meta?.handy, true);
process.env.HANDY_MODUS = '0';
room = new Room(ioServer, `${url}/`, url);
const fritz = await join('Fritz');
await sleep(320);
eq('HANDY_MODUS=0: aus, auch ohne TV', !!fritz.meta?.handy, false);
delete process.env.HANDY_MODUS;

for (const c of [anna, ben, cem, dana, eva, fritz]) c.s.disconnect();
t5.disconnect();
ioServer.close();
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
