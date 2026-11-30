import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import {
  BLITZ,
  BLITZ_H,
  BLITZ_MICROS,
  BLITZ_PUZZLE_IDS,
  BLITZ_W,
  type BlitzInput,
  type BlitzMicro,
  type BlitzState,
  blitzEmpty,
} from '../../shared/blitz';
import { blitzSolve } from '../../shared/blitzSolve';
import { LAB, capsulePix, chaserPix, drawMicro, drawSpeedCard, drawTitleCard, heartPix, markPix, paintLab, starPix } from '../art/blitz';
import { rng } from '../art/pix';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { Countdown, GOLD, background, ensureTex, fitText, tagName, txt } from './ui';
import { pcol } from './playerColor';
import { addSymbol } from './farbsicht';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

const SCREEN_KEY = 'bz_screen';
const CAP_W = 150;
const LEFT_X = 6;
const RIGHT_X = 480 - 6 - CAP_W;
const TOP = 40;
const AVAIL = 194;

interface Cap {
  root: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Image;
  hearts: Phaser.GameObjects.Image[];
  pts: Phaser.GameObjects.Text;
  lamp: Phaser.GameObjects.Arc;
  glyph: Phaser.GameObjects.Image;
  dots: Phaser.GameObjects.Text;
  ko: Phaser.GameObjects.Container;
  x: number;
  y: number;
  h: number;
  lives: number;
  alive: boolean;
}

/** „Sprich“-Form eines Befehls: „NICHT DRÜCKEN!“ → „Nicht drücken!“ */
const spoken = (cmd: string) => cmd.charAt(0) + cmd.slice(1).toLowerCase();

/**
 * Blitz-Chaos auf dem TV: das „Blitz-Labor“ – eine Maschine in der Mitte mit Befehls-Schild, Bildschirm (zeigt das
 * Mikrospiel; außer bei Rätseln führt der Lösungs-Finger vor), Lauflicht um den Bildschirm, Zeit-Röhre und zwei
 * Tesla-Spulen, die bei Boss und „SCHNELLER!“ Blitze in die Maschine schlagen. Links und rechts die Spieler-Kapseln
 * mit Herzen, Punkten und Status-Lampe (Live-Blick: ✓/✗ fliegt aus der Kapsel, sobald der Server entschieden hat).
 */
export class BlitzScene extends Phaser.Scene {
  private juice!: Juice;
  private tex!: Phaser.Textures.CanvasTexture;
  private latest: BlitzState | null = null;
  private micro: BlitzMicro | null = null;
  private demo: { i: BlitzInput; te: number } | null = null;
  private playAt = 0;
  private resultAt = 0;
  private lastSub = '';
  private lastSeq = -1;
  private caps = new Map<string, Cap>();
  private capsKey = '';
  private seen = new Map<string, 'ok' | 'fail' | null>();
  private okCount = 0;
  private chaser: Phaser.GameObjects.Image[] = [];
  private arcs!: Phaser.GameObjects.Graphics;
  private tube!: Phaser.GameObjects.Graphics;
  private plate!: Phaser.GameObjects.Text;
  private info!: Phaser.GameObjects.Text;
  private count!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Container;
  private bannerText!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private bannerBox!: Phaser.GameObjects.Rectangle;
  private redWash!: Phaser.GameObjects.Rectangle;
  private nextSpark = 0;
  private lastTick = -1;
  private resultSeq = -1;
  private cd = new Countdown();

  constructor() {
    super('blitz');
  }

