/**
 * Reconnect-Szenarien automatisiert: Ein „Handy“ (Chromium in iPhone-Größe, Playwright) spielt mit Bots ein laufendes
 * Spiel. Zwischen Handy und Server sitzt ein kleiner TCP-Proxy, über den WLAN-Löcher und Abbrüche simuliert werden;
 * Bildschirm aus / App-Wechsel = Seite unsichtbar (`visibilitychange`) + eingefroren (wie iOS/Android im Hintergrund).
 * Geprüft wird jeweils: kommt das Handy wieder ins laufende Spiel, behält es ID/Name/Farbe/Rolle/Punkte/VIP,
 * gibt es keinen Doppel-Spieler, und reagiert die Figur danach wieder auf den Stick (kein Hänger)?
 *
 *   npm run build && PORT=3560 npm start              (Prod-Build! Im Dev-Modus lädt Vites HMR-Client die Seite nach
 *                                                     jedem Verbindungsabbruch neu – das wäre ein anderes Szenario)
 *   URL=http://localhost:3560 npm run lasttest:reconnect
 *   … -- --nur=wlan2,wlan10      nur diese Szenarien     --spiel=ttt    Spiel (Standard: Verräter in der Villa – Rolle + Punkte)
 *   … -- --bots=5                Mitspieler              --sichtbar     Browser-Fenster zeigen (nur mit Bildschirm)
 *
 * Braucht Playwright (`npm i -D playwright && npx playwright install chromium`, ein global installiertes geht auch).
 * Der Server muss auf diesem Rechner laufen: Spiele startet das Skript über die Laptop-Steuerung (`host:start`).
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { Bot } from '../server/botclient';
import type { GameLive, GameMeta, MiniKind } from '../shared/types';

// Playwright ist keine Abhängigkeit des Projekts – lose Typen reichen hier
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const args = process.argv.slice(2);
const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const URL = (process.env.URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, '');
const SPIEL = (arg('spiel') ?? 'ttt') as MiniKind;
const BOTS = Number(arg('bots') ?? 5);
const ONLY = arg('nur')?.split(',');
const HEADED = args.includes('--sichtbar');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(arg('out') ?? path.join(root, 'data/lasttest'));
const NAME = 'Testhandy';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString('de-DE')}] ${m}`);

function loadPlaywright(): Any {
  const req = createRequire(import.meta.url);
  for (const name of ['playwright', 'playwright-core']) {
    try {
      return req(name);
    } catch {
      /* weiter suchen */
    }
  }
  try {
    const globalRoot = execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return req(path.join(globalRoot, 'playwright'));
  } catch {
    throw new Error('Playwright fehlt: npm i -D playwright && npx playwright install chromium');
  }
}

// ------------------------------------------------------------------ Wackeliges WLAN (TCP-Proxy)

interface Pair {
  c: net.Socket;
  s: net.Socket;
}
/**
 * TCP-Proxy Handy → Server. `hole()` = WLAN-Loch: nichts kommt mehr durch (beide Richtungen pausiert, neue Verbindungen
 * hängen), danach geht es weiter, als wäre nichts gewesen – wie TCP nach einem Funkloch. `phoneOff()` = WLAN am Handy
 * aus: Handy-Seite sofort getrennt, der Server merkt es erst über den Heartbeat; neue Verbindungen werden abgewiesen.
 */
