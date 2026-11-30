import Phaser from 'phaser';
import type { EntenKind, EntenShot, EntenState, EntenTarget, GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { ENTEN } from '../../shared/games';
import { crosshair, duck, feather, floater, gull, heron } from '../art/lagoon';
import { TEICH, dragonfly, frog, frontReeds, mistPix, paintTeich } from '../art/teich';
import { bus, getState, playerById } from './store';
import { GOLD, LIGHT, background, ensureTex, ink, panel, txt } from './ui';
import { Juice } from './juice';
import { type SfxName, sfx } from './sfx';

/** Treffer-Ton je Vogeltyp: [Effekt, Tonhöhe] */
const BIRD_SFX: Record<Exclude<EntenKind, 'float'>, [SfxName, number]> = { duck: ['pop', 0.7], gull: ['jump', 1.5], flamingo: ['coin', 1] };

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const FEATHER_TINT: Record<EntenKind, number[]> = {
  duck: [0xcfcac0, 0x2f8a4a, 0x9a968c],
  gull: [0xffffff, 0xb9c2cc],
  flamingo: [0xa9b4c0, 0x7d8896, 0xeef0f2],
  float: [0xffffff],
};

interface TargetView {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  t: EntenTarget;
}

interface AimView {
  root: Phaser.GameObjects.Container;
  x: number;
  y: number;
}

interface ReedView {
  img: Phaser.GameObjects.Image;
  variant: number;
  sway: number;
}

interface MistView {
  img: Phaser.GameObjects.Image;
  w: number;
  speed: number;
}

interface FlyView {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  tx: number;
  ty: number;
  wait: number;
}

/** Schilf-Büschel vorne (x) – dicht genug, dass die Enten aus dem Schilf aufsteigen */
const REED_XS = [14, 50, 88, 126, 164, 202, 240, 278, 316, 352];
/** Nebelschwaden: x, y, Breite, Höhe, Tempo (px/s, Vorzeichen = Richtung), Deckkraft */
const MISTS: [number, number, number, number, number, number][] = [
  [120, 108, 190, 16, 3.2, 1],
  [360, 118, 150, 12, -4.5, 0.9],
  [60, 98, 130, 10, 2.4, 0.7],
  [250, 152, 170, 9, 5.5, 0.55],
  [90, 198, 210, 11, -6.5, 0.45],
];
/** Hier taucht der Frosch zum Auslachen auf (unterer Bildrand, einmal auf dem Steg) */
const FROG_XS = [110, 220, 320, 436];

/** Ententeich auf dem TV: Schilfteich im Morgennebel, Vögel, Fadenkreuze aller Spieler, Effekte und Rangliste */
export class EntenScene extends Phaser.Scene {
  private targets = new Map<number, TargetView>();
  private aims = new Map<string, AimView>();
  private hud!: Phaser.GameObjects.Container;
  private board!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Container;
  private frogImg!: Phaser.GameObjects.Image;
  private frogBubble!: Phaser.GameObjects.Text;
  private reeds: ReedView[] = [];
  private mists: MistView[] = [];
  private flies: FlyView[] = [];
  private latest: EntenState | null = null;
  private lastShot = 0;
  private lastLaugh = 0;
  private laughUntil = 0;
  private hudKey = '';
  private boardKey = '';
  private bannerKey = '';
  private juice!: Juice;

  constructor() {
    super('enten');
  }

  create() {
    this.targets.clear();
    this.aims.clear();
    this.latest = null;
    this.lastShot = -1;
    this.lastLaugh = -1;
    this.laughUntil = 0;
    this.hudKey = '';
    this.boardKey = '';
    this.bannerKey = '';

    background(this, 'teich', WORLD.W, WORLD.H, (p) => paintTeich(p, WORLD.W, WORLD.H));
    for (const k of [0, 1] as const) {
      ensureTex(this, `en_duck_${k}`, () => duck(k));
      ensureTex(this, `en_hen_${k}`, () => duck(k, true));
      ensureTex(this, `en_gull_${k}`, () => gull(k));
      ensureTex(this, `en_flamingo_${k}`, () => heron(k));
      ensureTex(this, `en_frog_${k}`, () => frog(k));
      ensureTex(this, `en_fly_${k}`, () => dragonfly(k));
    }
    for (let i = 0; i < 3; i++) ensureTex(this, `en_float_${i}`, () => floater(i));
    ensureTex(this, 'en_cross', crosshair);
    ensureTex(this, 'en_feather', feather);

    // Nebelschwaden ziehen langsam übers Wasser (hinter Anglern und Vögeln)
    this.mists = MISTS.map(([x, y, w, h, speed, alpha], i) => ({
      img: this.add.image(x, y, ensureTex(this, `en_mist_${i}`, () => mistPix(70 + i, w, h))).setDepth(12).setAlpha(alpha),
      w,
      speed,
    }));
    // Frosch wartet im Schilf (nur die Augen schauen raus)
    this.frogImg = this.add.image(220, 285, 'en_frog_0').setOrigin(0.5, 1).setDepth(60);
    this.frogBubble = txt(this, 220, 226, '', { color: GOLD }).setDepth(61);
    // Schilf vorne (Enten starten dahinter), wiegt im Wind
    this.reeds = REED_XS.map((x, i) => {
      const variant = i % 4;
      for (const s of [-1, 0, 1] as const) ensureTex(this, `en_reed_${variant}_${s + 1}`, () => frontReeds(900 + variant, s));
      const img = this.add.image(x, WORLD.H - 2 + (i % 2) * 3, `en_reed_${variant}_1`).setOrigin(0.5, 1).setDepth(50);
      return { img, variant, sway: 0 };
    });
    // Zwei Libellen überm Schilf
    this.flies = [130, 290].map((x, i) => ({ img: this.add.image(x, 214, 'en_fly_0').setDepth(55), x, y: 214 + i * 10, tx: x, ty: 214, wait: 400 + i * 900 }));
    // Wasserringe (Fische, Mücken)
    this.time.addEvent({ delay: 650, loop: true, callback: () => this.ripple() });

    this.hud = this.add.container(0, 0).setDepth(1000);
    this.board = this.add.container(0, 0).setDepth(1000);
    this.banner = this.add.container(0, 0).setDepth(1100);
    this.juice = new Juice(this, { depth: 945 });

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'enten') return;
    const st = s.mini.state;
    this.latest = st;
    this.syncTargets(st);
    this.syncAims(st);
    // Beim (Wieder-)Einstieg alte Schüsse nicht nachspielen (sonst knallt es zehnmal)
    if (this.lastShot < 0 && st.sub !== 'intro') this.lastShot = Math.max(0, ...st.shots.map((x) => x.seq));
    for (const shot of st.shots) if (shot.seq > this.lastShot) this.shotFx(shot, st);
    this.lastShot = Math.max(this.lastShot, ...st.shots.map((x) => x.seq), 0);
    if (this.lastLaugh < 0) this.lastLaugh = st.laughSeq;
    if (st.laughSeq !== this.lastLaugh) {
      this.lastLaugh = st.laughSeq;
      this.laugh();
    }
    this.drawBanner(st);
    this.drawHud(st);
    this.drawBoard(st);
  }

  private syncTargets(st: EntenState) {
    const alive = new Set(st.targets.map((t) => t.id));
    for (const [id, v] of this.targets) {
      if (alive.has(id)) continue;
      v.img.destroy();
      this.targets.delete(id);
    }
    for (const t of st.targets) {
      let v = this.targets.get(t.id);
      if (!v) {
        const key = t.kind === 'float' ? `en_float_${t.look % 3}` : t.kind === 'duck' ? `en_${t.look === 2 ? 'hen' : 'duck'}_0` : `en_${t.kind}_0`;
        const img = this.add.image(t.x, t.y, key).setDepth(t.kind === 'float' ? 20 + t.y / 100 : 30);
        v = { img, x: t.x, y: t.y, t };
        this.targets.set(t.id, v);
      }
      v.t = t;
    }
  }

  private syncAims(st: EntenState) {
    for (const [id, p] of Object.entries(st.players)) {
      if (this.aims.has(id)) continue;
      const name = (playerById(id)?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 4);
      const cross = this.add.image(0, 0, 'en_cross').setTint(p.color);
      const tag = txt(this, 0, 10, name, { color: hex(p.color) });
      const root = this.add.container(p.x, p.y, [cross, tag]).setDepth(900);
      this.aims.set(id, { root, x: p.x, y: p.y });
    }
  }

  // ---------------------------------------------------------------- Animation

  update(time: number, delta: number) {
    this.ambient(time, delta);
    const st = this.latest;
    if (!st) return;
    const flap = Math.floor(time / 130) % 2;
    for (const v of this.targets.values()) {
      const t = v.t;
      const k = t.st === 'down' ? 0.5 : 0.3;
      v.x += (t.x - v.x) * k;
      v.y += (t.y - v.y) * k;
      v.img.setPosition(Math.round(v.x), Math.round(v.y));
      if (t.kind === 'float') {
        v.img.setFlipX(t.vx < 0);
        v.img.setTint(t.st === 'hit' && Math.floor(time / 90) % 2 ? 0xff8a8a : 0xffffff);
        continue;
      }
      const base = t.kind === 'duck' ? (t.look === 2 ? 'en_hen' : 'en_duck') : `en_${t.kind}`;
      const f = t.st === 'down' ? 1 : t.st === 'escape' ? Math.floor(time / 70) % 2 : flap;
      v.img.setTexture(`${base}_${f}`);
      v.img.setFlipX(t.vx < 0);
      if (t.st === 'down') {
        v.img.setAngle((t.vx < 0 ? -1 : 1) * Math.min(160, (v.img.angle === 0 ? 30 : Math.abs(v.img.angle)) + 8));
      } else {
        v.img.setAngle(t.kind === 'duck' ? Phaser.Math.Clamp(t.vy / 8, -20, 20) * (t.vx < 0 ? -1 : 1) : 0);
      }
    }
    for (const [id, a] of this.aims) {
      const p = st.players[id];
      if (!p) continue;
      a.x += (p.x - a.x) * 0.45;
      a.y += (p.y - a.y) * 0.45;
      a.root.setPosition(Math.round(a.x), Math.round(a.y));
      a.root.setAlpha(p.reloading ? 0.45 : 1);
    }
    // Frosch: lacht oder taucht wieder ab
    const laughing = time < this.laughUntil;
    this.frogImg.setTexture(laughing ? `en_frog_${Math.floor(time / 120) % 2}` : 'en_frog_0');
    const wantY = laughing ? 262 : 285;
    this.frogImg.y += (wantY - this.frogImg.y) * 0.2;
    this.frogBubble.setVisible(laughing);
  }

  /** Ambiente: Schilf wiegt, Nebel zieht, Libellen schwirren */
  private ambient(time: number, delta: number) {
    const dt = Math.min(0.1, delta / 1000);
    // Windböen laufen von links nach rechts durchs Schilf
    this.reeds.forEach((r, i) => {
      const wind = Math.sin(time / 1400 - i * 0.55) + Math.sin(time / 3700 + i) * 0.4;
      const s = wind > 0.8 ? 1 : wind < -0.8 ? -1 : 0;
      if (s === r.sway) return;
      r.sway = s;
      r.img.setTexture(`en_reed_${r.variant}_${s + 1}`);
    });
    for (const m of this.mists) {
      m.img.x += m.speed * dt;
      if (m.speed > 0 && m.img.x - m.w / 2 > WORLD.W) m.img.x = -m.w / 2;
      if (m.speed < 0 && m.img.x + m.w / 2 < 0) m.img.x = WORLD.W + m.w / 2;
    }
    // Libellen: kurz in der Luft stehen, dann ein Stück weiterschwirren
    for (const f of this.flies) {
      if (f.wait > 0) {
        f.wait -= delta;
        if (f.wait <= 0) {
          f.tx = Phaser.Math.Clamp(f.x + Phaser.Math.Between(-80, 80), 16, WORLD.W - 16);
          f.ty = Phaser.Math.Clamp(f.y + Phaser.Math.Between(-24, 24), 188, 248);
        }
      } else {
        const dx = f.tx - f.x;
        const dy = f.ty - f.y;
        const d = Math.hypot(dx, dy);
        const step = 120 * dt;
        if (d <= step) {
          f.x = f.tx;
          f.y = f.ty;
          f.wait = Phaser.Math.Between(600, 2400);
        } else {
          f.x += (dx / d) * step;
          f.y += (dy / d) * step;
          if (Math.abs(dx) > 1) f.img.setFlipX(dx < 0);
        }
      }
      f.img.setPosition(Math.round(f.x), Math.round(f.y + Math.sin(time / 170 + f.tx) * 0.7));
      f.img.setTexture(`en_fly_${Math.floor(time / 45) % 2}`);
    }
  }

  /** Ringe auf dem Wasser – hinten kleiner */
  private ripple() {
    if (Math.random() < 0.35) return;
    const x = Phaser.Math.Between(16, ENTEN.FIELD_W - 16);
    const y = Phaser.Math.Between(TEICH.HORIZON + 14, TEICH.SHORE - 8);
    const s = 0.55 + (y - TEICH.HORIZON) / (TEICH.SHORE - TEICH.HORIZON);
    for (let k = 0; k < 2; k++) {
      const ring = this.add
        .ellipse(x, y, 5 * s, 1.6 * s)
        .setStrokeStyle(1, 0xa9c4b2)
        .setDepth(14)
        .setAlpha(0);
      this.tweens.add({ targets: ring, scaleX: 3.4, scaleY: 2.8, alpha: { from: 0.75, to: 0 }, delay: k * 380, duration: 1500, ease: 'Sine.out', onComplete: () => ring.destroy() });
    }
  }

  // ---------------------------------------------------------------- Effekte

  private shotFx(shot: EntenShot, st: EntenState) {
    const p = st.players[shot.pid];
    const color = p?.color ?? 0xffffff;
    const { x, y } = shot;
    // Mündungsfeuer + Ring in Spielerfarbe
    const flash = this.add.star(x, y, 6, 2, 8, 0xfff1b0).setDepth(950);
    this.tweens.add({ targets: flash, scale: 1.6, alpha: 0, angle: 30, duration: 140, onComplete: () => flash.destroy() });
    const ring = this.add.circle(x, y, 3).setStrokeStyle(1, color).setDepth(949);
    this.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 200, onComplete: () => ring.destroy() });
    sfx('shoot', { x, vol: 0.6 });

    if (!shot.kind) {
      // Daneben: Wölkchen bzw. Platscher im Wasser
      if (y > TEICH.HORIZON + 3 && y < TEICH.SHORE) {
        const sp = this.add.ellipse(x, y + 2, 6, 2).setStrokeStyle(1, 0xeaf8ff).setDepth(25);
        this.tweens.add({ targets: sp, scaleX: 3, scaleY: 2, alpha: 0, duration: 450, onComplete: () => sp.destroy() });
        sfx('splash', { x, vol: 0.3, pitch: 1.6, delay: 0.03 });
        this.juice.burst(x, y, 'splash', 4);
      } else {
        const puff = this.add.circle(x, y, 2, 0xffffff, 0.7).setDepth(940);
        this.tweens.add({ targets: puff, scale: 3, alpha: 0, duration: 320, onComplete: () => puff.destroy() });
      }
      return;
    }
    const target = shot.tid !== null ? this.targets.get(shot.tid) : undefined;
    const fx = target ? target.x : x;
    const fy = target ? target.y : y;
    if (shot.kind === 'float') {
      const minus = txt(this, fx, fy - 18, `${shot.pts}`, { color: '#ff6a5a' }).setDepth(960);
      const hey = txt(this, fx, fy - 30, 'HEY!', { color: LIGHT }).setDepth(960);
      this.tweens.add({ targets: [minus, hey], y: '-=10', alpha: 0, delay: 350, duration: 700, onComplete: () => (minus.destroy(), hey.destroy()) });
      const sp = this.add.ellipse(fx, fy + 4, 10, 3).setStrokeStyle(1, 0xeaf8ff).setDepth(25);
      this.tweens.add({ targets: sp, scaleX: 3, scaleY: 2, alpha: 0, duration: 500, onComplete: () => sp.destroy() });
      this.cameras.main.shake(120, 0.004);
      // Fehlschuss auf den Angler: Buzzer + Platsch
      sfx('error', { x: fx });
      sfx('bonk', { x: fx, delay: 0.03 });
      this.juice.burst(fx, fy, 'splash', 10);
      return;
    }
    // Federn
    const tints = FEATHER_TINT[shot.kind];
    for (let i = 0; i < 7; i++) {
      const f = this.add.image(fx, fy, 'en_feather').setTint(tints[i % tints.length]).setDepth(940).setAngle(Math.random() * 360);
      const ang = Math.random() * Math.PI * 2;
      const dist = 8 + Math.random() * 14;
      this.tweens.add({
        targets: f,
        x: fx + Math.cos(ang) * dist,
        y: fy + Math.sin(ang) * dist * 0.6 + 14,
        angle: f.angle + (Math.random() - 0.5) * 300,
        alpha: 0,
        duration: 700 + Math.random() * 400,
        ease: 'Sine.out',
        onComplete: () => f.destroy(),
      });
    }
    const [bird, bp] = BIRD_SFX[shot.kind];
    sfx('hit', { x: fx, vol: 0.7 });
    sfx(bird, { x: fx, pitch: bp, delay: 0.04 });
    this.juice.burst(fx, fy, 'puff', 4);
    if (shot.combo > 1) sfx('coin', { x: fx, pitch: 1 + Math.min(10, shot.combo) * 0.06, vol: 0.6, delay: 0.1 });
    if (shot.combo > 0 && shot.combo % 5 === 0) {
      this.juice.burst(fx, fy, 'spark', 14);
      this.juice.float(fx, fy - 40, `COMBO x${shot.combo}!`, 'gold');
    }
    const plus = txt(this, fx, fy - 16, `+${shot.pts}`, { color: hex(color) }).setDepth(960);
    this.tweens.add({ targets: plus, y: plus.y - 14, alpha: 0, delay: 250, duration: 550, onComplete: () => plus.destroy() });
    if (shot.combo > 1) {
      const c = txt(this, fx, fy - 27, `x${shot.combo}`, { color: GOLD }).setDepth(961).setScale(0.6);
      this.tweens.add({ targets: c, scale: 1, duration: 120, ease: 'Back.out' });
      this.tweens.add({ targets: c, alpha: 0, y: c.y - 14, delay: 250, duration: 550, onComplete: () => c.destroy() });
    }
  }

  private laugh() {
    const now = this.time.now;
    if (now < this.laughUntil - 600) return;
    this.laughUntil = now + 1500;
    const x = FROG_XS[Math.floor(Math.random() * FROG_XS.length)];
    this.frogImg.setX(x);
    this.frogBubble.setPosition(x, 226).setText(Math.random() < 0.5 ? 'QUAHAHA!' : 'QUAK QUAK!');
    for (let i = 0; i < 3; i++) sfx('bonk', { x, pitch: 0.8 - i * 0.07, vol: 0.45, delay: i * 0.15 });
  }

  // ---------------------------------------------------------------- HUD

  private drawBanner(st: EntenState) {
    const key = `${st.sub}-${st.wave}`;
    if (key === this.bannerKey) return;
    this.bannerKey = key;
    this.banner.removeAll(true);
    let title = '';
    let sub = '';
    if (st.sub === 'intro') {
      title = 'ENTENTEICH';
      // Text-Diät: Symbole statt zwei Sätzen
      sub = '🎯 🦆 ja · 🎣 Angler nein!';
    } else if (st.sub === 'banner') {
      title = `WELLE ${st.wave}`;
      sub = st.waveName;
    } else if (st.sub === 'over') {
      title = 'FEIERABEND!';
      sub = 'Die Vögel sind weg ...';
    }
    if (!title) return;
    if (st.sub === 'banner') sfx('select');
    else if (st.sub === 'over') sfx('win');
    const cx = ENTEN.FIELD_W / 2;
    this.banner.add(panel(this, cx - 150, 68, 300, 78, 'dark'));
    this.banner.add(txt(this, cx, 82, title, { size: 24, color: GOLD }));
    this.banner.add(txt(this, cx, 116, sub, { color: LIGHT, wrap: 280 }));
    this.banner.setAlpha(0).setY(-10);
    this.tweens.add({ targets: this.banner, alpha: 1, y: 0, duration: 250, ease: 'Back.out' });
  }

  private drawHud(st: EntenState) {
    const secs = Math.ceil(st.endsIn / 1000);
    const key = `${st.sub}-${st.wave}-${secs}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    if (st.sub !== 'play') return;
    const cx = ENTEN.FIELD_W / 2;
    this.hud.add(panel(this, cx - 72, 2, 144, 20));
    this.hud.add(ink(this, cx, 8, `WELLE ${st.wave}/${st.waves}  ${secs}s`, { color: secs <= 5 ? '#a8342a' : undefined }));
  }

  private drawBoard(st: EntenState) {
    const rows = Object.entries(st.players).sort((a, b) => b[1].score - a[1].score);
    const key = rows.map(([id, p]) => `${id}:${p.score}`).join();
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.board.removeAll(true);
    const x0 = ENTEN.FIELD_W;
    const w = WORLD.W - x0;
    const h = Math.min(WORLD.H - 4, 26 + rows.length * 13);
    this.board.add(panel(this, x0, 2, w, h, 'dark'));
    this.board.add(txt(this, x0 + w / 2, 8, 'PUNKTE', { color: GOLD }));
    rows.forEach(([id, p], i) => {
      const y = 22 + i * 13;
      this.board.add(this.add.rectangle(x0 + 8, y + 1, 5, 6, p.color).setOrigin(0, 0).setStrokeStyle(1, 0x2d1b12));
      const name = (playerById(id)?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 3).toUpperCase();
      this.board.add(txt(this, x0 + 15, y, name, { color: LIGHT, origin: [0, 0] }));
      this.board.add(txt(this, x0 + w - 6, y, String(p.score), { color: i === 0 && p.score > 0 ? GOLD : LIGHT, origin: [1, 0] }));
    });
  }
}
