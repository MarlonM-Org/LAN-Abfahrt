import Phaser from 'phaser';
import type { GameState, IntroState, MiniKind } from '../../shared/types';
import { WORLD } from '../../shared/flunky';
import { MINI_INFO } from '../../shared/games';
import { howToPicto, howToPlan } from '../../shared/howto';
import { bus, getState, isAtLaptop, playerById } from './store';
import { GOLD, fitText, txt } from './ui';
import { HowToImage, howToCycleMs } from './howto';
import { sfx } from './sfx';
import { say, spokenName } from './speech';
import { StagePickStrip, stagePickOf } from './stagePicker';

/** Läuft gerade die Aufwärmrunde (Phase `intro` mit Übungsspiel)? Dann zeigt der TV die echte Szene + diese Leiste. */
export const isWarmup = (s: GameState) => s.phase === 'intro' && !!s.intro?.warm && !!s.mini && s.mini.kind === s.intro.kind;

/** Spiele mit HUD am unteren Rand: dort liegt die Leiste (sonst oben, über dem HUD – das zählt in der Übung nicht) */
const BOTTOM: MiniKind[] = ['smash'];
const BAR_H = 32;
/** Höhe der Start-Tafel (AUFWÄRMEN! · Silhouette) */
const BAR_H_FLASH = 96;

/**
 * Aufwärmrunde auf dem TV (Raum-Phase `intro` mit `intro.warm`): läuft als eigene Szene ÜBER der echten Spielszene
 * (main.ts startet sie mit `scene.run('warmup')`). Schmale Leiste über dem HUD des Spiels: AUFWÄRMEN · Titel ·
 * Ziel-Piktogramme, darunter „✓ 2/4 · ⏳ Anna, Ben · ⏩ VIP“. Zum Start eine Tafel nur mit „AUFWÄRMEN! · nichts zählt“
 * und großer Handy-Silhouette + Daumen-Animation (shared/howto.ts) – ausprobieren statt lesen: kein Ziel-Satz, keine
 * Steuer-Zeilen. Einmal durch alle Schritte, dann blendet sie aus; lief das Spiel heute schon (`short`), gar nicht.
 * Bereit-/Start-Logik wie bei der Regelkarte (IntroScene) – kein Timer.
 */
export class WarmupScene extends Phaser.Scene {
  private root!: Phaser.GameObjects.Container;
  private title!: Phaser.GameObjects.Text;
  private count!: Phaser.GameObjects.Text;
  private wait!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  /** Start-Tafel (AUFWÄRMEN!, Silhouette) – blendet nach einer Runde der Animation aus */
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

    // Schon heute gespielt → keine Tafel, die kleine Silhouette in der Leiste reicht
    if (!it.short) this.buildFlash(it.kind, bottom ? BAR_H + 6 : WORLD.H - BAR_H_FLASH - 6);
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
   * Start-Tafel im unteren (bzw. oberen) Drittel – die Bildmitte gehört dem Countdown des Spiels: „AUFWÄRMEN! · nichts
   * zählt“ und darunter groß die Handy-Silhouette mit Daumen-Animation. Bleibt eine Runde der Animation lang stehen
   * (alle Schritte einmal), dann blendet sie aus.
   */
  private buildFlash(kind: MiniKind, y0: number) {
    const box = this.add.container(0, 0).setDepth(20);
    const plan = howToPlan(kind);
    const zoneY = y0 + 26;
    const zoneH = BAR_H_FLASH - 32;
    const howto = new HowToImage(this, kind, 0, zoneY, plan.device === 'board' ? 130 : plan.land ? 150 : 100, zoneH);
    this.howto = howto;
    const w = Math.max(200, howto.width + 40);
    const plate = this.add.rectangle(Math.round(WORLD.W / 2 - w / 2), y0, w, BAR_H_FLASH, 0x2d1b12, 0.94).setOrigin(0, 0).setStrokeStyle(2, 0x8d5629, 0.9);
    const big = txt(this, WORLD.W / 2, y0 + 5, 'AUFWÄRMEN!', { size: 16, color: GOLD }).setOrigin(0.5, 0);
    const sub = txt(this, 0, y0 + 10, '· nichts zählt', { color: '#c9b998', origin: [0, 0] });
    // „AUFWÄRMEN! · nichts zählt“ als Gruppe mittig
    big.setX(Math.round(WORLD.W / 2 - (big.width + 8 + sub.width) / 2 + big.width / 2));
    sub.setX(big.x + big.width / 2 + 8);
    howto.image.setPosition(Math.round(WORLD.W / 2 - howto.width / 2), zoneY + Math.round((zoneH - howto.height) / 2));
    box.add([plate, big, sub, howto.image]);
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

  /** „✓ 2/4 · ⏳ Anna, Ben“ und rechts „⏩ VIP“ */
  private update2(it: IntroState) {
    const waiting = it.ids.filter((id) => !it.ready.includes(id));
    const fresh = it.ready.filter((id) => !this.readyIds.has(id));
    this.readyIds = new Set(it.ready);
    if (fresh.length) sfx('select', { pitch: 1 + Math.min(0.4, it.ready.length * 0.04) });

    this.count.setText(`✓ ${it.ready.length}/${it.ids.length}`).setColor(waiting.length ? '#fff4d6' : '#9be37b');
    this.hint.setText(isAtLaptop() ? '⏩ VIP · Enter' : '⏩ VIP');
    fitText(this.hint, 190 - this.barRight / 2, 0.75);
    const x = 6 + this.count.displayWidth + 8;
    let text: string;
    if (!waiting.length) text = '· ✓ Los!';
    else {
      const names = waiting.map((id) => playerById(id)?.name ?? '?');
      text = `· ⏳ ${names.length > 4 ? `${names.slice(0, 4).join(', ')} +${names.length - 4}` : names.join(', ')}`;
    }
    this.wait.setPosition(x, this.wait.y).setText(text).setColor(waiting.length ? '#ffd25e' : '#9be37b');
    fitText(this.wait, WORLD.W - 6 - this.barRight - this.hint.displayWidth - 10 - x, 0.75);
  }
}
