import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD, TEAM_INFO } from '../../shared/flunky';
import { SUP, TIDY, tidyItemType } from '../../shared/games';
import { C } from '../art/palette';
import * as O from '../art/objects';
import { paintTiles, paintWoodFloor } from '../art/ground';
import { basket, clutter, supBoard } from '../art/props2';
import {
  PFAHL_ORIGIN, type RiverGeo, blatt, boardShadow, bootshaus, bottomProps, fahne, flussFels, forelle, gischt, laterne, libelle, markierPfahl, paddel,
  paintBergfluss, ring, schilf, shoreTop, tanne, topFirs, treibholz, uferHolz, uferStein,
} from '../art/bergfluss';
import { bus, getState, playerById } from './store';
import { type Figure, figure } from './textures';
import { BLUE_INK, Countdown, NameTags, RED_INK, background, ensureTex, ink, panel, prop, tagName, txt } from './ui';
import { Pix } from '../art/pix';
import { SnapBuffer, lerpAngle, lerpJump } from './interp';
import { Juice } from './juice';
import { sfx } from './sfx';
import { crowd, daylight, sway } from './ambient';
import { pcol } from './playerColor';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

// ================================================================== SUP-Rennen

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Ufer/Stege des Bergflusses – Wasser zwischen den Kieskanten, Boards fahren in SUP.TOP…SUP.BOTTOM */
const SUP_GEO: RiverGeo = { w: SUP.LENGTH + 140, h: WORLD.H, waterTop: SUP.TOP - 10, waterBottom: SUP.BOTTOM + 10, startDock: 24, finish: SUP.LENGTH, finishDock: SUP.LENGTH + 30 };

/**
 * SUP-Rennen auf einem Wildwasser-Bergfluss im Tannenwald: Start am Holzsteg, Ziel am Bootshaus.
 * Hindernisse (interne Typen bleiben): `rock` = Flussfels mit Gischt, `jelly` = Treibholz, `buoy` = Markierungspfahl.
 */
export class SupScene extends Phaser.Scene {
  private boards = new Map<number, { root: Phaser.GameObjects.Container; board: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image; figs: Phaser.GameObjects.Container[]; x: number; y: number; strokes: number; wakeAt: number }>();
  /** Hindernis-Bilder (Index wie im State) – gerammtes Treibholz/Pfähle verschwinden */
  private obstacleImgs: (Phaser.GameObjects.Image | null)[] = [];
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private latest: GameState | null = null;
  private hudKey = '';
  private built = false;
  private juice!: Juice;
  private supFx = new Map<number, { fallen: boolean; finished: boolean }>();
  private finishers = 0;
  private fans: { cheer(): void } | null = null;

  constructor() {
    super('sup');
  }

