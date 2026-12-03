import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { drawAvatar, lookKey } from '../../shared/avatar';
import {
  KL,
  KL_POSE,
  type KlFig,
  type KlMap,
  type KletterState,
  klCheckpoints,
  klGoalSide,
  klMap,
  klPendulumAt,
  klPlatOffset,
  klSweeperAngle,
  klTime,
  klTopMeters,
  klWindPhase,
} from '../../shared/kletter';
import * as A from '../art/kletter';
import { bus, getState, playerById } from './store';
import { ensureAvatarSheet, ensurePortrait, playAvatar } from './textures';
import { pcol } from './playerColor';
import { addSymbol } from './farbsicht';
import { Countdown, GOLD, NameTags, backPlate, ensureTex, ink, tagName, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerp, lerpJump } from './interp';
import { CameraRig } from './camera';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

interface Fig {
  id: string;
  root: Phaser.GameObjects.Container;
  spr: Phaser.GameObjects.Sprite;
  climb: Phaser.GameObjects.Image;
  climbKeys: [string, string];
  x: number;
  y: number;
  pose: number;
  jumps: number;
  dives: number;
  bounces: number;
  hits: number;
  cp: number;
  /** Klettern: Bild wechselt mit der Höhe */
  climbY: number;
  climbFrame: number;
}

interface PlatView {
  i: number;
  img: Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite;
  x0: number;
  y: number;
}

const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** Höhen-Turm rechts (HUD): Bereich am Bildschirm */
const TOWER = { x: 450, y0: 24, y1: 262, w: 28 };

/**
 * Gipfelsturm am TV: Seitenansicht eines hohen Turms, die Kamera fährt senkrecht mit (Ausschnitt kommt vom Server,
 * `cam`, interpoliert über den SnapBuffer). Hinten die Fernsicht (Parallax), davor die Kulisse am Turm mit Leitern,
 * Plattformen (fahrende, Förderbänder und Bröckel-Plattformen leben), Pendel, Drehbalken, Kugeln, Böen, Fähnchen und
 * oben das Ziel. Figuren = Avatare (Hechtsprung waagerecht, Klettern von hinten). Rechts der Höhen-Turm mit allen
 * Köpfen, oben Uhr und Karte. Effekte (Staub, Hechtsprung-Wolke, Fähnchen, Konfetti im Ziel) über die Wiedergabe-Uhr.
 */
export class KletterScene extends Phaser.Scene {
  private buf = new SnapBuffer<KletterState>();
  private latest: KletterState | null = null;
  private map: KlMap | null = null;
  private builtMap = '';
  private rig!: CameraRig;
  private juice!: Juice;
  private tags!: NameTags;
  private figs = new Map<string, Fig>();
  private plats: PlatView[] = [];
  private platObjs: Phaser.GameObjects.GameObject[] = [];
  private bobs: { img: Phaser.GameObjects.Image; i: number }[] = [];
  private ropes!: Phaser.GameObjects.Graphics;
  private bars: { img: Phaser.GameObjects.Image; i: number }[] = [];
  private balls = new Map<number, Phaser.GameObjects.Image>();
  private flags: { img: Phaser.GameObjects.Image; cp: number; on: boolean }[] = [];
  private springs = new Map<number, Phaser.GameObjects.Image>();
  private windArrows: Phaser.GameObjects.Image[] = [];
  private streaks: { r: Phaser.GameObjects.Rectangle; vx: number; life: number }[] = [];
  private far: Phaser.GameObjects.Image | null = null;
  private hud!: Phaser.GameObjects.Container;
  private hudBar!: Phaser.GameObjects.Container;
  private towerLayer!: Phaser.GameObjects.Container;
  private towerHeads = new Map<string, Phaser.GameObjects.Container>();
  private towerView!: Phaser.GameObjects.Rectangle;
  private clockText!: Phaser.GameObjects.Text;
  private mapText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private clock = new Countdown();
  private phaseKey = '';
  private doneSeen = 0;
  private said10 = false;
  private crumbleState = new Map<number, number>();

  constructor() {
    super('kletter');
  }

