/**
 * TV: „Willkommen zurück“-Toast, wenn ein bekannter Spieler (mit Profil, `server/profiles.ts`) neu beitritt – dezent
 * oben rechts (in der Lobby neben dem Schild), höchstens 3 s, nie mehr als drei auf einmal (der Rest wartet kurz).
 * Eigenes DOM über dem Phaser-Canvas wie das Spieler-Panel; der Server schickt `profile:welcome` nur an TV-Seiten,
 * einmal pro Spieler und Serverstart.
 */
import type { Socket } from 'socket.io-client';
import { AV_H, AV_W, drawAvatar } from '../../shared/avatar';
import { MINI_INFO } from '../../shared/games';
import type { ProfileWelcome } from '../../shared/profile';

const SHOW_MS = 3000;
const FADE_MS = 300;
const MAX_ON_SCREEN = 3;

const CSS = `
#pf-welcome { position: fixed; right: 2vh; top: 2vh; z-index: 19; display: flex; flex-direction: column; align-items: flex-end; gap: 1vh; pointer-events: none; }
#pf-welcome .w { display: flex; align-items: center; gap: 1.2vh; max-width: 37vh; padding: 0.9vh 1.4vh 0.9vh 1vh; font: 1.25vh 'Press Start 2P', monospace; line-height: 1.6; color: #3d2414; background: #f7e4b5; border: 0.4vh solid #8d5629; box-shadow: 0 0 0 0.25vh #2d1b12, 0 0.6vh 0 rgba(0,0,0,0.3); opacity: 0; transform: translateX(2vh); transition: opacity ${FADE_MS}ms, transform ${FADE_MS}ms; }
#pf-welcome .w.on { opacity: 1; transform: none; }
#pf-welcome canvas { flex: none; width: ${AV_W * 0.22}vh; height: ${AV_H * 0.22}vh; image-rendering: pixelated; }
#pf-welcome b { display: block; font-weight: normal; font-size: 1.6vh; color: #a8342a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#pf-welcome small { display: block; margin-top: 0.3vh; font-size: 1vh; color: #7a5a3a; }
`;

export function initWelcome(socket: Socket) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const box = document.createElement('div');
  box.id = 'pf-welcome';
  document.body.append(box);
  const queue: ProfileWelcome[] = [];
  let showing = 0;

  const next = () => {
    while (showing < MAX_ON_SCREEN && queue.length) show(queue.shift()!);
  };

  const show = (w: ProfileWelcome) => {
    showing += 1;
    const el = document.createElement('div');
    el.className = 'w';
    if (w.look) {
      const c = document.createElement('canvas');
      c.width = AV_W * 2;
      c.height = AV_H * 2;
      drawAvatar(c.getContext('2d')!, w.look, 0, 0, 2);
      el.append(c);
    }
    const text = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = `${w.name}!`;
    const sub = document.createElement('small');
    sub.textContent = `${w.evening}. Abend`;
    text.append('Willkommen zurück,', name, sub);
    const info = w.favorite ? MINI_INFO[w.favorite] : undefined;
    if (info) {
      const fav = document.createElement('small');
      fav.textContent = `Lieblingsspiel: ${info.icon} ${info.title}`;
      text.append(fav);
    }
    el.append(text);
    box.append(el);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    window.setTimeout(() => el.classList.remove('on'), SHOW_MS - FADE_MS);
    window.setTimeout(() => {
      el.remove();
      showing -= 1;
      next();
    }, SHOW_MS);
  };

  socket.on('profile:welcome', (w: ProfileWelcome) => {
    if (!w?.name) return;
    queue.push(w);
    next();
  });
}
