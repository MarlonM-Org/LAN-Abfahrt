/**
 * Große Auftritte auf dem Spielbrett „Gartenfest“ (Party 3.0, Stufe 3 + 4), alle auf der HUD-Kamera:
 * - `BlitzShow`: Blitz-Spiel für alle bzw. Showdown 1 gegen 1 – BEREIT-Karte, 3-2-1, das Spiel live
 *   (Tipp-Sturm: Balken pro Spieler, Stoppuhr: Uhr nur 2 s sichtbar, Schnellziehen: warten → JETZT!), Ergebnis
 * - `standingsCard`: Zwischenstand-Zeremonie nach jeder Runde (Podest mit Cocktails/Münzen, Auf-/Absteiger)
 * - `RankingShow`: großes Finale – Rangliste von hinten (ab Platz 5 zusammen, dann 4 … 1), Konfetti und Fanfare
 */
import Phaser from 'phaser';
import type { BoardBlitz, BoardRanking, BoardStandings } from '../../shared/types';
import { BLITZ_FELD, BLITZ_COINS, BLITZ_SPIELE, SHOWDOWN_COINS, blitzValue } from '../../shared/games';
import { WORLD } from '../../shared/flunky';
import { playerColor } from '../../shared/players';
import * as O from '../art/objects';
import { playerById } from './store';
import { ensurePortrait } from './textures';
import { GOLD, GREEN_INK, INK, RED_INK, ensureTex, fitText, ink, panel, tagName, txt } from './ui';
import type { Juice } from './juice';
import { sfx } from './sfx';
import { spokenName } from './speech';
import { announce, chatter, talk } from './moderator';

const SOFT = '#7a5a3a';
const name = (id: string, max = 10) => tagName(playerById(id)?.name ?? '?').slice(0, max);
const look = (id: string) => playerById(id)?.look;
const COUNT_WORDS = ['', 'Eins', 'Zwei', 'Drei'];

/** Porträt (16 × 15) eines Spielers, unten mittig verankert */
function portrait(scene: Phaser.Scene, id: string, x: number, y: number, scale = 1) {
  const p = playerById(id);
  const img = scene.add.image(x, y, p ? ensurePortrait(scene, p.look) : '__DEFAULT').setOrigin(0.5, 1).setScale(scale);
  if (!p) img.setVisible(false);
  return img;
}

// ------------------------------------------------------------------ Blitz-Spiel / Showdown

export class BlitzShow {
  private key = '';
  private seq = -1;
  private scoresKey = '';
  private lastSec = -1;
  private playAt = 0;
  private goShown = false;
  /** Pro Spieler: Spalte/Porträt mit Balken, Wert, Status */
  private cols = new Map<string, { x: number; bar?: Phaser.GameObjects.Rectangle; val: Phaser.GameObjects.Text; mark: Phaser.GameObjects.Text; img: Phaser.GameObjects.Image }>();
  private big: Phaser.GameObjects.Text | null = null;
  private sub: Phaser.GameObjects.Text | null = null;
  private timeText: Phaser.GameObjects.Text | null = null;
  /** Tipp-Sturm: Höhe des vollen Balkens */
  private barMax = 60;

  constructor(
    private scene: Phaser.Scene,
    private layer: Phaser.GameObjects.Container,
    private juice: Juice,
    /** HUD-Objekte anlegen (CameraRig.hud) */
    private hud: <T>(fn: () => T) => T,
  ) {}

  get open() {
    return this.key !== '';
  }

  render(z: BoardBlitz | null) {
    const key = z ? `${z.seq}-${z.sub}` : '';
    if (key !== this.key) {
      const prevSub = this.key.split('-')[1];
      this.key = key;
      this.layer.removeAll(true);
      this.cols.clear();
      this.big = this.sub = this.timeText = null;
      this.scoresKey = '';
      if (!z) {
        this.seq = -1;
        return;
      }
      const fresh = z.seq !== this.seq;
      this.seq = z.seq;
      this.hud(() => this.build(z, fresh, prevSub));
    }
    if (z) this.update(z);
  }

