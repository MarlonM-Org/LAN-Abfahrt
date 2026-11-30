import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { type PlayerColor, possessive } from '../../shared/players';
import { SEKT, type SektPlayer, type SektPop, type SektState, type SektSt, fmtM } from '../../shared/sekt';
import {
  FIREWORK_FRAMES,
  FIREWORK_PALS,
  SEKT_TV,
  antennaPix,
  beaconPix,
  bottlePix,
  chimneyPix,
  corkPix,
  fireworkPix,
  fireworkTrailPix,
  flagPix,
  lightsGlowPix,
  paintSektRoofs,
  paintSektSky,
  paintSektSkyline,
  paintSektWorld,
  rocketPix,
  skylineTowers,
  starPix,
  thumbPix,
  ventPix,
  zeroPlatePix,
} from '../art/sekt';
import { shade } from '../art/pix';
import { bus, getState, playerById } from './store';
import { pcol } from './playerColor';
import { CameraRig } from './camera';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { type Fact, introFacts } from './hinweis';
import { Countdown, GOLD, LIGHT, NameTags, RED_INK, background, ensureTex, fitText, ink, panel, tagName, txt } from './ui';

const { W, H, BAR_TOP, LAUNCH_X, PXM, LAND_Y, SKYLINE_SF, SKYLINE_W, ROOFS_SF, ROOFS_W, MOON, SKY_PAD } = SEKT_TV;
/** Ab dieser Weite gibt es schon beim PLOPP ein kleines Feuerwerk über der Bar */
const GOOD_M = 35;
const HOME = { x: 240, y: 135 };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Spielerfarbe für Schrift vor dem Nachthimmel bzw. auf den dunklen Dächern etwas aufhellen */
const nightInk = (hex: string) => shade(hex, 1.35);
const nameOf = (id: string) => tagName(playerById(id)?.name ?? '?');
const spoken = (m: number) => m.toFixed(1).replace('.', ',');
/** Weite an der Flasche: bei schmalen Plätzen ohne Leerzeichen („23,4m“) */
const mText = (m: number, slotW: number) => (slotW < 50 ? `${spoken(m)}m` : fmtM(m));

type Variant = 'closed' | 'open' | 'broken';

interface Bottle {
  id: string;
  x: number;
  /** Maßstab (wenige Spieler = größere Flaschen) */
  k: number;
  slotW: number;
  color: PlayerColor;
  box: Phaser.GameObjects.Container;
  glass: Phaser.GameObjects.Image;
  cork: Phaser.GameObjects.Image;
  thumb: Phaser.GameObjects.Image;
  best: Phaser.GameObjects.Text;
  bestText: string;
  label: Phaser.GameObjects.Text;
  pips: Phaser.GameObjects.Rectangle[];
  variant: Variant;
  st: SektSt;
  /** Angezeigter Druck (weich nachgezogen) */
  pv: number;
  p: SektPlayer;
}

interface Flag {
  pid: string;
  round: number;
  m: number;
  x: number;
  pole: Phaser.GameObjects.Image;
  cork: Phaser.GameObjects.Image;
}

/**
 * Sektkorken auf dem TV – Silvester auf dem Dach: links die Dachbar mit allen Flaschen nebeneinander auf der Theke
 * (Etikett und Namensschild in Spielerfarbe, Druckanzeige mit wandernder roter Zone), rechts dahinter die lange
 * Dächerlandschaft mit Schornsteinen und Antennen als Weiten-Markierungen. Korken fliegen beim PLOPP aus der Flasche
 * über die Brüstung und landen mit Fähnchen auf den Dächern; nach jedem Durchgang fährt die Kamera zum weitesten
 * Korken, am Ende zum Sieger. Gute Würfe, Rekorde und der Sieg bekommen ein kleines Feuerwerk, in der Ferne knallt
 * es ab und zu leise.
 */
export class SektScene extends Phaser.Scene {
  private rig!: CameraRig;
  private juice!: Juice;
  private bottles = new Map<string, Bottle>();
  private flags = new Map<string, Flag>();
  /** Korken in der Luft (für die Kamera) */
  private flying = new Map<string, Phaser.GameObjects.Image>();
  private tags!: NameTags;
  private gauges!: Phaser.GameObjects.Graphics;
  private st: SektState | null = null;
  private phaseKey = '';
  private lastSeq = 0;
  private primed = false;
  private countdown = new Countdown();
  private redShow = SEKT.RED_START;
  private lastCreak = 0;
  private burstSaid = 0;
  private lastFirework = 0;
  // HUD
  private head!: Phaser.GameObjects.Text;
  private call!: Phaser.GameObjects.Text;
  private headPlate!: Phaser.GameObjects.Rectangle;
  private big!: Phaser.GameObjects.Text;
  private bannerTxt!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private bannerPlate!: Phaser.GameObjects.Rectangle;
  private board!: Phaser.GameObjects.Container;
  private intro!: Phaser.GameObjects.Container;
  private boardKey = '';

  constructor() {
    super('sekt');
  }

