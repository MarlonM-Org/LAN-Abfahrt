import Phaser from 'phaser';
import type { FunkState, GameState, Team } from '../../shared/types';
import { TEAM_INFO, WORLD } from '../../shared/flunky';
import { FUNK_ZONES, funkOther } from '../../shared/funk';
import { DISP, EYE, MAST_LIGHT, MUG_STEAM, RADIO, RADIO_LAMPS, RX_PILOT, SCOPE, SCOPE_LAMP, SMETER, STARS, TUBES, WIN, X0, X1, paintFunkbude, paintRadio, vx } from '../art/funkbude';
import { bus, getState, playerById } from './store';
import { figure } from './textures';
import { pcol } from './playerColor';
import { Countdown, GOLD, LIGHT, background, ensureTex, fitText, nameTag, panel, tagName, txt } from './ui';
import { Juice } from './juice';
import { sfx } from './sfx';
import { say, spokenName } from './speech';

const ZONE_COL: Record<number, number> = { 2: 0xf0b13a, 3: 0xf0973a, 4: 0xe0503f };
const AMBER = '#ffcf5a';

/**
 * Funkfrequenz am TV: ein großes Röhrenradio in der Funkerbude unterm Dach, bei Nacht (Kulisse: `client/art/funkbude.ts`).
 * Der rote Zeiger zeigt live den Mittelwert der Team-Regler (kleine Marken = einzelne Regler),
 * in der Auflösung klappen die Zielzonen 2/3/4 auf. Unten stehen beide Teams vor der Werkbank.
 * Ambient: Sterne funkeln im Dachfenster, Mastlicht blinkt, Röhren glimmen, Oszilloskop, Magisches Auge und S-Meter
 * zeigen die „Signalstärke“ (Rauschen beim Überlegen, Welle beim Drehen, voller Ausschlag bei Treffern).
 */
