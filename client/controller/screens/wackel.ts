import { WACKEL_PICKS, WACKEL_STAGE_IDS, type WackelPhone, type WackelPrivate, isWackelStage, wackelStage } from '../../../shared/wackel';
import { wackelMixPreview, wackelPreview } from '../../art/wackelStages';
import { haptic } from '../haptic';
import { type Screen, app, avatarCanvas, el, me, message, myColor, nameOf, q, secondsLeft, send, socket, store, tvBild } from '../core';
import { floatingStick, holdButton } from './smash';
import { type StageCardItem, stageCards } from '../stageCards';

/** Sudden Death je Bühne: Kürzel am Timer und Hinweis */
const SUDDEN = {
  wave: { tag: 'FLUT', title: 'DAS WASSER STEIGT!', hint: 'Hoch hinaus – wer zuletzt trocken ist, gewinnt.' },
  hook: { tag: 'FLUT', title: 'DAS WASSER STEIGT!', hint: 'Hoch hinaus – wer zuletzt trocken ist, gewinnt.' },
  wind: { tag: 'STURM', title: 'STURM!', hint: 'Böen ohne Pause, Bretter brechen weg – ducken und festhalten!' },
  bridge: { tag: 'FINALE', title: 'ABGEKOPPELT!', hint: 'Hinten lösen sich die Waggons – ab nach vorn!' },
} as const;

/** Vorschaubilder der Bühnenwahl (einmal pro Handy gezeichnet) */
let cardItems: StageCardItem[] | null = null;
function wackelCards(): StageCardItem[] {
  cardItems ??= WACKEL_PICKS.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    img: (isWackelStage(c.id) ? wackelPreview(c.id, 192, 108) : wackelMixPreview(WACKEL_STAGE_IDS, 192, 108)).toDataURL(),
  }));
  return cardItems;
}

/**
 * Wackel-Prügelei am Handy (quer halten): links schwebender Joystick zum Torkeln und Lehnen (auf Gerüst/Zug:
 * nach unten = ducken), rechts drei Knöpfe – SPRINGEN, HAUEN (schlägt in Stick-Richtung) und GREIFEN (gedrückt halten:
 * die Hände kleben an Spielern, Kanten und dem Kranhaken; loslassen mit Stick-Richtung = Wurf).
 * In der Aufwärmrunde oben die Bühnenwahl mit Vorschaubildern: der VIP tippt, alle anderen sehen die Wahl.
 */
/** Eigene Puppe (Abklingzeit, Greifen, benommen …) – kommt per `private` (nur bei Änderung) */
const wackelMine = (): WackelPrivate | null => (store.priv?.kind === 'wackel' ? store.priv.state : null);

