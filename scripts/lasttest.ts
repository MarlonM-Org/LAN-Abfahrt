/**
 * Lasttest: N Bots spielen echte Spiele, ein zusätzlicher Mess-Client hängt wie ein TV am Server, ein „Mess-Handy“
 * (verbunden, aber nicht beigetreten) bekommt, was der Raum an alle Handys schickt (Handy-Fassung, Ticket 3 – Bots bekommen
 * wie der TV den vollen Stand). „Handy ↓“ = Mess-Handy + was ein Bot nur für sich bekommt (`private`, Toasts …).
 * Mess-Client und Mess-Handy bestätigen jeden Stand wie TV und Handys (`state:ack`, Flusskontrolle Ticket 6), die Bots
 * nicht; „Handy ↑“ = Eingaben eines Bots + die Bestätigungen des Mess-Handys.
 * Gemessen wird pro Spiel(-phase): Snapshots/s, Bytes pro Snapshot (Ø/95 %/max, getrennt `state`, `meta`, `private`),
 * Bytes/s pro Gerät (TV, Handys runter/hoch), Antwortzeit des Servers (`time:ping`), Server-CPU und -Speicher
 * (aus /proc, wenn der Server auf diesem Rechner läuft) und – mit LAG_PROBE – die Verzögerung seines Event-Loops.
 * Ergebnis: Tabelle in der Konsole + JSON/Markdown/CSV unter data/lasttest/ (Vorlage für docs/lasttest.md).
 *
 *   npm run lasttest                                   → 12 Bots: arena, smash, kart, igel, wackel, blitz, party – je 90 s
 *   npm run lasttest -- 12 --spiele=arena,kart --dauer=120
 *   npm run lasttest -- 12 --spiele=arena,party:240    → Dauer pro Spiel einzeln (Sekunden)
 *   npm run lasttest -- 12 --server --port=3560         → startet einen eigenen Server (Prod-Build, falls `dist/` da ist) mit LAG_PROBE
 *   npm run lasttest -- 8 --dauerlauf=120 --server      → Dauerlauf: 2 Stunden Arcade-Zufall, Speicherkurve als CSV, Hänger-Wächter
 *   URL=http://192.168.0.10:3000 npm run lasttest -- 12 → vom zweiten Rechner übers WLAN (Server-CPU dann per LAG_PROBE am Server
 *                                                         mitloggen: `LAG_PROBE=1 npm start | tee server.log`, danach --laglog=server.log)
 *
 * Weitere Optionen: --pid=<Server-PID> (sonst über den Port gesucht), --laglog=<datei>, --skill=leicht|normal|profi,
 * --out=<ordner>, --haenger=<min> (Dauerlauf: so lange darf ein Spiel laufen, Standard 15), --laut (Bot-Ausgaben zeigen).
 * Echte Handys dürfen mitspielen: Bots füllen bis N auf. Ist ein Mensch VIP, startet der Mess-Client die Spiele über die
 * Laptop-Steuerung (nur wenn er auf dem Laptop selbst läuft) – sonst das Spiel am VIP-Handy starten.
 */
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { io, type Socket } from 'socket.io-client';
import { Bot } from '../server/botclient';
import { MINI_INFO } from '../shared/games';
import { ackState } from '../shared/netdelta';
import type { GameLive, GameMeta, MiniKind } from '../shared/types';

// ------------------------------------------------------------------ Parameter

