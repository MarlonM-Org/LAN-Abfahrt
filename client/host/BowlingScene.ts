import Phaser from 'phaser';
import type { BowlingRoll, BowlingState, GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { BOWL, PIN_POS, scoreFrames } from '../../shared/bowling';
import { playerColor } from '../../shared/players';
import { ALLEY, BALL_RETURN_MOUTH, BALL_RETURN_SLOTS, type BallPalette, SEG_W, ballPalette, ballReturn, boardCabinet, bowlingBall, bowlingPin, cosmicCarpet, neonFrame, paintAlleyBackdrop, paintRollingBall, rackBall, retroPlate, scoreRowPix, segText, spinArrow } from '../art/bowling';
import { crown } from '../art/objects';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { pcol } from './playerColor';
import { GOLD, LIGHT, RED_INK, background, ensureTex, fitText, ink, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { introFacts } from './hinweis';

// ------------------------------------------------------------------ Pseudo-3D-Projektion

/** Bahnansicht links, Anzeigetafel rechts */
const VIEW_W = 300;
const CX = VIEW_W / 2;
const HORIZON = 62;
const CAM_H = 100;
const FOCAL = 330;
const CAM_START = -170;
const CAM_END = BOWL.PIN_Y - 330;
const SIDE = BOWL.LANE_HALF + BOWL.GUTTER;
const CAP = SIDE + 22;
const WALL_Y = BOWL.PIT_END + 10;

// ------------------------------------------------------------------ Halle (nur Kulisse, Spielgeometrie unverändert)

/** Bahnmitten: unsere (0) und je drei Nachbarbahnen; breite Lücken = Kugelrückgabe zwischen zwei Bahnen */
const LANES = [-645, -440, -205, 0, 235, 440, 675];
const HALL_L = -830;
const HALL_R = 860;
const CEIL_H = 300;
const APPROACH = -420;
/** Maskierung (hängende Blende über den Pins) – Unterkante knapp über Augenhöhe, verdeckt nie die Pins */
const MASK_Y = BOWL.PIN_Y - 60;
const MASK_LO = 103;
const MASK_HI = 250;
/** Kickbacks (Seitenwände am Pindeck) reichen bis unter die Maskierung */
const KICK_Y = BOWL.PIN_Y - 60;
const KICK_H = MASK_LO + 2;
/**
 * Abräumbalken der Pin-Maschine: oben versteckt hinter der Maskierung, fährt nach dem Wurf runter
 * (bis knapp über das Deck – so bleibt das Ergebnis-Banner darunter frei)
 */
const SWEEP_Y = BOWL.PIN_Y - 24;
const SWEEP_UP = 106;
const SWEEP_LOW = 5;
const SWEEP_TALL = 15;
/** Nachbarbahnen: hier rollt ab und zu eine Kugel (nicht unsere) */
const NEIGHBORS = LANES.filter((x) => x !== 0);
const HOUSE_BALLS = ['#ff4fa3', '#e8742a', '#2c9f9a', '#9b5fc0', '#f5b335', '#3f8fe0'];
const hex = (c: string) => parseInt(c.slice(1), 16);
/** Abbildung einer Wand quer zur Bahn (siehe `onWall`) */
type WallMap = { s: number; X: (x: number) => number; Y: (h: number) => number };

const MARKS: Record<string, string> = { strike: 'STRIKE!', spare: 'SPARE!', gutter: 'Rinne …', miss: 'Daneben!' };

/** Drall-Farben wie am Handy: ↺ links türkis, ↻ rechts orange */
const SPIN_LEFT = 0x2fb5a5;
const SPIN_RIGHT = 0xf08a3a;
/** Kugel dreht sich sichtbar, aber langsamer als in echt (sonst flimmern die Löcher): Anteil der echten Rollrate */
const ROLL_VIS = 0.22;
/** Drall-Drehung um die Laufrichtung bei vollem Drall (rad/s) */
const SPIN_VIS = 15;
/** Kugel in der Hand: Fingerlöcher zeigen nach oben zur Kamera */
const HELD: number[] = (() => {
  const a = 0.75;
  return [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
})();
const STREAK = ['', '', 'DOPPEL-STRIKE!', 'TRUTHAHN!', 'VIERFACH!', 'FÜNFFACH!'];

interface Playback {
  roll: BowlingRoll;
  t0: number;
  bannerShown: boolean;
  /** schon umgefallene Pins (für den Ton) */
  down: number;
}

export class BowlingScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private pins: Phaser.GameObjects.Image[] = [];
  private ball!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Ellipse;
  private pinRefl: Phaser.GameObjects.Image[] = [];
  private ballRefl!: Phaser.GameObjects.Image;
  /** Vordergrund-Grafik (Abräumbalken) – liegt in der Tiefe zwischen Kamera und Pins */
  private fg!: Phaser.GameObjects.Graphics;
  /** Pins der Nachbarbahnen: je 10 Bilder + Zustand (umgefallen, abgeräumt) */
  private nPins: { lane: number; img: Phaser.GameObjects.Image[]; tilt: number[]; dx: number[]; downAt: number; clearAt: number; resetAt: number }[] = [];
  /** Kugel auf einer Nachbarbahn (Ambiente) */
  private nBall!: Phaser.GameObjects.Image;
  private nRoll: { lane: number; t0: number; speed: number; x0: number; drift: number; hit: boolean } | null = null;
  private nNext = 0;
  /** Abräumbalken: 0 = oben, 1 = unten */
  private sweep = 0;
  private sweepTarget = 0;
  private sweepAt = 0;
  /** Strike-Lichter an der Maskierung bis zu diesem Zeitpunkt */
  private strikeUntil = 0;
  private retImg!: Phaser.GameObjects.Image;
  private retBalls: Phaser.GameObjects.Image[] = [];
  /** Wer auf der Kugelrückgabe liegt (vorne zuerst), vorheriger Stand + Start der Animation */
  private retQueue: string[] = [];
  private retPrev: string[] = [];
  private retAnimT0 = 0;
  private sign!: Phaser.GameObjects.Text;
  private hud!: Phaser.GameObjects.Container;
  private rackG!: Phaser.GameObjects.Graphics;
  private board!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private juice!: Juice;
  private bannerSub!: Phaser.GameObjects.Text;
  private intro!: Phaser.GameObjects.Container;
  private latest: GameState | null = null;
  private camZ = CAM_START;
  private play: Playback | null = null;
  private lastSeq = 0;
  private aimSeq = -1;
  private hudKey = '';
  private boardKey = '';
  private ballColor = '';
  /** Rollende Kugel: eigene Textur, jedes Bild neu gerendert (Fingerlöcher/Streifen drehen sich) */
  private liveTex!: Phaser.Textures.CanvasTexture;
  private liveImg!: ImageData;
  private ballPal: BallPalette | null = null;
  /** Drehung Kugel → Welt (3 × 3, zeilenweise) */
  private ballR: number[] = [...HELD];
  private ballDirty = true;
  private prevBall: { x: number; y: number } | null = null;
  /** Abspiel-Position für die Drall-Spur (Keyframe) */
  private trailFrame = -1;
  /** kurze Anzeige „↺ LINKSDRALL“ beim Wurf */
  private spinTag!: Phaser.GameObjects.Container;
  private overShown = false;

  constructor() {
    super('bowling');
  }

  create() {
    this.juice = new Juice(this, { depth: 20009 });
    this.pins = [];
    this.pinRefl = [];
    this.nPins = [];
    this.retBalls = [];
    this.retQueue = [];
    this.retPrev = [];
    this.retAnimT0 = 0;
    this.nRoll = null;
    this.nNext = 0;
    this.sweep = 0;
    this.sweepTarget = 0;
    this.sweepAt = 0;
    this.strikeUntil = 0;
    this.play = null;
    this.lastSeq = 0;
    this.aimSeq = -1;
    this.hudKey = '';
    this.boardKey = '';
    this.ballColor = '';
    this.ballPal = null;
    this.ballR = [...HELD];
    this.ballDirty = true;
    this.prevBall = null;
    this.trailFrame = -1;
    this.camZ = CAM_START;
    this.overShown = false;

    background(this, 'bowling_hall', WORLD.W, WORLD.H, (p) => paintAlleyBackdrop(p, WORLD.W, WORLD.H, HORIZON));
    this.g = this.add.graphics().setDepth(-500);
    this.fg = this.add.graphics();

    const pinKey = ensureTex(this, 'bowlpin', bowlingPin);
    for (let i = 0; i < 10; i++) this.pins.push(this.add.image(0, 0, pinKey).setOrigin(0.5, 1));
    this.ballShadow = this.add.ellipse(0, 0, 10, 3, 0x000000, 0.25);
    // Textur bleibt über Szenen-Neustarts im Texture-Manager liegen
    const liveKey = 'bowl_live_ball';
    this.liveTex = this.textures.exists(liveKey) ? (this.textures.get(liveKey) as Phaser.Textures.CanvasTexture) : this.textures.createCanvas(liveKey, 16, 16)!;
    this.liveImg = this.liveTex.context.createImageData(16, 16);
    this.ballPal = ballPalette(playerColor(0).hex);
    this.ball = this.add.image(0, 0, liveKey);
    this.sign = txt(this, 0, 0, 'BAHN 1', { color: GOLD }).setOrigin(0.5, 0.5);

    // Anzeigetafel + HUD
    this.add.image(VIEW_W, 0, ensureTex(this, 'bowl_board_carpet', () => {
      const p = cosmicCarpet(WORLD.W - VIEW_W, WORLD.H);
      p.rect(0, 0, 2, WORLD.H, ALLEY.outline).rect(2, 0, 1, WORLD.H, ALLEY.stripes[1]);
      return p;
    })).setOrigin(0, 0).setDepth(20000);
    this.board = this.add.container(0, 0).setDepth(20001);
    this.hud = this.add.container(0, 0).setDepth(20001);
    this.rackG = this.add.graphics().setDepth(20002);
    this.banner = txt(this, CX, 168, '', { size: 24, color: GOLD }).setDepth(20010);
    this.bannerSub = txt(this, CX, 198, '', { size: 8, color: LIGHT }).setDepth(20010);
    this.intro = this.add.container(0, 0).setDepth(20005);
    // zwischen Pins und Kugel (die Kamera hält die Kugel beim Rollen bei y ≈ 150)
    this.spinTag = this.add.container(CX, 104).setDepth(20008).setVisible(false);

    // Halle: Schild an der Maskierung als Neon, Nachbarbahnen mit Pins, Kugelrückgabe
    this.sign.setColor(ALLEY.neonPinkCore).setShadow(0, 0, ALLEY.neonPink, 3, false, true).setResolution(4);
    this.banner.setShadow(2, 2, '#b0306a', 0, false, true);
    // Spiegelungen auf der frisch geölten Bahn (unter Pins und Kugel)
    for (let i = 0; i < 10; i++) this.pinRefl.push(this.add.image(0, 0, pinKey).setOrigin(0.5, 0).setFlipY(true).setAlpha(0.18));
    this.ballRefl = this.add.image(0, 0, liveKey).setFlipY(true).setAlpha(0.14);
    for (const lane of NEIGHBORS) {
      const img = PIN_POS.map(() => this.add.image(0, 0, pinKey).setOrigin(0.5, 1).setTint(0xe6ddd0));
      this.nPins.push({ lane, img, tilt: img.map(() => 0), dx: img.map(() => 0), downAt: 0, clearAt: 0, resetAt: 0 });
    }
    this.nBall = this.add.image(0, 0, ensureTex(this, 'bowlball_house0', () => bowlingBall(HOUSE_BALLS[0]))).setVisible(false);
    this.retImg = this.add.image(VIEW_W, WORLD.H, ensureTex(this, 'bowl_return', ballReturn)).setOrigin(1, 1).setDepth(19990);
    for (let i = 0; i < BALL_RETURN_SLOTS.length + 1; i++) this.retBalls.push(this.add.image(0, 0, 'bowlball_0').setDepth(19991).setVisible(false));

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Zustand

  private get st(): BowlingState | null {
    return this.latest?.mini?.kind === 'bowling' ? this.latest.mini.state : null;
  }

  private onState(s: GameState) {
    this.latest = s;
    const st = this.st;
    if (!st) return;

    if (st.sub === 'roll' && st.last?.track && st.last.seq !== this.lastSeq) {
      this.lastSeq = st.last.seq;
      this.play = { roll: st.last, t0: this.time.now, bannerShown: false, down: 0 };
      sfx('throw', { pitch: 0.7 });
      sfx('whoosh', { pitch: 0.45, vol: 0.5, delay: 0.15 });
      this.setBallColor(st.last.playerId);
      this.hideBanner();
      this.sweepTarget = 0;
      this.prevBall = null;
      this.showSpin(st.last.spin ?? 0);
    }
    if (st.sub === 'aim' && st.aimSeq !== this.aimSeq) {
      this.aimSeq = st.aimSeq;
      this.play = null;
      this.hideBanner();
      this.sweepTarget = 0;
      this.setBallColor(st.turn);
      this.ballR = [...HELD];
      this.ballDirty = true;
      this.prevBall = null;
      this.trailFrame = -1;
    }
    if (st.sub === 'over' && !this.overShown) {
      this.overShown = true;
      this.showBanner('ENDSTAND', `${this.leaderName(st)} gewinnt!`, GOLD);
    }

    this.renderIntro(st);
    this.renderHud(st);
    this.renderBoard(st);
  }

  private leaderName(st: BowlingState) {
    const best = [...st.order].sort((a, b) => scoreFrames(st.rolls[b], st.frames).total - scoreFrames(st.rolls[a], st.frames).total)[0];
    return playerById(best)?.name ?? '?';
  }

  private setBallColor(id: string) {
    const col = pcol(id).hex;
    if (col === this.ballColor) return;
    this.ballColor = col;
    this.ballPal = ballPalette(col);
    this.ballDirty = true;
  }

  /** Kurze Anzeige beim Wurf: Drehpfeil + „LINKSDRALL“/„RECHTSDRALL“, darunter die Stärke (1–3 Punkte) */
  private showSpin(spin: number) {
    const tag = this.spinTag;
    this.tweens.killTweensOf(tag);
    tag.removeAll(true).setVisible(false);
    const a = Math.abs(spin);
    if (a < 0.05) return;
    const left = spin < 0;
    const col = left ? SPIN_LEFT : SPIN_RIGHT;
    const hexCol = `#${col.toString(16).padStart(6, '0')}`;
    const label = txt(this, 0, 0, left ? 'LINKSDRALL' : 'RECHTSDRALL', { size: 16, color: hexCol }).setOrigin(0.5, 0.5).setShadow(2, 2, '#1a0e0a', 0, false, true);
    const icon = this.add.image(0, 0, ensureTex(this, `bowl_spin_${hexCol}`, () => spinArrow(hexCol))).setScale(2).setFlipX(!left);
    // Pfeil auf der Seite, in die die Kugel biegt
    icon.setX(left ? -label.width / 2 - 14 : label.width / 2 + 14);
    const pips = this.add.graphics();
    const n = a < 0.35 ? 1 : a < 0.7 ? 2 : 3;
    for (let k = 0; k < 3; k++) {
      pips.fillStyle(0x1a0e0a).fillRect(-17 + k * 12, 11, 10, 6);
      pips.fillStyle(k < n ? col : 0x3a2a24).fillRect(-16 + k * 12, 12, 8, 4);
    }
    tag.add([label, icon, pips]).setVisible(true).setAlpha(1).setScale(0.4);
    this.tweens.add({ targets: tag, scale: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({ targets: tag, alpha: 0, delay: 1700, duration: 400, onComplete: () => tag.setVisible(false) });
    // Drehpfeil dreht sich in Drallrichtung
    this.tweens.add({ targets: icon, angle: left ? -360 : 360, duration: 1100, ease: 'Cubic.Out' });
  }

  // ---------------------------------------------------------------- Projektion

  private proj(x: number, y: number, h = 0) {
    const d = Math.max(1, y - this.camZ);
    const s = FOCAL / d;
    return { x: CX + x * s, y: HORIZON + (CAM_H - h) * s, s, d };
  }

  /** Waagrechte Fläche in Höhe h (Boden 0, Decke CEIL_H): x1…x2, y1…y2 */
  private quad(x1: number, x2: number, y1: number, y2: number, color: number, alpha = 1, h = 0) {
    const near = Math.max(y1, this.camZ + 25);
    if (y2 <= near) return;
    const a = this.proj(x1, near, h);
    const b = this.proj(x2, near, h);
    const c = this.proj(x2, y2, h);
    const d = this.proj(x1, y2, h);
    this.g.fillStyle(color, alpha).fillPoints([a, b, c, d], true);
  }

  private line(x1: number, y1: number, x2: number, y2: number, color: number, width = 1, alpha = 1, h = 0) {
    const near = this.camZ + 25;
    if (y1 < near && y2 < near) return;
    if (y1 < near) {
      x1 = x1 + ((x2 - x1) * (near - y1)) / (y2 - y1);
      y1 = near;
    }
    if (y2 < near) {
      x2 = x2 + ((x1 - x2) * (near - y2)) / (y1 - y2);
      y2 = near;
    }
    const a = this.proj(x1, y1, h);
    const b = this.proj(x2, y2, h);
    this.g.lineStyle(width, color, alpha).lineBetween(a.x, a.y, b.x, b.y);
  }

  /** senkrechte Wand quer zur Bahn bei y, Höhe h1…h2 */
  private wall(x1: number, x2: number, y: number, h1: number, h2: number, color: number, alpha = 1, g = this.g) {
    if (y - this.camZ < 25) return;
    const a = this.proj(x1, y, h1);
    const b = this.proj(x2, y, h2);
    g.fillStyle(color, alpha).fillRect(a.x, b.y, b.x - a.x, a.y - b.y);
  }

  /** Seitenwand längs der Bahn bei x, von y1 bis y2, Höhe h1…h2 */
  private sideWall(x: number, y1: number, y2: number, h1: number, h2: number, color: number, alpha = 1) {
    const near = Math.max(y1, this.camZ + 25);
    if (y2 <= near) return;
    this.g.fillStyle(color, alpha).fillPoints([this.proj(x, near, h1), this.proj(x, y2, h1), this.proj(x, y2, h2), this.proj(x, near, h2)], true);
  }

  /** Senkrechte Wand quer zur Bahn ist in der Projektion nur skaliert: Weltmaß (x, Höhe) → Bild */
  private onWall(y: number) {
    const s = FOCAL / Math.max(1, y - this.camZ);
    return { s, X: (x: number) => CX + x * s, Y: (h: number) => HORIZON + (CAM_H - h) * s };
  }

  // ---------------------------------------------------------------- Zeichnen

  update(time: number, delta: number) {
    const st = this.st;
    if (!st) return;

    // Abspielposition
    let ballPos: { x: number; y: number } | null = null;
    let frame = 0;
    const tr = this.play?.roll.track;
    if (this.play && tr) {
      const f = ((time - this.play.t0) / 1000) / tr.dt;
      frame = Math.min(tr.frames - 1, f);
      ballPos = this.sampleBall(tr.ball, frame);
      // Pins fallen: erster Einschlag laut, danach leises Klackern
      const down = tr.downAt.filter((d, i) => tr.pins[i] && d >= 0 && frame >= d).length;
      if (down > this.play.down) {
        if (this.play.down === 0) {
          sfx(down >= 6 || this.play.roll.mark === 'strike' ? 'strike' : 'hitHard', { vol: 0.8 });
          this.juice.shake(down >= 6 ? 2 : 1);
        } else sfx('tick', { pitch: 0.6 + Math.random() * 0.3, vol: 0.4 });
        this.play.down = down;
      }
      if (f >= tr.frames - 1 && !this.play.bannerShown) {
        this.play.bannerShown = true;
        this.showResult(this.play.roll);
        this.renderBoard(st);
        // Pin-Maschine räumt ab: der Balken fährt vor die Pins
        this.sweepTarget = 1;
        this.sweepAt = time + 500;
      }
    } else if (st.sub === 'aim') {
      ballPos = { x: st.aimX * BOWL.START_X, y: 0 };
    }
    this.trailFrame = tr ? frame : -1;
    if (this.play && ballPos) this.spinBall(ballPos, this.play.roll.spin ?? 0, delta / 1000);

    // Kamera folgt der Kugel
    const target = ballPos && this.play ? Math.max(CAM_START, Math.min(CAM_END, ballPos.y - 260)) : this.play ? this.camZ : CAM_START;
    this.camZ += (target - this.camZ) * (this.play ? 0.25 : 0.12);

    this.drawAlley(time);
    this.drawNeighbors(time);
    this.drawPins(st, frame);
    this.drawBall(ballPos, tr?.gutterAt ?? -1, frame);
    this.drawSweep(time, delta);
    this.drawReturn(time, st);
    this.drawRack(st, frame);
  }

  /**
   * Kugel weiterdrehen: Vorwärtsrollen (um die Querachse) nach dem echten Tempo aus der Aufzeichnung, dazu der Drall
   * um die Laufrichtung. Erst rutscht die Kugel mit viel Drall und wenig Rollen, dann geht der Drall ins Rollen über.
   */
  private spinBall(pos: { x: number; y: number }, spin: number, dt: number) {
    const prev = this.prevBall;
    this.prevBall = { ...pos };
    if (!prev || dt <= 0 || dt > 0.2) return;
    const v = Math.hypot(pos.x - prev.x, pos.y - prev.y) / dt;
    if (v < 1) return;
    const k = Math.max(0, Math.min(1, pos.y / BOWL.HOOK_FULL));
    const roll = (v / BOWL.BALL_R) * ROLL_VIS * (0.35 + 0.65 * k);
    const side = spin * SPIN_VIS * (1 - 0.55 * k) * Math.min(1, v / 300);
    // Rollen nach vorn = Drehung um −x, Rechtsdrall = im Uhrzeigersinn von hinten gesehen = um +y
    const wx = -roll * dt;
    const wy = side * dt;
    const ang = Math.hypot(wx, wy);
    if (ang < 1e-6) return;
    const ax = wx / ang;
    const ay = wy / ang;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const t = 1 - c;
    // Drehmatrix (Rodrigues, Achse in der x-y-Ebene) vor die bisherige Drehung setzen
    const D = [t * ax * ax + c, t * ax * ay, s * ay, t * ax * ay, t * ay * ay + c, -s * ax, -s * ay, s * ax, c];
    const R = this.ballR;
    const out = new Array<number>(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i * 3 + j] = D[i * 3] * R[j] + D[i * 3 + 1] * R[3 + j] + D[i * 3 + 2] * R[6 + j];
    this.ballR = out;
    this.ballDirty = true;
  }

  private sampleBall(arr: number[], f: number) {
    const n = arr.length / 2;
    const i = Math.min(n - 1, Math.floor(f));
    const j = Math.min(n - 1, i + 1);
    const t = f - i;
    return { x: arr[i * 2] + (arr[j * 2] - arr[i * 2]) * t, y: arr[i * 2 + 1] + (arr[j * 2 + 1] - arr[i * 2 + 1]) * t };
  }

  /** Die Halle: Decke, Rückwand mit Pin-Maschinen, Bahnen, Kickbacks, Maskierung */
  private drawAlley(time: number) {
    const g = this.g;
    g.clear();
    const far = WALL_Y;
    const near = this.camZ + 25;

    // Decke: dunkle Platten, warme Lampenreihen, Neon über den Bahnteilern
    this.quad(HALL_L, HALL_R, near, far, 0x26131b, 1, CEIL_H);
    for (let y = 120; y < far - 120; y += 360) {
      for (const lx of LANES) this.quad(lx - 50, lx + 50, y, y + 34, 0xffd98a, 0.9, CEIL_H);
    }
    for (let i = 0; i < LANES.length - 1; i++) {
      const x = (LANES[i] + LANES[i + 1]) / 2;
      this.line(x, near, x, far, 0xff4fa3, 1, 0.22, CEIL_H);
    }

    // Rückwand über die ganze Breite, oben ein Neonband
    this.wall(HALL_L, HALL_R, far, 0, CEIL_H, 0x2c1519);
    this.wall(HALL_L, HALL_R, far, 274, 277, 0xe8742a);
    this.wall(HALL_L, HALL_R, far, 282, 285, 0xff4fa3);
    // Hinter jeder Bahn: Schacht-Vorhang unten, darüber die Pin-Maschine
    for (const lx of LANES) if (this.inView(lx - CAP, lx + CAP)) this.drawPinsetter(lx, far);

    // Seitenwände der Halle: Nussbaum, 70er-Streifen, Neonröhre
    for (const x of [HALL_L, HALL_R]) {
      this.sideWall(x, APPROACH, far, 0, CEIL_H, 0x3a2016);
      ALLEY.stripes.forEach((c, i) => this.sideWall(x, APPROACH, far, 120 + i * 8, 127 + i * 8, hex(c)));
      this.sideWall(x, APPROACH, far, 196, 199, 0xff4fa3);
    }

    // Boden: Anlauf über die ganze Breite, Teppich-Gänge an den Wänden, Leisten zwischen den Bahnen
    this.quad(HALL_L, HALL_R, APPROACH, 0, 0xcf9a5e);
    this.quad(HALL_L, LANES[0] - CAP, 0, far, 0x2b1426);
    this.quad(LANES[LANES.length - 1] + CAP, HALL_R, 0, far, 0x2b1426);
    for (let i = 0; i < LANES.length - 1; i++) {
      const a = LANES[i] + CAP;
      const b = LANES[i + 1] - CAP;
      const wide = b - a > 20;
      this.quad(a, b, 0, far, wide ? 0x3a2016 : 0x5a3018);
      // breite Leiste = Abdeckung der Kugelrückgabe mit orangem Neon in der Mitte
      if (wide) this.line((a + b) / 2, 0, (a + b) / 2, far, 0xff8a3d, 1, 0.8);
    }
    for (const lx of LANES) if (this.inView(lx - CAP, lx + CAP)) this.drawLane(lx, lx === 0);
    this.drawTrail();

    // Kickbacks: Blöcke zwischen den Pindecks – erst die äußeren, dann die inneren (Verdeckung)
    const blocks: [number, number][] = [];
    for (let i = 0; i <= LANES.length; i++) blocks.push([i === 0 ? HALL_L : LANES[i - 1] + SIDE, i === LANES.length ? HALL_R : LANES[i] - SIDE]);
    blocks.sort((a, b) => Math.abs(b[0] + b[1]) - Math.abs(a[0] + a[1]));
    for (const [a, b] of blocks) if (this.inView(a, b)) this.drawKickback(a, b, far);

    this.drawMasking(time);
  }

  /**
   * Drall-Spur: Weg der Kugel auf der geölten Bahn bis zur aktuellen Position (türkis = Linksdrall, orange =
   * Rechtsdrall, hell = gerade) – vorn kräftig, nach hinten verblassend. Bleibt nach dem Wurf bis zum nächsten liegen.
   */
  private drawTrail() {
    const tr = this.play?.roll.track;
    if (!tr || this.trailFrame < 0) return;
    const spin = this.play?.roll.spin ?? 0;
    const col = Math.abs(spin) < 0.05 ? 0xfff3d6 : spin < 0 ? SPIN_LEFT : SPIN_RIGHT;
    const n = tr.ball.length / 2;
    const end = tr.gutterAt >= 0 ? Math.min(n - 1, this.trailFrame, tr.gutterAt) : Math.min(n - 1, this.trailFrame);
    const near = this.camZ + 25;
    let px = tr.ball[0];
    let py = tr.ball[1];
    for (let k = 1; k <= Math.ceil(end); k++) {
      const cur = k <= end ? { x: tr.ball[k * 2], y: tr.ball[k * 2 + 1] } : this.sampleBall(tr.ball, end);
      if (cur.y > BOWL.PIN_Y - 25) break;
      if (cur.y > near) {
        // Stück vor der Kamera abschneiden
        const y0 = Math.max(py, near);
        const x0 = py >= near ? px : px + ((cur.x - px) * (near - py)) / Math.max(1, cur.y - py);
        const age = (end - k) * BOWL.TRACK_DT;
        const alpha = 0.22 + 0.6 * Math.max(0, 1 - age / 1.2);
        const w = 2.6;
        this.g.fillStyle(col, alpha).fillPoints([this.proj(x0 - w, y0), this.proj(x0 + w, y0), this.proj(cur.x + w, cur.y), this.proj(cur.x - w, cur.y)], true);
      }
      px = cur.x;
      py = cur.y;
    }
  }

  /** Liegt der Streifen x1…x2 irgendwo im Bild? Am Bahnende ist er am schmalsten – liegt er dort draußen, dann ganz. */
  private inView(x1: number, x2: number) {
    const k = this.onWall(WALL_Y);
    return k.X(x2) > -2 && k.X(x1) < VIEW_W + 2;
  }

  /** Bahn mit Rinnen und Abdeckung; unsere Bahn bekommt Pfeile, Punkte, Pin-Markierungen und Glanz */
  private drawLane(lx: number, ours: boolean) {
    const L = BOWL.LANE_HALF;
    const far = WALL_Y;
    const maple = ours ? 0xeab676 : 0xc99560;
    const board = ours ? 0xdfa866 : 0xbd8a56;
    // Abdeckung (Capping) in Nussbaum
    this.quad(lx - CAP, lx - SIDE, 0, far, 0x5a2e16);
    this.quad(lx + SIDE, lx + CAP, 0, far, 0x5a2e16);
    // Rinnen: dunkles Metall
    this.quad(lx - SIDE, lx - L, -10, BOWL.DECK_END, ours ? 0x4a3a40 : 0x3e3036);
    this.quad(lx + L, lx + SIDE, -10, BOWL.DECK_END, ours ? 0x4a3a40 : 0x3e3036);
    this.line(lx - SIDE + 8, -10, lx - SIDE + 8, BOWL.DECK_END, 0x2a1e24, 2);
    this.line(lx + SIDE - 8, -10, lx + SIDE - 8, BOWL.DECK_END, 0x2a1e24, 2);
    // Neonlinie an der Außenkante der Rinnen
    this.line(lx - SIDE, 0, lx - SIDE, far, 0xff4fa3, ours ? 2 : 1, ours ? 0.9 : 0.55);
    this.line(lx + SIDE, 0, lx + SIDE, far, 0xff4fa3, ours ? 2 : 1, ours ? 0.9 : 0.55);
    // Bahn (Ahorn) mit Streifen alle 5 Bretter
    this.quad(lx - L, lx + L, -10, BOWL.PIN_Y - 40, maple);
    for (let k = -3; k <= 3; k += 2) this.quad(lx + k * 13.45 - 6.7, lx + k * 13.45 + 6.7, 0, BOWL.PIN_Y - 40, board, 0.8);
    if (ours) for (let k = -3; k <= 3; k++) this.line(k * 13.45, 0, k * 13.45, BOWL.PIN_Y - 40, 0xc48e52, 1, 0.7);
    // Pindeck heller
    this.quad(lx - L, lx + L, BOWL.PIN_Y - 40, BOWL.DECK_END, ours ? 0xf5d6a2 : 0xd8b07a);
    // Foullinie
    this.quad(lx - L, lx + L, -2, 2, 0x2d1b12);
    // Schacht
    this.quad(lx - SIDE, lx + SIDE, BOWL.DECK_END, far, 0x120812);
    if (!ours) return;

    // Glanz: frisch geölte Bahn spiegelt das Pin-Licht als helle Bahnen
    for (const [x, w, a] of [[-30, 7, 0.16], [-12, 4, 0.12], [9, 10, 0.18], [33, 4, 0.12]] as [number, number, number][]) {
      this.quad(x - w / 2, x + w / 2, BOWL.PIN_Y - 760, BOWL.PIN_Y - 40, 0xfff3d6, a);
    }
    this.quad(-L, L, BOWL.PIN_Y - 220, BOWL.PIN_Y - 40, 0xffe8bd, 0.12);
    // Punkte und Pfeile
    const g = this.g;
    const bd = 105 / 39;
    for (const b of [3, 5, 8, 11, 14]) {
      for (const sgn of [-1, 1]) {
        const x = sgn * (19.5 - b) * bd;
        this.quad(x - 1.5, x + 1.5, 211, 216, 0x8d4a22);
      }
    }
    for (const b of [5, 10, 15, 20, 25, 30, 35]) {
      const x = (b - 19.5) * bd;
      const y = 457 + Math.abs(b - 20) * 12;
      const a = this.proj(x - 2.5, y);
      if (a.d < 25) continue;
      const c = this.proj(x + 2.5, y);
      const tip = this.proj(x, y + 40);
      g.fillStyle(0x9c3a2a).fillTriangle(a.x, a.y, c.x, c.y, tip.x, tip.y);
    }
    // Pin-Markierungen
    for (const p of PIN_POS) {
      const c = this.proj(p.x, p.y);
      if (c.d > 25) g.fillStyle(0xc99a62).fillEllipse(c.x, c.y, 6 * c.s * 2, 6 * c.s * 0.8);
    }
  }

  /** Rückwand hinter einer Bahn: Vorhang vor dem Schacht, darüber die Pin-Maschine mit Setztisch */
  private drawPinsetter(lx: number, far: number) {
    const L = SIDE;
    // Vorhang mit Falten
    this.wall(lx - L, lx + L, far, 0, 52, 0x170b1a);
    for (let k = -3; k <= 3; k++) this.wall(lx + k * 21 - 2.5, lx + k * 21 + 2.5, far, 0, 52, 0x231428);
    // Maschine: dunkler Stahlrahmen
    this.wall(lx - L, lx + L, far, 52, KICK_H, 0x2e2834);
    this.wall(lx - L, lx - L + 7, far, 52, KICK_H, 0x6a6474);
    this.wall(lx + L - 7, lx + L, far, 52, KICK_H, 0x6a6474);
    // Drehturm (oben, halb hinter der Maskierung) mit Pin-Fächern
    for (let k = -2; k <= 2; k++) this.wall(lx + k * 18 - 5, lx + k * 18 + 5, far, 84, 100, 0x4a4252);
    for (let k = -2; k <= 2; k++) this.wall(lx + k * 18 - 2, lx + k * 18 + 2, far, 86, 98, 0xcfc8be);
    // Setztisch: orange lackiert, Chromkante, Becher darunter
    this.wall(lx - L + 8, lx + L - 8, far, 64, 78, 0xd0652a);
    this.wall(lx - L + 8, lx + L - 8, far, 76, 78, 0xf08a4a);
    this.wall(lx - L + 8, lx + L - 8, far, 62, 64, 0x6a2e12);
    for (let k = -3; k <= 3; k++) this.wall(lx + k * 16 - 4, lx + k * 16 + 4, far, 56, 62, 0x1e1820);
    // Warnstreifen am Rahmen
    for (let k = 0; k < 6; k++) {
      const x = lx - L + 8 + k * ((2 * L - 16) / 6);
      this.wall(x, x + (2 * L - 16) / 12, far, 79, 82, 0xf5b335);
    }
  }

  /** Kickback-Block zwischen zwei Pindecks: Innenseite (zur Kamera hin) + Frontseite */
  private drawKickback(a: number, b: number, far: number) {
    const face = a + b > 0 ? a : b;
    this.sideWall(face, KICK_Y, far, 0, KICK_H, 0x6b3418);
    ALLEY.stripes.forEach((c, i) => this.sideWall(face, KICK_Y, far, 34 + i * 7, 40 + i * 7, hex(c)));
    this.sideWall(face, KICK_Y, far, KICK_H - 6, KICK_H - 3, 0xff4fa3, 0.9);
    // Front: Nussbaum mit denselben Streifen
    this.wall(a, b, KICK_Y, 0, KICK_H, 0x4a2814);
    ALLEY.stripes.forEach((c, i) => this.wall(a, b, KICK_Y, 34 + i * 7, 40 + i * 7, hex(c)));
    this.wall(a, b, KICK_Y, KICK_H - 6, KICK_H - 3, 0xff4fa3, 0.9);
    this.wall(a, b, KICK_Y, 0, 4, 0x2e180c);
  }

  /** Maskierung über allen Bahnen: 70er-Wellenband, Bahnnummern, Neon-Pins/-Sterne, Pin-Licht, unser Bahnschild */
  private drawMasking(time: number) {
    const g = this.g;
    const m = this.onWall(MASK_Y);
    const x1 = m.X(HALL_L);
    const x2 = m.X(HALL_R);
    g.fillStyle(0x3b1f14).fillRect(x1, m.Y(MASK_HI), x2 - x1, m.Y(MASK_LO) - m.Y(MASK_HI));
    g.fillStyle(0x24120c).fillRect(x1, m.Y(MASK_HI), x2 - x1, Math.max(1, 4 * m.s));
    // Wellenband in Senf, Orange, Rotorange, Braun
    ALLEY.stripes.forEach((c, k) => {
      const pts: { x: number; y: number }[] = [];
      for (let x = HALL_L; x <= HALL_R; x += 24) pts.push({ x: m.X(x), y: m.Y(176 - k * 9 + 11 * Math.sin((x / 440) * Math.PI * 2)) });
      g.lineStyle(Math.max(1, 9 * m.s), hex(c)).strokePoints(pts, false);
    });
    // Pin-Licht an der Unterkante: beim Strike blinkt es pink
    const strike = time < this.strikeUntil;
    const blink = strike && Math.floor(time / 110) % 2 === 0;
    g.fillStyle(blink ? 0xff4fa3 : 0xffe2a8).fillRect(x1, m.Y(MASK_LO + 4), x2 - x1, Math.max(1, 4 * m.s));
    LANES.forEach((lx, i) => {
      if (m.X(lx + 90) < 0 || m.X(lx - 90) > VIEW_W) return;
      // Plakette mit Bahnnummer
      const cx = m.X(lx);
      const cy = m.Y(214);
      g.fillStyle(0xf2d7a8).fillCircle(cx, cy, 22 * m.s);
      g.lineStyle(Math.max(1, 4 * m.s), 0xe8742a).strokeCircle(cx, cy, 22 * m.s);
      this.segNumber(m, lx, 214, String(4 + i), 0x3b1f14);
      // Neon: Pin links, Stern rechts. Eine Röhre (Bahn 8) ist altersschwach und flackert.
      const on = (k: number) => (strike ? Math.floor(time / 110 + k + i) % 2 === 0 : k !== 0 || lx !== 235 || this.flicker(time));
      this.neonPin(m, lx - 60, 192, on(0) ? 0xff4fa3 : 0x4a2030, on(0));
      this.neonStar(m, lx + 60, 214, on(1) ? 0xff8a3d : 0x4a2a20, on(1));
    });
    // Bahnschild über unserer Bahn
    const sx = m.X(-62);
    const sw = 124 * m.s;
    g.fillStyle(0x140a0e).fillRect(sx, m.Y(127), sw, 19 * m.s);
    g.lineStyle(Math.max(1, 2 * m.s), blink ? 0xffd25e : 0xff4fa3).strokeRect(sx, m.Y(127), sw, 19 * m.s);
    const sc = Math.min((15 * m.s) / 8, (112 * m.s) / Math.max(1, this.sign.width));
    this.sign.setPosition(m.X(0), m.Y(117.5)).setScale(Math.max(0.01, sc)).setVisible(sc > 0.5).setDepth(-400);
    // von weitem: Leuchtschrift nur als Striche
    if (sc <= 0.5) for (let k = 0; k < 5; k++) g.fillStyle(0xffd0ea, 0.9).fillRect(m.X(-44 + k * 18), m.Y(119), 12 * m.s, Math.max(1, 3 * m.s));
  }

  /** Neonröhre: weicher Schein, farbiger Körper, heller Kern (aus = nur dunkles Glas) */
  private neon(pts: { x: number; y: number }[], color: number, s: number, lit: boolean, closed = true) {
    const g = this.g;
    if (lit) g.lineStyle(Math.max(2, 7 * s), color, 0.22).strokePoints(pts, closed);
    g.lineStyle(Math.max(1, 2.6 * s), color, lit ? 1 : 0.8).strokePoints(pts, closed);
    if (lit && s > 0.45) g.lineStyle(Math.max(1, s), 0xffffff, 0.7).strokePoints(pts, closed);
  }

  private neonPin(m: WallMap, x: number, h: number, color: number, lit: boolean) {
    const side: [number, number][] = [[5, 0], [8, 6], [10, 14], [9, 20], [5, 26], [4, 30], [5, 35], [4, 39], [2, 41]];
    const pts = [...side.map(([u, v]) => ({ x: m.X(x - u), y: m.Y(h + v) })), ...[...side].reverse().map(([u, v]) => ({ x: m.X(x + u), y: m.Y(h + v) }))];
    this.neon(pts, color, m.s, lit);
    const ball: { x: number; y: number }[] = [];
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 7) ball.push({ x: m.X(x + 17 + Math.cos(a) * 8), y: m.Y(h + 8 + Math.sin(a) * 8) });
    this.neon(ball, color, m.s, lit);
  }

  private neonStar(m: WallMap, x: number, h: number, color: number, lit: boolean) {
    const r = [14, 4];
    const pts: { x: number; y: number }[] = [];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      pts.push({ x: m.X(x + Math.sin(a) * r[k % 2]), y: m.Y(h + Math.cos(a) * r[k % 2]) });
    }
    this.neon(pts, color, m.s, lit);
  }

  /** Flackernde Röhre: meist an, alle paar Sekunden ein kurzes Stottern */
  private flicker(time: number) {
    const t = time % 6800;
    if (t < 5900) return true;
    return Math.sin(t * 0.09) + Math.sin(t * 0.023) > 0.4;
  }

  /** Segmentziffern auf einer Wand (Bahnnummern auf der Maskierung) – Maße in cm */
  private segNumber(m: WallMap, cx: number, ch: number, text: string, color: number) {
    const W = 11;
    const H = 21;
    const T = 3;
    const segs: Record<string, [number, number, number, number]> = {
      a: [T, 0, W - 2 * T, T],
      b: [W - T, T, T, (H - 3 * T) / 2],
      c: [W - T, (H + T) / 2, T, (H - 3 * T) / 2],
      d: [T, H - T, W - 2 * T, T],
      e: [0, (H + T) / 2, T, (H - 3 * T) / 2],
      f: [0, T, T, (H - 3 * T) / 2],
      g: [T, (H - T) / 2, W - 2 * T, T],
    };
    const map: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
    const total = text.length * (W + 3) - 3;
    this.g.fillStyle(color);
    [...text].forEach((c, i) => {
      const left = cx - total / 2 + i * (W + 3);
      for (const sg of map[c] ?? '') {
        const [u, v, w, hh] = segs[sg];
        this.g.fillRect(m.X(left + u), m.Y(ch + H / 2 - v), w * m.s, hh * m.s);
      }
    });
  }

  /** Nachbarbahnen: Pins stehen, ab und zu rollt dort eine Kugel und räumt ab (nur im Ruhezustand) */
  private drawNeighbors(time: number) {
    const calm = !this.play && this.camZ < CAM_START + 80;
    if (!this.nRoll && calm && time > this.nNext) {
      if (this.nNext === 0) this.nNext = time + 2000 + Math.random() * 2500;
      else {
        const near = NEIGHBORS.filter((x) => Math.abs(x) < 500);
        const free = near.filter((x) => !this.nPins.find((p) => p.lane === x)?.downAt);
        if (free.length) {
          const lane = free[Math.floor(Math.random() * free.length)];
          const col = HOUSE_BALLS[Math.floor(Math.random() * HOUSE_BALLS.length)];
          this.nBall.setTexture(ensureTex(this, `bowlball_${col}`, () => bowlingBall(col)));
          this.nRoll = { lane, t0: time, speed: 620 + Math.random() * 380, x0: (Math.random() - 0.5) * 60, drift: (Math.random() - 0.5) * 50, hit: false };
        } else this.nNext = time + 1500;
      }
    }
    const r = this.nRoll;
    if (r) {
      const y = -80 + (r.speed * (time - r.t0)) / 1000;
      const x = r.lane + r.x0 + r.drift * (Math.max(0, y) / BOWL.PIN_Y) ** 2;
      if (!r.hit && y >= BOWL.PIN_Y - 12) {
        r.hit = true;
        this.knockNeighbor(r.lane, x - r.lane, time);
      }
      if (y > BOWL.DECK_END) {
        this.nRoll = null;
        this.nBall.setVisible(false);
        this.nNext = time + 4500 + Math.random() * 6000;
      } else {
        const p = this.proj(x, y, BOWL.BALL_R);
        const vis = p.d > 40 && p.x > -20 && p.x < VIEW_W + 20;
        this.nBall.setVisible(vis);
        if (vis) {
          this.nBall.setPosition(p.x, p.y).setScale((2 * BOWL.BALL_R * p.s) / 16).setRotation(time / 90).setDepth(10000 - p.d + 0.5);
          this.cropToOpening(this.nBall, r.lane, y, 0.5);
        }
      }
    }
    for (const set of this.nPins) {
      if (set.resetAt && time >= set.resetAt) {
        set.downAt = set.clearAt = set.resetAt = 0;
        set.tilt.fill(0);
        set.dx.fill(0);
      }
      const cleared = set.clearAt > 0 && time >= set.clearAt;
      const k = set.downAt ? Math.min(1, (time - set.downAt) / 260) : 0;
      set.img.forEach((img, i) => {
        const pp = this.proj(set.lane + PIN_POS[i].x + set.dx[i] * k, PIN_POS[i].y + Math.abs(set.dx[i]) * 0.6 * k);
        const vis = !cleared && pp.d > 60 && pp.x > -20 && pp.x < VIEW_W + 20;
        img.setVisible(vis);
        if (!vis) return;
        img.setPosition(pp.x, pp.y).setScale((38 * pp.s) / 30).setAngle(set.tilt[i] * 86 * k).setDepth(10000 - pp.d);
        this.cropToOpening(img, set.lane, PIN_POS[i].y, 0.5);
      });
    }
  }

  /**
   * Sprites auf einer Nachbarbahn hinter den Kickback-Fronten (Graphics liegt immer darunter):
   * nur der Teil, der durch die Öffnung der eigenen Bahn zu sehen ist. Liegende Pins ganz oder gar nicht.
   */
  private cropToOpening(img: Phaser.GameObjects.Image, lane: number, y: number, ox: number) {
    if (y <= KICK_Y) {
      img.setCrop();
      return;
    }
    const k = this.onWall(KICK_Y);
    const l = k.X(lane - SIDE);
    const r = k.X(lane + SIDE);
    if (Math.abs(img.angle) > 20) {
      img.setCrop();
      if (img.x < l || img.x > r) img.setVisible(false);
      return;
    }
    const left = img.x - img.width * ox * img.scaleX;
    const c0 = Math.max(0, (l - left) / img.scaleX);
    const c1 = Math.min(img.width, (r - left) / img.scaleX);
    if (c1 <= c0) img.setVisible(false);
    else if (c0 <= 0 && c1 >= img.width) img.setCrop();
    else img.setCrop(c0, 0, c1 - c0, img.height);
  }

  private knockNeighbor(lane: number, hitX: number, time: number) {
    const set = this.nPins.find((p) => p.lane === lane);
    if (!set) return;
    const strike = Math.abs(hitX) < 14 && Math.random() < 0.6;
    PIN_POS.forEach((pos, i) => {
      const hit = strike || Math.random() < 0.75 - Math.abs(pos.x - hitX) / 90;
      set.tilt[i] = hit ? (pos.x >= hitX ? 1 : -1) : 0;
      set.dx[i] = hit ? set.tilt[i] * (8 + Math.random() * 22) : 0;
    });
    set.downAt = time;
    set.clearAt = time + 2200;
    set.resetAt = time + 3300;
    // leises Scheppern von nebenan
    const p = this.proj(lane, BOWL.PIN_Y);
    if (!this.play) sfx('hitHard', { vol: 0.14, pitch: 0.85, x: Math.max(0, Math.min(480, p.x * 1.6)) });
  }

  /** Abräumbalken der Pin-Maschine (eigene Grafik zwischen Kamera und Pins) */
  private drawSweep(time: number, delta: number) {
    const g = this.fg;
    g.clear();
    if (this.sweepTarget === 0 || time >= this.sweepAt) {
      const step = delta / 420;
      this.sweep = this.sweepTarget > this.sweep ? Math.min(this.sweepTarget, this.sweep + step) : Math.max(this.sweepTarget, this.sweep - step);
    }
    if (this.sweep <= 0) return;
    const e = this.sweep * this.sweep * (3 - 2 * this.sweep);
    const lo = SWEEP_LOW + (SWEEP_UP - 2 - SWEEP_LOW) * (1 - e);
    const hi = Math.min(MASK_LO, lo + SWEEP_TALL);
    if (hi <= lo) return;
    const p = this.proj(0, SWEEP_Y);
    g.setDepth(10000 - p.d + 0.3);
    // Arme bis unter die Maskierung, dann der Balken: Stahl mit oranger Blende und Chromkante
    for (const sx of [-1, 1]) this.wall(sx * (SIDE - 10) - 2.5, sx * (SIDE - 10) + 2.5, SWEEP_Y, hi, MASK_LO, 0x6a6474, 1, g);
    this.wall(-SIDE + 1, SIDE - 1, SWEEP_Y, lo, hi, 0x3a3440, 1, g);
    this.wall(-SIDE + 1, SIDE - 1, SWEEP_Y, lo + 3, Math.min(hi, lo + 11), 0xd0652a, 1, g);
    this.wall(-SIDE + 1, SIDE - 1, SWEEP_Y, Math.min(hi, lo + 11), Math.min(hi, lo + 12.5), 0xf5b335, 1, g);
    this.wall(-SIDE + 1, SIDE - 1, SWEEP_Y, lo, lo + 1.5, 0x1a1418, 1, g);
  }

  /** Kugelrückgabe unten rechts: Kugeln der nächsten Spieler; die zurückkommende rollt aus der Haube */
  private drawReturn(time: number, st: BowlingState) {
    // fährt aus dem Bild, sobald die Kamera der Kugel folgt
    const off = Math.max(0, Math.min(140, (this.camZ - CAM_START) * 0.4));
    const rx = VIEW_W + off;
    const ry = WORLD.H + off * 0.5;
    this.retImg.setPosition(rx, ry).setVisible(off < 130);
    const ox = rx - 64;
    const oy = ry - 50;
    // wer wartet: die nächsten Spieler nach dem aktuellen; leere Plätze mit Hauskugeln
    const want: { id: string; col: string }[] = [];
    if (st.order.length > 1) {
      const i0 = Math.max(0, st.order.indexOf(st.turn));
      for (let k = 1; k < st.order.length && want.length < BALL_RETURN_SLOTS.length; k++) {
        const id = st.order[(i0 + k) % st.order.length];
        want.push({ id, col: pcol(id).hex });
      }
    }
    while (want.length < BALL_RETURN_SLOTS.length) want.push({ id: `house${want.length}`, col: HOUSE_BALLS[(want.length + 2) % HOUSE_BALLS.length] });
    const ids = want.map((w) => w.id).join(',');
    if (ids !== this.retQueue.join(',')) {
      // neue Kugel kommt aus der Haube, sobald die Kamera wieder am Anlauf steht
      this.retPrev = this.retQueue;
      this.retQueue = want.map((w) => w.id);
      this.retAnimT0 = time + (this.retPrev.length ? 450 : -10000);
    }
    const t = Math.max(0, Math.min(1, (time - this.retAnimT0) / 650));
    const ease = 1 - (1 - t) * (1 - t);
    want.forEach((w, i) => {
      const img = this.retBalls[i];
      const slot = BALL_RETURN_SLOTS[i];
      const prevI = this.retPrev.indexOf(w.id);
      const from = prevI >= 0 ? BALL_RETURN_SLOTS[prevI] : BALL_RETURN_MOUTH;
      const x = from.x + (slot.x - from.x) * ease;
      const y = from.y + (slot.y - from.y) * ease - (prevI < 0 ? Math.sin(t * Math.PI) * 3 : 0);
      img.setTexture(ensureTex(this, `bowl_rackball_${w.col}`, () => rackBall(w.col)));
      // rollt eine volle Umdrehung und liegt dann wieder pixelgenau
      img.setPosition(ox + x, oy + y).setRotation(-ease * Math.PI * 2).setVisible(off < 130 && (prevI >= 0 || t > 0));
      // aus der Haube: erst hinter der Haube, dann davor
      img.setDepth(prevI < 0 && t < 0.25 ? 19989 : 19991);
    });
    for (let i = want.length; i < this.retBalls.length; i++) this.retBalls[i].setVisible(false);
  }

  private drawPins(st: BowlingState, frame: number) {
    const tr = this.play?.roll.track;
    for (let i = 0; i < 10; i++) {
      const img = this.pins[i];
      let x = PIN_POS[i].x;
      let y = PIN_POS[i].y;
      let angle = 0;
      let show: boolean;
      if (tr) {
        const arr = tr.pins[i];
        show = !!arr;
        if (arr) {
          if (arr.length > 2) {
            const p = this.sampleBall(arr, frame);
            x = p.x;
            y = p.y;
          } else {
            x = arr[0];
            y = arr[1];
          }
          const down = tr.downAt[i];
          if (down >= 0 && frame >= down) {
            const k = Math.min(1, (frame - down) / 4);
            angle = (x >= PIN_POS[i].x ? 1 : -1) * 88 * k;
          }
        }
        if (y > BOWL.DECK_END + 15) show = false;
      } else {
        show = st.sub === 'intro' || st.rack[i];
      }
      img.setVisible(show);
      // Spiegelbild auf der geölten Bahn – nur stehende Pins, liegende spiegeln kaum
      const refl = this.pinRefl[i];
      refl.setVisible(show && Math.abs(angle) < 30 && y < BOWL.DECK_END);
      if (!show) continue;
      const p = this.proj(x, y);
      img.setPosition(p.x, p.y).setScale((38 * p.s) / 30).setAngle(angle).setDepth(10000 - p.d);
      img.setTint(angle ? 0xd8d0c4 : 0xffffff);
      refl.setPosition(p.x, p.y).setScale((38 * p.s) / 30, (24 * p.s) / 30).setAngle(-angle).setDepth(10000 - p.d - 0.2);
    }
  }

  private drawBall(pos: { x: number; y: number } | null, gutterAt: number, frame: number) {
    const inPit = !!pos && pos.y > BOWL.DECK_END + 5;
    const show = !!pos && !inPit && (this.st?.sub === 'aim' || !!this.play);
    this.ball.setVisible(show);
    this.ballShadow.setVisible(show);
    this.ballRefl.setVisible(show && gutterAt < 0);
    if (!show || !pos) return;
    const sink = gutterAt >= 0 && frame >= gutterAt ? 6 : 0;
    const p = this.proj(pos.x, pos.y, BOWL.BALL_R - sink);
    const f = this.proj(pos.x, pos.y);
    const scale = (2 * BOWL.BALL_R * p.s) / 16;
    if (this.ballDirty && this.ballPal) {
      this.ballDirty = false;
      paintRollingBall(this.liveImg, this.ballPal, this.ballR);
      this.liveTex.context.putImageData(this.liveImg, 0, 0);
      this.liveTex.refresh();
    }
    this.ball.setPosition(p.x, p.y).setScale(scale).setDepth(10000 - p.d + 0.5);
    this.ballShadow.setPosition(f.x, f.y).setSize(22 * f.s, 6 * f.s).setDepth(10000 - p.d);
    if (this.ballRefl.visible) {
      const r = this.proj(pos.x, pos.y, -BOWL.BALL_R * 0.6);
      this.ballRefl.setPosition(r.x, r.y).setScale(scale, scale * 0.6).setDepth(10000 - p.d - 0.1);
    }
  }

  /** kleine Pin-Anzeige oben rechts in der Bahnansicht */
  private drawRack(st: BowlingState, frame: number) {
    const g = this.rackG;
    g.clear();
    const tr = this.play?.roll.track;
    const ox = VIEW_W - 30;
    const oy = 34;
    // Pin-Anzeige wie über alten Bahnen: dunkles Glas im Bernsteinrahmen, stehende Pins leuchten
    g.fillStyle(0x1a0e0a).fillRect(ox - 28, oy - 32, 56, 40);
    g.fillStyle(0xe8742a).fillRect(ox - 27, oy - 31, 54, 38);
    g.fillStyle(0x0f0806, 0.96).fillRect(ox - 26, oy - 30, 52, 36);
    for (let i = 0; i < 10; i++) {
      const p = PIN_POS[i];
      const x = ox + (p.x / BOWL.PIN_GAP) * 10;
      const y = oy - ((p.y - BOWL.PIN_Y) / 26.4) * 8;
      let state: 'up' | 'down' | 'none';
      if (tr) state = !tr.pins[i] ? 'none' : tr.downAt[i] >= 0 && frame >= tr.downAt[i] ? 'down' : 'up';
      else state = st.rack[i] || st.sub === 'intro' ? 'up' : 'none';
      if (state === 'up') g.fillStyle(0xffe2a8, 0.25).fillCircle(x, y, 4.5).fillStyle(0xfff4dc).fillCircle(x, y, 3);
      else if (state === 'down') g.fillStyle(0xff4fa3, 0.25).fillCircle(x, y, 4.5).fillStyle(0xff4fa3).fillCircle(x, y, 3);
      else g.lineStyle(1, 0x5a3a2a).strokeCircle(x, y, 2.5);
    }
  }

  // ---------------------------------------------------------------- Banner

  private showResult(roll: BowlingRoll) {
    const name = playerById(roll.playerId)?.name ?? '?';
    if (roll.mark === 'strike') {
      this.showBanner(roll.streak >= 2 ? STREAK[Math.min(roll.streak, STREAK.length - 1)] : 'STRIKE!', name, GOLD);
      this.confetti();
      this.juice.burst(CX, 120, 'confetti', 50);
      this.juice.flash(0xfff1b0, 140);
      this.juice.zoomPunch(0.05, 260);
      // Strike-Lichter: Neon an der Maskierung blinkt
      this.strikeUntil = this.time.now + 1900;
      sfx(roll.streak >= 2 ? 'fanfare' : 'win');
      sfx('cheer', { delay: 0.2 });
    } else if (roll.mark === 'spare') {
      this.showBanner('SPARE!', `${name} räumt ab`, '#7fe0d0');
      this.juice.burst(CX, 120, 'confetti', 24);
      sfx('coin');
      sfx('cheer', { vol: 0.6, delay: 0.15 });
    } else if (roll.mark === 'pins') this.showBanner(`${roll.knocked} ${roll.knocked === 1 ? 'Pin' : 'Pins'}`, name, LIGHT);
    else {
      this.showBanner(MARKS[roll.mark], name, '#b8c4d6');
      sfx('lose', { vol: 0.6 });
    }
  }

  private showBanner(text: string, sub: string, color: string) {
    this.banner.setText(text).setColor(color).setScale(text.length > 9 ? 0.67 : 1).setAlpha(1);
    this.bannerSub.setText(sub).setAlpha(1);
    const base = this.banner.scale;
    this.banner.setScale(base * 0.3);
    this.tweens.add({ targets: this.banner, scale: base, duration: 380, ease: 'Back.Out' });
  }

  private hideBanner() {
    this.banner.setText('');
    this.bannerSub.setText('');
  }

  private confetti() {
    const cols = [0xffd25e, 0xff4fa3, 0xe8742a, 0x2c9f9a, 0xf5b335];
    for (let i = 0; i < 36; i++) {
      const r = this.add.rectangle(CX + (Math.random() - 0.5) * 60, 110, 3, 3, cols[i % cols.length]).setDepth(20009);
      this.tweens.add({
        targets: r,
        x: r.x + (Math.random() - 0.5) * 240,
        y: 110 + (Math.random() - 0.3) * 170,
        angle: Math.random() * 360,
        alpha: 0,
        duration: 1200 + Math.random() * 600,
        ease: 'Quad.Out',
        onComplete: () => r.destroy(),
      });
    }
  }

  // ---------------------------------------------------------------- HUD + Anzeigetafel

  private renderIntro(st: BowlingState) {
    const want = st.sub === 'intro';
    if (want === this.intro.visible && this.intro.length) return;
    this.intro.removeAll(true).setVisible(want);
    if (!want) return;
    this.intro.add(panel(this, 20, 70, 260, 94));
    this.intro.add(ink(this, CX, 82, 'BOWLING', { size: 16, color: RED_INK }));
    // Text-Diät: Ziel-Piktogramme der Regelkarte + Fakten dieser Partie statt Erklärsätzen (Steuerung stand auf der Regelkarte)
    this.intro.add(introFacts(this, 'bowling', CX, 104, [['🎳', `${st.frames} Frames`], ['💥', '10 Pins = STRIKE']], { maxW: 252 }).objs);
    // Neonrahmen um die Regelkarte
    this.intro.addAt(this.add.image(13, 63, ensureTex(this, 'bowl_neon_intro', () => neonFrame(274, 108))).setOrigin(0, 0), 0);
  }

  private renderHud(st: BowlingState) {
    const who = st.sub === 'roll' && st.last ? st.last.playerId : st.turn;
    const key = JSON.stringify([st.sub, who, st.frame, st.ball]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    if (st.sub === 'intro' || st.sub === 'over') return;
    const p = playerById(who);
    this.hud.add(this.add.image(3, 3, ensureTex(this, 'bowl_hud', () => retroPlate(150, 32))).setOrigin(0, 0));
    if (p) this.hud.add(this.add.rectangle(17, 27, 18, 18, pcol(who).num).setOrigin(0.5, 1).setStrokeStyle(1, 0x1a0e0a));
    if (p) this.hud.add(this.add.image(17, 27, ensurePortrait(this, p.look)).setOrigin(0.5, 1));
    this.hud.add(fitText(ink(this, 30, 8, tagName(p?.name ?? '?'), { origin: [0, 0], color: ALLEY.neonPinkCore }), 12 * 8));
    const status = st.sub === 'aim' ? `Frame ${st.frame + 1}/${st.frames} · Wurf ${st.ball + 1}` : 'wirft …';
    this.hud.add(fitText(ink(this, 30, 19, status, { origin: [0, 0], color: ALLEY.amber }), 118));
  }

  private renderBoard(st: BowlingState) {
    const active = st.sub === 'roll' && st.last ? st.last.playerId : st.turn;
    // Während die Kugel noch rollt, das Ergebnis nicht schon auf der Tafel verraten
    const rolls = { ...st.rolls };
    if (st.sub === 'roll' && st.last && this.play?.roll.seq === st.last.seq && !this.play.bannerShown) {
      rolls[st.last.playerId] = rolls[st.last.playerId].slice(0, -1);
    }
    const key = JSON.stringify([rolls, active, st.sub === 'over']);
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.board.removeAll(true);
    const x0 = VIEW_W + 4;
    const w = WORLD.W - x0 - 3;
    const n = st.order.length;
    const rowH = Math.min(26, Math.floor((WORLD.H - 22) / n));
    // Gehäuse mit Neon-Titel, darin die Reihen mit Glasfeldern und Segmentziffern
    this.board.add(this.add.image(VIEW_W + 1, 1, ensureTex(this, `bowl_cab_${n * rowH}`, () => boardCabinet(WORLD.W - VIEW_W - 1, n * rowH + 22))).setOrigin(0, 0));
    this.board.add(txt(this, x0 + w / 2, 5, 'ANZEIGETAFEL', { color: ALLEY.neonPinkCore }).setShadow(0, 0, ALLEY.neonPink, 4, false, true));
    const nameW = 34;
    const totalW = 26;
    const lastW = 26;
    const fx0 = x0 + 20 + nameW;
    const boxW = st.frames > 1 ? Math.floor((w - 20 - nameW - totalW - lastW) / (st.frames - 1)) : 0;
    // große Segmentziffern, wenn zwei nebeneinander ins Feld passen (bis 3 Frames), sonst kleine
    const big = boxW - 3 >= 2 * SEG_W + 1;
    const cells = Array.from({ length: st.frames }, (_, k) => ({ x: fx0 - x0 + k * boxW, w: (k === st.frames - 1 ? lastW : boxW) - 1 }));
    const totX = fx0 - x0 + (st.frames - 1) * boxW + lastW + 1;
    const totCell = { x: totX, w: w - 1 - totX };
    const sorted = st.sub === 'over' ? [...st.order].sort((a, b) => scoreFrames(st.rolls[b], st.frames).total - scoreFrames(st.rolls[a], st.frames).total) : st.order;
    sorted.forEach((id, i) => {
      const y = 20 + i * rowH;
      const cy = y + (rowH - 2) / 2;
      const pl = playerById(id);
      const sc = scoreFrames(rolls[id] ?? [], st.frames);
      const isActive = id === active && st.sub !== 'over';
      const rowKey = `bowl_row_${w}_${rowH}_${st.frames}_${isActive ? 1 : 0}`;
      this.board.add(this.add.image(x0, y, ensureTex(this, rowKey, () => scoreRowPix(w, rowH - 2, [...cells, totCell], isActive))).setOrigin(0, 0));
      this.board.add(this.add.rectangle(x0 + 1, y + 1, 3, rowH - 4, pcol(id).num).setOrigin(0, 0));
      if (pl) this.board.add(this.add.image(x0 + 11, y + rowH - 3, ensurePortrait(this, pl.look)).setOrigin(0.5, 1));
      // Name auf Spaltenbreite verkleinern statt auf 4 Zeichen kürzen
      const nm = tagName(pl?.name ?? '?');
      this.board.add(fitText(ink(this, x0 + 20, cy, nm, { origin: [0, 0.5], color: isActive ? ALLEY.neonPinkCore : '#f2d7a8' }), nameW - 1, 0.5));

      sc.frames.forEach((f, k) => {
        const m = f.marks.join('');
        if (!m) return;
        const c = cells[k];
        const img = this.add.image(x0 + c.x + c.w / 2, cy, ensureTex(this, `bowl_seg_${big ? 'b' : 's'}_${m}`, () => segText(m, 0, !big))).setOrigin(0.5, 0.5);
        if (img.width > c.w) img.setScale(c.w / img.width, 1);
        this.board.add(img);
      });
      const tot = String(sc.total);
      this.board.add(this.add.image(x0 + totCell.x + totCell.w / 2, cy, ensureTex(this, `bowl_segt_${tot}`, () => segText(tot, Math.max(3, tot.length)))).setOrigin(0.5, 0.5));
      if (st.sub === 'over' && i === 0) this.board.add(this.add.image(x0 + 11, y + 3, ensureTex(this, 'crown', crown)).setOrigin(0.5, 1));
    });
  }
}