class FlakyProxy {
  private srv = net.createServer((c) => this.accept(c));
  private pairs = new Set<Pair>();
  private pending: net.Socket[] = [];
  private mode: 'ok' | 'hole' | 'down' = 'ok';
  port = 0;
  constructor(
    private host: string,
    private targetPort: number,
  ) {}
  listen(): Promise<number> {
    return new Promise((res) => this.srv.listen(0, '127.0.0.1', () => res((this.port = (this.srv.address() as net.AddressInfo).port))));
  }
  private accept(c: net.Socket) {
    c.on('error', () => {});
    if (this.mode === 'down') return void c.resetAndDestroy();
    if (this.mode === 'hole') {
      c.pause();
      this.pending.push(c);
      return;
    }
    this.connect(c);
  }
  private connect(c: net.Socket) {
    if (c.destroyed) return;
    const s = net.connect(this.targetPort, this.host);
    const pair: Pair = { c, s };
    this.pairs.add(pair);
    s.on('error', () => {});
    c.on('data', (d) => s.write(d));
    s.on('data', (d) => c.write(d));
    const close = () => {
      if (!this.pairs.has(pair)) return;
      this.pairs.delete(pair);
      c.destroy();
      s.destroy();
    };
    c.on('close', close);
    s.on('close', close);
    c.on('end', () => s.end());
    s.on('end', () => c.end());
    if (this.mode !== 'ok') {
      c.pause();
      s.pause();
    }
    c.resume();
  }
  hole() {
    this.mode = 'hole';
    for (const p of this.pairs) {
      p.c.pause();
      p.s.pause();
    }
  }
  phoneOff() {
    this.mode = 'down';
    for (const p of [...this.pairs]) {
      this.pairs.delete(p);
      p.c.resetAndDestroy();
      // Server-Seite bleibt stumm offen (kein FIN/RST erreicht den Server) – nach 40 s räumen wir sie weg
      p.s.pause();
      setTimeout(() => p.s.destroy(), 40_000).unref();
    }
  }
  restore() {
    this.mode = 'ok';
    for (const p of this.pairs) {
      p.c.resume();
      p.s.resume();
    }
    const q = this.pending;
    this.pending = [];
    for (const c of q) this.connect(c);
  }
  close() {
    for (const p of this.pairs) {
      p.c.destroy();
      p.s.destroy();
    }
    this.srv.close();
  }
}

// ------------------------------------------------------------------ Laptop-/TV-Sicht (direkt am Server)

let meta: GameMeta | null = null;
let live: GameLive | null = null;
let local = false;
const obs = io(URL, { transports: ['websocket'], forceNew: true });
obs.on('connect', () => obs.emit('host:hello'));
obs.on('host:info', (i: { local: boolean }) => (local = !!i.local));
obs.on('meta', (m: GameMeta) => (meta = m));
/** Wie viele Stände der TV bekommt – Vergleich für „Stand fließt“ am Handy */
let tvStates = 0;
obs.on('state', (l: GameLive) => {
  live = l;
  tvStates++;
});
/** Server-Sicht auf das Handy während eines Szenarios: wann zuerst offline, wann wieder da */
let watch: { id: string; offlineAt: number; backAt: number } | null = null;
setInterval(() => {
  if (!watch || !meta) return;
  const p = meta.players.find((x) => x.id === watch!.id);
  if (p && !p.connected && !watch.offlineAt) watch.offlineAt = Date.now();
  if (p?.connected && watch.offlineAt && !watch.backAt) watch.backAt = Date.now();
}, 100).unref();

function hostCmd(event: 'host:cmd' | 'host:start', what: string): Promise<{ ok: boolean; msg?: string }> {
  return new Promise((res) => obs.timeout(4000).emit(event, what, (err: unknown, r: { ok: boolean; msg?: string }) => res(err ? { ok: false, msg: 'keine Antwort' } : r)));
}
async function waitFor(cond: () => boolean | Promise<boolean>, ms: number, step = 200): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await sleep(step);
  }
  return !!(await cond());
}

// ------------------------------------------------------------------ Handy-Seite

/**
 * Läuft vor dem Seitencode: Name vorbelegen, Sichtbarkeit steuerbar machen, WebSocket-Verkehr mitzählen.
 * Als Text (nicht als Funktion), weil tsx/esbuild Funktionen sonst mit Hilfsaufrufen versieht, die es im Browser nicht gibt.
 */
