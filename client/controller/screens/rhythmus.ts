import {
  RH, type RhEnde, type RhythmState, endeAt, feinAbgleich, haltenVorbei, halteListe, loslassenWerten, markAt, rhBeatMs, rhSong, rhStepMs, rhWertungen,
  rhythmusNoten, spielerVersatz, tippWerten, trefferQuote, verpassteNoten, wettkampfWert,
} from '../../../shared/rhythmus';
import { type Screen, app, el, handyMode, message, nameOf, q, send, socket, store } from '../core';
import { type HapticKind, haptic } from '../haptic';
import { type StandRow, standingsPanel } from '../handy';
import { HandyKlang, tonAn, tonBereit, tonKnopf } from '../handyTon';
import { Soundcheck, spieleSong } from '../../host/rhythmusTon';
import { toLocalPerf, toServerMs } from '../../timesync';

/**
 * Das erste Gespräch am Handy: Soundcheck (im Takt zum Klick vom TV tippen → Ton-Versatz), dann vier Tasten
 * à la Klavier-Kacheln. Die Spur rechnet das Handy selbst aus (`rhythmusNoten`), die Songzeit kommt aus der
 * synchronisierten Uhr minus dem Ton-Versatz des TVs – dann erreicht die Note die Linie, wenn der Ton aus dem
 * Fernseher kommt. Jeder Tipp geht mit seiner Songzeit an den Server, der mit derselben Funktion wertet; das Handy
 * zeigt die Wertung sofort selbst an und übernimmt danach die des Servers.
 *
 * Halte-Noten: lange Balken – Finger drauf lassen, bis das Ende an der Linie ist (Zeiger festgehalten, damit das
 * Loslassen auch neben der Taste ankommt). Das Loslassen geht wie ein Tipp mit seiner Songzeit an den Server (`los`);
 * Handy gedreht, Overlay (`input-reset`) oder App gewechselt gilt als losgelassen.
 *
 * Kein Ton am Handy (der käme mit der Lautsprecher-Verzögerung des Handys und klänge neben dem TV wie daneben) –
 * Rückmeldung per Vibration und Bild.
 *
 * Handy-Modus (kein TV): Jedes Handy spielt Klick und Song selbst (`client/controller/handyTon.ts`, dieselbe Planung wie
 * am TV aus `client/host/rhythmusTon.ts`, minus der Ausgabe-Verzögerung, die der Browser kennt). Der Soundcheck misst
 * dann zum Klick aus dem eigenen Handy den Rest (Bluetooth, Touch) als eigenen Versatz (`RhythmPlayer.ton`, Tipps mit
 * `eigen`) – Notenbild und Wertung dieses Spielers richten sich danach (`spielerVersatz`), fair für jedes Handy. Ohne
 * Messung gilt 0, der Fein-Abgleich im Song fängt die Touch-Verzögerung. Am Ende stehen die Trefferquoten aller am Handy.
 */

const st = () => (store.state?.mini?.kind === 'rhythm' ? store.state.mini.state : null);
const LANE_COLORS = ['#e46e98', '#f0b13a', '#4fb3e8', '#7cc04a'];
const LANE_DARK = ['#b0306a', '#c08316', '#2d7fb8', '#4a8a2c'];
/** Zeitpunkt der Berührung selbst (nicht erst, wenn der Handler drankommt) */
const when = (e: Event) => (Math.abs(e.timeStamp - performance.now()) < 500 ? e.timeStamp : performance.now());
const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
/**
 * Rückmeldung über `haptic()` – aber nur, wo es vibriert: am iPhone wäre `haptic()` ein Klick aus dem
 * Handy-Lautsprecher, der neben dem verzögerten TV-Ton wie daneben klänge (dort reicht das Bild).
 */
const fuehl = (kind: HapticKind | number) => {
  if (canVibrate) haptic(kind);
};
const buzz = (ms: number) => fuehl(ms);

