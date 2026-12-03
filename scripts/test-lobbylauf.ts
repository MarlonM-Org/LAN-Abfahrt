import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameLive, MiniKind } from '../shared/types';
import { ARCADE_KINDS } from '../shared/games';
import {
  LOBBY,
  LOBBY_CABINET_X,
  LOBBY_GOAL,
  LOBBY_LIFT,
  LOBBY_PLATS,
  LOBBY_ROUTES,
  LOBBY_SIGN,
  type LobbyRouteStep,
  POSE,
  lobbyDrive,
  lobbyDriver,
  lobbyLiftY,
  lobbySlots,
  lobbyTime,
  lobbyZone,
} from '../shared/lobby';
import { CABINET_H, CABINET_SCREEN, CABINET_W } from '../client/art/arcadeHall';
import { LobbyHall } from '../server/lobbyHall';
import { Room } from '../server/room';

/**
 * Tests ohne Browser für das Jump'n'Run in der Lobby-Halle: `npm run test:lobbylauf`
 * Geometrie (nichts verdeckt die Automaten-Bildschirme, Startreihe), Schwerkraft/Boden/Wände, variable Sprunghöhe,
 * Sprung-Puffer und Kanten-Gnade, auf Plattformen landen, von unten durch dünne Plattformen, Kopf stößt am Schild an,
 * Stick runter = durchfallen, Kopf-Hopser, Auseinanderschieben, Aufzug, der Parkour ist schaffbar (Eingabeplan auf der
 * echten Physik: Stufe für Stufe, Abkürzung, Aufzug), Ziel → Zeit + Rekord des Abends (nur Menschen, nur der Beste,
 * neuer Abend = neuer Rekord), Automaten (blättern nur frei, 🪙, Wunsch aus der Liste), Stimme nur auf dem Boden vor
 * dem Automaten (Hüpfer auf der Stelle behält sie, wegspringen/weggehen/offline nimmt sie), Liste hat Vorrang – und im
 * echten Raum über Socket.IO inkl. Leaderboard/Party = kein Laufen, Takt nur bei Bewegung, Parkour mit Rekord.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const yes = (name: string, cond: boolean, info = '') => eq(name + (cond || !info ? '' : ` (${info})`), cond, true);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plat = (id: string) => LOBBY_PLATS.find((p) => p.id === id)!;

// ---------------------------------------------------------------- Geometrie
{
  const screens = LOBBY_CABINET_X.map((x) => {
    const top = LOBBY.CAB_BOTTOM - 4 - CABINET_H;
    const x0 = x - CABINET_W / 2 + CABINET_SCREEN.x - 2;
    return { x0, x1: x0 + CABINET_SCREEN.w + 4, y0: top + CABINET_SCREEN.y - 2, y1: top + CABINET_SCREEN.y + CABINET_SCREEN.h + 2 };
  });
  const hitsScreen = (x0: number, y0: number, x1: number, y1: number) => screens.some((s) => x0 < s.x1 && x1 > s.x0 && y0 < s.y1 && y1 > s.y0);
  yes('Automaten-Dach = Oberkante der Automaten am TV', LOBBY.ROOF_Y === LOBBY.CAB_BOTTOM - 4 - CABINET_H + 1);
  yes('Keine Plattform verdeckt einen Automaten-Bildschirm', LOBBY_PLATS.every((p) => !hitsScreen(p.x0, p.y, p.x1, p.y + p.h)));
  // Sichtbare Figur ≈ 12 px breit: wer auf einer Plattform steht (auch ganz an der Kante), steht nicht vor einem Bildschirm
  yes(
    'Wer auf einer Plattform steht, verdeckt keinen Bildschirm',
    LOBBY_PLATS.every((p) => [p.x0 - LOBBY.FOOT, p.x1 + LOBBY.FOOT].every((x) => !hitsScreen(x - 6, p.y - LOBBY.FIG_H, x + 6, p.y))),
  );
  yes('Am Boden reicht der Kopf nicht bis zu den Bildschirmen', LOBBY.FLOOR_Y - LOBBY.FIG_H >= Math.max(...screens.map((s) => s.y1)));
  yes('Wer auf dem Schild steht, ist ganz im Bild (Kopf ≥ 0)', LOBBY_SIGN.y - LOBBY.FIG_H >= 0);
  yes('Schild über den Automaten 2–5 endet über den Bildschirmen', LOBBY_SIGN.y + LOBBY_SIGN.h <= Math.min(...screens.map((s) => s.y0)));
  yes('Parkour rechts vom QR-Automaten (x > 122) und über der Tafel (y < 140)', LOBBY_PLATS.every((p) => p.x0 > 122 && p.y + p.h <= 140) && LOBBY_LIFT.x0 > 122);
  const slots12 = lobbySlots(12);
  yes('Startreihe (12): auf dem Boden, Abstand ≥ 20 px', slots12.every((s, i) => s.y === LOBBY.FLOOR_Y && (i === 0 || s.x - slots12[i - 1].x >= 20)));
  yes(
    'Startreihe: nie am Lautsprecher, nie auf dem Aufzug',
    [1, 3, 6, 12].every((n) => lobbySlots(n).every((s) => s.x - LOBBY.HALF_W > plat('box').x1 && s.x + LOBBY.FOOT < LOBBY_LIFT.x0)),
  );
  eq('Zone: vor Automat 3', lobbyZone(LOBBY_CABINET_X[2]), 2);
  eq('Zone: zwischen zwei Automaten keine', lobbyZone((LOBBY_CABINET_X[2] + LOBBY_CABINET_X[3]) / 2), -1);
  eq('Zone: links neben dem ersten Automaten keine', lobbyZone(LOBBY_CABINET_X[0] - 20), -1);
  eq('Zeit fürs Schild', [lobbyTime(3149), lobbyTime(12400)], ['3,1 s', '12,4 s']);
  const ys = Array.from({ length: 200 }, (_, i) => lobbyLiftY(i * 50));
  yes('Aufzug fährt zwischen Boden und Dach-Höhe und hält oben/unten', Math.min(...ys) === LOBBY_LIFT.top && Math.max(...ys) === LOBBY_LIFT.bottom);
}

// ---------------------------------------------------------------- Halle mit virtueller Uhr
let now = 1_000_000;
let hall = new LobbyHall({ reviewed: () => ['kart', 'sumo'] });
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
/** Wie ein Daumen: Stick in Richtung Ziel (nur auf dem Boden/der Fläche), bis die Figur da ist, dann loslassen */
const walkTo = (id: string, tx: number, maxMs = 8000) => {
  for (let t = 0; t < maxMs; t += LOBBY.TICK_MS) {
    const p = hall.posOf(id)!;
    if (Math.abs(tx - p.x) < 0.8) break;
    const dx = (tx - p.x) / 10;
    hall.input(id, Math.sign(dx) * Math.max(0.3, Math.min(1, Math.abs(dx))), 0, now);
    now += LOBBY.TICK_MS;
    hall.step(now);
  }
  hall.input(id, 0, 0, now);
  run(300);
};
/** SPRUNG `ms` lang gehalten (Stick dabei `dx`), danach bis zur Landung weiter */
const jump = (id: string, ms: number, dx = 0) => {
  hall.input(id, dx, 0, now);
  hall.jump(id, true, now);
  let top = hall.posOf(id)!.y;
  for (let t = 0; t < 2000; t += 10) {
    now += 10;
    if (t >= ms) hall.jump(id, false, now);
    if (dx && t % 200 === 0) hall.input(id, dx, 0, now);
    hall.step(now);
    top = Math.min(top, hall.posOf(id)!.y);
    if (t > 60 && hall.info(id)!.ground) break;
  }
  hall.jump(id, false, now);
  hall.input(id, 0, 0, now);
  run(100);
  return top;
};
const fig = (id: string) => hall.snapshot(true).walk!.figs[id];
const info = (id: string) => hall.info(id)!;

