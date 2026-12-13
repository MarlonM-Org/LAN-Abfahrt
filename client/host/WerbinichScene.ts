import Phaser from 'phaser';
import type { GameState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { WB_CHAR, WB_UNI, type WbState, wbSummary } from '../../shared/werbinich';
import { Pix, shade } from '../art/pix';
import { bus, getState, playerById } from './store';
import { pcol } from './playerColor';
import { addSymbol } from './farbsicht';
import { GREEN_INK, INK, RED_INK, ensureTex, fitText, ink, panel, tagName } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

/** Post-it-Farben reihum (hell, damit Tinte gut lesbar ist) */
const NOTES = ['#fff27a', '#ffc2d6', '#bff0c8', '#c4e4ff', '#ffd9a0', '#e2d0ff'];

/** Korkwand im Holzrahmen */
function paintCork(p: Pix) {
  const W = WORLD.W;
  const H = WORLD.H;
  p.rect(0, 0, W, H, '#5e3518');
  p.rect(4, 4, W - 8, H - 8, '#8d5629');
  p.rect(8, 8, W - 16, H - 16, '#c08a52');
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  p.speckle(8, 8, W - 16, H - 16, '#a8743f', 2200, rnd);
  p.speckle(8, 8, W - 16, H - 16, '#d7a56b', 1400, rnd);
  p.speckle(8, 8, W - 16, H - 16, '#7f5129', 500, rnd, 2);
  p.hline(8, 8, W - 16, '#3d2414');
  p.vline(8, 8, H - 16, '#3d2414');
}

/** Post-it mit umgeknickter Ecke */
function paintNote(w: number, h: number, color: string) {
  const p = new Pix(w + 2, h + 3);
  p.rect(2, 3, w, h, 'rgba(45,27,18,0.35)');
  p.rect(0, 0, w, h, color);
  p.rect(0, 0, w, 5, shade(color, 0.92));
  p.rect(w - 7, h - 7, 7, 7, shade(color, 0.78));
  for (let i = 0; i < 7; i++) p.hline(w - 7 + i, h - 7 + i, 7 - i, 'rgba(0,0,0,0)');
  return p;
}

/** Pinnnadel in Spielerfarbe */
function paintPin(color: string) {
  const p = new Pix(9, 11);
  p.vline(4, 6, 5, '#8a8a8a');
  p.disc(4, 4, 4, '#2d1b12');
  p.disc(4, 4, 3, color);
  p.px(3, 2, '#ffffff');
  return p;
}

/**
 * Wer bin ich? – der TV ist eine Pinnwand: oben der gemeinsame Tipp, pro Spieler ein Post-it (❓ bis erraten bzw.
 * aufgelöst, dann die Figur), groß hervorgehoben, wer gerade fragt. Er zeigt NIE eine verdeckte Figur – die stehen nur
 * auf den Handys der anderen.
 */
export class WerbinichScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private juice!: Juice;
  private stateKey = '';
  private lastTurnNo = -1;
  private lastFx = -1;
  private lastDeal = -1;
  private lastSub = '';
  private cardPos = new Map<string, { x: number; y: number }>();

  constructor() {
    super('werbinich');
  }

  create() {
    this.stateKey = '';
    this.lastTurnNo = -1;
    this.lastFx = -1;
    this.lastDeal = -1;
    this.lastSub = '';
    this.cardPos = new Map();
    this.add.image(0, 0, ensureTex(this, 'wb_cork', () => {
      const p = new Pix(WORLD.W, WORLD.H);
      paintCork(p);
      return p;
    })).setOrigin(0).setDepth(-1000);
    this.layer = this.add.container(0, 0);
    this.juice = new Juice(this, { depth: 2000 });

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    const s = getState();
    if (s) this.render(s);
  }

  private render(s: GameState) {
    if (s.mini?.kind !== 'werbinich') return;
    const w = s.mini.state;
    const names = w.players.map((id) => [id, playerById(id)?.name, playerById(id)?.connected, playerById(id)?.color]);
    const key = JSON.stringify([w.sub, w.hint, w.turn, w.turnNo, w.status, w.shown, w.turns, w.deal, names, w.sub === 'setup' ? w.config : null]);
    if (key !== this.stateKey) {
      this.stateKey = key;
      this.layer.removeAll(true);
      this.cardPos.clear();
      if (w.sub === 'setup') this.renderSetup(w);
      else this.renderBoard(w);
    }
    this.effects(w);
  }

  // ---------------------------------------------------------------- Auswahl

  private renderSetup(w: WbState) {
    this.layer.add(panel(this, 70, 40, 340, 170));
    this.layer.add(ink(this, WORLD.W / 2, 58, 'WER BIN ICH?', { size: 24, color: RED_INK }));
    this.layer.add(ink(this, WORLD.W / 2, 96, 'Alle sehen deine Figur – nur du nicht.', { color: INK }));
    this.layer.add(ink(this, WORLD.W / 2, 116, 'Der VIP wählt am Handy Welten & Tipp.', { color: '#7a5a3a' }));
    this.layer.add(ink(this, WORLD.W / 2, 140, wbSummary(w.config), { color: RED_INK }));
    const list = w.config.unis.map((u) => WB_UNI[u]?.name ?? u).join(' · ');
    const t = ink(this, WORLD.W / 2, 158, list, { wrap: 316, color: INK });
    if (t.height > 44) t.setScale(Math.max(0.6, 44 / t.height));
    this.layer.add(t);
    this.layer.add(ink(this, WORLD.W / 2, 226, `${w.players.length} Spieler`, { color: '#fff4d6' }));
  }

  // ---------------------------------------------------------------- Pinnwand

  private renderBoard(w: WbState) {
    // Tipp-Zettel oben
    const hint = this.add.container(WORLD.W / 2, 22).setAngle(-0.8);
    const hintBg = this.add.image(0, 0, ensureTex(this, 'wb_hint', () => paintNote(420, 26, '#fffaf0'))).setOrigin(0.5);
    const hintText = fitText(ink(this, 0, 0, w.hint, { origin: [0.5, 0.5], color: INK }), 400);
    hint.add([hintBg, hintText, this.add.image(-200, -12, ensureTex(this, 'wb_pin_red', () => paintPin('#d23b2b'))).setOrigin(0.5)]);
    this.layer.add(hint);
    this.layer.add(ink(this, 14, 40, 'WER BIN ICH?', { origin: [0, 0], color: '#fff4d6' }).setShadow(1, 1, '#2d1b12', 0, false, true));

    // Post-its: 1 Reihe bis 4, 2 Reihen bis 12
    const ids = w.players;
    const n = ids.length;
    const cols = n <= 4 ? n : n <= 8 ? Math.ceil(n / 2) : 6;
    const rows = Math.ceil(n / cols);
    const top = 54;
    const bottom = w.sub === 'play' ? 228 : 252;
    const gap = 8;
    const cw = Math.min(110, Math.floor((452 - gap * (cols - 1)) / cols));
    const ch = Math.min(rows === 1 ? 130 : 84, Math.floor((bottom - top - gap * (rows - 1)) / rows));
    ids.forEach((id, i) => {
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, n - r * cols);
      const c = i - r * cols;
      const x0 = WORLD.W / 2 - (inRow * cw + (inRow - 1) * gap) / 2;
      const x = x0 + c * (cw + gap) + cw / 2;
      const y = top + r * (ch + gap) + ch / 2;
      this.cardPos.set(id, { x, y });
      this.layer.add(this.card(w, id, i, x, y, cw, ch));
    });

    if (w.sub === 'play' && w.turn) {
      const name = tagName(playerById(w.turn)?.name ?? '?');
      this.layer.add(panel(this, 90, 234, 300, 28, 'dark'));
      this.layer.add(fitText(ink(this, WORLD.W / 2, 243, `${name.toUpperCase()} FRAGT – JA ODER NEIN?`, { color: '#ffd25e' }), 284));
    } else if (w.sub === 'over') {
      this.layer.add(ink(this, WORLD.W / 2, 254, 'AUFGELÖST!', { color: '#fff4d6' }).setShadow(1, 1, '#2d1b12', 0, false, true));
    }
  }

  private card(w: WbState, id: string, i: number, x: number, y: number, cw: number, ch: number) {
    const st = w.status[id];
    const shown = w.shown[id] ? WB_CHAR[w.shown[id]] : null;
    const now = w.turn === id;
    const p = playerById(id);
    const col = pcol(id, i);
    const c = this.add.container(x, y).setAngle(((i * 37) % 7) - 3);
    const color = NOTES[i % NOTES.length];
    c.add(this.add.image(0, 0, ensureTex(this, `wb_note_${cw}_${ch}_${color}`, () => paintNote(cw, ch, color))).setOrigin(0.5));
    c.add(this.add.image(0, -ch / 2 + 2, ensureTex(this, `wb_pin_${col.hex}`, () => paintPin(col.hex))).setOrigin(0.5));
    const nm = fitText(ink(this, 0, -ch / 2 + 9, tagName(p?.name ?? '?'), { color: now ? RED_INK : INK }), cw - 10);
    if (p && !p.connected) nm.setAlpha(0.5);
    c.add(nm);
    addSymbol(c, this, id, -cw / 2 + 8, -ch / 2 + 13, 6);
    if (shown) {
      const t = ink(this, 0, 2, shown.name, { origin: [0.5, 0.5], wrap: cw - 10, color: st === 'given' ? '#7a5a3a' : INK });
      const maxH = ch - 44;
      if (t.height > maxH) t.setScale(Math.max(0.55, maxH / t.height));
      c.add(t);
      const uni = fitText(ink(this, 0, ch / 2 - 26, WB_UNI[shown.u]?.name ?? '', { color: '#7a5a3a' }), cw - 10);
      uni.setScale(uni.scale * 0.75);
      c.add(uni);
    } else {
      c.add(ink(this, 0, 2, '?', { size: ch > 90 ? 24 : 16, origin: [0.5, 0.5], color: now ? RED_INK : '#7a5a3a' }));
    }
    const turns = w.turns[id] ?? 0;
    const foot = st === 'solved' ? `ERRATEN · ${turns}×` : st === 'given' ? 'AUFGELÖST' : `${turns}× gefragt`;
    c.add(fitText(ink(this, 0, ch / 2 - 13, foot, { color: st === 'solved' ? GREEN_INK : '#7a5a3a' }), cw - 10));
    if (now) {
      c.setScale(1.08);
      this.tweens.add({ targets: c, angle: { from: -2, to: 2 }, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    } else if (st !== 'open' && w.sub === 'play') c.setAlpha(0.85);
    return c;
  }

  // ---------------------------------------------------------------- Töne & Ansagen

  private effects(w: WbState) {
    if (w.deal !== this.lastDeal) {
      // Neue Runde (oder Szene frisch gestartet): alte Ereignisse nicht nachspielen
      this.lastDeal = w.deal;
      this.lastFx = w.fx?.n ?? -1;
      this.lastTurnNo = -1;
    }
    if (w.sub === 'play' && w.turn && w.turnNo !== this.lastTurnNo) {
      const first = this.lastTurnNo < 0;
      this.lastTurnNo = w.turnNo;
      sfx(first ? 'go' : 'select');
      say(first ? `${wbSpoken(w.hint)} ${spokenName(playerById(w.turn)?.name)} fängt an.` : `${spokenName(playerById(w.turn)?.name)} ist dran.`);
    }
    if (w.fx && w.fx.n !== this.lastFx) {
      this.lastFx = w.fx.n;
      const pos = this.cardPos.get(w.fx.id);
      const name = spokenName(playerById(w.fx.id)?.name);
      if (w.fx.type === 'solved') {
        sfx('win');
        sfx('cheer', { delay: 0.2 });
        if (pos) this.juice.burst(pos.x, pos.y, 'confetti', 40);
        say(`${name} hat sich erraten!`, { interrupt: true });
      } else if (w.fx.type === 'given') {
        sfx('lose');
        say(`${name} löst auf.`, { interrupt: true });
      } else {
        sfx('whoosh');
        if (pos) this.juice.burst(pos.x, pos.y, 'puff', 14);
      }
    }
    if (w.sub === 'over' && this.lastSub !== 'over') {
      sfx('fanfare');
      this.juice.burst(WORLD.W / 2, 120, 'confetti', 60);
    }
    this.lastSub = w.sub;
  }
}

/** Tipp für den Sprecher: Gedankenstriche als Pause */
const wbSpoken = (hint: string) => hint.replace(/\s+–\s+/g, ', ');
