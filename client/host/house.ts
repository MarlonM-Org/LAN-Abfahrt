import Phaser from 'phaser';
import { ROOMS } from '../../shared/games';
import { DOORS, HOUSE, roomRect } from '../../shared/house';
import { WORLD } from '../../shared/flunky';
import * as A from '../art/manor';
import { M } from '../art/manor';
import { Pix, rng } from '../art/pix';
import { background, ensureTex, txt } from './ui';
import type { Juice } from './juice';
import { sfx } from './sfx';

/**
 * Herrenhaus von oben bei Gewitternacht – gemeinsam für „Mord im Herrenhaus“ und „Verräter in der Villa“.
 * Grundriss, Türen und Raumgrößen kommen unverändert aus shared/house.ts; hier steckt nur die Optik:
 * Würfelparkett, Teppiche mit Bordüre, Kamin, Kronleuchter als Lichtkreise, Wintergarten mit Glasdach,
 * Garten im Regen und ab und zu ein Blitz (Licht durch die Fenster + gedämpfter Juice-Flash).
 */

const W = HOUSE.WALL;
const rel = (room: number, x: number, y: number) => {
  const r = roomRect(room);
  return { x: r.x + x, y: r.y + y };
};

/** Raum-Indizes (wie ROOMS) */
const KUECHE = 0;
const WOHN = 1;
const BAD = 2;
const SCHLAF = 3;
const WINTER = 4;
const GARTEN = 5;

type Win = { x: number; y: number; w: number; h: number; dir: 'down' | 'up' | 'left' | 'right' };

/** Fenster in den Außenwänden (absolute Welt-Koordinaten der Glasfläche) */
const WINDOWS: Win[] = (() => {
  const top = (room: number, x0: number, len: number): Win => ({ x: roomRect(room).x + x0, y: roomRect(room).y, w: len, h: W, dir: 'down' });
  const left = (room: number, y0: number, len: number): Win => ({ x: roomRect(room).x, y: roomRect(room).y + y0, w: W, h: len, dir: 'right' });
  const right = (room: number, y0: number, len: number): Win => ({ x: roomRect(room).x + roomRect(room).w - W, y: roomRect(room).y + y0, w: W, h: len, dir: 'left' });
  const bottom = (room: number, x0: number, len: number): Win => ({ x: roomRect(room).x + x0, y: roomRect(room).y + roomRect(room).h - W, w: len, h: W, dir: 'up' });
  return [
    top(KUECHE, 54, 16), top(KUECHE, 82, 16),
    top(WOHN, 44, 18), top(WOHN, 94, 18),
    top(BAD, 46, 16), top(BAD, 102, 22),
    left(KUECHE, 20, 16), left(KUECHE, 76, 16),
    left(SCHLAF, 74, 18),
    right(BAD, 76, 18),
    bottom(SCHLAF, 98, 20),
  ];
})();

/** Draußen (Garten + Rand um das Haus) – hier regnet es */
const OUTSIDE = (() => {
  const g = roomRect(GARTEN);
  return [
    { x: g.x, y: g.y, w: g.w, h: g.h },
    { x: 0, y: HOUSE.OY, w: HOUSE.OX, h: WORLD.H - HOUSE.OY },
    { x: WORLD.W - HOUSE.OX, y: HOUSE.OY, w: HOUSE.OX, h: WORLD.H - HOUSE.OY },
    { x: HOUSE.OX, y: g.y + g.h, w: WORLD.W - 2 * HOUSE.OX, h: WORLD.H - g.y - g.h },
  ];
})();

const winterInner = () => {
  const r = roomRect(WINTER);
  return { x: r.x + W, y: r.y + W, w: r.w - 2 * W, h: r.h - 2 * W };
};

/** Kamin im Wohnzimmer (Fußpunkt absolut + Raum) */
export const FIREPLACE = { ...rel(WOHN, 134, 29), room: WOHN };

