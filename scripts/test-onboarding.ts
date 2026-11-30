import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameLive, GameMeta } from '../shared/types';
import { Room } from '../server/room';
import {
  ButtonDrill,
  HOLD_MS,
  ONB_NEW,
  ONB_STATIONS,
  SHAKE_GAP_MS,
  SHAKE_NEED,
  STICK_SECTORS,
  ShakeCounter,
  StickCircle,
  TiltTask,
  onbAutoStart,
  onbNewDevice,
  stickSector,
  tiltSide,
  zoomInfo,
} from '../shared/onboarding';

/**
 * Tests ohne Browser für die Handy-Übung neuer Gäste (Onboarding): `npm run test:onboarding`
 * Rechenregeln der Stationen (`shared/onboarding.ts`: Auto-Start, Stick-Richtungen, tippen/halten, kippen, schütteln,
 * Zoom-Check) und im echten Raum über Socket.IO das Flag „übt noch“ (`player:onboarding` → `PlayerPublic.onboarding`):
 * an/aus, nur in der Lobby, nicht für Bots/Unbekannte, weg beim Trennen und beim Spielstart, Spielstart wartet nicht.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Stationen + Auto-Start
eq('Stationen in fester Reihenfolge', ONB_STATIONS.map((s) => s.id), ['stick', 'knopf', 'sensor', 'quer', 'fertig']);
eq('Neues Gerät (nichts gespeichert)', onbNewDevice({ flag: null, name: null, playerId: null }), true);
eq('Gerät hat schon mitgespielt (Name gespeichert): kein neues Gerät', onbNewDevice({ flag: null, name: 'Marlon', playerId: 'x' }), false);
eq('Nur Spieler-ID gespeichert: auch nicht neu', onbNewDevice({ flag: null, name: null, playerId: 'x' }), false);
eq('Schon markiert: nicht nochmal neu', onbNewDevice({ flag: 'later', name: null, playerId: null }), false);
const auto = (flag: string | null, extra: Partial<{ storageOk: boolean; webdriver: boolean; forced: boolean }> = {}) =>
  onbAutoStart({ flag, storageOk: true, webdriver: false, forced: false, ...extra });
eq('Neues Gerät (Schlüssel „new“): startet von selbst', auto(ONB_NEW), true);
eq('Altes Gerät ohne Schlüssel: nicht ungefragt', auto(null), false);
eq('Schon durchgespielt: nicht', auto('done'), false);
eq('„Später“ gedrückt: nicht', auto('later'), false);
eq('Speicher gesperrt: nicht (sonst bei jedem Laden)', auto(ONB_NEW, { storageOk: false }), false);
eq('Automatisierter Browser: nicht', auto(ONB_NEW, { webdriver: true }), false);
eq('…außer mit ?onboarding', auto('done', { webdriver: true, forced: true }), true);

// ---------------------------------------------------------------- Stick
eq('Sektor rechts', stickSector(1, 0), 0);
eq('Sektor unten (y nach unten)', stickSector(0, 1), 2);
eq('Sektor links', stickSector(-1, 0), 4);
eq('Sektor oben', stickSector(0, -1), 6);
eq('Sektor schräg oben rechts', stickSector(0.7, -0.7), 7);
eq('Zu wenig Ausschlag zählt nicht', stickSector(0.3, 0.2), null);
eq('NaN zählt nicht', stickSector(Number.NaN, 0), null);
{
  const c = new StickCircle();
  const got: (number | null)[] = [];
  // Einmal im Kreis (in 30°-Schritten, also auch zwischen den Sektoren)
  for (let a = 0; a < 360; a += 30) got.push(c.add(Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)));
  eq('Kreis in 30°-Schritten erreicht alle 8 Richtungen', [c.seen.size, c.done], [STICK_SECTORS, true]);
  eq('Jede Richtung meldet sich nur einmal', got.filter((s) => s !== null).length, STICK_SECTORS);
  const half = new StickCircle();
  for (let a = 0; a <= 180; a += 15) half.add(Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180));
  eq('Halbkreis reicht nicht', [half.seen.size, half.done], [5, false]);
  const flick = new StickCircle();
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]]) flick.add(x, y);
  eq('Alle Richtungen angetippt (Reihenfolge egal) zählt auch', flick.done, true);
}

// ---------------------------------------------------------------- Knopf: tippen, tippen, halten
{
  const d = new ButtonDrill();
  d.down(0);
  d.up(50);
  d.down(200);
  d.up(260);
  eq('Zwei Tipper → jetzt halten', d.step, 2);
  d.down(400);
  eq('Halten: Balken wächst', d.hold(400 + HOLD_MS / 2), 0.5);
  d.up(400 + HOLD_MS / 2);
  eq('Zu früh losgelassen → nochmal halten', [d.step, d.done], [2, false]);
  d.down(2000);
  eq('Lange genug gehalten → geschafft', [d.hold(2000 + HOLD_MS), d.done], [1, true]);
  const e = new ButtonDrill();
  e.down(0);
  e.down(10);
  eq('Zweiter Tipper lange gehalten zählt nicht als Halten', [e.hold(5000), e.done], [0, false]);
  e.up(5000);
  eq('…auch beim Loslassen nicht', e.done, false);
  e.down(6000);
  e.up(6000 + HOLD_MS + 1);
  eq('Halten über das Loslassen erkannt (ohne Zwischen-Abfrage)', e.done, true);
}

// ---------------------------------------------------------------- Sensor
eq('Kippen: links / mitte / rechts', [tiltSide(-30), tiltSide(5), tiltSide(25)], [-1, 0, 1]);
{
  const t = new TiltTask();
  eq('Kippen links meldet sich einmal', [t.add(-25), t.add(-40)], [-1, null]);
  eq('Mitte zählt nicht', [t.add(3), t.done], [null, false]);
  eq('Rechts → fertig', [t.add(30), t.done], [1, true]);
  const s = new ShakeCounter();
  eq('Leichtes Wackeln zählt nicht', s.add(4, 0), false);
  eq('Kräftiger Ausschlag zählt', s.add(12, 100), true);
  eq('Prellen direkt danach zählt nicht', s.add(12, 100 + SHAKE_GAP_MS - 1), false);
  for (let i = 1; i < SHAKE_NEED; i++) s.add(12, 100 + i * 200);
  eq(`${SHAKE_NEED} Ausschläge → fertig`, [s.count, s.done], [SHAKE_NEED, true]);
}

// ---------------------------------------------------------------- Zoom-Check
eq('iPhone 100 %', zoomInfo({ screenW: 390, screenH: 844, innerW: 390, vvScale: 1, portrait: true }), { page: 1, pinch: 1, off: false });
eq('Safari aA 125 %', zoomInfo({ screenW: 390, screenH: 844, innerW: 312, vvScale: 1, portrait: true }), { page: 1.25, pinch: 1, off: true });
eq('Android Zoom 150 %', zoomInfo({ screenW: 412, screenH: 915, innerW: 275, vvScale: 1, portrait: true }).off, true);
eq('Kleiner gezoomt (80 %) fällt auch auf', zoomInfo({ screenW: 390, screenH: 844, innerW: 488, vvScale: 1, portrait: true }).off, true);
eq('Finger-Zoom', zoomInfo({ screenW: 390, screenH: 844, innerW: 390, vvScale: 1.6, portrait: true }), { page: 1, pinch: 1.6, off: true });
eq('Quer: Seitenzoom nicht messbar, nur Finger-Zoom', zoomInfo({ screenW: 390, screenH: 844, innerW: 700, vvScale: 1, portrait: false }).off, false);
eq('Android quer (screen tauscht die Seiten) hochkant gemessen', zoomInfo({ screenW: 915, screenH: 412, innerW: 412, vvScale: 1, portrait: true }).off, false);

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
const httpServer = http.createServer();
const ioServer = new Server(httpServer);
await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
const room = new Room(ioServer, `${url}/`, url);
ioServer.on('connection', (s) => room.handle(s));
const R = room as unknown as { phase: string; startSingle(kind: string): string | null; backToLobby(): void };

interface Client {
  id: string;
  s: Socket;
  meta: GameMeta | null;
  phase: string;
  live: GameLive | null;
}
async function join(name: string, extra: Record<string, unknown> = {}): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c: Client = { id: '', s, meta: null, phase: '', live: null };
  s.on('meta', (m: GameMeta) => (c.meta = m));
  s.on('state', (l: GameLive) => ((c.live = l), (c.phase = l.phase)));
  c.id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name, ...extra }, (r: { playerId: string }) => ok(r.playerId))));
  return c;
}
/** Wer laut der Spielerliste von `c` gerade übt (Namen) */
const learners = (c: Client) => (c.meta?.players ?? []).filter((p) => p.onboarding).map((p) => p.name);