const args = process.argv.slice(2);
const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => args.includes(`--${name}`);
const COUNT = Math.min(12, Number(args.find((a) => /^\d+$/.test(a)) ?? 12));
const DEFAULT_GAMES = ['arena', 'smash', 'kart', 'igel', 'wackel', 'blitz', 'party'];
const DAUER = Number(arg('dauer') ?? 90);
const DAUERLAUF_MIN = Number(arg('dauerlauf') ?? 0);
const GAMES = DAUERLAUF_MIN ? [`random:${DAUERLAUF_MIN * 60}`] : (arg('spiele') ?? arg('spiel'))?.split(',').filter(Boolean) ?? DEFAULT_GAMES;
const SPAWN = flag('server');
const PORT = Number(arg('port') ?? process.env.PORT ?? 3000);
const URL = (process.env.URL ?? `http://localhost:${PORT}`).replace(/\/$/, '');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(arg('out') ?? path.join(root, 'data/lasttest'));
const SKILL = arg('skill');
const LOUD = flag('laut');
const LAGLOG = arg('laglog');
const HANG_MIN = Number(arg('haenger') ?? 15);
const NAMES = ['Bot Lena', 'Bot Tobi', 'Bot Jule', 'Bot Ben', 'Bot Mia', 'Bot Finn', 'Bot Ida', 'Bot Max', 'Bot Ela', 'Bot Jan', 'Bot Pia', 'Bot Ole'];
const STAMP = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString('de-DE')}] ${m}`);

// ------------------------------------------------------------------ Statistik-Helfer

interface Dist {
  n: number;
  avg: number;
  p95: number;
  max: number;
}
function dist(xs: number[]): Dist {
  if (!xs.length) return { n: 0, avg: 0, p95: 0, max: 0 };
  const s = [...xs].sort((a, b) => a - b);
  return { n: s.length, avg: s.reduce((a, b) => a + b, 0) / s.length, p95: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))], max: s[s.length - 1] };
}
/** Ø des ersten und letzten Fünftels (Reihenfolge wie gemessen) */
function fifths(xs: number[]): { anfang: number; ende: number } {
  const k = Math.max(1, Math.floor(xs.length / 5));
  const avg = (ys: number[]) => (ys.length ? Math.round(ys.reduce((a, b) => a + b, 0) / ys.length) : 0);
  return { anfang: avg(xs.slice(0, k)), ende: avg(xs.slice(-k)) };
}
const pct = (xs: number[], p: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] : 0);
const r1 = (x: number) => Math.round(x * 10) / 10;
const kb = (b: number) => r1(b / 1024);

/** Lineare Regression: Steigung (y pro x) */
function slope(pts: Array<[number, number]>): number {
  if (pts.length < 3) return 0;
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p[0], 0) / n;
  const my = pts.reduce((a, p) => a + p[1], 0) / n;
  let num = 0;
  let den = 0;
  for (const [x, y] of pts) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den ? num / den : 0;
}

// ------------------------------------------------------------------ Bytes auf der Leitung

/** Engine.IO-Paket → Bytes im WebSocket-Rahmen (Typ-Zeichen + Nutzlast + Rahmenkopf; Handy → Server zusätzlich 4 Byte Maske) */
type EnginePacket = { type: string; data?: unknown };
function wireBytes(p: EnginePacket, fromClient: boolean): number {
  const d = p.data;
  const payload = typeof d === 'string' ? 1 + Buffer.byteLength(d) : d instanceof ArrayBuffer ? d.byteLength : ArrayBuffer.isView(d) ? d.byteLength : 1;
  const head = payload < 126 ? 2 : payload < 65536 ? 4 : 10;
  return payload + head + (fromClient ? 4 : 0);
}
/** Socket.IO-Ereignisname aus dem Paket („state“, „meta“, „private“, „mini:input“ …) */
function eventName(p: EnginePacket): string {
  if (p.type !== 'message') return `engine:${p.type}`;
  if (typeof p.data !== 'string') return 'binär';
  const c = p.data[0];
  if (c === '2') return /^2(?:\/[^,]*,)?\d*\["((?:[^"\\]|\\.)*)"/.exec(p.data.slice(0, 80))?.[1] ?? 'event?';
  if (c === '3') return 'ack';
  return `sio:${c}`;
}
/** Hängt Zähler an die Engine eines Sockets – auch nach jedem Neuverbinden */
function hookBytes(sock: Socket, onIn: (ev: string, bytes: number, p: EnginePacket) => void, onOut: (ev: string, bytes: number) => void) {
  const attach = () => {
    const eng = sock.io.engine;
    eng.on('packet', (p) => onIn(eventName(p), wireBytes(p, false), p));
    eng.on('packetCreate', (p) => onOut(eventName(p), wireBytes(p, true)));
  };
  sock.io.on('open', attach);
}

// ------------------------------------------------------------------ Server-Prozess (/proc)

let CLK_TCK = 100;
try {
  CLK_TCK = Number(execSync('getconf CLK_TCK', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()) || 100;
} catch {
  /* Standard */
}
const CORES = (() => {
  try {
    return fs.readFileSync('/proc/cpuinfo', 'utf8').split('\n').filter((l) => l.startsWith('processor')).length || 1;
  } catch {
    return 1;
  }
})();

function procTicks(pid: number): number | null {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const rest = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
    return Number(rest[11]) + Number(rest[12]);
  } catch {
    return null;
  }
}
function procRssMb(pid: number): number | null {
  try {
    const m = /VmRSS:\s+(\d+)\s+kB/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'));
    return m ? Number(m[1]) / 1024 : null;
  } catch {
    return null;
  }
}
function machineJiffies(): { busy: number; total: number } | null {
  try {
    const c = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
    const total = c.reduce((a, b) => a + b, 0);
    return { busy: total - c[3] - c[4], total };
  } catch {
    return null;
  }
}
function loadAvg(): number[] {
  try {
    return fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).map(Number);
  } catch {
    return [];
  }
}
/** PID des Prozesses, der auf `port` lauscht (über /proc/net/tcp → Socket-Inode → /proc/<pid>/fd) */
function findListenerPid(port: number): number | null {
  const hex = port.toString(16).toUpperCase().padStart(4, '0');
  const inodes = new Set<string>();
  for (const f of ['/proc/net/tcp', '/proc/net/tcp6']) {
    let txt = '';
    try {
      txt = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    for (const line of txt.split('\n').slice(1)) {
      const c = line.trim().split(/\s+/);
      if (c.length > 9 && c[3] === '0A' && c[1].endsWith(`:${hex}`)) inodes.add(c[9]);
    }
  }
  if (!inodes.size) return null;
  for (const pid of fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d))) {
    let fds: string[] = [];
    try {
      fds = fs.readdirSync(`/proc/${pid}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      try {
        const m = /^socket:\[(\d+)\]$/.exec(fs.readlinkSync(`/proc/${pid}/fd/${fd}`));
        if (m && inodes.has(m[1])) return Number(pid);
      } catch {
        /* fd schon wieder zu */
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ LAG_PROBE-Zeilen

interface LagLine {
  t: number;
  p50: number;
  p99: number;
  max: number;
  cpu: number;
  rss: number;
  heap: number;
}
const lagLines: LagLine[] = [];
const serverErrors: string[] = [];
function parseLag(line: string) {
  const i = line.indexOf('[lag] ');
  if (i < 0) return false;
  try {
    lagLines.push(JSON.parse(line.slice(i + 6)) as LagLine);
  } catch {
    /* kaputte Zeile */
  }
  return true;
}
function readLagLog() {
  if (!LAGLOG) return;
  lagLines.length = 0;
  for (const l of fs.readFileSync(LAGLOG, 'utf8').split('\n')) parseLag(l);
}

let server: ChildProcess | null = null;
async function startServer(): Promise<number> {
  const prod = fs.existsSync(path.join(root, 'dist/index.html'));
  log(`Starte eigenen Server auf Port ${PORT} (${prod ? 'Prod-Build aus dist/' : 'Dev-Modus mit Vite'}, LAG_PROBE alle 2 s) …`);
  server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts', ...(prod ? ['--prod'] : [])], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), LAG_PROBE: process.env.LAG_PROBE ?? '2000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const onLine = (line: string) => {
    if (parseLag(line)) return;
    if (/error|exception|unhandled|warn/i.test(line)) serverErrors.push(`${new Date().toISOString()} ${line}`);
    if (LOUD) console.log(`  [server] ${line}`);
  };
  readline.createInterface({ input: server.stdout! }).on('line', onLine);
  readline.createInterface({ input: server.stderr! }).on('line', onLine);
  server.on('exit', (code) => {
    if (!stopping) log(`⚠️  Server beendet (Code ${code})`);
  });
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    try {
      const r = await fetch(`${URL}/`);
      if (r.ok || r.status === 404) return server.pid!;
    } catch {
      /* startet noch */
    }
  }
  throw new Error('Server startet nicht');
}
let stopping = false;
function stopServer() {
  stopping = true;
  if (server?.pid && server.exitCode === null) server.kill('SIGTERM');
}
process.on('SIGINT', () => {
  log('Abbruch – räume auf');
  stopServer();
  process.exit(130);
});