export function pickWackel(s: WackelPhone): Screen {
  const id = store.playerId!;
  const mine = s.players[id];
  const stage = wackelStage(s.stage);
  const abyss = stage.fallY !== undefined;
  if (!mine) return ['spectate', message('Du schaust zu', tvBild('Wackel-Prügelei läuft – schau auf den Fernseher!'))];
  if (s.sub === 'over') {
    const best = Math.max(...Object.values(s.players).map((p) => p.wins));
    const won = mine.wins === best && Object.values(s.players).filter((p) => p.wins === best).length === 1;
    return [`wk-over-${won}`, message(won ? 'Wackel-Champion!' : 'Wackel-Prügelei vorbei!', won ? (abyss ? 'Du hast dich als Einzige(r) oben gehalten!' : 'Du bist als Einzige(r) trocken geblieben!') : tvBild('Schau auf den Fernseher!'))];
  }
  if (!mine.alive && s.sub === 'play') {
    const swept = !!wackelMine()?.swept;
    const msg = !abyss
      ? message('PLATSCH!', 'Du dümpelst im Schwimmring – feuer die anderen an!')
      : swept
        ? message('ABGERÄUMT!', 'Die Brücke hat dich erwischt – nächstes Mal ducken (Stick nach unten)!')
        : message('ABGESTÜRZT!', 'Ab in die Tiefe – feuer die anderen an!');
    return [`wk-dead-${s.round}`, () => {
      haptic([60, 40, 140]);
      return msg();
    }];
  }

  return ['wk-play', () => {
    const look = me()?.look;
    const color = myColor()?.hex ?? '#e0503f';
    const root = el(`
      <div class="smash wackel" style="--wk-color:${color}">
        <div class="sm-top wk-top">
          <span class="sm-av"></span>
          <span class="wk-wins"></span>
          <span class="sm-timer wk-timer"></span>
        </div>
        <div class="sm-info"><b class="wk-title">Wackel-Prügelei</b><span class="sm-hint wk-hint"></span></div>
        <div class="sm-pad">
          <div class="sm-zone">
            <div class="sm-ring"><div class="sm-knob"></div></div>
            <span class="sm-zone-label">Torkeln · Richtung = Schlag / Wurf</span>
          </div>
          <div class="wk-btns">
            <button class="sm-btn wk-jump">SPRINGEN</button>
            <button class="sm-btn wk-grab">GREIFEN<small>halten</small></button>
            <button class="sm-btn wk-punch">HAUEN<i class="cd"></i></button>
          </div>
        </div>
      </div>
    `);
    if (look) q(root, '.sm-av').append(avatarCanvas(2, look));
    // Bühnenwahl (nur Aufwärmrunde): der VIP tippt, alle anderen sehen nur die Wahl
    const cards = stageCards(wackelCards(), (pick) => socket.emit('vip:mini', `stage:${pick}`));
    q(root, '.wk-top').after(cards.el);
    const stick = floatingStick(q(root, '.sm-zone'), (x, y) => send('stick', { x, y }));
    const press = (b: string, down = true) => () => {
      const d = stick();
      send('btn', { b, down, x: d.x, y: d.y });
    };
    holdButton(q(root, '.wk-jump'), press('jump'));
    holdButton(q(root, '.wk-punch'), press('punch'));
    const grabBtn = q(root, '.wk-grab');
    holdButton(grabBtn, press('grab'), press('grab', false));
    app.append(root);

    let lastHud = '';
    const own0 = wackelMine();
    let lastStun = own0?.stun ?? false;
    let lastHeld = own0?.held ?? false;
    let lastHits = own0?.hits ?? 0;
    let lastAlert = '';
    return () => {
      const st = store.state?.mini?.kind === 'wackel' ? store.state.mini.state : null;
      const p = wackelMine();
      if (!st || !p) return;
      const stg = wackelStage(st.stage);
      const sd = SUDDEN[stg.hazard];
      const warm = store.state?.phase === 'intro';
      cards.update(st.pick, warm && st.choose, !!me()?.isVip);
      q(root, '.wackel').classList.toggle('picking', warm && st.choose);
      const hud = `${p.wins}-${p.outs}-${st.round}-${st.sudden}`;
      if (hud !== lastHud) {
        lastHud = hud;
        q(root, '.wk-wins').innerHTML = `R${st.round} ${Array.from({ length: st.winRounds }, (_, i) => `<i class="bg-pip${i < p.wins ? ' on' : ''}"></i>`).join('')} <span class="wk-outs">${p.outs}× raus</span>`;
      }
      const zl = stg.duck ? 'Torkeln · ▼ = ducken · Richtung = Schlag / Wurf' : 'Torkeln · Richtung = Schlag / Wurf';
      const zone = q(root, '.sm-zone-label');
      if (zone.textContent !== zl) zone.textContent = zl;
      const secs = Math.ceil(st.endsIn / 1000);
      // endsIn 0 im Spiel = Aufwärmrunde ohne Zeitlimit
      q(root, '.wk-timer').textContent = st.sub === 'countdown' ? `Start in ${Math.max(1, secondsLeft())}` : st.sudden ? `${sd.tag} ${secs}` : st.sub === 'play' && st.endsIn <= 0 ? '' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      (q(root, '.wk-punch .cd') as HTMLElement).style.height = `${Math.min(100, (p.cd / 520) * 100)}%`;
      q(root, '.wk-punch').classList.toggle('cooling', p.cd > 0);
      grabBtn.classList.toggle('holding', p.grab === 1);
      grabBtn.classList.toggle('hanging', p.grab === 2);
      root.querySelector('.wackel')!.classList.toggle('stunned', p.stun);
      // Gefahr kommt: Brücke (ducken!) bzw. Böe (dagegenhalten/ducken)
      const br = st.sub === 'play' && st.bridge && (st.bridge[1] > 0 || st.bridge[0] > p.x - 30) ? st.bridge : null;
      const wind = st.sub === 'play' ? st.wind : null;
      const alert = br ? 'bridge' : wind ? `wind${wind[0]}` : '';
      root.querySelector('.wackel')!.classList.toggle('alarm', !!alert);
      let title = 'Wackel-Prügelei';
      let hint = '';
      if (st.sub === 'countdown') {
        title = `Runde ${st.round}`;
        hint = stg.hazard === 'bridge'
          ? 'Gleich geht’s los … Brücken kommen – dann Stick nach unten = ducken!'
          : stg.hazard === 'wind'
            ? 'Gleich geht’s los … Böen kommen – dagegenhalten oder ducken (Stick nach unten)!'
            : 'Gleich geht’s los … HAUEN betäubt, GREIFEN halten packt – an der Kante loslassen = Wurf!';
      } else if (st.sub === 'roundOver') {
        title = 'Runde vorbei';
        hint = st.roundWinner === id ? (abyss ? 'Rundensieg! Du hast dich als Letzte(r) oben gehalten!' : 'Rundensieg! Du bist als Letzte(r) trocken geblieben!') : st.roundWinner ? `${nameOf(st.roundWinner)} gewinnt die Runde.` : abyss ? 'Alle abgestürzt – Unentschieden!' : 'Alle baden gegangen – Unentschieden!';
      } else if (br && !p.stun) {
        title = p.duck ? 'Geduckt – bleib unten!' : 'BRÜCKE! DUCKEN!';
        hint = p.duck ? 'Stick unten halten, bis die Brücke durch ist.' : 'Stick nach unten halten – sonst räumt sie dich ab!';
      } else if (wind && !p.stun) {
        title = wind[1] > 0 ? `BÖE VON ${wind[0] > 0 ? 'LINKS' : 'RECHTS'}!` : 'STURMBÖE!';
        hint = p.duck ? 'Geduckt schiebt sie dich kaum – oder lauf dagegen.' : `Dagegenlaufen (Stick nach ${wind[0] > 0 ? 'links' : 'rechts'}) oder ducken (Stick runter)!`;
      } else if (p.stun) {
        title = 'Benommen!';
        hint = 'Autsch – deine Puppe sackt zusammen. Gleich stehst du wieder …';
      } else if (p.held) {
        title = 'Festgehalten!';
        hint = 'Zappeln und HAUEN – wer zuschlägt, kommt frei!';
      } else if (p.grab === 2) {
        title = 'Du hängst!';
        hint = 'SPRINGEN zieht dich hoch – GREIFEN loslassen = fallen.';
      } else if (p.grab === 1) {
        title = 'Gepackt!';
        hint = 'Zur Kante schleppen, Stick nach außen und GREIFEN loslassen = Wurf!';
      } else if (st.sudden) {
        title = sd.title;
        hint = sd.hint;
      } else if (p.duck) {
        title = 'Geduckt';
        hint = 'Unten bist du sicher vor Brücken und Böen – aber langsam.';
      } else if (warm && st.choose) hint = me()?.isVip ? 'Oben die Bühne wählen – die Übung startet dann dort.' : 'Der VIP wählt oben die Bühne · Joystick torkeln · HAUEN · GREIFEN';
      else hint = stg.duck ? '🕹 torkeln · ▼ ducken · 👊 HAUEN · 🤲 GREIFEN halten' : '🕹 torkeln · SPRINGEN · 👊 HAUEN · 🤲 GREIFEN halten';
      q(root, '.wk-title').textContent = title;
      q(root, '.wk-hint').textContent = hint;
      if (alert && alert !== lastAlert) haptic(alert === 'bridge' ? [90, 50, 90, 50, 90] : [70, 40, 70]);
      lastAlert = alert;
      if (p.stun && !lastStun) haptic('hit');
      if (p.held && !lastHeld) haptic([30, 30, 30]);
      if (p.hits > lastHits) haptic('tap');
      lastStun = p.stun;
      lastHeld = p.held;
      lastHits = p.hits;
    };
  }];
}