yes('Sechs verschiedene Spiele auf den Automaten', new Set(hall.cabs).size === 6 && hall.cabs.every((k) => ARCADE_KINDS.includes(k)));
eq('Getestete Spiele zuerst auf die Automaten', hall.cabs.filter((k) => k === 'kart' || k === 'sumo').length, 2);
hall.sync([{ id: 'a', connected: true, name: 'Anna' }], now);
eq('Neuer Spieler steht auf seinem Platz in der Startreihe (Boden)', [hall.posOf('a'), info('a').ground], [lobbySlots(1)[0], 'floor']);
eq('Snapshot kompakt: [x, y, Blick, Automat, Sprünge, Pose]', fig('a'), [lobbySlots(1)[0].x, LOBBY.FLOOR_Y, 1, -1, 0, POSE.Stand]);
eq('Ohne Laufen kein Snapshot der Figuren', hall.snapshot(false).walk, null);
eq('Noch kein Ziel, kein Rekord', [hall.snapshot(true).walk!.goal, hall.snapshot(true).walk!.best], [null, null]);

// Schwerkraft, Boden, Wände
hall.place('a', 300, 60, null);
run(1500);
eq('Schwerkraft: aus der Luft fällt die Figur auf den Boden und bleibt dort', [info('a').y, info('a').ground, fig('a')[5]], [LOBBY.FLOOR_Y, 'floor', POSE.Stand]);
const x0 = hall.posOf('a')!.x;
hold('a', 1, 0, 1000);
const moved = hall.posOf('a')!.x - x0;
yes('1 s Stick rechts: ~80 px weit (Beschleunigung eingerechnet)', moved > 68 && moved <= 80, `${moved.toFixed(1)} px`);
eq('Blick nach rechts, läuft', [fig('a')[2], fig('a')[5]], [1, POSE.Walk]);
hold('a', 1, 0, 5000);
eq('Rechte Wand hält', hall.posOf('a')!.x, LOBBY.X_MAX);
hold('a', -1, 0, 6000);
eq('Links hält der Lautsprecher (fest)', hall.posOf('a')!.x.toFixed(1), (plat('box').x1 + LOBBY.HALF_W).toFixed(1));
eq('Blick nach links', fig('a')[2], -1);
hall.input('a', 1, 0, now);
run(LOBBY.STICK_STALE_MS + 600);
const xs = hall.posOf('a')!.x;
run(500);
eq('Stick ohne Nachschub → bleibt stehen (Handy weg)', [hall.posOf('a')!.x, fig('a')[5]], [xs, POSE.Stand]);
hall.input('a', 9, 0, now);
run(100);
yes('Riesenwerte vom Handy werden gekappt', hall.posOf('a')!.x - xs <= LOBBY.RUN * 0.1 + 0.5);
hall.input('a', 0, 0, now);
run(300);

