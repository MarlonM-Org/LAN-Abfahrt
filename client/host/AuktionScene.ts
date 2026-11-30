import Phaser from 'phaser';
import type { GameState, Look, PlayerPublic } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { AUKTION, type AuktionArt, type AuktionItem, type AuktionState, VERDICT_TEXT, type AuktionVerdict, euro, serieById, setBonus } from '../../shared/auktion';
import { HOF, TABLES, bulbPix, hammerPix, itemPix, lupePix, paddlePix, paintHof, podestPix, pultPix, signPix } from '../art/auktion';
import { bus, getState, playerById } from './store';
import { type Figure, ensurePortrait, figure } from './textures';
import { GOLD, GREEN_INK, INK, RED_INK, background, ensureTex, fitText, ink, nameTag, panel, tagName, txt } from './ui';
import { pcol } from './playerColor';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

/** Füße der Bieterreihe */
const ROW_Y = 230;
/** Auktionator Theo: Schnauzer, weiße Haare, dunkles Sakko mit Fliege */
const THEO: Look = { skin: 1, hair: 5, hairStyle: 0, shirt: 8, beard: 3, jewel: 5, outfit: 5 };
/** Gutachterin Dr. Lupe: rote Haare im Dutt, heller Kittel, Monokel */
const LUPE: Look = { skin: 0, hair: 4, hairStyle: 4, shirt: 7, beard: 0, eyes: 1 };
/** Stempel der Gutachterin: vorn aufs Podest (verdeckt das Fundstück nicht) */
const STAMP_Y = HOF.PED_Y + 17;
/** Hammer in Ruhe (Kopf oben) bzw. beim Zuschlag (Kopf unten, Grad im Uhrzeigersinn) */
const HAMMER_UP = 35;
const HAMMER_DOWN = -12;
/** Farben der Lichterkette */
const BULBS = ['#fff1b0', '#ff8a7a', '#ffd25e', '#9ee08a', '#9ec8ff', '#ffb36b'];

const VERDICT_STYLE: Record<AuktionVerdict, { fill: number; stroke: number; color: string }> = {
  schatz: { fill: 0xc98a10, stroke: 0xfff1b0, color: '#fff8d8' },
  fake: { fill: 0xa8342a, stroke: 0xffd25e, color: GOLD },
  plunder: { fill: 0x6b4a2a, stroke: 0xd8b98a, color: '#ffe8c8' },
  solide: { fill: 0x2d64a8, stroke: 0xbfdcff, color: '#eef6ff' },
  serie: { fill: 0x2f7d72, stroke: 0xb8f0e0, color: '#eafff8' },
};

const itemTex = (scene: Phaser.Scene, art: AuktionArt) => ensureTex(scene, `ak_item_${art}`, () => itemPix(art));