  create() {
    this.bottles = new Map();
    this.flags = new Map();
    this.flying = new Map();
    this.st = null;
    this.phaseKey = '';
    this.lastSeq = 0;
    this.primed = false;
    this.countdown = new Countdown();
    this.redShow = SEKT.RED_START;
    this.lastCreak = 0;
    this.burstSaid = 0;
    this.lastFirework = 0;
    this.boardKey = '';

    this.rig = new CameraRig(this, { w: W, h: H, lerp: 0.07 });
    this.rig.follow(HOME, 1, { cut: true });
    // Ebenen mit Parallaxe: Himmel steht, Skyline und hintere Dächer ziehen langsamer mit als Bar und Dächer vorne
    background(this, 'sekt_sky', 480 + 2 * SKY_PAD, H + 2 * SKY_PAD, paintSektSky).setScrollFactor(0).setPosition(-SKY_PAD, -SKY_PAD);
    background(this, 'sekt_skyline', SKYLINE_W, H, paintSektSkyline).setScrollFactor(SKYLINE_SF, 1).setDepth(-990);
    background(this, 'sekt_roofs', ROOFS_W, H, paintSektRoofs).setScrollFactor(ROOFS_SF, 1).setDepth(-980);
    background(this, 'sekt_dach', W, H, paintSektWorld).setDepth(-970);
    this.decorate();
    this.ambient();
    this.gauges = this.add.graphics().setDepth(105);
    this.tags = new NameTags(this, 70);
    this.juice = new Juice(this, { depth: 1900 });

    this.rig.hud(() => {
      this.headPlate = this.add.rectangle(240, 4, 10, 18, 0x0e1330, 0.88).setOrigin(0.5, 0).setStrokeStyle(2, 0xc8923a).setDepth(3000);
      this.head = txt(this, 240, 9, '', { color: GOLD }).setDepth(3001);
      this.call = txt(this, 240, 27, '', { color: LIGHT }).setDepth(3001);
      this.big = txt(this, 240, 62, '', { size: 24, color: GOLD }).setOrigin(0.5).setDepth(3002);
      this.bannerPlate = this.add.rectangle(240, 96, 10, 10, 0x0e1330, 0.88).setStrokeStyle(2, 0xffd25e, 0.9).setDepth(3009).setVisible(false);
      this.bannerTxt = txt(this, 240, 88, '', { size: 24, color: GOLD }).setOrigin(0.5).setDepth(3010);
      this.bannerSub = txt(this, 240, 106, '', { color: LIGHT }).setDepth(3010);
      this.board = this.add.container(0, 0).setDepth(3005);
      this.intro = this.add.container(0, 0).setDepth(3006);
    });

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  /** Dächer: Schornstein bzw. Antenne mit Schild alle 10 m, Lüftungsrohr alle 5 m, Schild „0 m“ an der Abwurflinie */
  private decorate() {
    const chimney = ensureTex(this, 'sekt_chimney', chimneyPix);
    const antenna = ensureTex(this, 'sekt_antenna', antennaPix);
    const vent = ensureTex(this, 'sekt_vent', ventPix);
    for (let m = 5; m <= 55; m += 5) {
      const x = LAUNCH_X + m * PXM;
      if (m % 10 === 0) {
        this.add.image(x, LAND_Y + 12, m % 20 === 0 ? antenna : chimney).setOrigin(0.5, 1).setDepth(40);
        ink(this, x, LAND_Y - 12, `${m} m`, { color: GOLD }).setOrigin(0.5, 0).setDepth(41).setScale(m >= 100 ? 0.6 : 0.75);
      } else this.add.image(x, LAND_Y + 6, vent).setOrigin(0.5, 1).setDepth(40);
    }
    // Der Messingpfosten an der Brüstung (gemalt) trägt das Schild der Abwurflinie
    this.add.image(LAUNCH_X - 3, 163, ensureTex(this, 'sekt_zero', zeroPlatePix)).setOrigin(0, 0).setDepth(41);
    ink(this, LAUNCH_X + 9, 165, '0 m', { color: GOLD }).setOrigin(0.5, 0).setScale(0.75).setDepth(42);
  }

  /** Ruhige Bewegung im Hintergrund: Sterne funkeln, Warnlichter blinken, die Lichterkette glimmt, ab und zu Feuerwerk in der Ferne */
  private ambient() {
    const rnd = Math.random;
    const star = ensureTex(this, 'sekt_star', starPix);
    for (const [x, y] of [[38, 22], [132, 62], [206, 12], [302, 44], [350, 96], [454, 18], [86, 104], [256, 86]]) {
      const s = this.add.image(x, y, star).setScrollFactor(0).setDepth(-999).setAlpha(0.15);
      this.tweens.add({ targets: s, alpha: 1, duration: 900 + rnd() * 1400, delay: rnd() * 2500, hold: 200, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    const beacon = ensureTex(this, 'sekt_beacon', beaconPix);
    for (const t of skylineTowers()) {
      if (!t.beacon) continue;
      const b = this.add.image(t.beacon.x + 0.5, t.beacon.y + 0.5, beacon).setScrollFactor(SKYLINE_SF, 1).setDepth(-989);
      this.tweens.add({ targets: b, alpha: 0.12, duration: 500, hold: 700, repeatDelay: 300, delay: rnd() * 1500, yoyo: true, repeat: -1 });
    }
    const glow = this.add.image(0, 24, ensureTex(this, 'sekt_glow', lightsGlowPix)).setOrigin(0, 0).setDepth(-960).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
    this.tweens.add({ targets: glow, alpha: 1, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.time.delayedCall(1200 + rnd() * 2000, () => this.distantFirework());
  }

  /** Feuerwerk in der Ferne: hinter der Skyline, im sichtbaren oberen Himmel, nicht vor dem Mond */
  private distantFirework() {
    const cam = this.cameras.main;
    const z = cam.zoom / this.rig.base;
    const moon = { x: (MOON.x - 240) * z + 240, y: (MOON.y - 135) * z + 135 };
    let sx = 240;
    let sy = 70;
    for (let i = 0; i < 8; i++) {
      sx = 36 + Math.random() * 408;
      sy = 50 + Math.random() * 44;
      if (Math.hypot(sx - moon.x, sy - moon.y) > 36 * z) break;
    }
    // Bildschirm → Ebene der Skyline (Parallaxe in x, normal in y)
    const x = (sx - 240) / z + 240 + cam.scrollX * SKYLINE_SF;
    const y = (sy - 135) / z + 135 + cam.scrollY;
    this.skyBurst(x, y);
    if (Math.random() < 0.3) this.time.delayedCall(260 + Math.random() * 380, () => this.skyBurst(x + (Math.random() * 2 - 1) * 34, y + (Math.random() * 2 - 1) * 10));
    this.time.delayedCall(3600 + Math.random() * 4800, () => this.distantFirework());
  }

  private skyBurst(x: number, y: number) {
    const pal = Math.floor(Math.random() * FIREWORK_PALS.length);
    const frames = Array.from({ length: FIREWORK_FRAMES }, (_, k) => ensureTex(this, `sekt_fw_${pal}_${k}`, () => fireworkPix(FIREWORK_PALS[pal], k)));
    const trail = this.add.image(x, y + 24 + Math.random() * 16, ensureTex(this, 'sekt_fw_trail', fireworkTrailPix)).setScrollFactor(SKYLINE_SF, 1).setDepth(-995).setAlpha(0.6);
    this.tweens.add({
      targets: trail,
      y,
      duration: 560,
      ease: 'Quad.Out',
      onComplete: () => {
        trail.destroy();
        this.playFrames(this.add.image(x, y, frames[0]).setScrollFactor(SKYLINE_SF, 1).setDepth(-995).setAlpha(0.8), frames, 100);
        // nur leise und nicht, während heruntergezählt oder geschüttelt wird
        const sub = this.st?.sub;
        if (sub === 'intro' || sub === 'show' || sub === 'over') sfx('boom', { pitch: 0.45, vol: 0.1, delay: 0.25 });
      },
    });
  }

  /** Bild für Bild abspielen, dann ausblenden */
  private playFrames(img: Phaser.GameObjects.Image, frames: string[], ms: number) {
    let k = 0;
    this.time.addEvent({
      delay: ms,
      repeat: frames.length - 1,
      callback: () => {
        k += 1;
        if (k < frames.length) img.setTexture(frames[k]);
        else this.tweens.add({ targets: img, alpha: 0, duration: 260, onComplete: () => img.destroy() });
      },
    });
  }

  /** Kleines Feuerwerk vorne: Rakete steigt mit Rauchspur auf, platzt als Funkenring (meist golden) mit Juice-Funken und Knall */
  private firework(x: number, y: number, delay = 0, big = false) {
    this.time.delayedCall(delay, () => {
      const rocket = this.add.image(x, y + 64, ensureTex(this, 'sekt_rocket', rocketPix)).setDepth(1890);
      const pan = clamp(x - this.cameras.main.scrollX, 0, 480);
      sfx('whoosh', { x: pan, pitch: 1.8, vol: 0.22 });
      let last = 0;
      this.tweens.add({
        targets: rocket,
        y,
        duration: 480,
        ease: 'Quad.Out',
        onUpdate: () => {
          if (this.time.now - last < 45) return;
          last = this.time.now;
          this.juice.burst(rocket.x, rocket.y + 4, 'puff', 1);
        },
        onComplete: () => {
          rocket.destroy();
          const pal = Math.random() < 0.6 ? 0 : Math.floor(Math.random() * FIREWORK_PALS.length);
          const frames = Array.from({ length: FIREWORK_FRAMES }, (_, k) => ensureTex(this, `sekt_fwb_${pal}_${k}`, () => fireworkPix(FIREWORK_PALS[pal], k, true)));
          this.playFrames(this.add.image(x, y, frames[0]).setDepth(1880), frames, big ? 120 : 100);
          this.juice.burst(x, y, 'spark', big ? 24 : 16);
          this.juice.burst(x, y, 'fire', big ? 8 : 5);
          sfx('boom', { x: pan, pitch: 1.6, vol: big ? 0.38 : 0.26 });
          sfx('crack', { x: pan, pitch: 2.2, vol: 0.16, delay: 0.14 });
        },
      });
    });
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'sekt') return;
    const st = s.mini.state;
    this.st = st;
    this.syncBottles(st);
    this.syncPops(st);
    const key = `${st.sub}-${st.round}`;
    if (key !== this.phaseKey) {
      const first = !this.phaseKey;
      this.phaseKey = key;
      this.countdown.set(st.endsIn);
      this.onPhase(st, first);
    }
    this.renderBoard(st);
  }

  private onPhase(st: SektState, first: boolean) {
    this.hideBanner();
    this.intro.removeAll(true);
    if (st.sub === 'intro') {
      this.rig.hud(() => this.buildIntro(st));
      this.rig.follow(HOME, 1, { cut: first });
    } else if (st.sub === 'countdown') {
      this.rig.follow(HOME, 1, { cut: first });
      for (const b of this.bottles.values()) this.resetBottle(b);
      // ältere Fähnchen verblassen
      for (const f of this.flags.values()) this.styleFlag(f, st);
    } else if (st.sub === 'shake') {
      // Was zu tun ist, steht oben in der Zeile unter dem Durchgang – das Banner ist nur der Startschuss
      this.showBanner('SCHÜTTELN!', '', 1300);
      this.juice.shake(1);
    } else if (st.sub === 'show') {
      this.startShow(st, first);
    } else if (st.sub === 'over') {
      this.startOver(st, first);
    }
  }

  // ---------------------------------------------------------------- Flaschen

  private syncBottles(st: SektState) {
    const n = st.order.length;
    const slotW = Math.min(70, 464 / Math.max(1, n));
    const k = n <= 4 ? 2 : n <= 8 ? 1.5 : 1;
    st.order.forEach((id, i) => {
      const p = st.players[id];
      if (!p) return;
      let b = this.bottles.get(id);
      if (!b) {
        b = this.makeBottle(id, 240 + (i - (n - 1) / 2) * slotW, k, slotW, p);
        this.bottles.set(id, b);
      }
      b.p = p;
      if (p.st !== b.st) {
        b.st = p.st;
        if (p.st === 'wait' || p.st === 'in') this.setVariant(b, 'closed');
      }
      const bestText = p.best > 0 ? mText(p.best, slotW) : '–';
      if (b.bestText !== bestText) {
        b.bestText = bestText;
        fitText(b.best.setText(bestText), slotW - 5, 0.55);
      }
      b.pips.forEach((r, j) => {
        const m = p.throws[j];
        const played = j < st.round - (st.sub === 'countdown' || st.sub === 'shake' ? 1 : 0);
        const col = m > 0 ? 0xffd25e : m < 0 ? 0xe0503f : played ? 0x3a4170 : 0x8a93b8;
        r.setFillStyle(col, played || m ? 1 : 0.45);
      });
    });
  }

  private makeBottle(id: string, x: number, k: number, slotW: number, p: SektPlayer): Bottle {
    const color = pcol(id, p.slot);
    const box = this.add.container(x, BAR_TOP).setDepth(100);
    const glass = this.add.image(0, 0, this.bottleTex(color.hex, 'closed')).setOrigin(0.5, 1).setScale(k);
    const cork = this.add.image(0, -39 * k, ensureTex(this, 'sekt_cork', corkPix)).setOrigin(0.5, 1).setScale(k);
    const thumb = this.add.image(0, -45 * k, ensureTex(this, 'sekt_thumb', thumbPix)).setOrigin(0.5, 1).setScale(k).setVisible(false);
    box.add([glass, cork, thumb]);
    // Namensschild in Spielerfarbe auf der Thekenfront
    const tw = Math.max(20, Math.floor(slotW - 4));
    this.add.rectangle(x, BAR_TOP + 7, tw, 11, color.num).setOrigin(0.5, 0).setStrokeStyle(1, 0x090b1a).setDepth(110);
    const nm = ink(this, x, BAR_TOP + 9, nameOf(id), { color: color.ink }).setDepth(111);
    fitText(nm, tw - 3, 0.5);
    nm.setY(BAR_TOP + 9 + (8 - nm.displayHeight) / 2 + 0.5);
    const best = txt(this, x, BAR_TOP + 23, '–', { color: GOLD }).setDepth(111);
    const pips = [0, 1, 2].map((j) => this.add.rectangle(x + (j - 1) * 9, BAR_TOP + 37, 7, 4, 0x8a93b8).setStrokeStyle(1, 0x090b1a).setDepth(111));
    const label = txt(this, x, BAR_TOP - 52 * k - 16, '', { color: GOLD }).setDepth(120);
    // Auftritt
    box.setScale(0.2).setAlpha(0);
    this.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 380, delay: p.slot * 60, ease: 'Back.Out' });
    return { id, x, k, slotW, color, box, glass, cork, thumb, best, bestText: '–', label, pips, variant: 'closed', st: p.st, pv: 0, p };
  }

  private bottleTex(hex: string, v: Variant) {
    return ensureTex(this, `sekt_bottle_${hex}_${v}`, () => bottlePix(hex, v));
  }

  private setVariant(b: Bottle, v: Variant) {
    if (b.variant === v) return;
    b.variant = v;
    b.glass.setTexture(this.bottleTex(b.color.hex, v));
    b.cork.setVisible(v === 'closed');
    b.cork.setPosition(0, -39 * b.k).setAngle(0);
  }

  private resetBottle(b: Bottle) {
    this.setVariant(b, 'closed');
    b.label.setText('').setScale(1);
    b.pv = 0;
    b.glass.clearTint();
  }

  /** Halsöffnung in Weltkoordinaten */
  private neck(b: Bottle) {
    return { x: b.box.x, y: BAR_TOP - 41 * b.k };
  }

  // ---------------------------------------------------------------- PLOPP / PENG

  private syncPops(st: SektState) {
    for (const pop of st.pops) {
      if (pop.seq <= this.lastSeq) continue;
      this.lastSeq = pop.seq;
      if (this.primed) this.onPop(pop);
      else if (!pop.burst && pop.m > 0) this.placeFlag(pop);
    }
    if (!this.primed) {
      // Szene mitten im Spiel gestartet: Flaschen dieses Durchgangs gleich richtig zeigen
      for (const b of this.bottles.values()) {
        const m = b.p.throws[st.round - 1];
        if (b.p.st === 'pop') (this.setVariant(b, 'open'), b.label.setText(m > 0 ? mText(m, b.slotW) : ''), fitText(b.label, b.slotW - 4, 0.5));
        if (b.p.st === 'burst') (this.setVariant(b, 'broken'), b.label.setText('PENG').setColor('#ff8a7a'));
      }
      for (const f of this.flags.values()) this.styleFlag(f, st);
    }
    this.primed = true;
  }

  private onPop(pop: SektPop) {
    const b = this.bottles.get(pop.pid);
    if (!b) return;
    const { x, y } = this.neck(b);
    // Viele Flaschen: keine schwebenden Texte – die Weite steht ohnehin über der Flasche
    const crowded = this.bottles.size > 8;
    b.label.setColor(GOLD);
    if (pop.burst) {
      this.setVariant(b, 'broken');
      b.glass.clearTint();
      this.juice.burst(x, y + 14 * b.k, 'foam', 30);
      this.juice.burst(x, y + 16 * b.k, 'spark', 14);
      this.juice.burst(x, y + 20 * b.k, 'puff', 8);
      this.juice.shake(2);
      this.juice.flash(0xfff4d6, 120);
      if (!crowded) this.juice.float(x, y + 2, 'PENG!', 'dmg');
      sfx('crack', { x, pitch: 0.8 });
      sfx('splash', { x, pitch: 1.3, vol: 0.8 });
      b.label.setText('PENG').setColor('#ff8a7a');
      if (this.time.now - this.burstSaid > 4000) {
        this.burstSaid = this.time.now;
        say(`Peng! ${possessive(spokenName(playerById(pop.pid)?.name))} Flasche ist geplatzt!`);
      }
      return;
    }
    if (pop.m <= 0) {
      this.setVariant(b, 'open');
      this.juice.burst(x, y, 'puff', 4);
      if (!crowded) this.juice.float(x, y + 2, 'Pfft …', 'info');
      sfx('pop', { x, pitch: 0.5, vol: 0.5 });
      b.label.setText('Pfft').setColor(LIGHT);
      return;
    }
    this.setVariant(b, 'open');
    const strong = clamp(pop.p, 0.3, 1);
    this.juice.burst(x, y, 'foam', Math.round(8 + strong * 18));
    if (pop.p > 0.7) this.juice.burst(x, y - 4, 'spark', 6);
    if (!crowded) this.juice.float(x, y + 2, 'PLOPP!', nightInk(b.color.hex));
    sfx('pop', { x, pitch: 1.25 - strong * 0.5, vol: 0.6 + strong * 0.5 });
    sfx('whoosh', { x, vol: 0.4, delay: 0.05 });
    if (pop.p > 0.8) this.rig.punch(0.03, 180);
    b.label.setText(mText(pop.m, b.slotW)).setColor(GOLD);
    fitText(b.label, b.slotW - 4, 0.5);
    const full = b.label.scale;
    b.label.setScale(full * 0.4);
    this.tweens.add({ targets: b.label, scale: full, duration: 260, ease: 'Back.Out' });
    this.flyCork(pop, b);
    // Guter Wurf: kleines Feuerwerk am Himmel über der Bar
    if (pop.m >= GOOD_M && this.time.now - this.lastFirework > 700) {
      this.lastFirework = this.time.now;
      // rechts neben der Flasche, aber nicht vor dem Mond
      const fx = Math.abs(x + 44 - MOON.x) < 48 ? x - 44 : x + 44;
      this.firework(clamp(fx, 40, 440), 62 + Math.random() * 16, 420);
    }
  }

  /** Korken fliegt im hohen Bogen (mit Schweif) aus dem Bild und landet auf den Dächern */
  private flyCork(pop: SektPop, b: Bottle) {
    const from = this.neck(b);
    const tx = LAUNCH_X + pop.m * PXM;
    const ty = LAND_Y;
    const arc = 90 + pop.m * 3.2;
    const dur = 700 + pop.m * 26;
    const key = `${pop.pid}-${pop.round}`;
    const img = this.add.image(from.x, from.y, ensureTex(this, 'sekt_cork', corkPix)).setDepth(300).setScale(b.k);
    this.flying.set(key, img);
    let trail = 0;
    let n = 0;
    const pos = (t: number) => ({ x: from.x + (tx - from.x) * t, y: from.y + (ty - from.y) * t - arc * 4 * t * (1 - t) });
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: dur,
      ease: 'Linear',
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        const at = pos(t);
        img.setPosition(at.x, at.y);
        img.setAngle(t * 900);
        img.setScale(b.k + (1 - b.k) * t);
        // Schweif aus Sektnebel mit ein paar Funken (etwas hinter dem Korken) – so bleibt er vor dem Nachthimmel gut zu verfolgen
        if (t > 0.04 && this.time.now - trail > 40) {
          trail = this.time.now;
          const back = pos(Math.max(0, t - 12 / Math.hypot(tx - from.x, 2 * arc)));
          this.juice.burst(back.x, back.y, 'puff', 1);
          if (++n % 3 === 0) this.juice.burst(back.x, back.y, 'spark', 1);
        }
      },
      onComplete: () => {
        img.destroy();
        this.flying.delete(key);
        this.juice.burst(tx, ty, 'puff', 4);
        this.juice.burst(tx, ty - 2, 'spark', 3);
        sfx('bonk', { x: clamp(tx - this.cameras.main.scrollX, 0, 480), pitch: 1.7, vol: 0.35 });
        this.placeFlag(pop);
      },
    });
  }