  /** Jeden Frame: Stoppuhr (nur 2 s sichtbar), Countdown-Piep, Tipp-Restzeit */
  tick(z: BoardBlitz | null) {
    if (!z || !this.key) return;
    if (z.sub === 'play' && z.kind === 'stopp' && this.big && this.playAt) {
      const t = performance.now() - this.playAt;
      if (t < BLITZ_FELD.STOPP_SHOW_MS) this.big.setText(`${(t / 1000).toFixed(2).replace('.', ',')} s`);
      else if (this.big.text !== '?,?? s') {
        this.big.setText('?,?? s');
        this.scene.tweens.add({ targets: this.big, angle: { from: -4, to: 4 }, duration: 260, yoyo: true, repeat: -1 });
        sfx('whoosh', { vol: 0.5 });
      }
    }
  }

  private build(z: BoardBlitz, fresh: boolean, prevSub: string | undefined) {
    const s = this.scene;
    const L = this.layer;
    const info = BLITZ_SPIELE[z.kind];
    const sd = z.mode === 'showdown';
    L.add(s.add.rectangle(0, 0, WORLD.W, WORLD.H, sd ? 0x1a0808 : 0x0a1020, 0.6).setOrigin(0));
    const card = s.add.container(WORLD.W / 2, WORLD.H / 2 + 26);
    card.add(panel(s, -204, -100, 408, 200));
    // Kopf: Blitz bzw. Showdown, Spiel, Ziel
    card.add(ink(s, 0, -92, sd ? '🤠 SHOWDOWN 🤠' : '⚡ BLITZ_FELD-SPIEL ⚡', { color: sd ? '#b0306a' : RED_INK }));
    card.add(ink(s, 0, -80, `${info.icon} ${info.title}`, { size: 16 }));
    const goal = sd ? `${info.goal}  ·  um 1 🍹 (sonst ${SHOWDOWN_COINS} Münzen)` : `${info.goal}  ·  +${BLITZ_COINS.join('/+')}`;
    card.add(fitText(ink(s, 0, -60, goal, { color: SOFT }), 390));
    L.add(card);
    if (fresh && z.sub === 'ready') {
      card.setScale(0.2);
      s.tweens.add({ targets: card, scale: 1, duration: 380, ease: 'Back.Out' });
    }
    if (z.sub === 'ready') return this.buildReady(z, fresh);
    if (z.sub === 'done') return this.buildDone(z);
    this.buildPlay(z, prevSub);
  }

  // ---------------------------------------------------------------- BEREIT

  private buildReady(z: BoardBlitz, fresh: boolean) {
    const s = this.scene;
    const L = this.layer;
    const sd = z.mode === 'showdown';
    if (sd) {
      // Zwei große Porträts mit VS
      const [a, b] = z.ids;
      for (const [id, x] of [[a, 150], [b, 330]] as const) {
        const img = portrait(s, id, x, 200, 4);
        L.add(img);
        L.add(ink(s, x, 204, name(id, 12)));
        const mark = txt(s, x + 30, 128, '✓', { size: 16, color: '#7fd47f' }).setVisible(false);
        L.add(mark);
        this.cols.set(id, { x, val: ink(s, x, 0, ''), mark, img });
        if (fresh) {
          img.setX(x < 240 ? -40 : 520);
          s.tweens.add({ targets: img, x, duration: 420, ease: 'Back.Out' });
        }
      }
      const vs = txt(s, WORLD.W / 2, 150, 'VS', { size: 24, color: '#f07aa8' });
      L.add(vs);
      s.tweens.add({ targets: vs, scale: 1.15, duration: 400, yoyo: true, repeat: -1 });
      this.sub = ink(s, WORLD.W / 2, 236, '', { color: RED_INK });
      L.add(this.sub);
      if (fresh) {
        sfx('whistle', { vol: 0.8 });
        sfx('drumroll', { vol: 0.5, delay: 0.3 });
        announce('showdown', spokenName(playerById(a)?.name), spokenName(playerById(b)?.name));
      }
      return;
    }
    // Blitz für alle: Porträt-Reihe mit Haken
    this.row(z.ids, 176, (id, x, sc) => {
      const img = portrait(s, id, x, 176, sc);
      L.add(img);
      const mark = txt(s, x + 7 * sc, 176 - 16 * sc, '✓', { size: 8, color: '#7fd47f' }).setVisible(false);
      L.add(mark);
      L.add(fitText(ink(s, x, 180, name(id, 7)), Math.max(28, 360 / z.ids.length)));
      this.cols.set(id, { x, val: ink(s, x, 0, ''), mark, img });
    });
    this.sub = ink(s, WORLD.W / 2, 222, '', { color: RED_INK });
    L.add(this.sub);
    if (fresh) {
      this.juice.flash(0xfff4d6, 200);
      sfx('powerup', { vol: 0.8 });
      sfx('drumroll', { vol: 0.5, delay: 0.25 });
      announce('blitz');
    }
  }