/** Pfützen im Garten (absolut) */
const PUDDLES: [number, number, number, number][] = [
  [396, 172, 5, 2],
  [352, 209, 6, 2],
  [408, 226, 4, 1.6],
  [446, 214, 3.5, 1.4],
];

// ------------------------------------------------------------------ Grundriss malen

export function paintHouse(p: Pix) {
  // Draußen: nasser, dunkler Boden
  p.rect(0, 0, WORLD.W, WORLD.H, M.outside);
  const r0 = rng(61);
  p.speckle(0, 0, WORLD.W, WORLD.H, '#1a202a', 900, r0);
  ROOMS.forEach((_, i) => {
    const r = roomRect(i);
    const x = r.x + W, y = r.y + W, w = r.w - 2 * W, h = r.h - 2 * W;
    if (i !== GARTEN) p.rect(r.x, r.y, r.w, r.h, M.wall);
    switch (i) {
      case KUECHE:
        A.paintCheck(p, x, y, w, h, '#7e4630', '#693b29', '#4a2618', 9, 3);
        break;
      case WOHN:
        A.paintParquet(p, x, y, w, h, 51);
        A.paintRug(p, x + 75, y + 57, 66, 34);
        break;
      case BAD:
        A.paintOctagonTiles(p, x, y, w, h, '#b5ab90', '#988e76');
        A.paintRug(p, x + 115, y + 46, 30, 12, M.green, M.bord, M.brass);
        break;
      case SCHLAF:
        A.paintParquet(p, x, y, w, h, 52, -0.06);
        A.paintRug(p, x + 89, y + 79, 48, 28, M.green, M.bord, M.brass);
        break;
      case WINTER:
        A.paintConservatoryFloor(p, x, y, w, h);
        A.paintRoofShadow(p, x, y, w, h);
        break;
      case GARTEN:
        paintGarden(p);
        break;
    }
    if (i !== GARTEN) {
      // Fußleiste/Schatten unter der Rückwand, Kante der Seitenwände
      p.rect(x, y, w, 2, 'rgba(10,6,4,0.35)');
      p.vline(x, y, h, 'rgba(10,6,4,0.2)').vline(x + w - 1, y, h, 'rgba(10,6,4,0.2)');
    }
  });
  paintWalls(p);
  // Türschwellen (Eiche mit Messingschiene)
  for (const d of DOORS) {
    if (d.b === GARTEN && d.a === WINTER) {
      p.rect(d.x, d.y, d.w, d.h, '#3a4a3e');
      p.rect(d.x, d.y, d.w, 1, M.ironHi).rect(d.x, d.y + d.h - 1, d.w, 1, M.ironHi);
      continue;
    }
    p.rect(d.x, d.y, d.w, d.h, M.door);
    if (d.vertical) p.vline(d.x + 2, d.y, d.h, M.doorHi).vline(d.x + 3, d.y, d.h, M.brass).rect(d.x, d.y, d.w, 1, M.doorLo).rect(d.x, d.y + d.h - 1, d.w, 1, M.doorLo);
    else p.hline(d.x, d.y + 2, d.w, M.doorHi).hline(d.x, d.y + 3, d.w, M.brass).rect(d.x, d.y, 1, d.h, M.doorLo).rect(d.x + d.w - 1, d.y, 1, d.h, M.doorLo);
  }
  WINDOWS.forEach((wd, k) => A.paintWindow(p, wd.x, wd.y, wd.w, wd.h, 70 + k));
}