  create() {
    this.latest = null;
    this.micro = null;
    this.demo = null;
    this.playAt = 0;
    this.resultAt = 0;
    this.lastSub = '';
    this.lastSeq = -1;
    this.caps = new Map();
    this.capsKey = '';
    this.seen = new Map();
    this.okCount = 0;
    this.chaser = [];
    this.nextSpark = 0;
    this.lastTick = -1;
    this.resultSeq = -1;
    this.cd = new Countdown();
    this.juice = new Juice(this, { depth: 1800 });
    background(this, 'blitz_lab', 480, 270, paintLab);
    this.redWash = this.add.rectangle(0, 0, 480, 270, 0xe0203a, 0).setOrigin(0, 0).setDepth(-500);

    // Bildschirm der Maschine
    this.tex = (this.textures.exists(SCREEN_KEY) ? this.textures.get(SCREEN_KEY) : this.textures.createCanvas(SCREEN_KEY, BLITZ_W, BLITZ_H)) as Phaser.Textures.CanvasTexture;
    this.add.image(LAB.SX, LAB.SY, SCREEN_KEY).setOrigin(0, 0).setDepth(10);
    // Bildschirm-Glanz
    this.add.rectangle(LAB.SX + 2, LAB.SY + 2, 10, 40, 0xffffff, 0.06).setOrigin(0, 0).setDepth(11);

    // Lauflicht um den Bildschirm
    const on = ensureTex(this, 'bz_bulb_on', () => chaserPix('#ffd25e'));
    ensureTex(this, 'bz_bulb_red', () => chaserPix('#ff4f6a'));
    ensureTex(this, 'bz_bulb_cyan', () => chaserPix('#3ee6ff'));
    const off = ensureTex(this, 'bz_bulb_off', () => chaserPix('#5a4a20'));
    const x0 = LAB.SX - 6;
    const y0 = LAB.SY - 4;
    const x1 = LAB.SX + BLITZ_W + 6;
    const y1 = LAB.SY + BLITZ_H + 4;
    const pts: [number, number][] = [];
    for (let x = x0; x < x1; x += 8) pts.push([x, y0]);
    for (let y = y0; y < y1; y += 8) pts.push([x1, y]);
    for (let x = x1; x > x0; x -= 8) pts.push([x, y1]);
    for (let y = y1; y > y0; y -= 8) pts.push([x0, y]);
    for (const [x, y] of pts) this.chaser.push(this.add.image(x, y, off).setDepth(12));
    void on;

    this.plate = txt(this, 240, 18, '', { size: 16, color: GOLD, origin: [0.5, 0] }).setDepth(20);
    this.tube = this.add.graphics().setDepth(20);
    this.arcs = this.add.graphics().setDepth(1500);
    this.info = txt(this, 240, 238, '', { size: 8, origin: [0.5, 0] }).setDepth(20);
    this.count = txt(this, 240, 252, '', { size: 8, color: '#9ef0a8', origin: [0.5, 0] }).setDepth(20);

    // Großer Befehl (über allem)
    this.banner = this.add.container(240, 118).setDepth(2000).setVisible(false);
    this.bannerBox = this.add.rectangle(0, 0, 200, 44, 0x1a1026, 0.92).setStrokeStyle(3, 0xffd25e);
    this.bannerText = txt(this, 0, -8, '', { size: 24, color: GOLD, origin: [0.5, 0.5] });
    this.bannerSub = txt(this, 0, 14, '', { size: 8, origin: [0.5, 0.5] });
    this.banner.add([this.bannerBox, this.bannerText, this.bannerSub]);

    const onState = (s: GameState) => this.onState(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'blitz') return;
    const st = s.mini.state;
    this.latest = st;
    this.syncCaps(st);
    const m = st.micro;
    const subChanged = st.sub !== this.lastSub;
    if (m && m.seq !== this.lastSeq && (st.sub === 'cmd' || st.sub === 'play')) {
      this.lastSeq = m.seq;
      this.micro = m;
      // Vorführung am Bildschirm: der Lösungs-Finger (Rätsel bleiben offen)
      this.demo = BLITZ_PUZZLE_IDS.includes(m.id) ? null : blitzSolve(m, true, rng(m.seq * 7 + 3), 1.25);
      this.okCount = 0;
      this.seen = new Map(Object.entries(st.players).map(([id, p]) => [id, p.v]));
      this.showCommand(st, m);
      if (st.sub === 'play') this.playAt = performance.now();
    }
    if (subChanged) {
      this.cd.set(st.endsIn);
      if (st.sub === 'play') {
        this.playAt = performance.now();
        this.lastTick = -1;
        this.tweens.add({ targets: this.banner, scale: 0.4, y: 26, alpha: 0, duration: 220, ease: 'Quad.In', onComplete: () => this.banner.setVisible(false) });
      } else if (st.sub === 'result') {
        this.resultAt = performance.now();
      } else if (st.sub === 'speed') {
        this.bigBanner('SCHNELLER!', `Tempo ${st.tempo + 1}`, 0xffd25e, 0x3ee6ff);
        this.juice.sfx('powerup');
        this.juice.flash(0x3ee6ff, 200, 0.5);
        this.juice.shake(2);
        say('Schneller!', { interrupt: true, rate: 1.2 });
      } else if (st.sub === 'over') {
        this.showOver(st);
      }
      this.lastSub = st.sub;
    }
    this.liveVerdicts(st);
    if (st.sub === 'result' && m && this.resultSeq !== m.seq) {
      this.resultSeq = m.seq;
      this.showResult(st);
    }
    this.updateCaps(st);
    this.redWash.setFillStyle(0xe0203a, m?.boss && (st.sub === 'cmd' || st.sub === 'play') ? 0.12 : 0);
    const plateText = st.sub === 'countdown' ? 'BLITZ-CHAOS' : st.sub === 'speed' ? 'SCHNELLER!' : st.sub === 'over' ? 'ENDE!' : m ? BLITZ_MICROS[m.id].cmd : '';
    this.plate.setText(plateText);
    fitText(this.plate, LAB.MW - 24);
    this.info.setText(st.practice ? 'ÜBUNG – NICHTS ZÄHLT' : st.round ? `RUNDE ${st.round}${m?.boss ? ' · BOSS' : ''} · TEMPO ${st.tempo + 1}` : '');
  }