const INIT = (name: string) => `(() => {
  try { if (!localStorage.getItem('lanabfahrt.name')) localStorage.setItem('lanabfahrt.name', ${JSON.stringify(name)}); } catch (e) {}
  let hidden = false;
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible'), configurable: true });
  Object.defineProperty(Document.prototype, 'hidden', { get: () => hidden, configurable: true });
  const lt = { states: 0, stateBytes: 0, lastStateAt: 0, lastSeq: -1, lastPrivate: null, lastPrivAt: 0, opened: 0, open: 0 };
  lt.setHidden = (h) => {
    hidden = h;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event(h ? 'pagehide' : 'pageshow'));
    if (!h) window.dispatchEvent(new Event('focus'));
  };
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    constructor(u, p) {
      super(u, p);
      if (!String(u).includes('/socket.io/')) return;
      lt.opened++;
      lt.open++;
      this.addEventListener('close', () => lt.open--);
      this.addEventListener('message', (e) => {
        const d = e.data;
        if (typeof d !== 'string') return;
        if (d.startsWith('42["state"')) {
          lt.states++; lt.stateBytes += d.length; lt.lastStateAt = Date.now();
          const m = d.match(/"stateSeq":(\\d+)/);
          if (m) lt.lastSeq = Number(m[1]);
        } else if (d.startsWith('42["private"')) { lt.lastPrivate = d.slice(13, -1); lt.lastPrivAt = Date.now(); }
      });
    }
  };
  window.__lt = lt;
})();`;

interface PageLt {
  states: number;
  /** Zeichen aller empfangenen Stände (≈ Bytes, Stände sind fast nur ASCII) */
  stateBytes: number;
  lastStateAt: number;
  /** `stateSeq` des zuletzt empfangenen Stands (Flusskontrolle, Ticket 6; −1 = Server ohne Nummer) */
  lastSeq: number;
  lastPrivate: string | null;
  lastPrivAt: number;
  opened: number;
  open: number;
}

let page: Any;
let cdp: Any;
async function lt(): Promise<PageLt> {
  return page.evaluate(() => {
    const x = (window as unknown as { __lt: PageLt }).__lt;
    return { states: x.states, stateBytes: x.stateBytes, lastStateAt: x.lastStateAt, lastSeq: x.lastSeq, lastPrivate: x.lastPrivate, lastPrivAt: x.lastPrivAt, opened: x.opened, open: x.open };
  });
}
async function setHidden(h: boolean) {
  await page.evaluate((v: boolean) => (window as unknown as { __lt: { setHidden(b: boolean): void } }).__lt.setHidden(v), h);
}
/**
 * Seite einfrieren wie iOS/Android im Hintergrund: kein JavaScript mehr (Timer, Socket-Nachrichten stauen sich).
 * `Page.setWebLifecycleState` wirkt nur bei wirklich verborgenen Tabs (headless nicht) – der angehaltene Debugger schon.
 */
let frozen = false;
async function freeze(on: boolean) {
  if (on === frozen) return;
  frozen = on;
  if (on) {
    await cdp.send('Debugger.enable');
    await cdp.send('Debugger.pause');
  } else {
    await cdp.send('Debugger.resume').catch(() => {});
    await cdp.send('Debugger.disable').catch(() => {});
  }
}
async function appText(): Promise<string> {
  try {
    return (await page.locator('#app').innerText({ timeout: 2000 })).replace(/\s+/g, ' ').slice(0, 120);
  } catch {
    return '';
  }
}
// Warte-/Fehler-Screens aus controller/main.ts (Text-Diät 2: „📶 Verbinde …“, „⏳ Beitreten …“, „⏳ Spiel läuft – gleich …“, „👀 Nächstes Spiel: du“, „⚠ ↻ Seite neu laden“)
const BAD_TEXT = /Verbinde|Beitreten …|Spiel läuft – gleich|Nächstes Spiel: du|Du schaust zu|npm run build/;

function myId(): Promise<string | null> {
  return page.evaluate(() => localStorage.getItem('lanabfahrt.playerId'));
}
function privOf(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as { state?: Record<string, unknown> } | null;
    return p?.state ?? null;
  } catch {
    return null;
  }
}

