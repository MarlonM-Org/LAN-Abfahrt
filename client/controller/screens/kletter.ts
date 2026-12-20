import { type KletterPhone, type KletterPrivate, klMap, klTime } from '../../../shared/kletter';
import { onInputReset, stickZone } from '../stick';
import { haptic } from '../haptic';
import { type Screen, app, avatarCanvas, el, me, message, nameOf, q, secondsLeft, send, store, tvBild } from '../core';

/**
 * Gipfelsturm am Handy (quer, gemeinsames Querlayout `.lx`):
 *   links  – schwebender Stick (`stickZone`): laufen; an Leitern hoch/runter
 *   Mitte  – eigene Höhe als kleiner Turm, Platz, Hinweis (Hechtsprung frei, benommen, Wiedereinstieg)
 *   rechts – großer SPRUNG-Knopf: gehalten = höher, in der Luft nochmal drücken = Hechtsprung nach vorn
 * Eigene Werte (Höhe, Platz, Fähnchen, Hechtsprung frei …) kommen per `private` – nur bei Änderung.
 * Oben angekommen bzw. vorbei: Zuschauer-Screen (`kl-over`) mit Zuschauer-Leiste (Höhen der Spitze, Emotes).
 */
const mine = (): KletterPrivate | null => (store.priv?.kind === 'kletter' ? store.priv.state : null);
const cur = (): KletterPhone | null => (store.state?.mini?.kind === 'kletter' ? store.state.mini.state : null);
const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function pickKletter(s: KletterPhone): Screen {
  const id = store.playerId!;
  const p = mine();
  // Nicht im Rennen (kam später dazu): eigene Werte gibt es dann keine
  if (!p || (store.state?.inGame && !store.state.inGame.includes(id))) return ['spectate', message('Du schaust zu', tvBild('Gipfelsturm läuft – schau auf den Fernseher!'))];
  const done = p?.done ?? 0;
  if (!s.practice && (done > 0 || s.sub === 'over')) {
    const title = done === 1 ? '🏆 Erster oben!' : done > 1 ? `🏁 Platz ${done}` : 'Zeit um!';
    const sub = done > 0 ? tvBild(`⏱ ${klTime(p?.ms ?? 0)} · Schau auf den Fernseher!`) : tvBild(`⬆ ${p?.best ?? 0} m · Schau auf den Fernseher!`);
    return [`kl-over-${done}`, () => {
      haptic(done === 1 ? 'win' : done > 1 ? [40, 40, 80] : 'tap');
      return message(title, sub)();
    }];
  }
  return ['kl-play', buildPad];
}

function buildPad() {
  const s0 = cur();
  const map = klMap(s0?.map);
  const root = el(`
    <div class="lx kl-lx kl-${map.id}">
      <div class="lx-head">
        <span class="kl-av"></span>
        <span class="lx-tag kl-m">⬆ 0 m</span>
        <span class="kl-cp">🚩 0</span>
        <span class="grow kl-map">${map.icon} ${map.name}</span>
        <span class="timer kl-clock"></span>
      </div>
      <div class="lx-left kl-stick"><span class="st-label">LAUFEN · ▲▼ = Leiter</span></div>
      <div class="lx-mid kl-mid">
        <div class="kl-row">
          <div class="kl-tower"><i class="kl-top">🏁</i><i class="kl-me"></i></div>
          <div class="kl-info">
            <div class="kl-place">–</div>
            <div class="kl-msg"></div>
          </div>
        </div>
      </div>
      <div class="lx-right kl-pad">
        <button class="big-btn kl-jump"><b>⤴</b>SPRUNG<small class="kl-dive">2× = 🤸 HECHT</small></button>
      </div>
    </div>
  `);
  const look = me()?.look;
  if (look) q(root, '.kl-av').append(avatarCanvas(1, look));
  app.append(root);

  stickZone(q(root, '.kl-stick'), (x, y) => send('stick', { x, y }), { radius: 44 });
  // SPRUNG: drücken = springen (in der Luft = Hechtsprung), loslassen = kleiner Sprung
  const btn = q<HTMLButtonElement>(root, '.kl-jump');
  let pointer: number | null = null;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    pointer = e.pointerId;
    btn.classList.add('held');
    send('jump', { down: true });
    haptic(mine()?.dive ? 18 : 10);
  });
  const release = () => {
    if (pointer === null) return;
    pointer = null;
    btn.classList.remove('held');
    send('jump', { down: false });
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === pointer) release();
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  onInputReset(root, release);

  const lx = q(root, '.kl-lx');
  const mEl = q(root, '.kl-m');
  const cpEl = q(root, '.kl-cp');
  const clock = q(root, '.kl-clock');
  const place = q(root, '.kl-place');
  const msg = q(root, '.kl-msg');
  const meDot = q(root, '.kl-me');
  let hits = mine()?.hits ?? 0;
  let falls = mine()?.falls ?? 0;
  let cp = mine()?.cp ?? 0;
  let flashUntil = 0;
  let wasDone = false;
  const flash = (text: string, ms = 1400) => {
    msg.textContent = text;
    flashUntil = performance.now() + ms;
  };
  return () => {
    const st = cur();
    const p = mine();
    if (!st || !p) return;
    const now = performance.now();
    mEl.textContent = `⬆ ${p.m} m`;
    cpEl.textContent = `🚩 ${p.cp}/${p.cps}`;
    clock.textContent = st.practice ? 'Aufwärmen' : st.sub === 'countdown' ? `Start ${Math.max(1, secondsLeft())}` : `${st.final ? '🏁 ' : ''}${fmtClock(secondsLeft())}`;
    clock.classList.toggle('final', st.final);
    // Turm: eigene Höhe (beste gestrichelt wäre zu viel – nur die aktuelle)
    meDot.style.bottom = `${Math.max(0, Math.min(100, (p.m / Math.max(1, p.top)) * 100))}%`;
    place.textContent = st.practice ? (p.done ? '🏁 Oben!' : '🧗 Übung') : p.done ? `🏁 ${p.done}.` : `Platz ${p.place}`;
    lx.classList.toggle('dive', p.dive);
    lx.classList.toggle('stun', p.stun);
    lx.classList.toggle('respawn', p.respawn);
    if (p.hits > hits) {
      haptic('hit');
      flash('💫 Autsch!', 900);
    }
    hits = p.hits;
    if (p.falls > falls) {
      haptic([30, 30, 60]);
      flash('🚩 Weiter am Fähnchen!');
    }
    falls = p.falls;
    if (p.cp > cp && !p.respawn) {
      haptic([20, 20, 20]);
      flash(`🚩 Fähnchen ${p.cp}!`, 1000);
    }
    cp = p.cp;
    if (p.done && !wasDone) {
      haptic('win');
      flash(st.practice ? '🏁 Oben! Gleich nochmal …' : '🏁 Geschafft!', 2000);
    }
    wasDone = !!p.done;
    if (now < flashUntil) return;
    let text: string;
    if (st.sub === 'countdown') text = 'Gleich geht’s los …';
    else if (p.respawn) text = '🚩 Weiter am Fähnchen!';
    else if (p.stun) text = '💫';
    else if (p.dive) text = 'Nochmal SPRUNG = 🤸 Hechtsprung!';
    else if (st.final) text = st.first ? `🏁 ${nameOf(st.first).replace(/^Bot\s+/, '')} ist oben – schnell!` : '🏁 Endspurt!'; else text = Math.floor(Date.now() / 5000) % 2 ? 'Länger halten = höher' : 'In der Luft nochmal = 🤸 Hecht';
    if (msg.textContent !== text) msg.textContent = text;
  };
}
