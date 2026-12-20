import { escapeHtml } from './core';
import { haptic } from './haptic';

/**
 * Verdeckte Karte (Text-Diät 2, Marlons Antwort 3): EINE Geste für alle Geheimrollen-Spiele (Tourist, Werwolf,
 * Wolfrunde, Mord, Funk) – **gedrückt halten = aufdecken, loslassen = verdecken**. Rückseite nur „🃏 TITEL“ + „👆🤫“,
 * kein Erklärsatz. Sieht für alle gleich aus, bis jemand drückt.
 *
 * - Ein Finger hält die Karte (Pointer-Capture, die Seite scrollt darunter nicht weg). Knöpfe auf der Vorderseite
 *   (Tourist „ICH WEISS ES!“, Dieb „Tauschen“) gehen auf zwei Arten: Finger daraufziehen und dort loslassen, oder mit
 *   einem zweiten Finger antippen, während der erste hält.
 * - Losgelassen wird auch bei pointercancel, Verlust der Capture, `input-reset` (Handy gedreht, Overlay), Fenster-Blur
 *   und wenn die Seite in den Hintergrund geht – nichts bleibt offen liegen.
 * - Tastatur: Leertaste/Enter halten = aufdecken; Screenreader (Klick ohne Zeiger) schaltet um, Fokus weg = zu.
 * - Aussehen je Spiel über `cls` (z. B. `ww-card big`); Rück-/Vorderseite bekommen `<erste Klasse>-back`/`-front`.
 */
export interface SecretCardOpts {
  /** Klassen der Karte, z. B. 'ww-card big' – die erste bestimmt auch die Klassen der beiden Seiten */
  cls: string;
  /** Titel der Rückseite (Standard „DEINE KARTE“) */
  label?: string;
  /** Vorderseite füllen – bei jedem Aufdecken und bei `refresh()` (ohne: Inhalt von außen in `front` legen) */
  render?: (front: HTMLElement) => void;
  /** Aufgedeckt/verdeckt (z. B. für Klassen am Kartenrahmen) */
  onToggle?: (open: boolean) => void;
}

export interface SecretCard {
  /** Die Karte selbst (ins Layout hängen) */
  root: HTMLElement;
  /** Vorderseite (nur sichtbar, solange gedrückt) */
  front: HTMLElement;
  isOpen(): boolean;
  /** Vorderseite neu füllen, falls gerade offen (neuer privater Stand) */
  refresh(): void;
  close(): void;
}

export function secretCard(opts: SecretCardOpts): SecretCard {
  const base = opts.cls.trim().split(/\s+/)[0];
  const root = document.createElement('div');
  root.className = `secret-card ${opts.cls}`;
  root.setAttribute('role', 'button');
  root.tabIndex = 0;
  root.setAttribute('aria-label', `${opts.label ?? 'Deine Karte'} – gedrückt halten`);
  root.innerHTML = `<div class="${base}-back sc-back"><b>🃏 ${escapeHtml(opts.label ?? 'DEINE KARTE')}</b><small class="sc-gest" aria-hidden="true">👆🤫</small></div><div class="${base}-front sc-front hidden"></div>`;
  const back = root.querySelector<HTMLElement>('.sc-back')!;
  const front = root.querySelector<HTMLElement>('.sc-front')!;

  let open = false;
  /** Pointer, der die Karte hält ('key' = Tastatur, 'at' = Screenreader-Umschalter) */
  let held: number | 'key' | 'at' | null = null;
  let hot: HTMLButtonElement | null = null;

  const setOpen = (o: boolean) => {
    if (o === open) return;
    open = o;
    if (open) opts.render?.(front);
    back.classList.toggle('hidden', open);
    front.classList.toggle('hidden', !open);
    root.classList.toggle('open', open);
    root.setAttribute('aria-pressed', String(open));
    if (open) haptic('tick');
    else setHot(null);
    opts.onToggle?.(open);
  };
  const close = () => {
    held = null;
    setOpen(false);
  };

  /** Knopf der Vorderseite unter dem Finger (zum Daraufziehen und Loslassen) */
  const buttonAt = (x: number, y: number) => {
    const b = document.elementFromPoint(x, y)?.closest('button') as HTMLButtonElement | null;
    return b && front.contains(b) && !b.disabled ? b : null;
  };
  const setHot = (b: HTMLButtonElement | null) => {
    if (b === hot) return;
    hot?.classList.remove('sc-hot');
    hot = b;
    hot?.classList.add('sc-hot');
  };

  root.addEventListener('pointerdown', (e) => {
    // Zweiter Finger, während der erste hält: normal durchlassen (tippt Knöpfe der Vorderseite an)
    if (held !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* egal – dann kommen die Ereignisse direkt */
    }
    held = e.pointerId;
    setOpen(true);
  });
  root.addEventListener('pointermove', (e) => {
    if (held !== e.pointerId || !open) return;
    setHot(buttonAt(e.clientX, e.clientY));
  });
  root.addEventListener('pointerup', (e) => {
    if (held !== e.pointerId) return;
    // Losgelassen über einem Knopf der Vorderseite = Knopf gedrückt (Karte ist dabei noch offen)
    const b = open ? buttonAt(e.clientX, e.clientY) : null;
    if (b) b.click();
    close();
  });
  const cancel = (e: PointerEvent) => {
    if (held === e.pointerId) close();
  };
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('lostpointercapture', cancel);
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  root.addEventListener('keydown', (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (e.target !== root) return;
    e.preventDefault();
    if (e.repeat || held !== null) return;
    held = 'key';
    setOpen(true);
  });
  root.addEventListener('keyup', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && held === 'key') close();
  });
  // Screenreader/Schaltzugang: „Klick“ ohne Zeiger (detail 0) schaltet um – zu beim nächsten Klick oder Fokus weg
  root.addEventListener('click', (e) => {
    if (e.detail !== 0 || e.target !== root || (held !== null && held !== 'at')) return;
    if (open) close();
    else {
      held = 'at';
      setOpen(true);
    }
  });
  root.addEventListener('focusout', (e) => {
    if ((held === 'key' || held === 'at') && !root.contains(e.relatedTarget as Node | null)) close();
  });

  // Handy gedreht / Overlay / App gewechselt: Karte zu (Listener räumen sich ab, wenn die Karte weg ist)
  const onReset = () => {
    if (!root.isConnected) {
      window.removeEventListener('input-reset', onReset);
      window.removeEventListener('blur', onReset);
      document.removeEventListener('visibilitychange', onReset);
      return;
    }
    if (open || held !== null) close();
  };
  window.addEventListener('input-reset', onReset);
  window.addEventListener('blur', onReset);
  document.addEventListener('visibilitychange', onReset);

  return {
    root,
    front,
    isOpen: () => open,
    refresh: () => {
      if (open) opts.render?.(front);
    },
    close,
  };
}
