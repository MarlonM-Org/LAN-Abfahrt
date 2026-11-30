import Phaser from 'phaser';
import type { ArenaState, GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { ARENA } from '../../shared/arena';
import { C } from '../art/palette';
import { cardboardBox, comicBomb, fireBlast, fuseSpark, itemIcon, oilBarrel, paintWerk, pressBlock, scorch, steelPillar, warnLamp, woodCrate } from '../art/arena';
import { bus, getState, playerById } from './store';
import { type Figure, ensurePortrait, figure } from './textures';
import { pcol } from './playerColor';
import { addSymbol } from './farbsicht';
import { Countdown, background, ensureTex, ink, panel, prop, tagName, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerpJump } from './interp';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { Replay } from './replay';
import { hintArrow, roundGoal, roundScore } from './hinweis';

const T = ARENA.TILE;
/**
 * Platz fürs Feld unter dem HUD (Mitte + Größe in Bildschirm-Pixeln). Das größte Feld (25 × 13) passt genau hinein;
 * kleinere liegen in der Welt mittig um denselben Punkt und werden per Kamera-Zoom größer gezeigt (HUD-Kamera bleibt fix).
 */
const VIEW = { cx: WORLD.W / 2, cy: 152, w: 468, h: 234 };
const MAX_ZOOM = 1.6;

interface Fig {
  f: Figure;
  ring: Phaser.GameObjects.Ellipse;
  x: number;
  y: number;
  alive: boolean;
}

/**
 * Bomben-Arena: Bomberman im **Bomben-Werk** – alte Fabrikhalle mit Riffelblech, Stahlpfeilern, Kisten, Ölfässern und
 * Kartons. Schwarze Comic-Bomben mit Funken an der Lunte, Feuer-Explosionen mit Rauch und Ruß; wer erwischt wird, kippt
 * rußgeschwärzt um. Endspurt nach 60 s: Pressblöcke krachen von außen nach innen herunter, die Warnleuchten blinken.
 */
export class ArenaScene extends Phaser.Scene {
  private boxes = new Map<number, Phaser.GameObjects.Image>();
  /** Pressblöcke des Endspurts (Zellen '~') */
  private flooded = new Map<number, Phaser.GameObjects.Image>();
  private bombs = new Map<number, Phaser.GameObjects.Image>();
  /** Funke an der Lunte je Bombe */
  private sparks = new Map<number, Phaser.GameObjects.Image>();
  /** Warnleuchten am Hallenrand (blinken im Endspurt) */
  private lamps: Phaser.GameObjects.Image[] = [];
  private pressSeq = 0;
  private flames = new Map<string, Phaser.GameObjects.Image>();
  private items = new Map<string, Phaser.GameObjects.Image>();
  private figs = new Map<string, Fig>();
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private latest: ArenaState | null = null;
  /** Wiedergabe-Uhr (60 ms hinter dem Server), Figuren laufen dazwischen interpoliert */
  private buf = new SnapBuffer<ArenaState>();
  private hudKey = '';
  private phaseKey = '';
  private round = 0;
  private floodShown = false;
  private clock = new Countdown();
  private juice!: Juice;
  private cheerRound = 0;
  /** Feldgröße (kommt mit dem Snapshot, hängt von der Spielerzahl ab) und linke obere Ecke in Welt-Pixeln */
  private cols = 0;
  private rows = 0;
  private ox = 0;
  private oy = 0;
  /** Hintergrund, Säulen, Deko des aktuellen Felds (bei anderer Größe neu bauen) */
  private board: Phaser.GameObjects.GameObject[] = [];
  /** HUD-Kamera ohne Zoom; alles andere sieht nur die Hauptkamera (außer während des HUD-Aufbaus) */
  private hudCam!: Phaser.Cameras.Scene2D.Camera;
  private hudBuilding = false;
  /** Grundeinstellung der Hauptkamera für das aktuelle Feld (nach einer Wiederholung zurück dorthin) */
  private view = { zoom: 1, x: WORLD.W / 2, y: WORLD.H / 2 };
  /** Wiederholung des letzten K.O. der Runde (replay.ts) */
  private replay!: Replay;
  /** Letztes K.O.: Serverzeit des Standes, wer, wer gesprengt hat (dessen `kills` stieg im selben Stand) */
  private lastKo: { ts: number; id: string; by: string | null; press: boolean } | null = null;
  private prevKills = new Map<string, number>();
  /** Stand, den die Wiederholung zuletzt aufgebaut hat */
  private rpShown: ArenaState | null = null;

  constructor() {
    super('arena');
  }

  /** Kachelmitte → Welt-Pixel */
  private px = (x: number) => this.ox + x * T + T / 2;
  private py = (y: number) => this.oy + y * T + T / 2;
  private idx = (x: number, y: number) => y * this.cols + x;

  create() {
    this.boxes.clear();
    this.flooded.clear();
    this.bombs.clear();
    this.sparks.clear();
    this.flames.clear();
    this.items.clear();
    this.figs.clear();
    this.board = [];
    this.lamps = [];
    this.pressSeq = 0;
    this.cols = 0;
    this.rows = 0;
    this.latest = null;
    this.hudKey = '';
    this.phaseKey = '';
    this.round = 0;
    this.floodShown = false;
    this.cheerRound = 0;
    this.hudBuilding = false;
    this.buf = new SnapBuffer();

    // Kameras: Hauptkamera zoomt kleine Felder groß, HUD-Kamera bleibt fix darüber (Muster wie im Igel-Krieg)
    this.cameras.main.setZoom(1).centerOn(WORLD.W / 2, WORLD.H / 2);
    this.hudCam = this.cameras.add(0, 0, WORLD.W, WORLD.H);
    const onAdded = (go: Phaser.GameObjects.GameObject) => {
      if (!this.hudBuilding) this.hudCam.ignore(go);
    };
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, onAdded);
    this.juice = new Juice(this, { depth: 1650, clock: this.buf });

    this.hudBuilding = true;
    this.hud = this.add.container(0, 0).setDepth(2000);
    this.banner = txt(this, WORLD.W / 2, 112, '', { size: 16, color: C.gold }).setDepth(2001);
    this.sub = txt(this, WORLD.W / 2, 136, '', { size: 8 }).setDepth(2001);
    this.hudBuilding = false;
    this.cameras.main.ignore([this.hud, this.banner, this.sub]);
    this.lastKo = null;
    this.prevKills.clear();
    this.rpShown = null;
    this.replay = new Replay(this, {
      kind: 'arena',
      juice: this.juice,
      onStart: () => {
        for (const o of [this.hud, this.banner, this.sub]) o.setVisible(false);
      },
      onEnd: () => {
        for (const o of [this.hud, this.banner, this.sub]) o.setVisible(true);
        this.rpShown = null;
        this.cameras.main.setZoom(this.view.zoom).centerOn(this.view.x, this.view.y);
        if (this.latest) this.syncWorld(this.latest, 'jump');
      },
    });
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off('state', fn);
      this.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, onAdded);
    });
    const s = getState();
    if (s) this.onState(s);
  }

  /** Feld für cols × rows aufbauen: mittig um VIEW, Kamera-Zoom so, dass es den Platz unter dem HUD füllt */
  private buildBoard(cols: number, rows: number) {
    for (const o of this.board) o.destroy();
    this.board = [];
    this.cols = cols;
    this.rows = rows;
    const aw = cols * T;
    const ah = rows * T;
    this.ox = Math.round(VIEW.cx - aw / 2);
    this.oy = Math.round(VIEW.cy - ah / 2);
    const zoom = Phaser.Math.Clamp(Math.min(VIEW.w / aw, VIEW.h / ah), 1, MAX_ZOOM);
    // Welt-Punkt VIEW.cy soll auch auf dem Bildschirm bei VIEW.cy liegen (die Kamera zoomt um die Bildschirmmitte)
    this.view = { zoom, x: VIEW.cx, y: VIEW.cy - (VIEW.cy - WORLD.H / 2) / zoom };
    this.cameras.main.setZoom(zoom).centerOn(this.view.x, this.view.y);
    const { ox, oy } = this;
    const bg = background(this, `werk_${cols}x${rows}`, WORLD.W, WORLD.H, (p) => paintWerk(p, ox, oy, cols, rows, T));
    this.board.push(bg);
    // Feste Säulen: genietete Stahlpfeiler in drei Bauarten
    for (let y = 2; y < rows - 1; y += 2) {
      for (let x = 2; x < cols - 1; x += 2) {
        const kind = (x * 3 + y * 5) % 7 === 0 ? 2 : (x + y) % 4 === 0 ? 1 : 0;
        const img = prop(this, `apillar${kind}`, () => steelPillar(kind), this.px(x), this.py(y) + 10);
        img.setDepth(this.py(y) + 9);
        this.board.push(img);
      }
    }
    // Warnleuchten links und rechts neben dem Feld (aus, im Endspurt blinkend)
    this.lamps = [];
    const lampY = [oy + Math.round(ah * 0.3), oy + Math.round(ah * 0.75)];
    for (const lx of [ox - 9, ox + aw + 9]) {
      for (const ly of lampY) {
        const l = this.add.image(lx, ly, ensureTex(this, 'awlamp0', () => warnLamp(false))).setDepth(1);
        this.lamps.push(l);
        this.board.push(l);
      }
    }
  }

  update() {
    const st = this.latest;
    const s = this.buf.sample();
    if (!st || !s) return;
    const now = this.time.now;
    // Wiederholung: Kisten, Bomben, Flammen und Figuren so, wie sie damals waren (Effekte inklusive)
    if (this.replay.active && s.b !== this.rpShown) {
      this.syncWorld(s.b, this.rpShown ? 'replay' : 'jump');
      this.rpShown = s.b;
    }
    for (const [id, p] of Object.entries(s.b.players)) {
      const a = this.figs.get(id);
      if (!a || !a.alive) continue;
      const pa = s.a.players[id] ?? p;
      a.x = lerpJump(pa.x, p.x, s.f, 3);
      a.y = lerpJump(pa.y, p.y, s.f, 3);
      const img = a.f.getData('img') as Phaser.GameObjects.Image;
      if (p.dir === 'l' || p.dir === 'r') img.setFlipX(p.dir === 'l');
      a.f.play(p.moving ? 'walk' : 'idle');
      a.f.setPosition(this.px(a.x), this.py(a.y) + 7).setDepth(this.py(a.y) + 7).setAlpha(p.away ? 0.4 : 1); // away = Verbindung weg (eingefroren)
      a.ring.setPosition(this.px(a.x), this.py(a.y) + 6);
    }
    for (const b of (this.replay.active ? s.b : st).bombs) {
      const img = this.bombs.get(b.id);
      if (!img) continue;
      const fast = (img.getData('born') as number) + b.fuse - now < 800;
      const k = 1 + Math.sin(now / (fast ? 45 : 130)) * 0.1;
      img.setScale(k);
      if (fast) img.setTint(Math.sin(now / 45) > 0 ? 0xff8a6a : 0xffffff);
      // Funke flackert an der Lunten-Spitze (wandert mit dem Pulsieren mit)
      const sp = this.sparks.get(b.id);
      if (sp) {
        const f = Math.floor(now / 70) % 2;
        sp.setTexture(ensureTex(this, `afspark${f}`, () => fuseSpark(f as 0 | 1)));
        sp.setPosition(img.x + 4 * k, img.y - 7.5 * k).setScale(0.8 + Math.random() * 0.5);
      }
    }
    // Endspurt: Warnleuchten blinken
    if (st.floodActive && this.lamps.length) {
      const on = Math.floor(now / 260) % 2 === 0;
      const key = ensureTex(this, `awlamp${on ? 1 : 0}`, () => warnLamp(on));
      for (const l of this.lamps) l.setTexture(key);
    }
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.clock.seconds)));
  }

  private resetRound(st: ArenaState) {
    for (const m of [this.boxes, this.flooded, this.bombs, this.sparks]) {
      for (const img of m.values()) img.destroy();
      m.clear();
    }
    const off = ensureTex(this, 'awlamp0', () => warnLamp(false));
    for (const l of this.lamps) l.setTexture(off);
    for (const m of [this.flames, this.items]) {
      for (const img of m.values()) img.destroy();
      m.clear();
    }
    this.floodShown = false;
    for (const [id, p] of Object.entries(st.players)) {
      let a = this.figs.get(id);
      if (!a) {
        const pl = playerById(id);
        if (!pl) continue;
        const color = pcol(id).num;
        const ring = this.add.ellipse(this.px(p.x), this.py(p.y) + 6, 14, 6).setStrokeStyle(1, color).setDepth(2);
        const f = figure(this, pl.look, this.px(p.x), this.py(p.y) + 7);
        addSymbol(f, this, id, 0, -31);
        a = { f, ring, x: p.x, y: p.y, alive: true };
        this.figs.set(id, a);
      }
      a.x = p.x;
      a.y = p.y;
      a.alive = p.alive;
      this.tweens.killTweensOf(a.f);
      (a.f.getData('img') as Phaser.GameObjects.Image).clearTint();
      a.f.setVisible(p.alive).setAlpha(1).setAngle(0).setPosition(this.px(p.x), this.py(p.y) + 7);
      a.ring.setVisible(p.alive).setPosition(this.px(p.x), this.py(p.y) + 6);
    }
  }

  private onState(s: GameState) {
    if (s.mini?.kind !== 'arena') return;
    const st = s.mini.state;
    this.latest = st;
    this.buf.push(st.t, st);
    if (st.cols !== this.cols || st.rows !== this.rows) {
      this.buildBoard(st.cols, st.rows);
      this.round = 0;
    }
    if (st.round !== this.round) {
      this.round = st.round;
      this.resetRound(st);
    }
    const key = `${st.sub}-${st.round}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.clock.set(st.endsIn);
      this.onPhase(st);
    }

    // K.O. merken (für die Wiederholung): wer gesprengt hat, dessen Zähler steigt im selben Stand
    for (const [id, p] of Object.entries(st.players)) {
      const f = this.figs.get(id);
      if (this.replay.active || !f?.alive || p.alive) continue;
      const by = Object.keys(st.players).find((o) => o !== id && st.players[o].kills > (this.prevKills.get(o) ?? 0)) ?? null;
      const cell = st.grid[this.idx(Math.round(p.x), Math.round(p.y))];
      this.lastKo = { ts: st.t, id, by, press: !by && cell === '~' };
    }
    for (const [id, p] of Object.entries(st.players)) this.prevKills.set(id, p.kills);
    // Während einer Wiederholung baut update() die Welt aus dem gezeigten Stand
    if (!this.replay.active) this.syncWorld(st, 'live');

    if (st.floodActive && !this.floodShown) {
      this.floodShown = true;
      // Text-Diät: Pfeile von den Wänden zur Mitte zeigen, wohin – der Sprecher sagt den Rest
      this.flash('ALARM!', '🧱 → Mitte!');
      this.centerArrows();
      sfx('whistle', { vol: 0.8, pitch: 0.7 });
      sfx('boom', { vol: 0.9, pitch: 0.5, delay: 0.25 });
      say('Alarm! Die Wände rücken zu! Ab in die Mitte!');
      this.juice.shake(2);
    }
    this.drawHud(st);
  }

  /**
   * Kisten, Pressblöcke, Bomben, Flammen, Power-ups und Figuren an einen Stand angleichen. `live` = neuester Stand
   * mit allen Effekten · `replay` = Wiederholung (Effekte ja, Ansagen nein) · `jump` = hart umschalten, ganz ohne Effekte
   */
  private syncWorld(st: ArenaState, mode: 'live' | 'replay' | 'jump') {
    // Kisten/Fässer/Kartons & Pressblöcke (Endspurt)
    for (let i = 0; i < st.grid.length; i++) {
      const c = st.grid[i];
      const x = i % this.cols;
      const y = Math.floor(i / this.cols);
      const box = this.boxes.get(i);
      const v = (x * 7 + y * 13) % 5;
      if (c === 'b' && !box) {
        const img =
          v < 2
            ? prop(this, 'acrate', woodCrate, this.px(x), this.py(y) + 9)
            : v < 4
              ? prop(this, 'acard', cardboardBox, this.px(x), this.py(y) + 9)
              : prop(this, 'abarrel', oilBarrel, this.px(x), this.py(y) + 9);
        this.boxes.set(i, img);
      } else if (c !== 'b' && box) {
        this.boxes.delete(i);
        if (mode === 'jump') {
          box.destroy();
          continue;
        }
        this.tweens.add({ targets: box, scaleX: 1.35, scaleY: 0.25, alpha: 0, duration: 240, onComplete: () => box.destroy() });
        const bx = this.px(x);
        const by = this.py(y);
        if (v < 2) this.juice.burst(bx, by, 'wood', 9);
        else if (v < 4) this.juice.burst(bx, by, 'sand', 8);
        else {
          // Ölfass: brennt kurz auf
          this.juice.burst(bx, by, 'fire', 10);
          this.juice.burst(bx, by, 'spark', 6);
        }
        this.juice.burst(bx, by - 4, 'smoke', 3);
      }
      if (c === '~' && !this.flooded.has(i)) {
        const img = this.add.image(this.px(x), this.py(y), ensureTex(this, `apress${(x + y) % 3}`, () => pressBlock((x + y) % 3))).setDepth(this.py(y) + 10);
        this.flooded.set(i, img);
        if (st.floodActive && mode !== 'jump') {
          // Pressblock kracht von oben herunter
          img.setY(this.py(y) - 34).setAlpha(0.5);
          this.tweens.add({
            targets: img,
            y: this.py(y),
            alpha: 1,
            duration: 170,
            ease: 'Quad.In',
            onComplete: () => {
              this.juice.burst(this.px(x), this.py(y) + 7, 'smoke', 2);
              // gedrosselt: jeder dritte Block macht hörbar „Klonk“
              if (++this.pressSeq % 3 === 0) sfx('bonk', { x: this.px(x), vol: 0.35, pitch: 0.55 });
            },
          });
        }
      }
    }

    // Bomben
    const bombIds = new Set(st.bombs.map((b) => b.id));
    for (const [id, img] of this.bombs) {
      if (!bombIds.has(id)) {
        img.destroy();
        this.bombs.delete(id);
        this.sparks.get(id)?.destroy();
        this.sparks.delete(id);
      }
    }
    for (const b of st.bombs) {
      if (this.bombs.has(b.id)) continue;
      // Schwarze Comic-Bombe, der Ring am Hals in der Farbe des Legers
      const band = pcol(b.owner).hex;
      const img = this.add.image(this.px(b.x), this.py(b.y) + 1, ensureTex(this, `abomb_${band}`, () => comicBomb(band))).setDepth(this.py(b.y) + 1);
      img.setData('born', this.time.now - (ARENA.FUSE_MS - b.fuse));
      this.bombs.set(b.id, img);
      const spark = this.add.image(img.x + 4, img.y - 7, ensureTex(this, 'afspark0', () => fuseSpark(0))).setDepth(this.py(b.y) + 1.5).setBlendMode(Phaser.BlendModes.ADD);
      this.sparks.set(b.id, spark);
      // Bombe legen: kurzes „Plopp“ (nur frisch gelegte, nicht beim Aufbau)
      if (b.fuse > ARENA.FUSE_MS - 400 && mode !== 'jump') {
        sfx('pop', { x: this.px(b.x), pitch: 0.6 });
        img.setScale(0.4);
        this.tweens.add({ targets: img, scale: 1, duration: 160, ease: 'Back.Out' });
      }
    }

    // Explosionen
    const fl = new Set(st.flames.map((f) => `${this.idx(f.x, f.y)}-${f.k}`));
    for (const [k, img] of this.flames) {
      if (!fl.has(k)) {
        if (mode === 'jump') img.destroy();
        else this.tweens.add({ targets: img, alpha: 0, duration: 120, onComplete: () => img.destroy() });
        this.flames.delete(k);
      }
    }
    let boom = false;
    let boomX = 0;
    for (const f of st.flames) {
      const k = `${this.idx(f.x, f.y)}-${f.k}`;
      if (this.flames.has(k)) continue;
      boom = mode !== 'jump';
      if (f.k === 'c' && mode !== 'jump') {
        boomX = this.px(f.x);
        this.juice.burst(this.px(f.x), this.py(f.y), 'fire', 14);
        this.juice.burst(this.px(f.x), this.py(f.y) - 4, 'smoke', 4);
        sfx('boom', { x: boomX, vol: 0.8 });
        sfx('crack', { x: boomX, vol: 0.4, delay: 0.03 });
        // Ruß bleibt kurz auf dem Boden
        const sc = this.add.image(this.px(f.x), this.py(f.y), ensureTex(this, `ascorch${(f.x + f.y) % 3}`, () => scorch((f.x + f.y) % 3))).setDepth(this.py(f.y) - 9.5);
        this.tweens.add({ targets: sc, alpha: 0, delay: 1200, duration: 1400, onComplete: () => sc.destroy() });
      } else if ((f.x + f.y) % 2 === 0 && mode !== 'jump') this.juice.burst(this.px(f.x), this.py(f.y), 'fire', 3);
      const img = this.add.image(this.px(f.x), this.py(f.y), ensureTex(this, `afire_${f.k}`, () => fireBlast(f.k))).setDepth(1500).setAlpha(0.95);
      img.setScale(0.6);
      this.tweens.add({ targets: img, scale: 1, duration: 90 });
      this.flames.set(k, img);
    }
    if (boom) this.juice.shake(1);

    // Power-ups
    const its = new Set(st.items.map((it) => `${this.idx(it.x, it.y)}-${it.t}`));
    for (const [k, img] of this.items) {
      if (!its.has(k)) {
        // Eingesammelt (ein Spieler steht drauf) oder von der Explosion verbrannt?
        const [ci] = k.split('-');
        const cx = Number(ci) % this.cols;
        const cy = Math.floor(Number(ci) / this.cols);
        const taker = Object.values(st.players).find((p) => p.alive && Math.round(p.x) === cx && Math.round(p.y) === cy);
        if (taker && mode === 'live') {
          sfx('powerup', { x: this.px(cx) });
          this.juice.burst(this.px(cx), this.py(cy), 'spark', 8);
          const label = k.endsWith('bomb') ? '+1 BOMBE' : k.endsWith('range') ? '+1 FEUER' : 'TURBO!';
          this.juice.float(this.px(cx), this.py(cy) - 24, label, 'gold');
        }
        this.tweens.killTweensOf(img);
        this.tweens.add({ targets: img, scale: 0, duration: 150, onComplete: () => img.destroy() });
        this.items.delete(k);
      }
    }
    for (const it of st.items) {
      const k = `${this.idx(it.x, it.y)}-${it.t}`;
      if (this.items.has(k)) continue;
      const img = this.add.image(this.px(it.x), this.py(it.y), ensureTex(this, `aitem_${it.t}`, () => itemIcon(it.t))).setDepth(this.py(it.y) - 2);
      this.tweens.add({ targets: img, y: this.py(it.y) - 2, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.items.set(k, img);
    }

    // Spieler: erwischt (Ruß im Gesicht) – bzw. in der Aufwärmrunde wieder da (Respawn mitten in der Runde)
    for (const [id, p] of Object.entries(st.players)) {
      const a = this.figs.get(id);
      if (!a) continue;
      if (a.alive && !p.alive) {
        a.alive = false;
        if (mode !== 'jump') this.knockOut(a, id);
        else {
          this.tweens.killTweensOf(a.f);
          a.f.setVisible(false);
          a.ring.setVisible(false);
        }
      } else if (!a.alive && p.alive && (st.sub === 'play' || mode !== 'live')) {
        a.alive = true;
        a.x = p.x;
        a.y = p.y;
        this.tweens.killTweensOf(a.f);
        (a.f.getData('img') as Phaser.GameObjects.Image).clearTint();
        a.f.setVisible(true).setAlpha(1).setAngle(0).setPosition(this.px(p.x), this.py(p.y) + 7);
        a.f.play('idle');
        a.ring.setVisible(true).setPosition(this.px(p.x), this.py(p.y) + 6);
        if (mode === 'live') {
          this.juice.burst(this.px(p.x), this.py(p.y), 'spark', 10);
          sfx('pop', { x: this.px(p.x), pitch: 1.3 });
        }
      }
    }
  }

  // ---------------------------------------------------------------- Wiederholung

  /** Rundenende: das letzte K.O. in Zeitlupe, Kamera auf die Figur */
  private playLastKo(st: ArenaState) {
    const ko = this.lastKo;
    if (!ko || st.t - ko.ts > 6000) return;
    const victim = tagName(playerById(ko.id)?.name ?? '?');
    const by = ko.by ? tagName(playerById(ko.by)?.name ?? '?') : null;
    const winner = st.roundWinner ? tagName(playerById(st.roundWinner)?.name ?? '?') : null;
    const last = st.sub === 'over' || Object.values(st.players).some((p) => p.wins >= st.winRounds);
    const fig = this.figs.get(ko.id);
    this.replay.play(this.buf, {
      at: ko.ts,
      before: 1900,
      after: 700,
      budget: last ? 3400 : 2700,
      zoom: this.view.zoom * 1.8,
      focus: () => (fig ? { x: this.px(fig.x), y: this.py(fig.y) - 4 } : null),
      title: by ? 'WEGGESPRENGT!' : ko.press ? 'ZERQUETSCHT!' : 'EIGENE BOMBE!',
      color: '#ff9a4a',
      sub: (by ? `💣 ${by} → ${victim}` : ko.press ? `🧱 → ${victim}` : `💣 ${victim} → ${victim}`) + (winner ? ` · 🏆 ${winner}` : ''),
      say: by ? `Der letzte Knall: ${spokenName(by)} sprengt ${spokenName(victim)} weg!` : ko.press ? `Die Presse erwischt ${spokenName(victim)}!` : `Autsch! ${spokenName(victim)} sprengt sich selbst weg!`,
      score: (last ? 58 : 46) + (by ? 0 : 6),
    });
  }

  private onPhase(st: ArenaState) {
    // Neue Runde: eine noch laufende Wiederholung sofort beenden; Rundenende: kurz das Banner, dann das letzte K.O.
    if (st.sub === 'countdown') this.replay.stop();
    if (st.sub === 'roundOver') this.time.delayedCall(600, () => this.latest?.sub === 'roundOver' && this.playLastKo(this.latest));
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1);
    this.sub.setAlpha(1);
    if (st.sub === 'countdown') {
      this.banner.setText('3');
      this.sub.setText(`Runde ${st.round} · ${roundGoal(st.winRounds)} gewinnt`);
    } else if (st.sub === 'play') {
      this.flash('LOS!', '');
    } else if (st.sub === 'roundOver' || st.sub === 'over') {
      const w = st.roundWinner ? playerById(st.roundWinner)?.name ?? '?' : null;
      this.banner.setText(w ? `${w} gewinnt!` : 'Alle erwischt!');
      if (this.cheerRound !== st.round) {
        this.cheerRound = st.round;
        sfx(w ? 'win' : 'lose');
        if (st.sub === 'roundOver') say(w ? `${spokenName(w)} gewinnt die Runde!` : 'Alle erwischt – unentschieden!');
        const wf = st.roundWinner ? this.figs.get(st.roundWinner) : undefined;
        if (wf) this.juice.burst(this.px(wf.x), this.py(wf.y) - 10, 'confetti', 30);
      }
      this.sub.setText(st.sub === 'over' ? 'Arena vorbei!' : roundScore(st.roundWinner ? st.players[st.roundWinner]?.wins : null, st.winRounds));
    }
  }

  /** Wände rücken zu: wippende Pfeile an allen vier Seiten zeigen zur Mitte (ca. 3 s) */
  private centerArrows() {
    const aw = this.cols * T;
    const ah = this.rows * T;
    const cx = this.ox + aw / 2;
    const cy = this.oy + ah / 2;
    const red = '#ff6b5a';
    const arrows = [
      hintArrow(this, this.ox + T * 2.2, cy, 'right', red, 1.5),
      hintArrow(this, this.ox + aw - T * 2.2, cy, 'left', red, 1.5),
      hintArrow(this, cx, this.oy + T * 2.2, 'down', red, 1.5),
      hintArrow(this, cx, this.oy + ah - T * 2.2, 'up', red, 1.5),
    ];
    for (const a of arrows) a.setDepth(1900);
    this.tweens.add({ targets: arrows, alpha: 0, delay: 2600, duration: 400, onComplete: () => arrows.forEach((a) => a.destroy()) });
  }

  private flash(text: string, sub: string) {
    this.banner.setText(text).setAlpha(1);
    this.sub.setText(sub).setAlpha(1);
    this.tweens.add({
      targets: [this.banner, this.sub],
      alpha: 0,
      delay: 900,
      duration: 400,
      onComplete: () => {
        this.banner.setText('').setAlpha(1);
        this.sub.setText('').setAlpha(1);
      },
    });
  }

  /** Erwischt: Funken + Rauch, Ruß im Gesicht (Figur dunkel getönt), kurzer Hüpfer, dann kippt sie um */
  private knockOut(a: Fig, id: string) {
    const x = this.px(a.x);
    const y = this.py(a.y);
    a.ring.setVisible(false);
    this.juice.burst(x, y - 6, 'smoke', 6);
    this.juice.burst(x, y - 8, 'spark', 8);
    sfx('ko', { x, vol: 0.8 });
    this.juice.shake(1);
    (a.f.getData('img') as Phaser.GameObjects.Image).setTint(0x4a4440);
    a.f.play('hit');
    this.tweens.add({
      targets: a.f,
      y: a.f.y - 6,
      duration: 140,
      yoyo: true,
      ease: 'Quad.Out',
      onComplete: () => this.tweens.add({ targets: a.f, angle: 90, alpha: 0, y: a.f.y + 3, delay: 150, duration: 520, onComplete: () => a.f.setVisible(false) }),
    });
    const name = playerById(id)?.name ?? '';
    const t = txt(this, x, y - 30, 'K.O.!', { color: '#ff9a4a' }).setDepth(1700);
    const n = txt(this, x, y - 20, name.slice(0, 8)).setDepth(1700);
    this.tweens.add({ targets: [t, n], y: '-=14', alpha: 0, delay: 500, duration: 900, onComplete: () => (t.destroy(), n.destroy()) });
  }

  private drawHud(st: ArenaState) {
    const ids = Object.keys(st.players);
    const secs = st.sub === 'play' && !st.floodActive ? Math.ceil(st.endsIn / 1000) : -1;
    const key = JSON.stringify([secs, st.sub, st.round, st.floodActive, ids.map((id) => [st.players[id].alive, st.players[id].wins])]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    // Nur die HUD-Kamera (ohne Zoom) zeigt das HUD
    this.hudBuilding = true;
    try {
      this.fillHud(st, ids, secs);
    } finally {
      this.hudBuilding = false;
    }
  }

  private fillHud(st: ArenaState, ids: string[], secs: number) {
    this.hud.removeAll(true);
    this.hud.add(panel(this, 2, 1, 476, 32));
    const clock = st.floodActive ? 'ALARM!' : secs >= 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '--';
    this.hud.add(ink(this, 10, 6, `Runde ${st.round}`, { origin: [0, 0] }));
    this.hud.add(ink(this, 10, 19, clock, { origin: [0, 0], color: st.floodActive ? '#c8301f' : undefined }));
    // Spielerliste: Porträt + Siege
    const n = ids.length;
    const slot = Math.min(36, Math.floor(390 / Math.max(1, n)));
    const x0 = 84 + (390 - slot * n) / 2;
    ids.forEach((id, i) => {
      const pl = playerById(id);
      const p = st.players[id];
      if (!pl) return;
      const cx = x0 + i * slot + slot / 2;
      this.hud.add(this.add.rectangle(cx, 4, 18, 17, pcol(id).num).setOrigin(0.5, 0).setAlpha(p.alive ? 1 : 0.35));
      const img = this.add.image(cx, 5, ensurePortrait(this, pl.look)).setOrigin(0.5, 0).setAlpha(p.alive ? 1 : 0.35);
      this.hud.add(img);
      addSymbol(this.hud, this, id, cx + 8, 18);
      if (!p.alive && st.sub !== 'countdown') this.hud.add(ink(this, cx, 8, 'x', { color: '#c8301f' }));
      for (let w = 0; w < st.winRounds; w++) {
        const dot = this.add.rectangle(cx - (st.winRounds - 1) * 3 + w * 6, 25, 4, 4, w < p.wins ? 0xffd25e : 0x000000, w < p.wins ? 1 : 0.2);
        this.hud.add(dot);
      }
    });
  }
}