// Springen: variable Höhe
walkTo('a', 300);
const heights = [0, 80, 140, 200, 400].map((ms) => LOBBY.FLOOR_Y - jump('a', ms));
yes('Tipp ≈ 24 px hoch (reicht für eine Stufe à 20 px)', heights[0] > 21 && heights[0] < 27, heights[0].toFixed(1));
yes('Länger halten = höher (variable Sprunghöhe)', heights.every((h, i) => i === 0 || h >= heights[i - 1] - 0.01) && heights[2] > heights[0] + 5, heights.map((h) => h.toFixed(1)).join(' / '));
yes('Ganz gehalten ≈ 43 px (überspringt eine Stufe)', heights[4] > 40.5 && heights[4] < 46, heights[4].toFixed(1));

eq('Nach jedem Sprung wieder auf dem Boden, Sprung-Zähler zählt', [info('a').ground, fig('a')[4]], ['floor', 5]);
{
  hall.place('a', 185, plat('roof0').y, 'roof0');
  const top = jump('a', 400);
  yes('Decke: auch ganz oben bleibt der Kopf im Bild', top - LOBBY.FIG_H >= LOBBY.CEIL_Y - 0.01, (top - LOBBY.FIG_H).toFixed(1));
  hall.place('a', 300, LOBBY.FLOOR_Y, 'floor');
  run(200);
}
const j0 = fig('a')[4] - 5;
hall.jump('a', true, now);
run(LOBBY.TICK_MS);
eq('In der Luft: Pose „Luft“', fig('a')[5], POSE.Air);
hall.jump('a', true, now + 30);
run(200);
eq('Gedrückt halten springt nicht nochmal (neuer Druck nötig)', fig('a')[4] - j0, 6);
hall.jump('a', false, now);
run(800);
// Sprung-Puffer: kurz vor der Landung gedrückt → springt bei der Landung
hall.jump('a', true, now);
run(LOBBY.TICK_MS);
hall.jump('a', false, now);
let landedAt = 0;
for (let t = 0; t < 1000 && !landedAt; t += 10) {
  now += 10;
  hall.step(now);
  const i = info('a');
  if (i.vy > 0 && LOBBY.FLOOR_Y - i.y < 6 && !landedAt) {
    hall.jump('a', true, now);
    hall.jump('a', false, now);
    landedAt = now;
  }
}
run(150);
eq('Sprung-Puffer: kurz vor der Landung gedrückt → springt gleich wieder', [fig('a')[4] - j0, fig('a')[5]], [8, POSE.Air]);
run(1200);
// Stick hoch springt auch
hall.input('a', 0, -1, now);
run(LOBBY.TICK_MS * 2);
eq('Stick hoch = Sprung', [fig('a')[4] - j0, fig('a')[5]], [9, POSE.Air]);
hall.input('a', 0, 0, now);
run(1000);
hall.input('a', 0.9, -0.3, now);
run(LOBBY.TICK_MS * 2);
eq('Schräg laufen (Stick leicht hoch) springt nicht', fig('a')[4] - j0, 9);
hall.input('a', 0, 0, now);
run(300);

// Plattformen: landen, von unten durch dünne, fest, durchfallen
walkTo('a', plat('box').x1 + LOBBY.HALF_W + 3);
jump('a', 90, -1);
eq('Kurzer Sprung an den Lautsprecher → steht obendrauf', [info('a').ground, info('a').y], ['box', plat('box').y]);
walkTo('a', 146);
jump('a', 90);
eq('Gerade hoch: durch das Regal von unten durch und darauf gelandet', [info('a').ground, info('a').y], ['shelf', plat('shelf').y]);
hall.input('a', 0, 1, now);
run(400);
hall.input('a', 0, 0, now);
run(200);
yes('Stick runter auf dem Regal → fällt durch (auf den Lautsprecher)', info('a').ground === 'box', String(info('a').ground));
hall.input('a', 0, 1, now);
run(400);
hall.input('a', 0, 0, now);
eq('Stick runter auf dem Lautsprecher (fest) → bleibt oben', info('a').ground, 'box');
walkTo('a', 146);
jump('a', 90);
jump('a', 90);
eq('Regal → Pixelblock', info('a').ground, 'block');
// Kanten-Gnade: vom Block laufen und gleich danach springen
hall.input('a', 1, 0, now);
let leftAt = 0;
for (let t = 0; t < 1500 && !leftAt; t += 10) {
  now += 10;
  hall.step(now);
  if (!info('a').ground) leftAt = now;
}
now += 60;
hall.jump('a', true, now);
hall.step(now);
run(LOBBY.TICK_MS);
hall.jump('a', false, now);
yes('Kanten-Gnade: kurz nach der Kante gedrückt → springt noch', info('a').vy < -50, `vy ${info('a').vy.toFixed(0)}`);
run(1500);
hall.input('a', 0, 0, now);
run(300);
// Kopf stößt am Schild an (fest von unten): unter dem Schild in der Luft mit Schwung nach oben
hall.place('a', 300, 90, null);
hall.jump('a', true, now);
run(LOBBY.TICK_MS);
let minHead = 999;
run(600, () => (minHead = Math.min(minHead, info('a').y - LOBBY.FIG_H)));
hall.jump('a', false, now);
yes('Kopf stößt unten am Schild an (kommt nicht hindurch)', minHead >= LOBBY_SIGN.y + LOBBY_SIGN.h - 0.01, minHead.toFixed(1));
run(1500);
// Seitlich gegen das Schild (vom Dach des ersten Automaten aus)
hall.place('a', 190, plat('roof0').y, 'roof0');
hold('a', 1, 0, 1000);
eq('Seitlich hält das Schild (man muss draufspringen)', [info('a').x.toFixed(1), info('a').ground], [(LOBBY_SIGN.x0 - LOBBY.HALF_W).toFixed(1), 'roof0']);
hall.input('a', 0, 0, now);
run(300);

