import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { WACKEL, WACKEL_HAZARD_ICON, type WackelFx, type WackelPlatform, type WackelPlayer, type WackelStage, type WackelState, wackelStage } from '../../shared/wackel';
import { SHIRTS, SKINS } from '../../shared/avatar';
import * as A from '../art/wackel';
import {
  BRIDGE_TOP,
  BRIDGE_W,
  GERUEST_FLAG,
  GERUEST_TARP,
  bridgeBeamPix,
  bridgePillarPix,
  duckSignPix,
  geruestFlagPix,
  geruestTarpPix,
  wackelBackdropFor,
  wackelLayers,
  wackelPlatArt,
} from '../art/wackelStages';
import { sumoRing } from '../art/sumo';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { pcol } from './playerColor';
import { Countdown, ensureTex, ink, panel, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { hintArrow, roundGoal, roundScore } from './hinweis';

type Img = Phaser.GameObjects.Image;

interface Doll {
  id: string;
  /** Rumpf, Kopf, Arm L, Arm R, Bein L, Bein R */
  imgs: Img[];
  dizzy: Img;
  swim: Phaser.GameObjects.Container;
  /** Interpolierte Pose (18 Werte) */
  pose: number[];
  alive: boolean;
  stun: boolean;
  color: string;
}

/** Reihenfolge beim Zeichnen: hinten → vorne */
const DRAW_ORDER = [2, 4, 5, 0, 3, 1];

/** Was im Sudden Death passiert (Banner, HUD-Kürzel) – je nach Bühne */
const SUDDEN: Record<string, { hud: string; title: string; sub: string; say: string }> = {
  wave: { hud: 'FLUT', title: 'DAS WASSER STEIGT!', sub: 'Hoch mit euch – oder platsch!', say: 'Das Wasser steigt!' },
  hook: { hud: 'FLUT', title: 'DAS WASSER STEIGT!', sub: 'Hoch mit euch – oder platsch!', say: 'Das Wasser steigt!' },
  wind: { hud: 'STURM', title: 'STURM!', sub: '💨 Dauerböe · Bretter brechen!', say: 'Sturm! Die Bretter brechen!' },
  bridge: { hud: 'FINALE', title: 'ABGEKOPPELT!', sub: '🚃 Hinten weg – ab nach vorn!', say: 'Die Waggons werden abgekoppelt! Ab nach vorn!' },
};

/** Wackel-Prügelei: labbrige Puppen auf Steg, Kutter, Baugerüst oder Güterzug – wer fällt runter? */
export class WackelScene extends Phaser.Scene {
  private latest: WackelState | null = null;
  private dolls = new Map<string, Doll>();
  private plats: { p: WackelPlatform; img: Img }[] = [];
  private builtStage = '';
  private bg: Img | null = null;
  private water!: Phaser.GameObjects.Rectangle;
  private foam!: Phaser.GameObjects.Rectangle;
  private wave!: Img;
  private hook!: Img;
  private rope!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private hudKey = '';
  private phaseKey = '';
  private round = 0;
  private suddenShown = false;
  private fxSeen = 0;
  private clock = new Countdown();
  private juice!: Juice;
  private cheerRound = 0;
  private waveOn = false;
  /** Bühnen-Deko der neuen Bühnen (wird bei jedem Bühnenwechsel neu gebaut) */
  private deco: Phaser.GameObjects.GameObject[] = [];
  private layers: { ts: Phaser.GameObjects.TileSprite; speed: number }[] = [];
  private flag: Img | null = null;
  private tarp: Img | null = null;
  private beam: Img | null = null;
  private pillar: Img | null = null;
  private sign: Img | null = null;
  private alert: Phaser.GameObjects.Container | null = null;
  private alertKey = '';
  private streakAt = 0;
  private bridgeOn = false;
  /** Brücken pro Runde (nur die erste wird angesagt) */
  private bridgeSaid = 0;
  private dropSeen = new Set<string>();

  constructor() {
    super('wackel');
  }

  create() {
    this.latest = null;
    this.dolls.clear();
    this.plats = [];
    this.builtStage = '';
    this.bg = null;
    this.hudKey = '';
    this.phaseKey = '';
    this.round = 0;
    this.suddenShown = false;
    this.fxSeen = 0;
    this.cheerRound = 0;
    this.waveOn = false;
    this.deco = [];
    this.layers = [];
    this.flag = this.tarp = this.beam = this.pillar = this.sign = null;
    this.alert = null;
    this.alertKey = '';
    this.streakAt = 0;
    this.bridgeOn = false;
    this.bridgeSaid = 0;
    this.dropSeen = new Set();
    this.juice = new Juice(this, { depth: 1650 });

    this.water = this.add.rectangle(0, WACKEL.SEA_Y, WORLD.W, WORLD.H - WACKEL.SEA_Y, 0x2b6ba6, 0.45).setOrigin(0, 0).setDepth(60);
    this.foam = this.add.rectangle(0, WACKEL.SEA_Y, WORLD.W, 2, 0xeaf8ff, 0.8).setOrigin(0, 0).setDepth(61);
    this.wave = this.add.image(-200, 0, ensureTex(this, 'wk_wave', A.wackelWavePix)).setOrigin(0.5, 1).setDepth(58).setVisible(false);
    this.hook = this.add.image(-50, -50, ensureTex(this, 'wk_hook', A.wackelHookPix)).setOrigin(0.5, 0.78).setDepth(40).setVisible(false);
    this.rope = this.add.graphics().setDepth(39);
    this.hud = this.add.container(0, 0).setDepth(2000);
    this.banner = txt(this, WORLD.W / 2, 92, '', { size: 16, color: '#ffd25e' }).setDepth(2001);
    this.sub = txt(this, WORLD.W / 2, 116, '', { size: 8, wrap: 420 }).setDepth(2001);
    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Aufbau

  private buildStage(st: WackelState) {
    if (this.builtStage === st.stage) return;
    this.builtStage = st.stage;
    const stage = wackelStage(st.stage);
    this.bg?.destroy();
    this.bg = this.add.image(0, 0, ensureTex(this, `wk_bg_${st.stage}`, () => wackelBackdropFor(st.stage))).setOrigin(0, 0).setDepth(-1000);
    for (const { img } of this.plats) img.destroy();
    this.plats = [];
    // Gleiche Platzierung wie das Vorschaubild der Bühnenwahl (art/wackelStages.ts)
    for (const p of stage.platforms) {
      const a = wackelPlatArt(stage, p);
      const img = this.add.image(a.x, a.y, ensureTex(this, a.key, a.make)).setOrigin(a.ox, a.oy).setDepth(a.depth);
      this.plats.push({ p, img });
    }
    this.hook.setVisible(stage.hazard === 'hook');
    this.rope.clear();
    const sea = stage.fallY === undefined;
    this.water.setVisible(sea);
    this.foam.setVisible(sea);
    this.buildDeco(stage);
  }

  /** Parallax-Ebenen, Fahne/Plane, Brücke + Warnschild – nur auf Gerüst und Zug */
  private buildDeco(stage: WackelStage) {
    for (const o of this.deco) o.destroy();
    this.deco = [];
    this.layers = [];
    this.flag = this.tarp = this.beam = this.pillar = this.sign = null;
    this.alert = null;
    this.alertKey = '';
    for (const l of wackelLayers(stage.id)) {
      const key = ensureTex(this, l.key, l.make);
      const tex = this.textures.get(key).getSourceImage() as HTMLCanvasElement;
      const ts = this.add.tileSprite(0, l.y, WORLD.W, tex.height, key).setOrigin(0, 0).setDepth(l.depth);
      this.layers.push({ ts, speed: l.speed });
      this.deco.push(ts);
    }
    if (stage.hazard === 'wind') {
      for (let f = 0; f < 3; f++) ensureTex(this, `wk_flag_${f}`, () => geruestFlagPix(f));
      this.flag = this.add.image(GERUEST_FLAG.x, GERUEST_FLAG.y, 'wk_flag_0').setOrigin(0, 0).setDepth(4);
      this.tarp = this.add.image(GERUEST_TARP.x + GERUEST_TARP.w / 2, GERUEST_TARP.y, ensureTex(this, 'wk_tarp', geruestTarpPix)).setOrigin(0.5, 0).setDepth(4);
      this.deco.push(this.flag, this.tarp);
    }
    if (stage.hazard === 'bridge') {
      for (const t of [0, 1]) {
        ensureTex(this, `wk_beam_${t}`, () => bridgeBeamPix(t));
        ensureTex(this, `wk_pillar_${t}`, () => bridgePillarPix(t));
      }
      for (const f of [0, 1]) ensureTex(this, `wk_duck_${f}`, () => duckSignPix(f));
      this.beam = this.add.image(-200, BRIDGE_TOP, 'wk_beam_0').setOrigin(0.5, 0).setDepth(30).setVisible(false);
      this.pillar = this.add.image(-200, (stage.bridgeY ?? 155) - 2, 'wk_pillar_0').setOrigin(0.5, 0).setDepth(1).setVisible(false);
      this.sign = this.add.image(458, 96, 'wk_duck_0').setOrigin(0.5, 0).setDepth(35).setVisible(false);
      this.deco.push(this.beam, this.pillar, this.sign);
    }
  }

  private ensureDoll(id: string, p: WackelPlayer): Doll | null {
    let d = this.dolls.get(id);
    if (d) return d;
    const pl = playerById(id);
    if (!pl) return null;
    const shirt = SHIRTS[pl.look.shirt] ?? '#ffffff';
    const skin = SKINS[pl.look.skin] ?? SKINS[0];
    const torso = ensureTex(this, `wk_torso_${pl.look.shirt}`, () => A.wackelTorsoPix(shirt));
    const arm = ensureTex(this, `wk_arm_${pl.look.shirt}_${pl.look.skin}`, () => A.wackelArmPix(shirt, skin));
    const leg = ensureTex(this, 'wk_leg', A.wackelLegPix);
    const head = ensurePortrait(this, pl.look);
    const imgs = [
      this.add.image(0, 0, torso),
      this.add.image(0, 0, head).setOrigin(0.5, 0.62),
      this.add.image(0, 0, arm).setOrigin(0.5, 0.5),
      this.add.image(0, 0, arm).setOrigin(0.5, 0.5),
      this.add.image(0, 0, leg).setOrigin(0.5, 0.5),
      this.add.image(0, 0, leg).setOrigin(0.5, 0.5),
    ];
    const idx = this.dolls.size;
    DRAW_ORDER.forEach((part, k) => imgs[part].setDepth(10 + idx * 0.1 + k * 0.01));
    const dizzy = this.add.image(0, 0, ensureTex(this, 'wk_dizzy', A.wackelDizzyPix)).setOrigin(0.5, 0.62).setDepth(10 + idx * 0.1 + 0.06).setVisible(false);
    const swim = this.add.container(p.x, p.y).setDepth(62).setVisible(false);
    swim.add(this.add.image(0, -1, head).setOrigin(0.5, 1));
    swim.add(this.add.image(0, 3, ensureTex(this, `sumo_ring_${shirt}`, () => sumoRing(shirt))).setOrigin(0.5, 1));
    d = { id, imgs, dizzy, swim, pose: p.parts.length === 18 ? [...p.parts] : [], alive: p.alive, stun: p.stun, color: shirt };
    this.dolls.set(id, d);
    return d;
  }

  // ---------------------------------------------------------------- Frame

  update(_t: number, dtMs: number) {
    const st = this.latest;
    if (!st || this.juice.frozen) return;
    const now = this.time.now;
    for (const [id, p] of Object.entries(st.players)) {
      const d = this.dolls.get(id);
      if (!d) continue;
      if (!d.alive) {
        d.swim.setY(p.y + Math.sin(now / 320 + p.x) * 1.2);
        continue;
      }
      if (p.parts.length !== 18) continue;
      if (d.pose.length !== 18) d.pose = [...p.parts];
      for (let i = 0; i < 18; i++) {
        if (i % 3 === 2) {
          // Winkel auf kürzestem Weg
          let diff = p.parts[i] - d.pose[i];
          diff = ((((diff + 180) % 360) + 360) % 360) - 180;
          d.pose[i] += diff * 0.5;
        } else d.pose[i] += (p.parts[i] - d.pose[i]) * 0.5;
      }
      for (let k = 0; k < 6; k++) {
        const img = d.imgs[k];
        img.setPosition(d.pose[k * 3], d.pose[k * 3 + 1]).setAngle(d.pose[k * 3 + 2]);
        if (k === 1) {
          img.setFlipX(p.f < 0);
          d.dizzy.setPosition(img.x, img.y).setAngle(img.angle).setFlipX(p.f < 0).setVisible(p.stun);
        }
      }
      // Beim Festhalten leicht zittern
      if (p.held) d.imgs[1].setX(d.imgs[1].x + Math.sin(now / 30) * 0.7);
    }
    // Wasser
    const seaY = st.sea;
    this.water.setY(seaY).setSize(WORLD.W, Math.max(0, WORLD.H - seaY));
    this.foam.setY(seaY - 1 + Math.sin(now / 400));
    // Welle
    if (st.wave) {
      this.wave.setVisible(true).setPosition(st.wave[0], seaY + 4).setFlipX(st.wave[1] < 0);
      if (!this.waveOn) {
        this.waveOn = true;
        sfx('whoosh', { x: st.wave[0], vol: 0.8, pitch: 0.6 });
      }
      if (st.wave[0] > -40 && st.wave[0] < 520 && Math.random() < 0.25) this.juice.burst(st.wave[0] + st.wave[1] * 20, seaY - 14, 'splash', 2);
    } else {
      this.wave.setVisible(false);
      this.waveOn = false;
    }
    // Kutter schaukelt, Haken pendelt
    for (const { p, img } of this.plats) if (p.rock) img.setAngle(st.tilt / 10);
    if (st.hook) {
      const stage = wackelStage(st.stage);
      this.hook.setPosition(st.hook[0], st.hook[1]);
      this.rope.clear();
      if (stage.hookPivot) {
        this.rope.lineStyle(1, 0x5c6168, 1);
        this.rope.lineBetween(stage.hookPivot.x, stage.hookPivot.y, st.hook[0], st.hook[1] - 8);
      }
    }
    this.updateDeco(st, now, dtMs);
    if (st.sub === 'countdown') this.banner.setText(String(Math.max(1, this.clock.seconds)));
  }

  /** Gerüst und Zug: Landschaft rast vorbei, Fahne/Plane im Wind, Brücke + Warnschild, wegbrechende Bretter/Waggons */
  private updateDeco(st: WackelState, now: number, dtMs: number) {
    const stage = wackelStage(st.stage);
    const dt = Math.min(dtMs, 50) / 1000;
    for (const l of this.layers) l.ts.tilePositionX += l.speed * dt;
    // Sudden Death: Bretter wackeln und fallen, Waggons rollen zurück (Index = Plattform)
    const drops = new Map(st.drop.map((d) => [d.i, d]));
    this.plats.forEach(({ p, img }, i) => {
      if (stage.fallY === undefined) return;
      const d = drops.get(i);
      const a = wackelPlatArt(stage, p);
      let x = a.x;
      let y = a.y;
      if (p.kind === 'wagon') y += Math.floor(now / 70 + i * 3) % 5 === 0 ? 1 : 0;
      if (d) {
        if (d.warn > 0) {
          // Vorwarnung: zittern, Funken an der Kupplung bzw. knarzende Bretter
          x += Math.round(Math.sin(now / 25 + i) * (d.warn < 900 ? 1.5 : 0.8));
          img.setTint(Math.floor(now / 140) % 2 ? 0xffb0a0 : 0xffffff);
          if (Math.random() < 0.12) this.juice.burst(p.kind === 'wagon' ? p.x + p.w : p.x + Math.random() * p.w, p.y + (p.kind === 'wagon' ? 36 : 4), p.kind === 'wagon' ? 'spark' : 'wood', 2);
        } else {
          img.clearTint();
          x += d.dx;
          y += d.dy;
          img.setAngle(p.kind === 'plank' ? Math.min(40, d.dy * 0.35) * (i % 2 ? 1 : -1) : 0);
          img.setAlpha(p.kind === 'plank' ? Math.max(0, 1 - d.dy / 130) : 1);
        }
      }
      img.setPosition(x, y);
    });
    // Wind: Fahne flattert (schneller, sobald eine Böe kommt), Plane schwingt, Windlinien
    const w = st.wind;
    if (this.flag && this.tarp) {
      const dir = w ? w[0] : 1;
      const blowing = !!w && w[1] === 0;
      const rate = blowing ? 60 : w ? 110 : 420;
      this.flag.setTexture(`wk_flag_${Math.floor(now / rate) % 3}`).setFlipX(dir < 0).setX(dir < 0 ? GERUEST_FLAG.x - 24 : GERUEST_FLAG.x);
      const sway = blowing ? (w![2] / 100) * 0.9 : w ? 0.25 + Math.sin(now / 90) * 0.12 : Math.sin(now / 900) * 0.08;
      this.tarp.setAngle(-dir * sway * 40 + Math.sin(now / 70) * (blowing ? 4 : 1)).setScale(1 - (blowing ? 0.25 : 0), 1);
      if (blowing && now > this.streakAt) {
        this.streakAt = now + 45;
        this.windStreak(dir, w![2] / 100);
      }
    }
    // Brücke: Warnschild blinkt (immer schneller), dann rauscht sie von rechts durch
    const br = st.bridge;
    if (this.beam && this.pillar && this.sign) {
      const warn = !!br && br[1] > 0;
      this.sign.setVisible(warn);
      if (warn) {
        const rate = br![1] < 800 ? 90 : 200;
        this.sign.setTexture(`wk_duck_${Math.floor(now / rate) % 2}`).setY(96 + Math.sin(now / 80) * 1);
      }
      const crossing = !!br && br[1] === 0;
      this.beam.setVisible(crossing);
      this.pillar.setVisible(crossing);
      if (crossing) {
        this.beam.setTexture(`wk_beam_${br![2]}`).setX(br![0]);
        this.pillar.setTexture(`wk_pillar_${br![2]}`).setX(br![0]);
        if (!this.bridgeOn) {
          this.bridgeOn = true;
          sfx('whoosh', { x: 470, vol: 1, pitch: 0.5 });
          this.juice.shake(1);
        }
      } else this.bridgeOn = false;
    }
    this.drawAlert(st, now);
  }

  /** Großer Hinweis oben: „BÖE →“ bzw. „DUCKEN!“ mit Countdown-Balken (≥ 1,5 s vorher) */
  private drawAlert(st: WackelState, now: number) {
    let key = '';
    let text = '';
    let left = 0;
    let total = 1;
    let dir = 0;
    if (st.wind && st.sub === 'play') {
      dir = st.wind[0];
      key = `wind${dir}-${st.wind[1] > 0}`;
      text = st.wind[1] > 0 ? 'BÖE KOMMT!' : 'STURMBÖE!';
      left = st.wind[1];
      total = WACKEL.WIND_WARN_MS;
    } else if (st.bridge && st.bridge[1] > 0 && st.sub === 'play') {
      key = 'bridge';
      text = 'BRÜCKE! DUCKEN!';
      left = st.bridge[1];
      total = WACKEL.BRIDGE_WARN_MS;
    }
    if (key !== this.alertKey) {
      this.alertKey = key;
      this.alert?.destroy();
      this.alert = null;
      if (!key) return;
      // in der Aufwärmrunde liegt oben die AUFWÄRMEN-Leiste samt Bühnenwahl → tiefer
      const c = this.add.container(240, getState()?.phase === 'intro' ? 94 : 44).setDepth(1990);
      const t = txt(this, 0, 0, text, { size: 16, color: key === 'bridge' ? '#ff8a6a' : '#ffffff' }).setOrigin(0.5, 0);
      c.add(t);
      if (dir) {
        // Pfeil in Windrichtung
        const g = this.add.graphics();
        const x0 = dir > 0 ? t.displayWidth / 2 + 8 : -t.displayWidth / 2 - 8;
        g.fillStyle(0x2d1b12, 1).fillTriangle(x0 + dir * 22, 9, x0 + dir * 8, 0, x0 + dir * 8, 18).fillRect(Math.min(x0, x0 + dir * 10), 5, 10, 8);
        g.fillStyle(0xffffff, 1).fillTriangle(x0 + dir * 19, 9, x0 + dir * 9, 3, x0 + dir * 9, 15).fillRect(Math.min(x0 + dir, x0 + dir * 9), 7, 8, 4);
        c.add(g);
      }
      // Brücke: 🕹 + wippender Pfeil nach unten (= Stick runter, ducken) neben dem Hinweis – wie auf der Regelkarte
      if (key === 'bridge') {
        c.add(txt(this, -t.displayWidth / 2 - 14, 9, '🕹', { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(0.8));
        c.add(hintArrow(this, t.displayWidth / 2 + 12, 16, 'down', '#ff8a6a', 1.5));
      }
      const barBg = this.add.rectangle(-60, 21, 120, 4, 0x2d1b12, 0.8).setOrigin(0, 0);
      const bar = this.add.rectangle(-59, 22, 118, 2, key === 'bridge' ? 0xff8a6a : 0xffffff).setOrigin(0, 0).setName('bar');
      c.add([barBg, bar]);
      if (left <= 0) {
        barBg.setVisible(false);
        bar.setVisible(false);
      }
      this.alert = c;
      c.setScale(0.6);
      this.tweens.add({ targets: c, scale: 1, duration: 200, ease: 'Back.out' });
      if (key === 'bridge') {
        sfx('whistle', { vol: 0.9, pitch: 1.3 });
        sfx('whistle', { vol: 0.7, pitch: 1.3, delay: 0.35 });
        if (this.bridgeSaid++ === 0) say('Brücke! Ducken!');
      } else if (left > 0) {
        sfx('whoosh', { vol: 0.5, pitch: 0.45 });
      }
    }
    if (this.alert) {
      const bar = this.alert.getByName('bar') as Phaser.GameObjects.Rectangle | null;
      if (bar && left > 0) bar.setScale(Math.max(0, Math.min(1, left / total)), 1);
      this.alert.setAlpha(left > 0 && left < 700 ? (Math.floor(now / 90) % 2 ? 1 : 0.55) : 1);
    }
  }

  private windStreak(dir: number, f: number) {
    const y = 40 + Math.random() * 200;
    const len = 14 + Math.random() * 26;
    const x0 = dir > 0 ? -len : WORLD.W + len;
    const s = this.add.rectangle(x0, y, len, 2, 0xffffff, 0.6 + f * 0.3).setDepth(50);
    this.tweens.add({ targets: s, x: x0 + dir * (WORLD.W + len * 2), duration: 380 + Math.random() * 200, onComplete: () => s.destroy() });
    if (Math.random() < 0.15) this.juice.burst(dir > 0 ? 10 : 470, y, 'puff', 1);
  }

  // ---------------------------------------------------------------- Zustand

  private resetRound(st: WackelState) {
    this.suddenShown = false;
    this.bridgeSaid = 0;
    for (const [id, p] of Object.entries(st.players)) {
      const d = this.ensureDoll(id, p);
      if (!d) continue;
      this.tweens.killTweensOf([...d.imgs, d.swim]);
      d.alive = p.alive;
      d.stun = false;
      d.pose = p.parts.length === 18 ? [...p.parts] : [];
      for (const img of d.imgs) img.setVisible(p.alive).setAlpha(1).setScale(1);
      d.dizzy.setVisible(false);
      d.swim.setVisible(false);
    }
    for (const { img } of this.plats) img.clearTint().setAlpha(1).setAngle(0);
  }

  private onState(s: GameState) {
    if (s.mini?.kind !== 'wackel') return;
    const st = s.mini.state;
    this.latest = st;
    this.buildStage(st);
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
    const stage = wackelStage(st.stage);
    for (const [id, p] of Object.entries(st.players)) {
      const d = this.ensureDoll(id, p);
      if (!d) continue;
      if (d.alive && !p.alive) {
        d.alive = false;
        if (stage.fallY === undefined) this.platsch(d, p);
        else this.sturz(d, p, st.fx.some((f) => f.type === 'swept' && f.id === id));
      } else if (!d.alive && p.alive && st.sub === 'play') {
        // Aufwärmrunde: neue Puppe mitten in der Runde
        this.tweens.killTweensOf([...d.imgs, d.swim]);
        d.alive = true;
        d.stun = false;
        d.pose = p.parts.length === 18 ? [...p.parts] : [];
        for (const img of d.imgs) img.setVisible(true).setAlpha(1).setScale(1);
        d.dizzy.setVisible(false);
        d.swim.setVisible(false);
        this.juice.burst(p.x, p.y - 10, 'spark', 10);
        sfx('pop', { x: p.x, pitch: 1.3 });
      }
    }
    for (const f of st.fx) {
      if (f.seq <= this.fxSeen) continue;
      this.fxSeen = f.seq;
      this.effect(f);
    }
    if (st.sudden && !this.suddenShown) {
      this.suddenShown = true;
      const sd = SUDDEN[stage.hazard];
      this.flash(sd.title, sd.sub);
      sfx('whistle', { vol: 0.8 });
      if (stage.fallY === undefined) sfx('splash', { vol: 0.8, pitch: 0.6, delay: 0.15 });
      else sfx('crack', { vol: 0.8, pitch: 0.7, delay: 0.15 });
      this.juice.shake(2);
      say(sd.say);
    }
    // Sudden Death: Ansage, sobald ein Brett/Waggon zu wackeln beginnt
    for (const d of st.drop) {
      const k = `${st.round}-${d.i}`;
      if (this.dropSeen.has(k) || d.warn <= 0) continue;
      this.dropSeen.add(k);
      const p = stage.platforms[d.i];
      if (!p) continue;
      sfx('crack', { x: p.x + p.w / 2, vol: 0.6, pitch: 1.4 });
      this.juice.float(p.x + p.w / 2, p.y - 18, p.kind === 'wagon' ? 'ABKOPPELN!' : 'KNACK!', '#ff8a7a');
    }
    this.drawHud(st);
  }

  private onPhase(st: WackelState) {
    this.tweens.killTweensOf([this.banner, this.sub]);
    this.banner.setAlpha(1);
    this.sub.setAlpha(1);
    const stage = wackelStage(st.stage);
    const sea = stage.fallY === undefined;
    if (st.sub === 'countdown') {
      this.banner.setText('3');
      // Text-Diät: Gefahr als Symbol + Stick-Pfeil, Ziel als Pokale (so viele wie Rundensiege nötig)
      const tip =
        stage.hazard === 'bridge'
          ? `🚇 Brücke: 🕹 ▼ = ducken · ${roundGoal(st.winRounds)}`
          : stage.hazard === 'wind'
            ? `💨 Böe: dagegen oder 🕹 ▼ · ${roundGoal(st.winRounds)}`
            : `🤸 → 🌊 · ${roundGoal(st.winRounds)} gewinnt`;
      this.sub.setText(`Runde ${st.round} – ${sea ? '' : `${WACKEL_HAZARD_ICON[stage.hazard]} `}${stage.name}\n${tip}`);
    } else if (st.sub === 'play') {
      this.flash('LOS!', '');
    } else if (st.sub === 'roundOver' || st.sub === 'over') {
      const w = st.roundWinner ? playerById(st.roundWinner)?.name ?? '?' : null;
      this.banner.setText(w ? `${w} gewinnt!` : sea ? 'Alle im Wasser!' : 'Alle abgestürzt!');
      if (this.cheerRound !== st.round) {
        this.cheerRound = st.round;
        sfx(w ? 'win' : 'lose');
        const wd = st.roundWinner ? this.dolls.get(st.roundWinner) : undefined;
        if (wd && wd.pose.length === 18) this.juice.burst(wd.pose[0], wd.pose[1] - 14, 'confetti', 30);
        if (w) say(`${spokenName(w)} gewinnt die Runde!`);
      }
      this.sub.setText(st.sub === 'over' ? 'Wackel-Prügelei vorbei!' : roundScore(st.roundWinner ? st.players[st.roundWinner]?.wins : null, st.winRounds));
    }
  }

  private flash(text: string, sub: string) {
    this.banner.setText(text).setAlpha(1);
    this.sub.setText(sub).setAlpha(1);
    this.tweens.add({
      targets: [this.banner, this.sub],
      alpha: 0,
      delay: 1100,
      duration: 400,
      onComplete: () => {
        this.banner.setText('').setAlpha(1);
        this.sub.setText('').setAlpha(1);
      },
    });
  }

  // ---------------------------------------------------------------- Effekte

  private effect(f: WackelFx) {
    switch (f.type) {
      case 'hit':
        this.stars(f.x, f.y, 3);
        this.juice.burst(f.x, f.y, 'spark', 5);
        this.juice.shake(1);
        sfx('hit', { x: f.x });
        break;
      case 'hook':
        this.stars(f.x, f.y, 4);
        this.juice.burst(f.x, f.y, 'spark', 8);
        this.juice.shake(2);
        sfx('hitHard', { x: f.x, pitch: 0.8 });
        break;
      case 'head': {
        this.stars(f.x, f.y, 6);
        this.juice.burst(f.x, f.y, 'spark', 10);
        this.juice.shake(2);
        this.juice.hitStop(60);
        sfx('bonk', { x: f.x });
        this.juice.float(f.x, f.y - 14, 'BONK!', 'gold');
        break;
      }
      case 'bridge':
        // Brücke erwischt einen Kopf
        this.stars(f.x, f.y, 6);
        this.juice.burst(f.x, f.y, 'spark', 12);
        this.juice.shake(3);
        this.juice.hitStop(70);
        sfx('bonk', { x: f.x, pitch: 0.7 });
        sfx('hitHard', { x: f.x, pitch: 0.6, delay: 0.05 });
        this.juice.float(f.x, f.y - 16, 'DONG!', 'gold');
        break;
      case 'break':
        this.juice.burst(f.x, f.y, 'wood', 14);
        this.juice.burst(f.x, f.y, 'smoke', 6);
        this.juice.shake(2);
        sfx('crack', { x: f.x });
        break;
      case 'grab': {
        const ring = this.add.circle(f.x, f.y, 3, 0xffffff, 0).setStrokeStyle(1, 0xfff4d6).setDepth(1600);
        this.tweens.add({ targets: ring, scale: 2.5, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
        sfx('catch', { x: f.x, vol: 0.5 });
        break;
      }
      case 'throw':
        for (let i = 0; i < 3; i++) {
          const l = this.add.rectangle(f.x, f.y - 6 + i * 5, 8, 1, 0xffffff, 0.9).setDepth(1500);
          this.tweens.add({ targets: l, x: f.x - 16, alpha: 0, duration: 280, delay: i * 30, onComplete: () => l.destroy() });
        }
        this.juice.burst(f.x, f.y, 'puff', 6);
        sfx('throw', { x: f.x });
        break;
      case 'platsch':
      case 'sturz':
      case 'swept':
        break;
    }
  }

  private stars(x: number, y: number, n: number) {
    const key = ensureTex(this, 'wk_star', () => A.wackelStarPix());
    for (let i = 0; i < n; i++) {
      const s = this.add.image(x, y, key).setDepth(1600);
      const a = (i / n) * Math.PI * 2 + Math.random();
      this.tweens.add({ targets: s, x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 10 - 6, angle: 180, alpha: 0, duration: 420, onComplete: () => s.destroy() });
    }
  }

  private ripple(x: number, y: number, s = 1) {
    const e = this.add.ellipse(x, y, 8 * s, 3 * s).setStrokeStyle(1, 0xeaf8ff, 0.9).setDepth(63);
    this.tweens.add({ targets: e, scaleX: 3, scaleY: 3, alpha: 0, duration: 650, onComplete: () => e.destroy() });
  }

  private platsch(d: Doll, p: WackelPlayer) {
    const x = p.x;
    const y = p.y;
    for (const img of d.imgs) img.setVisible(false);
    d.dizzy.setVisible(false);
    d.swim.setPosition(x, y).setVisible(true).setAlpha(0).setScale(0.6);
    this.tweens.add({ targets: d.swim, alpha: 1, scale: 1, duration: 320, delay: 250, ease: 'Back.out' });
    for (let i = 0; i < 12; i++) {
      const dot = this.add.circle(x, y, i % 3 ? 2 : 3, i % 2 ? 0xeaf8ff : 0x93d3f3).setDepth(1600);
      const ang = (i / 12) * Math.PI * 2;
      this.tweens.add({
        targets: dot,
        x: x + Math.cos(ang) * (14 + (i % 3) * 5),
        y: y + Math.sin(ang) * 6 - 16 - (i % 4) * 3,
        alpha: 0,
        duration: 520,
        ease: 'Quad.out',
        onComplete: () => dot.destroy(),
      });
    }
    this.ripple(x, y + 2, 1.3);
    this.time.delayedCall(180, () => this.ripple(x, y + 2, 1));
    this.juice.burst(x, y, 'splash', 16);
    this.juice.shake(2);
    sfx('splash', { x });
    this.outText(d, x, Math.max(48, y - 40), 'PLATSCH!', '#93d3f3');
  }

  /**
   * Abgrund statt Wasser: die Puppe stürzt weiter aus dem Bild, unten staubt es (Gerüst: Straße, Zug: Gleisbett) –
   * bzw. die Brücke hat sie nach links aus dem Bild geräumt.
   */
  private sturz(d: Doll, p: WackelPlayer, swept: boolean) {
    d.dizzy.setVisible(false);
    if (swept) {
      for (const img of d.imgs) this.tweens.add({ targets: img, x: img.x - 90, angle: img.angle - 200, alpha: 0, duration: 380, onComplete: () => img.setVisible(false) });
      sfx('whoosh', { x: 10, pitch: 1.4 });
      this.outText(d, 56, 178, 'ABGERÄUMT!', '#ff8a6a');
      return;
    }
    const x = Phaser.Math.Clamp(p.x, 12, 468);
    for (const img of d.imgs) {
      this.tweens.add({ targets: img, y: img.y + 110, angle: img.angle + 160 * (x < 240 ? -1 : 1), scale: 0.6, duration: 650, ease: 'Quad.in', onComplete: () => img.setVisible(false).setScale(1) });
    }
    sfx('whoosh', { x, pitch: 0.5, vol: 0.7 });
    this.time.delayedCall(560, () => {
      const y = WORLD.H - 6;
      this.juice.burst(x, y, 'smoke', 10);
      this.juice.burst(x, y, 'gravel', 8);
      sfx('boom', { x, vol: 0.35, pitch: 1.6 });
      this.juice.shake(1);
    });
    this.outText(d, x, Math.max(48, Math.min(p.y, 220) - 30), 'ABGESTÜRZT!', '#ff8a6a');
  }

  /** „PLATSCH!“ / „ABGESTÜRZT!“ + Name, steigt auf und verblasst */
  private outText(d: Doll, x: number, ty: number, text: string, color: string) {
    const name = playerById(d.id)?.name ?? '';
    x = Phaser.Math.Clamp(x, 52, WORLD.W - 52);
    const t = txt(this, x, ty, text, { color }).setDepth(1700);
    const n = txt(this, x, ty + 10, name.slice(0, 10)).setDepth(1700);
    this.tweens.add({ targets: [t, n], y: '-=12', alpha: 0, delay: 700, duration: 900, onComplete: () => (t.destroy(), n.destroy()) });
  }

  private drawHud(st: WackelState) {
    const ids = Object.keys(st.players);
    const secs = st.sub === 'play' ? Math.ceil(st.endsIn / 1000) : -1;
    const key = JSON.stringify([secs, st.sub, st.round, st.sudden, ids.map((id) => [st.players[id].alive, st.players[id].wins, st.players[id].outs])]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    this.hud.add(panel(this, 2, 1, 476, 32));
    const clock = secs >= 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '--';
    this.hud.add(ink(this, 10, 6, `Runde ${st.round}`, { origin: [0, 0] }));
    this.hud.add(ink(this, 10, 19, st.sudden ? `${SUDDEN[wackelStage(st.stage).hazard].hud} ${clock}` : clock, { origin: [0, 0], color: st.sudden ? '#a8342a' : undefined }));
    const n = ids.length;
    const slot = Math.min(44, Math.floor(360 / Math.max(1, n)));
    const x0 = 110 + (360 - slot * n) / 2;
    ids.forEach((id, i) => {
      const pl = playerById(id);
      const p = st.players[id];
      if (!pl) return;
      const cx = x0 + i * slot + slot / 2;
      // Spielerfarbe des Abends hinter dem Porträt (wie Sumo/Arena) – passt zum Handy-Rahmen
      this.hud.add(this.add.rectangle(cx, 3, 18, 17, pcol(id).num).setOrigin(0.5, 0).setAlpha(p.alive ? 1 : 0.35));
      this.hud.add(this.add.image(cx, 4, ensurePortrait(this, pl.look)).setOrigin(0.5, 0).setAlpha(p.alive ? 1 : 0.35));
      if (!p.alive && st.sub !== 'countdown') this.hud.add(ink(this, cx, 7, 'x', { color: '#2d64a8' }));
      for (let w = 0; w < st.winRounds; w++) {
        this.hud.add(this.add.rectangle(cx - (st.winRounds - 1) * 3 + w * 6, 24, 4, 4, w < p.wins ? 0xffd25e : 0x000000, w < p.wins ? 1 : 0.2));
      }
      if (p.outs) this.hud.add(ink(this, cx + 10, 18, `${p.outs}`, { color: '#a8342a' }));
    });
  }
}
