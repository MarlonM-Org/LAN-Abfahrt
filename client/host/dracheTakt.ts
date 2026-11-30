import Phaser from 'phaser';
import type { Team } from '../../shared/types';
import { TEAM_INFO } from '../../shared/flunky';
import { DRACHE_GRADE_COLOR, type DracheBeat, type DracheGrade, type DracheState, drPeriod } from '../../shared/drache';
import { DR_TAKT_R, drCmdIcon, drDrumTop, drHand } from '../art/drache';
import { GOLD, ensureTex, txt } from './ui';
import type { Juice } from './juice';
import { toLocalPerf } from '../timesync';

/** Mitte der Takt-Trommel (oben mittig, unter der Kopfzeile) */
export const TAKT_X = 240;
export const TAKT_Y = 74;
/** Hier liegt der Ring im Schlag: genau auf dem Rand der Trommel */
const RING0 = DR_TAKT_R + 2.5;
/** So weit läuft ein Ring in einem Takt (von außen auf den Rand) */
const SPREAD = 20;
/** Ringe erscheinen so viele Takte vorher (etwas mehr als einer – der nächste ist schon zu ahnen) */
const AHEAD = 1.1;
/** Paddler-Punkte: Abstand zur Trommelmitte, Größe, Raster */
const PIP_DX = 62;
const PIP = 8;
const PIP_STEP = 10;
/** Kommando-Schild: Oberkante (über dem unteren Rand der großen Ringe) und Vergrößerung */
const CHIP_Y = TAKT_Y + RING0 + 5;
const CHIP_SCALE = 1.5;

const TEAMS: Team[] = ['A', 'B'];
const hexNum = (h: string) => parseInt(h.slice(1), 16);

export type TaktCmd = 'spurt' | 'ruhe' | 'end' | 'los';
const CHIP: Record<TaktCmd, { bg: number; fg: string }> = {
  spurt: { bg: 0xf0973a, fg: '#2d1b12' },
  ruhe: { bg: 0x7fd4ff, fg: '#12304a' },
  end: { bg: 0xc8302a, fg: '#fff6dc' },
  los: { bg: 0xffd25e, fg: '#2d1b12' },
};

/**
 * Großer Takt am TV fürs Drachenboot (Marlon: „dann kann ich oben gucken“) – dieselbe Bildsprache wie am Handy:
 * oben mittig eine Trommel von oben, auf die in jedem Takt ein Ring zuläuft; er berührt ihren Rand genau im Schlag,
 * dann blitzt das Fell auf (Puls, Schockring, Funken über `Juice`). SPURT-/ENDSPURT-Schläge orange (und schneller),
 * stumme RUHE-Schläge ohne Ring – stattdessen gedimmtes Fell mit erhobener Hand. Links (Gelb) und rechts (Blau) ein
 * Punkt je Paddler, der bei jedem Paddelschlag in der Farbe der Bewertung aufleuchtet (`n`/`g` je Spieler aus dem
 * Snapshot – keine neuen Netz-Felder); ein ganzer Takt im Gleichschlag rahmt die Punkte golden. Unter der Trommel das
 * Kommando als Symbol + Wort, im Countdown die Sekunden auf dem Fell.
 *
 * Zeitbasis: Ring und Puls laufen auf `toLocalPerf(beat.at)` – genau dann spielt der TV auch den Trommelton. Bild und
 * Ton kommen über dieselbe Strecke am Fernseher an (wie im Gespräch-Rhythmusspiel: den Ton-Versatz wenden nur die
 * Handys an), Ring und BUMM treffen fürs Auge und Ohr also gleichzeitig ein – um genau diesen Ton-Versatz (`st.shift`)
 * später wertet der Server. Würde der TV den Versatz noch einmal draufrechnen, käme der Ring nach dem Ton.
 */
export class DracheTakt {
  private g: Phaser.GameObjects.Graphics;
  private drum: Phaser.GameObjects.Image;
  private lit: Phaser.GameObjects.Image;
  private hand: Phaser.GameObjects.Image;
  private head: Phaser.GameObjects.Text;
  private chip: Phaser.GameObjects.Container;
  private chipBg: Phaser.GameObjects.Rectangle;
  private chipIcon: Phaser.GameObjects.Image;
  private chipText: Phaser.GameObjects.Text;
  private chipKey = '';
  private chipOn = false;
  private pips: Record<Team, Map<string, { at: number; col: number }>> = { A: new Map(), B: new Map() };
  private gleichAt: Record<Team, number> = { A: -Infinity, B: -Infinity };
  private sparked = -1;
  private shown = true;

