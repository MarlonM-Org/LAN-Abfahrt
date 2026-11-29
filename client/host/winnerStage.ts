import Phaser from 'phaser';
import type { WinnerStageState } from '../../shared/types';
import { avatarFrames } from '../../shared/avatar';
import { WORLD } from '../../shared/flunky';
import { C } from '../art/palette';
import { Pix } from '../art/pix';
import * as O from '../art/objects';
import { playerById } from './store';
import { avatarSprite, playAvatar } from './textures';
import { ensureTex, nameTag } from './ui';
import type { Juice } from './juice';
import { sfx } from './sfx';

/**
 * Siegerbühne im Ergebnis: Die Sieger (`GameLive.winnerStage`) stehen groß im Spotlight, bis das nächste Spiel
 * startet – über alle Ergebnis-Stufen hinweg (Platzierung, Leaderboard, Titel des Abends).
 *   - `side`: kleine runde Bühnen am linken und rechten Rand (neben den Tafeln), eine Figur pro Seite groß (×3),
 *     zwei pro Seite ×2; Namen unter der Bühne
 *   - `podium`: im Endstand (Party, Turnier) stehen dieselben Figuren oben auf dem Podest (×2)
 * Erst nach dem Trommelwirbel (`reveal`) springen sie herein und jubeln einmal, danach stehen sie (Idle).
 * HOCKE am Handy: gestaucht wie die Hocke in der Smash-Arena (1,1 × 0,72) mit Staub-Puff; ein ganzer Tipp, der
 * zwischen zwei Sendungen schon vorbei war (Zähler `squats`), wird als kurzer Wipp nachgespielt.
 */
export type StageLayout = 'side' | 'podium' | 'none';

/** Höhe der Bühnen-Oberkante (Füße) bei `side` – darunter die Namen, ganz unten bleibt die Fußzeile frei */
const FLOOR = 218;
const SIDE_X = { L: 30, R: WORLD.W - 30 };
/** Oberkante des Siegertreppchens in `ResultsScene.renderPodium` (214 − 4 Kisten × 16) */
const PODIUM_TOP = 150;
const PODIUM_X = WORLD.W / 2;
/**
 * Nachgespielter Tipp (war zwischen zwei Sendungen schon vorbei): so lange unten, dann so lange oben bis zum nächsten.
 * Auch ein echter, sehr kurzer Tipp bleibt mindestens `DIP_MS` unten – sonst sieht man die Hocke kaum.
 */
const DIP_MS = 70;
const DIP_GAP_MS = 55;
/** Höchstens so viele Tipps nachspielen – sonst hinkt die Figur dem Daumen hinterher */
const DIP_MAX = 3;
const CROUCH_MS = 45;
const RISE_MS = 120;
/** Jubel nach dem Auftritt, dann Idle */
const CHEER_MS = 1500;

interface Fig {
  id: string;
  c: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Sprite;
  crown: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  /** Ruhe-Skalierung der Figur (3 = groß allein, 2 = zu zweit bzw. auf dem Podest) */
  s: number;
  x: number;
  y: number;
  /** wie gerade gezeigt */
  down: boolean;
  /** wie der Server es zuletzt meldete */
  want: boolean;
  /** schon gezeigte Hocken (Server-Zähler) */
  squats: number;
  /** noch nachzuspielende Tipps */
  queue: number;
  dip: Phaser.Time.TimerEvent | null;
  tween: Phaser.Tweens.Tween | null;
  puffAt: number;
  /** seit wann unten (Szenen-Zeit) */
  downAt: number;
  cheerUntil: number;
}

/** Lichtkegel (von oben nach unten heller), wird additiv gezeichnet */
function spotPix(w: number, h: number, top: number): Pix {
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++) {
    const t = y / Math.max(1, h - 1);
    const half = top / 2 + (w / 2 - top / 2) * t;
    const a = 0.07 + 0.17 * t;
    p.rect(w / 2 - half, y, half * 2, 1, `rgba(255,236,160,${a.toFixed(3)})`);
    p.rect(w / 2 - half * 0.55, y, half * 1.1, 1, `rgba(255,248,210,${(a * 0.7).toFixed(3)})`);
  }
  return p;
}

/** Leuchtfleck auf dem Boden der Bühne */
function glowPix(rx: number, ry: number): Pix {
  const p = new Pix(rx * 2 + 2, ry * 2 + 2);
  p.ellipse(rx + 1, ry + 1, rx, ry, 'rgba(255,236,160,0.28)');
  p.ellipse(rx + 1, ry + 1, rx * 0.62, ry * 0.62, 'rgba(255,248,210,0.3)');
  return p;
}

