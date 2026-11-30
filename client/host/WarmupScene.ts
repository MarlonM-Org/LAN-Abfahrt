import Phaser from 'phaser';
import type { GameState, IntroState, MiniKind } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { MINI_HOWTO, MINI_INFO, ORIENT_TEXT } from '../../shared/games';
import { howToPicto, howToPlan } from '../../shared/howto';
import { bus, getState, isAtLaptop, playerById } from './store';
import { GOLD, fitText, txt } from './ui';
import { HowToImage, controlRows, howToCycleMs } from './howto';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { StagePickStrip, stagePickOf } from './stagePicker';

/** Läuft gerade die Aufwärmrunde (Phase `intro` mit Übungsspiel)? Dann zeigt der TV die echte Szene + diese Leiste. */
export const isWarmup = (s: GameState) => s.phase === 'intro' && !!s.intro?.warm && !!s.mini && s.mini.kind === s.intro.kind;

/** Spiele mit HUD am unteren Rand: dort liegt die Leiste (sonst oben, über dem HUD – das zählt in der Übung nicht) */
const BOTTOM: MiniKind[] = ['smash'];
const BAR_H = 32;
/** Höhe der Start-Tafel (AUFWÄRMEN! · Ziel · Silhouette · Haltung) */
const BAR_H_FLASH = 104;

/**
 * Aufwärmrunde auf dem TV (Raum-Phase `intro` mit `intro.warm`): läuft als eigene Szene ÜBER der echten Spielszene
 * (main.ts startet sie mit `scene.run('warmup')`). Schmale Leiste über dem HUD des Spiels: AUFWÄRMEN · Titel ·
 * Ziel-Piktogramme, darunter „BEREIT x/y · Warte auf …“ und wie man sofort startet. Zum Start eine Tafel mit Ziel-Satz,
 * Handy-Silhouette + Daumen-Animation (shared/howto.ts) und Haltung – einmal durch alle Steuer-Zeilen, dann blendet sie aus.
 * Bereit-/Start-Logik wie bei der Regelkarte (IntroScene) – kein Timer.
 */