  create() {
    this.buf = new SnapBuffer();
    this.latest = null;
    this.map = null;
    this.builtMap = '';
    this.figs.clear();
    this.plats = [];
    this.platObjs = [];
    this.bobs = [];
    this.bars = [];
    this.balls.clear();
    this.flags = [];
    this.springs.clear();
    this.windArrows = [];
    this.streaks = [];
    this.far = null;
    this.towerHeads.clear();
    this.phaseKey = '';
    this.doneSeen = 0;
    this.said10 = false;
    this.crumbleState.clear();
    this.rig = new CameraRig(this, { w: WORLD.W, h: WORLD.H, lerp: 1 });
    this.ropes = this.add.graphics().setDepth(40);
    this.tags = new NameTags(this, 1040);
    this.rig.hud(() => {
      this.hud = this.add.container(0, 0).setDepth(2000);
      this.hudBar = this.add.container(0, 0).setDepth(2001);
      this.towerLayer = this.add.container(0, 0).setDepth(2002);
      this.banner = txt(this, 223, 84, '', { size: 16, color: GOLD }).setDepth(2011);
      this.sub = txt(this, 223, 110, '', { size: 8, wrap: 380 }).setDepth(2011);
      backPlate(this, [this.banner, this.sub], 2010, 7);
    });
    this.juice = new Juice(this, { depth: 1700, clock: this.buf, hud: this.hud });
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Aufbau

  private build(st: KletterState) {
    if (this.builtMap === st.map) return;
    this.builtMap = st.map;
    const map = klMap(st.map);
    this.map = map;
    for (const o of this.platObjs) o.destroy();
    this.platObjs = [];
    this.plats = [];
    this.bobs = [];
    this.bars = [];
    this.flags = [];
    this.springs.clear();
    this.windArrows = [];
    this.far?.destroy();
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.platObjs.push(o), o);
    this.rig.cam.setBounds(0, 0, WORLD.W, map.H);
    // Fernsicht (Parallax) – rechts reicht sie unter den Höhen-Turm
    this.far = this.add.image(0, 0, ensureTex(this, `kl_far_${map.id}`, () => A.klFarPix(map))).setOrigin(0, 0).setScrollFactor(1, A.KL_FAR_F).setDepth(-1000);
    keep(this.add.image(0, 0, ensureTex(this, `kl_tower_${map.id}`, () => A.klTowerPix(map))).setOrigin(0, 0).setDepth(-900));
    // Rand des Turms (rechts): dunkler Streifen, darauf liegt der Höhen-Turm im HUD
    keep(this.add.rectangle(KL.LEVEL_W, 0, WORLD.W - KL.LEVEL_W, map.H, 0x10131c, 0.55).setOrigin(0, 0).setDepth(-850));
    // Plattformen
    map.plats.forEach((p, i) => {
      const w = p.x1 - p.x0;
      const key = `kl_p_${p.look}_${w}`;
      ensureTex(this, key, () => A.klPlatPix(p.look, w, i));
      let img: Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite;
      if (p.belt) {
        const tex = this.textures.get(key).getSourceImage() as HTMLCanvasElement;
        img = this.add.tileSprite(p.x0, p.y, w, tex.height, key).setOrigin(0, 0);
      } else img = this.add.image(p.x0, p.y, key).setOrigin(0, A.klTop(p.look) / (this.textures.get(key).getSourceImage() as HTMLCanvasElement).height);
      img.setDepth(p.goal ? 60 : 50);
      keep(img);
      this.plats.push({ i, img, x0: p.x0, y: p.y });
      if (p.spring) this.springs.set(i, img as Phaser.GameObjects.Image);
      // Fahrende Plattform: Seil/Kabel nach oben
      if (p.move && (p.look === 'hook' || p.look === 'gondola' || p.look === 'lift' || p.look === 'block')) img.setData('rope', true);
    });
    // Fähnchen (Wiedereinstieg) und Ziel
    const accent = `#${A.KL_THEME[map.id].accent.toString(16).padStart(6, '0')}`;
    klCheckpoints(map).forEach((pi, k) => {
      if (k === 0) return;
      const p = map.plats[pi];
      const img = keep(this.add.image(p.x1 - 12, p.y, ensureTex(this, `kl_flag0_${k}`, () => A.klFlagPix(false, accent, k))).setOrigin(0.1, 1).setDepth(45));
      ensureTex(this, `kl_flag1_${map.id}_${k}`, () => A.klFlagPix(true, accent, k));
      this.flags.push({ img, cp: k, on: false });
    });
    const goal = map.plats.find((p) => p.goal)!;
    // Ziel-Bogen an der Kante, über die man ankommt – Richtkranz, Gipfelkreuz … am anderen Ende
    const side = klGoalSide(map);
    keep(this.add.image(side < 0 ? goal.x1 - 22 : goal.x0 + 22, goal.y, ensureTex(this, `kl_goal_${map.id}`, () => A.klGoalPix(map))).setOrigin(0.5, 1).setDepth(44));
    keep(this.add.image(side < 0 ? goal.x0 + 16 : goal.x1 - 16, goal.y, ensureTex(this, 'kl_finish', A.klFinishPix)).setOrigin(0.5, 1).setDepth(43));
    // Pendel, Drehbalken
    map.pendulums.forEach((pd, i) => {
      this.bobs.push({ i, img: keep(this.add.image(pd.x, pd.y, ensureTex(this, `kl_bob_${pd.look}_${pd.r}`, () => A.klBobPix(pd.look, pd.r))).setDepth(80)) });
      keep(this.add.circle(pd.x, pd.y, 3, 0x3b3b4f).setStrokeStyle(1, 0x2d1b12).setDepth(79));
    });
    map.sweepers.forEach((sw, i) => {
      this.bars.push({ i, img: keep(this.add.image(sw.x, sw.y, ensureTex(this, `kl_bar_${sw.len}`, () => A.klBarPix(sw.len))).setDepth(82)) });
    });
    // Böen: Pfeile am Rand der Zone (blinken bei Vorwarnung)
    const arrowKey = ensureTex(this, 'kl_wind_arrow', A.klWindArrowPix);
    for (const w of map.winds) {
      const y = (w.y0 + w.y1) / 2;
      for (const x of [40, 223, 400]) this.windArrows.push(keep(this.add.image(x, y, arrowKey).setFlipX(w.dir < 0).setDepth(90).setAlpha(0)));
    }
    this.buildTower(map);
  }