// ------------------------------------------------------------------ Messwerte pro Abschnitt

interface PhoneAcc {
  down: number;
  up: number;
  priv: number;
  /** davon `state`/`meta` – Bots bekommen den vollen Stand wie der TV, Handys die Handy-Fassung (siehe Mess-Handy) */
  bcast: number;
}
/** Messwerte eines Abschnitts (Spielphase) innerhalb eines Laufs */
class Acc {
  ms = 0;
  tvState: number[] = [];
  tvMeta: number[] = [];
  tvDown = 0;
  tvUp = 0;
  tvOther = new Map<string, { n: number; bytes: number }>();
  /** Mess-Handy: verbindet wie ein Handy, tritt aber nicht bei – bekommt genau die Sendungen an alle Handys */
  probeDown = 0;
  /** Mess-Handy hoch: Bestätigungen der Stände (`state:ack`, Flusskontrolle Ticket 6) – wie jedes echte Handy */
  probeUp = 0;
  probeState: number[] = [];
  priv: number[] = [];
  phones = new Map<string, PhoneAcc>();
  phoneOther = new Map<string, { n: number; bytes: number }>();
  rtt: number[] = [];
  rttLost = 0;
  srvTicks = 0;
  srvMs = 0;
  rss: number[] = [];
  machBusy: number[] = [];
  ownCpuUs = 0;
  /** Größtes Paket je Art (Bytes + Rohtext) – für die Analyse „was macht es groß?“ */
  big = { state: { b: 0, raw: '' }, meta: { b: 0, raw: '' }, priv: { b: 0, raw: '' }, phone: { b: 0, raw: '' } };
  phone(name: string) {
    let p = this.phones.get(name);
    if (!p) this.phones.set(name, (p = { down: 0, up: 0, priv: 0, bcast: 0 }));
    return p;
  }
}

interface Run {
  spiel: string;
  players: number;
  started: number;
  acc: Map<string, Acc>;
  timeline: Array<{ bucket: string; from: number; to: number }>;
  games: Array<{ kind: string; seq: number; start: number; end: number | null }>;
  hangs: string[];
  notes: string[];
  clientLag: { p99: number; max: number };
}

let run: Run | null = null;
let bucket = 'lobby';
let bucketSince = Date.now();
function acc(): Acc | null {
  if (!run) return null;
  let a = run.acc.get(bucket);
  if (!a) run.acc.set(bucket, (a = new Acc()));
  return a;
}
function closeBucket(now = Date.now()) {
  const a = acc();
  if (a && run) {
    a.ms += now - bucketSince;
    run.timeline.push({ bucket, from: bucketSince, to: now });
  }
  bucketSince = now;
}
function setBucket(b: string) {
  if (b === bucket) return;
  closeBucket();
  bucket = b;
}
function bucketOf(l: GameLive): string {
  if (l.phase === 'mini') return `mini:${l.mini?.kind ?? '?'}`;
  if (l.phase === 'intro') return l.intro?.warm ? `aufwärmen:${l.intro.kind}` : `regelkarte:${l.intro?.kind ?? '?'}`;
  return l.phase;
}

// ------------------------------------------------------------------ Mess-Client („TV“)

