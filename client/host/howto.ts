import Phaser from 'phaser';
import type { MiniKind } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { HOWTO_CTRL_COUNT, HOWTO_STEP_MS, drawHowTo, howToPicto, howToPlan, howToStep, type HowToPlan } from '../../shared/howto';
import { MINI_HOWTO } from '../../shared/games';
import { GOLD, LIGHT, fitText, txt } from './ui';

let texSeq = 0;

/**
 * Handy-Silhouette der Regelkarte als Phaser-Bild: `shared/howto.ts` zeichnet in eine CanvasTexture – in
 * Render-Auflösung (bei `?hd=2` doppelt), damit sie so scharf ist wie der Rest. Läuft im Update der Szene;
 * `onStep` meldet den Animations-Schritt (für die mitleuchtende Steuer-Zeile).
 */
export class HowToImage {
  readonly plan: HowToPlan;
  readonly image: Phaser.GameObjects.Image;
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly key: string;
  private readonly res: number;
  private t0: number;
  private step = -1;
  private readonly tick = () => this.draw();

  constructor(
    private readonly scene: Phaser.Scene,
    kind: MiniKind,
    x: number,
    y: number,
    maxW: number,
    maxH: number,
    private readonly onStep?: (step: number) => void,
  ) {
    this.plan = howToPlan(kind);
    const scale = Math.min(maxW / this.plan.w, maxH / this.plan.h);
    // Textur-Pixel je Plan-Einheit = Leinwand-Pixel (Welt × hd-Faktor) → 1:1 auf dem Bildschirm
    this.res = (scene.scale.width / WORLD.W) * scale;
    this.key = `howto-${++texSeq}`;
    this.tex = scene.textures.createCanvas(this.key, Math.ceil(this.plan.w * this.res), Math.ceil(this.plan.h * this.res))!;
    this.image = scene.add.image(x, y, this.key).setOrigin(0, 0).setDisplaySize(this.plan.w * scale, this.plan.h * scale);
    this.t0 = scene.time.now;
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick);
    this.draw();
  }

  get width() {
    return this.image.displayWidth;
  }

  get height() {
    return this.image.displayHeight;
  }

  /** Animation von vorn (z. B. wenn die Karte wieder erscheint) */
  restart() {
    this.t0 = this.scene.time.now;
  }

  private draw() {
    const t = this.scene.time.now - this.t0;
    const ctx = this.tex.getContext();
    // Schon zerstört (z. B. vom onComplete eines Tweens im selben UPDATE – der Tick steht dann noch in der Liste)
    if (!ctx) return;
    ctx.setTransform(this.res, 0, 0, this.res, 0, 0);
    drawHowTo(ctx, this.plan, t);
    this.tex.refresh();
    const s = howToStep(this.plan, t);
    if (s !== this.step) {
      this.step = s;
      this.onStep?.(s);
    }
  }

  destroy() {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick);
    this.image.destroy();
    this.scene.textures.remove(this.key);
  }
}

/** Ziel-Piktogramme „🏃 → 🚩 → 🏆“ als Gruppe (linke Kante bei x, Mitte bei y); liefert Objekte + Breite. `arrow` = Farbe der Pfeile (auf dunklem Grund heller wählen) */
export function pictoRow(scene: Phaser.Scene, kind: MiniKind, x: number, y: number, size: 8 | 16 = 16, arrow = 0x7a5a3a): { objs: Phaser.GameObjects.GameObject[]; width: number } {
  const objs: Phaser.GameObjects.GameObject[] = [];
  const icons = howToPicto(kind);
  const gap = size === 16 ? 13 : 8;
  let cx = x;
  icons.forEach((e, i) => {
    const t = txt(scene, cx, y, e, { size, origin: [0, 0.5], shadow: false });
    objs.push(t);
    cx += t.width;
    if (i < icons.length - 1) {
      const g = scene.add.graphics();
      const a = size === 16 ? 4 : 3;
      g.fillStyle(arrow, 1);
      g.fillRect(cx + gap / 2 - a - 1, y - 1, a + 1, 2);
      g.fillTriangle(cx + gap / 2, y - a, cx + gap / 2 + a, y, cx + gap / 2, y + a);
      objs.push(g);
      cx += gap;
    }
  });
  return { objs, width: cx - x };
}

/**
 * Steuer-Zeilen neben der Silhouette: Icon + kurzer Text in dunklen Leisten; die Zeile des laufenden
 * Animations-Schritts leuchtet (goldener Rand), die anderen sind gedämpft. `setStep` schaltet um.
 */
export function controlRows(scene: Phaser.Scene, kind: MiniKind, x: number, y: number, maxW: number, maxH: number) {
  const rows = (MINI_HOWTO[kind]?.controls ?? []).slice(0, HOWTO_CTRL_COUNT);
  const gap = 4;
  const rh = Math.min(20, Math.floor((maxH - gap * (rows.length - 1)) / Math.max(1, rows.length)));
  const top = y + Math.round((maxH - (rh * rows.length + gap * (rows.length - 1))) / 2);
  const objs: Phaser.GameObjects.GameObject[] = [];
  const parts: { bg: Phaser.GameObjects.Rectangle; items: Phaser.GameObjects.Text[] }[] = [];
  let width = 0;
  rows.forEach((ctl, i) => {
    const ry = top + i * (rh + gap);
    const icon = txt(scene, x + 11, ry + rh / 2 + 1, ctl.icon, { size: 16, origin: [0.5, 0.5], shadow: false }).setScale(rh >= 18 ? 0.7 : 0.6);
    const label = txt(scene, x + 24, ry + rh / 2, ctl.text, { color: LIGHT, origin: [0, 0.5] });
    fitText(label, maxW - 30, 0.75);
    width = Math.max(width, 24 + label.displayWidth + 8);
    parts.push({ bg: scene.add.rectangle(x, ry, 0, rh, 0x3b2a22).setOrigin(0, 0), items: [icon, label] });
  });
  for (const p of parts) {
    p.bg.width = width;
    p.bg.setSize(width, p.bg.height);
    objs.push(p.bg, ...p.items);
  }
  const setStep = (s: number) =>
    parts.forEach((p, i) => {
      const on = i === s;
      p.bg.setStrokeStyle(on ? 2 : 1, on ? Phaser.Display.Color.HexStringToColor(GOLD).color : 0x8d5629);
      p.bg.setFillStyle(on ? 0x4a3226 : 0x3b2a22, on ? 1 : 0.75);
      for (const it of p.items) it.setAlpha(on ? 1 : 0.6);
    });
  setStep(0);
  return { objs, width, setStep };
}

/** Wie lange eine volle Runde der Daumen-Animation dauert (alle Steuer-Zeilen einmal) */
export const howToCycleMs = (kind: MiniKind) => Math.max(1, Math.min(HOWTO_CTRL_COUNT, MINI_HOWTO[kind]?.controls.length ?? 1)) * HOWTO_STEP_MS;