const anna = await join('Anna');
const ben = await join('Ben');
const bot = await join('Bot Lena', { bot: true });
await sleep(100);
eq('Anfangs übt niemand', learners(anna), []);
ben.s.emit('player:onboarding', true);
await sleep(80);
eq('Ben übt → alle sehen es', [learners(anna), learners(ben)], [['Ben'], ['Ben']]);
ben.s.emit('player:onboarding', 'ja');
await sleep(60);
eq('Nur echtes true schaltet an (sonst aus)', learners(anna), []);
ben.s.emit('player:onboarding', true);
bot.s.emit('player:onboarding', true);
await sleep(80);
eq('Bots üben nie', learners(anna), ['Ben']);
const lurker = io(url, { transports: ['websocket'], forceNew: true });
await new Promise<void>((ok) => lurker.on('connect', () => ok()));
lurker.emit('player:onboarding', true);
await sleep(60);
eq('Nicht beigetretene Verbindung ändert nichts', learners(anna), ['Ben']);
lurker.disconnect();
ben.s.emit('player:onboarding', false);
await sleep(60);
eq('Ben fertig → Flag weg', learners(anna), []);

// Trennen
ben.s.emit('player:onboarding', true);
await sleep(60);
ben.s.disconnect();
await sleep(150);
eq('Handy weg → kein „übt noch“ mehr (offline zählt)', [learners(anna), anna.meta?.players.find((p) => p.name === 'Ben')?.connected], [[], false]);
const ben2 = await join('Ben', { playerId: ben.id });
await sleep(100);
eq('Wieder da: Flag bleibt aus, bis das Handy es neu setzt', [ben2.id === ben.id, learners(anna)], [true, []]);
ben2.s.emit('player:onboarding', true);
await sleep(60);
eq('Nach dem Wiederverbinden neu gesetzt', learners(anna), ['Ben']);

// Spielstart wartet nicht
const err = R.startSingle('sprint');
await sleep(120);
eq('VIP startet ein Spiel, obwohl Ben noch übt', [err ?? null, anna.phase !== 'lobby'], [null, true]);
eq('Im Spiel zeigt niemand „übt noch“', learners(anna), []);
const inGame = anna.live?.intro?.ids ?? anna.live?.inGame ?? [];
eq('Ben spielt ganz normal mit', inGame.includes(ben2.id), true);
ben2.s.emit('player:onboarding', true);
await sleep(60);
eq('Außerhalb der Lobby wird das Flag nicht angenommen', learners(anna), []);
R.backToLobby();
await sleep(100);
eq('Zurück in der Lobby: kein altes Flag', [anna.phase, learners(anna)], ['lobby', []]);
ben2.s.emit('player:onboarding', true);
await sleep(60);
eq('In der neuen Lobby wieder möglich', learners(anna), ['Ben']);

for (const c of [anna, ben2, bot]) c.s.disconnect();
ioServer.close();
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