  private placeFlag(pop: SektPop) {
    const key = `${pop.pid}-${pop.round}`;
    if (this.flags.has(key)) return;
    const color = pcol(pop.pid);
    const x = LAUNCH_X + pop.m * PXM;
    const pole = this.add.image(x, LAND_Y + 2, ensureTex(this, `sekt_flag_${color.hex}`, () => flagPix(color.hex))).setOrigin(1 / 9, 1).setDepth(60 + pop.m / 100);
    const cork = this.add.image(x - 3, LAND_Y + 2, ensureTex(this, 'sekt_cork', corkPix)).setOrigin(0.5, 1).setAngle(80).setDepth(61);
    const f: Flag = { pid: pop.pid, round: pop.round, m: pop.m, x, pole, cork };
    this.flags.set(key, f);
    if (this.st) this.styleFlag(f, this.st);
    pole.setScale(1, 0.2);
    this.tweens.add({ targets: pole, scaleY: 1, duration: 220, ease: 'Back.Out' });
  }

  /** Aktueller Durchgang hell, ältere blass – am Ende nur noch die Bestweiten */
  private styleFlag(f: Flag, st: SektState) {
    const best = st.players[f.pid]?.best ?? 0;
    const on = st.sub === 'over' ? f.m === best && f.m > 0 && this.isBestFlag(f) : f.round === st.round;
    const hide = st.sub === 'over' && !on;
    f.pole.setAlpha(on ? 1 : 0.35).setVisible(!hide);
    f.cork.setAlpha(on ? 1 : 0.35).setVisible(!hide);
  }