// Kopf-Hopser und Auseinanderschieben
hall.sync(
  ['a', 'b'].map((id) => ({ id, connected: true, name: id.toUpperCase() })),
  now,
);
// (vor Automat 6: darüber ist nur das dünne Dach, unter dem Schild würde man zwischen Kopf und Schild hin- und herfedern)
hall.place('a', 413, LOBBY.FLOOR_Y, 'floor');
hall.place('b', 415, 84, null);
const jb = fig('b')[4];
let bounced = false;
let bTop = 999;
run(1200, () => {
  const i = info('b');
  if (i.vy < 0 && !bounced && i.y < LOBBY.FLOOR_Y - 20) bounced = true;
  if (bounced) bTop = Math.min(bTop, i.y);
});
yes('Auf einen Kopf gefallen → federt hoch (zählt als Sprung; wer oben bleibt, federt weiter)', bounced && fig('b')[4] >= jb + 1, `Sprünge ${fig('b')[4]}`);
eq('… der untere bleibt stehen', [info('a').y, info('a').ground], [LOBBY.FLOOR_Y, 'floor']);
eq('… und man rutscht vom Kopf herunter (kein Dauer-Federn)', [info('b').ground, Math.abs(info('b').x - info('a').x) > LOBBY.HEAD_DX], ['floor', true]);
// Neben dem Schild auf einen Kopf gefallen: der Schubs geht weg vom Schild
hall.place('a', LOBBY_SIGN.x1 + 9, LOBBY.FLOOR_Y, 'floor');
hall.place('b', LOBBY_SIGN.x1 + LOBBY.HALF_W + 0.5, 84, null);
run(1500);
eq('Am Schild auf einen Kopf gefallen: Schubs zur freien Seite, danach am Boden', [info('b').ground, info('b').x > info('a').x], ['floor', true]);
hall.place('a', 413, LOBBY.FLOOR_Y, 'floor');
hall.place('b', 415, 84, null);
hall.jump('b', true, now);
let bTop2 = 999;
let bounced2 = false;
run(1200, () => {
  const i = info('b');
  if (i.vy < 0) bounced2 = true;
  if (bounced2) bTop2 = Math.min(bTop2, i.y);
});
hall.jump('b', false, now);
yes('Mit gehaltenem SPRUNG federt man höher', bTop2 < bTop - 10, `${bTop.toFixed(1)} / ${bTop2.toFixed(1)}`);
run(1500);
hall.place('a', 260, LOBBY.FLOOR_Y, 'floor');
hall.place('b', 262, LOBBY.FLOOR_Y, 'floor');
run(1500);
yes('Auf derselben Fläche: sanft auseinandergeschoben', Math.abs(info('a').x - info('b').x) >= LOBBY.PUSH_DX - 0.5, (info('a').x - info('b').x).toFixed(1));
// Wer läuft, geht durch Stehende hindurch (kein Wegschieben von der Stimme)
hall.place('a', LOBBY_CABINET_X[2], LOBBY.FLOOR_Y, 'floor');
run(LOBBY.DWELL_MS + 100);
hall.place('b', LOBBY_CABINET_X[2] - 40, LOBBY.FLOOR_Y, 'floor');
walkTo('b', LOBBY_CABINET_X[2] + 40);
eq('Wer läuft, geht an Stehenden vorbei – der Stehende bleibt vor seinem Automaten', [Math.abs(info('a').x - LOBBY_CABINET_X[2]) < 1, hall.atOf('a'), info('b').x > LOBBY_CABINET_X[2] + 39], [true, 2, true]);
walkTo('b', LOBBY_CABINET_X[2] + 2);
run(1500);
yes('Bleibt er auf ihm stehen, gehen beide auseinander – aber nicht vom Automaten weg', Math.abs(info('a').x - info('b').x) > 8 && hall.atOf('a') === 2 && Math.abs(info('a').x - LOBBY_CABINET_X[2]) <= LOBBY.ZONE_DX);

// Aufzug: unten draufstellen, hochfahren, oben aufs Dach von Automat 6
{
  const L = LOBBY_LIFT;
  const period = 2 * (L.travelMs + L.pauseMs);
  now = Math.ceil(now / period) * period + 200; // Aufzug steht unten
  hall.place('b', (L.x0 + L.x1) / 2, LOBBY.FLOOR_Y, 'floor');
  hall.step(now);
  let top: number = LOBBY.FLOOR_Y;
  run(L.pauseMs + L.travelMs + 300, () => (top = Math.min(top, info('b').y)));
  eq('Aufzug nimmt mit nach oben (bis Dach-Höhe)', [info('b').ground, top], ['lift', L.top]);
  walkTo('b', 415);
  eq('… oben aufs Dach von Automat 6 gelaufen', info('b').ground, 'roof5');
}