  private bigBanner(text: string, sub: string, color: number, stroke: number) {
    this.tweens.killTweensOf(this.banner);
    this.banner.setVisible(true).setAlpha(1).setScale(1.6).setPosition(240, 118);
    this.bannerText.setText(text).setColor(Phaser.Display.Color.IntegerToColor(color).rgba);
    this.bannerSub.setText(sub);
    const w = Math.min(470, Math.max(this.bannerText.width, this.bannerSub.width) + 28);
    this.bannerBox.setSize(w, 52).setStrokeStyle(3, stroke);
    this.bannerBox.setDisplayOrigin(w / 2, 26);
    this.tweens.add({ targets: this.banner, scale: 1, duration: 260, ease: 'Back.Out' });
  }

  private showCommand(st: BlitzState, m: BlitzMicro) {
    const meta = BLITZ_MICROS[m.id];
    if (m.boss) {
      this.bigBanner(meta.cmd, 'BOSS-RUNDE!', 0xfff4d6, 0xff4f6a);
      this.bannerBox.setFillStyle(0xa8342a, 0.95);
      this.juice.sfx('drumroll');
      this.juice.shake(3);
      this.juice.flash(0xff4f6a, 260, 0.6);
      say(`Boss-Runde! ${spoken(meta.cmd)}`, { interrupt: true, rate: 1.15 });
    } else {
      this.bigBanner(meta.cmd, meta.hint, 0xffd25e, 0xffd25e);
      this.bannerBox.setFillStyle(0x1a1026, 0.92);
      this.juice.sfx('whoosh');
      this.juice.zoomPunch(0.03, 200);
      say(spoken(meta.cmd), { interrupt: true, rate: 1.25 });
    }
    void st;
  }

  // ---------------------------------------------------------------- Spieler-Kapseln