  /** Bei gleicher Bestweite in zwei Durchgängen nur das erste Fähnchen zeigen */
  private isBestFlag(f: Flag) {
    for (const g of this.flags.values()) if (g.pid === f.pid && g.m === f.m && g.round < f.round) return false;
    return true;
  }

  private labeledFlags(): Flag[] {
    const st = this.st;
    if (!st) return [];
    const list = [...this.flags.values()].filter((f) => (st.sub === 'over' ? f.pole.visible && f.pole.alpha === 1 : f.round === st.round && (st.sub === 'show' || st.sub === 'shake')));
    // Nur die Weitesten beschriften (die Tafel nennt alle) – bei 12 Fähnchen wird es sonst Kraut und Rüben
    return list.sort((a, b) => b.m - a.m).slice(0, st.sub === 'over' ? 3 : 6);
  }

  // ---------------------------------------------------------------- Weiten-Schau

  /** Weitester Korken eines Durchgangs (oder insgesamt) */
  private farthest(round: number | null): { pid: string; m: number; round: number } | null {
    const st = this.st;
    if (!st) return null;
    let best: { pid: string; m: number; round: number } | null = null;
    for (const pop of st.pops) {
      if (pop.burst || pop.m <= 0 || (round !== null && pop.round !== round)) continue;
      if (!best || pop.m > best.m) best = { pid: pop.pid, m: pop.m, round: pop.round };
    }
    return best;
  }

