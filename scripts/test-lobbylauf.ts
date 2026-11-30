import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameLive, MiniKind } from '../shared/types';
import { ARCADE_KINDS } from '../shared/games';
import { LOBBY, LOBBY_CABINET_X, lobbySlots, lobbyZone } from '../shared/lobby';
import { LobbyHall } from '../server/lobbyHall';
import { Room } from '../server/room';

/**
 * Tests ohne Browser für die Lobby-Figuren in der Arcade-Halle: `npm run test:lobbylauf`
 * Bewegung mit Stick (Tempo, Wände, Stick ohne Nachschub), Startreihe, Schubsen, Hüpfer, Automaten (blättern nur frei,
 * 🪙 umschalten, Wunsch aus der Liste), Stimme erst nach kurzem Stehen vor dem Automaten, Wegfall beim Weggehen und
 * offline, Liste hat Vorrang, Abstimmung aus/an – und im echten Raum über Socket.IO inkl. „der VIP entscheidet“.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const yes = (name: string, cond: boolean, info = '') => eq(name + (cond || !info ? '' : ` (${info})`), cond, true);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Geometrie
const slots12 = lobbySlots(12);
yes('Startreihe (12): alle im Lauf-Bereich', slots12.every((s) => s.x >= LOBBY.X_MIN && s.x <= LOBBY.X_MAX && s.y >= LOBBY.Y_MIN && s.y <= LOBBY.Y_MAX));
yes('Startreihe: nie in einer Automaten-Zone', [1, 3, 6, 7, 12].every((n) => lobbySlots(n).every((s) => lobbyZone(s.x, s.y) < 0)));
yes('Startreihe (12): Zickzack, Abstand ≥ 24 px', slots12.every((s, i) => i === 0 || s.x - slots12[i - 1].x >= 24) && slots12[0].y !== slots12[1].y);
eq('Zone: direkt vor Automat 3', lobbyZone(LOBBY_CABINET_X[2], LOBBY.ZONE_Y), 2);
eq('Zone: im Gang davor keine', lobbyZone(LOBBY_CABINET_X[2], LOBBY.ZONE_Y + 1), -1);
eq('Zone: zwischen zwei Automaten keine', lobbyZone((LOBBY_CABINET_X[2] + LOBBY_CABINET_X[3]) / 2, LOBBY.Y_MIN), -1);

// ---------------------------------------------------------------- Halle mit virtueller Uhr
let now = 1_000_000;
const hall = new LobbyHall({ reviewed: () => ['kart', 'sumo'] });
const run = (ms: number, each?: () => void) => {
  for (let t = 0; t < ms; t += LOBBY.TICK_MS) {
    now += LOBBY.TICK_MS;
    each?.();
    hall.step(now);
  }
};
/** Stick gedrückt halten (Handy wiederholt alle 250 ms) */
const hold = (id: string, x: number, y: number, ms: number) => {
  let last = -Infinity;
  run(ms, () => {
    if (now - last >= 250) {
      hall.input(id, x, y, now);
      last = now;
    }
  });
};
/** Wie ein Daumen: Stick in Richtung Ziel, bis die Figur da ist, dann loslassen */
const walkTo = (id: string, tx: number, ty: number, maxMs = 8000) => {
  for (let t = 0; t < maxMs; t += LOBBY.TICK_MS) {
    const p = hall.posOf(id)!;
    const dx = (tx - p.x) / 30;
    const dy = (ty - p.y) / 8;
    const m = Math.hypot(dx, dy);
    if (Math.hypot(tx - p.x, ty - p.y) < 1) break;
    hall.input(id, m > 1 ? dx / m : dx, m > 1 ? dy / m : dy, now);
    now += LOBBY.TICK_MS;
    hall.step(now);
  }
  hall.input(id, 0, 0, now);
  run(300);
};
const fig = (id: string) => hall.snapshot(true).walk!.figs[id];

