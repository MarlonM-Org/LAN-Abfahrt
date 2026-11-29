import Phaser from 'phaser';
import type { ParcoursGain, ParcoursState } from '../../shared/types';
import { GAIN_KINDS, type GainKind, PARCOURS as P, gainTotal, parcoursMap } from '../../shared/parcours';
import { Pix } from '../art/pix';
import { C } from '../art/palette';
import { playerById } from './store';
import { ensurePortrait } from './textures';
import { INK, RED_INK, ensureTex, fitText, ink, panel, tagName, txt } from './ui';
import type { Juice } from './juice';
import { sfx } from './sfx';

/**
 * Punkte-Tabelle des Fallen-Parcours (wie bei Ultimate Chicken Horse): pro Spieler eine Zeile mit Porträt,
 * Name und einem Balken bis zur Ziel-Punktzahl (Zielflagge rechts). Jede Punktart hat ihre Farbe und ein
 * kleines Symbol; die Punkte dieser Runde wachsen nach Art nacheinander an den bisherigen Balken an –
 * wer über die Ziellinie kommt, bekommt Konfetti. Die Zahl steht nur klein daneben.
 */

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const ZERO: ParcoursGain = { goal: 0, first: 0, traps: 0 };
/** Zeitplan der Animation (ms nach dem Einblenden) */
const T_START = 650;
const T_KIND = 700;
const T_GROW = 420;

/** Symbole (7 × 7) für die Punktarten: Zielfahne, Siegerkrone, Stachel-Falle */
const ICONS: Record<GainKind, string[]> = {
  goal: ['x......', 'xwbwb..', 'xbwbw..', 'xwbwb..', 'x......', 'x......', 'x......'],
  first: ['.......', 'x..x..x', 'xx.x.xx', 'xxxxxxx', 'xxxxxxx', '.......', '.......'],
  traps: ['...x...', '.x.x.x.', '..xxx..', 'xxxxxxx', '..xxx..', '.x.x.x.', '...x...'],
};

function iconPix(kind: GainKind, color: string): Pix {
  const p = new Pix(9, 9);
  p.map(1, 1, ICONS[kind], { x: color, w: C.white, b: C.outline });
  return p;
}

/** Krone für den Führenden (mit Kontur – auf Pergament gut zu sehen) */
function crownPix(): Pix {
  const p = new Pix(11, 9);
  p.map(1, 1, ['x..x..x', 'xx.x.xx', 'xxxxxxx', 'xrxxxrx', 'xxxxxxx'], { x: C.gold, r: C.red });
  p.outline(C.outline);
  return p;
}

/** Kleine Zielflagge für die Ziellinie */
function flagPix(): Pix {
  const p = new Pix(12, 14);
  p.vline(1, 0, 14, C.outline).vline(2, 0, 14, C.stoneLight);
  for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) p.px(3 + i, 1 + j, (Math.floor(i / 3) + Math.floor(j / 3)) % 2 ? C.white : C.outline);
  return p;
}

interface Row {
  id: string;
  y: number;
  before: number;
  after: number;
  gain: ParcoursGain;
  total: Phaser.GameObjects.Text;
  plus: Phaser.GameObjects.Text;
  crown: Phaser.GameObjects.Image;
  /** Wo endet der Balken gerade (x)? */
  end: number;
}