/** Wandkappen: helle Oberkante, dunkle Fugen; Wintergarten-Außenwände aus Glas, Garten mit Hecke */
function paintWalls(p: Pix) {
  ROOMS.forEach((_, i) => {
    if (i === GARTEN) return;
    const r = roomRect(i);
    p.hline(r.x, r.y, r.w, M.wallHi).vline(r.x, r.y, r.h, M.wallHi);
    p.hline(r.x, r.y + r.h - 1, r.w, M.wallLo).vline(r.x + r.w - 1, r.y, r.h, M.wallLo);
  });
  // Wintergarten: Glas nach draußen (unten) und zum Garten (rechts), dunkelgrüne Sprossen
  const wr = roomRect(WINTER);
  const glassH = (x: number, y: number, w: number) => {
    p.rect(x, y, w, W, M.glass);
    for (let i = x; i < x + w; i += 6) p.vline(i, y, W, M.iron);
    p.hline(x, y, w, M.ironHi);
  };
  const glassV = (x: number, y: number, h: number) => {
    p.rect(x, y, W * 2, h, M.glass);
    for (let j = y; j < y + h; j += 6) p.hline(x, j, W * 2, M.iron);
    p.vline(x, y, h, M.ironHi).vline(x + W * 2 - 1, y, h, M.iron);
  };
  glassH(wr.x, wr.y + wr.h - W, wr.w);
  glassV(wr.x + wr.w - W, wr.y, wr.h);
  // Garten: Hecke an Grundstücksgrenze (rechts, unten)
  const g = roomRect(GARTEN);
  const hedge = (x: number, y: number, w: number, h: number, seed: number) => {
    const r = rng(seed);
    p.rect(x, y, w, h, '#16291a');
    for (let k = 0; k < (w * h) / 6; k++) p.px(x + Math.floor(r() * w), y + Math.floor(r() * h), r() < 0.5 ? '#21402a' : '#2c5233');
  };
  hedge(g.x + g.w - W, g.y, W + HOUSE.OX, g.h + HOUSE.OX, 91);
  hedge(g.x, g.y + g.h - W, g.w, W + HOUSE.OX, 92);
  // Garten-Oberkante = Außenwand des Bades
  p.rect(g.x, g.y, g.w - W, W, M.wall).hline(g.x, g.y + W - 1, g.w - W, M.wallLo);
}

function paintGarden(p: Pix) {
  const g = roomRect(GARTEN);
  A.paintNightLawn(p, g.x, g.y, g.w, g.h, 54);
  // Kieswege: von der Tür zum Bad und von der Wintergarten-Tür zur Vogeltränke in der Mitte
  const top = DOORS.find((d) => d.b === GARTEN && !d.vertical)!;
  const left = DOORS.find((d) => d.b === GARTEN && d.vertical)!;
  const mid = { x: top.cx, y: left.cy + 6 };
  A.paintGravelPath(p, [{ x: top.cx, y: g.y }, { x: top.cx, y: mid.y }], 14, 7);
  A.paintGravelPath(p, [{ x: g.x, y: left.cy }, { x: mid.x - 10, y: left.cy }, { x: mid.x, y: mid.y }], 12, 8);
  A.paintGravelPath(p, [{ x: mid.x - 1, y: mid.y }, { x: mid.x + 1, y: mid.y }], 30, 9);
  // Rosenbeet unten rechts (Erde)
  p.ellipse(g.x + 126, g.y + 98, 26, 9, '#2a1d14');
  p.ellipse(g.x + 126, g.y + 97, 24, 7, '#3a281b');
  for (const [x, y, rx, ry] of PUDDLES) A.paintPuddle(p, x, y, rx, ry);
}

// ------------------------------------------------------------------ Möbel