export class FunkScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private needleG!: Phaser.GameObjects.Graphics;
  private zoneG!: Phaser.GameObjects.Graphics;
  private noiseG!: Phaser.GameObjects.Graphics;
  private timerBar!: Phaser.GameObjects.Graphics;
  private zoneLabels: Phaser.GameObjects.Text[] = [];
  private juice!: Juice;
  private countdown = new Countdown();
  private total = 1;
  private phaseKey = '';
  private stateKey = '';
  /** Angezeigte Zeigerposition (weich nachgezogen) */
  private shown = 50;
  private tickBucket = 25;
  private tickAt = 0;
  /** Zonen-Aufklappen 0 … 1 */
  private zoneOpen = 0;
  private zoneTween: Phaser.Tweens.Tween | null = null;
  private lastBets = 0;
  /** Funkerbude: Sterne, Mastlicht, Röhren, Oszilloskop, Dampf (hinter dem Radio) */
  private ambG!: Phaser.GameObjects.Graphics;
  /** Armaturen am Radio: Magisches Auge, S-Meter, Kontrolllämpchen */
  private dashG!: Phaser.GameObjects.Graphics;
  /** Signalstärke 0 … 1 für Auge, S-Meter und Oszilloskop (weich nachgezogen) */
  private signal = 0.2;
  /** Röhren glühen nach einem Treffer kurz auf (klingt ab) */
  private flare = 0;
  /** Aussetzer nach einem Fehlschuss: Lämpchen und Röhren flackern (klingt ab) */
  private dim = 0;

  constructor() {
    super('funk');
  }

  create() {
    this.phaseKey = '';
    this.stateKey = '';
    this.shown = 50;
    this.tickBucket = 25;
    this.tickAt = 0;
    this.zoneOpen = 0;
    this.zoneTween = null;
    this.zoneLabels = [];
    this.lastBets = 0;
    this.total = 1;
    this.signal = 0.2;
    this.flare = 0;
    this.dim = 0;

    background(this, 'funk', WORLD.W, WORLD.H, paintFunkbude);
    this.ambG = this.add.graphics().setDepth(-900);
    this.add.image(RADIO.x, RADIO.y, ensureTex(this, 'funk_radio', paintRadio)).setOrigin(0, 0).setDepth(-500);
    this.dashG = this.add.graphics().setDepth(-480);

    this.zoneG = this.add.graphics().setDepth(-400);
    this.noiseG = this.add.graphics().setDepth(-390);
    this.needleG = this.add.graphics().setDepth(-300);
    // Ziffern 2 3 4 3 2 in der Mitte der Zonenbänder (Abstand zum Ziel in Skaleneinheiten)
    FUNK_ZONES.forEach((z, i) => {
      const inner = i ? FUNK_ZONES[i - 1].r : 0;
      for (const side of i ? [-1, 1] : [0]) {
        const t = txt(this, 0, WIN.y + WIN.h - 12, String(z.points), { color: LIGHT }).setDepth(-350).setVisible(false);
        t.setData('off', side * (i ? (inner + z.r) / 2 : 0));
        this.zoneLabels.push(t);
      }
    });
    this.layer = this.add.container(0, 0).setDepth(900);
    panel(this, 6, 3, 468, 30).setDepth(800);
    this.timerBar = this.add.graphics().setDepth(1000);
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
    const f = s?.mini?.kind === 'funk' ? s.mini.state : null;
    if (!f) return;
    const dt = Math.min(0.1, dtMs / 1000);

    // Zeiger: im Überlegen rauscht er um die Mitte, sonst folgt er dem Team-Mittelwert
    const goal = f.sub === 'reveal' && f.reveal ? f.reveal.dial : f.sub === 'intro' || f.sub === 'clue' ? 50 + Math.sin(performance.now() / 260) * 6 + Math.sin(performance.now() / 97) * 2 : f.dial;
    this.shown += (goal - this.shown) * Math.min(1, dt * 9);
    const bucket = Math.round(this.shown / 2);
    if (bucket !== this.tickBucket && (f.sub === 'tune' || f.sub === 'bet')) {
      const now = performance.now();
      if (now - this.tickAt > 45) {
        this.tickAt = now;
        sfx('tick', { pitch: 0.8 + this.shown / 120, vol: 0.28, x: vx(this.shown) });
      }
    }
    this.tickBucket = bucket;

    this.drawNeedle(f);
    this.drawZones(f);
    this.drawNoise(f);
    this.drawAmbient(f, dt);

    // Zeitleiste unter dem Kopf
    this.timerBar.clear();
    const frac = this.countdown.none ? 0 : this.countdown.remaining / this.total;
    if (frac > 0 && f.sub !== 'reveal' && f.sub !== 'over' && f.sub !== 'intro') {
      this.timerBar.fillStyle(0x2d1b12).fillRect(12, 34, 456, 4);
      const col = f.sub === 'bet' ? TEAM_INFO[funkOther(f.active)].colorNum : frac < 0.2 ? 0xe04a3f : TEAM_INFO[f.active].colorNum;
      this.timerBar.fillStyle(col).fillRect(13, 35, 454 * frac, 2);
    }
  }

  private drawNeedle(f: FunkState) {
    const g = this.needleG.clear();
    // Einzelne Regler des Teams als kleine Marken (Spielerfarbe) unter dem Fenster
    if (f.sub === 'tune' || f.sub === 'bet') {
      for (const [id, v] of Object.entries(f.dials)) {
        const x = Math.round(vx(v));
        g.fillStyle(0x2d1b12).fillTriangle(x - 4, WIN.y + WIN.h + 7, x + 4, WIN.y + WIN.h + 7, x, WIN.y + WIN.h);
        g.fillStyle(pcol(id).num).fillTriangle(x - 3, WIN.y + WIN.h + 6, x + 3, WIN.y + WIN.h + 6, x, WIN.y + WIN.h + 1);
      }
    }
    const x = Math.round(vx(this.shown));
    const top = WIN.y - 4;
    const bot = WIN.y + WIN.h + 2;
    g.fillStyle(0x000000, 0.25).fillRect(x + 2, top + 2, 2, bot - top);
    g.fillStyle(0x2d1b12).fillRect(x - 2, top, 5, bot - top);
    g.fillStyle(f.locked || f.sub === 'reveal' ? 0xff4a3a : 0xd8302a).fillRect(x - 1, top + 1, 3, bot - top - 2);
    g.fillStyle(0xffd25e).fillRect(x - 3, top - 4, 7, 5);
    g.fillStyle(0x2d1b12).fillRect(x - 3, top - 4, 7, 1);
  }

  private drawZones(f: FunkState) {
    const g = this.zoneG.clear();
    const r = f.sub === 'reveal' ? f.reveal : null;
    const k = r ? this.zoneOpen : 0;
    for (const t of this.zoneLabels) t.setVisible(false);
    if (!r || k <= 0) return;
    const cx = vx(r.target);
    const unit = (X1 - X0) / 100;
    // Von außen nach innen, damit die 4er-Zone oben liegt
    for (const z of [...FUNK_ZONES].reverse()) {
      const half = z.r * unit * k;
      const a = Math.max(WIN.x, cx - half);
      const b = Math.min(WIN.x + WIN.w, cx + half);
      if (b <= a) continue;
      g.fillStyle(ZONE_COL[z.points] ?? 0xf0b13a).fillRect(a, WIN.y, b - a, WIN.h);
      g.fillStyle(0xffffff, 0.18).fillRect(a, WIN.y, b - a, 3);
    }
    g.fillStyle(0xfff6dc).fillRect(Math.round(cx), WIN.y, 1, WIN.h);
    if (k < 0.95) return;
    for (const t of this.zoneLabels) {
      const x = cx + Number(t.getData('off')) * unit;
      if (x > WIN.x + 5 && x < WIN.x + WIN.w - 5) t.setPosition(x, WIN.y + WIN.h - 12).setVisible(true);
    }
  }

  /** Rauschen im Skalenfenster, solange noch kein Hinweis da ist */
  private drawNoise(f: FunkState) {
    const g = this.noiseG.clear();
    if (f.sub !== 'intro' && f.sub !== 'clue') return;
    for (let i = 0; i < 46; i++) {
      const x = WIN.x + Math.random() * WIN.w;
      const y = WIN.y + Math.random() * WIN.h;
      g.fillStyle(Math.random() < 0.5 ? 0x3d2414 : 0xffffff, 0.35).fillRect(x, y, Math.random() < 0.3 ? 3 : 1, 1);
    }
  }

  /**
   * Die Funkerbude lebt: Sterne funkeln, das Mastlicht blinkt, Röhren glimmen, Kaffee dampft. Magisches Auge, S-Meter
   * und Oszilloskop zeigen die Signalstärke – Rauschen beim Überlegen, eine Welle beim Drehen (Frequenz folgt dem Zeiger),
   * in der Auflösung erst nach dem Aufklappen der Zonen: voller Ausschlag bei Treffern, Aussetzer bei „Rauschen“.
   */
  private drawAmbient(f: FunkState, dt: number) {
    const t = performance.now() / 1000;
    const open = f.sub === 'reveal' && this.zoneOpen >= 1;
    const pts = f.reveal?.points ?? 0;
    let goal: number;
    if (f.sub === 'intro' || f.sub === 'clue') goal = 0.1 + Math.random() * 0.2;
    else if (f.sub === 'tune' || f.sub === 'bet') goal = 0.45 + 0.1 * Math.sin(t * 1.3) + (Math.random() - 0.5) * 0.12;
    else if (f.sub === 'reveal') goal = open ? (pts ? 0.45 + pts * 0.14 : 0.03) : 0.2 + Math.random() * 0.6;
    else goal = 0.85 + 0.12 * Math.sin(t * 4);
    this.signal += (goal - this.signal) * Math.min(1, dt * 6);
    this.flare = Math.max(0, this.flare - dt * 0.6);
    this.dim = Math.max(0, this.dim - dt * 0.9);
    const s = Math.max(0, Math.min(1, this.signal));
    const flick = this.dim > 0 && Math.random() < this.dim * 0.7;

    const g = this.ambG.clear();
    for (const st of STARS) {
      const a = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * st.sp + st.ph), 2);
      g.fillStyle(st.big ? 0xfff4d6 : 0xc8d8ff, a).fillRect(st.x, st.y, 1, 1);
      if (st.big && a > 0.85) g.fillStyle(0xfff4d6, (a - 0.85) * 4).fillRect(st.x - 1, st.y, 3, 1).fillRect(st.x, st.y - 1, 1, 3);
    }
    if (t % 1.6 < 0.4) {
      g.fillStyle(0xff3a2a, 0.3).fillRect(MAST_LIGHT.x - 3, MAST_LIGHT.y - 2, 6, 6);
      g.fillStyle(0xff6a4a).fillRect(MAST_LIGHT.x - 1, MAST_LIGHT.y, 2, 2);
    }
    const tubeK = flick ? 0.12 : 0.7 + 0.12 * Math.sin(t * 5.3) + Math.random() * 0.08 + this.flare;
    for (const tb of TUBES) {
      g.fillStyle(0xff8a2a, Math.min(0.5, 0.16 * tubeK)).fillRect(tb.x - 5, tb.y - 7, 10, 13);
      g.fillStyle(0xffa040, Math.min(0.8, 0.3 * tubeK)).fillRect(tb.x - 2, tb.y - 4, 4, 8);
      g.fillStyle(0xffd080, Math.min(1, 0.7 * tubeK)).fillRect(tb.x, tb.y - 3, 1, 5);
    }
    if (!flick && Math.sin(t * 0.9) > -0.97) {
      g.fillStyle(0x5aff7a, 0.25).fillRect(RX_PILOT.x - 3, RX_PILOT.y - 3, 6, 6);
      g.fillStyle(0x7aff94).fillRect(RX_PILOT.x - 1, RX_PILOT.y - 1, 2, 2);
    }
    this.drawScope(g, f, t, s, open, pts);
    g.fillStyle(0x6aff96, 0.35 + 0.3 * Math.sin(t * 2)).fillRect(SCOPE_LAMP.x - 1, SCOPE_LAMP.y - 1, 3, 3);
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.3 + i / 3) % 1;
      const x = Math.round(MUG_STEAM.x + Math.sin(ph * 7 + i * 2.1) * 2);
      const y = Math.round(MUG_STEAM.y - ph * 18);
      g.fillStyle(0xe8e0d0, 0.32 * (1 - ph) * Math.min(1, ph * 5)).fillRect(x, y, 1, 2);
    }

    // Magisches Auge: grüner Fächer, der dunkle Spalt oben schließt sich bei starkem Signal
    const d = this.dashG.clear();
    const gap = (1 - s) * 1.3 + 0.1;
    const eyeK = flick ? 0.35 : 1;
    for (let y = EYE.y - EYE.r; y < EYE.y + EYE.r; y++) {
      for (let x = EYE.x - EYE.r; x < EYE.x + EYE.r; x++) {
        const dx = x + 0.5 - EYE.x;
        const dy = y + 0.5 - EYE.y;
        const rr = Math.hypot(dx, dy);
        if (rr > EYE.r - 0.4 || rr < 1.6) continue;
        if (Math.abs(Math.atan2(dx, -dy)) < gap) continue;
        d.fillStyle(rr > EYE.r - 1.8 ? 0x9affb8 : 0x3fd878, (rr > EYE.r - 1.8 ? 0.95 : 0.8) * eyeK).fillRect(x, y, 1, 1);
      }
    }
    // S-Meter-Zeiger
    const ang = ((-50 + s * 100 + (Math.random() - 0.5) * 4) * Math.PI) / 180;
    for (let k = 1; k <= SMETER.len; k++) {
      d.fillStyle(k > SMETER.len - 3 ? 0xa8342a : 0x2d1b12).fillRect(Math.round(SMETER.px + Math.sin(ang) * k - 0.5), Math.round(SMETER.py - 1 - Math.cos(ang) * k), 1, 1);
    }
    // Kontrolllämpchen: AN immer, RX beim Empfangen (Drehen, Wetten, Auflösung), TX blinkt, solange der Funker überlegt
    const lamp = (L: { x: number; y: number }, col: number) => {
      d.fillStyle(col, 0.22).fillRect(L.x - 4, L.y - 4, 8, 8);
      d.fillStyle(col).fillRect(L.x - 2, L.y - 1, 4, 2).fillRect(L.x - 1, L.y - 2, 2, 4);
      d.fillStyle(0xffffff, 0.8).fillRect(L.x - 1, L.y - 1, 1, 1);
    };
    const party = f.sub === 'over';
    if (!flick && (!party || t % 0.6 < 0.3)) lamp(RADIO_LAMPS.an, 0x6aff7a);
    if (!flick && (f.sub === 'tune' || f.sub === 'bet' || f.sub === 'reveal' || (party && (t + 0.2) % 0.6 < 0.3))) lamp(RADIO_LAMPS.rx, 0xffb040);
    if (((f.sub === 'intro' || f.sub === 'clue') && t % 0.5 < 0.25) || (party && (t + 0.4) % 0.6 < 0.3)) lamp(RADIO_LAMPS.tx, 0xff4a3a);
  }

  /** Spur auf dem Oszilloskop: Rauschen, Welle (Frequenz folgt dem Zeiger), Trommelwirbel, Herzschlag am Ende */
  private drawScope(g: Phaser.GameObjects.Graphics, f: FunkState, t: number, s: number, open: boolean, pts: number) {
    const { x, y, w, h } = SCOPE;
    const mid = y + Math.floor(h / 2);
    let prev = -1;
    for (let i = 0; i < w; i++) {
      let v: number;
      if (f.sub === 'intro' || f.sub === 'clue') v = (Math.random() - 0.5) * h * 0.8;
      else if (f.sub === 'reveal' && !open) v = Math.sin(i * 1.4 + t * 30) * 5 * Math.random();
      else if (f.sub === 'reveal' && !pts) v = (Math.random() - 0.5) * 4;
      else if (f.sub === 'over') {
        const k = (i + Math.floor(t * 14)) % 16;
        v = k === 6 ? -6 : k === 7 ? 4 : k === 8 ? -2 : 0;
      } else {
        const cyc = 0.8 + this.shown / 30 + (f.sub === 'reveal' ? pts * 0.5 : 0);
        v = Math.sin((i / w) * Math.PI * 2 * cyc - t * 6) * (2 + s * 4) + (Math.random() - 0.5) * (1 - s) * 2;
      }
      const py = Math.round(Math.max(y, Math.min(y + h - 1, mid + v)));
      const a = prev < 0 ? py : prev;
      const top = Math.min(a, py);
      const bot = Math.max(a, py);
      g.fillStyle(0x7dffa0, 0.25).fillRect(x + i, Math.max(y, top - 1), 1, Math.min(y + h, bot + 2) - Math.max(y, top - 1));
      g.fillStyle(0xb8ffcc).fillRect(x + i, top, 1, bot - top + 1);
      prev = py;
    }
  }

  // ---------------------------------------------------------------- Zustand

  private render(s: GameState) {
    if (s.mini?.kind !== 'funk') return;
    const f = s.mini.state;
    const pk = `${f.sub}-${f.phaseNo}`;
    if (pk !== this.phaseKey) {
      this.phaseKey = pk;
      this.countdown.set(f.endsIn);
      this.total = Math.max(1, f.endsIn);
      this.onPhase(f);
    }
    const nBets = Object.keys(f.bets).length;
    if (f.sub === 'bet' && nBets > this.lastBets) sfx('pop', { pitch: 1 + nBets * 0.06, vol: 0.5 });
    this.lastBets = f.sub === 'bet' ? nBets : 0;

    const players = s.players.map((p) => [p.id, p.name, p.connected]);
    const key = JSON.stringify([f.sub, f.round, f.phaseNo, f.clue, f.captain, f.funker, f.bets, f.score, f.pair, Object.keys(f.dials).sort(), players]);
    if (key === this.stateKey) return;
    this.stateKey = key;
    this.layer.removeAll(true);
    this.renderHud(f);
    this.renderPoles(f);
    this.renderDisplay(f);
    this.renderGrilles(f);
    this.renderTeams(f);
  }

  private onPhase(f: FunkState) {
    const team = TEAM_INFO[f.active].name;
    const other = TEAM_INFO[funkOther(f.active)].name;
    const funker = spokenName(playerById(f.funker)?.name);
    if (f.sub !== 'reveal') {
      this.zoneTween?.stop();
      this.zoneOpen = 0;
    }
    switch (f.sub) {
      case 'intro':
        sfx('select');
        this.juice.banner(`${TEAM_INFO[f.active].short.toUpperCase()} FUNKT!`, `Runde ${f.round}/${f.rounds} · Funker: ${tagName(playerById(f.funker)?.name ?? '?')}`, 2600);
        say(`Runde ${f.round}. ${team} funkt! Funker ist ${funker}.`, { interrupt: true });
        break;
      case 'clue':
        sfx('whoosh', { vol: 0.5 });
        break;
      case 'tune':
        sfx('go');
        say('Dreht die Frequenz!');
        break;
      case 'bet':
        sfx('select', { pitch: 1.2 });
        this.juice.zoomPunch(0.03);
        say(`${other}: weiter links oder weiter rechts?`, { interrupt: true });
        break;
      case 'reveal':
        this.reveal(f);
        break;
      case 'over': {
        sfx('fanfare');
        const { A, B } = f.score;
        const win: Team | null = A > B ? 'A' : B > A ? 'B' : null;
        this.juice.burst(240, 120, 'confetti', 60);
        this.juice.banner('FUNKSTILLE!', win ? `${TEAM_INFO[win].name} gewinnt ${Math.max(A, B)} : ${Math.min(A, B)}` : `Unentschieden ${A} : ${B}`, 3000);
        say(win ? `${TEAM_INFO[win].name} gewinnt mit ${Math.max(A, B)} zu ${Math.min(A, B)}!` : `Unentschieden, ${A} zu ${B}!`, { interrupt: true });
        break;
      }
    }
  }

  /** Auflösung: Trommelwirbel → Zonen klappen auf → Punkte */
  private reveal(f: FunkState) {
    const r = f.reveal;
    if (!r) return;
    const team = TEAM_INFO[f.active].name;
    const other = TEAM_INFO[funkOther(f.active)].name;
    sfx('drumroll');
    this.zoneOpen = 0;
    this.zoneTween?.stop();
    this.zoneTween = this.tweens.addCounter({
      from: 0,
      to: 1,
      delay: 1100,
      duration: 650,
      ease: 'Back.Out',
      onStart: () => sfx('whoosh'),
      onUpdate: (tw) => (this.zoneOpen = Math.max(0, tw.getValue() ?? 0)),
      onComplete: () => {
        this.zoneOpen = 1;
        const x = vx(r.dial);
        if (r.points > 0) this.flare = 0.4 + r.points * 0.2;
        else this.dim = 1;
        if (r.points > 0) {
          sfx(r.points === 4 ? 'fanfare' : 'win', { x });
          sfx('cheer', { vol: 0.5, delay: 0.2 });
          this.juice.burst(x, WIN.y + 10, r.points === 4 ? 'confetti' : 'spark', r.points === 4 ? 60 : 18);
          this.juice.float(x, WIN.y - 16, `+${r.points}`, 'gold');
          this.juice.shake(r.points === 4 ? 2 : 1);
          if (r.points === 4) this.juice.flash(0xffd25e, 160);
        } else {
          sfx('lose', { x });
          this.juice.burst(x, WIN.y + 20, 'smoke');
        }
        if (r.betRight) this.time.delayedCall(700, () => sfx('coin', { x: r.bet === 'left' ? 80 : 400 }));
        const pts = r.points ? `${r.points} Punkte für ${team}!` : `Rauschen! Keine Punkte für ${team}.`;
        const bet = r.betRight ? ` ${other} hat richtig gewettet: ein Punkt.` : '';
        say(pts + bet, { interrupt: true });
      },
    });
  }

  // ---------------------------------------------------------------- Aufbau

  private renderHud(f: FunkState) {
    const L = this.layer;
    const plate = (t: Team, x: number, align: 0 | 1) => {
      const g = this.add.graphics();
      const w = 104;
      const left = align === 0 ? x : x - w;
      g.fillStyle(0x2d1b12).fillRect(left, 7, w, 22);
      g.fillStyle(TEAM_INFO[t].colorNum).fillRect(left + 2, 9, w - 4, 18);
      if (f.active === t && f.sub !== 'over') g.lineStyle(2, 0xffffff).strokeRect(left + 1, 8, w - 2, 20);
      L.add(g);
      L.add(txt(this, left + 6, 10, TEAM_INFO[t].short.toUpperCase(), { origin: [0, 0], color: '#3d2414', shadow: false }));
      L.add(txt(this, left + w - 6, 11, String(f.score[t]), { size: 16, origin: [1, 0], color: '#3d2414', shadow: false }));
      L.add(txt(this, left + 6, 20, `${f.teams[t].length} Spieler`, { origin: [0, 0], color: '#5e3518', shadow: false }).setScale(0.75));
    };
    plate('A', 12, 0);
    plate('B', 468, 1);
    L.add(txt(this, 240, 8, 'FUNKFREQUENZ', { color: '#a8342a', shadow: false }));
    const what: Record<FunkState['sub'], string> = {
      intro: `Runde ${f.round}/${f.rounds}`,
      clue: `Runde ${f.round}/${f.rounds} · Funker überlegt`,
      tune: `Runde ${f.round}/${f.rounds} · ${TEAM_INFO[f.active].name} dreht`,
      bet: `Runde ${f.round}/${f.rounds} · ${TEAM_INFO[funkOther(f.active)].name} wettet`,
      reveal: `Runde ${f.round}/${f.rounds} · Auflösung`,
      over: `Ziel: ${f.winScore} Punkte`,
    };
    L.add(fitText(txt(this, 240, 20, what[f.sub], { color: '#3d2414', shadow: false }), 236, 0.7));
  }

  private renderPoles(f: FunkState) {
    const [l, r] = f.pair;
    const L = this.layer;
    // Beide Pole gleich groß: groß nur, wenn beide kurz sind
    const big = Math.max(l.length, r.length) <= 11;
    const mk = (s: string, x: number, origin: number) => {
      const t = txt(this, x, RADIO.y + (big ? 8 : 12), s.toUpperCase(), { size: big ? 16 : 8, origin: [origin, 0], color: GOLD });
      return fitText(t, 176, 0.55);
    };
    L.add(mk(`◀ ${l}`, WIN.x + 4, 0));
    L.add(mk(`${r} ▶`, WIN.x + WIN.w - 4, 1));
  }

  private renderDisplay(f: FunkState) {
    const L = this.layer;
    const cx = DISP.x + DISP.w / 2;
    const name = tagName(playerById(f.funker)?.name ?? '?');
    // Ohne `wrap` bleibt jede Zeile eine Zeile und wird lieber verkleinert, statt unten aus der Anzeige zu laufen
    // (z. B. „RAUSCHEN ...“ oder lange Namen); nur der getippte Hinweis darf umbrechen
    const line = (y: number, s: string, size: 8 | 16 = 8, color = AMBER, wrap = false) => {
      const t = txt(this, cx, y, s, { size, color, shadow: false, wrap: wrap ? DISP.w - 10 : undefined });
      fitText(t, DISP.w - 8, 0.6);
      L.add(t);
      return t;
    };
    switch (f.sub) {
      case 'intro':
        line(DISP.y + 10, TEAM_INFO[f.active].name.toUpperCase(), 8, TEAM_INFO[f.active].color);
        line(DISP.y + 24, 'FUNKT!', 16);
        line(DISP.y + 46, `Funker: ${name}`);
        break;
      case 'clue': {
        line(DISP.y + 8, `${name}`, 8, TEAM_INFO[f.active].color);
        const t = line(DISP.y + 22, 'sucht die\nFrequenz ...');
        this.tweens.add({ targets: t, alpha: 0.35, duration: 500, yoyo: true, repeat: -1 });
        line(DISP.y + 48, 'Gleich kommt der Hinweis');
        break;
      }
      case 'tune':
      case 'bet': {
        line(DISP.y + 6, `${name} funkt:`, 8, TEAM_INFO[f.active].color);
        if (f.clue) {
          const c = `„${f.clue}“`;
          line(DISP.y + (c.length <= 10 ? 22 : 20), c, c.length <= 10 ? 16 : 8, '#fff4d6', c.length > 10);
        } else line(DISP.y + 22, '(Hinweis laut\ngesagt)', 8, '#e6c88a');
        line(DISP.y + 48, f.sub === 'tune' ? (f.captain ? `Kapitän: ${tagName(playerById(f.captain)?.name ?? '?')}` : 'Dreht am Regler!') : 'TIPP STEHT!', 8, f.sub === 'bet' ? '#ff8a7a' : AMBER);
        break;
      }
      case 'reveal': {
        const r = f.reveal!;
        const head = r.points === 4 ? 'VOLLTREFFER!' : r.points ? `${r.points} PUNKTE!` : 'RAUSCHEN ...';
        const t = line(DISP.y + 8, head, r.points === 4 ? 8 : 16, r.points ? GOLD : '#e6c88a');
        t.setAlpha(0);
        this.tweens.add({ targets: t, alpha: 1, delay: 1750, duration: 200 });
        const other = TEAM_INFO[funkOther(f.active)].short;
        const bet = r.bet === null ? `${other}: keine Wette` : `${other} ${r.bet === 'left' ? 'links' : 'rechts'}: ${r.betRight ? '+1!' : 'falsch'}`;
        const b = line(DISP.y + 34, `Ziel ${Math.round(r.target)} · Zeiger ${Math.round(r.dial)}\n${bet}`);
        b.setAlpha(0);
        this.tweens.add({ targets: b, alpha: 1, delay: 1950, duration: 200 });
        break;
      }
      case 'over': {
        const { A, B } = f.score;
        line(DISP.y + 8, 'FUNKSTILLE', 16);
        line(DISP.y + 32, `${TEAM_INFO.A.short.toUpperCase()} ${A} : ${B} ${TEAM_INFO.B.short.toUpperCase()}`);
        line(DISP.y + 46, A === B ? 'Unentschieden!' : `${TEAM_INFO[A > B ? 'A' : 'B'].name} gewinnt!`, 8, '#fff4d6');
        break;
      }
    }
  }

  /** Links/rechts auf den Lautsprechern: Wette des Gegnerteams */
  private renderGrilles(f: FunkState) {
    if (f.sub !== 'bet' && f.sub !== 'reveal') return;
    const L = this.layer;
    const other = funkOther(f.active);
    const team = f.teams[other];
    const left = team.filter((id) => f.bets[id] === 'left').length;
    const right = team.filter((id) => f.bets[id] === 'right').length;
    const r = f.sub === 'reveal' ? f.reveal : null;
    const side = (x: number, arrow: string, n: number, s: 'left' | 'right') => {
      const won = r && r.bet === s;
      const g = this.add.graphics();
      g.fillStyle(0x2d1b12, 0.75).fillRect(x - 36, 152, 72, 42);
      if (won) g.lineStyle(2, r.betRight ? 0x9ad65a : 0xff8a7a).strokeRect(x - 35, 153, 70, 40);
      L.add(g);
      L.add(txt(this, x, 156, arrow, { size: 16, color: TEAM_INFO[other].color }));
      L.add(txt(this, x, 178, `${n}× ${s === 'left' ? 'links' : 'rechts'}`, { color: LIGHT }));
    };
    side(82, '◀', left, 'left');
    side(398, '▶', right, 'right');
  }

  private renderTeams(f: FunkState) {
    const L = this.layer;
    for (const t of ['A', 'B'] as Team[]) {
      const ids = f.teams[t];
      const n = ids.length;
      const x0 = t === 'A' ? 12 : 252;
      const w = 216;
      const spacing = Math.min(40, w / Math.max(1, n));
      const g = this.add.graphics();
      g.fillStyle(TEAM_INFO[t].colorNum, 0.85).fillRect(x0, 252, w, 4);
      L.add(g);
      ids.forEach((id, i) => {
        const p = playerById(id);
        if (!p) return;
        const x = Math.round(x0 + w / 2 + (i - (n - 1) / 2) * spacing);
        const y = 252;
        const fig = figure(this, p.look, x, y, 1.4);
        if (!p.connected) fig.setAlpha(0.4);
        L.add(fig);
        const isFunker = f.funker === id && f.sub !== 'over';
        const isCap = f.captain === id && f.active === t && (f.sub === 'tune' || f.sub === 'clue' || f.sub === 'intro');
        L.add(nameTag(this, x, y + 2, p.name, isFunker ? '#a8342a' : undefined, spacing - 2));
        if (isFunker) {
          // kleine Antenne über dem Funker
          const a = this.add.graphics();
          a.fillStyle(0x2d1b12).fillRect(x - 1, y - 52, 3, 14);
          a.fillStyle(0xd8302a).fillRect(x - 2, y - 56, 5, 5);
          L.add(a);
          this.tweens.add({ targets: a, alpha: 0.4, duration: 300, yoyo: true, repeat: -1 });
        }
        if (isCap) L.add(txt(this, x + 9, y - 44, 'K', { color: GOLD }));
        const bet = f.bets[id];
        if (bet && (f.sub === 'bet' || f.sub === 'reveal')) {
          const g2 = this.add.graphics();
          g2.fillStyle(0x2d1b12).fillRect(x - 8, y - 56, 16, 13);
          g2.fillStyle(TEAM_INFO[t].colorNum).fillRect(x - 7, y - 55, 14, 11);
          L.add(g2);
          L.add(txt(this, x, y - 53, bet === 'left' ? '<' : '>', { color: '#3d2414', shadow: false }));
        }
        if (f.sub === 'tune' && id in f.dials) {
          const d = this.add.graphics();
          d.fillStyle(pcol(id).num).fillRect(x - 3, y - 46, 6, 3);
          L.add(d);
        }
      });
    }
  }
}