let meta: GameMeta | null = null;
let live: GameLive | null = null;
let liveAt = 0;
let local = false;
const obs = io(URL, { transports: ['websocket'], forceNew: true });
obs.on('connect', () => obs.emit('host:hello'));
obs.on('host:info', (i: { local: boolean }) => (local = !!i.local));
obs.on('meta', (m: GameMeta) => (meta = m));
obs.on('state', (l: GameLive) => {
  // Wie der echte TV: jeden Stand bestätigen (Flusskontrolle, Ticket 6)
  ackState(obs, l);
  live = l;
  liveAt = Date.now();
  setBucket(bucketOf(l));
  if (run && l.phase === 'mini' && l.mini) {
    const last = run.games[run.games.length - 1];
    if (!last || last.seq !== l.miniSeq) {
      if (last && last.end === null) last.end = Date.now();
      run.games.push({ kind: l.mini.kind, seq: l.miniSeq ?? 0, start: Date.now(), end: null });
    }
  }
  if (run && l.phase === 'results') {
    const last = run.games[run.games.length - 1];
    if (last && last.end === null) last.end = Date.now();
  }
});
hookBytes(
  obs,
  (ev, bytes, p) => {
    const a = acc();
    if (!a) return;
    a.tvDown += bytes;
    if (ev === 'state') {
      a.tvState.push(bytes);
      if (bytes > a.big.state.b) a.big.state = { b: bytes, raw: String(p.data) };
    } else if (ev === 'meta') {
      a.tvMeta.push(bytes);
      if (bytes > a.big.meta.b) a.big.meta = { b: bytes, raw: String(p.data) };
    } else {
      const o = a.tvOther.get(ev) ?? { n: 0, bytes: 0 };
      o.n++;
      o.bytes += bytes;
      a.tvOther.set(ev, o);
    }
  },
  (_ev, bytes) => {
    const a = acc();
    if (a) a.tvUp += bytes;
  },
);
// Mess-Handy (Lasttest-Ticket 3): Handys bekommen eine schlankere Fassung des Stands als TV und Bots. Diese Verbindung
// tritt nicht bei (zählt also nicht als Spieler), bekommt aber genau das, was der Raum an alle Handys schickt.
const probe = io(URL, { transports: ['websocket'], forceNew: true });
// Wie ein echtes Handy: jeden Stand bestätigen (Flusskontrolle, Ticket 6) – die Bytes zählen bei „Handy ↑“ mit
probe.on('state', (l: GameLive) => ackState(probe, l));
hookBytes(
  probe,
  (ev, bytes, p) => {
    const a = acc();
    if (!a) return;
    a.probeDown += bytes;
    if (ev === 'state') {
      a.probeState.push(bytes);
      if (bytes > a.big.phone.b) a.big.phone = { b: bytes, raw: String(p.data) };
    }
  },
  (_ev, bytes) => {
    const a = acc();
    if (a) a.probeUp += bytes;
  },
);
// Antwortzeit des Servers: alle 250 ms `time:ping` (der Server antwortet sofort – Verzögerung = Event-Loop + Netz)
setInterval(() => {
  if (!obs.connected || !run) return;
  const a = acc()!;
  const t0 = performance.now();
  obs.timeout(5000).emit('time:ping', Date.now(), (err: unknown) => {
    if (err) a.rttLost++;
    else a.rtt.push(performance.now() - t0);
  });
}, 250).unref();

// Eigener Event-Loop (Bots + Mess-Client laufen hier): zeigt, ob der Mess-Rechner selbst am Limit war
const ownLag = monitorEventLoopDelay({ resolution: 10 });
ownLag.enable();

// ------------------------------------------------------------------ /proc-Abtastung (1 s)

let serverPid: number | null = null;
let lastTicks: number | null = null;
let lastTickAt = 0;
let lastMach = machineJiffies();
let lastOwn = process.cpuUsage();
/** Zeitreihe für den Dauerlauf (alle 10 s eine Zeile) */
const series: string[] = [];
let seriesAt = 0;
let seriesTicks: { t: number; ticks: number } | null = null;
let seriesMach = machineJiffies();
setInterval(() => {
  const now = Date.now();
  const a = acc();
  if (serverPid) {
    const t = procTicks(serverPid);
    if (t !== null && lastTicks !== null && a) {
      a.srvTicks += t - lastTicks;
      a.srvMs += now - lastTickAt;
    }
    lastTicks = t;
    lastTickAt = now;
    const rss = procRssMb(serverPid);
    if (rss !== null && a) a.rss.push(rss);
  }
  const m = machineJiffies();
  if (m && lastMach && a && m.total > lastMach.total) a.machBusy.push(((m.busy - lastMach.busy) / (m.total - lastMach.total)) * 100);
  lastMach = m;
  const own = process.cpuUsage(lastOwn);
  lastOwn = process.cpuUsage();
  if (a) a.ownCpuUs += own.user + own.system;
  if (run && now - seriesAt >= 10_000) sampleSeries(now);
}, 1000).unref();

function sampleSeries(now: number) {
  seriesAt = now;
  const ticks = serverPid ? procTicks(serverPid) : null;
  const cpu = ticks !== null && seriesTicks ? ((ticks - seriesTicks.ticks) / CLK_TCK / ((now - seriesTicks.t) / 1000)) * 100 : NaN;
  if (ticks !== null) seriesTicks = { t: now, ticks };
  const m = machineJiffies();
  const busy = m && seriesMach && m.total > seriesMach.total ? ((m.busy - seriesMach.busy) / (m.total - seriesMach.total)) * 100 : NaN;
  seriesMach = m;
  const lag = lagLines[lagLines.length - 1];
  const fresh = lag && now - lag.t < 15_000 ? lag : null;
  const rss = serverPid ? procRssMb(serverPid) : null;
  const connected = meta?.players.filter((p) => p.connected).length ?? 0;
  series.push(
    [
      new Date(now).toISOString(),
      Math.round((now - run!.started) / 1000),
      rss !== null ? r1(rss) : '',
      Number.isFinite(cpu) ? r1(cpu) : '',
      fresh ? fresh.heap : '',
      fresh ? fresh.p99 : '',
      live?.phase ?? '',
      live?.mini?.kind ?? '',
      connected,
      Number.isFinite(busy) ? r1(busy) : '',
      loadAvg()[0] ?? '',
    ].join(';'),
  );
}