yes('Sechs verschiedene Spiele auf den Automaten', new Set(hall.cabs).size === 6 && hall.cabs.every((k) => ARCADE_KINDS.includes(k)));
eq('Getestete Spiele zuerst auf die Automaten', hall.cabs.filter((k) => k === 'kart' || k === 'sumo').length, 2);
hall.sync([{ id: 'a', connected: true }], now);
eq('Neuer Spieler steht auf seinem Platz in der Startreihe', hall.posOf('a'), lobbySlots(1)[0]);
eq('Snapshot kompakt: [x, y, Blick, Automat, Hüpfer, läuft]', fig('a'), [lobbySlots(1)[0].x, LOBBY.ROW_Y, 1, -1, 0, 0]);
eq('Ohne Laufen kein Snapshot der Figuren', hall.snapshot(false).walk, null);

// Bewegung + Wände
const x0 = hall.posOf('a')!.x;
hold('a', 1, 0, 1000);
const moved = hall.posOf('a')!.x - x0;
yes('1 s Stick rechts: ~80 px weit (Beschleunigung eingerechnet)', moved > 68 && moved <= 80, `${moved.toFixed(1)} px`);
eq('Blick nach rechts, läuft', [fig('a')[2], fig('a')[5]], [1, 1]);
hold('a', 1, 0, 6000);
eq('Rechte Wand hält', hall.posOf('a')!.x, LOBBY.X_MAX);
hold('a', -1, 0, 8000);
eq('Linke Wand hält (nie in den QR-Automaten)', hall.posOf('a')!.x, LOBBY.X_MIN);
eq('Blick nach links', fig('a')[2], -1);
hold('a', 0, -1, 1500);
eq('Hinten: höchstens bis an die Automaten', hall.posOf('a')!.y, LOBBY.Y_MIN);
hold('a', 0, 1, 1500);
eq('Vorne: höchstens bis an die Tafel', hall.posOf('a')!.y, LOBBY.Y_MAX);
hall.input('a', 1, 0, now);
run(LOBBY.STICK_STALE_MS + 600);
const xs = hall.posOf('a')!.x;
run(500);
eq('Stick ohne Nachschub → bleibt stehen (Handy weg)', [hall.posOf('a')!.x, fig('a')[5]], [xs, 0]);
hall.input('a', 9, 9, now);
run(100);
yes('Riesenwerte vom Handy werden gekappt', hall.posOf('a')!.x - xs <= LOBBY.SPEED_X * 0.15 + 0.5);
hall.input('a', 0, 0, now);
run(300);

// Automat: Stimme erst nach kurzem Stehen
const votes = new Map<string, MiniKind>();
const fitsAll = () => true;
walkTo('a', LOBBY_CABINET_X[2] - 10, LOBBY.Y_MAX);
hall.applyVotes(votes, fitsAll);
eq('Im Gang vor dem Automaten: keine Stimme', [hall.atOf('a'), votes.get('a') ?? null], [-1, null]);
// Vorbeilaufen hinten an den Automaten (kein Stehenbleiben): von ganz links an drei Automaten vorbei
walkTo('a', LOBBY.X_MIN, LOBBY.Y_MIN);
hall.input('a', 1, 0, now);
let passAt = -1;
run(1800, () => {
  hall.input('a', 1, 0, now);
  passAt = Math.max(passAt, hall.atOf('a'));
  hall.applyVotes(votes, fitsAll);
});
hall.input('a', 0, 0, now);
run(50);
eq('Hinten an den Automaten vorbeilaufen zählt nicht', [passAt, votes.size], [-1, 0]);
walkTo('a', LOBBY_CABINET_X[2], LOBBY.Y_MIN);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(votes, fitsAll);
eq('Vor Automat 3 stehen = Stimme für sein Spiel', [hall.atOf('a'), votes.get('a')], [2, hall.cabs[2]]);
eq('Snapshot zeigt den Automaten', fig('a')[3], 2);
eq('Rampenlicht springt zum Automaten', hall.spot, 2);
const k2 = hall.cabs[2];
let rot = 0;
for (let i = 0; i < 20; i++) {
  now += LOBBY.SPOT_MS + 10;
  if (hall.rotate(now)) rot++;
}
eq('Besetzter Automat blättert nicht weiter (Rampenlicht wandert trotzdem)', [hall.cabs[2], rot >= 18], [k2, true]);
const shownBefore = [...hall.cabs];
now += 1000;
yes('🪙 schaltet den eigenen Automaten um', hall.switchCab('a', now) && hall.cabs[2] !== k2 && hall.cabs.filter((k, i) => i !== 2).every((k, i) => k === shownBefore.filter((_, j) => j !== 2)[i]));
eq('… ohne Dubletten auf den anderen Automaten', new Set(hall.cabs).size, 6);
eq('🪙 nicht im Dauerfeuer', hall.switchCab('a', now + 10), false);
hall.applyVotes(votes, fitsAll);
eq('Stimme wandert mit dem neuen Spiel mit', votes.get('a'), hall.cabs[2]);
walkTo('a', LOBBY_CABINET_X[2], LOBBY.Y_MAX);
hall.applyVotes(votes, fitsAll);
eq('Weggehen nimmt die Stimme zurück', [hall.atOf('a'), votes.has('a')], [-1, false]);

