import type { KurveState } from '../../../shared/types';
import { KURVE_POWER_INFO } from '../../../shared/games';
import { playerColor } from '../../../shared/players';
import { haptic } from '../haptic';
import { spectatorBar } from '../spectator';
import { type Screen, app, el, nameOf, overMsg, q, send, store, watchMsg } from '../core';

/**
 * Halte-Knopf, der mehrere Finger verträgt: gedrückt, solange mindestens ein Pointer drauf ist.
 * (Kein click – der käme erst beim Loslassen.)
 */
function holdButton(btn: HTMLElement, onChange: () => void) {
  const pointers = new Set<number>();
  const update = () => {
    btn.classList.toggle('held', pointers.size > 0);
    onChange();
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      /* egal */
    }
    pointers.add(e.pointerId);
    update();
  });
  const up = (e: PointerEvent) => {
    if (pointers.delete(e.pointerId)) update();
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('lostpointercapture', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  return {
    get held() {
      return pointers.size > 0;
    },
    reset() {
      pointers.clear();
      btn.classList.remove('held');
    },
  };
}

export function pickKurve(s: KurveState): Screen {
  const id = store.playerId!;
  const me = s.players[id];
  if (!me) return ['spectate', watchMsg()];
  if (s.sub === 'over') return ['kv-over', overMsg(`⭐ ${me.score}`)];
  // Ein einziger Screen für alle Runden – so bleiben gehaltene Finger beim Phasenwechsel erhalten
  return ['kv-play', () => {
    // Spurfarbe = Spielerfarbe des Abends (der Server übernimmt `PlayerPublic.color`)
    const color = playerColor(me.color);
    // Quer: die Daumen ruhen an den Rändern wie auf Schultertasten – je eine volle Bildhälfte
    const root = el(`
      <div class="lx kv-lx">
        <div class="lx-head"><span class="lx-tag kv-color" style="background:${color.hex};color:${color.ink}">Du bist <b>${color.name}</b></span><span class="round"></span><span class="score grow"></span></div>
        <div class="lx-left"><button class="big-btn kv-btn kv-left">◀<br/>LINKS</button></div>
        <div class="lx-mid"><p class="kv-status"></p></div>
        <div class="lx-right"><button class="big-btn kv-btn kv-right">RECHTS<br/>▶</button></div>
      </div>
    `);
    let lastDir = 0;
    const emit = (force = false) => {
      const dir = (right.held ? 1 : 0) - (left.held ? 1 : 0);
      if (!force && dir === lastDir) return;
      if (dir !== lastDir && dir !== 0) haptic(8);
      lastDir = dir;
      send('turn', { dir });
    };
    const left = holdButton(q(root, '.kv-left'), () => emit());
    const right = holdButton(q(root, '.kv-right'), () => emit());
    // Falls ein Paket verloren geht: Richtung regelmäßig wiederholen
    const keepAlive = setInterval(() => {
      if (!root.isConnected) return clearInterval(keepAlive);
      emit(true);
    }, 400);
    const release = () => {
      if (!root.isConnected) {
        window.removeEventListener('blur', release);
        window.removeEventListener('input-reset', release);
        document.removeEventListener('visibilitychange', release);
        return;
      }
      left.reset();
      right.reset();
      emit();
    };
    window.addEventListener('blur', release);
    // Handy gedreht / Ausrichtungs-Overlay: gehaltene Knöpfe loslassen
    window.addEventListener('input-reset', release);
    document.addEventListener('visibilitychange', release);
    // Zuschauer-Leiste (Live-Stand, Wetten, Emotes) – nur sichtbar, solange man raus ist (CSS .kv-lx.out)
    const bar = spectatorBar(q(root, '.lx-mid'));
    app.append(root);

    let deadRound = 0;
    return () => {
      bar();
      const st = store.state?.mini?.kind === 'kurve' ? store.state.mini.state : null;
      const p = st?.players[id];
      if (!st || !p) return;
      q(root, '.round').textContent = `Runde ${st.round}/${st.rounds}`;
      q(root, '.score').textContent = `⭐ ${p.score}`;
      const alive = Object.values(st.players).filter((h) => h.alive).length;
      let status: string;
      // Text-Diät 2: nur Ereignisse/Zahlen – die Punkte-Regel steht auf der Regelkarte
      if (st.sub === 'countdown') status = `👀 ${playerColor(p.color).name} blinkt`;
      else if (st.sub === 'roundEnd') status = st.roundWinner ? (st.roundWinner === id ? '🏆 Rundensieg!' : `🏆 ${nameOf(st.roundWinner)}`) : '🤝 Unentschieden';
      else if (!p.alive) status = '💥 Crash!';
      else if (p.fx.length) status = p.fx.map((f) => (f === 'slow' ? '🐌' : KURVE_POWER_INFO[f].label)).join(' ');
      else status = st.storm ? '🌪 STURM!' : `🐍 ${alive}`;
      q(root, '.kv-status').textContent = status;
      root.querySelector('.kv-lx')!.classList.toggle('out', !p.alive && (st.sub === 'play' || st.sub === 'roundEnd'));
      if (!p.alive && st.sub === 'play' && deadRound !== st.round) {
        deadRound = st.round;
        haptic([60, 40, 120]);
      }
    };
  }];
}