  // ---------------------------------------------------------------- Countdown + Spiel

  private buildPlay(z: BoardBlitz, prevSub: string | undefined) {
    const s = this.scene;
    const L = this.layer;
    const sd = z.mode === 'showdown';
    this.goShown = false;
    this.lastSec = -1;
    this.playAt = z.sub === 'play' ? performance.now() : 0;
    this.big = ink(s, WORLD.W / 2, 116, '', { size: 24, color: z.sub === 'count' ? RED_INK : INK });
    L.add(this.big);
    this.timeText = ink(s, 430, 70, '', { origin: [1, 0], color: RED_INK, size: 16 });
    L.add(this.timeText);
    const top = 214;
    const n = z.ids.length;
    if (z.kind === 'tipp') {
      // Balken pro Spieler (Spielerfarbe), Zahl darüber
      this.row(z.ids, top, (id, x, sc0) => {
        const sc = Math.min(2, sc0);
        const w = Math.min(sd ? 40 : 22, Math.floor(340 / n) - 6);
        const foot = top - 16 * sc - 3;
        this.barMax = foot - 130;
        L.add(s.add.rectangle(x, foot, w + 2, this.barMax, 0x3d2414, 0.18).setOrigin(0.5, 1));
        const col = playerColor(playerById(id)?.color ?? 0).num;
        const bar = s.add.rectangle(x, foot, w, 1, col).setOrigin(0.5, 1).setStrokeStyle(1, 0x2d1b12);
        L.add(bar);
        const img = portrait(s, id, x, top, sc);
        L.add(img);
        const val = ink(s, x, foot - 12, '', { color: INK });
        L.add(val);
        L.add(fitText(ink(s, x, top + 3, name(id, 7)), Math.max(28, 360 / n)));
        this.cols.set(id, { x, bar, val, mark: ink(s, x, 0, ''), img });
      });
      this.big.setY(140).setScale(z.sub === 'count' ? 1.6 : 1);
    } else {
      // Stoppuhr / Schnellziehen: große Anzeige, darunter die Porträts mit Status
      this.row(z.ids, top, (id, x, sc) => {
        const img = portrait(s, id, x, top, sd ? 3 : sc);
        L.add(img);
        const mark = ink(s, x, top - (sd ? 52 : 16 * sc) - 12, '', { color: INK });
        L.add(mark);
        L.add(fitText(ink(s, x, top + 3, name(id, 7)), Math.max(28, 360 / n)));
        this.cols.set(id, { x, val: ink(s, x, 0, ''), mark, img });
      });
      this.big.setY(z.kind === 'stopp' ? 120 : 118).setScale(z.sub === 'count' ? 1.6 : 1.2);
    }
    if (z.sub === 'play' && prevSub === 'count') {
      if (z.kind === 'reflex') {
        sfx('tick', { vol: 0.6 });
        talk('Warten …', { interrupt: true });
      } else {
        sfx('go');
        talk('Los!', { interrupt: true, rate: 1.15 });
      }
    }
  }