  private syncCaps(st: BlitzState) {
    const ids = Object.keys(st.players);
    const key = ids.join(',');
    if (key === this.capsKey) return;
    this.capsKey = key;
    for (const c of this.caps.values()) c.root.destroy();
    this.caps.clear();
    const perSide = Math.max(1, Math.ceil(ids.length / 2));
    const slot = Math.min(40, Math.floor(AVAIL / perSide));
    const h = slot - 4;
    const y0 = TOP + Math.floor((AVAIL - perSide * slot) / 2);
    ids.forEach((id, i) => {
      const left = i < perSide;
      const row = left ? i : i - perSide;
      const x = left ? LEFT_X : RIGHT_X;
      const y = y0 + row * slot;
      const col = pcol(id, i);
      const root = this.add.container(x, y).setDepth(100);
      const bg = this.add.image(0, 0, ensureTex(this, `bz_cap_${h}_${col.hex}`, () => capsulePix(CAP_W, h, col.hex))).setOrigin(0, 0);
      root.add(bg);
      // Farbsicht-Modus: Spieler-Symbol auf dem Farbstreifen (sonst nichts)
      addSymbol(root, this, id, 4, h - 6, 6);
      const look = playerById(id)?.look;
      const ps = h >= 30 ? 1.5 : 1;
      if (look) root.add(this.add.image(9, h / 2, ensurePortrait(this, look)).setOrigin(0, 0.5).setScale(ps));
      const nx = 9 + 16 * ps + 5;
      const name = txt(this, nx, 4, tagName(playerById(id)?.name ?? '?'), { size: 8, origin: [0, 0] });
      fitText(name, 92 - nx + 30);
      root.add(name);
      const hearts: Phaser.GameObjects.Image[] = [];
      const full = ensureTex(this, 'bz_heart_on', () => heartPix(true));
      for (let k = 0; k < BLITZ.LIVES; k++) {
        const img = this.add.image(nx + 4 + k * 11, h - 7, full).setOrigin(0.5, 0.5);
        hearts.push(img);
        root.add(img);
      }
      const pts = txt(this, CAP_W - 26, h - 11, '', { size: 8, color: GOLD, origin: [1, 0] });
      root.add(pts);
      root.add(this.add.image(CAP_W - 26 - 34, h - 7, ensureTex(this, 'bz_star', starPix)).setOrigin(0.5, 0.5));
      const lamp = this.add.circle(CAP_W - 13, h / 2, 8, 0x2a2440).setStrokeStyle(2, 0x0c0918);
      const glyph = this.add.image(CAP_W - 13, h / 2, ensureTex(this, 'bz_mark_ok', () => markPix(true))).setVisible(false);
      const dots = txt(this, CAP_W - 13, h / 2 - 2, '', { size: 8, origin: [0.5, 0.5] });
      root.add([lamp, glyph, dots]);
      const ko = this.add.container(0, 0).setVisible(false);
      ko.add(this.add.rectangle(2, 2, CAP_W - 4, h - 4, 0x0c0918, 0.55).setOrigin(0, 0));
      ko.add(txt(this, CAP_W - 30, h / 2, 'K.O.', { size: 16, color: '#ff6a5a', origin: [0.5, 0.5] }).setAngle(-10));
      root.add(ko);
      this.caps.set(id, { root, bg, hearts, pts, lamp, glyph, dots, ko, x, y, h, lives: BLITZ.LIVES, alive: true });
    });
  }

