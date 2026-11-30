import Phaser from 'phaser';
import type { GameState, GolfState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { GOLF, GOLF_HOLES, golfAimHit, golfOnTee, moverAt, spinnerBlades } from '../../shared/golf';
import { GOLF_WALL_H, NEON, flagPix, glowDotPix, golfBallPix, golfNeon, hexNum, neonBoardPix, neonBumperPix, neonLighthousePix, paintGolfGlow, paintGolfHole } from '../art/golf';
import { neonPanel } from '../art/arcadeHall';
import { crown } from '../art/objects';
import { Pix } from '../art/pix';
import { bus, getState, playerById } from './store';
import { Countdown, GOLD, LIGHT, RED_INK, ensureTex, ink, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { crowd, twinkle } from './ambient';
import { introFacts } from './hinweis';

/** Schwarzlicht-Halle: Textfarben auf den dunklen Neon-Tafeln */
const N_PINK = '#ff6fb4';
const N_CYAN = '#6eeeff';
const N_GREEN = '#5df2a0';
const N_DIM = '#a99ee0';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const MAX_P = 12;

/**
 * Minigolf (TV): Loch von oben, alle Bälle gleichzeitig. Der Server simuliert in Echtzeit und
 * schickt nur Ballpositionen; Leuchtturm-Flügel und Surfbrett rechnet die Szene aus der Lochzeit `t` aus.
 * Bälle stoßen sich an (Server) – angestoßene Bälle rollen hier einfach mit, die Zielhilfe endet am ersten Ball.
 */
export class GolfScene extends Phaser.Scene {
  private latest: GolfState | null = null;
  private recvAt = 0;
  private bg!: Phaser.GameObjects.Image;
  private g!: Phaser.GameObjects.Graphics;
  /** Lichtkegel der Leuchttürme (additiv, unter den Bällen) */
  private beams!: Phaser.GameObjects.Graphics;
  private balls: Phaser.GameObjects.Image[] = [];
  private shown: { x: number; y: number }[] = [];
  private flag!: Phaser.GameObjects.Image;
  private bumpers: Phaser.GameObjects.Image[] = [];
  private hubs: Phaser.GameObjects.Image[] = [];
  private boards: Phaser.GameObjects.Image[] = [];
  /** Pulsierende Neon-Schicht der Banden, Leuchtring am Loch, Laternen der Leuchttürme */
  private glow!: Phaser.GameObjects.Image;
  private cupGlow!: Phaser.GameObjects.Image;
  private lamps: Phaser.GameObjects.Image[] = [];
  private bumpGlows: Phaser.GameObjects.Image[] = [];
  private introFrame!: Phaser.GameObjects.Image;
  private hud!: Phaser.GameObjects.Container;
  private chips!: Phaser.GameObjects.Container;
  private card!: Phaser.GameObjects.Container;
  private intro!: Phaser.GameObjects.Container;
  private banner!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private timerTxt!: Phaser.GameObjects.Text;
  private clock = new Countdown();
  private holeShown = -1;
  private teeShown = -1;
  private lastFx = 0;
  private hudKey = '';
  private chipKey = '';
  private cardKey = '';
  private juice!: Juice;
  private fans: ReturnType<typeof crowd> | null = null;
  /** Für Schlag- und Bandengeräusche: letzter Server-Stand pro Ball */
  private prevBall = new Map<string, { x: number; y: number; dx: number; dy: number; m: boolean }>();

  constructor() {
    super('golf');
  }

  create() {
    this.latest = null;
    this.balls = [];
    this.shown = [];
    this.bumpers = [];
    this.hubs = [];
    this.boards = [];
    this.lamps = [];
    this.bumpGlows = [];
    this.holeShown = -1;
    this.teeShown = -1;
    this.lastFx = 0;
    this.hudKey = '';
    this.chipKey = '';
    this.cardKey = '';
    this.prevBall.clear();
    this.juice = new Juice(this, { depth: 1750 });

    this.bg = this.add.image(0, 0, this.holeTex(0)).setOrigin(0, 0).setDepth(-1000);
    this.ambience();
    this.g = this.add.graphics().setDepth(300);
    this.beams = this.add.graphics().setDepth(-920).setBlendMode(Phaser.BlendModes.ADD);
    this.flag = this.add.image(0, 0, ensureTex(this, 'golf_flag0', () => flagPix(0))).setOrigin(0.25, 0.95).setDepth(450);
    ensureTex(this, 'golf_flag1', () => flagPix(1));
    for (let i = 0; i < MAX_P; i++) {
      this.balls.push(this.add.image(-20, -20, ensureTex(this, 'golfn_ball_ffffff', () => golfBallPix('#ffffff'))).setDepth(500).setVisible(false));
      this.shown.push({ x: -20, y: -20 });
    }
    this.hud = this.add.container(0, 0).setDepth(2000);
    this.chips = this.add.container(0, 0).setDepth(2000);
    this.timerTxt = txt(this, WORLD.W - 30, 10, '', { size: 8, color: LIGHT }).setDepth(2001);
    this.card = this.add.container(0, 0).setDepth(2100);
    this.intro = this.add.container(0, 0).setDepth(2100);
    // Leuchtrahmen hinter der Erklär-Tafel (die Tafel selbst baut renderIntro)
    this.introFrame = this.add.image(240, 133, ensureTex(this, 'golfn_introframe', () => neonPanel(352, 162, NEON.pink))).setDepth(2099).setVisible(false);
    this.banner = txt(this, 240, 110, '', { size: 24, color: GOLD }).setOrigin(0.5).setDepth(2200);
    this.bannerSub = txt(this, 240, 134, '', { size: 8, color: LIGHT }).setDepth(2200);

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  private holeTex(i: number) {
    return ensureTex(this, `bg_golfn_${i}`, () => {
      const p = new Pix(WORLD.W, WORLD.H);
      paintGolfHole(p, GOLF_HOLES[i], i, WORLD.W, WORLD.H);
      return p;
    });
  }

  private glowTex(i: number) {
    return ensureTex(this, `golfn_glow_${i}`, () => {
      const p = new Pix(WORLD.W, WORLD.H);
      paintGolfGlow(p, GOLF_HOLES[i], i);
      return p;
    });
  }

  /**
   * Schwarzlicht-Halle: Banden pulsieren langsam, die UV-Röhre an der Wand flackert ab und zu, Glitzer auf
   * Teppich und Filz, Blasen im Leuchtschleim, UV-beleuchtete Zuschauer in den Ecken.
   */
  private ambience() {
    this.glow = this.add.image(0, 0, this.glowTex(0)).setOrigin(0, 0).setDepth(-980).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.15);
    this.tweens.add({ targets: this.glow, alpha: 0.55, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const tube = this.add.rectangle(0, GOLF_WALL_H - 3, WORLD.W, 9, 0xb48cff, 0.22).setOrigin(0, 0).setDepth(-970).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: tube, alpha: 0.1, duration: 2300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.time.addEvent({
      delay: 3800,
      loop: true,
      callback: () => {
        if (Math.random() > 0.45) return;
        // kurzes Flackern der UV-Röhre
        this.tweens.add({ targets: tube, alpha: 0, duration: 50, yoyo: true, repeat: 2 });
      },
    });
    const dotTex = ensureTex(this, 'golfn_glowdot', () => glowDotPix(10));
    this.cupGlow = this.add.image(-50, -50, dotTex).setDepth(-960).setBlendMode(Phaser.BlendModes.ADD).setTint(hexNum(NEON.yellow)).setScale(1.1);
    this.tweens.add({ targets: this.cupGlow, alpha: { from: 0.35, to: 0.9 }, scale: { from: 0.95, to: 1.25 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    for (const [col, n] of [[0xff4fa3, 7], [0x3ee6ff, 7], [0xffe14d, 5], [0xffffff, 6]] as const) twinkle(this, { n, y: [GOLF_WALL_H + 6, 240], color: col, depth: -940 });
    twinkle(this, { n: 8, y: [2, GOLF_WALL_H - 6], color: 0xffffff, depth: -940 });
    // Blasen im Leuchtschleim (nur auf Löchern mit Schleim)
    this.time.addEvent({
      delay: 240,
      loop: true,
      callback: () => {
        const st = this.latest;
        if (!st || st.sub === 'intro') return;
        const pools = GOLF_HOLES[st.hole]?.water ?? [];
        if (!pools.length) return;
        const w = pools[Math.floor(Math.random() * pools.length)];
        const x = w.x + 4 + Math.random() * (w.w - 8);
        const y = w.y + 4 + Math.random() * (w.h - 8);
        const b = this.add.circle(x, y, 1.6, 0x2fa648, 0).setStrokeStyle(1, 0xc8ffb0, 0.9).setDepth(-930);
        this.tweens.add({ targets: b, scale: 1.9, duration: 700 + Math.random() * 500, ease: 'Quad.Out', onComplete: () => {
          this.tweens.add({ targets: b, alpha: 0, scale: 2.6, duration: 120, onComplete: () => b.destroy() });
        } });
      },
    });
    // Zuschauer unter Schwarzlicht: kühl violett angestrahlt
    const before = new Set(this.children.list);
    this.fans = crowd(this, [[14, 64], [30, 66], [450, 64], [466, 66]], { depth: 5 });
    for (const o of this.children.list) if (!before.has(o) && o instanceof Phaser.GameObjects.Image) o.setTint(0xb7a6ff);
  }

  /** Lochzeit (s), zwischen zwei Zuständen lokal weitergezählt */
  private get holeT() {
    const st = this.latest;
    if (!st) return 0;
    const extra = st.sub === 'play' ? Math.min(GOLF.HOLE_S ?? Infinity, (performance.now() - this.recvAt) / 1000) : 0;
    return st.t + extra;
  }

  private onState(s: GameState) {
    const st = s.mini?.kind === 'golf' ? s.mini.state : null;
    if (!st) return;
    if (!this.latest || this.latest.t !== st.t || this.latest.sub !== st.sub) this.recvAt = performance.now();
    this.latest = st;
    this.clock.set(st.endsIn);
    if (st.hole !== this.holeShown && st.sub !== 'intro') this.setupHole(st.hole);
    if (st.sub === 'tee' && this.teeShown !== st.hole) {
      this.teeShown = st.hole;
      const h = GOLF_HOLES[st.hole];
      this.showBanner(`LOCH ${st.hole + 1}`, `${h.name} · Par ${h.par}`, GOLD, 2600);
    }
    this.ballSounds(st);
    for (const f of st.fx) {
      if (f.seq <= this.lastFx) continue;
      this.lastFx = f.seq;
      this.playFx(st, f);
    }
    if (st.fx.length) this.lastFx = Math.max(this.lastFx, st.fx[st.fx.length - 1].seq);
    this.renderIntro(st);
    this.renderHud(st);
    this.renderChips(st);
    this.renderCard(st);
  }

  private setupHole(i: number) {
    this.holeShown = i;
    const h = GOLF_HOLES[i];
    this.bg.setTexture(this.holeTex(i));
    this.glow.setTexture(this.glowTex(i));
    for (const o of [...this.bumpers, ...this.hubs, ...this.boards, ...this.lamps, ...this.bumpGlows]) o.destroy();
    const dotTex = ensureTex(this, 'golfn_glowdot', () => glowDotPix(10));
    this.bumpers = h.bumpers.map((b) => this.add.image(b.x, b.y, ensureTex(this, `golfn_bump_${b.r}`, () => neonBumperPix(b.r))).setDepth(400));
    // Leuchtschein der Bumper: blitzt beim Abprallen auf
    this.bumpGlows = h.bumpers.map((b) => this.add.image(b.x, b.y, dotTex).setDepth(-950).setBlendMode(Phaser.BlendModes.ADD).setTint(hexNum(NEON.pink)).setScale((b.r + 6) / 11).setAlpha(0.3));
    this.hubs = h.spinners.map((s) => this.add.image(s.x, s.y, ensureTex(this, `golfn_lh_${s.hub}`, () => neonLighthousePix(s.hub))).setDepth(420));
    this.lamps = h.spinners.map((s) => {
      const lamp = this.add.image(s.x, s.y, dotTex).setDepth(430).setBlendMode(Phaser.BlendModes.ADD).setTint(hexNum(NEON.yellow)).setScale(s.hub / 9);
      this.tweens.add({ targets: lamp, alpha: { from: 0.25, to: 0.85 }, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      return lamp;
    });
    this.boards = h.movers.map((m) => {
      const img = this.add.image(m.x, m.y, ensureTex(this, `golfn_board_${m.len}_${m.thick}`, () => neonBoardPix(m.len, m.thick))).setDepth(410);
      if (!m.vertical) img.setAngle(90);
      return img;
    });
    this.flag.setPosition(h.cup.x, h.cup.y + 1);
    this.cupGlow.setPosition(h.cup.x, h.cup.y);
    this.lastFx = 0;
    for (let k = 0; k < MAX_P; k++) this.shown[k] = { x: h.tee.x, y: h.tee.y };
  }

  // ---------------------------------------------------------------- Zeichnen

  update(time: number) {
    const st = this.latest;
    if (!st) return;
    const g = this.g;
    g.clear();
    this.beams.clear();
    this.timerTxt.setText(st.sub === 'play' && !this.clock.none ? `${Math.floor(this.clock.seconds / 60)}:${String(this.clock.seconds % 60).padStart(2, '0')}` : '').setColor(this.clock.seconds <= 10 ? '#ff9a7a' : LIGHT);
    this.introFrame.setVisible(this.intro.visible && this.intro.length > 0);
    if (st.sub === 'intro') {
      this.balls.forEach((b) => b.setVisible(false));
      return;
    }
    const h = GOLF_HOLES[st.hole];
    const t = this.holeT;
    this.flag.setTexture(Math.floor(time / 380) % 2 ? 'golf_flag1' : 'golf_flag0');

    // Leuchtturm aus Neonröhren: schwacher Lichtkegel, darüber die Flügel als gelbe Röhren
    for (const sp of h.spinners) {
      const beam = time / 2400;
      for (const k of [0, Math.PI]) {
        const a = beam + k;
        this.beams.fillStyle(0xffe14d, 0.07).slice(sp.x, sp.y, 72, a - 0.22, a + 0.22, false).fillPath();
        this.beams.fillStyle(0xffe14d, 0.06).slice(sp.x, sp.y, 52, a - 0.11, a + 0.11, false).fillPath();
      }
      for (const bl of spinnerBlades(sp, t)) {
        g.lineStyle(9, 0xffe14d, 0.12).lineBetween(bl[0], bl[1], bl[2], bl[3]);
        g.lineStyle(5, 0x0a0716, 1).lineBetween(bl[0], bl[1], bl[2], bl[3]);
        g.lineStyle(3, 0xffe14d, 1).lineBetween(bl[0], bl[1], bl[2], bl[3]);
        g.lineStyle(1, 0xfff6c0, 1).lineBetween(bl[0], bl[1], bl[2], bl[3]);
      }
    }
    h.movers.forEach((m, i) => {
      const p = moverAt(m, t);
      this.boards[i]?.setPosition(p.x, p.y);
    });

    // Bälle: weich zur Serverposition gleiten; auf dem Abschlag (dort liegen alle übereinander) leicht auffächern
    const ids = st.order;
    const groups = new Map<string, number[]>();
    ids.forEach((id, k) => {
      const b = st.balls[id];
      if (!b || b.m || b.d || !golfOnTee(h, b)) return;
      const key = `${Math.round(b.x / 5)}|${Math.round(b.y / 5)}`;
      groups.set(key, [...(groups.get(key) ?? []), k]);
    });
    const fan: Record<number, { dx: number; dy: number }> = {};
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const rad = 3 + list.length * 0.7;
      list.forEach((k, j) => {
        const a = (j / list.length) * Math.PI * 2 - Math.PI / 2;
        fan[k] = { dx: Math.cos(a) * rad, dy: Math.sin(a) * rad };
      });
    }
    for (let k = 0; k < MAX_P; k++) {
      const img = this.balls[k];
      const id = ids[k];
      const b = id ? st.balls[id] : undefined;
      if (!b || b.d === 1 || b.tube || st.sub === 'card' || st.sub === 'over') {
        img.setVisible(false);
        if (b) this.shown[k] = { x: b.x, y: b.y };
        continue;
      }
      const tx = b.x + (fan[k]?.dx ?? 0);
      const ty = b.y + (fan[k]?.dy ?? 0);
      const cur = this.shown[k];
      const jump = Math.hypot(tx - cur.x, ty - cur.y) > 60;
      cur.x = jump ? tx : cur.x + (tx - cur.x) * 0.45;
      cur.y = jump ? ty : cur.y + (ty - cur.y) * 0.45;
      const col = hex(st.colors[id] ?? 0xffffff);
      img.setTexture(ensureTex(this, `golfn_ball_${col}`, () => golfBallPix(col)));
      img.setVisible(true).setPosition(Math.round(cur.x), Math.round(cur.y)).setAlpha(b.d === 2 ? 0.5 : 1);
      // Zielhilfe: gepunktete Linie in Spielerfarbe – endet am ersten Ball, der im Weg liegt
      if (b.aim && !b.m && !b.d && st.sub === 'play') {
        const [a, pw] = b.aim;
        const len = 10 + pw * 70;
        const solid = ids.filter((o) => o !== id && st.balls[o] && !st.balls[o].d && !st.balls[o].m && !st.balls[o].tube && !golfOnTee(h, st.balls[o])).map((o) => st.balls[o]);
        this.dotted(cur.x, cur.y, a, len, st.colors[id] ?? 0xffffff, time, golfAimHit(b, a, len, solid));
      }
    }
  }

  private dotted(x: number, y: number, a: number, len: number, color: number, time: number, hit: ReturnType<typeof golfAimHit> = null) {
    const g = this.g;
    const off = (time / 60) % 4;
    const end = hit ? hit.d : len;
    for (let d = 5 + off; d < end; d += 4) {
      const px = Math.round(x + Math.cos(a) * d);
      const py = Math.round(y + Math.sin(a) * d);
      g.fillStyle(0x0a0716, 0.9).fillRect(px, py + 1, 2, 2);
      g.fillStyle(color, 1).fillRect(px, py, 2, 2);
    }
    if (hit) {
      // Treffer: eigener Ball als Ring an der Kontaktstelle, kurzer Pfeil, wohin der andere rollt
      g.lineStyle(1, color, 1).strokeCircle(x + Math.cos(a) * hit.d, y + Math.sin(a) * hit.d, GOLF.BALL_R);
      const bx = hit.ball.x + hit.nx * (GOLF.BALL_R + 1);
      const by = hit.ball.y + hit.ny * (GOLF.BALL_R + 1);
      g.lineStyle(1, 0xf4f0ff, 0.9).lineBetween(bx, by, bx + hit.nx * 8, by + hit.ny * 8);
      return;
    }
    const ex = x + Math.cos(a) * (len + 2);
    const ey = y + Math.sin(a) * (len + 2);
    g.lineStyle(1, color, 1).strokeCircle(ex, ey, 2.5);
  }

  // ---------------------------------------------------------------- Effekte

  /** Schlag (Ball rollt los) und Bande (Richtung kippt) aus den Ball-Positionen ablesen */
  private ballSounds(st: GolfState) {
    if (st.sub !== 'play') {
      this.prevBall.clear();
      return;
    }
    for (const id of st.order) {
      const b = st.balls[id];
      if (!b) continue;
      const p = this.prevBall.get(id);
      const dx = p ? b.x - p.x : 0;
      const dy = p ? b.y - p.y : 0;
      if (p) {
        if (b.m && !p.m && !b.tube) sfx('hit', { x: b.x, pitch: 1.7, vol: 0.55 });
        const sp = Math.hypot(dx, dy);
        const ps = Math.hypot(p.dx, p.dy);
        if (b.m && p.m && !b.tube && sp > 1.2 && ps > 1.2 && dx * p.dx + dy * p.dy < -0.2 * sp * ps) {
          sfx('bonk', { x: b.x, pitch: 1.9, vol: Math.min(0.6, 0.2 + sp / 12) });
          this.juice.burst(b.x, b.y, 'spark', 3);
        }
      }
      this.prevBall.set(id, { x: b.x, y: b.y, dx, dy, m: b.m });
    }
  }

  private playFx(st: GolfState, f: GolfState['fx'][number]) {
    const name = tagName(playerById(f.id)?.name ?? '');
    const col = hex(st.colors[f.id] ?? 0xffffff);
    if (f.k === 'ace') {
      this.showBanner('HOLE-IN-ONE!', name, GOLD, 2600);
      this.sparkle(f.x, f.y, 18);
      this.juice.burst(f.x, f.y, 'confetti', 50);
      this.juice.flash(0xfff1b0, 160);
      this.juice.zoomPunch(0.06, 300);
      sfx('fanfare');
      sfx('cheer', { delay: 0.3 });
      this.fans?.cheer();
    } else if (f.k === 'hole') {
      this.floatText(f.x, f.y - 14, `${name}: ${f.n}`, col);
      this.sparkle(f.x, f.y, 8);
      this.juice.burst(f.x, f.y, 'spark', 8);
      sfx('coin', { x: f.x });
      sfx('pop', { x: f.x, pitch: 0.7, delay: 0.05 });
      if ((f.n ?? 9) <= GOLF_HOLES[st.hole].par) this.fans?.cheer();
    } else if (f.k === 'water') {
      this.splash(f.x, f.y);
      sfx('splash', { x: f.x });
      // n = 0: von einem anderen Ball hineingestoßen → straffrei
      this.floatText(f.x, f.y - 12, f.n === 0 ? 'PLATSCH! (gratis)' : 'PLATSCH! +1', '#9dff8a');
    } else if (f.k === 'knock') {
      sfx('tick', { x: f.x, pitch: 1.6, vol: Math.min(0.9, 0.35 + (f.n ?? 60) / 300) });
      sfx('bonk', { x: f.x, pitch: 2.2, vol: 0.25 });
      this.juice.burst(f.x, f.y, 'spark', 4);
      if ((f.n ?? 0) > 80) this.floatText(f.x, f.y - 10, 'KLACK!', LIGHT);
    } else if (f.k === 'lucky') {
      this.floatText(f.x, f.y - 14, `${name}: ${f.n} – GESCHENKT!`, col);
      this.sparkle(f.x, f.y, 10);
      this.juice.burst(f.x, f.y, 'confetti', 16);
      sfx('coin', { x: f.x });
      sfx('cheer', { delay: 0.2, vol: 0.6 });
      this.fans?.cheer();
    } else if (f.k === 'tube') {
      this.floatText(f.x, f.y - 14, 'WUSCH!', '#ffe14d');
      sfx('whoosh', { x: f.x });
    } else if (f.k === 'lip') {
      this.floatText(f.x, f.y - 12, 'Lippe!', LIGHT);
      sfx('tick', { x: f.x, pitch: 0.8 });
      sfx('lose', { x: f.x, vol: 0.3, pitch: 1.4, delay: 0.08 });
    } else if (f.k === 'cap') {
      // Schlag-Limit bzw. Loch vorzeitig beendet: Wertung zeigen
      this.floatText(f.x, f.y - 12, st.ended ? `${name}: ${f.n}` : `MAX ${f.n ?? GOLF.MAX_SCORE}`, '#ff9a7a');
      sfx('error', { x: f.x, vol: 0.6 });
    } else if (f.k === 'bump') {
      sfx('bonk', { x: f.x, pitch: 1.3 });

      const h = GOLF_HOLES[st.hole];
      let best = -1;
      let bd = Infinity;
      h.bumpers.forEach((b, i) => {
        const d = Math.hypot(b.x - f.x, b.y - f.y);
        if (d < bd) (bd = d), (best = i);
      });
      const img = this.bumpers[best];
      if (img && bd < 20) {
        this.tweens.killTweensOf(img);
        img.setScale(1);
        this.tweens.add({ targets: img, scale: 1.25, duration: 90, yoyo: true, ease: 'Quad.Out' });
        const glow = this.bumpGlows[best];
        if (glow) {
          this.tweens.killTweensOf(glow);
          glow.setAlpha(1);
          this.tweens.add({ targets: glow, alpha: 0.3, duration: 380, ease: 'Quad.Out' });
        }
        this.juice.burst(f.x, f.y, 'spark', 4);
      }
    }
  }

  private floatText(x: number, y: number, s: string, color: string) {
    const t = txt(this, Math.max(40, Math.min(440, x)), y, s, { color }).setDepth(1800);
    this.tweens.add({ targets: t, y: y - 14, alpha: 0, delay: 700, duration: 700, onComplete: () => t.destroy() });
  }

  private sparkle(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) {
      const c = this.add.rectangle(x, y, 2, 2, [0xffe14d, 0xff4fa3, 0x3ee6ff, 0xffffff][i % 4]).setDepth(1700);
      const a = Math.random() * Math.PI * 2;
      const d = 8 + Math.random() * 14;
      this.tweens.add({ targets: c, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d - 4, alpha: 0, duration: 500 + Math.random() * 300, onComplete: () => c.destroy() });
    }
  }

  /** Platscher in den Leuchtschleim: grüne Tropfen + Ring */
  private splash(x: number, y: number) {
    for (let i = 0; i < 14; i++) {
      const c = this.add.circle(x, y, 1.2 + Math.random() * 1.3, [0xc8ffb0, 0x5df2a0, 0x4fd65e][i % 3]).setDepth(1700);
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const d = 8 + Math.random() * 9;
      this.tweens.add({ targets: c, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d + 4, alpha: 0, duration: 450 + Math.random() * 250, ease: 'Quad.Out', onComplete: () => c.destroy() });
    }
    const ring = this.add.circle(x, y, 3).setStrokeStyle(1, 0xb4ff9e).setDepth(1700);
    this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 600, onComplete: () => ring.destroy() });
  }

  private showBanner(text: string, sub: string, color: string, ms: number) {
    this.tweens.killTweensOf([this.banner, this.bannerSub]);
    this.banner.setText(text).setColor(color).setAlpha(1);
    this.bannerSub.setText(sub).setAlpha(1);
    const base = text.length > 10 ? 0.75 : 1;
    this.banner.setScale(base * 0.3);
    this.tweens.add({ targets: this.banner, scale: base, duration: 380, ease: 'Back.Out' });
    this.tweens.add({ targets: [this.banner, this.bannerSub], alpha: 0, delay: ms, duration: 350 });
  }

  // ---------------------------------------------------------------- HUD, Spieler, Karte

  private renderIntro(st: GolfState) {
    const want = st.sub === 'intro';
    if (want === this.intro.visible && this.intro.length) return;
    this.intro.removeAll(true).setVisible(want);
    if (!want) return;
    this.bg.setTexture(this.holeTex(0));
    this.intro.add(panel(this, 70, 58, 340, 150));
    this.intro.add(ink(this, 240, 88, 'MINIGOLF', { size: 16, color: RED_INK }));
    // Text-Diät: Ziel-Piktogramme + Fakten statt sechs Zeilen Erklärung (Steuerung stand auf der Regelkarte)
    const facts = [['⛳', `${st.holes} Löcher`], ['👥', 'alle gleichzeitig'], ['🔢', `max. ${GOLF.MAX_STROKES} pro Loch`], ['🟢', 'Schleim = +1']] as const;
    this.intro.add(introFacts(this, 'golf', 240, 110, facts, { maxW: 320 }).objs);
  }

  /** Dunkle Tafel mit Neonrand (Schwarzlicht-Halle) */
  private neonBox(x: number, y: number, w: number, h: number, accent: string) {
    return this.add.image(x, y, ensureTex(this, `golfn_np_${w}_${h}_${accent}`, () => neonPanel(w, h, accent))).setOrigin(0, 0);
  }

  private renderHud(st: GolfState) {
    const key = JSON.stringify([st.sub, st.hole]);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.removeAll(true);
    if (st.sub === 'intro') return;
    const h = GOLF_HOLES[st.hole];
    const neon = golfNeon(st.hole);
    this.hud.add(this.neonBox(3, 3, 214, 22, neon.rail));
    this.hud.add(txt(this, 10, 10, `LOCH ${st.hole + 1}/${st.holes}`, { origin: [0, 0], color: N_PINK, shadow: false }));
    this.hud.add(txt(this, 98, 10, h.name.toUpperCase(), { origin: [0, 0], shadow: false }));
    this.hud.add(this.neonBox(220, 3, 52, 22, neon.rail));
    this.hud.add(txt(this, 246, 10, `PAR ${h.par}`, { color: N_CYAN, shadow: false }));
    if (st.sub === 'play') this.hud.add(this.neonBox(WORLD.W - 57, 3, 54, 22, NEON.purple));
  }

  private renderChips(st: GolfState) {
    const key = JSON.stringify([st.sub, st.hole, st.order.map((id) => [st.balls[id]?.s, st.balls[id]?.d])]);
    if (key === this.chipKey) return;
    this.chipKey = key;
    this.chips.removeAll(true);
    if (st.sub === 'intro' || st.sub === 'card' || st.sub === 'over') return;
    const n = st.order.length;
    const cols = Math.min(6, n);
    const rows = Math.ceil(n / cols);
    const w = 78;
    const x0 = (WORLD.W - cols * w) / 2;
    const y0 = rows > 1 ? 244 : 252;
    st.order.forEach((id, i) => {
      const cx = x0 + (i % cols) * w;
      const cy = y0 + Math.floor(i / cols) * 13;
      const b = st.balls[id];
      const bg = this.add.rectangle(cx + 1, cy, w - 2, 12, 0x120c26, 0.86).setOrigin(0, 0).setStrokeStyle(1, b?.d === 1 ? 0xffe14d : 0x3a2c6a);
      this.chips.add(bg);
      this.chips.add(this.add.circle(cx + 8, cy + 6, 3.5, st.colors[id] ?? 0xffffff).setStrokeStyle(1, 0x0a0716));
      const name = (playerById(id)?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 6);
      this.chips.add(txt(this, cx + 14, cy + 2, name, { origin: [0, 0], shadow: false }));
      const s = b?.s ?? 0;
      const col = b?.d === 1 ? GOLD : b?.d === 2 ? '#ff9a7a' : LIGHT;
      this.chips.add(txt(this, cx + w - 5, cy + 2, b?.d === 2 ? String(st.scores[id]?.[st.hole] ?? s) : String(s), { origin: [1, 0], color: col, shadow: false }));
    });
  }

  private renderCard(st: GolfState) {
    const want = st.sub === 'card' || st.sub === 'over';
    const key = want ? JSON.stringify([st.sub, st.hole, st.scores]) : '';
    if (key === this.cardKey) return;
    this.cardKey = key;
    this.card.removeAll(true);
    if (!want) return;
    const total = (id: string) => (st.scores[id] ?? []).reduce<number>((a, s) => a + (s ?? 0), 0);
    const rows = [...st.order].sort((a, b) => total(a) - total(b));
    const parSum = (n: number) => st.par.slice(0, n).reduce((a, p) => a + p, 0);
    const rowH = 12;
    const w = 330;
    const x0 = (WORLD.W - w) / 2;
    const h = 48 + (rows.length + 1) * rowH + 18;
    const y0 = Math.max(30, Math.round((WORLD.H - h) / 2));
    this.card.add(this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x07040f, 0.55).setOrigin(0, 0));
    this.card.add(this.neonBox(x0, y0, w, h, NEON.pink));
    const over = st.sub === 'over';
    const lit = (x: number, y: number, s: string, o: Parameters<typeof txt>[4] = {}) => txt(this, x, y, s, { shadow: false, ...o });
    this.card.add(lit(240, y0 + 8, over ? 'ENDSTAND' : `SCORECARD · LOCH ${st.hole + 1}`, { size: 8, color: N_PINK }));
    const colX = (k: number) => x0 + 108 + k * 26;
    const totX = x0 + w - 44;
    const parX = x0 + w - 18;
    let y = y0 + 24;
    this.card.add(lit(x0 + 10, y, 'LOCH', { origin: [0, 0], color: N_DIM }));
    for (let k = 0; k < st.holes; k++) {
      if (k === st.hole && !over) this.card.add(this.add.rectangle(colX(k) - 11, y0 + 21, 22, h - 32, 0x3ee6ff, 0.16).setOrigin(0, 0).setStrokeStyle(1, 0x3ee6ff, 0.5));
      this.card.add(lit(colX(k), y, String(k + 1), { color: N_DIM }));
    }
    this.card.add(lit(totX, y, 'GES', { color: N_DIM }));
    this.card.add(lit(parX, y, '+/-', { color: N_DIM }));
    y += rowH;
    this.card.add(lit(x0 + 10, y, 'PAR', { origin: [0, 0], color: N_CYAN }));
    st.par.forEach((p, k) => this.card.add(lit(colX(k), y, String(p), { color: N_CYAN })));
    this.card.add(lit(totX, y, String(parSum(st.holes)), { color: N_CYAN }));
    y += rowH + 2;
    const played = over ? st.holes : st.hole + 1;
    rows.forEach((id, i) => {
      const yy = y + i * rowH;
      if (i % 2 === 0) this.card.add(this.add.rectangle(x0 + 6, yy - 2, w - 12, rowH, 0x2a2052, 0.7).setOrigin(0, 0));
      this.card.add(this.add.circle(x0 + 14, yy + 3, 3.5, st.colors[id] ?? 0xffffff).setStrokeStyle(1, 0x0a0716));
      const name = (playerById(id)?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 8);
      this.card.add(lit(x0 + 22, yy, name, { origin: [0, 0] }));
      if (over && total(id) === total(rows[0])) this.card.add(this.add.image(x0 + 26 + name.length * 8, yy + 4, ensureTex(this, 'crown', crown)).setOrigin(0, 0.5));
      (st.scores[id] ?? []).forEach((s, k) => {
        if (s === null) return;
        const par = st.par[k];
        const color = s === 1 ? '#1a1030' : s < par ? N_GREEN : s > par ? N_PINK : LIGHT;
        if (s === 1) this.card.add(this.add.circle(colX(k), yy + 3, 6, 0xffe14d).setStrokeStyle(1, 0xfff6b0));
        this.card.add(lit(colX(k), yy, String(s), { color }));
      });
      const tot = total(id);
      this.card.add(lit(totX, yy, String(tot), { color: GOLD }));
      const rel = tot - parSum(played);
      this.card.add(lit(parX, yy, rel === 0 ? '0' : rel > 0 ? `+${rel}` : String(rel), { color: rel < 0 ? N_GREEN : rel > 0 ? N_PINK : LIGHT }));
    });
    // Hole-in-one dieses Lochs
    const aces = st.order.filter((id) => st.scores[id]?.[st.hole] === 1);
    const tie = rows.length > 1 && total(rows[0]) === total(rows[1]);
    const foot = over
      ? tie
        ? 'Gleichstand an der Spitze!'
        : `${(playerById(rows[0])?.name ?? '').slice(0, 14)} gewinnt!`
      : aces.length
        ? `HOLE-IN-ONE: ${aces.map((id) => (playerById(id)?.name ?? '').replace(/^Bot\s+/, '')).join(', ').slice(0, 30)}!`
        : st.ended
          ? `Vom VIP beendet: Rest +2, mind. ${st.par[st.hole] + 1}`
          : st.hole + 1 < st.holes
          ? `Gleich: Loch ${st.hole + 2} – ${GOLF_HOLES[st.hole + 1].name}`
          : 'Gleich: Endstand';
    this.card.add(lit(240, y0 + h - 14, foot, { color: aces.length || over ? GOLD : st.ended ? N_PINK : N_DIM }));
  }
}
