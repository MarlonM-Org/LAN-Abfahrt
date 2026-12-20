import {
  DRACHE_CMD_TEXT,
  DRACHE_GRADE_COLOR,
  DRACHE_GRADE_TEXT,
  type DracheBeat,
  type DracheGrade,
  type DracheState,
  PaddelErkennung,
  PaddelTipp,
  drClock,
  drGrade,
  drNearest,
  drPeriod,
  drSeconds,
} from '../../../shared/drache';
import { TEAM_INFO } from '../../../shared/flunky';
import type { Team } from '../../../shared/types';
import { type Screen, app, el, handyMode, q, send, store, toast, tvHint } from '../core';
import { enableMotion, motionSupport, onMotion } from '../motion';
import { haptic } from '../haptic';
import { unlockAudio } from '../audio';
import { toLocalPerf, toServerMs } from '../../timesync';

/**
 * Drachenboot am Handy (hochkant): Mit Bewegungssensor wird das Handy zum Paddel – im Takt der Trommel kräftig
 * nach hinten durchziehen (`PaddelErkennung` aus shared/drache.ts erkennt den Zug, das Zurückholen zählt nicht).
 * Ohne Sensor (kein HTTPS, keine Erlaubnis, keine Daten): großes PADDELN-Feld im Takt antippen.
 * Oben die Trommel von oben: ein Ring läuft auf den Rand zu und trifft ihn genau zum Schlag (Serverzeit + Versatz,
 * also gleichzeitig mit dem Ton am TV), dazu sofortige Rückmeldung PERFEKT/GUT/…, Sync-Balken des Teams und
 * die Kommandos des Trommlers. Gesendet wird nur `stroke` mit Zeitstempel (Serverzeit) – gewertet wird am Server.
 */

type Mode = 'motion' | 'touch';

/** Bleibt über Rennen erhalten (die Sensor-Erlaubnis gilt bis zum Neuladen) */
let mode: Mode | null = null;

const cur = (): DracheState | null => (store.state?.mini?.kind === 'drache' ? store.state.mini.state : null);
const rerender = () => window.dispatchEvent(new Event('kart-rerender'));

function motionPossible() {
  const s = motionSupport();
  return s === 'ok' || s === 'needs-permission';
}

export function pickDrache(s: DracheState): Screen {
  ensureStyle();
  const me = s.players[store.playerId!];
  // Handy-Modus (kein TV): Zuschauer sehen das Rennen als zwei Bahnen mit Abstand
  if (!me) return ['spectate', handyMode() ? buildRace : () => buildInfo('Du schaust zu', 'Das Drachenboot-Rennen läuft – schau auf den Fernseher!')];
  if (s.sub === 'over') return ['dr-over', () => buildOver(me.t)];
  if (!mode) {
    if (!motionPossible()) mode = 'touch';
    else return ['dr-ask', buildAsk];
  }
  return [`dr-play-${mode}`, () => buildPlay(mode!, me.t)];
}

function buildInfo(title: string, sub: string) {
  app.append(el(`<div class="dr"><div class="center"><h2>${title}</h2><p>${sub}</p></div></div>`));
  return null;
}

// ------------------------------------------------------------------ Handy-Modus: Rennen + Zielfoto

/** Ausgang wie die Zeile unter dem Zielfoto am TV (DracheScene `showEnd`) */
function finishText(st: DracheState): string {
  const w = st.winner;
  if (w === 'draw') return '🤝 Beide Boote gleichauf';
  if (!w) return '';
  const l: Team = w === 'A' ? 'B' : 'A';
  const timeUp = st.boats.A.fin === null && st.boats.B.fin === null;
  const ph = st.photo;
  const gap = ph ? Math.abs(ph.A - ph.B) : Math.abs(st.boats.A.x - st.boats.B.x);
  const m = gap < 10 ? gap.toFixed(1).replace('.', ',') : String(Math.round(gap));
  if (timeUp) return `⏱ ${TEAM_INFO[w].name} ${m} m vor ${TEAM_INFO[l].short}`;
  return ph && ph.ms >= 0 ? `📸 ${TEAM_INFO[w].name} vorn · ${drSeconds(ph.ms)}` : `🏁 ${TEAM_INFO[w].name} · ${m} m vor ${TEAM_INFO[l].short}`;
}

