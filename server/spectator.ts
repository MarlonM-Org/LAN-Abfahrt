/**
 * Zuschauer-Ebene auf dem Server: Emotes (für alle Spiele, im Raum) und Wetten auf den
 * Rundensieger (pro Elimination-Spiel ein `BetBook`).
 */
import { type EmoteEntry, type BetFx, type PhoneSpectatorInfo, SPECTATOR, type SpectatorInfo, type SpectatorOwn, emoteId } from '../shared/spectator';
import { groupByScore } from './minigame';

/**
 * Kurzlebige Emotes: Ringpuffer (`EMOTE_MAX`), Einträge leben `EMOTE_TTL_MS`. Keine Abklingzeit – nur ein stiller
 * Spam-Schutz: höchstens `EMOTE_PER_SEC` pro Spieler in einer gleitenden Sekunde, der Rest wird verworfen.
 */
export class EmoteFeed {
  private list: EmoteEntry[] = [];
  /** Zeitpunkte der angenommenen Emotes der letzten Sekunde pro Spieler */
  private recent = new Map<string, number[]>();
  private seq = 0;

  /** true = angenommen (Zustand hat sich geändert) */
  add(playerId: string, raw: unknown, now = Date.now()): boolean {
    const e = emoteId(raw);
    if (!e) return false;
    const times = (this.recent.get(playerId) ?? []).filter((t) => now - t < 1000);
    if (times.length >= SPECTATOR.EMOTE_PER_SEC) {
      this.recent.set(playerId, times);
      return false;
    }
    times.push(now);
    this.recent.set(playerId, times);
    this.list.push({ seq: ++this.seq, playerId, e, at: now });
    if (this.list.length > SPECTATOR.EMOTE_MAX) this.list.shift();
    return true;
  }

  /** Für den Zustand: nur die der letzten `EMOTE_TTL_MS` */
  state(now = Date.now()): EmoteEntry[] {
    if (this.list.length && now - this.list[0].at > SPECTATOR.EMOTE_TTL_MS) this.list = this.list.filter((e) => now - e.at <= SPECTATOR.EMOTE_TTL_MS);
    return this.list;
  }
}

/**
 * Wetten der Ausgeschiedenen auf den Rundensieger. Pro Runde ein Tipp (nicht änderbar),
 * richtig getippt = +1 Bonuspunkt. Der Bonus geht in die Platzierung ein, hebt aber nie
 * jemanden vor die Spitze (`rank`).
 *
 * Einbau in ein Spiel (wenige Zeilen): `newRound()` am Rundenstart, `place()` bei der Action `bet`,
 * `resolve()` am Rundenende, `info()` als `spectator` im Snapshot, `rank()`/`detail()` in `finish`.
 */
export class BetBook {
  private bets = new Map<string, string>();
  private bonus = new Map<string, number>();
  private fx: BetFx[] = [];
  private seq = 0;
  /** Spiele ohne Runden (Smash) rufen newRound() nie auf: dann ist es Runde 1 */
  private round = 1;
  private resolved = false;

  /** Neue Runde: alte Tipps weg */
  newRound(round: number) {
    this.round = round;
    this.bets.clear();
    this.resolved = false;
  }

  /**
   * Tipp abgeben. `players` = alle Mitspieler des Spiels, `alive` = wer noch lebt, `open` = Runde läuft.
   * Nur wer mitspielt und schon raus ist, darf – einmal pro Runde, auf eine(n) Lebende(n).
   */
  place(id: string, payload: unknown, players: readonly string[], alive: readonly string[], open: boolean): boolean {
    if (!open || this.resolved || alive.length < 2) return false;
    if (!players.includes(id) || alive.includes(id) || this.bets.has(id)) return false;
    const raw = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).on : payload;
    const on = String(raw ?? '');
    if (!alive.includes(on)) return false;
    this.bets.set(id, on);
    return true;
  }

  /** Rundenende: Treffer zählen (einmal pro Runde). Liefert, wer richtig lag. */
  resolve(winner: string | null): string[] {
    if (this.resolved) return [];
    this.resolved = true;
    if (!winner) return [];
    const ids = [...this.bets].filter(([, on]) => on === winner).map(([id]) => id);
    for (const id of ids) this.bonus.set(id, (this.bonus.get(id) ?? 0) + 1);
    if (this.bets.size) {
      this.fx.push({ seq: ++this.seq, round: this.round, winner, ids });
      if (this.fx.length > 4) this.fx.shift();
    }
    return ids;
  }

  bonusOf(id: string) {
    return this.bonus.get(id) ?? 0;
  }

  /** Text-Anhang für den Ergebnis-Screen, z. B. „ · 🎲 +2“ */
  detail(id: string) {
    const b = this.bonusOf(id);
    return b ? ` · 🎲 +${b}` : '';
  }

  /**
   * Platzierung mit Wett-Bonus: Wer nach dem eigentlichen Spielstand vorn liegt, bleibt vorn –
   * alle anderen bekommen ihren Bonus, kommen damit aber höchstens knapp hinter die Spitze.
   */
  rank(ids: readonly string[], base: (id: string) => number): string[][] {
    if (!ids.length) return [];
    const top = Math.max(...ids.map(base));
    return groupByScore([...ids], (id) => {
      const b = base(id);
      return b >= top ? b : Math.min(b + this.bonusOf(id), top - 0.5);
    });
  }

  /** Handy-Fassung: ohne die Wetten/Boni aller – die eigenen kommen über `own()` per privateFor */
  phoneInfo(alive: readonly string[], round: number, open: boolean, roundWinner?: string | null): PhoneSpectatorInfo {
    const { bets: _bets, bonus: _bonus, ...rest } = this.info(alive, round, open, roundWinner);
    return rest;
  }

  /** Eigene Wette dieser Runde + eigener Bonus (fürs eigene Handy, per privateFor) */
  own(id: string): SpectatorOwn {
    return { bet: this.bets.get(id) ?? null, bonus: this.bonus.get(id) ?? 0 };
  }

  info(alive: readonly string[], round: number, open: boolean, roundWinner?: string | null): SpectatorInfo {
    return {
      alive: [...alive],
      ...(roundWinner !== undefined ? { roundWinner } : {}),
      round,
      open: open && !this.resolved && alive.length >= 2,
      bets: Object.fromEntries(this.bets),
      bonus: Object.fromEntries(this.bonus),
      fx: this.fx,
    };
  }
}
