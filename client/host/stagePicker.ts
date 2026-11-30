import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { WACKEL_PICKS, WACKEL_STAGE_IDS, isWackelStage } from '../../shared/wackel';
import { wackelMixPreview, wackelPreview } from '../art/wackelStages';
import { hostVip, isAtLaptop } from './store';
import { GOLD, ensureTex, fitText, txt } from './ui';
import { sfx } from './sfx';

/**
 * Bühnenwahl in der Aufwärmrunde (TV): Leiste mit Vorschaubildern unter der AUFWÄRMEN-Leiste (`WarmupScene`).
 * Die gewählte Karte leuchtet, gewählt wird am VIP-Handy oder am Laptop (Zahlentasten 1–n, ← →).
 * Bisher nur die Wackel-Prügelei; weitere Spiele liefern ihre Karten über `stagePickOf()`.
 */

export interface StagePickCard {
  id: string;
  name: string;
  icon: string;
  /** Vorschaubild (128 × 72, wird einmal als Textur angelegt) */
  preview: () => HTMLCanvasElement;
}

export interface StagePickView {
  /** Für Texturen/Tasten: zu welchem Spiel die Karten gehören */
  key: string;
  current: string;
  cards: StagePickCard[];
}

/** Karten, wenn das Übungsspiel gerade eine Bühnenwahl anbietet (sonst null) */
export function stagePickOf(s: GameState): StagePickView | null {
  if (s.mini?.kind === 'wackel' && s.mini.state.choose) {
    return {
      key: 'wackel',
      current: s.mini.state.pick,
      cards: WACKEL_PICKS.map((c) => ({
        id: c.id,
        name: c.short,
        icon: c.icon,
        preview: () => (isWackelStage(c.id) ? wackelPreview(c.id, THUMB_W * 2, THUMB_H * 2) : wackelMixPreview(WACKEL_STAGE_IDS, THUMB_W * 2, THUMB_H * 2)),
      })),
    };
  }
  return null;
}

const THUMB_W = 64;
const THUMB_H = 36;
const CARD_W = 72;
const GAP = 4;

export class StagePickStrip {
  private root: Phaser.GameObjects.Container;
  private cards = new Map<string, { box: Phaser.GameObjects.Rectangle; frame: Phaser.GameObjects.Rectangle; c: Phaser.GameObjects.Container }>();
  private key = '';
  private current = '';
  private view: StagePickView | null = null;
  private hint!: Phaser.GameObjects.Text;

  constructor(
    private scene: Phaser.Scene,
    private y: number,
  ) {
    this.root = scene.add.container(0, y).setDepth(12).setVisible(false);
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    window.addEventListener('keydown', onKey);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('keydown', onKey));
  }

  /** Laptop: 1–n wählt direkt, ← → blättert (der Server nimmt es nur vom Laptop an) */
  private onKey(e: KeyboardEvent) {
    const v = this.view;
    if (!v || e.repeat || !isAtLaptop() || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
    const i = v.cards.findIndex((c) => c.id === v.current);
    let next = -1;
    if (/^[1-9]$/.test(e.key)) next = Number(e.key) - 1;
    else if (e.key === 'ArrowRight') next = (i + 1) % v.cards.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + v.cards.length) % v.cards.length;
    if (next < 0 || next >= v.cards.length) return;
    e.preventDefault();
    if (v.cards[next].id !== v.current) hostVip(`stage:${v.cards[next].id}`);
  }

  render(view: StagePickView | null) {
    this.view = view;
    this.root.setVisible(!!view);
    if (!view) return;
    if (view.key !== this.key) this.build(view);
    if (view.current !== this.current) {
      const first = !this.current;
      this.current = view.current;
      for (const [id, k] of this.cards) {
        const on = id === view.current;
        k.frame.setStrokeStyle(2, on ? 0xffd25e : 0x8d5629, on ? 1 : 0.7);
        k.box.setFillStyle(on ? 0x5e3518 : 0x2d1b12, 0.95);
        k.c.setAlpha(on ? 1 : 0.72);
        this.scene.tweens.killTweensOf(k.c);
        k.c.setScale(1);
        if (on && !first) {
          this.scene.tweens.add({ targets: k.c, scale: 1.08, duration: 120, yoyo: true, ease: 'Quad.out' });
          sfx('select', { pitch: 1.2 });
        }
      }
    }
    this.hint.setText(isAtLaptop() ? `wählt: VIP\nLaptop 1–${view.cards.length}` : 'wählt: VIP\nam Handy');
    fitText(this.hint, 82, 0.6);
  }

  private build(view: StagePickView) {
    this.key = view.key;
    this.current = '';
    this.root.removeAll(true);
    this.cards.clear();
    const n = view.cards.length;
    const total = n * CARD_W + (n - 1) * GAP;
    const left = WORLD.W - 8 - total;
    const plate = this.scene.add.rectangle(0, 0, WORLD.W, THUMB_H + 20, 0x2d1b12, 0.82).setOrigin(0, 0);
    const line = this.scene.add.rectangle(0, THUMB_H + 19, WORLD.W, 1, 0x8d5629, 0.9).setOrigin(0, 0);
    const title = txt(this.scene, 8, 7, 'BÜHNE', { color: GOLD, origin: [0, 0] });
    this.hint = txt(this.scene, 8, 20, '', { color: '#c9b998', origin: [0, 0], align: 'left' });
    this.root.add([plate, line, title, this.hint]);
    view.cards.forEach((card, i) => {
      const x = left + i * (CARD_W + GAP) + CARD_W / 2;
      const c = this.scene.add.container(x, 2);
      const box = this.scene.add.rectangle(0, 0, CARD_W, THUMB_H + 16, 0x2d1b12, 0.95).setOrigin(0.5, 0);
      const frame = this.scene.add.rectangle(0, 0, CARD_W, THUMB_H + 16).setOrigin(0.5, 0).setStrokeStyle(2, 0x8d5629, 0.7);
      const tex = ensureTex(this.scene, `stagepick_${view.key}_${card.id}`, card.preview);
      const img = this.scene.add.image(0, 3, tex).setOrigin(0.5, 0).setDisplaySize(THUMB_W, THUMB_H);
      const num = txt(this.scene, -CARD_W / 2 + 5, 4, String(i + 1), { color: GOLD, origin: [0, 0] });
      const label = txt(this.scene, 0, THUMB_H + 5, `${card.icon} ${card.name}`, { origin: [0.5, 0] });
      fitText(label, CARD_W - 4, 0.55);
      c.add([box, img, frame, label]);
      if (isAtLaptop()) c.add(num);
      this.root.add(c);
      this.cards.set(card.id, { box, frame, c });
    });
  }

  destroy() {
    this.root.destroy();
  }

  get height() {
    return THUMB_H + 20;
  }

  get top() {
    return this.y;
  }
}