/** Steuert die eigene Figur kurz mit dem Stick – bewegt sie sich (laut `private`), hängt nichts */
async function moveCheck(): Promise<'ok' | 'bewegt sich nicht' | '–'> {
  const before = privOf((await lt()).lastPrivate);
  if (!before || before.alive === false || typeof before.x !== 'number' || live?.phase !== 'mini') return '–';
  const sub = (live.mini?.state as { sub?: string } | undefined)?.sub;
  if (sub !== 'play') return '–';
  const box = await page.locator('.lx-left').first().boundingBox().catch(() => null);
  if (!box) return '–';
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  let moved = 0;
  for (const dx of [45, -45]) {
    const a = privOf((await lt()).lastPrivate);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + dx, cy + 10, { steps: 4 });
    await sleep(900);
    await page.mouse.up();
    await sleep(250);
    const b = privOf((await lt()).lastPrivate);
    if (a && b) moved = Math.max(moved, Math.hypot(Number(b.x) - Number(a.x), Number(b.y) - Number(a.y)));
  }
  return moved > 3 ? 'ok' : 'bewegt sich nicht';
}

// ------------------------------------------------------------------ Szenarien

interface Scenario {
  id: string;
  title: string;
  /** Störung auslösen, `ms` warten, aufheben */
  run(proxy: FlakyProxy): Promise<void>;
}
const hole = (s: number): Scenario => ({
  id: `wlan${s}`,
  title: `WLAN-Loch ${s} s`,
  async run(proxy) {
    proxy.hole();
    await sleep(s * 1000);
    proxy.restore();
  },
});
const SCENARIOS: Scenario[] = [
  hole(2),
  hole(10),
  hole(60),
  {
    id: 'wlanAus10',
    title: 'WLAN am Handy aus/an (10 s)',
    async run(proxy) {
      proxy.phoneOff();
      await sleep(10_000);
      proxy.restore();
    },
  },
  {
    id: 'appWechsel15',
    title: 'App-Wechsel 15 s (Seite versteckt + eingefroren, Netz bleibt)',
    async run() {
      await setHidden(true);
      await freeze(true);
      await sleep(15_000);
      await freeze(false);
      await setHidden(false);
    },
  },
  {
    id: 'bildschirmAus30',
    title: 'Bildschirm aus 30 s (versteckt + eingefroren + Netz weg)',
    async run(proxy) {
      await setHidden(true);
      await freeze(true);
      proxy.hole();
      await sleep(30_000);
      proxy.restore();
      await freeze(false);
      await setHidden(false);
    },
  },
  {
    id: 'bildschirmAus90',
    title: 'Bildschirm aus 90 s (länger als die VIP-Frist von 60 s)',
    async run(proxy) {
      await setHidden(true);
      await freeze(true);
      proxy.hole();
      await sleep(90_000);
      proxy.restore();
      await freeze(false);
      await setHidden(false);
    },
  },
  {
    id: 'tabNeu10',
    title: 'Tab verworfen, 10 s später neu geöffnet (Seite lädt neu)',
    async run(proxy) {
      await page.goto('about:blank');
      await sleep(10_000);
      await page.goto(`http://127.0.0.1:${proxy.port}/`);
    },
  },
];

interface Snap {
  id: string | null;
  name?: string;
  color?: number;
  vip?: boolean;
  players: number;
  dupes: number;
  seq: number;
  round: unknown;
  sub: string;
  role: unknown;
  score: unknown;
  session: number | null;
  inGame: boolean;
}
function snap(id: string | null): Snap {
  const p = meta?.players.find((x) => x.id === id);
  const st = (live?.mini?.state ?? {}) as { round?: unknown; sub?: string; scores?: Record<string, unknown> };
  return {
    id,
    name: p?.name,
    color: p?.color,
    vip: p?.isVip,
    players: meta?.players.length ?? 0,
    dupes: meta?.players.filter((x) => x.name === NAME).length ?? 0,
    seq: live?.miniSeq ?? -1,
    round: st.round,
    sub: st.sub ?? '',
    role: null,
    score: id ? st.scores?.[id] : undefined,
    session: meta?.session.rows.find((r) => r.name === NAME)?.points ?? null,
    inGame: !!id && !!meta?.inGame?.includes(id),
  };
}

