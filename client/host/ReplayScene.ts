import Phaser from 'phaser';
import { WORLD } from '../../shared/flunky';
import { MINI_INFO } from '../../shared/games';
import { type Highlight, type ReplayOverlay, setReplayOverlay } from './replay';
import { getState, isAtLaptop } from './store';
import { GOLD, LIGHT, fitText, txt } from './ui';
import { sfx } from './sfx';
import { say } from './speech';

const W = WORLD.W;
const H = WORLD.H;
/** Kinobalken oben/unten während einer Wiederholung */
const BAR_TOP = 18;
const BAR_BOTTOM = 38;
/** Bild im Bild: Fenstergröße (Welt-Pixel) */
const PIP_W = 176;
const PIP_H = 99;
const RED = 0xe04a3f;
const INK = 0x120c0a;

type Corner = 'tl' | 'tr' | 'bl' | 'br';
type PipFrames = { t: number; c: HTMLCanvasElement }[];

/**
 * Overlay der Highlights & Replays (siehe `replay.ts`): läuft dauerhaft als oberste Szene (main.ts startet sie mit),
 * zeichnet aber nur, wenn etwas läuft:
 * - Wiederholung: Kinobalken, ◀◀ WIEDERHOLUNG mit blinkendem Punkt, Fortschritt, Titel + Zeile unten; Rückspul-Streifen
 * - Bild im Bild: Fenster in einer Ecke, Bilder aus dem Ringpuffer in Zeitlupe um den Moment
 * - Best of: ganzer Schirm, Titelkarte je Clip („PLATZ 3 · Smash-Arena“), dann die Aufnahme
 */
export class ReplayScene extends Phaser.Scene implements ReplayOverlay {
  private bars!: Phaser.GameObjects.Container;
  private top!: Phaser.GameObjects.Rectangle;
  private bottom!: Phaser.GameObjects.Rectangle;
  private title!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private rec!: Phaser.GameObjects.Arc;
  private prog!: Phaser.GameObjects.Rectangle;
  private hint!: Phaser.GameObjects.Text;
  private replayOn = false;
  /** Grundgröße des Titels (nach dem Einpassen in die Breite) */
  private titleScale = 1;

  private pip: {
    root: Phaser.GameObjects.Container;
    tex: Phaser.Textures.CanvasTexture;
    frames: PipFrames;
    moment: number;
    crop: { x: number; y: number; w: number; h: number };
    clock: number;
    idx: number;
    end: number;
    closing: boolean;
  } | null = null;

  private best: {
    root: Phaser.GameObjects.Container;
    tex: Phaser.Textures.CanvasTexture;
    img: Phaser.GameObjects.Image;
    card: Phaser.GameObjects.Container;
    chip: Phaser.GameObjects.Text;
    cap: Phaser.GameObjects.Container;
    capTitle: Phaser.GameObjects.Text;
    capSub: Phaser.GameObjects.Text;
    clips: Highlight[];
    i: number;
    /** Laufender Clip: dekodierte Bilder, Uhr (ms), Zustand */
    bmp: ImageBitmap[] | null;
    clock: number;
    phase: 'intro' | 'card' | 'play' | 'outro';
    phaseEnd: number;
    flashed: boolean;
    onDone: () => void;
    token: number;
  } | null = null;

  constructor() {
    super({ key: 'replay', active: true });
  }

  get pipRunning() {
    return !!this.pip;
  }

  get bestOfRunning() {
    return !!this.best;
  }

