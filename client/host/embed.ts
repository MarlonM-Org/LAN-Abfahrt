/**
 * TV-Bild am Handy (Handy-Modus, Stufe 2): Ohne TV zeigt jedes Handy die Phaser-Szene des laufenden Spiels selbst –
 * dieselben Szenen wie die TV-Seite (`sceneList.ts`), gefüttert mit dem vollen Stand, den der Server im Handy-Modus
 * mitschickt (`PhoneLive.tvMini`). Geladen wird das Modul erst bei Bedarf (`client/controller/miniTv.ts`, eigener
 * Vite-Chunk mit Phaser), die Steuerung bleibt der normale Handy-Screen darüber.
 *
 * Anders als am TV: keine Regelkarte/Aufwärm-Leiste/Ergebnis-Szene (zeigt das Handy selbst), kein Sprecher (jedes Handy
 * würde reden), keine Musik – nur die Effekt-Töne, sobald einmal getippt wurde und das Handy nicht stumm ist. Tasten
 * hört Phaser hier nicht (sonst fängt es Leertaste/Pfeile für Eingabefelder ab).
 *
 * WebGL mit Selbsttest (Marlon 20.12.: Oppo-Handy in Chrome zeigte nur die Steuerung, kein Spielbild): Manche
 * Android-Grafiktreiber melden WebGL, malen damit aber nichts bzw. nur Schwarz, Shader scheitern, oder der Kontext geht
 * verloren und kommt nicht wieder. Deshalb malt vor dem ersten Spiel eine Probe-Szene 16 Farbfelder aus 16 Texturen
 * über denselben Weg wie die Spiele (am Handy Phasers Mobile-Pipeline) und liest sie zurück; stimmen die Farben nicht (oder kommt nach
 * `PROBE_MS` kein Bild bzw. wirft schon der Start), läuft das Spielbild mit dem Canvas-Renderer (ohne Tönungen, aber
 * mit Bild). Der Test läuft bei jedem Laden neu (ein Chrome-Update kann es reparieren). Erzwingen per Adresse:
 * `?render=canvas|webgl` (wird gemerkt, `mtv.render` in localStorage), `?render=auto` vergisst.
 */
import Phaser from 'phaser';
import { WORLD } from '../../shared/flunky';
import type { GameState } from '../../shared/types';
import { ALL_SCENES, SCENE_KEYS } from './sceneList';
import { setHostSocket, setState, setViewer } from './store';
import { type HdFactor, hdFactor, installHd } from './hd';
import { setMuted, unlockMusic } from './music';
import { setSpeechOn } from './speech';

export type MiniTvRenderer = 'webgl' | 'canvas';
/** Was das Spielbild gerade benutzt – für die Diagnose-Zeile im Server-Log (`miniTv.ts` → `mtv:diag`) */
export interface MiniTvInfo {
  renderer: MiniTvRenderer;
  /** Grafikchip laut WebGL (leer, wenn der Browser ihn nicht verrät) */
  gpu: string;
  /** Warum nicht (nur) WebGL: Selbsttest, Fehler beim Start, Kontext verloren, kein WebGL, per Adresse */
  why?: string;
}

const RENDER_KEY = 'mtv.render';
const PROBE = '__mtvProbe';
/** Probe: so viele Bilder malen lassen, dann zurücklesen */
const PROBE_FRAMES = 3;
/** Kein Ergebnis nach so vielen Bildern bzw. so langer sichtbarer Zeit → WebGL taugt hier nicht */
const PROBE_MAX_FRAMES = 90;
const PROBE_MS = 6000;
/** Verlorener WebGL-Kontext: so lange auf die Rückkehr warten, dann Canvas */
const LOST_MS = 3000;
/**
 * 16 Felder in 16 Farben aus 16 eigenen Texturen (am Desktop bis zu 16 Textur-Einheiten in einem Stapel, am Handy je
 * Textur ein Wechsel); falsch gelesen gibt Schwarz oder die Farbe eines Nachbarn (Abstand je Kanal 85, Toleranz 60)
 */
const PROBE_N = 16;
const PROBE_COLORS: [number, number, number][] = Array.from({ length: PROBE_N }, (_, i) => [(i & 3) * 85, (i >> 2) * 85, 128]);
const PROBE_AT = Array.from({ length: PROBE_N }, (_, i) => ({ x: 72 + (i % 8) * 48, y: 100 + Math.floor(i / 8) * 70 }));