/** Frisches Spiel, Handy ist mit drin und die Runde läuft */
async function freshGame(id: string) {
  if (live?.phase !== 'lobby') {
    await hostCmd('host:cmd', 'abort');
    await waitFor(() => live?.phase === 'lobby', 10_000);
  }
  await sleep(500);
  const r = await hostCmd('host:start', SPIEL);
  if (!r.ok) throw new Error(`Start ${SPIEL}: ${r.msg}`);
  await waitFor(() => live?.phase === 'intro' || live?.phase === 'mini', 10_000);
  if (live?.phase === 'intro') await hostCmd('host:cmd', 'continue');
  // Warm-up-Spiele: Bereit erzwingen, bis das echte Spiel läuft
  await waitFor(async () => {
    if (live?.phase === 'intro') await hostCmd('host:cmd', 'continue');
    return live?.phase === 'mini' && !!meta?.inGame?.includes(id);
  }, 20_000, 500);
  await waitFor(() => (live?.mini?.state as { sub?: string } | undefined)?.sub === 'play', 20_000);
  await sleep(1500);
}

interface Result {
  id: string;
  title: string;
  serverMerkt: string;
  zurueck: string;
  /** Stände in der ersten Sekunde nach dem Störungsende: Handy/TV */
  ersteSekunde: string;
  neuVerbunden: boolean;
  checks: Record<string, string>;
  ok: boolean;
  text: string;
}