  /** Kamera-Ziel: fliegender Korken oder sein Fähnchen */
  private focusOn(pid: string, round: number) {
    const key = `${pid}-${round}`;
    return () => {
      const img = this.flying.get(key);
      if (img) return { x: img.x, y: Math.max(140, img.y) };
      const f = this.flags.get(key);
      return f ? { x: f.x - 40, y: 170 } : null;
    };
  }

  private startShow(st: SektState, first: boolean) {
    const top = this.farthest(st.round);
    if (!top) {
      this.showBanner(st.players && Object.values(st.players).some((p) => p.throws[st.round - 1] < 0) ? 'ALLES GEPLATZT!' : 'KEIN KORKEN …', 'Nächster Durchgang!', SEKT.SHOW_MS - 400);
      return;
    }
    const go = () => this.rig.follow(this.focusOn(top.pid, top.round), 1.25);
    if (first) this.rig.follow(this.focusOn(top.pid, top.round), 1.25, { cut: true });
    else this.time.delayedCall(350, go);
    this.time.delayedCall(first ? 200 : 1800, () => {
      if (this.st?.sub !== 'show' || this.st.round !== st.round) return;
      const c = pcol(top.pid);
      // Name + Weite sagt der Sprecher – das Banner zeigt nur Symbol, Name und Durchgang
      this.showBanner(fmtM(top.m), `🍾 ${nameOf(top.pid)} · Durchgang ${st.round}`, SEKT.SHOW_MS - 2100, nightInk(c.hex));
      sfx('coin');
      say(`${spokenName(playerById(top.pid)?.name)}: ${spoken(top.m)} Meter`);
      // Rekord (weiter als alles aus den Durchgängen davor) oder richtig weit: kleines Feuerwerk über dem Fähnchen
      const before = Math.max(0, ...st.pops.filter((p) => p.round < st.round && !p.burst).map((p) => p.m));
      if (top.m >= GOOD_M - 5 || (st.round > 1 && top.m > before)) {
        const fx = LAUNCH_X + top.m * PXM;
        this.firework(fx - 64, 96, 250);
        this.firework(fx + 4, 86, 650, true);
      }
    });
  }

