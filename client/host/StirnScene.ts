import Phaser from 'phaser';
import type { GameState, Team } from '../../shared/types';
import { TEAM_INFO, WORLD } from '../../shared/flunky';
import { STIRN_CATS, type StirnEntry, type StirnState, stirnCatName, stirnTally } from '../../shared/stirn';
import { CHART, SOFA, foreheadPhone, hourglassFrame, iconCheck, iconClock, iconSkip, paintWohnzimmer, sofaFront } from '../art/stirn';
import { bus, getState, playerById } from './store';
import { type Figure, figure } from './textures';
import { GREEN_INK, INK, LIGHT, RED_INK, Countdown, background, ensureTex, fitText, ink, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

const W = WORLD.W;
const SOFT = '#7a5a3a';
const ORANGE_INK = '#b8561c';
/** Füße der Sitzenden auf dem Sofa (Beine verschwinden hinter den Polstern) */
const SEAT_FEET = 212;
/** Rater mitten auf dem Teppich */
const STAGE = { x: 240, y: 238, scale: 3 };
/** Lage des Handys relativ zu den Füßen des Raters (Stirn) */
const PHONE_DY = -61;
const HUD = { x: 120, y: 2, w: 240, h: 28 };
/** Breite der Team-Kästen in der Punktetafel */
const BOX_W = 78;
const LINE_H = 10;

interface Seat {
  id: string;
  team: Team;
  x: number;
  y: number;
  fig: Figure;
  tag: Phaser.GameObjects.Text;
}

/**
 * Stirnraten am TV: Spieleabend im Altbau-Wohnzimmer. Die Teams sitzen auf ihren Sofas (Senfgelb links, Marineblau
 * rechts), der Rater steht auf dem Teppich mit dem Handy an der Stirn (Display zeigt nur „?“ – den Begriff zeigt der TV
 * nie, solange gesucht wird). Die Flipchart-Tafel hinter ihm zeigt Runde, gesuchte Kategorie und jeden gewerteten
 * Begriff mit ✓/↷; oben die Punktetafel mit Sanduhr.
 */
export class StirnScene extends Phaser.Scene {
  private seats = new Map<string, Seat>();
  private rater: Figure | null = null;
  private raterId = '';
  private raterTag: Phaser.GameObjects.Text | null = null;
  private phone: Phaser.GameObjects.Image | null = null;
  private chart!: Phaser.GameObjects.Container;
  private hud!: Phaser.GameObjects.Container;
  private glass!: Phaser.GameObjects.Graphics;
  private secText!: Phaser.GameObjects.Text;
  private spot!: Phaser.GameObjects.Ellipse;
  private juice!: Juice;
  private countdown = new Countdown();
  private total = 1;
  private prev: StirnState | null = null;
  private phaseKey = '';
  private chartKey = '';
  private hudKey = '';
  private seatKey = '';
  private lastTick = 0;
  private bulbs: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super('stirn');
  }

  create() {
    this.seats = new Map();
    this.rater = null;
    this.raterId = '';
    this.raterTag = null;
    this.phone = null;
    this.prev = null;
    this.phaseKey = '';
    this.chartKey = '';
    this.hudKey = '';
    this.seatKey = '';
    this.lastTick = 0;
    this.total = 1;
    this.bulbs = [];

    background(this, 'stirn', W, WORLD.H, paintWohnzimmer);
    // Lichterkette unter der Stuckleiste
    this.fairyLights();
    this.spot = this.add.ellipse(SOFA.A, 214, SOFA.w + 30, 40, 0xffffff, 0.08).setBlendMode(Phaser.BlendModes.ADD).setDepth(-800).setVisible(false);
    // Sofa-Vorderteile über den Sitzenden, Bodenkissen-Texturen
    for (const t of ['A', 'B'] as Team[]) {
      const key = ensureTex(this, `st_sofa_${t}`, () => sofaFront(t));
      this.add.image(SOFA[t] - (SOFA.w + 6) / 2, SOFA.back + 18, key).setOrigin(0, 0).setDepth(20);
      ensureTex(this, `st_phone_${t}`, () => foreheadPhone(TEAM_INFO[t].color));
    }
    ensureTex(this, 'st_glass', hourglassFrame);
    ensureTex(this, 'st_ok', iconCheck);
    ensureTex(this, 'st_skip', iconSkip);
    ensureTex(this, 'st_time', iconClock);

    this.chart = this.add.container(0, 0).setDepth(5);
    panel(this, HUD.x, HUD.y, HUD.w, HUD.h, 'dark').setDepth(99);
    this.hud = this.add.container(0, 0).setDepth(100);
    this.add.image(W / 2 - 15, HUD.y + HUD.h / 2, 'st_glass').setDepth(102);
    this.glass = this.add.graphics().setDepth(101);
    this.secText = txt(this, W / 2 - 3, HUD.y + 7, '', { size: 16, origin: [0, 0], color: LIGHT }).setDepth(102);
    this.juice = new Juice(this, { depth: 900 });

    const onState = (s: GameState) => this.onState(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    const s = getState();
    if (s) this.onState(s);
  }

  /** Lichterkette unter der Stuckleiste: Birnchen glimmen versetzt */
  private fairyLights() {
    const cols = [0xffd25e, 0xff8a7a, 0x9ad65a, 0x93d3f3, 0xf07aa8];
    for (let x = 8, k = 0; x < W - 4; x += 12, k++) {
      const sag = Math.sin(((x % 96) / 96) * Math.PI) * 4;
      const y = 10 + sag;
      this.add.rectangle(x, y - 1, 1, 2, 0x2d1b12).setDepth(-890);
      const b = this.add.rectangle(x, y + 1, 2, 3, cols[k % cols.length]).setDepth(-889);
      this.bulbs.push(b);
      this.tweens.add({ targets: b, alpha: 0.35, duration: 700 + (k % 5) * 180, yoyo: true, repeat: -1, delay: (k * 137) % 900 });
    }
  }

  update() {
    const st = this.prev;
    const g = this.glass;
    g.clear();
    const rem = this.countdown.remaining;
    const live = !!st && (st.sub === 'play' || st.sub === 'countdown') && !this.countdown.none;
    // Sanduhr: oben rinnt der Sand aus, unten häuft er sich (nur beim Raten)
    const frac = st?.sub === 'play' && live ? Math.max(0, Math.min(1, rem / this.total)) : st?.sub === 'countdown' ? 1 : 0;
    const gx = W / 2 - 23;
    const gy = HUD.y + 5;
    const sand = 0xf2c33a;
    const topH = Math.round(8 * frac);
    for (let j = 0; j < topH; j++) {
      const row = 8 - topH + j;
      const half = Math.max(1, 6 - Math.floor(row * 0.7));
      g.fillStyle(sand).fillRect(gx + 8 - half, gy + 3 + row, half * 2, 1);
    }
    const botH = Math.round(8 * (1 - frac));
    for (let j = 0; j < botH; j++) {
      const row = 15 - j;
      const half = Math.max(1, 6 - Math.floor((15 - row) * 0.4));
      g.fillStyle(sand).fillRect(gx + 8 - half, gy + 3 + row, half * 2, 1);
    }
    if (st?.sub === 'play' && frac > 0 && frac < 1) g.fillStyle(sand).fillRect(gx + 7, gy + 11, 2, 5);
    if (live && st) {
      const sec = Math.ceil(rem / 1000);
      this.secText.setText(String(sec)).setColor(st.sub === 'play' && sec <= 10 ? '#ff8a7a' : LIGHT);
      if (st.sub === 'play' && sec <= 10 && sec >= 1 && sec !== this.lastTick) sfx('tick', { pitch: sec <= 5 ? 1.35 : 1.1, vol: sec <= 5 ? 1 : 0.6 });
      this.lastTick = sec;
    } else this.secText.setText(st?.sub === 'ready' || st?.sub === 'setup' ? '–' : '');
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'stirn') return;
    const st = s.mini.state;
    const pk = `${st.sub}-${st.turn}`;
    const fresh = pk !== this.phaseKey;
    if (fresh || st.endsIn < this.countdown.remaining - 1500) {
      if (fresh) this.total = Math.max(1, st.total || st.endsIn);
      this.countdown.set(st.endsIn);
    }
    this.phaseKey = pk;
    this.syncSeats(s, st);
    this.syncRater(st, fresh);
    this.renderHud(st);
    this.renderChart(st);
    this.cues(st, fresh);
    this.prev = st;
  }

  /**
   * Teams auf ihre Sofas: bis vier mit Abstand, fünf oder sechs rücken eng zusammen (gemütlich voll).
   * Namen stehen versetzt in zwei bzw. drei Zeilen unter dem Sofa, damit sie nicht zusammenstoßen.
   */
  private syncSeats(s: GameState, st: StirnState) {
    const key = JSON.stringify([st.teams, s.players.map((p) => [p.id, p.name, p.connected])]);
    if (key === this.seatKey) return;
    this.seatKey = key;
    for (const seat of this.seats.values()) (seat.fig.destroy(), seat.tag.destroy());
    this.seats.clear();
    for (const t of ['A', 'B'] as Team[]) {
      const ids = st.teams[t];
      const n = ids.length;
      const gap = n <= 4 ? 32 : n === 5 ? 26 : 22;
      const rows = n <= 4 ? 2 : 3;
      ids.forEach((id, i) => {
        const x = Math.round(SOFA[t] + (i - (n - 1) / 2) * gap);
        const p = playerById(id);
        if (!p) return;
        const fig = figure(this, p.look, x, SEAT_FEET, 2).setDepth(10 + (i % 2));
        fig.setAlpha(p.connected ? 1 : 0.45);
        const ty = SEAT_FEET + 23 + (i % rows) * 9;
        const tag = fitText(txt(this, x, ty, tagName(p.name), { color: t === 'A' ? '#ffe28a' : '#bfe2ff' }), n > 1 ? gap * rows - 6 : 90, 0.6).setDepth(60);
        this.seats.set(id, { id, team: t, x, y: SEAT_FEET, fig, tag });
      });
    }
    this.raterId = '';
  }

  /** Rater geht vom Sofa auf den Teppich und bekommt das Handy an die Stirn */
  private syncRater(st: StirnState, fresh: boolean) {
    const onStage = st.sub === 'ready' || st.sub === 'countdown' || st.sub === 'play' || st.sub === 'done';
    const want = onStage ? st.rater : '';
    if (want === this.raterId) return;
    // alten Rater zurück aufs Sofa
    const back = this.raterId ? this.seats.get(this.raterId) : undefined;
    back?.fig.setVisible(true);
    back?.tag.setVisible(true);
    this.rater?.destroy();
    this.raterTag?.destroy();
    this.phone?.destroy();
    this.rater = null;
    this.raterTag = null;
    this.phone = null;
    this.raterId = want;
    if (!want) return;
    const p = playerById(want);
    const seat = this.seats.get(want);
    if (!p) return;
    seat?.fig.setVisible(false);
    seat?.tag.setVisible(false);
    const fig = figure(this, p.look, seat?.x ?? STAGE.x, seat?.y ?? STAGE.y, 2).setDepth(40);
    this.rater = fig;
    const phone = this.add.image(STAGE.x, STAGE.y + PHONE_DY, `st_phone_${st.active}`).setScale(1.5).setDepth(41).setVisible(false);
    this.phone = phone;
    const tag = txt(this, STAGE.x, STAGE.y + 4, tagName(p.name), { color: st.active === 'A' ? '#ffe28a' : '#bfe2ff' }).setDepth(61).setAlpha(0);
    this.raterTag = tag;
    const arrive = () => {
      if (this.rater !== fig) return;
      fig.play('idle');
      phone.setVisible(true).setScale(0.3);
      this.tweens.add({ targets: phone, scale: 1.5, duration: 260, ease: 'Back.Out' });
      this.tweens.add({ targets: tag, alpha: 1, duration: 200 });
    };
    if (fresh && seat) {
      fig.play('walk');
      const img = fig.getData('img') as Phaser.GameObjects.Sprite;
      this.tweens.add({ targets: fig, x: STAGE.x, y: STAGE.y, duration: 650, ease: 'Sine.InOut', onComplete: arrive });
      this.tweens.add({ targets: img, scale: STAGE.scale, duration: 650, ease: 'Sine.InOut' });
    } else {
      fig.setPosition(STAGE.x, STAGE.y);
      (fig.getData('img') as Phaser.GameObjects.Sprite).setScale(STAGE.scale);
      arrive();
    }
  }

  // ---------------------------------------------------------------- Punktetafel

  private renderHud(st: StirnState) {
    const key = JSON.stringify([st.score, st.active, st.sub]);
    if (key === this.hudKey) return;
    const old = this.hudKey ? (JSON.parse(this.hudKey) as [Record<Team, number>])[0] : null;
    this.hudKey = key;
    this.hud.removeAll(true);
    const playing = st.sub !== 'setup' && st.sub !== 'over';
    for (const t of ['A', 'B'] as Team[]) {
      const left = t === 'A';
      const bx = left ? HUD.x + 6 : HUD.x + HUD.w - 6 - BOX_W;
      const active = playing && st.active === t;
      const box = this.add.rectangle(bx, HUD.y + 5, BOX_W, HUD.h - 10, TEAM_INFO[t].colorNum, active ? 1 : 0.55).setOrigin(0, 0).setStrokeStyle(active ? 2 : 1, active ? 0xfff4d6 : 0x2d1b12);
      this.hud.add(box);
      const label = ink(this, left ? bx + 5 : bx + BOX_W - 5, HUD.y + 10, TEAM_INFO[t].short.toUpperCase(), { origin: [left ? 0 : 1, 0], color: t === 'A' ? INK : LIGHT });
      const num = txt(this, left ? bx + BOX_W - 4 : bx + 4, HUD.y + 7, String(st.score[t]), { size: 16, origin: [left ? 1 : 0, 0], color: t === 'A' ? INK : LIGHT, shadow: t === 'B' });
      this.hud.add([label, num]);
      if (old && old[t] !== st.score[t]) {
        num.setScale(1.6);
        this.tweens.add({ targets: num, scale: 1, duration: 260, ease: 'Back.Out' });
      }
      if (active) {
        const arrow = this.add.triangle(bx + BOX_W / 2, HUD.y + HUD.h + 3, 0, 0, 10, 0, 5, 6, 0xffd25e).setStrokeStyle(1, 0x2d1b12);
        this.hud.add(arrow);
        this.tweens.add({ targets: arrow, y: arrow.y + 2, duration: 400, yoyo: true, repeat: -1 });
      }
    }
    // Scheinwerfer auf das ratende Team
    this.spot.setVisible(playing).setPosition(SOFA[st.active], 212).setFillStyle(TEAM_INFO[st.active].colorNum, 0.12);
  }

  // ---------------------------------------------------------------- Flipchart

  private renderChart(st: StirnState) {
    const key = JSON.stringify([st.sub, st.turn, st.rater, st.cat, st.log, st.cats, st.rounds, st.sub === 'countdown' ? 0 : 1]);
    if (key === this.chartKey) return;
    this.chartKey = key;
    this.chart.removeAll(true);
    const cx = CHART.x + CHART.w / 2;
    const top = CHART.y + 6;
    const maxW = CHART.w - 12;
    const line = (y: number, text: string, opts: Parameters<typeof ink>[4] = {}, w = maxW) => {
      const t = fitText(ink(this, cx, y, text, opts), w, 0.55);
      this.chart.add(t);
      return t;
    };
    const name = tagName(playerById(st.rater)?.name ?? '?');
    const teamInk = (t: Team) => (t === 'A' ? '#a8761c' : '#2d64a8');
    if (st.sub === 'setup') {
      line(top, 'SPIELEABEND!', { size: 16, color: RED_INK });
      line(top + 22, 'Begriffe:', { color: SOFT });
      const cats = st.cats.length ? st.cats : STIRN_CATS.map((c) => c.id);
      const colW = CHART.w / 2 - 14;
      const texts = cats.map((c, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = CHART.x + 8 + col * (CHART.w / 2 - 2);
        const y = top + 34 + row * LINE_H;
        this.chart.add(this.add.rectangle(x + 1, y + 2, 4, 4, 0x2f7d32).setOrigin(0, 0));
        return ink(this, x + 8, y, STIRN_CATS.find((k) => k.id === c)?.short ?? c, { origin: [0, 0], color: INK });
      });
      // alle gleich groß (so klein wie der längste Name es verlangt)
      const k = Math.max(0.6, Math.min(1, ...texts.map((t) => colW / t.width)));
      for (const t of texts) this.chart.add(t.setScale(k));
      line(CHART.y + CHART.h - 20, `${st.rounds} Runden je Team`, { color: GREEN_INK });
      line(CHART.y + CHART.h - 10, 'VIP wählt am Handy ...', { color: SOFT });
      return;
    }
    if (st.sub === 'over') {
      const win: Team | null = st.score.A > st.score.B ? 'A' : st.score.B > st.score.A ? 'B' : null;
      line(top, 'ENDSTAND', { color: SOFT });
      line(top + 16, `${st.score.A} : ${st.score.B}`, { size: 24, color: win ? teamInk(win) : INK });
      line(top + 50, win ? `${TEAM_INFO[win].name} gewinnt!` : 'Unentschieden!', { color: RED_INK });
      if (st.best) line(top + 66, `Beste Runde: ${tagName(playerById(st.best.id)?.name ?? '?')} (${st.best.n})`, { color: GREEN_INK });
      return;
    }
    if (st.sub === 'ready' || st.sub === 'countdown') {
      line(top, `RUNDE ${st.turn}/${st.turns}`, { color: SOFT });
      line(top + 14, name.toUpperCase(), { size: 16, color: teamInk(st.active) });
      line(top + 36, `rät für ${TEAM_INFO[st.active].name}`, { color: INK });
      if (st.sub === 'ready') {
        line(top + 58, 'Handy quer an die Stirn,', { color: SOFT });
        line(top + 69, 'dann LOS am Handy!', { color: SOFT });
        const team = st.teams[st.active].filter((id) => id !== st.rater).map((id) => tagName(playerById(id)?.name ?? '?'));
        if (team.length) line(top + 86, `Erklärt: ${team.join(', ')}`, { color: GREEN_INK });
      } else line(top + 60, 'Gleich geht’s los!', { size: 16, color: RED_INK });
      return;
    }
    // play / done: gewertete Begriffe als Liste
    const { ok } = stirnTally(st.log);
    if (st.sub === 'play') {
      line(top, st.cat ? `Gesucht: ${stirnCatName(st.cat).toUpperCase()}` : `${name} rät ...`, { color: RED_INK });
    } else line(top, `${name.toUpperCase()}: ${ok} ERRATEN`, { color: RED_INK });
    this.chart.add(this.add.rectangle(CHART.x + 8, top + 11, CHART.w - 16, 1, 0xd3ad6c).setOrigin(0, 0));
    const listTop = top + 15;
    const rows = 7;
    const entries = st.log;
    const two = st.sub === 'done' && entries.length > rows;
    const shown = two ? entries.slice(-rows * 2) : entries.slice(-rows);
    shown.forEach((e, i) => {
      const col = two ? Math.floor(i / rows) : 0;
      const row = two ? i % rows : i;
      const colW = two ? CHART.w / 2 - 6 : CHART.w - 46;
      this.chart.add(this.entryRow(e, CHART.x + 8 + col * (CHART.w / 2 - 2), listTop + row * LINE_H, colW, st.sub === 'play' && i === shown.length - 1 && e === entries[entries.length - 1]));
    });
    if (!entries.length) line(listTop + 18, st.sub === 'play' ? 'Noch nichts erraten ...' : 'Kein Begriff gewertet', { color: SOFT });
    if (st.sub === 'play') {
      const big = ink(this, CHART.x + CHART.w - 8, CHART.y + CHART.h - 20, String(ok), { size: 16, origin: [1, 0], color: GREEN_INK });
      this.chart.add(big);
      this.chart.add(this.add.image(big.x - big.width - 4, big.y + 8, 'st_ok').setOrigin(1, 0.5).setScale(1.6));
    }
  }

  private entryRow(e: StirnEntry, x: number, y: number, w: number, fresh: boolean) {
    const c = this.add.container(x, y);
    const icon = e.ok === true ? 'st_ok' : e.ok === false ? 'st_skip' : 'st_time';
    c.add(this.add.image(4, 4, icon).setOrigin(0.5, 0.5));
    c.add(fitText(ink(this, 12, 0, e.word, { origin: [0, 0], color: e.ok === true ? INK : e.ok === false ? ORANGE_INK : SOFT }), w - 13, 0.5));
    if (fresh) {
      c.x += 16;
      c.alpha = 0;
      this.tweens.add({ targets: c, x, alpha: 1, duration: 200, ease: 'Quad.Out' });
    }
    return c;
  }

  // ---------------------------------------------------------------- Töne, Ansagen, Jubel

  private cues(st: StirnState, fresh: boolean) {
    const prev = this.prev;
    const name = (id: string) => spokenName(playerById(id)?.name);
    if (fresh) {
      if (st.sub === 'ready') {
        sfx('select');
        say(`${name(st.rater)} rät für ${TEAM_INFO[st.active].name}!`, { interrupt: true });
      } else if (st.sub === 'done') {
        const { ok } = stirnTally(st.log);
        sfx('whistle');
        say(`Zeit! ${ok === 1 ? 'Ein Begriff' : `${ok} Begriffe`}.`, { interrupt: true });
        if (ok >= 5) {
          sfx('cheer', { delay: 0.3 });
          this.juice.burst(STAGE.x, STAGE.y - 90, 'confetti');
        }
        this.rater?.play(ok >= 3 ? 'cheer' : 'idle');
      } else if (st.sub === 'over') {
        const win: Team | null = st.score.A > st.score.B ? 'A' : st.score.B > st.score.A ? 'B' : null;
        sfx('fanfare');
        say(win ? `${TEAM_INFO[win].name} gewinnt!` : 'Unentschieden!', { interrupt: true });
        for (const seat of this.seats.values()) if (!win || seat.team === win) seat.fig.play('cheer');
        if (win) {
          this.juice.burst(SOFA[win], 170, 'confetti');
          this.juice.burst(CHART.x + CHART.w / 2, CHART.y + 30, 'confetti');
        }
      } else if (st.sub === 'setup') sfx('pop');
    }
    if (!prev || prev.turn !== st.turn || st.sub !== 'play') return;
    // Neu gewertete Begriffe
    const added = st.log.length - (prev.sub === 'play' ? prev.log.length : 0);
    if (added <= 0) return;
    for (const e of st.log.slice(-added)) this.resolved(st, e);
  }

  private resolved(st: StirnState, e: StirnEntry) {
    const ok = e.ok === true;
    sfx(ok ? 'coin' : 'whoosh', { x: STAGE.x, pitch: ok ? 1 + Math.min(0.5, stirnTally(st.log).ok * 0.04) : 1 });
    // Begriff steigt über dem Rater auf – erst jetzt, wo er gewertet ist
    const word = fitText(txt(this, 7, 0, e.word, { color: ok ? '#9ad65a' : '#ffb27a', origin: [0, 0] }), 190, 0.6);
    const icon = this.add.image(0, 4, ok ? 'st_ok' : 'st_skip').setScale(1.3);
    const t = this.add.container(STAGE.x - (word.displayWidth + 7) / 2, STAGE.y - 90, [icon, word]).setDepth(80);
    t.setScale(0.4);
    this.tweens.add({ targets: t, scale: 1, duration: 180, ease: 'Back.Out' });
    this.tweens.add({ targets: t, y: t.y - 16, alpha: 0, delay: 900, duration: 400, onComplete: () => t.destroy() });
    // Handy kippt wie beim Rater
    if (this.phone) {
      this.tweens.killTweensOf(this.phone);
      this.phone.setAngle(0);
      this.tweens.add({ targets: this.phone, angle: ok ? 18 : -18, y: STAGE.y + PHONE_DY + (ok ? 3 : -3), duration: 120, yoyo: true, ease: 'Quad.Out' });
    }
    if (ok) {
      this.juice.burst(STAGE.x, STAGE.y + PHONE_DY, 'spark', 8);
      this.rater?.play('jump');
      this.time.delayedCall(260, () => this.rater?.play('idle'));
      for (const seat of this.seats.values()) {
        if (seat.team !== st.active || seat.id === st.rater) continue;
        seat.fig.play('cheer');
        this.time.delayedCall(700, () => seat.fig.play('idle'));
      }
      this.juice.float(st.active === 'A' ? HUD.x + 6 + BOX_W / 2 : HUD.x + HUD.w - 6 - BOX_W / 2, HUD.y + HUD.h + 8, '+1', 'gold');
    } else {
      this.rater?.play('hit');
      this.time.delayedCall(300, () => this.rater?.play('idle'));
    }
  }
}