  constructor(
    private scene: Phaser.Scene,
    private juice: Juice,
    depth = 1005,
  ) {
    this.g = scene.add.graphics().setDepth(depth + 2);
    this.drum = scene.add.image(TAKT_X, TAKT_Y, ensureTex(scene, 'dr_takt0', () => drDrumTop(false))).setDepth(depth);
    this.lit = scene.add.image(TAKT_X, TAKT_Y, ensureTex(scene, 'dr_takt1', () => drDrumTop(true))).setDepth(depth + 1).setAlpha(0);
    this.hand = scene.add.image(TAKT_X, TAKT_Y, ensureTex(scene, 'dr_hand', drHand)).setDepth(depth + 3).setVisible(false);
    this.head = txt(scene, TAKT_X, TAKT_Y + 1, '', { size: 24, color: '#7a1e1a', origin: [0.5, 0.5], shadow: false }).setDepth(depth + 3);
    this.chipBg = scene.add.rectangle(0, 0, 10, 10, 0xffffff).setOrigin(0, 0).setStrokeStyle(1, 0x1c1226);
    this.chipIcon = scene.add.image(0, 0, ensureTex(scene, 'dr_cmd_spurt', () => drCmdIcon('spurt'))).setOrigin(0, 0.5);
    this.chipText = txt(scene, 0, 0, '', { origin: [0, 0], shadow: false });
    this.chip = scene.add.container(TAKT_X, CHIP_Y, [this.chipBg, this.chipIcon, this.chipText]).setDepth(depth + 4).setScale(CHIP_SCALE).setVisible(false);
  }

  /** Neue Instanz (Aufwärmrunde → Rennen) */
  reset() {
    this.pips = { A: new Map(), B: new Map() };
    this.gleichAt = { A: -Infinity, B: -Infinity };
    this.sparked = -1;
    this.setCmd('', null);
  }

  /** Paddelschlag eines Spielers (am Schlag-Zähler erkannt) – sein Punkt leuchtet in der Farbe der Bewertung */
  stroke(t: Team, id: string, g: DracheGrade | null, now: number) {
    this.pips[t].set(id, { at: now, col: hexNum(g ? DRACHE_GRADE_COLOR[g] : '#fff4d6') });
  }

  /** Ganzer Takt im Gleichschlag */
  gleich(t: Team, now: number) {
    this.gleichAt[t] = now;
  }

  /** Kommando unter der Trommel (leer = keins); `pop` = gerade begonnen */
  setCmd(text: string, kind: TaktCmd | null, pop = false) {
    const key = `${text}|${kind}`;
    if (key === this.chipKey) return;
    this.chipKey = key;
    this.chipOn = !!text && !!kind;
    if (!text || !kind) return void this.chip.setVisible(false);
    const c = CHIP[kind];
    const pad = 3;
    const icon = kind === 'los' ? null : ensureTex(this.scene, `dr_cmd_${kind}`, () => drCmdIcon(kind));
    if (icon) this.chipIcon.setTexture(icon);
    this.chipIcon.setVisible(!!icon);
    const iw = icon ? this.chipIcon.width + 2 : 0;
    this.chipText.setText(text).setColor(c.fg);
    const w = pad + iw + this.chipText.width + pad;
    const h = 8 + 2 * pad;
    this.chipBg.setFillStyle(c.bg).setSize(w, h).setPosition(-w / 2, 0);
    this.chipIcon.setPosition(-w / 2 + pad - 1, h / 2);
    this.chipText.setPosition(-w / 2 + pad + iw, pad);
    this.chip.setVisible(this.shown);
    if (pop) {
      this.scene.tweens.killTweensOf(this.chip);
      this.chip.setScale(CHIP_SCALE * 1.5);
      this.scene.tweens.add({ targets: this.chip, scale: CHIP_SCALE, duration: 260, ease: 'Back.Out' });
    }
  }

  private setShown(v: boolean) {
    if (v === this.shown) return;
    this.shown = v;
    for (const o of [this.g, this.drum, this.lit, this.head]) o.setVisible(v);
    this.chip.setVisible(v && this.chipOn);
    if (!v) this.hand.setVisible(false);
  }