  private startOver(st: SektState, first: boolean) {
    for (const f of this.flags.values()) this.styleFlag(f, st);
    const top = this.farthest(null);
    if (!top) {
      this.rig.follow(HOME, 1);
      this.showBanner('KEIN SIEGER', '💥 Alle Flaschen geplatzt!', SEKT.OVER_MS);
      sfx('lose');
      return;
    }
    // Gleiche Bestweite: Fähnchen aus dem ersten Durchgang mit dieser Weite
    const firstRound = [...this.flags.values()].filter((f) => f.pid === top.pid && f.m === top.m).sort((a, b) => a.round - b.round)[0]?.round ?? top.round;
    this.rig.follow(this.focusOn(top.pid, firstRound), 1.4, { cut: first });
    this.time.delayedCall(first ? 100 : 900, () => {
      if (this.st?.sub !== 'over') return;
      const winners = Object.entries(st.players).filter(([, p]) => p.best === top.m).map(([id]) => id);
      const names = winners.map((id) => nameOf(id)).join(' & ');
      this.showBanner(winners.length > 1 ? 'GLEICHSTAND!' : `SIEG: ${names}`, `${winners.length > 1 ? `🤝 ${names} · ` : '🍾 '}${fmtM(top.m)}`, SEKT.OVER_MS, nightInk(pcol(winners[0]).hex));
      sfx('fanfare');
      const f = this.flags.get(`${top.pid}-${firstRound}`);
      if (f) {
        this.juice.burst(f.x, LAND_Y - 30, 'confetti', 50);
        this.firework(f.x - 56, 114, 200);
        this.firework(f.x + 14, 104, 600, true);
        this.firework(f.x - 20, 122, 1100, true);
      }
      say(winners.length > 1 ? `Gleichstand mit ${spoken(top.m)} Metern!` : `${spokenName(playerById(top.pid)?.name)} gewinnt mit ${spoken(top.m)} Metern!`);
    });
  }

