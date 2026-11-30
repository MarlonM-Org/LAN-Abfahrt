import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { WACKEL_PICKS, WACKEL_STAGE_IDS, isWackelStage } from '../../shared/wackel';
import { wackelMixPreview, wackelPreview } from '../art/wackelStages';
import { BOARD_PICKS } from '../../shared/boards';
import { boardPreview } from '../art/boards';
import { hostVip, isAtLaptop } from './store';
import { GOLD, ensureTex, fitText, txt } from './ui';
import { sfx } from './sfx';

/**
 * Bühnenwahl in der Aufwärmrunde (TV): Leiste mit Vorschaubildern unter der AUFWÄRMEN-Leiste (`WarmupScene`).
 * Die gewählte Karte leuchtet, gewählt wird am VIP-Handy oder am Laptop (Zahlentasten 1–n, ← →).
 * Bisher die Wackel-Prügelei (`stagePickOf()`) und die Brett-Wahl der Party in der Lobby (`boardPickOf()`).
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
  /** Überschrift (Standard „BÜHNE“) und VIP-Aktion `<action>:<id>` (Standard `stage`) */
  title?: string;
  action?: string;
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

/** Brett-Wahl der Party (TV-Lobby im Party-Modus): Gartenfest, Hafenstadt, Berghütte, Zufall */
export function boardPickOf(s: GameState): StagePickView | null {
  if (s.phase !== 'lobby' || s.mode !== 'party' || s.showBoard || !s.partyBoard) return null;
  return {
    key: 'brett',
    title: 'BRETT',
    action: 'brett',
    current: s.partyBoard,
    cards: BOARD_PICKS.map((b) => ({ id: b.id, name: b.short, icon: b.icon, preview: () => boardPreview(b.id, CARD_PREVIEW.w * 2, CARD_PREVIEW.h * 2) })),
  };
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
    /** Lobby: Leiste nur über einem Teil der Breite (`x0`, `w`) und eigene Tiefe */
    private o: { x0?: number; w?: number; depth?: number } = {},
  ) {
    this.root = scene.add.container(o.x0 ?? 0, y).setDepth(o.depth ?? 12).setVisible(false);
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
    if (v.cards[next].id !== v.current) hostVip(`${v.action ?? 'stage'}:${v.cards[next].id}`);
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
    const width = this.o.w ?? WORLD.W;
    const left = width - 8 - total;
    const plate = this.scene.add.rectangle(0, 0, width, THUMB_H + 20, 0x2d1b12, 0.82).setOrigin(0, 0);
    const line = this.scene.add.rectangle(0, THUMB_H + 19, width, 1, 0x8d5629, 0.9).setOrigin(0, 0);
    const title = txt(this.scene, 8, 7, view.title ?? 'BÜHNE', { color: GOLD, origin: [0, 0] });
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

const CARD_PREVIEW = { w: 96, h: 54 };

/**
 * Brett-Wahl in der TV-Lobby (Party-Modus): eine Karte oben links mit dem Vorschaubild des gewählten Bretts, Name und
 * Punkten für alle Bretter. Gewählt wird am VIP-Handy (Party-Einstellung) oder am Laptop: Zahlentasten 1–n, ← →.
 */
export class BoardPickCard {
  private root: Phaser.GameObjects.Container;
  private img: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text;
  private hint: Phaser.GameObjects.Text;
  private dots: Phaser.GameObjects.Rectangle[] = [];
  private view: StagePickView | null = null;
  private current = '';

  constructor(
    private scene: Phaser.Scene,
    x: number,
    y: number,
  ) {
    const w = CARD_PREVIEW.w + 12;
    this.root = scene.add.container(x, y).setDepth(600).setVisible(false);
    const plate = scene.add.rectangle(0, 0, w, CARD_PREVIEW.h + 34, 0x2d1b12, 0.88).setOrigin(0, 0).setStrokeStyle(2, 0x8d5629);
    const title = txt(scene, 6, 4, 'BRETT', { color: GOLD, origin: [0, 0] }).setScale(0.75);
    this.hint = txt(scene, w - 6, 4, '', { color: '#c9b998', origin: [1, 0] }).setScale(0.6);
    this.img = scene.add.image(6, 14, '__DEFAULT').setOrigin(0, 0);
    const frame = scene.add.rectangle(6, 14, CARD_PREVIEW.w, CARD_PREVIEW.h).setOrigin(0, 0).setStrokeStyle(1, 0xffd25e);
    this.label = txt(scene, w / 2, CARD_PREVIEW.h + 17, '', { origin: [0.5, 0] });
    this.root.add([plate, title, this.hint, this.img, frame, this.label]);
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    window.addEventListener('keydown', onKey);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener('keydown', onKey));
  }

  private onKey(e: KeyboardEvent) {
    const v = this.view;
    if (!v || e.repeat || !isAtLaptop() || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
    if (document.querySelector('#ap-panel:not([hidden])')) return;
    const i = v.cards.findIndex((c) => c.id === v.current);
    let next = -1;
    if (/^[1-9]$/.test(e.key)) next = Number(e.key) - 1;
    else if (e.key === 'ArrowRight') next = (i + 1) % v.cards.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + v.cards.length) % v.cards.length;
    if (next < 0 || next >= v.cards.length) return;
    e.preventDefault();
    if (v.cards[next].id !== v.current) hostVip(`${v.action ?? 'stage'}:${v.cards[next].id}`);
  }

  render(view: StagePickView | null) {
    this.view = view;
    this.root.setVisible(!!view);
    if (!view) return;
    if (this.dots.length !== view.cards.length) {
      for (const d of this.dots) d.destroy();
      const w = CARD_PREVIEW.w + 12;
      this.dots = view.cards.map((_, i) => {
        const d = this.scene.add.rectangle(w / 2 + (i - (view.cards.length - 1) / 2) * 8, CARD_PREVIEW.h + 29, 4, 4, 0x8d5629);
        this.root.add(d);
        return d;
      });
    }
    this.hint.setText(isAtLaptop() ? `◀ 1–${view.cards.length} ▶` : 'VIP-Handy');
    if (view.current === this.current) return;
    const first = !this.current;
    this.current = view.current;
    const i = view.cards.findIndex((c) => c.id === view.current);
    const card = view.cards[i];
    if (!card) return;
    const tex = ensureTex(this.scene, `boardpick_${view.key}_${card.id}`, card.preview);
    this.img.setTexture(tex).setDisplaySize(CARD_PREVIEW.w, CARD_PREVIEW.h);
    this.label.setText(`${card.icon} ${card.name}`);
    fitText(this.label, CARD_PREVIEW.w, 0.6);
    this.dots.forEach((d, k) => d.setFillStyle(k === i ? 0xffd25e : 0x8d5629));
    if (!first) {
      this.scene.tweens.killTweensOf(this.root);
      this.root.setScale(1);
      this.scene.tweens.add({ targets: this.root, scale: 1.05, duration: 110, yoyo: true, ease: 'Quad.out' });
      sfx('select', { pitch: 1.2 });
    }
  }
}
