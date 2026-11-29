import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameLive, ResultsState } from '../shared/types';
import { Room } from '../server/room';
import { POSE_HOLD_MS, type StageCandidate, WINNER_STAGE_MAX, WinnerStage, stageWinners } from '../server/winnerStage';

/**
 * Tests ohne Browser für die Siegerbühne im Ergebnis: `npm run test:siegerbuehne`
 * Wer auf die Bühne darf (Platz 1, Gleichstand, Obergrenze, Menschen zuerst, keine Bühne bei Koop/Date/Trinkrunde),
 * Hocke halten/tippen/Nachschub/Loslassen, und im echten Raum über Socket.IO: nur Sieger in Phase `results`,
 * Zustand im `state`, aufstehen bei Verbindungsverlust und ohne Nachschub, zurückgesetzt nach dem Ergebnis.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Wer darf auf die Bühne?
const human = (connected = true): StageCandidate => ({ connected });
const bot: StageCandidate = { connected: true, isBot: true };
const players = new Map<string, StageCandidate>([
  ['a', human()],
  ['b', human()],
  ['c', bot],
  ['d', human()],
  ['e', human(false)],
  ['f', human()],
  ['x', { connected: true, removed: true }],
]);
const res = (places: [string, number][], extra: Partial<ResultsState> = {}): ResultsState => ({
  title: 'Test',
  subtitle: '',
  rows: places.map(([playerId, place]) => ({ playerId, place, detail: '', coins: 0 })),
  final: false,
  ...extra,
});

eq('Ein Sieger', stageWinners(res([['a', 1], ['b', 2], ['c', 3]]), players), ['a']);
eq('Gleichstand an der Spitze: beide', stageWinners(res([['a', 1], ['b', 1], ['c', 3]]), players), ['a', 'b']);
eq('Alle auf Platz 1 (Gemeinschaftsspiel / kompletter Gleichstand): keine Bühne', stageWinners(res([['a', 1], ['b', 1]]), players), []);
eq('Date Night (Herzen): keine Bühne', stageWinners(res([['a', 1], ['b', 2]], { hearts: 3, maxHearts: 5 }), players), []);
eq('Trinkrunde: keine Bühne', stageWinners(res([['a', 1], ['b', 2]], { sips: { a: 4, b: 1 } }), players, { drinkRun: true }), []);
eq('Trinkspiel als Einzelspiel (wenigste Schlücke = Platz 1): Bühne', stageWinners(res([['b', 1], ['a', 2]], { sips: { a: 4, b: 1 } }), players), ['b']);
eq('Entfernte/unbekannte Spieler fehlen', stageWinners(res([['x', 1], ['zz', 1], ['a', 1], ['b', 2]]), players), ['a']);
eq('Endstand (Podest) mit einem Sieger', stageWinners(res([['d', 1], ['a', 2], ['b', 3]], { final: true }), players), ['d']);
const big = stageWinners(res([['c', 1], ['e', 1], ['a', 1], ['b', 1], ['d', 1], ['f', 1], ['x', 2]]), players);
eq(`Großes Sieger-Team: höchstens ${WINNER_STAGE_MAX}, verbundene Menschen zuerst`, big, ['a', 'b', 'd', 'f']);
eq('Nur Bots/Offline gewonnen: die stehen trotzdem oben', stageWinners(res([['c', 1], ['e', 1], ['a', 2]]), players), ['c', 'e']);

// ---------------------------------------------------------------- Hocke
const st = new WinnerStage();
const r1 = res([['a', 1], ['b', 2]]);
st.sync(r1, () => ['a']);
eq('Zustand nach dem Besetzen', st.state(), { ids: ['a'], down: [], squats: {} });
eq('Nicht-Sieger darf nicht hocken', st.pose('b', true, 0), false);
eq('Sieger geht in die Hocke', [st.pose('a', true, 0), st.state()?.down, st.state()?.squats], [true, ['a'], { a: 1 }]);
eq('Nachschub beim Halten zählt nicht neu', [st.pose('a', true, 250), st.state()?.squats.a], [false, 1]);
eq('Mit Nachschub bleibt er unten', [st.sweep(250 + POSE_HOLD_MS - 1), st.state()?.down], [false, ['a']]);
eq('Loslassen', [st.pose('a', false, 300), st.state()?.down], [true, []]);
eq('Doppelt loslassen ändert nichts', st.pose('a', false, 310), false);
for (let i = 0; i < 5; i++) {
  st.pose('a', true, 400 + i * 100);
  st.pose('a', false, 440 + i * 100);
}
eq('Schnell tippen: jedes Runtergehen zählt', st.state()?.squats.a, 6);
st.pose('a', true, 2000);
eq('Ohne Nachschub nach 700 ms wieder aufstehen', [st.sweep(2000 + POSE_HOLD_MS - 1), st.sweep(2000 + POSE_HOLD_MS), st.state()?.down], [false, true, []]);
st.pose('a', true, 3000);
eq('Verbindung weg → aufstehen', [st.release('a'), st.state()?.down], [true, []]);
st.sync(r1, () => ['b']);
eq('Dasselbe Ergebnis: Bühne bleibt wie sie ist', st.state()?.ids, ['a']);
st.sync(res([['b', 1], ['a', 2]]), () => ['b']);
eq('Neues Ergebnis: neu besetzt, Zähler auf null', st.state(), { ids: ['b'], down: [], squats: {} });
st.clear();
eq('Nach dem Ergebnis: keine Bühne', [st.state(), st.pose('b', true)], [null, false]);
st.sync(res([['a', 1], ['b', 1]]), () => []);
eq('Ohne Sieger: kein Zustand', st.state(), null);

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
const httpServer = http.createServer();
const ioServer = new Server(httpServer);
await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
const room = new Room(ioServer, `${url}/`, url);
ioServer.on('connection', (s) => room.handle(s));
// Private Felder nur für den Test: ein Ergebnis direkt setzen (statt ein ganzes Minispiel zu spielen)
const R = room as unknown as { results: ResultsState | null; phase: string; drinkRun: unknown; changed(): void; backToLobby(): void };

interface Client {
  id: string;
  s: Socket;
  live: GameLive | null;
}
async function join(name: string): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c: Client = { id: '', s, live: null };
  s.on('state', (l: GameLive) => (c.live = l));
  c.id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name }, (r: { playerId: string }) => ok(r.playerId))));
  return c;
}
const anna = await join('Anna');
const ben = await join('Ben');
const cleo = await join('Cleo');
await sleep(100);
const show = (r: ResultsState) => {
  R.results = r;
  R.phase = 'results';
  R.changed();
};
const stage = () => ben.live?.winnerStage ?? null;

show(res([[anna.id, 1], [ben.id, 2], [cleo.id, 3]]));
await sleep(80);
eq('Raum: Bühne im state mit dem Sieger', stage()?.ids, [anna.id]);
ben.s.emit('results:pose', { down: true });
await sleep(80);
eq('Raum: Nicht-Sieger wird ignoriert', stage()?.down, []);
anna.s.emit('results:pose', { down: true });
await sleep(60);
eq('Raum: Sieger hockt – sofort bei den anderen', stage()?.down, [anna.id]);
anna.s.emit('results:pose', { down: false });
await sleep(60);
eq('Raum: aufgestanden', [stage()?.down, stage()?.squats[anna.id]], [[], 1]);
anna.s.emit('results:pose', { down: true });
anna.s.emit('results:pose', { down: false });
await sleep(60);
eq('Raum: Tipp zwischen zwei Sendungen kommt über den Zähler an', [stage()?.down, stage()?.squats[anna.id]], [[], 2]);
anna.s.emit('results:pose', { down: true });
await sleep(POSE_HOLD_MS + 250);
eq('Raum: ohne Nachschub nach ~700 ms wieder oben', stage()?.down, []);
anna.s.emit('results:pose', { down: true });
await sleep(60);
anna.s.disconnect();
await sleep(150);
eq('Raum: Handy weg beim Halten → aufstehen', stage()?.down, []);
R.backToLobby();
await sleep(80);
eq('Raum: nach dem Ergebnis keine Bühne mehr', ben.live?.winnerStage ?? null, null);
cleo.s.emit('results:pose', { down: true });
await sleep(60);
eq('Raum: in der Lobby wird nichts angenommen', ben.live?.winnerStage ?? null, null);
show(res([[ben.id, 1], [cleo.id, 2]], { hearts: 4, maxHearts: 5 }));
await sleep(80);
eq('Raum: Date Night (Herzen) ohne Bühne', ben.live?.winnerStage ?? null, null);
R.drinkRun = { totals: {}, last: null, rounds: 1 };
show(res([[ben.id, 1], [cleo.id, 2]], { sips: { [ben.id]: 3, [cleo.id]: 0 } }));
await sleep(80);
eq('Raum: Trinkrunde ohne Bühne', ben.live?.winnerStage ?? null, null);
R.drinkRun = null;
show(res([[cleo.id, 1], [ben.id, 2]]));
await sleep(80);
eq('Raum: neues Ergebnis → neuer Sieger, Zähler leer', [stage()?.ids, stage()?.squats], [[cleo.id], {}]);

for (const c of [ben, cleo]) c.s.disconnect();
ioServer.close();
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
