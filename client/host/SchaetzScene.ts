import Phaser from 'phaser';
import type { GameState, PlayerPublic, SchaetzState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { SCHAETZ, fmtNum, fmtShort } from '../../shared/schaetz';
import * as O from '../art/objects';
import { Pix } from '../art/pix';
import { STUDIO, applausSign, audiencePix, hostDesk, paintStudio, showPanelPix, signGlow, spotCone, studioCamera, tripodCamera } from '../art/schaetz';
import { bus, getState, playerById } from './store';
import { ensurePortrait, figure } from './textures';
import { GOLD, GREEN_INK, INK, LIGHT, RED_INK, Countdown, background, ensureTex, ink, nameTag, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { pcol } from './playerColor';

const LINE_Y = 164;
const SOFT = '#7a5a3a';
/** Überschriften auf den Show-Tafeln */
const SHOW_INK = '#6a2a9a';
/** Studio-Farben: Lila/Gold */
const NIGHT = 0x2a1240;
const GOLD_DARK = 0xd99a2b;
const PIN = 0xb48ae0;
const BULB_ON = 0xfff6c0;
const BULB_OFF = 0x8a5a1c;

/** Ein Zuschauer im Halbdunkel */
interface Fan {
  img: Phaser.GameObjects.Image;
  y: number;
  ph: number;
  kind: number;
  /** reißt beim Applaus die Arme hoch */
  arms: boolean;
}

/** Ein Platz auf dem Zahlenstrahl: −1 = „Alle zu hoch“, sonst Kartenindex */
interface Slot {
  k: number;
  x: number;
  /** Mitte der Karte */
  y: number;
  up: boolean;
}

/**
 * Schätzkönig: TV-Quizshow-Studio im Stil der 80er (Lila/Gold) – Fragetafel mit Lauflicht,
 * Strahlenwand, Drehbühne, Kameras, Moderationspult, Publikum und APPLAUS-Schild; Karten auf einem Zahlenstrahl
 */
export class SchaetzScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private timerBar!: Phaser.GameObjects.Graphics;
  private countdown = new Countdown();
  private total = 1;
  private timerKey = '';
  private stateKey = '';
  private timerY = 0;
  private juice!: Juice;
  /** Chips pro Platz beim letzten Zeichnen (nur neue Chips springen ein) */
  private chipSeen = new Map<number, number>();
  private guessedN = 0;
  private spokenRound = '';
  /** Lauflicht: Birnen in den Säulen (fest) und im Rahmen der aktuellen Tafel (bei jedem Neuzeichnen neu) */
  private pillarBulbs: Phaser.GameObjects.Rectangle[] = [];
  private boardBulbs: Phaser.GameObjects.Rectangle[] = [];
  private chase = 0;
  private chaseStep = Number.NaN;
  /** bis dahin blinken alle Birnen im Takt */
  private flashUntil = 0;
  private sub = '';
  private fans: Fan[] = [];
  private cheerUntil = 0;
  private cheering = false;
  private sign!: Phaser.GameObjects.Image;
  private glow!: Phaser.GameObjects.Image;
  private signFrom = 0;
  private signUntil = 0;
  /** Spotlight auf die Gewinnerkarte */
  private spot!: Phaser.GameObjects.Image;

  constructor() {
    super('schaetz');
  }

  create() {
    this.timerKey = '';
    this.stateKey = '';
    this.timerY = 0;
    this.chipSeen = new Map();
    this.guessedN = 0;
    this.spokenRound = '';
    this.pillarBulbs = [];
    this.boardBulbs = [];
    this.chase = 0;
    this.chaseStep = Number.NaN;
    this.flashUntil = 0;
    this.sub = '';
    this.fans = [];
    this.cheerUntil = 0;
    this.cheering = false;
    this.signFrom = 0;
    this.signUntil = 0;
    this.juice = new Juice(this, { depth: 900 });
    background(this, 'schaetz', WORLD.W, WORLD.H, (p) => paintStudio(p, WORLD.W, WORLD.H));
    this.buildStudio();
    this.layer = this.add.container(0, 0).setDepth(500);
    this.timerBar = this.add.graphics().setDepth(1000);

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off('state', onState);
      this.layer.removeAll(true);
    });
    const s = getState();
    if (s) this.render(s);
  }

  update(time: number, delta: number) {
    this.animateStudio(time, delta);
    this.timerBar.clear();
    const frac = this.countdown.remaining / this.total;
    if (frac <= 0 || !this.timerY) return;
    this.timerBar.fillStyle(0x1a0b2e).fillRect(99, this.timerY - 1, 282, 6);
    this.timerBar.fillStyle(frac < 0.2 ? 0xe04a3f : 0xf0b13a).fillRect(100, this.timerY, 280 * frac, 4);
  }

  // ---------------------------------------------------------------- Studio

  /** Feste Kulisse: Lauflicht in den Säulen, Kamera, Pult, Publikum, APPLAUS-Schild, Spotlight */
  private buildStudio() {
    const W = WORLD.W;
    // Säulen-Birnen als eine Kette: links von unten nach oben, rechts von oben nach unten
    const ys: number[] = [];
    for (let y = 12; y < STUDIO.WALL - 4; y += 12) ys.push(y);
    for (const y of [...ys].reverse()) this.pillarBulbs.push(this.add.rectangle(6, y, 3, 3, BULB_OFF).setOrigin(0, 0).setDepth(-900));
    for (const y of ys) this.pillarBulbs.push(this.add.rectangle(W - STUDIO.PILLAR + 5, y, 3, 3, BULB_OFF).setOrigin(0, 0).setDepth(-900));

    // Kamera 2 hinten links an der Bühnenkante
    this.add.image(30, STUDIO.WALL + 3, ensureTex(this, 'sz_cam2', tripodCamera)).setOrigin(0.5, 1).setDepth(-800);
    // Moderationspult rechts auf der Bühne
    this.add.image(458, 248, ensureTex(this, 'sz_desk', hostDesk)).setOrigin(0.5, 1).setDepth(-620);
    // Kamera 1 vorne links (angeschnitten), Rotlicht = auf Sendung
    const cam = this.add.image(-6, WORLD.H + 4, ensureTex(this, 'sz_cam1', () => studioCamera(1))).setOrigin(0, 1).setDepth(-560);
    const tally = this.add.rectangle(cam.x + 31, cam.y - cam.height + 9, 4, 2, 0xff3b3b).setOrigin(0, 0).setDepth(-559);
    this.tweens.add({ targets: tally, alpha: 0.45, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // Publikum: zwei Reihen Silhouetten am unteren Rand
    const rows = [
      { n: 20, y: 270, x0: 6, dx: 25, depth: -550 },
      { n: 19, y: 280, x0: 17, dx: 26, depth: -540 },
    ];
    rows.forEach((r, ri) => {
      for (let i = 0; i < r.n; i++) {
        const kind = (i * 7 + ri * 3) % 6;
        const x = r.x0 + i * r.dx + ((i * 13 + ri * 5) % 7) - 3;
        const img = this.add.image(x, r.y, this.fanTex(kind, false)).setOrigin(0.5, 1).setDepth(r.depth).setFlipX((i + ri) % 2 === 1);
        this.fans.push({ img, y: r.y, ph: (i * 0.37 + ri * 0.21) % 1, kind, arms: (i * 5 + ri) % 3 !== 0 });
      }
    });

    // APPLAUS-Schild oben auf der Fragetafel (verdeckt nur deren Rahmen)
    ensureTex(this, 'sz_sign_1', () => applausSign(true));
    const off = ensureTex(this, 'sz_sign_0', () => applausSign(false));
    const sw = this.textures.get(off).getSourceImage().width;
    this.glow = this.add.image(240, 7, ensureTex(this, 'sz_glow', () => signGlow(120, 44))).setBlendMode(Phaser.BlendModes.ADD).setDepth(599).setAlpha(0);
    this.sign = this.add.image(240 - Math.floor(sw / 2), 0, off).setOrigin(0, 0).setDepth(600);

    const coneKey = ensureTex(this, 'sz_spot', () => spotCone(64, 150));
    // Zwei Studio-Scheinwerfer aus den oberen Ecken auf die Drehbühne, schwenken kaum merklich
    for (const [x, tx, tint] of [
      [22, 190, 0xffe0a0],
      [WORLD.W - 22, 290, 0xf0a0ff],
    ] as const) {
      const dx = tx - x;
      const dy = STUDIO.STAGE_Y - 6;
      const beam = this.add
        .image(x, 6, coneKey)
        .setOrigin(0.5, 0)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(-450)
        .setTint(tint)
        .setAlpha(0.12)
        .setScale(1.7, Math.hypot(dx, dy) / 150);
      const angle = Phaser.Math.RadToDeg(-Math.atan2(dx, dy));
      beam.setAngle(angle);
      this.tweens.add({ targets: beam, angle: { from: angle - 2.5, to: angle + 2.5 }, duration: 3800 + (x > 240 ? 700 : 0), yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    this.spot = this.add.image(240, 0, coneKey).setOrigin(0.5, 0).setBlendMode(Phaser.BlendModes.ADD).setDepth(450).setAlpha(0);
  }

  private fanTex(kind: number, cheer: boolean) {
    return ensureTex(this, `sz_fan_${kind}_${cheer ? 1 : 0}`, () => audiencePix(kind, cheer));
  }

  /** Lauflicht, wippendes Publikum, APPLAUS-Schild */
  private animateStudio(time: number, delta: number) {
    // Lauflicht: im Trommelwirbel schneller, bei Auflösung/neuer Frage blinken alle Birnen im Takt
    const flash = time < this.flashUntil;
    this.chase += delta / (this.sub === 'drum' ? 55 : 170);
    const step = flash ? -1 - (Math.floor(time / 160) % 2) : Math.floor(this.chase);
    if (step !== this.chaseStep) {
      this.chaseStep = step;
      const paint = (list: Phaser.GameObjects.Rectangle[]) =>
        list.forEach((b, i) => b.setFillStyle((flash ? step === -1 : (i - step) % 3 === 0) ? BULB_ON : BULB_OFF));
      paint(this.pillarBulbs);
      paint(this.boardBulbs);
    }
    // Publikum: wippt leicht, beim Applaus Arme hoch und hüpfen
    const cheer = time < this.cheerUntil;
    if (cheer !== this.cheering) {
      this.cheering = cheer;
      for (const f of this.fans) f.img.setTexture(this.fanTex(f.kind, cheer && f.arms));
    }
    for (const f of this.fans) {
      const t = time / 1000 + f.ph * 7;
      f.img.y = f.y + Math.round(cheer ? -Math.abs(Math.sin(t * 8)) * 3 : Math.sin(t * 1.7) * 0.9);
    }
    // APPLAUS: erst blinken, dann ruhig leuchten
    const since = time - this.signFrom;
    const lit = time < this.signUntil && (since > 1400 || Math.floor(since / 220) % 2 === 0);
    const key = lit ? 'sz_sign_1' : 'sz_sign_0';
    if (this.sign.texture.key !== key) this.sign.setTexture(key);
    this.glow.setAlpha(lit ? 0.7 + Math.sin(time / 80) * 0.2 : 0);
  }

  /** Applaus! Schild an, Publikum jubelt, Birnen blinken */
  private applause(ms: number) {
    const now = this.game.loop.time;
    this.signFrom = now;
    this.signUntil = now + ms;
    this.cheerUntil = now + ms - 300;
    this.flashUntil = now + Math.min(ms, 2200);
  }

  /** Show-Karte im Lila/Gold-Rahmen (gleiche Maße und Innenfläche wie `panel()`) */
  private showPanel(x: number, y: number, w: number, h: number, variant: 'paper' | 'dark' = 'paper') {
    return this.add.image(x, y, ensureTex(this, `szpanel_${w}_${h}_${variant}`, () => showPanelPix(w, h, variant))).setOrigin(0, 0);
  }

  /** Große Show-Tafel mit Lauflicht im Rahmen – kommt direkt in die Ebene */
  private showBoard(x: number, y: number, w: number, h: number) {
    const img = this.showPanel(x, y, w, h);
    this.layer.add(img);
    // Birnen auf dem lila Rand, im Uhrzeigersinn
    const pts: [number, number][] = [];
    for (let i = 6; i <= w - 8; i += 8) pts.push([x + i, y + 1]);
    for (let j = 6; j <= h - 8; j += 8) pts.push([x + w - 3, y + j]);
    for (let i = w - 8 - ((w - 14) % 8); i >= 6; i -= 8) pts.push([x + i, y + h - 3]);
    for (let j = h - 8 - ((h - 14) % 8); j >= 6; j -= 8) pts.push([x + 1, y + j]);
    for (const [bx, by] of pts) {
      const b = this.add.rectangle(bx, by, 2, 2, BULB_OFF).setOrigin(0, 0);
      this.layer.add(b);
      this.boardBulbs.push(b);
    }
    this.chaseStep = Number.NaN;
  }

  /** Bauchbinde unten: Lila mit Goldkante, helle Schrift */
  private bar(text: string, color = LIGHT) {
    const t = txt(this, WORLD.W / 2, 254, text, { color });
    const w = Math.ceil(t.width / 2) * 2 + 10;
    this.layer.add(this.add.rectangle(WORLD.W / 2, 258, w, 14, NIGHT).setStrokeStyle(1, GOLD_DARK));
    this.layer.add(t);
  }

  private render(s: GameState) {
    if (s.mini?.kind !== 'schaetz') return;
    const st = s.mini.state;
    this.sub = st.sub;
    const tKey = `${st.sub}-${st.round}`;
    const fresh = tKey !== this.timerKey;
    if (fresh) {
      this.timerKey = tKey;
      this.countdown.set(st.endsIn);
      this.total = Math.max(1, st.endsIn);
      if (st.sub !== 'bet' && st.sub !== 'reveal') this.chipSeen.clear();
    } else if (st.endsIn < this.countdown.remaining - 400) {
      // „Alle fertig“ → der Server kürzt ab
      this.countdown.set(st.endsIn);
    }
    const key = JSON.stringify([tKey, st.guessed, st.chips, s.players.map((p) => p.connected)]);
    if (key === this.stateKey) return;
    this.stateKey = key;
    this.sounds(st, fresh);

    this.layer.removeAll(true);
    this.boardBulbs = [];
    this.tweens.killTweensOf(this.spot);
    this.spot.setAlpha(0);
    this.timerY = 0;
    if (st.sub === 'guess') this.renderGuess(s, st);
    else if (st.sub === 'scores') this.renderScores(st);
    else if (st.sub === 'over') {
      this.showBoard(120, 100, 240, 50);
      this.layer.add(ink(this, WORLD.W / 2, 112, 'Das war Schätzkönig!', { color: SHOW_INK }));
      this.layer.add(ink(this, WORLD.W / 2, 130, 'Gleich gibt’s die Auswertung ...'));
    } else this.renderLine(s, st, fresh);
  }

  /** Neue Frage: Auswahl-Ton + Birnen blinken · Schätzung: Tick · Karten: Wusch · Chips: Münze · Trommelwirbel · Auflösung: Jubel + APPLAUS */
  private sounds(st: SchaetzState, fresh: boolean) {
    const guessed = st.guessed.length;
    if (fresh) {
      if (st.sub === 'guess') {
        sfx('select');
        this.flashUntil = this.game.loop.time + 700;
      }
      if (st.sub === 'line') for (let i = 0; i <= Math.min(8, st.cards?.length ?? 0); i++) sfx('whoosh', { delay: i * 0.12, vol: 0.5, pitch: 0.9 + i * 0.05 });
      if (st.sub === 'bet') sfx('pop', { pitch: 0.9 });
      if (st.sub === 'truth') sfx('tick', { pitch: 0.8 });
      if (st.sub === 'drum') {
        sfx('drumroll', { vol: 0.8 });
        this.juice.shake(1);
      }
      if (st.sub === 'scores') sfx('coin', { pitch: 1.3 });
      if (st.sub === 'over') {
        sfx('fanfare');
        this.applause(3000);
      }
      if (st.sub === 'reveal') this.revealFx(st);
    } else if (st.sub === 'guess' && guessed > this.guessedN) sfx('tick', { pitch: 1 + guessed * 0.05 });
    this.guessedN = guessed;
  }

  private revealFx(st: SchaetzState) {
    const key = `${st.round}`;
    sfx('coin', { pitch: 1.1 });
    sfx('cheer', { delay: 0.15, vol: 0.75 });
    this.applause(4000);
    const slots = this.slots(st);
    const w = slots.find((sl) => sl.k === st.winner);
    this.time.delayedCall(250, () => this.juice.burst(w?.x ?? WORLD.W / 2, (w?.y ?? 120) - 10, 'confetti', 44));
    const exact = st.winner !== null && st.winner >= 0 && st.cards?.[st.winner]?.value === st.answer;
    if (exact) {
      this.time.delayedCall(500, () => {
        this.juice.banner('VOLLTREFFER!', 'genau richtig geschätzt', 1500);
        sfx('fanfare', { vol: 0.8 });
        this.juice.flash(0xfff1b0, 160);
      });
    }
    if (this.spokenRound !== key && st.answer !== null) {
      this.spokenRound = key;
      const unit = st.unit ? ` ${st.unit}` : '';
      const authors = st.winner !== null && st.winner >= 0 ? (st.cards?.[st.winner]?.by ?? []) : [];
      const who = authors.length ? ` Am nächsten dran: ${authors.map((id) => spokenName(playerById(id)?.name)).join(' und ')}.` : ' Alle lagen drüber!';
      say(`${st.answerByMedian ? 'Der Median' : 'Die richtige Antwort'}: ${st.answer}${unit}.${who}`);
    }
  }

  // ---------------------------------------------------------------- Frage-Kopf

  /** Fragekopf; in der Auflösung steht die Frage klein oben und die Antwort groß darunter */
  private header(st: SchaetzState, small = false, revealFresh?: boolean) {
    const h = small ? 52 : 60;
    const q = st.question;
    if (revealFresh !== undefined && st.answer !== null) {
      // Panel wächst mit der Frage (1–2 Zeilen), bleibt aber über den Karten (≤ y 78)
      const qt = ink(this, WORLD.W / 2, 15, q, { wrap: 424 });
      const ans = ink(this, WORLD.W / 2, 15 + qt.height + 4, `${st.answerByMedian ? 'Median' : 'Richtig'}: ${fmtNum(st.answer)}${st.unit ? ` ${st.unit}` : ''}`, { size: 16, color: RED_INK }).setOrigin(0.5, 0);
      if (ans.width > 424) ans.setScale(424 / ans.width);
      const ph = Math.min(70, Math.ceil((ans.y + 16 + 7 - 8) / 2) * 2);
      this.showBoard(16, 8, 448, ph);
      this.layer.add([qt, ans]);
      if (revealFresh) {
        const sc = ans.scale;
        ans.setScale(sc * 0.2);
        this.tweens.add({ targets: ans, scale: sc, duration: 380, ease: 'Back.Out' });
      }
      return 8 + ph;
    }
    this.showBoard(16, 8, 448, h);
    const subj = st.subject ? playerById(st.subject) : null;
    const label = `${st.rounds > 1 ? `Frage ${st.round}/${st.rounds}` : 'Schätzkönig'}${subj ? ` · GRUPPENFRAGE über ${tagName(subj.name)}` : ''}`;
    this.layer.add(ink(this, WORLD.W / 2, 15, label, { color: SHOW_INK }));
    const size = q.length <= 26 ? 16 : 8;
    this.layer.add(ink(this, WORLD.W / 2, 8 + (h + 14) / 2, q, { size, wrap: 424 }).setOrigin(0.5, 0.5));
    return 8 + h;
  }

  // ---------------------------------------------------------------- Schätzen

  private renderGuess(s: GameState, st: SchaetzState) {
    const bottom = this.header(st);
    this.timerY = bottom + 4;
    const tip = this.add.container(WORLD.W / 2, 100);
    tip.add(this.add.rectangle(0, 0, 300, 30, NIGHT, 0.9).setStrokeStyle(2, 0xffd25e));
    tip.add(txt(this, 0, -8, 'Zahl am Handy eintippen!', { size: 8, color: GOLD }));
    tip.add(txt(this, 0, 4, st.unit ? `Antwort in ${st.unit}` : 'Antwort als Jahreszahl', { size: 8 }));
    this.layer.add(tip);
    const players = st.players.map((id) => s.players.find((p) => p.id === id)).filter((p): p is PlayerPublic => !!p);
    const n = players.length;
    const rows = n > 8 ? 2 : 1;
    const perRow = Math.ceil(n / rows);
    const spacing = Math.min(58, 430 / perRow);
    players.forEach((p, i) => {
      const row = Math.floor(i / perRow);
      const inRow = row === rows - 1 ? n - perRow * (rows - 1) : perRow;
      const x = WORLD.W / 2 + ((i % perRow) - (inRow - 1) / 2) * spacing;
      const y = rows === 1 ? 222 : 186 + row * 62;
      const done = st.guessed.includes(p.id);
      const f = figure(this, p.look, x, y, 2);
      if (!done) f.setAlpha(p.connected ? 0.65 : 0.3);
      this.layer.add(f);
      this.layer.add(nameTag(this, x, y + 3, p.name, done ? GREEN_INK : INK, spacing - 2));
      const by = y - 64;
      if (done) {
        const card = this.add.container(x, by);
        card.add(this.add.rectangle(0, 0, 22, 16, 0xfff3dc).setStrokeStyle(2, 0x5b2b8f));
        card.add(ink(this, 0, -4, '✓', { color: GREEN_INK }));
        this.layer.add(card);
      } else if (p.connected) {
        const b = ink(this, x, by - 6, '?').setBackgroundColor('#fff6dc').setPadding(4, 2, 4, 2);
        this.layer.add(b);
        this.tweens.add({ targets: b, y: by - 9, duration: 480 + (i % 3) * 90, yoyo: true, repeat: -1 });
      }
    });
    if (st.subject) {
      const subj = playerById(st.subject);
      this.layer.add(txt(this, WORLD.W / 2, 130, `${tagName(subj?.name ?? '?')} darf mitschätzen – und bluffen!`, { color: LIGHT }));
    }
  }

  // ---------------------------------------------------------------- Zahlenstrahl

  /**
   * Plätze auf dem Strahl: ganz links „Alle zu hoch“, dann die Karten aufsteigend.
   * Ab 7 Plätzen im Zickzack (oben/unten), damit auch 12 Karten nebeneinander passen.
   */
  private layout(st: SchaetzState) {
    const n = (st.cards?.length ?? 0) + 1;
    const zig = n > 6;
    let spacing = n > 1 ? Math.min(78, 396 / (n - 1)) : 0;
    let cw = 72;
    if (zig) {
      spacing = Math.min(78, 474 / (n + 1));
      cw = Math.min(72, Math.floor((2 * spacing - 6) / 2) * 2);
      if (cw >= 72) spacing = Math.min(78, (468 - 72) / (n - 1));
    }
    return { n, zig, spacing, cw };
  }

  private slots(st: SchaetzState): Slot[] {
    const { n, zig, spacing } = this.layout(st);
    return Array.from({ length: n }, (_, j) => {
      const up = !zig || j % 2 === 0;
      return { k: j - 1, x: Math.round(WORLD.W / 2 + (j - (n - 1) / 2) * spacing), y: up ? 116 : 214, up };
    });
  }

  private cardW(st: SchaetzState) {
    return this.layout(st).cw;
  }

  private renderLine(s: GameState, st: SchaetzState, fresh: boolean) {
    const reveal = st.sub === 'reveal';
    const bottom = this.header(st, true, reveal ? fresh : undefined);
    if (st.sub === 'bet' || st.sub === 'truth') this.timerY = bottom + 3;
    // Der Strahl
    const g = this.add.graphics();
    g.fillStyle(0x2d1b12).fillRect(14, LINE_Y - 2, 452, 5);
    g.fillStyle(0xfff4d6).fillRect(14, LINE_Y - 1, 448, 3);
    g.fillStyle(0x2d1b12).fillTriangle(462, LINE_Y - 6, 472, LINE_Y + 0.5, 462, LINE_Y + 7);
    this.layer.add(g);
    const slots = this.slots(st);
    const cw = this.cardW(st);
    const ch = 44;
    const cards = st.cards ?? [];
    // Chips pro Platz einsammeln (Farbe des Spielers)
    const chipsAt = new Map<number, string[]>();
    for (const [id, picks] of Object.entries(st.chips)) for (const k of picks) chipsAt.set(k, [...(chipsAt.get(k) ?? []), id]);

    slots.forEach((sl, j) => {
      const low = sl.k < 0;
      const card = low ? null : cards[sl.k];
      const won = reveal && st.winner === sl.k;
      const lost = reveal && !won;
      // Stecknadel zum Strahl
      const pin = this.add.graphics();
      pin.fillStyle(won ? 0xffd25e : PIN).fillRect(sl.x - 1, sl.up ? sl.y + ch / 2 : LINE_Y, 2, sl.up ? LINE_Y - sl.y - ch / 2 : sl.y - ch / 2 - LINE_Y);
      pin.fillStyle(0x2d1b12).fillRect(sl.x - 3, LINE_Y - 3, 6, 6);
      pin.fillStyle(won ? 0xffd25e : 0xf7e4b5).fillRect(sl.x - 2, LINE_Y - 2, 4, 4);
      this.layer.add(pin);

      const c = this.add.container(sl.x, sl.y);
      c.add(this.showPanel(-cw / 2, -ch / 2, cw, ch, low ? 'dark' : 'paper'));
      if (low) {
        c.add(txt(this, 0, -12, 'ALLE', { size: 8, color: '#ffb3a8' }));
        c.add(txt(this, 0, -2, 'ZU HOCH', { size: 8, color: '#ffb3a8' }));
      } else if (card) {
        const label = fmtShort(card.value);
        const big = label.length * 16 <= cw - 10;
        const t = ink(this, 0, big ? -14 : -10, label, { size: big ? 16 : 8 }).setOrigin(0.5, 0);
        if (t.width > cw - 8) t.setScale((cw - 8) / t.width);
        c.add(t);
        // Autoren als Porträts
        const ppl = card.by.map((id) => playerById(id)).filter((p): p is PlayerPublic => !!p);
        const room = Math.max(1, Math.floor((cw - 10) / 12));
        const shown = ppl.slice(0, ppl.length > room ? room - 1 : room);
        const step = Math.min(17, (cw - 12) / Math.max(1, shown.length + (ppl.length > shown.length ? 1 : 0)));
        const start = -((shown.length + (ppl.length > shown.length ? 1 : 0) - 1) * step) / 2;
        shown.forEach((p, i) => c.add(this.add.image(start + i * step, 11, ensurePortrait(this, p.look))));
        if (ppl.length > shown.length) c.add(ink(this, start + shown.length * step, 7, `+${ppl.length - shown.length}`, { color: SOFT }));
      }
      // Quote
      const odds = low ? st.lowOdds : (card?.odds ?? 2);
      const badge = this.add.container(cw / 2 - 9, -ch / 2 + 1);
      badge.add(this.add.rectangle(0, 0, 20, 11, odds >= 4 ? 0xa8342a : odds === 3 ? 0xd99a2b : 0x2f7d32).setStrokeStyle(1, 0x2d1b12));
      badge.add(txt(this, 0, -4, `×${odds}`, { size: 8, color: '#fff4d6', shadow: false }));
      c.add(badge);
      if (lost) c.setAlpha(0.55);
      this.layer.add(c);
      if (won) {
        const crown = this.add.image(sl.x, sl.y - ch / 2 - 6, ensureTex(this, 'crown', O.crown)).setScale(2);
        this.layer.add(crown);
        this.tweens.add({ targets: crown, y: '-=3', duration: 300, yoyo: true, repeat: -1 });
        if (fresh) this.tweens.add({ targets: c, scale: 1.18, duration: 260, ease: 'Back.Out', yoyo: true, hold: 500 });
      }
      if (fresh && st.sub === 'line') {
        const fromY = sl.up ? -40 : WORLD.H + 40;
        c.setY(fromY);
        this.tweens.add({ targets: c, y: sl.y, duration: 420, delay: 120 * j, ease: 'Back.Out' });
      }
      this.drawChips(sl, chipsAt.get(sl.k) ?? [], ch, fresh && !reveal, won);
    });

    // Antwort-Markierung auf dem Strahl (zwischen Gewinner und nächster Karte)
    if (reveal && st.answer !== null) {
      const wi = slots.findIndex((sl) => sl.k === st.winner);
      const a = slots[Math.max(0, wi)];
      const b = slots[wi + 1];
      const exact = st.winner !== null && st.winner >= 0 && cards[st.winner]?.value === st.answer;
      const mx = exact ? a.x : b ? (a.x + b.x) / 2 : Math.min(470, a.x + 22);
      const mark = this.add.container(mx, LINE_Y);
      mark.add(this.add.triangle(0, -9, -6, -8, 6, -8, 0, 2, 0xffd25e).setStrokeStyle(1, 0x2d1b12));
      mark.add(this.add.rectangle(0, 0, 3, 14, 0xa8342a));
      this.layer.add(mark);
      if (fresh) {
        mark.setY(LINE_Y - 80).setAlpha(0);
        this.tweens.add({ targets: mark, y: LINE_Y, alpha: 1, duration: 380, ease: 'Bounce.Out' });
      }
    }
    // Spotlight von oben auf die Gewinnerkarte
    const ws = reveal ? slots.find((sl) => sl.k === st.winner) : undefined;
    if (ws) {
      this.spot.setPosition(ws.x, 0).setScale((cw + 16) / 64, (ws.y + ch / 2 + 8) / 150);
      if (fresh) this.tweens.add({ targets: this.spot, alpha: 0.55, duration: 420, delay: 180 });
      else this.spot.setAlpha(0.55);
    }
    this.footer(s, st);
  }

  /** Chips als Münzen in Spielerfarbe zwischen Karte und Strahl; neue springen herein */
  private drawChips(sl: Slot, ids: string[], ch: number, animate: boolean, won: boolean) {
    const seen = this.chipSeen.get(sl.k) ?? 0;
    const perRow = 8;
    const baseY = sl.up ? sl.y + ch / 2 + 6 : sl.y - ch / 2 - 6;
    ids.forEach((id, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, ids.length - row * perRow);
      const x = sl.x + ((i % perRow) - (inRow - 1) / 2) * 7;
      const y = baseY + (sl.up ? 1 : -1) * row * 6;
      const col = pcol(id);
      const img = this.add.image(x, y, ensureTex(this, `sz_chip_${col.hex}`, () => chipPix(col.hex)));
      this.layer.add(img);
      if (animate && i >= seen) {
        img.setScale(2.4).setAlpha(0);
        this.tweens.add({ targets: img, scale: 1, alpha: 1, duration: 260, ease: 'Back.Out' });
        sfx('coin', { pitch: 1.2 + Math.random() * 0.4, vol: 0.4, x });
      }
      if (won) this.tweens.add({ targets: img, y: y - 3, duration: 220, yoyo: true, repeat: -1, delay: i * 40 });
    });
    this.chipSeen.set(sl.k, ids.length);
  }

  private footer(s: GameState, st: SchaetzState) {
    const bar = (text: string, color = LIGHT) => this.bar(text, color);
    if (st.sub === 'line') bar('Die Schätzungen – von klein nach groß');
    else if (st.sub === 'bet') bar(`${SCHAETZ.CHIPS} Chips setzen: nächste Karte ohne drüber! (${st.betDone.length}/${st.players.length})`);
    else if (st.sub === 'truth') {
      const vip = s.players.find((p) => p.isVip);
      const subj = st.subject ? playerById(st.subject) : null;
      const own = !!vip && vip.id === st.subject;
      bar(own ? `${tagName(vip.name)}: tipp ehrlich die echte Zahl ein!` : `${tagName(vip?.name ?? 'VIP')}: frag ${tagName(subj?.name ?? '?')} und tipp die Zahl ein!`, GOLD);
    } else if (st.sub === 'drum') {
      const t = txt(this, WORLD.W / 2, 250, 'Und die richtige Antwort ist ...', { size: 8, color: GOLD });
      // dunkle Bauchbinde, damit die Schrift vor dem Publikum ruhig steht (Platz für das Pulsieren)
      this.layer.add(this.add.rectangle(WORLD.W / 2, 255, Math.ceil((t.width * 1.12) / 2) * 2 + 12, 16, NIGHT, 0.92).setStrokeStyle(1, GOLD_DARK));
      this.layer.add(t);
      this.tweens.add({ targets: t, scale: 1.12, duration: 240, yoyo: true, repeat: -1 });
    } else if (st.sub === 'reveal') this.renderGains(st);
  }

  /** Wer hat in dieser Runde gepunktet? */
  private renderGains(st: SchaetzState) {
    const winners = Object.entries(st.gain ?? {})
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    if (!winners.length) {
      this.bar('Keine Chips auf der richtigen Karte!');
      return;
    }
    const shown = winners.slice(0, 10);
    const w = 44;
    const x0 = WORLD.W / 2 - ((shown.length - 1) * w) / 2;
    const plate = this.add.rectangle(WORLD.W / 2, 258, shown.length * w + 8, 20, NIGHT, 0.92).setStrokeStyle(2, GOLD_DARK);
    this.layer.add(plate);
    shown.forEach(([id, v], i) => {
      const p = playerById(id);
      const x = x0 + i * w;
      if (p) this.layer.add(this.add.image(x - 9, 258, ensurePortrait(this, p.look)));
      const t = txt(this, x + 9, 254, `+${v}`, { size: 8, color: GOLD });
      this.layer.add(t);
      t.setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, duration: 260, delay: 600 + i * 110 });
    });
  }

  // ---------------------------------------------------------------- Zwischenstand

  private renderScores(st: SchaetzState) {
    const ranked = [...st.players].sort((a, b) => (st.points[b] ?? 0) - (st.points[a] ?? 0));
    const rowH = ranked.length > 8 ? 15 : 18;
    const h = 44 + ranked.length * rowH;
    const top = Math.round((WORLD.H - h) / 2);
    this.showBoard(110, top, 260, h + (h % 2));
    this.layer.add(ink(this, WORLD.W / 2, top + 10, `Zwischenstand nach Frage ${st.round}/${st.rounds}`, { color: SHOW_INK }));
    let place = 0;
    let prev = -1;
    ranked.forEach((id, i) => {
      const pts = st.points[id] ?? 0;
      if (pts !== prev) place = i + 1;
      prev = pts;
      const y = top + 30 + i * rowH;
      const p = playerById(id);
      this.layer.add(ink(this, 126, y, `${place}.`, { origin: [0, 0], color: place === 1 ? RED_INK : INK }));
      if (p) this.layer.add(this.add.image(156, y + 3, ensurePortrait(this, p.look)));
      this.layer.add(ink(this, 170, y, tagName(p?.name ?? '?').slice(0, 10), { origin: [0, 0] }));
      this.layer.add(ink(this, 312, y, String(pts), { origin: [1, 0] }));
      const gain = st.gain?.[id] ?? 0;
      if (gain) {
        const g = ink(this, 356, y, `+${gain}`, { origin: [1, 0], color: GREEN_INK });
        this.layer.add(g);
        g.setAlpha(0);
        this.tweens.add({ targets: g, alpha: 1, duration: 300, delay: 300 + i * 120 });
      }
    });
  }
}

/** Chip-Münze (7 × 7) in Spielerfarbe */
function chipPix(hex: string) {
  const p = new Pix(7, 7);
  p.disc(3.5, 3.5, 3.4, '#2d1b12');
  p.disc(3.5, 3.5, 2.6, hex);
  p.px(2, 2, '#ffffff');
  return p;
}