export function pickRhythm(s: RhythmState, vip: boolean): Screen {
  const id = store.playerId!;
  const me = s.players[id];
  const handy = handyMode();
  if (!me) return [`spectate-${handy}`, handyMode() ? () => buildStand(false) : message('Du schaust zu', 'Schau auf den Fernseher!')];
  if (s.sub === 'ready') {
    return me.ready ? [`rh-wait-${s.kalAt}-${vip}-${handy}`, () => buildWait(vip)] : [`rh-kal-${s.kalAt}-${vip}-${handy}`, () => buildKal(vip)];
  }
  if (s.sub === 'play') return [`rh-play-${s.playSeq}`, () => buildPlay(s)];
  return [`rh-over-${handy}`, handyMode() ? () => buildStand(true) : message('Gespräch vorbei', 'Schau auf den Fernseher!')];
}

// ------------------------------------------------------------------ Soundcheck

function versatzText(s: RhythmState) {
  if (handyMode()) {
    const t = s.players[store.playerId!]?.ton;
    return t ? `🔊 Dein Ton +${t} ms` : '🔊 Ton am Handy';
  }
  if (s.versatzQuelle === 'keiner') return 'TV noch nicht eingemessen';
  return `TV-Versatz ${s.versatz} ms${s.versatzQuelle === 'gespeichert' ? ' (gespeichert)' : ''}`;
}

function buildKal(vip: boolean) {
  const handy = handyMode();
  const info = handy
    ? `🔊 Handy laut! Tippe im Takt zum <b>Klick aus deinem Handy</b> – mind. ${RH.KAL_MIN}-mal. So passt das Spiel zu deinem Ton (auch mit Kopfhörern).`
    : `Hör auf den <b>Klick vom Fernseher</b> (oder schau auf den Blitz dort) und tippe im Takt mit – mindestens ${RH.KAL_MIN}-mal. So weiß das Spiel, wie spät der Ton am TV ankommt.`;
  const root = el(`
    <div class="rh-top"><span>💬 Soundcheck</span><span class="rh-v"></span></div>
    <p class="rh-info">${info}</p>
    <button class="rh-pad">TIPP</button>
    <p class="rh-stat">&nbsp;</p>
    <button class="rh-ok">Bereit!</button>
    <button class="secondary rh-ohne">Ohne Einmessen weiter</button>
    ${vip ? '<button class="secondary small rh-neu">Für alle neu einmessen</button>' : ''}
  `);
  const pad = q<HTMLButtonElement>(root, '.rh-pad');
  const ok = q<HTMLButtonElement>(root, '.rh-ok');
  const ohne = q<HTMLButtonElement>(root, '.rh-ohne');
  const stat = q(root, '.rh-stat');
  const tipp = (at: number) => {
    // Ohne Ton kein Klick zum Mittippen – der erste Tipp schaltet ihn nur frei
    if (handy && !tonBereit()) return;
    send('kal', handy ? { at: Math.round(toServerMs(at)), eigen: 1 } : { at: Math.round(toServerMs(at)) });
    buzz(8);
    pad.classList.add('on');
    window.setTimeout(() => pad.classList.remove('on'), 90);
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    tipp(when(e));
  });
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  const onKey = (e: KeyboardEvent) => {
    if (!pad.isConnected) return window.removeEventListener('keydown', onKey);
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      tipp(when(e));
    }
  };
  window.addEventListener('keydown', onKey);
  ok.addEventListener('click', () => !ok.disabled && send('ready'));
  ohne.addEventListener('click', () => send('ready'));
  root.querySelector('.rh-neu')?.addEventListener('click', () => socket.emit('vip:mini', 'kalibrieren'));
  app.append(root);
  // Handy-Modus: das Handy spielt den Klick selbst (sobald ein Tipp den Ton freischaltet) und meldet das dem Server
  const s0 = st();
  if (handy && s0) {
    send('ton');
    new HandyKlang(() => pad.isConnected, ({ synth, uhr, out }) => new Soundcheck(synth, uhr, out, s0.kalAt, s0.kalBeat));
    root.addEventListener('click', tonAn);
    pad.addEventListener('pointerup', tonAn);
    const label = () => {
      if (!pad.isConnected) return window.clearInterval(timer);
      const text = tonBereit() ? 'TIPP' : '🔊 TON AN';
      if (pad.textContent !== text) pad.textContent = text;
    };
    const timer = window.setInterval(label, 150);
    label();
  }
  return () => {
    const s = st();
    const me = s?.players[store.playerId!];
    if (!s || !me) return;
    q(root, '.rh-v').textContent = versatzText(s);
    const k = me.kal;
    if (k.stabil && k.wert !== null) stat.textContent = `Dein Takt: ${k.wert} ms ✓`;
    else if (k.n >= RH.KAL_MIN) stat.textContent = `Noch ungleichmäßig (±${Math.round(k.streu / 2)} ms) – weiter im Takt tippen`;
    else if (k.n) stat.textContent = `${k.n} / ${RH.KAL_MIN} Tipps …`;
    else stat.textContent = s.pflicht ? 'Bitte neu einmessen: im Takt tippen.' : s.versatzQuelle === 'keiner' || handy ? 'Noch keine Tipps.' : 'Tippen misst neu – oder gleich „Bereit!“';
    // Handy-Modus: der gespeicherte TV-Versatz gilt nicht – „Bereit!“ nach eigener Messung, sonst „ohne“ (Versatz 0)
    const can = k.stabil || (!handy && s.versatzQuelle !== 'keiner' && !s.pflicht);
    ok.disabled = !can;
    ohne.style.display = can ? 'none' : '';
  };
}

