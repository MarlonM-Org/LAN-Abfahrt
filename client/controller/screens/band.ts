import {
  BAND, BAND_INFO, BAND_INSTS, type BandInst, type BandNote, type BandPart, type BandState, bandBeatMs, bandBonus, bandChart, bandMaxScore, bandSong, bandStars,
  bandStepMs,
} from '../../../shared/band';
import { type Screen, app, el, escapeHtml, handyMode, message, nameOf, q, send, store, timerText, tvHint } from '../core';
import { haptic } from '../haptic';
import { type StandRow, standingsPanel } from '../handy';
import { HandyKlang, tonAn, tonBereit, tonKnopf } from '../handyTon';
import { SongPlayer, midiHz } from '../../music/player';
import { toLocalPerf } from '../../timesync';

/**
 * Garagen-Band am Handy: Instrument wählen, dann die eigene Notenspur spielen. Bewertet wird hier am Handy gegen
 * die synchronisierte Server-Uhr (wie beim Gespräch der Date Night) – der Server bekommt nur „Note i: perfekt/gut/
 * daneben“. Die Spur rechnet jedes Handy selbst aus dem Song aus (`bandChart`), sie steht nicht im Zustand.
 *
 * Handy-Modus (kein TV): Jedes Handy spielt den Song selbst (`bandKlang`, Synth wie am TV, Start zur Serverzeit wie die
 * Noten) – die eigene Spur laut, den Rest der Band leiser: Am selben Tisch klingt so jedes Handy nach seinem Instrument
 * und alle zusammen nach der ganzen Band, allein (oder im Sprachanruf) hört man trotzdem den ganzen Song. Patzer machen
 * die Spur leiser und dumpfer wie am TV. Am Ende stehen alle Wertungen am Handy.
 */

const st = () => (store.state?.mini?.kind === 'band' ? store.state.mini.state : null);
const LANE_COLORS = ['#e46e98', '#f0b13a', '#4fb3e8'];
const LANE_DARK = ['#b0306a', '#c08316', '#2d7fb8'];
const ONE_LANE = '#7cc04a';
const ONE_DARK = '#4a8a2c';

export function pickBand(s: BandState): Screen {
  injectCss();
  const id = store.playerId!;
  const me = s.players[id];
  const handy = handyMode();
  if (!me) return [`spectate-${handy}`, handyMode() ? () => buildStand(false) : message('Du hörst zu', 'Die Band spielt – schau auf den Fernseher!')];
  if (s.sub === 'pick') return me.ready ? ['bd-ready', buildReady] : ['bd-pick', buildPick];
  if (s.sub === 'play') return [`bd-play-${s.playSeq}-${me.inst}`, () => buildPlay(s, me.inst)];
  return [`bd-over-${handy}`, handyMode() ? () => buildStand(true) : message('Applaus!', 'Die Band hat ausgespielt – schau auf den Fernseher!')];
}

// ------------------------------------------------------------------ Instrument wählen

function buildPick() {
  const s = st()!;
  const root = el(`
    <div class="top-row"><span>🎸 Garagen-Band</span><span class="timer"></span></div>
    <p class="bd-song">Heute auf der Bühne: „${escapeHtml(s.title)}“ · ${s.bpm} BPM</p>
    <h2>Dein Instrument</h2>
    <div class="bd-insts">
      ${BAND_INSTS.map((k) => {
        const i = BAND_INFO[k];
        const b = bandBonus(k);
        return `<button class="secondary bd-i" data-i="${k}"><span class="bd-ic">${i.icon}</span><span class="bd-n">${escapeHtml(i.name)}</span><span class="bd-st">${bandStars(k)}${b ? ` <small>+${b}%</small>` : ''}</span><span class="bd-d">${escapeHtml(i.desc)}</span><span class="bd-c"></span></button>`;
      }).join('')}
    </div>
    <button class="bd-ok">Bereit!</button>
    <p class="bd-hint">★ leicht · ★★★ schwer (Bonus in der Wertung). ${tvHint('Ton am TV aufdrehen!', '🔊 Handy laut: Jedes Handy spielt mit, deins am lautesten.')}</p>
  `);
  // Handy-Modus: jeder Tipp hier schaltet den Ton fürs Handy frei (der Song startet gleich ohne weiteren Tipp)
  if (handyMode()) root.addEventListener('click', tonAn);
  root.querySelectorAll<HTMLButtonElement>('.bd-i').forEach((b) =>
    b.addEventListener('click', () => {
      const cur = st();
      const inst = b.dataset.i as BandInst;
      if (!cur || cur.players[store.playerId!]?.inst === inst) return;
      if (b.classList.contains('full')) return haptic('bad');
      haptic('tick');
      send('inst', { inst });
    }),
  );
  q<HTMLButtonElement>(root, '.bd-ok').addEventListener('click', () => {
    haptic('tap');
    send('ready');
  });
  app.append(root);
  return () => {
    const cur = st();
    if (!cur) return;
    q(root, '.timer').textContent = timerText();
    const mine = cur.players[store.playerId!]?.inst;
    root.querySelectorAll<HTMLButtonElement>('.bd-i').forEach((b) => {
      const k = b.dataset.i as BandInst;
      const n = cur.order.filter((id) => cur.players[id].inst === k).length;
      const full = k !== mine && n >= cur.cap;
      b.classList.toggle('on', k === mine);
      b.classList.toggle('full', full);
      q(b, '.bd-c').textContent = full ? 'voll' : `${n}/${cur.cap}`;
    });
  };
}