  draw(st: DracheState, now: number) {
    const g = this.g;
    g.clear();
    this.setShown(st.sub !== 'over');
    if (st.sub === 'over') return;
    const X = TAKT_X;
    const Y = TAKT_Y;

    // ---- Schläge rund um jetzt (lokale Zeit = Zeit des Trommeltons)
    let last: DracheBeat | null = null;
    let lastL = -Infinity;
    let near: DracheBeat | null = null;
    let nearD = Infinity;
    for (let k = 0; k < st.beats.length; k++) {
      const b = st.beats[k];
      const L = toLocalPerf(b.at);
      const dt = L - now;
      if (dt <= 0 && b.k !== 'r') {
        last = b;
        lastL = L;
      }
      if (Math.abs(dt) < nearD) {
        nearD = Math.abs(dt);
        near = b;
      }
      // Ring (stumme RUHE-Schläge haben keinen): läuft in einem Takt (= Abstand zum vorigen Schlag) linear von
      // außen auf den Rand zu und liegt im Schlag genau auf ihm
      if (b.k === 'r') continue;
      const prev = st.beats[k - 1];
      const span = prev && prev.i === b.i - 1 ? b.at - prev.at : drPeriod(b.k);
      const p = dt / span;
      if (p > AHEAD || dt < -140) continue;
      const r = RING0 + Math.max(0, p) * SPREAD;
      const a = Math.min(1, (AHEAD - p) / 0.4) * (dt < 0 ? 1 + dt / 140 : 1);
      const lw = 2 + 2 * (1 - Phaser.Math.Clamp(p, 0, 1));
      // dunkler Saum – hebt den Ring vom bunten Himmel ab
      g.lineStyle(lw + 2, 0x120d22, 0.55 * a).strokeCircle(X, Y, r);
      g.lineStyle(lw, b.k === 'f' ? 0xf0973a : 0xffd25e, a).strokeCircle(X, Y, r);
    }

    // ---- RUHE: der Schlag, in dessen Fenster wir gerade sind, ist stumm → Hand hoch, Fell gedimmt
    const rest = st.sub === 'race' && near?.k === 'r';
    this.hand.setVisible(rest).setPosition(X, Y + Math.sin(now / 160) * 1.5);
    this.drum.setTint(rest ? 0x8a90b8 : 0xffffff);

    // ---- Schlag: Fell blitzt, Trommel pulst, Schockring, Funken am Rand
    const since = now - lastL;
    const hit = rest ? 0 : Math.max(0, 1 - since / 200);
    this.drum.setScale(1 + 0.08 * hit);
    this.lit.setScale(1 + 0.08 * hit).setAlpha(hit);
    if (since < 240) {
      const f = since / 240;
      g.lineStyle(2, 0xffffff, 0.9 * (1 - f)).strokeCircle(X, Y, RING0 + 2 + f * 14);
    }
    if (last && last.i > this.sparked && since < 120) {
      this.sparked = last.i;
      const n = last.k === 'f' ? 8 : 6;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + last.i;
        this.juice.burst(X + Math.cos(a) * RING0, Y + Math.sin(a) * RING0, 'spark', 2);
      }
    }

    // ---- Fell: Countdown-Sekunden bzw. LOS
    let head = '';
    if (st.sub === 'countdown') head = String(Math.max(1, Math.ceil((toLocalPerf(st.t0) - now) / 1000)));
    else if (!st.practice && now - toLocalPerf(st.t0) < 650) head = 'LOS';
    if (head !== this.head.text) {
      // LOS: heller Rand um die Buchstaben deckt die Fell-Mitte ab (sonst steht der rote Punkt im O)
      this.head.setText(head).setFontSize(head.length > 1 ? 8 : 24);
      if (head.length > 1) this.head.setStroke('#f6ead0', 4);
      else this.head.setStroke('#000000', 0);
    }

    // ---- Paddler-Punkte je Team (links Gelb, rechts Blau, vorn im Boot = oben), Rahmen bei Gleichschlag
    for (const t of TEAMS) {
      const ids = Object.entries(st.players)
        .filter(([, p]) => p.t === t)
        .sort((a, b) => a[1].seat - b[1].seat);
      if (!ids.length) continue;
      const col = TEAM_INFO[t].colorNum;
      const x = X + (t === 'A' ? -PIP_DX : PIP_DX) - PIP / 2;
      const h = ids.length * PIP_STEP - (PIP_STEP - PIP);
      const y0 = Math.round(Y - h / 2);
      ids.forEach(([id, p], k) => {
        const y = y0 + k * PIP_STEP;
        g.fillStyle(0x120d22, 0.75).fillRect(x - 1, y - 1, PIP + 2, PIP + 2);
        g.fillStyle(col, p.off ? 0.12 : 0.4).fillRect(x, y, PIP, PIP);
        const s = this.pips[t].get(id);
        const f = s ? 1 - (now - s.at) / 450 : 0;
        if (f > 0) g.fillStyle(s!.col, Math.min(1, f * 1.5)).fillRect(x - 1, y - 1, PIP + 2, PIP + 2);
        g.lineStyle(1, col, p.off ? 0.35 : 1).strokeRect(x - 0.5, y - 0.5, PIP + 1, PIP + 1);
      });
      const gf = 1 - (now - this.gleichAt[t]) / 650;
      if (gf > 0) g.lineStyle(2, hexNum(GOLD), gf).strokeRect(x - 4, y0 - 4, PIP + 8, h + 8);
    }
  }
}