  private updateCaps(st: BlitzState) {
    const on = ensureTex(this, 'bz_heart_on', () => heartPix(true));
    const off = ensureTex(this, 'bz_heart_off', () => heartPix(false));
    const playing = st.sub === 'play' || st.sub === 'cmd';
    for (const [id, p] of Object.entries(st.players)) {
      const c = this.caps.get(id);
      if (!c) continue;
      c.hearts.forEach((img, k) => img.setTexture(k < p.lives ? on : off));
      c.pts.setText(`${p.pts}`);
      c.lives = p.lives;
      if (!p.alive && c.alive && st.sub !== 'result') c.ko.setVisible(true);
      c.alive = p.alive;
      c.root.setAlpha(p.away ? 0.5 : 1);
      const mark = (ok: boolean | null) => {
        c.glyph.setVisible(ok !== null);
        if (ok !== null) c.glyph.setTexture(ensureTex(this, ok ? 'bz_mark_ok' : 'bz_mark_bad', () => markPix(ok)));
      };
      c.dots.setText('');
      if (!p.alive) {
        c.lamp.setFillStyle(0x2a2440);
        mark(null);
      } else if (p.away) {
        c.lamp.setFillStyle(0x6a6f7a);
        mark(null);
        c.dots.setText('zz');
      } else if (p.v === 'ok') {
        c.lamp.setFillStyle(0x1f5a2a);
        mark(true);
      } else if (p.v === 'fail') {
        c.lamp.setFillStyle(0x5a1a1a);
        mark(false);
      } else {
        c.lamp.setFillStyle(playing ? 0x3a3460 : 0x2a2440);
        mark(null);
        if (st.sub === 'play') c.dots.setText('...');
      }
      if (st.winner === id && st.sub === 'over') c.lamp.setFillStyle(0xffd25e);
    }
    // Live-Zählung unter der Röhre
    const alive = Object.values(st.players).filter((p) => p.alive);
    const ok = alive.filter((p) => p.v === 'ok').length;
    const bad = alive.filter((p) => p.v === 'fail').length;
    const open = alive.length - ok - bad;
    if (st.sub === 'play' || st.sub === 'result') this.count.setText(`GESCHAFFT ${ok}/${alive.length}${bad ? ` · DANEBEN ${bad}` : ''}${open > 0 && st.sub === 'play' ? ` · ${open} SPIELEN` : ''}`);
    else if (st.sub === 'over') this.count.setText('');
    else this.count.setText(`${alive.length} im Spiel`);
  }

  /** Live-Blick: ✓/✗ fliegt aus der Kapsel, sobald der Server entschieden hat */
  private liveVerdicts(st: BlitzState) {
    if (st.sub !== 'play' && st.sub !== 'result') return;
    for (const [id, p] of Object.entries(st.players)) {
      const before = this.seen.get(id) ?? null;
      if (p.v === before) continue;
      this.seen.set(id, p.v);
      if (p.v === null) continue;
      const c = this.caps.get(id);
      if (!c) continue;
      const cx = c.x + CAP_W - 13;
      const cy = c.y + c.h / 2;
      if (p.v === 'ok') {
        this.okCount++;
        this.juice.float(cx, cy - 10, '+1', '#7ef08a');
        this.juice.burst(cx, cy, 'spark', 8);
        this.juice.sfx('coin', { x: cx, pitch: 1 + Math.min(10, this.okCount) * 0.06, vol: 0.7 });
        // ✓ fliegt in den Bildschirm (Regen über der Maschine)
        const g = this.add.image(cx, cy, ensureTex(this, 'bz_mark_ok', () => markPix(true))).setScale(2).setDepth(1600);
        this.tweens.add({
          targets: g,
          x: LAB.SX + 20 + Math.random() * 80,
          y: LAB.SY + 140 + Math.random() * 12,
          scale: 1.2,
          duration: 520,
          ease: 'Quad.In',
          onComplete: () => {
            this.juice.burst(g.x, g.y, 'confetti', 6);
            g.destroy();
          },
        });
        this.tweens.add({ targets: c.root, scale: 1.04, duration: 90, yoyo: true });
      } else {
        const x = this.add.image(cx, cy, ensureTex(this, 'bz_mark_bad', () => markPix(false))).setScale(1).setDepth(1600);
        this.tweens.add({ targets: x, scale: 3, alpha: 0, duration: 420, ease: 'Quad.Out', onComplete: () => x.destroy() });
        this.juice.sfx('bonk', { x: cx, vol: 0.45 });
        this.tweens.add({ targets: c.root, x: c.x + 3, duration: 40, yoyo: true, repeat: 2, onComplete: () => c.root.setX(c.x) });
      }
    }
  }