/** [Raum, Texturname, Malfunktion, x, y (Fußpunkt) relativ zum Raum] */
const FURNITURE: [number, string, () => Pix, number, number][] = [
  [KUECHE, 'range', A.range, 34, 27],
  [KUECHE, 'counter', A.kitchenCounter, 122, 27],
  [KUECHE, 'table', A.longTable, 112, 94],
  [KUECHE, 'dresser', A.dresser, 24, 106],
  [WOHN, 'clock0', () => A.grandfatherClock(0), 12, 42],
  [WOHN, 'shelf', () => A.bookshelf(), 29, 29],
  [WOHN, 'fire0', () => A.fireplace(0), 134, 29],
  [WOHN, 'sofa', () => A.chesterfield(), 36, 104],
  [WOHN, 'chairR', () => A.wingChair(M.bord), 108, 102],
  [WOHN, 'stable', A.sideTable, 125, 98],
  [WOHN, 'chairG', () => A.wingChair(M.green), 142, 102],
  [BAD, 'wash', () => A.mirrorTable(true), 32, 29],
  [BAD, 'tub', A.clawTub, 118, 40],
  [BAD, 'screen', A.screen, 22, 106],
  [BAD, 'fernS', () => A.fern(false), 142, 106],
  [SCHLAF, 'bed', A.canopyBed, 36, 66],
  [SCHLAF, 'night', A.nightstand, 12, 46],
  [SCHLAF, 'wardrobe', A.wardrobe, 136, 46],
  [SCHLAF, 'chest', A.chest, 36, 80],
  [SCHLAF, 'vanity', () => A.mirrorTable(false), 136, 106],
  [WINTER, 'fernB', () => A.fern(true), 18, 36],
  [WINTER, 'orchids', A.orchidStand, 136, 41],
  [WINTER, 'bench', A.ironBench, 34, 102],
  [WINTER, 'fernB2', () => A.fern(true), 140, 106],
  [WINTER, 'can', A.wateringCan, 118, 106],
  [GARTEN, 'tree', A.nightTree, 134, 46],
  [GARTEN, 'lantern', A.gardenLantern, 104, 44],
  [GARTEN, 'bath', A.birdBath, 78, 76],
  [GARTEN, 'rose1', () => A.roseBush(1), 112, 104],
  [GARTEN, 'rose2', () => A.roseBush(2), 138, 102],
];

/** Lampen: [Raum, Mitte x/y relativ, Radius x/y, Leuchter-Größe (0 = keiner), Farbe] */
const LAMPS: [number, number, number, number, number, 0 | 1 | 2, number][] = [
  [KUECHE, 78, 62, 62, 46, 1, 0xffd9a0],
  [WOHN, 78, 60, 66, 48, 2, 0xffd49a],
  [BAD, 78, 62, 58, 44, 1, 0xffe2b0],
  [SCHLAF, 80, 62, 62, 46, 2, 0xffcf96],
  [WINTER, 78, 60, 56, 42, 1, 0xffe0a8],
  [GARTEN, 104, 30, 34, 24, 0, 0xffd27a],
];

export interface HouseOpts {
  /** Möbel nach y sortieren (für Spiele, in denen Figuren herumlaufen) */
  ySort?: boolean;
  labelDepth?: number;
  /** Juice der Szene – für den gedämpften Blitz-Flash */
  juice?: Juice;
  /** Tiefe der Nacht-/Licht-/Regenebenen (darüber liegen nur noch HUD und Szenen-Overlays) */
  fxDepth: number;
  /** Nacht-Abdunklung: Farbe und Stärke (die Lichtkreise werden herausgenommen) */
  night: { color: number; alpha: number };
}

/**
 * Haus mit Möbeln, Raumnamen und Gewitter-Effekten in die Szene setzen.
 * Liefert die Effekte zurück (Licht pro Raum, Blitz-Stärke für die Szene).
 */
export function addHouse(scene: Phaser.Scene, opts: HouseOpts): HouseFx {
  background(scene, 'manor', WORLD.W, WORLD.H, paintHouse);
  const fx = new HouseFx(scene, opts);
  for (const [room, key, make, dx, dy] of FURNITURE) {
    const r = roomRect(room);
    const img = scene.add.image(r.x + dx, r.y + dy, ensureTex(scene, `mh_${key}`, make)).setOrigin(0.5, 1);
    img.setDepth(opts.ySort ? r.y + dy : 10);
    if (key === 'fire0') fx.fireImg = img;
    if (key === 'clock0') fx.clockImg = img;
  }
  ROOMS.forEach((room, i) => {
    const r = roomRect(i);
    txt(scene, r.x + r.w / 2, r.y + 6, room.name.toUpperCase()).setDepth(opts.labelDepth ?? 20).setAlpha(opts.ySort ? 0.7 : 1);
  });
  return fx;
}