  create() {
    this.boards.clear();
    this.obstacleImgs = [];
    this.built = false;
    this.hudKey = '';
    this.supFx.clear();
    this.finishers = 0;
    this.juice = new Juice(this, { depth: 900 });
    const g = SUP_GEO;
    const W = g.w;
    background(this, 'bergfluss', W, WORLD.H, (p) => paintBergfluss(p, g)).setScrollFactor(1);
    // Tannenwald am oberen Ufer (ragt hinter das HUD), ein paar auch hinter den Stegen
    for (const f of topFirs(g)) prop(this, `bf_tanne_${f.seed}_${f.h}`, () => tanne(f.seed, f.h), f.x, shoreTop(g, f.x) - 2);
    for (const x of [6, 20, g.finishDock + 8, g.finishDock + 30, g.finishDock + 62, g.finishDock + 90, g.finishDock + 104]) {
      prop(this, `bf_tanne_d${x % 3}`, () => tanne(4 + (x % 3), 46, true), x, 16).setDepth(14);
    }
    // Vordergrund am unteren Ufer: Schilf (wiegt sich), Felsbrocken, angeschwemmte Stämme
    const reeds: Phaser.GameObjects.Image[] = [];
    for (const b of bottomProps(g)) {
      if (b.kind === 'schilf') reeds.push(prop(this, `bf_schilf${b.seed}`, () => schilf(b.seed), b.x, WORLD.H + 3));
      else if (b.kind === 'stein') prop(this, `bf_stein${b.seed}`, () => uferStein(b.seed), b.x, WORLD.H + 1);
      else prop(this, `bf_holz${b.seed}`, () => uferHolz(b.seed), b.x, WORLD.H);
    }
    sway(this, reeds, { angle: 3, ms: 1500 });
    // Start: Fahne am Steg · Ziel: Zielflagge, Bootshaus mit Steg, Laterne, Paddel, Zuschauer
    prop(this, 'bf_fahne_start', () => fahne('#46b04a'), 12, WORLD.H - 1);
    prop(this, 'bf_fahne_ziel', () => fahne('#ffffff', true), g.finish + 10, WORLD.H + 1);
    prop(this, 'bf_bootshaus', bootshaus, g.finishDock + 56, 150);
    prop(this, 'bf_laterne', laterne, g.finishDock + 12, 252);
    prop(this, 'bf_paddel_r', () => paddel(C.red), g.finishDock + 96, 248).setAngle(8);
    prop(this, 'bf_paddel_g', () => paddel('#2fb5a5'), g.finishDock + 104, 250).setAngle(12);
    this.fans = crowd(this, [[g.finishDock + 26, 196], [g.finishDock + 46, 214], [g.finishDock + 80, 200]]);
    daylight(this, { depth: -950, w: W });
    // Leben auf dem Fluss: Strömung, treibende Blätter, Libellen, springende Forellen
    this.flow();
    this.leaves(12);
    this.dragonflies(2);
    this.time.addEvent({ delay: 2400, loop: true, callback: () => Math.random() < 0.75 && this.fishJump() });
    this.cameras.main.setBounds(0, 0, W, WORLD.H);
    this.hud = this.add.container(0, 0).setScrollFactor(0).setDepth(1000);
    this.banner = txt(this, WORLD.W / 2, 110, '', { size: 24, color: C.gold }).setScrollFactor(0).setDepth(1001);
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  private build(s: GameState) {
    if (s.mini?.kind !== 'sup' || this.built) return;
    this.built = true;
    s.mini.state.obstacles.forEach((o, i) => {
      let img: Phaser.GameObjects.Image;
      if (o.type === 'rock') {
        img = this.add.image(o.x, o.y, ensureTex(this, `bf_fels${i % 3}`, () => flussFels(1 + (i % 3))));
        this.spray(o.x, o.y);
      } else if (o.type === 'jelly') {
        img = this.add.image(o.x, o.y, ensureTex(this, `bf_treibholz${i % 2}`, () => treibholz(1 + (i % 2)))).setFlipX(i % 4 >= 2);
        this.tweens.add({ targets: img, y: o.y - 1, angle: { from: -4, to: 4 }, duration: 900 + Math.random() * 500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      } else {
        img = this.add.image(o.x, o.y, ensureTex(this, 'bf_pfahl', markierPfahl)).setOrigin(...PFAHL_ORIGIN);
        this.tweens.add({ targets: img, angle: { from: -3, to: 3 }, duration: 800 + Math.random() * 400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      }
      img.setDepth(o.y + 10).setVisible(!o.gone);
      this.obstacleImgs.push(o.gone ? null : img);
    });
    for (const b of s.mini.state.boards) {
      const key = ensureTex(this, `sup_${b.color}`, () => supBoard(hex(b.color)));
      // Schatten unter dem Board hebt es vom Wasser ab
      const shadow = this.add.image(1, 3, ensureTex(this, 'bf_boardschatten', boardShadow)).setAlpha(0.35);
      const board = this.add.image(0, 0, key);
      const root = this.add.container(b.x, b.y, [shadow, board]);
      const figs: Phaser.GameObjects.Container[] = [];
      const members = b.left === b.right ? [b.left] : [b.left, b.right];
      members.forEach((id, i) => {
        const p = playerById(id);
        if (!p) return;
        const f = figure(this, p.look, members.length === 2 ? (i === 0 ? -7 : 7) : 0, 2);
        root.add(f);
        figs.push(f);
      });
      this.boards.set(b.id, { root, board, shadow, figs, x: b.x, y: b.y, strokes: 0, wakeAt: 0 });
    }
  }

  update() {
    const s = this.latest;
    if (s?.mini?.kind !== 'sup') return;
    let lead = 0;
    const now = this.time.now;
    for (const b of s.mini.state.boards) {
      const a = this.boards.get(b.id);
      if (!a) continue;
      const px = a.x;
      const py = a.y;
      a.x += (b.x - a.x) * 0.3;
      a.y += (b.y - a.y) * 0.3;
      a.root.setPosition(a.x, a.y).setDepth(a.y + 10);
      a.board.setRotation(b.heading);
      a.shadow.setRotation(b.heading);
      const wobble = Math.sin(this.time.now / 90) * b.balance * 6;
      for (const f of a.figs) f.setAngle(b.fallen ? 80 : wobble).setAlpha(b.fallen ? 0.5 : 1);
      lead = Math.max(lead, a.x);
      // Kielwasser hinter fahrenden Boards
      if (!b.fallen && Math.hypot(a.x - px, a.y - py) > 0.45 && now - a.wakeAt > 130) {
        a.wakeAt = now;
        this.wake(a.x, a.y, b.heading);
      }
    }
    const cam = this.cameras.main;
    cam.scrollX += (Math.max(0, lead - 260) - cam.scrollX) * 0.08;
  }

  // ---------------------------------------------------------------- Fluss-Ambient (nur Tweens, ohne Server)

  /** Zwei helle Kielwasser-Striche am Heck, die schräg auseinanderlaufen */
  private wake(x: number, y: number, h: number) {
    const cx = Math.cos(h);
    const sy = Math.sin(h);
    for (const side of [-1, 1]) {
      const sx = x - cx * 15 - sy * side * 3;
      const yy = y - sy * 15 + cx * side * 3 + 1;
      const r = this.add.rectangle(sx, yy, 4, 1, 0xd8f6ec, 0.8).setRotation(h + side * 0.5).setDepth(y + 8);
      this.tweens.add({ targets: r, x: sx - cx * 7 - sy * side * 5, y: yy - sy * 7 + cx * side * 5, alpha: 0, scaleX: 1.8, duration: 650, onComplete: () => r.destroy() });
    }
  }

  /** Strömungslinien, die im Bild flussabwärts (nach rechts) ziehen */
  private flow() {
    const cam = this.cameras.main;
    for (let i = 0; i < 30; i++) {
      const line = this.add.rectangle(0, 0, 8, 1, 0xcff3e6, 1).setDepth(-900).setAlpha(0);
      const go = () => {
        const x = cam.scrollX + rnd(-30, 470);
        const mid = (SUP.TOP + SUP.BOTTOM) / 2;
        const y = Math.round(mid + (Math.random() - 0.5) * (SUP.BOTTOM - SUP.TOP + 14) * (Math.random() < 0.6 ? 0.7 : 1));
        const d = rnd(1500, 2400);
        line.setPosition(x, y).setScale(rnd(0.6, 1.8), 1).setAlpha(0);
        this.tweens.add({ targets: line, x: x + rnd(18, 32), duration: d, ease: 'Sine.inOut', onComplete: go });
        this.tweens.add({ targets: line, alpha: 0.75, duration: d / 2, yoyo: true });
      };
      this.time.delayedCall(rnd(0, 2200), go);
    }
  }

  /** Gischt an einem Felsen: Tupfer an der Bugwelle (stromauf) und Striche, die hinten wegziehen */
  private spray(x: number, y: number) {
    const key = ensureTex(this, 'bf_gischt', gischt);
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * (0.72 + i * 0.28);
      const gx = x + Math.cos(a) * 13;
      const gy = y + 1 + Math.sin(a) * 8;
      const dot = this.add.image(gx, gy, key).setDepth(y + 11).setAlpha(0);
      this.tweens.add({ targets: dot, alpha: 0.95, x: gx - 2, y: gy - 1, duration: rnd(380, 620), yoyo: true, repeat: -1, delay: rnd(0, 900), repeatDelay: rnd(100, 700) });
    }
    for (const side of [-1, 1]) {
      const w = this.add.rectangle(0, 0, 6, 1, 0xe4f8f0, 1).setDepth(-899).setRotation(side * 0.35);
      const go = () => {
        w.setPosition(x + 11, y + side * 6).setAlpha(0.85).setScale(1, 1);
        this.tweens.add({ targets: w, x: x + 32, y: y + side * 13, alpha: 0, scaleX: 0.4, duration: rnd(700, 1100), delay: rnd(0, 500), onComplete: go });
      };
      go();
    }
  }

  /** Blätter und Nadelzweige treiben langsam flussabwärts */
  private leaves(n: number) {
    const cam = this.cameras.main;
    for (let i = 0; i < n; i++) {
      const kind = i % 4;
      const img = this.add.image(0, 0, ensureTex(this, `bf_blatt${kind}`, () => blatt(kind))).setDepth(-890).setAlpha(0);
      const go = () => {
        const x = cam.scrollX + rnd(-40, 450);
        const y = rnd(SUP.TOP - 4, SUP.BOTTOM + 6);
        const d = rnd(9000, 15000);
        img.setPosition(x, y).setAngle(rnd(0, 360)).setAlpha(0);
        this.tweens.add({ targets: img, x: x + rnd(90, 150), y: y + rnd(-6, 6), angle: img.angle + rnd(-120, 120), duration: d, onComplete: go });
        this.tweens.add({ targets: img, alpha: 0.95, duration: 800, hold: d - 1600, yoyo: true });
      };
      this.time.delayedCall(rnd(0, 4000), go);
    }
  }

  /** Libellen schwirren bildfest übers Wasser: kurz flitzen, dann in der Luft stehen */
  private dragonflies(n: number) {
    const k0 = ensureTex(this, 'bf_libelle0', () => libelle(0));
    const k1 = ensureTex(this, 'bf_libelle1', () => libelle(1));
    for (let i = 0; i < n; i++) {
      const img = this.add.image(rnd(40, 440), rnd(70, 230), k0).setScrollFactor(0).setDepth(950);
      let f = 0;
      this.time.addEvent({ delay: 45 + i * 7, loop: true, callback: () => img.setTexture((f = 1 - f) ? k1 : k0) });
      const hop = () => {
        const tx = Phaser.Math.Clamp(img.x + rnd(-110, 110), 20, 460);
        const ty = Phaser.Math.Clamp(img.y + rnd(-50, 50), SUP.TOP + 14, SUP.BOTTOM - 4);
        img.setFlipX(tx < img.x);
        this.tweens.add({
          targets: img, x: tx, y: ty, duration: rnd(220, 420), ease: 'Quad.Out',
          onComplete: () => this.tweens.add({ targets: img, y: ty - 1.5, duration: 120, yoyo: true, repeat: Math.floor(rnd(3, 11)), onComplete: hop }),
        });
      };
      this.time.delayedCall(rnd(0, 1500), hop);
    }
  }

  /** Eine Forelle springt irgendwo im Bild aus dem Wasser (nicht direkt an Boards oder Hindernissen) */
  private fishJump() {
    const st = this.latest?.mini?.kind === 'sup' ? this.latest.mini.state : null;
    const cam = this.cameras.main;
    for (let tries = 0; tries < 6; tries++) {
      const x = cam.scrollX + rnd(30, 430);
      const y = rnd(SUP.TOP + 14, SUP.BOTTOM - 6);
      if (x > SUP.LENGTH - 30) continue;
      if (st?.boards.some((b) => Math.hypot(b.x - x, b.y - y) < 44)) continue;
      if (st?.obstacles.some((o) => !o.gone && Math.hypot(o.x - x, o.y - y) < 26)) continue;
      const fish = this.add.image(x, y, ensureTex(this, 'bf_forelle', forelle)).setDepth(y + 10).setAngle(-35);
      this.ripple(x, y);
      this.tweens.add({ targets: fish, x: x + 18, angle: 35, duration: 520 });
      this.tweens.add({ targets: fish, y: y - 12, duration: 260, ease: 'Quad.Out', yoyo: true, onComplete: () => (this.ripple(x + 18, y), fish.destroy()) });
      return;
    }
  }

  private ripple(x: number, y: number) {
    const r = this.add.image(x, y, ensureTex(this, 'bf_ring', ring)).setDepth(y + 9).setScale(0.4).setAlpha(0.9);
    this.tweens.add({ targets: r, scale: 1.5, alpha: 0, duration: 650, onComplete: () => r.destroy() });
  }

  private onState(s: GameState) {
    this.latest = s;
    if (s.mini?.kind !== 'sup') return;
    this.build(s);
    const st = s.mini.state;
    st.obstacles.forEach((o, i) => {
      const img = this.obstacleImgs[i];
      if (!o.gone || !img) return;
      // Gerammt: Platscher, Pfahl kippt um bzw. Treibholz wird flussabwärts weggeschoben
      this.obstacleImgs[i] = null;
      this.tweens.killTweensOf(img);
      this.juice.burst(o.x, o.y, 'splash', 8);
      if (o.type === 'buoy') this.tweens.add({ targets: img, angle: 80, alpha: 0, duration: 420, ease: 'Quad.In', onComplete: () => img.destroy() });
      else this.tweens.add({ targets: img, x: o.x + 14, y: o.y + 4, angle: img.angle + 30, alpha: 0, duration: 520, onComplete: () => img.destroy() });
      this.ripple(o.x, o.y);
      sfx('splash', { vol: 0.4, pitch: o.type === 'jelly' ? 0.85 : 1.1 });
    });
    for (const b of st.boards) {
      const a = this.boards.get(b.id);
      if (!a) continue;
      const total = b.strokes.left + b.strokes.right;
      if (total !== a.strokes) {
        a.strokes = total;
        const side = b.strokes.left >= b.strokes.right ? -1 : 1;
        const sx = a.x + Math.cos(b.heading + (side * Math.PI) / 2) * 9;
        const sy = a.y + Math.sin(b.heading + (side * Math.PI) / 2) * 9;
        const splash = this.add.circle(sx, sy, 3, 0xeaf8ff, 0.9).setDepth(a.y + 11);
        this.tweens.add({ targets: splash, scale: 2.4, alpha: 0, duration: 380, onComplete: () => splash.destroy() });
        sfx('splash', { pan: 0, vol: 0.18, pitch: 1.8 });
      }
      // Umgekippt / im Ziel
      const fx = this.supFx.get(b.id) ?? { fallen: b.fallen, finished: b.finished };
      if (b.fallen && !fx.fallen) {
        sfx('splash', { pitch: 0.7 });
        this.juice.burst(a.x, a.y, 'splash', 16);
        this.juice.shake(1);
      }
      if (b.finished && !fx.finished) {
        this.finishers += 1;
        sfx(this.finishers === 1 ? 'fanfare' : 'coin');
        this.juice.burst(a.x, a.y - 10, 'confetti', this.finishers === 1 ? 40 : 16);
        this.fans?.cheer();
      }
      this.supFx.set(b.id, { fallen: b.fallen, finished: b.finished });
    }
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, Math.ceil(st.endsIn / 1000))));
    else if (st.sub === 'race') this.banner.setText('');
    else this.banner.setText('Ziel!');

    const key = JSON.stringify([Math.ceil(st.endsIn / 1000), st.boards.map((b) => [Math.round((b.x / st.length) * 120), b.fallen, b.finished])]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    // Fortschrittsbalken statt Textzeile: Strecke von Start bis Ziel, pro Board ein Marker in Boardfarbe
    const n = st.boards.length;
    const lanes = n > 3 ? 2 : 1;
    const h = 30 + (lanes - 1) * 12;
    this.hud.add(panel(this, 10, 0, 460, h));
    this.hud.add(ink(this, 22, 8, `${Math.ceil(st.endsIn / 1000)}s`, { origin: [0, 0] }));
    const x0 = 64;
    const x1 = 446;
    const g = this.add.graphics();
    this.hud.add(g);
    for (let l = 0; l < lanes; l++) {
      const y = 13 + l * 12;
      g.fillStyle(0x2d1b12).fillRect(x0 - 1, y - 1, x1 - x0 + 2, 4);
      g.fillStyle(0x5bbda3).fillRect(x0, y, x1 - x0, 2);
    }
    // Ziel: Schachbrett-Fähnchen
    for (let k = 0; k < 4; k++) g.fillStyle(k % 2 ? 0xffffff : 0x2d1b12).fillRect(x1 + 2, 6 + k * 3, 3, 3).fillStyle(k % 2 ? 0x2d1b12 : 0xffffff).fillRect(x1 + 5, 6 + k * 3, 3, 3);
    st.boards.forEach((b, i) => {
      const lane = lanes > 1 ? i % 2 : 0;
      const y = 14 + lane * 12;
      const f = Math.max(0, Math.min(1, b.x / st.length));
      const x = x0 + f * (x1 - x0);
      g.fillStyle(0x2d1b12).fillRect(x - 4, y - 5, 8, 9);
      g.fillStyle(b.finished ? 0xffd25e : b.color).fillRect(x - 3, y - 4, 6, 7);
      if (b.fallen) g.fillStyle(0xeaf8ff, 0.9).fillRect(x - 3, y - 1, 6, 2);
      const short = (id: string) => tagName(playerById(id)?.name ?? '?').charAt(0).toUpperCase();
      const label = b.left === b.right ? short(b.left) : `${short(b.left)}${short(b.right)}`;
      const t = ink(this, x, y + 4, label, { color: b.fallen ? BLUE_INK : RED_INK }).setScale(0.75);
      if (lanes === 1 || lane === 1) this.hud.add(t);
      else t.destroy();
    });
  }
}

// ================================================================== Aufräumen

/**
 * Besenkopf in Draufsicht, Kante nach rechts (= Blickrichtung): Rücken in Teamfarbe, davor die Borsten.
 * 24 px quer (= Besenbreite 2 × BROOM_HALF + 2) + 1 px Rand für die Kontur.
 */
function broomHead(team: string): Pix {
  const L = TIDY.BROOM_HALF * 2 + 2;
  const p = new Pix(9, L + 2);
  p.rect(1, 2, 3, L - 2, team);
  p.rect(2, 1 + L / 2 - 2, 2, 4, C.woodDark);
  p.rect(4, 1, 4, L, '#e8c46a');
  for (let y = 2; y < L; y += 2) p.hline(5, y, 3, '#c99a3e');
  p.vline(7, 1, L, '#f6dc8e');
  p.outline(C.outline);
  return p;
}

/** Tiefe auf dem Fußboden (Figuren, Besen, Sachen nach y sortiert) */
const tdDepth = (y: number) => 100 + y;

type TidySnap = import('../../shared/types').TidyState;
type TidyItemSnap = TidySnap['items'][number];

/** Sachen eines Standes nach id (pro Stand einmal gebaut) */
const tidyItemIndex = new WeakMap<TidySnap, Map<number, TidyItemSnap>>();
function itemsOf(s: TidySnap) {
  let m = tidyItemIndex.get(s);
  if (!m) {
    m = new Map(s.items.map((it) => [it.id, it]));
    tidyItemIndex.set(s, m);
  }
  return m;
}

interface TidyFig {
  f: Figure;
  head: Phaser.GameObjects.Image;
  stick: Phaser.GameObjects.Graphics;
  dash: boolean;
  dustAt: number;
}

/**
 * Aufräumen: Figuren mit Besen, Sachen und Körbe laufen über den SnapBuffer – 40 ms hinter dem Server zwischen
 * zwei echten Ständen interpoliert (früher: Figuren pro Bild nachgezogen, Sachen hart auf den 20-Hz-Stand gesetzt).
 */
export class TidyScene extends Phaser.Scene {
  private figs = new Map<string, TidyFig>();
  private items = new Map<number, Phaser.GameObjects.Image>();
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private latest: TidySnap | null = null;
  private buf = new SnapBuffer<TidySnap>();
  private clock = new Countdown();
  private phase = '';
  private hudKey = '';
  private lastScore = 0;
  private builtBaskets = false;
  private tags!: NameTags;
  private juice!: Juice;
  private names = new Map<string, { name: string; color: string }>();

  constructor() {
    super('tidy');
  }

  create() {
    this.tags = new NameTags(this, 900);
    this.names.clear();
    this.figs.clear();
    this.items.clear();
    this.latest = null;
    this.buf = new SnapBuffer();
    this.juice = new Juice(this, { depth: 950, clock: this.buf });
    this.clock = new Countdown();
    this.phase = '';
    this.hudKey = '';
    this.lastScore = 0;
    this.builtBaskets = false;
    const A = TIDY.AREA;
    background(this, 'tidyroom', WORLD.W, WORLD.H, (p) => {
      p.rect(0, 0, WORLD.W, WORLD.H, C.woodDarker);
      // Tapete
      p.rect(0, 0, WORLD.W, A.y, '#d9c7a0');
      for (let x = 0; x < WORLD.W; x += 12) p.vline(x, 0, A.y, '#cbb78e');
      for (const wx of [120, 300]) {
        p.rect(wx, 6, 60, 26, C.woodDarker);
        p.rect(wx + 2, 8, 56, 22, '#9fd8f5');
        p.rect(wx + 2, 8, 56, 8, '#c8ecfb');
        p.vline(wx + 30, 8, 22, C.woodDarker);
      }
      paintWoodFloor(p, A.x, A.y, A.w, A.h, 601);
      paintTiles(p, A.x + A.w / 2 - 70, A.y + A.h / 2 - 40, 140, 80, '#c25f52', '#d97a66', 10);
      p.rect(A.x - 4, A.y - 4, A.w + 8, 4, C.woodDark);
    });
    prop(this, 'plant', O.plant, A.x + 8, A.y + 14).setDepth(5);
    prop(this, 'plant', O.plant, A.x + A.w - 8, A.y + 14).setDepth(5);
    this.hud = this.add.container(0, 0).setDepth(1000);
    this.banner = txt(this, WORLD.W / 2, 120, '', { size: 24, color: C.gold }).setDepth(1001);
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  update() {
    const st = this.latest;
    const s = this.buf.sample();
    if (!st || !s) return;
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.clock.seconds)));
    const now = this.time.now;
    const specs: { id: string; x: number; y: number; name: string; color: string; dot?: number }[] = [];
    for (const [id, p] of Object.entries(s.b.players)) {
      const a = this.figs.get(id);
      if (!a) continue;
      const pa = s.a.players[id] ?? p;
      const x = lerpJump(pa.x, p.x, s.f, 30);
      const y = lerpJump(pa.y, p.y, s.f, 30);
      const ang = lerpAngle(pa.a, p.a, Math.min(1, s.f));
      const img = a.f.getData('img') as Phaser.GameObjects.Image;
      img.setFlipX(p.dir < 0);
      a.f.play(p.moving || p.dash ? 'walk' : 'idle', p.dash ? 2 : 1);
      // Füße (Schatten) genau auf der Physik-Position – Besen und Sachen liegen auf derselben Ebene
      const d = tdDepth(y);
      a.f.setPosition(x, y + 1).setDepth(d);
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const front = sn > -0.2;
      const hx = x + c * (TIDY.BROOM_D + 0.5);
      const hy = y + sn * (TIDY.BROOM_D + 0.5);
      a.head.setPosition(hx, hy).setRotation(ang).setDepth(d + (front ? 0.6 : -0.6));
      // Stiel: vom Besenrücken schräg hoch zu den Händen
      const bx = x + c * (TIDY.BROOM_D - 6);
      const by = y + sn * (TIDY.BROOM_D - 6);
      const handX = x + c * 3;
      const handY = y - 10 + sn * 2;
      a.stick.clear().lineStyle(3, 0x2d1b12).lineBetween(bx, by, handX, handY).lineStyle(1, 0xc08a4a).lineBetween(bx, by, handX, handY);
      a.stick.setDepth(d + (front ? 0.5 : -0.7));
      if (p.dash && !a.dash) {
        sfx('whoosh', { x, vol: 0.5 });
        this.juice.burst(x - c * 4, y - sn * 4, 'puff', 6);
      }
      if (p.dash && now - a.dustAt > 60) {
        a.dustAt = now;
        this.juice.burst(x - c * 5, y + 1 - sn * 5, 'puff', 1);
      }
      a.dash = !!p.dash;
      const n = this.names.get(id);
      if (n) specs.push({ id, x, y: y - 35, name: n.name, color: pcol(id).hex, dot: TEAM_INFO[p.team].colorNum });
    }
    this.tags.update(specs);
    // Sachen: zwischen den Ständen gleiten; was im gezeigten Stand fehlt, ist im Korb gelandet
    const ia = itemsOf(s.a);
    const ib = itemsOf(s.b);
    for (const [id, it] of ib) {
      const prev = ia.get(id) ?? it;
      const x = lerpJump(prev.x, it.x, s.f, 30);
      const y = lerpJump(prev.y, it.y, s.f, 30);
      let img = this.items.get(id);
      if (!img) {
        const type = tidyItemType(id);
        img = this.add.image(x, y, ensureTex(this, `clutter_${type}`, () => clutter(type))).setAngle((id * 37) % 360);
        this.items.set(id, img);
      }
      img.setPosition(x, y).setDepth(tdDepth(y) - 0.2);
    }
    for (const [id, img] of this.items) {
      if (ib.has(id)) continue;
      this.items.delete(id);
      const bk = st.baskets.reduce((best, b) => (Math.hypot(b.x - img.x, b.y - img.y) < Math.hypot(best.x - img.x, best.y - img.y) ? b : best), st.baskets[0]);
      this.tweens.add({ targets: img, x: bk?.x ?? img.x, y: (bk?.y ?? img.y) - 2, scale: 0, duration: 220, ease: 'Quad.in', onComplete: () => img.destroy() });
    }
  }

