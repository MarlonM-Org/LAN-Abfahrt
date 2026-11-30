/**
 * Effekt-Listen schlank senden (Lasttest, Ticket 4): Spiele führen ihre Effekte (`fx`) als Ringpuffer mit fortlaufender
 * `seq`; die Szenen spielen nur Effekte mit neuer `seq` ab. Im Stand müssen deshalb nicht die letzten 14–40 Einträge
 * stecken, sondern nur die frischen. `FxWindow` merkt sich, wann jeder Effekt entstand, und `recent()` liefert für den
 * Snapshot nur die der letzten `FX_WINDOW_MS` – mindestens aber den jüngsten: So bleibt die größte `seq` in jedem Stand
 * der Zähler „bis hier gesehen“ (Wiederholungen aus dem SnapBuffer am TV setzen daran an, siehe `SmashScene.onReplay`).
 *
 *   private fxWin = new FxWindow();
 *   pushFx:   this.fx.push(fx); this.fxWin.stamp(fx.seq);
 *   snapshot: fx: this.fxWin.recent(this.fx),
 *
 * Gleiche Effekte stehen damit noch ≈ 30 Stände lang (bei 30 Hz) im Stand – ein TV, der kurz hängt, verpasst keinen.
 */
export const FX_WINDOW_MS = 1000;

export class FxWindow {
  /** [seq, Serverzeit] der Effekte, die noch im Fenster liegen könnten */
  private stamps: Array<[number, number]> = [];

  constructor(private windowMs = FX_WINDOW_MS) {}

  /** Neuer Effekt mit dieser `seq` */
  stamp(seq: number, now = Date.now()) {
    this.stamps.push([seq, now]);
    if (this.stamps.length > 64 || now - this.stamps[0][1] > this.windowMs * 2) this.stamps = this.stamps.filter(([, at]) => now - at <= this.windowMs);
  }

  /** Effekte aus `list`, die jünger als das Fenster sind – mindestens der letzte Eintrag der Liste */
  recent<T extends { seq: number }>(list: readonly T[], now = Date.now()): T[] {
    if (!list.length) return [];
    let cut = Infinity;
    for (let i = this.stamps.length - 1; i >= 0 && now - this.stamps[i][1] <= this.windowMs; i--) cut = this.stamps[i][0];
    if (cut === Infinity) return [list[list.length - 1]];
    let i = list.length;
    while (i > 0 && list[i - 1].seq >= cut) i--;
    return i === list.length ? [list[list.length - 1]] : list.slice(i);
  }
}