  create() {
    this.replayOn = false;
    this.pip = null;
    this.best = null;
    this.bars = this.add.container(0, 0).setDepth(10).setVisible(false);
    this.top = this.add.rectangle(0, 0, W, BAR_TOP, INK, 1).setOrigin(0, 0);
    this.bottom = this.add.rectangle(0, H - BAR_BOTTOM, W, BAR_BOTTOM, INK, 1).setOrigin(0, 0);
    const icon = this.add.graphics();
    // ◀◀ als zwei Pixel-Dreiecke (die Pixelschrift hat das Zeichen nicht)
    icon.fillStyle(0xfff4d6, 1).fillTriangle(14, 4, 14, 13, 8, 8.5).fillTriangle(21, 4, 21, 13, 15, 8.5);
    this.rec = this.add.circle(W - 12, 9, 3, RED);
    const label = txt(this, 26, 5, 'WIEDERHOLUNG', { origin: [0, 0], color: LIGHT });
    this.hint = txt(this, W - 20, 5, '', { origin: [1, 0], color: '#a7a39a' });
    this.prog = this.add.rectangle(0, BAR_TOP - 2, 0, 2, 0xffd25e).setOrigin(0, 0);
    this.title = txt(this, W / 2, H - BAR_BOTTOM + 4, '', { size: 16, color: GOLD });
    // Etwas links der Mitte: rechts unten liegt bei Wetten der Wett-Chip der Zuschauer (DOM-Overlay)
    this.sub = txt(this, W / 2 - 24, H - 13, '', { color: LIGHT });
    this.bars.add([this.top, this.bottom, icon, this.rec, label, this.hint, this.prog, this.title, this.sub]);
    this.tweens.add({ targets: this.rec, alpha: 0.15, duration: 420, yoyo: true, repeat: -1 });
    setReplayOverlay(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => setReplayOverlay(null));
  }

  // ---------------------------------------------------------------- Wiederholung

  showReplay(o: { title: string; sub: string; color?: string }) {
    this.scene.bringToTop();
    this.replayOn = true;
    this.tweens.killTweensOf([this.top, this.bottom, this.title, this.sub]);
    this.bars.setVisible(true).setAlpha(1);
    this.title.setText(o.title).setColor(o.color ?? GOLD).setScale(1).setAlpha(1);
    fitText(this.title, W - 24, 0.5);
    this.sub.setText(o.sub).setAlpha(1);
    fitText(this.sub, W - 150, 0.6);
    this.hint.setText(isAtLaptop() ? 'ENTER = WEITER' : '');
    this.prog.width = 0;
    // Balken fahren rein, Titel klappt auf
    this.top.setY(-BAR_TOP);
    this.bottom.setY(H);
    this.tweens.add({ targets: this.top, y: 0, duration: 180, ease: 'Quad.Out' });
    this.tweens.add({ targets: this.bottom, y: H - BAR_BOTTOM, duration: 180, ease: 'Quad.Out' });
    this.titleScale = this.title.scaleX;
    this.title.setScale(this.titleScale * 1.5, 0.1);
    this.tweens.add({ targets: this.title, scaleX: this.titleScale, scaleY: this.titleScale, duration: 260, delay: 120, ease: 'Back.Out' });
    this.rewindStreaks();
  }

  impact() {
    if (!this.replayOn) return;
    const s = this.titleScale;
    this.tweens.killTweensOf(this.title);
    this.title.setScale(s);
    this.tweens.add({ targets: this.title, scale: s * 1.25, duration: 90, yoyo: true, ease: 'Quad.Out' });
  }

  progress(p: number) {
    if (this.replayOn) this.prog.width = Math.round(Phaser.Math.Clamp(p, 0, 1) * W);
  }

  hideReplay() {
    if (!this.replayOn) return;
    this.replayOn = false;
    this.tweens.killTweensOf([this.top, this.bottom]);
    this.tweens.add({ targets: this.top, y: -BAR_TOP, duration: 200, ease: 'Quad.In' });
    this.tweens.add({ targets: this.bottom, y: H, duration: 200, ease: 'Quad.In' });
    this.tweens.add({ targets: [this.title, this.sub], alpha: 0, duration: 150, onComplete: () => !this.replayOn && this.bars.setVisible(false) });
  }

  /** Rückspul-Look: ein paar helle Streifen laufen kurz durchs Bild */
  private rewindStreaks() {
    for (let i = 0; i < 7; i++) {
      const y = 24 + Math.random() * (H - 70);
      const r = this.add.rectangle(W + Math.random() * 120, y, 60 + Math.random() * 140, 1 + (i % 2), 0xffffff, 0.45).setOrigin(0, 0.5).setDepth(5);
      this.tweens.add({ targets: r, x: -220, duration: 260 + Math.random() * 120, delay: i * 25, onComplete: () => r.destroy() });
    }
  }

  // ---------------------------------------------------------------- Bild im Bild

