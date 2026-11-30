/**
 * Flusskontrolle für `state` (Lasttest-Ticket 6, docs/lasttest.md): Stände sind Vollbilder – ein Empfänger, der eine
 * Weile hing (WLAN-Loch, App im Hintergrund, Bildschirm aus), braucht danach nur den neuesten, nicht die Hunderte, die
 * TCP inzwischen gepuffert hat (gemessen: 233 Stände ≈ 0,5 MB in der ersten Sekunde nach 10 s Loch).
 *
 * Jeder Stand trägt `stateSeq` (`GameLive`), TV und Handys bestätigen ihn sofort mit `state:ack`. Hat eine Verbindung
 * `FLOW_WINDOW` unbestätigte Stände unterwegs, ist sie **angehalten**: Der Raum schickt ihr weder `state` noch `private`
 * (`meta` geht immer). Kommt die Bestätigung, ist sie wieder frei und bekommt sofort den **neuesten** Stand – auch in
 * einer ruhigen Phase, in der sonst nichts mehr gesendet würde. Ein Stand, der ersetzt wird, ist also nie verloren: Der
 * neueste kommt immer an (und `private` als neuester vollständiger).
 *
 * Wer nie bestätigt (Bots, Mess- und Test-Clients, alter Handy-Code), wird nicht gebremst – wie bisher.
 * Engine.IO-Puffer (`drain`, `writeBuffer`) reichen dafür nicht: TCP-Puffer im Kernel nehmen erst Sekunden an Ständen
 * auf, bevor dort etwas hängen bliebe. Nur die Bestätigung vom Empfänger sagt, was wirklich angekommen ist.
 */

/** So viele Stände dürfen unbestätigt unterwegs sein (≈ 130 ms bei 30 Hz – das 10-Fache einer normalen WLAN-Antwortzeit) */
export const FLOW_WINDOW = Math.max(1, Math.round(Number(process.env.NET_WINDOW) || 4));
/**
 * War eine Verbindung so lange angehalten, bekommt sie als Nachschub ein Schlüsselbild (`SnapOpts.full`): Delta-Felder
 * (Waschbär-Krater, Montagsmaler-Striche) stehen nur ≈ 1,5 s im Stand – so entsteht keine Lücke, die erst per `sync`
 * nachgefordert werden müsste.
 */
export const FLOW_FULL_AFTER_MS = 1000;

interface Flow {
  /** Nummern der gesendeten, noch nicht bestätigten Stände (aufsteigend) */
  sent: number[];
  /** Seit wann angehalten (0 = frei) */
  heldSince: number;
}

export class StateFlow {
  private flows = new Map<string, Flow>();

  constructor(private readonly window = FLOW_WINDOW) {}

  /**
   * Bestätigung `n` von Verbindung `sid` (alles bis einschließlich `n` ist angekommen). Die erste Bestätigung schaltet
   * die Flusskontrolle für diese Verbindung ein. Liefert, wie lange sie angehalten war, wenn sie jetzt wieder frei ist –
   * dann muss der Raum ihr den neuesten Stand nachschicken; sonst null.
   */
  ack(sid: string, n: number, now = Date.now()): { heldMs: number } | null {
    if (!Number.isFinite(n)) return null;
    let f = this.flows.get(sid);
    if (!f) {
      f = { sent: [], heldSince: 0 };
      this.flows.set(sid, f);
    }
    if (f.sent.length && f.sent[0] <= n) f.sent = f.sent.filter((s) => s > n);
    if (!f.heldSince || f.sent.length >= this.window) return null;
    const heldMs = now - f.heldSince;
    f.heldSince = 0;
    return { heldMs };
  }

  /** Vor dem Senden: Verbindungen mit vollem Fenster – bekommen diesen Stand nicht (und gelten ab jetzt als angehalten) */
  hold(now = Date.now()): Set<string> {
    const held = new Set<string>();
    for (const [sid, f] of this.flows) {
      if (f.sent.length < this.window) continue;
      if (!f.heldSince) f.heldSince = now;
      held.add(sid);
    }
    return held;
  }

  /** Stand `seq` ging an alle außer den angehaltenen */
  sent(seq: number) {
    for (const f of this.flows.values()) if (!f.heldSince) f.sent.push(seq);
  }

  /** Stand `seq` ging einzeln an `sid` (Nachschub nach dem Anhalten) */
  sentTo(sid: string, seq: number) {
    const f = this.flows.get(sid);
    if (f && f.sent[f.sent.length - 1] !== seq) f.sent.push(seq);
  }

  isHeld(sid: string): boolean {
    return !!this.flows.get(sid)?.heldSince;
  }

  /** Unbestätigte Stände einer Verbindung (Tests, Diagnose) */
  pending(sid: string): number {
    return this.flows.get(sid)?.sent.length ?? 0;
  }

  /** Verbindung getrennt */
  drop(sid: string) {
    this.flows.delete(sid);
  }
}
