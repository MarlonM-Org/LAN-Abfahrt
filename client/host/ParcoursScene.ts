import Phaser from 'phaser';
import type { GameState, ParcoursState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { PARCOURS as P, type ParcoursMap, type ParcoursPart, type PartType, fanZone, parcoursMap, partRect, partSize } from '../../shared/parcours';
import * as O from '../art/objects';
import { Pix } from '../art/pix';
import { FALL_BURST, cannonballPix, paintParcours, partPix } from '../art/parcours';
import { bus, getState, playerById } from './store';
import { avatarSprite, playAvatar } from './textures';
import { GOLD, INK, NameTags, background, ensureTex, ink, panel, prop, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { pcol } from './playerColor';
import { ParcoursBoard } from './parcoursBoard';
import { hintSign, introFacts } from './hinweis';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const short = (id: string) => (playerById(id)?.name ?? '?').replace(/^Bot\s+/, '');
/** Nur Plattform, Kanone und Ventilator werden gedreht gezeichnet */
const spriteAngle = (p: Pick<ParcoursPart, 'type' | 'rot'>) => (p.type === 'platform' || p.type === 'cannon' || p.type === 'fan' ? p.rot * 90 : 0);
/** Plattform und Planke sehen je Karte anders aus */
const SKINNED: PartType[] = ['platform', 'plank'];

/** Kleiner Geist fürs Spukschloss (schwebt durch den Hintergrund) */
function ghostPix(): Pix {
  const p = new Pix(14, 16);
  p.map(0, 0, ['....wwwww.....', '...wwwwwww....', '..wwwwwwwww...', '..wwbwwwbww...', '..wwbwwwbww...', '..wwwwwwwww...', '..wwwwbwwww...', '..wwwwwwwww...', '..wwwwwwwww...', '..wwwwwwwww...', '..wwwwwwwww...', '..ww.www.ww...', '..w...w...w...'], { w: '#eef0ff', b: '#2a1f3d' });
  return p;
}

interface PartView {
  part: ParcoursPart;
  img: Phaser.GameObjects.Image;
  frame: Phaser.GameObjects.Rectangle;
  arrow?: Phaser.GameObjects.Text;
}

interface RunnerView {
  root: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  st: string;
}

export class ParcoursScene extends Phaser.Scene {
  private partViews = new Map<number, PartView>();
  private partsRev = -1;
  private ghosts = new Map<string, { root: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image; frame: Phaser.GameObjects.Rectangle; type: string; rot: number }>();
  private runners = new Map<string, RunnerView>();
  private nuts = new Map<number, Phaser.GameObjects.Image>();
  private wind!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Container;
  private overlay!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private latest: ParcoursState | null = null;
  private hudKey = '';
  private overlayKey = '';
  private fxSeq = 0;
  private lastSub = '';
  private juice!: Juice;
  private tags!: NameTags;
  private ground = new Map<string, boolean>();
  /** Lokale Uhr für Schwebeplattformen */
  private tBase = 0;
  /** Karte dieser Partie (Hintergrund, Plattform-Optik, Texte) – kommt mit dem ersten Zustand */
  private map: ParcoursMap = parcoursMap('strand');
  private mapId = '';
  private scenery: Phaser.GameObjects.GameObject[] = [];
  private board!: ParcoursBoard;

  constructor() {
    super('parcours');
  }

  create() {
    this.partViews.clear();
    this.ghosts.clear();
    this.runners.clear();
    this.nuts.clear();
    this.partsRev = -1;
    this.hudKey = '';
    this.overlayKey = '';
    this.fxSeq = 0;
    this.lastSub = '';
    this.latest = null;
    this.mapId = '';
    this.scenery = [];
    this.wind = this.add.graphics().setDepth(5);
    this.juice = new Juice(this, { depth: 950 });
    this.tags = new NameTags(this, 600);
    this.ground.clear();
    this.hud = this.add.container(0, 0).setDepth(1000);
    this.overlay = this.add.container(0, 0).setDepth(1100);
    this.board = new ParcoursBoard(this, this.juice, 1100);
    this.banner = txt(this, WORLD.W / 2, 96, '', { size: 24, color: GOLD }).setDepth(1200);
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  private localT() {
    const st = this.latest;
    if (!st) return 0;
    return st.sub === 'run' ? performance.now() - this.tBase : st.t;
  }

  update() {
    const st = this.latest;
    if (!st) return;
    const t = this.localT();
    // Schwebeplattformen bewegen
    for (const v of this.partViews.values()) {
      if (v.part.type !== 'mover') continue;
      const r = partRect(v.part, t);
      v.img.setPosition(r.x + r.w / 2, r.y + r.h / 2);
      v.frame.setPosition(r.x + r.w / 2, r.y + r.h / 2);
      v.arrow?.setPosition(r.x + r.w / 2, r.y - 1);
    }
    // Wind
    this.wind.clear();
    for (const v of this.partViews.values()) {
      if (v.part.type !== 'fan') continue;
      const z = fanZone(v.part);
      const horiz = v.part.rot % 2 === 0;
      const sign = v.part.rot === 0 || v.part.rot === 1 ? 1 : -1;
      this.wind.fillStyle(0xffffff, 0.12).fillRect(z.x, z.y, z.w, z.h);
      for (let k = 0; k < 4; k++) {
        const len = horiz ? z.w : z.h;
        const off = (((this.time.now / 6 + k * 23) % len) + len) % len;
        const along = sign > 0 ? off : len - off;
        this.wind.fillStyle(0xffffff, 0.75);
        if (horiz) this.wind.fillRect(z.x + along, z.y + 3 + ((k * 5) % Math.max(1, z.h - 6)), 5, 1);
        else this.wind.fillRect(z.x + 3 + ((k * 5) % Math.max(1, z.w - 6)), z.y + along, 1, 5);
      }
    }
    // Läufer
    const tagSpecs: { id: string; x: number; y: number; name: string; color: string }[] = [];
    for (const [id, r] of Object.entries(st.runners)) {
      const v = this.runners.get(id);
      if (!v) continue;
      v.x += (r.x - v.x) * 0.45;
      v.y += (r.y - v.y) * 0.45;
      v.root.setPosition(Math.round(v.x), Math.round(v.y));
      if (r.st !== 'dead' && v.root.visible) tagSpecs.push({ id, x: Math.round(v.x), y: Math.round(v.y) - 37, name: short(id), color: pcol(id, st.colors[id] ?? 0).hex });
      v.img.setFlipX(r.face < 0);
      const moving = r.st === 'run' && r.ground && Math.abs(r.x - v.x) > 0.3;
      playAvatar(v.img, r.st === 'dead' ? 'hit' : r.st === 'goal' ? 'cheer' : !r.ground ? 'jump' : moving ? 'walk' : 'idle');
    }
    this.tags.update(st.sub === 'countdown' || st.sub === 'run' || st.sub === 'score' ? tagSpecs : []);
  }

  private onState(s: GameState) {
    if (s.mini?.kind !== 'parcours') return;
    const st = s.mini.state;
    this.latest = st;
    if (st.map !== this.mapId) this.setMap(parcoursMap(st.map));
    if (st.sub === 'run') {
      const base = performance.now() - st.t;
      if (Math.abs(base - this.tBase) > 90) this.tBase = base;
    }
    if (st.partsRev !== this.partsRev) this.buildParts(st);
    this.syncGhosts(st);
    this.syncRunners(st);
    this.syncNuts(st);
    this.playFx(st);
    this.drawHud(st);
    this.drawOverlay(st);
    if (st.sub !== this.lastSub) {
      this.lastSub = st.sub;
      if (st.sub === 'build') this.flash(`Runde ${st.round}: BAUEN!`);
      if (st.sub === 'run') this.flash('LOS!');
    }
    // Falls der Tween hängt (z. B. Tab im Hintergrund): Banner spätestens nach 1,5 s weg
    if (this.banner.getData('flash') === true && Date.now() - (this.banner.getData('flashAt') as number) > 1500) {
      this.tweens.killTweensOf(this.banner);
      this.banner.setText('').setAlpha(1).setData('flash', false);
    }
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, Math.ceil(st.endsIn / 1000))));
    else if (this.banner.getData('flash') !== true) this.banner.setText('');
  }

  /** Hintergrund, Kulisse und kleine Animationen der Karte */
  private setMap(map: ParcoursMap) {
    this.map = map;
    this.mapId = map.id;
    for (const o of this.scenery) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.scenery = [];
    this.partsRev = -1;
    for (const v of this.partViews.values()) {
      v.img.destroy();
      v.frame.destroy();
      v.arrow?.destroy();
    }
    this.partViews.clear();
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.scenery.push(o), o);
    add(background(this, `parcours_${map.id}`, WORLD.W, WORLD.H, paintParcours(map)));
    const blink = (o: Phaser.GameObjects.GameObject, ms: number, delay = 0, min = 0.15) =>
      this.tweens.add({ targets: o, alpha: min, duration: ms, delay, yoyo: true, repeat: -1, ease: 'Stepped', easeParams: [1] });
    if (map.id === 'strand') {
      add(prop(this, 'palm', () => O.palm(6), 30, 202).setDepth(-500));
      add(prop(this, 'cocktailP', O.cocktail, 418, 176).setDepth(-400));
    } else if (map.id === 'baustelle') {
      // Warnlicht an der Kranspitze
      blink(add(this.add.circle(101, 44, 2, 0xff4a3a).setDepth(-900)), 500);
      blink(add(this.add.circle(101, 44, 5, 0xff4a3a, 0.25).setDepth(-900)), 500);
    } else if (map.id === 'eis') {
      // Schneeflocken rieseln, Kristalle funkeln
      for (let i = 0; i < 26; i++) {
        const f = add(this.add.rectangle(Phaser.Math.Between(12, 468), Phaser.Math.Between(40, 240), 1, 1, 0xffffff, 0.8).setDepth(-900));
        this.tweens.add({ targets: f, y: 246, duration: Phaser.Math.Between(5000, 9000), repeat: -1, onRepeat: () => f.setPosition(Phaser.Math.Between(12, 468), 40) });
        this.tweens.add({ targets: f, x: `+=${Phaser.Math.Between(4, 9)}`, duration: Phaser.Math.Between(900, 1600), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      }
      for (const [x, y] of [[60, 84], [150, 124], [236, 92], [400, 90], [330, 126]]) blink(add(this.add.rectangle(x, y, 1, 1, 0xffffff).setDepth(-900)), Phaser.Math.Between(400, 900), Phaser.Math.Between(0, 900), 0);
    } else if (map.id === 'dach') {
      // Fenster gehen an und aus, rote Antennenlampe, Partylichter am Ziel
      for (let i = 0; i < 14; i++) {
        const w = add(this.add.rectangle(Phaser.Math.Between(4, 476), Phaser.Math.Between(150, 240), 2, 3, Phaser.Math.RND.pick([0xffd877, 0x9fd3ff])).setDepth(-900));
        blink(w, Phaser.Math.Between(1500, 4000), Phaser.Math.Between(0, 3000), 0);
      }
      const tower = map.solids.find((b) => b.look === 'tower');
      if (tower) blink(add(this.add.circle(tower.x + tower.w - 6, tower.y - 15, 2, 0xff4a4a).setDepth(-900)), 700);
      const top = map.solids.find((b) => b.y === map.goal.y + map.goal.h);
      if (top) {
        for (let k = 0; k < 4; k++) {
          const beam = add(this.add.triangle(top.x + 22, top.y - 41, 0, 0, -18 + k * 12, 40, -10 + k * 12, 40, [0xff5fb0, 0x7ff4ff, 0xffd877, 0x8aff7a][k], 0.18).setOrigin(0, 0).setDepth(-890));
          blink(beam, 350 + k * 90, k * 120, 0.02);
        }
      }
    } else if (map.id === 'spuk') {
      // Kerzen flackern, ein Geist schwebt durch die Halle
      const ch = map.solids.find((b) => b.look === 'chandelier');
      if (ch) for (const cx of [ch.x + 1, ch.x + ch.w - 3]) blink(add(this.add.rectangle(cx + 0.5, ch.y - 6, 2, 2, 0xffd25e).setDepth(-900)), 120, Phaser.Math.Between(0, 200), 0.4);
      const ghost = add(this.add.image(-20, 110, ensureTex(this, 'pc_ghost', ghostPix)).setAlpha(0.45).setDepth(-880));
      this.tweens.add({ targets: ghost, x: 500, duration: 16000, repeat: -1, repeatDelay: 4000 });
      this.tweens.add({ targets: ghost, y: 96, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.tweens.add({ targets: ghost, alpha: 0.15, duration: 2100, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  /** Textur eines Teils (Plattform/Planke je nach Karte) */
  private partTex(type: PartType) {
    return SKINNED.includes(type) ? ensureTex(this, `pc_${type}_${this.map.id}`, () => partPix(type, this.map.id)) : ensureTex(this, `pc_${type}`, () => partPix(type));
  }

  private flash(text: string) {
    this.banner.setText(text).setData('flash', true).setData('flashAt', Date.now()).setScale(1).setAlpha(1);
    this.tweens.killTweensOf(this.banner);
    this.tweens.add({
      targets: this.banner,
      alpha: 0,
      delay: 900,
      duration: 400,
      onComplete: () => this.banner.setText('').setAlpha(1).setData('flash', false),
    });
  }

  private buildParts(st: ParcoursState) {
    this.partsRev = st.partsRev;
    const alive = new Set(st.parts.map((p) => p.id));
    for (const [id, v] of this.partViews) {
      if (alive.has(id)) continue;
      v.img.destroy();
      v.frame.destroy();
      v.arrow?.destroy();
      this.partViews.delete(id);
    }
    for (const p of st.parts) {
      if (this.partViews.has(p.id)) continue;
      const r = partRect(p, this.localT());
      const color = P.COLORS[st.colors[p.owner] ?? 0];
      const img = this.add.image(r.x + r.w / 2, r.y + r.h / 2, this.partTex(p.type)).setAngle(spriteAngle(p)).setDepth(10);
      const frame = this.add.rectangle(r.x + r.w / 2, r.y + r.h / 2, r.w + 3, r.h + 3).setStrokeStyle(1, color, 0.9).setDepth(9);
      const view: PartView = { part: p, img, frame };
      if (p.type === 'mover') view.arrow = txt(this, r.x + r.w / 2, r.y - 1, p.rot % 2 ? '↕' : '↔', { color: hex(color) }).setOrigin(0.5, 1).setDepth(11).setScale(0.75);
      this.partViews.set(p.id, view);
      img.setScale(0.2);
      this.tweens.add({ targets: img, scale: 1, duration: 260, ease: 'Back.out' });
    }
  }

  private syncGhosts(st: ParcoursState) {
    const want = st.sub === 'build' ? Object.entries(st.builders).filter(([, b]) => b.stage === 'place' && b.pick) : [];
    const ids = new Set(want.map(([id]) => id));
    for (const [id, g] of this.ghosts) {
      if (!ids.has(id)) {
        g.root.destroy();
        this.ghosts.delete(id);
      }
    }
    for (const [id, b] of want) {
      const type = b.pick!;
      let g = this.ghosts.get(id);
      if (g && (g.type !== type || g.rot !== b.rot)) {
        g.root.destroy();
        this.ghosts.delete(id);
        g = undefined;
      }
      const color = P.COLORS[st.colors[id] ?? 0];
      if (!g) {
        const { w, h } = partSize(type, b.rot);
        const img = this.add.image(0, 0, this.partTex(type)).setAngle(spriteAngle({ type, rot: b.rot })).setAlpha(0.75);
        const frame = this.add.rectangle(0, 0, w + 4, h + 4).setStrokeStyle(1, color, 1);
        const name = txt(this, 0, -h / 2 - 12, short(id).slice(0, 6), { color: hex(color) });
        const parts: Phaser.GameObjects.GameObject[] = [frame, img, name];
        if (type === 'mover') {
          const R = P.MOVER_RANGE;
          const track = b.rot % 2 ? this.add.rectangle(0, 0, 2, h + 2 * R, color, 0.35) : this.add.rectangle(0, 0, w + 2 * R, 2, color, 0.35);
          parts.unshift(track);
        }
        if (type === 'bomb') parts.unshift(this.add.circle(0, 0, P.BOMB_R, 0xe0503f, 0.18).setStrokeStyle(1, 0xe0503f, 0.6));
        if (type === 'fan') {
          const z = fanZone({ id: 0, type, x: 0, y: 0, rot: b.rot, owner: '' });
          parts.unshift(this.add.rectangle(z.x + z.w / 2, z.y + z.h / 2, z.w, z.h, 0xffffff, 0.2));
        }
        if (type === 'cannon') {
          const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][b.rot % 4];
          for (let k = 1; k <= 4; k++) parts.unshift(this.add.circle(dx * (6 + k * 10), dy * (6 + k * 8), 1, 0x33333d, 0.6));
        }
        const root = this.add.container(b.gx, b.gy, parts).setDepth(600);
        g = { root, img, frame, type, rot: b.rot };
        this.ghosts.set(id, g);
      }
      g.root.setPosition(b.gx, b.gy);
      g.img.setTint(b.ok ? 0xffffff : 0xff6a5a);
      g.frame.setStrokeStyle(1, b.ok ? color : 0xff3b30, 1);
      g.root.setAlpha(b.ok ? 1 : 0.6 + Math.sin(this.time.now / 90) * 0.2);
    }
  }

  private syncRunners(st: ParcoursState) {
    const show = st.sub === 'countdown' || st.sub === 'run' || st.sub === 'score';
    for (const [id, v] of this.runners) {
      if (!show || !st.runners[id]) {
        v.root.destroy();
        this.runners.delete(id);
      }
    }
    if (!show) return;
    for (const [id, r] of Object.entries(st.runners)) {
      let v = this.runners.get(id);
      const pl = playerById(id);
      if (!pl) continue;
      if (!v) {
        const color = P.COLORS[st.colors[id] ?? 0];
        const img = avatarSprite(this, pl.look).setScale(0.75);
        const mark = this.add.triangle(0, -25, 0, 0, 6, 0, 3, 4, color).setStrokeStyle(1, 0x2d1b12);
        // Namen kommen aus NameTags (verteilt sich selbst, bei Gedränge Initiale + Farbpunkt)
        const root = this.add.container(r.x, r.y, [img, mark]).setDepth(500);
        v = { root, img, x: r.x, y: r.y, st: r.st };
        this.runners.set(id, v);
      }
      if (st.sub === 'countdown') {
        v.x = r.x;
        v.y = r.y;
      }
      if (r.st !== v.st) {
        v.st = r.st;
        if (r.st === 'dead') {
          this.tweens.add({ targets: v.root, alpha: 0, angle: 180, duration: 500 });
          if (!r.by && !r.zzz && !r.quit && r.y > 240) {
            // abgestürzt: ins Wasser, in die Baugrube, durch die Dielen …
            const fx = this.map.fallFx;
            sfx(fx === 'splash' ? 'splash' : 'whoosh', { x: r.x, pitch: fx === 'shadow' ? 0.7 : 1 });
            if (fx === 'dust') sfx('bonk', { x: r.x, delay: 0.15, vol: 0.7 });
            this.juice.burst(r.x, Math.min(r.y, 256), FALL_BURST[fx], 12);
          }
        }
        if (r.st === 'goal') this.tweens.add({ targets: v.img, scale: 0.9, yoyo: true, duration: 180, repeat: 2 });
      }
      // Sprung: vom Boden abgehoben
      const was = this.ground.get(id);
      if (st.sub === 'run' && r.st === 'run' && was && !r.ground) sfx('jump', { x: r.x, vol: 0.45, pitch: 1.1 });
      this.ground.set(id, r.ground);
      if (r.st === 'run') v.root.setAlpha(r.away ? 0.4 : 1).setAngle(0); // away = Verbindung weg (eingefroren)
    }
  }

  private syncNuts(st: ParcoursState) {
    const alive = new Set(st.nuts.map((n) => n.id));
    for (const [id, img] of this.nuts) {
      if (!alive.has(id)) {
        img.destroy();
        this.nuts.delete(id);
      }
    }
    for (const n of st.nuts) {
      let img = this.nuts.get(n.id);
      if (!img) {
        img = this.add.image(n.x, n.y, ensureTex(this, 'pc_ball', cannonballPix)).setDepth(520);
        this.nuts.set(n.id, img);
      }
      img.setPosition(n.x, n.y).setAngle((n.x + n.y) * 8);
    }
  }

  private playFx(st: ParcoursState) {
    for (const f of st.fx) {
      if (f.seq <= this.fxSeq) continue;
      this.fxSeq = f.seq;
      if (f.kind === 'boom') {
        const c = this.add.circle(f.x, f.y, 6, 0xffb03a, 0.9).setDepth(900);
        this.tweens.add({ targets: c, scale: P.BOMB_R / 6 + 0.5, alpha: 0, duration: 450, onComplete: () => c.destroy() });
        this.juice.shake(3);
        this.juice.burst(f.x, f.y, 'fire', 18);
        this.juice.burst(f.x, f.y, 'smoke', 8);
        sfx('boom', { x: f.x });
      } else if (f.kind === 'ko') {
        const t = txt(this, f.x, f.y - 26, 'KO!', { color: '#ff6a5a' }).setDepth(900);
        this.tweens.add({ targets: t, y: t.y - 12, alpha: 0, duration: 900, onComplete: () => t.destroy() });
        const splash = this.add.circle(f.x, f.y - 6, 4, 0xffffff, 0.8).setDepth(899);
        this.tweens.add({ targets: splash, scale: 3, alpha: 0, duration: 400, onComplete: () => splash.destroy() });
        // Falle hat zugeschnappt
        sfx('ko', { x: f.x });
        sfx('bonk', { x: f.x, delay: 0.04 });
        this.juice.burst(f.x, f.y - 8, 'puff', 8);
        this.juice.hitStop(60);
        this.juice.shake(1);
      } else if (f.kind === 'goal') {
        sfx('coin', { x: f.x });
        sfx('cheer', { x: f.x, vol: 0.6, delay: 0.1 });
        this.juice.burst(f.x, f.y - 20, 'confetti', 20);
        const t = txt(this, f.x, f.y - 30, this.map.cheer.toUpperCase(), { color: GOLD }).setDepth(900);
        this.tweens.add({ targets: t, y: t.y - 14, alpha: 0, duration: 1100, onComplete: () => t.destroy() });
      } else if (f.kind === 'place') {
        sfx('pop', { x: f.x, pitch: 0.8 });
        const c = this.add.circle(f.x, f.y, 4, 0xffffff, 0.6).setDepth(899);

        this.tweens.add({ targets: c, scale: 3, alpha: 0, duration: 300, onComplete: () => c.destroy() });
      }
    }
  }

  private drawHud(st: ParcoursState) {
    const ids = Object.keys(st.points);
    // Kein Zeitlimit beim Bauen/Laufen – nur wer lange nichts tut, bekommt einen AFK-Hinweis (mit Restzeit)
    const afk =
      st.sub === 'build'
        ? Object.entries(st.builders).filter(([, b]) => b.stage !== 'done' && b.afk > 0).map(([id, b]) => [id, b.afk] as const)
        : st.sub === 'run'
          ? Object.entries(st.runners).filter(([, r]) => r.st === 'run' && r.afk > 0).map(([id, r]) => [id, r.afk] as const)
          : [];
    const afkText = afk.length ? ` ZZZ ${short(afk[0][0]).slice(0, 6)} ${Math.ceil(afk[0][1] / 1000)}s` : '';
    const key = JSON.stringify([st.sub, st.round, afkText, st.points, ids.map((id) => st.builders[id]?.stage)]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    this.hud.add(panel(this, 0, 0, WORLD.W, 24));
    const phase = { intro: 'GLEICH GEHT’S LOS', build: 'BAUEN', countdown: 'BEREIT', run: 'LAUFEN', score: 'WERTUNG', over: 'ENDE' }[st.sub];
    this.hud.add(ink(this, 8, 8, `R${Math.max(1, st.round)}/${st.rounds} ${phase}`, { origin: [0, 0] }));
    if (afkText) {
      // eigener kleiner Kasten unter der Kopfzeile (überdeckt nichts Wichtiges)
      const t = ink(this, 8, 29, afkText.trim(), { origin: [0, 0], color: '#a8342a' });
      const w = Math.ceil(t.width) + 10;
      this.hud.add(panel(this, 3, 25, w, 17));
      this.hud.add(t);
    }
    // Punkte rechts: Farbpunkt + Kurzname + Punkte, darunter ein dünner Balken bis zur Zielpunktzahl
    const sorted = [...ids].sort((a, b) => st.points[b] - st.points[a]);
    const slot = Math.min(60, 250 / Math.max(1, sorted.length));
    let x = WORLD.W - 8 - slot * sorted.length;
    for (const id of sorted) {
      const color = P.COLORS[st.colors[id] ?? 0];
      const b = st.builders[id];
      const done = st.sub === 'build' && b?.stage === 'done';
      this.hud.add(this.add.rectangle(x + 3, 12, 6, 6, color).setStrokeStyle(1, 0x2d1b12).setAlpha(st.sub === 'build' && !done ? 0.5 : 1));
      const label = slot >= 48 ? `${short(id).slice(0, 3)} ${st.points[id]}` : `${st.points[id]}`;
      this.hud.add(ink(this, x + 9, 8, label, { origin: [0, 0] }));
      const bw = Math.floor(slot - 8);
      this.hud.add(this.add.rectangle(x, 18, bw, 2, 0x5e3518, 0.25).setOrigin(0, 0.5));
      this.hud.add(this.add.rectangle(x, 18, Math.max(1, Math.round(bw * Math.min(1, st.points[id] / st.target))), 2, color).setOrigin(0, 0.5).setVisible(st.points[id] > 0));
      x += slot;
    }
  }

  private drawOverlay(st: ParcoursState) {
    const scoring = st.sub === 'score' || st.sub === 'over';
    const key = st.sub === 'intro' ? 'intro' : scoring ? `score-${st.round}` : st.sub === 'build' ? `build-${st.round}` : '';
    if (key === this.overlayKey) {
      // Wertung → Endstand: Tabelle bleibt stehen, nur der Kopf wechselt
      if (st.sub === 'over' && this.board.root.getData('sub') !== 'over') {
        this.board.root.setData('sub', 'over');
        this.board.final(st);
      }
      return;
    }
    this.overlayKey = key;
    this.overlay.removeAll(true);
    if (!scoring) this.board.clear();
    if (st.sub === 'intro') {
      const map = this.map;
      this.overlay.add(panel(this, 80, 46, 320, 118));
      this.overlay.add(ink(this, WORLD.W / 2, 56, 'FALLEN-PARCOURS', { size: 16, color: '#a8342a' }));
      this.overlay.add(ink(this, WORLD.W / 2, 76, `Karte: ${map.name}`, { color: '#7a5a3a' }));
      // Text-Diät: Ablauf als Piktogramme + Fakten; Start und Ziel zeigen Schilder direkt im Bild
      const facts = [['🧱', '1. bauen'], ['🏃', '2. laufen'], ['🏆', `${st.target} Punkte`], ['✅', 'alle im Ziel = 0'], ['❌', 'keiner = 0']] as const;
      this.overlay.add(introFacts(this, 'parcours', WORLD.W / 2, 88, facts, { maxW: 306 }).objs);
      this.overlay.add(hintSign(this, map.spawn.x + 14, map.spawn.y - 30, ['🏃', 'START']));
      this.overlay.add(hintSign(this, map.goal.x + map.goal.w / 2, map.goal.y - 12, ['🏁', 'ZIEL']));
      return;
    }
    if (st.sub === 'build' && st.round === 1) {
      const hint = ink(this, WORLD.W / 2, 232, '📱 Teil wählen → 🧱 einbauen', { color: INK });
      const bg = this.add.rectangle(WORLD.W / 2, 236, 340, 14, 0xfff4d6, 0.85).setStrokeStyle(1, 0x5e3518);
      this.overlay.add([bg, hint]);
      return;
    }
    if (scoring && st.last) {
      this.board.root.setData('sub', st.sub);
      this.board.show(st, st.sub === 'score');
    }
  }
}