// ------------------------------------------------------------------ Bots

let bots: Bot[] = [];
async function startBots(n: number, spiel: string, total: number, pool?: string) {
  const used = new Set((meta?.players ?? []).map((p) => p.name));
  const names = NAMES.filter((x) => !used.has(x));
  for (let i = 0; i < n; i++) {
    const name = names[i] ?? `Bot ${i + 1}`;
    const bot = new Bot(name, {
      url: URL,
      leader: i === 0,
      game: spiel === 'party' ? undefined : spiel,
      count: total,
      // Einzelspiel: immer wieder „Nochmal“ (Kart: nächste Strecke); Zufall: zurück in die Lobby → neues Zufallsspiel
      nochmal: spiel === 'random' ? 0 : 1_000_000,
      rounds: 3,
      pool,
      skill: SKILL,
      log: LOUD ? (m) => console.log(`  ${m}`) : undefined,
      onDone: () => {},
    });
    hookBytes(
      bot.socket,
      (ev, bytes, p) => {
        const a = acc();
        if (!a) return;
        const ph = a.phone(name);
        ph.down += bytes;
        if (ev === 'state' || ev === 'meta') ph.bcast += bytes;
        if (ev === 'private') {
          ph.priv++;
          a.priv.push(bytes);
          if (bytes > a.big.priv.b) a.big.priv = { b: bytes, raw: String(p.data) };
        } else if (ev !== 'state' && ev !== 'meta') {
          const o = a.phoneOther.get(ev) ?? { n: 0, bytes: 0 };
          o.n++;
          o.bytes += bytes;
          a.phoneOther.set(ev, o);
        }
      },
      (_ev, bytes) => {
        const a = acc();
        if (a) a.phone(name).up += bytes;
      },
    );
    bots.push(bot);
    // Der Leader tritt zuerst bei – ohne Menschen wird so er VIP (wie bei `npm run bots`) und startet die Spiele selbst
    if (i === 0) await waitFor(() => !!meta?.players.some((p) => p.name === name && p.connected), 5000, 50);
    else await sleep(60);
  }
}
async function stopBots() {
  for (const b of bots) b.stop();
  bots = [];
}

async function waitFor(cond: () => boolean, ms: number, step = 200): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await sleep(step);
  }
  return cond();
}
function hostCmd(event: 'host:cmd' | 'host:start', what: string): Promise<{ ok: boolean; msg?: string }> {
  return new Promise((res) => obs.timeout(4000).emit(event, what, (err: unknown, r: { ok: boolean; msg?: string }) => res(err ? { ok: false, msg: 'keine Antwort' } : r)));
}

// ------------------------------------------------------------------ Ein Lauf