/** Kleine runde Bühne: roter Samt, Goldkante, Glühbirnen vorn */
function pedestalPix(): Pix {
  const p = new Pix(58, 19);
  p.ellipse(29, 13, 27, 5, '#6e2620');
  p.rect(2, 5, 54, 8, '#8e3329');
  p.hline(2, 11, 54, C.goldDark);
  p.ellipse(29, 5, 27, 4.5, '#b9493a');
  p.ellipse(29, 4.5, 22, 2.8, '#d9674f');
  for (let x = 6; x < 54; x += 6) {
    p.px(x, 8, '#fff4d6');
    p.px(x, 9, C.gold);
  }
  p.outline(C.outline);
  return p;
}

/** Scheinwerfer oben am Bildrand */
function lampPix(): Pix {
  const p = new Pix(12, 8);
  p.rect(2, 0, 8, 5, '#3a3a44');
  p.rect(3, 1, 6, 2, '#55556a');
  p.rect(1, 5, 10, 2, C.goldDark);
  p.rect(3, 6, 6, 1, '#fff4d6');
  p.outline(C.outline);
  return p;
}

export class WinnerStage {
  private figs: Fig[] = [];
  private key = '';
  private mode: StageLayout = 'none';
  /** Spotlights, Bühnen, Namensschilder des aktuellen Layouts */
  private deco: Phaser.GameObjects.Container;
  private figLayer: Phaser.GameObjects.Container;
  private shown = false;
  private revealTimer: Phaser.Time.TimerEvent | null = null;
  private lastPose: WinnerStageState | null = null;
  private sparkleAt = 0;
  private readonly crouchFrame = avatarFrames('jump')[0];

