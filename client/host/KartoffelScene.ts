import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { KF, KF_HEAT_NAMES, KF_RING, type KfPotato, type KfState, kfSeat } from '../../shared/kartoffel';
import { FIRE_H, FIRE_W, balePix, fireFrame, kfHeartPix, mashPix, paintAcker, potatoPix, sootPix } from '../art/kartoffel';
import { glowPix } from '../art/lagerfeuer';
import { bus, getState, playerById } from './store';
import { type Figure, figure } from './textures';
import { Countdown, GOLD, background, ensureTex, fitText, nameTag, tagName, txt } from './ui';
import { pcol } from './playerColor';
import { Juice } from './juice';
import { say, spokenName } from './speech';

interface SeatView {
  id: string;
  x: number;
  y: number;
  fig: Figure;
  bale: Phaser.GameObjects.Image;
  hearts: Phaser.GameObjects.Image[];
  tag: Phaser.GameObjects.Container;
  soot: Phaser.GameObjects.Image;
  zz: Phaser.GameObjects.Text;
  alive: boolean;
  lives: number;
}

interface PotView {
  id: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  blow: Phaser.GameObjects.Text;
  seq: number;
  holder: string;
  heat: number;
  /** Laufende Flug-Animation (performance.now()-Zeiten) */
  fly: { fx: number; fy: number; tx: number; ty: number; t0: number; dur: number; h: number } | null;
  x: number;
  y: number;
  nextZisch: number;
  nextSteam: number;
}

/** Wo eine gehaltene Kartoffel schwebt (über dem Kopf, wird jongliert) */
const HOLD_DY = -40;
/** Feuer: Fußpunkt (Mitte unten) */
const FIRE_X = KF_RING.cx;
const FIRE_Y = KF_RING.cy + 8;
const FRAMES = 6;

/**
 * Heiße Kartoffel auf dem TV: Kartoffelfeuer auf dem Acker bei Abendrot. Alle sitzen auf Strohballen (Decke in der
 * Spielerfarbe) im Kreis ums Feuer, Platz 0 oben, im Uhrzeigersinn. Die Kartoffel wird über dem Kopf des Halters
 * jongliert und fliegt im Bogen von Figur zu Figur (Bogenwurf höher), wird mit der Brenndauer heißer (Farbe, Glut-Risse,
 * Dampf, Zischen) – die Lunte selbst kennt der TV nicht. BUMM: Blitz, Beben, Kartoffelbrei-Konfetti, Kleckse am Boden,
 * Ruß im Gesicht, ein Herz platzt. Ausgeschiedene werden blass.
 */
export class KartoffelScene extends Phaser.Scene {
  private juice!: Juice;
  private latest: KfState | null = null;
  private seats = new Map<string, SeatView>();
  private seatsKey = '';
  private pots = new Map<number, PotView>();
  private fire!: Phaser.GameObjects.Image;
  private fireGlow!: Phaser.GameObjects.Image;
  private hud!: Phaser.GameObjects.Text;
  private info!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Container;
  private bannerText!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private bannerBox!: Phaser.GameObjects.Rectangle;
  private lastSub = '';
  private lastBoom = 0;
  private lastRound = 0;
  private twoSaid = false;
  private nextSmoke = 0;
  private decals: Phaser.GameObjects.Image[] = [];
  private cd = new Countdown();

  constructor() {
    super('kartoffel');
  }

  create() {
    this.latest = null;
    this.seats = new Map();
    this.seatsKey = '';
    this.pots = new Map();
    this.lastSub = '';
    this.lastBoom = 0;
    this.lastRound = 0;
    this.twoSaid = false;
    this.nextSmoke = 0;
    this.decals = [];
    this.cd = new Countdown();
    this.juice = new Juice(this, { depth: 2600 });
    background(this, 'kf_acker', 480, 270, paintAcker);

    // Feuerschein (additiv) und das Feuer selbst
    this.fireGlow = this.add.image(FIRE_X, FIRE_Y - 10, ensureTex(this, 'kf_glow', () => glowPix(220, 110, 6))).setTint(0xff9a40).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.55).setDepth(-900);
    for (let f = 0; f < FRAMES; f++) ensureTex(this, `kf_fire_${f}`, () => fireFrame(f));
    this.fire = this.add.image(FIRE_X, FIRE_Y, 'kf_fire_0').setOrigin(0.5, 1).setDepth(KF_RING.cy);
    void FIRE_W;
    void FIRE_H;

