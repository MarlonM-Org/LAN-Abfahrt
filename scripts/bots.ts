/**
 * Testspieler (Bots), damit man allein testen kann.
 * Tipp: Bots lassen sich auch direkt in der Lobby am Handy hinzufügen (VIP-Menü).
 *
 *   npm run bots              → 3 Bots treten bei
 *   npm run bots -- 5         → 5 Bots
 *   npm run bots -- 3 --party → Bot wird VIP und startet direkt eine Kurzparty (3 Runden, Zeitbudget 45 min, Spiele-Roulette)
 *   npm run bots -- 8 --party --rounds=5 → große Party mit 5 Runden (ohne Zeitbudget)
 *   npm run bots -- 4 --party --pool=action → Minispiel-Pool: alle | action | kopf | favoriten | getestet
 *   npm run bots -- 8 --party --resume   → gespeicherte Party (data/party.json) fortsetzen, z. B. nach Server-Neustart
 *   npm run bots -- 4 --party --board=hafen → Brett: garten | hafen | berg | zufall (sonst die Brett-Wahl der Lobby;
 *                                     am Server erzwingt `PARTY_BOARD=<id>` ein Brett für jede Party)
 *   npm run bots -- 4 --game=murder → Bot startet direkt ein Einzelspiel (z. B. flunky, sprint, descent, wrap, nhie, hilo, bomb, kingscup, kurve, arena, bowling, enten, ttt, verstecken, parcours, kart, fangen, geist, grill, boule, sumo, kopfball, kopfkorb, tourist, sprueche, werwolf, wolfrunde, pixel, bogen, darts, golf, autoball, wpistole, zauber, angeln, koffer, suess, spion, umzug, wackel, werwars …, maexchen, skisprung, teppich, kugel, uboot, drache, geheimcode, entschaerfer, blitz, werbinich)
 *   npm run bots -- 4 --game=kart --nochmal=2 → danach zweimal „Nochmal“ (Leaderboard des Abends zählt weiter)
 *   npm run bots -- 6 --game=kart --kartview=phone → alle fahren „am Handy“, der TV zeigt die Draufsicht mit Regie-Kamera
 *   npm run bots -- 2 --date        → zwei Bots spielen die komplette Date Night
 *   npm run bots -- 4 --drink       → Bots spielen ein paar Runden Trinkspiel
 *   npm run bots -- 6 --turnier             → Bots spielen das Turnier „Arena-Cup“ komplett durch (Siegerehrung + Titel des Abends)
 *   npm run bots -- 6 --turnier=sport       → Playlist nach ID (sport, arena, kopf – siehe TURNIER_PLAYLISTS in shared/games.ts)
 *   npm run bots -- 6 --turnier=sumo,sprint,maexchen → eigene Playlist (3–6 Spiele)
 *   npm run bots -- 6 --game=smash --style → Bots tragen Accessoires (Hut, Brille, Schmuck, Outfit – feste Auswahl, je Bot eine andere)
 *   npm run bots -- 4 --game=parcours --skill=profi → Bot-Stärke in Action-Spielen: leicht | normal (Standard,
 *                                     menschliche Reaktionszeit + kleine Fehler) | profi (sofort und exakt)
 */
import { Bot } from '../server/botclient';
import type { Look } from '../shared/types';