  private onState(gs: GameState) {
    if (gs.mini?.kind !== 'tidy') return;
    const t = gs.mini.state;
    this.latest = t;
    this.buf.push(t.t, t);
    if (t.sub !== this.phase) {
      this.phase = t.sub;
      this.clock.set(t.endsIn);
    }
    if (!this.builtBaskets) {
      this.builtBaskets = true;
      for (const b of t.baskets) this.add.image(b.x, b.y, ensureTex(this, `basket_${b.team}`, () => basket(TEAM_INFO[b.team].color))).setDepth(tdDepth(b.y) - 6);
    }
    for (const [id, p] of Object.entries(t.players)) {
      if (this.figs.has(id)) continue;
      const pl = playerById(id);
      if (!pl) continue;
      const f = figure(this, pl.look, p.x, p.y + 1);
      const head = this.add.image(p.x, p.y, ensureTex(this, `tidy_broom_${p.team}`, () => broomHead(TEAM_INFO[p.team].color))).setOrigin(1, 0.5);
      const stick = this.add.graphics();
      this.names.set(id, { name: pl.name, color: TEAM_INFO[p.team].color });
      this.figs.set(id, { f, head, stick, dash: false, dustAt: 0 });
    }
    if (t.lastScore && t.lastScore.seq !== this.lastScore) {
      this.lastScore = t.lastScore.seq;
      const team = t.lastScore.team;
      const b = t.baskets.find((bk) => bk.team === team);
      // Jubel, wenn die Wiedergabe den Stand erreicht (gleichzeitig mit dem Verschwinden der Sache)
      if (b)
        this.buf.after(t.t, () => {
          sfx('coin', { x: b.x, vol: 0.6 });
          this.juice.burst(b.x, b.y - 8, 'confetti', 8);
          const plus = txt(this, b.x, b.y - 24, '+1', { color: TEAM_INFO[team].color }).setDepth(2000);
          this.tweens.add({ targets: plus, y: plus.y - 16, alpha: 0, duration: 700, onComplete: () => plus.destroy() });
        });
    }
    if (t.sub === 'play') this.banner.setText('');
    else if (t.sub === 'over') this.banner.setText('Aufgeräumt!');

    // Aufwärmrunde: kein Zeitlimit → keine Sekunden
    const secs = t.sub === 'play' && t.endsIn > 0 ? Math.ceil(t.endsIn / 1000) : -1;
    const key = JSON.stringify([secs, t.score]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    this.hud.add(panel(this, 120, 2, 240, 30));
    const time = secs >= 0 ? `  ·  ${secs}s  ·  ` : '  ·  ';
    const text = t.baskets.length > 1 ? `${TEAM_INFO.A.short} ${t.score.A}${time}${t.score.B} ${TEAM_INFO.B.short}` : `${t.score.A} Teile${secs >= 0 ? `  ·  ${secs}s` : ''}`;
    this.hud.add(ink(this, WORLD.W / 2, 13, text, { color: t.score.A >= t.score.B ? RED_INK : BLUE_INK }));
  }
}

export const CONTROLLER_SCENES = [SupScene, TidyScene];