async function runScenario(sc: Scenario, proxy: FlakyProxy): Promise<Result> {
  const id = (await myId())!;
  await freshGame(id);
  const before = snap(id);
  before.role = privOf((await lt()).lastPrivate)?.role ?? null;
  const ltBefore = await lt();
  log(`▶ ${sc.title} (Runde ${String(before.round ?? '–')}, Rolle ${String(before.role ?? '–')}, VIP ${before.vip ? 'ja' : 'nein'})`);
  watch = { id, offlineAt: 0, backAt: 0 };
  const t0 = Date.now();
  await sc.run(proxy);
  const restoredAt = Date.now();
  // Stau: Wie viele Stände kommen in der ersten Sekunde danach am Handy an (TCP liefert Aufgestautes nach) – im Vergleich zum TV
  const tv0 = tvStates;
  const l0 = await lt().catch(() => ({ states: 0, stateBytes: 0 }));
  const burst = sleep(1000)
    .then(async () => {
      const l1 = await lt();
      return `${l1.states - l0.states}/${tvStates - tv0} (${((l1.stateBytes - l0.stateBytes) / 1024).toFixed(1)} KB)`;
    })
    .catch(() => '?');

  // Erholung: Server sieht das Handy verbunden, die Seite bekommt frische Stände und zeigt keinen Warte-/Fehlerbildschirm
  let text = '';
  const recovered = await waitFor(
    async () => {
      const p = meta?.players.find((x) => x.id === id);
      const l = await lt();
      text = await appText();
      // Aktuell = nach dem Störungsende ein Stand angekommen – oder (ruhige Phase, Flusskontrolle) der neueste schon da
      const current = l.lastStateAt > restoredAt || (l.lastSeq >= 0 && l.lastSeq >= (live?.stateSeq ?? Infinity));
      return !!p?.connected && current && !BAD_TEXT.test(text);
    },
    60_000,
    250,
  );
  const recoverMs = Date.now() - restoredAt;
  await sleep(1200);
  const after = snap((await myId()) ?? null);
  const ltAfter = await lt();
  after.role = privOf(ltAfter.lastPrivate)?.role ?? null;
  const sameGame = after.seq === before.seq && live?.phase === 'mini';
  const sameRound = sameGame && after.round === before.round;
  // Runde läuft noch (sonst sind neue Punkte normal und der Stick hat nichts zu steuern)
  const stillPlaying = sameRound && after.sub === before.sub;
  const move = sameGame ? await moveCheck() : '–';
  // Bekommt das Handy wieder alles, was der TV bekommt? (In ruhigen Phasen schickt der Server nur bei Änderung.)
  const statesBefore = (await lt()).states;
  const tvBefore = tvStates;
  await sleep(2000);
  const flow = (await lt()).states - statesBefore;
  const tvFlow = tvStates - tvBefore;
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);

  const checks: Record<string, string> = {
    'gleiche ID': after.id === before.id ? 'ok' : `NEU (${after.id})`,
    'Name/Farbe': after.name === before.name && after.color === before.color ? 'ok' : `${after.name}/${after.color} statt ${before.name}/${before.color}`,
    'kein Doppel': after.dupes === 1 && after.players === before.players ? 'ok' : `${after.dupes}× Name, ${after.players} statt ${before.players} Spieler`,
    'im Spiel': !sameGame ? 'Spiel inzwischen vorbei' : after.inGame ? 'ok' : 'NICHT in inGame',
    Rolle: !sameRound ? (after.role ? 'neue Runde' : '–') : after.role === before.role ? 'ok' : `${String(after.role)} statt ${String(before.role)}`,
    Punkte:
      after.session !== before.session
        ? !sameGame && num(after.session) >= num(before.session)
          ? `ok (Spiel vorbei, Abend ${before.session ?? 0}→${after.session})`
          : `Abend ${before.session}→${after.session}`
        : stillPlaying
          ? after.score === before.score
            ? 'ok'
            : `${String(before.score)}→${String(after.score)}`
          : num(after.score) >= num(before.score)
            ? `ok (Runde vorbei, ${String(before.score ?? 0)}→${String(after.score ?? 0)})`
            : `VERLOREN ${String(before.score)}→${String(after.score)}`,
    VIP: before.vip === after.vip ? 'ok' : `${before.vip ? 'war' : 'war nicht'} VIP, jetzt ${after.vip ? 'VIP' : 'nicht'}`,
    'Stand fließt': flow >= Math.floor(tvFlow * 0.8) ? `ok (${flow}/${tvFlow})` : `nur ${flow} von ${tvFlow} Ständen`,
    Stick: move === '–' && sameGame && !stillPlaying ? '– (Runde vorbei)' : move,
  };
  const ok =
    recovered &&
    Object.values(checks).every((v) => v.startsWith('ok') || v.startsWith('–') || v === 'neue Runde' || v === 'Spiel inzwischen vorbei');
  const res: Result = {
    id: sc.id,
    title: sc.title,
    serverMerkt: watch.offlineAt ? `nach ${((watch.offlineAt - t0) / 1000).toFixed(1)} s` : 'nein',
    zurueck: recovered ? `${(recoverMs / 1000).toFixed(1)} s` : `NEIN (60 s) – „${text}“`,
    ersteSekunde: await burst,
    neuVerbunden: ltAfter.opened > ltBefore.opened || sc.id === 'tabNeu10',
    checks,
    ok,
    text,
  };
  watch = null;
  log(
    `  ${ok ? '✅' : '❌'} Server merkt: ${res.serverMerkt} · wieder da: ${res.zurueck} · 1. s danach ${res.ersteSekunde} Stände (Handy/TV) · neue Verbindung: ${res.neuVerbunden ? 'ja' : 'nein'} · ` +
      Object.entries(checks)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · '),
  );
  return res;
}