function buildWait(vip: boolean) {
  const root = el(`
    <div class="center">
      <h2>Bereit!</h2>
      <p class="rh-v"></p>
      <p class="rh-wait"></p>
    </div>
    ${vip ? '<button class="secondary small rh-neu">Für alle neu einmessen</button>' : ''}
  `);
  root.querySelector('.rh-neu')?.addEventListener('click', () => socket.emit('vip:mini', 'kalibrieren'));
  // Handy-Modus nach Neuladen: Ton ist noch gesperrt → großer Knopf (verschwindet, sobald der Ton läuft)
  const knopf = handyMode() ? tonKnopf(true) : null;
  if (knopf) q(root, '.center').append(knopf.el);
  app.append(root);
  return () => {
    const s = st();
    if (!s) return;
    knopf?.update();
    q(root, '.rh-v').textContent = versatzText(s);
    const missing = s.order.filter((id) => !s.players[id].ready).map((id) => nameOf(id));
    q(root, '.rh-wait').textContent = missing.length ? `Warte auf ${missing.join(', ')} …` : 'Gleich geht’s los!';
  };
}

// ------------------------------------------------------------------ Spielen

/** Rückmeldung beim Halten/Loslassen */
const ENDE_TEXT: Record<RhEnde, [string, string]> = {
  p: ['GEHALTEN!', '#c98a10'],
  g: ['GEHALTEN', '#2f7d32'],
  k: ['ZU FRÜH LOS', '#a8342a'],
  l: ['ZU LANG', '#b8641a'],
  x: ['DANEBEN', '#a8342a'],
};

