import Phaser from 'phaser';
import type { GameState, Team } from '../../shared/types';
import { TEAM_INFO, WORLD } from '../../shared/flunky';
import { type GcColor, type GcState, gcMajority, gcMaxGuesses, gcOther } from '../../shared/geheimcode';
import { GC_GRID, GC_LAMP, cardPix, coverPix, gcCardPos, paintKartentisch } from '../art/geheimcode';
import { bus, getState, playerById } from './store';
import { ensurePortrait } from './textures';
import { pcol } from './playerColor';
import { GOLD, background, ensureTex, fitText, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

const INK = '#2d1b12';
/** Teamfarben als Tinte auf hellem Papier (Gelb wäre auf dem Fernschreiber-Streifen kaum lesbar) */
const TEAM_INK: Record<Team, string> = { A: '#8a5a00', B: '#1d5f86' };
const COVER_INK: Record<GcColor, string> = { A: '#3d2a08', B: '#fff4d6', n: '#3a3328', x: '#fff4d6' };
const up = (s: string) => s.toLocaleUpperCase('de-DE');

interface CardView {
  c: Phaser.GameObjects.Container;
  paper: Phaser.GameObjects.Image;
  word: Phaser.GameObjects.Text;
  cover: Phaser.GameObjects.Image;
  coverWord: Phaser.GameObjects.Text;
  shown: GcColor | null;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ph: number;
}

/**
 * Geheimcode am TV: Lagezentrum von oben (Kulisse `client/art/geheimcode.ts`) – 20 Karteikarten auf dem Stadtplan unter
 * der Hängelampe. Oben links/rechts die Akten der Teams (offene Agenten, Funker), in der Mitte der Fernschreiber-Streifen:
 * der Hinweis tippt sich Buchstabe für Buchstabe hinein. Stimmen stecken als Nadeln in Spielerfarbe an den Karten,
 * die Karte mit Mehrheit pulsiert. Aufdecken: Karte dreht sich (Agent, Passant oder ALARM mit Rundumlicht).
 * Unten die Dienstausweise beider Teams (Funker markiert). Am Ende dreht sich der ganze Lageplan um.
 */
export class GeheimcodeScene extends Phaser.Scene {
  private cards: CardView[] = [];
  private wordsKey = '';
  private hud!: Phaser.GameObjects.Container;
  private badges!: Phaser.GameObjects.Container;
  private votesG!: Phaser.GameObjects.Graphics;
  private fxG!: Phaser.GameObjects.Graphics;
  private ambG!: Phaser.GameObjects.Graphics;
  private juice!: Juice;
  private phaseKey = '';
  private hudKey = '';
  private badgeKey = '';
  private voteKey = '';
  private lastSeq = 0;
  private lastVoteCount = 0;
  private spokenTurn = -1;
  private spokenClue = -1;
  /** Karte mit dem ALARM (Rundumlicht), −1 = keiner */
  private alarmAt = -1;
  private motes: Mote[] = [];
  private ready: number | null = null;
  private readyTeam: Team = 'A';
  /** Fernschreiber: Text tippt sich hinein */
  private tape: Phaser.GameObjects.Text | null = null;
  private tapeFull = '';
  private tapeShown = 0;
  private tapeAt = 0;
  private tapeClue = '';
  private cursor: Phaser.GameObjects.Text | null = null;
  private overShown = false;

  constructor() {
    super('geheimcode');
  }

  create() {
    this.cards = [];
    this.wordsKey = '';
    this.phaseKey = '';
    this.hudKey = '';
    this.badgeKey = '';
    this.voteKey = '';
    this.lastSeq = 0;
    this.lastVoteCount = 0;
    this.spokenTurn = -1;
    this.spokenClue = -1;
    this.alarmAt = -1;
    this.ready = null;
    this.tape = null;
    this.tapeFull = '';
    this.tapeShown = 0;
    this.tapeAt = 0;
    this.tapeClue = '';
    this.cursor = null;
    this.overShown = false;
    this.motes = Array.from({ length: 18 }, () => ({
      x: GC_LAMP.x + (Math.random() - 0.5) * 300,
      y: GC_LAMP.y + (Math.random() - 0.5) * 160,
      vx: (Math.random() - 0.5) * 4,
      vy: (Math.random() - 0.5) * 3,
      ph: Math.random() * 6,
    }));

    background(this, 'geheimcode', WORLD.W, WORLD.H, paintKartentisch);
    this.ambG = this.add.graphics().setDepth(-800).setBlendMode(Phaser.BlendModes.ADD);
    this.votesG = this.add.graphics().setDepth(300);
    this.fxG = this.add.graphics().setDepth(400);
    this.badges = this.add.container(0, 0).setDepth(700);
    this.hud = this.add.container(0, 0).setDepth(800);
    this.juice = new Juice(this, { depth: 1700 });

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    const s = getState();
    if (s) this.render(s);
  }

  // ---------------------------------------------------------------- Frame

  update(_t: number, dtMs: number) {
    const s = getState();
    const g = s?.mini?.kind === 'geheimcode' ? s.mini.state : null;
    if (!g) return;
    const dt = Math.min(0.1, dtMs / 1000);
    const t = performance.now() / 1000;

    // Lampe: leichtes Flackern, Staub im Lichtkegel
    const a = this.ambG.clear();
    const flick = 0.035 + Math.sin(t * 7.3) * 0.006 + (Math.random() < 0.02 ? -0.02 : 0);
    a.fillStyle(0xffd590, flick).fillEllipse(GC_LAMP.x, GC_LAMP.y, 360, 200);
    a.fillStyle(0xffe2a8, flick * 0.8).fillEllipse(GC_LAMP.x, GC_LAMP.y, 200, 110);
    for (const m of this.motes) {
      m.x += m.vx * dt + Math.sin(t * 0.7 + m.ph) * 2 * dt;
      m.y += m.vy * dt + Math.cos(t * 0.5 + m.ph) * 2 * dt;
      const d = Math.hypot((m.x - GC_LAMP.x) / 180, (m.y - GC_LAMP.y) / 100);
      if (d > 1) {
        m.x = GC_LAMP.x + (Math.random() - 0.5) * 200;
        m.y = GC_LAMP.y + (Math.random() - 0.5) * 100;
      }
      a.fillStyle(0xfff0c8, 0.25 * (1 - d) * (0.6 + 0.4 * Math.sin(t * 2 + m.ph))).fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
    }

    // Mehrheit: Rahmen pulsiert in Teamfarbe
    const f = this.fxG.clear();
    if (this.ready !== null && this.ready >= 0 && g.sub === 'guess') {
      const p = gcCardPos(this.ready);
      const k = 0.55 + 0.45 * Math.sin(t * 8);
      f.lineStyle(2, TEAM_INFO[this.readyTeam].colorNum, k).strokeRect(p.x - GC_GRID.cw / 2 - 2, p.y - GC_GRID.ch / 2 - 2, GC_GRID.cw + 4, GC_GRID.ch + 4);
      f.lineStyle(1, 0xffffff, k * 0.7).strokeRect(p.x - GC_GRID.cw / 2 - 3, p.y - GC_GRID.ch / 2 - 3, GC_GRID.cw + 6, GC_GRID.ch + 6);
    }
    // ALARM: Rundumlicht über der Karte, rot pulsierender Raum
    if (this.alarmAt >= 0) {
      const p = gcCardPos(this.alarmAt);
      const ang = t * 5;
      f.setBlendMode(Phaser.BlendModes.ADD);
      for (const off of [0, Math.PI]) {
        const a0 = ang + off;
        f.fillStyle(0xff2a1a, 0.16).fillTriangle(p.x, p.y, p.x + Math.cos(a0 - 0.25) * 260, p.y + Math.sin(a0 - 0.25) * 260, p.x + Math.cos(a0 + 0.25) * 260, p.y + Math.sin(a0 + 0.25) * 260);
      }
      f.fillStyle(0xff2a1a, 0.05 + 0.05 * Math.sin(t * 10)).fillRect(0, 0, WORLD.W, WORLD.H);
    } else f.setBlendMode(Phaser.BlendModes.NORMAL);

    // Fernschreiber tippt
    if (this.tape && this.tapeShown < this.tapeFull.length && performance.now() >= this.tapeAt) {
      this.tapeShown += 1;
      this.tapeAt = performance.now() + 70;
      this.tape.setText(this.tapeFull.slice(0, this.tapeShown));
      fitText(this.tape, 228, 0.5);
      if (this.tapeFull[this.tapeShown - 1] !== ' ') sfx('tick', { pitch: 1.6 + Math.random() * 0.3, vol: 0.35 });
    }
    if (this.cursor) this.cursor.setVisible(t % 1 < 0.55);
  }

  // ---------------------------------------------------------------- Zustand

  private render(s: GameState) {
    if (s.mini?.kind !== 'geheimcode') return;
    const g = s.mini.state;
    const fresh = this.buildCards(g);
    this.ready = g.ready;
    this.readyTeam = g.turn;

    const pk = `${g.sub}-${g.phaseNo}`;
    if (pk !== this.phaseKey) {
      this.phaseKey = pk;
      this.onPhase(g);
    }
    if (fresh) {
      // TV neu geladen: aufgedeckte Karten ohne Animation zeigen
      g.open.forEach((c, i) => c && this.setCover(i, c, 1));
      this.lastSeq = g.last?.seq ?? 0;
      const al = g.open.indexOf('x');
      this.alarmAt = al;
    } else if (g.last && g.last.seq > this.lastSeq) {
      this.lastSeq = g.last.seq;
      this.onReveal(g);
    }
    if (g.sub === 'over' && g.key && !this.overShown) {
      this.overShown = true;
      this.revealAll(g, fresh);
    }

    const nVotes = Object.keys(g.votes).length;
    if (g.sub === 'guess' && nVotes > this.lastVoteCount) sfx('pop', { pitch: 1.2 + nVotes * 0.05, vol: 0.45 });
    this.lastVoteCount = g.sub === 'guess' ? nVotes : 0;

    const vk = JSON.stringify([g.sub, g.votes, g.ready, s.players.map((p) => [p.id, p.color])]);
    if (vk !== this.voteKey) {
      this.voteKey = vk;
      this.drawVotes(g);
    }
    const names = (ids: string[]) => ids.map((id) => [id, playerById(id)?.name, playerById(id)?.connected]);
    const hk = JSON.stringify([g.sub, g.turn, g.turnNo, g.clue, g.guesses, g.found, g.funker, names([g.funker.A ?? '', g.funker.B ?? '']), g.votes, g.ready, g.winner]);
    if (hk !== this.hudKey) {
      this.hudKey = hk;
      this.renderHud(g);
    }
    const bk = JSON.stringify([g.teams, g.funker, g.ex, g.turn, g.sub === 'over', names([...g.teams.A, ...g.teams.B]), s.players.map((p) => [p.id, p.color])]);
    if (bk !== this.badgeKey) {
      this.badgeKey = bk;
      this.renderBadges(g);
    }
  }

  /** Karten aufbauen (nur bei neuem Spiel) – true, wenn neu gebaut */
  private buildCards(g: GcState): boolean {
    const key = g.words.join('|');
    if (key === this.wordsKey) return false;
    this.wordsKey = key;
    for (const v of this.cards) v.c.destroy();
    this.cards = [];
    this.overShown = false;
    this.alarmAt = -1;
    this.lastSeq = 0;
    this.spokenTurn = -1;
    this.spokenClue = -1;
    this.tapeClue = '';
    const paperKey = ensureTex(this, 'gc_card', cardPix);
    g.words.forEach((w, i) => {
      const p = gcCardPos(i);
      const c = this.add.container(p.x, p.y).setDepth(100);
      const paper = this.add.image(-GC_GRID.cw / 2, -GC_GRID.ch / 2, paperKey).setOrigin(0, 0);
      const word = txt(this, 0, -3, up(w), { color: INK, shadow: false });
      fitText(word, GC_GRID.cw - 8, 0.55);
      word.setY(-word.displayHeight / 2 + 3);
      const cover = this.add.image(-GC_GRID.cw / 2, -GC_GRID.ch / 2, paperKey).setOrigin(0, 0).setVisible(false);
      const coverWord = txt(this, 10, 0, up(w), { color: INK, shadow: false }).setVisible(false);
      fitText(coverWord, GC_GRID.cw - 30, 0.5);
      coverWord.setY(-coverWord.displayHeight / 2);
      c.add([paper, word, cover, coverWord]);
      this.cards.push({ c, paper, word, cover, coverWord, shown: null });
    });
    return true;
  }

  /** Karte sofort umgedreht zeigen (`alpha` < 1: erst am Ende aufgedeckt) */
  private setCover(i: number, c: GcColor, alpha: number) {
    const v = this.cards[i];
    if (!v) return;
    v.shown = c;
    v.cover.setTexture(ensureTex(this, `gc_cover_${c}`, () => coverPix(c))).setVisible(true).setAlpha(alpha);
    v.coverWord.setColor(COVER_INK[c]).setVisible(true).setAlpha(alpha < 1 ? 0.9 : 1);
    v.paper.setVisible(alpha < 1);
    v.word.setVisible(false);
  }

  /**
   * Umdrehen: zusammenklappen, Rückseite, aufklappen (mit `bounce` danach ein kleiner Hüpfer). Alles in einer Kette –
   * ein zweiter, getrennt gestarteter Skalier-Tween könnte mitten im Umdrehen „scaleX 0“ als Ruhewert übernehmen.
   */
  private flip(i: number, c: GcColor, delay = 0, alpha = 1, bounce = false) {
    const v = this.cards[i];
    if (!v || v.shown === c) return;
    v.shown = c;
    this.tweens.killTweensOf(v.c);
    v.c.setScale(1).setDepth(150);
    const done = () => v.c.setScale(1).setDepth(100);
    this.tweens.add({
      targets: v.c,
      scaleX: 0,
      scaleY: 1.12,
      delay,
      duration: 120,
      ease: 'Quad.In',
      onComplete: () => {
        this.setCover(i, c, alpha);
        this.tweens.add({
          targets: v.c,
          scaleX: 1,
          scaleY: 1,
          duration: 170,
          ease: 'Back.Out',
          onComplete: () => {
            if (!bounce) return done();
            this.tweens.add({ targets: v.c, scaleX: 1.08, scaleY: 1.08, duration: 90, yoyo: true, delay: 40, onComplete: done });
          },
        });
      },
    });
  }

  private onPhase(g: GcState) {
    const team = TEAM_INFO[g.turn].name;
    switch (g.sub) {
      case 'pick':
        this.juice.banner('GEHEIMCODE', 'Wer funkt? Meldet euch am Handy!', 2200);
        sfx('select');
        say('Geheimcode! Wer funkt für Team Gelb, wer für Team Blau? Meldet euch am Handy.', { interrupt: true });
        break;
      case 'clue':
        if (g.turnNo !== this.spokenTurn) {
          this.spokenTurn = g.turnNo;
          const f = spokenName(playerById(g.funker[g.turn])?.name);
          this.juice.banner(`${up(TEAM_INFO[g.turn].short)} IST DRAN`, `Funker: ${tagName(playerById(g.funker[g.turn])?.name ?? '?')}`, 1400);
          sfx('whoosh', { vol: 0.6 });
          say(g.turnNo === 1 ? `Los geht's! ${team} fängt an. ${f} überlegt.` : `${team} ist dran.`, { interrupt: true });
        }
        break;
      case 'guess':
        if (g.clue && g.turnNo !== this.spokenClue) {
          this.spokenClue = g.turnNo;
          sfx('select', { pitch: 1.1 });
          this.juice.zoomPunch(0.02);
          say(`${spokenName(playerById(g.clue.by)?.name)} funkt: ${g.clue.word}, ${g.clue.n}.`, { interrupt: true });
        }
        break;
      case 'over': {
        const w = g.winner;
        if (!w) break;
        sfx('fanfare');
        sfx('cheer', { vol: 0.6, delay: 0.3 });
        this.time.delayedCall(g.why === 'alarm' ? 400 : 1200, () => {
          this.juice.burst(240, 120, 'confetti', 60);
          this.juice.banner(`${up(TEAM_INFO[w].short)} GEWINNT!`, g.why === 'alarm' ? `${TEAM_INFO[gcOther(w)].name} hat den ALARM ausgelöst` : 'Alle Agenten enttarnt!', 3200);
        });
        say(g.why === 'alarm' ? `${TEAM_INFO[w].name} gewinnt – dank Alarm!` : `${TEAM_INFO[w].name} hat alle Agenten gefunden und gewinnt!`);
        break;
      }
    }
  }

  private onReveal(g: GcState) {
    const L = g.last!;
    const p = gcCardPos(L.idx);
    sfx('whoosh', { x: p.x, vol: 0.6 });
    this.flip(L.idx, L.c, 0, 1, true);
    const other = TEAM_INFO[gcOther(L.team)];
    this.time.delayedCall(300, () => {
      if (L.c === L.team) {
        sfx('coin', { x: p.x });
        sfx('win', { x: p.x, vol: 0.5, delay: 0.12 });
        this.juice.burst(p.x, p.y, 'confetti', 26);
        this.juice.float(p.x, p.y - 22, 'TREFFER!', 'gold');
        say(['Treffer!', 'Volltreffer!', 'Agent enttarnt!'][Math.floor(Math.random() * 3)], { interrupt: true });
      } else if (L.c === 'n') {
        sfx('bonk', { x: p.x });
        this.juice.burst(p.x, p.y, 'puff', 12);
        this.juice.float(p.x, p.y - 22, 'PASSANT', '#e8dcc0');
        say('Nur ein Passant. Zug vorbei.', { interrupt: true });
      } else if (L.c === 'x') {
        this.alarmAt = L.idx;
        sfx('boom', { x: p.x });
        for (let k = 0; k < 6; k++) sfx('error', { pitch: k % 2 ? 0.8 : 1.25, vol: 0.55, delay: 0.25 + k * 0.32 });
        this.juice.flash(0xff2a1a, 280);
        this.juice.shake(3);
        this.juice.burst(p.x, p.y, 'smoke', 30);
        this.juice.banner('ALARM!', `${TEAM_INFO[L.team].name} fliegt auf!`, 2400);
        say(`Alarm! ${TEAM_INFO[L.team].name} fliegt auf!`, { interrupt: true });
      } else {
        sfx('error', { x: p.x });
        this.juice.burst(p.x, p.y, 'spark', 16);
        this.juice.float(p.x, p.y - 22, `AGENT ${up(other.short)}!`, other.color);
        this.juice.shake(1);
        say(`Autsch! Ein Agent von ${other.name}.`, { interrupt: true });
      }
    });
  }

  /** Ende: restliche Karten drehen sich der Reihe nach um (halb durchsichtig = nicht gefunden) */
  private revealAll(g: GcState, instant: boolean) {
    const key = g.key!;
    let k = 0;
    key.forEach((c, i) => {
      if (g.open[i]) return;
      if (instant) this.setCover(i, c, 0.78);
      else this.flip(i, c, 700 + k++ * 70, 0.78);
    });
    if (!instant && k) this.time.delayedCall(700, () => sfx('whoosh', { vol: 0.4 }));
  }

  // ---------------------------------------------------------------- Aufbau

  /** Stimmen als Stecknadeln in Spielerfarbe oben an der Karte */
  private drawVotes(g: GcState) {
    const G = this.votesG.clear();
    if (g.sub !== 'guess') return;
    const by = new Map<number, string[]>();
    for (const [id, idx] of Object.entries(g.votes)) if (idx >= 0) by.set(idx, [...(by.get(idx) ?? []), id]);
    for (const [idx, ids] of by) {
      const p = gcCardPos(idx);
      ids.forEach((id, k) => {
        const x = Math.round(p.x - GC_GRID.cw / 2 + 4 + k * 8);
        const y = Math.round(p.y - GC_GRID.ch / 2 - 3);
        G.fillStyle(0x000000, 0.45).fillRect(x + 1, y + 2, 6, 6);
        G.fillStyle(0x14100c).fillRect(x - 1, y - 1, 8, 8);
        G.fillStyle(pcol(id).num).fillRect(x, y, 6, 6);
        G.fillStyle(0xffffff, 0.6).fillRect(x + 1, y + 1, 2, 2);
      });
    }
  }

  private renderHud(g: GcState) {
    const L = this.hud;
    L.removeAll(true);
    this.tape = null;
    this.cursor = null;
    this.plate(g, 'A', 6);
    this.plate(g, 'B', 366);

    // Fernschreiber-Streifen
    const x = 120;
    const y = 5;
    const w = 240;
    const h = 54;
    const gr = this.add.graphics();
    gr.fillStyle(0x000000, 0.45).fillRect(x + 2, y + 3, w, h);
    gr.fillStyle(0xf1e8d0).fillRect(x, y, w, h);
    gr.fillStyle(0xfaf4e2).fillRect(x, y, w, 2);
    gr.fillStyle(0xd8cba8).fillRect(x, y + h - 2, w, 2);
    for (let px = x + 4; px < x + w - 2; px += 6) {
      gr.fillStyle(0xbfb293).fillRect(px, y + 3, 2, 2);
      gr.fillStyle(0xbfb293).fillRect(px, y + h - 5, 2, 2);
    }
    const accent = g.sub === 'pick' ? 0x8d5629 : TEAM_INFO[g.sub === 'over' && g.winner ? g.winner : g.turn].colorNum;
    gr.fillStyle(accent).fillRect(x, y, 3, h).fillRect(x + w - 3, y, 3, h);
    L.add(gr);

    const line1 = (s: string, color = INK) => L.add(fitText(txt(this, 240, y + 7, s, { color, shadow: false }), w - 12, 0.6));
    const big = (s: string, color = INK) => {
      const t = txt(this, 240, y + 19, s, { size: 16, color, shadow: false });
      fitText(t, w - 12, 0.5);
      L.add(t);
      return t;
    };
    const small = (s: string, color = '#6b5a40') => {
      const t = txt(this, 240, y + 40, s, { color, shadow: false });
      L.add(t.setScale(Math.min(0.75, (w - 12) / t.width)));
    };
    const name = (id: string | null) => tagName(playerById(id)?.name ?? '?');

    switch (g.sub) {
      case 'pick': {
        line1('LAGEZENTRUM · FUNKER GESUCHT', INK);
        big('WER FUNKT?');
        const st = (t: Team) => `${TEAM_INFO[t].short}: ${g.funker[t] ? name(g.funker[t]) : '…'}`;
        small(`${st('A')}  ·  ${st('B')}`);
        break;
      }
      case 'clue': {
        line1(`${up(TEAM_INFO[g.turn].name)} FUNKT`, TEAM_INK[g.turn]);
        const t = big(`${name(g.funker[g.turn])} überlegt`, '#5a4a32');
        t.setScale(Math.min(t.scaleX, 0.6));
        this.cursor = txt(this, t.x + t.displayWidth / 2 + 3, y + 21, '_', { color: INK, shadow: false, origin: [0, 0] });
        L.add(this.cursor);
        small('EIN Wort + eine Zahl – gleich kommt der Funkspruch');
        break;
      }
      case 'guess':
      case 'flip': {
        const c = g.clue;
        line1(`${up(TEAM_INFO[g.turn].name)} RÄT`, TEAM_INK[g.turn]);
        if (c) {
          const full = `${up(c.word)} · ${c.n}`;
          const t = big('', INK);
          this.tape = t;
          if (this.tapeClue !== `${g.turnNo}-${c.word}`) {
            this.tapeClue = `${g.turnNo}-${c.word}`;
            this.tapeFull = full;
            this.tapeShown = 0;
            this.tapeAt = performance.now() + 150;
          } else {
            this.tapeFull = full;
            t.setText(full.slice(0, this.tapeShown));
            fitText(t, w - 12, 0.5);
          }
          const max = gcMaxGuesses(c.n);
          const pass = Object.values(g.votes).filter((v) => v === -1).length;
          const live = g.teams[g.turn].filter((id) => id !== g.funker[g.turn] && !g.ex.includes(id) && playerById(id)?.connected).length;
          const tail = pass ? ` · FERTIG: ${pass}/${live}` : live > 1 ? ` · MEHRHEIT: ${gcMajority(live)}` : '';
          small(`Karte ${Math.min(max, g.guesses + (g.sub === 'flip' ? 0 : 1))} von ${max}${tail}`);
        }
        break;
      }
      case 'over': {
        const win = g.winner ?? 'A';
        line1('FUNKSTILLE', INK);
        big(`${up(TEAM_INFO[win].short)} GEWINNT`, TEAM_INK[win]);
        small(g.why === 'alarm' ? `${TEAM_INFO[gcOther(win)].name} hat den ALARM ausgelöst` : 'Alle eigenen Agenten enttarnt!');
        break;
      }
    }
  }

  /** Akte eines Teams: offene Agenten, Fortschritt, Funker */
  private plate(g: GcState, t: Team, x: number) {
    const L = this.hud;
    const y = 4;
    const w = 108;
    const h = 56;
    const active = g.turn === t && g.sub !== 'pick' && g.sub !== 'over';
    const won = g.sub === 'over' && g.winner === t;
    const gr = this.add.graphics();
    gr.fillStyle(0x000000, 0.45).fillRect(x + 2, y + 3, w, h);
    // Reiter mit Teamfarbe
    gr.fillStyle(0x14100c).fillRect(x + 3, y, 50, 11);
    gr.fillStyle(TEAM_INFO[t].colorNum).fillRect(x + 4, y + 1, 48, 10);
    // Aktendeckel
    gr.fillStyle(0x14100c).fillRect(x, y + 9, w, h - 9);
    gr.fillStyle(0xd9b878).fillRect(x + 1, y + 10, w - 2, h - 11);
    gr.fillStyle(0xe8cc92).fillRect(x + 1, y + 10, w - 2, 2);
    gr.fillStyle(0xb8955a).fillRect(x + 1, y + h - 3, w - 2, 2);
    if (active || won) gr.lineStyle(2, won ? 0xffd25e : 0xffffff, 1).strokeRect(x - 1, y + 8, w + 2, h - 7);
    L.add(gr);
    L.add(txt(this, x + 28, y + 2, up(TEAM_INFO[t].short), { color: '#2d1b12', shadow: false }).setScale(0.75));
    if (active) L.add(txt(this, x + w - 4, y + 1, 'AM ZUG', { color: '#fff4d6', origin: [1, 0] }).setScale(0.6));
    const left = g.total[t] - g.found[t];
    L.add(txt(this, x + 6, y + 14, String(left), { size: 24, color: TEAM_INK[t], shadow: false, origin: [0, 0] }));
    L.add(txt(this, x + 32, y + 15, 'AGENTEN', { color: INK, shadow: false, origin: [0, 0] }).setScale(0.7));
    L.add(txt(this, x + 32, y + 24, 'OFFEN', { color: INK, shadow: false, origin: [0, 0] }).setScale(0.7));
    // Agenten-Marken: gefunden = gefüllt
    const pg = this.add.graphics();
    for (let k = 0; k < g.total[t]; k++) {
      const px = x + 6 + k * 13;
      const py = y + 38;
      pg.fillStyle(0x14100c).fillRect(px, py, 10, 8);
      pg.fillStyle(k < g.found[t] ? TEAM_INFO[t].colorNum : 0xc9a866).fillRect(px + 1, py + 1, 8, 6);
      if (k < g.found[t]) pg.fillStyle(0x14100c).fillRect(px + 4, py + 2, 2, 2).fillRect(px + 3, py + 4, 4, 2);
    }
    L.add(pg);
    const f = g.funker[t];
    const fn = f ? tagName(playerById(f)?.name ?? '?') : g.sub === 'pick' ? 'gesucht …' : '?';
    const ft = txt(this, x + w / 2, y + 47, `FUNKER: ${fn}`, { color: '#5a4020', shadow: false });
    L.add(ft.setScale(Math.min(0.7, (w - 8) / ft.width)));
  }

  /** Dienstausweise beider Teams unten (Spielerfarbe als Rand – passt zu den Stimm-Nadeln) */
  private renderBadges(g: GcState) {
    const L = this.badges;
    L.removeAll(true);
    for (const t of ['A', 'B'] as Team[]) {
      const ids = g.teams[t];
      const x0 = t === 'A' ? 8 : 244;
      const aw = 228;
      const spacing = Math.min(38, aw / Math.max(1, ids.length));
      const dim = g.sub !== 'over' && g.sub !== 'pick' && g.turn !== t;
      ids.forEach((id, i) => {
        const p = playerById(id);
        const cx = Math.round(x0 + aw / 2 + (i - (ids.length - 1) / 2) * spacing);
        const y = 211;
        const w = Math.min(34, spacing - 3);
        const c = this.add.container(cx, y);
        const gr = this.add.graphics();
        gr.fillStyle(0x000000, 0.45).fillRect(-w / 2 + 2, 2, w, 52);
        gr.fillStyle(pcol(id).num).fillRect(-w / 2 - 1, -1, w + 2, 54);
        gr.fillStyle(0x14100c).fillRect(-w / 2, 0, w, 52);
        gr.fillStyle(0xece3cb).fillRect(-w / 2 + 1, 1, w - 2, 50);
        gr.fillStyle(TEAM_INFO[t].colorNum).fillRect(-w / 2 + 1, 1, w - 2, 4);
        gr.fillStyle(0xcfc3a3).fillRect(-w / 2 + 3, 6, w - 6, 27);
        c.add(gr);
        if (p) c.add(this.add.image(0, 7, ensurePortrait(this, p.look)).setOrigin(0.5, 0).setScale(Math.min(1.75, (w - 6) / 16)));
        const nm = txt(this, 0, 35, tagName(p?.name ?? '?'), { color: INK, shadow: false });
        fitText(nm, w - 3, 0.45);
        c.add(nm);
        const isF = g.funker[t] === id;
        const isEx = g.ex.includes(id);
        if (isF || isEx) {
          const tag = this.add.graphics();
          tag.fillStyle(isF ? 0xa8342a : 0x6b6355).fillRect(-w / 2 + 1, 45, w - 2, 6);
          c.add(tag);
          // Antenne über dem Ausweis
          if (isF) {
            const ant = this.add.graphics();
            ant.fillStyle(0x14100c).fillRect(w / 2 - 6, -9, 2, 10);
            ant.fillStyle(0xe04a3f).fillRect(w / 2 - 7, -12, 4, 4);
            c.add(ant);
            this.tweens.add({ targets: ant, alpha: 0.35, duration: 420, yoyo: true, repeat: -1 });
          }
          c.add(txt(this, 0, 45.5, isF ? 'FUNKER' : 'EX-FUNKER', { color: '#fff4d6', shadow: false }).setScale(Math.min(0.45, (w - 3) / ((isF ? 6 : 9) * 8))));
        }
        if (!p?.connected) c.setAlpha(0.4);
        else if (dim) c.setAlpha(0.75);
        L.add(c);
      });
    }
    // Teamnamen klein über den Ausweisen, wenn Platz ist
    if (g.sub === 'pick') {
      L.add(txt(this, 122, 204, `${up(TEAM_INFO.A.name)}`, { color: GOLD }).setScale(0.6));
      L.add(txt(this, 358, 204, `${up(TEAM_INFO.B.name)}`, { color: '#8fd0f5' }).setScale(0.6));
    }
  }
}