// ---------------------------------------------------------------- Parkour: Eingabeplan auf der echten Physik
interface RunResult {
  goal: boolean;
  ms: number;
  rec: boolean;
  failed: boolean;
  step: number;
}
/** Weg `route` mit Figur `id` (Takt 20 Hz wie das Handy) – bis zum Pokal oder bis er scheitert */
function runRoute(id: string, route: readonly LobbyRouteStep[], maxMs = 30000): RunResult {
  const d = lobbyDriver(route);
  let held = false;
  const n0 = hall.snapshot(true).walk!.goal?.n ?? 0;
  for (let t = 0; t < maxMs && !d.failed; t += LOBBY.TICK_MS) {
    now += LOBBY.TICK_MS;
    const i = info(id);
    const c = lobbyDrive(d, { x: i.x, y: i.y, air: !i.ground }, now);
    hall.input(id, c.sx, 0, now);
    if (c.jump !== held) hall.jump(id, (held = c.jump), now);
    hall.step(now);
    const g = hall.snapshot(true).walk!.goal;
    if (g && g.n > n0 && g.id === id) {
      hall.jump(id, false, now);
      hall.input(id, 0, 0, now);
      return { goal: true, ms: g.ms, rec: g.rec, failed: false, step: d.i };
    }
  }
  hall.jump(id, false, now);
  hall.input(id, 0, 0, now);
  return { goal: false, ms: 0, rec: false, failed: d.failed, step: d.i };
}
/** Zurück auf den Boden (vom Schild nach rechts herunter) */
function down(id: string) {
  for (let t = 0; t < 6000 && info(id).ground !== 'floor'; t += LOBBY.TICK_MS) {
    const g = info(id).ground;
    hall.input(id, g === 'sign' || g === 'box' || !g ? 1 : 0, g && g !== 'sign' && g !== 'box' && g !== 'floor' ? 1 : 0, now);
    now += LOBBY.TICK_MS;
    hall.step(now);
  }
  hall.input(id, 0, 0, now);
  run(300);
}

hall = new LobbyHall();
now = 5_000_000;
hall.sync(
  [
    { id: 'a', connected: true, name: 'Anna' },
    { id: 'b', connected: true, name: 'Ben' },
    { id: 'bot', connected: true, name: 'Bot Rudi', bot: true },
  ],
  now,
);
run(500);
yes('Standard-Weg nutzt nur kurze Sprünge (≤ 160 ms – ohne Abkürzung)', LOBBY_ROUTES.standard.every((s) => (s.hold ?? 0) <= 160));
const std = runRoute('a', LOBBY_ROUTES.standard);
yes('Parkour Stufe für Stufe (Lautsprecher → Regal → Block → Dach → Schild) erreicht den Pokal', std.goal, `Schritt ${std.step}`);
yes('… in einer schaffbaren Zeit (≤ 8 s ohne Fehler)', std.ms > 1500 && std.ms < 8000, `${std.ms} ms`);
eq('… erste Zeit = Rekord des Abends', [std.rec, hall.record(now)], [true, { id: 'a', name: 'Anna', ms: std.ms }]);
eq('Jubel-Pose oben auf dem Schild', [fig('a')[5], info('a').ground], [POSE.Cheer, 'sign']);
run(LOBBY.CHEER_MS + 100);
eq('… danach wieder normal', fig('a')[5], POSE.Stand);
const n1 = hall.snapshot(true).walk!.goal!.n;
walkTo('a', LOBBY_GOAL.x + 30);
walkTo('a', LOBBY_GOAL.x);
eq('Oben bleiben und den Pokal nochmal berühren zählt nicht (erst wieder vom Boden)', hall.snapshot(true).walk!.goal!.n, n1);
down('a');
eq('Wieder runter auf den Boden', info('a').ground, 'floor');
const shortcut = runRoute('a', LOBBY_ROUTES.kurz);
yes('Abkürzung mit ganz gehaltenen Sprüngen erreicht den Pokal schneller', shortcut.goal && shortcut.ms < std.ms, `${shortcut.ms} / ${std.ms} ms`);
eq('… und ist der neue Rekord', [shortcut.rec, hall.record(now)?.ms], [true, shortcut.ms]);
down('a');
const tooShort = runRoute('a', LOBBY_ROUTES.kurz.map((s) => (s.hold ? { ...s, hold: 90 } : s)));
yes('Abkürzung mit kurzen Sprüngen klappt nicht (zu niedrig → falsch gelandet)', !tooShort.goal && tooShort.failed);
down('a');
const lift = runRoute('b', LOBBY_ROUTES.aufzug);
yes('Mit dem Aufzug rechts hoch erreicht man den Pokal auch', lift.goal, `Schritt ${lift.step}`);
eq('… langsamer: kein Rekord, Rekord bleibt', [lift.rec, hall.record(now)?.name], [false, 'Anna']);
down('b');
// Bot schneller als der Rekord: zählt nicht
hall.place('bot', 200, LOBBY.FLOOR_Y, 'floor');
run(300);
const botRun = runRoute('bot', LOBBY_ROUTES.kurz);
eq('Bot im Ziel: Zeit ja, Rekord nein (nur Menschen)', [botRun.goal, botRun.rec, hall.record(now)?.name], [true, false, 'Anna']);
down('bot');
// Uhr: zurück auf den Boden = von vorn
walkTo('a', 160);
jump('a', 90, -1);
eq('Auf dem Lautsprecher: Uhr läuft', info('a').running, true);
walkTo('a', 158);
run(600);
eq('Zurück auf dem Boden: Uhr aus', [info('a').ground, info('a').running], ['floor', false]);
run(3000);
const again = runRoute('a', LOBBY_ROUTES.kurz);
yes('Neue Runde zählt ab dem letzten Absprung (nicht ab dem ersten)', again.goal && again.ms < 4000, `${again.ms} ms`);
// Bots dürfen den Rekord halten, wenn eingeschaltet (Ausprobieren)
{
  const h2 = new LobbyHall({ countBots: true });
  const keep = hall;
  hall = h2;
  h2.sync([{ id: 'bot', connected: true, name: 'Bot Rudi', bot: true }], now);
  h2.place('bot', 200, LOBBY.FLOOR_Y, 'floor');
  run(300);
  const r = runRoute('bot', LOBBY_ROUTES.standard);
  eq('Mit RECORDS_INCLUDE_BOTS hält auch ein Bot den Rekord', [r.rec, h2.record(now)?.name], [true, 'Bot Rudi']);
  hall = keep;
}
// Neuer Abend (6 Uhr morgens) = neuer Rekord
{
  const h3 = new LobbyHall();
  const keep = hall;
  hall = h3;
  now = new Date(2026, 11, 3, 22, 0).getTime();
  h3.sync([{ id: 'a', connected: true, name: 'Anna' }], now);
  h3.place('a', 200, LOBBY.FLOOR_Y, 'floor');
  run(300);
  runRoute('a', LOBBY_ROUTES.standard);
  const late = new Date(2026, 11, 4, 5, 30).getTime();
  const next = new Date(2026, 11, 4, 18, 0).getTime();
  eq('Rekord gilt bis 6 Uhr morgens, am nächsten Abend ist er weg', [h3.record(late)?.name, h3.record(next)], ['Anna', null]);
  hall = keep;
}