async function runOne(spec: string): Promise<Run> {
  // „party-action:300“ = Party mit Minispiel-Pool „action“ für 300 s
  const [label, durRaw] = spec.split(':');
  const [spiel, pool] = label.split('-');
  const seconds = Number(durRaw ?? DAUER);
  const isKind = spiel in MINI_INFO;
  if (!isKind && spiel !== 'party' && spiel !== 'random') throw new Error(`Unbekanntes Spiel: ${spiel}`);
  const max = isKind ? (MINI_INFO[spiel as MiniKind].maxPlayers ?? 12) : 12;
  const total = Math.min(COUNT, max);
  const notes: string[] = [];
  if (total < COUNT) notes.push(`${MINI_INFO[spiel as MiniKind].title}: höchstens ${max} Spieler – mit ${total} gemessen`);

  // Sauber aus der Lobby starten
  if (live?.phase !== 'lobby') {
    if (local) await hostCmd('host:cmd', 'abort');
    await waitFor(() => live?.phase === 'lobby', 20_000);
  }
  const humans = (meta?.players ?? []).filter((p) => p.connected && !p.bot).length;
  const nBots = Math.max(0, total - humans);
  log(`▶ ${label}: ${total} Spieler (${nBots} Bots${humans ? ` + ${humans} Menschen` : ''}), ${seconds} s`);

  closeBucket();
  run = { spiel: label, players: total, started: Date.now(), acc: new Map(), timeline: [], games: [], hangs: [], notes, clientLag: { p99: 0, max: 0 } };
  series.length = 0;
  seriesAt = 0;
  ownLag.reset();
  await startBots(nBots, spiel, total, pool);
  await waitFor(() => (meta?.players.filter((p) => p.connected).length ?? 0) >= total, 30_000);

  // Startet der Leader-Bot nicht (Mensch ist VIP), übernimmt die Laptop-Steuerung
  const started = await waitFor(() => live?.phase !== 'lobby', 8_000);
  if (!started && local && spiel !== 'party') await hostCmd('host:start', spiel);
  if (!(await waitFor(() => live?.phase !== 'lobby', 52_000))) {
    notes.push('Spiel ist nicht gestartet (VIP am Handy? Laptop-Steuerung nur lokal)');
    log(`  ⚠️  ${notes[notes.length - 1]}`);
  }
  // Ab Spielstart zählt es – Beitritt und Lobby fallen raus
  closeBucket();
  run.acc = new Map();
  run.timeline = [];
  run.started = Date.now();

  // Messen – dabei auf Hänger achten und notfalls weiterschalten (Laptop-Steuerung)
  const end = Date.now() + seconds * 1000;
  let phaseKey = '';
  let phaseSince = Date.now();
  let lastReport = Date.now();
  while (Date.now() < end) {
    await sleep(1000);
    const l = live;
    if (!l) continue;
    const key = `${l.phase}|${l.miniSeq}|${l.intro?.seq ?? ''}`;
    if (key !== phaseKey) {
      phaseKey = key;
      phaseSince = Date.now();
    }
    const stuck = (Date.now() - phaseSince) / 1000;
    // In ruhigen Phasen (Quiz, Abstimmung) sendet der Server nur bei Änderung – lange Stille ist nur ein Hinweis
    if (Date.now() - liveAt > 30_000) {
      if (run.notes.length < 20) run.notes.push(`${new Date().toISOString()} 30 s kein state (${l.phase} ${l.mini?.kind ?? ''})`);
      liveAt = Date.now();
    }
    if (l.phase === 'lobby' && stuck > 20 && local && spiel !== 'party') {
      run.hangs.push(`${new Date().toISOString()} Lobby ${Math.round(stuck)} s ohne Start → Laptop startet`);
      await hostCmd('host:start', spiel);
      phaseSince = Date.now();
    }
    if (l.phase === 'intro' && stuck > 30 && local) {
      run.hangs.push(`${new Date().toISOString()} Regelkarte/Aufwärmen ${Math.round(stuck)} s (${l.intro?.kind}) → Laptop „weiter“`);
      await hostCmd('host:cmd', 'continue');
      phaseSince = Date.now();
    }
    if (l.phase === 'results' && stuck > 30 && local) {
      run.hangs.push(`${new Date().toISOString()} Ergebnis ${Math.round(stuck)} s → Laptop „weiter“`);
      await hostCmd('host:cmd', spiel === 'random' || spiel === 'party' ? 'continue' : 'again');
      phaseSince = Date.now();
    }
    if (l.phase === 'mini' && stuck > HANG_MIN * 60) {
      const sub = (l.mini?.state as { sub?: string } | undefined)?.sub ?? '';
      run.hangs.push(`${new Date().toISOString()} HÄNGER? ${l.mini?.kind} läuft seit ${Math.round(stuck / 60)} min (sub ${sub})`);
      log(`  ⚠️  ${run.hangs[run.hangs.length - 1]}`);
      if (local) await hostCmd('host:cmd', 'abort');
      phaseSince = Date.now();
    }
    if (DAUERLAUF_MIN && Date.now() - lastReport > 60_000) {
      lastReport = Date.now();
      const last = series[series.length - 1]?.split(';');
      log(`  … ${Math.round((Date.now() - run.started) / 60_000)} min, ${run.games.length} Spiele, RSS ${last?.[2] || '?'} MB, Phase ${l.phase} ${l.mini?.kind ?? ''}`);
    }
  }
  closeBucket();
  run.clientLag = { p99: r1(ownLag.percentile(99) / 1e6 - 10), max: r1(ownLag.max / 1e6 - 10) };
  const done = run;
  run = null;
  await stopBots();
  await waitFor(() => live?.phase === 'lobby' && (meta?.players.filter((p) => p.bot).length ?? 0) === 0, 20_000);
  await sleep(1500);
  return done;
}

// ------------------------------------------------------------------ Auswertung

interface Row {
  lauf: string;
  abschnitt: string;
  spieler: number;
  sek: number;
  statePerS: number;
  state: Dist;
  /** Stand, wie ihn die Handys bekommen (Mess-Handy) */
  phoneState: Dist;
  metaN: number;
  meta: Dist;
  privPerSPhone: number;
  priv: Dist;
  tvKBs: number;
  phoneKBs: number;
  phoneKBsMax: number;
  phoneUpKBs: number;
  srvCpu: number | null;
  rss: Dist;
  lagP99: number | null;
  lagMax: number | null;
  /** CPU laut LAG_PROBE (zum Gegenprüfen der /proc-Werte) */
  lagCpu: number | null;
  /** Ø Bytes je state im ersten und letzten Fünftel des Abschnitts – wächst der Snapshot im Lauf des Spiels? */
  wachstum: { anfang: number; ende: number };
  rtt: { p50: number; p95: number; max: number; lost: number };
  machBusy: number;
  ownCpu: number;
}
function rows(r: Run): Row[] {
  const out: Row[] = [];
  for (const [b, a] of r.acc) {
    if (a.ms < 3000) continue;
    const s = a.ms / 1000;
    const phones = [...a.phones.values()];
    // Pro Handy: was an alle Handys geht (Mess-Handy) + was nur dieses Gerät bekommt (private, Toasts …)
    const down = phones.map((p) => (a.probeDown + p.down - p.bcast) / s);
    const iv = r.timeline.filter((t) => t.bucket === b);
    const lags = lagLines.filter((l) => iv.some((t) => l.t >= t.from && l.t <= t.to + 1000));
    out.push({
      lauf: r.spiel,
      abschnitt: b,
      spieler: r.players,
      sek: Math.round(s),
      statePerS: r1(a.tvState.length / s),
      state: dist(a.tvState),
      phoneState: dist(a.probeState),
      metaN: a.tvMeta.length,
      meta: dist(a.tvMeta),
      privPerSPhone: phones.length ? r1(phones.reduce((x, p) => x + p.priv, 0) / phones.length / s) : 0,
      priv: dist(a.priv),
      tvKBs: kb(a.tvDown / s),
      phoneKBs: kb(down.reduce((x, y) => x + y, 0) / Math.max(1, down.length)),
      phoneKBsMax: kb(Math.max(0, ...down)),
      // Eingaben eines Bots + Bestätigungen der Stände (Mess-Handy; Bots bestätigen nicht)
      phoneUpKBs: kb((phones.reduce((x, p) => x + p.up, 0) / Math.max(1, phones.length) + a.probeUp) / s),
      srvCpu: a.srvMs ? r1((a.srvTicks / CLK_TCK / (a.srvMs / 1000)) * 100) : null,
      rss: dist(a.rss),
      lagP99: lags.length ? r1(pct(lags.map((l) => l.p99), 0.5)) : null,
      lagMax: lags.length ? r1(Math.max(...lags.map((l) => l.max))) : null,
      lagCpu: lags.length ? r1(lags.reduce((x, l) => x + l.cpu, 0) / lags.length) : null,
      wachstum: fifths(a.tvState),
      rtt: { p50: r1(pct(a.rtt, 0.5)), p95: r1(pct(a.rtt, 0.95)), max: r1(Math.max(0, ...a.rtt)), lost: a.rttLost },
      machBusy: r1(a.machBusy.reduce((x, y) => x + y, 0) / Math.max(1, a.machBusy.length)),
      ownCpu: r1((a.ownCpuUs / 1e6 / s) * 100),
    });
  }
  return out.sort((x, y) => y.sek - x.sek);
}