  private update(z: BoardBlitz) {
    const sd = z.mode === 'showdown';
    if (z.sub === 'ready') {
      const need = z.ids.filter((id) => sd || playerById(id)?.connected !== false);
      for (const [id, c] of this.cols) {
        c.mark.setVisible(z.ready.includes(id));
        c.img.setAlpha(playerById(id)?.connected === false ? 0.45 : 1);
      }
      const missing = need.filter((id) => !z.ready.includes(id));
      this.sub?.setText(missing.length ? `BEREIT am Handy! ${z.ready.length}/${need.length}${missing.length <= 3 ? `  ·  ⏳ ${missing.map((id) => name(id, 8)).join(', ')}` : ''}` : 'Gleich geht’s los!');
      if (this.sub) fitText(this.sub, 380);
      return;
    }
    if (z.sub === 'count') {
      const sec = Math.max(1, Math.ceil(z.endsIn / 1000));
      if (sec !== this.lastSec && this.big) {
        this.lastSec = sec;
        this.big.setText(String(sec)).setScale(2.2);
        this.scene.tweens.add({ targets: this.big, scale: 1.6, duration: 260, ease: 'Back.Out' });
        sfx('countdown');
        talk(COUNT_WORDS[sec] ?? '', { interrupt: true, rate: 1.15 });
      }
      return;
    }
    if (z.sub !== 'play') return;
    if (!this.playAt) this.playAt = performance.now();
    if (z.kind === 'tipp') {
      this.big?.setText('');
      this.timeText?.setText(z.endsIn > 0 ? `⏱ ${Math.ceil(z.endsIn / 1000)}` : 'ZEIT!');
      const max = Math.max(40, ...Object.values(z.scores));
      for (const [id, c] of this.cols) {
        const v = z.scores[id] ?? 0;
        c.bar?.setSize(c.bar.width, Math.max(1, Math.round((v / max) * (this.barMax - 2))));
        c.val.setText(v ? String(v) : '').setY(c.bar ? c.bar.y - c.bar.height - 11 : c.val.y);
      }
      const key = JSON.stringify(z.scores);
      if (key !== this.scoresKey && this.scoresKey) sfx('tick', { vol: 0.25, pitch: 1.4 });
      this.scoresKey = key;
      return;
    }
    if (z.kind === 'reflex') {
      if (!z.go && this.big && !this.goShown) {
        this.big.setText('WARTEN …').setColor(RED_INK);
      }
      if (z.go && !this.goShown) {
        this.goShown = true;
        this.big?.setText('JETZT!').setColor(GREEN_INK).setScale(2);
        if (this.big) this.scene.tweens.add({ targets: this.big, scale: 1.4, duration: 220, ease: 'Back.Out' });
        this.juice.flash(0xffffff, 140);
        sfx('shoot');
        talk('Jetzt!', { interrupt: true, rate: 1.2 });
      }
    }
    // Status pro Spieler: gestoppt / gezogen / Fehlstart (die Stoppuhr-Zeiten bleiben bis zur Auflösung verdeckt)
    const key = JSON.stringify(z.scores);
    if (key === this.scoresKey) return;
    const before = this.scoresKey ? (JSON.parse(this.scoresKey) as Record<string, number>) : {};
    this.scoresKey = key;
    for (const [id, c] of this.cols) {
      const v = z.scores[id];
      if (v === undefined) continue;
      if (z.kind === 'stopp') c.mark.setText('✋');
      else c.mark.setText(v < 0 ? '✗' : `${v}`).setColor(v < 0 ? RED_INK : GREEN_INK);
      if (before[id] === undefined) {
        sfx(v < 0 ? 'error' : 'select', { x: c.x, vol: 0.7 });
        this.scene.tweens.add({ targets: c.img, y: c.img.y - 6, duration: 90, yoyo: true });
      }
    }
  }

  // ---------------------------------------------------------------- Ergebnis

  private buildDone(z: BoardBlitz) {
    const s = this.scene;
    const L = this.layer;
    const places = z.places ?? [];
    if (z.mode === 'showdown') {
      const [a, b] = z.ids;
      const w = z.winner;
      for (const [id, x] of [[a, 150], [b, 330]] as const) {
        const won = id === w;
        const img = portrait(s, id, x, won ? 196 : 190, won ? 4 : 3);
        if (w && !won) img.setAlpha(0.55);
        L.add(img);
        L.add(ink(s, x, 200, name(id, 12), { color: won ? RED_INK : INK }));
        L.add(ink(s, x, 214, blitzValue(z.kind, z.scores[id]), { color: SOFT }));
        if (won) {
          const crown = txt(s, x + 40, 126, '🏆', { size: 16 });
          L.add(crown);
          s.tweens.add({ targets: crown, y: 120, duration: 300, yoyo: true, repeat: -1 });
        }
      }
      L.add(fitText(ink(s, WORLD.W / 2, 236, z.result ?? '', { color: RED_INK }), 390));
      if (w) {
        sfx('fanfare');
        this.juice.burst(w === a ? 150 : 330, 130, 'confetti', 50);
        announce('showdownWin', spokenName(playerById(w)?.name));
      } else {
        sfx('lose');
        announce('tie');
      }
      return;
    }
    // Blitz für alle: Plätze mit Wert und Münzen (bis zu 6 Zeilen)
    const rows: { id: string; place: number }[] = [];
    places.forEach((g, gi) => g.forEach((id) => rows.push({ id, place: gi + 1 })));
    const shown = rows.slice(0, 6);
    shown.forEach((r, i) => {
      const y = 118 + i * 18;
      const x0 = 120;
      L.add(ink(s, x0, y + 2, `${r.place}.`, { origin: [1, 0], color: r.place === 1 ? RED_INK : INK }));
      L.add(portrait(s, r.id, x0 + 14, y + 15, 1));
      L.add(ink(s, x0 + 26, y + 2, name(r.id, 10), { origin: [0, 0] }));
      L.add(ink(s, x0 + 150, y + 2, blitzValue(z.kind, z.scores[r.id]), { origin: [0, 0], color: SOFT }));
      const c = z.coins?.[r.id] ?? 0;
      if (c) L.add(ink(s, x0 + 240, y + 2, `+${c}`, { origin: [0, 0], color: GREEN_INK }));
      if (c) L.add(s.add.image(x0 + 268, y + 7, ensureTex(s, 'coin', O.coinIcon)));
    });
    if (!rows.length) L.add(ink(s, WORLD.W / 2, 150, 'Niemand hat getroffen.', { color: SOFT }));
    if (rows.length > shown.length) L.add(ink(s, WORLD.W / 2, 226, `+${rows.length - shown.length} weitere`, { color: SOFT }));
    const out = z.ids.filter((id) => !rows.some((r) => r.id === id));
    if (out.length && rows.length <= 5) L.add(fitText(ink(s, WORLD.W / 2, 240, `Ohne Wertung: ${out.map((id) => name(id, 8)).join(', ')}`, { color: SOFT }), 390));
    const top = places[0] ?? [];
    if (top.length) {
      sfx('fanfare', { vol: 0.8 });
      this.juice.burst(WORLD.W / 2, 120, 'confetti', 40);
      announce('blitzWin', spokenName(playerById(top[0])?.name));
    } else sfx('lose');
  }

