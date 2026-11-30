/**
 * Highlights & Replays am TV – reine Client-Arbeit, der Server meldet nur den Moment (K.O.-Effekt, `alive`/`kos`/
 * `pushes`-Zähler, Zieleinlauf-Ereignis … im Snapshot, die es ohnehin gibt).
 *
 * 1. **Wiederholung in der Szene** (`Replay`): Echtzeit-Szenen puffern ihre Stände im `SnapBuffer` (8 s). An einer
 *    natürlichen Pause (Rundenende, Spielende) spielt `replay.play(buf, moment)` die Sekunden vor dem Moment noch
 *    einmal ab – Zeitlupe mit Tempo-Rampe (zügig hinein, ganz langsam am Moment), Kamera fährt auf den Moment,
 *    darüber die Overlay-Szene (`ReplayScene`: Kinobalken, ◀◀ WIEDERHOLUNG, Titel, Fortschritt) und der Sprecher.
 *    Die Szene zeichnet währenddessen einfach weiter aus `sample()` desselben Puffers (der springt danach von selbst
 *    zurück auf live), räumt per `onStart`/`onEnd` ihr HUD weg und spielt per `onTick` Effekte aus dem Puffer nach.
 *    Der Server läuft normal weiter: Die Wiederholung passt in die Pause (`budget`), sonst bricht die Szene sie ab.
 *    Endet das Spiel, während sie läuft, wartet der TV-Wechsel zum Ergebnis kurz (`holdSceneSwitch`, main.ts).
 * 2. **Bild im Bild** (`PipRecorder` + `pipReplay`): Für Spiele, die nach dem Moment weiterlaufen (Waschbär-Bande),
 *    nimmt ein Ringpuffer die letzten Sekunden des TV-Bilds klein auf; ein Fenster in der Ecke zeigt sie nochmal.
 * 3. **Best of**: Jede Wiederholung wird nebenbei als kleine Bildfolge (WebP) mit einer Wertung gespeichert. Vor der
 *    Siegerehrung einer Party/eines Turniers bzw. am Laptop mit H („Highlights des Abends“) laufen die 5 besten.
 *
 * Laptop: Enter/Leertaste überspringt Wiederholung bzw. Clip, Esc beendet das Best of (hostControls.ts).
 */
import Phaser from 'phaser';
import type { MiniKind } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import type { SnapBuffer } from './interp';
import type { Juice } from './juice';
import { getState } from './store';
import { sfx } from './sfx';
import { say } from './speech';

// ---------------------------------------------------------------- Moment & Regie

export interface ReplayMoment {
  /** Serverzeit des Moments (Zeitstempel der Stände im Puffer) */
  at: number;
  /** So viel Spielzeit vor/nach dem Moment wird wiederholt (ms, Standard 1500/500) */
  before?: number;
  after?: number;
  /** Höchstens so lange (Wandzeit, ms) darf die Wiederholung dauern – sonst läuft sie schneller (Standard 3200) */
  budget?: number;
  /** Kamera-Ziel (Welt) zur Wiedergabe-Zeit `t` – z. B. die fliegende Figur; null = letztes Ziel halten */
  focus: (t: number) => { x: number; y: number } | null;
  /** Kamera-Zoom während der Wiederholung (absolut, 1 = ganze Welt; Standard 1.7) */
  zoom?: number;
  /** Banner: großer Titel + Zeile darunter (Pixel-Look, im Overlay) */
  title: string;
  sub?: string;
  color?: string;
  /** Sprecher-Ansage zu Beginn */
  say?: string;
  /** Wichtigkeit fürs Best of (0–100) */
  score: number;
  /** Beim Durchlaufen des Moments (Wiedergabe-Uhr erreicht `at`) – zusätzlich zu Blitz und Banner-Puls */
  onImpact?: () => void;
}

export interface ReplayOpts {
  kind: MiniKind;
  juice: Juice;
  /** Kamera, die auf den Moment fährt (Standard: Hauptkamera) */
  camera?: Phaser.Cameras.Scene2D.Camera;
  /** Bereich, den die Kamera nie verlässt (Standard: Welt 480 × 270) */
  world?: { x: number; y: number; w: number; h: number };
  /** Wiederholung beginnt: HUD/Banner/Zusatzkameras der Szene weg */
  onStart?: () => void;
  /** Wiederholung vorbei (auch abgebrochen): Szene stellt den Live-Zustand wieder her */
  onEnd?: () => void;
  /** Pro Bild während der Wiederholung: Serverzeit-Spanne, die die Uhr gerade durchlaufen hat (Effekte nachspielen) */
  onTick?: (t0: number, t1: number) => void;
}

