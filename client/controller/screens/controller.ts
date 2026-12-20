import type { ArenaPhone, ArenaPrivate, SupState, TidyState } from '../../../shared/types';
import { TEAM_INFO } from '../../../shared/flunky';
import { type Screen, app, avatarCanvas, el, me, message, myColor, nameOf, q, secondsLeft, send, store, tapButton, tvBild } from '../core';
import { stickZone, localPoint } from '../stick';
import { haptic } from '../haptic';

// ------------------------------------------------------------------ Joystick

/** Fester Joystick (Mitte = Kreismitte) – nur noch für den Fallen-Parcours; alle anderen nutzen stickZone() aus stick.ts */
export function joystick(container: HTMLElement, onMove: (x: number, y: number) => void) {
  const pad = el(`<div class="stick-pad"><div class="stick-knob"></div></div>`).firstElementChild as HTMLElement;
  const knob = pad.querySelector('.stick-knob') as HTMLElement;
  container.append(pad);
  let active: number | null = null;
  let cx = 0;
  let cy = 0;
  let last = { x: 0, y: 0, t: 0 };
  const R = 60;
  const emit = (x: number, y: number, force = false) => {
    const now = performance.now();
    if (!force && now - last.t < 45 && Math.hypot(x - last.x, y - last.y) < 0.25) return;
    last = { x, y, t: now };
    onMove(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
  };
  const move = (e: PointerEvent) => {
    const p = localPoint(pad, e);
    let dx = p.x - cx;
    let dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    emit(dx / R, dy / R);
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    active = e.pointerId;
    cx = pad.clientWidth / 2;
    cy = pad.clientHeight / 2;
    move(e);
  });
  pad.addEventListener('pointermove', (e) => e.pointerId === active && move(e));
  const up = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    knob.style.transform = '';
    emit(0, 0, true);
  };
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);
  // Wenn der Finger ruhig bleibt, trotzdem regelmäßig senden (falls ein Paket verloren ging)
  const keepAlive = setInterval(() => {
    if (!pad.isConnected) return clearInterval(keepAlive);
    if (active !== null) emit(last.x, last.y, true);
  }, 300);
  return pad;
}

// ------------------------------------------------------------------ SUP

export function pickSup(s: SupState): Screen {
  const id = store.playerId!;
  const b = s.boards.find((bb) => bb.left === id || bb.right === id);
  if (!b) return ['spectate', message('Du schaust zu')];
  if (s.sub === 'countdown') {
    const role = b.left === b.right ? 'Du paddelst allein – beide Seiten!' : b.left === id ? `Du paddelst LINKS, ${nameOf(b.right)} rechts.` : `Du paddelst RECHTS, ${nameOf(b.left)} links.`;
    return ['sup-count', message('Gleich geht’s los!', `${role}\n🛶 links paddeln → Kurve nach rechts · ⚖️ gleichmäßig, sonst 💦`)];
  }
  if (s.sub === 'over') return ['sup-over', message(b.finished ? 'Im Ziel!' : 'Zeit ist um!', tvBild('Schau auf den Fernseher!'))];
  const sides: ('left' | 'right')[] = b.left === b.right ? ['left', 'right'] : [b.left === id ? 'left' : 'right'];
  return [`sup-race-${sides.join()}`, () => {
    const root = el(`
      <div class="top-row"><span class="timer"></span><span class="prog"></span></div>
      <p class="partner"></p>
      <div class="balance"><div class="needle"></div></div>
      <div class="paddles ${sides.length === 2 ? 'two' : ''}"></div>
    `);
    const wrap = q(root, '.paddles');
    for (const side of sides) {
      const btn = el(`<button class="big-btn paddle ${side}">${side === 'left' ? '◀ LINKS' : 'RECHTS ▶'}<br/><small>paddeln</small></button>`).firstElementChild as HTMLButtonElement;
      tapButton(btn, () => {
        send('paddle', { side });
        haptic(10);
      });
      wrap.append(btn);
    }
    app.append(root);
    return () => {
      const st = store.state?.mini?.kind === 'sup' ? store.state.mini.state : null;
      const bb = st?.boards.find((x) => x.id === b.id);
      if (!st || !bb) return;
      q(root, '.timer').textContent = `${Math.ceil(st.endsIn / 1000)}s`;
      q(root, '.prog').textContent = `${Math.round((bb.x / st.length) * 100)}%`;
      q(root, '.partner').textContent = bb.fallen ? 'PLATSCH! Wieder aufs Board ...' : bb.finished ? 'Im Ziel!' : bb.left === bb.right ? 'Abwechselnd paddeln!' : `Team mit ${nameOf(bb.left === id ? bb.right : bb.left)}`;
      (q(root, '.needle') as HTMLElement).style.left = `${50 + Math.max(-1, Math.min(1, bb.balance)) * 46}%`;
      q(root, '.balance').classList.toggle('danger', Math.abs(bb.balance) > 0.7);
    };
  }];
}

// ------------------------------------------------------------------ Aufräumen