/** Zuschauen ohne TV: beide Boote als Bahnen (Strecke bis zum Ziel), Abstand, am Ende der Sieger */
function buildRace() {
  const lane = (t: Team) =>
    `<div class="dr-hlane"><span>${TEAM_INFO[t].dot} ${TEAM_INFO[t].short}</span><div class="dr-bar"><i class="dr-h${t}" style="background:${TEAM_INFO[t].color}"></i></div><b class="dr-hm${t}"></b></div>`;
  const root = el(`
    <div class="dr">
      <div class="center">
        <h2 class="dr-htitle">Du schaust zu</h2>
        <div class="dr-hrace">${lane('A')}${lane('B')}</div>
        <p class="dr-hgap"></p>
      </div>
    </div>
  `);
  app.append(root);
  return () => {
    const st = cur();
    if (!st) return;
    for (const t of ['A', 'B'] as Team[]) {
      const b = st.boats[t];
      const shown = st.sub === 'over' && st.photo ? st.photo[t] : b.x;
      q(root, `.dr-h${t}`).style.width = st.len ? `${Math.min(100, (100 * shown) / st.len)}%` : '0%';
      q(root, `.dr-hm${t}`).textContent = b.fin !== null ? '🏁' : `${Math.round(shown)} m`;
    }
    const gap = st.boats.A.x - st.boats.B.x;
    const lead: Team = gap >= 0 ? 'A' : 'B';
    q(root, '.dr-htitle').textContent = st.sub === 'over' ? (st.winner === 'draw' ? 'Totes Rennen!' : st.winner ? `${TEAM_INFO[st.winner].dot} ${TEAM_INFO[st.winner].name} gewinnt!` : 'Zieleinlauf …') : 'Du schaust zu';
    q(root, '.dr-hgap').textContent =
      st.sub === 'over' ? finishText(st) : st.sub === 'countdown' ? 'Gleich geht’s los …' : Math.abs(gap) < 1 ? 'GLEICHAUF' : `${TEAM_INFO[lead].name} +${Math.round(Math.abs(gap))} m`;
  };
}

// ------------------------------------------------------------------ Sensor oder Tippen?

/** Knopf, der auf iOS sicher als Nutzergeste zählt (touchend), am Rechner per Klick */
function gestureButton(btn: HTMLElement, fn: () => void) {
  let touched = false;
  btn.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    const r = btn.getBoundingClientRect();
    if (t && (t.clientX < r.left || t.clientX > r.right || t.clientY < r.top || t.clientY > r.bottom)) return;
    e.preventDefault();
    touched = true;
    fn();
  });
  btn.addEventListener('click', () => {
    if (touched) return void (touched = false);
    fn();
  });
}

function buildAsk() {
  const root = el(`
    <div class="dr dr-askbox">
      <h2>🐉 Drachenboot</h2>
      <p>Dein Handy ist das Paddel: fest in die Hand nehmen und im Takt der Trommel kräftig <b>nach hinten durchziehen</b> – alle im Boot gleichzeitig!</p>
      <button class="btn-primary dr-motion">Mit Bewegungssensor<br/>paddeln</button>
      <button class="secondary dr-touch">Lieber tippen (ohne Sensor)</button>
    </div>
  `);
  let busy = false;
  gestureButton(q(root, '.dr-motion'), async () => {
    if (busy) return;
    busy = true;
    unlockAudio();
    const ok = await enableMotion();
    if (!ok) toast('Kein Zugriff auf den Sensor – dann wird getippt!');
    mode = ok ? 'motion' : 'touch';
    busy = false;
    haptic('tap');
    rerender();
  });
  gestureButton(q(root, '.dr-touch'), () => {
    unlockAudio();
    mode = 'touch';
    haptic('tap');
    rerender();
  });
  app.append(root);
  return null;
}

// ------------------------------------------------------------------ Rennen