/** Schnellstes und langsamstes Tempo der Zeitlupen-Rampe */
const RATE_FAST = 0.8;
const RATE_SLOW = 0.2;
/** So weit (ms Spielzeit) um den Moment herum wird abgebremst */
const BELL_CORE = 140;
const BELL_EDGE = 850;
/** Bildrate der Best-of-Aufnahme während einer Wiederholung */
const CLIP_FPS = 20;

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Gerade laufende Wiederholung (es gibt immer höchstens eine) */
let current: Replay | null = null;

/**
 * Regie einer Wiederholung für eine Szene. In `create()` neu anlegen (nach Juice und ggf. CameraRig, damit die Regie
 * die Kamera zuletzt stellt):
 *
 *   this.replay = new Replay(this, { kind: 'bogen', juice: this.juice, onStart: …, onEnd: … });
 *   // Rundenende: this.replay.play(this.buf, { at, focus: (t) => …, title: 'LETZTER TREFFER', score: 50 });
 *   // update(): unverändert this.buf.sample() – während der Wiederholung liefert der Puffer die alten Stände
 */
export class Replay {
  private buf: SnapBuffer<unknown> | null = null;
  private m: ReplayMoment | null = null;
  private from = 0;
  private to = 0;
  /** Tempo-Faktor, damit die Rampe ins Budget passt */
  private k = 1;
  private lastT = 0;
  private impacted = false;
  private cam = { x: WORLD.W / 2, y: WORLD.H / 2, z: 1 };
  private startedAt = 0;
  private clip: ClipGrab | null = null;
  /** Erstes Bild der Wiederholung: Kamera springt hart auf das Ziel (unter dem Blitz) */
  private cut = true;

