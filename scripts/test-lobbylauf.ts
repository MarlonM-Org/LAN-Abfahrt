import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { type Socket, io } from 'socket.io-client';
import type { GameLive } from '../shared/types';
import { ARCADE_KINDS } from '../shared/games';
import {
  LAYER,
  LOBBY,
  LOBBY_GOAL,
  LOBBY_LADDERS,
  LOBBY_PLATS,
  LOBBY_RAFT,
  LOBBY_ROUTES,
  LOBBY_TOWER,
  LOBBY_UI,
  type LobbyLayer,
  type LobbyRouteStep,
  POSE,
  layersMeet,
  lobbyDrive,
  lobbyDriver,
  lobbyPlat,
  lobbyRaftX,
  lobbySlots,
  lobbySurfaceAt,
  lobbyTime,
} from '../shared/lobby';
import { LobbyHall } from '../server/lobbyHall';
import { Room } from '../server/room';

/**
 * Tests ohne Browser für das Jump'n'Run am Block-Turm in der Lobby: `npm run test:lobbylauf`
 * Level gültig (alles im Bild, nichts überlappt auf derselben Ebene, Kopffreiheit, QR-Ecke und Rekord-Schild frei,
 * Leitern/Floß schließen an, keine ungewollte Abkürzung auf die Spitze, Startreihe unten am Turm), Physik (Schwerkraft,
 * Wände, variable Sprunghöhe, Puffer, Kanten-Gnade, Halbstufen hinauf, Bretter von unten/oben/durchfallen, Mauer,
 * Ebenen vorn/hinten/beides), Leiter (hoch, runter, abspringen, loslassen, in der Luft greifen), Floß, Schleim,
 * SCHLAG (Reichweite, Rückstoß, von der Kante, Abklingzeit, Schutzzeit, nicht über Ebenen, von der Leiter), Kopf-Hopser,
 * Auseinanderschieben, der Turm ist schaffbar (Eingabeplan auf der echten Physik: ganzer Weg, Abkürzung, zu kurze
 * Sprünge scheitern), Ziel → Zeit + Rekord des Abends (nur Menschen, nur der Beste, neuer Abend), Neuankömmlinge unten,
 * Takt nur bei Bewegung – und im echten Raum über Socket.IO inkl. Schlag-Zähler, Turm per Handy, Leaderboard/Party =
 * kein Laufen, „VIP startet die meisten Stimmen“.
 */
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(`${ok ? '  ok ' : ' FEHLER'} ${name}${ok ? '' : ` – ${JSON.stringify(got)} statt ${JSON.stringify(want)}`}`);
};
const yes = (name: string, cond: boolean, info = '') => eq(name + (cond || !info ? '' : ` (${info})`), cond, true);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plat = (id: string) => lobbyPlat(id)!;
const FIG_W = 8;

