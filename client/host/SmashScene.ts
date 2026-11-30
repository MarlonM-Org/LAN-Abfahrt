import Phaser from 'phaser';
import type { GameState, SmashFighter, SmashFx, SmashProjectile, SmashState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { SMASH, SMASH_BODY, type SmashCharId, pctColor, platformPos, smashStage } from '../../shared/smash';
import { SMASH_CHARS } from '../../shared/smashChars';
import * as A from '../art/smash';
import * as F from '../art/smashFiguren';
import { bus, getState, playerById } from './store';
import { avatarSprite, ensureAvatarSheet, ensureFigurePortrait, ensureFigureSheet, ensurePortrait, playAvatar, swapSheet } from './textures';
import { type MoveScene, charMoveSound, drawBeam, drawCharMove, drawGadget } from './smashMoves';
import { pcol } from './playerColor';
import { addSymbol } from './farbsicht';
import { ensureTex, tagName, txt } from './ui';
import { Juice } from './juice';
import { SnapBuffer, lerp, lerpJump } from './interp';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { type StagePlat, buildSmashStage } from './smashStages';
import { Replay } from './replay';

type C = Phaser.GameObjects.Container;

/** Spielerfarben (nach Reihenfolge), damit man sich auch bei gleichem Shirt unterscheidet */
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const ATTACK_ANIMS = new Set(['jab', 'side', 'up', 'down', 'nair', 'dair']);
const HUD_Y = 236;
/** Hurtbox-Höhe der Figur – Schild, Namensschild, Effekte richten sich danach */
const bodyH = (f: SmashFighter) => SMASH_BODY[f.char ?? 'self'].h;

interface Fig {
  root: C;
  img: Phaser.GameObjects.Sprite;
  shield: Phaser.GameObjects.Arc;
  prop: Phaser.GameObjects.Image;
  held: Phaser.GameObjects.Image;
  tag: Phaser.GameObjects.Text;
  swoosh: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  atkSeq: number;
  atkAt: number;
  atkAnim: string;
  spin: number;
  trailAt: number;
  color: number;
  visible: boolean;
  /** Figur, die das Sprite gerade zeigt */
  char: SmashCharId;
  /** Finsterfaust: holt gerade aus / wann zugeschlagen wurde */
  charging: boolean;
  releaseAt: number;
  /** Aufladen (SCHLAG gehalten): zuletzt gesehene Ladung, Funken-Takt */
  load: number;
  loadAt: number;
  /** Ladung des laufenden Schlags (0 = normal) – Wisch-Effekt größer */
  atkPow: number;
}

interface Card {
  root: C;
  pct: Phaser.GameObjects.Text;
  pctSign: Phaser.GameObjects.Text;
  stocks: Phaser.GameObjects.Graphics;
  out: Phaser.GameObjects.Text;
  portrait: Phaser.GameObjects.Image | null;
  key: string;
}

export class SmashScene extends Phaser.Scene {
  private latest: SmashState | null = null;
  /** Wiedergabe-Uhr: 60 ms hinter dem Server, Hit-Stop/Zeitlupe über `juice` */
  private buf = new SnapBuffer<SmashState>();
  private built = '';
  private bgL!: C;
  private actL!: C;
  private fxL!: C;
  private hud!: C;
  private hudCam!: Phaser.Cameras.Scene2D.Camera;
  private plats: StagePlat[] = [];
  private figs = new Map<string, Fig>();
  private projs = new Map<number, Phaser.GameObjects.Image>();
  /** Rauchspur der Raketen: wann zuletzt gepafft */
  private trailAt = new Map<number, number>();
  private items = new Map<number, Phaser.GameObjects.Image>();
  private cards = new Map<string, Card>();
  private markers = new Map<string, C>();
  private beamG!: Phaser.GameObjects.Graphics;
  private banner!: Phaser.GameObjects.Text;
  private subline!: Phaser.GameObjects.Text;
  private timer!: Phaser.GameObjects.Text;
  private flash!: Phaser.GameObjects.Rectangle;
  private fxSeen = -1;
  private lastSub = '';
  /** Letzter Wurf-Ton (Kartenfächer: drei Karten, ein Ton) */
  private cardSfxAt = 0;
  private cam = { x: 240, y: 135, z: 1 };
  private juice!: Juice;
  /** Für die Spezialmove-Grafik der Figuren (smashMoves.ts) */
  private moveScene!: MoveScene;
  /** Wiederholung des entscheidenden K.O. (replay.ts) */
  private replay!: Replay;
  /** Letzter K.O.: wann (Serverzeit des Standes), wen, wer zuletzt getroffen hat (dessen `kos` stieg im selben Stand) */
  private lastKo: { ts: number; id: string; by: string | null } | null = null;
  private prevKos = new Map<string, number>();
  /** Effekte, die die Wiederholung schon nachgespielt hat */
  private rpFx = -1;

  constructor() {
    super('smash');
  }

  create() {
    this.latest = null;
    this.built = '';
    this.plats = [];
    this.figs.clear();
    this.projs.clear();
    this.trailAt.clear();
    this.items.clear();
    this.cards.clear();
    this.markers.clear();
    this.fxSeen = -1;
    this.lastSub = '';
    this.cam = { x: 240, y: 135, z: 1 };
    this.buf = new SnapBuffer();

    this.bgL = this.add.container(0, 0).setDepth(0);
    this.actL = this.add.container(0, 0).setDepth(10);
    this.fxL = this.add.container(0, 0).setDepth(20);
    this.hud = this.add.container(0, 0).setDepth(100);
    this.beamG = this.add.graphics();
    this.fxL.add(this.beamG);
    this.juice = new Juice(this, { layer: this.fxL, hud: this.hud, manualZoom: true, clock: this.buf });
    this.moveScene = { scene: this, juice: this.juice, fxL: this.fxL };
    this.lastKo = null;
    this.prevKos.clear();
    this.rpFx = -1;

    const main = this.cameras.main;
    main.setBounds(0, 0, WORLD.W, WORLD.H).setZoom(1).centerOn(240, 135);
    main.ignore(this.hud);
    this.hudCam = this.cameras.add(0, 0, WORLD.W, WORLD.H);
    this.hudCam.ignore([this.bgL, this.actL, this.fxL]);

    this.timer = txt(this, WORLD.W / 2, 4, '', { size: 16 });
    this.banner = txt(this, WORLD.W / 2, 78, '', { size: 24, color: '#ffd25e' });
    this.subline = txt(this, WORLD.W / 2, 108, '', { size: 8 });
    this.flash = this.add.rectangle(0, 0, WORLD.W, WORLD.H, 0xffffff, 0).setOrigin(0, 0);
    this.hud.add([this.flash, this.timer, this.banner, this.subline]);

    // Nach Kamera und Juice: die Regie stellt die Kamera als Letzte
    this.replay = new Replay(this, {
      kind: 'smash',
      juice: this.juice,
      onStart: () => this.onReplay(true),
      onEnd: () => this.onReplay(false),
      onTick: (t0, t1) => this.replayFx(t0, t1),
    });

    const fn = (s: GameState) => this.onState(s);
    bus.on('state', fn);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', fn));
    const s = getState();
    if (s) this.onState(s);
  }

  // ---------------------------------------------------------------- Wiederholung

  /** Spielende durch K.O.: der letzte Rauswurf in Zeitlupe, Kamera folgt dem Fliegenden */
  private playFinalKo(ko: { ts: number; id: string; by: string | null }) {
    const victim = tagName(playerById(ko.id)?.name ?? '?');
    const killer = ko.by ? tagName(playerById(ko.by)?.name ?? '?') : null;
    const fig = (id: string | null) => (id ? this.figs.get(id) : undefined);
    this.replay.play(this.buf, {
      at: ko.ts,
      before: 1700,
      after: 350,
      budget: 3300,
      zoom: 1.9,
      focus: (t) => {
        const v = fig(ko.id);
        const k = fig(ko.by);
        if (!v) return null;
        // Erst der Schlag (beide im Bild), dann mit dem Fliegenden mit
        if (k?.visible && t < ko.ts - 450) return { x: (v.x + k.x) / 2, y: (v.y + k.y) / 2 - 16 };
        return { x: v.x, y: v.y - 16 };
      },
      title: 'K.O.!',
      sub: killer ? `🥊 ${killer} → ${victim}` : `💥 ${victim} fliegt raus!`,
      say: killer ? `Nochmal in Zeitlupe: ${spokenName(killer)} haut ${spokenName(victim)} raus!` : `Nochmal in Zeitlupe: ${spokenName(victim)} fliegt raus!`,
      score: 80,
    });
  }

  /** Wiederholung beginnt/endet: Banner, Randmarker und Live-Objekte aus- bzw. wieder auf den neuesten Stand */
  private onReplay(on: boolean) {
    this.banner.setVisible(!on);
    this.subline.setVisible(!on);
    this.timer.setVisible(!on);
    for (const m of this.markers.values()) m.setVisible(false);
    if (on) {
      // Effekte ab dem Anfang der Wiederholung noch einmal (alles davor gilt als gesehen)
      const prior = this.buf.between(0, this.buf.time);
      const first = prior[prior.length - 1];
      this.rpFx = first ? first.fx.reduce((m, f) => Math.max(m, f.seq), 0) : this.fxSeen;
    } else if (this.latest) this.syncObjects(this.latest);
  }

  /** Effekte der Stände, die die Wiederholungs-Uhr gerade durchlaufen hat (Treffer-Sterne, K.O.-Strahl, Töne) */
  private replayFx(t0: number, t1: number) {
    for (const st of this.buf.between(t0, t1)) {
      for (const fx of st.fx) {
        if (fx.seq <= this.rpFx) continue;
        this.rpFx = fx.seq;
        this.playFx(fx, st);
      }
    }
  }

  // ---------------------------------------------------------------- Aufbau

  private build(st: SmashState) {
    if (this.built === st.stage) return;
    this.built = st.stage;
    // Kulisse mit Parallax, Plattformen, Tageszeit und Ambient je Bühne (`smashStages.ts`)
    this.plats = buildSmashStage(this, st.stage, this.bgL);
  }

  private ensureFig(id: string, idx: number) {
    let f = this.figs.get(id);
    if (f) return f;
    const pl = playerById(id);
    const color = pcol(id, idx).num;
    const root = this.add.container(0, 0);
    const shield = this.add.circle(0, -SMASH.H / 2, 20, color, 0.35).setStrokeStyle(2, 0xffffff, 0.8).setVisible(false);
    const img = (pl ? avatarSprite(this, pl.look) : this.add.sprite(0, 0, '__WHITE')).setOrigin(0.5, 1).setScale(SMASH.SCALE);
    const prop = this.add.image(0, 0, '__WHITE').setVisible(false);
    const held = this.add.image(0, 0, '__WHITE').setVisible(false);
    const swoosh = this.add.graphics();
    const tag = txt(this, 0, -SMASH.H - 18, (pl?.name ?? '?').replace(/^Bot\s+/, '').slice(0, 5), { color: hex(color) });
    root.add([img, held, prop, swoosh, shield, tag]);
    addSymbol(root, this, id, -tag.width / 2 - 5, tag.y + 4);
    this.actL.add(root);
    f = { root, img, shield, prop, held, tag, swoosh, x: 0, y: 0, atkSeq: -1, atkAt: 0, atkAnim: '', spin: 0, trailAt: 0, color, visible: false, char: 'self', charging: false, releaseAt: 0, load: 0, loadAt: 0, atkPow: 0 };
    this.figs.set(id, f);
    return f;
  }

  /** Sprite auf die gewählte Figur umstellen (Farbelement in der Spielerfarbe bzw. eigener Avatar) */
  private applyChar(id: string, g: Fig, char: SmashCharId) {
    if (g.char === char) return;
    g.char = char;
    const pl = playerById(id);
    const key = char !== 'self' ? ensureFigureSheet(this, char, hex(g.color)) : pl ? ensureAvatarSheet(this, pl.look) : null;
    if (key) swapSheet(g.img, key);
  }

  /** Porträt für HUD-Karte und Randmarker */
  private portraitKey(id: string, char: SmashCharId | undefined, color: number): string | null {
    if (char && char !== 'self') return ensureFigurePortrait(this, char, hex(color));
    const pl = playerById(id);
    return pl ? ensurePortrait(this, pl.look) : null;
  }

  private buildCards(st: SmashState) {
    const ids = Object.keys(st.fighters);
    if (this.cards.size === ids.length) return;
    for (const c of this.cards.values()) c.root.destroy();
    this.cards.clear();
    const n = ids.length;
    const cw = Math.min(116, Math.floor(476 / n));
    const x0 = Math.floor((WORLD.W - n * cw) / 2);
    ids.forEach((id, i) => {
      const pl = playerById(id);
      const color = pcol(id, i).num;
      const root = this.add.container(x0 + i * cw, HUD_Y);
      const bg = this.add.graphics();
      bg.fillStyle(0x2d1b12, 0.88).fillRect(1, 0, cw - 2, 34);
      bg.fillStyle(color, 1).fillRect(1, 0, cw - 2, 2);
      bg.lineStyle(1, 0x5e3518, 1).strokeRect(1.5, 0.5, cw - 3, 33);
      root.add(bg);
      const ptKey = this.portraitKey(id, st.fighters[id]?.char, color);
      const portrait = ptKey ? this.add.image(4, 4, ptKey).setOrigin(0, 0) : null;
      if (portrait) root.add(portrait);
      addSymbol(root, this, id, 19, 17);
      // Schmale Karten (viele Spieler): kein Name, die Leben stehen neben dem Porträt
      const narrow = cw < 84;
      if (!narrow) {
        const maxChars = Math.max(3, Math.floor((cw - 24) / 8));
        root.add(txt(this, 22, 4, (pl?.name ?? '?').replace(/^Bot\s+/, '').slice(0, maxChars), { color: hex(color), origin: [0, 0] }));
      }
      const stocks = this.add.graphics().setData('pipY', narrow ? 6 : 13);
      // Sehr schmale Karten (ab 11 Spielern): Prozente in kleiner Schrift, sonst ragen sie in die Nachbarkarte
      const tiny = cw < 60;
      const pct = tiny ? txt(this, cw - 9, 23, '0', { origin: [1, 0] }) : txt(this, cw - 10, 17, '0', { size: 16, origin: [1, 0] });
      const pctSign = txt(this, cw - 2, tiny ? 23 : 24, '%', { origin: [1, 0] });
      const out = txt(this, tiny ? cw / 2 : narrow ? cw / 2 + 8 : cw / 2, narrow ? 21 : 19, 'RAUS', { color: '#a7a39a', origin: [0.5, 0] }).setVisible(false);
      root.add([stocks, pct, pctSign, out]);
      this.hud.add(root);
      this.cards.set(id, { root, pct, pctSign, stocks, out, portrait, key: '' });
    });
  }

  // ---------------------------------------------------------------- Zustand

  private onState(s: GameState) {
    if (s.mini?.kind !== 'smash') return;
    const st = s.mini.state;
    this.build(st);
    this.latest = st;
    this.buf.push(st.ts, st);
    const ids = Object.keys(st.fighters);
    ids.forEach((id, i) => this.ensureFig(id, i));
    this.buildCards(st);

    if (!this.replay.active) this.syncObjects(st);

    // Effekte
    const maxSeq = st.fx.reduce((m, f) => Math.max(m, f.seq), 0);
    if (this.fxSeen < 0) this.fxSeen = maxSeq;
    // Effekte erst, wenn die Wiedergabe-Uhr den Stand erreicht – dann stehen die Figuren genau am Treffpunkt
    for (const fx of st.fx) if (fx.seq > this.fxSeen) this.buf.after(st.ts, () => this.playFx(fx, st));
    // K.O. merken (für die Wiederholung): wer zuletzt getroffen hat, dessen K.O.-Zähler steigt im selben Stand
    for (const fx of st.fx) {
      if (fx.seq <= this.fxSeen || fx.type !== 'ko' || !fx.id) continue;
      const by = Object.keys(st.fighters).find((id) => id !== fx.id && st.fighters[id].kos > (this.prevKos.get(id) ?? 0)) ?? null;
      this.lastKo = { ts: st.ts, id: fx.id, by };
    }
    for (const [id, f] of Object.entries(st.fighters)) this.prevKos.set(id, f.kos);
    this.fxSeen = Math.max(this.fxSeen, maxSeq);

    // Banner
    if (st.sub !== this.lastSub) {
      const prev = this.lastSub;
      this.lastSub = st.sub;
      if (st.sub === 'fight' && prev === 'countdown') this.pop('LOS!', '', 800);
      if (st.sub === 'over') {
        this.pop('SPIEL!', '', 1300);
        sfx('win');
        this.juice.flash(0xffffff, 250);
        const w = st.winner;
        this.time.delayedCall(1300, () => this.banner.setText(w ? `${playerById(w)?.name ?? '?'}\ngewinnt!` : 'Zeit um!').setAlpha(1).setScale(1));
        // Entschieden durch einen K.O.: kurz „SPIEL!“, dann der letzte Rauswurf nochmal
        const ko = this.lastKo;
        if (ko && st.ts - ko.ts < 1500) this.time.delayedCall(650, () => this.playFinalKo(ko));
      }
    }
    if (st.sub === 'countdown') {
      const stage = smashStage(st.stage);
      this.banner.setText(String(Math.max(1, Math.ceil(st.endsIn / 1000)))).setAlpha(1);
      // Text-Diät: Bühnenname + Ziel als Symbole (wie die Regelkarte)
      this.subline.setText(`${stage.name}\n🥊 → 💥 → 🏆`);
    } else if (st.sub === 'fight') this.subline.setText('');

    const secs = Math.ceil(st.endsIn / 1000);
    // endsIn 0 im Kampf = Aufwärmrunde ohne Zeitlimit → keine Uhr
    this.timer.setText(st.sub === 'countdown' || (st.sub === 'fight' && st.endsIn <= 0) ? '' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
    this.timer.setColor(secs <= 10 && st.sub === 'fight' ? '#e04a3f' : '#fff4d6');

    // Anzeigetafeln
    for (const [id, f] of Object.entries(st.fighters)) {
      const c = this.cards.get(id);
      if (!c) continue;
      const key = `${f.pct}-${f.stocks}-${f.state}-${f.char ?? ''}`;
      if (key === c.key) continue;
      const prevPct = Number(c.key.split('-')[0] || 0);
      c.key = key;
      const ptKey = this.portraitKey(id, f.char, this.figs.get(id)?.color ?? 0xffffff);
      if (ptKey && c.portrait && c.portrait.texture.key !== ptKey) c.portrait.setTexture(ptKey);
      const out = f.state === 'out';
      c.pct.setText(String(f.pct)).setColor(pctColor(f.pct)).setVisible(!out);
      c.pctSign.setColor(pctColor(f.pct)).setVisible(!out);
      c.out.setVisible(out);
      c.root.setAlpha(out ? 0.6 : 1);
      if (f.pct > prevPct) {
        this.tweens.killTweensOf(c.pct);
        c.pct.setScale(1.35);
        this.tweens.add({ targets: c.pct, scale: 1, duration: 220, ease: 'Back.Out' });
      }
      c.stocks.clear();
      const fig = this.figs.get(id);
      const pipY = c.stocks.getData('pipY') as number;
      for (let k = 0; k < f.stocks; k++) {
        c.stocks.fillStyle(0xfff4d6, 1).fillRect(22 + k * 8, pipY, 6, 6);
        c.stocks.fillStyle(fig?.color ?? 0xffffff, 1).fillRect(23 + k * 8, pipY + 1, 4, 4);
      }
    }
  }

  /** Items und Geschosse eines Standes anlegen/entfernen (live: neuester Stand; Wiederholung: der gezeigte) */
  private syncObjects(st: SmashState) {
    const itemIds = new Set(st.items.map((i) => i.id));
    for (const [id, img] of this.items) if (!itemIds.has(id)) (img.destroy(), this.items.delete(id));
    for (const it of st.items) {
      if (this.items.has(it.id)) continue;
      const img = this.add.image(it.x, it.y, this.itemTex(it.type)).setOrigin(0.5, 1);
      this.actL.add(img);
      this.items.set(it.id, img);
    }
    const projIds = new Set(st.projectiles.map((p) => p.id));
    for (const [id, img] of this.projs) if (!projIds.has(id)) (img.destroy(), this.projs.delete(id), this.trailAt.delete(id));
    for (const p of st.projectiles) {
      if (this.projs.has(p.id)) continue;
      const img = this.add.image(p.x, p.y, this.projTex(p)).setFlipX(p.vx < 0);
      if (p.type === 'stern') img.setScale(0.55 + (p.p ?? 0) * 0.9);
      this.actL.add(img);
      this.projs.set(p.id, img);
      this.launchFx(p);
    }
  }

  private itemTex(type: string) {
    if (type === 'blaster') return ensureTex(this, 'sm_blaster', A.blasterPix);
    if (type === 'werfer') return ensureTex(this, 'sm_werfer', A.werferPix);
    if (type === 'granate') return ensureTex(this, 'sm_granate', A.granatePix);
    return ensureTex(this, 'sm_medikit', A.medikitPix);
  }

  private projTex(p: SmashProjectile) {
    const { type } = p;
    // Geschosse der Figuren in der Spielerfarbe ihres Besitzers
    const col = hex((p.own ? this.figs.get(p.own)?.color : undefined) ?? 0xf4efe2);
    switch (type) {
      case 'bumerang':
        return ensureTex(this, 'smf_bumerang', F.bumerangPix);
      case 'laser':
        return ensureTex(this, 'sm_laser', A.laserPix);
      case 'rakete':
        return ensureTex(this, 'sm_rakete', A.raketePix);
      case 'shuriken':
        return ensureTex(this, `smf_shuriken_${col}`, () => F.shurikenPix(col));
      case 'stern':
        return ensureTex(this, 'smf_stern', F.sternkugelPix);
      case 'funke':
        return ensureTex(this, 'smf_funke', F.funkePix);
      case 'faust':
        return ensureTex(this, `smf_faust_${col}`, () => F.faustPix(col));
      case 'welle':
        return ensureTex(this, 'smf_welle', F.wellePix);
      case 'karte':
        return ensureTex(this, `smf_karte_${col}`, () => F.kartePix(col));
      case 'falle':
        return ensureTex(this, `smf_falle_${col}`, () => F.fallePix(col));
      default:
        return this.itemTex(type);
    }
  }

  /** Neues Geschoss: Mündungsfeuer + Ton */
  private launchFx(p: SmashProjectile) {
    const dir = Math.sign(p.vx) || 1;
    const now = this.time.now;
    if (p.type === 'stern') {
      // Sternkugel: je voller geladen, desto tiefer und lauter
      const k = p.p ?? 0;
      sfx('shoot', { x: p.x, pitch: 1.5 - k * 0.6, vol: 0.5 + k * 0.4 });
      this.muzzle(p.x - dir * 4, p.y, 0xffd25e, 4 + k * 5);
      if (k > 0.6) {
        sfx('powerup', { x: p.x, pitch: 0.8, vol: 0.5 });
        this.juice.burst(p.x, p.y, 'spark', 10);
        this.cameras.main.shake(90, 0.004);
      }
      return;
    }
    if (p.type === 'faust') {
      sfx('shoot', { x: p.x, pitch: 0.5, vol: 0.85 });
      sfx('whoosh', { x: p.x, pitch: 0.6, delay: 0.04 });
      this.muzzle(p.x - dir * 8, p.y, 0xf0973a, 6);
      this.juice.burst(p.x - dir * 10, p.y, 'smoke', 4);
      return;
    }
    if (p.type === 'welle') return;
    if (p.type === 'karte' || p.type === 'shuriken') {
      // Drei Karten fliegen auf einmal: nur ein Ton
      if (now - this.cardSfxAt < 60) return;
      this.cardSfxAt = now;
      sfx('throw', { x: p.x, pitch: p.type === 'karte' ? 1.6 : 1.9, vol: 0.5 });
      return;
    }
    if (p.type === 'bumerang') {
      sfx('throw', { x: p.x, pitch: 1.15 });
      sfx('whoosh', { x: p.x, pitch: 1.3, delay: 0.1 });
      return;
    }
    if (p.type === 'funke') return void sfx('throw', { x: p.x, pitch: 1.45, vol: 0.7 });
    if (p.type === 'falle') return void sfx('throw', { x: p.x, pitch: 0.9, vol: 0.7 });
    if (p.type === 'laser') {
      sfx('shoot', { x: p.x, pitch: 1.9, vol: 0.45 });
      this.muzzle(p.x - dir * 4, p.y, 0xff3d6e, 4);
    } else if (p.type === 'rakete') {
      sfx('shoot', { x: p.x, pitch: 0.6, vol: 0.8 });
      sfx('whoosh', { x: p.x, pitch: 0.7, delay: 0.05 });
      this.muzzle(p.x - dir * 6, p.y, 0xffd25e, 7);
      this.juice.burst(p.x - dir * 18, p.y, 'smoke', 5);
    } else sfx('throw', { x: p.x, pitch: p.type === 'granate' ? 1.1 : 0.85 });
  }

  /** Kurzer Mündungsblitz */
  private muzzle(x: number, y: number, color: number, r: number) {
    const c = this.add.circle(x, y, r, color, 0.95).setBlendMode(Phaser.BlendModes.ADD);
    const core = this.add.circle(x, y, r * 0.45, 0xffffff, 1);
    this.fxL.add([c, core]);
    this.tweens.add({ targets: [c, core], scale: 1.8, alpha: 0, duration: 120, onComplete: () => (c.destroy(), core.destroy()) });
  }

  private pop(text: string, sub: string, ms: number) {
    this.tweens.killTweensOf(this.banner);
    this.banner.setText(text).setAlpha(1).setScale(1.6);
    this.subline.setText(sub);
    this.tweens.add({ targets: this.banner, scale: 1, duration: 250, ease: 'Back.Out' });
    this.tweens.add({ targets: this.banner, alpha: 0, delay: ms, duration: 250 });
  }

  // ---------------------------------------------------------------- Effekte

  private playFx(fx: SmashFx, st: SmashState) {
    const color = fx.id ? (this.figs.get(fx.id)?.color ?? 0xffffff) : 0xffffff;
    switch (fx.type) {
      case 'hit': {
        this.star(fx.x, fx.y, 0.5 + fx.p * 1.2, fx.p > 0.5 ? 0xffd25e : 0xffffff);
        this.juice.burst(fx.x, fx.y, 'spark', 4 + Math.round(fx.p * 10));
        sfx(fx.p > 0.55 ? 'hitHard' : 'hit', { x: fx.x, pitch: 1.15 - fx.p * 0.3 });
        if (fx.p > 0.45) this.cameras.main.shake(90 + fx.p * 120, 0.004 + fx.p * 0.008);
        // Starker Rückstoß: Darstellung kurz anhalten + Zoom-Stoß
        if (fx.p > 0.6) {
          this.juice.hitStop(40 + fx.p * 60);
          this.juice.zoomPunch(0.02 + fx.p * 0.04, 200);
        }
        break;
      }
      case 'shield': {
        const r = this.add.circle(fx.x, fx.y, 14, 0x7fd4ff, 0).setStrokeStyle(2, 0x7fd4ff, 1);
        this.fxL.add(r);
        this.tweens.add({ targets: r, scale: 1.6, alpha: 0, duration: 220, onComplete: () => r.destroy() });
        sfx('pop', { x: fx.x, pitch: 1.4, vol: 0.7 });
        break;
      }
      case 'break':
        sfx('crack', { x: fx.x });
        this.juice.burst(fx.x, fx.y, 'spark', 10);
        this.floatText(fx.x, fx.y - 26, 'Schild kaputt!', '#7fd4ff');
        this.star(fx.x, fx.y, 1.3, 0x7fd4ff);
        break;
      case 'stun':
        this.floatText(fx.x, fx.y - 16, '!?', '#ffd25e');
        sfx('bonk', { x: fx.x });
        break;
      case 'armor': {
        // Rüstung der Finsterfaust steckt den Treffer weg
        const r = this.add.circle(fx.x, fx.y, 10, 0xb77cff, 0).setStrokeStyle(2, 0xb77cff, 1);
        this.fxL.add(r);
        this.tweens.add({ targets: r, scale: 1.8, alpha: 0, duration: 260, onComplete: () => r.destroy() });
        this.star(fx.x, fx.y, 0.5 + fx.p * 0.6, 0xb77cff);
        sfx('crack', { x: fx.x, pitch: 1.5, vol: 0.5 });
        break;
      }
      case 'dark':
        // Schattenflammen: Zupacken, Sprung, Aufschlag – volle Stärke = Finsterfaust trifft
        this.juice.burst(fx.x, fx.y, 'shadow', 6 + Math.round(fx.p * 16));
        if (fx.p >= 0.8) {
          // ≥ 0,95 Finsterfaust trifft · ≥ 0,8 Schattenexplosion, Hinschmettern, Aufschlag
          const big = fx.p >= 0.95;
          sfx('boom', { x: fx.x, pitch: big ? 0.7 : 0.95, vol: big ? 0.9 : 0.65 });
          this.cameras.main.shake(big ? 260 : 160, big ? 0.014 : 0.008);
          if (big) {
            this.juice.hitStop(90);
            this.juice.zoomPunch(0.06, 300);
          }
          const ring = this.add.circle(fx.x, fx.y, 8, 0x9b5fc0, 0.6).setStrokeStyle(3, 0xf2dcff, 1);
          this.fxL.add(ring);
          this.tweens.add({ targets: ring, scale: big ? 4 : 3, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
        } else if (fx.p < 0.4) sfx('crack', { x: fx.x, pitch: 1.8, vol: 0.4 }); // Schattenstoß beim Festhalten
        else sfx('whoosh', { x: fx.x, pitch: 0.6, vol: 0.6 });
        break;
      case 'morph': {
        // Verwandlung: Wolke + Funken in der Art der Figur, ihr Name schwebt hoch
        const f = fx.id ? st.fighters[fx.id] : undefined;
        const char = f?.char ?? 'self';
        const info = SMASH_CHARS[char];
        const burst = { self: 'puff', fuerst: 'shadow', flitz: 'puff', mira: 'spark', bolzen: 'smoke', kniff: 'confetti' } as const;
        this.juice.burst(fx.x, fx.y, burst[char], 26);
        this.juice.burst(fx.x, fx.y, 'smoke', 8);
        const ring = this.add.circle(fx.x, fx.y, 10, 0xffffff, 0).setStrokeStyle(3, Phaser.Display.Color.HexStringToColor(info.accent).color, 1);
        this.fxL.add(ring);
        this.tweens.add({ targets: ring, scale: 3, alpha: 0, duration: 420, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
        sfx('powerup', { x: fx.x, pitch: { self: 1.1, fuerst: 0.6, flitz: 1.5, mira: 1.25, bolzen: 0.5, kniff: 1.35 }[char] });
        const name = char === 'self' ? (fx.id ? (playerById(fx.id)?.name ?? info.name) : info.name) : info.name;
        this.floatText(fx.x, fx.y - 30, name, char === 'fuerst' ? '#c495e0' : info.accent);
        break;
      }
      case 'blink': {
        // Windsprung: Wirbel aus Luft beim Verschwinden und Auftauchen
        this.juice.burst(fx.x, fx.y, 'puff', fx.p >= 1 ? 10 : 6);
        const r = this.add.ellipse(fx.x, fx.y, 18, 26, 0xffffff, 0).setStrokeStyle(2, 0xdff6ff, 1);
        this.fxL.add(r);
        this.tweens.add({ targets: r, scaleX: 1.8, scaleY: 1.5, alpha: 0, duration: 260, onComplete: () => r.destroy() });
        sfx('whoosh', { x: fx.x, pitch: fx.p >= 1 ? 1.9 : 1.5, vol: 0.6 });
        break;
      }
      case 'pop': {
        // Funke/Ballon zerplatzt: bunter Sternenknall
        this.star(fx.x, fx.y, 0.7 + fx.p * 0.5, 0xff8ac8);
        this.juice.burst(fx.x, fx.y, 'confetti', 12);
        this.juice.burst(fx.x, fx.y, 'spark', 8);
        const ring = this.add.circle(fx.x, fx.y, 6, 0xffffff, 0).setStrokeStyle(2, 0xffd0ea, 1);
        this.fxL.add(ring);
        this.tweens.add({ targets: ring, scale: 4, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
        sfx('pop', { x: fx.x, pitch: 1.1, vol: 0.9 });
        sfx('crack', { x: fx.x, pitch: 1.6, vol: 0.4 });
        break;
      }
      case 'counter':
        // Konter: Blitz, Stern, Schriftzug – kurz anhalten
        this.star(fx.x, fx.y, 1.5, 0xffd0ea);
        this.juice.burst(fx.x, fx.y, 'spark', 14);
        this.floatText(fx.x, fx.y - 24, 'KONTER!', '#f07aa8');
        this.juice.hitStop(90);
        this.juice.zoomPunch(0.04, 220);
        sfx('select', { x: fx.x, pitch: 1.6 });
        sfx('hitHard', { x: fx.x, pitch: 1.2, delay: 0.04 });
        break;
      case 'spring':
        // Springfalle schnappt zu
        this.juice.burst(fx.x, fx.y, 'wood', 8);
        this.juice.burst(fx.x, fx.y, 'spark', 6);
        this.floatText(fx.x, fx.y - 14, 'BOING!', '#ffd25e');
        sfx('jump', { x: fx.x, pitch: 1.5 });
        sfx('bonk', { x: fx.x, delay: 0.03 });
        break;
      case 'stomp': {
        // Bodenwelle/Sturzstampfer: Staub zu beiden Seiten, Beben
        for (const dir of [-1, 1]) {
          const e = this.add.ellipse(fx.x + dir * 6, fx.y - 2, 14, 6, 0xf4efe2, 0.85);
          this.fxL.add(e);
          this.tweens.add({ targets: e, x: fx.x + dir * 34, scaleX: 2, alpha: 0, duration: 300, onComplete: () => e.destroy() });
        }
        this.juice.burst(fx.x, fx.y - 2, 'smoke', 8);
        this.cameras.main.shake(160, 0.01);
        sfx('boom', { x: fx.x, pitch: 0.55, vol: 0.8 });
        break;
      }
      case 'heal':
        this.floatText(fx.x, fx.y - 6, `-${SMASH.MEDIKIT_HEAL}%`, '#9ad65a');
        this.juice.burst(fx.x, fx.y + 8, 'confetti', 8);
        sfx('powerup', { x: fx.x, vol: 0.7 });
        break;
      case 'smash': {
        // Aufgeladener Schlag geht los: je voller, desto lauter, heller und wackliger
        const p = fx.p;
        sfx('whoosh', { x: fx.x, pitch: 1.05 - p * 0.45, vol: 0.6 + p * 0.5 });
        if (p > 0.35) sfx('crack', { x: fx.x, pitch: 1.6 - p * 0.6, vol: 0.3 + p * 0.4 });
        this.juice.burst(fx.x, fx.y, 'spark', 4 + Math.round(p * 14));
        this.star(fx.x, fx.y, 0.4 + p * 0.7, p > 0.8 ? 0xffd25e : 0xfff1b0);
        if (p > 0.6) this.cameras.main.shake(80 + p * 80, 0.003 + p * 0.004);
        break;
      }
      case 'wave':
        // Amboss schlägt auf: Druckwelle, Funken, Krach
        for (const dir of [-1, 1]) {
          const e = this.add.ellipse(fx.x, fx.y - 2, 16, 6, 0xf4efe2, 0.9);
          this.fxL.add(e);
          this.tweens.add({ targets: e, x: fx.x + dir * 40, scaleX: 2.2, alpha: 0, duration: 320, onComplete: () => e.destroy() });
        }
        this.cameras.main.shake(140, 0.008);
        this.juice.burst(fx.x, fx.y - 2, 'spark', 10);
        this.juice.burst(fx.x, fx.y - 2, 'smoke', 6);
        sfx('boom', { x: fx.x, pitch: 0.8, vol: 0.7 });
        sfx('crack', { x: fx.x, pitch: 0.7, vol: 0.6, delay: 0.02 });
        break;
      case 'boom': {
        // Explosion (Rakete/Granate): Feuerball, Druckring, Funken und Rauch
        const r = 6 + fx.p * 4;
        const ball = this.add.circle(fx.x, fx.y, r, 0xf0973a, 0.95);
        const core = this.add.circle(fx.x, fx.y, r * 0.6, 0xfff1b0, 1);
        const ring = this.add.circle(fx.x, fx.y, r, 0xe0503f, 0).setStrokeStyle(3, 0xe0503f, 0.9);
        this.fxL.add([ball, core, ring]);
        this.tweens.add({ targets: ball, scale: 3.6, alpha: 0, duration: 340, ease: 'Cubic.Out', onComplete: () => ball.destroy() });
        this.tweens.add({ targets: core, scale: 2.6, alpha: 0, duration: 220, ease: 'Cubic.Out', onComplete: () => core.destroy() });
        this.tweens.add({ targets: ring, scale: 4.4, alpha: 0, duration: 300, onComplete: () => ring.destroy() });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
          const d = this.add.rectangle(fx.x, fx.y, 3, 3, i % 3 ? 0xf0973a : 0x2d1b12);
          this.fxL.add(d);
          this.tweens.add({ targets: d, x: fx.x + Math.cos(a) * 34, y: fx.y + Math.sin(a) * 26 + 10, alpha: 0, duration: 460, onComplete: () => d.destroy() });
        }
        this.juice.burst(fx.x, fx.y, 'fire', 22);
        this.juice.burst(fx.x, fx.y - 4, 'smoke', 10);
        this.cameras.main.shake(200, 0.011);
        this.juice.zoomPunch(0.03, 220);
        this.flash.setFillStyle(0xffd25e, 0.14);
        this.tweens.add({ targets: this.flash, fillAlpha: 0, duration: 200 });
        sfx('boom', { x: fx.x, vol: 0.9 });
        sfx('crack', { x: fx.x, pitch: 0.7, vol: 0.5, delay: 0.03 });
        break;
      }
      case 'spawn': {
        const ring = this.add.image(fx.x, fx.y + 4, ensureTex(this, 'sm_ring', A.ringPix));
        this.actL.add(ring);
        this.tweens.add({ targets: ring, y: ring.y + 30, alpha: 0, delay: 900, duration: 600, onComplete: () => ring.destroy() });
        sfx('jump', { x: fx.x, pitch: 0.8, vol: 0.7 });
        break;
      }
      case 'ko': {
        const fig = fx.id ? this.figs.get(fx.id) : undefined;
        if (fig) fig.root.setVisible(false);
        this.cameras.main.shake(320, 0.016);
        sfx('ko', { x: fx.x });
        this.juice.slowMo(0.4, 600);
        this.juice.zoomPunch(0.08, 400);
        this.flash.setFillStyle(0xffffff, 0.55);
        this.tweens.add({ targets: this.flash, fillAlpha: 0, duration: 300 });
        // Lichtstrahl am Bildschirmrand, wo die Figur rausgeflogen ist
        const sx = Phaser.Math.Clamp(fx.x, 0, WORLD.W);
        const sy = Phaser.Math.Clamp(fx.y, 0, HUD_Y);
        const ang = Math.atan2(135 - sy, 240 - sx);
        for (let i = -2; i <= 2; i++) {
          const beam = this.add.rectangle(sx, sy, 160, 10 - Math.abs(i) * 3, i === 0 ? 0xffffff : color, 0.9).setOrigin(0, 0.5).setRotation(ang + i * 0.16);
          this.hud.add(beam);
          this.tweens.add({ targets: beam, scaleX: 0.1, alpha: 0, duration: 650, ease: 'Cubic.In', onComplete: () => beam.destroy() });
        }
        const name = fx.id ? (playerById(fx.id)?.name ?? '') : '';
        const f = fx.id ? st.fighters[fx.id] : undefined;
        // In der Wiederholung steht der Titel schon im Overlay
        if (this.replay.active) break;
        this.pop('K.O.!', f && f.state === 'out' ? `${name} ist raus!` : name, 900);
        if (f && f.state === 'out') say(`${spokenName(name)} ist raus!`);
        break;
      }
    }
  }

  private star(x: number, y: number, scale: number, color: number) {
    const g = this.add.graphics({ x, y });
    const pts: Phaser.Types.Math.Vector2Like[] = [];
    for (let i = 0; i < 16; i++) {
      const r = i % 2 ? 4 : 11;
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    g.fillStyle(color, 1).fillPoints(pts, true);
    g.lineStyle(1, 0x2d1b12, 1).strokePoints(pts, true);
    g.setScale(scale * 0.6);
    this.fxL.add(g);
    this.tweens.add({ targets: g, scale: scale, alpha: 0, duration: 240, onComplete: () => g.destroy() });
  }

  private floatText(x: number, y: number, text: string, color: string) {
    const t = txt(this, x, y, text, { color });
    this.fxL.add(t);
    this.tweens.add({ targets: t, y: y - 16, alpha: 0, delay: 300, duration: 600, onComplete: () => t.destroy() });
  }

  // ---------------------------------------------------------------- Bild für Bild

  update(time: number, delta: number) {
    const s = this.buf.sample();
    if (!s) return;
    const { a, b, f } = s;
    // Wiederholung: Items/Geschosse aus dem gezeigten Stand
    if (this.replay.active) this.syncObjects(b);
    // Kampfzeit (bewegliche Plattformen) läuft mit der Wiedergabe-Uhr – steht also auch im Hit-Stop
    const t = lerp(a.t, b.t, f);
    for (const pl of this.plats) {
      const pos = platformPos(pl.p, t);
      pl.img.setPosition(pos.x + pl.ox, pos.y + pl.oy);
    }
    for (const id of Object.keys(b.fighters)) {
      const fb = b.fighters[id];
      const fa = a.fighters[id] ?? fb;
      this.updateFig(id, fb, lerpJump(fa.x, fb.x, f, 70), lerpJump(fa.y, fb.y, f, 70), time, delta);
    }
    const spin = delta * this.buf.rate;
    for (const p of b.projectiles) {
      const img = this.projs.get(p.id);
      if (!img) continue;
      const pa = a.projectiles.find((q) => q.id === p.id) ?? p;
      const x = lerp(pa.x, p.x, f);
      const y = lerp(pa.y, p.y, f);
      img.setPosition(x, y);
      if (p.type === 'bumerang') img.rotation += spin * 0.03 * Math.sign(p.vx || 1);
      else if (p.type === 'shuriken') img.rotation += spin * 0.045 * Math.sign(p.vx || 1);
      else if (p.type === 'karte') img.rotation += spin * 0.02 * Math.sign(p.vx || 1);
      else if (p.type === 'stern' || p.type === 'funke') {
        // Sternkugel pulsiert und zieht Funken hinter sich her
        const base = p.type === 'stern' ? 0.55 + (p.p ?? 0) * 0.9 : 1;
        img.setScale(base * (1 + Math.sin(time / 55) * 0.08));
        if (p.type === 'funke') img.rotation += spin * 0.01;
        const last = this.trailAt.get(p.id) ?? 0;
        if (time - last > 50) {
          this.trailAt.set(p.id, time);
          this.juice.burst(x, y, 'spark', 1);
        }
      } else if (p.type === 'faust') {
        // Raketenfaust: Flamme und Rauch am Ende
        img.setFlipX(p.vx < 0);
        const last = this.trailAt.get(p.id) ?? 0;
        if (time - last > 40) {
          this.trailAt.set(p.id, time);
          const back = x - Math.sign(p.vx || 1) * 9;
          this.juice.burst(back, y, 'fire', 2);
          this.juice.burst(back, y, 'smoke', 1);
        }
      } else if (p.type === 'welle') {
        img.setFlipX(p.vx < 0).setScale(1, 1 + Math.sin(time / 40) * 0.12);
        const last = this.trailAt.get(p.id) ?? 0;
        if (time - last > 70) {
          this.trailAt.set(p.id, time);
          this.juice.burst(x, y + 2, 'smoke', 1);
        }
      } else if (p.type === 'falle') img.setAlpha(p.armed ? 1 : 0.6).setAngle(0);
      else if (p.type === 'laser') img.setFlipX(p.vx < 0);
      else if (p.type === 'rakete') {
        img.setFlipX(p.vx < 0);
        // Rauchspur + Flamme am Heck
        const last = this.trailAt.get(p.id) ?? 0;
        if (time - last > 40) {
          this.trailAt.set(p.id, time);
          const back = x - Math.sign(p.vx || 1) * 8;
          this.juice.burst(back, y, 'smoke', 1);
          this.juice.burst(back, y, 'fire', 2);
        }
      } else if (p.type === 'granate') {
        // Liegt sie, dreht sie sich nicht mehr; kurz vor der Explosion blinkt sie immer schneller rot
        if (p.vx || p.vy) img.rotation += spin * 0.012 * Math.sign(p.vx || 1);
        const fuse = p.fuse ?? 0;
        const rate = fuse > 0.75 ? 60 : fuse > 0.45 ? 120 : 240;
        if (fuse > 0.2 && Math.floor(time / rate) % 2) img.setTintFill(0xff4a3a);
        else img.clearTint();
      } else img.rotation += spin * 0.012 * Math.sign(p.vx || 1);
    }
    for (const it of b.items) {
      const ia = a.items.find((q) => q.id === it.id) ?? it;
      this.items.get(it.id)?.setPosition(lerp(ia.x, it.x, f), lerp(ia.y, it.y, f) + Math.sin(time / 200 + it.id) * 0.8);
    }
    this.drawBeams(b, time);
    this.updateCamera(b);
    if (!this.replay.active) this.updateMarkers(b);
  }

  private updateFig(id: string, f: SmashFighter, x: number, y: number, time: number, delta: number) {
    const g = this.figs.get(id);
    if (!g) return;
    const show = f.state === 'fight';
    if (!show) {
      g.root.setVisible(false);
      g.visible = false;
      return;
    }
    g.x = x;
    g.y = y;
    g.visible = true;
    // Windsprung: kurz ganz verschwunden
    g.root.setVisible(!f.vanish).setPosition(g.x, g.y);
    this.applyChar(id, g, f.char ?? 'self');
    const H = bodyH(f);
    const fu = f.char === 'fuerst';
    const body = SMASH_BODY[f.char ?? 'self'];

    const S = SMASH.SCALE;
    const img = g.img;
    img.setFlipX(f.face < 0).setOrigin(0.5, 1).setPosition(0, 0).setScale(S).setAngle(0).clearTint();
    g.root.setAlpha(f.away ? 0.4 : f.inv ? (Math.floor(time / 80) % 2 ? 0.45 : 0.9) : 1); // away = Verbindung weg
    g.shield.setVisible(f.anim === 'shield').setY(-H / 2);
    g.tag.setY(-H - 18);
    g.prop.setVisible(false);
    g.swoosh.clear();

    if (f.atkSeq !== g.atkSeq) {
      if (g.atkSeq >= 0) {
        g.atkAt = time;
        g.atkAnim = f.anim;
        g.atkPow = f.pow ?? 0;
        if (fu && f.anim === 'spec') this.fuerstSound(f, g.x);
        else if (f.char && f.anim === 'spec') charMoveSound(f, g.x);
      }
      g.atkSeq = f.atkSeq;
    }
    // Finsterfaust: Moment des Zuschlags merken (Ausholen vorbei)
    const charging = f.move === 'faust' && f.charge !== undefined;
    if (g.charging && !charging && f.move === 'faust') {
      g.releaseAt = time;
      sfx('whoosh', { x: g.x, pitch: 0.55 });
      this.juice.burst(g.x + f.face * 16, g.y - H * 0.6, 'shadow', 8);
    }
    g.charging = charging;
    if (f.anim !== 'hurt') g.spin = 0;

    switch (f.anim) {
      case 'run':
        img.setAngle(f.face * 7);
        break;
      case 'air':
        img.setScale(S * (f.vy < 0 ? 0.94 : 1), S * (f.vy < 0 ? 1.06 : 1));
        // Salto beim Luftsprung
        if (f.jumps < body.airJumps && f.vy < -150) img.setAngle(((time / 2) % 360) * f.face);
        break;
      case 'crouch':
        img.setScale(S * 1.1, S * 0.72);
        break;
      case 'shield':
        g.shield.setRadius((7 + (15 * f.shield) / 100) * (H / SMASH.H)).setFillStyle(g.color, 0.35);
        break;
      case 'hurt': {
        g.spin += delta * this.buf.rate * 0.7 * (f.vx >= 0 ? 1 : -1);
        img.setAngle(g.spin).setPosition(0, -H / 2).setOrigin(0.5, 0.5);
        if (Math.floor(time / 60) % 2) img.setTintFill(0xffffff);
        const speed = Math.hypot(f.vx, f.vy);
        if (speed > 200 && time - g.trailAt > 35) {
          g.trailAt = time;
          const puff = this.add.circle(g.x, g.y - H / 2, 3 + Math.min(5, speed / 120), speed > 420 ? 0xffd25e : 0xf4efe2, 0.8);
          this.fxL.add(puff);
          this.tweens.add({ targets: puff, scale: 0.2, alpha: 0, duration: 380, onComplete: () => puff.destroy() });
        }
        break;
      }
      case 'stun':
      case 'dizzy':
        if (f.held) {
          // Vom Finsterfürsten gepackt: zappelt in Schattenflammen
          img.setAngle(Math.sin(time / 40) * 8);
          if (Math.floor(time / 90) % 2) img.setTint(0xc8a0ff);
          this.darkTrail(g, time, H);
          break;
        }
        img.setAngle(Math.sin(time / 90) * 10);
        this.drawStars(g, time, H);
        break;
      case 'throw':
        img.setX(f.face * 3).setAngle(f.face * 10);
        break;
      case 'shoot':
        // Rückstoß des Schusses: kurz nach hinten gelehnt
        img.setX(-f.face * 1.5).setAngle(-f.face * 5);
        break;
      case 'spec':
        if (fu) this.drawFuerstMove(g, f, time, H);
        else if (f.char) drawCharMove(this.moveScene, g, f, time, H);
        else drawGadget(this.moveScene, g, f, time, H);
        break;
      default:
        if (ATTACK_ANIMS.has(f.anim)) {
          img.setX(f.face * 2).setAngle(f.anim === 'up' ? 0 : f.face * 8);
          if (f.anim === 'down') img.setScale(S * 1.1, S * 0.8);
        }
    }
    // Rüstung (Finsterfaust beim Ausholen: violett, Rammbock: glühend orange) flackert
    if (f.armor && Math.floor(time / 70) % 2) img.setTint(f.char === 'bolzen' ? 0xffc080 : 0xd8b8ff);
    if (f.load !== undefined) this.drawLoad(g, f, time, H);
    else g.load = 0;
    // Spezialmoves in der Luft in Sprunghaltung (Fürst: nur Schattensprung und Sturztritt, wie gehabt)
    const airMove = f.anim === 'spec' && (fu ? f.move === 'sprung' || (f.move === 'tritt' && !f.ground) : !f.ground && (!!f.char || f.special === 'amboss'));
    playAvatar(img, f.anim === 'run' ? 'walk' : f.anim === 'air' || airMove ? 'jump' : f.anim === 'hurt' || f.anim === 'stun' || f.anim === 'dizzy' ? 'hit' : 'idle', fu && f.anim === 'run' ? 0.8 : 1);
    // Wisch-Effekt des Angriffs (nicht beim Aufladen – der kommt erst beim Loslassen, aufgeladen größer)
    const since = time - g.atkAt;
    const swooshMs = 240 + g.atkPow * 120;
    if (since < swooshMs && ATTACK_ANIMS.has(g.atkAnim) && f.load === undefined) this.drawSwoosh(g, g.atkAnim, f.face, 1 - since / swooshMs, H, g.atkPow);

    if (f.hold) {
      // Waffe in der Hand, zeigt in Blickrichtung (Raketenwerfer auf der Schulter); beim Schuss kurzer Rückstoß
      const shoot = f.anim === 'shoot' ? -f.face * 2 : 0;
      const werfer = f.hold === 'werfer';
      const empty = f.ammo === 0;
      g.held
        .setTexture(this.itemTex(f.hold))
        .setVisible(true)
        .setOrigin(0.5, 0.5)
        .setFlipX(f.face < 0)
        .setAngle(f.hold === 'granate' || f.hold === 'medikit' ? 0 : f.anim === 'shoot' ? -f.face * 8 : 0)
        .setPosition(f.face * (werfer ? 5 : 11) + shoot, -H * (werfer ? 0.74 : 0.6))
        .setAlpha(empty ? 0.75 : 1);
      if (f.anim === 'shoot' && time - g.atkAt < 90) {
        // Mündungsblitz an der Waffe
        const mx = f.face * (werfer ? 17 : 19);
        const my = -H * (werfer ? 0.74 : 0.62);
        g.swoosh.fillStyle(werfer ? 0xffd25e : 0xff3d6e, 0.9).fillCircle(mx, my, werfer ? 5 : 3.5);
        g.swoosh.fillStyle(0xffffff, 1).fillCircle(mx, my, werfer ? 2.5 : 1.5);
      }
    } else g.held.setVisible(false);
  }

  /** Schlag wird aufgeladen: zurücklehnen, gelbweiß flackern (immer schneller), Funken werden in die Faust gesogen */
  private drawLoad(g: Fig, f: SmashFighter, time: number, H: number) {
    const load = f.load ?? 0;
    const img = g.img;
    const face = f.face;
    if (g.load === 0) sfx('powerup', { x: g.x, pitch: 0.7, vol: 0.45 });
    if (load >= 1 && g.load < 1) {
      sfx('select', { x: g.x, pitch: 1.5, vol: 0.6 });
      this.juice.burst(g.x - face * 8, g.y - H * 0.6, 'spark', 8);
    }
    g.load = Math.max(0.01, load);
    const up = f.anim === 'up';
    const down = f.anim === 'down';
    img.setX(-face * (2 + load * 2)).setAngle(up ? -face * 4 : down ? face * 4 : -face * (6 + load * 6));
    img.setScale(SMASH.SCALE * (1 + load * 0.06), SMASH.SCALE * (1 - load * 0.06));
    const rate = Math.max(45, 140 - load * 100);
    if (Math.floor(time / rate) % 2) img.setTint(load >= 1 ? 0xffffff : 0xfff1a0);
    // Glühen an der Faust
    const fx = up ? face * 2 : down ? -face * 10 : -face * 9;
    const fy = up ? -H * 0.85 : down ? -H * 0.3 : -H * 0.6;
    const r = 2 + load * 5 + Math.sin(time / 45) * 0.8;
    const s = g.swoosh;
    s.fillStyle(0xf0973a, 0.35 + load * 0.25).fillCircle(fx, fy, r + 3);
    s.fillStyle(0xffd25e, 0.9).fillCircle(fx, fy, r);
    s.fillStyle(0xffffff, 0.95).fillCircle(fx, fy, r * 0.45);
    if (time - g.loadAt > 70 - load * 30) {
      g.loadAt = time;
      const a = Math.random() * Math.PI * 2;
      const d = this.add.rectangle(g.x + fx + Math.cos(a) * 18, g.y + fy + Math.sin(a) * 14, 2, 2, 0xffd25e, 1).setBlendMode(Phaser.BlendModes.ADD);
      this.fxL.add(d);
      this.tweens.add({ targets: d, x: g.x + fx, y: g.y + fy, alpha: 0.3, duration: 200, onComplete: () => d.destroy() });
      if (load > 0.5) this.juice.burst(g.x + fx, g.y + fy, 'spark', 1);
    }
  }

  /** Töne beim Start eines Fürsten-Moves */
  private fuerstSound(f: SmashFighter, x: number) {
    switch (f.move) {
      case 'faust':
        sfx('powerup', { x, pitch: 0.45, vol: 0.8 });
        break;
      case 'griff':
        sfx('whoosh', { x, pitch: 0.7 });
        break;
      case 'sprung':
        sfx('jump', { x, pitch: 0.6 });
        sfx('whoosh', { x, pitch: 0.8, delay: 0.04 });
        break;
      case 'tritt':
        sfx('whoosh', { x, pitch: 0.9 });
        break;
    }
  }

  /** Spezialmoves des Finsterfürsten: Haltung des Sprites + violette Schatten-Effekte (Koordinaten relativ zu den Füßen) */
  private drawFuerstMove(g: Fig, f: SmashFighter, time: number, H: number) {
    const img = g.img;
    const s = g.swoosh;
    const face = f.face;
    switch (f.move) {
      case 'faust': {
        if (f.charge !== undefined) {
          // Ausholen: zurücklehnen, die Faust glüht immer stärker, Funken werden angesogen
          img.setX(-face * 2).setAngle(-face * 8);
          const fx = -face * 9;
          const fy = -H * 0.55;
          const r = 2 + f.charge * 7 + Math.sin(time / 50) * 0.8;
          s.fillStyle(0x3a1d5c, 0.5).fillCircle(fx, fy, r + 3);
          s.fillStyle(0x9b5fc0, 0.85).fillCircle(fx, fy, r);
          s.fillStyle(0xf2dcff, 0.95).fillCircle(fx, fy, r * 0.4);
          if (time - g.trailAt > 50) {
            g.trailAt = time;
            const a = Math.random() * Math.PI * 2;
            const d = this.add.rectangle(g.x + fx + Math.cos(a) * 20, g.y + fy + Math.sin(a) * 16, 2, 2, 0xb77cff, 1);
            this.fxL.add(d);
            this.tweens.add({ targets: d, x: g.x + fx, y: g.y + fy, alpha: 0.2, duration: 220, onComplete: () => d.destroy() });
          }
        } else {
          // Zuschlag: nach vorn geworfen, violette Druckwelle vor der Faust
          img.setX(face * 4).setAngle(face * 12);
          const k = Math.max(0, 1 - (time - g.releaseAt) / 260);
          if (k > 0) {
            s.fillStyle(0x9b5fc0, 0.7 * k).fillCircle(face * 22, -H * 0.6, 7 + (1 - k) * 10);
            s.lineStyle(2, 0xf2dcff, k).strokeCircle(face * 22, -H * 0.6, 5 + (1 - k) * 15);
          }
        }
        break;
      }
      case 'griff':
        // Vorstürmen mit ausgestreckter Hand voller Schattenflammen
        img.setX(face * 3).setAngle(face * 16);
        s.fillStyle(0x6c2fb0, 0.8).fillCircle(face * 15, -H * 0.62, 5 + Math.sin(time / 40) * 1.5);
        s.fillStyle(0xb77cff, 0.95).fillCircle(face * 15, -H * 0.62, 2.5);
        this.darkTrail(g, time, H);
        break;
      case 'sprung':
        // Steil nach oben, Schattenwirbel über dem Kopf
        img.setScale(SMASH.SCALE * 0.92, SMASH.SCALE * 1.1).setAngle(face * 6);
        s.lineStyle(3, 0x9b5fc0, 0.85);
        s.beginPath();
        s.arc(0, -H - 2, 12, Phaser.Math.DegToRad(190 + (time / 3) % 40), Phaser.Math.DegToRad(350 + (time / 3) % 40), false);
        s.strokePath();
        this.darkTrail(g, time, H);
        break;
      case 'tritt':
        // Am Boden Rutschtritt (nach hinten gelehnt), in der Luft schräg nach unten
        img.setAngle(face * (f.ground ? -18 : 32));
        s.fillStyle(0x9b5fc0, 0.8).fillCircle(face * 11, -5, 4.5);
        s.fillStyle(0xf2dcff, 0.9).fillCircle(face * 11, -5, 2);
        this.darkTrail(g, time, H);
        break;
      default:
        img.setX(face * 3).setAngle(face * 10);
    }
  }

  /** Spur aus Schattenflammen hinter dem Fürsten */
  private darkTrail(g: Fig, time: number, H: number) {
    if (time - g.trailAt < 30) return;
    g.trailAt = time;
    const puff = this.add.circle(g.x + (Math.random() - 0.5) * 6, g.y - H / 2 + (Math.random() - 0.5) * H * 0.6, 2.5 + Math.random() * 2.5, Math.random() < 0.5 ? 0x6c2fb0 : 0x9b5fc0, 0.75);
    this.fxL.add(puff);
    this.tweens.add({ targets: puff, y: puff.y - 6, scale: 0.2, alpha: 0, duration: 340, onComplete: () => puff.destroy() });
  }

  private drawSwoosh(g: Fig, anim: string, face: number, a: number, H = SMASH.H, pow = 0) {
    const s = g.swoosh;
    // Größere Figur (Finsterfürst): größere Bögen · aufgeladen: noch größer, dicker und goldener
    const k = (H / SMASH.H) * (1 + pow * 0.35);
    const arc = (cx: number, cy: number, r0: number, from: number, to: number) => {
      const r = r0 * k;
      cx *= k;
      if (pow > 0) {
        s.lineStyle(5 + pow * 6, 0xf0973a, a * 0.5 * pow);
        s.beginPath();
        s.arc(cx, cy, r, Phaser.Math.DegToRad(from), Phaser.Math.DegToRad(to), false);
        s.strokePath();
      }
      s.lineStyle(5 + pow * 3, pow > 0.5 ? 0xfff1b0 : 0xffffff, a * 0.9);
      s.beginPath();
      s.arc(cx, cy, r, Phaser.Math.DegToRad(from), Phaser.Math.DegToRad(to), false);
      s.strokePath();
      s.lineStyle(2, pow > 0.5 ? 0xffd25e : g.color, a);
      s.beginPath();
      s.arc(cx, cy, r, Phaser.Math.DegToRad(from), Phaser.Math.DegToRad(to), false);
      s.strokePath();
    };
    switch (anim) {
      case 'jab':
        arc(face * 10, -H * 0.68, 10, face > 0 ? -50 : 130, face > 0 ? 50 : 230);
        break;
      case 'side':
        arc(face * 12, -H * 0.68, 15, face > 0 ? -70 : 110, face > 0 ? 70 : 250);
        break;
      case 'up':
        arc(0, -H - 4, 15, 190, 350);
        break;
      case 'down':
        arc(-14, -3, 10, 100, 250);
        arc(14, -3, 10, -70, 80);
        break;
      case 'nair':
        arc(0, -H / 2, 18, 0, 360);
        break;
      case 'dair':
        arc(0, -2, 12, 20, 160);
        break;
    }
  }

  private drawStars(g: Fig, time: number, H = SMASH.H) {
    const s = g.swoosh;
    for (let i = 0; i < 3; i++) {
      const a = time / 180 + (i * Math.PI * 2) / 3;
      s.fillStyle(0xffd25e, 1).fillRect(Math.cos(a) * 10 - 1.5, -H - 6 + Math.sin(a) * 3 - 1.5, 3, 3);
    }
  }

  private drawBeams(st: SmashState, time: number) {
    const g = this.beamG;
    g.clear();
    for (const b of st.beams) drawBeam(g, b, time);
  }

  // ---------------------------------------------------------------- Kamera & Randmarker

  private updateCamera(st: SmashState) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [id, f] of Object.entries(st.fighters)) {
      if (f.state !== 'fight') continue;
      const g = this.figs.get(id);
      const fx = Phaser.Math.Clamp(g?.x ?? f.x, 60, 420);
      const fy = Phaser.Math.Clamp(g?.y ?? f.y, 40, 215);
      x0 = Math.min(x0, fx);
      x1 = Math.max(x1, fx);
      y0 = Math.min(y0, fy - SMASH.H);
      y1 = Math.max(y1, fy);
    }
    if (!Number.isFinite(x0) || st.sub !== 'fight') {
      x0 = 90;
      x1 = 390;
      y0 = 80;
      y1 = 210;
    }
    const z = Phaser.Math.Clamp(Math.min(WORLD.W / (x1 - x0 + 200), HUD_Y / (y1 - y0 + 120)), 1, 1.3);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2 + 14;
    this.cam.z += (z - this.cam.z) * 0.04;
    this.cam.x += (cx - this.cam.x) * 0.06;
    this.cam.y += (cy - this.cam.y) * 0.06;
    this.cameras.main.setZoom(this.cam.z * this.juice.zoom).centerOn(this.cam.x, this.cam.y);
  }

  private updateMarkers(st: SmashState) {
    const cam = this.cameras.main;
    const wv = cam.worldView;
    for (const [id, f] of Object.entries(st.fighters)) {
      const g = this.figs.get(id);
      let m = this.markers.get(id);
      if (!g || f.state !== 'fight') {
        m?.setVisible(false);
        continue;
      }
      const sx = (g.x - wv.x) * cam.zoom;
      const sy = (g.y - SMASH.H / 2 - wv.y) * cam.zoom;
      const off = sx < -4 || sx > WORLD.W + 4 || sy < -4 || sy > HUD_Y;
      if (!off) {
        m?.setVisible(false);
        continue;
      }
      const ptKey = this.portraitKey(id, f.char, g.color);
      if (!m) {
        m = this.add.container(0, 0);
        m.add(this.add.circle(0, 0, 12, g.color, 1).setStrokeStyle(2, 0x2d1b12));
        if (ptKey) m.add(this.add.image(0, 1, ptKey).setOrigin(0.5, 0.5).setName('pt'));
        this.hud.add(m);
        this.markers.set(id, m);
      }
      const pt = m.getByName('pt') as Phaser.GameObjects.Image | null;
      if (pt && ptKey && pt.texture.key !== ptKey) pt.setTexture(ptKey);
      m.setVisible(true).setPosition(Phaser.Math.Clamp(sx, 14, WORLD.W - 14), Phaser.Math.Clamp(sy, 14, HUD_Y - 14));
    }
  }
}