// ---------------------------------------------------------------- Automaten und Stimmen
hall = new LobbyHall({ reviewed: () => ['kart', 'sumo'] });
now = 9_000_000;
hall.sync([{ id: 'a', connected: true, name: 'Anna' }], now);
run(300);
const votes = new Map<string, MiniKind>();
const fitsAll = () => true;
walkTo('a', LOBBY_CABINET_X[2] - 20);
// Vorbeilaufen an drei Automaten (ohne stehenzubleiben) zählt nicht
let passAt = -1;
hall.input('a', 1, 0, now);
run(1500, () => {
  hall.input('a', 1, 0, now);
  passAt = Math.max(passAt, hall.atOf('a'));
  hall.applyVotes(votes, fitsAll);
});
hall.input('a', 0, 0, now);
run(50);
eq('Am Boden an den Automaten vorbeilaufen zählt nicht', [passAt, votes.size], [-1, 0]);
walkTo('a', LOBBY_CABINET_X[2]);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(votes, fitsAll);
eq('Am Boden vor Automat 3 stehen = Stimme für sein Spiel', [hall.atOf('a'), votes.get('a')], [2, hall.cabs[2]]);
eq('Snapshot zeigt den Automaten', fig('a')[3], 2);
eq('Rampenlicht springt zum Automaten', hall.spot, 2);
let lost = false;
hall.jump('a', true, now);
run(LOBBY.TICK_MS);
hall.jump('a', false, now);
run(900, () => {
  hall.applyVotes(votes, fitsAll);
  if (!votes.has('a') || hall.atOf('a') !== 2) lost = true;
});
eq('Hüpfer auf der Stelle behält die Stimme (kein Flackern)', [lost, votes.get('a'), info('a').ground], [false, hall.cabs[2], 'floor']);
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
// Wegspringen nimmt die Stimme
hall.input('a', 1, 0, now);
hall.jump('a', true, now);
let gone = -1;
let airAtGone = false;
run(500, () => {
  hall.input('a', 1, 0, now);
  hall.applyVotes(votes, fitsAll);
  if (gone < 0 && !votes.has('a')) {
    gone = now;
    airAtGone = !info('a').ground;
  }
});
hall.jump('a', false, now);
hall.input('a', 0, 0, now);
yes('Seitlich wegspringen nimmt die Stimme schon in der Luft zurück', gone > 0 && airAtGone && hall.atOf('a') === -1, `x ${info('a').x.toFixed(1)}`);
eq('🪙 ohne Automat geht nicht', hall.switchCab('a', now + 1000), false);
run(800);
walkTo('a', LOBBY_CABINET_X[0]);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(votes, fitsAll);
eq('Vor Automat 1: Stimme', votes.get('a'), hall.cabs[0]);
walkTo('a', 160);
jump('a', 320);
hall.applyVotes(votes, fitsAll);
eq('Aufs Regal gesprungen (Parkour): keine Stimme mehr', [info('a').ground, votes.has('a'), hall.atOf('a')], ['shelf', false, -1]);
run(LOBBY.DWELL_MS + 200);
hall.applyVotes(votes, fitsAll);
eq('Oben auf einer Plattform stimmt man nicht', votes.has('a'), false);
hall.input('a', 0, 1, now);
run(500);
hall.input('a', 0, 0, now);
walkTo('a', LOBBY_CABINET_X[2]);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(votes, fitsAll);
walkTo('a', LOBBY_CABINET_X[2] + 30);
hall.applyVotes(votes, fitsAll);
eq('Weggehen nimmt die Stimme zurück', [hall.atOf('a'), votes.has('a')], [-1, false]);