function buildPlay(m: Mode, team: Team) {
  const info = TEAM_INFO[team];
  const root = el(`
    <div class="dr dr-play">
      <div class="dr-top">
        <span class="dr-team team-${team}">${info.dot} ${info.name}</span>
        <span class="dr-pos"></span>
        <span class="dr-time"></span>
      </div>
      <div class="dr-cmd"></div>
      <div class="dr-drum"><canvas></canvas><div class="dr-grade"></div></div>
      <div class="dr-sync"><span>SYNC</span><div class="dr-bar"><i></i></div><span class="dr-syncv"></span></div>
      ${
        m === 'motion'
          ? `<div class="dr-sense"><b>📱 Handy wie ein Paddel durchziehen</b><small>im Takt der Trommel – alle zugleich!</small><div class="dr-meter"><i></i></div></div>
             <button class="secondary small dr-switch">Lieber tippen</button>`
          : `<button class="dr-pad"><b>PADDELN!</b><small>im Takt der Trommel tippen</small></button>
             ${motionPossible() ? '<button class="secondary small dr-switch">Mit Bewegungssensor</button>' : ''}`
      }
    </div>
  `);
  app.append(root);
  const top = q(root, '.dr-play');
  const canvas = q<HTMLCanvasElement>(root, '.dr-drum canvas');
  const gradeEl = q(root, '.dr-grade');
  const cmdEl = q(root, '.dr-cmd');
  const posEl = q(root, '.dr-pos');
  const timeEl = q(root, '.dr-time');
  const barEl = q(root, '.dr-bar i');
  const syncV = q(root, '.dr-syncv');
  const meter = root.querySelector<HTMLElement>('.dr-meter i');

  // ---- Schlag senden + sofortige Rückmeldung (Bewertung am Server, hier nur vorweg)
  const perBeat = new Map<number, number>();
  let gradeAt = 0;
  let strokeFlash = 0;
  const showGrade = (g: DracheGrade | null, text?: string) => {
    gradeAt = performance.now();
    gradeEl.textContent = text ?? (g ? DRACHE_GRADE_TEXT[g] : '');
    gradeEl.style.color = g ? DRACHE_GRADE_COLOR[g] : '#fff4d6';
    gradeEl.classList.remove('pop');
    void gradeEl.offsetWidth;
    gradeEl.classList.add('pop');
  };
  const stroke = (local: number) => {
    const st = cur();
    if (!st || st.sub === 'over') return;
    const t = Math.round(toServerMs(local));
    send('stroke', { t });
    strokeFlash = performance.now();
    const nb = drNearest(st.beats, t, st.shift);
    if (st.sub === 'countdown' || !nb || nb.beat.at < st.t0) return showGrade(null, 'Gleich geht’s los …');
    if (nb.beat.k === 'r') {
      haptic('bad');
      return showGrade('psst');
    }
    const n = (perBeat.get(nb.beat.i) ?? 0) + 1;
    perBeat.set(nb.beat.i, n);
    if (perBeat.size > 40) perBeat.delete(perBeat.keys().next().value!);
    const g: DracheGrade = n >= 3 ? 'hektisch' : drGrade(nb.err);
    if (g === 'perfekt') haptic('tick');
    else if (g === 'hektisch') haptic('bad');
    // Zweiter Schlag im selben Takt (z. B. Zurückholen) ändert die Anzeige nicht
    if (n === 2) return;
    showGrade(g);
  };

  // ---- Eingabe
  let unsub: (() => void) | null = null;
  if (m === 'motion') {
    const det = new PaddelErkennung();
    let got = false;
    unsub = onMotion((x) => {
      if (!root.isConnected) return unsub?.();
      if (x.ax || x.ay || x.az || x.rotAlpha || x.rotBeta || x.rotGamma) got = true;
      const r = det.push({ t: x.t, rot: [x.rotAlpha, x.rotBeta, x.rotGamma], acc: [x.ax, x.ay, x.az] });
      if (meter) meter.style.width = `${Math.min(100, det.level * 70)}%`;
      if (r) stroke(r.t);
    });
    window.setTimeout(() => {
      if (root.isConnected && !got && mode === 'motion') {
        toast('Keine Sensordaten – dann wird getippt!');
        mode = 'touch';
        rerender();
      }
    }, 1500);
  } else {
    const pad = q(root, '.dr-pad');
    const tipp = new PaddelTipp();
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      unlockAudio();
      if (!tipp.tap(e.timeStamp)) return;
      pad.classList.remove('hit');
      void pad.offsetWidth;
      pad.classList.add('hit');
      stroke(e.timeStamp);
    });
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  root.querySelector('.dr-switch')?.addEventListener('click', async () => {
    unsub?.();
    if (m === 'motion') mode = 'touch';
    else {
      const ok = motionSupport() === 'ok' ? true : await enableMotion();
      if (!ok) return toast('Kein Zugriff auf den Sensor');
      mode = 'motion';
    }
    rerender();
  });

  // ---- Trommel von oben: Ring läuft zum Schlag auf den Rand zu
  const ctx = canvas.getContext('2d')!;
  let size = 0;
  const fit = () => {
    // Canvas liegt absolut im Feld (beeinflusst dessen Größe nicht) – unten bleibt Platz für die Bewertung
    const r = canvas.parentElement!.getBoundingClientRect();
    const s = Math.max(100, Math.floor(Math.min(r.width - 6, r.height - 30)));
    if (s === size) return;
    size = s;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = s * dpr;
    canvas.height = s * dpr;
    canvas.style.width = `${s}px`;
    canvas.style.height = `${s}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const draw = () => {
    if (!root.isConnected) return unsub?.();
    requestAnimationFrame(draw);
    fit();
    const st = cur();
    const now = performance.now();
    const S = size;
    const c = S / 2;
    const R = S * 0.27;
    ctx.clearRect(0, 0, S, S);
    if (!st) return;
    const judged = (b: DracheBeat) => toLocalPerf(b.at + st.shift);
    // Schläge rund um jetzt
    let last: DracheBeat | null = null;
    let next: DracheBeat | null = null;
    for (const b of st.beats) {
      if (judged(b) <= now) last = b;
      else if (!next) next = b;
    }
    const rest = st.sub === 'race' && last?.k === 'r';
    const since = last && last.k !== 'r' && last.at >= st.t0 ? now - judged(last) : Infinity;
    // Trommelfell
    const hit = Math.max(0, 1 - since / 160);
    ctx.fillStyle = '#7a1e1a';
    ctx.beginPath();
    ctx.arc(c, c, R + 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b8322a';
    ctx.beginPath();
    ctx.arc(c, c, R + 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rest ? '#b8ac90' : hit > 0 ? `rgb(${255},${Math.round(240 - 20 * hit)},${Math.round(200 - 60 * hit)})` : '#ecd9a8';
    ctx.beginPath();
    ctx.arc(c, c, R * (1 + 0.04 * hit), 0, Math.PI * 2);
    ctx.fill();
    // Nieten
    ctx.fillStyle = '#ffd25e';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.fillRect(c + Math.cos(a) * (R + 3) - 1.5, c + Math.sin(a) * (R + 3) - 1.5, 3, 3);
    }
    // Ringe der nächsten Schläge (RUHE: gestrichelt blau)
    for (const b of st.beats) {
      if (b.at < st.t0 && st.sub !== 'countdown') continue;
      const dt = judged(b) - now;
      if (dt < -60 || dt > 1300) continue;
      const p = Math.max(0, dt) / drPeriod(b.k);
      const rr = R * (1 + 0.8 * p);
      ctx.lineWidth = b.k === 'f' ? 4 : 5;
      ctx.strokeStyle = b.k === 'r' ? 'rgba(127,212,255,0.8)' : b.k === 'f' ? '#f0973a' : '#ffd25e';
      ctx.setLineDash(b.k === 'r' ? [6, 6] : []);
      ctx.globalAlpha = Math.max(0, Math.min(1, 1.3 - p * 0.8)) * (dt < 0 ? 1 + dt / 60 : 1);
      ctx.beginPath();
      ctx.arc(c, c, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
    }
    // Mitte: Countdown, RUHE-Hand oder BUMM
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (st.sub === 'countdown') {
      const sec = Math.max(1, Math.ceil((toLocalPerf(st.t0) - now) / 1000));
      ctx.fillStyle = '#7a1e1a';
      ctx.font = `${Math.round(R * 0.7)}px "Press Start 2P", monospace`;
      ctx.fillText(String(sec), c, c + 2);
    } else if (rest) {
      ctx.font = `${Math.round(R * 0.8)}px sans-serif`;
      ctx.fillText('✋', c, c);
    } else if (hit > 0) {
      ctx.fillStyle = `rgba(122,30,26,${hit})`;
      ctx.font = `${Math.round(R * 0.32)}px "Press Start 2P", monospace`;
      ctx.fillText('BUMM', c, c + 2);
    }
    // Eigener Schlag: kurzer Spritzer am Rand
    const sf = Math.max(0, 1 - (now - strokeFlash) / 220);
    if (sf > 0) {
      ctx.strokeStyle = `rgba(147,211,243,${sf})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(c, c, R + 12 + (1 - sf) * 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    gradeEl.style.opacity = String(Math.max(0, 1 - (now - gradeAt - 450) / 400));
  };
  requestAnimationFrame(draw);

  // ---- Werte aus dem Zustand
  return () => {
    const st = cur();
    if (!st) return;
    const me = st.players[store.playerId!];
    const mine = st.boats[team];
    const theirs = st.boats[team === 'A' ? 'B' : 'A'];
    const gap = mine.x - theirs.x;
    posEl.textContent = st.sub !== 'race' ? '' : Math.abs(gap) < 1 ? 'GLEICHAUF' : gap > 0 ? `VORN +${Math.round(gap)} m` : `HINTEN −${Math.round(-gap)} m`;
    posEl.style.color = gap > 0 ? '#256b28' : gap < -1 ? '#a8342a' : '';
    const el2 = st.sub === 'race' ? Math.max(0, performance.now() - toLocalPerf(st.t0)) : 0;
    timeEl.textContent = st.practice ? 'Übung' : st.sub === 'race' ? drClock(el2) : '';
    barEl.style.width = `${mine.sync}%`;
    barEl.style.background = TEAM_INFO[team].color;
    syncV.textContent = `${mine.sync}%`;
    top.classList.toggle('dr-off', !!me?.off);
    // Kommando
    const c = st.cmd;
    let txt = '';
    let cls = '';
    if (c && st.sub === 'race') {
      const from = st.beats.find((b) => b.i === c.from);
      const lastNow = [...st.beats].reverse().find((b) => toLocalPerf(b.at + st.shift) <= performance.now());
      const i = lastNow?.i ?? -1;
      if (from && toLocalPerf(from.at + st.shift) > performance.now()) {
        txt = `Gleich: ${DRACHE_CMD_TEXT[c.k]}`;
        cls = 'soon';
      } else if (i >= c.from && (c.to < 0 || i <= c.to)) {
        txt = c.k === 'ruhe' ? 'RUHE! ✋ Nicht paddeln' : c.k === 'spurt' ? 'SPURT! Schneller!' : 'ENDSPURT! Alles geben!';
        cls = c.k;
      }
    }
    cmdEl.textContent = txt;
    cmdEl.className = `dr-cmd ${cls}`;
  };
}