/** Woraus besteht der größte Snapshot? Bytes je Schlüssel (oberste Ebene und `mini.state`) */
function breakdown(raw: string): Array<[string, number]> {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw.slice(raw.indexOf('['))) as [string, Record<string, unknown>];
    const o = arr[1] ?? {};
    const parts: Array<[string, number]> = [];
    for (const [k, v] of Object.entries(o)) {
      if (k === 'mini' && v && typeof v === 'object' && 'state' in v) {
        for (const [k2, v2] of Object.entries((v as { state: Record<string, unknown> }).state)) parts.push([`mini.state.${k2}`, Buffer.byteLength(JSON.stringify(v2) ?? '')]);
      } else if (k === 'state' && v && typeof v === 'object') {
        for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) parts.push([`state.${k2}`, Buffer.byteLength(JSON.stringify(v2) ?? '')]);
      } else parts.push([k, Buffer.byteLength(JSON.stringify(v) ?? '')]);
    }
    return parts.sort((a, b) => b[1] - a[1]).slice(0, 8);
  } catch {
    return [];
  }
}

const f0 = (x: number) => String(Math.round(x));
function mdTable(all: Row[]): string {
  const head =
    '| Lauf | Abschnitt | Sp. | s | state/s | state Ø / 95 % / max (B) | Handy-state Ø / 95 % / max (B) | meta (Anz., Ø B) | private/s je Handy, Ø / max (B) | TV ↓ kB/s | Handy ↓ kB/s Ø (max) | Handy ↑ kB/s | Server-CPU % | RSS MB Ø/max | Loop p99 / max ms | Ping p50 / p95 / max ms | Rechner % | Client-CPU % |\n' +
    '|---|---|---:|---:|---:|---|---|---|---|---:|---|---:|---:|---|---|---|---:|---:|';
  const body = all.map(
    (r) =>
      `| ${r.lauf} | ${r.abschnitt} | ${r.spieler} | ${r.sek} | ${r.statePerS} | ${f0(r.state.avg)} / ${f0(r.state.p95)} / ${f0(r.state.max)} | ${f0(r.phoneState.avg)} / ${f0(r.phoneState.p95)} / ${f0(r.phoneState.max)} | ${r.metaN}, ${f0(r.meta.avg)} | ${r.privPerSPhone}, ${f0(r.priv.avg)} / ${f0(r.priv.max)} | ${r.tvKBs} | ${r.phoneKBs} (${r.phoneKBsMax}) | ${r.phoneUpKBs} | ${r.srvCpu ?? '–'} | ${r.rss.n ? `${f0(r.rss.avg)}/${f0(r.rss.max)}` : '–'} | ${r.lagP99 ?? '–'} / ${r.lagMax ?? '–'} | ${r.rtt.p50} / ${r.rtt.p95} / ${r.rtt.max}${r.rtt.lost ? ` (${r.rtt.lost} verloren)` : ''} | ${r.machBusy} | ${r.ownCpu} |`,
  );
  return [head, ...body].join('\n');
}