function buildReady() {
  const root = el(`
    <div class="top-row"><span>🎸 Garagen-Band</span><span class="timer"></span></div>
    <div class="center">
      <h2 class="bd-mine"></h2>
      <p>Bereit! Gleich zählt die Band ein – Noten fallen von oben, tippe sie an der Linie.</p>
      <div class="bd-band"></div>
    </div>
  `);
  // Handy-Modus nach Neuladen: Ton ist noch gesperrt → großer Knopf (verschwindet, sobald der Ton läuft)
  const knopf = handyMode() ? tonKnopf(true) : null;
  if (knopf) q(root, '.center').append(knopf.el);
  app.append(root);
  return () => {
    const cur = st();
    if (!cur) return;
    knopf?.update();
    q(root, '.timer').textContent = timerText();
    const mine = cur.players[store.playerId!];
    if (mine) q(root, '.bd-mine').textContent = `${BAND_INFO[mine.inst].icon} ${BAND_INFO[mine.inst].name} ${bandStars(mine.inst)}`;
    q(root, '.bd-band').innerHTML = cur.order
      .map((id) => {
        const p = cur.players[id];
        return `<span class="${p.ready ? 'ok' : ''}">${BAND_INFO[p.inst].icon} ${escapeHtml(nameOf(id).replace(/^Bot\s+/, ''))}${p.ready ? ' ✓' : ' …'}</span>`;
      })
      .join('');
  };
}

// ------------------------------------------------------------------ Spielen

interface Hold {
  i: number;
  pointer: string;
}