  /** Spieler nebeneinander (Mitte = 240), Größe nach Anzahl */
  private row(ids: string[], _y: number, make: (id: string, x: number, scale: number) => void) {
    const n = ids.length;
    const sc = n <= 2 ? 3 : n <= 8 ? 2 : 1;
    const gap = Math.min(n <= 2 ? 180 : 90, 360 / Math.max(1, n));
    ids.forEach((id, i) => make(id, WORLD.W / 2 + (i - (n - 1) / 2) * gap, sc));
  }
}

// ------------------------------------------------------------------ Zwischenstand nach jeder Runde

/** Podest (Platz 1–3) links, der Rest rechts – mit ▲/▼ für Auf-/Absteiger; alles fährt nacheinander herein */
export function standingsCard(scene: Phaser.Scene, L: Phaser.GameObjects.Container, juice: Juice, st: BoardStandings, maxRounds: number) {
  const s = scene;
  L.add(s.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x1a1008, 0.55).setOrigin(0));
  L.add(panel(s, 30, 62, 420, 200));
  L.add(ink(s, WORLD.W / 2, 68, `~ Zwischenstand nach Runde ${st.round}/${maxRounds} ~`, { color: RED_INK }));
  const arrow = (prev: number | null, place: number) => (prev === null || prev === place ? '' : prev > place ? '▲' : '▼');
  const arrowColor = (prev: number | null, place: number) => (prev !== null && prev > place ? GREEN_INK : RED_INK);
  // Podest: 2 – 1 – 3
  const podium = [
    { place: 2, x: 92, h: 30 },
    { place: 1, x: 150, h: 44 },
    { place: 3, x: 208, h: 20 },
  ];
  const base = 214;
  const cocktailTex = ensureTex(s, 'cocktail', O.cocktail);
  const coinTex = ensureTex(s, 'coin', O.coinIcon);
  podium.forEach((p, k) => {
    const rows = st.rows.filter((r) => r.place === p.place);
    const block = s.add.rectangle(p.x, base, 54, p.h, p.place === 1 ? 0xd9a441 : p.place === 2 ? 0xb8b4a8 : 0xc0763a).setOrigin(0.5, 1).setStrokeStyle(2, 0x2d1b12);
    L.add(block);
    L.add(txt(s, p.x, base - p.h + 4, String(p.place), { size: 16 }));
    block.setScale(1, 0.05);
    s.tweens.add({ targets: block, scaleY: 1, duration: 320, delay: 150 + k * 90, ease: 'Back.Out' });
    rows.slice(0, 3).forEach((r, j) => {
      const n = Math.min(3, rows.length);
      const dx = (j - (n - 1) / 2) * 18;
      const img = portrait(s, r.id, p.x + dx, base - p.h, n > 1 ? 1 : 2);
      L.add(img);
      img.setAlpha(0);
      s.tweens.add({ targets: img, alpha: 1, y: { from: img.y - 30, to: img.y }, duration: 380, delay: 500 + (3 - p.place) * 260, ease: 'Bounce.Out' });
    });
    const r0 = rows[0];
    if (!r0) return;
    const label = rows.length > 1 ? `${rows.length}× gleich` : `${name(r0.id, 8)}`;
    const t = fitText(ink(s, p.x, base + 3, label), 60);
    L.add(t);
    L.add(s.add.image(p.x - 14, base + 20, cocktailTex).setScale(0.6));
    L.add(ink(s, p.x - 6, base + 15, String(r0.cocktails), { origin: [0, 0], color: '#b0306a' }));
    L.add(s.add.image(p.x + 10, base + 19, coinTex));
    L.add(ink(s, p.x + 16, base + 15, String(r0.coins), { origin: [0, 0] }));
  });
  // Ganze Tabelle rechts
  const list = st.rows;
  const perRow = 14;
  const x0 = 252;
  list.slice(0, 12).forEach((r, i) => {
    const y = 84 + i * perRow;
    const t = s.add.container(x0, y);
    t.add(ink(s, 10, 2, `${r.place}.`, { origin: [1, 0], color: r.place === 1 ? RED_INK : INK }));
    t.add(portrait(s, r.id, 22, 14, 0.8));
    t.add(fitText(ink(s, 32, 2, name(r.id, 9), { origin: [0, 0] }), 84));
    const a = arrow(r.prev, r.place);
    if (a) t.add(ink(s, 120, 2, a, { origin: [0, 0], color: arrowColor(r.prev, r.place) }));
    t.add(s.add.image(140, 7, cocktailTex).setScale(0.5));
    t.add(ink(s, 147, 2, String(r.cocktails), { origin: [0, 0], color: '#b0306a' }));
    t.add(s.add.image(166, 7, coinTex));
    t.add(ink(s, 173, 2, String(r.coins), { origin: [0, 0] }));
    L.add(t);
    t.setAlpha(0).setX(x0 + 30);
    s.tweens.add({ targets: t, alpha: 1, x: x0, duration: 260, delay: 200 + i * 70, ease: 'Quad.Out' });
  });
  sfx('drumroll', { vol: 0.6 });
  s.time.delayedCall(1050, () => {
    sfx('fanfare', { vol: 0.7 });
    juice.burst(150, 160, 'confetti', 30);
  });
  const lead = st.rows.filter((r) => r.place === 1);
  if (lead.length === 1) announce('lead', spokenName(playerById(lead[0].id)?.name));
  else talk(`Gleichstand an der Spitze!`);
  const climber = [...st.rows].filter((r) => r.prev !== null && r.prev - r.place >= 2).sort((a, b) => b.prev! - b.place - (a.prev! - a.place))[0];
  if (climber) s.time.delayedCall(2600, () => chatter('climb', spokenName(playerById(climber.id)?.name), '', 1));
}