  /** Höhen-Turm rechts: Skala mit Fähnchen und Ziel – Köpfe kommen pro Spieler dazu */
  private buildTower(map: KlMap) {
    this.rig.hud(() => {
      this.towerLayer.removeAll(true);
      this.towerHeads.clear();
      const th = A.KL_THEME[map.id];
      this.towerLayer.add(this.add.rectangle(TOWER.x - 2, TOWER.y0 - 6, TOWER.w + 4, TOWER.y1 - TOWER.y0 + 12, th.hud, 0.85).setOrigin(0, 0).setStrokeStyle(1, th.hudLine, 0.8));
      this.towerLayer.add(this.add.rectangle(TOWER.x + TOWER.w / 2, TOWER.y0, 3, TOWER.y1 - TOWER.y0, 0xfdf7ea, 0.35).setOrigin(0.5, 0));
      for (const pi of klCheckpoints(map)) {
        const y = this.towerY(map.plats[pi].y);
        this.towerLayer.add(this.add.rectangle(TOWER.x + 3, y, TOWER.w - 6, 1, th.hudLine, 0.6).setOrigin(0, 0.5));
      }
      this.towerLayer.add(txt(this, TOWER.x + TOWER.w / 2, TOWER.y0 - 5, '🏁', { size: 8 }).setOrigin(0.5, 0.5).setScale(0.9));
      this.towerView = this.add.rectangle(TOWER.x + 1, 0, TOWER.w - 2, 10, 0xffffff, 0.12).setOrigin(0, 0).setStrokeStyle(1, 0xffffff, 0.35);
      this.towerLayer.add(this.towerView);
      // Kopfleiste: Karte links, Uhr rechts
      this.hudBar.removeAll(true);
      this.hudBar.add(this.add.rectangle(0, 0, KL.LEVEL_W, KL.HUD_H - 2, th.hud, 0.82).setOrigin(0, 0));
      this.hudBar.add(this.add.rectangle(0, KL.HUD_H - 2, KL.LEVEL_W, 1, th.hudLine, 0.8).setOrigin(0, 0));
      this.mapText = ink(this, 6, 4, `${map.icon} ${map.name.toUpperCase()}`, { color: th.ink, origin: [0, 0] });
      this.hudBar.add(this.mapText);
      this.clockText = ink(this, KL.LEVEL_W - 6, 4, '', { origin: [1, 0], color: GOLD });
      this.hudBar.add(this.clockText);
    });
  }