interface Drop {
  x: number;
  y: number;
  land: number;
  area: number;
}

/**
 * Bewegtes im Herrenhaus: Nacht mit Lichtkreisen (Kronleuchter, Kaminfeuer, Gartenlaterne), Regen
 * draußen und auf dem Glasdach, Pfützen-Ringe und ab und zu ein Blitz mit Donner.
 * `flash` (0–1) können Szenen mitlesen (Verräter: dunkle Räume blitzen kurz auf).
 */
export class HouseFx {
  /** Aktuelle Blitz-Helligkeit 0–1 */
  flash = 0;
  /** Dämpfung aller Lampen (z. B. wenn eine Karte über dem Haus liegt) */
  lampScale = 1;
  fireImg: Phaser.GameObjects.Image | null = null;
  clockImg: Phaser.GameObjects.Image | null = null;
  private roomLvl = ROOMS.map(() => 1);
  private nightRt: Phaser.GameObjects.RenderTexture;
  private nightEraser: Phaser.GameObjects.Graphics;
  private nightColor: number;
  private nightAlpha: number;
  private warm: Phaser.GameObjects.Image[] = [];
  private fireGlow: Phaser.GameObjects.Image;
  private bolt: Phaser.GameObjects.Image;
  private rain: Phaser.GameObjects.Graphics;
  private drops: Drop[] = [];
  private splashes: { x: number; y: number; t: number }[] = [];
  private ripples: { x: number; y: number; t: number; rx: number }[] = [];
  private runners: { x: number; y: number; v: number }[] = [];
  private flicker = ROOMS.map(() => 1);
  private fireLvl = 1;
  private nextStrike: number;
  private strikeAt = -1e9;
  private fireFrame = 0;
  private nextFire = 0;
  private clockFrame = 0;
  private nextClock = 0;