function buildPlay(s: RhythmState) {
  const id = store.playerId!;
  const song = rhSong(s.song);
  const chart = rhythmusNoten(s.order, id, s.wettkampf, song);
  const lanes = RH.LANES;
  const beat = rhBeatMs(song);
  const tickMs = rhStepMs(song) * RH.HOLD_TICK_STEPS;
  const startAt = s.startAt;
  const handy = handyMode();
  // Handy-Modus: eigener Versatz (Soundcheck zum Klick aus dem Handy); noch keiner gemeldet → 0 und dem Server sagen
  const ohneTon = handy && s.players[id]?.ton === undefined;
  if (ohneTon) send('ton');
  const V = ohneTon ? 0 : spielerVersatz(s, id);
  /** Songzeit, wie sie am TV (im Handy-Modus: aus diesem Handy) zu hören ist: synchronisierte Uhr − Ton-Versatz */
  const songNow = (perf = performance.now()) => perf - toLocalPerf(startAt) - V;
  /** Eigene Wertung (sofort), danach die des Servers: 0 offen, 1 daneben, 2 gut, 3 perfekt */
  const local = new Uint8Array(chart.length);
  /** Loslassen der Halte-Noten (Index `h`): null offen */
  const localEnd: (RhEnde | null)[] = halteListe(chart).map(() => null);
  let lastSrv = '';
  let lastSrvEnds = '';
  // Fein-Abgleich (nur das Bewertungsfenster): Start = eigene Soundcheck-Messung relativ zum Raum-Versatz
  const me0 = s.players[id];
  const start0 = me0?.kal.stabil && me0.kal.wert !== null ? me0.kal.wert - V : 0;
  const abw: number[] = [];
  let bias = feinAbgleich(abw, start0);

  const root = el(`
    <div class="rh-top"><span class="rh-talk"></span><span class="rh-combo"></span><span class="rh-pct"></span></div>
    <div class="rh-stage"><canvas></canvas></div>
    <div class="rh-keys">${Array.from({ length: lanes }, (_, l) => `<button class="rh-key rh-k${l}" data-l="${l}" aria-label="Taste ${l + 1}"></button>`).join('')}</div>
  `);
  const stage = q(root, '.rh-stage');
  const canvas = q<HTMLCanvasElement>(root, 'canvas');
  const talk = q(root, '.rh-talk');
  const comboEl = q(root, '.rh-combo');
  const pctEl = q(root, '.rh-pct');
  const keys = [...root.querySelectorAll<HTMLButtonElement>('.rh-key')];
  app.append(root);
  // Handy-Modus: Song am Handy (Einzähler-Klicks + Song zur Serverzeit; auch mitten im Song, sobald ein Tipp den Ton
  // freischaltet) + Lautsprecher-Knopf
  const knopf = handy ? tonKnopf() : null;
  if (handy) {
    new HandyKlang(() => canvas.isConnected, ({ synth, uhr, out }) => spieleSong(synth, uhr, out, song, startAt));
    q(root, '.rh-top').append(knopf!.el);
    root.addEventListener('pointerup', () => !tonBereit() && tonAn());
  }
  const g = canvas.getContext('2d')!;
  let W = 0;
  let H = 0;
  const fit = () => {
    const r = stage.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(120, Math.floor(r.width - 6));
    H = Math.max(160, Math.floor(r.height - 6));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
  };
  fit();
  window.addEventListener('resize', fit);

  // ---------------------------------------------------------------- Wertung

  let combo = 0;
  const flash = new Float64Array(lanes);
  const burst = new Float64Array(lanes).fill(-1e9);
  let fb = { text: '', color: '#fff', at: -1e9, lane: 0 };
  const feedback = (text: string, color: string, lane: number) => (fb = { text, color, at: performance.now(), lane });
  const show = (mark: number, lane: number, early = false) => {
    if (mark === 3) feedback('PERFEKT!', '#c98a10', lane);
    else if (mark === 2) feedback('GUT', '#2f7d32', lane);
    else feedback(early ? 'ZU FRÜH' : 'DANEBEN', '#a8342a', lane);
  };
  /** Gehaltene Halte-Noten je Taste: Note, Finger (Zeiger/Taste), gespürte Achtel */
  const holds = new Map<number, { i: number; pointer: string; ticks: number }>();

  /** Halte-Note `holds.get(lane)` zur (korrigierten) Songzeit `t` loslassen: werten, melden, an den Server */
  const loslassen = (lane: number, t: number) => {
    const h = holds.get(lane);
    if (!h) return;
    holds.delete(lane);
    keys[lane]?.classList.remove('hold');
    const n = chart[h.i];
    const r = loslassenWerten(song, n, t);
    localEnd[n.h!] = r.ende;
    combo += r.ticks;
    combo = r.ende === 'p' || r.ende === 'g' ? combo + 1 : 0;
    const [text, color] = ENDE_TEXT[r.ende];
    feedback(text, color, lane);
    if (r.ende === 'p' || r.ende === 'g') {
      burst[lane] = performance.now();
      fuehl('hit');
    } else fuehl(r.ende === 'k' ? 'bad' : 'tap');
    send('los', { i: h.i, t: Math.round(t * 10) / 10 });
  };
  const allesLoslassen = () => {
    const t = songNow() - bias;
    for (const lane of [...holds.keys()]) loslassen(lane, t);
  };

  const tap = (lane: number, pointer: string, at: number) => {
    const raw = songNow(at);
    flash[lane] = performance.now();
    fuehl('tick');
    const t = raw - bias;
    const r = tippWerten(chart, local, lane, t);
    // Abweichung für den Fein-Abgleich: die getroffene Note – sonst die nächste nicht getroffene dieser Taste
    let dev: number | null = r ? raw - chart[r.i].t : null;
    if (!r) {
      for (let i = 0; i < chart.length; i++) {
        const n = chart[i];
        if (n.lane !== lane || local[i] >= 2) continue;
        const d = raw - n.t;
        if (d < -250) break;
        if (d <= 250 && (dev === null || Math.abs(d) < Math.abs(dev))) dev = d;
      }
    }
    if (dev !== null) {
      abw.push(dev);
      if (abw.length > 20) abw.shift();
      bias = feinAbgleich(abw, start0);
    }
    if (r) {
      local[r.i] = r.mark;
      combo = r.mark > 1 ? combo + 1 : 0;
      show(r.mark, lane, r.mark === 1);
      if (r.mark > 1) burst[lane] = performance.now();
      const n = chart[r.i];
      if (n.len) {
        if (r.mark > 1) {
          // Auf dieser Taste wird noch gehalten (zweiter Finger) → das alte Halten endet jetzt
          if (holds.has(lane)) loslassen(lane, t);
          holds.set(lane, { i: r.i, pointer, ticks: 0 });
          keys[lane]?.classList.add('hold');
        } else localEnd[n.h!] = 'x';
      }
    } else {
      combo = 0;
      feedback('DANEBEN', '#a8342a', lane);
    }
    send('tipp', { l: lane, t: Math.round(t * 10) / 10 });
  };

  /** Finger hoch (Zeiger oder Taste): seine Halte-Noten loslassen */
  const release = (pointer: string, at: number) => {
    const t = songNow(at) - bias;
    for (const [lane, h] of [...holds]) if (h.pointer === pointer) loslassen(lane, t);
  };

  // ---------------------------------------------------------------- Eingabe: Tasten, Bahnen im Bild, Tastatur

  /** Finger festhalten, damit das Loslassen auch ankommt, wenn er beim Halten von der Taste rutscht */
  const capture = (target: Element, pid: number) => {
    try {
      target.setPointerCapture(pid);
    } catch {
      /* kein aktiver Zeiger (synthetisches Ereignis) – egal */
    }
  };
  keys.forEach((b, lane) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.classList.add('down');
      tap(lane, `p${e.pointerId}`, when(e));
      capture(b, e.pointerId);
    });
    const up = (e: PointerEvent) => {
      b.classList.remove('down');
      release(`p${e.pointerId}`, when(e));
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const lane = Math.max(0, Math.min(lanes - 1, Math.floor(((e.clientX - r.left) / r.width) * lanes)));
    tap(lane, `p${e.pointerId}`, when(e));
    capture(canvas, e.pointerId);
  });
  const canvasUp = (e: PointerEvent) => release(`p${e.pointerId}`, when(e));
  canvas.addEventListener('pointerup', canvasUp);
  canvas.addEventListener('pointercancel', canvasUp);
  canvas.addEventListener('lostpointercapture', canvasUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const KEYS = [['d', '1', 'ArrowLeft'], ['f', '2', 'ArrowDown'], ['j', '3', 'ArrowUp'], ['k', '4', 'ArrowRight']];
  const onKey = (e: KeyboardEvent) => {
    if (!canvas.isConnected) return cleanup();
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const lane = KEYS.findIndex((ks) => ks.includes(k));
    if (lane < 0) return;
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) {
      keys[lane]?.classList.add('down');
      tap(lane, `k${lane}`, when(e));
    } else if (e.type === 'keyup') {
      keys[lane]?.classList.remove('down');
      release(`k${lane}`, when(e));
    }
  };
  // Handy gedreht, Overlay, App gewechselt: gehaltene Noten gelten als losgelassen (sonst hinge der Finger fest)
  const onReset = () => {
    if (!canvas.isConnected) return cleanup();
    allesLoslassen();
    for (const b of keys) b.classList.remove('down', 'hold');
  };
  const onVis = () => document.hidden && onReset();
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('input-reset', onReset);
  window.addEventListener('blur', onReset);
  document.addEventListener('visibilitychange', onVis);
  const cleanup = () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    window.removeEventListener('input-reset', onReset);
    window.removeEventListener('blur', onReset);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', fit);
  };

  // ---------------------------------------------------------------- Zeichnen

  /** Pixel-Rechteck (ganzzahlig) */
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  const frame = () => {
    if (!canvas.isConnected) return cleanup();
    const cur = st();
    const now = songNow();
    const pnow = performance.now();
    // Wertung des Servers übernehmen (er hat das letzte Wort)
    const srv = cur?.players[id]?.marks ?? '';
    if (srv !== lastSrv) {
      lastSrv = srv;
      for (let i = 0; i < chart.length; i++) {
        const m = markAt(srv, i);
        if (m && local[i] !== m) local[i] = m;
      }
      // Server sagt: Anschlag daneben → nichts mehr zu halten
      for (const [lane, h] of [...holds]) {
        if (local[h.i] === 1) {
          holds.delete(lane);
          keys[lane]?.classList.remove('hold');
        }
      }
    }
    const srvEnds = cur?.players[id]?.ends ?? '';
    if (srvEnds !== lastSrvEnds) {
      lastSrvEnds = srvEnds;
      for (let h = 0; h < localEnd.length; h++) {
        const e = endeAt(srvEnds, h);
        if (e) localEnd[h] = e;
      }
    }
    // Selbst verpasste Noten (Anzeige sofort, der Server zählt mit etwas Puffer)
    for (const i of verpassteNoten(chart, local, now - bias, 20)) {
      local[i] = 1;
      if (chart[i].len) localEnd[chart[i].h!] = 'x';
      if (now - chart[i].t < 1000) {
        combo = 0;
        show(1, chart[i].lane);
      }
    }
    // Halten: jede gehaltene Achtel kurz spüren; zu lang gehalten → selbst beenden
    let holdCombo = 0;
    for (const [lane, h] of [...holds]) {
      const n = chart[h.i];
      if (haltenVorbei(n, now - bias)) {
        loslassen(lane, now - bias);
        continue;
      }
      const ticks = Math.max(0, Math.min(Math.floor(((n.len ?? 0) + 1) / tickMs), Math.floor((now - bias - n.t + 1) / tickMs)));
      if (ticks > h.ticks) {
        h.ticks = ticks;
        fuehl(4);
      }
      holdCombo += ticks;
    }

    const laneW = W / lanes;
    const hitY = H - 28;
    const yOf = (t: number) => hitY - ((t - now) / RH.FALL_MS) * hitY;
    // Bahnen (Pergament, wie Klaviertasten)
    for (let l = 0; l < lanes; l++) {
      g.fillStyle = l % 2 ? '#f3e4bf' : '#fbf1d8';
      g.fillRect(l * laneW, 0, laneW, H);
      const fl = Math.max(0, 1 - (pnow - flash[l]) / 140);
      if (fl > 0) {
        g.fillStyle = `rgba(255,255,255,${0.55 * fl})`;
        g.fillRect(l * laneW, 0, laneW, H);
      }
      g.fillStyle = '#c9a66b';
      if (l) g.fillRect(Math.round(l * laneW) - 1, 0, 2, H);
    }
    // Taktlinien (jeder Schlag dezent, jeder Takt kräftiger)
    const first = Math.floor((now - 300) / beat);
    for (let b = first; b < first + Math.ceil(RH.FALL_MS / beat) + 2; b++) {
      const y = yOf(b * beat);
      if (y < 0 || y > hitY) continue;
      g.fillStyle = b % 4 === 0 ? 'rgba(61,36,20,0.22)' : 'rgba(61,36,20,0.08)';
      g.fillRect(0, Math.round(y), W, b % 4 === 0 ? 2 : 1);
    }
    // Trefferlinie mit Feldern
    g.fillStyle = '#5e3518';
    g.fillRect(0, hitY - 1, W, 3);
    for (let l = 0; l < lanes; l++) {
      const x = l * laneW;
      const age = pnow - burst[l];
      g.strokeStyle = LANE_COLORS[l];
      g.lineWidth = 3;
      g.strokeRect(Math.round(x + 4), hitY - 12, Math.round(laneW - 8), 24);
      if (age < 200) {
        g.fillStyle = LANE_COLORS[l];
        g.globalAlpha = 1 - age / 200;
        const grow = (age / 200) * 8;
        g.fillRect(Math.round(x + 4 - grow), hitY - 12 - grow, Math.round(laneW - 8 + grow * 2), 24 + grow * 2);
        g.globalAlpha = 1;
      }
    }
    // Kacheln (Halte-Noten: langer Balken bis zum Ende, gefüllt, solange gehalten wird)
    const tw = Math.max(16, laneW - 10);
    const th = Math.min(30, Math.max(16, H / 14));
    const bw = Math.max(10, Math.round(tw * 0.46));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < chart.length; i++) {
      const n = chart[i];
      if (n.t - now > RH.FALL_MS + 200) break;
      const m = local[i];
      const y = yOf(n.t);
      const x = n.lane * laneW + (laneW - tw) / 2;
      const cx = n.lane * laneW + laneW / 2;
      if (n.len) {
        const e = localEnd[n.h!];
        const held = [...holds.values()].some((h) => h.i === i);
        const yE = yOf(n.t + n.len);
        if (yE < H && (held || !e || e === 'k' || e === 'x')) {
          const grey = !held && (e === 'k' || e === 'x' || m === 1);
          const top = Math.max(-4, yE);
          const bot = held ? hitY : m >= 2 ? Math.min(hitY, y) : y;
          if (bot > top) {
            box(cx - bw / 2 - 2, top - 2, bw + 4, bot - top + 4, grey ? '#8a8078' : '#2d1b12');
            if (held) {
              // Gefüllt: kräftig, mit Glanz und Lauflicht nach oben
              box(cx - bw / 2, top, bw, bot - top, LANE_COLORS[n.lane]);
              box(cx - bw / 2 + 2, top, 3, bot - top, 'rgba(255,255,255,0.55)');
              const run = ((pnow / 4) % 24) | 0;
              for (let yy = bot - run; yy > top; yy -= 24) box(cx - bw / 2, yy - 3, bw, 3, 'rgba(255,255,255,0.35)');
            } else {
              // Noch leer: helle Röhre mit farbigem Rand
              box(cx - bw / 2, top, bw, bot - top, grey ? '#bdb3aa' : '#fff8e6');
              box(cx - bw / 2, top, 3, bot - top, grey ? '#a79d94' : LANE_COLORS[n.lane]);
              box(cx + bw / 2 - 3, top, 3, bot - top, grey ? '#a79d94' : LANE_COLORS[n.lane]);
            }
            // Ende des Haltens: Querbalken; kurz davor „LOS!“
            if (yE > -4) {
              box(x + 4, yE - 3, tw - 8, 6, grey ? '#8a8078' : '#2d1b12');
              box(x + 6, yE - 1, tw - 12, 2, grey ? '#bdb3aa' : LANE_COLORS[n.lane]);
              if (held && hitY - yE < 70) {
                g.fillStyle = '#5e3518';
                g.font = '8px "Press Start 2P", monospace';
                g.fillText('LOS!', cx, yE - 12);
              }
            }
          }
          if (held) {
            // Glimmen an der Linie
            g.globalAlpha = 0.45 + 0.25 * Math.sin(pnow / 70);
            box(n.lane * laneW + 4, hitY - 12, laneW - 8, 24, LANE_COLORS[n.lane]);
            g.globalAlpha = 1;
          }
        }
      }
      if (m >= 2) continue;
      if (y < -th || y > H + th) continue;
      box(x, y - th / 2, tw, th, m === 1 ? '#9a8f86' : '#2d1b12');
      box(x + 2, y - th / 2 + 2, tw - 4, 4, m === 1 ? '#bdb3aa' : LANE_COLORS[n.lane]);
      box(x + 2, y + th / 2 - 4, tw - 4, 2, m === 1 ? '#8a8078' : LANE_DARK[n.lane]);
      if (n.len && m !== 1 && tw >= 50) {
        g.fillStyle = LANE_COLORS[n.lane];
        g.font = '7px "Press Start 2P", monospace';
        g.fillText('HALTEN', cx, y + 1);
      }
    }
    // Einzähler (passend zu den Klicks vom TV)
    if (now < 0) {
      const left = Math.ceil(-now / beat);
      g.fillStyle = '#3d2414';
      g.font = '32px "Press Start 2P", monospace';
      if (left <= RH.COUNT_IN) g.fillText(String(left), W / 2, H * 0.4);
      g.font = '8px "Press Start 2P", monospace';
      g.fillText(left <= RH.COUNT_IN ? 'Im Takt bleiben …' : 'Gleich geht’s los!', W / 2, H * 0.4 + 34);
    }
    // Rückmeldung
    const age = pnow - fb.at;
    if (age < 650) {
      g.globalAlpha = Math.max(0, 1 - age / 650);
      g.fillStyle = fb.color;
      g.font = '10px "Press Start 2P", monospace';
      const half = g.measureText(fb.text).width / 2 + 4;
      const fx = Math.max(half, Math.min(W - half, fb.lane * laneW + laneW / 2));
      g.fillText(fb.text, fx, hitY - 30 - age / 40);
      g.globalAlpha = 1;
    }
    // Kopfzeile: Gespräch / Serie / Trefferquote (vom Server)
    if (cur) {
      const ph = cur.phrases.find((p) => now >= p.from && now < p.to);
      if (cur.wettkampf) talk.textContent = now < 0 ? `♪ ${cur.songTitle}` : '💬 Wer trifft am besten?';
      else if (now < 0) talk.textContent = 'Gleich geht’s los …';
      else if (ph) talk.textContent = ph.speaker === id ? `Du redest: „${ph.topic}“` : `${nameOf(ph.speaker)} redet – nick mit!`;
      else talk.textContent = '';
      const p = cur.players[id];
      const judged = p ? p.perfect + p.good + p.miss : 0;
      pctEl.textContent = judged ? `${Math.round(((p!.perfect + p!.good + p!.teil) / judged) * 100)}%` : '';
    }
    const shown = combo + holdCombo;
    comboEl.textContent = shown >= 3 ? `x${shown}` : '';
    knopf?.update();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return null;
}