let game: Phaser.Game | null = null;
let host: HTMLElement | null = null;
let hd: HdFactor = 1;
let setupDone = false;
/** Was laufen soll (letzter Stand) und was tatsächlich läuft */
let wantKey = '';
let wantInst = -1;
let currentKey = '';
let currentInst = -1;
let sleeping = false;
let probing = false;
let probeTimer: ReturnType<typeof setInterval> | undefined;
let lostTimer: ReturnType<typeof setTimeout> | undefined;
let info: MiniTvInfo | null = null;
let infoCb: ((i: MiniTvInfo) => void) | null = null;

/** Gewählter Renderer: Adresse (`?render=`) > gemerkt > keiner (= WebGL mit Selbsttest) */
function storedRenderer(): MiniTvRenderer | null {
  const q = new URLSearchParams(location.search).get('render');
  if (q === 'canvas' || q === 'webgl' || q === 'auto') remember(q === 'auto' ? null : q);
  if (q === 'canvas' || q === 'webgl') return q;
  if (q === 'auto') return null;
  try {
    const v = localStorage.getItem(RENDER_KEY);
    return v === 'canvas' || v === 'webgl' ? v : null;
  } catch {
    return null;
  }
}

function remember(r: MiniTvRenderer | null) {
  try {
    if (r) localStorage.setItem(RENDER_KEY, r);
    else localStorage.removeItem(RENDER_KEY);
  } catch {
    /* privater Modus */
  }
}

/** Grafikchip für die Diagnose (Chrome verrät ihn über WEBGL_debug_renderer_info) */
function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return 'kein WebGL';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name.slice(0, 80);
  } catch {
    return '';
  }
}

function setInfo(renderer: MiniTvRenderer, why?: string) {
  info = { renderer, gpu: gpuName(), why };
  if (why) console.warn(`Spielbild: ${renderer} (${why})`);
  infoCb?.(info);
}

/** Meldet einmal, womit das Spielbild läuft (sofort, falls schon bekannt) */
export function onMiniTvInfo(cb: (i: MiniTvInfo) => void) {
  infoCb = cb;
  if (info) cb(info);
}

/**
 * Probe-Szene: Farbfelder aus eigenen Texturen, nach ein paar Bildern direkt nach dem Malen aus dem WebGL-Puffer
 * zurückgelesen (`postrender`, bevor der Browser ihn leert).
 */
class ProbeScene extends Phaser.Scene {
  private frames = 0;

  constructor() {
    super({ key: PROBE });
  }

  create() {
    this.frames = 0;
    PROBE_COLORS.forEach((c, i) => {
      const key = `${PROBE}${i}`;
      if (!this.textures.exists(key)) {
        const t = this.textures.createCanvas(key, 8, 8);
        if (!t) return;
        t.context.fillStyle = `rgb(${c.join(',')})`;
        t.context.fillRect(0, 0, 8, 8);
        t.refresh();
      }
      this.add.image(PROBE_AT[i].x, PROBE_AT[i].y, key).setScale(4);
    });
  }

  update() {
    this.frames++;
    if (this.frames === PROBE_FRAMES) this.game.events.once(Phaser.Core.Events.POST_RENDER, () => this.check());
    else if (this.frames >= PROBE_MAX_FRAMES) probeResult(false, `kein Bild nach ${this.frames} Bildern`);
  }

