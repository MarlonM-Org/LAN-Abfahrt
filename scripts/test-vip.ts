import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameMeta } from '../shared/types';

/**
 * Tests ohne Browser für die VIP-Übergabe vom Handy (`vip:handover` in `server/room.ts`, Knopf „👑 VIP übergeben“ im
 * Profil-Blatt `client/controller/profile.ts`): `npm run test:vip`
 * Im echten Raum über Socket.IO: nur der VIP darf übergeben, nicht an sich selbst, keine Bots, keine Offline-Spieler,
 * keine Unbekannten; nach der Übergabe ist genau der Neue VIP – auch wenn der Gastgeber verbunden bleibt –, alle
 * erfahren es (Toast, `vip:changed`); zurückgeben geht; verlässt der neue VIP den Raum, greift wieder die normale
 * Nachfolge (Gastgeber).
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vip-'));
// Alle Dateien des Raums ins Temp-Verzeichnis – vor dem Laden der Module (die lesen die Pfade beim Import)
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

/** Handys im Heimnetz simulieren: Proxy-Header → nicht „Laptop“ (der Test läuft komplett auf localhost) */
const PHONE = { 'x-forwarded-for': '192.168.0.23' };
interface Client {
  id: string;
  s: Socket;
  toasts: string[];
}
async function join(name: string, bot = false): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true, extraHeaders: PHONE });
  const toasts: string[] = [];
  s.on('toast', (t: string) => toasts.push(t));
  const id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name, bot }, (r: { playerId: string }) => ok(r.playerId))));
  return { id, s, toasts };
}
type Res = { ok: boolean; error?: string };
const handover = (c: Client, id: string) => new Promise<Res>((ok) => c.s.emit('vip:handover', id, (r: Res) => ok(r)));

const tv = io(url, { transports: ['websocket'], forceNew: true });
let meta: GameMeta | null = null;
const changes: string[] = [];
tv.on('meta', (m: GameMeta) => (meta = m));
tv.on('vip:changed', (r: { name: string }) => changes.push(r.name));
await new Promise<void>((ok) => tv.on('connect', () => (tv.emit('host:hello'), ok())));

const vipName = () => (meta as GameMeta | null)?.players.filter((p) => p.isVip).map((p) => p.name) ?? [];

const anna = await join('Anna');
const ben = await join('Ben');
const cara = await join('Cara');
const bot = await join('Bot Lena', true);
await sleep(80);
eq('Gastgeberin Anna ist VIP', vipName(), ['Anna']);

eq('Ben (kein VIP) darf nicht übergeben', await handover(ben, cara.id), { ok: false, error: 'Nur der VIP darf VIP übergeben.' });
eq('nicht an sich selbst', await handover(anna, anna.id), { ok: false, error: 'Du bist schon VIP.' });
eq('nicht an einen Bot', await handover(anna, bot.id), { ok: false, error: 'Bots können nicht VIP werden.' });
eq('nicht an Unbekannte', await handover(anna, 'gibtsnicht'), { ok: false, error: 'Spieler nicht gefunden.' });
await sleep(50);
eq('… dabei bleibt Anna VIP', vipName(), ['Anna']);

// Übergabe an Ben
eq('Anna übergibt an Ben', await handover(anna, ben.id), { ok: true });
await sleep(80);
eq('Ben ist VIP, genau einer', vipName(), ['Ben']);
eq('TV erfährt es (vip:changed)', changes, ['Ben']);
eq('Ben bekommt „Du bist jetzt VIP“', ben.toasts.includes('Du bist jetzt VIP 👑'), true);
eq('alle sehen den Wechsel', [anna, cara].map((c) => c.toasts.includes('👑 Ben ist jetzt VIP')), [true, true]);
eq('Anna (Gastgeberin, verbunden) ist nicht mehr VIP-berechtigt', await handover(anna, cara.id), { ok: false, error: 'Nur der VIP darf VIP übergeben.' });

// Weitere Spieler kommen dazu: Ben bleibt VIP (die Übergabe gilt fest)
const dora = await join('Dora');
await sleep(80);
eq('Neuankömmling ändert nichts', vipName(), ['Ben']);

// Offline-Spieler bekommen kein VIP
cara.s.disconnect();
await sleep(120);
eq('nicht an Offline-Spieler', await handover(ben, cara.id), { ok: false, error: 'Cara ist gerade offline.' });

// Zurückgeben
eq('Ben gibt an Anna zurück', await handover(ben, anna.id), { ok: true });
await sleep(80);
eq('Anna ist wieder VIP', vipName(), ['Anna']);

// Neuer VIP verlässt den Raum → normale Nachfolge (Gastgeberin)
eq('Anna übergibt an Dora', await handover(anna, dora.id), { ok: true });
await sleep(80);
eq('Dora ist VIP', vipName(), ['Dora']);
// Dora verlässt den Raum (der VIP darf sich nicht selbst entfernen – also per Laptop)
const laptop = io(url, { transports: ['websocket'], forceNew: true });
await new Promise<void>((ok) => laptop.on('connect', () => ok()));
const kicked = await new Promise<Res>((ok) => laptop.emit('host:kick', dora.id, (r: Res) => ok(r)));
eq('Laptop entfernt Dora', kicked.ok, true);
await sleep(120);
eq('VIP fällt an die Gastgeberin zurück', vipName(), ['Anna']);

for (const c of [anna, ben, cara, bot, dora]) c.s.disconnect();
tv.disconnect();
laptop.disconnect();
ioServer.close();
httpServer.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
