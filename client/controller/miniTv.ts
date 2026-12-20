/**
 * Handy-Modus, Stufe 2: das TV-Bild am Handy. Läuft ohne TV ein Spiel, dessen Welt sonst nur der TV zeigt
 * (`handyTvPicture()` in `shared/games.ts`), schickt der Server den vollen Stand mit (`PhoneLive.tvMini`). Dann lädt das
 * Handy die TV-Szenen nach (`client/host/embed.ts`, eigener Chunk mit Phaser) und zeigt die Szene in `#mtv` unter dem
 * Handy-Screen; `html.mtv` macht den Screen darüber durchsichtig (Styles am Ende von `style.css`).
 *
 * Auch Zuschauer (raus, später gekommen) sehen das Bild. Regelkarte, Ergebnis und Lobby bleiben die normalen Screens.
 * Ausnahme `blind()`: wer laut Spielregel gerade nicht hinsehen darf, bekommt kein Bild.
 */
import { handyTvPicture } from '../../shared/games';
import type { GameState, PhoneGameState } from '../../shared/types';
import { socket, store } from './core';
import { tonStumm } from './handyTon';

type Embed = typeof import('../host/embed');

let embed: Embed | null = null;
let loading = false;
let box: HTMLElement | null = null;
let active = false;
let latest: GameState | null = null;
let soundSet = false;
/** Spielbild nicht zu haben (Modul nicht geladen bzw. Phaser startet auf keinem Weg) – Hinweis statt dunkler Fläche */
let broken = false;
let retryAt = 0;
/** Chunk nicht geladen: frühestens so viel später noch einmal versuchen */
const RETRY_MS = 5000;

/** Soll gerade das TV-Bild laufen? (Handy-Modus, Spiel mit TV-Welt – im Spiel oder in der Aufwärmrunde) */
export function miniTvWanted(s: PhoneGameState | null | undefined): boolean {
  if (!s?.handy || !s.tvMini || !handyTvPicture(s.tvMini.kind)) return false;
  if (blind(s.tvMini) || ownPicture(s.tvMini)) return false;
  return s.phase === 'mini' || (s.phase === 'intro' && !!s.intro?.warm);
}

/** Wer gerade nicht hinsehen darf: der Sucher beim Versteckspiel, solange sich die anderen verstecken */
function blind(mini: NonNullable<PhoneGameState['tvMini']>): boolean {
  if (mini.kind !== 'verstecken' || mini.state.sub !== 'hide') return false;
  return store.priv?.kind === 'verstecken' && store.priv.state.role === 'seeker';
}

/**
 * Bild-Leiste (`HANDY_BAND_KINDS`), deren Handy-Screen gerade selbst das Spielfeld zeigt – dann wäre die Leiste doppelt und
 * nähme der Steuerung den Platz: Darts beim Werfen (eigene Scheibe), Wasserpistole im eigenen Duell (eigenes Duellfeld).
 * Zuschauen, Zwischenstand und Ergebnis laufen mit Leiste.
 */
function ownPicture(mini: NonNullable<PhoneGameState['tvMini']>): boolean {
  const me = store.playerId;
  if (!me) return false;
  if (mini.kind === 'darts') return mini.state.sub === 'throw' && mini.state.players.some((p) => p.id === me);
  if (mini.kind === 'wpistole') {
    const st = mini.state;
    if (!st.players[me] || st.sub === 'table' || st.sub === 'over') return false;
    return st.sub === 'intro' || st.duels.some((d) => d.a.id === me || d.b.id === me);
  }
  return false;
}

/** Läuft das TV-Bild gerade (für Screens, die sich danach richten) */
export const miniTvOn = () => active;

/**
 * Knöpfe nur noch angedeutet (Marlon 20.12.: „verdeckt stark den Bildschirm, wenn man klickt“): Läuft die echte Runde
 * (Phase `mini`, nicht die Aufwärmrunde), bekommt `<html>` nach `GHOST_MS` die Klasse `mtv-ghost` – quer werden Knöpfe,
 * Stick-Fläche und -Ring dann fast unsichtbar (Styles am Ende von `style.css`). Die kurze Frist zeigt beim Start noch,
 * wo was liegt; jede neue Runde (`miniSeq`) beginnt wieder sichtbar.
 */