  private check() {
    const r = this.game.renderer;
    if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return probeResult(true);
    const gl = r.gl;
    if (r.contextLost || gl.isContextLost()) return probeResult(false, 'Kontext verloren');
    const sx = gl.drawingBufferWidth / this.game.canvas.width;
    const sy = gl.drawingBufferHeight / this.game.canvas.height;
    const px = new Uint8Array(4);
    for (let i = 0; i < PROBE_AT.length; i++) {
      const x = Math.round(PROBE_AT[i].x * hd * sx);
      const y = Math.round(PROBE_AT[i].y * hd * sy);
      gl.readPixels(x, gl.drawingBufferHeight - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const want = PROBE_COLORS[i];
      if (want.some((v, k) => Math.abs(px[k] - v) > 60)) return probeResult(false, `Probe ${i + 1}: ${px.join(',')}`);
    }
    probeResult(true);
  }
}

function newGame(parent: HTMLElement, type: number, probe: boolean): Phaser.Game {
  // Canvas-Ersatz auf einer Software-Leinwand (ohne Grafikchip): Wenn schon WebGL nicht taugt, ist auf so einem Handy
  // auch die beschleunigte 2D-Leinwand nicht sicher
  const own = type === Phaser.CANVAS ? document.createElement('canvas') : undefined;
  const context = own?.getContext('2d', { willReadFrequently: true }) ?? undefined;
  return new Phaser.Game({
    type,
    parent,
    ...(own && context ? { canvas: own, context } : {}),
    width: WORLD.W * hd,
    height: WORLD.H * hd,
    pixelArt: true,
    backgroundColor: '#1d1410',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    // Die Leinwand liegt unter dem Handy-Screen und bekommt keine Finger; Tasten nur auf dem Behälter (kommen nie an)
    input: { keyboard: { target: parent }, touch: false, mouse: false },
    banner: false,
    scene: probe ? [ProbeScene, ...ALL_SCENES] : ALL_SCENES,
  });
}

function boot(parent: HTMLElement) {
  host = parent;
  if (!setupDone) {
    setupDone = true;
    hd = hdFactor();
    installHd(hd);
    // Am Handy nie sprechen (das Gerät gehört dem Spieler, nicht der Runde)
    setSpeechOn(false);
    // Szenen melden sich manchmal beim Spiel (`host:mini`) – das darf nur der TV, am Handy verpuffen die Meldungen
    setHostSocket({ emit: () => undefined });
  }
  const pick = storedRenderer();
  if (pick !== 'canvas') {
    try {
      const g = newGame(parent, Phaser.AUTO, pick === null);
      game = g;
      if (g.config.renderType !== Phaser.WEBGL) {
        setInfo('canvas', 'kein WebGL');
        return;
      }
      watchContext(g);
      if (pick === null) startProbe();
      else setInfo('webgl', 'per Adresse');
      return;
    } catch (e) {
      // WebGL scheitert schon beim Start (Kontext, Shader): Reste weg, dann Canvas
      drop(game);
      game = null;
      canvasGame(parent, `Start: ${errText(e)}`);
      return;
    }
  }
  canvasGame(parent, 'per Adresse');
}

function canvasGame(parent: HTMLElement, why: string): Phaser.Game {
  const g = newGame(parent, Phaser.CANVAS, false);
  game = g;
  setInfo('canvas', why);
  return g;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 120);

/**
 * Ein Spiel loswerden, auch wenn seine Schleife steht (destroy() greift erst im nächsten Schritt). Erst alle Szenen
 * stoppen: Sie melden sich beim `shutdown` vom Stand-Bus (`store.ts`) ab – `destroy()` allein meldet das nicht, dann
 * würden Szenen des alten Spiels beim nächsten Stand ins Leere greifen.
 */
function drop(g: Phaser.Game | null) {
  if (!g) return;
  for (const sc of g.scene?.getScenes(false) ?? []) {
    try {
      g.scene.stop(sc.sys.settings.key);
    } catch {
      /* Szene schon kaputt */
    }
  }
  try {
    const r = g.renderer;
    if (r instanceof Phaser.Renderer.WebGL.WebGLRenderer) r.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    /* schon kaputt */
  }
  try {
    g.destroy(true);
  } catch {
    /* schon kaputt */
  }
  g.canvas?.remove();
}

/**
 * Fehler aus Phaser selbst, solange der Test läuft: Den WebGL-Teil (Shader, Puffer) baut Phaser erst, wenn seine
 * Grund-Texturen geladen sind – wirft das, steht das Spiel still. Dann gleich Canvas statt `PROBE_MS` zu warten.
 */
function onProbeError(ev: ErrorEvent) {
  const where = `${ev.filename ?? ''} ${ev.error instanceof Error ? (ev.error.stack ?? '') : ''}`;
  if (/phaser/i.test(where)) probeResult(false, `Fehler: ${errText(ev.error ?? ev.message)}`);
}

/** Selbsttest läuft: keine Spiel-Szene starten, bis er durch ist; Uhr zählt nur, solange man das Bild sieht */
function startProbe() {
  probing = true;
  game!.scene.start(PROBE);
  let shown = 0;
  clearInterval(probeTimer);
  probeTimer = setInterval(() => {
    if (sleeping || document.visibilityState !== 'visible') return;
    shown += 250;
    if (shown >= PROBE_MS) probeResult(false, `kein Bild nach ${PROBE_MS / 1000} s`);
  }, 250);
  window.addEventListener('error', onProbeError);
}

function probeResult(ok: boolean, why?: string) {
  if (!probing) return;
  probing = false;
  clearInterval(probeTimer);
  window.removeEventListener('error', onProbeError);
  const g = game!;
  if (ok) {
    g.scene.stop(PROBE);
    setInfo('webgl');
    startWanted();
    return;
  }
  toCanvas(`Selbsttest: ${why}`);
}

/** WebGL taugt hier nicht: mit Canvas neu starten (die laufende Szene startet frisch) */
function toCanvas(why: string) {
  probing = false;
  clearInterval(probeTimer);
  window.removeEventListener('error', onProbeError);
  clearTimeout(lostTimer);
  const old = game;
  game = null;
  drop(old);
  currentKey = '';
  currentInst = -1;
  if (!host) return;
  const g = canvasGame(host, why);
  // Bild gerade nicht gefragt: die neue Schleife gleich nach dem Start schlafen legen
  if (sleeping) g.events.once(Phaser.Core.Events.POST_STEP, () => sleeping && game === g && g.loop.sleep());
  startWanted();
}

/** Kontext weg (Speicher knapp, Grafiktreiber abgestürzt) und nicht zurück → Canvas */
function watchContext(g: Phaser.Game) {
  g.canvas.addEventListener('webglcontextlost', () => {
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => {
      if (game === g) toCanvas('Kontext verloren');
    }, LOST_MS);
  });
  g.canvas.addEventListener('webglcontextrestored', () => clearTimeout(lostTimer));
}