export class WarmupScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;
  private title!: Phaser.GameObjects.Text;
  private count!: Phaser.GameObjects.Text;
  private wait!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  /** Start-Tafel (Ziel, Silhouette, Haltung) – blendet nach einer Runde der Animation aus */
  private flash: Phaser.GameObjects.Container | null = null;
  private howto: HowToImage | null = null;
  /** Kleine Handy-Silhouette rechts in der Leiste – zeigt die ganze Aufwärmrunde über die Steuerung */
  private barHowto: HowToImage | null = null;
  /** Breite, die rechts in der Leiste für die kleine Silhouette frei bleibt */
  private barRight = 0;
  /** Für welche Karte (Nummer) die Leiste steht */
  private seq = -1;
  private kind: MiniKind | null = null;
  private readyIds = new Set<string>();
  /** Bühnenwahl mit Vorschaubildern (z. B. Wackel-Prügelei) unter der Leiste */
  private pick: StagePickStrip | null = null;

  constructor() {
    super('warmup');
  }

  create() {
    this.seq = -1;
    this.kind = null;
    this.readyIds = new Set();
    this.flash = null;
    this.howto = null;
    this.pick = null;
    this.root = this.add.container(0, 0).setDepth(10);
    const onState = (s: GameState) => this.render(s);
    bus.on('state', onState);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      bus.off('state', onState);
      this.clearFlash();
      this.barHowto?.destroy();
      this.barHowto = null;
    });
    const s = getState();
    if (s) this.render(s);
  }

  private render(s: GameState) {
    const it = isWarmup(s) ? s.intro : null;
    if (!it) return;
    if (it.seq !== this.seq || it.kind !== this.kind) this.build(it);
    this.update2(it);
    this.pick?.render(stagePickOf(s));
  }

  /** Leiste für eine neue Karte aufbauen (+ Ansage und kurzer Hinweis in der Bildmitte) */
  private build(it: IntroState) {
    this.seq = it.seq;
    this.kind = it.kind;
    this.readyIds = new Set(it.ready);
    this.barHowto?.destroy();
    this.barHowto = null;
    this.root.removeAll(true);
    this.clearFlash();
    const info = MINI_INFO[it.kind];
    const how = MINI_HOWTO[it.kind];
    const bottom = BOTTOM.includes(it.kind);
    const y0 = bottom ? WORLD.H - BAR_H : 0;

    const plate = this.add.rectangle(0, y0, WORLD.W, BAR_H, 0x2d1b12, 0.92).setOrigin(0, 0);
    const line = this.add.rectangle(0, bottom ? y0 : y0 + BAR_H - 2, WORLD.W, 2, 0xffd25e).setOrigin(0, 0);
    const tagBg = this.add.rectangle(5, y0 + 4, 78, 12, 0xffd25e).setOrigin(0, 0);
    const tag = txt(this, 44, y0 + 6, 'AUFWÄRMEN', { color: '#2d1b12', shadow: false }).setOrigin(0.5, 0);
    fitText(tag, 74, 0.75);
    this.tweens.add({ targets: tagBg, alpha: 0.65, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    const teams = it.teams ? `${it.teams.label} · ` : '';
    // Rechts: kleine Handy-Silhouette mit Daumen-Animation (Steuerung als Bild statt Text)
    const mini = new HowToImage(this, it.kind, 0, y0 + 2, 64, BAR_H - 4);
    mini.image.setX(WORLD.W - 4 - mini.width);
    this.barHowto = mini;
    this.barRight = mini.width + 8;
    this.title = txt(this, 90, y0 + 6, `${info.icon} ${info.title} · ${teams}${howToPicto(it.kind).join(' → ')}`, { color: GOLD, origin: [0, 0] });
    fitText(this.title, WORLD.W - 96 - this.barRight, 0.75);
    this.count = txt(this, 6, y0 + 19, '', { origin: [0, 0] });
    this.wait = txt(this, 6, y0 + 19, '', { color: GOLD, origin: [0, 0] });
    this.hint = txt(this, WORLD.W - 6 - this.barRight, y0 + 19, '', { color: '#c9b998', origin: [1, 0] });
    this.root.add([plate, line, tagBg, tag, this.title, this.count, this.wait, this.hint, mini.image]);
    this.pick?.destroy();
    this.pick = new StagePickStrip(this, bottom ? 0 : BAR_H);

    this.buildFlash(it.kind, bottom ? BAR_H + 6 : WORLD.H - BAR_H_FLASH - 6, how?.goal ?? info.tagline);
    sfx('whoosh', { vol: 0.6 });

    if (it.teams) {
      const names = (ids: string[]) => {
        const n = ids.map((id) => spokenName(playerById(id)?.name));
        return n.length > 1 ? `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}` : n[0] ?? 'niemand';
      };
      say(`${info.title}, ${it.teams.label}! ${names(it.teams.A)} gegen ${names(it.teams.B)}. Erst aufwärmen!`);
    } else say(it.short ? `${info.title} – aufwärmen!` : `${info.title}. Aufwärmrunde – probiert die Steuerung aus!`);
  }

  /**
   * Start-Tafel im unteren (bzw. oberen) Drittel – die Bildmitte gehört dem Countdown des Spiels: AUFWÄRMEN! · nichts
   * zählt, Ziel-Satz, Handy-Silhouette mit Daumen-Animation neben den Steuer-Zeilen, Haltung. Bleibt eine Runde der
   * Animation lang stehen (alle Steuer-Zeilen einmal), dann blendet sie aus.
   */
  private buildFlash(kind: MiniKind, y0: number, goalText: string) {
    const info = MINI_INFO[kind];
    const box = this.add.container(0, 0).setDepth(20);
    const plate = this.add.rectangle(16, y0, WORLD.W - 32, BAR_H_FLASH, 0x2d1b12, 0.94).setOrigin(0, 0).setStrokeStyle(2, 0x8d5629, 0.9);
    const big = txt(this, WORLD.W / 2, y0 + 5, 'AUFWÄRMEN!', { size: 16, color: GOLD }).setOrigin(0.5, 0);
    const sub = txt(this, 0, y0 + 10, '· nichts zählt', { color: '#c9b998', origin: [0, 0] });
    // „AUFWÄRMEN! · nichts zählt“ als Gruppe mittig
    big.setX(Math.round(WORLD.W / 2 - (big.width + 8 + sub.width) / 2 + big.width / 2));
    sub.setX(big.x + big.width / 2 + 8);
    const goal = txt(this, WORLD.W / 2, y0 + 24, goalText, {}).setOrigin(0.5, 0);
    fitText(goal, WORLD.W - 56, 0.75);
    const zoneY = y0 + 36;
    const zoneH = 52;
    const ctrls = controlRows(this, kind, 0, zoneY, 250, zoneH);
    const plan = howToPlan(kind);
    const howto = new HowToImage(this, kind, 0, zoneY, plan.land ? 120 : 80, zoneH, (st) => ctrls.setStep(st));
    this.howto = howto;
    const groupW = howto.width + (ctrls.width ? 12 + ctrls.width : 0);
    const px = Math.round(WORLD.W / 2 - groupW / 2);
    howto.image.setPosition(px, zoneY + Math.round((zoneH - howto.height) / 2));
    for (const o of ctrls.objs) (o as unknown as Phaser.GameObjects.Components.Transform).x += px + howto.width + 12;
    const orient = txt(this, WORLD.W / 2, y0 + BAR_H_FLASH - 13, `${ORIENT_TEXT[info.orientation]} · fertig? Am Handy BEREIT`, { color: info.orientation === 'landscape' ? '#9be37b' : '#fff4d6' }).setOrigin(0.5, 0);
    fitText(orient, WORLD.W - 56, 0.75);
    box.add([plate, big, sub, goal, howto.image, ...ctrls.objs, orient]);
    this.flash = box;
    big.setScale(0.6);
    this.tweens.add({ targets: big, scale: 1, duration: 320, ease: 'Back.out' });
    this.tweens.add({
      targets: box,
      alpha: 0,
      delay: howToCycleMs(kind) + 400,
      duration: 600,
      onComplete: () => {
        if (this.flash === box) this.clearFlash();
      },
    });
  }

  private clearFlash() {
    this.howto?.destroy();
    this.howto = null;
    this.flash?.destroy(true);
    this.flash = null;
  }

  /** BEREIT x/y, auf wen gewartet wird, Start-Hinweis */
  private update2(it: IntroState) {
    const waiting = it.ids.filter((id) => !it.ready.includes(id));
    const fresh = it.ready.filter((id) => !this.readyIds.has(id));
    this.readyIds = new Set(it.ready);
    if (fresh.length) sfx('select', { pitch: 1 + Math.min(0.4, it.ready.length * 0.04) });

    this.count.setText(`BEREIT ${it.ready.length}/${it.ids.length}`).setColor(waiting.length ? '#fff4d6' : '#9be37b');
    this.hint.setText(isAtLaptop() ? 'Sofort: VIP / Enter' : 'Sofort: VIP-Handy');
    fitText(this.hint, 190 - this.barRight / 2, 0.75);
    const x = 6 + this.count.displayWidth + 8;
    let text: string;
    if (!waiting.length) text = '· Alle bereit – los geht’s!';
    else {
      const names = waiting.map((id) => playerById(id)?.name ?? '?');
      text = `· Warte auf ${names.length > 4 ? `${names.slice(0, 4).join(', ')} +${names.length - 4}` : names.join(', ')}`;
    }
    this.wait.setPosition(x, this.wait.y).setText(text).setColor(waiting.length ? '#ffd25e' : '#9be37b');
    fitText(this.wait, WORLD.W - 6 - this.barRight - this.hint.displayWidth - 10 - x, 0.75);
  }
}