export const GHOST_MS = 2500;
let ghostTimer: ReturnType<typeof setTimeout> | undefined;
let ghostRun: number | null = null;

function syncGhost(run: boolean, seq: number) {
  const root = document.documentElement;
  if (!run) {
    clearTimeout(ghostTimer);
    ghostRun = null;
    root.classList.remove('mtv-ghost');
    return;
  }
  if (ghostRun === seq) return;
  ghostRun = seq;
  root.classList.remove('mtv-ghost');
  clearTimeout(ghostTimer);
  ghostTimer = setTimeout(() => root.classList.add('mtv-ghost'), GHOST_MS);
}

function container(): HTMLElement {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'mtv';
  document.body.prepend(box);
  // Effekt-Töne: erst nach einer Berührung erlaubt
  window.addEventListener(
    'pointerdown',
    () => {
      if (!soundSet && embed && active) {
        soundSet = true;
        embed.miniTvSound(!tonStumm());
      }
    },
    { capture: true },
  );
  // Drehen/Tastatur: Leinwand neu einpassen
  window.addEventListener('resize', () => embed?.refitMiniTv());
  return box;
}

/** Bei jedem neuen Stand aufrufen (nach dem Screen-Aufbau) */
export function syncMiniTv(s: PhoneGameState | null | undefined) {
  const want = miniTvWanted(s);
  document.documentElement.classList.toggle('mtv', want);
  syncGhost(want && s!.phase === 'mini', s?.miniSeq ?? 0);
  if (!want) {
    latest = null;
    if (active) {
      active = false;
      box?.classList.add('off');
      embed?.hideMiniTv();
    }
    return;
  }
  const el = container();
  el.classList.remove('off');
  active = true;
  // Für die TV-Szene: der volle Mini-Stand statt der Handy-Fassung (Emotes zeigt das Handy nicht)
  latest = { ...(s as PhoneGameState), mini: s!.tvMini!, emotes: [] } as unknown as GameState;
  if (embed) {
    show(embed, el, latest);
    return;
  }
  if (loading || broken || Date.now() < retryAt) return;
  loading = true;
  el.classList.remove('failed');
  el.classList.add('loading');
  import('../host/embed')
    .then((m) => {
      embed = m;
      el.classList.remove('loading');
      // Womit das Spielbild läuft (WebGL oder Canvas-Ersatz, Grafikchip) – eine Zeile im Server-Log, zur Fehlersuche
      m.onMiniTvInfo((i) => socket.emit('mtv:diag', i));
      if (active && latest) show(m, el, latest);
    })
    .catch((e) => {
      // Chunk nicht geladen (Funkloch): in ein paar Sekunden noch einmal versuchen
      console.warn('TV-Bild nicht geladen', e);
      el.classList.remove('loading');
      fail(el, 'Laden');
      loading = false;
      retryAt = Date.now() + RETRY_MS;
    });
}

/**
 * Szene zeigen – Ausnahmen bleiben hier (die Steuerung baut weiter). Scheitert schon der Start (auch der Canvas-Ersatz),
 * sagt das Spielfeld Bescheid; wirft nur eine Szene bei einem Stand, läuft das Bild weiter.
 */
function show(m: Embed, el: HTMLElement, s: GameState) {
  if (broken) return;
  try {
    m.showMiniTv(el, s, store.playerId ?? null);
  } catch (e) {
    console.error('TV-Bild', e);
    if (m.miniTvBooted()) return;
    broken = true;
    fail(el, 'Grafik');
    socket.emit('mtv:diag', { renderer: 'none', gpu: '', why: e instanceof Error ? e.message : String(e) });
  }
}

function fail(el: HTMLElement, what: string) {
  el.dataset.err = what;
  el.classList.add('failed');
}