// Liste hat Vorrang
walkTo('a', LOBBY_CABINET_X[4], LOBBY.Y_MIN);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(votes, fitsAll);
eq('Wieder hingestellt: Stimme', votes.get('a'), hall.cabs[4]);
const listKind = ARCADE_KINDS.find((k) => !hall.cabs.includes(k))!;
votes.set('a', listKind);
hall.noteListVote('a');
run(200);
hall.applyVotes(votes, fitsAll);
eq('Stimme aus der Liste wird vom Automaten nicht überschrieben', votes.get('a'), listKind);
walkTo('a', LOBBY_CABINET_X[4], LOBBY.Y_MAX);
hall.applyVotes(votes, fitsAll);
eq('… und bleibt beim Weggehen', votes.get('a'), listKind);
votes.clear();

// Abstimmung aus / passt nicht
walkTo('a', LOBBY_CABINET_X[1], LOBBY.Y_MIN);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(null, fitsAll);
const later = new Map<string, MiniKind>();
hall.applyVotes(later, () => false);
eq('Abstimmung aus oder Spiel passt nicht: keine Stimme', later.size, 0);
hall.applyVotes(later, fitsAll);
eq('Abstimmung geht auf, man steht noch da: Stimme kommt', later.get('a'), hall.cabs[1]);
hall.forgetVotes();
const reopened = new Map<string, MiniKind>();
hall.applyVotes(reopened, fitsAll);
eq('Abstimmung neu (z. B. Modus gewechselt): wer davorsteht, stimmt neu', reopened.get('a'), hall.cabs[1]);

// Offline
hall.sync([{ id: 'a', connected: false }], now);
run(100);
hall.applyVotes(reopened, fitsAll);
eq('Offline: kein Automat, Stimme weg, Figur bleibt (grau) stehen', [hall.atOf('a'), reopened.has('a'), !!fig('a')], [-1, false, true]);
eq('Offline: Stick wird ignoriert', hall.input('a', 1, 0, now), false);
hall.sync([{ id: 'a', connected: true }], now);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(reopened, fitsAll);
eq('Zurück und immer noch davor: Stimme wieder da', reopened.get('a'), hall.cabs[1]);