function buildPlay(s: BandState, inst: BandInst) {
  const song = bandSong(s.song);
  if (!song) return message('Song fehlt', 'Seite neu laden.')();
  const info = BAND_INFO[inst];
  const notes: BandNote[] = bandChart(song, inst);
  const lanes = info.laneNames.length;
  const beatMs = bandBeatMs(song);
  const startAt = s.startAt;
  /** 0 offen, 1 Kopf getroffen (Halten läuft), 2 erledigt */
  const judged = new Uint8Array(notes.length);
  const songNow = (at = performance.now()) => at - toLocalPerf(startAt);
  /** Zeitpunkt der Berührung selbst (nicht erst, wenn der Handler drankommt – ein Bild Ruckeln wären 16 ms) */
  const when = (e: Event) => (Math.abs(e.timeStamp - performance.now()) < 500 ? e.timeStamp : performance.now());

  // Neu aufgebaut mitten im Song (WLAN-Aussetzer): Vergangenes zählt der Server ohnehin als verpasst
  const t0 = songNow();
  notes.forEach((n, i) => {
    if (n.t + BAND.GOOD_MS + 30 < t0) judged[i] = 2;
  });

  const root = el(`
    <div class="bd-top"><span class="bd-me">${info.icon} ${escapeHtml(info.name)}</span><span class="bd-combo"></span><span class="bd-pct"></span></div>
    <div class="bd-stage"><canvas></canvas></div>
    <div class="bd-btns n${lanes}">
      ${info.laneNames.map((name, l) => `<button class="bd-lane l${l}" data-l="${l}">${escapeHtml(name)}</button>`).join('')}
    </div>
  `);
  const stage = q(root, '.bd-stage');
  const canvas = q<HTMLCanvasElement>(root, 'canvas');
  const comboEl = q(root, '.bd-combo');
  const pctEl = q(root, '.bd-pct');
  const btns = [...root.querySelectorAll<HTMLButtonElement>('.bd-lane')];
  app.append(root);
  // Handy-Modus: Song am Handy (startet auch erst mitten im Song, sobald ein Tipp den Ton freischaltet) + Lautsprecher-Knopf
  const ton = handyMode() ? bandKlang(s, inst, () => canvas.isConnected) : null;
  const knopf = ton ? tonKnopf() : null;
  if (knopf) q(root, '.bd-top').append(knopf.el);
  if (ton) root.addEventListener('pointerup', () => !tonBereit() && tonAn());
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

  // ---------------------------------------------------------------- Bewertung

  /**
   * Selbst-Kalibrierung: Median der letzten Abweichungen (Tipp − Note) verschiebt das Bewertungsfenster.
   * Gleicht Touch-Verzögerung und einen hinterherhinkenden TV-Ton aus (wer nach Gehör spielt, tippt konstant
   * später). Die fallenden Noten bleiben, wo sie sind – sonst liefe die Korrektur bei Augen-Spielern davon.
   */
  const deltas: number[] = [];
  let bias = 0;
  const learn = (d: number) => {
    deltas.push(d);
    if (deltas.length > 12) deltas.shift();
    const sorted = [...deltas].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    bias = Math.max(BAND.BIAS_MIN, Math.min(BAND.BIAS_MAX, med)) * Math.min(1, deltas.length / 6);
  };

  let combo = 0;
  let score = 0;
  let max = 0;
  const holds = new Map<number, Hold>();
  const flash = new Float64Array(lanes);
  let fb = { text: '', color: '#fff', at: -1e9, lane: 0 };
  const feedback = (text: string, color: string, lane: number) => (fb = { text, color, at: performance.now(), lane });

  const judge = (i: number, qv: 0 | 1 | 2, lane: number, early = false) => {
    const n = notes[i];
    judged[i] = qv > 0 && n.len ? 1 : 2;
    max += 2 + (n.len ? 1 : 0);
    score += qv;
    combo = qv > 0 ? combo + 1 : 0;
    send('hit', { i, q: qv });
    if (qv === 2) feedback('PERFEKT!', '#ffd25e', lane);
    else if (qv === 1) feedback('GUT', '#9ad65a', lane);
    else feedback(early ? 'ZU FRÜH' : 'DANEBEN', '#ff8a7a', lane);
  };

  const tap = (lane: number, pointer: string, at = performance.now()) => {
    const now = songNow(at);
    flash[lane] = performance.now();
    haptic('tick');
    // Nächste offene Note dieser Bahn (Fenster um die kalibrierte Zeit)
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (judged[i] || n.lane !== lane) continue;
      const d = now - (n.t + bias);
      if (d > BAND.GOOD_MS + 30) continue;
      if (d < -BAND.EARLY_MS) break;
      if (Math.abs(d) < Math.abs(bestD)) (best = i), (bestD = d);
    }
    if (best < 0) return;
    if (Math.abs(bestD) <= BAND.GOOD_MS) {
      learn(now - notes[best].t);
      judge(best, Math.abs(bestD) <= BAND.PERFECT_MS ? 2 : 1, lane);
      if (notes[best].len) holds.set(lane, { i: best, pointer });
    } else if (bestD < 0) judge(best, 0, lane, true); // zu früh: Note ist verbraucht (Dauertippen lohnt nicht)
  };

  const endHold = (lane: number, ok: boolean) => {
    const h = holds.get(lane);
    if (!h) return;
    holds.delete(lane);
    judged[h.i] = 2;
    if (ok) {
      score += 1;
      feedback('GEHALTEN!', '#ffd25e', lane);
    } else feedback('LOSGELASSEN', '#ff8a7a', lane);
    send('hold', { i: h.i, ok });
  };

  const release = (pointer: string, at = performance.now()) => {
    const now = songNow(at);
    for (const [lane, h] of [...holds]) {
      if (h.pointer !== pointer) continue;
      const n = notes[h.i];
      endHold(lane, now >= n.t + bias + n.len! - BAND.HOLD_TOL_MS);
    }
  };

  // ---------------------------------------------------------------- Eingabe: Knöpfe, Bahnen im Bild, Tastatur

  /** Finger festhalten, damit das Loslassen (Halte-Noten) auch neben dem Knopf ankommt */
  const capture = (target: Element, id: number) => {
    try {
      target.setPointerCapture(id);
    } catch {
      /* kein aktiver Zeiger (z. B. synthetische Events) – egal */
    }
  };

  btns.forEach((b, lane) => {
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
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const KEYS: Record<number, string[][]> = {
    1: [[' ', 'j', 'f', 'ArrowDown']],
    2: [['f', 'ArrowLeft', '1'], ['j', 'ArrowRight', '2']],
    3: [['f', 'ArrowLeft', '1'], ['j', 'ArrowDown', '2'], ['k', 'ArrowRight', '3']],
  };
  const laneOfKey = (k: string) => KEYS[lanes].findIndex((ks) => ks.includes(k.length === 1 ? k.toLowerCase() : k));
  const onKey = (e: KeyboardEvent) => {
    if (!canvas.isConnected) return cleanup();
    const lane = laneOfKey(e.key);
    if (lane < 0) return;
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) tap(lane, `k${lane}`, when(e));
    if (e.type === 'keyup') release(`k${lane}`, when(e));
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  const cleanup = () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    window.removeEventListener('resize', fit);
  };

  // ---------------------------------------------------------------- Zeichnen

  const laneColor = (l: number) => (lanes === 1 ? ONE_LANE : LANE_COLORS[l]);
  const laneDark = (l: number) => (lanes === 1 ? ONE_DARK : LANE_DARK[l]);

  const frame = () => {
    if (!canvas.isConnected) return cleanup();
    const now = songNow();
    // Verpasste Noten und fertig gehaltene Halte-Noten
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.t - now > 4000) break;
      if (judged[i] === 0 && now - (n.t + bias) > BAND.GOOD_MS + 30) judge(i, 0, n.lane);
    }
    for (const [lane, h] of [...holds]) {
      const n = notes[h.i];
      if (now >= n.t + bias + n.len!) endHold(lane, true);
    }

    const laneW = W / lanes;
    const hitY = H - 34;
    const topY = 6;
    const yOf = (t: number) => hitY - ((t - now) / BAND.FALL_MS) * (hitY - topY);
    g.fillStyle = '#1f1a28';
    g.fillRect(0, 0, W, H);
    for (let l = 0; l < lanes; l++) {
      g.fillStyle = l % 2 ? '#29222f' : '#241e2b';
      g.fillRect(l * laneW, 0, laneW, H);
      const fl = Math.max(0, 1 - (performance.now() - flash[l]) / 160);
      if (fl > 0) {
        g.fillStyle = `rgba(255,255,255,${0.12 * fl})`;
        g.fillRect(l * laneW, 0, laneW, H);
      }
    }
    // Taktlinien (jeder Schlag dezent, jeder Takt heller)
    const firstBeat = Math.floor((now - 300) / beatMs);
    for (let b = firstBeat; b < firstBeat + Math.ceil(BAND.FALL_MS / beatMs) + 2; b++) {
      const y = yOf(b * beatMs);
      if (y < 0 || y > hitY) continue;
      g.fillStyle = b % 4 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)';
      g.fillRect(0, Math.round(y), W, b % 4 === 0 ? 2 : 1);
    }
    // Trefferlinie mit Pads
    g.fillStyle = '#ffd25e';
    g.fillRect(0, hitY - 1, W, 3);
    for (let l = 0; l < lanes; l++) {
      const cx = l * laneW + laneW / 2;
      const held = [...holds.keys()].includes(l);
      g.strokeStyle = held ? '#fff6dc' : laneColor(l);
      g.lineWidth = 3;
      g.strokeRect(Math.round(cx - laneW * 0.36), hitY - 10, Math.round(laneW * 0.72), 20);
    }
    // Noten (Halte-Noten mit Schweif)
    const nw = Math.min(64, laneW * 0.66);
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.t - now > BAND.FALL_MS + 200) break;
      const active = judged[i] === 1;
      if (judged[i] === 2) continue;
      const cx = n.lane * laneW + laneW / 2;
      const y = active ? hitY : yOf(n.t);
      if (n.len) {
        const yEnd = yOf(n.t + n.len);
        if (yEnd < H) {
          g.fillStyle = laneDark(n.lane);
          g.fillRect(Math.round(cx - 7), Math.round(Math.max(topY, yEnd)), 14, Math.round(y - Math.max(topY, yEnd)));
          g.fillStyle = active ? '#fff6dc' : laneColor(n.lane);
          g.fillRect(Math.round(cx - 4), Math.round(Math.max(topY, yEnd)), 8, Math.round(y - Math.max(topY, yEnd)));
        }
      }
      if (y < -20 || y > H + 20) continue;
      g.fillStyle = '#120f17';
      g.fillRect(Math.round(cx - nw / 2 - 2), Math.round(y - 9), Math.round(nw + 4), 18);
      g.fillStyle = active ? '#fff6dc' : laneColor(n.lane);
      g.fillRect(Math.round(cx - nw / 2), Math.round(y - 7), Math.round(nw), 14);
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(Math.round(cx - nw / 2), Math.round(y - 7), Math.round(nw), 3);
    }
    // Einzähler
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (now < 0) {
      const left = Math.ceil(-now / beatMs);
      g.fillStyle = '#fff4d6';
      g.font = '32px "Press Start 2P", monospace';
      if (left <= BAND.COUNT_IN) g.fillText(String(left), W / 2, H * 0.4);
      g.font = '8px "Press Start 2P", monospace';
      g.fillText(left <= BAND.COUNT_IN ? 'Die Band zählt ein …' : 'Gleich geht’s los!', W / 2, H * 0.4 + 34);
    }
    // Rückmeldung
    const age = performance.now() - fb.at;
    if (age < 650) {
      g.globalAlpha = Math.max(0, 1 - age / 650);
      g.fillStyle = fb.color;
      g.font = '10px "Press Start 2P", monospace';
      const fx = lanes === 1 ? W / 2 : Math.max(48, Math.min(W - 48, fb.lane * laneW + laneW / 2));
      g.fillText(fb.text, fx, hitY - 28 - age / 40);
      g.globalAlpha = 1;
    }
    comboEl.textContent = combo >= 3 ? `x${combo}` : '';
    pctEl.textContent = max ? `${Math.round((score / max) * 100)}%` : '';
    if (ton) {
      const cur = st();
      if (cur) ton.mix(cur);
      knopf!.update();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return null;
}