/** Flohmarkt-Auktion: Hinterhof-Trödelmarkt am Abend – Podest, Pult mit Hammer, Bieterreihe mit Bieterkarten */
export class AuktionScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private juice!: Juice;
  private hammer!: Phaser.GameObjects.Image;
  private theo!: Figure;
  private lupe!: Phaser.GameObjects.Container;
  private stateKey = '';
  private phaseKey = '';
  private spoken = '';
  private bidSeen = new Set<string>();
  /** Verzögerte Effekte der aktuellen Phase (beim Neuzeichnen abbrechen) */
  private calls: Phaser.Time.TimerEvent[] = [];

  constructor() {
    super('auktion');
  }

  create() {
    this.stateKey = '';
    this.phaseKey = '';
    this.spoken = '';
    this.bidSeen = new Set();
    this.calls = [];
    this.juice = new Juice(this, { depth: 900 });
    background(this, 'auktion', WORLD.W, WORLD.H, paintHof);
    this.stringLights();
    // Pappschild über der Toreinfahrt
    const sign = this.add.container(30, 92).setDepth(-900).setAngle(-3);
    sign.add(this.add.image(0, 0, ensureTex(this, 'ak_sign', () => signPix(58, 16))));
    sign.add(ink(this, 0, -4, 'TRÖDEL', { color: RED_INK }));
    this.tweens.add({ targets: sign, angle: -1, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    // Lichtkegel aufs Podest
    const cone = this.add.triangle(0, 0, HOF.PED_X, 20, HOF.PED_X - 46, HOF.PED_Y + 4, HOF.PED_X + 46, HOF.PED_Y + 4, 0xfff1b0, 0.09).setOrigin(0, 0).setDepth(-600);
    this.tweens.add({ targets: cone, alpha: 0.05, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.add.image(HOF.PED_X, HOF.PED_Y, ensureTex(this, 'ak_podest', podestPix)).setOrigin(0.5, 0).setDepth(-500);
    // Auktionator hinter dem Pult, Hammer in der Hand
    this.theo = figure(this, THEO, HOF.PULT_X + 4, 152, 2).setDepth(-460);
    this.add.image(HOF.PULT_X, HOF.PULT_Y, ensureTex(this, 'ak_pult', pultPix)).setOrigin(0.5, 1).setDepth(-450);
    this.hammer = this.add.image(HOF.PULT_X - 6, 116, ensureTex(this, 'ak_hammer', hammerPix)).setOrigin(1, 0.5).setAngle(HAMMER_UP).setDepth(-440);
    // Gutachterin (kommt nur zum Urteil und zur Show)
    this.lupe = this.add.container(-40, 168).setDepth(-300);
    this.lupe.add(figure(this, LUPE, 0, 0, 2));
    this.lupe.add(this.add.image(14, -30, ensureTex(this, 'ak_lupe', lupePix)).setScale(1.5));
    this.layer = this.add.container(0, 0).setDepth(500);

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off('state', onState);
      this.clearCalls();
      this.layer.removeAll(true);
    });
    const s = getState();
    if (s) this.render(s);
  }

  /** Lichterkette in drei Bögen quer über den Hof, Birnen flackern leicht */
  private stringLights() {
    const g = this.add.graphics().setDepth(-800);
    const strands: [number, number, number, number, number][] = [
      [0, 24, 480, 30, 26],
      [0, 64, 240, 22, 18],
      [240, 22, 480, 66, 20],
    ];
    let k = 0;
    for (const [x0, y0, x1, y1, sag] of strands) {
      const at = (t: number) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag });
      g.lineStyle(1, 0x1a1420, 1);
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const p = at(i / 40);
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      }
      g.strokePath();
      const n = Math.round(Math.abs(x1 - x0) / 22);
      for (let i = 1; i < n; i++) {
        const p = at(i / n);
        const col = BULBS[k++ % BULBS.length];
        const glow = this.add.circle(p.x, p.y + 4, 6, Phaser.Display.Color.HexStringToColor(col).color, 0.18).setDepth(-790);
        this.add.image(p.x, p.y + 1, ensureTex(this, `ak_bulb_${col}`, () => bulbPix(col))).setOrigin(0.5, 0).setDepth(-785);
        this.tweens.add({ targets: glow, alpha: 0.06, duration: 700 + ((k * 137) % 900), yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: (k * 211) % 800 });
      }
    }
  }

  private later(ms: number, fn: () => void) {
    this.calls.push(this.time.delayedCall(ms, fn));
  }

  private clearCalls() {
    for (const c of this.calls) c.remove(false);
    this.calls = [];
  }

  // ---------------------------------------------------------------- Zeichnen

  private render(s: GameState) {
    if (s.mini?.kind !== 'auktion') return;
    const st = s.mini.state;
    const pKey = `${st.sub}-${st.round}-${st.shown}`;
    const fresh = pKey !== this.phaseKey;
    const key = JSON.stringify([pKey, st.bidDone, s.players.map((p) => [p.id, p.connected, p.name])]);
    if (key === this.stateKey) return;
    this.stateKey = key;
    if (fresh) {
      this.phaseKey = pKey;
      this.clearCalls();
      this.tweens.killTweensOf(this.hammer);
      this.hammer.setAngle(HAMMER_UP);
      this.theo.play('idle');
    }
    this.layer.removeAll(true);
    // Wer seit dem letzten Bild neu geboten hat (dessen Karte springt hoch)
    const newBids = st.sub === 'bid' && !fresh ? st.bidDone.filter((id) => !this.bidSeen.has(id)) : [];
    this.sounds(st, fresh);
    if (st.sub === 'bid' || st.sub === 'sold') this.renderAuction(st, fresh, newBids);
    else if (st.sub === 'appraise') this.renderShow(st, fresh);
    else if (st.sub === 'final') this.renderFinal(st, fresh);
    else {
      this.lupeTo(-40, false);
      this.layer.add(panel(this, 120, 100, 240, 50));
      this.layer.add(ink(this, WORLD.W / 2, 112, 'Die Auktion ist vorbei!', { color: RED_INK }));
      this.layer.add(ink(this, WORLD.W / 2, 130, 'Gleich gibt’s die Auswertung ...'));
    }
  }

  /** Ansagen und Töne beim Phasenwechsel bzw. bei neuen Geboten */
  private sounds(st: AuktionState, fresh: boolean) {
    if (st.sub === 'bid') {
      if (fresh) {
        this.bidSeen = new Set(st.bidDone);
        const it = st.items[st.round - 1];
        sfx('select');
        sfx('whoosh', { delay: 0.1, vol: 0.5 });
        this.sayOnce(`b-${st.round}`, `${st.round === 1 ? 'Willkommen auf dem Trödelmarkt! ' : ''}${st.round === st.rounds ? 'Letztes Stück: ' : ''}${it.name}${it.set ? `, Teil ${it.piece} von ${AUKTION.SET_SIZE}` : ''}. Wer bietet?`);
      } else {
        const fresh2 = st.bidDone.filter((id) => !this.bidSeen.has(id));
        if (fresh2.length) sfx('tick', { pitch: 1.2 + st.bidDone.length * 0.06, vol: 0.7 });
        for (const id of fresh2) this.bidSeen.add(id);
      }
    }
    if (st.sub === 'final' && fresh) sfx('fanfare');
  }

  private sayOnce(key: string, text: string) {
    if (this.spoken === key) return;
    this.spoken = key;
    say(text);
  }

  // ---------------------------------------------------------------- Kopfzeile

  private header(line1: string, line2: string, color = RED_INK) {
    this.layer.add(panel(this, 12, 4, 456, 40));
    this.layer.add(ink(this, WORLD.W / 2, 10, line1, { color }));
    this.layer.add(fitText(ink(this, WORLD.W / 2, 22, line2, { size: 16 }), 440).setOrigin(0.5, 0));
  }

  private itemLine(st: AuktionState, it: AuktionItem) {
    const serie = serieById(it.set);
    const base = `FUNDSTÜCK ${st.round}/${st.rounds}`;
    return serie ? `${base} · SERIE ${serie.short.toUpperCase()} ${it.piece}/${AUKTION.SET_SIZE} · 2 = +${setBonus(2)} €, 3 = +${setBonus(3)} €` : base;
  }

  // ---------------------------------------------------------------- Bieterreihe

  private slots(n: number) {
    const spacing = Math.min(58, 452 / Math.max(1, n));
    return Array.from({ length: n }, (_, i) => Math.round(WORLD.W / 2 + (i - (n - 1) / 2) * spacing));
  }

  /** Figuren, Namen, Kasse (bzw. Wert in der Show) und die ersteigerten Stücke als Mini-Bilder */
  private renderRow(st: AuktionState, label: (id: string) => string, dim: (p: PlayerPublic) => boolean) {
    const xs = this.slots(st.players.length);
    const spacing = xs.length > 1 ? xs[1] - xs[0] : 58;
    const out = new Map<string, { x: number; fig: Figure }>();
    st.players.forEach((id, i) => {
      const p = playerById(id);
      const x = xs[i];
      const fig = figure(this, p?.look ?? THEO, x, ROW_Y, 2);
      if (p && dim(p)) fig.setAlpha(p.connected ? 0.7 : 0.32);
      this.layer.add(fig);
      this.layer.add(nameTag(this, x, ROW_Y + 2, p?.name ?? '?', INK, spacing - 4));
      this.layer.add(fitText(txt(this, x, ROW_Y + 14, label(id), { color: GOLD }), spacing - 4).setOrigin(0.5, 0));
      // Ersteigerte Stücke
      const mine = st.items.filter((it) => it.owner === id);
      const show = mine.slice(-3);
      show.forEach((it, k) => {
        const ix = x + (k - (show.length - 1) / 2) * 13 - (mine.length > 3 ? 6 : 0);
        this.layer.add(this.add.image(ix, 268, itemTex(this, it.art)).setOrigin(0.5, 1).setScale(0.5));
      });
      if (mine.length > 3) this.layer.add(txt(this, x + 18, 260, `+${mine.length - 3}`, { color: GOLD }));
      out.set(id, { x, fig });
    });
    return out;
  }

  /** Bieterkarte neben dem Kopf: „?“ (geboten, Betrag geheim) oder der Betrag beim Zuschlag */
  private paddle(id: string, x: number, label: string, highlight = false) {
    const col = pcol(id).hex;
    const c = this.add.container(x + 13, ROW_Y - 44);
    c.add(this.add.image(0, 0, ensureTex(this, `ak_paddle_${col}`, () => paddlePix(col))).setOrigin(0.5, 0.4));
    c.add(fitText(ink(this, 0, -4, label, { color: highlight ? RED_INK : INK }), 17).setOrigin(0.5, 0));
    this.layer.add(c);
    return c;
  }

  // ---------------------------------------------------------------- Bieten + Zuschlag

  private renderAuction(st: AuktionState, fresh: boolean, newBids: string[]) {
    const it = st.items[st.round - 1];
    this.header(this.itemLine(st, it), it.name);
    this.lupeTo(-40, false);
    this.renderTables(st);
    const res = st.sub === 'sold' ? st.result : null;
    const row = this.renderRow(
      st,
      (id) => euro(st.money[id] ?? 0),
      (p) => st.sub === 'bid' && !st.bidDone.includes(p.id),
    );
    // Fundstück auf dem Podest
    const item = this.add.image(HOF.PED_X, HOF.PED_Y + 1, itemTex(this, it.art)).setOrigin(0.5, 1).setScale(3);
    this.layer.add(item);
    if (it.set) this.layer.add(this.tag(HOF.PED_X + 44, HOF.PED_Y - 8, `${it.piece}/${AUKTION.SET_SIZE}`, 0x2f7d72));
    if (st.sub === 'bid') {
      if (fresh) {
        item.setScale(0.6).setAlpha(0).setY(HOF.PED_Y - 30);
        this.tweens.add({ targets: item, scale: 3, alpha: 1, y: HOF.PED_Y + 1, duration: 420, ease: 'Back.Out' });
        this.juice.burst(HOF.PED_X, HOF.PED_Y - 4, 'puff', 10);
      }
      this.tweens.add({ targets: item, y: HOF.PED_Y - 1, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: fresh ? 450 : 0 });
      for (const id of st.bidDone) {
        const r = row.get(id);
        if (!r) continue;
        const pd = this.paddle(id, r.x, '?');
        // frisch gebotene Karte springt hoch
        if (newBids.includes(id)) {
          pd.setScale(0.3);
          this.tweens.add({ targets: pd, scale: 1, duration: 220, ease: 'Back.Out' });
        }
      }
      for (const id of st.players) {
        if (st.bidDone.includes(id) || !playerById(id)?.connected) continue;
        const r = row.get(id)!;
        const dots = ink(this, r.x + 12, ROW_Y - 58, '...').setBackgroundColor('#fff6dc').setPadding(2, 1, 2, 1);
        this.layer.add(dots);
        this.tweens.add({ targets: dots, y: ROW_Y - 61, duration: 480 + (r.x % 5) * 60, yoyo: true, repeat: -1 });
      }
      const n = st.players.length;
      this.bubble(`Wer bietet? ${st.bidDone.length}/${n}`);
      return;
    }
    if (!res) return;
    this.renderSold(st, it, res, row, item, fresh);
  }

  /** Sprechblase des Auktionators (über seinem Kopf, rechts oben) */
  private bubble(text: string, delay = 0, fresh = true) {
    const b = this.add.container(HOF.PULT_X + 2, 88);
    const t = ink(this, 0, 0, text, { wrap: 132 }).setOrigin(0.5, 1);
    const w = Math.ceil(t.width) + 12;
    const h = Math.ceil(t.height) + 8;
    const cx = Math.min(0, 470 - HOF.PULT_X - 2 - w / 2);
    b.add(this.add.rectangle(cx, -2, w, h, 0xfff6dc).setOrigin(0.5, 1).setStrokeStyle(2, 0x2d1b12));
    b.add(this.add.triangle(0, 0, 0, 0, 8, 0, 2, 7, 0xfff6dc).setOrigin(0.5, 0).setY(-3));
    t.setPosition(cx, -6);
    b.add(t);
    this.layer.add(b);
    if (delay || !fresh) {
      b.setAlpha(fresh ? 0 : 1);
      if (fresh) this.later(delay, () => b.setAlpha(1));
    }
    return b;
  }

  private tag(x: number, y: number, text: string, fill: number) {
    const c = this.add.container(x, y);
    const t = txt(this, 0, -4, text, { shadow: false });
    c.add(this.add.rectangle(0, 0, t.width + 8, 13, fill).setStrokeStyle(1, 0x2d1b12));
    c.add(t);
    return c;
  }

  /** Zuschlag: Bieterkarten drehen sich um (aufsteigend), ggf. Los, Hammer, Urteil, Stück wandert zum Käufer */
  private renderSold(st: AuktionState, it: AuktionItem, res: NonNullable<AuktionState['result']>, row: Map<string, { x: number; fig: Figure }>, item: Phaser.GameObjects.Image, fresh: boolean) {
    const order = [...st.players].sort((a, b) => (res.bids[a] ?? 0) - (res.bids[b] ?? 0));
    const flipGap = Math.min(180, 1100 / Math.max(1, order.length));
    const tFlip = order.length * flipGap;
    const tTie = res.tie.length ? AUKTION.TIE_MS : 0;
    const tHammer = tFlip + 250 + tTie;
    const verdict = res.winner ? it.verdict : null;
    const tMove = tHammer + 1300 + (verdict ? AUKTION.VERDICT_MS + 600 : 0);
    const winner = res.winner ? playerById(res.winner) : undefined;
    order.forEach((id, k) => {
      const r = row.get(id);
      if (!r) return;
      const bid = res.bids[id] ?? 0;
      const pd = this.paddle(id, r.x, bid ? String(bid) : '–', id === res.winner);
      if (!fresh) return;
      pd.setScale(1, 1);
      pd.scaleX = 0;
      this.later(k * flipGap, () => {
        this.tweens.add({ targets: pd, scaleX: 1, duration: 140, ease: 'Quad.Out' });
        sfx('pop', { pitch: 0.8 + k * 0.06, vol: 0.5, x: r.x });
      });
    });
    // Los bei Gleichstand: Lichtpunkt springt zwischen den Gleichen hin und her
    if (fresh && res.tie.length) {
      this.later(tFlip + 100, () => {
        sfx('drumroll', { vol: 0.6 });
        this.juice.banner('GLEICHSTAND!', 'Das Los entscheidet ...', 1200);
      });
      const ring = this.add.ellipse(0, ROW_Y - 1, 34, 10, 0xffd25e, 0.55).setVisible(false);
      this.layer.add(ring);
      const hops = 7;
      for (let h = 0; h <= hops; h++) {
        const id = h === hops ? res.winner! : res.tie[h % res.tie.length];
        this.later(tFlip + 200 + (h * (tTie - 300)) / hops, () => {
          ring.setVisible(true).setX(row.get(id)?.x ?? 0);
          sfx('tick', { pitch: 1.4 });
        });
      }
    }
    if (!res.winner) {
      this.bubble('Keiner? Na gut – Ladenhüter!', fresh ? tFlip + 200 : 0, fresh);
      if (!fresh) {
        item.setAlpha(0.35);
        return;
      }
      this.later(tFlip + 200, () => {
        sfx('lose', { vol: 0.6 });
        this.tweens.add({ targets: item, alpha: 0.35, y: HOF.PED_Y + 8, duration: 600 });
      });
      this.sayOnce(`s-${st.round}`, 'Keiner will es? Ladenhüter!');
      return;
    }
    const name = tagName(winner?.name ?? '?');
    this.bubble(`Verkauft an ${name} für ${euro(res.price)}!`, fresh ? tHammer : 0, fresh);
    const w = row.get(res.winner)!;
    const glow = this.add.ellipse(w.x, ROW_Y - 1, 36, 10, 0xffd25e, 0.6);
    this.layer.addAt(glow, 0);
    if (!fresh) {
      if (verdict) this.stamp(verdict, HOF.PED_X, STAMP_Y, false);
      return;
    }
    glow.setAlpha(0);
    this.later(tHammer - 260, () => this.tweens.add({ targets: this.hammer, angle: HAMMER_DOWN, duration: 120, ease: 'Quad.In', yoyo: true, hold: 80 }));
    this.later(tHammer - 140, () => {
      sfx('hitHard', { x: HOF.PULT_X });
      sfx('coin', { delay: 0.15, x: w.x });
      this.juice.shake(1);
      this.juice.burst(HOF.PULT_X - 24, 112, 'wood', 8);
      this.juice.banner('VERKAUFT!', `an ${name} für ${euro(res.price)}`, 1500);
      glow.setAlpha(0.6);
      this.juice.float(w.x, ROW_Y - 70, `−${euro(res.price)}`, 'dmg');
      this.theo.play('cheer');
      w.fig.play('cheer');
    });
    this.sayOnce(`s-${st.round}`, `${res.tie.length ? 'Gleichstand – das Los entscheidet. ' : ''}Zum Ersten, zum Zweiten, verkauft an ${spokenName(winner?.name)} für ${res.price} Euro!`);
    // Urteil der Gutachterin
    let stamp: Phaser.GameObjects.Container | null = null;
    if (verdict) {
      this.later(tHammer + 1000, () => {
        this.lupeTo(HOF.PED_X - 70, true);
        sfx('drumroll', { vol: 0.5, delay: 0.3 });
      });
      this.later(tHammer + 2100, () => {
        stamp = this.stamp(verdict, HOF.PED_X, STAMP_Y, true);
        say(`Die Gutachterin sagt: ${VERDICT_TEXT[verdict].toLowerCase().replace('!', '')}!`);
      });
      this.later(tMove - 300, () => this.lupeTo(-40, true));
    }
    // Stück wandert zum Käufer (der Stempel verblasst)
    this.later(tMove, () => {
      if (stamp) this.tweens.add({ targets: stamp, alpha: 0, duration: 300 });
      this.tweens.killTweensOf(item);
      this.tweens.add({ targets: item, x: w.x, y: ROW_Y + 38, scale: 0.5, duration: 650, ease: 'Cubic.In', onComplete: () => item.setVisible(false) });
      sfx('whoosh', { x: w.x });
    });
  }

  /** Stempel der Gutachterin */
  private stamp(v: AuktionVerdict, x: number, y: number, animate: boolean) {
    const st = VERDICT_STYLE[v];
    const c = this.add.container(x, y).setAngle(-8);
    const t = txt(this, 0, -8, VERDICT_TEXT[v], { size: 16, color: st.color });
    c.add(this.add.rectangle(0, 0, t.width + 16, 26, st.fill, 0.94).setStrokeStyle(2, st.stroke));
    c.add(t);
    this.layer.add(c);
    if (!animate) return c;
    c.setScale(2.4).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 180, ease: 'Quad.In' });
    this.later(180, () => {
      this.juice.shake(1);
      if (v === 'schatz') {
        sfx('fanfare', { vol: 0.8 });
        sfx('cheer', { delay: 0.2, vol: 0.6 });
        this.juice.burst(x, y, 'confetti', 40);
        this.juice.flash(0xfff1b0, 120, 0.6);
      } else if (v === 'fake' || v === 'plunder') {
        sfx('bonk', { vol: 0.8 });
        sfx('lose', { delay: 0.15, vol: 0.5 });
        this.juice.burst(x, y, 'smoke', 14);
      } else {
        sfx('coin', { pitch: 0.9 });
        this.juice.burst(x, y, 'spark', 12);
      }
    });
    return c;
  }

  /** Gutachterin an Position x schieben (−40 = weg) */
  private lupeTo(x: number, animate: boolean) {
    this.tweens.killTweensOf(this.lupe);
    if (!animate) {
      this.lupe.setX(x);
      return;
    }
    const fig = this.lupe.list[0] as Figure;
    fig.play('walk');
    this.tweens.add({ targets: this.lupe, x, duration: 700, ease: 'Sine.InOut', onComplete: () => fig.play('idle') });
  }

  /** Wartende Fundstücke liegen auf den Trödeltischen (etwas im Halbdunkel) */
  private renderTables(st: AuktionState) {
    const wait = st.items.filter((it) => it.status === 'wait');
    const leftN = Math.min(wait.length, Math.ceil(wait.length * (TABLES[0].w / (TABLES[0].w + TABLES[1].w))) + (wait.length > 6 ? 1 : 0));
    const groups = [wait.slice(0, leftN), wait.slice(leftN)];
    groups.forEach((items, t) => {
      const tb = TABLES[t];
      const step = Math.min(24, (tb.w - 14) / Math.max(1, items.length));
      items.forEach((it, k) => {
        const x = tb.x + 8 + step * (k + 0.5) + (tb.w - 16 - step * items.length) / 2;
        this.layer.add(this.add.image(x, HOF.TABLE_Y + 1, itemTex(this, it.art)).setOrigin(0.5, 1).setTint(0xd8cccc));
      });
    });
  }

  // ---------------------------------------------------------------- Gutachter-Show

  private renderShow(st: AuktionState, fresh: boolean) {
    this.lupeTo(HOF.PED_X - 74, fresh && st.shown === 1);
    const shownItems = st.items.slice(0, Math.min(st.shown, st.rounds));
    // Laufender Wert: Kasse + aufgedeckte Ware (+ Serie im letzten Schritt)
    const value = (id: string) => (st.money[id] ?? 0) + shownItems.filter((it) => it.owner === id).reduce((a, it) => a + (it.value ?? 0), 0) + (st.bonus?.[id] ?? 0);
    const row = this.renderRow(st, (id) => euro(value(id)), () => false);
    if (st.shown > st.rounds) return this.renderBonus(st, row, fresh);
    const it = st.items[st.shown - 1];
    this.header(`GUTACHTER-SHOW · STÜCK ${st.shown}/${st.rounds}`, it.name, '#2d64a8');
    const item = this.add.image(HOF.PED_X, HOF.PED_Y + 1, itemTex(this, it.art)).setOrigin(0.5, 1).setScale(3);
    this.layer.add(item);
    const owner = it.owner ? playerById(it.owner) : undefined;
    const v = it.value ?? 0;
    // Gutachten-Tafel rechts neben dem Podest: Besitzer, Wert, Gewinn/Verlust, Preis
    const sign = this.add.container(328, 92);
    sign.add(this.add.rectangle(0, 0, 92, 64, 0x2d1b12, 0.92).setStrokeStyle(2, 0xffd25e));
    if (owner) {
      sign.add(this.add.image(-36, -22, ensurePortrait(this, owner.look)).setOrigin(0.5, 0.5));
      sign.add(fitText(txt(this, 6, -26, tagName(owner.name), { color: '#fff4d6' }), 66).setOrigin(0.5, 0));
    } else sign.add(txt(this, 0, -26, 'Ladenhüter', { color: '#d8c8b0' }));
    const valueText = txt(this, 0, -12, euro(v), { size: 16, color: GOLD });
    sign.add(valueText);
    const diff = it.price !== null ? v - it.price : null;
    if (owner && diff !== null) {
      sign.add(txt(this, 0, 8, `${diff >= 0 ? '+' : '−'}${euro(Math.abs(diff))}`, { color: diff >= 0 ? '#9ee08a' : '#ff8a7a' }));
      sign.add(fitText(txt(this, 0, 20, `bezahlt ${euro(it.price ?? 0)}`, { color: '#d8c8b0' }), 86).setOrigin(0.5, 0));
    } else sign.add(fitText(txt(this, 0, 12, 'keiner wollte es', { color: '#d8c8b0' }), 86).setOrigin(0.5, 0));
    this.layer.add(sign);
    if (it.verdict) this.stamp(it.verdict, HOF.PED_X, STAMP_Y, fresh);
    if (owner) {
      const r = row.get(owner.id);
      if (r) this.layer.addAt(this.add.ellipse(r.x, ROW_Y - 1, 36, 10, 0xffd25e, 0.6), 0);
    }
    if (!fresh) return;
    item.setScale(0.5).setAlpha(0);
    this.tweens.add({ targets: item, scale: 3, alpha: 1, duration: 300, ease: 'Back.Out' });
    // Wert zählt hoch
    const counter = { n: 0 };
    this.tweens.add({ targets: counter, n: v, duration: 700, delay: 250, ease: 'Quad.Out', onUpdate: () => valueText.setText(euro(counter.n)) });
    sign.setAlpha(0);
    this.tweens.add({ targets: sign, alpha: 1, duration: 200, delay: 150 });
    if (owner && diff !== null) {
      const r = row.get(owner.id);
      if (r) this.later(900, () => this.juice.float(r.x, ROW_Y - 62, `+${euro(v)}`, v >= (it.price ?? 0) ? 'heal' : 'dmg'));
    }
    if (it.verdict === 'schatz') this.sayOnce(`a-${st.shown}`, `${it.name}: ${v} Euro – ein echter Schatz!`);
    else if (it.verdict === 'fake' || it.verdict === 'plunder') this.sayOnce(`a-${st.shown}`, `${it.name}: ${it.verdict === 'fake' ? 'eine Fälschung' : 'Plunder'}! ${v} Euro.`);
    else if (st.shown === 1) this.sayOnce('a-1', `Die Gutachterin deckt auf! ${it.name}: ${v} Euro.`);
  }

  /** Serien-Bonus: alle drei Teile nebeneinander, wer welche hat, wer was bekommt */
  private renderBonus(st: AuktionState, row: Map<string, { x: number; fig: Figure }>, fresh: boolean) {
    const serie = serieById(st.set);
    this.header('GUTACHTER-SHOW · SERIEN-BONUS', `${serie?.name ?? 'Serie'}: 2 = +${setBonus(2)} €, 3 = +${setBonus(3)} €`, '#2d64a8');
    const pieces = st.items.filter((it) => it.set);
    pieces.forEach((it, k) => {
      const x = HOF.PED_X + (k - 1) * 50;
      const img = this.add.image(x, HOF.PED_Y + 1, itemTex(this, it.art)).setOrigin(0.5, 1).setScale(2);
      this.layer.add(img);
      const owner = it.owner ? playerById(it.owner) : undefined;
      if (owner) this.layer.add(this.add.image(x, HOF.PED_Y - 52, ensurePortrait(this, owner.look)).setOrigin(0.5, 1));
      this.layer.add(fitText(txt(this, x, HOF.PED_Y - 50, owner ? tagName(owner.name) : '–', { color: '#fff4d6' }), 46).setOrigin(0.5, 0));
      if (fresh) {
        img.setAlpha(0);
        this.tweens.add({ targets: img, alpha: 1, duration: 200, delay: k * 200 });
      }
    });
    const winners = st.players.filter((id) => (st.bonus?.[id] ?? 0) > 0);
    if (!winners.length) this.layer.add(txt(this, HOF.PED_X, 64, 'Keiner hat zwei Teile – kein Bonus!', { color: '#ffb3a8' }).setOrigin(0.5, 0));
    if (!fresh) return;
    this.later(700, () => {
      for (const id of winners) {
        const r = row.get(id);
        if (!r) continue;
        this.juice.float(r.x, ROW_Y - 62, `+${euro(st.bonus![id])}`, 'gold');
        this.juice.burst(r.x, ROW_Y - 40, 'confetti', 20);
      }
      if (winners.length) sfx('powerup');
      else sfx('bonk');
    });
    const w = winners[0];
    this.sayOnce('a-set', w ? `Serien-Bonus für ${spokenName(playerById(w)?.name)}: plus ${st.bonus![w]} Euro!` : 'Keiner hat die Serie gesammelt.');
  }

  // ---------------------------------------------------------------- Endstand

  private renderFinal(st: AuktionState, fresh: boolean) {
    this.lupeTo(HOF.PED_X - 74, false);
    const totals = st.totals ?? {};
    const ranked = [...st.players].sort((a, b) => (totals[b]?.total ?? 0) - (totals[a]?.total ?? 0));
    const rowH = ranked.length > 6 ? 16 : 19;
    const h = 46 + ranked.length * rowH;
    const top = Math.max(4, Math.round((WORLD.H - h) / 2) - 6);
    this.layer.add(this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0x1a0f0a, 0.55).setOrigin(0, 0));
    this.layer.add(panel(this, 56, top, 368, h + (h % 2)));
    this.layer.add(ink(this, WORLD.W / 2, top + 9, 'Endstand: Kasse + Ware + Serie', { color: RED_INK }));
    const cols = { cash: 250, goods: 300, bonus: 348, total: 404 };
    const head = top + 24;
    for (const [k, label] of [['cash', 'Kasse'], ['goods', 'Ware'], ['bonus', 'Serie'], ['total', 'Gesamt']] as const) this.layer.add(ink(this, cols[k], head, label, { origin: [1, 0], color: '#7a5a3a' }).setScale(0.75));
    let place = 0;
    let prev = -1;
    ranked.forEach((id, i) => {
      const t = totals[id] ?? { cash: 0, goods: 0, bonus: 0, total: 0 };
      if (t.total !== prev) place = i + 1;
      prev = t.total;
      const y = head + 12 + i * rowH;
      const p = playerById(id);
      const c = this.add.container(0, 0);
      c.add(ink(this, 72, y, `${place}.`, { origin: [0, 0], color: place === 1 ? RED_INK : INK }));
      if (p) c.add(this.add.image(104, y + 3, ensurePortrait(this, p.look)));
      c.add(fitText(ink(this, 116, y, tagName(p?.name ?? '?'), { origin: [0, 0] }), 96));
      c.add(ink(this, cols.cash, y, String(t.cash), { origin: [1, 0] }));
      c.add(ink(this, cols.goods, y, String(t.goods), { origin: [1, 0] }));
      c.add(ink(this, cols.bonus, y, t.bonus ? `+${t.bonus}` : '–', { origin: [1, 0], color: t.bonus ? GREEN_INK : INK }));
      c.add(ink(this, cols.total, y, euro(t.total), { origin: [1, 0], color: place === 1 ? RED_INK : INK }));
      this.layer.add(c);
      if (fresh) {
        c.setAlpha(0);
        this.tweens.add({ targets: c, alpha: 1, duration: 250, delay: 200 + (ranked.length - 1 - i) * 160 });
      }
    });
    if (!fresh || !ranked.length) return;
    const best = ranked[0];
    this.later(300 + ranked.length * 160, () => {
      sfx('cheer', { vol: 0.7 });
      this.juice.burst(WORLD.W / 2, top + 30, 'confetti', 50);
    });
    this.sayOnce('final', `${spokenName(playerById(best)?.name)} gewinnt die Auktion mit ${totals[best]?.total ?? 0} Euro!`);
  }
}