  constructor(
    readonly scene: Phaser.Scene,
    readonly opts: ReplayOpts,
  ) {
    const pre = () => this.pre();
    const post = () => this.post();
    scene.events.on(Phaser.Scenes.Events.PRE_UPDATE, pre);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, post);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.PRE_UPDATE, pre);
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, post);
      this.stop();
    });
  }

  /** Läuft gerade eine Wiederholung? (Szene: eigene Kamera-Regie/Banner pausieren) */
  get active() {
    return !!this.m;
  }

  /** Der Puffer, der gerade wiederholt wird */
  get buffer() {
    return this.buf;
  }

  /**
   * Wiederholung starten. `buf` ist meist der Live-Puffer der Szene (er springt danach von selbst zurück auf live),
   * kann aber auch eine eigene Aufnahme sein (Kart: Zieleinlauf liegt länger zurück als der Puffer hält).
   * false = geht gerade nicht (Aufwärmrunde, läuft schon eine, zu wenig im Puffer).
   */
  play<S>(buf: SnapBuffer<S>, m: ReplayMoment): boolean {
    if (this.m || current || !replaysAllowed()) return false;
    const before = m.before ?? 1500;
    const after = m.after ?? 500;
    const from = Math.max(buf.oldestT, m.at - before);
    const to = Math.min(buf.latestT, m.at + after);
    if (to - from < 400) return false;
    this.buf = buf as SnapBuffer<unknown>;
    this.m = m;
    this.from = from;
    this.to = to;
    this.k = this.fit(m.budget ?? 3200);
    this.lastT = from;
    this.impacted = false;
    this.startedAt = performance.now();
    current = this;
    // Puffer festhalten, solange die alten Stände gebraucht werden
    buf.keep = Math.max(buf.keep, 12_000);
    buf.replay(from, to, this.rate(from));
    const cam = this.opts.camera ?? this.scene.cameras.main;
    const f = m.focus(from);
    this.cam = { x: f?.x ?? cam.midPoint.x, y: f?.y ?? cam.midPoint.y, z: m.zoom ?? 1.7 };
    this.cut = true;
    this.opts.onStart?.();
    this.applyCam();
    overlay()?.showReplay({ title: m.title, sub: m.sub ?? '', color: m.color });
    sfx('whoosh', { pitch: 0.45, vol: 0.8 });
    for (let i = 0; i < 4; i++) sfx('tick', { pitch: 2.2 - i * 0.25, vol: 0.35, delay: 0.04 + i * 0.05 });
    this.opts.juice.flash(0xffffff, 160, 0.7);
    if (m.say) say(m.say, { interrupt: true });
    this.clip = new ClipGrab(this.scene.game, CLIP_FPS);
    return true;
  }

  /** Abbrechen (neue Runde, Szene endet) – sofort wieder live */
  stop() {
    if (!this.m) return;
    this.buf?.live();
    this.end(false);
  }

  /** Gesamtdauer (Wandzeit) der Rampe → Faktor, damit sie ins Budget passt */
  private fit(budget: number) {
    let wall = 0;
    for (let t = this.from; t < this.to; t += 10) wall += 10 / this.rate(t, 1);
    return wall > budget ? wall / budget : 1;
  }

  /** Tempo an der Stelle `t`: zügig hinein, ganz langsam um den Moment, danach etwas schneller wieder raus */
  private rate(t: number, k = this.k) {
    const m = this.m!;
    const d = t < m.at ? m.at - t : (t - m.at) * 0.7;
    const bell = d <= BELL_CORE ? 1 : d >= BELL_EDGE ? 0 : smooth(1 - (d - BELL_CORE) / (BELL_EDGE - BELL_CORE));
    return Math.min(1.5, (RATE_FAST + (RATE_SLOW - RATE_FAST) * bell) * k);
  }

  private pre() {
    const buf = this.buf;
    const m = this.m;
    if (!buf || !m) return;
    const r = this.rate(Math.max(this.from, buf.time));
    // Hit-Stops der nachgespielten Treffer halten auch die Wiederholung kurz an
    buf.replayRate = this.opts.juice.frozen ? 0 : r;
    // Tweens, Timer und Partikel der Szene laufen im selben Tempo
    this.opts.juice.slowMo(r, 120);
  }

  private post() {
    const buf = this.buf;
    const m = this.m;
    if (!buf || !m) return;
    const t = buf.time;
    if (!buf.replaying || t >= this.to) {
      this.end(true);
      return;
    }
    if (t > this.lastT) {
      this.opts.onTick?.(this.lastT, t);
      if (!this.impacted && t >= m.at) {
        this.impacted = true;
        this.opts.juice.flash(0xffffff, 120, 0.55);
        this.opts.juice.shake(2);
        overlay()?.impact();
        this.clip?.mark();
        m.onImpact?.();
      }
      this.lastT = t;
    }
    const f = m.focus(t);
    if (f) {
      const k = this.cut ? 1 : 0.14;
      this.cam.x += (f.x - this.cam.x) * k;
      this.cam.y += (f.y - this.cam.y) * k;
    }
    this.cut = false;
    this.applyCam();
    overlay()?.progress((t - this.from) / Math.max(1, this.to - this.from));
  }

  /** Kamera auf den Moment, nie über den Rand der Welt hinaus */
  private applyCam() {
    const cam = this.opts.camera ?? this.scene.cameras.main;
    const w = this.opts.world ?? { x: 0, y: 0, w: WORLD.W, h: WORLD.H };
    const z = Math.max(this.cam.z, cam.width / w.w, cam.height / w.h);
    const hw = cam.width / z / 2;
    const hh = cam.height / z / 2;
    const x = Phaser.Math.Clamp(this.cam.x, w.x + hw, w.x + w.w - hw);
    const y = Phaser.Math.Clamp(this.cam.y, w.y + hh, w.y + w.h - hh);
    cam.setZoom(z).centerOn(x, y);
  }

  private end(natural: boolean) {
    const m = this.m;
    if (!m) return;
    this.m = null;
    if (current === this) current = null;
    this.opts.juice.slowMo(1, 0);
    overlay()?.hideReplay();
    if (natural && this.scene.sys.isActive()) this.opts.juice.flash(0xffffff, 140, 0.5);
    this.opts.onEnd?.();
    const clip = this.clip;
    this.clip = null;
    if (clip) {
      const ms = performance.now() - this.startedAt;
      // Abgebrochene Mini-Wiederholungen nicht ins Best of
      if (ms > 1200) void clip.finish().then(({ frames, moment }) => storeClip({ kind: this.opts.kind, title: m.title, sub: m.sub ?? '', color: m.color, score: m.score, frames, fps: CLIP_FPS, moment, replay: true }));
      else clip.cancel();
    }
    notifyHold();
  }
}