// ------------------------------------------------------------------ Ablauf

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const u = new globalThis.URL(URL);
  if (!(await waitFor(() => obs.connected && !!live, 15_000))) throw new Error(`Kein Server unter ${URL}`);
  await waitFor(() => local, 3000);
  if (!local) throw new Error('Der Server muss auf diesem Rechner laufen (Spiele startet das Skript über die Laptop-Steuerung).');
  if ((live as GameLive | null)?.phase !== 'lobby') await hostCmd('host:cmd', 'abort');

  const proxy = new FlakyProxy(u.hostname === 'localhost' ? '127.0.0.1' : u.hostname, Number(u.port || 80));
  await proxy.listen();
  log(`Proxy 127.0.0.1:${proxy.port} → ${URL}`);

  const bots = Array.from({ length: BOTS }, (_, i) => new Bot(`Bot ${['Lena', 'Tobi', 'Jule', 'Ben', 'Mia', 'Finn', 'Ida', 'Max', 'Ela', 'Jan', 'Pia'][i] ?? i}`, { url: URL }));

  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ headless: !HEADED, args: ['--disable-dev-shm-usage'] });
  let exitCode = 0;
  try {
    const dev = pw.devices['iPhone 13'] ?? {};
    // Quer gehalten (die meisten Echtzeit-Spiele sind Querformat)
    const context = await browser.newContext({ ...dev, viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } });
    await context.addInitScript({ content: INIT(NAME) });
    page = await context.newPage();
    cdp = await context.newCDPSession(page);
    await page.goto(`http://127.0.0.1:${proxy.port}/`);
    if (!(await waitFor(() => !!meta?.players.some((p) => p.name === NAME && p.connected), 20_000))) throw new Error('Handy tritt nicht bei');
    await waitFor(() => (meta?.players.filter((p) => p.connected).length ?? 0) >= BOTS + 1, 20_000);
    log(`Handy „${NAME}“ + ${BOTS} Bots im Raum · Spiel: ${SPIEL}`);

    const results: Result[] = [];
    for (const sc of SCENARIOS.filter((s) => !ONLY || ONLY.includes(s.id))) {
      try {
        results.push(await runScenario(sc, proxy));
      } catch (e) {
        log(`  ❌ ${sc.title}: ${(e as Error).message}`);
        results.push({ id: sc.id, title: sc.title, serverMerkt: '?', zurueck: 'Fehler', ersteSekunde: '?', neuVerbunden: false, checks: { Fehler: (e as Error).message }, ok: false, text: '' });
        await freeze(false).catch(() => {});
        await setHidden(false).catch(() => {});
        proxy.restore();
      }
    }

    const keys = ['gleiche ID', 'Name/Farbe', 'kein Doppel', 'im Spiel', 'Rolle', 'Punkte', 'VIP', 'Stand fließt', 'Stick'];
    const md = [
      `| Szenario | Server merkt Trennung | wieder im Spiel nach | Stände 1. s danach (Handy/TV) | neue Verbindung | ${keys.join(' | ')} | Ergebnis |`,
      `|---|---|---|---|---|${keys.map(() => '---').join('|')}|---|`,
      ...results.map((r) => `| ${r.title} | ${r.serverMerkt} | ${r.zurueck} | ${r.ersteSekunde} | ${r.neuVerbunden ? 'ja' : 'nein'} | ${keys.map((k) => r.checks[k] ?? '–').join(' | ')} | ${r.ok ? '✅' : '❌'} |`),
    ].join('\n');
    console.log(`\n${md}\n`);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    fs.writeFileSync(path.join(OUT, `reconnect-${stamp}.json`), JSON.stringify({ datum: new Date().toISOString(), url: URL, spiel: SPIEL, bots: BOTS, results }, null, 2));
    fs.writeFileSync(path.join(OUT, `reconnect-${stamp}.md`), `${md}\n`);
    log(`Ergebnis: ${path.join(OUT, `reconnect-${stamp}.json`)}`);
    exitCode = results.every((r) => r.ok) ? 0 : 2;
  } finally {
    await browser.close();
    for (const b of bots) b.stop();
    await hostCmd('host:cmd', 'abort').catch(() => {});
    proxy.close();
    obs.close();
  }
  setTimeout(() => process.exit(exitCode), 300);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