// Liste hat Vorrang
walkTo('a', LOBBY_CABINET_X[4]);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(votes, fitsAll);
eq('Wieder hingestellt: Stimme', votes.get('a'), hall.cabs[4]);
const listKind = ARCADE_KINDS.find((k) => !hall.cabs.includes(k))!;
votes.set('a', listKind);
hall.noteListVote('a');
run(200);
hall.applyVotes(votes, fitsAll);
eq('Stimme aus der Liste wird vom Automaten nicht überschrieben', votes.get('a'), listKind);
walkTo('a', LOBBY_CABINET_X[4] + 30);
hall.applyVotes(votes, fitsAll);
eq('… und bleibt beim Weggehen', votes.get('a'), listKind);
votes.clear();

// Abstimmung aus / passt nicht
walkTo('a', LOBBY_CABINET_X[1]);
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
eq('Offline: Stick und Sprung werden ignoriert', [hall.input('a', 1, 0, now), hall.jump('a', true, now)], [false, false]);
hall.sync([{ id: 'a', connected: true }], now);
run(LOBBY.DWELL_MS + 100);
hall.applyVotes(reopened, fitsAll);
eq('Zurück und immer noch davor: Stimme wieder da', reopened.get('a'), hall.cabs[1]);

// Mehrere Spieler: Startreihe rückt, Wunsch aus der Liste, Lobby verlassen
hall.sync(['a', 'b', 'c', 'd'].map((id) => ({ id, connected: true })), now);
run(4000);
const s4 = lobbySlots(4);
yes('Neue stehen in der Startreihe, die Reihe rückt zusammen', ['b', 'c', 'd'].every((id, i) => Math.abs(hall.posOf(id)!.x - s4[i + 1].x) < 1.5));
eq('Wer schon gelaufen ist, bleibt, wo er ist', hall.atOf('a'), 1);
eq('Startreihe stimmt nicht (noch nichts gedrückt)', ['b', 'c', 'd'].map((id) => hall.atOf(id)), [-1, -1, -1]);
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
  states: number;
}
async function join(name: string, playerId?: string): Promise<Client> {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  const c: Client = { id: '', s, live: null, states: 0 };
  s.on('state', (l: GameLive) => {
    c.live = l;
    c.states++;
    s.emit('state:ack', l.stateSeq);
  });
  c.id = await new Promise<string>((ok) => s.on('connect', () => s.emit('player:join', { name, playerId }, (r: { playerId: string }) => ok(r.playerId))));
  return c;
}
/** Warten, bis `cond` gilt (höchstens `ms`) – Stände kommen übers Netz, der Rechner kann ausgelastet sein */
async function until(cond: () => boolean, ms = 2500) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(30);
}
const anna = await join('Anna');
const ben = await join('Ben');
const cleo = await join('Cleo');
await sleep(200);
const figOf = (c: Client, id: string) => c.live?.lobby?.walk?.figs[id];
yes('Raum: Lobby-Halle im state, Arcade = Laufen an, alle drei Figuren', !!anna.live?.lobby?.walk && [anna, ben, cleo].every((c) => !!figOf(anna, c.id)));
/** Wie ein Handy: Stick Richtung Ziel (gedrosselt), dann loslassen */
async function steer(c: Client, tx: number, maxMs = 7000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    const f = figOf(c, c.id);
    if (f && Math.abs(tx - f[0]) < 1.2) break;
    if (f) {
      const dx = (tx - f[0]) / 10;
      c.s.emit('lobby:move', { x: Math.sign(dx) * Math.max(0.3, Math.min(1, Math.abs(dx))), y: 0 });
    }
    await sleep(60);
  }
  c.s.emit('lobby:move', { x: 0, y: 0 });
  await sleep(150);
}
const benStart = figOf(anna, ben.id)!;
const cab = LOBBY_CABINET_X.reduce((best, x, i) => (Math.abs(x - benStart[0]) < Math.abs(LOBBY_CABINET_X[best] - benStart[0]) ? i : best), 0);
anna.s.emit('vip:arcadeVote', true);
await steer(ben, LOBBY_CABINET_X[cab]);
await sleep(LOBBY.DWELL_MS);
await until(() => figOf(anna, ben.id)?.[3] === cab && !!anna.live?.arcadeVote?.votes[ben.id]);
const kind = anna.live?.lobby?.cabs[cab];
eq('Raum: Ben steht vor dem Automaten → Stimme für dessen Spiel', [figOf(anna, ben.id)?.[3], anna.live?.arcadeVote?.votes[ben.id]], [cab, kind]);
await steer(ben, LOBBY_CABINET_X[cab] + 28);
await until(() => !anna.live?.arcadeVote?.votes[ben.id]);
eq('Raum: weggegangen → Stimme weg', anna.live?.arcadeVote?.votes[ben.id] ?? null, null);
await steer(ben, LOBBY_CABINET_X[cab]);
await sleep(LOBBY.DWELL_MS);
await until(() => !!anna.live?.arcadeVote?.votes[ben.id]);
eq('Raum: wieder hin → Stimme wieder da', anna.live?.arcadeVote?.votes[ben.id], anna.live?.lobby?.cabs[cab]);
ben.s.emit('lobby:jump', true);
await until(() => figOf(anna, ben.id)?.[5] === POSE.Air, 1000);
eq('Raum: SPRUNG kommt am TV an (Zähler, Pose Luft)', [figOf(anna, ben.id)?.[4], figOf(anna, ben.id)?.[5]], [1, POSE.Air]);
ben.s.emit('lobby:jump', false);
await sleep(300);
await until(() => figOf(anna, ben.id)?.[5] === POSE.Stand);
eq('Raum: gelandet, Stimme ist geblieben (Hüpfer auf der Stelle)', [figOf(anna, ben.id)?.[5], anna.live?.arcadeVote?.votes[ben.id]], [POSE.Stand, anna.live?.lobby?.cabs[cab]]);
// Takt nur bei Bewegung
await sleep(400);
const before = anna.states;
await sleep(1000);
const still = anna.states - before;
ben.s.emit('lobby:move', { x: 1, y: 0 });
const before2 = anna.states;
await sleep(1000);
const moving = anna.states - before2;
ben.s.emit('lobby:move', { x: 0, y: 0 });
yes('Raum: steht alles, kommt (fast) kein Stand – läuft jemand, ~20 pro Sekunde', still <= 1 && moving >= 14, `still ${still}, bewegt ${moving}`);
await steer(ben, LOBBY_CABINET_X[cab]);
await sleep(LOBBY.DWELL_MS + 200);
ben.s.disconnect();
await until(() => !anna.live?.arcadeVote?.votes[ben.id] && figOf(anna, ben.id)?.[3] === -1);
eq('Raum: Ben offline → Stimme weg, Figur steht grau da', [anna.live?.arcadeVote?.votes[ben.id] ?? null, figOf(anna, ben.id)?.[3]], [null, -1]);
const ben2 = await join('Ben', ben.id);
eq('Raum: Ben ist zurück (gleiche ID)', ben2.id, ben.id);
await sleep(LOBBY.DWELL_MS);
await until(() => !!anna.live?.arcadeVote?.votes[ben.id]);
eq('Raum: … steht noch vor dem Automaten → Stimme wieder da', anna.live?.arcadeVote?.votes[ben.id], anna.live?.lobby?.cabs[cab]);