// ---------------------------------------------------------------- Erlaubt? Überspringen? Wechsel aufhalten?

/** Nur im echten Spiel – nicht in der Aufwärmrunde (Phase `intro`), nicht im Ergebnis */
export const replaysAllowed = () => getState()?.phase === 'mini';

/** Laptop (Enter/Leertaste): laufende Wiederholung, Bild im Bild bzw. Best-of-Clip überspringen → true, wenn etwas lief */
export function skipReplay(): boolean {
  if (current) {
    current.stop();
    return true;
  }
  return overlay()?.skip() ?? false;
}

/** Alles beenden (Szenenwechsel weg vom Spiel): Wiederholung, Bild im Bild, Best of */
export function stopReplays() {
  current?.stop();
  overlay()?.hidePip();
  overlay()?.stopBestOf();
}

/** Laptop (Esc): Best of ganz beenden */
export function stopBestOf(): boolean {
  return overlay()?.stopBestOf() ?? false;
}

/** Läuft gerade etwas, worauf der Wechsel der TV-Szene warten soll? (Wiederholung, Best of) */
export function holdSceneSwitch(): boolean {
  return !!current || (overlay()?.bestOfRunning ?? false);
}

const holdListeners = new Set<() => void>();
/** main.ts: einmal Bescheid, sobald Wiederholung bzw. Best of vorbei sind (die Höchstwartezeit regelt main.ts) */
export function onHoldReleased(fn: () => void) {
  holdListeners.add(fn);
}
function notifyHold() {
  if (holdSceneSwitch()) return;
  const fns = [...holdListeners];
  holdListeners.clear();
  for (const fn of fns) fn();
}

// ---------------------------------------------------------------- Bild im Bild

/**
 * Ringpuffer des TV-Bilds (klein, ~12 Bilder/s) für Wiederholungen im Bild-im-Bild. Die Szene legt ihn in `create()` an,
 * er hört mit dem Ende der Szene auf. Aufgenommen wird nur im echten Spiel und nicht, während ein Fenster läuft.
 */
export class PipRecorder {
  private frames: { t: number; c: HTMLCanvasElement }[] = [];
  private pool: HTMLCanvasElement[] = [];
  private last = 0;
  private readonly onRender: () => void;

  constructor(
    readonly scene: Phaser.Scene,
    readonly opts: { fps?: number; seconds?: number } = {},
  ) {
    const game = scene.game;
    const step = 1000 / (opts.fps ?? 12);
    const keep = (opts.seconds ?? 8) * 1000;
    this.onRender = () => {
      const now = performance.now();
      if (now - this.last < step - 4 || !replaysAllowed() || overlay()?.pipRunning) return;
      this.last = now;
      while (this.frames.length && this.frames[0].t < now - keep) this.pool.push(this.frames.shift()!.c);
      const c = this.pool.pop() ?? makeCanvas(PIP_W, PIP_H);
      if (!grab(game, c)) return void this.pool.push(c);
      this.frames.push({ t: now, c });
    };
    game.events.on(Phaser.Core.Events.POST_RENDER, this.onRender);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      game.events.off(Phaser.Core.Events.POST_RENDER, this.onRender);
      this.frames = [];
      this.pool = [];
    });
  }

  /** Kopien der Bilder zwischen zwei Zeitpunkten (performance.now()) */
  take(t0: number, t1: number): { t: number; c: HTMLCanvasElement }[] {
    return this.frames
      .filter((f) => f.t >= t0 && f.t <= t1)
      .map((f) => {
        const c = makeCanvas(PIP_W, PIP_H);
        c.getContext('2d')!.drawImage(f.c, 0, 0);
        return { t: f.t, c };
      });
  }
}