/** Effekt-Töne erst nach einer Berührung (Browser-Regel) – stumm, wenn der Spieler am Handy den Ton aus hat */
export function miniTvSound(on: boolean) {
  if (on) unlockMusic();
  setMuted(!on);
}

/** Die gewünschte Szene starten (nicht während des Selbsttests; bei neuem Spiel bzw. neuer Instanz neu) */
function startWanted() {
  const g = game;
  if (!g || probing || !wantKey) return;
  if (wantKey === currentKey && wantInst === currentInst) return;
  currentKey = wantKey;
  currentInst = wantInst;
  for (const k of SCENE_KEYS) if (k !== wantKey) g.scene.stop(k);
  g.scene.start(wantKey);
}

/**
 * Szene des laufenden Spiels zeigen (startet sie bei neuem Spiel bzw. neuer Instanz neu, sonst nur den Stand);
 * `viewer` = Spieler dieses Handys (Szenen mit einer Ansicht pro Team zeigen nur seine, `viewerId()` in `store.ts`)
 */
export function showMiniTv(parent: HTMLElement, s: GameState, viewer: string | null) {
  if (!s.mini) return;
  if (!game) boot(parent);
  const g = game!;
  if (sleeping) {
    g.loop.wake();
    sleeping = false;
  }
  setViewer(viewer);
  setState(s);
  wantKey = s.mini.kind;
  wantInst = s.miniSeq ?? 0;
  startWanted();
}

/** Spiel vorbei/kein TV-Spiel mehr: Szene anhalten, Phaser schlafen legen (kein Akku-Verbrauch) */
export function hideMiniTv() {
  wantKey = '';
  wantInst = -1;
  if (!game) return;
  if (currentKey) game.scene.stop(currentKey);
  currentKey = '';
  currentInst = -1;
  if (!sleeping) {
    game.loop.sleep();
    sleeping = true;
  }
}

/** Läuft ein Phaser-Spiel (WebGL oder Canvas)? Sonst ist der Start gescheitert */
export const miniTvBooted = () => game !== null;

/** Die Leinwand neu einpassen (Behälter hat seine Größe geändert: Drehen, Tastatur) */
export function refitMiniTv() {
  game?.scale.refresh();
}