  private towerY(y: number) {
    const map = this.map!;
    return TOWER.y0 + (Math.max(0, y) / map.H) * (TOWER.y1 - TOWER.y0);
  }

  private fig(id: string): Fig | null {
    const have = this.figs.get(id);
    if (have) return have;
    const pl = playerById(id);
    if (!pl) return null;
    const key = ensureAvatarSheet(this, pl.look);
    const spr = this.add.sprite(0, -13.5, key, 0).setOrigin(0.5, 0.5);
    spr.setData('avKey', key);
    playAvatar(spr, 'idle');
    // Klettern: von hinten, Arme hoch, Beine im Wechsel (zwei Bilder)
    const lk = lookKey(pl.look);
    const climbKeys: [string, string] = [0, 1].map((f) =>
      ensureTex(this, `kl_climb${f}_${lk}`, () => {
        const c = document.createElement('canvas');
        c.width = 16;
        c.height = 27;
        drawAvatar(c.getContext('2d')!, pl.look, 0, 0, 1, { view: 'back', arms: 'up', legs: f ? 'liftR' : 'liftL', dy: f ? -1 : 0 });
        return c;
      }),
    ) as [string, string];
    const climb = this.add.image(0, -13.5, climbKeys[0]).setOrigin(0.5, 0.5).setVisible(false);
    const root = this.add.container(0, 0, [spr, climb]).setDepth(100);
    const f: Fig = { id, root, spr, climb, climbKeys, x: 0, y: 0, pose: -1, jumps: -1, dives: -1, bounces: -1, hits: -1, cp: -1, climbY: 0, climbFrame: 0 };
    this.figs.set(id, f);
    // Kopf im Höhen-Turm (Spielerfarbe als Rahmen, im Farbmodus mit Symbol)
    this.rig.hud(() => {
      const c = this.add.container(TOWER.x + TOWER.w / 2, TOWER.y1);
      c.add(this.add.rectangle(0, 0, 13, 13, pcol(id).num).setStrokeStyle(1, 0x2d1b12));
      c.add(this.add.image(0, 0, ensurePortrait(this, pl.look)).setScale(0.72));
      addSymbol(c, this, id, 6, 5, 5);
      this.towerLayer.add(c);
      this.towerHeads.set(id, c);
    });
    return f;
  }

  // ---------------------------------------------------------------- Frame