export interface PipMoment {
  kind: MiniKind;
  title: string;
  sub?: string;
  color?: string;
  say?: string;
  score: number;
  /** Zeitpunkt des Moments (performance.now(), Standard: jetzt) und Echtzeit davor/danach (ms, Standard 2500/900) */
  moment?: number;
  before?: number;
  after?: number;
  /** Ecke des Fensters */
  corner?: 'tl' | 'tr' | 'bl' | 'br';
  /** Ausschnitt des Bilds, auf den das Fenster zoomt (Bildschirm-Koordinaten 0…480 × 0…270), sonst das ganze Bild */
  crop?: { x: number; y: number; w: number; h: number };
}

/**
 * Den Moment, der GERADE auf dem TV zu sehen war, im Bild-im-Bild wiederholen: wartet `after` ms, nimmt die Bilder
 * aus dem Ringpuffer und spielt sie in der Ecke in Zeitlupe um den Moment ab. Das Spiel läuft darunter weiter.
 */
export function pipReplay(rec: PipRecorder, m: PipMoment) {
  if (!replaysAllowed()) return;
  const now = m.moment ?? performance.now();
  const before = m.before ?? 2500;
  const after = m.after ?? 900;
  window.setTimeout(() => {
    if (!rec.scene.sys.isActive() || !replaysAllowed()) return;
    const frames = rec.take(now - before, now + after);
    if (frames.length < 8) return;
    const ov = overlay();
    if (!ov || ov.pipRunning || current) return;
    ov.showPip({ frames, moment: now, title: m.title, sub: m.sub ?? '', color: m.color, corner: m.corner ?? 'tr', crop: m.crop });
    if (m.say) say(m.say);
    // Fürs Best of: dieselben Bilder als WebP
    void encodeFrames(frames.map((f) => f.c)).then((blobs) => storeClip({ kind: m.kind, title: m.title, sub: m.sub ?? '', color: m.color, score: m.score, frames: blobs, fps: 12, moment: frames.findIndex((f) => f.t >= now) }));
  }, Math.max(0, now + after - performance.now()));
}

// ---------------------------------------------------------------- Aufnahme (Best of)

/** Größe der Bild-im-Bild-Aufnahme (>= 256 × 256 Fläche → in Chrome GPU-beschleunigt, Kopieren bleibt billig) */
const PIP_W = 384;
const PIP_H = 216;
/** Größe der Best-of-Aufnahme einer Wiederholung (Welt-Auflösung: Pixel-Art bleibt scharf) */
const CLIP_W = 480;
const CLIP_H = 270;

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Aktuelles TV-Bild (gleich nach dem Rendern, solange der WebGL-Puffer noch gilt) verkleinert in `c` kopieren.
 * Best of in Welt-Auflösung ohne Glätten (Pixel bleiben scharf), Bild im Bild geglättet (krummer Faktor).
 */
function grab(game: Phaser.Game, c: HTMLCanvasElement, smooth = true): boolean {
  try {
    const g = c.getContext('2d');
    if (!g) return false;
    g.imageSmoothingEnabled = smooth;
    g.drawImage(game.canvas, 0, 0, c.width, c.height);
    return true;
  } catch {
    return false;
  }
}

function toBlob(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => {
    try {
      c.toBlob((b) => res(b), 'image/webp', 0.9);
    } catch {
      res(null);
    }
  });
}

async function encodeFrames(cs: HTMLCanvasElement[]): Promise<Blob[]> {
  const out: Blob[] = [];
  for (const c of cs) {
    const b = await toBlob(c);
    if (b) out.push(b);
  }
  return out;
}

/** Nimmt während einer Wiederholung das TV-Bild auf (eine Leinwand, jedes Bild sofort als WebP – wenig Speicher) */
class ClipGrab {
  private jobs: Promise<Blob | null>[] = [];
  private last = 0;
  private readonly c = makeCanvas(CLIP_W, CLIP_H);
  private readonly onRender: () => void;
  private done = false;
  private momentIdx = -1;

  constructor(
    readonly game: Phaser.Game,
    fps: number,
  ) {
    const step = 1000 / fps;
    this.onRender = () => {
      const now = performance.now();
      if (now - this.last < step - 4 || this.jobs.length > 240) return;
      this.last = now;
      if (grab(game, this.c, false)) this.jobs.push(toBlob(this.c));
    };
    game.events.on(Phaser.Core.Events.POST_RENDER, this.onRender);
  }

  /** Jetzt passiert der Moment (Best of: Ton + Blitz an dieser Stelle) */
  mark() {
    this.momentIdx = this.jobs.length;
  }