export function pickTidy(s: TidyState): Screen {
  const me = s.players[store.playerId!];
  if (!me) return ['spectate', message('Du schaust zu')];
  if (s.sub === 'over') return ['td-over', message('Aufgeräumt!', tvBild('Schau auf den Fernseher!'))];
  // Countdown und Spiel auf demselben Screen: wer den Stick schon hält, läuft beim Start sofort los
  return ['td-ctl', () => {
    const team = TEAM_INFO[me.team];
    // Quer: zwei Daumen – links Stick, rechts SPRINT
    const root = el(`
      <div class="lx td-lx">
        <div class="lx-head"><span class="lx-tag team-${me.team}">${team.name} · Korb ${me.team === 'A' ? 'links' : 'rechts'}</span><span class="timer"></span><span class="score grow"></span></div>
        <div class="lx-left td-stick"><span class="st-label">LAUFEN · Daumen irgendwo aufsetzen</span></div>
        <div class="lx-mid"><p class="hint"></p></div>
        <div class="lx-right"><button class="big-btn dash">SPRINT</button></div>
      </div>
    `);
    // Stick-Änderungen alle 33 ms (passt zum 30-Hz-Stand am TV), große Richtungswechsel sofort
    stickZone(q(root, '.td-stick'), (x, y) => send('stick', { x, y }), { every: 33 });
    const dash = q<HTMLButtonElement>(root, '.dash');
    tapButton(dash, () => {
      send('dash');
      haptic(20);
    });
    app.append(root);
    return () => {
      const st = store.state?.mini?.kind === 'tidy' ? store.state.mini.state : null;
      if (!st) return;
      q(root, '.timer').textContent = st.endsIn > 0 ? `${Math.ceil(st.endsIn / 1000)}s` : '';
      q(root, '.score').textContent = st.baskets.length > 1 ? `${TEAM_INFO.A.short} ${st.score.A} : ${st.score.B} ${TEAM_INFO.B.short}` : `${st.score.A} Teile`;
      q(root, '.hint').textContent =
        st.sub === 'countdown' ? '🧹 Gleich geht’s los → alles in euren Korb!' : '🧹 Besen voran schieben · im Bogen mitnehmen · SPRINT = Schuss';
      const pl = st.players[store.playerId!];
      dash.disabled = !!pl && pl.dashLeft > 0;
    };
  }];
}

// ------------------------------------------------------------------ Bomben-Arena

/** Eigene Werte (Leben, Siege, Power-ups) – kommen per `private`, nur bei Änderung */
const arenaMine = (): ArenaPrivate | null => (store.priv?.kind === 'arena' ? store.priv.state : null);

export function pickArena(s: ArenaPhone): Screen {
  const id = store.playerId!;
  const mine = arenaMine();
  if (!mine) return ['spectate', message('Du schaust zu')];
  if (s.sub === 'over') return ['ar-over', message('Arena vorbei!', tvBild('Schau auf den Fernseher!'))];
  // Raus (bis die nächste Runde startet): nur noch zuschauen – Zuschauer-Leiste mit Live-Stand, Emotes und Wetten hängt
  // main.ts an (Key mit „dead“). In der Aufwärmrunde geht es nach PRACTICE_RESPAWN_MS von selbst wieder rein.
  if (!mine.alive && (s.sub === 'play' || s.sub === 'roundOver')) {
    const msg = store.noTimer
      ? message('BUMM – erwischt!', 'Gleich bist du wieder drin …')
      : message('BUMM – erwischt!', 'Du bist für diese Runde raus. Tipp unten auf den Sieger!');
    return [`ar-dead-${s.round}`, () => {
      haptic([60, 40, 120]);
      return msg();
    }, 'any'];
  }
  return ['ar-ctl', () => {
    const look = me()?.look;
    const color = myColor()?.hex ?? '#f2c33a';
    // Quer wie Bomberman am Gamepad: links Stick, rechts BOMBE
    const root = el(`
      <div class="lx ar-lx" style="--ar-color:${color}">
        <div class="lx-head"><span class="arena-av"></span><span class="arena-round"></span><span class="arena-stats grow"></span></div>
        <div class="lx-left ar-stick"><span class="st-label">LAUFEN · Daumen irgendwo aufsetzen</span></div>
        <div class="lx-mid"><p class="hint arena-hint"></p></div>
        <div class="lx-right"><button class="big-btn arena-bomb">BOMBE</button></div>
      </div>
    `);
    if (look) q(root, '.arena-av').append(avatarCanvas(1, look));
    stickZone(q(root, '.ar-stick'), (x, y) => send('stick', { x, y }));
    const bomb = q<HTMLButtonElement>(root, '.arena-bomb');
    tapButton(bomb, () => {
      send('bomb');
      haptic(25);
    });
    app.append(root);
    return () => {
      const st = store.state?.mini?.kind === 'arena' ? store.state.mini.state : null;
      const p = arenaMine();
      if (!st || !p) return;
      q(root, '.arena-round').textContent = `Runde ${st.round} · Siege ${p.wins}/${st.winRounds}`;
      q(root, '.arena-stats').textContent = `Bomben ${p.bombs} · Feuer ${p.range} · Tempo ${p.speed + 1}`;
      let hint = '';
      if (st.sub === 'countdown') hint = `Gleich geht’s los … ${secondsLeft()}`;
      else if (st.sub === 'roundOver') hint = st.roundWinner === id ? '🏆 Rundensieg – du stehst als Letzte(r)!' : st.roundWinner ? `🏆 ${nameOf(st.roundWinner)}` : '🤝 Alle erwischt – zählt nicht';
      else if (st.floodActive) hint = '🚨 Wände rücken zu → ab in die Mitte!';
      // Aufwärmrunde: kein Endspurt, kein Zeitlimit
      else hint = store.noTimer ? 'Bomben legen, ausprobieren – nichts zählt!' : `Wände rücken in ${secondsLeft()}s zu`;
      q(root, '.arena-hint').textContent = hint;
      bomb.disabled = st.sub !== 'play' || !p.alive;
    };
  }];
}