  constructor(
    private scene: Phaser.Scene,
    private juice: Juice,
    depth = 450,
  ) {
    this.deco = scene.add.container(0, 0).setDepth(depth);
    this.figLayer = scene.add.container(0, 0).setDepth(depth + 1);
    const onUpdate = (time: number) => this.update(time);
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate));
  }

  /** Welche Ränder die Bühne gerade belegt (dort blendet die Szene Bäume/Büsche aus) */
  sides(): { left: boolean; right: boolean } {
    if (this.mode !== 'side' || !this.figs.length) return { left: false, right: false };
    return { left: true, right: this.figs.length > 1 };
  }

  /**
   * Sieger fürs aktuelle Ergebnis (`key` = Kennung des Ergebnisses). Neue Sieger → Figuren neu bauen,
   * unsichtbar bis `reveal()`. Liefert true, wenn neu gebaut wurde.
   */
  setWinners(ids: string[], key: string): boolean {
    const k = `${key}|${ids.join(',')}`;
    if (k === this.key) return false;
    this.key = k;
    this.revealTimer?.remove();
    this.revealTimer = null;
    for (const f of this.figs) {
      f.dip?.remove();
      f.tween?.remove();
    }
    this.figLayer.removeAll(true);
    this.figs = [];
    this.shown = false;
    this.mode = 'none';
    this.clearDeco();
    for (const id of ids) {
      const p = playerById(id);
      if (!p) continue;
      const c = this.scene.add.container(0, 0).setAlpha(0);
      const shadow = this.scene.add.ellipse(0, -1, 12, 4, 0x000000, 0.25);
      const img = avatarSprite(this.scene, p.look);
      const crown = this.scene.add.image(0, 0, ensureTex(this.scene, 'crown', O.crown)).setOrigin(0.5, 1);
      c.add([shadow, img, crown]);
      this.figLayer.add(c);
      this.figs.push({ id, c, img, crown, shadow, s: 2, x: 0, y: 0, down: false, want: false, squats: 0, queue: 0, dip: null, tween: null, puffAt: 0, downAt: 0, cheerUntil: 0 });
    }
    return true;
  }

  /** Figuren auftreten lassen: hineinspringen, einmal jubeln, Konfetti – `delayMs` z. B. bis nach dem Trommelwirbel */
  reveal(delayMs: number) {
    this.revealTimer?.remove();
    const go = () => {
      this.revealTimer = null;
      this.shown = true;
      this.deco.setAlpha(0);
      this.scene.tweens.add({ targets: this.deco, alpha: 1, duration: 260 });
      const now = this.scene.time.now;
      for (const f of this.figs) {
        // Tipps von vor dem Auftritt nicht nachspielen – nur eine gerade gehaltene Hocke zeigen
        f.squats = this.lastPose?.squats[f.id] ?? 0;
        f.queue = 0;
        f.c.setAlpha(0).setPosition(f.x, f.y - 40);
        this.scene.tweens.add({ targets: f.c, alpha: 1, y: f.y, duration: 420, ease: 'Bounce.Out' });
        f.cheerUntil = now + CHEER_MS;
        playAvatar(f.img, 'cheer');
        this.juice.burst(f.x, f.y - 30 * (f.s / 2), 'confetti', 24);
      }
      // Hocke, die schon vor dem Auftritt gedrückt war, gleich zeigen
      this.pose(this.lastPose);
    };
    if (delayMs > 0) this.revealTimer = this.scene.time.delayedCall(delayMs, go);
    else go();
  }

  /** Bühne am Rand oder oben aufs Podest (Endstand) – Figuren springen ohne Animation an den neuen Platz */
  layout(mode: StageLayout) {
    if (!this.figs.length) mode = 'none';
    if (mode === this.mode) return;
    this.mode = mode;
    this.clearDeco();
    const n = this.figs.length;
    if (mode === 'podium') {
      const gap = n > 3 ? 18 : 24;
      this.addSpot(PODIUM_X, 66, PODIUM_TOP, 30 + n * 22);
      this.figs.forEach((f, i) => this.place(f, PODIUM_X + (i - (n - 1) / 2) * gap, PODIUM_TOP, 2));
    } else if (mode === 'side') {
      // Verteilung: 1 → links, 2 → links/rechts, 3 → zwei links + einer rechts, 4 → je zwei
      const left = this.figs.slice(0, n === 2 ? 1 : Math.ceil(n / 2));
      const right = this.figs.slice(left.length);
      for (const [side, group] of [['L', left], ['R', right]] as const) {
        if (!group.length) continue;
        const cx = SIDE_X[side];
        this.addSpot(cx, 0, FLOOR, 62);
        this.deco.add(this.scene.add.image(cx, 0, ensureTex(this.scene, 'ws_lamp', lampPix)).setOrigin(0.5, 0));
        this.deco.add(this.scene.add.image(cx, FLOOR - 5, ensureTex(this.scene, 'ws_pedestal', pedestalPix)).setOrigin(0.5, 0));
        this.deco.add(this.scene.add.image(cx, FLOOR, ensureTex(this.scene, 'ws_glow', () => glowPix(24, 4))).setBlendMode(Phaser.BlendModes.ADD));
        const two = group.length > 1;
        group.forEach((f, i) => {
          this.place(f, two ? cx + (i === 0 ? -12 : 12) : cx, FLOOR, two ? 2 : 3);
          const name = playerById(f.id)?.name ?? '?';
          this.deco.add(nameTag(this.scene, cx, FLOOR + 15 + i * 10, name, undefined, 58));
        });
      }
    } else {
      for (const f of this.figs) f.c.setVisible(false);
      return;
    }
    for (const f of this.figs) f.c.setVisible(true);
    if (!this.shown) {
      this.deco.setAlpha(0);
      for (const f of this.figs) f.c.setAlpha(0);
    }
  }

  /**
   * Hocke-Zustand vom Server (bei jeder Sendung). Gehalten = unten; ein Tipp, der zwischen zwei Sendungen schon
   * vorbei war (Zähler höher, aber nicht mehr unten), wird als kurzer Wipp nachgespielt – mehrere nacheinander.
   */
  pose(st: WinnerStageState | null | undefined) {
    this.lastPose = st ?? null;
    if (!this.shown) return;
    for (const f of this.figs) {
      const want = !!st?.down.includes(f.id);
      const n = st?.squats[f.id] ?? 0;
      f.want = want;
      if (want) {
        f.queue = 0;
        f.dip?.remove();
        f.dip = null;
        f.squats = Math.max(f.squats, n);
        this.setDown(f, true);
        continue;
      }
      const missed = n - f.squats;
      f.squats = Math.max(f.squats, n);
      if (missed > 0) {
        f.queue = Math.min(DIP_MAX, f.queue + missed);
        if (!f.dip) this.nextDip(f);
      } else if (!f.dip) {
        this.standUp(f);
      }
    }
  }

  /** Aufstehen – nach einem sehr kurzen Tipp erst, wenn die Hocke `DIP_MS` lang zu sehen war */
  private standUp(f: Fig) {
    const left = f.down ? DIP_MS - (this.scene.time.now - f.downAt) : 0;
    if (left <= 0) return this.setDown(f, false);
    f.dip = this.scene.time.delayedCall(left, () => {
      f.dip = null;
      if (f.want) return;
      this.setDown(f, false);
      if (f.queue > 0) f.dip = this.scene.time.delayedCall(DIP_GAP_MS, () => this.nextDip(f));
    });
  }

  /** Nächsten nachgespielten Tipp: runter, kurz halten, hoch, kurze Pause */
  private nextDip(f: Fig) {
    if (f.queue <= 0 || f.want) {
      f.dip = null;
      if (!f.want) this.setDown(f, false);
      return;
    }
    f.queue -= 1;
    this.setDown(f, true);
    f.dip = this.scene.time.delayedCall(DIP_MS, () => {
      if (f.want) return void (f.dip = null);
      this.setDown(f, false);
      f.dip = this.scene.time.delayedCall(f.queue > 0 ? DIP_GAP_MS : 0, () => this.nextDip(f));
    });
  }

  private clearDeco() {
    for (const o of this.deco.list) this.scene.tweens.killTweensOf(o);
    this.deco.removeAll(true);
  }

  private place(f: Fig, x: number, y: number, s: number) {
    f.x = x;
    f.y = y;
    f.s = s;
    f.tween?.remove();
    f.tween = null;
    f.c.setPosition(x, y);
    f.img.setScale(f.down ? s * 1.1 : s, f.down ? s * 0.72 : s);
    f.shadow.setSize(6 * s, 2 * s).setScale(f.down ? 1.2 : 1, 1);
    f.crown.setScale(s >= 3 ? 2 : 1.5);
  }

  private addSpot(cx: number, top: number, bottom: number, w: number) {
    const h = Math.max(8, bottom - top);
    const spot = this.scene.add
      .image(cx, top, ensureTex(this.scene, `ws_spot_${w}_${h}`, () => spotPix(w, h, 10)))
      .setOrigin(0.5, 0)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.deco.add(spot);
    // Licht atmet leicht
    this.scene.tweens.add({ targets: spot, alpha: { from: 1, to: 0.7 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  private setDown(f: Fig, down: boolean) {
    if (f.down === down) return;
    f.down = down;
    f.tween?.remove();
    const s = f.s;
    if (down) {
      // Hocke: angezogene Beine, gestaucht – Jubel bricht ab
      f.cheerUntil = 0;
      f.downAt = this.scene.time.now;
      f.img.anims.stop();
      f.img.setData('avAnim', undefined);
      f.img.setFrame(this.crouchFrame);
      f.tween = this.scene.tweens.add({ targets: f.img, scaleX: s * 1.1, scaleY: s * 0.72, duration: CROUCH_MS, ease: 'Quad.Out' });
      f.shadow.setScale(1.2, 1);
      const now = this.scene.time.now;
      if (now - f.puffAt > 110) {
        f.puffAt = now;
        this.juice.burst(f.x, f.y - 1, 'puff', s >= 3 ? 6 : 4);
        sfx('pop', { x: f.x, pitch: 0.5, vol: 0.3 });
      }
    } else {
      playAvatar(f.img, 'idle');
      // Aufstehen mit kleinem Federn (Back.Out schießt kurz über die Ruhegröße)
      f.tween = this.scene.tweens.add({ targets: f.img, scaleX: s, scaleY: s, duration: RISE_MS, ease: 'Back.Out' });
      f.shadow.setScale(1, 1);
    }
  }

  private update(time: number) {
    if (!this.figs.length) return;
    for (const f of this.figs) {
      // Krone sitzt auf dem Kopf – auch in der Hocke
      f.crown.setY(-f.img.displayHeight + Math.abs(f.img.scaleY) * 0.5);
      if (f.cheerUntil && time > f.cheerUntil) {
        f.cheerUntil = 0;
        if (!f.down) playAvatar(f.img, 'idle');
      }
    }
    // Ab und zu ein Funkeln über einem Sieger
    if (this.shown && this.mode !== 'none' && time > this.sparkleAt) {
      this.sparkleAt = time + 1700 + Math.random() * 1200;
      const f = this.figs[Math.floor(Math.random() * this.figs.length)];
      this.juice.burst(f.x + (Math.random() - 0.5) * 8 * f.s, f.y - f.img.displayHeight * (0.4 + Math.random() * 0.5), 'spark', 4);
    }
  }
}