  // ---------------------------------------------------------------- HUD

  private showBanner(text: string, sub: string, ms: number, color = GOLD) {
    this.tweens.killTweensOf([this.bannerTxt, this.bannerSub, this.bannerPlate]);
    // Weiten-Schau/Endstand: rechts steht die Tafel → Banner links daneben
    const side = this.st?.sub === 'show' || this.st?.sub === 'over';
    const cx = side ? 172 : 240;
    const maxW = side ? 316 : 440;
    this.bannerTxt.setPosition(cx, 88).setText(text).setColor(color).setAlpha(1);
    fitText(this.bannerTxt, maxW - 10, 0.4);
    const base = this.bannerTxt.scale;
    this.bannerSub.setPosition(cx, 106).setText(sub).setAlpha(1);
    fitText(this.bannerSub, maxW, 0.55);
    const w = Math.max(this.bannerTxt.displayWidth, this.bannerSub.displayWidth) + 18;
    const h = sub ? 44 : 32;
    this.bannerPlate.setPosition(cx, 74 + h / 2).setSize(w, h).setDisplaySize(w, h).setVisible(true).setAlpha(1);
    this.bannerTxt.setScale(base * 0.3);
    this.tweens.add({ targets: this.bannerTxt, scale: base, duration: 320, ease: 'Back.Out' });
    this.tweens.add({ targets: [this.bannerTxt, this.bannerSub, this.bannerPlate], alpha: 0, delay: Math.max(400, ms - 300), duration: 300 });
  }

  private hideBanner() {
    this.tweens.killTweensOf([this.bannerTxt, this.bannerSub, this.bannerPlate]);
    this.bannerPlate.setVisible(false);
    this.bannerTxt.setText('');
    this.bannerSub.setText('');
  }

  private buildIntro(st: SektState) {
    const n = st.order.length;
    this.intro.add(panel(this, 76, 34, 328, 102));
    this.intro.add(ink(this, 240, 43, 'SEKTKORKEN', { size: 16, color: RED_INK }));
    // Text-Diät: Piktogramme + Fakten statt vier Zeilen (Daumen/Schütteln zeigt die Regelkarte)
    const facts: Fact[] = [
      ['💪', 'Druck = weiter'],
      ['🟥', 'zu lang = PENG'],
      st.rounds > 1 ? ['🔁', `${st.rounds}× · bester zählt`] : ['⚡', 'Blitz: 1 Wurf'],
      ['🍾', `${n} Flaschen`],
    ];
    this.intro.add(introFacts(this, 'sekt', 240, 60, facts, { maxW: 310 }).objs);
  }

  private renderBoard(st: SektState) {
    const show = st.sub === 'show' || st.sub === 'over';
    const rows = st.order.map((id) => {
      const p = st.players[id];
      const m = st.sub === 'over' ? p?.best ?? 0 : p?.throws[st.round - 1] ?? 0;
      return { id, m };
    });
    const key = show ? JSON.stringify([st.sub, st.round, rows]) : '';
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.board.removeAll(true);
    if (!show) return;
    rows.sort((a, b) => b.m - a.m);
    this.rig.hud(() => {
      const w = 132;
      const x0 = 480 - w - 3;
      const rowH = rows.length > 9 ? 10 : 12;
      const top = 40;
      this.board.add(panel(this, x0, top, w, 25 + rows.length * rowH));
      this.board.add(ink(this, x0 + 7, top + 6, st.sub === 'over' ? 'BESTWEITE' : `DURCHGANG ${st.round}`, { origin: [0, 0], color: RED_INK }).setScale(0.75));
      rows.forEach((r, i) => {
        const y = top + 18 + i * rowH + rowH / 2;
        const c = pcol(r.id);
        this.board.add(this.add.rectangle(x0 + 9, y, 6, 6, c.num).setStrokeStyle(1, 0x2d1b12));
        const nm = ink(this, x0 + 15, y, nameOf(r.id), { origin: [0, 0.5] });
        fitText(nm, 62, 0.55);
        this.board.add(nm);
        const v = r.m > 0 ? fmtM(r.m) : r.m < 0 ? 'PENG' : '–';
        const t = ink(this, x0 + w - 6, y, v, { origin: [1, 0.5], color: r.m < 0 ? RED_INK : undefined });
        fitText(t, 48, 0.55);
        this.board.add(t);
      });
    });
  }