  update(_t: number, dtMs: number) {
    const st = this.latest;
    const s = this.buf.sample();
    const map = this.map;
    if (!st || !s || !map) return;
    const { a, b, f } = s;
    const gt = lerp(a.gt, b.gt, Math.min(1.2, f));
    const now = this.time.now;
    // Kamera (Ausschnitt vom Server)
    const cam = lerp(a.cam, b.cam, Math.min(1, f));
    this.rig.follow({ x: WORLD.W / 2, y: cam + KL.VIEW_H / 2 }, 1, { cut: true });

    // Plattformen: fahrende, Förderbänder, bröckelnde
    const crumbles = new Map(b.crumbles.map((c) => [c[0], c]));
    for (const pv of this.plats) {
      const p = map.plats[pv.i];
      if (p.move) {
        const o = klPlatOffset(p, gt);
        pv.img.setPosition(pv.x0 + o.dx, pv.y + o.dy);
      }
      if (p.belt) (pv.img as Phaser.GameObjects.TileSprite).tilePositionX = -((gt / 1000) * p.belt) % 1000;
      if (p.crumble) {
        const c = crumbles.get(pv.i);
        const state = c ? c[1] : 0;
        if (state === 1) pv.img.setPosition(pv.x0 + (Math.random() - 0.5) * 2, pv.y + (Math.random() < 0.3 ? 1 : 0)).setAlpha(1).setTint(0xffd0b0);
        else if (state === 2) pv.img.setPosition(pv.x0, pv.y).setAlpha(0.12).clearTint();
        else pv.img.setPosition(pv.x0, pv.y).setAlpha(1).clearTint();
        const prev = this.crumbleState.get(pv.i) ?? 0;
        if (state !== prev) {
          this.crumbleState.set(pv.i, state);
          if (state === 2) {
            this.juice.burst((p.x0 + p.x1) / 2, p.y + 3, map.id === 'eis' ? 'foam' : map.id === 'wolken' ? 'puff' : 'gravel', 10);
            sfx('crack', { x: (p.x0 + p.x1) / 2, vol: 0.35, pitch: map.id === 'eis' ? 1.4 : 1 });
          } else if (state === 0 && prev === 2) this.juice.burst((p.x0 + p.x1) / 2, p.y, 'puff', 6);
        }
      }
    }
    // Seile der fahrenden Lasten nach oben
    this.ropes.clear();
    this.ropes.lineStyle(1, map.id === 'tempel' ? 0x3f8a32 : 0x2d2d3a, 0.9);
    for (const pv of this.plats) {
      if (!pv.img.getData('rope')) continue;
      const p = map.plats[pv.i];
      const w = p.x1 - p.x0;
      const x = pv.img.x + w / 2;
      this.ropes.lineBetween(x - w / 3, pv.img.y, x, pv.img.y - 26).lineBetween(x + w / 3, pv.img.y, x, pv.img.y - 26).lineBetween(x, pv.img.y - 26, x, pv.img.y - 300);
    }
    // Pendel und Drehbalken
    this.ropes.lineStyle(1, map.id === 'tempel' ? 0x3f8a32 : 0x3b3b4f, 1);
    for (const bo of this.bobs) {
      const pd = map.pendulums[bo.i];
      const at = klPendulumAt(pd, gt);
      bo.img.setPosition(at.x, at.y).setRotation(-at.a);
      this.ropes.lineBetween(pd.x, pd.y, at.x, at.y);
      this.ropes.lineBetween(pd.x, pd.y, pd.x, pd.y - 40);
    }
    for (const ba of this.bars) ba.img.setRotation(klSweeperAngle(map.sweepers[ba.i], gt));
    // Kugeln
    const seen = new Set<number>();
    const prevBalls = new Map(a.rollers.map((r) => [r[0], r]));
    for (const [id, x, y] of b.rollers) {
      seen.add(id);
      let img = this.balls.get(id);
      const src = map.rollers[0];
      if (!img) {
        img = this.add.image(x, y, ensureTex(this, `kl_ball_${src?.look ?? 'snowball'}`, () => A.klBallPix(src?.look ?? 'snowball', src?.r ?? 6))).setDepth(85);
        this.balls.set(id, img);
      }
      const pa = prevBalls.get(id);
      const nx = pa ? lerpJump(pa[1], x, f, 40) : x;
      const ny = pa ? lerpJump(pa[2], y, f, 40) : y;
      img.setRotation(img.rotation + (nx - img.x) / 6).setPosition(nx, ny);
    }
    for (const [id, img] of this.balls) {
      if (seen.has(id)) continue;
      this.juice.burst(img.x, img.y, map.id === 'eis' ? 'foam' : 'gravel', 8);
      img.destroy();
      this.balls.delete(id);
    }
    // Böen
    this.updateWind(map, gt, cam, dtMs);

    // Figuren
    const tagSpecs: Parameters<NameTags['update']>[0] = [];
    for (const [id, fb] of Object.entries(b.figs)) {
      const g = this.fig(id);
      if (!g) continue;
      const fa: KlFig = a.figs[id] ?? fb;
      const gone = (fb[10] & 2) !== 0;
      g.root.setVisible(!gone);
      if (gone) continue;
      g.x = lerpJump(fa[0], fb[0], f, 40);
      g.y = lerpJump(fa[1], fb[1], f, 40);
      g.root.setPosition(g.x, g.y);
      this.pose(g, fb, now);
      const pl = playerById(id);
      if (pl && fb[3] !== KL_POSE.Respawn) tagSpecs.push({ id, x: g.x, y: g.y - 34, name: pl.name, color: pcol(id).hex, alpha: (fb[10] & 1) !== 0 ? 0.5 : 1, scale: 0.75 });
      // Höhen-Turm
      const head = this.towerHeads.get(id);
      if (head) head.setY(this.towerY(g.y - 12)).setAlpha((fb[10] & 1) !== 0 ? 0.45 : 1);
    }
    this.tags.update(tagSpecs);
    this.towerView?.setPosition(TOWER.x + 1, this.towerY(cam)).setSize(TOWER.w - 2, Math.max(4, this.towerY(cam + KL.VIEW_H) - this.towerY(cam)));
    // Uhr
    if (st.sub === 'play' && !st.practice) {
      const left = this.clock.remaining;
      this.clockText.setText(`${st.final ? '🏁 ' : '⏱ '}${fmtClock(left)}`).setColor(st.final || left < 10_000 ? '#ff8a7a' : GOLD);
      if (left < 10_500 && !this.said10 && left > 0) {
        this.said10 = true;
        say('Noch zehn Sekunden!', { rate: 1.2 });
      }
    } else if (st.practice) this.clockText.setText('AUFWÄRMEN').setColor(GOLD);
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.clock.seconds)));
  }

  /** Pose einer Figur: Animation, Drehung (Hechtsprung waagerecht), Klettern von hinten, Blinken beim Wiedereinstieg */
  private pose(g: Fig, fb: KlFig, now: number) {
    const pose = fb[3];
    const face = fb[2];
    const spr = g.spr;
    const climbing = pose === KL_POSE.Climb;
    spr.setVisible(!climbing);
    g.climb.setVisible(climbing);
    if (climbing) {
      if (Math.abs(g.y - g.climbY) > 5) {
        g.climbY = g.y;
        g.climbFrame ^= 1;
        g.climb.setTexture(g.climbKeys[g.climbFrame]);
      }
    }
    spr.setFlipX(face < 0);
    let rot = 0;
    let dy = -13.5;
    switch (pose) {
      case KL_POSE.Walk:
        playAvatar(spr, 'walk', 1.2);
        break;
      case KL_POSE.Up:
      case KL_POSE.Fall:
        playAvatar(spr, 'jump');
        break;
      case KL_POSE.Dive:
        playAvatar(spr, 'jump');
        rot = face * 1.35;
        dy = -9;
        break;
      case KL_POSE.Slide:
        playAvatar(spr, 'hit');
        rot = face * 1.5;
        dy = -6;
        break;
      case KL_POSE.Cheer:
        playAvatar(spr, 'cheer');
        break;
      case KL_POSE.Hit:
        playAvatar(spr, 'hit');
        rot = Math.sin(now / 50) * 0.5;
        break;
      default:
        playAvatar(spr, 'idle');
    }
    // Drehung weich nachführen (Hechtsprung kippt schnell, Aufstehen auch)
    spr.setRotation(spr.rotation + (rot - spr.rotation) * 0.45).setY(spr.y + (dy - spr.y) * 0.45);
    const off = (fb[10] & 1) !== 0;
    const blink = pose === KL_POSE.Respawn && Math.floor(now / 90) % 2 === 0;
    g.root.setAlpha(off ? 0.45 : blink ? 0.25 : 1);
  }

  /** Böen: Pfeile blinken in der Vorwarnung, Schlieren fliegen, solange es weht */
  private updateWind(map: KlMap, gt: number, cam: number, dtMs: number) {
    let k = 0;
    for (const w of map.winds) {
      const ph = klWindPhase(w, gt);
      const visible = w.y1 > cam && w.y0 < cam + KL.VIEW_H;
      for (let i = 0; i < 3; i++) {
        const arrow = this.windArrows[k++];
        if (!arrow) continue;
        arrow.setAlpha(ph === 'warn' ? (Math.floor(gt / 200) % 2 ? 0.95 : 0.35) : ph === 'on' ? 0.5 : 0);
        arrow.setX(arrow.getData('x0') ?? arrow.x);
        if (arrow.getData('x0') === undefined) arrow.setData('x0', arrow.x);
        if (ph === 'on') arrow.setX((arrow.getData('x0') as number) + Math.sin(gt / 120) * 3 * w.dir);
      }
      if (ph === 'on' && visible && Math.random() < 0.7) {
        const y = Math.max(w.y0, cam + 20) + Math.random() * (Math.min(w.y1, cam + KL.VIEW_H) - Math.max(w.y0, cam + 20));
        const col = map.id === 'eis' ? 0xffffff : map.id === 'tempel' ? 0x8fd06a : 0xfdf7ea;
        const r = this.add.rectangle(w.dir > 0 ? -10 : KL.LEVEL_W + 10, y, 6 + Math.random() * 10, 1, col, 0.7).setDepth(95);
        this.streaks.push({ r, vx: w.dir * (260 + Math.random() * 160), life: 1600 });
      }
    }
    this.streaks = this.streaks.filter((s) => {
      s.life -= dtMs;
      s.r.x += (s.vx * dtMs) / 1000;
      if (s.life <= 0 || s.r.x < -20 || s.r.x > KL.LEVEL_W + 20) {
        s.r.destroy();
        return false;
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'kletter') return;
    const st = s.mini.state;
    const first = !this.latest;
    this.latest = st;
    this.build(st);
    this.buf.push(st.t, st);
    const map = this.map!;
    if (first) this.doneSeen = st.done.length;
    // Ereignisse über Zähler (ein ausgefallener Stand verschluckt nichts)
    for (const [id, fb] of Object.entries(st.figs)) {
      const g = this.fig(id);
      if (!g) continue;
      const [x, y, face, pose, jumps, dives, bounces, hits, cp] = fb;
      if (g.jumps < 0) {
        Object.assign(g, { jumps, dives, bounces, hits, cp, pose, x, y });
        continue;
      }
      if (jumps > g.jumps) this.buf.after(st.t, () => {
        this.juice.burst(x, y, 'puff', 3);
        sfx('jump', { x, vol: 0.18, pitch: 1.1 });
      });
      if (dives > g.dives) this.buf.after(st.t, () => this.onDive(x, y, face));
      if (bounces > g.bounces) this.buf.after(st.t, () => this.onBounce(x, y));
      if (hits > g.hits) this.buf.after(st.t, () => this.onHit(x, y));
      if (cp > g.cp && pose !== KL_POSE.Respawn) this.buf.after(st.t, () => this.onCheckpoint(cp));
      const wasAir = g.pose === KL_POSE.Up || g.pose === KL_POSE.Fall || g.pose === KL_POSE.Dive;
      if (wasAir && (pose === KL_POSE.Stand || pose === KL_POSE.Walk || pose === KL_POSE.Slide)) {
        const hard = g.pose === KL_POSE.Dive;
        this.buf.after(st.t, () => {
          this.juice.burst(x, y, 'puff', hard ? 7 : 3);
          if (hard) sfx('bonk', { x, vol: 0.25, pitch: 0.7 });
        });
      }
      if (pose === KL_POSE.Respawn && g.pose !== KL_POSE.Respawn) this.buf.after(st.t, () => {
        this.juice.burst(x, y - 10, 'puff', 6);
        sfx('pop', { x, vol: 0.3 });
      });
      Object.assign(g, { jumps, dives, bounces, hits, cp, pose });
    }
    // Fähnchen: an, sobald jemand dort war
    const maxCp = Math.max(0, ...Object.values(st.figs).map((fb) => fb[8]));
    for (const fl of this.flags) {
      if (fl.on || fl.cp > maxCp) continue;
      fl.on = true;
      fl.img.setTexture(`kl_flag1_${map.id}_${fl.cp}`);
      this.tweens.add({ targets: fl.img, scaleY: { from: 0.4, to: 1 }, duration: 260, ease: 'Back.Out' });
    }
    // Neue im Ziel
    if (st.done.length > this.doneSeen) {
      const fresh = st.done.slice(this.doneSeen);
      this.doneSeen = st.done.length;
      for (const [id, ms] of fresh) this.buf.after(st.t, () => this.onFinish(st, id, ms, st.done.findIndex(([d]) => d === id) + 1));
    }
    const key = `${st.sub}-${st.practice}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.onPhase(st, map);
    }
    if (st.sub === 'countdown' || st.sub === 'play') this.clock.set(st.endsIn);
  }

  private onPhase(st: KletterState, map: KlMap) {
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1).setScale(1).setColor(GOLD);
    this.sub.setAlpha(1);
    if (st.sub === 'countdown') {
      this.banner.setText('3');
      // Text-Diät: Ziel und Zeit als Symbol + Zahl
      this.sub.setText(`${map.icon} ${map.name}\n⬆ ${klTopMeters(map)} m · ⏱ ${fmtClock(st.kurz ? KL.KURZ_MS : KL.PLAY_MS)}${st.kurz ? ' · ½' : ''}`);
      say(`Gipfelsturm! ${map.name} – ${map.route}.`, { rate: 1.1 });
    } else if (st.sub === 'play') {
      if (st.practice) {
        this.banner.setText('');
        this.sub.setText('');
        return;
      }
      this.banner.setText('LOS!');
      this.sub.setText(`🏁 ${map.top}`);
      this.tweens.add({ targets: [this.banner, this.sub], alpha: 0, delay: 900, duration: 300, onComplete: () => (this.banner.setText(''), this.sub.setText('')) });
    } else if (st.sub === 'over') {
      const w = st.done[0];
      const name = w ? (playerById(w[0])?.name ?? '') : '';
      this.banner.setText(w ? `🏆 ${tagName(name)}` : 'ZEIT UM!');
      this.sub.setText(w ? `⏱ ${klTime(w[1])} · 🏁 ${st.done.length}/${Object.keys(st.figs).length}` : `⬆ ${this.bestLine(st)}`);
      sfx('whistle');
      if (!w) say('Zeit um!');
    }
  }

  private bestLine(st: KletterState) {
    let best = '';
    let m = -1;
    for (const [id, fb] of Object.entries(st.figs)) {
      if (fb[9] > m) {
        m = fb[9];
        best = playerById(id)?.name ?? '';
      }
    }
    return `${tagName(best)} · ${m} m`;
  }

  private onDive(x: number, y: number, face: number) {
    sfx('whoosh', { x, vol: 0.4, pitch: 1.2 });
    this.juice.burst(x - face * 6, y - 8, 'puff', 6);
    // Speed-Linien hinter der Figur
    for (let i = 0; i < 4; i++) {
      const l = this.add.rectangle(x - face * (8 + i * 4), y - 14 + (i - 1.5) * 4, 8, 1, 0xffffff, 0.8).setDepth(99);
      this.tweens.add({ targets: l, x: l.x - face * 16, alpha: 0, duration: 260, onComplete: () => l.destroy() });
    }
  }

  private onBounce(x: number, y: number) {
    sfx('pop', { x, vol: 0.45, pitch: 1.5 });
    // Trampolin unter den Füßen? Dann federt es sichtbar
    const map = this.map;
    if (!map) return;
    for (const [i, img] of this.springs) {
      const p = map.plats[i];
      if (x >= p.x0 - 4 && x <= p.x1 + 4 && Math.abs(y - p.y) < 30) {
        this.tweens.killTweensOf(img);
        img.setScale(1, 0.5);
        this.tweens.add({ targets: img, scaleY: 1, duration: 260, ease: 'Back.Out' });
      }
    }
  }

  private onHit(x: number, y: number) {
    sfx('bonk', { x, vol: 0.7 });
    this.juice.burst(x, y - 18, 'spark', 8);
    this.juice.shake(1);
  }

  private onCheckpoint(cp: number) {
    const fl = this.flags.find((f) => f.cp === cp);
    if (!fl) return;
    sfx('coin', { x: fl.img.x, vol: 0.5, pitch: 1 + cp * 0.05 });
    this.juice.burst(fl.img.x + 6, fl.img.y - 16, 'spark', 6);
  }

  private onFinish(st: KletterState, id: string, ms: number, place: number) {
    const map = this.map!;
    const goal = map.plats.find((p) => p.goal)!;
    const name = playerById(id)?.name ?? '';
    this.juice.burst(klGoalSide(map) < 0 ? goal.x0 + 16 : goal.x1 - 16, goal.y - 40, 'confetti', place === 1 ? 40 : 16);
    sfx(place === 1 ? 'fanfare' : 'goal', { vol: place === 1 ? 1 : 0.6 });
    if (place === 1) {
      sfx('cheer', { delay: 0.3 });
      this.juice.flash(0xffffff, 120, 0.6);
      const left = this.clock.remaining;
      say(`${spokenName(name)} ist oben!${st.practice || left < KL.FINAL_MS - 2000 ? '' : ' Noch dreißig Sekunden!'}`, { interrupt: true });
    } else if (place <= 3) say(`Platz ${place}: ${spokenName(name)}!`, { rate: 1.2 });
    if (st.practice) return;
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1).setText(place === 1 ? `🏆 ${tagName(name)}` : `🏁 ${place}. ${tagName(name)}`).setColor(place === 1 ? GOLD : '#fff4d6');
    this.sub.setAlpha(1).setText(`⏱ ${klTime(ms)}${place === 1 && this.clock.remaining >= KL.FINAL_MS - 2000 ? ' · ⏳ 30 s' : ''}`);
    this.tweens.add({ targets: this.banner, scale: { from: 1.5, to: 1 }, duration: 260, ease: 'Back.Out' });
    this.tweens.add({ targets: [this.banner, this.sub], alpha: 0, delay: 1800, duration: 300 });
  }
}