// Parkour über das Netz (Cleo, wie ein Handy mit 20-Hz-Ständen)
{
  const d = lobbyDriver(LOBBY_ROUTES.standard);
  let held = false;
  let got: GameLive['lobby'] extends infer L ? (L extends { walk: infer W } ? W : never) : never = null as never;
  const end = Date.now() + 20000;
  while (Date.now() < end && !d.failed) {
    const walk = cleo.live?.lobby?.walk;
    const f = walk?.figs[cleo.id];
    if (walk?.goal?.id === cleo.id) {
      got = walk;
      break;
    }
    if (f && walk) {
      const c = lobbyDrive(d, { x: f[0], y: f[1], air: f[5] === POSE.Air }, walk.t);
      cleo.s.emit('lobby:move', { x: c.sx, y: 0 });
      if (c.jump !== held) cleo.s.emit('lobby:jump', (held = c.jump));
    }
    await sleep(25);
  }
  cleo.s.emit('lobby:jump', false);
  cleo.s.emit('lobby:move', { x: 0, y: 0 });
  const w = got as unknown as { goal: { name: string; ms: number; rec: boolean }; best: { name: string } } | null;
  eq('Raum: Cleo klettert per Handy zum Pokal → Ziel mit Name, Zeit, Rekord', [!!w, w?.goal.name, w?.goal.rec, w?.best.name], [true, 'Cleo', true, 'Cleo']);
  await sleep(300);
  eq('Raum: Rekord steht auch bei den anderen im Stand (Zähler fürs Ziel)', [anna.live?.lobby?.walk?.best?.name, (anna.live?.lobby?.walk?.goal?.n ?? 0) >= 1], ['Cleo', true]);
}

const cx = figOf(anna, cleo.id);
anna.s.emit('vip:showBoard', true);
await sleep(150);
eq('Raum: Leaderboard auf dem TV → kein Laufen', anna.live?.lobby?.walk ?? null, null);
cleo.s.emit('lobby:move', { x: 1, y: 0 });
cleo.s.emit('lobby:jump', true);
await sleep(300);
cleo.s.emit('lobby:move', { x: 0, y: 0 });
cleo.s.emit('lobby:jump', false);
anna.s.emit('vip:showBoard', false);
await sleep(150);
eq('Raum: Stick und Sprung werden ohne Laufen ignoriert', [figOf(anna, cleo.id)?.[0], figOf(anna, cleo.id)?.[4]], [cx?.[0], cx?.[4]]);
anna.s.emit('vip:mode', 'party');
await sleep(150);
eq('Raum: Party-Modus → kein Laufen, Automaten blättern weiter', [anna.live?.lobby?.walk ?? null, anna.live?.lobby?.cabs.length], [null, 6]);
anna.s.emit('vip:mode', 'arcade');
anna.s.emit('vip:arcadeVote', true);
await until(() => !!anna.live?.arcadeVote?.votes[ben.id]);
eq('Raum: zurück in Arcade, Ben steht noch da → Stimme neu', anna.live?.arcadeVote?.votes[ben.id], anna.live?.lobby?.cabs[cab]);
eq('Raum: Rekord des Abends bleibt über den Moduswechsel', anna.live?.lobby?.walk?.best?.name, 'Cleo');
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
