import Phaser from 'phaser';
import type { FliegerState, GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { C } from '../art/palette';
import * as A from '../art/flieger';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { Juice } from './juice';
import { backPlate, ensureTex, txt } from './ui';

/** Reiseposition des Frachters */
const SHIP_X = 150;
const SHIP_Y = 148;
/** Etappenziel beim Andocken (Planetenmitte) */
const DOCK_X = 384;
const PLANET_Y = 156;
/** Erde am Start: groß unten links, bleibt langsam zurück */
const EARTH_X = 34;
const EARTH_Y = 208;
const BAR_X = 88;
const BAR_W = 190;
/** Sterne/Asteroiden (px/s bei vollem Flug) */
const STAR_SPEED = { far: 5, mid: 16, streak: 130 };
/** Tempo der Kulisse je Abschnitt (1 = voller Flug) */
const PACE: Record<FliegerState['sub'], number> = { intro: 0.7, fly: 1, cleared: 0.22, arrived: 0.15, crash: 0.08 };

const LABEL = '#7fe9ff';
const VALUE = '#e8ecff';
const WARM = '#ffd27a';
const ALERT = '#ff6a5a';

interface BodyView {
  kind: A.BodyKind;
  spec: A.BodySpec;
  c: Phaser.GameObjects.Container;
  port: Phaser.GameObjects.Rectangle | null;
}

interface Rock {
  img: Phaser.GameObjects.Image;
  speed: number;
  spin: number;
  near: boolean;
}

/**
 * Chaos-Cockpit auf dem TV: klappriger Raumfrachter vor Sternenfeld (drei Ebenen Parallax), Asteroiden und
 * die Stationen der Route (`COCKPIT_ROUTE`), die mit dem Fortschritt näher kommen. Etappe geschafft = Andocken am
 * Hafenring, Treibstoff knapp = Warnlicht/Funken/Alarmrand, Absturz = Trudeln und Explosion.
 * HUD als Konsole: Strecke + Treibstoff, Route mit Mini-Planeten, Laufschrift.
 * Anweisungen werden hier NIE gezeigt – die stehen nur auf den Handys.
 */
export class FliegerScene extends Phaser.Scene {
  private juice!: Juice;
  private ship!: Phaser.GameObjects.Container;
  private hull!: Phaser.GameObjects.Image;
  private flame!: Phaser.GameObjects.Image;
  private glow!: Phaser.GameObjects.Image;
  private beacon!: Phaser.GameObjects.Rectangle;
  private beaconHalo!: Phaser.GameObjects.Image;
  private antenna!: Phaser.GameObjects.Rectangle;
  private exhaust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private starsFar!: Phaser.GameObjects.TileSprite;
  private starsMid!: Phaser.GameObjects.TileSprite;
  private streaks!: Phaser.GameObjects.TileSprite;
  private twinkles: Phaser.GameObjects.Rectangle[] = [];
  private rocks: Rock[] = [];
  private bodies = new Map<number, BodyView>();
  private alarm!: Phaser.GameObjects.Image;
  private bars!: Phaser.GameObjects.Graphics;
  private stageText!: Phaser.GameObjects.Text;
  private progText!: Phaser.GameObjects.Text;
  private fuelText!: Phaser.GameObjects.Text;
  private destText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private ticker!: Phaser.GameObjects.Text;
  private crew!: Phaser.GameObjects.Container;
  private latest: FliegerState | null = null;
  private lastSub = '';
  private lastStage = -1;
  private tickerSeq = -1;
  private crewKey = '';
  private shown = { progress: 0, fuel: 100 };
  private pace = 0.7;
  private snap = true;
  /** Herkunft der laufenden Etappe zieht nach links davon */
  private leaveStage = -1;
  private leaveX = DOCK_X;
  private docked = false;
  private crashT = 0;
  private crashAt = 0;
  private exploded = false;
  private shake = 0;
  private boost = 0;
  private warnT = 0;
  private flameFrame = 0;
  private sparkT = 0;
  private smokeT = 0;
  private rattleT = 0;

  constructor() {
    super('flieger');
  }

  create() {
    this.twinkles = [];
    this.rocks = [];
    this.bodies = new Map();
    this.latest = null;
    this.lastSub = '';
    this.lastStage = -1;
    this.tickerSeq = -1;
    this.crewKey = '';
    this.shown = { progress: 0, fuel: 100 };
    this.pace = 0.7;
    this.snap = true;
    this.leaveStage = -1;
    this.leaveX = DOCK_X;
    this.docked = false;
    this.crashT = 0;
    this.crashAt = 0;
    this.exploded = false;
    this.shake = 0;
    this.boost = 0;
    this.warnT = 0;
    this.flameFrame = 0;
    this.sparkT = 0;
    this.smokeT = 0;
    this.rattleT = 2;

    this.juice = new Juice(this, { depth: 45 });
    const W = WORLD.W;
    const H = WORLD.H;

    // Weltall: fester Hintergrund + drei Sternenebenen
    this.add.image(0, 0, ensureTex(this, 'cc_space', A.spaceBackdrop)).setOrigin(0, 0).setDepth(-100);
    this.starsFar = this.add.tileSprite(0, 0, W, H, ensureTex(this, 'cc_stars_far', () => A.starLayer(1, 'far'))).setOrigin(0, 0).setDepth(-95);
    this.starsMid = this.add.tileSprite(0, 0, W, H, ensureTex(this, 'cc_stars_mid', () => A.starLayer(2, 'mid'))).setOrigin(0, 0).setDepth(-90);
    this.streaks = this.add.tileSprite(0, 0, W, H, ensureTex(this, 'cc_streaks', () => A.starLayer(3, 'streak'))).setOrigin(0, 0).setDepth(-85).setAlpha(0);
    for (let i = 0; i < 14; i++) {
      const s = this.add.rectangle(Math.random() * W, 54 + Math.random() * 180, 1, 1, 0xffffff, 1).setDepth(-88).setAlpha(0);
      this.tweens.add({ targets: s, alpha: 0.6 + Math.random() * 0.4, duration: 400 + Math.random() * 700, yoyo: true, repeat: -1, delay: Math.random() * 3000, repeatDelay: 500 + Math.random() * 2500 });
      this.twinkles.push(s);
    }

    // Asteroiden: hinten (langsam, abgedunkelt) und selten einer ganz vorn
    const rockTex = [ensureTex(this, 'cc_rock_a', () => A.asteroidPix(3, 12)), ensureTex(this, 'cc_rock_b', () => A.asteroidPix(5, 7)), ensureTex(this, 'cc_rock_c', () => A.asteroidPix(9, 9))];
    for (let i = 0; i < 9; i++) {
      const near = i >= 7;
      const img = this.add.image(Math.random() * (W + 200), 0, rockTex[i % 3]).setDepth(near ? 20 : -40);
      if (near) img.setScale(1.3 + Math.random() * 0.4);
      else img.setScale(0.45 + Math.random() * 0.5).setTint(0xb8b0d8);
      const rock: Rock = { img, speed: near ? 110 + Math.random() * 40 : 22 + Math.random() * 30, spin: (Math.random() - 0.5) * (near ? 120 : 50), near };
      this.placeRock(rock, img.x);
      this.rocks.push(rock);
    }

    // Raumfrachter: Abgas, Glühen, Flamme, Rumpf, Rundumleuchte, Antennenlicht
    const P = A.SHIP_PTS;
    this.exhaust = this.add.particles(0, 0, 'jx_px', {
      speedX: { min: -95, max: -55 },
      speedY: { min: -7, max: 7 },
      lifespan: { min: 280, max: 620 },
      alpha: { start: 0.9, end: 0 },
      scale: { start: 1.1, end: 0.4 },
      frequency: 35,
      tint: [0xffd25e, 0xf0973a, 0xe0503f, 0x7fe9ff],
    }).setDepth(9);
    this.glow = this.add.image(P.nozzle[0] - 2, P.nozzle[1], ensureTex(this, 'cc_glow', () => A.glowPix(12))).setTint(0xff9a40).setBlendMode(Phaser.BlendModes.ADD).setScale(1.3);
    this.flame = this.add.image(P.nozzle[0] + 1, P.nozzle[1], ensureTex(this, 'cc_flame_0', () => A.flamePix(0))).setOrigin(1, 0.5);
    for (let i = 1; i < 3; i++) ensureTex(this, `cc_flame_${i}`, () => A.flamePix(i));
    this.hull = this.add.image(0, 0, ensureTex(this, 'cc_ship', A.freighter));
    this.beaconHalo = this.add.image(P.beacon[0], P.beacon[1], 'cc_glow').setTint(0xff3a2a).setBlendMode(Phaser.BlendModes.ADD).setScale(0.9).setAlpha(0);
    this.beacon = this.add.rectangle(P.beacon[0], P.beacon[1], 4, 2, 0xffb347);
    this.antenna = this.add.rectangle(P.antenna[0], P.antenna[1], 2, 2, 0x7fe9ff);
    this.ship = this.add.container(SHIP_X, SHIP_Y, [this.glow, this.flame, this.hull, this.beaconHalo, this.beacon, this.antenna]).setDepth(10);

    // Alarmrand bei knappem Treibstoff
    this.alarm = this.add.image(0, 0, ensureTex(this, 'cc_alarm', () => A.alarmPix())).setOrigin(0, 0).setDepth(44).setAlpha(0);

    // HUD-Konsole
    this.add.image(4, 2, ensureTex(this, 'cc_console', () => A.consolePix(472, 50))).setOrigin(0, 0);
    this.stageText = txt(this, 12, 8, '', { origin: [0, 0], color: WARM });
    txt(this, 12, 22, 'STRECKE', { origin: [0, 0], color: LABEL });
    txt(this, 12, 36, 'SPRIT', { origin: [0, 0], color: LABEL });
    this.bars = this.add.graphics().setDepth(5);
    this.progText = txt(this, BAR_X + BAR_W + 8, 22, '', { origin: [0, 0], color: VALUE });
    this.fuelText = txt(this, BAR_X + BAR_W + 8, 36, '', { origin: [0, 0], color: VALUE });
    this.destText = txt(this, 400, 36, '', { origin: [0.5, 0], color: WARM });

    this.banner = txt(this, W / 2, 58, '', { size: 24, color: C.gold }).setDepth(50);
    this.sub = txt(this, W / 2, 86, '', { wrap: 420 }).setDepth(50);
    // Dunkle Plakette, damit Intro-/Etappentexte über Frachter und Sternen lesbar bleiben
    backPlate(this, [this.banner, this.sub], 49).setFillStyle(0x0d0b2a, 0.92).setStrokeStyle(2, 0x3fd4e8, 0.8);
    this.add.rectangle(0, H - 16, W, 16, 0x0d0b2a, 0.88).setOrigin(0, 0).setDepth(40);
    this.add.rectangle(0, H - 16, W, 1, 0x3fd4e8, 0.55).setOrigin(0, 0).setDepth(40);
    this.ticker = txt(this, W / 2, H - 12, '', {}).setDepth(41);
    this.crew = this.add.container(0, 0).setDepth(30);

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  update(time: number, delta: number) {
    const s = this.latest;
    if (!s) return;
    const dt = Math.min(0.1, delta / 1000);
    this.pace += (PACE[s.sub] - this.pace) * Math.min(1, dt * 1.4);
    const v = this.pace;

    this.starsFar.tilePositionX += STAR_SPEED.far * v * dt;
    this.starsMid.tilePositionX += STAR_SPEED.mid * v * dt;
    this.streaks.tilePositionX += STAR_SPEED.streak * v * dt;
    this.streaks.setAlpha(Phaser.Math.Clamp((v - 0.55) * 1.3, 0, 0.55));
    for (const t of this.twinkles) {
      t.x -= STAR_SPEED.mid * v * dt;
      if (t.x < -2) t.setPosition(WORLD.W + 2, 54 + Math.random() * 180);
    }
    for (const r of this.rocks) {
      r.img.x -= r.speed * (0.15 + v) * dt;
      r.img.angle += r.spin * dt;
      if (r.img.x < -40) this.placeRock(r, WORLD.W + 40 + Math.random() * (r.near ? 900 : 160));
    }

    this.updateBodies(s, dt);
    this.updateShip(s, time, dt);

    // Treibstoff knapp: roter Alarmrand pulsiert
    const danger = s.fuel <= 30 && (s.sub === 'fly' || s.sub === 'intro');
    const want = danger ? 0.55 + 0.35 * Math.sin(time / 170) : 0;
    this.alarm.setAlpha(this.alarm.alpha + (want - this.alarm.alpha) * Math.min(1, dt * 8));

    // Balken weich nachziehen
    this.shown.progress += (s.progress / Math.max(1, s.target) - this.shown.progress) * Math.min(1, dt * 6);
    this.shown.fuel += (s.fuel - this.shown.fuel) * Math.min(1, dt * 6);
    this.drawBars(s, time);
  }

  // ---------------------------------------------------------------- Kulisse

  private placeRock(r: Rock, x: number) {
    // Vordere Brocken nie quer durch den Frachter: oben oder unten am Rand vorbei
    const y = r.near ? (Math.random() < 0.5 ? 64 + Math.random() * 30 : 198 + Math.random() * 24) : 60 + Math.random() * 170;
    r.img.setPosition(x, y);
  }

  /** Himmelskörper eines Halts der Route (einmal gebaut, dann wiederverwendet) */
  private body(i: number, route: string[]): BodyView {
    const have = this.bodies.get(i);
    if (have) return have;
    const kind = A.bodyKind(route[i] ?? '', i);
    const spec = A.BODIES[kind];
    const img = this.add.image(0, 0, ensureTex(this, `cc_body_${kind}`, () => A.bodyPix(kind))).setOrigin(spec.cx / spec.w, spec.cy / spec.h);
    const c = this.add.container(-400, PLANET_Y, [img]).setDepth(-70).setVisible(false);
    // Blinklichter laufen als Lauflicht nacheinander
    spec.lights.forEach(([x, y, color], k) => {
      const l = this.add.rectangle(x - spec.cx, y - spec.cy, 2, 2, color).setAlpha(0.25);
      c.add(l);
      this.tweens.add({ targets: l, alpha: 1, duration: 260, yoyo: true, repeat: -1, delay: k * 220, repeatDelay: 700 + spec.lights.length * 120 });
    });
    let port: Phaser.GameObjects.Rectangle | null = null;
    if (spec.port) {
      port = this.add.rectangle(spec.port[0] - spec.cx + 1, spec.port[1] - spec.cy, 2, 4, 0x4fe3ff);
      c.add(port);
      this.tweens.add({ targets: port, alpha: 0.3, duration: 380, yoyo: true, repeat: -1 });
    }
    const view = { kind, spec, c, port };
    this.bodies.set(i, view);
    return view;
  }

  /** Andockpunkt eines Himmelskörpers in Weltkoordinaten */
  private portAt(b: BodyView) {
    const p = b.spec.port ?? [0, b.spec.cy];
    return { x: b.c.x + (p[0] - b.spec.cx) * b.c.scale, y: b.c.y + (p[1] - b.spec.cy) * b.c.scale };
  }

  /** Herkunft zieht nach links davon, das Ziel kommt mit dem Fortschritt näher und wartet beim Andocken */
  private updateBodies(s: FliegerState, dt: number) {
    const last = s.route.length - 1;
    const originIdx = Math.min(last, s.stage);
    const destIdx = Math.min(last, s.stage + 1);
    if (this.leaveStage !== s.stage) {
      this.leaveStage = s.stage;
      this.leaveX = originIdx === 0 ? EARTH_X : DOCK_X;
    }
    const origin = this.body(originIdx, s.route);
    this.leaveX -= dt * (originIdx === 0 ? 6 : 44) * Math.max(0.2, this.pace);
    const gone = this.leaveX < -origin.spec.w;
    origin.c.setPosition(this.leaveX, originIdx === 0 ? EARTH_Y : PLANET_Y).setScale(1).setVisible(!gone);

    const dest = this.body(destIdx, s.route);
    const arrive = s.sub === 'cleared' || s.sub === 'arrived';
    const f = arrive ? 1 : Phaser.Math.Easing.Sine.Out(Phaser.Math.Clamp(this.shown.progress, 0, 1));
    const tx = arrive ? DOCK_X : 540 - 125 * f;
    const ts = arrive ? 1 : 0.4 + 0.45 * f;
    const k = this.snap ? 1 : Math.min(1, dt * (arrive ? 2.4 : 1.2));
    if (!dest.c.visible) dest.c.setPosition(tx, PLANET_Y).setScale(ts);
    dest.c.setVisible(true);
    dest.c.x += (tx - dest.c.x) * k;
    dest.c.y = PLANET_Y;
    dest.c.setScale(dest.c.scale + (ts - dest.c.scale) * k);
    for (const [i, b] of this.bodies) if (i !== originIdx && i !== destIdx) b.c.setVisible(false);
    this.snap = false;
  }

  // ---------------------------------------------------------------- Frachter

  private updateShip(s: FliegerState, time: number, dt: number) {
    const P = A.SHIP_PTS;
    this.shake = Math.max(0, this.shake - dt);
    this.boost = Math.max(0, this.boost - dt * 1.6);
    this.warnT = Math.max(0, this.warnT - dt);
    if (s.sub === 'crash') return this.updateCrash(time, dt);

    const arrive = s.sub === 'cleared' || s.sub === 'arrived';
    const danger = s.fuel <= 30 && !arrive;
    let tx = SHIP_X;
    let ty = SHIP_Y + Math.sin(time / 420) * 3;
    if (arrive) {
      const dest = this.bodies.get(Math.min(s.route.length - 1, s.stage + 1));
      if (dest) {
        const port = this.portAt(dest);
        tx = port.x - P.nose[0];
        ty = port.y - P.nose[1];
      }
    }
    if (this.docked) {
      this.ship.setPosition(tx, ty);
    } else {
      this.ship.x += (tx - this.ship.x) * Math.min(1, dt * (arrive ? 2.4 : 1.5));
      this.ship.y += (ty - this.ship.y) * Math.min(1, dt * 3);
      if (arrive && Math.abs(tx - this.ship.x) < 2.5 && Math.abs(ty - this.ship.y) < 2.5) this.dock(s);
    }
    const wobble = this.docked ? 0 : Math.sin(time / 700) * 2;
    this.ship.setAngle(wobble + (this.shake > 0 ? Math.sin(time / 25) * 7 * this.shake : 0));

    // Klapprig: ab und zu scheppert der Rumpf kurz (bei wenig Treibstoff öfter)
    this.rattleT -= dt;
    if (this.rattleT <= 0) {
      this.rattleT = danger ? 0.4 + Math.random() * 0.8 : 2 + Math.random() * 3;
      this.hull.y = Math.random() < 0.5 ? -1 : 1;
      this.time.delayedCall(70, () => this.hull.active && (this.hull.y = 0));
    }

    // Schub: voller Flug > Intro > Anflug; beim Andocken aus. Knapper Treibstoff = Stottern
    let thrust = this.docked ? 0 : arrive ? 0.35 : s.sub === 'fly' ? 1 : 0.75;
    thrust += this.boost * 0.5;
    if (danger && Math.random() < 0.25) thrust *= 0.25 + Math.random() * 0.5;
    this.setThrust(thrust, time, danger);

    // Rundumleuchte: Bernstein im Takt, Rot bei Gefahr oder nach einem Fehler; Antenne funkt Cyan
    const alarm = danger || this.warnT > 0;
    const on = alarm ? Math.floor(time / 160) % 2 === 0 : Math.floor(time / 600) % 3 === 0;
    this.beacon.setFillStyle(alarm ? 0xff3a2a : 0xffb347).setAlpha(on ? 1 : 0.25);
    this.beaconHalo.setAlpha(alarm && on ? 0.85 : 0);
    this.antenna.setAlpha(Math.floor(time / 450) % 4 === 0 ? 1 : 0.2);

    // Gefahr: Funken und Qualm aus den Flicken
    if (danger && !this.docked) {
      this.sparkT -= dt;
      if (this.sparkT <= 0) {
        this.sparkT = 0.5 + Math.random() * 0.9;
        const p = this.hullPoint();
        this.juice.burst(p.x, p.y, 'spark', 5);
        if (Math.random() < 0.6) this.juice.burst(p.x, p.y, 'smoke', 2);
      }
    }
  }

  /** Flamme, Glühen und Abgas passend zum Schub */
  private setThrust(thrust: number, time: number, danger: boolean) {
    const P = A.SHIP_PTS;
    const frame = Math.floor(time / 70) % 3;
    if (frame !== this.flameFrame) {
      this.flameFrame = frame;
      this.flame.setTexture(`cc_flame_${frame}`);
    }
    const on = thrust > 0.05;
    this.flame.setVisible(on).setScale(Phaser.Math.Clamp(thrust, 0, 1.6) * (0.9 + Math.random() * 0.2), 0.75 + Math.min(0.5, thrust * 0.3));
    this.glow.setAlpha(on ? 0.35 + thrust * 0.35 : 0.08).setScale(1 + thrust * 0.5);
    const a = Phaser.Math.DegToRad(this.ship.angle);
    const nx = this.ship.x + Math.cos(a) * (P.nozzle[0] - 6) - Math.sin(a) * P.nozzle[1];
    const ny = this.ship.y + Math.sin(a) * (P.nozzle[0] - 6) + Math.cos(a) * P.nozzle[1];
    this.exhaust.setPosition(nx, ny);
    if (!on) {
      if (this.exhaust.emitting) this.exhaust.stop();
      return;
    }
    if (!this.exhaust.emitting) this.exhaust.start();
    this.exhaust.setFrequency(danger ? 70 : thrust > 0.9 ? 30 : 55);
    this.exhaust.setParticleTint(danger ? [0x6e6a82, 0x8a8598, 0xf0973a] : [0xffd25e, 0xf0973a, 0xe0503f, 0x7fe9ff]);
  }

  /** Zufälliger Punkt auf dem Rumpf (Weltkoordinaten) */
  private hullPoint() {
    const a = Phaser.Math.DegToRad(this.ship.angle);
    const lx = -30 + Math.random() * 60;
    const ly = -10 + Math.random() * 18;
    return { x: this.ship.x + Math.cos(a) * lx - Math.sin(a) * ly, y: this.ship.y + Math.sin(a) * lx + Math.cos(a) * ly };
  }

  /** Nase im Hafenring: Klonk, Funken, Hafenlicht grün – am Ziel Fanfare und Feuerwerk */
  private dock(s: FliegerState) {
    this.docked = true;
    const dest = this.bodies.get(Math.min(s.route.length - 1, s.stage + 1));
    const p = dest ? this.portAt(dest) : { x: this.ship.x + 50, y: this.ship.y };
    if (dest?.port) {
      this.tweens.killTweensOf(dest.port);
      dest.port.setFillStyle(0x9ad65a).setAlpha(1).setSize(3, 6);
    }
    this.juice.burst(p.x, p.y, 'spark', 14);
    this.juice.burst(p.x - 4, p.y, 'puff', 6);
    this.juice.shake(s.sub === 'arrived' ? 2 : 1);
    this.juice.sfx('catch', { x: p.x });
    if (s.sub === 'arrived') {
      this.juice.zoomPunch(0.04, 260);
      this.juice.sfx('fanfare', { delay: 0.25 });
      this.juice.sfx('cheer', { delay: 0.6, vol: 0.7 });
      // Feuerwerk rund um das Ziel (unterhalb der Banner-Plakette)
      for (let i = 0; i < 9; i++) {
        this.time.delayedCall(250 + i * 380, () => {
          const x = DOCK_X - 110 + Math.random() * 190;
          const y = PLANET_Y - 30 + Math.random() * 80;
          this.juice.burst(x, y, 'confetti', 22);
          this.juice.burst(x, y, 'spark', 10);
          this.juice.sfx('pop', { x, vol: 0.5 });
        });
      }
    } else {
      // Auftanken
      this.juice.sfx('powerup', { delay: 0.35, vol: 0.6 });
      this.time.delayedCall(350, () => this.juice.float(p.x, p.y - 26, '+SPRIT', 'water'));
    }
  }

  /** Absturz: Triebwerk stottert, der Frachter trudelt, dann knallt es und die Teile fliegen auseinander */
  private updateCrash(time: number, dt: number) {
    if (this.exploded) return;
    this.crashT += dt;
    this.ship.angle += dt * (30 + this.crashT * 170);
    this.ship.x += dt * 20;
    this.ship.y += dt * (10 + this.crashT * 16);
    this.setThrust(Math.random() < 0.3 ? 0.3 : 0, time, true);
    this.beacon.setFillStyle(0xff3a2a).setAlpha(Math.floor(time / 90) % 2 ? 1 : 0.2);
    this.beaconHalo.setAlpha(Math.floor(time / 90) % 2 ? 0.9 : 0);
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      this.smokeT = 0.12;
      this.juice.burst(this.ship.x - 10, this.ship.y, 'smoke', 2);
    }
    this.sparkT -= dt;
    if (this.sparkT <= 0) {
      this.sparkT = 0.28;
      const p = this.hullPoint();
      this.juice.burst(p.x, p.y, 'spark', 6);
    }
    // Explosion nach echter Zeit (bei ruckelnder Darstellung wäre dt gedeckelt und es dauerte ewig)
    if (time - this.crashAt > 1600) this.explode();
  }

  private explode() {
    this.exploded = true;
    const { x, y, angle } = this.ship;
    this.ship.setVisible(false);
    this.exhaust.stop();
    this.juice.burst(x, y, 'fire', 22);
    this.juice.burst(x, y, 'smoke', 10);
    this.juice.burst(x, y, 'spark', 16);
    this.juice.shake(3);
    this.juice.flash(0xffa060, 220);
    this.juice.sfx('boom', { x });
    this.time.delayedCall(220, () => {
      this.juice.burst(x + 14, y - 6, 'fire', 10);
      this.juice.sfx('boom', { x: x + 14, vol: 0.6, pitch: 1.3 });
    });
    // Drei Wrackteile: Heck, Rumpf, Cockpit
    const parts: [number, number, number, number][] = [
      [0, 0, 30, A.SHIP_H],
      [30, 0, 45, A.SHIP_H],
      [75, 0, A.SHIP_W - 75, A.SHIP_H],
    ];
    parts.forEach(([cx, cy, cw, ch], i) => {
      const piece = this.add.image(x, y, 'cc_ship').setCrop(cx, cy, cw, ch).setAngle(angle).setDepth(10);
      const dir = (i - 1) * 1.1 + (Math.random() - 0.5) * 0.6;
      // Das Wrack treibt auseinander und bleibt halb verkohlt im Bild
      piece.setTint(0x9a8aa8);
      this.tweens.add({
        targets: piece,
        x: x + Math.sin(dir) * 80 + (i - 1) * 30,
        y: y - Math.cos(dir) * 46 + 36,
        angle: angle + (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 160),
        alpha: 0.45,
        duration: 4200,
        ease: 'Quad.Out',
      });
    });
  }

  // ---------------------------------------------------------------- HUD

  private drawBars(s: FliegerState, time: number) {
    const g = this.bars.clear();
    const bar = (y: number, frac: number, color: number, hi: number) => {
      const w = Math.round(BAR_W * Math.max(0, Math.min(1, frac)));
      g.fillStyle(0x05041a).fillRect(BAR_X - 2, y - 2, BAR_W + 4, 12);
      g.fillStyle(0x1b1840).fillRect(BAR_X, y, BAR_W, 8);
      g.fillStyle(color).fillRect(BAR_X, y, w, 8);
      g.fillStyle(hi, 0.6).fillRect(BAR_X, y, w, 2);
      // Fugen wie bei einer LED-Leiste
      g.fillStyle(0x05041a, 0.6);
      for (let x = BAR_X + 9; x < BAR_X + BAR_W; x += 10) g.fillRect(x, y, 1, 8);
    };
    bar(22, this.shown.progress, 0x38d8f0, 0xc4f7ff);
    const low = s.fuel <= 30;
    const blink = low && Math.floor(time / 250) % 2 === 1;
    bar(36, this.shown.fuel / 100, blink ? 0xe04a3f : 0xf0973a, blink ? 0xff9a8a : 0xffd0a0);

    // Route: Mini-Planeten für alle Stopps, kleiner Frachter an der aktuellen Position
    const n = s.route.length;
    const x0 = 340;
    const x1 = 462;
    const y = 18;
    g.fillStyle(0x3fd4e8, 0.5);
    for (let x = x0; x < x1; x += 4) g.fillRect(x, y, 2, 1);
    for (let i = 0; i < n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / (n - 1));
      const kind = A.bodyKind(s.route[i], i);
      const reached = i <= s.stage || (s.sub === 'cleared' && i === s.stage + 1) || s.sub === 'arrived';
      const a = reached ? 1 : 0.4;
      g.fillStyle(0x05041a).fillRect(x - 4, y - 3, 9, 7).fillRect(x - 3, y - 4, 7, 9);
      g.fillStyle(A.BODY_ICON[kind], a).fillRect(x - 3, y - 2, 7, 5).fillRect(x - 2, y - 3, 5, 7);
      if (kind === 'saturn') g.fillStyle(0xe8d8a8, a).fillRect(x - 6, y, 13, 1);
      if (reached) g.fillStyle(0xffffff, 0.85).fillRect(x - 2, y - 2, 2, 1);
    }
    const legFrac = s.sub === 'cleared' || s.sub === 'arrived' ? 1 : this.shown.progress;
    const px = x0 + ((x1 - x0) * Math.min(n - 1, s.stage + legFrac)) / (n - 1);
    g.fillStyle(0xf0973a).fillTriangle(px - 4, y - 12, px + 5, y - 9, px - 4, y - 6);
    g.fillStyle(0x7fe9ff).fillRect(px, y - 10, 2, 1);
  }

  private onState(gs: GameState) {
    if (gs.mini?.kind !== 'flieger') return;
    const s = gs.mini.state;
    this.latest = s;
    const R = s.route;
    const legs = R.length - 1;
    // Kein toUpperCase: die Pixel-Schrift hat kein großes Ü
    this.stageText.setText(`Etappe ${Math.min(legs, s.stage + 1)}/${legs}: ${R[s.stage]} > ${R[s.stage + 1] ?? ''}`);
    this.progText.setText(`${Math.min(s.progress, s.target)}/${s.target}`);
    this.fuelText.setText(`${Math.round(s.fuel)}%`).setColor(s.fuel <= 30 ? ALERT : VALUE);
    this.destText.setText(R[Math.min(R.length - 1, s.stage + 1)]);

    if (s.sub !== this.lastSub || s.stage !== this.lastStage) {
      // Neue Etappe: Strecke springt auf 0 (sonst taucht das nächste Ziel kurz zu nah auf)
      if (s.stage !== this.lastStage) this.shown.progress = s.progress / Math.max(1, s.target);
      this.lastSub = s.sub;
      this.lastStage = s.stage;
      this.onSub(s);
    }
    if (s.ticker && s.ticker.seq !== this.tickerSeq) {
      const first = this.tickerSeq === -1;
      this.tickerSeq = s.ticker.seq;
      this.ticker.setText(s.ticker.text).setColor(s.ticker.ok ? '#9ff7c8' : '#ff9a8a');
      if (!first && this.ship.visible) {
        if (s.ticker.ok) {
          // Erledigt: Schubstoß
          this.boost = 1;
          this.juice.float(this.ship.x + 20, this.ship.y - 30, '+1', 'heal');
          this.juice.sfx('coin', { x: this.ship.x, vol: 0.3 });
        } else {
          // Verpasst: es rumst – Warnlicht, Funken, Qualm
          this.shake = 1;
          this.warnT = 1.6;
          this.juice.shake(2);
          const p = this.hullPoint();
          this.juice.burst(p.x, p.y, 'spark', 10);
          this.juice.burst(p.x, p.y, 'smoke', 4);
          this.juice.sfx('hitHard', { x: p.x, vol: 0.55 });
        }
      }
    }
    this.drawCrew(gs, s);
  }

  private onSub(s: FliegerState) {
    const R = s.route;
    this.banner.setText('');
    this.sub.setText('');
    switch (s.sub) {
      case 'intro':
        this.ship.setVisible(true);
        this.docked = false;
        if (s.stage === 0) {
          this.banner.setText('ANSCHNALLEN!');
          this.sub.setText('Jedes Handy ist ein Cockpit unseres klapprigen Frachters. Eure Anweisung betrifft meist ein ANDERES Handy – also laut rufen!');
        } else {
          this.banner.setText(`ETAPPE ${s.stage + 1}`);
          this.sub.setText(`Nächster Halt: ${R[s.stage + 1]}! Neue Cockpits – die Zeit wird knapper.`);
          this.juice.sfx('whoosh', { vol: 0.6 });
        }
        this.pulse(this.banner);
        break;
      case 'fly':
        this.docked = false;
        break;
      case 'cleared':
        this.banner.setText('ETAPPE GESCHAFFT!');
        this.sub.setText(`Angedockt: ${R[s.stage + 1]}  ·  +Treibstoff`);
        this.pulse(this.banner);
        this.docked = false;
        break;
      case 'crash':
        this.banner.setText('ABSTURZ!').setColor('#ff7a6a');
        this.sub.setText(s.stage === 0 ? 'Nicht mal aus der Umlaufbahn raus ...' : `Irgendwo im All zwischen ${R[s.stage]} und ${R[s.stage + 1]}.`);
        this.pulse(this.banner);
        this.crashT = 0;
        this.crashAt = this.time.now;
        this.exploded = false;
        this.juice.sfx('error', { vol: 0.7 });
        break;
      case 'arrived':
        this.banner.setText('GELANDET!');
        this.sub.setText(`Ziel erreicht: ${R[R.length - 1]}! Applaus für die Crew!`);
        this.pulse(this.banner);
        this.docked = false;
        break;
    }
    if (s.sub !== 'crash') this.banner.setColor(C.gold);
  }

  /** Crew am unteren Rand: Gesicht + ausgeführte Anweisungen */
  private drawCrew(gs: GameState, s: FliegerState) {
    const ids = Object.keys(s.done);
    const key = JSON.stringify(ids.map((id) => s.done[id]));
    if (key === this.crewKey) return;
    this.crewKey = key;
    this.crew.removeAll(true);
    const w = Math.min(58, (WORLD.W - 16) / Math.max(1, ids.length));
    const x0 = WORLD.W / 2 - (w * ids.length) / 2;
    ids.forEach((id, i) => {
      const p = playerById(id) ?? gs.players.find((pl) => pl.id === id);
      if (!p) return;
      const x = x0 + i * w + w / 2;
      this.crew.add(this.add.rectangle(x, 236, w - 4, 16, 0x0d0b2a, 0.78).setStrokeStyle(1, 0x3a3470));
      this.crew.add(this.add.image(x - 12, 236, ensurePortrait(this, p.look)));
      this.crew.add(txt(this, x + 8, 232, String(s.done[id]), { color: s.done[id] ? '#9ff7c8' : VALUE }));
    });
  }

  private pulse(t: Phaser.GameObjects.Text) {
    t.setScale(0.4);
    this.tweens.add({ targets: t, scale: 1, duration: 450, ease: 'Back.Out' });
  }
}