// ------------------------------------------------------------------ Handy-Modus: Stand am Handy

/**
 * Handy-Modus: Trefferquoten aller am Handy statt „schau auf den TV“ – Zuschauer live (bisher bewertete Noten), am Ende
 * wie die Wertung des Servers (alle Wertungen der Spur, Teilpunkte beim Halten), sortiert nach Platz.
 */
function buildStand(over: boolean) {
  const root = el(`
    <div class="center rh-end">
      <h2>${over ? 'Gespräch vorbei' : '💬 Läuft gerade'}</h2>
      <p class="rh-sum"></p>
    </div>
  `);
  const stand = standingsPanel();
  q(root, '.rh-end').append(stand.root);
  app.append(root);
  return () => {
    const s = st();
    if (!s) return;
    const song = rhSong(s.song);
    q(root, '.rh-sum').textContent = s.wettkampf ? `♪ ${s.songTitle}` : `💞 ${s.sympathy} %`;
    const rows: (StandRow & { v: number })[] = s.order.map((id) => {
      const p = s.players[id];
      const total = over ? rhWertungen(rhythmusNoten(s.order, id, s.wettkampf, song)) : p.perfect + p.good + p.miss;
      const quote = trefferQuote(p.perfect, p.good, total, p.teil);
      return { id, v: wettkampfWert(p.perfect, p.good, total, p.teil), text: `🎯 ${quote}%${p.best >= 3 ? ` · x${p.best}` : ''}` };
    });
    if (s.wettkampf) rows.sort((a, b) => b.v - a.v);
    stand.update(rows.map(({ id, text }) => ({ id, text })));
  };
}