// Mehrere Spieler: Startreihe rückt, Schubsen, Hüpfer
hall.sync(['a', 'b', 'c', 'd'].map((id) => ({ id, connected: true })), now);
run(4000);
const s4 = lobbySlots(4);
yes('Neue stehen in der Startreihe, die Reihe rückt zusammen', ['b', 'c', 'd'].every((id, i) => Math.abs(hall.posOf(id)!.x - s4[i + 1].x) < 1 && Math.abs(hall.posOf(id)!.y - s4[i + 1].y) < 1));
eq('Wer schon gelaufen ist, bleibt, wo er ist', hall.atOf('a'), 1);
const pb = hall.posOf('b')!;
walkTo('c', pb.x + 2, pb.y);
run(1500);
const gap = Math.hypot((hall.posOf('c')!.x - hall.posOf('b')!.x) / LOBBY.BODY_RX, (hall.posOf('c')!.y - hall.posOf('b')!.y) / LOBBY.BODY_RY);
yes('Ineinander gelaufen: sanft auseinandergeschoben', gap > 1.8, `Abstand ${gap.toFixed(2)}`);
yes('Startreihe (nicht gelaufen) geht danach zurück auf den Platz', Math.abs(hall.posOf('b')!.x - s4[1].x) < 1);
const pd = hall.posOf('d')!;
walkTo('c', pd.x - 8, pd.y);
const before = hall.posOf('d')!.x;
eq('HÜPFEN', [hall.hop('c', now), fig('c')[4]], [true, 1]);
eq('In der Luft nicht nochmal', hall.hop('c', now + 100), false);
let maxShove = 0;
run(LOBBY.HOP_MS + 400, () => (maxShove = Math.max(maxShove, hall.posOf('d')!.x - before)));
yes('Landung schubst den Nachbarn leicht weg', maxShove > 3 && maxShove < 15, `${maxShove.toFixed(1)} px`);
const featureKind = ARCADE_KINDS.find((k) => !hall.cabs.includes(k))!;
hall.feature(featureKind, now);
yes('Wunsch aus der Liste: ein freier Automat zeigt das Spiel', hall.cabs.includes(featureKind) && hall.cabs[1] !== featureKind && hall.spot === hall.cabs.indexOf(featureKind));
const leaving = new Map<string, MiniKind>([['b', listKind]]);
hall.forgetVotes();
hall.applyVotes(leaving, fitsAll);
yes('(a steht noch vor seinem Automaten und stimmt)', leaving.get('a') === hall.cabs[1]);
hall.reset(leaving);
eq('Lobby verlassen: keine Figuren mehr, Stimmen vom Davorstehen weg, Listen-Stimmen bleiben', [Object.keys(hall.snapshot(true).walk!.figs).length, [...leaving.keys()]], [0, ['b']]);

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
const httpServer = http.createServer();
const ioServer = new Server(httpServer);
await new Promise<void>((r) => httpServer.listen(0, '127.0.0.1', () => r()));
const url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
const room = new Room(ioServer, `${url}/`, url);
ioServer.on('connection', (s) => room.handle(s));