// ------------------------------------------------------------------ Ablauf

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  if (SPAWN) {
    if (findListenerPid(PORT)) throw new Error(`Port ${PORT} ist schon belegt – anderen --port wählen`);
    serverPid = await startServer();
  } else {
    const u = new globalThis.URL(URL);
    const isLocal = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
    serverPid = arg('pid') ? Number(arg('pid')) : isLocal ? findListenerPid(Number(u.port || 80)) : null;
  }
  if (!(await waitFor(() => obs.connected && !!live, 20_000))) throw new Error(`Keine Verbindung zu ${URL}`);
  // Grundlast des Rechners, bevor es losgeht (5 s)
  const m0 = machineJiffies();
  const lag0 = loadAvg();
  await sleep(5000);
  const m1 = machineJiffies();
  const baseBusy = m0 && m1 ? r1(((m1.busy - m0.busy) / (m1.total - m0.total)) * 100) : null;
  const baseRss = serverPid ? procRssMb(serverPid) : null;
  log(
    `Server ${URL}${serverPid ? ` (PID ${serverPid}, RSS ${r1(baseRss ?? 0)} MB)` : ' (fremder Rechner: CPU/RAM nur per --laglog)'} · Laptop-Steuerung: ${local ? 'ja' : 'nein'} · ` +
      `Rechner: ${CORES} Kerne, vorher ${baseBusy ?? '?'} % belegt, Load ${lag0.join(' / ')}`,
  );

  const runs: Run[] = [];
  for (const spec of GAMES) runs.push(await runOne(spec));
  readLagLog();

  const all = runs.flatMap(rows);
  const md = mdTable(all);
  console.log(`\n${md}\n`);
  const big = runs.flatMap((r) =>
    [...r.acc.entries()]
      .filter(([b, a]) => b.startsWith('mini:') && a.big.state.b)
      .map(([b, a]) => ({
        lauf: r.spiel,
        abschnitt: b,
        bytes: { state: a.big.state.b, meta: a.big.meta.b, private: a.big.priv.b, handy: a.big.phone.b },
        state: breakdown(a.big.state.raw),
        meta: breakdown(a.big.meta.raw),
        private: breakdown(a.big.priv.raw),
        handy: breakdown(a.big.phone.raw),
      })),
  );
  for (const r of all) {
    if (r.abschnitt.startsWith('mini:') && r.state.n >= 50 && r.wachstum.ende > r.wachstum.anfang * 1.3) console.log(`Snapshot wächst: ${r.lauf}/${r.abschnitt} ${r.wachstum.anfang} B → ${r.wachstum.ende} B`);
  }
  for (const b of big) {
    console.log(`Größter state ${b.lauf}/${b.abschnitt} (${b.bytes.state} B): ${b.state.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    if (b.bytes.handy) console.log(`  größter Handy-state (${b.bytes.handy} B): ${b.handy.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    if (b.bytes.private) console.log(`  größtes private (${b.bytes.private} B): ${b.private.map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
  const extra = runs.map((r) => ({
    lauf: r.spiel,
    spieler: r.players,
    hinweise: r.notes,
    haenger: r.hangs,
    spiele: r.games.map((g) => ({ kind: g.kind, sek: g.end ? Math.round((g.end - g.start) / 1000) : null })),
    clientLoop: r.clientLag,
    andereEventsTV: [...r.acc.values()].reduce<Record<string, { n: number; bytes: number }>>((sum, a) => {
      for (const [k, v] of a.tvOther) sum[k] = { n: (sum[k]?.n ?? 0) + v.n, bytes: (sum[k]?.bytes ?? 0) + v.bytes };
      return sum;
    }, {}),
  }));
  for (const e of extra) {
    if (e.hinweise.length) console.log(`Hinweise ${e.lauf}: ${e.hinweise.join(' · ')}`);
    if (e.haenger.length) console.log(`Hänger/Eingriffe ${e.lauf}:\n  ${e.haenger.join('\n  ')}`);
    console.log(`Client-Event-Loop ${e.lauf}: p99 ${e.clientLoop.p99} ms, max ${e.clientLoop.max} ms · Spiele: ${e.spiele.map((g) => `${g.kind}${g.sek !== null ? ` ${g.sek}s` : ''}`).join(', ')}`);
  }
  if (serverErrors.length) console.log(`Server-Log (Fehler/Warnungen, ${serverErrors.length}):\n  ${serverErrors.slice(0, 20).join('\n  ')}`);

  // Dauerlauf: Speicherkurve + Trend
  let trend: Record<string, unknown> | null = null;
  if (DAUERLAUF_MIN) {
    const csv = `zeit;sek;rss_mb;server_cpu_pct;heap_mb;loop_p99_ms;phase;spiel;verbunden;rechner_pct;load1\n${series.join('\n')}\n`;
    const csvFile = path.join(OUT, `dauerlauf-${STAMP}.csv`);
    fs.writeFileSync(csvFile, csv);
    const pts = series.map((l) => l.split(';')).filter((c) => c[2] !== '' && Number(c[1]) >= 180).map((c) => [Number(c[1]) / 3600, Number(c[2])] as [number, number]);
    // Heap ohne GC-Sägezahn: Minimum pro Minute
    const heapMin = new Map<number, number>();
    for (const l of lagLines) {
      const k = Math.floor(l.t / 60_000);
      heapMin.set(k, Math.min(heapMin.get(k) ?? Infinity, l.heap));
    }
    const hp = [...heapMin.entries()].sort((a, b) => a[0] - b[0]).slice(3).map(([k, v]) => [k / 60, v] as [number, number]);
    const rssVals = pts.map((p) => p[1]);
    trend = {
      csv: csvFile,
      rssStart: rssVals[0] ?? null,
      rssEnde: rssVals[rssVals.length - 1] ?? null,
      rssMax: rssVals.length ? Math.max(...rssVals) : null,
      rssMBproStunde: r1(slope(pts)),
      heapMinStart: hp[0]?.[1] ?? null,
      heapMinEnde: hp[hp.length - 1]?.[1] ?? null,
      heapMBproStunde: r1(slope(hp)),
    };
    console.log(`Dauerlauf: ${JSON.stringify(trend)}`);
  }

  const result = { datum: new Date().toISOString(), url: URL, kerne: CORES, grundlast: { prozent: baseBusy, load: lag0, serverRssMb: baseRss }, zeilen: all, groesste: big, laeufe: extra, trend, serverFehler: serverErrors };
  const file = path.join(OUT, `lasttest-${STAMP}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(OUT, `lasttest-${STAMP}.md`), `${md}\n`);
  log(`Ergebnis: ${file}`);
  obs.close();
  probe.close();
  stopServer();
  setTimeout(() => process.exit(0), 300);
})().catch((e) => {
  console.error(e);
  stopServer();
  process.exit(1);
});