  // ---------------------------------------------------------------- Bild für Bild

  update(time: number) {
    const st = this.st;
    if (!st) return;
    // Kopfzeile + Ansage
    const sec = this.countdown.seconds;
    const round = `DURCHGANG ${Math.max(1, st.round)}/${st.rounds}`;
    const head = st.sub === 'intro' ? 'SEKTKORKEN' : st.sub === 'shake' ? `${round}  ·  ${sec} s` : st.sub === 'over' ? 'ENDSTAND' : round;
    if (this.head.text !== head) {
      this.head.setText(head);
      this.headPlate.setSize(this.head.width + 20, 18).setDisplaySize(this.head.width + 20, 18);
    }
    const waiting = st.order.filter((id) => st.players[id]?.st === 'wait').length;
    const call =
      st.sub === 'countdown' ? (waiting ? `Daumen auf den Korken! (${waiting} fehlen)` : 'Alle Daumen drauf!')
      : st.sub === 'shake' ? '📳 Schütteln · 👍 los = PLOPP · 🟥 = PENG'
      : '';
    if (this.call.text !== call) this.call.setText(call);
    this.big.setText(st.sub === 'countdown' && sec > 0 ? String(sec) : '');

    // Rote Zone weich nachziehen
    this.redShow += (st.red - this.redShow) * 0.35;
    const blink = Math.floor(time / 110) % 2 === 0;
    let creak = false;
    for (const b of this.bottles.values()) {
      const p = b.p;
      const live = p.st === 'in';
      b.pv += ((live || p.st === 'pop' || p.st === 'burst' ? p.p : 0) - b.pv) * (live ? 0.35 : 0.2);
      b.thumb.setVisible(live && (st.sub === 'countdown' || st.sub === 'shake'));
      // Wackeln beim Schütteln, Zittern im Roten
      const s = live && st.sub === 'shake' ? clamp(p.s, 0, 1.2) : 0;
      const jit = live && p.danger > 0 ? (Math.random() - 0.5) * 4 : 0;
      b.box.setAngle(Math.sin(time * 0.045 + p.slot * 1.7) * s * 8 + jit);
      b.box.setY(BAR_TOP - Math.abs(Math.sin(time * 0.045 + p.slot)) * s * 2.5);
      if (live && p.danger > 0) {
        b.glass.setTint(blink ? 0xff8f80 : 0xffffff);
        creak = true;
      } else if (b.glass.isTinted) b.glass.clearTint();
    }
    if (creak && time - this.lastCreak > 260) {
      this.lastCreak = time;
      sfx('tick', { pitch: 0.6, vol: 0.5 });
    }
    this.drawGauges(time, st);
    // Namen über den gelandeten Korken
    this.tags.update(
      this.labeledFlags().map((f) => {
        const c = pcol(f.pid);
        return { id: `${f.pid}-${f.round}`, x: f.x + 3, y: LAND_Y - 34, name: nameOf(f.pid), color: nightInk(c.hex), dot: c.num };
      }),
    );
  }

  /** Druckanzeige neben jeder Flasche: Füllung, wandernde rote Zone, Markierung */
  private drawGauges(time: number, st: SektState) {
    const g = this.gauges;
    g.clear();
    const showRed = st.sub === 'countdown' || st.sub === 'shake';
    const pulse = 0.55 + 0.2 * Math.sin(time / 120);
    for (const b of this.bottles.values()) {
      const k = b.k;
      const gh = Math.round(36 * k);
      const gw = Math.round(3 * k + 2);
      const gx = Math.round(b.x + 8 * k + 3);
      const gy = BAR_TOP - 2;
      const top = gy - gh;
      g.fillStyle(0x090b1a, 1).fillRect(gx - 1, top - 1, gw + 2, gh + 2);
      g.fillStyle(0x283062, 1).fillRect(gx, top, gw, gh);
      const red = showRed ? this.redShow : SEKT.RED_START;
      const ry = Math.round(gy - gh * red);
      g.fillStyle(0xc0392b, showRed ? pulse : 0.35).fillRect(gx, top, gw, ry - top);
      const done = b.p.st !== 'in';
      const pv = clamp(b.pv, 0, 1);
      const fh = Math.round(gh * pv);
      if (fh > 0) {
        const danger = b.p.danger > 0 && !done;
        const col = b.p.st === 'burst' ? 0xe0503f : danger ? (Math.floor(time / 110) % 2 ? 0xff4030 : 0xfff4d6) : pv < 0.45 ? 0x46b04a : pv < 0.7 ? 0xffd25e : 0xf0973a;
        g.fillStyle(col, done ? 0.55 : 1).fillRect(gx, gy - fh, gw, fh);
        g.fillStyle(0xffffff, done ? 0.4 : 0.9).fillRect(gx - 1, gy - fh, gw + 2, 1);
      }
      if (showRed) g.fillStyle(0xffe0d0, 1).fillRect(gx - 1, ry, gw + 2, 1);
    }
  }
}