// ---------------------------------------------------------------- Level
{
  interface Rect {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  }
  const hit = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const zone = (z: { x: number; y: number; w: number; h: number }): Rect => ({ x0: z.x, y0: z.y, x1: z.x + z.w, y1: z.y + z.h });
  const UI = [zone(LOBBY_UI.qr), zone(LOBBY_UI.addr), zone(LOBBY_UI.record)];
  // Gezeichnet: Vorderseite + Schräge (6 px nach rechts oben)
  const drawn = (p: (typeof LOBBY_PLATS)[number]): Rect => ({ x0: p.x0, y0: p.y - 3, x1: p.x1 + 6, y1: p.y + 3 + p.h });
  const visible = LOBBY_PLATS.filter((p) => p.mat !== 'turm');
  yes(
    'Alle Teile im Bild (über dem Boden)',
    LOBBY_PLATS.every((p) => p.x0 >= 0 && p.x1 + 6 <= 480 && p.y - 3 >= 0 && p.y + p.h <= LOBBY.FLOOR_Y),
  );
  yes(
    'Wer auf einem Teil steht, ist ganz im Bild (Kopf ≥ 0)',
    LOBBY_PLATS.every((p) => p.y - LOBBY.FIG_H >= 0),
  );
  yes('Turm im Bild, Spitze = Oberseite des Turms', LOBBY_TOWER.x1 + LOBBY_TOWER.depth <= 480 && plat('spitze').y === LOBBY_TOWER.top - LOBBY_TOWER.depth / 2);
  yes(
    'QR-Code, Adresse und Rekord-Schild bleiben frei von Teilen',
    visible.every((p) => UI.every((u) => !hit(drawn(p), u))),
  );
  // Figur auf jedem Teil (auch ganz an der Kante), auf der Leiter oben/unten und auf dem Floß an beiden Enden
  const bodies: Rect[] = [];
  const body = (x: number, y: number) => bodies.push({ x0: x - FIG_W, y0: y - LOBBY.FIG_H - 4, x1: x + FIG_W, y1: y });
  for (const p of LOBBY_PLATS) for (const x of [p.x0 - LOBBY.FOOT, (p.x0 + p.x1) / 2, p.x1 + LOBBY.FOOT]) body(x, p.y);
  for (const L of LOBBY_LADDERS) for (let y = L.top; y <= L.bottom; y += 4) body(L.x, y);
  for (const x of [LOBBY_RAFT.x0, LOBBY_RAFT.x1 + LOBBY_RAFT.w]) body(x, LOBBY_RAFT.y);
  yes(
    'Keine stehende Figur verdeckt QR-Code, Adresse oder Rekord',
    bodies.every((b) => UI.every((u) => !hit(b, u))),
  );
  // Nichts überlappt auf derselben Ebene (beides zählt für beide)
  const clash: string[] = [];
  for (let i = 0; i < LOBBY_PLATS.length; i++) {
    for (let j = i + 1; j < LOBBY_PLATS.length; j++) {
      const a = LOBBY_PLATS[i];
      const b = LOBBY_PLATS[j];
      if (!layersMeet(a.z, b.z)) continue;
      if (hit({ x0: a.x0, y0: a.y, x1: a.x1, y1: a.y + a.h }, { x0: b.x0, y0: b.y, x1: b.x1, y1: b.y + b.h })) clash.push(`${a.id}/${b.id}`);
    }
  }
  eq('Kein Teil überlappt ein anderes derselben Ebene', clash, []);
  // Kopffreiheit: unter einem Teil (nicht fest) passt eine Figur auf das Teil darunter (gleiche Ebene)
  const tight: string[] = [];
  for (const a of LOBBY_PLATS) {
    for (const b of LOBBY_PLATS) {
      if (a === b || a.y >= b.y || !layersMeet(a.z, b.z) || a.solid || !(a.x0 < b.x1 && a.x1 > b.x0)) continue;
      if (b.y - (a.y + a.h) < LOBBY.FIG_H) tight.push(`${a.id} über ${b.id}`);
    }
  }
  eq('Kopffreiheit unter jedem Teil (Figur passt darunter)', tight, []);
  const standOn = (x: number, y: number) => (Math.abs(y - LOBBY.FLOOR_Y) < 0.1 ? 'floor' : LOBBY_PLATS.find((p) => p.y === y && x >= p.x0 && x <= p.x1)?.id);
  yes(
    'Leiter und Ranke: unten und oben steht man auf einem Teil',
    LOBBY_LADDERS.every((L) => !!standOn(L.x, L.top) && !!standOn(L.x, L.bottom)),
    JSON.stringify(LOBBY_LADDERS.map((L) => [standOn(L.x, L.bottom), standOn(L.x, L.top)])),
  );
  yes(
    'Floß schließt links an Gang 3 an und rechts an das Brett vor dem Schleim',
    plat('gang3a').x1 === LOBBY_RAFT.x0 && plat('gang3b').x0 === LOBBY_RAFT.x1 + LOBBY_RAFT.w && plat('gang3a').y === LOBBY_RAFT.y,
  );
  const rx = Array.from({ length: 400 }, (_, i) => lobbyRaftX(i * 37));
  yes('Floß fährt zwischen beiden Enden und hält dort', Math.min(...rx) === LOBBY_RAFT.x0 && Math.max(...rx) === LOBBY_RAFT.x1);
  // Keine Abkürzung auf die Spitze: sie liegt hinten; von „beides“ aus (außer dem Schleimblock) zu weit weg/zu hoch
  const top = plat('spitze');
  yes(
    'Spitze gehört zur hinteren Ebene (von vorn kommt man nicht hinauf, von hinten ist alles weit darunter)',
    top.z === LAYER.Back && LOBBY_PLATS.every((p) => p.z !== LAYER.Back || p.id === 'spitze' || p.y - top.y >= 60),
  );
  const jumpH = (LOBBY.JUMP_V * LOBBY.JUMP_V) / (2 * LOBBY.GRAVITY);
  const near = LOBBY_PLATS.filter((p) => p.z === LAYER.Both && p.mat !== 'schleim').filter((p) => p.y - top.y < jumpH + 4 && Math.min(Math.abs(p.x0 - top.x1), Math.abs(top.x0 - p.x1)) < 60);
  eq(
    'Von keiner Ecke aus mit normalem Sprung auf die Spitze',
    near.map((p) => p.id),
    [],
  );
  yes('Die Leiter ist nötig (zu hoch für einen Sprung), die Ranke lässt sich mit ganz gehaltenem Sprung auslassen', plat('ecke1').y - plat('ecke1o').y > jumpH + LOBBY.LAND_TOL && plat('ecke2').y - plat('ecke2o').y < jumpH - 1);
  yes('Der Schleimblock an der Ecke liegt unter der Spitze und schleudert hoch genug', LOBBY.SLIME_JUMP_V ** 2 / (2 * LOBBY.GRAVITY) > plat('schleim2').y - top.y + 20);
  // Startreihe unten am Turm
  const under = (x: number) => LOBBY_PLATS.some((p) => p.y > LOBBY.FLOOR_Y - LOBBY.FIG_H - 4 && x + FIG_W > p.x0 && x - FIG_W < p.x1);
  for (const n of [1, 4, 8, 12]) {
    const s = lobbySlots(n);
    yes(
      `Startreihe (${n}): auf dem Boden, ≥ 20 px Abstand, nicht unter der Treppe/auf dem Schleim, nicht am Musik-Knopf`,
      s.length === n && s.every((p, i) => p.y === LOBBY.FLOOR_Y && (i === 0 || p.x - s[i - 1].x >= 20) && !under(p.x) && p.x >= 48),
      JSON.stringify(s.map((p) => p.x)),
    );
  }
  const s4 = lobbySlots(4).map((p) => p.x);
  yes(
    'Wenige Spieler stehen direkt vor dem Turm',
    s4.every((x) => x > LOBBY_TOWER.x0 - 10 && x < LOBBY_TOWER.x1 + 120),
  );
  eq('Zeit fürs Schild', [lobbyTime(3149), lobbyTime(12400)], ['3,1 s', '12,4 s']);
  eq(
    'Fläche unter den Füßen: Boden, Brett, hinten, Floß',
    [lobbySurfaceAt(300, LOBBY.FLOOR_Y, 0), lobbySurfaceAt(130, 248, 0, LAYER.Front), lobbySurfaceAt(200, 136, 0, LAYER.Back), lobbySurfaceAt(LOBBY_RAFT.x0 + 10, LOBBY_RAFT.y, 0)],
    ['floor', 'stufe1', 'hinten3', 'floss'],
  );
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
/** Wie ein Daumen: Stick in Richtung Ziel, bis die Figur da ist, dann loslassen */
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
/** SPRUNG `ms` lang gehalten (Stick dabei `dx`), danach bis zur Landung weiter – gibt die höchste Fußhöhe zurück */
const jump = (id: string, ms: number, dx = 0) => {
  hall.input(id, dx, 0, now);
  hall.jump(id, true, now);
  let top = hall.posOf(id)!.y;
  for (let t = 0; t < 2500; t += 10) {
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
const put = (id: string, x: number, ground: string, z?: LobbyLayer) => hall.place(id, x, ground === 'floor' ? LOBBY.FLOOR_Y : ground === 'floss' ? LOBBY_RAFT.y : plat(ground).y, ground, z);

yes('Sechs Spiele für die Automaten der klassischen Halle', new Set(hall.cabs).size === 6 && hall.cabs.every((k) => ARCADE_KINDS.includes(k)));
hall.sync([{ id: 'a', connected: true, name: 'Anna' }]);
eq('Neuer Spieler steht unten am Turm (Startreihe, Boden, Ebene „beides“)', [hall.posOf('a'), info('a').ground, info('a').z], [lobbySlots(1)[0], 'floor', LAYER.Both]);
eq('Snapshot kompakt: [x, y, Blick, Ebene, Sprünge, Pose, Schläge, Treffer]', fig('a'), [lobbySlots(1)[0].x, LOBBY.FLOOR_Y, 1, LAYER.Both, 0, POSE.Stand, 0, 0]);
eq('Ohne Laufen kein Snapshot der Figuren', hall.snapshot(false).walk, null);
eq('Noch kein Ziel, kein Rekord', [hall.snapshot(true).walk!.goal, hall.snapshot(true).walk!.best], [null, null]);

// Schwerkraft, Boden, Wände
hall.place('a', 420, 60, null);
run(1500);
eq('Schwerkraft: aus der Luft fällt die Figur auf den Boden und bleibt dort', [info('a').y, info('a').ground, fig('a')[5]], [LOBBY.FLOOR_Y, 'floor', POSE.Stand]);
put('a', 300, 'floor');
const x0 = hall.posOf('a')!.x;
hold('a', 1, 0, 1000);
const moved = hall.posOf('a')!.x - x0;
yes('1 s Stick rechts: ~80 px weit (Beschleunigung eingerechnet)', moved > 68 && moved <= 80, `${moved.toFixed(1)} px`);
eq('Blick nach rechts, läuft', [fig('a')[2], fig('a')[5]], [1, POSE.Walk]);
hold('a', 1, 0, 3000);
eq('Rechte Wand hält', hall.posOf('a')!.x, LOBBY.X_MAX);
hall.input('a', 1, 0, now);
run(LOBBY.STICK_STALE_MS + 600);
const xs = hall.posOf('a')!.x;
run(500);
eq('Stick ohne Nachschub → bleibt stehen (Handy weg)', [hall.posOf('a')!.x, fig('a')[5]], [xs, POSE.Stand]);
put('a', 420, 'floor');
hall.input('a', -9, 0, now);
run(100);
yes('Riesenwerte vom Handy werden gekappt', 420 - hall.posOf('a')!.x <= LOBBY.RUN * 0.1 + 0.5);
hall.input('a', 0, 0, now);
run(300);

// Springen: variable Höhe
put('a', 380, 'floor');
run(200);
const heights = [0, 80, 140, 200, 400].map((ms) => LOBBY.FLOOR_Y - jump('a', ms));
yes('Tipp ≈ 24 px hoch (reicht für eine Blockstufe à 16 px)', heights[0] > 21 && heights[0] < 27, heights[0].toFixed(1));
yes('Länger halten = höher (variable Sprunghöhe)', heights.every((h, i) => i === 0 || h >= heights[i - 1] - 0.01) && heights[2] > heights[0] + 5, heights.map((h) => h.toFixed(1)).join(' / '));
yes('Ganz gehalten ≈ 43 px', heights[4] > 40.5 && heights[4] < 46, heights[4].toFixed(1));
eq('Nach jedem Sprung wieder auf dem Boden, Sprung-Zähler zählt', [info('a').ground, fig('a')[4]], ['floor', 5]);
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
let landed = false;
for (let t = 0; t < 1000 && !landed; t += 10) {
  now += 10;
  hall.step(now);
  const i = info('a');
  if (i.vy > 0 && LOBBY.FLOOR_Y - i.y < 6) {
    hall.jump('a', true, now);
    hall.jump('a', false, now);
    landed = true;
  }
}
run(150);
eq('Sprung-Puffer: kurz vor der Landung gedrückt → springt gleich wieder', [fig('a')[4] - j0, fig('a')[5]], [8, POSE.Air]);
run(1200);
hall.input('a', 0, -1, now);
run(LOBBY.TICK_MS * 2);
eq('Stick hoch (keine Leiter in der Nähe) = Sprung', [fig('a')[4] - j0, fig('a')[5]], [9, POSE.Air]);
hall.input('a', 0, 0, now);
run(1000);
hall.input('a', 0.9, -0.3, now);
run(LOBBY.TICK_MS * 2);
eq('Schräg laufen (Stick leicht hoch) springt nicht', fig('a')[4] - j0, 9);
hall.input('a', 0, 0, now);
run(300);

// Halbstufen: vom Boden nach rechts die Bretter-Treppe hinauf, ohne zu springen
const jb = fig('a')[4];
const seen: string[] = [];
{
  put('a', 100, 'floor');
  let last = -Infinity;
  run(2600, () => {
    if (now - last >= 250) {
      hall.input('a', 1, 0, now);
      last = now;
    }
    const g = info('a').ground;
    if (g && seen[seen.length - 1] !== g) seen.push(g);
  });
  hall.input('a', 0, 0, now);
}
eq('Halbstufen: vom Boden die Treppe hinauf, ohne zu springen', [seen.slice(0, 6), fig('a')[4] - jb], [['floor', 'stufe1', 'stufe2', 'stufe3', 'stufe4', 'stufe5'], 0]);
yes('… am Ende der Treppe ist die Lücke – man fällt hinunter', info('a').ground === 'floor' || info('a').ground === null);
run(800);

// Lücke, Mauer (fest), Bretter von unten/oben/durchfallen
put('a', 236, 'stufe5');
jump('a', 150, 1);
eq('Über die Lücke auf die breite Stufe', info('a').ground, 'stufe6');
walkTo('a', 282);
hold('a', 1, 0, 600);
eq('Seitlich hält die Mauer (fest)', [info('a').x.toFixed(1), info('a').ground], [(plat('mauer').x0 - LOBBY.HALF_W).toFixed(1), 'stufe6']);
hall.input('a', 0, 0, now);
walkTo('a', 280);
jump('a', 140, 1);
run(400);
yes('Mit Anlauf über die Mauer gehüpft', info('a').ground === 'stufe6' && info('a').x > plat('mauer').x1, `x ${info('a').x.toFixed(1)} ${info('a').ground}`);
put('a', 296, 'floor');
run(100);
let minHead = 999;
hall.jump('a', true, now);
run(600, () => (minHead = Math.min(minHead, info('a').y - LOBBY.FIG_H)));
hall.jump('a', false, now);
run(800);
yes('Vom Boden unter der Mauer hochgesprungen: Kopf stößt unten an (fest)', Math.abs(minHead - (plat('mauer').y + plat('mauer').h)) < 0.5, minHead.toFixed(1));
put('a', 180, 'floor');
jump('a', 400);
eq('Gerade hoch: von unten durch die Stufe (Brett) und darauf gelandet', info('a').ground, 'stufe3');
hall.input('a', 0, 1, now);
run(400);
hall.input('a', 0, 0, now);
run(300);
eq('Stick runter auf einem Brett → fällt durch (auf den Boden)', info('a').ground, 'floor');
put('a', 336, 'ecke1');
hall.input('a', 0, 1, now);
run(400);
hall.input('a', 0, 0, now);
eq('Stick runter auf einem Steinblock (keine Leiter darüber) → bleibt oben', info('a').ground, 'ecke1');
// Kanten-Gnade: vom Steinblock laufen und gleich danach springen
put('a', 354, 'ecke1');
hall.input('a', 1, 0, now);
let leftAt = 0;
for (let t = 0; t < 1500 && !leftAt; t += 10) {
  now += 10;
  hall.step(now);
  if (!info('a').ground && !info('a').climb) leftAt = now;
}
now += 60;
hall.jump('a', true, now);
hall.step(now);
run(LOBBY.TICK_MS);
hall.jump('a', false, now);
yes('Kanten-Gnade: kurz nach der Kante gedrückt → springt noch', info('a').vy < -50, `vy ${info('a').vy.toFixed(0)}`);
hall.input('a', 0, 0, now);
run(1500);

// Ebenen: vorn fällt durch hinten und umgekehrt, beides landet überall
hall.place('a', 230, 100, null, LAYER.Front);
run(1500);
eq('Vorn über dem hinteren Gang fallen gelassen → fällt hindurch, landet vorn bzw. am Boden', [info('a').ground !== 'hinten2', info('a').z !== LAYER.Back], [true, true]);
hall.place('a', 230, 100, null, LAYER.Back);
run(1500);
eq('Hinten → landet auf dem hinteren Gang', [info('a').ground, info('a').z], ['hinten2', LAYER.Back]);
hall.place('a', 230, 160, null, LAYER.Back);
run(1500);
eq('Hinten unter den vorderen Stufen → fällt hindurch bis auf den Boden', [info('a').ground, info('a').z], ['floor', LAYER.Both]);
put('a', 348, 'ecke1o');
walkTo('a', 300);
eq('Von der Ecke („beides“) nach links hinter den Turm → Ebene hinten', [info('a').ground, info('a').z, fig('a')[3]], ['hinten1', LAYER.Back, LAYER.Back]);
walkTo('a', 348);
eq('… und zurück auf die Ecke → beides', [info('a').ground, info('a').z], ['ecke1o', LAYER.Both]);
walkTo('a', 230);
hall.jump('a', true, now);
run(500);
hall.jump('a', false, now);
run(800);
yes('Hinten hochgesprungen: kein Kopfstoß an vorderen Teilen, landet wieder hinten', info('a').z === LAYER.Back && !!info('a').ground?.startsWith('hinten'));

// Leiter
put('a', 348, 'ecke1');
hall.input('a', 0, -1, now);
run(LOBBY.TICK_MS * 2);
eq('Stick hoch an der Leiter: klettert (kein Sprung)', [info('a').climb, fig('a')[5]], ['leiter', POSE.Climb]);
const yc = info('a').y;
let last = now;
run(400, () => {
  if (now - last >= 200) (hall.input('a', 0, -1, now), (last = now));
});
yes('… nach oben (Klettertempo)', yc - info('a').y > LOBBY.CLIMB_V * 0.3, (yc - info('a').y).toFixed(1));
hall.input('a', 0, 0, now);
const yStill = info('a').y;
run(500);
eq('Stick los: hängt ruhig an der Leiter', [info('a').climb, info('a').y], ['leiter', yStill]);
hold('a', 0, -1, 1500);
eq('Oben angekommen: steht auf der Holzecke', [info('a').climb, info('a').ground, info('a').y], [null, 'ecke1o', plat('ecke1o').y]);
hall.input('a', 0, 0, now);
run(200);
hall.input('a', 0, 1, now);
run(LOBBY.TICK_MS * 2);
eq('Oben Stick runter an der Leiter: klettert hinunter (statt durchs Brett zu fallen)', info('a').climb, 'leiter');
hold('a', 0, 1, 1500);
eq('Unten angekommen: steht auf dem Steinblock', [info('a').climb, info('a').ground], [null, 'ecke1']);
hall.input('a', 0, 0, now);
hold('a', 0, -1, 400);
hall.input('a', 1, 0, now);
hall.jump('a', true, now);
run(LOBBY.TICK_MS);
eq('SPRUNG an der Leiter: springt ab (zur Stick-Seite)', [info('a').climb, info('a').vy < 0, info('a').vx > 0], [null, true, true]);
hall.jump('a', false, now);
hall.input('a', 0, 0, now);
run(1500);
put('a', 348, 'ecke1');
hold('a', 0, -1, 400);
hall.input('a', -1, 0.1, now);
run(LOBBY.TICK_MS);
eq('Stick zur Seite: lässt los und fällt', [info('a').climb, info('a').ground === null], [null, true]);
hall.input('a', 0, 0, now);
run(1500);
hall.place('a', 348, 230, null, LAYER.Front);
hall.input('a', 0, -1, now);
run(400);
eq('Fällt jemand an der Leiter vorbei und hält Stick hoch: greift zu', info('a').climb, null);
hall.place('a', 348, 190, null, LAYER.Front);
hall.input('a', 0, -1, now);
run(LOBBY.TICK_MS * 2);
eq('In der Luft vor der Leiter mit Stick hoch: greift zu', info('a').climb, 'leiter');
hall.input('a', 0, 0, now);
put('a', 92, 'ecke2');
hold('a', 0, -1, 1200);
eq('Ranke: genauso hinauf auf das Brett oben', [info('a').climb, info('a').ground], [null, 'ecke2o']);
hall.input('a', 0, 0, now);
run(200);

// Floß
{
  const R = LOBBY_RAFT;
  const period = 2 * (R.travelMs + R.pauseMs);
  now = Math.ceil(now / period) * period + 100; // Floß liegt links an
  put('a', 186, 'gang3a');
  hall.step(now);
  walkTo('a', 200);
  eq('Aufs Floß gelaufen', info('a').ground, 'floss');
  const ax = info('a').x;
  run(R.pauseMs + R.travelMs);
  yes('Floß nimmt mit nach rechts', info('a').ground === 'floss' && info('a').x - ax > R.x1 - R.x0 - 2, `${(info('a').x - ax).toFixed(1)} px`);
  walkTo('a', 284);
  eq('… drüben aufs Brett vor dem Schleim', info('a').ground, 'gang3b');
}

// Schleim
put('a', 408, 'schleim1');
const ys = info('a').y;
const peak = jump('a', 500, 0);
yes('SPRUNG auf dem Schleim schleudert hoch (≈ doppelt so hoch wie ein Sprung)', ys - peak > 85, (ys - peak).toFixed(1));
put('a', 304, 'schleim2');
jump('a', 500, -1);
eq('Schleim an der oberen Ecke schleudert auf die Spitze (Ebene hinten)', [info('a').ground, info('a').z], ['spitze', LAYER.Back]);
hall.place('a', 408, 120, null, LAYER.Front);
let bounces = 0;
let prevVy = 0;
run(3000, () => {
  const v = info('a').vy;
  if (prevVy > 0 && v < 0) bounces++;
  prevVy = v;
});
yes('Auf den Schleim gefallen: federt zurück, immer schwächer, bis man steht', bounces >= 2 && info('a').ground === 'schleim1', `${bounces}× ${info('a').ground}`);

// Kopf-Hopser und Auseinanderschieben
hall.sync(['a', 'b'].map((id) => ({ id, connected: true, name: id.toUpperCase() })));
put('a', 413, 'floor');
hall.place('b', 415, 200, null);
const jhb = fig('b')[4];
let bounced = false;
run(1500, () => {
  const i = info('b');
  if (i.vy < 0 && i.y < LOBBY.FLOOR_Y - 20) bounced = true;
});
yes('Auf einen Kopf gefallen → federt hoch (zählt als Sprung)', bounced && fig('b')[4] >= jhb + 1, `Sprünge ${fig('b')[4]}`);
eq('… der untere bleibt stehen, man rutscht herunter', [info('a').y, Math.abs(info('b').x - info('a').x) > LOBBY.HEAD_DX], [LOBBY.FLOOR_Y, true]);
put('a', 380, 'floor');
put('b', 382, 'floor');
run(1500);
yes('Auf derselben Fläche: sanft auseinandergeschoben', Math.abs(info('a').x - info('b').x) >= LOBBY.PUSH_DX - 0.5, (info('a').x - info('b').x).toFixed(1));

// SCHLAG
{
  put('a', 360, 'floor');
  put('b', 372, 'floor');
  run(100);
  // a schaut nach rechts (zu b)
  hall.input('a', 0.3, 0, now);
  run(LOBBY.TICK_MS);
  hall.input('a', 0, 0, now);
  put('b', info('a').x + 10, 'floor');
  const bx = info('b').x;
  yes('SCHLAG wird angenommen', hall.punch('a', now));
  run(LOBBY.TICK_MS);
  eq('Snapshot: Schlag-Zähler und Pose beim Schläger, Treffer-Zähler und Taumeln beim Getroffenen', [fig('a')[6], fig('a')[5], fig('b')[7], fig('b')[5]], [1, POSE.Punch, 1, POSE.Hurt]);
  run(1200);
  yes('Getroffen: fliegt ein Stück weg (vom Schläger weg)', info('b').x - bx > 20, `${(info('b').x - bx).toFixed(1)} px`);
  eq('Danach wieder normal', [fig('a')[5], fig('b')[5]], [POSE.Stand, POSE.Stand]);
  // Abklingzeit
  put('b', info('a').x + 10, 'floor');
  yes('Zweiter Schlag sofort danach geht nicht (Abklingzeit)', hall.punch('a', now) && !hall.punch('a', now + 100));
  run(LOBBY.PUNCH_CD + 50);
  // Schutzzeit: b wurde gerade getroffen
  const hb = fig('b')[7];
  put('b', info('a').x + 10, 'floor');
  hall.punch('a', now);
  run(LOBBY.TICK_MS);
  eq('Kurz nach einem Treffer geschützt (nicht dauerhaft festschlagbar)', fig('b')[7], hb);
  run(LOBBY.GUARD_MS + 200);
  // Außer Reichweite / hinter dem Rücken / andere Ebene
  const h0 = fig('b')[7];
  put('b', info('a').x + LOBBY.PUNCH_REACH + 8, 'floor');
  hall.punch('a', now);
  run(LOBBY.PUNCH_CD + 50);
  put('b', info('a').x - 10, 'floor');
  hall.punch('a', now);
  run(LOBBY.PUNCH_CD + 50);
  eq('Zu weit weg oder hinter dem Rücken: kein Treffer', fig('b')[7], h0);
  put('a', 230, 'hinten2');
  hall.input('a', 1, 0, now);
  run(LOBBY.TICK_MS);
  hall.input('a', 0, 0, now);
  hall.place('b', info('a').x + 8, plat('hinten2').y, null, LAYER.Front);
  hall.punch('a', now);
  run(LOBBY.TICK_MS);
  eq('Andere Ebene (hinten gegen vorn): kein Treffer', fig('b')[7], h0);
  run(1500);
  // Von der Kante schubsen: b steht auf einem Trittstein, a daneben auf dem hinteren Gang
  put('b', 140, 'tritt1');
  put('a', 168, 'hinten3');
  walkTo('a', 160);
  hall.input('a', -0.3, 0, now);
  run(LOBBY.TICK_MS);
  hall.input('a', 0, 0, now);
  put('b', info('a').x - 12, 'hinten3');
  run(LOBBY.GUARD_MS);
  hall.punch('a', now);
  run(1500);
  yes('Schlag schubst von der Kante (fällt auf die Trittsteine bzw. den Boden)', info('b').ground !== 'hinten3', String(info('b').ground));
  // Von der Leiter geschlagen
  put('b', 348, 'ecke1');
  hold('b', 0, -1, 150);
  put('a', 338, 'ecke1');
  hall.input('a', 0.3, 0, now);
  run(LOBBY.TICK_MS);
  hall.input('a', 0, 0, now);
  hall.input('b', 0, 0, now);
  yes('(b hängt an der Leiter)', info('b').climb === 'leiter');
  run(LOBBY.GUARD_MS);
  hall.punch('a', now);
  run(LOBBY.TICK_MS);
  eq('Wer an der Leiter hängt und getroffen wird, fällt herunter', [info('b').climb, fig('b')[5]], [null, POSE.Hurt]);
  run(1500);
  hall.input('b', 0, -1, now);
  put('b', 348, 'ecke1');
  hold('b', 0, -1, 200);
  eq('Wer klettert, schlägt nicht (Hände an der Leiter)', hall.punch('b', now + 2000), false);
  hall.input('b', 0, 0, now);
  run(300);
  // Getroffen: kurz keine Eingabe
  put('a', 300, 'floor');
  put('b', 310, 'floor');
  hall.input('a', 0.3, 0, now);
  run(LOBBY.TICK_MS);
  hall.input('a', 0, 0, now);
  put('b', info('a').x + 9, 'floor');
  run(LOBBY.GUARD_MS);
  hall.punch('a', now);
  hall.input('b', -1, 0, now);
  hall.jump('b', true, now);
  run(LOBBY.STUN_MS - 100);
  hall.jump('b', false, now);
  yes('Beim Taumeln zählen Stick und SPRUNG nicht', info('b').vx >= 0 && fig('b')[4] === info('b').jumps, `vx ${info('b').vx.toFixed(0)}`);
  hall.input('b', 0, 0, now);
  run(1000);
}

// ---------------------------------------------------------------- Turm: Eingabeplan auf der echten Physik
interface RunResult {
  goal: boolean;
  ms: number;
  rec: boolean;
  failed: boolean;
  step: number;
  /** Welche Stellen der Weg dabei benutzt hat (Leiter, Ranke, Floß, Schleim) */
  used: Set<string>;
}
/** Weg `route` mit Figur `id` (Takt 20 Hz wie das Handy) – bis zum Pokal oder bis er scheitert */
function runRoute(id: string, route: readonly LobbyRouteStep[], maxMs = 60000): RunResult {
  const d = lobbyDriver(route);
  let held = false;
  const used = new Set<string>();
  const n0 = hall.snapshot(true).walk!.goal?.n ?? 0;
  for (let t = 0; t < maxMs && !d.failed; t += LOBBY.TICK_MS) {
    now += LOBBY.TICK_MS;
    const i = info(id);
    if (i.climb) used.add(i.climb);
    if (i.ground === 'floss' || i.ground === 'schleim1' || i.ground === 'schleim2') used.add(i.ground);
    const c = lobbyDrive(d, { x: i.x, y: i.y, z: i.z, air: !i.ground && !i.climb, climb: !!i.climb }, now);
    hall.input(id, c.sx, c.sy, now);
    if (c.jump !== held) hall.jump(id, (held = c.jump), now);
    hall.step(now);
    const g = hall.snapshot(true).walk!.goal;
    if (g && g.n > n0 && g.id === id) {
      hall.jump(id, false, now);
      hall.input(id, 0, 0, now);
      return { goal: true, ms: g.ms, rec: g.rec, failed: false, step: d.i, used };
    }
  }
  hall.jump(id, false, now);
  hall.input(id, 0, 0, now);
  return { goal: false, ms: 0, rec: false, failed: d.failed, step: d.i, used };
}
/** Zurück auf den Boden (wie ein Bot: durch Bretter fallen, von Blöcken zur Kante laufen) */
function down(id: string) {
  for (let t = 0; t < 15000 && info(id).ground !== 'floor'; t += LOBBY.TICK_MS) {
    const i = info(id);
    const p = i.ground && i.ground !== 'floor' && i.ground !== 'floss' ? plat(i.ground) : undefined;
    let sx = 0;
    let sy = 0;
    if (i.climb) sy = 1;
    else if (i.ground === 'floss' || p?.thin) sy = 1;
    else if (p) sx = p.id === 'spitze' || i.x - p.x0 > p.x1 - i.x ? 1 : -1;
    else sx = 1;
    hall.input(id, sx, sy, now);
    now += LOBBY.TICK_MS;
    hall.step(now);
  }
  hall.input(id, 0, 0, now);
  run(300);
}

hall = new LobbyHall();
now = 5_000_000;
hall.sync([
  { id: 'a', connected: true, name: 'Anna' },
  { id: 'b', connected: true, name: 'Ben' },
  { id: 'bot', connected: true, name: 'Bot Rudi', bot: true },
]);
run(500);
const std = runRoute('a', LOBBY_ROUTES.standard);
yes('Turm, ganzer Weg (Treppe, Lücke, Mauer, Leiter, hinten, Trittsteine, Ranke, Floß, Schleim) erreicht den Pokal', std.goal, `Schritt ${std.step}`);
eq(
  '… und benutzt Leiter, Ranke, Floß und Schleimblock',
  ['leiter', 'ranke', 'floss', 'schleim2'].map((k) => std.used.has(k)),
  [true, true, true, true],
);
yes('… fehlerfrei in ≈ 12–25 s (Anfänger mit Fehlern brauchen länger)', std.ms > 12000 && std.ms < 25000, `${std.ms} ms`);
eq('… erste Zeit = Rekord des Abends', [std.rec, hall.record(now)], [true, { id: 'a', name: 'Anna', ms: std.ms }]);
eq('Jubel-Pose oben auf der Spitze', [fig('a')[5], info('a').ground], [POSE.Cheer, 'spitze']);
run(LOBBY.CHEER_MS + 100);
eq('… danach wieder normal', fig('a')[5], POSE.Stand);
const n1 = hall.snapshot(true).walk!.goal!.n;
walkTo('a', LOBBY_GOAL.x + 30);
walkTo('a', LOBBY_GOAL.x);
eq('Oben bleiben und den Pokal nochmal berühren zählt nicht (erst wieder vom Boden)', hall.snapshot(true).walk!.goal!.n, n1);
down('a');
eq('Wieder runter auf den Boden', info('a').ground, 'floor');
const shortcut = runRoute('a', LOBBY_ROUTES.schleim);
yes(
  'Abkürzung über den Schleimblock unten erreicht den Pokal schneller',
  shortcut.goal && shortcut.ms < std.ms && shortcut.used.has('schleim1') && !shortcut.used.has('leiter'),
  `${shortcut.ms} / ${std.ms} ms`,
);
eq('… und ist der neue Rekord', [shortcut.rec, hall.record(now)?.ms], [true, shortcut.ms]);
down('a');
const weak = runRoute(
  'a',
  LOBBY_ROUTES.schleim.map((s) => (s.hold && s.hold > 300 ? { ...s, hold: 60 } : s)),
);
yes('Schleim nur angetippt: zu niedrig → scheitert', !weak.goal && weak.failed);
down('a');
// Von vorn (Floß) hochgesprungen: der Pokal liegt hinten oben auf dem Turm – zählt nicht
{
  const R = LOBBY_RAFT;
  const period = 2 * (R.travelMs + R.pauseMs);
  hall.place('a', 230, LOBBY.FLOOR_Y, 'floor');
  run(200);
  now = Math.ceil(now / period) * period + R.pauseMs + R.travelMs * 0.75;
  hall.place('a', lobbyRaftX(now) + R.w / 2, R.y, 'floss');
  hall.place('a', lobbyRaftX(now) + R.w / 2, R.y, 'floss');
  (hall as unknown as { walkers: Map<string, { runStart: number | null }> }).walkers.get('a')!.runStart = now;
  const nGoal = hall.snapshot(true).walk!.goal!.n;
  hall.jump('a', true, now);
  run(700);
  hall.jump('a', false, now);
  run(600);
  eq('Vom Floß (vorn) unter dem Pokal hochgesprungen: kein Ziel, landet vorn', [hall.snapshot(true).walk!.goal!.n, info('a').z], [nGoal, LAYER.Front]);
  down('a');
}
const lift = runRoute('b', LOBBY_ROUTES.standard);
eq('Ben schafft es auch, ist aber langsamer: kein Rekord, Rekord bleibt', [lift.goal, lift.rec, hall.record(now)?.name], [true, false, 'Anna']);
down('b');
put('bot', 300, 'floor');
run(300);
const botRun = runRoute('bot', LOBBY_ROUTES.schleim);
eq('Bot im Ziel: Zeit ja, Rekord nein (nur Menschen)', [botRun.goal, botRun.rec, hall.record(now)?.name], [true, false, 'Anna']);
down('bot');
// Uhr: zurück auf den Boden = von vorn
put('a', 100, 'floor');
hold('a', 1, 0, 600);
eq('Auf der Treppe: Uhr läuft', info('a').running, true);
hall.input('a', 0, 1, now);
run(600);
hall.input('a', 0, 0, now);
eq('Zurück auf dem Boden: Uhr aus', [info('a').ground, info('a').running], ['floor', false]);
// Bots dürfen den Rekord halten, wenn eingeschaltet (Ausprobieren)
{
  const h2 = new LobbyHall({ countBots: true });
  const keep = hall;
  hall = h2;
  h2.sync([{ id: 'bot', connected: true, name: 'Bot Rudi', bot: true }]);
  run(300);
  const r = runRoute('bot', LOBBY_ROUTES.schleim);
  eq('Mit RECORDS_INCLUDE_BOTS hält auch ein Bot den Rekord', [r.rec, h2.record(now)?.name], [true, 'Bot Rudi']);
  hall = keep;
}
// Neuer Abend (6 Uhr morgens) = neuer Rekord
{
  const h3 = new LobbyHall();
  const keep = hall;
  hall = h3;
  now = new Date(2026, 11, 3, 22, 0).getTime();
  h3.sync([{ id: 'a', connected: true, name: 'Anna' }]);
  run(300);
  runRoute('a', LOBBY_ROUTES.schleim);
  const late = new Date(2026, 11, 4, 5, 30).getTime();
  const next = new Date(2026, 11, 4, 18, 0).getTime();
  eq('Rekord gilt bis 6 Uhr morgens, am nächsten Abend ist er weg', [h3.record(late)?.name, h3.record(next)], ['Anna', null]);
  hall = keep;
}

// ---------------------------------------------------------------- Startreihe, Offline, Takt
hall = new LobbyHall();
now = 9_000_000;
hall.sync([{ id: 'a', connected: true, name: 'Anna' }]);
run(300);
hold('a', 1, 0, 500);
hall.input('a', 0, 0, now);
run(300);
const ax = hall.posOf('a')!.x;
hall.sync(['a', 'b', 'c', 'd'].map((id) => ({ id, connected: true })));
run(4000);
const slots = lobbySlots(4);
yes(
  'Neuankömmlinge stehen unten am Turm in der Startreihe, die Reihe rückt zusammen',
  ['b', 'c', 'd'].every((id, i) => Math.abs(hall.posOf(id)!.x - slots[i + 1].x) < 1.5 && info(id).ground === 'floor'),
);
eq('Wer schon gelaufen ist, bleibt, wo er ist', Math.round(hall.posOf('a')!.x), Math.round(ax));
hall.sync(['a', 'b', 'c', 'd'].map((id) => ({ id, connected: id !== 'b' })));
eq('Offline: Stick, Sprung und Schlag werden ignoriert', [hall.input('b', 1, 0, now), hall.jump('b', true, now), hall.punch('b', now)], [false, false, false]);
run(200);
eq('Offline: Figur bleibt (grau) stehen', fig('b')?.[1], LOBBY.FLOOR_Y);
hall.sync(['a', 'b', 'c', 'd'].map((id) => ({ id, connected: true })));
let quiet = 0;
for (let i = 0; i < 20; i++) {
  now += LOBBY.TICK_MS;
  if (hall.step(now)) quiet++;
}
eq('Steht alles still: kein Takt meldet eine Änderung', quiet, 0);
hall.input('a', 1, 0, now);
let busy = 0;
for (let i = 0; i < 10; i++) {
  now += LOBBY.TICK_MS;
  if (hall.step(now)) busy++;
}
hall.input('a', 0, 0, now);
eq('Läuft jemand: jeder Takt meldet eine Änderung', busy, 10);
hall.reset();
eq('Lobby verlassen: keine Figuren mehr', Object.keys(hall.snapshot(true).walk!.figs).length, 0);

// ---------------------------------------------------------------- Im echten Raum (Socket.IO)
// Kein TV im Test-Raum → ohne das schaltet er nach `HANDY.GRACE_MS` in den Handy-Modus, und dort läuft niemand am Turm
process.env.HANDY_MODUS ??= '0';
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
yes('Raum: Lobby im state, Arcade = Laufen am Turm, alle drei Figuren unten', !!anna.live?.lobby?.walk && [anna, ben, cleo].every((c) => figOf(anna, c.id)?.[1] === LOBBY.FLOOR_Y));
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
ben.s.emit('lobby:jump', true);
await until(() => figOf(anna, ben.id)?.[5] === POSE.Air, 1000);
eq('Raum: SPRUNG kommt am TV an (Zähler, Pose Luft)', [figOf(anna, ben.id)?.[4], figOf(anna, ben.id)?.[5]], [1, POSE.Air]);
ben.s.emit('lobby:jump', false);
await until(() => figOf(anna, ben.id)?.[5] === POSE.Stand);
// Schlag über das Netz: Ben stellt sich neben Anna, schaut zu ihr und schlägt
{
  // Anna steht still in der Startreihe
  let prevX = -1;
  await until(() => {
    const x = figOf(anna, anna.id)?.[0] ?? -1;
    const still = x === prevX;
    prevX = x;
    return still;
  }, 3000);
  const ax0 = figOf(anna, anna.id)![0];
  await steer(ben, ax0 - 9);
  ben.s.emit('lobby:move', { x: 0.25, y: 0 });
  await until(() => figOf(anna, ben.id)?.[2] === 1, 800);
  ben.s.emit('lobby:move', { x: 0, y: 0 });
  await sleep(150);
  const gap = (figOf(anna, anna.id)?.[0] ?? 0) - (figOf(anna, ben.id)?.[0] ?? 0);
  ben.s.emit('lobby:punch');
  await until(() => (figOf(anna, anna.id)?.[7] ?? 0) >= 1, 1500);
  eq(`Raum: SCHLAG trifft – Zähler bei beiden im Stand (Ben schlägt, Anna getroffen; Abstand ${gap.toFixed(1)} px)`, [figOf(anna, ben.id)?.[6], figOf(anna, anna.id)?.[7]], [1, 1]);
  let far = 0;
  const endFly = Date.now() + 1200;
  while (Date.now() < endFly) {
    far = Math.max(far, (figOf(anna, anna.id)?.[0] ?? 0) - ax0);
    await sleep(30);
  }
  yes('Raum: Anna fliegt ein Stück weg (und schlendert danach zurück in die Startreihe)', far > 15, `${far.toFixed(1)} px`);
}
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

// Turm über das Netz (Cleo, wie ein Handy mit 20-Hz-Ständen): Abkürzung über den Schleim
{
  const d = lobbyDriver(LOBBY_ROUTES.schleim);
  let held = false;
  let sent = '';
  let stateT = 0;
  let stateAt = 0;
  type Got = { goal: { name: string; ms: number; rec: boolean }; best: { name: string } };
  let got = null as Got | null;
  const end = Date.now() + 40000;
  while (Date.now() < end && !d.failed) {
    const walk = cleo.live?.lobby?.walk;
    const f = walk?.figs[cleo.id];
    if (walk?.goal?.id === cleo.id) {
      got = walk as unknown as Got;
      break;
    }
    if (f && walk) {
      // Serverzeit mitführen (steht alles still, kommen keine Stände – das Floß fährt trotzdem)
      if (walk.t !== stateT) {
        stateT = walk.t;
        stateAt = Date.now();
      }
      const climb = f[5] === POSE.Climb;
      const on = climb ? null : lobbySurfaceAt(f[0], f[1], walk.t, f[3]);
      const c = lobbyDrive(d, { x: f[0], y: f[1], z: f[3], air: !climb && !on, climb, at: walk.t }, walk.t + Date.now() - stateAt);
      const key = `${c.sx},${c.sy}`;
      if (key !== sent || c.sx || c.sy) cleo.s.emit('lobby:move', { x: c.sx, y: c.sy });
      sent = key;
      if (c.jump !== held) cleo.s.emit('lobby:jump', (held = c.jump));
    }
    await sleep(25);
  }
  cleo.s.emit('lobby:jump', false);
  cleo.s.emit('lobby:move', { x: 0, y: 0 });
  eq('Raum: Cleo klettert per Handy auf den Turm → Ziel mit Name, Zeit, Rekord', [!!got, got?.goal.name, got?.goal.rec, got?.best.name], [true, 'Cleo', true, 'Cleo']);
  await sleep(300);
  eq('Raum: Rekord steht auch bei den anderen im Stand (Zähler fürs Ziel)', [anna.live?.lobby?.walk?.best?.name, (anna.live?.lobby?.walk?.goal?.n ?? 0) >= 1], ['Cleo', true]);
}

const cx = figOf(anna, ben.id);
anna.s.emit('vip:showBoard', true);
await sleep(150);
eq('Raum: Leaderboard auf dem TV → kein Laufen', anna.live?.lobby?.walk ?? null, null);
ben.s.emit('lobby:move', { x: 1, y: 0 });
ben.s.emit('lobby:jump', true);
ben.s.emit('lobby:punch');
await sleep(300);
ben.s.emit('lobby:move', { x: 0, y: 0 });
ben.s.emit('lobby:jump', false);
anna.s.emit('vip:showBoard', false);
await sleep(150);
eq('Raum: Stick, Sprung und Schlag werden ohne Laufen ignoriert', [figOf(anna, ben.id)?.[0], figOf(anna, ben.id)?.[4], figOf(anna, ben.id)?.[6]], [cx?.[0], cx?.[4], cx?.[6]]);
anna.s.emit('vip:mode', 'party');
await sleep(150);
eq('Raum: Party-Modus → kein Laufen, die klassische Halle hat ihre Automaten', [anna.live?.lobby?.walk ?? null, anna.live?.lobby?.cabs.length], [null, 6]);
anna.s.emit('vip:mode', 'arcade');
await sleep(150);
eq('Raum: Rekord des Abends bleibt über den Moduswechsel', anna.live?.lobby?.walk?.best?.name, 'Cleo');
anna.s.emit('vip:arcadeVote', true);
await sleep(100);
const pick = ARCADE_KINDS.find((k) => k === 'sumo') ?? ARCADE_KINDS[0];
ben.s.emit('arcade:vote', pick);
cleo.s.emit('arcade:vote', pick);
await until(() => Object.keys(anna.live?.arcadeVote?.votes ?? {}).length === 2);
eq('Raum: Stimmen aus der Liste kommen an', anna.live?.arcadeVote?.votes[ben.id], pick);
ben.s.emit('vip:start', { mode: 'top' });
await sleep(150);
eq('Raum: nur der VIP startet (Ben kann nicht)', anna.live?.phase, 'lobby');
anna.s.emit('vip:start', { mode: 'top' });
await sleep(250);
eq('Raum: VIP startet die meisten Stimmen', [anna.live?.phase, anna.live?.intro?.kind ?? anna.live?.mini?.kind], ['intro', pick]);
eq('Raum: außerhalb der Lobby keine Halle', anna.live?.lobby ?? null, null);

for (const c of [anna, ben, cleo]) c.s.disconnect();
ioServer.close();
console.log(fails ? `\n${fails} Fehler` : '\nAlles ok');
process.exit(fails ? 1 : 0);