// ------------------------------------------------------------------ Großes Finale: Rangliste von hinten

export class RankingShow {
  private shown = -1;

  constructor(
    private scene: Phaser.Scene,
    private layer: Phaser.GameObjects.Container,
    private juice: Juice,
    private hud: <T>(fn: () => T) => T,
  ) {}

  reset() {
    this.shown = -1;
    this.layer.removeAll(true);
  }

  render(r: BoardRanking | null) {
    if (!r) {
      if (this.shown >= 0) this.reset();
      return;
    }
    if (this.shown < 0) {
      this.shown = 0;
      this.hud(() => this.frame());
      announce('finale');
      sfx('drumroll', { vol: 0.7 });
    }
    while (this.shown < r.shown) {
      this.shown += 1;
      const step = r.steps[this.shown - 1];
      this.hud(() => this.reveal(r, step));
    }
  }

  private frame() {
    const s = this.scene;
    const L = this.layer;
    L.add(s.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x0a0818, 0.72).setOrigin(0));
    L.add(panel(s, 60, 60, 360, 204));
    L.add(ink(s, WORLD.W / 2, 68, '~ RANGLISTE ~', { size: 16, color: '#c98a10' }));
    // Leere Plätze 1–4 (Fragezeichen), werden von hinten aufgedeckt
    for (let p = 1; p <= 4; p++) {
      const y = this.rowY(p);
      L.add(ink(s, 112, y + (p === 1 ? 8 : 2), `${p}.`, { origin: [1, 0], size: p === 1 ? 16 : 8, color: p === 1 ? RED_INK : INK }).setName(`num-${p}`));
      L.add(ink(s, 120, y + (p === 1 ? 8 : 2), '? ? ?', { origin: [0, 0], color: SOFT }).setName(`q-${p}`));
    }
  }

  private rowY(place: number) {
    return place === 1 ? 88 : 124 + (place - 2) * 24;
  }

  private reveal(r: BoardRanking, step: string[]) {
    const s = this.scene;
    const L = this.layer;
    const place = r.rows.find((x) => x.id === step[0])?.place ?? 0;
    const cocktailTex = ensureTex(s, 'cocktail', O.cocktail);
    const coinTex = ensureTex(s, 'coin', O.coinIcon);
    if (place > 4) {
      // Alle ab Platz 5 auf einmal (kompakt)
      const line = step
        .map((id) => `${r.rows.find((x) => x.id === id)?.place}. ${name(id, 7)}`)
        .reverse()
        .join('  ');
      const t = ink(s, WORLD.W / 2, 200, line, { color: SOFT, wrap: 330 });
      fitText(t, 330);
      L.add(t);
      t.setAlpha(0);
      s.tweens.add({ targets: t, alpha: 1, duration: 300 });
      sfx('pop', { vol: 0.7 });
      return;
    }
    (L.getByName(`q-${place}`) as Phaser.GameObjects.Text | null)?.setVisible(false);
    const y = this.rowY(place);
    const big = place === 1;
    const row = s.add.container(0, 0);
    step.slice(0, 4).forEach((id, j) => {
      const x = 120 + j * (big ? 70 : 64);
      const img = portrait(s, id, x + (big ? 12 : 8), y + (big ? 30 : 20), big ? 2 : 1.5);
      row.add(img);
      row.add(fitText(ink(s, x + (big ? 28 : 20), y + (big ? 6 : 2), name(id, 9), { origin: [0, 0], size: big ? 8 : 8, color: big ? RED_INK : INK }), big ? 90 : 60));
    });
    const r0 = r.rows.find((x) => x.id === step[0])!;
    const sx = big ? 330 : 330;
    row.add(s.add.image(sx, y + (big ? 14 : 7), cocktailTex).setScale(big ? 0.9 : 0.6));
    row.add(ink(s, sx + 9, y + (big ? 8 : 2), String(r0.cocktails), { origin: [0, 0], color: '#b0306a' }));
    row.add(s.add.image(sx + 34, y + (big ? 13 : 7), coinTex));
    row.add(ink(s, sx + 41, y + (big ? 8 : 2), String(r0.coins), { origin: [0, 0] }));
    L.add(row);
    row.setX(220).setAlpha(0);
    s.tweens.add({ targets: row, x: 0, alpha: 1, duration: big ? 520 : 320, ease: 'Back.Out' });
    if (big) {
      const crown = txt(s, 132, y - 10, '👑', { size: 16 });
      L.add(crown);
      s.tweens.add({ targets: crown, y: y - 14, duration: 380, yoyo: true, repeat: -1 });
      sfx('fanfare');
      sfx('cheer', { vol: 0.8, delay: 0.25 });
      this.juice.flash(0xfff4d6, 160);
      for (let k = 0; k < 4; k++) s.time.delayedCall(k * 350, () => this.juice.burst(140 + k * 70, 90, 'confetti', 40));
      const champ = txt(s, WORLD.W / 2, 226, step.length > 1 ? 'CHAMPIONS!' : 'PARTY-CHAMPION!', { size: 16, color: GOLD });
      L.add(champ);
      champ.setScale(2.2);
      s.tweens.add({ targets: champ, scale: 1, duration: 420, ease: 'Back.Out' });
      s.tweens.add({ targets: champ, angle: { from: -3, to: 3 }, duration: 500, yoyo: true, repeat: -1, delay: 420 });
      announce('champion', step.map((id) => spokenName(playerById(id)?.name)).join(' und '));
    } else {
      sfx('drumroll', { vol: 0.4 });
      sfx('pop', { delay: 0.15 });
      talk(`Platz ${place}: ${step.map((id) => spokenName(playerById(id)?.name)).join(' und ')}`);
    }
  }
}
