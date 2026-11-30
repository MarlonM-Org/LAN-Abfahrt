import Phaser from 'phaser';
import type { GameState, TttAttack, TttBody, TttState } from '../../shared/types';
import { ROOMS, TTT, TTT_ROLES } from '../../shared/games';
import { lightSwitch, roomRect } from '../../shared/house';
import { WORLD } from '../../shared/flunky';
import { bananaPeel, candlestick, corkPistol, detectiveHat, dizzy, medkit, silhouette } from '../art/ttt';
import type { Pix } from '../art/pix';
import { FIREPLACE, addHouse, type HouseFx } from './house';
import { bus, getState, playerById } from './store';
import { figure, playAvatar } from './textures';
import { BLUE_INK, Countdown, GOLD, GREEN_INK, INK, NameTags, RED_INK, ensureTex, ink, nameTag, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { pcol } from './playerColor';
import { Darkness } from './darkness';

/** Figuren stehen mit den Füßen etwas unter dem Server-Punkt (der ist Körpermitte) */
const FOOT = 8;

interface Fig {
  c: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  pips: Phaser.GameObjects.Graphics;
  held: Phaser.GameObjects.Image;
  stars: Phaser.GameObjects.Image;
  x: number;
  y: number;
  hp: number;
  name: string;
}

/** Stromausfall: Farbe der Dunkelheit */
const DARK = 0x05060f;

/** Umriss im Dunkeln: für alle gleich (das echte Shirt würde verraten, wer da läuft) */
interface ShadowFig {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dir: 1 | -1;
  moving: boolean;
}

/** Waffen-IDs historisch: `pistol` = Korkenpistole, `coconut` = Kerzenleuchter */
const ITEM_TEX: Record<string, () => Pix> = { pistol: corkPistol, coconut: candlestick, medkit };
const FEED_COLORS = { info: INK, radio: BLUE_INK, clue: '#7a3fa0', alert: RED_INK };

export class TttScene extends Phaser.Scene {
  private figs = new Map<string, Fig>();
  private items = new Map<number, Phaser.GameObjects.Image>();
  private bodies = new Map<string, Phaser.GameObjects.Container>();
  private juice!: Juice;
  private tags!: NameTags;
  private bodyRole = new Map<string, string | null>();
  private overlay!: Phaser.GameObjects.Container;
  private hud!: Phaser.GameObjects.Container;
  private feedText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private countdown = new Countdown();
  private latest: TttState | null = null;
  private round = 0;
  private phaseKey = '';
  private hudKey = '';
  private lastAttack = 0;
  private lastTrap = 0;
  private lastFeed = 0;
  private dark!: Darkness;
  private house!: HouseFx;
  private switchG!: Phaser.GameObjects.Graphics;
  private darkLabels: Phaser.GameObjects.Text[] = [];
  /** Helligkeit pro Raum (0 = dunkel, 1 = Licht), weich überblendet */
  private lightLvl: number[] = [];
  private roomLit: boolean[] = [];
  private shadows: ShadowFig[] = [];
  private darkBodies = new Map<string, Phaser.GameObjects.Container>();

  constructor() {
    super('ttt');
  }

  create() {
    this.juice = new Juice(this, { depth: 1450 });
    this.tags = new NameTags(this, 1300);
    this.figs.clear();
    this.items.clear();
    this.bodies.clear();
    this.bodyRole.clear();
    this.latest = null;
    this.round = 0;
    this.phaseKey = '';
    this.hudKey = '';
    const st = getState();
    // Alte Effekte nicht noch einmal abspielen, wenn die Szene mitten im Spiel startet
    const t = st?.mini?.kind === 'ttt' ? st.mini.state : null;
    this.lastAttack = t?.attacks.at(-1)?.seq ?? 0;
    this.lastTrap = t?.traps.at(-1)?.seq ?? 0;
    this.lastFeed = 0;
    this.shadows = [];
    this.darkBodies.clear();
    this.roomLit = t?.lights ? [...t.lights] : ROOMS.map(() => true);
    this.lightLvl = this.roomLit.map((l) => (l ? 1 : 0));

    // Herrenhaus bei Gewitternacht: Abendstimmung mit Lichtkreisen, Regen, ab und zu ein Blitz
    this.house = addHouse(this, { ySort: true, labelDepth: 5, juice: this.juice, fxDepth: 900, night: { color: 0x1a1840, alpha: 0.3 } });
    // Stromausfall: dunkle Räume liegen unter einer Decke, beleuchtete werden herausradiert
    this.dark = new Darkness(this, 950);
    this.switchG = this.add.graphics().setDepth(965);
    this.darkLabels = ROOMS.map((room, i) => {
      const r = roomRect(i);
      return txt(this, r.x + r.w / 2, r.y + 6, `${room.name.toUpperCase()} · DUNKEL`, { color: '#8f86b8', shadow: false }).setDepth(955).setAlpha(0);
    });

    panel(this, 0, 0, WORLD.W, 34).setDepth(1000);
    this.hud = this.add.container(0, 0).setDepth(1001);
    this.timerText = ink(this, WORLD.W - 10, 6, '', { origin: [1, 0] }).setDepth(1002);
    this.feedText = ink(this, WORLD.W / 2, 20, '', { origin: [0.5, 0] }).setDepth(1002);
    this.overlay = this.add.container(0, 0).setDepth(2000);

    const onState = (s: GameState) => this.onState(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    if (st) this.onState(st);
  }

  update(_t: number, dms: number) {
    const sec = this.countdown.seconds;
    this.timerText.setText(sec > 0 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '');
    const t = this.latest;
    if (!t) return;
    this.updateDarkness(dms);
    this.updateShadows();
    const specs: { id: string; x: number; y: number; name: string; color: string }[] = [];
    for (const [id, f] of this.figs) {
      const p = t.players[id];
      if (!p) continue;
      f.x += (p.x - f.x) * 0.35;
      f.y += (p.y - f.y) * 0.35;
      f.img.setFlipX(p.dir < 0);
      playAvatar(f.img, p.stunned ? 'hit' : p.moving ? 'walk' : 'idle');
      f.img.setAngle(p.stunned ? Math.sin(this.time.now / 60) * 12 : 0);
      f.c.setPosition(Math.round(f.x), Math.round(f.y + FOOT)).setDepth(f.y + FOOT);
      if (f.c.visible) specs.push({ id, x: Math.round(f.x), y: Math.round(f.y + FOOT) - 45, name: f.name, color: pcol(id).hex });
    }
    this.tags.update(specs);
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'ttt') return;
    const t = s.mini.state;
    this.latest = t;
    if (t.round !== this.round) this.newRound(t);
    const key = `${t.sub}-${t.round}`;
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.countdown.set(t.endsIn);
      this.renderOverlay(t);
    }
    this.syncLights(t);
    this.syncFigures(t);
    this.syncShadows(t);
    this.syncItems(t);
    this.syncBodies(t);
    this.syncDarkBodies(t);
    this.playEffects(t);
    this.renderHud(t);
  }

  private newRound(t: TttState) {
    this.round = t.round;
    for (const f of this.figs.values()) f.c.destroy();
    this.figs.clear();
    for (const i of this.items.values()) i.destroy();
    this.items.clear();
    for (const b of this.bodies.values()) b.destroy();
    this.bodies.clear();
    this.bodyRole.clear();
    for (const sh of this.shadows) sh.img.destroy();
    this.shadows = [];
    for (const b of this.darkBodies.values()) b.destroy();
    this.darkBodies.clear();
    this.roomLit = [...t.lights];
    this.lightLvl = this.roomLit.map((l) => (l ? 1 : 0));
    this.lastAttack = t.attacks.at(-1)?.seq ?? 0;
    this.lastTrap = t.traps.at(-1)?.seq ?? 0;
  }

  private syncFigures(t: TttState) {
    for (const [id, p] of Object.entries(t.players)) {
      let f = this.figs.get(id);
      if (!f) {
        const pl = playerById(id);
        if (!pl) continue;
        const c = figure(this, pl.look, p.x, p.y + FOOT);
        const img = c.getData('img') as Phaser.GameObjects.Image;
        if (id === t.detective) c.add(this.add.image(0, -21, ensureTex(this, 'ttt_hat', detectiveHat)).setOrigin(0.5, 1));
        const pips = this.add.graphics();
        const held = this.add.image(7, -9, ensureTex(this, 'ttt_pistol', corkPistol)).setVisible(false);
        const stars = this.add.image(0, -30, ensureTex(this, 'ttt_dizzy', dizzy)).setVisible(false);
        c.add([held, pips, stars]);
        f = { c, img, pips, held, stars, x: p.x, y: p.y, hp: -1, name: tagName(pl.name) };
        this.figs.set(id, f);
      }
      f.c.setVisible(true);
      if (f.hp !== p.hp) {
        if (f.hp > p.hp && f.hp !== -1) this.flash(f);
        f.hp = p.hp;
        f.pips.clear();
        for (let k = 0; k < TTT.HP; k++) {
          f.pips.fillStyle(0x2d1b12).fillRect(-7 + k * 5, -33, 4, 4);
          f.pips.fillStyle(k < p.hp ? 0xe0503f : 0x6e6a62).fillRect(-6 + k * 5, -32, 2, 2);
        }
      }
      if (p.weapon) {
        f.held.setTexture(ensureTex(this, `ttt_${p.weapon}`, ITEM_TEX[p.weapon])).setVisible(true);
        f.held.setFlipX(p.dir < 0).setX(p.dir * 8);
      } else {
        f.held.setVisible(false);
      }
      f.stars.setVisible(p.stunned);
    }
    for (const [id, f] of this.figs) {
      if (t.players[id]) continue;
      if (!t.alive[id]) {
        f.c.destroy();
        this.figs.delete(id);
      } else {
        // Tarnumhang oder dunkler Raum: einfach weg (im Dunkeln läuft stattdessen ein Umriss)
        f.c.setVisible(false);
        f.hp = -1;
      }
    }
  }

  // ---------------------------------------------------------------- Stromausfall

  private syncLights(t: TttState) {
    t.lights.forEach((on, i) => {
      if (this.roomLit[i] === on) return;
      const r = roomRect(i);
      if (on) {
        sfx('tick', { x: r.x + r.w / 2, pitch: 1.4 });
      } else {
        sfx('crack', { x: r.x + r.w / 2, vol: 0.4, pitch: 0.5 });
        sfx('powerup', { vol: 0.3, pitch: 0.4, delay: 0.05 });
      }
    });
    this.roomLit = [...t.lights];
    this.drawSwitches();
  }

  private drawSwitches() {
    const g = this.switchG.clear();
    this.roomLit.forEach((on, i) => {
      const s = lightSwitch(i);
      // Schalterplatte mit Kippe (oben = an); im Dunkeln leuchtet ein Punkt, damit man ihn findet
      g.fillStyle(0x2d1b12).fillRect(s.x - 3, s.y - 4, 7, 9);
      g.fillStyle(0xf3ead2).fillRect(s.x - 2, s.y - 3, 5, 7);
      g.fillStyle(0x8a7a5e).fillRect(s.x - 1, on ? s.y - 2 : s.y + 1, 3, 2);
      if (!on) g.fillStyle(0xffd25e, 1).fillRect(s.x + 3, s.y - 4, 2, 2);
    });
  }

  private updateDarkness(dms: number) {
    const k = Math.min(1, dms / 250);
    const eraser = this.dark.begin(DARK, 0.9);
    this.roomLit.forEach((on, i) => {
      this.lightLvl[i] += ((on ? 1 : 0) - this.lightLvl[i]) * k;
      const lvl = this.lightLvl[i];
      this.house.setRoomLight(i, lvl);
      const r = roomRect(i);
      if (lvl > 0.01) eraser.fillStyle(0xffffff, Math.min(1, lvl)).fillRect(r.x, r.y, r.w, r.h);
      // Blitz: dunkle Räume flackern kurz auf (zeigt nur Möbel – wer im Dunkeln ist, bleibt ein Umriss)
      const fl = this.house.flash * (1 - lvl);
      if (fl > 0.01) eraser.fillStyle(0xffffff, 0.55 * fl).fillRect(r.x, r.y, r.w, r.h);
      this.darkLabels[i]?.setAlpha(0.6 * (1 - lvl));
    });
    // Das Kaminfeuer braucht keinen Strom: auch im dunklen Wohnzimmer glimmt es
    const fireDark = 1 - (this.lightLvl[FIREPLACE.room] ?? 1);
    if (fireDark > 0.01) {
      const flick = 0.85 + Math.sin(this.time.now / 70) * 0.08 + Math.sin(this.time.now / 23) * 0.05;
      eraser.fillStyle(0xffffff, 0.3 * fireDark * flick).fillEllipse(FIREPLACE.x, FIREPLACE.y + 6, 60, 40);
      eraser.fillStyle(0xffffff, 0.35 * fireDark * flick).fillEllipse(FIREPLACE.x, FIREPLACE.y + 2, 34, 24);
    }
    this.dark.end();
    // Blinkender Punkt am Schalter dunkler Räume
    this.switchG.setAlpha(0.85 + Math.sin(this.time.now / 180) * 0.15);
  }

  /** Umrisse kommen ohne ID: neue Positionen dem nächstgelegenen alten Umriss zuordnen (nur fürs weiche Gleiten) */
  private syncShadows(t: TttState) {
    const free = [...this.shadows];
    const next: ShadowFig[] = [];
    for (const s of t.shadows) {
      let best = -1;
      let bestD = 40;
      free.forEach((f, i) => {
        const d = Math.hypot(f.tx - s.x, f.ty - s.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      let f: ShadowFig;
      if (best >= 0) f = free.splice(best, 1)[0];
      else f = this.makeShadow(s.x, s.y);
      f.tx = s.x;
      f.ty = s.y;
      f.dir = s.dir;
      f.moving = s.moving;
      next.push(f);
    }
    for (const f of free) f.img.destroy();
    this.shadows = next;
  }

  private makeShadow(x: number, y: number): ShadowFig {
    const img = this.add.image(x, y + FOOT, ensureTex(this, 'ttt_shadow', silhouette)).setOrigin(0.5, 1);
    return { img, x, y, tx: x, ty: y, dir: 1, moving: false };
  }

  private updateShadows() {
    const now = this.time.now;
    for (const f of this.shadows) {
      f.x += (f.tx - f.x) * 0.35;
      f.y += (f.ty - f.y) * 0.35;
      // Kein Lauf-Sprite – beim Gehen nur leicht wippen
      const bob = f.moving ? Math.abs(Math.sin(now / 90 + f.tx)) * 1.5 : 0;
      f.img.setFlipX(f.dir < 0).setPosition(Math.round(f.x), Math.round(f.y + FOOT - bob)).setDepth(958 + f.y / 1000);
    }
  }

  private syncDarkBodies(t: TttState) {
    const keep = new Set<string>();
    for (const b of t.darkBodies) {
      const key = `${b.x},${b.y}`;
      keep.add(key);
      if (this.darkBodies.has(key)) continue;
      const c = this.add.container(b.x, b.y + 4).setDepth(957);
      c.add(this.add.image(0, -4, ensureTex(this, 'ttt_shadow', silhouette)).setAngle(90));
      const q = txt(this, 0, -16, '?', { color: '#8f86b8', shadow: false });
      this.tweens.add({ targets: q, y: -19, duration: 700, yoyo: true, repeat: -1 });
      c.add(q);
      this.darkBodies.set(key, c);
    }
    for (const [key, c] of this.darkBodies) {
      if (keep.has(key)) continue;
      c.destroy();
      this.darkBodies.delete(key);
    }
  }

  private flash(f: Fig) {
    f.img.setTintFill(0xffffff);
    this.time.delayedCall(90, () => f.img.clearTint());
  }

  private syncItems(t: TttState) {
    const alive = new Set(t.items.map((i) => i.id));
    for (const [id, img] of this.items) {
      if (alive.has(id)) continue;
      this.tweens.add({ targets: img, y: img.y - 8, alpha: 0, duration: 250, onComplete: () => img.destroy() });
      this.items.delete(id);
    }
    for (const it of t.items) {
      if (this.items.has(it.id)) continue;
      const img = this.add.image(it.x, it.y + 3, ensureTex(this, `ttt_${it.kind}`, ITEM_TEX[it.kind])).setDepth(it.y);
      this.tweens.add({ targets: img, y: it.y + 1, duration: 600 + (it.id % 5) * 80, yoyo: true, repeat: -1 });
      this.items.set(it.id, img);
    }
  }

  private syncBodies(t: TttState) {
    for (const b of t.bodies) {
      if (this.bodies.has(b.id) && this.bodyRole.get(b.id) === b.role) continue;
      // Leiche gefunden (Rolle aufgedeckt): dumpfer Gong
      if (this.bodies.has(b.id) && b.role) sfx('drumroll', { x: b.x, vol: 0.6 });
      this.bodies.get(b.id)?.destroy();
      this.bodies.set(b.id, this.makeBody(b));
      this.bodyRole.set(b.id, b.role);
    }
  }

  private makeBody(b: TttBody) {
    const pl = playerById(b.id);
    const c = this.add.container(b.x, b.y + 4).setDepth(b.y - 2);
    if (pl) {
      const f = figure(this, pl.look, 0, 0);
      const img = f.getData('img') as Phaser.GameObjects.Image;
      img.setAngle(90).setTint(0xb0b0b0).setOrigin(0.5, 0.5).setY(-4);
      c.add(f);
      c.add(this.add.image(0, -14, ensureTex(this, 'ttt_dizzy', dizzy)));
    }
    if (b.role) {
      const role = TTT_ROLES[b.role];
      c.add(nameTag(this, 0, 6, role.name, role.color));
    } else {
      const q = txt(this, 0, -26, '?', { color: GOLD });
      this.tweens.add({ targets: q, y: -29, duration: 500, yoyo: true, repeat: -1 });
      c.add(q);
    }
    return c;
  }

  // ---------------------------------------------------------------- Effekte

  private playEffects(t: TttState) {
    for (const a of t.attacks) {
      if (a.seq <= this.lastAttack) continue;
      this.lastAttack = a.seq;
      this.attackFx(a);
    }
    for (const tr of t.traps) {
      if (tr.seq <= this.lastTrap) continue;
      this.lastTrap = tr.seq;
      const peel = this.add.image(tr.x, tr.y + 4, ensureTex(this, 'ttt_banana', bananaPeel)).setDepth(tr.y);
      this.tweens.add({ targets: peel, alpha: 0, delay: 1500, duration: 600, onComplete: () => peel.destroy() });
      this.pop(tr.x, tr.y - 22, 'Ausgerutscht!', GOLD);
      sfx('whoosh', { x: tr.x, pitch: 1.5 });
      sfx('bonk', { x: tr.x, delay: 0.15 });
    }
  }

  private attackFx(a: TttAttack) {
    if (a.dark) {
      // Im Dunkeln: kein Schwung, kein Flug, kein Täter – nur ein dumpfes BONK am Einschlag
      sfx('bonk', { x: a.x2, pitch: 0.8 });
      this.pop(a.x2, a.y2 - 22, 'BONK!', '#c9c3ff');
      return;
    }
    const y1 = a.y1 - 4;
    const y2 = a.y2 - 4;
    if (a.kind === 'noodle') {
      // Nudelholz: Holzrolle mit dunklen Griffen
      const ang = Math.atan2(y2 - y1, a.x2 - a.x1);
      const g = this.add.graphics().setDepth(Math.max(a.y1, a.y2) + 20);
      g.lineStyle(4, 0x2d1b12).lineBetween(0, 0, 16, 0);
      g.lineStyle(2, 0x8d5629).lineBetween(0, 0, 16, 0);
      g.lineStyle(2, 0xe0b070).lineBetween(4, 0, 12, 0);
      g.setPosition(a.x1, y1).setRotation(ang - 0.9);
      this.tweens.add({ targets: g, rotation: ang + 0.9, duration: 140, onComplete: () => this.tweens.add({ targets: g, alpha: 0, duration: 120, onComplete: () => g.destroy() }) });
      sfx('whoosh', { x: a.x1, vol: 0.5 });
      if (a.target) sfx(a.ko ? 'hitHard' : 'bonk', { x: a.x2, delay: 0.1 });
      if (a.target) this.pop(a.x2, y2 - 18, a.ko ? 'K.O.!' : 'BONK!', a.ko ? '#ff6b5e' : '#fff4d6');
    } else if (a.kind === 'pistol') {
      const d = Math.hypot(a.x2 - a.x1, y2 - y1);
      sfx('shoot', { x: a.x1, pitch: 1.3, vol: 0.6 });
      if (a.target) sfx('pop', { x: a.x2, vol: 0.7, delay: Math.max(80, d * 2) / 1000 });
      // Ein Korken fliegt
      const cork = this.add.rectangle(a.x1, y1, 3, 2, 0xe8c48a).setDepth(900).setStrokeStyle(1, 0x8d5629).setRotation(Math.atan2(y2 - y1, a.x2 - a.x1));
      this.tweens.add({ targets: cork, x: a.x2, y: y2, duration: Math.max(80, d * 2), onComplete: () => cork.destroy() });
      this.time.delayedCall(Math.max(80, d * 2), () => {
        const splash = this.add.circle(a.x2, y2, 3, 0xfff4d6, 0.9).setDepth(900);
        this.tweens.add({ targets: splash, scale: 2.5, alpha: 0, duration: 300, onComplete: () => splash.destroy() });
        if (a.target) this.pop(a.x2, y2 - 18, a.ko ? 'K.O.!' : 'PLOPP!', a.ko ? '#ff6b5e' : '#f2dcb0');
      });
    } else {
      const nut = this.add.image(a.x1, y1, ensureTex(this, 'ttt_coconut', candlestick)).setDepth(900);
      const d = Math.hypot(a.x2 - a.x1, y2 - y1);
      sfx('throw', { x: a.x1 });
      if (a.target) sfx('bonk', { x: a.x2, pitch: 0.7, delay: Math.max(150, d * 3) / 1000 });
      this.tweens.add({ targets: nut, x: a.x2, y: y2, angle: 540, duration: Math.max(150, d * 3), onComplete: () => {
        nut.destroy();
        if (a.target) this.pop(a.x2, y2 - 18, a.ko ? 'K.O.!' : 'KLONK!', a.ko ? '#ff6b5e' : '#ffd25e');
      } });
    }
    if (a.ko) {
      // Angriff mit K.O.: kurzer Stopp, Schreck-Ton
      this.juice.shake(2);
      this.juice.hitStop(90);
      this.juice.burst(a.x2, y2 - 6, 'puff', 10);
      sfx('ko', { x: a.x2, delay: 0.12 });
    }
  }

  private pop(x: number, y: number, text: string, color: string) {
    const t = txt(this, x, y, text, { color }).setDepth(1500);
    this.tweens.add({ targets: t, y: y - 12, alpha: 0, duration: 900, delay: 200, onComplete: () => t.destroy() });
  }

  // ---------------------------------------------------------------- HUD + Karten

  private renderHud(t: TttState) {
    const aliveN = Object.values(t.alive).filter(Boolean).length;
    const total = Object.keys(t.alive).length;
    const key = JSON.stringify([t.round, aliveN, t.sub, t.feed.at(-1)?.seq]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    this.hud.add(ink(this, 10, 6, `Runde ${t.round}/${t.rounds}`, { origin: [0, 0] }));
    this.hud.add(ink(this, WORLD.W / 2, 6, `Im Spiel: ${aliveN}/${total}`, { color: GREEN_INK }));
    const f = t.feed.at(-1);
    if (f && f.seq !== this.lastFeed) {
      this.lastFeed = f.seq;
      this.feedText.setText(f.text).setColor(FEED_COLORS[f.tone]).setScale(1);
      if (this.feedText.width > 464) this.feedText.setScale(464 / this.feedText.width);
      this.tweens.add({ targets: this.feedText, alpha: { from: 0.2, to: 1 }, duration: 160, repeat: 2 });
    } else if (!f) {
      this.feedText.setText(t.sub === 'play' ? 'Stromausfall! Macht Licht – im Dunkeln sieht man nur Umrisse.' : '').setColor(INK).setScale(1);
      if (this.feedText.width > 464) this.feedText.setScale(464 / this.feedText.width);
    }
  }

  private card(title: string, sub: string, h: number, titleColor = RED_INK) {
    const y = 152 - h / 2;
    this.overlay.add(this.add.rectangle(0, 34, WORLD.W, WORLD.H - 34, 0x1a1008, 0.45).setOrigin(0));
    this.overlay.add(panel(this, 60, y, 360, h));
    const head = ink(this, WORLD.W / 2, y + 12, title, { size: 16, color: titleColor });
    // Lange Titel lieber verkleinern als umbrechen
    if (head.width > 340) head.setScale(340 / head.width);
    this.overlay.add(head);
    if (sub) this.overlay.add(ink(this, WORLD.W / 2, y + 36, sub, { wrap: 330 }));
    return y;
  }

  private renderOverlay(t: TttState) {
    this.overlay.removeAll(true);
    if (t.sub === 'roles') {
      const y = this.card(`Runde ${t.round} von ${t.rounds}`, 'Schaut heimlich aufs Handy –\ndort steht eure Rolle!', 176);
      this.overlay.add(ink(this, WORLD.W / 2, y + 62, `Unter euch: ${t.traitorCount} Verräter`, { color: RED_INK }));
      this.overlay.add(ink(this, WORLD.W / 2, y + 78, 'Stromausfall: Lichtschalter mit BENUTZEN', { color: '#7a5a3a' }));
      const det = playerById(t.detective);
      if (det) {
        const f = figure(this, det.look, WORLD.W / 2 - 60, y + 166, 2);
        f.add(this.add.image(0, -42, ensureTex(this, 'ttt_hat', detectiveHat)).setOrigin(0.5, 1).setScale(2));
        this.overlay.add(f);
        this.overlay.add(ink(this, WORLD.W / 2 + 20, y + 126, `Detektiv:\n${det.name}`, { color: BLUE_INK }));
      } else {
        this.overlay.add(ink(this, WORLD.W / 2, y + 116, 'Nudelhölzer bereit?\nKorkenpistolen liegen im Haus!', { color: '#7a5a3a' }));
      }
    } else if (t.sub === 'roundEnd' && t.last) {
      const win = t.last.winner === 'traitor';
      if (this.overlay.getData('fx') !== `end-${t.round}`) {
        this.overlay.setData('fx', `end-${t.round}`);
        sfx(win ? 'lose' : 'win');
        sfx('drumroll', { vol: 0.5 });
      }

      const y = this.card(win ? 'Die Verräter gewinnen!' : 'Die Unschuldigen gewinnen!', t.last.reason, 190, win ? RED_INK : GREEN_INK);
      this.overlay.add(ink(this, WORLD.W / 2, y + 60, t.last.traitors.length > 1 ? 'Die Verräter waren:' : 'Der Verräter war:', { color: RED_INK }));
      const n = t.last.traitors.length;
      t.last.traitors.forEach((id, i) => {
        const p = playerById(id);
        if (!p) return;
        const x = WORLD.W / 2 + (i - (n - 1) / 2) * 90;
        this.overlay.add(figure(this, p.look, x, y + 124, 2));
        this.overlay.add(nameTag(this, x, y + 128, p.name, RED_INK));
      });
      const best = Object.entries(t.last.points).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const line = best.map(([id, pts]) => `${(playerById(id)?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 6)} ${pts >= 0 ? '+' : ''}${pts}`).join('  ');
      this.overlay.add(ink(this, WORLD.W / 2, y + 160, line, { color: '#7a5a3a' }));
    } else if (t.sub === 'over') {
      const y = this.card('Endstand', '', 190);
      const order = Object.entries(t.scores).sort((a, b) => b[1] - a[1]).slice(0, 6);
      order.forEach(([id, pts], i) => {
        const p = playerById(id);
        this.overlay.add(ink(this, 120, y + 44 + i * 22, `${i + 1}. ${p?.name ?? '?'}`, { origin: [0, 0], color: i === 0 ? RED_INK : INK }));
        this.overlay.add(ink(this, 360, y + 44 + i * 22, `${pts} P`, { origin: [1, 0] }));
      });
    }
  }
}