// ------------------------------------------------------------------ Handy-Modus: Ton am Handy

const PARTS: BandPart[] = ['lead', 'bass', 'harmony', 'kick', 'snare', 'hat'];
/**
 * Mischung am Handy: die eigene Spur voll, die übrige Band leiser – am Tisch hört man jedes Instrument aus „seinem“
 * Handy, allein trotzdem den ganzen Song.
 */
const HANDY_MIX = { own: 1, rest: 0.4 };

/**
 * Song der Band am Handy (Handy-Modus): wie `BandScene.startAudio()` am TV – Einzähler-Klicks, dann der Song ab Takt 1
 * zur Serverzeit `startAt`, jede Spur über Filter + Gain, damit Patzer sie leiser/dumpfer machen (`mix`, wie
 * `BandScene.dampen()`; die eigene Spur folgt der eigenen Form, die anderen der Form ihrer Musiker).
 */
function bandKlang(s: BandState, inst: BandInst, alive: () => boolean) {
  const song = bandSong(s.song)!;
  let parts: Record<BandPart, { gain: GainNode; filter: BiquadFilterNode }> | null = null;
  let formKey = '';
  const level = (i: BandInst) => (i === inst ? HANDY_MIX.own : HANDY_MIX.rest);
  const klang = new HandyKlang(alive, ({ synth, uhr, out }) => {
    const ctx = synth.ctx;
    const step = bandStepMs(song) / 1000;
    const beat = bandBeatMs(song) / 1000;
    const start = uhr.perfToAudio(toLocalPerf(s.startAt));
    const from = start > ctx.currentTime + 0.05 ? 0 : Math.ceil((ctx.currentTime + 0.12 - start) / step);
    if (from >= song.bars * 16) return null;
    const ps = Object.fromEntries(
      PARTS.map((part) => {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 18000;
        filter.Q.value = 0.7;
        const gain = ctx.createGain();
        gain.gain.value = level(BAND_INSTS.find((i) => BAND_INFO[i].parts.includes(part)) ?? inst);
        filter.connect(gain).connect(out);
        return [part, { gain, filter }];
      }),
    ) as Record<BandPart, { gain: GainNode; filter: BiquadFilterNode }>;
    parts = ps;
    formKey = '';
    const nodes = Object.fromEntries(PARTS.map((p) => [p, ps[p].filter]));
    const player = new SongPlayer(synth);
    if (!from) {
      // Einzähler: vier Stick-Klicks vor Takt 1 (wie am TV)
      for (let k = BAND.COUNT_IN; k >= 1; k--) {
        const t = start - k * beat;
        if (t > ctx.currentTime) synth.tone(midiHz(k === BAND.COUNT_IN ? 91 : 86), t, 0.05, 'square', 0.07, out);
      }
      player.play(song, { loop: false, startAt: start, out: nodes });
    } else player.play(song, { loop: false, from, startAt: start + from * step, out: nodes });
    return player;
  });
  const mix = (cur: BandState) => {
    if (!parts || !klang.spielt) return;
    const forms = new Map<BandInst, number[]>();
    for (const id of cur.order) {
      if (id === store.playerId) continue;
      const p = cur.players[id];
      forms.set(p.inst, [...(forms.get(p.inst) ?? []), p.form]);
    }
    const mine = cur.players[store.playerId!]?.form ?? 1;
    const key = JSON.stringify([mine, [...forms]]);
    if (key === formKey) return;
    formKey = key;
    const t = parts.lead.gain.context.currentTime;
    for (const i of BAND_INSTS) {
      const list = forms.get(i);
      const f = i === inst ? mine : list?.length ? list.reduce((x, y) => x + y, 0) / list.length : 1;
      for (const part of BAND_INFO[i].parts) {
        parts[part].gain.gain.setTargetAtTime(level(i) * (0.3 + 0.7 * f), t, 0.12);
        parts[part].filter.frequency.setTargetAtTime(400 * Math.pow(45, f), t, 0.12);
      }
    }
  };
  return { klang, mix };
}