  showPip(o: { frames: PipFrames; moment: number; title: string; sub: string; color?: string; corner: Corner; crop?: { x: number; y: number; w: number; h: number } }) {
    if (this.pip || this.best || !o.frames.length) return;
    this.scene.bringToTop();
    const fw = o.frames[0].c.width;
    const fh = o.frames[0].c.height;
    // Ausschnitt in Aufnahme-Pixeln (Bildschirm 480 × 270 → Aufnahme fw × fh), Seitenverhältnis des Fensters
    let crop = o.crop ? { x: (o.crop.x * fw) / W, y: (o.crop.y * fh) / H, w: (o.crop.w * fw) / W, h: (o.crop.h * fh) / H } : { x: 0, y: 0, w: fw, h: fh };
    const ar = PIP_W / PIP_H;
    if (crop.w / crop.h > ar) crop = { ...crop, x: crop.x + (crop.w - crop.h * ar) / 2, w: crop.h * ar };
    else crop = { ...crop, y: crop.y + (crop.h - crop.w / ar) / 2, h: crop.w / ar };
    crop.x = Phaser.Math.Clamp(crop.x, 0, fw - crop.w);
    crop.y = Phaser.Math.Clamp(crop.y, 0, fh - crop.h);
    const key = 'replay_pip';
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, Math.round(crop.w), Math.round(crop.h))!;
    const m = 6;
    const left = o.corner === 'tl' || o.corner === 'bl';
    const topSide = o.corner === 'tl' || o.corner === 'tr';
    const x = left ? m : W - m - PIP_W;
    const y = topSide ? 26 : H - m - PIP_H - 22;
    const root = this.add.container(0, 0).setDepth(20);
    const frame = this.add.graphics();
    frame.fillStyle(INK, 0.95).fillRect(x - 3, y - 13, PIP_W + 6, PIP_H + 16 + 22);
    frame.lineStyle(1, 0xffd25e, 1).strokeRect(x - 2.5, y - 12.5, PIP_W + 5, PIP_H + 15 + 22);
    const img = this.add.image(x, y, key).setOrigin(0, 0).setDisplaySize(PIP_W, PIP_H);
    const icon = this.add.graphics();
    icon.fillStyle(0xfff4d6, 1).fillTriangle(x + 6, y - 10, x + 6, y - 3, x + 1, y - 6.5).fillTriangle(x + 12, y - 10, x + 12, y - 3, x + 7, y - 6.5);
    const dot = this.add.circle(x + PIP_W - 4, y - 7, 2, RED);
    this.tweens.add({ targets: dot, alpha: 0.15, duration: 420, yoyo: true, repeat: -1 });
    const lab = txt(this, x + 16, y - 11, 'WIEDERHOLUNG', { origin: [0, 0], color: LIGHT });
    const title = fitText(txt(this, x + PIP_W / 2, y + PIP_H + 2, o.title, { color: o.color ?? GOLD }), PIP_W - 4, 0.6);
    const sub = fitText(txt(this, x + PIP_W / 2, y + PIP_H + 12, o.sub, { color: LIGHT }), PIP_W - 4, 0.55);
    root.add([frame, img, icon, dot, lab, title, sub]);
    root.setAlpha(0);
    root.x = left ? -30 : 30;
    this.tweens.add({ targets: root, alpha: 1, x: 0, duration: 220, ease: 'Quad.Out' });
    sfx('whoosh', { pitch: 0.6, vol: 0.5 });
    const t0 = o.frames[0].t;
    this.pip = { root, tex, frames: o.frames, moment: o.moment - t0, crop, clock: 0, idx: -1, end: o.frames[o.frames.length - 1].t - t0, closing: false };
    this.drawPipFrame(0);
  }

  private drawPipFrame(i: number) {
    const p = this.pip!;
    if (i === p.idx) return;
    p.idx = i;
    const f = p.frames[i];
    const g = p.tex.getContext();
    g.imageSmoothingEnabled = false;
    g.drawImage(f.c, p.crop.x, p.crop.y, p.crop.w, p.crop.h, 0, 0, p.tex.width, p.tex.height);
    p.tex.refresh();
  }

  hidePip() {
    this.closePip();
  }

  private closePip() {
    const p = this.pip;
    if (!p || p.closing) return;
    p.closing = true;
    this.tweens.add({
      targets: p.root,
      alpha: 0,
      duration: 220,
      onComplete: () => {
        p.root.destroy();
        if (this.pip === p) this.pip = null;
      },
    });
  }

  // ---------------------------------------------------------------- Best of

  playBestOf(clips: Highlight[], title: string, onDone: () => void) {
    this.stopBestOf();
    if (this.pip) (this.pip.root.destroy(), (this.pip = null));
    this.scene.bringToTop();
    const key = 'replay_best';
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, W, H)!;
    const root = this.add.container(0, 0).setDepth(30);
    const bg = this.add.rectangle(0, 0, W, H, 0x120c1c, 1).setOrigin(0, 0);
    const img = this.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(W, H).setVisible(false);
    const chip = txt(this, W / 2, 5, '', { color: GOLD }).setVisible(false);
    // Bild-im-Bild-Clips haben (anders als Wiederholungen) keine Kinobalken: hier ergänzt
    const cap = this.add.container(0, 0).setVisible(false);
    cap.add(this.add.rectangle(0, 0, W, BAR_TOP, INK, 1).setOrigin(0, 0));
    cap.add(this.add.rectangle(0, H - BAR_BOTTOM, W, BAR_BOTTOM, INK, 1).setOrigin(0, 0));
    const capTitle = txt(this, W / 2, H - BAR_BOTTOM + 4, '', { size: 16, color: GOLD });
    const capSub = txt(this, W / 2, H - 13, '', { color: LIGHT });
    cap.add([capTitle, capSub]);
    const card = this.add.container(0, 0);
    root.add([bg, img, cap, card, chip]);
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 300 });
    this.best = { root, tex, img, card, chip, cap, capTitle, capSub, clips, i: -1, bmp: null, clock: 0, phase: 'intro', phaseEnd: performance.now() + 2200, flashed: false, onDone, token: 0 };
    this.titleCard(title, `Die ${clips.length} besten Momente`, '');
    sfx('drumroll', { vol: 0.6 });
    say(clips.length > 1 ? `${title.toLowerCase().includes('party') ? 'Die besten Momente der Party' : 'Die besten Momente des Abends'}!` : 'Der beste Moment!', { interrupt: true });
  }

  private titleCard(big: string, small: string, top: string) {
    const b = this.best!;
    b.card.removeAll(true);
    b.card.setVisible(true).setAlpha(1);
    const g = this.add.graphics();
    g.fillStyle(0x2d1b12, 1).fillRect(60, 84, W - 120, 104);
    g.lineStyle(2, 0xffd25e, 1).strokeRect(61, 85, W - 122, 102);
    b.card.add(g);
    if (top) b.card.add(txt(this, W / 2, 92, top, { color: '#a7a39a' }));
    const t = fitText(txt(this, W / 2, top ? 108 : 104, big, { size: 24, color: GOLD }), W - 140, 0.5);
    b.card.add(t);
    b.card.add(fitText(txt(this, W / 2, top ? 146 : 142, small, { color: LIGHT, wrap: W - 150 }), W - 140, 0.6));
    t.setScale(t.scaleX * 1.4);
    this.tweens.add({ targets: t, scale: t.scaleX / 1.4, duration: 260, ease: 'Back.Out' });
  }

  /** Nächster Clip: Karte zeigen und die Bilder schon dekodieren */
  private nextClip() {
    const b = this.best!;
    for (const bm of b.bmp ?? []) bm.close();
    b.bmp = null;
    b.i += 1;
    if (b.i >= b.clips.length) {
      b.phase = 'outro';
      b.phaseEnd = performance.now() + 1400;
      b.img.setVisible(false);
      b.chip.setVisible(false);
      b.cap.setVisible(false);
      this.titleCard('DAS WAR\'S!', 'Danke fürs Mitspielen!', '');
      sfx('fanfare', { vol: 0.7 });
      return;
    }
    const c = b.clips[b.i];
    const place = b.clips.length - b.i;
    b.phase = 'card';
    b.phaseEnd = performance.now() + 1500;
    b.img.setVisible(false);
    b.chip.setVisible(false);
    b.cap.setVisible(false);
    const info = MINI_INFO[c.kind];
    this.titleCard(`PLATZ ${place}`, `${c.title}${c.sub ? ` – ${c.sub}` : ''}`, info?.title.toUpperCase() ?? '');
    sfx(place === 1 ? 'fanfare' : 'pop', { vol: 0.6 });
    say(place === 1 ? 'Und der Moment des Abends!' : `Platz ${place}!`);
    const token = ++b.token;
    void Promise.all(c.frames.map((f) => createImageBitmap(f).catch(() => null))).then((bm) => {
      const ok = bm.filter((x): x is ImageBitmap => !!x);
      if (this.best !== b || b.token !== token) return ok.forEach((x) => x.close());
      b.bmp = ok;
    });
  }

  private startClip() {
    const b = this.best!;
    const c = b.clips[b.i];
    b.phase = 'play';
    b.clock = 0;
    b.flashed = false;
    b.card.setVisible(false);
    b.img.setVisible(true);
    b.chip.setText(`BEST OF · PLATZ ${b.clips.length - b.i}`).setVisible(true);
    // Aufnahme einer Wiederholung hat Kinobalken und Titel schon im Bild; Bild im Bild: hier ergänzen
    b.cap.setVisible(!c.replay);
    if (!c.replay) {
      b.capTitle.setText(c.title).setColor(c.color ?? GOLD).setScale(1);
      fitText(b.capTitle, W - 24, 0.5);
      b.capSub.setText(c.sub).setScale(1);
      fitText(b.capSub, W - 24, 0.6);
    }
    sfx('whoosh', { pitch: 0.7, vol: 0.5 });
  }

  /** Bild-Index zur Clip-Uhr: Wiederholungen laufen in Echtzeit (sind schon Zeitlupe), Bild im Bild am Moment langsamer */
  private clipFrame(c: Highlight, n: number, dt: number, b: NonNullable<ReplayScene['best']>) {
    const m = c.moment ?? -1;
    const pos = b.clock / (1000 / c.fps);
    const slow = !c.replay && m >= 0 && Math.abs(pos - m) < 6 ? 0.35 : 1;
    b.clock += dt * slow;
    return Math.min(n - 1, Math.floor(b.clock / (1000 / c.fps)));
  }

  stopBestOf(): boolean {
    const b = this.best;
    if (!b) return false;
    this.best = null;
    for (const bm of b.bmp ?? []) bm.close();
    this.tweens.add({ targets: b.root, alpha: 0, duration: 250, onComplete: () => b.root.destroy() });
    b.onDone();
    return true;
  }

  skip(): boolean {
    const b = this.best;
    if (b) {
      if (b.phase === 'outro') return this.stopBestOf();
      this.nextClip();
      return true;
    }
    if (this.pip) {
      this.closePip();
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- Bild für Bild

  update(_t: number, dms: number) {
    const dt = Math.min(100, dms);
    // Bild im Bild: Uhr läuft in Echtzeit, um den Moment herum in Zeitlupe
    const p = this.pip;
    if (p && !p.closing) {
      if (getState()?.phase !== 'mini') this.closePip();
      else {
        const near = Math.abs(p.clock - p.moment) < 420;
        p.clock += dt * (near ? 0.35 : 1);
        let i = p.idx < 0 ? 0 : p.idx;
        const t0 = p.frames[0].t;
        while (i + 1 < p.frames.length && p.frames[i + 1].t - t0 <= p.clock) i++;
        this.drawPipFrame(i);
        if (p.clock > p.end + 500) this.closePip();
      }
    }
    // Best of
    const b = this.best;
    if (!b) return;
    const now = performance.now();
    if (b.phase === 'intro' && now >= b.phaseEnd) this.nextClip();
    else if (b.phase === 'card' && now >= b.phaseEnd && b.bmp) {
      if (b.bmp.length) this.startClip();
      else this.nextClip();
    } else if (b.phase === 'play') {
      const c = b.clips[b.i];
      const n = b.bmp?.length ?? 0;
      const i = this.clipFrame(c, n, dt, b);
      if (n) {
        const g = b.tex.getContext();
        g.imageSmoothingEnabled = false;
        g.drawImage(b.bmp![i], 0, 0, W, H);
        b.tex.refresh();
      }
      if (!b.flashed && c.moment !== undefined && c.moment >= 0 && i >= c.moment) {
        b.flashed = true;
        this.cameras.main.flash(120, 255, 255, 255);
        sfx('hitHard', { vol: 0.7 });
      }
      if (i >= n - 1 && b.clock > (n / c.fps) * 1000 + 400) this.nextClip();
    } else if (b.phase === 'outro' && now >= b.phaseEnd) this.stopBestOf();
  }
}
