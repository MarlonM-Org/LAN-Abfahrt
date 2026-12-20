import type { BombState, NhieState } from '../../../shared/types';
import { type Screen, app, el, escapeHtml, message, nameOf, overMsg, q, send, store, tapButton, timerText, waitLine, watchMsg } from '../core';

const sipText = (n: number) => (n === 1 ? '1 Schluck' : `${n} Schlücke`);

// ------------------------------------------------------------------ Ich hab noch nie

export function pickNhie(s: NhieState): Screen {
  const id = store.playerId!;
  if (!(id in s.sips)) return ['spectate', watchMsg()];
  if (s.sub === 'question') {
    if (s.answered.includes(id)) {
      return [`nh-wait-${s.round}`, () => {
        const root = el(`<div class="center"><h2>✓</h2><p class="nh-wait"></p></div>`);
        app.append(root);
        const wait = q(root, '.nh-wait');
        return () => {
          const now = store.state?.mini?.kind === 'nhie' ? store.state.mini.state : s;
          wait.textContent = waitLine(Object.keys(now.sips).filter((p) => !now.answered.includes(p)).map(nameOf), false);
        };
      }];
    }
    return [`nh-q-${s.round}`, () => {
      const root = el(`
        <p>Runde ${s.round}/${s.rounds}<span class="timer"></span></p>
        <h2>Ich hab noch nie ${escapeHtml(s.statement.replace(/^\.\.\.\s*/, ''))}</h2>
        <button class="big-btn half drink-btn" data-v="1">Hab ich schon!</button>
        <button class="big-btn half secondary" data-v="0">Noch nie!</button>
      `);
      let sent = false;
      root.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) =>
        b.addEventListener('click', () => {
          if (sent) return;
          sent = true;
          send('answer', { have: b.dataset.v === '1' });
        }),
      );
      app.append(root);
      return () => (q(root, '.timer').textContent = timerText((sec) => ` · ${sec}s`));
    }];
  }
  if (s.sub === 'reveal') {
    const have = s.have ?? [];
    const mine = have.includes(id);
    const sips = mine ? (have.length === 1 ? 2 : 1) : 0;
    return [`nh-r-${s.round}`, message(mine ? `Trink ${sipText(sips)}!` : 'Glück gehabt!', have.length === 1 ? `Nur ${nameOf(have[0])} – erzähl!` : `🍻 ${have.length}`)];
  }
  return ['nh-over', overMsg()];
}

// ------------------------------------------------------------------ Tick-Tack-Bumm

export function pickBomb(s: BombState): Screen {
  const id = store.playerId!;
  if (!(id in s.sips)) return ['spectate', watchMsg()];
  if (s.sub === 'boom') return [`bo-boom-${s.round}`, message('BUMM!', s.holder === id ? 'Erwischt – trink 3 Schlücke!' : `${nameOf(s.holder)} trinkt 3 Schlücke.`)];
  if (s.sub === 'over') return ['bo-over', overMsg()];
  if (s.holder === id) {
    return [`bo-hold-${s.passSeq}`, () => {
      const root = el(`
        <p>🗣️ Laut sagen:</p>
        <h1>${escapeHtml(s.category)}</h1>
        <button class="big-btn boom">WEITERGEBEN!</button>
      `);
      const btn = q<HTMLButtonElement>(root, '.big-btn');
      let sent = false;
      tapButton(btn, () => {
        if (sent) return;
        sent = true;
        send('pass');
        navigator.vibrate?.(30);
      });
      app.append(root);
      navigator.vibrate?.([60, 40, 60]);
      return null;
    }];
  }
  return [`bo-watch-${s.passSeq}`, message(`💣 ${nameOf(s.holder)}`, s.category)];
}