/** Handy-Modus: Stand der Band am Handy statt „schau auf den TV“ – Zuschauer live, am Ende die Wertung aller */
function buildStand(over: boolean) {
  const root = el(`
    <div class="center bd-end">
      <h2>${over ? 'Applaus!' : '🎸 Die Band spielt'}</h2>
      <p class="bd-sum"></p>
    </div>
  `);
  const stand = standingsPanel();
  q(root, '.bd-end').append(stand.root);
  app.append(root);
  return () => {
    const cur = st();
    const song = cur && bandSong(cur.song);
    if (!cur || !song) return;
    q(root, '.bd-sum').textContent = cur.sub === 'pick' ? `„${cur.title}“` : `🎯 ${cur.bandAcc} % · 🔥 ${cur.bestGroove} Takte Groove`;
    // Wie die Wertung des Servers: Anteil an den möglichen Punkten der Spur (+ Bonus für schwere Instrumente)
    const pct = (id: string) => {
      const p = cur.players[id];
      const max = over ? bandMaxScore(bandChart(song, p.inst)) : p.judged;
      return max ? Math.round((p.score / max) * 100) : 0;
    };
    const rows: (StandRow & { v: number })[] = cur.order.map((id) => {
      const p = cur.players[id];
      const b = pct(id) > 0 ? bandBonus(p.inst) : 0;
      return { id, v: pct(id) + b, text: `${BAND_INFO[p.inst].icon} ${pct(id)}%${b ? ` +${b}` : ''}` };
    });
    stand.update(rows.sort((a, b) => b.v - a.v).map(({ id, text }) => ({ id, text })));
  };
}

