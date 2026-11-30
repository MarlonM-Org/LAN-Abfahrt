import Phaser from 'phaser';
import type { GameState, PlayerPublic, TourState } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { tourOutcomeText } from '../../shared/tourist';
import { BOARD, CLOCK, FLAP_CHARS, FLAP_W, HALL, boardFrame, clockFace, flapCell, paintBahnhof, pigeon, trackSign, walker } from '../art/bahnhof';
import { bus, getState, playerById } from './store';
import { figure } from './textures';
import { BLUE_INK, Countdown, GREEN_INK, RED_INK, background, ensureTex, ink, nameTag, panel, tagName, txt } from './ui';
import { sfx } from './sfx';
import { Juice } from './juice';

const clock = (ms: number) => {
  const sec = Math.ceil(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const MIN = 60000;
/** Uhrzeit für die Tafel (Ortszeit des TVs) */
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * Erfundene Ziele für die Abfahrtstafel – bewusst keine echten Städte und nichts aus der Ortsliste
 * (sonst sähe es nach einem Hinweis auf den geheimen Ort aus). Höchstens 15 Zeichen, ohne Umlaute.
 */
const ZIELE = ['OBERNIRGENDWO', 'KNUSPERHEIM', 'BAD FLAUSCH', 'PIXELHAUSEN', 'WOLKENAU', 'BUMMELBURG', 'KEKSDORF', 'SCHNUFFELDORF', 'MUFFELHAUSEN', 'SONSTWOHIN', 'GEMUETLICHHEIM', 'TROEDELBACH'];
const DELAYS = ['+5 MIN', '+10 MIN', '+15 MIN'];

/** Eine Abfahrt auf der Fallblatt-Tafel: Zeile oben „Zeit · Hinweis · Gleis“, darunter das Ziel */
interface Dep {
  time: string;
  note: string;
  track: string;
  dest: string;
  /** Abfahrt (ms); die LAN-Abfahrt fährt nie */
  at: number;
}

interface Pigeon {
  img: Phaser.GameObjects.Image;
  homeX: number;
  homeY: number;
  /** sitzt oben (Tafel, Zugdach) statt auf dem Bahnsteig – läuft dann nicht herum */
  perch: boolean;
  away: boolean;
  busy: boolean;
}

/**
 * Wer ist der Tourist? – der TV zeigt nur Öffentliches:
 * Rundenzeit, wer wen fragt, Anklagen und am Ende die Auflösung.
 * Kulisse: Bahnhofshalle mit Fallblatt-Tafel (klappert ab und zu um), Bahnhofsuhr in Ortszeit,
 * Tauben und einem Reisenden mit Rollkoffer auf dem Bahnsteig gegenüber.
 */
export class TouristScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private timerBar!: Phaser.GameObjects.Graphics;
  private clockText!: Phaser.GameObjects.Text;
  private countdown = new Countdown();
  private total = 1;
  private phaseKey = '';
  private votedN = 0;
  private askSeq = -1;
  private stateKey = '';
  private clockShown = '';
  private juice!: Juice;
  // Fallblatt-Tafel
  private deps: Dep[] = [];
  private cells: Phaser.GameObjects.Image[][] = [];
  private shown: string[] = [];
  private nextAmbient = 0;
  // Bahnhofsuhr
  private clockG!: Phaser.GameObjects.Graphics;
  private clockSec = -1;
  // Tauben (der Reisende läuft per Tween und braucht kein Feld)
  private pigeons: Pigeon[] = [];

  constructor() {
    super('tourist');
  }

  create() {
    this.phaseKey = '';
    this.stateKey = '';
    this.clockShown = '';
    this.total = 1;
    this.votedN = 0;
    this.askSeq = -1;
    background(this, 'tourist_bahnhof', WORLD.W, WORLD.H, paintBahnhof);
    this.juice = new Juice(this, { depth: 960 });
    this.buildBoard();
    this.buildClock();
    this.buildPigeons();
    this.buildWalker();

    this.layer = this.add.container(0, 0).setDepth(950);
    this.timerBar = this.add.graphics().setDepth(1000);
    panel(this, 6, 4, 468, 34).setDepth(900);
    ink(this, WORLD.W / 2, 11, 'WER IST DER TOURIST?', { color: RED_INK }).setDepth(901);
    this.clockText = ink(this, 462, 13, '', { size: 16, origin: [1, 0] }).setDepth(901);

    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off('state', onState));
    const s = getState();
    if (s) this.render(s);
  }

  update() {
    this.drawClock();
    const s = getState();
    const t = s?.mini?.kind === 'tourist' ? s.mini.state : null;
    this.timerBar.clear();
    if (!t) return;
    // Rundenuhr oben rechts: läuft nur in der Fragerunde, sonst Restzeit (pausiert)
    const label = t.sub === 'play' ? clock(this.countdown.remaining) : t.sub === 'vote' ? `${clock(t.roundLeft)}` : t.sub === 'intro' ? clock(t.roundMs) : '';
    if (label !== this.clockShown) {
      this.clockShown = label;
      this.clockText.setText(label);
      this.clockText.setColor(t.sub === 'play' && this.countdown.remaining < 60000 ? RED_INK : t.sub === 'vote' ? BLUE_INK : '#3d2414');
    }
    const frac = this.countdown.remaining / this.total;
    if (frac <= 0 || t.sub === 'reveal' || t.sub === 'over') return;
    this.timerBar.fillStyle(0x2d1b12).fillRect(12, 40, 456, 5);
    this.timerBar.fillStyle(t.sub === 'vote' ? 0x3f8fe0 : frac < 0.2 ? 0xe04a3f : 0xf0b13a).fillRect(13, 41, 454 * frac, 3);
  }

  private render(s: GameState) {
    if (s.mini?.kind !== 'tourist') return;
    const t = s.mini.state;
    const pk = `${t.sub}-${t.phaseNo}-${t.vote?.passed ?? ''}`;
    if (pk !== this.phaseKey) {
      this.phaseKey = pk;
      this.countdown.set(t.endsIn);
      this.total = Math.max(1, t.sub === 'play' ? t.roundMs : t.endsIn);
      // Abstimmung: Gong, Auflösung: Trommelwirbel + Pling, Ende: Fanfare
      if (t.sub === 'vote') sfx(t.vote?.passed == null ? 'select' : t.vote.passed ? 'drumroll' : 'lose', { vol: 0.8 });
      if (t.sub === 'reveal') (sfx('drumroll'), sfx('coin', { delay: 0.9 }), sfx('cheer', { vol: 0.5, delay: 1 }));
      if (t.sub === 'over') sfx('fanfare');
      this.phaseJuice(t);
    }
    if (t.sub === 'vote' && (t.vote?.voted.length ?? 0) > this.votedN) sfx('tick', { pitch: 1 + (t.vote?.voted.length ?? 0) * 0.05 });
    this.votedN = t.sub === 'vote' ? (t.vote?.voted.length ?? 0) : 0;
    if (t.sub === 'play' && t.askSeq !== this.askSeq && this.askSeq >= 0) sfx('pop', { pitch: 1.2, vol: 0.5 });
    this.askSeq = t.askSeq;
    const players = s.players.filter((p) => p.id in t.points);
    const sKey = JSON.stringify([t.sub, t.round, t.phaseNo, t.asker, t.askSeq, t.vote, t.reveal?.outcome, t.points, t.accusers, players.map((p) => [p.name, p.connected])]);
    if (sKey === this.stateKey) return;
    this.stateKey = sKey;

    this.layer.removeAll(true);
    this.layer.add(ink(this, 14, 13, `Runde ${t.round}/${t.rounds}`, { origin: [0, 0] }));
    this.layer.add(ink(this, 14, 25, t.touristCount > 1 ? '2 Touristen!' : '1 Tourist', { origin: [0, 0], color: BLUE_INK }));
    this.layer.add(ink(this, WORLD.W / 2, 23, t.sub === 'vote' ? 'Uhr angehalten' : 'Fragt euch reihum aus!', { color: '#7a5a3a' }));

    if (t.sub === 'intro') this.renderIntro(t);
    else if (t.sub === 'play') this.renderAsk(t);
    else if (t.sub === 'vote') this.renderVote(t);
    else if (t.sub === 'reveal') this.renderReveal(t);
    else {
      this.layer.add(panel(this, 120, 80, 240, 50));
      this.layer.add(ink(this, WORLD.W / 2, 92, 'Spiel vorbei!', { size: 16 }));
      this.layer.add(ink(this, WORLD.W / 2, 114, 'Gleich gibt’s die Punkte ...'));
    }
    this.renderRow(t, players);
  }

  private renderIntro(t: TourState) {
    this.layer.add(panel(this, 70, 56, 340, 100));
    this.layer.add(ink(this, WORLD.W / 2, 66, `RUNDE ${t.round}`, { size: 24, color: RED_INK }));
    this.layer.add(ink(this, WORLD.W / 2, 100, 'Schaut heimlich auf eure Handys!', {}));
    this.layer.add(ink(this, WORLD.W / 2, 116, 'Nur der Tourist kennt den Ort nicht.', { color: '#7a5a3a' }));
    this.layer.add(ink(this, WORLD.W / 2, 136, `${playerById(t.asker)?.name ?? '?'} stellt die erste Frage`, { color: BLUE_INK }));
  }

  private renderAsk(t: TourState) {
    const from = playerById(t.lastAsk?.from ?? t.asker);
    const to = playerById(t.lastAsk?.to);
    this.layer.add(panel(this, 70, 50, 340, 120));
    if (from && to) {
      const line = `${from.name} fragt ${to.name}`;
      this.layer.add(ink(this, WORLD.W / 2, 60, line, { size: line.length <= 19 ? 16 : 8, wrap: 320 }));
      const fa = figure(this, from.look, 170, 148, 2.5);
      const fb = figure(this, to.look, 310, 148, 2.5);
      fb.setScale(-1, 1);
      this.layer.add([fa, fb]);
      this.tweens.add({ targets: fa.getData('img'), y: -4, duration: 220, yoyo: true, repeat: 3 });
      // Sprechblase mit Fragezeichen
      const g = this.add.graphics();
      g.fillStyle(0x2d1b12).fillRoundedRect(219, 94, 42, 28, 6).fillTriangle(226, 120, 236, 120, 210, 130);
      g.fillStyle(0xfff6dc).fillRoundedRect(221, 96, 38, 24, 5).fillTriangle(227, 118, 235, 118, 213, 127);
      this.layer.add(g);
      const qm = ink(this, 240, 100, '?', { size: 16, color: RED_INK });
      this.layer.add(qm);
      this.tweens.add({ targets: qm, angle: { from: -10, to: 10 }, duration: 400, yoyo: true, repeat: -1 });
      this.layer.add(ink(this, WORLD.W / 2, 156, `Danach fragt ${to.name}.`, { color: BLUE_INK }));
    } else {
      const name = from?.name ?? '?';
      this.layer.add(ink(this, WORLD.W / 2, 62, `${name} stellt die erste Frage`, { size: name.length <= 6 ? 16 : 8, wrap: 320 }));
      if (from) {
        const f = figure(this, from.look, 240, 146, 2.5);
        this.layer.add(f);
        this.tweens.add({ targets: f.getData('img'), y: -4, duration: 300, yoyo: true, repeat: -1 });
      }
      this.layer.add(ink(this, WORLD.W / 2, 154, 'Wen fragst du? Tippe es am Handy an.', { color: BLUE_INK }));
    }
  }

  private renderVote(t: TourState) {
    const v = t.vote!;
    const accuser = playerById(v.accuser);
    const accused = playerById(v.accused);
    this.layer.add(panel(this, 70, 50, 340, 120));
    this.layer.add(ink(this, WORLD.W / 2, 58, 'ANKLAGE!', { size: 16, color: RED_INK }));
    this.layer.add(ink(this, WORLD.W / 2, 80, `${accuser?.name ?? '?'} verdächtigt ${accused?.name ?? '?'}`, { wrap: 320 }));
    if (accused) {
      const f = figure(this, accused.look, 240, 148, 2);
      this.layer.add(f);
      this.tweens.add({ targets: f.getData('img'), x: { from: -1.5, to: 1.5 }, duration: 70, yoyo: true, repeat: -1 });
    }
    const need = Object.keys(t.points).length - 2;
    if (v.passed === null) {
      this.layer.add(ink(this, 112, 104, 'Alle\nanderen\nstimmen\nab', { color: '#7a5a3a' }));
      this.layer.add(ink(this, 368, 104, `${v.voted.length}/${need}\nStimmen`, { color: BLUE_INK }));
      this.layer.add(ink(this, WORLD.W / 2, 154, 'Nur einstimmig fliegt der Verdacht auf!', { color: '#7a5a3a' }));
    } else {
      const res = v.passed ? 'Einstimmig!' : 'Abgelehnt!';
      this.layer.add(ink(this, 122, 110, res, { color: v.passed ? RED_INK : GREEN_INK }));
      this.layer.add(ink(this, 368, 110, `${v.yes} ja\n${v.no} nein`));
      this.layer.add(ink(this, WORLD.W / 2, 154, v.passed ? 'Wer ist es wirklich ...?' : 'Weiter geht’s – die Uhr läuft wieder!', { color: '#7a5a3a' }));
    }
  }

  private renderReveal(t: TourState) {
    const r = t.reveal!;
    const name = (id: string | null) => tagName(playerById(id)?.name ?? '?');
    this.layer.add(panel(this, 50, 50, 380, 118));
    const head = tourOutcomeText(r, name);
    this.layer.add(ink(this, WORLD.W / 2, 58, head, { color: RED_INK, wrap: 360 }));
    this.layer.add(ink(this, WORLD.W / 2, 82, 'Ihr wart hier:', { color: '#7a5a3a' }));
    const loc = ink(this, WORLD.W / 2, 94, r.location.toUpperCase(), { size: r.location.length <= 18 ? 16 : 8, color: BLUE_INK });
    this.layer.add(loc);
    this.tweens.add({ targets: loc, scale: { from: 1.15, to: 1 }, duration: 500, ease: 'Back.Out' });
    const n = r.touristen.length;
    r.touristen.forEach((id, i) => {
      const p = playerById(id);
      if (!p) return;
      const x = WORLD.W / 2 + (i - (n - 1) / 2) * 90;
      this.layer.add(figure(this, p.look, x - 34, 158, 2));
      this.layer.add(ink(this, x + 6, 132, `Tourist:\n${tagName(p.name)}`, { origin: [0, 0], color: RED_INK }));
    });
  }

  /** Alle Spieler unten mit Punkten; der Fragende bekommt einen Pfeil, Punkte-Gewinne steigen auf */
  private renderRow(t: TourState, players: PlayerPublic[]) {
    const n = players.length;
    const spacing = Math.min(56, 440 / Math.max(1, n));
    const tagW = spacing - 2;
    players.forEach((p, i) => {
      const x = WORLD.W / 2 + (i - (n - 1) / 2) * spacing;
      const y = 232;
      const f = figure(this, p.look, x, y, 2);
      if (!p.connected) f.setAlpha(0.4);
      this.layer.add(f);
      const isAsker = t.sub === 'play' && t.asker === p.id;
      const accused = t.sub === 'vote' && t.vote?.accused === p.id;
      this.layer.add(nameTag(this, x, y + 2, p.name, isAsker ? BLUE_INK : accused ? RED_INK : undefined, tagW));

      this.layer.add(txt(this, x, y + 16, `${t.points[p.id] ?? 0} P.`, { color: '#fff4d6' }));
      if (isAsker) {
        const arrow = this.add.graphics();
        arrow.fillStyle(0x2d1b12).fillTriangle(x - 6, 176, x + 6, 176, x, 184);
        arrow.fillStyle(0xffd25e).fillTriangle(x - 4, 177, x + 4, 177, x, 182);
        this.layer.add(arrow);
        this.tweens.add({ targets: arrow, y: 4, duration: 300, yoyo: true, repeat: -1 });
      }
      if (t.sub === 'vote' && t.vote?.voted.includes(p.id)) {
        this.layer.add(ink(this, x, 178, 'OK', { color: GREEN_INK }).setBackgroundColor('#f7e4b5').setPadding(2, 1, 2, 1));
      }
      const gain = t.sub === 'reveal' ? (t.reveal?.gains[p.id] ?? 0) : 0;
      if (gain) {
        const g = txt(this, x, 182, `+${gain}`, { color: '#ffd25e' });
        this.layer.add(g);
        this.tweens.add({ targets: g, y: 172, duration: 900, ease: 'Sine.Out' });
      }
    });
  }

  // ---------------------------------------------------------------- Effekte zu Anklage und Auflösung

  private phaseJuice(t: TourState) {
    if (t.sub === 'vote' && t.vote?.passed === null) {
      // Anklage: kurzer Ruck, die Tauben flattern auf
      this.juice.shake(1);
      this.scarePigeons();
    } else if (t.sub === 'vote' && t.vote?.passed) {
      this.juice.zoomPunch(0.03, 260);
    } else if (t.sub === 'reveal' && t.reveal) {
      // Enttarnung: die ganze Tafel klappert, Tauben weg, nach dem Trommelwirbel Konfetti über dem Touristen
      const r = t.reveal;
      this.bigFlip();
      this.scarePigeons();
      this.juice.zoomPunch(0.04, 320);
      this.time.delayedCall(900, () => {
        this.juice.flash(0xfff1b0, 160);
        if (r.outcome === 'caught') this.juice.shake(2);
        const n = r.touristen.length;
        r.touristen.forEach((_, i) => this.juice.burst(WORLD.W / 2 + (i - (n - 1) / 2) * 90 - 34, 128, 'confetti'));
      });
    } else if (t.sub === 'over') {
      this.juice.burst(WORLD.W / 2, 84, 'confetti', 50);
    }
  }

  // ---------------------------------------------------------------- Fallblatt-Tafel

  private buildBoard() {
    this.add.image(BOARD.x, BOARD.y, ensureTex(this, 'tour_board', boardFrame)).setOrigin(0, 0).setDepth(-800);
    this.cells = BOARD.rowY.map((ry) =>
      Array.from({ length: BOARD.cols }, (_, i) =>
        this.add.image(BOARD.x + BOARD.cellX + i * FLAP_W, BOARD.y + ry, this.flapTex(' ', 'y')).setOrigin(0, 0).setDepth(-790),
      ),
    );
    this.shown = BOARD.rowY.map(() => ' '.repeat(BOARD.cols));
    const now = Date.now();
    this.deps = [{ time: 'JETZT', note: '', track: '1', dest: 'LAN-ABFAHRT', at: Infinity }];
    this.deps.push(this.newDep(now + rand(3, 6) * MIN));
    this.deps.push(this.newDep(this.deps[1].at + rand(4, 9) * MIN));
    this.showBoard(false);
    this.nextAmbient = now + rand(8000, 14000);
    // Einmal pro Sekunde: abgefahrene Züge rücken nach, ab und zu klappert ein Hinweis um
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.boardTick() });
  }

  private newDep(at: number): Dep {
    const taken = new Set(this.deps.map((d) => d.dest));
    const pool = ZIELE.filter((z) => !taken.has(z));
    const t = Math.ceil(at / MIN) * MIN;
    return { time: hhmm(t), note: '', track: String(2 + Math.floor(Math.random() * 8)), dest: pool[Math.floor(Math.random() * pool.length)], at: t };
  }

  private flapTex(ch: string, tone: 'y' | 'w' | 'h') {
    return ensureTex(this, `tour_flap_${tone}${ch.charCodeAt(0)}`, () => flapCell(ch, tone));
  }

  private lines(): string[] {
    const n = BOARD.cols;
    return this.deps.flatMap((d) => [`${d.time.padEnd(5)} ${d.note.padEnd(n - 7).slice(0, n - 7)}${d.track}`, d.dest.padEnd(n).slice(0, n)]);
  }

  /** Tafel auf den Stand von `deps` bringen; mit `animate` klappern nur die geänderten Blätter (oder alle bei `all`) */
  private showBoard(animate: boolean, all = false) {
    let flips = 0;
    this.lines().forEach((line, row) => {
      [...line].forEach((ch, col) => {
        if (!all && this.shown[row][col] === ch) return;
        const tone = row % 2 === 0 && col === BOARD.cols - 1 ? 'w' : 'y';
        if (!animate) this.cells[row][col].setTexture(this.flapTex(ch, tone));
        else {
          this.flipCell(this.cells[row][col], ch, tone, col * 22 + row * 30 + rand(0, 40));
          flips++;
        }
      });
      this.shown[row] = line;
    });
    if (flips) this.clatter(Math.min(all ? 14 : 8, flips), all ? 0.9 : 0.55);
  }

  /** Ein Blatt klappert durch ein paar Zeichen bis zum Ziel */
  private flipCell(img: Phaser.GameObjects.Image, ch: string, tone: 'y' | 'w', delay: number) {
    const steps = 2 + Math.floor(Math.random() * 5);
    const any = () => FLAP_CHARS[Math.floor(Math.random() * FLAP_CHARS.length)];
    let n = 0;
    this.time.delayedCall(delay, () =>
      this.time.addEvent({
        delay: 55,
        repeat: steps * 2,
        callback: () => {
          n++;
          // abwechselnd halb umgeklapptes Blatt und ein zufälliges Zeichen, zuletzt das Ziel
          img.setTexture(n > steps * 2 ? this.flapTex(ch, tone) : n % 2 ? this.flapTex(any(), 'h') : this.flapTex(any(), tone));
        },
      }),
    );
  }

  /** Leises Klappern der Fallblätter (tiefe, kurze Ticks) */
  private clatter(n: number, vol: number) {
    for (let k = 0; k < n; k++) sfx('tick', { vol, pitch: rand(0.42, 0.6), delay: k * 0.05 + rand(0, 0.02), x: 34 });
  }

  private boardTick() {
    const now = Date.now();
    if (this.deps[1].at <= now) {
      // Zug ist weg: alles rückt nach oben, unten kommt eine neue Abfahrt dazu (auch wenn der TV lange geschlafen hat)
      this.deps = this.deps.filter((d, i) => i === 0 || d.at > now);
      while (this.deps.length < 3) this.deps.push(this.newDep(Math.max(now, this.deps.length > 1 ? this.deps[this.deps.length - 1].at : now) + rand(4, 9) * MIN));
      this.showBoard(true);
      return;
    }
    if (now < this.nextAmbient) return;
    this.nextAmbient = now + rand(16000, 30000);
    const d = this.deps[1 + Math.floor(Math.random() * 2)];
    if (Math.random() < 0.7) {
      // Verspätung kommt dazu bzw. ist wieder weg
      if (d.note) d.note = '';
      else {
        d.note = DELAYS[Math.floor(Math.random() * DELAYS.length)];
        d.at += parseInt(d.note.slice(1), 10) * MIN;
      }
    } else {
      // Gleiswechsel
      const other = ['2', '3', '4', '5', '6', '7', '8', '9'].filter((g) => g !== d.track);
      d.track = other[Math.floor(Math.random() * other.length)];
    }
    this.showBoard(true);
  }

  /** Auflösung: die ganze Tafel klappert einmal durch, die beiden Züge bekommen neue Ziele */
  private bigFlip() {
    const now = Date.now();
    this.deps = [this.deps[0]];
    this.deps.push(this.newDep(now + rand(3, 6) * MIN));
    this.deps.push(this.newDep(this.deps[1].at + rand(4, 9) * MIN));
    this.showBoard(true, true);
  }

  // ---------------------------------------------------------------- Bahnhofsuhr (Ortszeit)

  private buildClock() {
    const face = ensureTex(this, 'tour_clock', clockFace);
    // Halter vom Gitterbogen herunter + Gleisschild darunter
    const g = this.add.graphics().setDepth(-801);
    g.fillStyle(0x161b24).fillRect(CLOCK.x - 1.5, 36, 3, CLOCK.y - CLOCK.r - 36);
    g.fillStyle(0x6b7d93).fillRect(CLOCK.x - 0.5, 36, 1, CLOCK.y - CLOCK.r - 36);
    this.add.image(CLOCK.x, CLOCK.y, face).setDepth(-800);
    this.add.image(CLOCK.x, CLOCK.y + CLOCK.r + 3, ensureTex(this, 'tour_sign', trackSign)).setOrigin(0.5, 0).setDepth(-800);
    this.clockG = this.add.graphics().setDepth(-790);
    this.clockSec = -1;
  }

  /** Zeiger: Sekunde tickt, der Minutenzeiger springt wie an echten Bahnhofsuhren erst zur vollen Minute */
  private drawClock() {
    const d = new Date();
    const sec = d.getSeconds();
    if (sec === this.clockSec) return;
    this.clockSec = sec;
    const min = d.getMinutes();
    const hour = (d.getHours() % 12) + min / 60;
    const { x, y } = CLOCK;
    const g = this.clockG.clear();
    const hand = (turns: number, len: number, width: number, color: number, tail = 2) => {
      const a = turns * Math.PI * 2;
      const sx = Math.sin(a);
      const cy = -Math.cos(a);
      g.lineStyle(width, color).lineBetween(x - sx * tail, y - cy * tail, x + sx * len, y + cy * len);
    };
    hand(hour / 12, 7, 2.2, 0x161b24);
    hand(min / 60, 11, 1.6, 0x161b24);
    hand(sec / 60, 11, 0.8, 0xc8463c, 3);
    g.fillStyle(0x161b24).fillCircle(x, y, 1.4);
  }

  // ---------------------------------------------------------------- Tauben

  private buildPigeons() {
    for (const f of [0, 1, 2, 3] as const) ensureTex(this, `tour_pigeon${f}`, () => pigeon(f));
    const spots: [number, number, boolean, boolean][] = [
      // x, Fußhöhe, sitzt oben, schaut nach links
      [20, 223, false, false],
      [452, 225, false, true],
      [92, 268, false, false],
      [398, 268, false, true],
      [BOARD.x + 54, BOARD.y + 1, true, true],
      [468, 104, true, true],
    ];
    this.pigeons = spots.map(([x, y, perch, left]) => {
      const img = this.add.image(x, y, 'tour_pigeon0').setOrigin(0.5, 1).setDepth(perch ? -780 : -700).setFlipX(left);
      const pg: Pigeon = { img, homeX: x, homeY: y, perch, away: false, busy: false };
      this.time.delayedCall(rand(500, 3000), () => this.pigeonIdle(pg));
      return pg;
    });
  }

  /** Picken, ein paar Schritte trippeln, umdrehen – jede Taube für sich */
  private pigeonIdle(pg: Pigeon) {
    this.time.delayedCall(rand(1200, 3600), () => this.pigeonIdle(pg));
    if (pg.away || pg.busy) return;
    const k = Math.random();
    const img = pg.img;
    if (k < 0.45) {
      pg.busy = true;
      const pecks = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < pecks; i++) {
        this.time.delayedCall(i * 360, () => !pg.away && img.setTexture('tour_pigeon1'));
        this.time.delayedCall(i * 360 + 180, () => !pg.away && img.setTexture('tour_pigeon0'));
      }
      this.time.delayedCall(pecks * 360, () => (pg.busy = false));
    } else if (k < 0.8 && !pg.perch) {
      pg.busy = true;
      const dir = img.x + 10 > pg.homeX + 16 ? -1 : img.x - 10 < pg.homeX - 16 ? 1 : Math.random() < 0.5 ? -1 : 1;
      img.setFlipX(dir < 0);
      const dist = rand(5, 11);
      this.tweens.add({ targets: img, x: img.x + dir * dist, duration: dist * 70, ease: 'Linear', onComplete: () => (pg.busy = false) });
      // Kopfnicken beim Laufen
      this.tweens.add({ targets: img, y: pg.homeY - 1, duration: 90, yoyo: true, repeat: Math.floor(dist / 3) });
    } else {
      img.setFlipX(!img.flipX);
    }
  }

  /** Alle Tauben flattern davon und kommen nach ein paar Sekunden zurück */
  private scarePigeons() {
    let any = false;
    for (const pg of this.pigeons) {
      if (pg.away) continue;
      any = true;
      pg.away = true;
      const img = pg.img;
      this.tweens.killTweensOf(img);
      const dir = img.x < WORLD.W / 2 ? -1 : 1;
      img.setFlipX(dir < 0);
      const flap = this.time.addEvent({ delay: 85, loop: true, callback: () => img.setTexture(img.texture.key === 'tour_pigeon2' ? 'tour_pigeon3' : 'tour_pigeon2') });
      this.tweens.add({
        targets: img,
        x: img.x + dir * rand(150, 230),
        y: img.y - rand(150, 210),
        delay: rand(0, 220),
        duration: rand(1000, 1400),
        ease: 'Sine.In',
        onComplete: () => {
          flap.remove();
          img.setVisible(false);
          this.time.delayedCall(rand(7000, 15000), () => this.pigeonReturn(pg));
        },
      });
    }
    if (any) sfx('whoosh', { vol: 0.35, pitch: 1.6 });
  }

  private pigeonReturn(pg: Pigeon) {
    const img = pg.img;
    const dir = pg.homeX < WORLD.W / 2 ? -1 : 1;
    img.setPosition(pg.homeX + dir * rand(140, 200), pg.homeY - rand(140, 180)).setVisible(true).setFlipX(dir > 0);
    const flap = this.time.addEvent({ delay: 85, loop: true, callback: () => img.setTexture(img.texture.key === 'tour_pigeon2' ? 'tour_pigeon3' : 'tour_pigeon2') });
    this.tweens.add({
      targets: img,
      x: pg.homeX,
      y: pg.homeY,
      duration: rand(1300, 1800),
      ease: 'Sine.Out',
      onComplete: () => {
        flap.remove();
        img.setTexture('tour_pigeon0');
        pg.away = false;
        pg.busy = false;
      },
    });
  }

  // ---------------------------------------------------------------- Reisender auf dem Bahnsteig gegenüber

  private buildWalker() {
    ensureTex(this, 'tour_walk0', () => walker(0));
    ensureTex(this, 'tour_walk1', () => walker(1));
    const img = this.add.image(-12, HALL.farFootY + 1, 'tour_walk0').setOrigin(0.5, 1).setDepth(-900);
    this.time.addEvent({ delay: 240, loop: true, callback: () => img.getData('moving') && img.setTexture(img.texture.key === 'tour_walk0' ? 'tour_walk1' : 'tour_walk0') });
    const walk = (toX: number) => {
      img.setFlipX(toX < img.x).setData('moving', true);
      this.tweens.add({
        targets: img,
        x: toX,
        duration: Math.abs(toX - img.x) * 95,
        onComplete: () => {
          img.setData('moving', false).setTexture('tour_walk0');
          this.time.delayedCall(rand(2500, 9000), () => walk(toX < 100 ? rand(150, 240) : rand(-30, -14)));
        },
      });
    };
    this.time.delayedCall(rand(1000, 5000), () => walk(rand(150, 240)));
  }
}