const args = process.argv.slice(2);
const COUNT = Number(args.find((a) => /^\d+$/.test(a)) ?? 3);
const GAME = args.find((a) => a.startsWith('--game='))?.slice(7);
const NOCHMAL = Number(args.find((a) => a.startsWith('--nochmal='))?.slice(10) ?? 0);
const DATE = args.includes('--date');
const ROUNDS = Number(args.find((a) => a.startsWith('--rounds='))?.slice(9) ?? 3);
const RESUME = args.includes('--resume');
const POOL = args.find((a) => a.startsWith('--pool='))?.slice(7);
const BOARD = args.find((a) => a.startsWith('--board='))?.slice(8);
const DRINK = args.includes('--drink');
const KART_VIEW = args.includes('--kartview=phone') ? 'phone' : undefined;
const TURNIER_ARG = args.find((a) => a === '--turnier' || a.startsWith('--turnier='));
/** Playlist-ID oder Liste von Spielen (Komma) – ohne Angabe „arena“ */
const TURNIER = TURNIER_ARG ? TURNIER_ARG.slice('--turnier='.length) || 'arena' : undefined;
const SKILL = args.find((a) => a.startsWith('--skill='))?.slice(8);
const STYLE = args.includes('--style');
/** `--style`: je Bot eine andere Montur – zusammen zeigen sie jedes Accessoire mindestens einmal */
const STYLE_LOOKS: Look[] = [
  { skin: 1, hair: 0, hairStyle: 0, shirt: 8, beard: 3, hat: 1, eyes: 1, mark: 0, jewel: 5, outfit: 5 },
  { skin: 0, hair: 3, hairStyle: 1, shirt: 9, beard: 0, hat: 2, eyes: 0, mark: 3, jewel: 4, outfit: 1 },
  { skin: 4, hair: 6, hairStyle: 0, shirt: 5, beard: 0, hat: 3, eyes: 5, mark: 0, jewel: 0, outfit: 7 },
  { skin: 2, hair: 4, hairStyle: 6, shirt: 1, beard: 1, hat: 4, eyes: 0, mark: 0, jewel: 7, outfit: 3 },
  { skin: 3, hair: 1, hairStyle: 0, shirt: 7, beard: 2, hat: 5, eyes: 0, mark: 2, jewel: 0, outfit: 2 },
  { skin: 0, hair: 8, hairStyle: 4, shirt: 2, beard: 0, hat: 8, eyes: 0, mark: 0, jewel: 1, outfit: 6 },
  { skin: 5, hair: 2, hairStyle: 7, shirt: 0, beard: 0, hat: 9, eyes: 3, mark: 0, jewel: 3, outfit: 8 },
  { skin: 1, hair: 5, hairStyle: 5, shirt: 3, beard: 0, hat: 6, eyes: 0, mark: 1, jewel: 2, outfit: 4 },
  { skin: 2, hair: 7, hairStyle: 1, shirt: 6, beard: 0, hat: 7, eyes: 2, mark: 5, jewel: 0, outfit: 0 },
  { skin: 4, hair: 0, hairStyle: 2, shirt: 4, beard: 4, hat: 0, eyes: 4, mark: 4, jewel: 6, outfit: 2 },
  { skin: 1, hair: 4, hairStyle: 7, shirt: 7, beard: 0, hat: 0, eyes: 0, mark: 6, jewel: 5, outfit: 6 },
  { skin: 3, hair: 9, hairStyle: 3, shirt: 2, beard: 0, hat: 0, eyes: 0, mark: 7, jewel: 0, outfit: 8 },
];
const LEAD = args.includes('--party') || RESUME || !!GAME || DATE || DRINK || !!TURNIER;
const URL = process.env.URL ?? 'http://localhost:3000';
const NAMES = ['Bot Lena', 'Bot Tobi', 'Bot Jule', 'Bot Ben', 'Bot Mia', 'Bot Finn', 'Bot Ida', 'Bot Max', 'Bot Ela', 'Bot Jan', 'Bot Pia', 'Bot Ole'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

(async () => {
  for (let i = 0; i < COUNT; i++) {
    new Bot(NAMES[i % NAMES.length], {
      url: URL,
      leader: LEAD && i === 0,
      game: DRINK ? 'drink' : GAME,
      date: DATE,
      count: COUNT,
      nochmal: NOCHMAL,
      rounds: ROUNDS,
      pool: POOL,
      board: BOARD,
      resume: RESUME,
      kartView: KART_VIEW,
      turnier: TURNIER,
      skill: SKILL,
      look: STYLE ? STYLE_LOOKS[i % STYLE_LOOKS.length] : undefined,
      log: (m) => console.log(m),
      onDone: () => process.exit(0),
    });
    await sleep(LEAD && i === 0 ? 400 : 150);
  }
  console.log(`${COUNT} Bots verbunden mit ${URL}${LEAD ? ' – Bot startet das Spiel' : ''}`);
})();