    this.hud = txt(this, 8, 6, '', { size: 8, color: GOLD, origin: [0, 0] }).setDepth(2500);
    this.info = txt(this, 472, 6, '', { size: 8, origin: [1, 0] }).setDepth(2500);

    // Großes Banner oben im Himmel (verdeckt den Kreis nicht)
    this.banner = this.add.container(240, 54).setDepth(2700).setVisible(false);
    this.bannerBox = this.add.rectangle(0, 0, 200, 48, 0x2a1428, 0.9).setStrokeStyle(3, 0xffd25e);
    this.bannerText = txt(this, 0, -8, '', { size: 24, color: GOLD, origin: [0.5, 0.5] });
    this.bannerSub = txt(this, 0, 14, '', { size: 8, origin: [0.5, 0.5] });
    this.banner.add([this.bannerBox, this.bannerText, this.bannerSub]);

    const onState = (s: GameState) => this.onState(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'kartoffel') return;
    const st = s.mini.state;
    this.latest = st;
    this.syncSeats(st);
    if (st.sub !== this.lastSub) {
      this.cd.set(st.endsIn);
      if (st.sub === 'countdown') this.bigBanner('HEISSE KARTOFFEL', 'Wischen = weitergeben', GOLD, 0xffd25e);
      if (st.sub === 'ready') this.onReady(st);
      if (st.sub === 'play' && this.lastSub === 'ready') this.hideBanner();
      if (st.sub === 'over') this.showOver(st);
      this.lastSub = st.sub;
    }
    if (st.boom && st.boom.seq !== this.lastBoom && st.sub === 'boom') {
      this.lastBoom = st.boom.seq;
      this.explode(st);
    }
    this.syncPots(st);
    this.updateSeats(st);
    const alive = Object.values(st.players).filter((p) => p.alive).length;
    // In der Übung liegt die AUFWÄRMEN-Leiste oben drüber
    this.hud.setText(st.practice ? '' : st.round ? `RUNDE ${st.round}` : '');
    this.info.setText(st.sub === 'over' || st.practice ? '' : `${alive} IM KREIS`);
  }

  private onReady(st: KfState) {
    if (st.round !== this.lastRound) {
      this.lastRound = st.round;
      const two = st.potatoes.length > 1;
      if (two && !this.twoSaid) {
        this.twoSaid = true;
        this.bigBanner('ZWEI KARTOFFELN!', `Runde ${st.round}`, '#ff9a40', 0xff9a40);
        say('Zwei Kartoffeln!', { rate: 1.1 });
      } else this.bigBanner(`RUNDE ${st.round}`, two ? 'zwei Kartoffeln im Kreis' : 'frisch aus dem Feuer', GOLD, 0xffd25e);
      this.juice.sfx('whoosh', { vol: 0.6 });
      this.juice.burst(FIRE_X, FIRE_Y - 20, 'fire', 10);
      this.juice.burst(FIRE_X, FIRE_Y - 24, 'spark', 8);
    }
  }

  private bigBanner(text: string, sub: string, color: string, stroke: number, y = 54) {
    this.tweens.killTweensOf(this.banner);
    this.banner.setVisible(true).setAlpha(1).setScale(1.5).setY(y);
    this.bannerText.setText(text).setColor(color);
    fitText(this.bannerText, 440);
    this.bannerSub.setText(sub);
    const w = Math.min(470, Math.max(this.bannerText.displayWidth, this.bannerSub.width) + 30);
    this.bannerBox.setSize(w, 50).setStrokeStyle(3, stroke);
    this.bannerBox.setDisplayOrigin(w / 2, 25);
    this.tweens.add({ targets: this.banner, scale: 1, duration: 240, ease: 'Back.Out' });
  }

  private hideBanner() {
    this.tweens.killTweensOf(this.banner);
    this.tweens.add({ targets: this.banner, alpha: 0, y: 40, duration: 220, onComplete: () => this.banner.setVisible(false).setY(54) });
  }

  // ---------------------------------------------------------------- Sitzkreis

  private syncSeats(st: KfState) {
    // Farbe mit im Schlüssel: wechselt der Farbsicht-Modus, bekommen die Ballen-Decken die neue Palette
    const key = st.order.map((id, i) => `${id}:${pcol(id, i).hex}`).join(',');
    if (key === this.seatsKey) return;
    this.seatsKey = key;
    for (const v of this.seats.values()) {
      v.fig.destroy();
      v.bale.destroy();
      v.tag.destroy();
      v.soot.destroy();
      v.zz.destroy();
      v.hearts.forEach((h) => h.destroy());
    }
    this.seats.clear();
    const n = st.order.length;
    const soot = ensureTex(this, 'kf_soot', sootPix);
    st.order.forEach((id, i) => {
      const { x, y } = kfSeat(i, n);
      const p = playerById(id);
      const col = pcol(id, i);
      // Strohballen hinter der Figur: die Beine davor – so sitzt sie drauf
      const bale = this.add.image(x, y + 2, ensureTex(this, `kf_bale_${col.hex}`, () => balePix(col.hex))).setOrigin(0.5, 1).setDepth(y - 0.5);
      const fig = figure(this, p?.look ?? { skin: 0, hair: 0, hairStyle: 0, shirt: 0, beard: 0 }, x, y + 1).setDepth(y);
      const hearts: Phaser.GameObjects.Image[] = [];
      const tag = nameTag(this, x, y + 13, tagName(p?.name ?? '?'), undefined, 64).setDepth(y + 1);
      const zz = txt(this, x + 9, y - 24, '', { size: 8, color: '#c9d3ff', origin: [0, 0.5] }).setDepth(y + 2);
      // Neu aufgebaut mitten im Spiel (Farbsicht umgeschaltet): gleich mit dem aktuellen Stand, ohne Herz-Platzen
      const now = st.players[id];
      const lives = now?.lives ?? st.lives;
      const alive = now?.alive ?? true;
      const v: SeatView = { id, x, y, fig, bale, hearts, tag, soot: this.add.image(x, y - 20, soot).setDepth(y + 0.6).setVisible(false), zz, alive, lives };
      this.seats.set(id, v);
      this.layoutHearts(v, lives);
      if (!alive) {
        fig.setAlpha(0.35);
        bale.setAlpha(0.35);
        tag.setAlpha(0.5);
      }
    });
  }

  private layoutHearts(v: SeatView, lives: number) {
    v.hearts.forEach((h) => h.destroy());
    v.hearts = [];
    if (lives <= 0) return;
    const full = ensureTex(this, 'kf_heart_on', () => kfHeartPix(true));
    const w = lives * 8 - 1;
    for (let k = 0; k < lives; k++) v.hearts.push(this.add.image(v.x - w / 2 + 3.5 + k * 8, v.y + 7, full).setDepth(v.y + 1));
  }

  private updateSeats(st: KfState) {
    const holders = new Set(st.potatoes.map((p) => p.holder));
    for (const [id, p] of Object.entries(st.players)) {
      const v = this.seats.get(id);
      if (!v) continue;
      if (p.lives !== v.lives && p.lives < v.lives) {
        // Herz platzt
        const lost = v.hearts.slice(p.lives);
        for (const h of lost) {
          this.tweens.add({ targets: h, scale: 2.4, alpha: 0, y: h.y - 8, duration: 420, ease: 'Quad.Out', onComplete: () => h.destroy() });
          this.juice.burst(h.x, h.y, 'spark', 5);
        }
        v.hearts = v.hearts.slice(0, p.lives);
      } else if (p.lives > v.lives) this.layoutHearts(v, p.lives);
      v.lives = p.lives;
      if (!p.alive && v.alive) {
        v.alive = false;
        this.tweens.add({ targets: [v.fig, v.bale], alpha: 0.35, duration: 500 });
        v.tag.setAlpha(0.5);
      }
      if (p.alive && !v.alive) {
        v.alive = true;
        v.fig.setAlpha(1);
        v.bale.setAlpha(1);
        v.tag.setAlpha(1);
      }
      v.zz.setText(p.away && p.alive ? 'zz' : '');
      if (p.alive) {
        v.fig.setAlpha(p.away ? 0.5 : 1);
        // Halter trippelt (heiß!), Sieger jubelt
        const anim = st.sub === 'over' ? (st.winner === id ? 'cheer' : 'idle') : holders.has(id) && st.sub !== 'boom' ? 'walk' : 'idle';
        v.fig.play(anim, anim === 'walk' ? 1.6 : 1);
      }
    }
  }

  private seatPos(id: string | null): { x: number; y: number } {
    if (!id) return { x: FIRE_X, y: FIRE_Y - 22 };
    const v = this.seats.get(id);
    return v ? { x: v.x, y: v.y + HOLD_DY } : { x: FIRE_X, y: FIRE_Y - 22 };
  }

  // ---------------------------------------------------------------- Kartoffeln

  private syncPots(st: KfState) {
    const now = performance.now();
    const seen = new Set<number>();
    for (const p of st.potatoes) {
      seen.add(p.id);
      let v = this.pots.get(p.id);
      if (!v) {
        v = this.makePot(p);
        this.pots.set(p.id, v);
        this.startFlight(v, p, now);
      } else if (v.seq !== p.seq) this.startFlight(v, p, now);
      v.seq = p.seq;
      v.holder = p.holder;
      if (p.heat !== v.heat) {
        if (p.heat > v.heat && p.heat >= 2) this.juice.float(v.x, v.y - 12, KF_HEAT_NAMES[p.heat], p.heat >= KF.GLOW ? '#ffe08a' : '#ff9a60');
        v.heat = p.heat;
      }
      v.blow.setText(p.blow > 0 && p.catchIn === 0 ? `PUSTEN ${p.blow}` : '');
    }
    for (const [id, v] of this.pots) {
      if (seen.has(id)) continue;
      this.destroyPot(v);
      this.pots.delete(id);
    }
  }

  private makePot(p: KfPotato): PotView {
    const glow = this.add.image(0, 0, ensureTex(this, 'kf_spud_glow', () => glowPix(40, 34, 4))).setBlendMode(Phaser.BlendModes.ADD).setDepth(2990);
    const img = this.add.image(0, 0, this.spudTex(p.heat, 0)).setScale(1.5).setDepth(3000);
    const shadow = this.add.ellipse(0, 0, 12, 4, 0x000000, 0.28).setDepth(KF_RING.cy - 1);
    const blow = txt(this, 0, 0, '', { size: 8, color: '#bfe8ff', origin: [0.5, 1] }).setDepth(3001);
    const start = this.seatPos(p.from);
    return { id: p.id, img, glow, shadow, blow, seq: -1, holder: p.holder, heat: p.heat, fly: null, x: start.x, y: start.y, nextZisch: 0, nextSteam: 0 };
  }

  private destroyPot(v: PotView) {
    v.img.destroy();
    v.glow.destroy();
    v.shadow.destroy();
    v.blow.destroy();
  }

  private spudTex(heat: number, frame: number) {
    return ensureTex(this, `kf_spud_${heat}_${frame}`, () => potatoPix(heat, frame));
  }

  private startFlight(v: PotView, p: KfPotato, now: number) {
    const from = v.seq < 0 ? this.seatPos(p.from) : { x: v.x, y: v.y };
    const to = this.seatPos(p.holder);
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const dur = Math.max(140, p.catchIn || 0);
    v.fly = { fx: from.x, fy: from.y, tx: to.x, ty: to.y, t0: now, dur, h: (p.arc ? 46 : 18) + dist * (p.arc ? 0.25 : 0.12) };
    if (v.seq >= 0) this.juice.sfx(p.arc ? 'whoosh' : 'throw', { x: from.x, vol: 0.7 });
  }

  // ---------------------------------------------------------------- BUMM

  private explode(st: KfState) {
    const b = st.boom!;
    const v = this.pots.get(b.potato);
    const seat = this.seats.get(b.holder);
    const at = v ? { x: v.x, y: v.y } : this.seatPos(b.holder);
    if (v) {
      this.destroyPot(v);
      this.pots.delete(b.potato);
    }
    this.juice.flash(0xffe0a0, 160, 0.8);
    this.juice.shake(3);
    this.juice.hitStop(80);
    this.juice.sfx('boom', { x: at.x });
    this.juice.sfx('pop', { x: at.x, delay: 0.05 });
    // Kartoffelbrei-Konfetti: Brei (hell), Schale (braun), Rauch, Glut
    this.juice.burst(at.x, at.y, 'foam', 22);
    this.juice.burst(at.x, at.y, 'foam', 14);
    this.juice.burst(at.x, at.y, 'wood', 12);
    this.juice.burst(at.x, at.y, 'fire', 10);
    this.juice.burst(at.x, at.y - 4, 'smoke', 8);
    // Kleckse auf dem Boden rund um den Sitz
    if (seat) {
      for (let k = 0; k < 4; k++) {
        const d = this.add.image(seat.x + (Math.random() - 0.5) * 40, seat.y + 4 + Math.random() * 14, ensureTex(this, `kf_mash_${k}`, () => mashPix(k + 3))).setDepth(seat.y - 2).setScale(0.2);
        this.tweens.add({ targets: d, scale: 1, duration: 260, delay: 120 + k * 40, ease: 'Back.Out' });
        // Kleckse versickern nach ein paar Sekunden im Acker
        this.tweens.add({ targets: d, alpha: 0, delay: 6000 + k * 300, duration: 1500, onComplete: () => d.destroy() });
        this.decals.push(d);
      }
      this.decals = this.decals.filter((d) => d.active);
      while (this.decals.length > 24) this.decals.shift()!.destroy();
      seat.soot.setVisible(true).setAlpha(1);
      this.tweens.killTweensOf(seat.soot);
      this.tweens.add({ targets: seat.soot, alpha: 0, delay: 2200, duration: 600, onComplete: () => seat.soot.setVisible(false) });
      seat.fig.play('hit');
      this.tweens.add({ targets: seat.fig, y: seat.y - 10, duration: 120, yoyo: true, ease: 'Quad.Out' });
    }
    const name = tagName(playerById(b.holder)?.name ?? '?');
    if (st.practice) {
      this.bigBanner('BUMM!', `${name} – in der Übung zählt’s nicht`, '#ff9a60', 0xff6a3a);
    } else if (b.out) {
      this.bigBanner('BUMM!', `${name} ist raus!`, '#ff6a5a', 0xff4f6a);
      this.juice.sfx('ko', { delay: 0.35 });
      say(`${spokenName(playerById(b.holder)?.name)} ist raus!`, { interrupt: true, rate: 1.1 });
    } else {
      this.bigBanner('BUMM!', `${name} verbrennt sich die Finger`, '#ff9a60', 0xff6a3a);
      this.juice.float(at.x, at.y - 10, '−1 ❤', 'dmg');
      say(`Autsch, ${spokenName(playerById(b.holder)?.name)}!`, { interrupt: true, rate: 1.15 });
    }
    this.time.delayedCall(1500, () => this.latest?.sub !== 'over' && this.hideBanner());
  }

  private showOver(st: KfState) {
    const w = st.winner;
    const name = w ? tagName(playerById(w)?.name ?? '?') : '';
    // Über dem Feuer (oben im Himmel erscheint am Ende „… lag richtig!“ der Wetten)
    this.bigBanner(w ? `${name.toUpperCase()}!` : 'UNENTSCHIEDEN', w ? 'hat als Einzige(r) noch kühle Finger' : 'alle verbrannt', GOLD, 0xffd25e, 150);
    this.juice.sfx('fanfare');
    this.juice.burst(240, 40, 'confetti');
    this.juice.burst(120, 60, 'confetti');
    this.juice.burst(360, 60, 'confetti');
    for (const v of this.pots.values()) this.destroyPot(v);
    this.pots.clear();
    if (w) {
      say(`${spokenName(playerById(w)?.name)} gewinnt!`, { rate: 1.1 });
      const v = this.seats.get(w);
      if (v) this.tweens.add({ targets: v.fig, scale: 1.15, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
  }

  // ---------------------------------------------------------------- Jedes Bild

  update(time: number) {
    const st = this.latest;
    const now = performance.now();
    // Feuer flackert
    this.fire.setTexture(`kf_fire_${Math.floor(time / 110) % FRAMES}`);
    this.fireGlow.setAlpha(0.5 + Math.sin(time / 170) * 0.05 + Math.random() * 0.04);
    if (time > this.nextSmoke) {
      this.nextSmoke = time + 240 + Math.random() * 200;
      this.juice.burst(FIRE_X + (Math.random() - 0.5) * 16, FIRE_Y - 30, 'smoke', 1);
      if (Math.random() < 0.3) this.juice.burst(FIRE_X + (Math.random() - 0.5) * 20, FIRE_Y - 24, 'spark', 2);
    }
    if (st?.sub === 'countdown' && this.banner.visible) this.bannerSub.setText(this.cd.seconds > 0 ? `${this.cd.seconds} …` : 'LOS!');

    for (const v of this.pots.values()) {
      const pot = st?.potatoes.find((p) => p.id === v.id);
      let x: number;
      let y: number;
      let ground: { x: number; y: number };
      if (v.fly) {
        const f = v.fly;
        const k = Math.min(1, (now - f.t0) / f.dur);
        x = f.fx + (f.tx - f.fx) * k;
        y = f.fy + (f.ty - f.fy) * k - 4 * f.h * k * (1 - k);
        ground = { x, y: f.fy - HOLD_DY + (f.ty - f.fy) * k };
        v.img.setAngle(k * (f.tx > f.fx ? 540 : -540));
        if (k >= 1) {
          v.fly = null;
          v.img.setAngle(0);
          if (v.seq > 0) this.juice.sfx('catch', { x, vol: 0.5 });
          this.juice.burst(x, y, 'spark', 4);
        }
      } else {
        const seat = this.seatPos(v.holder);
        // Jonglieren: heiß, heiß, heiß!
        const hop = Math.abs(Math.sin(time / (150 - v.heat * 22)));
        x = seat.x + Math.sin(time / 140) * 3;
        y = seat.y - hop * (5 + v.heat * 1.5);
        ground = { x, y: seat.y - HOLD_DY };
        v.img.setAngle(Math.sin(time / 120) * 14);
      }
      v.x = x;
      v.y = y;
      v.img.setPosition(x, y).setTexture(this.spudTex(v.heat, Math.floor(time / 90) % 3));
      const pulse = 0.5 + 0.5 * Math.sin(time / (220 - v.heat * 40));
      v.glow.setPosition(x, y).setTint(v.heat >= 3 ? 0xffd070 : v.heat === 2 ? 0xff7a3a : 0xff9a40).setAlpha(0.15 + v.heat * 0.14 + pulse * 0.1 * v.heat).setScale(0.8 + v.heat * 0.18);
      v.shadow.setPosition(ground.x, ground.y + 2);
      v.blow.setPosition(x, y - 12);
      // Dampf und Zischen nach Hitze (nur solange die Lunte brennt)
      if (st?.sub === 'play' && pot) {
        if (v.heat >= 1 && time > v.nextSteam) {
          v.nextSteam = time + [9999, 520, 300, 160][v.heat];
          this.juice.burst(x + (Math.random() - 0.5) * 6, y - 6, 'smoke', 1);
          if (v.heat >= 2) this.juice.burst(x + 5, y - 9, 'spark', 1);
        }
        if (v.heat >= 1 && time > v.nextZisch) {
          v.nextZisch = time + [9999, 2600, 1400, 650][v.heat] + Math.random() * 200;
          this.juice.sfx('zisch', { x, vol: 0.35 + v.heat * 0.15 });
        }
      }
    }
  }
}