  constructor(
    readonly scene: Phaser.Scene,
    readonly opts: HouseOpts,
  ) {
    const d = opts.fxDepth;
    this.nightColor = opts.night.color;
    this.nightAlpha = opts.night.alpha;
    this.nightRt = scene.add.renderTexture(0, 0, WORLD.W, WORLD.H).setOrigin(0).setDepth(d);
    this.nightEraser = scene.make.graphics({}, false);
    // Leuchter (am Boden unter allem, was läuft) + warme Lichtkreise (additiv)
    LAMPS.forEach(([room, x, y, rx, ry, size, color]) => {
      const p = rel(room, x, y);
      if (size) scene.add.image(p.x, p.y - 4, ensureTex(scene, `mh_chand${size}`, () => A.chandelier(size === 1))).setDepth(1).setAlpha(0.9);
      const tex = ensureTex(scene, `mh_pool_${rx}_${ry}`, () => A.lightPool(rx, ry));
      this.warm.push(scene.add.image(p.x, p.y, tex).setDepth(d + 1).setBlendMode(Phaser.BlendModes.ADD).setTint(color).setAlpha(0.12));
    });
    this.fireGlow = scene.add
      .image(FIREPLACE.x, FIREPLACE.y + 10, ensureTex(scene, 'mh_pool_30_20', () => A.lightPool(30, 20)))
      .setDepth(d + 1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff8a3a)
      .setAlpha(0.2);
    // Glasdach mit Tropfen
    const wi = winterInner();
    scene.add.image(wi.x, wi.y, ensureTex(scene, 'mh_roof', () => A.glassRoof(wi.w, wi.h))).setOrigin(0).setDepth(d + 3).setAlpha(0.5);
    // Blitz-Lichtkarte
    this.bolt = scene.add
      .image(0, 0, ensureTex(scene, 'mh_bolt', () => A.lightningMap(WORLD.W, WORLD.H, WINDOWS, [winterInner()], OUTSIDE)))
      .setOrigin(0)
      .setDepth(d + 2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xc8d6ff)
      .setAlpha(0);
    this.rain = scene.add.graphics().setDepth(d + 3);
    // Regentropfen: Anzahl nach Fläche
    OUTSIDE.forEach((o, area) => {
      const n = Math.max(3, Math.round((o.w * o.h) / 240));
      for (let k = 0; k < n; k++) this.drops.push(this.newDrop(area, true));
    });
    for (let k = 0; k < 3; k++) this.runners.push({ x: wi.x + Math.random() * wi.w, y: wi.y + Math.random() * wi.h, v: 6 + Math.random() * 8 });
    const now = scene.time.now;
    this.nextStrike = now + 5000 + Math.random() * 5000;
    // Zum Ausprobieren in der Browser-Konsole: __storm.strike()
    (window as unknown as { __storm?: HouseFx }).__storm = this;
    const tick = (_t: number, dms: number) => this.update(dms);
    scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, tick);
      this.nightEraser.destroy();
    });
  }

  /** Licht eines Raums (0 = Stromausfall, 1 = an) – weich überblendet von der Szene */
  setRoomLight(i: number, lvl: number) {
    this.roomLvl[i] = lvl;
  }

  setNight(alpha: number, color = this.nightColor) {
    this.nightAlpha = alpha;
    this.nightColor = color;
  }

  /** Blitz auslösen (sonst zufällig alle 15–35 s) */
  strike() {
    const now = this.scene.time.now;
    this.strikeAt = now;
    this.nextStrike = now + 15000 + Math.random() * 20000;
    this.opts.juice?.flash(0xdfe6ff, 240, 0.2);
    this.scene.time.delayedCall(150, () => this.opts.juice?.flash(0xdfe6ff, 200, 0.13));
    sfx('boom', { pitch: 0.32, vol: 0.28, delay: 0.7 + Math.random() * 1.1, x: 400 });
  }

  private newDrop(area: number, anywhere = false): Drop {
    const o = OUTSIDE[area];
    const x = o.x + Math.random() * (o.w + 10);
    const land = o.y + Math.random() * o.h;
    const y = anywhere ? o.y + Math.random() * o.h - 10 : land - 20 - Math.random() * 30;
    return { x, y, land, area };
  }

  private update(dms: number) {
    const dt = Math.min(0.05, dms / 1000);
    const now = this.scene.time.now;
    if (now >= this.nextStrike) this.strike();
    // Blitz: zwei Spitzen, dann Abklingen
    const since = now - this.strikeAt;
    const peak = (t: number, at: number, hi: number, len: number) => (t < at ? 0 : Math.max(0, hi * (1 - (t - at) / len)));
    this.flash = since < 900 ? Math.max(peak(since, 0, 1, 180), peak(since, 150, 0.75, 420)) : 0;
    this.bolt.setAlpha(this.flash * 0.6);

    // Kaminfeuer und Kerzen flackern
    this.fireLvl += (0.75 + Math.random() * 0.5 - this.fireLvl) * 0.15;
    this.fireGlow.setAlpha(0.2 * this.fireLvl).setScale(1 + (this.fireLvl - 1) * 0.08);
    this.flicker = this.flicker.map((f) => f + (0.94 + Math.random() * 0.12 - f) * 0.1);
    if (now >= this.nextFire && this.fireImg) {
      this.fireFrame ^= 1;
      this.nextFire = now + 120 + Math.random() * 160;
      this.fireImg.setTexture(ensureTex(this.scene, `mh_fire${this.fireFrame}`, () => A.fireplace(this.fireFrame)));
    }
    if (now >= this.nextClock && this.clockImg) {
      this.clockFrame ^= 1;
      this.nextClock = now + 1000;
      this.clockImg.setTexture(ensureTex(this.scene, `mh_clock${this.clockFrame}`, () => A.grandfatherClock(this.clockFrame)));
    }

    // Nacht mit Lichtkreisen
    const e = this.nightEraser.clear();
    LAMPS.forEach(([room, x, y, rx, ry], i) => {
      const lvl = this.roomLvl[room] * this.lampScale * this.flicker[room];
      this.warm[i].setAlpha(0.12 * lvl);
      if (lvl <= 0.01) return;
      const p = rel(room, x, y);
      for (const [k, a] of [[1, 0.35], [0.75, 0.3], [0.5, 0.3]] as const) e.fillStyle(0xffffff, a * lvl).fillEllipse(p.x, p.y, rx * 2 * k, ry * 2 * k);
    });
    e.fillStyle(0xffffff, 0.4 * this.fireLvl * this.lampScale).fillEllipse(FIREPLACE.x, FIREPLACE.y + 8, 52, 34);
    this.nightRt.clear();
    this.nightRt.fill(this.nightColor, this.nightAlpha);
    this.nightRt.erase(e);

    this.updateRain(dt, now);
  }

  private updateRain(dt: number, now: number) {
    const g = this.rain.clear();
    const VY = 230;
    const VX = -60;
    // Tropfen: kurze schräge Striche, landen mit kleinem Spritzer
    g.lineStyle(1, 0xa9bde0, 0.55);
    for (let k = 0; k < this.drops.length; k++) {
      const d = this.drops[k];
      d.y += VY * dt;
      d.x += VX * dt;
      if (d.y >= d.land) {
        this.splashes.push({ x: d.x, y: d.land, t: now });
        this.drops[k] = this.newDrop(d.area);
        continue;
      }
      const o = OUTSIDE[d.area];
      const x0 = d.x - VX * 0.016;
      const y0 = d.y - 4;
      if (d.x < o.x || x0 > o.x + o.w || y0 < o.y) continue;
      g.lineBetween(Math.round(x0), Math.round(y0), Math.round(d.x), Math.round(d.y));
    }
    this.splashes = this.splashes.filter((s) => now - s.t < 160);
    g.fillStyle(0xc6d4f0, 0.6);
    for (const s of this.splashes) {
      const k = (now - s.t) / 160;
      const r = 1 + Math.round(k * 2);
      g.fillRect(Math.round(s.x - r), Math.round(s.y), 1, 1).fillRect(Math.round(s.x + r), Math.round(s.y), 1, 1);
      if (k < 0.5) g.fillRect(Math.round(s.x), Math.round(s.y - 1), 1, 1);
    }
    // Pfützen: Ringe
    if (Math.random() < dt * 5) {
      const [x, y, rx, ry] = PUDDLES[Math.floor(Math.random() * PUDDLES.length)];
      this.ripples.push({ x: x + (Math.random() - 0.5) * rx, y: y + (Math.random() - 0.5) * ry, t: now, rx });
    }
    this.ripples = this.ripples.filter((r) => now - r.t < 600);
    for (const r of this.ripples) {
      const k = (now - r.t) / 600;
      g.lineStyle(1, 0x9fb4dc, 0.6 * (1 - k));
      g.strokeEllipse(Math.round(r.x), Math.round(r.y), 2 + k * 5, 1 + k * 2);
    }
    // Glasdach: Tropfen rinnen langsam herunter
    const wi = winterInner();
    g.fillStyle(0xdde8ff, 0.5);
    for (const r of this.runners) {
      r.y += r.v * dt;
      if (r.y > wi.y + wi.h - 2) {
        r.y = wi.y + 2;
        r.x = wi.x + 2 + Math.random() * (wi.w - 4);
        r.v = 6 + Math.random() * 8;
      }
      g.fillRect(Math.round(r.x), Math.round(r.y), 1, 2);
      g.fillStyle(0xdde8ff, 0.2).fillRect(Math.round(r.x), Math.round(r.y) - 5, 1, 5).fillStyle(0xdde8ff, 0.5);
    }
  }
}