  private showResult(st: BlitzState) {
    const off = ensureTex(this, 'bz_heart_off', () => heartPix(false));
    for (const id of st.lost) {
      const c = this.caps.get(id);
      if (!c) continue;
      const lives = st.players[id].lives;
      const heart = c.hearts[lives];
      if (heart) {
        const ghost = this.add.image(c.x + heart.x, c.y + heart.y, ensureTex(this, 'bz_heart_on', () => heartPix(true))).setDepth(1700);
        heart.setTexture(off);
        this.tweens.add({ targets: ghost, scale: 2.4, alpha: 0, y: ghost.y - 10, duration: 420, ease: 'Quad.Out', onComplete: () => ghost.destroy() });
        this.juice.burst(c.x + heart.x, c.y + heart.y, 'spark', 6);
      }
    }
    if (st.lost.length) this.juice.sfx('hit', { vol: 0.6 });
    if (st.outNow.length) {
      this.juice.shake(2);
      this.juice.sfx('ko');
      for (const id of st.outNow) {
        const c = this.caps.get(id);
        if (!c) continue;
        c.ko.setVisible(true).setScale(2).setAlpha(0);
        this.tweens.add({ targets: c.ko, scale: 1, alpha: 1, duration: 260, ease: 'Back.Out' });
        this.juice.burst(c.x + CAP_W / 2, c.y + c.h / 2, 'smoke', 6);
      }
      const names = st.outNow.map((id) => spokenName(playerById(id)?.name));
      say(names.length === 1 ? `${names[0]} ist raus!` : names.length === 2 ? `${names[0]} und ${names[1]} sind raus!` : `${names.length} sind raus!`, { rate: 1.15 });
    }
    if (st.mercy) {
      this.bigBanner('GNADE!', 'Alle daneben – niemand fliegt raus', 0xfff4d6, 0x9b6cff);
      this.time.delayedCall(1100, () => this.tweens.add({ targets: this.banner, alpha: 0, duration: 250, onComplete: () => this.banner.setVisible(false) }));
      say('Gnade! Nochmal!', { rate: 1.15 });
    }
    const alive = Object.values(st.players).filter((p) => p.alive);
    const allOk = alive.length > 1 && alive.every((p) => p.v === 'ok');
    if (allOk) {
      this.juice.burst(240, 60, 'confetti');
      this.juice.sfx('cheer', { vol: 0.6 });
    }
  }