export class ParcoursBoard {
  readonly root: Phaser.GameObjects.Container;
  private rows: Row[] = [];
  private header!: Phaser.GameObjects.Text;
  private lineX = 0;
  private unit = 1;
  private barH = 10;
  private timers: Phaser.Time.TimerEvent[] = [];
  /** „Zu leicht/zu schwer“-Stempel (verschwindet beim Endstand) */
  private stamped: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private scene: Phaser.Scene,
    private juice: Juice,
    depth: number,
  ) {
    this.root = scene.add.container(0, 0).setDepth(depth);
  }

  clear() {
    for (const t of this.timers) t.remove(false);
    this.timers = [];
    this.scene.tweens.killTweensOf(this.root.list);
    this.root.removeAll(true);
    this.rows = [];
    this.stamped = [];
  }

  /**
   * Tabelle für die Wertung (`animate`: Punkte dieser Runde wachsen an) bzw. den Endstand (ohne Animation,
   * Sieger mit Krone). Reihenfolge der Zeilen bleibt über das Spiel gleich – man findet sich schneller.
   */
  show(st: ParcoursState, animate: boolean) {
    this.clear();
    const s = this.scene;
    const ids = Object.keys(st.points);
    const n = Math.max(1, ids.length);
    const rowH = Phaser.Math.Clamp(Math.floor(188 / n), 15, 22);
    this.barH = Math.max(9, rowH - 7);
    const hTot = 30 + n * rowH + 24;
    const pw = 448;
    const ph = Math.ceil(hTot / 2) * 2;
    const px = 16;
    const py = Math.max(28, Math.round(148 - ph / 2));
    this.root.add(panel(s, px, py, pw, ph));
    const hist = (id: string) => st.history[id] ?? [];
    const now = (id: string) => (animate ? (st.last?.gains[id] ?? ZERO) : ZERO);
    const totalAfter = (id: string) => hist(id).reduce((a, g) => a + gainTotal(g), 0);
    const units = Math.max(st.target, ...ids.map(totalAfter));
    const x0 = px + 100;
    const trackW = pw - 100 - 54;
    this.unit = trackW / units;
    this.lineX = Math.round(x0 + st.target * this.unit);

    // Kopf: Runde/Endstand, Karte, Ziellinie mit Flagge und Zielpunktzahl
    const over = st.sub === 'over';
    const title = over ? 'ENDSTAND' : `RUNDE ${st.round}/${st.rounds}`;
    this.header = ink(s, px + 12, py + 10, title, { origin: [0, 0], color: over ? RED_INK : INK });
    this.root.add(this.header);
    this.root.add(ink(s, px + 12, py + 21, parcoursMap(st.map).name.toUpperCase(), { origin: [0, 0], color: '#7a5a3a' }).setScale(0.75));
    this.root.add(s.add.image(this.lineX - 1, py + 9, ensureTex(s, 'pcb_flag', flagPix)).setOrigin(0, 0));
    this.root.add(ink(s, this.lineX - 3, py + 12, `${st.target}`, { origin: [1, 0], color: INK }));

    const top = py + 30;
    // Ziellinie (Schachbrett) über alle Zeilen
    const lineH = n * rowH;
    for (let j = 0; j < lineH; j += 3) {
      this.root.add(s.add.rectangle(this.lineX, top + j, 2, 3, j % 6 ? 0xffffff : 0x2d1b12).setOrigin(0, 0));
      this.root.add(s.add.rectangle(this.lineX + 2, top + j, 2, 3, j % 6 ? 0x2d1b12 : 0xffffff).setOrigin(0, 0));
    }

    ids.forEach((id, i) => {
      const y = top + i * rowH + rowH / 2;
      const pl = playerById(id);
      const color = P.COLORS[st.colors[id] ?? 0];
      if (i % 2 === 0) this.root.add(s.add.rectangle(px + 7, y, pw - 14, rowH, 0xe6c88a, 0.35).setOrigin(0, 0.5));
      this.root.add(s.add.rectangle(px + 10, y, 3, rowH - 3, color));
      if (pl) this.root.add(s.add.image(px + 15, y, ensurePortrait(s, pl.look)).setOrigin(0, 0.5));
      const name = ink(s, px + 34, y - 4, tagName(pl?.name ?? '?'), { origin: [0, 0] });
      fitText(name, 60);
      this.root.add(name);
      // Leere Bahn
      this.root.add(s.add.rectangle(x0, y, trackW, this.barH, 0x5e3518, 0.18).setOrigin(0, 0.5).setStrokeStyle(1, 0x8d5629, 0.5));
      // Bisherige Runden (bei der Wertung: alle vor dieser; beim Endstand: alle)
      const old = animate ? hist(id).slice(0, -1) : hist(id);
      let x = x0;
      for (const g of old) {
        for (const k of GAIN_KINDS) {
          if (!g[k.key]) continue;
          x = this.segment(x, y, g[k.key], k.key, false);
        }
      }
      const before = old.reduce((a, g) => a + gainTotal(g), 0);
      const gain = now(id);
      const after = before + gainTotal(gain);
      const total = ink(s, px + pw - 12, y - 4, `${before}`, { origin: [1, 0] });
      const plus = ink(s, px + pw - 30, y - 4, '', { origin: [1, 0], color: '#2f7d32' }).setScale(0.75);
      const crown = s.add.image(px + 34 + Math.min(60, name.displayWidth) + 2, y - 1, ensureTex(s, 'pcb_crown', crownPix)).setOrigin(0, 0.5).setVisible(false);
      this.root.add([total, plus, crown]);
      this.rows.push({ id, y, before, after, gain, total, plus, crown, end: x });
      if (!animate && before >= st.target) crown.setVisible(true);
    });

    // Legende
    const ly = py + ph - 16;
    let lx = px + 14;
    for (const k of GAIN_KINDS) {
      this.root.add(s.add.rectangle(lx, ly + 4, 12, 9, k.color).setOrigin(0, 0.5).setStrokeStyle(1, 0x2d1b12));
      this.root.add(s.add.image(lx + 6, ly + 4, ensureTex(s, `pcb_${k.key}`, () => iconPix(k.key, '#2d1b12'))));
      const t = ink(s, lx + 15, ly + 1, `${k.label} ${k.pts}`, { origin: [0, 0] }).setScale(0.75);
      this.root.add(t);
      lx += 15 + t.displayWidth + 12;
    }
    this.root.add(ink(s, px + pw - 12, ly + 1, 'nur wenn nicht alle/keiner ankommen', { origin: [1, 0], color: '#7a5a3a' }).setScale(0.6));

    // Einblenden
    this.root.setAlpha(0);
    s.tweens.add({ targets: this.root, alpha: 1, duration: 220 });
    if (over) this.crownWinners(st);
    if (!animate || !st.last) return;
    if (st.last.verdict !== 'ok') return this.later(T_START, () => this.stamp(st.last!.verdict === 'easy'));
    GAIN_KINDS.forEach((k, ki) => this.later(T_START + ki * T_KIND, () => this.grow(k.key, ki, st.target)));
    this.later(T_START + GAIN_KINDS.length * T_KIND, () => {
      const best = Math.max(...this.rows.map((r) => r.after));
      for (const r of this.rows) if (r.after === best && best > 0) r.crown.setVisible(true);
    });
  }

  /** Endstand: Kopf umschalten, Sieger mit Krone (Tabelle bleibt stehen) */
  final(st: ParcoursState) {
    if (!this.rows.length) return this.show(st, false);
    if (this.stamped.length) this.scene.tweens.add({ targets: this.stamped, alpha: 0, duration: 300 });
    this.header.setText('ENDSTAND').setColor(RED_INK);
    this.crownWinners(st);
  }

  private crownWinners(st: ParcoursState) {
    const best = Math.max(0, ...Object.values(st.points));
    for (const r of this.rows) r.crown.setVisible(best > 0 && st.points[r.id] === best);
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(this.scene.time.delayedCall(ms, fn));
  }

  /** Ein Segment zeichnen; `grow` = von 0 auf volle Breite anwachsen. Liefert das neue Balkenende. */
  private segment(x: number, y: number, pts: number, kind: GainKind, grow: boolean, delay = 0): number {
    const s = this.scene;
    const k = GAIN_KINDS.find((g) => g.key === kind)!;
    const w = Math.max(2, Math.round(pts * this.unit));
    const old = !grow;
    const rect = s.add.rectangle(x, y, w - 1, this.barH, old ? Phaser.Display.Color.ValueToColor(k.color).darken(12).color : k.color).setOrigin(0, 0.5);
    const shine = s.add.rectangle(x, y - this.barH / 2 + 1, w - 1, 1, 0xffffff, old ? 0.25 : 0.6).setOrigin(0, 0.5);
    const sep = s.add.rectangle(x + w - 1, y, 1, this.barH, 0x2d1b12, 0.8).setOrigin(0, 0.5);
    const parts: Phaser.GameObjects.GameObject[] = [rect, shine, sep];
    let icon: Phaser.GameObjects.Image | null = null;
    if (w >= 11 && this.barH >= 9) {
      icon = s.add.image(x + w / 2, y, ensureTex(s, `pcb_${kind}`, () => iconPix(kind, '#2d1b12'))).setAlpha(old ? 0.75 : 1);
      parts.push(icon);
    }
    this.root.add(parts);
    if (grow) {
      rect.setScale(0, 1);
      shine.setScale(0, 1);
      sep.setAlpha(0);
      icon?.setScale(0);
      s.tweens.add({ targets: [rect, shine], scaleX: 1, duration: T_GROW, delay, ease: 'Quad.out' });
      s.tweens.add({ targets: sep, alpha: 0.8, duration: 80, delay: delay + T_GROW });
      if (icon) s.tweens.add({ targets: icon, scale: 1, duration: 200, delay: delay + T_GROW - 60, ease: 'Back.out' });
    }
    return x + w;
  }

  /** Alle Segmente einer Punktart wachsen (Zeilen leicht versetzt), mit Ton und Konfetti an der Ziellinie */
  private grow(kind: GainKind, ki: number, target: number) {
    let any = false;
    this.rows.forEach((r, i) => {
      const pts = r.gain[kind];
      if (!pts) return;
      any = true;
      const delay = i * 45;
      const was = r.before + GAIN_KINDS.slice(0, ki).reduce((a, k) => a + r.gain[k.key], 0);
      const now = was + pts;
      r.end = this.segment(r.end, r.y, pts, kind, true, delay);
      this.later(delay + T_GROW, () => {
        r.total.setText(`${now}`);
        this.scene.tweens.add({ targets: r.total, scale: { from: 1.35, to: 1 }, duration: 220 });
        const sum = now - r.before;
        r.plus.setText(`+${sum}`);
        if (was < target && now >= target) {
          // Über die Ziellinie!
          this.juice.burst(this.lineX, r.y, 'confetti', 34);
          this.juice.burst(r.end, r.y, 'spark', 10);
          sfx('fanfare', { x: this.lineX, vol: 0.8 });
          const glow = this.scene.add.rectangle(24, r.y, 432, this.barH + 4, 0xffd25e, 0.55).setOrigin(0, 0.5);
          this.root.addAt(glow, 1);
          this.scene.tweens.add({ targets: glow, alpha: 0.15, duration: 500, yoyo: true, repeat: 2 });
        }
      });
    });
    if (!any) return;
    sfx(kind === 'traps' ? 'bonk' : 'coin', { pitch: 0.9 + ki * 0.18, vol: 0.8 });
    this.later(T_GROW + 60, () => sfx('tick', { pitch: 1 + ki * 0.2, vol: 0.6 }));
  }

  /** Zu leicht / zu schwer: Stempel quer über die Tabelle, keine Punkte */
  private stamp(easy: boolean) {
    const s = this.scene;
    const cy = this.rows.length ? (this.rows[0].y + this.rows[this.rows.length - 1].y) / 2 : 135;
    const box = s.add.rectangle(240, cy, 300, 46, 0xfff4d6, 0.92).setStrokeStyle(3, 0xa8342a).setAngle(-6);
    const t1 = txt(s, 240, cy - 14, easy ? 'ZU LEICHT!' : 'ZU SCHWER!', { size: 16, color: hex(0xa8342a), shadow: false }).setAngle(-6);
    const t2 = ink(s, 240, cy + 6, easy ? 'Alle im Ziel – keine Punkte' : 'Keiner im Ziel – keine Punkte', { color: RED_INK }).setAngle(-6);
    this.root.add([box, t1, t2]);
    this.stamped = [box, t1, t2];
    for (const o of [box, t1, t2]) {
      o.setScale(2.2).setAlpha(0);
      s.tweens.add({ targets: o, scale: 1, alpha: 1, duration: 260, ease: 'Back.out' });
    }
    this.later(200, () => {
      this.juice.shake(1);
      sfx(easy ? 'error' : 'lose', { vol: 0.8 });
    });
  }
}