// ------------------------------------------------------------------ Ergebnis

function buildOver(team: Team) {
  const st = cur();
  const me = st?.players[store.playerId!];
  const w = st?.winner;
  const won = w === team;
  const pct = me && me.beats ? Math.round((100 * me.hit) / me.beats) : 0;
  const title = w === 'draw' ? 'Totes Rennen!' : w ? `${TEAM_INFO[w].dot} ${TEAM_INFO[w].name} gewinnt!` : 'Zieleinlauf …';
  app.append(
    el(`
    <div class="dr dr-over">
      <div class="center">
        <h2>${title}</h2>
        <p class="dr-big">${w === 'draw' ? '🤝 Unentschieden' : won ? '🎉 Gewonnen!' : '🌊 Diesmal nicht …'}</p>
        <p>Du warst <b>${pct} %</b> im Takt.</p>
        <p class="dr-hint">${tvHint('Schau auf den Fernseher – dort gibt’s das Zielfoto!', st ? finishText(st) : '')}</p>
      </div>
    </div>`),
  );
  haptic(won ? 'win' : 'tap');
  return null;
}

// ------------------------------------------------------------------ Stil

function ensureStyle() {
  if (document.getElementById('dr-style')) return;
  const st = document.createElement('style');
  st.id = 'dr-style';
  st.textContent = `
.dr { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; user-select: none; -webkit-user-select: none; }
.dr .center { margin: auto 0; display: flex; flex-direction: column; gap: 12px; }
.dr-askbox { justify-content: center; gap: 14px; }
.dr-askbox .dr-motion { padding: 20px 10px; }
.dr-askbox p { line-height: 1.8; }
.dr-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 8px; color: var(--ink-soft); }
.dr-team { padding: 4px 6px; border: 2px solid var(--wood-darker); color: var(--ink); font-size: 8px; white-space: nowrap; }
.dr-pos { font-size: 9px; color: var(--ink); text-align: center; flex: 1; }
.dr-time { font-size: 8px; min-width: 40px; text-align: right; }
.dr-cmd { min-height: 22px; text-align: center; font-size: 10px; padding: 4px; border-radius: 3px; color: var(--ink-soft); }
.dr-cmd.soon { color: #8a4208; animation: dr-blink 0.5s steps(2) infinite; }
.dr-cmd.spurt { background: #f0973a; color: #2d1b12; }
.dr-cmd.end { background: #a8342a; color: #fff6dc; }
.dr-cmd.ruhe { background: #7fd4ff; color: #12304a; }
@keyframes dr-blink { 50% { opacity: 0.35; } }
.dr-drum { position: relative; flex: 1 1 0; min-height: 140px; background: #2a2244; border: 3px solid var(--wood-darker); border-radius: 4px; overflow: hidden; }
.dr-drum canvas { position: absolute; left: 50%; top: calc(50% - 12px); transform: translate(-50%, -50%); }
.dr-grade { position: absolute; left: 0; right: 0; bottom: 8px; text-align: center; font-size: 14px; text-shadow: 2px 2px 0 #1a1226; pointer-events: none; }
.dr-grade.pop { animation: dr-pop 0.25s ease-out; }
@keyframes dr-pop { from { transform: scale(1.5); } to { transform: scale(1); } }
.dr-sync { display: flex; align-items: center; gap: 6px; font-size: 8px; color: var(--ink-soft); }
.dr-bar { flex: 1; height: 12px; background: var(--paper-dark); border: 2px solid var(--wood-darker); }
.dr-bar i { display: block; height: 100%; width: 0; transition: width 0.25s; }
.dr-syncv { min-width: 34px; text-align: right; }
.dr-sense { display: flex; flex-direction: column; gap: 6px; text-align: center; font-size: 9px; padding: 10px; background: var(--paper-light); border: 2px solid var(--paper-dark); }
.dr-sense small { font-size: 8px; color: var(--ink-soft); }
.dr-meter { height: 8px; background: var(--paper-dark); }
.dr-meter i { display: block; height: 100%; width: 0; background: #2fb5a5; }
.dr-pad { flex: 0 0 auto; min-height: calc(30 * var(--vh)); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; touch-action: none;
  background: #b8322a; color: #fff6dc; box-shadow: inset 0 4px 0 #d8584a, inset 0 -6px 0 #7a1e1a, 0 3px 0 var(--outline); }
.dr-pad b { font-size: 20px; }
.dr-pad small { font-size: 9px; color: #ffe0c8; }
.dr-pad.hit { animation: dr-hit 0.18s ease-out; }
@keyframes dr-hit { from { transform: translateY(3px) scale(0.98); filter: brightness(1.25); } to { transform: none; filter: none; } }
.dr-off { opacity: 0.6; }
.dr-big { font-size: 14px; color: var(--ink); }
.dr-hint { font-size: 8px; }
`;
  document.head.append(st);
}