  private showOver(st: BlitzState) {
    const w = st.winner;
    const name = w ? tagName(playerById(w)?.name ?? '?') : '';
    this.bigBanner(w ? `${name.toUpperCase()}!` : 'UNENTSCHIEDEN', w ? 'übersteht das Blitz-Chaos' : 'alle gleichzeitig raus', 0xffd25e, 0xffd25e);
    fitText(this.bannerText, 440);
    this.juice.sfx('fanfare');
    this.juice.burst(240, 40, 'confetti');
    this.juice.burst(120, 60, 'confetti');
    this.juice.burst(360, 60, 'confetti');
    if (w) {
      say(`${spokenName(playerById(w)?.name)} gewinnt!`, { rate: 1.1 });
      const c = this.caps.get(w);
      if (c) this.tweens.add({ targets: c.root, scale: 1.08, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
  }

  // ---------------------------------------------------------------- Jedes Bild

  update(time: number) {
    const st = this.latest;
    const g = this.tex.getContext();
    const now = performance.now();
    const boss = !!this.micro?.boss && !!st && (st.sub === 'cmd' || st.sub === 'play');
    // Bildschirm
    if (!st || st.sub === 'countdown') drawTitleCard(g, time, st ? (this.cd.seconds > 0 ? `${this.cd.seconds}` : 'LOS!') : '');
    else if (st.sub === 'speed') drawSpeedCard(g, time, st.tempo);
    else if (st.sub === 'over') drawTitleCard(g, time, 'ENDE!');
    else if (this.micro) {
      const m = this.micro;
      let t = 0;
      if (st.sub === 'play') t = now - this.playAt;
      else if (st.sub === 'result') t = Math.min(m.dur, this.resultAt - this.playAt) + (now - this.resultAt);
      drawMicro(g, m, this.demo?.i ?? blitzEmpty(m.id), Math.max(0, t), { tv: true });
    }
    this.tex.refresh();

    // Lauflicht
    const tempo = st?.tempo ?? 0;
    const speed = st?.sub === 'speed';
    const stepMs = boss ? 50 : speed ? 40 : Math.max(55, 130 - tempo * 14);
    const step = Math.floor(time / stepMs);
    const litTex = boss ? 'bz_bulb_red' : speed ? 'bz_bulb_cyan' : 'bz_bulb_on';
    const result = st?.sub === 'result';
    this.chaser.forEach((b, i) => b.setTexture((result ? step % 2 === 0 : (i + step) % 4 === 0) ? litTex : 'bz_bulb_off'));

    // Zeit-Röhre
    this.drawTube(st, now);

    // Tesla-Blitze: Boss/„Schneller!“/Ende dauernd, sonst ab und zu ein Funke
    this.arcs.clear();
    const strong = boss || speed || st?.sub === 'over';
    if (strong || time > this.nextSpark) {
      if (!strong && time > this.nextSpark + 140) this.nextSpark = time + 1800 + Math.random() * 2600;
      this.zap(20, 4, LAB.MX + 6, 20, strong ? 2 : 1);
      this.zap(460, 4, LAB.MX + LAB.MW - 6, 20, strong ? 2 : 1);
      if (strong && Math.random() < 0.08) this.juice.sfx('crack', { vol: 0.25 });
    }
  }

  private zap(x1: number, y1: number, x2: number, y2: number, w: number) {
    const g = this.arcs;
    g.lineStyle(w + 2, 0x3ee6ff, 0.35);
    const pts: [number, number][] = [[x1, y1]];
    const n = 9;
    for (let i = 1; i < n; i++) pts.push([x1 + ((x2 - x1) * i) / n + (Math.random() - 0.5) * 10, y1 + ((y2 - y1) * i) / n + (Math.random() - 0.5) * 12]);
    pts.push([x2, y2]);
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokePath();
    g.lineStyle(w, 0xeaffff, 1);
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokePath();
  }

  private drawTube(st: BlitzState | null, now: number) {
    const g = this.tube;
    g.clear();
    const x = LAB.MX + 14;
    const w = LAB.MW - 28;
    const y = LAB.TUBE_Y;
    g.fillStyle(0x0c0918, 1).fillRect(x, y, w, 9);
    let k = 0;
    if (st?.sub === 'play' && this.micro) k = Math.max(0, 1 - (now - this.playAt) / this.micro.dur);
    else if (st?.sub === 'cmd') k = 1;
    const boss = !!this.micro?.boss;
    const col = k < 0.3 ? 0xff4f6a : boss ? 0xff8a3a : 0x3ee6ff;
    const fw = Math.round((w - 2) * k);
    if (fw > 0) {
      g.fillStyle(col, 0.9).fillRect(x + 1, y + 1, fw, 7);
      g.fillStyle(0xffffff, 0.55).fillRect(x + 1, y + 2, fw, 1);
      // Knistern in der Röhre
      g.lineStyle(1, 0xffffff, 0.9);
      g.beginPath();
      g.moveTo(x + 1, y + 4);
      for (let px = x + 5; px < x + fw; px += 5) g.lineTo(px, y + 2 + Math.random() * 5);
      g.strokePath();
    }
    g.lineStyle(1, 0x9aa0ac, 0.8).strokeRect(x, y, w, 9);
    // Letzte Sekunde: Ticken
    if (st?.sub === 'play' && this.micro) {
      const left = Math.ceil((this.micro.dur - (now - this.playAt)) / 1000);
      if (left !== this.lastTick && left >= 1 && left <= 2) this.juice.sfx('tick', { vol: 0.5 });
      this.lastTick = left;
    }
  }
}