interface Client {
  id: string;
  s: Socket;
  live: GameLive | null;
}
async function join(name: string, playerId?: string): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c: Client = { id: '', s, live: null };
  s.on('state', (l: GameLive) => (c.live = l));
  c.id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name, playerId }, (r: { playerId: string }) => ok(r.playerId))));
  return c;
}
const anna = await join('Anna');
const ben = await join('Ben');
const cleo = await join('Cleo');
await sleep(200);
const figOf = (c: Client, id: string) => c.live?.lobby?.walk?.figs[id];
yes('Raum: Lobby-Halle im state, Arcade = Laufen an, alle drei Figuren', !!anna.live?.lobby?.walk && [anna, ben, cleo].every((c) => !!figOf(anna, c.id)));
/** Wie ein Handy: Stick Richtung Ziel (gedrosselt), dann loslassen */
async function steer(c: Client, tx: number, ty: number, maxMs = 7000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    const f = figOf(c, c.id);
    if (f && Math.hypot(tx - f[0], ty - f[1]) < 1.2) break;
    if (f) {
      const dx = (tx - f[0]) / 30;
      const dy = (ty - f[1]) / 8;
      const m = Math.hypot(dx, dy);
      c.s.emit('lobby:move', { x: m > 1 ? dx / m : dx, y: m > 1 ? dy / m : dy });
    }
    await sleep(60);
  }
  c.s.emit('lobby:move', { x: 0, y: 0 });
  await sleep(150);
}
const benStart = figOf(anna, ben.id)!;
const cab = LOBBY_CABINET_X.reduce((best, x, i) => (Math.abs(x - benStart[0]) < Math.abs(LOBBY_CABINET_X[best] - benStart[0]) ? i : best), 0);
anna.s.emit('vip:arcadeVote', true);
await steer(ben, LOBBY_CABINET_X[cab], LOBBY.Y_MIN);
await sleep(LOBBY.DWELL_MS + 200);
const kind = anna.live?.lobby?.cabs[cab];
eq('Raum: Ben steht vor dem Automaten → Stimme für dessen Spiel', [figOf(anna, ben.id)?.[3], anna.live?.arcadeVote?.votes[ben.id]], [cab, kind]);
await steer(ben, LOBBY_CABINET_X[cab], LOBBY.Y_MAX);
eq('Raum: weggegangen → Stimme weg', anna.live?.arcadeVote?.votes[ben.id] ?? null, null);
await steer(ben, LOBBY_CABINET_X[cab], LOBBY.Y_MIN);
await sleep(LOBBY.DWELL_MS + 200);
eq('Raum: wieder hin → Stimme wieder da', anna.live?.arcadeVote?.votes[ben.id], anna.live?.lobby?.cabs[cab]);
ben.s.emit('lobby:hop');
await sleep(120);
eq('Raum: HÜPFEN kommt am TV an (Zähler)', figOf(anna, ben.id)?.[4], 1);
ben.s.disconnect();
await sleep(300);
eq('Raum: Ben offline → Stimme weg, Figur steht grau da', [anna.live?.arcadeVote?.votes[ben.id] ?? null, figOf(anna, ben.id)?.[3]], [null, -1]);
const ben2 = await join('Ben', ben.id);
eq('Raum: Ben ist zurück (gleiche ID)', ben2.id, ben.id);
await sleep(LOBBY.DWELL_MS + 300);
eq('Raum: … steht noch vor dem Automaten → Stimme wieder da', anna.live?.arcadeVote?.votes[ben.id], anna.live?.lobby?.cabs[cab]);
cleo.s.emit('lobby:move', { x: 1, y: 0 });
await sleep(400);
cleo.s.emit('lobby:move', { x: 0, y: 0 });
await sleep(400);
const cx = figOf(anna, cleo.id);
anna.s.emit('vip:showBoard', true);
await sleep(150);
eq('Raum: Leaderboard auf dem TV → kein Laufen', anna.live?.lobby?.walk ?? null, null);
cleo.s.emit('lobby:move', { x: 1, y: 0 });
await sleep(300);
cleo.s.emit('lobby:move', { x: 0, y: 0 });
anna.s.emit('vip:showBoard', false);
await sleep(150);
eq('Raum: Stick wird ohne Laufen ignoriert', figOf(anna, cleo.id)?.[0], cx?.[0]);
anna.s.emit('vip:mode', 'party');
await sleep(150);
eq('Raum: Party-Modus → kein Laufen, Automaten blättern weiter', [anna.live?.lobby?.walk ?? null, anna.live?.lobby?.cabs.length], [null, 6]);
anna.s.emit('vip:mode', 'arcade');
anna.s.emit('vip:arcadeVote', true);
await sleep(LOBBY.TICK_MS * 4);
eq('Raum: zurück in Arcade, Ben steht noch da → Stimme neu', anna.live?.arcadeVote?.votes[ben.id], anna.live?.lobby?.cabs[cab]);
ben2.s.emit('vip:start', { mode: 'top' });
await sleep(150);
eq('Raum: nur der VIP startet (Ben kann nicht)', anna.live?.phase, 'lobby');
const voted = anna.live?.arcadeVote?.votes[ben.id];
anna.s.emit('vip:start', { mode: 'top' });
await sleep(250);
eq('Raum: VIP startet die meisten Stimmen = Bens Automat', [anna.live?.phase, anna.live?.intro?.kind ?? anna.live?.mini?.kind], ['intro', voted]);
eq('Raum: außerhalb der Lobby keine Halle', anna.live?.lobby ?? null, null);

for (const c of [anna, ben2, cleo]) c.s.disconnect();
ioServer.close();
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