// ------------------------------------------------------------------ Stil (eigenes <style>, damit style.css unberührt bleibt)

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
}

const CSS = `
/* Proberaum in der Garage: Betongrau mit Eierkarton-Muster, Akzente Magenta/Lila/Gelb wie am TV */
#app:has(.bd-insts), #app:has(.bd-band), #app:has(.bd-stage) {
  background-color: #35313d;
  background-image:
    radial-gradient(circle at 50% 50%, rgba(18, 14, 24, 0.32) 0 2px, transparent 3px),
    radial-gradient(circle at 0 0, rgba(255, 255, 255, 0.06) 0 1px, transparent 2px);
  background-size: 9px 9px, 9px 9px;
  box-shadow: 0 0 0 2px var(--outline), inset 0 0 0 3px #57505f, inset 0 0 0 5px #1d1a24, 0 6px 0 2px rgba(0, 0, 0, 0.25);
}
#app:has(.bd-insts) .top-row, #app:has(.bd-band) .top-row { color: #c9bfd8; }
#app:has(.bd-insts) h2, #app:has(.bd-band) h2 { color: #fff1b0; }
#app:has(.bd-band) p { color: #c9bfd8; }
.bd-song { font-size: 9px; line-height: 1.6; margin: 0; color: #e7dff0; }
.bd-hint { font-size: 8px; line-height: 1.6; margin: 0; color: #b5aac6; }
.bd-insts { display: flex; flex-direction: column; gap: 7px; }
.bd-i { display: grid; grid-template-columns: 32px 1fr auto; grid-template-areas: "ic n st" "ic d c"; align-items: center; column-gap: 8px; row-gap: 2px; text-align: left; padding: 7px 10px; }
.bd-insts .bd-i {
  background: #4a4454; color: #f2ecf8; border-color: #1d1a24;
  box-shadow: inset 0 3px 0 #5e5769, inset 0 -3px 0 #3a3543, 0 3px 0 #1d1a24;
}
.bd-insts .bd-i.on { background: #6b2a66; border-color: #ffd25e; box-shadow: inset 0 3px 0 #8a3d84, inset 0 -3px 0 #4a1b48, 0 0 0 2px #d6378e, 0 3px 0 #1d1a24; }
.bd-i.full { opacity: 0.45; }
.bd-ic { grid-area: ic; font-size: 22px; text-align: center; }
.bd-n { grid-area: n; font-size: 11px; }
.bd-st { grid-area: st; font-size: 10px; color: #ffd25e; white-space: nowrap; }
.bd-st small { font-size: 7px; color: #c9bfd8; }
.bd-d { grid-area: d; font-size: 7px; color: #c9bfd8; line-height: 1.5; }
.bd-c { grid-area: c; font-size: 8px; color: #c9bfd8; text-align: right; }
.bd-ok {
  font-size: 14px; padding: 16px 8px; background: #ffd25e; color: #241e2b; text-shadow: 0 1px 0 #fff1b0; border-color: #1d1a24;
  box-shadow: inset 0 4px 0 #fff1b0, inset 0 -6px 0 #c99a22, 0 3px 0 #1d1a24;
}
.bd-ok:active { box-shadow: inset 0 3px 0 #c99a22, 0 1px 0 #1d1a24; }
.bd-mine { font-size: 13px; }
.bd-band { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; }
.bd-band span { font-size: 8px; padding: 5px 6px; background: #4a4454; border: 2px solid #6e6480; color: #b5aac6; }
.bd-band span.ok { color: #f2ecf8; border-color: #ffd25e; }
.bd-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 10px; margin-bottom: -6px; color: #f2ecf8; }
.bd-combo { color: #ff6fbf; }
.bd-pct { color: #c9bfd8; min-width: 4ch; text-align: right; }
.bd-stage { flex: 1; min-height: 220px; position: relative; border: 3px solid #120f17; background: #1f1a28; box-shadow: 0 0 0 2px #57505f; }
.bd-stage canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; touch-action: none; image-rendering: pixelated; }
.bd-btns { display: grid; gap: 8px; }
.bd-btns.n1 { grid-template-columns: 1fr; }
.bd-btns.n2 { grid-template-columns: 1fr 1fr; }
.bd-btns.n3 { grid-template-columns: 1fr 1fr 1fr; }
.bd-lane { min-height: calc(15 * var(--vh)); font-size: 11px; padding: 8px 2px; touch-action: none; border-color: #120f17; }
.bd-btns.n3 .bd-lane { font-size: 9px; }
.bd-lane.l0 { background: #e46e98; box-shadow: inset 0 3px 0 #f59ab9, inset 0 -5px 0 #b0306a, 0 3px 0 #120f17; }
.bd-lane.l1 { background: #f0b13a; box-shadow: inset 0 3px 0 #ffd27a, inset 0 -5px 0 #c08316, 0 3px 0 #120f17; }
.bd-lane.l2 { background: #4fb3e8; box-shadow: inset 0 3px 0 #8fd2f5, inset 0 -5px 0 #2d7fb8, 0 3px 0 #120f17; }
.bd-btns.n1 .bd-lane { background: #7cc04a; box-shadow: inset 0 3px 0 #a6dd7a, inset 0 -5px 0 #4a8a2c, 0 3px 0 #120f17; }
.bd-lane.down { transform: translateY(2px); filter: brightness(1.15); }
`;