  /** Aufnahme beenden (nimmt nichts mehr auf) */
  private unhook() {
    if (this.done) return;
    this.done = true;
    this.game.events.off(Phaser.Core.Events.POST_RENDER, this.onRender);
  }

  cancel() {
    this.unhook();
    this.jobs = [];
  }

  async finish(): Promise<{ frames: Blob[]; moment: number }> {
    this.unhook();
    const all = await Promise.all(this.jobs);
    // Index des Moments unter den gelungenen Bildern
    const moment = this.momentIdx < 0 ? -1 : all.slice(0, this.momentIdx).filter((b) => !!b).length;
    return { frames: all.filter((b): b is Blob => !!b), moment };
  }
}

export interface Highlight {
  kind: MiniKind;
  title: string;
  sub: string;
  color?: string;
  score: number;
  frames: Blob[];
  fps: number;
  /** Index des Moments in `frames` (−1 = unbekannt) – Best of: Ton/Blitz, Bild im Bild: Zeitlupe dort */
  moment?: number;
  /** Aufnahme einer Wiederholung (schon in Zeitlupe, mit Kinobalken) – sonst Bild im Bild (Echtzeit, ganzes Bild) */
  replay?: boolean;
  /** Date.now() der Aufnahme */
  at: number;
}

/** Höchstens so viele Clips im Speicher (je ~1 MB); bei mehr fliegt der schwächste raus */
const STORE_MAX = 18;
const store: Highlight[] = [];

function storeClip(h: Omit<Highlight, 'at'>) {
  if (h.frames.length < 8) return;
  store.push({ ...h, at: Date.now() });
  while (store.length > STORE_MAX) {
    let worst = 0;
    for (let i = 1; i < store.length; i++) if (store[i].score < store[worst].score) worst = i;
    store.splice(worst, 1);
  }
}

/** Die besten `n` Clips ab `since` (Date.now()), in Wiedergabe-Reihenfolge: Platz n … Platz 1 */
export function bestHighlights(n = 5, since = 0): Highlight[] {
  return store
    .filter((h) => h.at >= since)
    .sort((a, b) => b.score - a.score || b.at - a.at)
    .slice(0, n)
    .reverse();
}

/** Best of abspielen (Overlay über allem). false = zu wenig Clips oder Overlay fehlt */
export function playBestOf(o: { since?: number; title?: string; min?: number } = {}): boolean {
  const clips = bestHighlights(5, o.since ?? 0);
  if (clips.length < (o.min ?? 1)) return false;
  const ov = overlay();
  if (!ov) return false;
  ov.playBestOf(clips, o.title ?? 'BEST OF DES ABENDS', () => notifyHold());
  return true;
}

/** Anzahl gespeicherter Highlights (Laptop-Knopf „Best of“) */
export const highlightCount = (since = 0) => store.filter((h) => h.at >= since).length;

// ---------------------------------------------------------------- Overlay-Szene

/** Was die Overlay-Szene (ReplayScene) können muss – sie meldet sich in create() hier an */
export interface ReplayOverlay {
  showReplay(o: { title: string; sub: string; color?: string }): void;
  impact(): void;
  progress(p: number): void;
  hideReplay(): void;
  showPip(o: { frames: { t: number; c: HTMLCanvasElement }[]; moment: number; title: string; sub: string; color?: string; corner: 'tl' | 'tr' | 'bl' | 'br'; crop?: { x: number; y: number; w: number; h: number } }): void;
  readonly pipRunning: boolean;
  hidePip(): void;
  playBestOf(clips: Highlight[], title: string, onDone: () => void): void;
  readonly bestOfRunning: boolean;
  skip(): boolean;
  stopBestOf(): boolean;
}

let overlayScene: ReplayOverlay | null = null;
// Zum Nachsehen in der Browser-Konsole bzw. für Screenshot-Läufe: __replay.state
(window as unknown as { __replay?: object }).__replay = {
  get state() {
    return { replay: !!current, pip: overlayScene?.pipRunning ?? false, bestOf: overlayScene?.bestOfRunning ?? false, clips: store.length };
  },
};
export const setReplayOverlay = (o: ReplayOverlay | null) => (overlayScene = o);
const overlay = () => overlayScene;
