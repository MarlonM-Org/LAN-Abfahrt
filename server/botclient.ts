/**
 * Ein automatischer Testspieler. Wird vom Skript `npm run bots` und
 * direkt vom Server ("Bot hinzufügen" in der Lobby) benutzt.
 */
import { io, type Socket } from 'socket.io-client';
import type { ArenaState, BoardBlitz, GameLive, GameMeta, GameState, IgelState, IgelWeapon, KurveState, ParcoursState, PrivateState, SmashFighter, SmashState, TttState, TurmLane } from '../shared/types';
import { ARENA, type ArenaCell, DIRS, arenaGeo, blastCells } from '../shared/arena';
import { PARCOURS, PART_DEFS, canPlace, jumpPlan, parcoursMap, snap } from '../shared/parcours';
import { BAZOOKA, GRENADE, IGEL, IGEL_TAUNTS, PUNCH, type Mask, applyOp, buildTerrain, isTool, ropeAnchor, sameSide, simulateBazooka, surfaceY } from '../shared/igel';
import { randomLook } from '../shared/avatar';
import { BOULE, bouleAim, bouleDist, boulePowerFor } from '../shared/boule';
import { POCKET_X, aimFor } from '../shared/bowling';
import type { BouleState, Look } from '../shared/types';
import { FLUNKY_THROWERS, TEAM_INFO, flunkyBotThrow } from '../shared/flunky';
import { ARCADE_GROUPS, BLITZ_SPIELE, ITEM_INFO, KURVE, ROOMS, TTT, TURM, blitzValue, turmCellOffsets, turmSnapX } from '../shared/games';
import { botBahn, botBlitzPlan, botShopPick, botShowdownPick, botUseItem } from './brettbot';
import { type TrailCursor, ingestTrail, walkLine } from '../shared/kurve';
import { lightSwitch, lineFree, nextWaypoint, roomAt, roomInner } from '../shared/house';
import { SMASH_STAGES, type SmashCharId, isGun, mainPlatform } from '../shared/smash';
import { SMASH_CHAR_IDS, isSmashChar } from '../shared/smashChars';
import { GEIST, inCone, navTarget, roomCenter } from '../shared/geist';
import { CONSTELLATIONS, DESCENT, DESCENT_OBSTACLES, WRAP_DISTRACTORS, WRAP_RECIPE } from '../shared/dategames';
import { PROPS, VS, type PropType, baseRect, canStand, judgeSpot, nextWaypoint as verstWaypoint, overlap, pickTarget, zoneAt } from '../shared/verstecken';
import { autopilot, getTrack } from '../shared/kart';
import { grillBot } from './grillbot';
import { spectatorBot } from './spectatorbot';
import { umzugBot } from './umzugbot';
import { golfBot } from './golfbot';
import { spionBot } from './spionbot';
import { maexBot } from './maexchenbot';
import { werwarsBot } from './werwarsbot';
import { busBotTipp } from '../shared/busfahrer';
import { WACKEL, type WackelPlatform, type WackelStage, type WackelState, wackelPlatformUnder, wackelStage, wackelSurfaceY } from '../shared/wackel';
import { POST, POST_COLORS, POST_PROMPTS } from '../shared/stillepost';
import type { PostDrawing } from '../shared/types';
import { WALK_TILES, bfsFrom, distAt, isWalkTile, nextStepTowards, tileCenter, tileOf } from '../shared/fangen';
import type { FangenState } from '../shared/types';
import type { SumoState } from '../shared/types';
import { SUMO, sumoIdx, sumoCellAt } from '../shared/sumo';
import type { TourState } from '../shared/types';
import { TOUR_LOCATIONS } from '../shared/tourist';
import type { SpruecheState } from '../shared/types';
import { SPRUECHE } from '../shared/sprueche';
import type { BogenState } from '../shared/types';
import { BOGEN, BOGEN_DIRS, BOGEN_STAGES, bogenDx, bogenDy, bogenLineFree, bogenRectSolid, bogenTile } from '../shared/bogen';
import { DARTS, type DartsState, dartsAimFor, dartsBump, dartsCalm, dartsDone, dartsLeft, dartsNoise, dartsTarget } from '../shared/darts';
import { AFB, AFB_CX, AFB_CY, type AfbState } from '../shared/autoball';
import type { WolfState } from '../shared/werwolf';
import type { PixelState } from '../shared/types';
import { PIXEL, PIXEL_COLORS, cellsToPic } from '../shared/pixel';
import type { KingsState } from '../shared/kingscup';
import { WP, type WpistoleState, wpTargetAt } from '../shared/wpistole';
import type { ZauberState } from '../shared/types';
import { zauberArena, zauberCellAt, zauberIdx, zauberSafeCenter } from '../shared/zauber';
import type { AngelnState } from '../shared/angeln';
import { KOFFER, type KofferCar, kofferCellOffsets, kofferSnapX } from '../shared/koffer';
import { CANDY_KINDS, STASH_TILES, SUESS, type SuessState, distAt as suessDistAt, isWalk as suessWalk, stepAlong as suessStep, suessBfs, tileCenter as suessCenter, tileOf as suessTile } from '../shared/suess';
import { funkBot } from './funkbot';
import { wolfrundeBot } from './wolfrundebot';
import { balanceBot } from './balancebot';
import { schaetzBot } from './schaetzbot';
import { lexikonBot } from './lexikonbot';
import { type TidyBotMem, tidyBot } from './tidybot';
import { liederBot } from './liederbot';
import { sektBot } from './sektbot';
import { bandBot } from './bandbot';
import { rhythmusBot } from './rhythmusbot';
import { malerBot } from './malerbot';
import { geheimcodeBot } from './geheimcodebot';
import { kopfBot } from './kopfbot';
import { ubootBot } from './ubootbot';
import { auktionBot } from './auktionbot';
import { dracheBot } from './drachebot';
import { stirnBot } from './stirnbot';
import { werbinichBot } from './werbinichbot';
import { entschaerferBot } from './entschaerferbot';
import { blitzBot } from './blitzbot';
import { kartoffelBot } from './kartoffelbot';
import { type KletterBotHost, kletterBot } from './kletterbot';
import { type BotSkill, asBotSkill } from '../shared/players';
import { LOBBY, LOBBY_ROUTES, type LobbyDriver, POSE, layersMeet, lobbyDrive, lobbyDriver, lobbyPlat, lobbySurfaceAt } from '../shared/lobby';
import { deltaMemo, restoreLive, syncThrottle } from '../shared/netdelta';

export interface BotOptions {
  url: string;
  /** Leader startet Spiele und klickt "Weiter" (nur im Test-Skript) */
  leader?: boolean;
  game?: string;
  date?: boolean;
  count?: number;
  /** Einzelspiel: so oft drückt der VIP-Bot im Ergebnis „Nochmal“ (Leaderboard des Abends testen) */
  nochmal?: number;
  /** Party: Rundenzahl (3 = Kurzparty mit Zeitbudget, 5, 8) */
  rounds?: number;
  /** Party: Minispiel-Pool (alle, action, kopf, favoriten, getestet) */
  pool?: string;
  /** Party: gespeicherten Brettstand fortsetzen (data/party.json) statt neu zu starten */
  resume?: boolean;
  /** Party: Brett (garten, hafen, berg, zufall) – sonst gilt die Brett-Wahl der Lobby */
  board?: string;
  /** Kart: Ansicht am Handy statt auf dem TV (`--kartview=phone` – zeigt die TV-Regie in der Draufsicht) */
  kartView?: 'phone' | 'tv';
  /** Turnier: Playlist-ID (sport, arena, kopf) oder eigene Liste „sumo,sprint,maexchen“ */
  turnier?: string;
  /** Stärke: leicht/normal (menschliche Reaktionszeit, kleine Fehler) oder profi (sofort, exakt) – Standard normal */
  skill?: string;
  /** Figur des Bots (`--style` im Test-Skript) – sonst Zufall (`randomLook`, mit seltenen Accessoires) */
  look?: Look;
  /** Ausgaben (z. B. Phasenwechsel) */
  log?: (msg: string) => void;
  onDone?: () => void;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * „Menschliche“ Eingaben in Action-Spielen: Jede Bot-Eingabe geht mit Reaktionszeit raus, der Stick zittert etwas
 * und ab und zu wird ein Druck verpasst. So spielen die Bots wie Menschen am Handy – und finden dabei auch Stellen,
 * an denen man mit normaler Reaktionszeit hängen bleibt (Profi-Bots reagieren auf den Tick genau).
 */
const HUMAN: Record<BotSkill, { lag: [number, number]; noise: number; miss: number }> = {
  leicht: { lag: [260, 480], noise: 0.22, miss: 0.16 },
  normal: { lag: [140, 290], noise: 0.1, miss: 0.06 },
  profi: { lag: [0, 0], noise: 0, miss: 0 },
};
/**
 * Nur Echtzeit-Spiele (Arcade-Gruppe „Action“) – Runden-, Quiz- und Abstimmungsspiele bleiben exakt, damit dort
 * kein verpasster Knopf eine Runde aufhält. Kart bleibt außen vor (eigener Lenk-Regler, wird gerade umgebaut).
 */
const HUMAN_KINDS = new Set<string>(ARCADE_GROUPS.find((g) => g.title === 'Action')!.kinds.filter((k) => k !== 'kart'));
/** Diese Eingaben können „verpasst“ werden (nur das Drücken, nie Loslassen oder Eingaben mit seq) */
const MISSABLE = new Set(['jump', 'hop', 'dash', 'strike', 'attack', 'tap', 'paddle', 'btn', 'punch', 'grab', 'cast']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Bot {
  socket: Socket;
  id = '';
  state: GameState | null = null;
  /** Brett: schon entschiedene Würfelfenster / geloggte Bonus-Karten */
  private boardSeen = new Set<string>();
  /** Brett: Plan pro Blitz-Spiel (Tipp-Tempo, Stopp-Zeit, Reaktion) */
  private blitzPlans = new Map<number, ReturnType<typeof botBlitzPlan>>();
  priv: PrivateState = null;
  busy = new Set<string>();
  phasesSeen = new Set<string>();
  /** Aufräumen: welche Sache der Bot gerade zum Korb schiebt */
  private tidyMem: TidyBotMem = { target: null };
  /** Gipfelsturm: fester Wirt fürs Bot-Gedächtnis (`server/kletterbot.ts`) */
  private klHost: KletterBotHost | null = null;

  leader: boolean;
  private human = HUMAN.normal;
  /** Flunkyball: Zug, in dem dieser Bot schon geworfen hat (Team-Wurfzahl) */
  private fkThrown = '';
  /** Eingaben bleiben in Reihenfolge: nie früher als die vorige */
  private sendAt = 0;
  private resultCount = 0;
  private nochmalCount = 0;
  private resultsEntered = 0;
  /** Siegerbühne: für welches Ergebnis schon posiert wurde */
  private posedFor = '';
  private lastPhase = '';
  /** Stille Post: bereits erledigte Schritte/Abstimmungen */
  private postDone = new Set<string>();
  private timer: NodeJS.Timeout;
  /** Kurven-Duell: eigene Kopie aller Spuren (der Snapshot enthält nur die letzten Punkte) */
  private kv = {
    round: -1,
    others: new Uint8Array(480 * 270),
    /** eigene Spur: Punktindex + 1 */
    own: new Int32Array(480 * 270),
    cursors: new Map<string, TrailCursor>(),
    turn: 0,
    sentAt: 0,
    wanderUntil: 0,
    horizon: 30,
  };
  /** Ententeich: eigenes Fadenkreuz + aktuelles Ziel */
  private aim = { x: 200, y: 135 };
  private aimTarget: number | null = null;
  private lastFire = 0;
  /** Gedächtnis für "Verräter in der Villa" */
  private ttt = { round: 0, grudges: new Set<string>(), lastAttack: 0, goal: null as { x: number; y: number } | null, stuckX: 0, stuckY: 0, stuckAt: 0, hunt: null as { x: number; y: number; at: number } | null, lightGoal: false };
  /** Versteckspiel: Plan des Verstecker-Bots bzw. Gedächtnis des Sucher-Bots */
  vs = {
    round: 0,
    spot: null as { x: number; y: number; t: PropType } | null,
    seen: new Map<number, { x: number; y: number; movedAt: number }>(),
    checked: new Set<number>(),
    target: null as number | null,
    targetSince: 0,
    whistle: null as { x: number; y: number; at: number } | null,
    lastWhistleSeq: 0,
    lastPos: { x: 0, y: 0, at: 0 },
    wander: null as { x: number; y: number } | null,
  };
  /** Fallen-Parcours: Bauziel, gedrosselte Eingaben, Sprung-Halten */
  private pc = { target: null as { round: number; x: number; y: number; rot: number } | null, stick: '', stickAt: 0, actAt: 0, jumping: false, sloppy: Math.random() * 0.25 };
  /** Kart-Rennen: eigene Ideallinie (seitlicher Versatz) und Item-Zeitpunkt */
  private kartLane = rand(-6, 6);
  private kartItemAt = 0;
  private kartDrift = false;
  /** Kurzzeitgedächtnis für die Smash-Arena */
  private sm: SmashMem = { shieldUntil: 0, lastJump: 0, lastA: 0, lastB: 0, stick: '', stickAt: 0, aUntil: 0, bUntil: 0 };
  /** Smash-Arena: einmal gewählte Figur (bleibt den Abend über wie bei den Menschen) */
  private smashPick: SmashCharId | null = null;
  /** Phantom-Jagd: Gedächtnis des Bots (nur, was auch auf dem TV zu sehen ist) */
  private fg: FangenMemory = { round: 0, seen: new Set(), goal: null, until: 0 };
  /** Sprüche-Duell: bereits erledigte Antworten/Abstimmungen */
  private quipDone = new Set<string>();
  /** Geisterjagd: Gedächtnis gegen Festhängen an Möbeln */
  private gj = { px: 0, py: 0, checkAt: 0, jitterUntil: 0, jx: 0, jy: 0 };
  /**
   * Lobby am Turm (Jump'n'Run): was der Bot gerade tut (schlendern, herumhüpfen, Turm, jemanden boxen, wieder runter),
   * bis wann, Eingabeplan für den Turm, was er zuletzt am Stick/Sprung gesendet hat, schneller Takt während Sprüngen
   */
  private lw = {
    mode: 'idle' as 'idle' | 'walk' | 'hop' | 'park' | 'down' | 'fight',
    next: 0,
    target: 0,
    until: 0,
    hops: 0,
    hopAt: 0,
    hopHold: 0,
    /** Erst ab dann wieder runter (oben kurz jubeln) */
    downAt: 0,
    drive: null as LobbyDriver | null,
    /** Boxen: wen, wann zuletzt geschlagen */
    victim: '',
    punchAt: 0,
    sent: '0,0',
    sentAt: 0,
    jump: false,
    fast: null as ReturnType<typeof setInterval> | null,
    stateT: 0,
    stateAt: 0,
  };

  constructor(
    public name: string,
    private opts: BotOptions,
  ) {
    this.leader = !!opts.leader;
    this.setSkill(asBotSkill(opts.skill));
    this.socket = io(opts.url, { transports: ['websocket'], forceNew: true });
    // Figur einmal würfeln – nach einem Verbindungsabbruch kommt der Bot im selben Look zurück
    const look = opts.look ?? randomLook();
    // Regelmäßig "nachdenken" – der Zustand kommt nicht immer, wenn der Bot dran ist
    this.timer = setInterval(() => this.state && this.react(this.state), 200);
    this.socket.on('connect', () => {
      this.socket.emit('player:join', { name, look, bot: true, ...(opts.kartView ? { kartView: opts.kartView } : {}) }, (r: { ok: boolean; playerId?: string; error?: string }) => {
        if (r.ok) this.id = r.playerId!;
        else opts.log?.(`${name}: ${r.error}`);
      });
    });
    this.socket.on('private', (p: PrivateState) => (this.priv = p));
    // Vom VIP/Laptop entfernt → Bot beendet sich (kein Neu-Beitreten)
    this.socket.on('kicked', () => {
      opts.log?.(`${name}: wurde entfernt`);
      this.stop();
    });
    // meta (Spieler, Leaderboards – nur bei Änderung) + state (laufendes Spiel) → ein GameState
    let meta: GameMeta | null = null;
    let live: GameLive | null = null;
    // Felder, die nur als Änderung kommen (Waschbär-Bande: Krater), wieder zusammensetzen – wie TV und Handy
    const delta = deltaMemo();
    const syncOk = syncThrottle();
    const onState = (s: GameState) => {
      this.state = s;
      this.react(s);
    };
    this.socket.on('meta', (m: GameMeta) => {
      meta = m;
      if (live) onState({ ...m, ...live });
    });
    this.socket.on('state', (l: GameLive) => {
      if (restoreLive(delta, l) && this.id && syncOk()) this.socket.emit('mini:input', { action: 'sync' });
      live = l;
      if (meta) onState({ ...meta, ...l });
    });
  }

  /**
   * Siegerbühne: Ein siegender Bot wippt ab und zu ein paar Mal schnell in die Hocke (zum Testen des HOCKE-Knopfs) –
   * zwei, drei kurze Serien pro Ergebnis, manchmal einmal kurz unten bleiben, aber kein Dauerfeuer.
   */
  private stagePose(s: GameState) {
    const key = `${this.resultsEntered}|${s.results!.title}|${s.results!.final}`;
    if (this.posedFor === key) return;
    this.posedFor = key;
    const still = () => {
      const cur = this.state;
      return cur?.phase === 'results' && `${this.resultsEntered}|${cur.results?.title}|${cur.results?.final}` === key && !!cur.winnerStage?.ids.includes(this.id);
    };
    const pose = (down: boolean) => this.socket.connected && this.socket.emit('results:pose', { down });
    void (async () => {
      // erst nach dem Trommelwirbel am TV, dann 2–3 Serien mit Pausen
      await sleep(rand(1800, 2600));
      for (let burst = 0; burst < 3 && still(); burst++) {
        if (burst) await sleep(rand(1500, 3500));
        const taps = Math.round(rand(2, 6));
        for (let i = 0; i < taps && still(); i++) {
          pose(true);
          await sleep(rand(60, 150));
          pose(false);
          await sleep(rand(70, 160));
        }
        if (Math.random() < 0.35 && still()) {
          pose(true);
          await sleep(rand(350, 600));
          pose(false);
        }
      }
    })();
  }

  /** Darts: Zielpunkt (mm) des Bots – bleibt wie am Handy von Dart zu Dart stehen */
  private dartsAim = dartsTarget(20, 'triple');

  /**
   * Darts (301 Single Out): Fadenkreuz in ein paar Schritten zum Ziel ziehen (der TV zeigt es live), kurz ruhig
   * halten, dann loslassen. Ziel = leichtester Checkout-Weg, sonst Triple 20 – mit menschlicher Streuung beim
   * Zielen und ohne Gefühl fürs Atmen (der Server rechnet es zum Wurf-Zeitpunkt dazu).
   */
  private dartsPlay(st: DartsState) {
    const me = st.players.find((p) => p.id === this.id);
    if (!me || dartsDone(me)) return;
    const n = me.thrown;
    this.once(`darts-${st.round}-${n}`, async () => {
      await sleep(rand(400, 1400));
      const fresh = () => {
        const cur = this.state?.mini?.kind === 'darts' ? this.state.mini.state : null;
        const p = cur?.players.find((x) => x.id === this.id);
        return cur && cur.sub === 'throw' && cur.round === st.round && p && !dartsDone(p) && p.thrown === n ? p : null;
      };
      const p = fresh();
      if (!p) return;
      const target = dartsAimFor(p.rest, dartsLeft(p));
      const [nx, ny] = dartsNoise((Math.random() * 2 ** 32) >>> 0);
      const goal = { x: target.x + nx * 9, y: target.y + ny * 9 };
      // Ziehen: ein paar Zwischenschritte, das Atmen wird dabei unruhiger
      let amp = n === 0 ? DARTS.AMP_START : DARTS.AMP_AFTER;
      const from = { ...this.dartsAim };
      const steps = 4 + Math.floor(Math.random() * 4);
      for (let i = 1; i <= steps; i++) {
        const pos = { x: from.x + ((goal.x - from.x) * i) / steps, y: from.y + ((goal.y - from.y) * i) / steps };
        amp = dartsBump(dartsCalm(amp, 90), Math.hypot(pos.x - this.dartsAim.x, pos.y - this.dartsAim.y));
        this.dartsAim = pos;
        this.send('aim', { x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10, amp: Math.round(amp * 10) / 10, on: true });
        await sleep(90);
      }
      // ruhig halten …
      const hold = rand(700, 2200);
      await sleep(hold);
      if (!fresh()) return;
      amp = dartsCalm(amp, hold);
      // … und loslassen (Serverzeit = eigene Uhr, Bots laufen meist auf demselben Rechner)
      this.send('throw', { n, ax: Math.round(goal.x * 10) / 10, ay: Math.round(goal.y * 10) / 10, amp: Math.round(amp * 10) / 10, at: Date.now() });
    });
  }

  /** Boule: aufs Schweinchen legen – oder ab und zu die beste Gegnerkugel wegschießen */
  private boulePlay(st: BouleState) {
    this.once(`boule-${st.aimSeq}`, async () => {
      const jack = st.jack;
      if (!jack) return;
      const mySide = st.sides.find((x) => x.members.includes(this.id))?.id;
      let target = jack;
      let shoot = false;
      if (st.leader && st.leader !== mySide) {
        const theirs = st.balls.filter((b) => b.side === st.leader).sort((a, b) => bouleDist(a, jack) - bouleDist(b, jack))[0];
        if (theirs && bouleDist(theirs, jack) < 18 && Math.random() < 0.4) {
          shoot = true;
          target = theirs;
        }
      }
      await sleep(rand(700, 1600));
      if (shoot) {
        this.send('style', { shoot: true });
        await sleep(rand(300, 700));
      }
      const aim = bouleAim(target);
      // beim Schießen etwas hinter die Kugel zielen, damit sie direkt getroffen wird
      const dist = aim.dist + (shoot ? 14 : 0);
      const boulePow = Math.max(0.18, Math.min(1, boulePowerFor(dist) + rand(-0.07, 0.07)));
      const bouleAng = Math.max(-1, Math.min(1, aim.angle / BOULE.ANGLE_MAX + rand(-0.12, 0.12)));
      this.send('throw', { seq: st.aimSeq, speed: boulePow, angle: bouleAng, spin: rand(-0.15, 0.15), shoot });
    });
  }

  /** Kurven-Duell: Spuren mitschreiben und per Vorausschau lenken */
  private playKurve(st: KurveState) {
    const kv = this.kv;
    if (st.round !== kv.round) {
      kv.round = st.round;
      kv.others.fill(0);
      kv.own.fill(0);
      kv.cursors.clear();
      kv.horizon = Math.round(rand(22, 48));
      kv.turn = 0;
    }
    for (const [id, h] of Object.entries(st.players)) {
      let cur = kv.cursors.get(id);
      if (!cur) kv.cursors.set(id, (cur = { idx: -1, x: 0, y: 0 }));
      const mine = id === this.id;
      const c = cur;
      ingestTrail(h, cur, (x0, y0, x1, y1) =>
        walkLine(x0, y0, x1, y1, (x, y) => {
          const cx = Math.round(x);
          const cy = Math.round(y);
          for (let yy = cy - 1; yy <= cy + 1; yy++) {
            for (let xx = cx - 1; xx <= cx + 1; xx++) {
              if (xx < 0 || yy < 0 || xx >= 480 || yy >= 270) continue;
              if (mine) kv.own[yy * 480 + xx] = c.idx + 2;
              else kv.others[yy * 480 + xx] = 1;
            }
          }
        }),
      );
    }
    const me = st.players[this.id];
    if (!me || !me.alive || st.sub !== 'play') {
      if (kv.turn !== 0) {
        kv.turn = 0;
        this.send('turn', { dir: 0 });
      }
      return;
    }
    this.once('kurve', async () => {
      await sleep(rand(40, 90));
      const ownLatest = (kv.cursors.get(this.id)?.idx ?? 0) + 1;
      const score = (d: number) => kurveLookAhead(st, this.id, kv, d, kv.horizon, ownLatest);
      const now = Date.now();
      const first = now < kv.wanderUntil ? kv.turn : 0;
      const opts = [first, kv.turn, 0, -1, 1].filter((d, i, arr) => arr.indexOf(d) === i).map((d) => ({ d, s: score(d) }));
      const best = Math.max(...opts.map((o) => o.s));
      let dir = opts.find((o) => o.s === best)!.d;
      // Alles frei? Ab und zu eine Kurve fahren – sieht lebendiger aus
      if (best > kv.horizon && Math.random() < 0.05) {
        const free = opts.filter((o) => o.s > kv.horizon);
        dir = free[Math.floor(Math.random() * free.length)].d;
        kv.wanderUntil = now + rand(250, 900);
      }
      if (dir !== kv.turn || now - kv.sentAt > 400) {
        kv.turn = dir;
        kv.sentAt = now;
        this.send('turn', { dir });
      }
    });
  }

  private arenaStick = false;

  /**
   * Bomben-Arena-KI: Gefahr erkennen (Explosionslinien inkl. Kettenreaktion, Flut),
   * bei Gefahr zur nächsten sicheren Kachel fliehen, sonst Kisten/Gegner/Power-ups ansteuern
   * und nur dann eine Bombe legen, wenn danach ein Fluchtweg frei ist.
   */
  private arenaThink(st: ArenaState) {
    const me = st.players[this.id];
    if (!me?.alive) return;
    // Feldgröße hängt von der Spielerzahl ab (kommt im Snapshot mit)
    const geo = arenaGeo(st.cols, st.rows);
    const W = geo.cols;
    const cellIdx = (x: number, y: number) => geo.idx(x, y);
    const cellAt = (x: number, y: number): ArenaCell => (x < 0 || y < 0 || x >= W || y >= geo.rows ? '#' : (st.grid[cellIdx(x, y)] as ArenaCell));
    const bombCells = new Set(st.bombs.map((b) => cellIdx(b.x, b.y)));
    const bombAt = (x: number, y: number) => bombCells.has(cellIdx(x, y));
    const mx = Math.round(me.x);
    const my = Math.round(me.y);
    const myIdx = cellIdx(mx, my);
    const msPerTile = 1000 / (ARENA.SPEED + me.speed * ARENA.SPEED_STEP);

    // Gefahrenkarte: Zelle → ms bis zum Treffer
    const danger = new Map<number, number>();
    const mark = (i: number, t: number) => danger.set(i, Math.min(danger.get(i) ?? Infinity, t));
    for (const f of st.flames) mark(cellIdx(f.x, f.y), 0);
    const bombs = st.bombs.map((b) => ({ ...b, t: b.fuse }));
    for (let k = 0; k < 3; k++) {
      for (const b of bombs) {
        for (const c of blastCells(cellAt, bombAt, b.x, b.y, b.range)) {
          const o = bombs.find((ob) => ob.x === c.x && ob.y === c.y);
          if (o && o.t > b.t) o.t = b.t;
        }
      }
    }
    for (const b of bombs) for (const c of blastCells(cellAt, bombAt, b.x, b.y, b.range)) mark(cellIdx(c.x, c.y), b.t);
    const floodIn = st.floodActive ? 0 : st.endsIn;
    if (floodIn < 6000) {
      for (let j = st.flood; j < Math.min(geo.flood.length, st.flood + 40); j++) mark(geo.flood[j], floodIn + (j - st.flood) * ARENA.FLOOD_STEP_MS);
    }

    const walk = (x: number, y: number) => cellAt(x, y) === '.' && (!bombAt(x, y) || cellIdx(x, y) === myIdx);
    /** Breitensuche ab der eigenen Kachel; meidet Zellen, die beim Durchlaufen gerade explodieren */
    const bfs = (extra?: Map<number, number>, strict = false) => {
      const prev = new Map<number, number>([[myIdx, -1]]);
      const dist = new Map<number, number>([[myIdx, 0]]);
      const queue = [myIdx];
      while (queue.length) {
        const i = queue.shift()!;
        const x = i % W;
        const y = Math.floor(i / W);
        const d = dist.get(i)!;
        for (const [dx, dy] of DIRS) {
          const nx = x + dx;
          const ny = y + dy;
          const ni = cellIdx(nx, ny);
          if (prev.has(ni) || !walk(nx, ny)) continue;
          const arrive = (d + 1) * msPerTile;
          const t = Math.min(danger.get(ni) ?? Infinity, extra?.get(ni) ?? Infinity);
          if (t <= arrive + 600 && t > arrive - 900) continue;
          if (t === 0 || (strict && t < Infinity)) continue;
          prev.set(ni, i);
          dist.set(ni, d + 1);
          queue.push(ni);
        }
      }
      return { prev, dist };
    };
    const firstStep = (prev: Map<number, number>, target: number) => {
      let cur = target;
      while (prev.get(cur) !== myIdx && prev.get(cur) !== -1 && prev.has(cur)) cur = prev.get(cur)!;
      return cur;
    };
    /** final = Zielkachel (dort anhalten). Wegen der Verzögerung früh bremsen, sonst rutscht man drüber. */
    const goTo = (i: number, final: boolean) => {
      const dx = (i % W) - me.x;
      const dy = Math.floor(i / W) - me.y;
      const len = Math.hypot(dx, dy);
      if (len < (final ? 0.4 : 0.05)) return this.stop2();
      this.arenaStick = true;
      this.send('stick', { x: Math.round((dx / len) * 100) / 100, y: Math.round((dy / len) * 100) / 100 });
    };
    const isSafe = (i: number, extra?: Map<number, number>) => !danger.has(i) && !extra?.has(i);

    // 1) In Gefahr → fliehen
    if (danger.has(myIdx)) {
      const { prev, dist } = bfs();
      let best = -1;
      let bestD = Infinity;
      for (const [i, d] of dist) if (isSafe(i) && d < bestD) ((best = i), (bestD = d));
      if (best < 0) for (const [i] of dist) if ((danger.get(i) ?? 0) > (danger.get(best) ?? -1)) best = i;
      if (best >= 0 && best !== myIdx) {
        const step = firstStep(prev, best);
        goTo(step, step === best);
      } else goTo(myIdx, true);
      return;
    }

    // 2) Bombe legen, wenn sie etwas trifft und ein Fluchtweg frei ist
    const enemies = Object.entries(st.players).filter(([id, p]) => id !== this.id && p.alive);
    const hits = (x: number, y: number) => {
      let boxes = 0;
      let foes = 0;
      for (const c of blastCells(cellAt, bombAt, x, y, me.range)) {
        if (cellAt(c.x, c.y) === 'b') boxes++;
        if (enemies.some(([, p]) => Math.round(p.x) === c.x && Math.round(p.y) === c.y)) foes++;
      }
      return { boxes, foes };
    };
    const mine = st.bombs.filter((b) => b.owner === this.id).length;
    const centered = Math.abs(me.x - mx) < 0.4 && Math.abs(me.y - my) < 0.4;
    if (mine < me.bombs && centered && !bombAt(mx, my)) {
      const h = hits(mx, my);
      const foeNear = enemies.some(([, p]) => Math.abs(p.x - mx) + Math.abs(p.y - my) <= 2.2);
      if (h.boxes > 0 || h.foes > 0 || (foeNear && Math.random() < 0.5)) {
        const extra = new Map<number, number>();
        for (const c of blastCells(cellAt, bombAt, mx, my, me.range)) extra.set(cellIdx(c.x, c.y), ARENA.FUSE_MS);
        const { dist } = bfs(extra);
        const escape = [...dist].some(([i, d]) => d <= 6 && d * msPerTile < ARENA.FUSE_MS - 700 && isSafe(i, extra));
        if (escape && Math.random() < 0.85) {
          // Erst anhalten – sonst landet die Bombe (Netzwerk-Verzögerung) eine Kachel weiter
          if (me.moving || this.arenaStick) this.stop2();
          else this.send('bomb');
          return;
        }
      }
    }

    // 3) Ziel suchen: Power-ups, Kisten, Gegner (nur über sichere Zellen)
    const { prev, dist } = bfs(undefined, true);
    const itemCells = new Set(st.items.map((it) => cellIdx(it.x, it.y)));
    const boxesLeft = [...st.grid].filter((c) => c === 'b').length;
    let best = -1;
    let bestScore = Infinity;
    for (const [i, d] of dist) {
      if (!isSafe(i)) continue;
      const x = i % W;
      const y = Math.floor(i / W);
      let score = d + Math.random() * 0.8;
      const near = Math.min(...enemies.map(([, p]) => Math.abs(p.x - x) + Math.abs(p.y - y)), 99);
      if (itemCells.has(i)) score -= 8;
      else {
        const h = hits(x, y);
        if (h.foes) score -= 6;
        else if (h.boxes) score -= 3 + h.boxes;
        // Gegner jagen – je weniger Kisten übrig sind, desto stärker
        score += near * (boxesLeft < 25 ? 0.9 : 0.35);
      }
      if (score < bestScore) ((bestScore = score), (best = i));
    }
    if (best >= 0 && best !== myIdx) {
      const step = firstStep(prev, best);
      goTo(step, step === best);
    } else goTo(myIdx, true);
  }

  private stop2() {
    if (!this.arenaStick) return;
    this.arenaStick = false;
    this.send('stick', { x: 0, y: 0 });
  }

  playVerstecken(m: VerstStateT) {
    vsStep(this, m);
  }

  private smashBrain(st: SmashState, me: SmashFighter) {
    smashThink(this, this.sm, st, me);
  }

  stop() {
    clearInterval(this.timer);
    if (this.lw.fast) clearInterval(this.lw.fast);
    this.socket.disconnect();
  }

  setSkill(skill: BotSkill) {
    this.human = HUMAN[skill];
  }

  /** Mittlere eigene Reaktionszeit (ms) in Action-Spielen – Bots planen so weit voraus wie ein Mensch, der die Kante kommen sieht */
  get reactMs() {
    return HUMAN_KINDS.has(this.state?.mini?.kind ?? '') ? (this.human.lag[0] + this.human.lag[1]) / 2 : 0;
  }

  /** Reaktionszeit (von–bis, ms) in Action-Spielen – sonst 0 */
  lag(): [number, number] {
    return HUMAN_KINDS.has(this.state?.mini?.kind ?? '') ? [this.human.lag[0], this.human.lag[1]] : [0, 0];
  }

  now() {
    return Date.now();
  }

  /**
   * Wie `send()`, liefert aber die geplante Ankunftszeit (lokale Uhr) – null, wenn der Druck „verpasst“ wurde.
   * Damit lassen sich Loslassen/Hechtsprung in festem Abstand zum Druck nachschicken (`sendAt`).
   */
  sendTimed(action: string, payload?: unknown): number | null {
    const h = this.human;
    const now = Date.now();
    if (!h.lag[1] || !HUMAN_KINDS.has(this.state?.mini?.kind ?? '')) {
      this.socket.emit('mini:input', { action, payload });
      return now;
    }
    const pl = payload as Record<string, unknown> | undefined;
    const isObj = !!pl && typeof pl === 'object' && !Array.isArray(pl);
    const press = !isObj || pl.down === true;
    if (MISSABLE.has(action) && press && Math.random() < h.miss) return null;
    this.sendAt = Math.max(now + rand(h.lag[0], h.lag[1]), this.sendAt);
    const at = this.sendAt;
    setTimeout(() => this.socket.connected && this.socket.emit('mini:input', { action, payload }), at - now);
    return at;
  }

  /** Genau zur lokalen Zeit `at` senden (ohne Reaktionszeit, ohne Zittern) */
  sendAtTime(action: string, payload: unknown, at: number) {
    setTimeout(() => this.socket.connected && this.socket.emit('mini:input', { action, payload }), Math.max(0, at - Date.now()));
  }

  send(action: string, payload?: unknown) {
    const h = this.human;
    if (!h.lag[1] || !HUMAN_KINDS.has(this.state?.mini?.kind ?? '')) {
      this.socket.emit('mini:input', { action, payload });
      return;
    }
    const pl = payload as Record<string, unknown> | undefined;
    const isObj = !!pl && typeof pl === 'object' && !Array.isArray(pl);
    const press = !isObj || (pl.down === true && pl.b !== 'shield');
    if (MISSABLE.has(action) && press && !(isObj && 'seq' in pl) && Math.random() < h.miss) return;
    let p = payload;
    if (action === 'stick' && isObj && h.noise) {
      // Daumen zittert: Stick-Ausschlag leicht daneben (Nullstellung bleibt Null)
      const jit = (v: unknown) => (typeof v === 'number' && v !== 0 ? Math.round(Math.max(-1, Math.min(1, v + rand(-h.noise, h.noise))) * 100) / 100 : v);
      p = { ...pl, x: jit(pl.x), y: jit(pl.y) };
    }
    const now = Date.now();
    this.sendAt = Math.max(now + rand(h.lag[0], h.lag[1]), this.sendAt);
    setTimeout(() => this.socket.connected && this.socket.emit('mini:input', { action, payload: p }), this.sendAt - now);
  }

  /**
   * Brett: Blitz-Spiel bzw. Showdown – BEREIT nach kurzer Zeit, dann Tipp-Sturm (6–11 Hz), Stoppuhr (5 s ± Zittern)
   * oder Schnellziehen (230–450 ms nach dem Signal, ab und zu ein Fehlstart). Pläne aus `botBlitzPlan()`.
   */
  private boardBlitz(z: BoardBlitz) {
    const key = `blitz-${z.seq}`;
    if (z.sub === 'ready' && !z.ready.includes(this.id!)) {
      this.once(`${key}-ready`, async () => {
        await sleep(rand(300, 1500));
        this.socket.emit('board:blitz', { seq: z.seq, a: 'ready' });
      });
    }
    if (z.sub !== 'play' || this.boardSeen.has(`${key}-play`)) {
      if (z.sub === 'play' && z.kind === 'reflex' && z.go && !this.boardSeen.has(`${key}-go`)) {
        this.boardSeen.add(`${key}-go`);
        const plan = this.blitzPlans.get(z.seq);
        if (plan && !plan.falseStart) setTimeout(() => this.socket.emit('board:blitz', { seq: z.seq, a: 'draw', ms: plan.reactMs }), plan.reactMs);
      }
      return;
    }
    this.boardSeen.add(`${key}-play`);
    const plan = botBlitzPlan();
    this.blitzPlans.set(z.seq, plan);
    const t0 = Date.now();
    if (z.kind === 'tipp') {
      const end = t0 + BLITZ_SPIELE.tipp.playMs;
      const tick = () => {
        const now = Date.now();
        const n = Math.floor(((Math.min(now, end) - t0) / 1000) * plan.tapHz);
        if (n > 0) this.socket.emit('board:blitz', { seq: z.seq, a: 'tap', n });
        if (now < end) setTimeout(tick, 150);
      };
      setTimeout(tick, 150);
    } else if (z.kind === 'stopp') {
      setTimeout(() => this.socket.emit('board:blitz', { seq: z.seq, a: 'stop' }), Math.max(300, plan.stopAt));
    } else if (plan.falseStart) {
      // Zu nervös: zieht vor dem Signal
      setTimeout(() => this.socket.emit('board:blitz', { seq: z.seq, a: 'draw', ms: 0 }), rand(700, 1400));
    }
  }

  /** Führt eine Aktion pro Schlüssel nur einmal gleichzeitig aus */
  /** Grobe Kennung des aktuellen Schritts (wie Room.stepTag) – für das VIP-Weiterschalten */
  private stepTag(s: GameState): string {
    if (s.phase === 'board' && s.board) return `b-${s.board.round}-${s.board.turnIdx}-${s.board.sub}`;
    const st = s.mini?.state as unknown as Record<string, unknown> | undefined;
    if (!st) return s.phase;
    return [s.mini!.kind, ...['sub', 'round', 'phaseNo', 'shown', 'chain', 'match', 'hole', 'turn', 'aimSeq'].map((k) => String(st[k] ?? ''))].join('-');
  }

  once(key: string, fn: () => Promise<void> | void) {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    Promise.resolve(fn()).finally(() => setTimeout(() => this.busy.delete(key), 50));
  }

  private stickTo(x: number, y: number) {
    const key = `${x.toFixed(1)},${y.toFixed(1)}`;
    const now = Date.now();
    if (key === this.pc.stick && now - this.pc.stickAt < 400) return;
    this.pc.stick = key;
    this.pc.stickAt = now;
    this.send('stick', { x, y });
  }

  /** Bauen: zufälliges Teil an eine freie Stelle; Laufen: rennen und über Lücken/Fallen springen */
  private parcours(st: ParcoursState) {
    const now = Date.now();
    const map = parcoursMap(st.map);
    if (st.sub === 'build') {
      const b = st.builders[this.id];
      if (!b || b.stage === 'done') return;
      if (b.stage === 'pick') {
        this.pc.target = null;
        this.once(`pc-pick-${st.round}`, async () => {
          await sleep(rand(500, 1600));
          const opts = b.choice.filter((t) => t !== 'bomb' || st.parts.length > 3);
          const pool = opts.length ? opts : b.choice;
          this.send('pick', { type: pool[Math.floor(Math.random() * pool.length)] });
        });
        return;
      }
      const type = b.pick!;
      if (!this.pc.target || this.pc.target.round !== st.round) {
        const rot = Math.floor(Math.random() * PART_DEFS[type].rots);
        let spot: { x: number; y: number } | null = null;
        if (type === 'bomb' && st.parts.length) {
          const p = st.parts[Math.floor(Math.random() * st.parts.length)];
          spot = { x: p.x, y: p.y };
        }
        for (let i = 0; i < 60 && !spot; i++) {
          const x = snap(rand(100, 390));
          // gemein, aber schaffbar: meist knapp über der Laufhöhe
          const y = snap(Math.random() < 0.4 ? rand(165, 240) : rand(70, 165));
          if (canPlace(type, x, y, rot, st.parts, map)) spot = { x, y };
        }
        this.pc.target = { round: st.round, x: spot?.x ?? b.gx, y: spot?.y ?? b.gy, rot };
      }
      const t = this.pc.target;
      if (b.rot !== t.rot && now - this.pc.actAt > 250) {
        this.pc.actAt = now;
        this.send('rotate');
      }
      const dx = t.x - b.gx;
      const dy = t.y - b.gy;
      const d = Math.hypot(dx, dy);
      if (d <= 3) {
        this.stickTo(0, 0);
        if (b.rot === t.rot && now - this.pc.actAt > 300) {
          this.pc.actAt = now;
          if (b.ok) this.send('place');
          else this.pc.target = { ...t, x: snap(rand(100, 390)), y: snap(rand(70, 240)) };
        }
      } else {
        const k = Math.min(1, d / 25);
        this.stickTo((dx / d) * k, (dy / d) * k);
      }
      return;
    }
    if (st.sub !== 'run' && st.sub !== 'countdown') return;
    const r = st.runners[this.id];
    if (!r || r.st !== 'run') return;
    if (st.sub === 'countdown') return this.stickTo(0, 0);
    this.stickTo(1, 0);
    if (this.pc.jumping || !r.ground) return;
    // Wann und wie lange springen, rechnet jumpPlan() mit der eigenen (schwankenden) Reaktionszeit aus –
    // Eingaben kommen der Reihe nach an, also frühestens nach der zuletzt abgeschickten
    const wait = Math.max(0, this.sendAt - now);
    const lag: [number, number] = this.reactMs ? [Math.max(this.human.lag[0], wait), Math.max(this.human.lag[1], wait)] : [0, 0];
    const plan = jumpPlan(map, st.parts, st.t, st.nuts, r, lag);
    if (plan !== null && Math.random() > this.pc.sloppy) {
      const hold = Math.max(60, plan + rand(-25, 25));
      this.pc.jumping = true;
      this.send('jump', { down: true });
      // Loslassen wie ein Mensch: die Reaktionszeit verschiebt es genauso wie das Drücken, die Haltedauer stimmt
      const up = Math.max(this.sendAt, now) + hold;
      this.sendAt = up;
      setTimeout(() => this.socket.connected && this.socket.emit('mini:input', { action: 'jump', payload: { down: false } }), up - now);
      // Erst neu planen, wenn der Sprung sicher angekommen ist – sonst springt er doppelt
      setTimeout(() => (this.pc.jumping = false), hold + lag[1] + 80);
    }
  }

  /** Sprüche-Duell: Antworten aus der Witzkiste, zufällig abstimmen */
  private quipStep(st: SpruecheState, vip: boolean) {
    const p = this.priv?.kind === 'sprueche' && this.priv.state.round === st.round && this.priv.state.sub === st.sub ? this.priv.state : null;
    if (st.sub === 'answer' && p?.todo.length) {
      const task = p.todo[0];
      const key = `ans-${st.round}-${task.id}`;
      if (!this.quipDone.has(key)) {
        this.quipDone.add(key);
        this.once(`quip-${key}`, async () => {
          await sleep(rand(2000, 7000));
          const text = QUIP_BOT_ANSWERS[Math.floor(Math.random() * QUIP_BOT_ANSWERS.length)];
          this.send('answer', { round: st.round, prompt: task.id, text });
        });
      }
    }
    if (st.sub === 'vote' && p?.canVote) {
      const key = `vote-${st.round}-${st.match}`;
      if (!this.quipDone.has(key)) {
        this.quipDone.add(key);
        this.once(`quip-${key}`, async () => {
          await sleep(rand(1200, 4500));
          if (!st.final) return this.send('vote', { match: st.match, pick: Math.random() < 0.5 ? 0 : 1 });
          const options = shuffleQuip((st.finalAnswers ?? []).map((_, i) => i).filter((i) => i !== p.mine));
          const picks = options.slice(0, 1 + Math.floor(Math.random() * SPRUECHE.FINAL_PICKS));
          for (const idx of picks) {
            this.send('fvote', { idx, on: true });
            await sleep(rand(200, 600));
          }
          if (picks.length) this.send('fdone');
        });
      }
    }
    // Bot-VIP blättert in der Auflösung etwas schneller weiter (Timer gibt es trotzdem)
    if (vip && (st.sub === 'reveal' || st.sub === 'scores')) {
      const key = `next-${st.sub}-${st.round}-${st.match}`;
      this.once(`quip-${key}`, async () => {
        if (this.quipDone.has(key)) return;
        this.quipDone.add(key);
        await sleep(st.sub === 'scores' ? 3500 : 4000);
        const s2 = this.state?.mini?.kind === 'sprueche' ? this.state.mini.state : null;
        if (s2 && s2.sub === st.sub && s2.round === st.round && s2.match === st.match) this.socket.emit('vip:mini', 'next');
      });
    }
  }

  /**
   * Lobby am Turm (Arcade, Jump'n'Run): ein Stück über den Boden schlendern, ein paar Hüpfer, ab und zu jemandem in der
   * Nähe eine verpassen – oder den Turm hinauf (ganzer Weg mit Leiter, Ranke, Floß und Schleim oder die Abkürzung über
   * den Schleimblock unten; die Haltezeit streut, also fällt er auch mal herunter). Oben kurz jubeln, dann wieder
   * hinunter auf den Boden. Eingaben wie ein Mensch: Stick + SPRUNG halten/loslassen + SCHLAG.
   */
  private lobbyStroll(s: GameState) {
    const L = this.lw;
    const walk = s.phase === 'lobby' ? s.lobby?.walk : undefined;
    const me = walk?.figs[this.id];
    const now = Date.now();
    if (!me || !walk) {
      if (L.jump) this.socket.emit('lobby:jump', false);
      if (L.fast) clearInterval(L.fast);
      Object.assign(L, { mode: 'idle', next: 0, drive: null, sent: '0,0', jump: false, fast: null });
      return;
    }
    // Serverzeit grob mitführen (für das Floß und Haltezeiten zwischen zwei Ständen)
    if (walk.t !== L.stateT) {
      L.stateT = walk.t;
      L.stateAt = now;
    }
    const t = walk.t + (now - L.stateAt);
    const climb = me[5] === POSE.Climb;
    const on = climb ? null : lobbySurfaceAt(me[0], me[1], walk.t, me[3]);
    const air = !climb && !on;
    let sx = 0;
    let sy = 0;
    let jump = false;
    // Jemand auf derselben Fläche in der Nähe (zum Boxen)
    const near = (range: number) => {
      let best: { id: string; dx: number } | null = null;
      for (const [id, f] of Object.entries(walk.figs)) {
        if (id === this.id || !layersMeet(me[3], f[3]) || Math.abs(f[1] - me[1]) > 6) continue;
        const dx = f[0] - me[0];
        if (Math.abs(dx) <= range && (!best || Math.abs(dx) < Math.abs(best.dx))) best = { id, dx };
      }
      return best;
    };
    const punch = () => {
      L.punchAt = now;
      this.socket.emit('lobby:punch');
    };
    if (!L.next) L.next = now + rand(2500, 9000);
    if (L.mode === 'idle' && now >= L.next) {
      const r = Math.random();
      const foe = on === 'floor' ? near(80) : null;
      if (on !== 'floor' && !air) {
        L.mode = 'down';
        L.downAt = 0;
      } else if (foe && r < 0.2) {
        L.mode = 'fight';
        L.victim = foe.id;
      } else if (r < 0.45) {
        L.mode = 'walk';
        L.target = rand(60, 440);
      } else if (r < 0.62) {
        L.mode = 'hop';
        L.hops = 2 + Math.floor(Math.random() * 3);
        L.target = Math.random() < 0.5 ? -1 : 1;
      } else {
        // Turm: ganzer Weg oder Abkürzung über den Schleim – Haltezeiten streuen (mal zu kurz → runtergefallen)
        L.mode = 'park';
        const route = Math.random() < 0.6 ? LOBBY_ROUTES.standard : LOBBY_ROUTES.schleim;
        L.drive = lobbyDriver(route.map((st) => (st.hold ? { ...st, hold: Math.round(st.hold * rand(0.8, 1.25)) } : st)));
      }
      L.until = now + (L.mode === 'park' ? 60000 : 8000);
    }
    if (L.mode !== 'idle' && L.mode !== 'down' && now > L.until) {
      L.mode = 'down';
      L.downAt = 0;
    }
    if (L.mode === 'walk') {
      const dx = L.target - me[0];
      if (on !== 'floor' && !air) {
        L.mode = 'down';
        L.downAt = 0;
      } else if (Math.abs(dx) < 1.5) this.lobbyRest(now);
      else sx = Math.sign(dx) * Math.max(0.3, Math.min(1, Math.abs(dx) / 20));
    } else if (L.mode === 'hop') {
      sx = L.target * 0.5;
      if (!air && now - L.hopAt > 350) {
        if (L.hops-- <= 0) this.lobbyRest(now);
        else {
          L.hopAt = now;
          L.hopHold = rand(60, 260);
        }
      }
      jump = now - L.hopAt < L.hopHold;
    } else if (L.mode === 'fight') {
      // Hingehen, umdrehen, zuschlagen (ein- bis zweimal), dann Ruhe
      const f = walk.figs[L.victim];
      const dx = f ? f[0] - me[0] : 0;
      if (!f || Math.abs(dx) > 120 || on !== 'floor') this.lobbyRest(now);
      else if (Math.abs(dx) > 10) sx = Math.sign(dx) * 0.8;
      else if (me[2] !== Math.sign(dx) && Math.abs(dx) > 1) sx = Math.sign(dx) * 0.3;
      else if (now - L.punchAt > LOBBY.PUNCH_CD + rand(100, 600)) {
        punch();
        if (Math.random() < 0.5) this.lobbyRest(now);
      }
    } else if (L.mode === 'park' && L.drive) {
      const c = lobbyDrive(L.drive, { x: me[0], y: me[1], z: me[3], air, climb, at: walk.t }, t);
      sx = c.sx;
      sy = c.sy;
      jump = c.jump;
      // Steht jemand im Weg (vorn, gleiche Fläche): ab und zu eine verpassen
      const foe = !air && !climb ? near(LOBBY.PUNCH_REACH - 2) : null;
      if (foe && Math.sign(foe.dx) === me[2] && now - L.punchAt > 4000 && Math.random() < 0.05) punch();
      if (L.drive.done) {
        // Oben: kurz jubeln lassen, dann wieder runter
        L.mode = 'down';
        L.until = now + 20000;
        L.downAt = now + rand(1500, 3500);
      } else if (L.drive.failed) {
        L.mode = on === 'floor' ? 'idle' : 'down';
        L.next = now + rand(2000, 6000);
        L.downAt = 0;
      }
    } else if (L.mode === 'down' && now >= L.downAt) {
      // Wieder auf den Boden: durch Bretter fallen, von Blöcken zur näheren Kante laufen (von der Spitze nach rechts)
      const p = on && on !== 'floor' && on !== 'floss' ? lobbyPlat(on) : undefined;
      if (on === 'floor') this.lobbyRest(now);
      else if (climb) sy = 1;
      else if (on === 'floss' || p?.thin) sy = 1;
      else if (p) sx = p.id === 'spitze' || me[0] - p.x0 > p.x1 - me[0] ? 1 : -1;
      else sx = me[2];
    }
    // Während Sprüngen und auf dem Turm schneller nachdenken (Haltezeiten), sonst reicht der normale Takt
    const busy = L.mode === 'park' || L.mode === 'hop' || L.mode === 'down' || L.mode === 'fight';
    if (busy && !L.fast) L.fast = setInterval(() => this.state && this.lobbyStroll(this.state), 40);
    if (!busy && L.fast) {
      clearInterval(L.fast);
      L.fast = null;
    }
    if (jump !== L.jump) {
      L.jump = jump;
      this.socket.emit('lobby:jump', jump);
    }
    const key = `${Math.round(sx * 10) / 10},${sy}`;
    // Wie der Stick am Handy: Änderungen sofort, beim Halten alle 250 ms erneut
    if (key !== L.sent || ((sx || sy) && now - L.sentAt > 250)) {
      L.sent = key;
      L.sentAt = now;
      this.socket.emit('lobby:move', { x: Math.round(sx * 10) / 10, y: sy });
    }
  }

  /** Lobby: Pause bis zur nächsten Aktion */
  private lobbyRest(now: number) {
    this.lw.mode = 'idle';
    this.lw.drive = null;
    this.lw.next = now + rand(5000, 16000);
  }

  react(s: GameState) {
    if (!this.id) return;
    if (s.phase === 'lobby') this.boardSeen.clear();
    this.lobbyStroll(s);
    const me = s.players.find((p) => p.id === this.id);
    const tag = s.phase === 'mini' ? `mini:${s.mini?.kind}` : s.phase;
    if (s.phase !== this.lastPhase) {
      if (s.phase === 'results') this.resultsEntered++;
      this.lastPhase = s.phase;
    }
    if (!this.phasesSeen.has(tag)) {
      this.phasesSeen.add(tag);
      if (this.leader) this.opts.log?.(`[${new Date().toLocaleTimeString()}] Phase: ${tag}`);
    }

    if (s.phase === 'lobby' && this.leader && me?.isVip && s.players.filter((p) => p.connected).length >= (this.opts.count ?? 1)) {
      this.once('start', async () => {
        await sleep(1500);
        this.socket.emit(
          'vip:start',
          this.opts.date
            ? { mode: 'date' }
            : this.opts.turnier
              ? this.opts.turnier.includes(',')
                ? { mode: 'turnier', playlist: 'custom', kinds: this.opts.turnier.split(',').map((k) => k.trim()) }
                : { mode: 'turnier', playlist: this.opts.turnier }
              : this.opts.game
                ? { mode: this.opts.game }
                : {
                    mode: 'party',
                    // 3 Runden = Kurzparty (Standard am Handy), 5/8 = große Party ohne Zeitbudget
                    kurzparty: (this.opts.rounds ?? 3) === 3,
                    rounds: this.opts.rounds ?? 3,
                    pool: this.opts.pool,
                    resume: this.opts.resume && !!this.state?.partyResume,
                    ...(this.opts.board ? { board: this.opts.board } : {}),
                  },
        );
      });
    }
    if (s.phase === 'results' && this.leader && me?.isVip) {
      this.once(`results-${this.resultsEntered}`, async () => {
        await sleep(4000);
        this.resultCount++;
        const drink = this.opts.game === 'drink';
        const cur = this.state ?? s;
        if (cur.partyActive && cur.results && !cur.results.final) {
          const rows = cur.results.rows.map((r) => `${r.place}. ${cur.players.find((p) => p.id === r.playerId)?.name ?? r.playerId} +${r.coins}`).join(' | ');
          this.opts.log?.(`Ergebnis ${cur.results.title}: ${cur.results.subtitle} – ${rows}`);
        }
        if (cur.session?.games && cur.results?.points) {
          const table = cur.session.rows.map((r) => `${r.rank}. ${r.name} ${r.points}${r.last !== null ? ` (+${r.last})` : ''}`).join(' | ');
          const ser = cur.session.series;
          this.opts.log?.(`Leaderboard nach ${cur.session.games} ${cur.session.games === 1 ? 'Spiel' : 'Spielen'}${ser ? ` [Serie ${ser.label}]` : ''}: ${table}`);
        }
        if (cur.turnier) {
          const t = cur.turnier;
          const table = t.table.rows.map((r) => `${r.rank}. ${r.name} ${r.points}`).join(' | ');
          this.opts.log?.(`Turnier ${t.name} – Spiel ${t.index + 1}/${t.kinds.length} (${t.kinds[t.index]}), Zwischenstand nach ${t.played}: ${table}`);
        }
        if (s.results?.final && cur.evening?.titles.length) {
          const names = cur.evening.titles.map((t) => `${t.icon} ${t.title}: ${t.playerId ? s.players.find((p) => p.id === t.playerId)?.name : t.kind} (${t.text})`).join(' | ');
          this.opts.log?.(`Titel des Abends: ${names}`);
        }
        if (this.opts.game && !drink && this.nochmalCount < (this.opts.nochmal ?? 0)) {
          if (cur.nochmal && !cur.nochmal.disabled) {
            this.nochmalCount++;
            this.opts.log?.(`Nochmal ${this.nochmalCount}/${this.opts.nochmal}: ${cur.nochmal.next}${cur.nochmal.detail ? ` · ${cur.nochmal.detail}` : ''}`);
            this.socket.emit('vip:continue', 'again');
            return;
          }
          this.opts.log?.(`Nochmal nicht möglich: ${cur.nochmal?.disabled ?? 'kein Einzelspiel-Ergebnis'}`);
        }
        const done = s.results?.final || (this.opts.game && !drink);
        if (done && !this.opts.date) {
          const rows = s.results!.rows.map((r) => `${r.place}. ${s.players.find((p) => p.id === r.playerId)?.name} (${r.detail})`).join(' | ');
          this.opts.log?.(`Endstand: ${rows}`);
          this.opts.log?.(`FERTIG – alle Phasen durchlaufen: ${[...this.phasesSeen].join(', ')}`);
          this.opts.onDone?.();
        }
        this.socket.emit('vip:continue', drink && this.resultCount >= 4 ? 'end' : undefined);
      });
    }
    if (s.phase === 'results' && s.results && s.winnerStage?.ids.includes(this.id)) this.stagePose(s);
    if (s.phase === 'story' && this.leader && s.date?.card) {
      const card = s.date.card;
      this.once(`story-${card.title}`, async () => {
        await sleep(2500);
        if (card.final) {
          this.opts.log?.(`Date vorbei: ${s.date!.totalHearts}/${s.date!.maxHearts} Herzen (${s.date!.hearts.join(', ')})`);
          this.opts.log?.(`FERTIG – alle Phasen durchlaufen: ${[...this.phasesSeen].join(', ')}`);
          setTimeout(() => this.opts.onDone?.(), 300);
        }
        this.socket.emit('story:next');
      });
    }
    // Würfeln: alle gleichzeitig – meist nach 1–5 s, ab und zu lässt sich ein Bot Zeit (kein Zeitlimit: das Brett wartet)
    if (s.phase === 'board' && s.board?.sub === 'roll' && s.board.order.includes(this.id) && !(this.id in s.board.rolls)) {
      const key = `roll-${s.board.round}`;
      if (!this.boardSeen.has(key)) {
        this.boardSeen.add(key);
        // Item vor dem Würfeln einsetzen (je nach Lage, `botUseItem`); das Taxi ersetzt den Wurf, der Tauschring braucht ein Ziel
        const item = s.board.items?.[this.id];
        const plan = botUseItem(s.board, this.id);
        setTimeout(() => {
          if (plan.use && item) {
            this.socket.emit('board:item', plan.target ? { target: plan.target } : undefined);
            this.opts.log?.(`${this.name} setzt ${ITEM_INFO[item].title} ein${plan.target ? ` (mit ${this.state?.players.find((p) => p.id === plan.target)?.name ?? plan.target})` : ''}`);
          }
          if (!plan.use || item !== 'taxi') this.socket.emit('board:roll');
        }, Math.random() < 0.1 ? rand(6000, 12000) : rand(1000, 5000));
      }
    }
    // Entscheidungen am Brett: Cocktail immer kaufen, am Kiosk passend einkaufen, an der Gabelung zur Bar (wenn sie dort steht),
    // Teleport (Gartenbahn/Fähre/Seilbahn), wenn die Bar dann näher ist, Showdown meist gegen den Führenden
    if (s.phase === 'board' && s.board?.sub === 'moving' && s.board.ask?.playerId === this.id) {
      const b = s.board;
      const ask = b.ask!;
      this.once(`ask-${ask.seq}`, async () => {
        await sleep(rand(600, 2200));
        let choice: unknown = null;
        if (ask.kind === 'bar') choice = true;
        else if (ask.kind === 'shop') choice = botShopPick(b, this.id!, ask.offer ?? []);
        else if (ask.kind === 'bahn') choice = botBahn(b, ask);
        else if (ask.kind === 'showdown') choice = botShowdownPick(b, ask);
        else choice = ask.barOnLong ? 'long' : Math.random() < 0.5 ? 'long' : 'short';
        this.opts.log?.(`${this.name} entscheidet (${ask.kind}): ${ask.kind === 'showdown' ? this.state?.players.find((p) => p.id === choice)?.name ?? String(choice) : String(choice)}`);
        this.socket.emit('board:answer', { seq: ask.seq, choice });
      });
    }
    // Blitz-Spiel / Showdown: bereit, dann je nach Spiel tippen, stoppen oder ziehen
    if (s.phase === 'board' && s.board?.blitz && s.board.blitz.ids.includes(this.id)) this.boardBlitz(s.board.blitz);
    // Duell „Teilen oder Klauen“: 60 % teilen
    if (s.phase === 'board' && s.board?.duel?.sub === 'choose') {
      const d = s.board.duel;
      if ((d.a === this.id || d.b === this.id) && !d.chosen.includes(this.id)) {
        this.once(`duel-${d.seq}`, async () => {
          await sleep(rand(800, 3000));
          const pick = Math.random() < 0.6 ? 'share' : 'steal';
          this.opts.log?.(`${this.name} im Duell: ${pick}`);
          this.socket.emit('board:duel', { seq: d.seq, pick });
        });
      }
    }
    // Spiele-Roulette: nach 1–4 s abstimmen – gut die Hälfte schließt sich einer schon abgegebenen Stimme an
    if (s.phase === 'board' && s.board?.sub === 'roulette' && s.board.roulette?.pick === null && s.board.order.includes(this.id) && !(this.id in s.board.roulette.votes)) {
      const r = s.board.roulette;
      this.once(`vote-${r.seq}`, async () => {
        await sleep(rand(1000, 4000));
        const now = this.state?.board?.roulette;
        if (!now || now.seq !== r.seq || now.pick !== null) return;
        const cast = Object.values(now.votes);
        const idx = cast.length && Math.random() < 0.55 ? cast[Math.floor(Math.random() * cast.length)] : Math.floor(Math.random() * now.offers.length);
        this.opts.log?.(`${this.name} stimmt für ${now.offers[idx]}`);
        this.socket.emit('board:vote', { seq: now.seq, idx });
      });
    }
    if (s.phase === 'board' && s.board?.sub === 'roulette' && s.board.roulette?.pick != null && this.leader) {
      const r = s.board.roulette;
      if (!this.boardSeen.has(`roulette-${r.seq}`)) {
        this.boardSeen.add(`roulette-${r.seq}`);
        const counts = r.offers.map((k, i) => `${k} ${Object.values(r.votes).filter((v) => v === i).length}`).join(', ');
        const budget = s.board.budget ? ` · Zeit ${Math.round(s.board.budget.usedMs / 60_000)}/${Math.round(s.board.budget.totalMs / 60_000)} min${s.board.budget.tight ? ' (knapp)' : ''}` : '';
        this.opts.log?.(`Roulette: ${counts} → ${r.offers[r.pick!]}${r.tied ? ' (Los)' : ''}${budget}`);
      }
    }
    if (s.phase === 'board' && s.board?.blitz?.sub === 'done' && this.leader) {
      const z = s.board.blitz;
      if (!this.boardSeen.has(`blitz-done-${z.seq}`)) {
        this.boardSeen.add(`blitz-done-${z.seq}`);
        const nm = (id: string) => s.players.find((p) => p.id === id)?.name ?? id;
        const rows = (z.places ?? []).map((g, i) => `${i + 1}. ${g.map((id) => `${nm(id)} ${blitzValue(z.kind, z.scores[id])}`).join(' = ')}`).join(' | ');
        this.opts.log?.(`${z.mode === 'showdown' ? 'Showdown' : 'Blitz'} ${BLITZ_SPIELE[z.kind].title}: ${rows || 'niemand'} → ${z.result}`);
      }
    }
    if (s.phase === 'board' && s.board?.sub === 'standings' && this.leader && s.board.standings) {
      const st = s.board.standings;
      if (!this.boardSeen.has(`standings-${st.round}`)) {
        this.boardSeen.add(`standings-${st.round}`);
        const nm = (id: string) => s.players.find((p) => p.id === id)?.name ?? id;
        this.opts.log?.(`Zwischenstand nach Runde ${st.round}: ${st.rows.map((r) => `${r.place}. ${nm(r.id)} ${r.cocktails}C ${r.coins}M${r.prev !== null && r.prev !== r.place ? (r.prev > r.place ? ' ▲' : ' ▼') : ''}`).join(' | ')}`);
      }
    }
    if (s.phase === 'board' && s.board?.sub === 'ranking' && this.leader && s.board.ranking) {
      const r = s.board.ranking;
      if (r.shown && !this.boardSeen.has(`ranking-${r.shown}`)) {
        this.boardSeen.add(`ranking-${r.shown}`);
        const nm = (id: string) => s.players.find((p) => p.id === id)?.name ?? id;
        const step = r.steps[r.shown - 1];
        const place = r.rows.find((row) => row.id === step[0])?.place ?? 0;
        this.opts.log?.(`Rangliste: ${place > 4 ? 'ab Platz 5' : `Platz ${place}`}: ${step.map(nm).join(', ')}`);
      }
    }
    if (s.phase === 'board' && s.board?.duel?.sub === 'done' && this.leader) {
      const d = s.board.duel;
      if (!this.boardSeen.has(`duel-${d.seq}`)) {
        this.boardSeen.add(`duel-${d.seq}`);
        this.opts.log?.(`Duell: ${d.result}`);
      }
    }
    if (s.phase === 'board' && s.board?.sub === 'bonus' && this.leader && s.board.bonus?.revealed) {
      const b = s.board.bonus;
      const a = b.awards[b.shown - 1];
      if (!this.boardSeen.has(`bonus-${b.shown}`)) {
        this.boardSeen.add(`bonus-${b.shown}`);
        this.opts.log?.(`Bonus ${a.title}: ${a.winners.map((id) => s.players.find((p) => p.id === id)?.name).join(', ')} (${a.value} ${a.unit})`);
      }
    }
    // Bot als VIP (nur, wenn kein Mensch da ist): Info-Screens (Auflösung, Intro, Zwischenstand) nach ~2 s weiterschalten –
    // so wie ein Mensch „Weiter“ im VIP-Menü drücken würde. Züge/Abstimmungen überspringt er nicht (die Bots spielen sie).
    if (me?.isVip && s.skippable?.info && (s.phase === 'mini' || s.phase === 'board')) {
      const label = s.skippable.label;
      const tag = this.stepTag(s);
      this.once(`vip-skip-${tag}-${label}`, async () => {
        await sleep(2000);
        const now = this.state;
        if (now?.skippable?.label === label && this.stepTag(now) === tag) this.socket.emit('vip:skip');
      });
    }

    // Regelkarte bzw. Aufwärmrunde vor dem Spiel: Bots sind sofort bereit – und stehen in der Aufwärmrunde still
    // (sie reagieren nur in Phase `mini`), damit Menschen in Ruhe die Steuerung ausprobieren können
    if (s.phase === 'intro' && s.intro && !s.intro.ready.includes(this.id)) {
      const it = s.intro;
      this.once(`intro-${it.seq}`, async () => {
        if (this.leader) {
          const teams = it.teams ? ` · ${it.teams.label} (${TEAM_INFO.A.short} ${it.teams.A.length} / ${TEAM_INFO.B.short} ${it.teams.B.length})` : '';
          const humans = it.ids.filter((id) => !s.players.find((p) => p.id === id)?.bot).length;
          const what = it.warm ? 'Aufwärmrunde' : 'Regelkarte';
          this.opts.log?.(`[${new Date().toLocaleTimeString()}] ${what}: ${it.kind}${it.short ? ' (bekannt)' : ''}${teams}${humans ? ` – wartet auf ${humans} Mensch(en)` : ''}`);
        }
        await sleep(rand(150, 500));
        this.socket.emit('intro:ready');
      });
    }

    if (s.phase !== 'mini' || !s.mini) return;

    const m = s.mini;
    // Zuschauer: Emotes, Wetten, Geister-Aktionen (Arena/Sumo)
    spectatorBot(this, s);
    if (m.kind === 'flunky') {
      const f = m.state;
      const turn = `${s.miniSeq ?? 0}-${f.turnTeam}-${f.throws[f.turnTeam]}`;
      if (f.sub === 'aim' && f.throwerId === this.id && this.fkThrown !== turn) {
        this.once('fk-throw', async () => {
          this.fkThrown = turn;
          // Zielen wie ein Mensch: Pfeil in ein paar Schritten auf die Flasche drehen (TV zeigt ihn), dann werfen –
          // Genauigkeit je nach Bot-Stärke (leicht ≈ Anfänger, profi ≈ geübt)
          const skill = (Object.keys(HUMAN) as BotSkill[]).find((k) => HUMAN[k] === this.human) ?? 'normal';
          const plan = flunkyBotThrow(f, FLUNKY_THROWERS[skill]);
          await sleep(rand(400, 900));
          const steps = 3 + Math.floor(rand(0, 4));
          for (let i = 1; i <= steps; i++) {
            const now = this.state?.mini;
            if (now?.kind !== 'flunky' || now.state.sub !== 'aim' || now.state.throwerId !== this.id) return;
            this.send('aim', { aim: Math.round(((plan.aim * i) / steps) * 1000) / 1000 });
            await sleep(rand(140, 280));
          }
          await sleep(rand(300, 900));
          const now = this.state?.mini;
          if (now?.kind !== 'flunky' || now.state.sub !== 'aim' || now.state.throwerId !== this.id) return;
          this.send('throw', plan);
        });
      }
      if (f.sub === 'chug') {
        const drinking = f.teams[f.turnTeam].includes(this.id) && f.beer[this.id] > (f.sipFloor[this.id] ?? 0);
        if (drinking || f.runnerId === this.id) {
          this.once('tap', async () => {
            for (let i = 0; i < 6; i++) {
              this.send('tap');
              await sleep(rand(70, 140));
            }
          });
        }
      }
    }

    if (m.kind === 'wwe' && m.state.sub === 'question' && !m.state.voted.includes(this.id)) {
      this.once(`wwe-${m.state.round}`, async () => {
        await sleep(rand(1000, 4000));
        const ids = Object.keys(m.state.points);
        this.send('vote', { target: ids[Math.floor(Math.random() * ids.length)] });
      });
    }

    if (m.kind === 'sprint') {
      const sp = m.state;
      if (sp.sub === 'go' && sp.times[this.id] === null) {
        this.once(`sprint-${sp.goSeq}`, async () => {
          const ms = rand(180, 600);
          await sleep(ms);
          this.send('tap', { seq: sp.goSeq, ms: Math.round(ms) });
        });
      }
      if (sp.sub === 'wait' && Math.random() < 0.01) this.send('tap', { seq: -1, ms: 0 }); // seltener Fehlstart
    }

    if (m.kind === 'descent' && m.state.sub === 'run') {
      const r = m.state.runners[this.id];
      if (r && !r.finished && !r.stunned && r.jumpLeft === 0) {
        // Um die eigene Reaktionszeit vorausplanen: Der Sprung kommt erst so viel später an
        const t = this.reactMs / 1000;
        const stoneBehind = m.state.stones.some((st) => r.s - st.s > 0 && r.s - st.s < 20 + (DESCENT.STONE_SPEED - DESCENT.SPEED) * t);
        const obAhead = DESCENT_OBSTACLES.some((o) => o.s - r.s - DESCENT.SPEED * t > 3 && o.s - r.s - DESCENT.SPEED * t < 16);
        if ((stoneBehind || obAhead) && Math.random() < 0.85) this.send('jump');
      }
    }

    if (m.kind === 'rhythm') rhythmusBot(this, m.state, this.human.noise);

    if (m.kind === 'wrap' && m.state.sub === 'build') {
      const p = m.state.players[this.id];
      if (p && !p.done) {
        this.once('wrap', async () => {
          await sleep(rand(700, 1400));
          const item = Math.random() < 0.8 ? WRAP_RECIPE[p.step] : WRAP_DISTRACTORS[Math.floor(Math.random() * 3)];
          this.send('grab', { item });
        });
      }
    }

    if (m.kind === 'stars' && m.state.sub === 'draw') {
      const st = m.state;
      this.once(`stars-${st.round}-${st.found.length}`, async () => {
        await sleep(rand(900, 1800));
        const edges = solveConstellation(st.name, st.stars);
        const open = edges.filter(([a, b]) => !st.found.some(([x, y]) => (x === a && y === b) || (x === b && y === a)));
        if (!open.length) return;
        if (Math.random() < 0.12) {
          const ids = st.stars.map((s2) => s2.id);
          this.send('link', { a: ids[0], b: ids[ids.length - 1] });
        } else {
          const [a, b] = open[Math.floor(Math.random() * open.length)];
          this.send('link', { a, b });
        }
      });
    }

    if (m.kind === 'nhie' && m.state.sub === 'question' && !m.state.answered.includes(this.id)) {
      this.once(`nhie-${m.state.round}`, async () => {
        await sleep(rand(800, 3000));
        this.send('answer', { have: Math.random() < 0.45 });
      });
    }
    // Busfahrer: meist die wahrscheinlichste Antwort, ab und zu aus dem Bauch heraus
    if (m.kind === 'hilo' && m.state.sub === 'guess' && m.state.sips[this.id] !== undefined && !m.state.chosen.includes(this.id)) {
      const st = m.state;
      this.once(`hilo-${st.round}`, async () => {
        await sleep(rand(800, 3500));
        this.send('guess', { round: st.round, tipp: busBotTipp(st.fragen[st.step], st.cards, st.options) });
      });
    }
    // Busfahrer-Pyramide: passende Handkarte (nur privat bekannt) ablegen, Schlücke an einen zufälligen Mitspieler
    if (m.kind === 'hilo' && m.state.sub === 'pyr' && m.state.pyr) {
      const st = m.state;
      const pyr = st.pyr!;
      const p = this.priv?.kind === 'hilo' && this.priv.state.idx === pyr.idx ? this.priv.state : null;
      if (p && p.match.length && !p.decided) {
        this.once(`hilo-pyr-${pyr.idx}-${p.hand.length}`, async () => {
          await sleep(rand(900, 2600));
          const others = Object.keys(st.sips).filter((id) => id !== this.id);
          const to = others[Math.floor(Math.random() * others.length)];
          if (to) this.send('lay', { idx: pyr.idx, to, suit: p.hand[p.match[0]].suit });
        });
      }
    }
    if (m.kind === 'bomb' && m.state.sub === 'pass' && m.state.holder === this.id) {
      this.once(`bomb-${m.state.passSeq}`, async () => {
        await sleep(rand(1200, 3500));
        this.send('pass');
      });
    }

    if (m.kind === 'kingscup') kingsBot(this, m.state);

    if (m.kind === 'sup' && m.state.sub === 'race') {
      const b = m.state.boards.find((bb) => bb.left === this.id || bb.right === this.id);
      if (b && !b.finished && !b.fallen) {
        this.once('sup', async () => {
          await sleep(rand(230, 380));
          const ahead = m.state.obstacles.find((o) => !o.gone && o.x > b.x && o.x - b.x < 70 && Math.abs(o.y - b.y) < o.r + 14);
          const targetY = ahead ? (ahead.y > b.y ? ahead.y - 34 : ahead.y + 34) : b.y;
          const want = Math.max(-0.5, Math.min(0.5, (targetY - b.y) / 60));
          const sides: ('left' | 'right')[] = b.left === b.right ? [b.strokes.left <= b.strokes.right ? 'left' : 'right'] : [b.left === this.id ? 'left' : 'right'];
          for (const side of sides) {
            const ok = side === 'left' ? b.heading <= want + 0.12 && b.balance < 0.55 : b.heading >= want - 0.12 && b.balance > -0.55;
            if (ok) this.send('paddle', { side });
          }
        });
      }
    }

    if (m.kind === 'turm' && m.state.sub === 'play') {
      const lane = m.state.lanes.find((l) => l.id === this.id);
      const act = lane?.active;
      if (lane && act) {
        this.once(`turm-${act.id}`, async () => {
          const plan = planTurm(lane);
          await sleep(rand(250, 600));
          for (let i = 0; i < (plan.rot - act.rot + 4) % 4; i++) {
            this.send('rotate');
            await sleep(rand(110, 200));
          }
          const cur = () => {
            const s2 = this.state?.mini?.kind === 'turm' ? this.state.mini.state : null;
            return s2?.lanes.find((l) => l.id === this.id)?.active;
          };
          for (let i = 0; i < 40; i++) {
            const a = cur();
            if (!a || a.id !== act.id) return;
            const dx = plan.x - a.x;
            if (Math.abs(dx) < 1) break;
            this.send('shift', { dir: Math.sign(dx) });
            await sleep(rand(100, 170));
          }
          await sleep(rand(100, 400));
          if (cur()?.id === act.id) this.send('drop', { on: true });
          for (let i = 0; i < 60 && cur()?.id === act.id; i++) await sleep(100);
          this.send('drop', { on: false });
        });
      }
    }

    if (m.kind === 'koffer' && m.state.sub === 'play') {
      const car = m.state.cars.find((c) => c.owners.includes(this.id));
      const act = car?.active;
      if (car && act && act.owner === this.id) {
        this.once(`koffer-${act.id}`, async () => {
          const plan = planKoffer(car);
          await sleep(rand(250, 600));
          for (let i = 0; i < (plan.rot - act.rot + 4) % 4; i++) {
            this.send('rotate');
            await sleep(rand(110, 200));
          }
          const cur = () => {
            const s2 = this.state?.mini?.kind === 'koffer' ? this.state.mini.state : null;
            return s2?.cars.find((c) => c.id === car.id)?.active;
          };
          for (let i = 0; i < 50; i++) {
            const a = cur();
            if (!a || a.id !== act.id) return;
            const dx = plan.x - a.x;
            if (Math.abs(dx) < 1) break;
            this.send('shift', { dir: Math.sign(dx) });
            await sleep(rand(90, 160));
          }
          await sleep(rand(100, 400));
          if (cur()?.id === act.id) this.send('drop', { on: true });
          for (let i = 0; i < 60 && cur()?.id === act.id; i++) await sleep(100);
          this.send('drop', { on: false });
        });
      }
    }

    if (m.kind === 'tidy' && m.state.sub === 'play' && m.state.players[this.id]) {
      // Besen voran: hinter die Sache, dann zum Korb schieben (server/tidybot.ts) – mit frischem Stand nach der Reaktionszeit
      this.once('tidy', async () => {
        await sleep(90);
        const cur = this.state?.mini?.kind === 'tidy' ? this.state.mini.state : null;
        if (!cur || cur.sub !== 'play') return;
        const mv = tidyBot(cur, this.id, this.tidyMem);
        this.send('stick', { x: Math.round(mv.x * 100) / 100, y: Math.round(mv.y * 100) / 100 });
        if (mv.dash) this.send('dash');
      });
    }

    if (m.kind === 'flieger' && m.state.sub === 'fly') {
      const p = this.priv?.kind === 'flieger' ? this.priv.state : null;
      for (const h of p?.botHints ?? []) {
        const c = p!.panel.find((x) => x.id === h.c);
        if (!c) continue;
        this.once(`fl-${h.c}`, async () => {
          // "Zuhören" dauert – und manchmal greift man daneben
          await sleep(rand(1200, 4000));
          if (Math.random() < 0.15) {
            const wrong = p!.panel[Math.floor(Math.random() * p!.panel.length)];
            this.send('act', { c: wrong.id, v: Math.floor(Math.random() * Math.max(1, wrong.labels.length)) });
            return;
          }
          if (c.type === 'tap') {
            for (let i = 0; i < h.taps; i++) {
              this.send('act', { c: c.id });
              await sleep(rand(90, 180));
            }
          } else {
            this.send('act', { c: c.id, v: h.v });
          }
          await sleep(300);
        });
      }
    }
    if (m.kind === 'kurve') this.playKurve(m.state);
    if (m.kind === 'arena') {
      const me2 = m.state.players[this.id];
      if (m.state.sub === 'play' && me2?.alive) {
        this.once('arena', async () => {
          await sleep(rand(15, 35));
          const cur = this.state?.mini?.kind === 'arena' ? this.state.mini.state : null;
          if (cur?.sub === 'play') this.arenaThink(cur);
        });
      } else if (this.arenaStick) {
        this.arenaStick = false;
        this.send('stick', { x: 0, y: 0 });
      }
    }

    if (m.kind === 'bowling' && m.state.sub === 'aim' && m.state.turn === this.id) {
      const bw = m.state;
      this.once(`bowl-${bw.aimSeq}`, async () => {
        // Ziel: neben den Kopfpin; gelegentlich mit Drall von außen in die Pocket (Linksdrall → 1-3, Rechtsdrall → 1-2)
        const speed = rand(0.45, 0.95);
        const side = Math.random() < 0.5 ? -1 : 1;
        const spin = Math.random() < 0.4 ? -side * rand(0.3, 0.85) : 0;
        const plan = aimFor(spin, speed, side * (spin ? POCKET_X : rand(2, 9))) ?? { start: 0, angle: 0 };
        // mit Streuung wie ein Mensch (Start ±6 cm, Richtung, Drall ±15 %)
        const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.4;
        const start = Math.max(-1, Math.min(1, plan.start + gauss() * 0.15));
        // Startposition einstellen (sieht man auf dem TV), dann werfen
        await sleep(rand(500, 900));
        this.send('aim', { start: Math.round((start / 2) * 20) / 20 });
        await sleep(rand(300, 600));
        this.send('aim', { start });
        await sleep(rand(500, 1200));
        this.send('throw', { seq: bw.aimSeq, start, speed, angle: plan.angle + gauss() * 0.08, spin: spin * (1 + gauss() * 0.15) });
      });
    }

    if (m.kind === 'boule' && m.state.sub === 'aim' && m.state.turn === this.id) this.boulePlay(m.state);

    if (m.kind === 'darts' && m.state.sub === 'throw') this.dartsPlay(m.state);

    if (m.kind === 'enten' && (m.state.sub === 'play' || m.state.sub === 'banner')) {
      const en = m.state;
      const me2 = en.players[this.id];
      if (me2) {
        this.once('enten', async () => {
          await sleep(rand(55, 85));
          if (me2.ammo === 0 && !me2.reloading) {
            await sleep(rand(150, 450));
            this.send('reload');
            return;
          }
          const birds = en.targets.filter((t) => t.kind !== 'float' && (t.st === 'fly' || t.st === 'escape') && t.y < 200);
          let target = birds.find((t) => t.id === this.aimTarget);
          if (!target || Math.random() < 0.01) {
            target = [...birds].sort((a, b) => Math.hypot(a.x - this.aim.x, a.y - this.aim.y) - Math.hypot(b.x - this.aim.x, b.y - this.aim.y))[0];
            this.aimTarget = target?.id ?? null;
          }
          if (!target) {
            this.aim.x += (200 - this.aim.x) * 0.05 + rand(-2, 2);
            this.aim.y += (120 - this.aim.y) * 0.05 + rand(-2, 2);
            this.send('aim', { x: this.aim.x, y: this.aim.y });
            return;
          }
          // Mit Verzögerung + Zittern hinterherziehen, etwas vorhalten
          const tx = target.x + target.vx * 0.12;
          const ty = target.y + target.vy * 0.12;
          this.aim.x += (tx - this.aim.x) * rand(0.25, 0.45) + rand(-3, 3);
          this.aim.y += (ty - this.aim.y) * rand(0.25, 0.45) + rand(-3, 3);
          this.send('aim', { x: Math.round(this.aim.x * 10) / 10, y: Math.round(this.aim.y * 10) / 10 });
          const d = Math.hypot(tx - this.aim.x, ty - this.aim.y);
          if (en.sub === 'play' && d < 12 && !me2.reloading && Date.now() - this.lastFire > 300 && Math.random() < 0.6) {
            this.lastFire = Date.now();
            this.send('shoot', { x: this.aim.x + rand(-2, 2), y: this.aim.y + rand(-2, 2) });
          }
        });
      }
    }

    if (m.kind === 'ttt') this.playTtt(m.state);

    if (m.kind === 'verstecken') this.playVerstecken(m.state);

    if (m.kind === 'parcours') this.parcours(m.state);

    if (m.kind === 'kart' && m.state.sub === 'race') {
      const k = m.state;
      const car = k.karts[this.id];
      if (car && !car.finished) {
        this.once('kart', async () => {
          await sleep(rand(80, 130));
          const speed = Math.hypot(car.vx, car.vy);
          const ap = autopilot(getTrack(k.track), car.x, car.y, car.angle, Math.max(40, speed), this.kartLane);
          // etwas menschliche Unschärfe
          const steer = Math.max(-1, Math.min(1, ap.steer + rand(-0.15, 0.15)));
          // Driften in Kurven (mit Hysterese, damit die Ladung nicht verloren geht), bremsen nur wenn's eng wird
          if (!this.kartDrift && Math.abs(ap.steer) > 0.55 && speed > 50 && !car.offroad) this.kartDrift = Math.random() < 0.6;
          else if (this.kartDrift && (Math.abs(ap.steer) < 0.2 || speed < 30)) this.kartDrift = false;
          // Gas rastet ein: einmal antippen (gas true → false), BREMSE löst es – danach neu antippen
          const brake = ap.brake && !this.kartDrift && Math.random() < 0.5;
          this.send('steer', { x: Math.round(steer * 100) / 100, gas: !car.auto && !brake, brake, drift: this.kartDrift });
          if (car.item) {
            if (!this.kartItemAt) this.kartItemAt = Date.now() + rand(600, 3500);
            if (Date.now() >= this.kartItemAt) {
              this.kartItemAt = 0;
              this.send('item');
            }
          }
          if (Math.random() < 0.01) this.kartLane = rand(-6, 6);
        });
      }
    }

    if (m.kind === 'igel') igelBot(this, m.state);

    // Smash-Arena: Bots wählen im Countdown bzw. in der Aufwärmrunde einmal zufällig eine Figur (SMASH_CHAR=<id>: alle diese,
    // SMASH_FUERST=1: alle Finsterfürst), so werden alle Figuren mitgetestet
    if (m.kind === 'smash' && m.state.pick && m.state.fighters[this.id]) {
      const env = process.env.SMASH_CHAR;
      this.smashPick ??= isSmashChar(env) ? env : process.env.SMASH_FUERST === '1' ? 'fuerst' : SMASH_CHAR_IDS[Math.floor(Math.random() * SMASH_CHAR_IDS.length)];
      const want = this.smashPick;
      if ((m.state.fighters[this.id].char ?? 'self') !== want) {
        this.once(`smash-char-${s.miniSeq ?? 0}`, async () => {
          await sleep(rand(100, 600));
          this.send('char', { c: want });
        });
      }
    }

    if (m.kind === 'smash' && m.state.sub === 'fight') {
      const me2 = m.state.fighters[this.id];
      if (me2?.state === 'fight') this.once('smash', async () => {
        await sleep(rand(50, 110));
        this.smashBrain(m.state, me2);
      });
    }

    if (m.kind === 'golf') golfBot(this, m.state, () => (this.state?.mini?.kind === 'golf' ? this.state.mini.state : null));

    if (m.kind === 'grill') {
      const st = m.state;
      this.once('grill', async () => {
        grillBot(this, st);
        await sleep(rand(90, 140));
      });
    }

    if (m.kind === 'umzug') {
      const st = m.state;
      this.once('umzug', async () => {
        umzugBot(this, st);
        await sleep(rand(80, 120));
      });
    }

    if (m.kind === 'stillepost') {
      const sp = m.state;
      const p = this.priv?.kind === 'stillepost' && this.priv.state.round === sp.round ? this.priv.state : null;
      const key = `${sp.sub}-${sp.round}-${sp.chain}`;
      if (p && !p.done && (p.task === 'write' || p.task === 'describe' || p.task === 'draw') && !this.postDone.has(key)) {
        this.postDone.add(key);
        this.once(`sp-${key}`, async () => {
          await sleep(rand(1500, 5000));
          if (p.task === 'draw') this.send('drawing', { round: sp.round, drawing: randomDrawing(), done: true });
          else {
            const text = POST_PROMPTS[Math.floor(Math.random() * POST_PROMPTS.length)];
            this.send('text', { round: sp.round, text: p.task === 'describe' ? `${text}?` : text, done: true });
          }
        });
      }
      if (p?.task === 'vote' && p.myVote === null && !this.postDone.has(key)) {
        const options = sp.entries.map((_, i) => i).filter((i) => !p.own.includes(i));
        if (options.length) {
          this.postDone.add(key);
          this.once(`sp-${key}`, async () => {
            await sleep(rand(800, 3000));
            this.send('vote', { entry: options[Math.floor(Math.random() * options.length)] });
          });
        }
      }
      // Bot-VIP führt die Vorführung weiter (sonst bleibt sie hängen)
      if (me?.isVip && (sp.sub === 'reveal' || sp.sub === 'tally')) {
        this.once(`sp-next-${sp.sub}-${sp.chain}-${sp.shown}`, async () => {
          await sleep(sp.sub === 'tally' ? 2500 : 1200);
          const s2 = this.state?.mini?.kind === 'stillepost' ? this.state.mini.state : null;
          if (s2 && s2.sub === sp.sub && s2.chain === sp.chain && s2.shown === sp.shown) this.socket.emit('vip:mini', 'next');
        });
      }
    }

    if (m.kind === 'sprueche') this.quipStep(m.state, !!me?.isVip);

    if (m.kind === 'fangen' && (m.state.sub === 'chase' || m.state.sub === 'intro')) {
      const st = m.state;
      this.once('fangen', async () => {
        await sleep(100);
        if (st.round !== this.fg.round) this.fg = { round: st.round, seen: new Set(), goal: null, until: 0 };
        if ((st.runners ?? [st.runner]).includes(this.id)) fangenRunner(this, st);
        else if (st.hunters[this.id] && st.sub === 'chase') fangenHunter(this, st, this.fg);
      });
    }

    if (m.kind === 'sumo') sumoBot(this, m.state);

    if (m.kind === 'wackel') wackelBot(this, m.state);

    if (m.kind === 'skisprung' || m.kind === 'teppich' || m.kind === 'kugel') balanceBot(this, m.kind, m.state);

    if (m.kind === 'bogen') bogenBot(this, m.state);

    if (m.kind === 'angeln') angelBot(this, m.state);

    if (m.kind === 'sekt') sektBot(this, m.state);

    if (m.kind === 'suess') suessBot(this, m.state);

    if (m.kind === 'spion') spionBot(this, m.state);

    if (m.kind === 'autoball') afbBot(this, m.state);

    if (m.kind === 'kopfball' || m.kind === 'kopfkorb') kopfBot(this, m.state);

    if (m.kind === 'uboot') ubootBot(this, m.state);

    if (m.kind === 'drache') dracheBot(this, m.state);

    if (m.kind === 'geist' && m.state.sub === 'play') {
      const g = m.state;
      const p = this.priv?.kind === 'geist' ? this.priv.state : null;
      if (p) this.once('geist', async () => {
        await sleep(rand(100, 160));
        const dir = p.role === 'ghost' ? this.geistGhost(g, p.x, p.y, p.lit) : this.geistHunter(g, p.fear);
        if (dir) this.send('stick', { x: Math.round(dir.x * 100) / 100, y: Math.round(dir.y * 100) / 100 });
      });
    }

    if (m.kind === 'tourist') tourBot(this, m.state);

    if (m.kind === 'werwolf') wolfBot(this, m.state);

    if (m.kind === 'wolfrunde') wolfrundeBot(this, m.state, !!me?.isVip);

    if (m.kind === 'pixel') pixBot(this, m.state);

    if (m.kind === 'wpistole') wpistBot(this, m.state);

    if (m.kind === 'zauber') zaubBot(this, m.state);

    if (m.kind === 'funk') funkBot(this, m.state);
    if (m.kind === 'schaetz') schaetzBot(this, m.state);
    if (m.kind === 'lexikon') lexikonBot(this, m.state, !!me?.isVip);
    if (m.kind === 'lieder') liederBot(this, m.state);
    if (m.kind === 'band') bandBot(this, m.state);
    if (m.kind === 'maexchen') maexBot(this, m.state, () => (this.state?.mini?.kind === 'maexchen' ? this.state.mini.state : null));
    if (m.kind === 'werwars') werwarsBot(this, m.state, !!me?.isVip);
    if (m.kind === 'maler') malerBot(this, m.state);
    if (m.kind === 'auktion') auktionBot(this, m.state);
    if (m.kind === 'stirn') stirnBot(this, m.state, !!me?.isVip);
    if (m.kind === 'werbinich') werbinichBot(this, m.state, !!me?.isVip);
    if (m.kind === 'geheimcode') geheimcodeBot(this, m.state);
    if (m.kind === 'entschaerfer') entschaerferBot(this, m.state);
    if (m.kind === 'blitz') blitzBot(this, m.state, this.human.miss);
    if (m.kind === 'kartoffel') kartoffelBot(this, m.state, this.human);
    if (m.kind === 'kletter') {
      // Fester Wirt (das Bot-Gedächtnis hängt daran)
      this.klHost ??= { id: this.id, send: (a, p) => this.send(a, p), sendTimed: (a, p) => this.sendTimed(a, p), sendAt: (a, p, at) => this.sendAtTime(a, p, at), lag: () => this.lag(), now: () => Date.now() };
      this.klHost.id = this.id;
      kletterBot(this.klHost, m.state);
    }

    if (m.kind === 'murder') {
      const ms = m.state;
      const p = this.priv?.kind === 'murder' ? this.priv.state : null;
      if (!p) return;
      if (ms.sub === 'tasks') {
        this.once('murder-task', async () => {
          if (p.killTarget && Math.random() < 0.5) {
            await sleep(rand(300, 800));
            this.send('kill');
            return;
          }
          if (p.bodyHere) {
            await sleep(rand(500, 1500));
            this.send('report');
            return;
          }
          if (p.room === null || p.doneRooms.includes(p.room) || Math.random() < 0.02) {
            const open = ROOMS.map((_, i) => i).filter((i) => !p.doneRooms.includes(i));
            const room = open.length ? open[Math.floor(Math.random() * open.length)] : Math.floor(Math.random() * ROOMS.length);
            await sleep(rand(400, 1200));
            this.send('room', { room });
            return;
          }
          await sleep(rand(80, 160));
          this.send('task');
        });
      }
      if (ms.sub === 'meeting' && this.leader) {
        this.once(`meet-${ms.phaseNo}`, async () => {
          await sleep(4000);
          this.socket.emit('vip:mini', 'skip');
        });
      }
      if (ms.sub === 'vote' && p.alive && !p.myVote) {
        this.once(`vote-${ms.phaseNo}`, async () => {
          await sleep(rand(800, 2500));
          const alive = Object.keys(ms.alive).filter((id) => ms.alive[id] && id !== this.id);
          const target = Math.random() < 0.2 ? 'skip' : alive[Math.floor(Math.random() * alive.length)];
          this.send('vote', { target });
        });
      }
    }
  }

  /** Einfache KI: herumlaufen, Sachen aufheben, Verräter jagen Einzelgänger, Unschuldige wehren sich */
  private playTtt(t: TttState) {
    const p = this.priv?.kind === 'ttt' ? this.priv.state : null;
    const mem = this.ttt;
    if (t.round !== mem.round) {
      mem.round = t.round;
      mem.grudges.clear();
      mem.goal = null;
      mem.hunt = null;
      mem.lightGoal = false;
      mem.lastAttack = t.attacks.at(-1)?.seq ?? 0;
    }
    if (!p || t.sub !== 'play' || !p.alive) return;
    // Was ist passiert? Wer hat mich (oder jemanden) angegriffen?
    for (const a of t.attacks) {
      if (a.seq <= mem.lastAttack) continue;
      mem.lastAttack = a.seq;
      if (!a.by || a.by === this.id || p.partners.includes(a.by)) continue;
      if (a.target === this.id) mem.grudges.add(a.by);
      else if (a.ko && p.role !== 'traitor' && Math.random() < 0.6) mem.grudges.add(a.by);
    }
    for (const g of mem.grudges) if (!t.alive[g]) mem.grudges.delete(g);

    this.once('ttt', async () => {
      await sleep(rand(70, 130));
      const me = { x: p.x, y: p.y };
      const dist = (o: { x: number; y: number }) => Math.hypot(o.x - me.x, o.y - me.y);
      const visible = Object.entries(t.players).filter(([id]) => id !== this.id);

      // Ziel wählen
      let target: [string, { x: number; y: number }] | undefined;
      const grudge = visible.filter(([id]) => mem.grudges.has(id)).sort((a, b) => dist(a[1]) - dist(b[1]))[0];
      const now0 = Date.now();
      if (grudge) target = grudge;
      else if (p.role === 'traitor') {
        const victims = visible.filter(([id]) => !p.partners.includes(id));
        const lonely = victims.filter(([, v]) => victims.filter(([, o]) => o !== v && Math.hypot(o.x - v.x, o.y - v.y) < 50).length === 0);
        const late = t.endsIn < TTT.ROUND_MS - 45000;
        const pool = (lonely.length ? lonely : late ? victims : []).sort((a, b) => dist(a[1]) - dist(b[1]));
        if (pool[0] && (dist(pool[0][1]) < 120 || late)) target = pool[0];
        if (target) mem.hunt = { x: target[1].x, y: target[1].y, at: now0 };
        // Stromausfall: Opfer in der Nähe → genau dort das Licht ausknipsen
        if (p.blackoutIn === 0) {
          const room = target && dist(target[1]) < 90 ? roomAt(target[1].x, target[1].y) : -1;
          if (room >= 0 && t.lights[room] && Math.random() < 0.4) this.send('buy', { item: 'blackout', room });
          else if (Math.random() < 0.01) {
            const lit = t.lights.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
            if (lit.length) this.send('buy', { item: 'blackout', room: lit[Math.floor(Math.random() * lit.length)] });
          }
        }
        // Ziel ist im Dunkeln verschwunden: dem nächsten Umriss an der letzten bekannten Stelle nachgehen
        if (!target && mem.hunt && now0 - mem.hunt.at < 6000) {
          const h = mem.hunt;
          const sh = t.shadows.filter((o) => Math.hypot(o.x - me.x, o.y - me.y) > 3).sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
          if (sh && Math.hypot(sh.x - h.x, sh.y - h.y) < 40) {
            mem.hunt = { x: sh.x, y: sh.y, at: h.at };
            target = ['?', sh];
          }
        }
        if (p.credits > 0) {
          if (p.inDoor && Math.random() < 0.3) this.send('buy', { item: 'trap' });
          else if (target && p.cloakLeft === 0 && dist(target[1]) < 60 && Math.random() < 0.3) this.send('buy', { item: 'cloak' });
          else if (Math.random() < 0.01) this.send('buy', { item: 'radio', room: Math.floor(Math.random() * ROOMS.length) });
        }
      }

      if (target) {
        const [tid, tp] = target;
        const d = dist(tp);
        const range = p.weapon === 'pistol' ? 110 : p.weapon === 'coconut' ? 80 : TTT.NOODLE_RANGE - 4;
        const wp = nextWaypoint(me.x, me.y, tp.x, tp.y);
        // In Reichweite: kaum noch laufen, nur zum Ziel drehen (sonst tanzt man umeinander herum)
        if (d < range) this.steer(me, wp, 0.32, 0.32);
        else this.steer(me, wp);
        if (d < range && p.attackReady && lineFree(me.x, me.y, tp.x, tp.y)) this.send('attack');
        void tid;
        return;
      }

      // Nichts zu kämpfen: Licht anmachen, Sachen benutzen oder herumlaufen
      if (p.near && /Licht/.test(p.near) && p.role !== 'traitor') {
        this.send('use');
        mem.lightGoal = false;
        mem.goal = null;
      } else if (p.near && (/untersuchen|Spur/.test(p.near) || (/aufheben/.test(p.near) && !p.weapon) || (/benutzen/.test(p.near) && p.hp < TTT.HP))) {
        this.send('use');
      }
      const wanted = [
        ...t.items.filter((i) => (i.kind === 'medkit' ? p.hp < TTT.HP : !p.weapon)),
        ...t.bodies.filter((b) => !b.role || (p.role === 'detective' && Math.random() < 0.5)),
      ].sort((a, b) => dist(a) - dist(b))[0];
      if (wanted && dist(wanted) < 160 && !mem.lightGoal) mem.goal = { x: wanted.x, y: wanted.y };
      // Unschuldige im Dunkeln suchen den Lichtschalter
      if (p.role !== 'traitor' && p.dark && p.room >= 0 && !mem.lightGoal && Math.random() < 0.15) {
        mem.goal = lightSwitch(p.room);
        mem.goal = { x: mem.goal.x, y: mem.goal.y + 6 };
        mem.lightGoal = true;
      }
      if (mem.lightGoal && mem.goal && t.lights[roomAt(mem.goal.x, mem.goal.y)]) {
        mem.lightGoal = false;
        mem.goal = null;
      }
      const now = Date.now();
      if (now - mem.stuckAt > 1500) {
        const moved = Math.hypot(me.x - mem.stuckX, me.y - mem.stuckY);
        if (moved < 2) mem.goal = null;
        mem.stuckX = me.x;
        mem.stuckY = me.y;
        mem.stuckAt = now;
      }
      if (!mem.goal || dist(mem.goal) < 5) {
        mem.lightGoal = false;
        // Ab und zu einen dunklen Raum ansteuern und dort Licht machen
        const dark = t.lights.map((on, i) => (on ? -1 : i)).filter((i) => i >= 0);
        if (p.role !== 'traitor' && dark.length && Math.random() < 0.5) {
          const sw = lightSwitch(dark[Math.floor(Math.random() * dark.length)]);
          mem.goal = { x: sw.x, y: sw.y + 6 };
          mem.lightGoal = true;
        } else {
          const r = roomInner(Math.floor(Math.random() * ROOMS.length));
          mem.goal = { x: r.x + 16 + Math.random() * (r.w - 32), y: r.y + 16 + Math.random() * (r.h - 32) };
        }
      }
      // Gemütlich schlendern – wer jagt, ist schneller
      this.steer(me, nextWaypoint(me.x, me.y, mem.goal.x, mem.goal.y), 0.6, 0.6);
    });
  }

  private steer(from: { x: number; y: number }, to: { x: number; y: number }, scale = 1, max = 1) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) return this.send('stick', { x: 0, y: 0 });
    const k = Math.min(max, Math.max(scale, d / 12)) / d;
    this.send('stick', { x: Math.round(dx * k * 100) / 100, y: Math.round(dy * k * 100) / 100 });
  }

  // ---------------------------------------------------------------- Geisterjagd

  /** Richtung zum Ziel (über Türen), mit Ausweichen, falls man irgendwo hängt */
  private geistSteer(from: { x: number; y: number }, to: { x: number; y: number }, scale = 1) {
    const now = Date.now();
    const mem = this.gj;
    if (now >= mem.checkAt) {
      const moved = Math.hypot(from.x - mem.px, from.y - mem.py);
      if (moved < 3 && Math.hypot(to.x - from.x, to.y - from.y) > 10 && now > mem.jitterUntil) {
        const a = Math.random() * Math.PI * 2;
        mem.jx = Math.cos(a);
        mem.jy = Math.sin(a);
        mem.jitterUntil = now + 500;
      }
      mem.px = from.x;
      mem.py = from.y;
      mem.checkAt = now + 700;
    }
    if (now < mem.jitterUntil) return { x: mem.jx, y: mem.jy };
    const wp = navTarget(from, to);
    const dx = wp.x - from.x;
    const dy = wp.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 3) return { x: 0, y: 0 };
    return { x: (dx / d) * scale, y: (dy / d) * scale };
  }

  /** Geist-Bot: kennt alle Positionen (wie der echte Geist), meidet Licht, sucht sich einzelne Jäger */
  private geistGhost(g: import('../shared/types').GeistState, x: number, y: number, lit: boolean) {
    const me = { x, y };
    const alive = Object.values(g.hunters).filter((h) => !h.down);
    // Gefahr: Lichtkegel in der Nähe
    const threat = alive.find((h) => h.light && inCone(h.x, h.y, h.angle, x, y, 22));
    if (lit || threat) {
      const h = threat ?? alive.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
      if (h) {
        // Seitlich aus dem Kegel raus und weg
        const side = Math.sin(Math.atan2(y - h.y, x - h.x) - h.angle) >= 0 ? 1 : -1;
        const px = -Math.sin(h.angle) * side;
        const py = Math.cos(h.angle) * side;
        const ax = x - h.x;
        const ay = y - h.y;
        const al = Math.hypot(ax, ay) || 1;
        const vx = px * 0.8 + (ax / al) * 0.6;
        const vy = py * 0.8 + (ay / al) * 0.6;
        const vl = Math.hypot(vx, vy) || 1;
        return this.geistSteer(me, { x: x + (vx / vl) * 40, y: y + (vy / vl) * 40 });
      }
    }
    if (!alive.length) return { x: 0, y: 0 };
    // Ziel: möglichst einzelner Jäger, nicht zu weit weg
    const score = (h: (typeof alive)[number]) => {
      const iso = Math.min(200, ...alive.filter((o) => o !== h).map((o) => Math.hypot(o.x - h.x, o.y - h.y)));
      return iso - Math.hypot(h.x - x, h.y - y) * 0.4 - (h.light ? 40 : 0);
    };
    const target = [...alive].sort((a, b) => score(b) - score(a))[0];
    const d = Math.hypot(target.x - x, target.y - y);
    const iso = Math.min(200, ...alive.filter((o) => o !== target).map((o) => Math.hypot(o.x - target.x, o.y - target.y)));
    // Je länger die Runde läuft, desto mutiger; vorher lauern, bis jemand allein ist
    const elapsed = 1 - g.endsIn / GEIST.ROUND_MS;
    const brave = iso > 90 - 80 * elapsed || (!target.light && iso > 50);
    if (!brave) {
      const lurk = { x: target.x - Math.cos(target.angle) * 125, y: target.y - Math.sin(target.angle) * 125 };
      return this.geistSteer(me, { x: Math.max(20, Math.min(460, lurk.x)), y: Math.max(38, Math.min(256, lurk.y)) }, 0.8);
    }
    // Von hinten anschleichen: Punkt hinter dem Jäger anpeilen
    const behind = { x: target.x - Math.cos(target.angle) * 10, y: target.y - Math.sin(target.angle) * 10 };
    const facingMe = Math.abs(Math.atan2(Math.sin(Math.atan2(y - target.y, x - target.x) - target.angle), Math.cos(Math.atan2(y - target.y, x - target.x) - target.angle))) < 0.9;
    if (target.light && facingMe && d < GEIST.LIGHT_LEN + 25) {
      // Im Bogen drumherum
      const a = Math.atan2(y - target.y, x - target.x) + 0.9;
      return this.geistSteer(me, { x: target.x + Math.cos(a) * 50, y: target.y + Math.sin(a) * 50 });
    }
    return this.geistSteer(me, d < 30 ? target : behind);
  }

  /** Jäger-Bot: läuft in lockeren Gruppen, Licht an bei Gänsehaut, rettet Freunde */
  private geistHunter(g: import('../shared/types').GeistState, fear: number) {
    const me = g.hunters[this.id];
    if (!me || me.down || me.empty) return me?.down || me?.empty ? { x: 0, y: 0 } : null;
    const ids = Object.keys(g.hunters).sort();
    const now = Date.now();
    // Nächster sichtbarer Geist (ab 7 Spielern gibt es zwei; gebannte zählen nicht)
    const seen = (g.ghosts ?? []).filter((o) => (g.ghostHp?.[o.id] ?? 1) > 0).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
    const ghost = seen ? { x: seen.x, y: seen.y, why: seen.why } : g.ghost;
    // Licht schalten
    const ghostNear = ghost && ghost.why !== 'flash' ? Math.hypot(ghost.x - me.x, ghost.y - me.y) < GEIST.LIGHT_LEN + 30 : false;
    const wantLight = (ghostNear || fear > 0.3) && me.battery > 0.12;
    if (wantLight !== me.light && (wantLight || fear < 0.15 || me.battery < 0.12)) {
      this.once('geist-light', async () => {
        await sleep(rand(150, 450));
        this.send('light', { on: wantLight });
        await sleep(300);
      });
    }
    // Erschreckte Freunde retten
    const downed = ids.filter((id) => id !== this.id && g.hunters[id].down).map((id) => g.hunters[id]);
    const help = downed.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (help && Math.hypot(help.x - me.x, help.y - me.y) < 220) {
      if (Math.hypot(help.x - me.x, help.y - me.y) < GEIST.REVIVE_DIST - 6) {
        // Daneben stehen und mit der Lampe Wache halten (langsam drehen)
        const a = now / 500;
        return { x: Math.cos(a) * 0.2, y: Math.sin(a) * 0.2 };
      }
      return this.geistSteer(me, help);
    }
    // Sichtbarer Geist → hinterher
    if (ghost && ghost.why !== 'touch') return this.geistSteer(me, ghost);
    // Gänsehaut → umsehen (Leuchtturm)
    if (fear > 0.45) {
      const a = now / 380 + ids.indexOf(this.id);
      return { x: Math.cos(a) * 0.25, y: Math.sin(a) * 0.25 };
    }
    // Lockere Gruppen (ab 4 Jägern zwei Gruppen), wechselnde Räume
    const group = ids.length >= 4 ? ids.indexOf(this.id) % 2 : 0;
    const mates = ids.filter((id, i) => id !== this.id && !g.hunters[id].down && (ids.length >= 4 ? i % 2 : 0) === group).map((id) => g.hunters[id]);
    if (mates.length) {
      const cx = mates.reduce((s2, h) => s2 + h.x, 0) / mates.length;
      const cy = mates.reduce((s2, h) => s2 + h.y, 0) / mates.length;
      if (Math.hypot(cx - me.x, cy - me.y) > 70) return this.geistSteer(me, { x: cx, y: cy });
    }
    const room = (Math.floor(now / 8000) * (group ? 5 : 1) + group * 3) % 6;
    const c = roomCenter(room);
    const slot = ids.indexOf(this.id);
    return this.geistSteer(me, { x: c.x + ((slot % 3) - 1) * 18, y: c.y + (Math.floor(slot / 3) % 2) * 16 - 8 }, 0.9);
  }
}

export interface KurveBrain {
  others: Uint8Array;
  own: Int32Array;
}

/** Wie viele Schritte (à 2 px) kommt man mit dieser Lenkrichtung, bevor es kracht? */
export function kurveLookAhead(st: KurveState, myId: string, brain: KurveBrain, dir: number, horizon: number, ownLatest: number): number {
  const me = st.players[myId];
  const A = KURVE.ARENA;
  const v = Math.max(20, me.v || KURVE.SPEED);
  let { x, y, a } = me;
  const da = (dir * KURVE.TURN * 2) / v;
  // Andere Köpfe fahren (vermutlich) geradeaus weiter – nicht frontal reinrauschen
  const heads = Object.entries(st.players)
    .filter(([id, h]) => id !== myId && h.alive)
    .map(([, h]) => ({ x: h.x, y: h.y, dx: Math.cos(h.a) * (2 * h.v) / v, dy: Math.sin(h.a) * (2 * h.v) / v }));
  for (let k = 1; k <= horizon; k++) {
    a += da;
    x += Math.cos(a) * 2;
    y += Math.sin(a) * 2;
    // Rand ist offen: auf der anderen Seite weiterrechnen
    const m = 2;
    if (x < A.x + m || x > A.x + A.w - m || y < A.y + m || y > A.y + A.h - m) {
      if (x < A.x + m) x = A.x + A.w - 3;
      else if (x > A.x + A.w - m) x = A.x + 3;
      if (y < A.y + m) y = A.y + A.h - 3;
      else if (y > A.y + A.h - m) y = A.y + 3;
    }
    if (heads.some((h) => Math.hypot(h.x + h.dx * k - x, h.y + h.dy * k - y) < 7)) return k;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (const [px, py] of [[x + c, y + s], [x - s * 1.5, y + c * 1.5], [x + s * 1.5, y - c * 1.5]]) {
      const cell = Math.floor(py) * 480 + Math.floor(px);
      if (cell < 0 || cell >= brain.others.length) continue;
      if (brain.others[cell]) return k;
      const o = brain.own[cell];
      if (o && o < ownLatest - 6) return k;
    }
  }
  return horizon + 1;
}

export type VerstStateT = Extract<NonNullable<GameState['mini']>, { kind: 'verstecken' }>['state'];

/** Versteckspiel-Bots: Verstecker suchen sich einen passenden Platz neben einem Möbel, Sucher prüfen Möbel. */
function vsStep(bot: Bot, m: VerstStateT) {
  const p = bot.priv?.kind === 'verstecken' ? bot.priv.state : null;
  if (!p) return;
  const v = bot.vs;
  if (v.round !== m.round) {
    v.round = m.round;
    v.spot = null;
    v.seen.clear();
    v.checked.clear();
    v.target = null;
    v.whistle = null;
    v.wander = null;
  }
  const goTo = (tx: number, ty: number, slow = 1) => {
    const wp = verstWaypoint(p.x, p.y, tx, ty);
    const dx = wp.x - p.x;
    const dy = wp.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 2) return true;
    const k = Math.min(1, d / 10) * slow;
    bot.send('stick', { x: (dx / d) * k, y: (dy / d) * k });
    return false;
  };

  if (p.role === 'hider') {
    if (p.found || (m.sub !== 'hide' && m.sub !== 'seek')) return;
    if (m.sub === 'seek') {
      bot.once('vs-hide-seek', async () => {
        await sleep(rand(1500, 3500));
        if (p.disguise && !p.locked) bot.send('lock');
        if (p.whistleIn <= 0 && Math.random() < 0.18) bot.send('whistle');
      });
      return;
    }
    // Verstecken: Platz planen
    if (!v.spot) {
      const objs = shuffleArr(m.objects);
      for (const o of objs) {
        const info = PROPS[o.t];
        for (let k = 0; k < 8 && !v.spot; k++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = rand(info.w / 2 + 10, VS.MORPH_R - 8);
          const x = Math.round(o.x + Math.cos(ang) * dist);
          const y = Math.round(o.y + Math.sin(ang) * dist * 0.6);
          if (!canStand(x, y) || !canStand(x - 6, y) || !canStand(x + 6, y)) continue;
          const others = m.objects;
          if (judgeSpot({ t: o.t, x, y }, others, false, true).level !== 'ok') continue;
          if (others.some((q) => overlap(baseRect({ t: o.t, x, y }), baseRect(q)) > 0)) continue;
          if (!info.zones.includes(zoneAt(x, y))) continue;
          v.spot = { x, y, t: o.t };
        }
        if (v.spot) break;
      }
      if (!v.spot) return;
    }
    const s = v.spot;
    if (p.disguise && p.locked) return;
    if (!p.disguise || p.disguise.t !== s.t) {
      if (Math.hypot(p.x - s.x, p.y - s.y) > 3) {
        goTo(s.x, s.y);
        return;
      }
      bot.send('stick', { x: 0, y: 0 });
      bot.once('vs-morph', async () => {
        await sleep(rand(250, 500));
        bot.send('morph');
      });
      return;
    }
    if (Math.hypot(p.x - s.x, p.y - s.y) > 3) {
      goTo(s.x, s.y, 0.7);
      return;
    }
    bot.send('stick', { x: 0, y: 0 });
    bot.once('vs-lock', async () => {
      await sleep(rand(300, 900));
      if (!p.locked) bot.send('lock');
    });
    return;
  }

  // ---------------------------------------------------------------- Sucher
  if (m.sub !== 'seek' || p.stunIn > 0) return;
  const now = Date.now();
  for (const o of m.objects) {
    const old = v.seen.get(o.o);
    if (!old) v.seen.set(o.o, { x: o.x, y: o.y, movedAt: 0 });
    else if (Math.abs(old.x - o.x) + Math.abs(old.y - o.y) > 0) v.seen.set(o.o, { x: o.x, y: o.y, movedAt: now });
  }
  const lastW = m.whistles.at(-1);
  if (lastW && lastW.seq > v.lastWhistleSeq) {
    v.lastWhistleSeq = lastW.seq;
    v.whistle = { x: lastW.x, y: lastW.y, at: now };
  }
  const objs = m.objects.filter((o) => !v.checked.has(o.o));
  let target = objs.find((o) => o.o === v.target);
  if (target && now - v.targetSince > 9000) {
    // hängt fest → anderes Ziel
    v.checked.add(target.o);
    target = undefined;
  }
  if (!target) {
    const me = { x: p.x, y: p.y };
    const score = (o: (typeof objs)[number]) => {
      let sc = Math.hypot(o.x - me.x, o.y - me.y) + Math.random() * 60;
      const seen = v.seen.get(o.o);
      if (seen && now - seen.movedAt < 10000) sc -= 220;
      if (v.whistle && now - v.whistle.at < 15000 && Math.hypot(o.x - v.whistle.x, o.y - v.whistle.y) < 50) sc -= 150;
      return sc;
    };
    target = [...objs].sort((a, b) => score(a) - score(b))[0];
    if (!target) return;
    v.target = target.o;
    v.targetSince = now;
  }
  const info = PROPS[target.t];
  const side = p.x <= target.x ? -1 : 1;
  const ax = target.x + side * (info.w / 2 + 5);
  const ay = target.y;
  const standX = canStand(ax, ay) ? ax : target.x - side * (info.w / 2 + 5);
  const standY = canStand(standX, ay) ? ay : ay + 6;
  const av = m.avatars[bot.id];
  const dir = av?.dir ?? 1;
  const inFront = pickTarget(m.objects, p.x, p.y, dir);
  if (inFront?.o === target.o) {
    bot.send('stick', { x: 0, y: 0 });
    bot.once('vs-check', async () => {
      await sleep(rand(250, 700));
      bot.send('check');
      v.checked.add(target!.o);
      v.target = null;
    });
    return;
  }
  if (Math.hypot(p.x - standX, p.y - standY) < 3) {
    // Zum Möbel drehen
    bot.send('stick', { x: target.x > p.x ? 0.3 : -0.3, y: 0 });
    return;
  }
  goTo(standX, standY);
}

function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Eigene Munition (kommt wie am Handy über `private`, nicht im Stand) */
const igelAmmo = (bot: Bot) => (bot.priv?.kind === 'igel' ? bot.priv.state.ammo : undefined);

/** Igel-Krieg: kurz laufen (gern zu einer Kiste), dann per Simulation zielen und schießen */
function igelBot(bot: Bot, st: IgelState) {
  const cur = () => (bot.state?.mini?.kind === 'igel' ? bot.state.mini.state : null);
  const myHog = (s: IgelState) => s.hogs.find((h) => h.owner === bot.id && h.state === 'ok') ?? null;
  // Zuschauer-Sprüche ab und zu (Server: Abklingzeit 8 s)
  const watching = st.simul ? !myHog(st) || st.locked.includes(bot.id) || st.sub !== 'aimAll' : st.active !== bot.id;
  if (watching && st.sub !== 'over' && st.sub !== 'countdown') {
    bot.once('igel-taunt', async () => {
      await sleep(rand(4000, 14000));
      if (Math.random() < 0.5) bot.send('taunt', { i: Math.floor(Math.random() * IGEL_TAUNTS.length) });
    });
  }
  if (st.simul) {
    const hog = myHog(st);
    if (!hog) return;
    if (st.sub === 'aimAll' && !st.locked.includes(bot.id)) {
      bot.once(`igel-sim-${st.turn}`, async () => {
        await sleep(rand(1200, 5000));
        const still = () => {
          const s = cur();
          return s && s.sub === 'aimAll' && s.turn === st.turn ? s : null;
        };
        const s0 = still();
        if (!s0) return;
        if (igelWantsTool()) {
          await igelTool(bot, s0, myHog(s0)!.id, still);
          await sleep(300);
        }
        const s1 = still();
        if (!s1 || !myHog(s1)) return;
        await igelWalk(bot, s1, myHog(s1)!);
        const now = still();
        const h = now && myHog(now);
        if (!now || !h) return;
        await igelShoot(bot, planIgelShot(now, bot.id, h.id, undefined, igelAmmo(bot)));
      });
    }
    if (st.sub === 'retreatAll') {
      bot.once(`igel-done-${st.turn}`, async () => {
        await sleep(rand(600, 2000));
        bot.send('done');
      });
    }
    return;
  }
  if (st.active !== bot.id || st.activeHog === null) return;
  if (st.sub === 'aim') {
    bot.once(`igel-${st.turn}`, async () => {
      await sleep(rand(700, 1400));
      const still = () => {
        const s = cur();
        return s && s.active === bot.id && s.sub === 'aim' && s.turn === st.turn ? s : null;
      };
      if (igelWantsTool()) {
        await igelTool(bot, st, st.activeHog!, still);
        await sleep(300);
      }
      const s1 = still();
      if (!s1) return;
      await igelWalk(bot, s1, s1.hogs[s1.activeHog!]);
      const now = still();
      if (!now) return;
      const plan = planIgelShot(now, bot.id, now.activeHog!, undefined, igelAmmo(bot));
      await igelShoot(bot, plan);
      // Schrotflinte: zweiter Schuss im selben Zug
      if (plan.weapon === 'shotgun') {
        await sleep(900);
        const again = still();
        if (again && again.shotsLeft > 0) {
          const p2 = planIgelShot(again, bot.id, again.activeHog!, 'shotgun', igelAmmo(bot));
          bot.send('aim', { angle: p2.angle, power: p2.power });
          await sleep(300);
          bot.send('fire', { angle: p2.angle, power: p2.power });
        }
      }
    });
  }
  if (st.sub === 'retreat') {
    bot.once(`igel-done-${st.turn}`, async () => {
      await sleep(rand(400, 1000));
      bot.send('done');
    });
  }
}

/** Ab und zu ein Werkzeug vor dem Schuss (zum Testen jedes Mal: IGEL_BOT_TOOLS=1) */
const igelWantsTool = () => !!process.env.IGEL_BOT_TOOLS || Math.random() < 0.3;

/**
 * Werkzeug-Einsatz: Liane (hochschwingen, loslassen, evtl. Schirm auf), Sonnenschirm (hüpfen und Richtung Gegner gleiten)
 * oder Schaufel (Loch Richtung Gegner graben). Wartet danach, bis der Igel wieder steht.
 */
async function igelTool(bot: Bot, st: IgelState, hogId: number, still: () => IgelState | null) {
  const hog = st.hogs[hogId];
  const ammo = igelAmmo(bot);
  if (!hog || !ammo) return;
  const foe = st.hogs.filter((h) => h.state === 'ok' && !sameSide(st, h.owner, bot.id)).sort((a, b) => Math.abs(a.x - hog.x) - Math.abs(b.x - hog.x))[0];
  const toward: 1 | -1 = foe ? (foe.x >= hog.x ? 1 : -1) : hog.x < st.w / 2 ? 1 : -1;
  const mask = igelMask(st);
  // Liane nur, wenn über dem Igel etwas zum Festhaken ist
  const ropeAngles: number[] = [];
  for (let a = -Math.PI + 0.35; a <= -0.35; a += 0.1) if (ropeAnchor(mask, hog.x, hog.y - 4, a)) ropeAngles.push(a);
  const opts = (['rope', 'parasol', 'shovel'] as const).filter((w) => ammo[w] !== 0 && (w !== 'rope' || ropeAngles.length > 0));
  if (!opts.length) return;
  const w = opts[Math.floor(Math.random() * opts.length)];
  bot.send('weapon', { weapon: w });
  await sleep(250);
  if (!still()) return;
  if (w === 'shovel') {
    const angle = toward > 0 ? rand(0, 0.7) : Math.PI - rand(0, 0.7);
    bot.send('aim', { angle, power: 1 });
    await sleep(250);
    bot.send('fire', { angle, power: 1 });
    await sleep(500);
  } else if (w === 'parasol') {
    // Schirm auf, dann mit dem Stick seitlich Richtung Gegner steuern
    bot.send('fire', {});
    await sleep(200);
    bot.send('stick', { x: toward * rand(0.5, 1), y: 0 });
    await sleep(rand(1000, 2000));
    bot.send('stick', { x: 0, y: 0 });
  } else {
    const angle = ropeAngles[Math.floor(Math.random() * ropeAngles.length)];
    bot.send('aim', { angle, power: 1 });
    await sleep(250);
    bot.send('fire', { angle, power: 1 });
    await sleep(300);
    // An der Liane: Stick seitlich = schwingen, hoch/runter = klettern; dann loslassen
    bot.send('stick', { x: toward * 0.9, y: Math.random() < 0.6 ? -0.9 : 0.9 });
    await sleep(rand(800, 1800));
    bot.send('stick', { x: 0, y: 0 });
    bot.send('jump');
    // Im Fall manchmal noch den Schirm aufspannen
    if (ammo.parasol !== 0 && Math.random() < 0.4) {
      await sleep(250);
      bot.send('weapon', { weapon: 'parasol' });
      await sleep(150);
      bot.send('fire', {});
    }
  }
  // Warten, bis der Igel wieder Boden unter den Füßen hat
  for (let i = 0; i < 25; i++) {
    const s = still();
    const h = s?.hogs[hogId];
    if (!s || !h || h.state !== 'ok' || (!h.flying && !h.rope)) break;
    if (h.rope) bot.send('jump');
    await sleep(200);
  }
  bot.send('weapon', { weapon: 'bazooka' });
  await sleep(150);
}

/** Ein Stück laufen – bevorzugt zu einer nahen Kiste, sonst manchmal Richtung Gegner (nie ins Meer) */
async function igelWalk(bot: Bot, st: IgelState, hog: IgelState['hogs'][number]) {
  const mask = igelMask(st);
  const crate = st.objs
    .filter((o) => o.type === 'crate' && !o.chute && Math.abs(o.x - hog.x) < 80 && Math.abs(o.y - hog.y) < 16)
    .sort((a, b) => Math.abs(a.x - hog.x) - Math.abs(b.x - hog.x))[0];
  const foe = st.hogs.filter((h) => h.state === 'ok' && !sameSide(st, h.owner, bot.id)).sort((a, b) => Math.abs(a.x - hog.x) - Math.abs(b.x - hog.x))[0];
  const dir = crate ? (crate.x > hog.x ? 1 : -1) : foe ? (foe.x > hog.x ? 1 : -1) : hog.x < st.w / 2 ? 1 : -1;
  // Nur laufen, wenn der Weg nicht ins Meer oder einen Abgrund führt
  const dist = crate ? Math.abs(crate.x - hog.x) + 4 : 24;
  let safe = true;
  for (let d = 6; d <= dist; d += 6) {
    const sy = surfaceY(mask, hog.x + dir * d);
    if (sy > st.water - 12 || Math.abs(sy - hog.y) > 20) safe = false;
  }
  if (!safe || (!crate && Math.random() >= 0.4)) return;
  // Laufen per Stick (zur Kiste mit vollem Ausschlag, sonst auch mal gemächlich)
  bot.send('stick', { x: crate ? dir : dir * rand(0.3, 1), y: 0 });
  await sleep(crate ? Math.min(3000, (dist / IGEL.WALK) * 1000) : rand(300, 900));
  bot.send('stick', { x: 0, y: 0 });
  if (!crate && Math.random() < 0.2) {
    // Sprung: Stick kurz deutlich nach oben schnippen
    await sleep(150);
    bot.send('stick', { x: 0, y: -0.95 });
    await sleep(120);
    bot.send('stick', { x: 0, y: 0 });
  }
  await sleep(600);
}

type IgelPlan = { weapon: IgelWeapon; angle: number; power: number; tx?: number };

async function igelShoot(bot: Bot, plan: IgelPlan) {
  bot.send('weapon', { weapon: plan.weapon });
  await sleep(250);
  if (plan.tx !== undefined) {
    bot.send('aim', { tx: plan.tx });
    await sleep(500);
    bot.send('fire', { tx: plan.tx });
    return;
  }
  for (let i = 1; i <= 5; i++) {
    bot.send('aim', { angle: plan.angle, power: (plan.power * i) / 5 });
    await sleep(110);
  }
  await sleep(300);
  bot.send('fire', { angle: plan.angle, power: plan.power });
}

let terrainCache: { seed: number; n: number; mask: Mask } | null = null;

function igelMask(st: IgelState): Mask {
  const w = st.w;
  if (!terrainCache || terrainCache.seed !== st.seed || terrainCache.mask.w !== w || terrainCache.n > st.ops.length) {
    terrainCache = { seed: st.seed, n: st.ops.length, mask: buildTerrain(st.seed, st.ops, w) };
  }
  for (; terrainCache.n < st.ops.length; terrainCache.n++) applyOp(terrainCache.mask, st.ops[terrainCache.n]);
  return terrainCache.mask;
}

/**
 * Bot-Zielwahl: Bazooka per Simulation (meister Schaden beim Gegner), Schlag bei direktem Nachbarn,
 * Möwen-Luftschlag auf den nächsten Gegner, selten Wasserbombe/Teleport. Teamkameraden werden geschont.
 */
export function planIgelShot(st: IgelState, me: string, hogId: number, force?: IgelWeapon, ammo?: Record<IgelWeapon, number>): IgelPlan {
  const hog = st.hogs[hogId];
  const enemies = st.hogs.filter((h) => h.state === 'ok' && !sameSide(st, h.owner, me));
  const friends = st.hogs.filter((h) => h.state === 'ok' && sameSide(st, h.owner, me));
  const near = [...enemies].sort((a, b) => Math.hypot(a.x - hog.x, a.y - hog.y) - Math.hypot(b.x - hog.x, b.y - hog.y))[0];
  // Zum Testen aller Waffen: IGEL_BOT_CHAOS=1 npm run bots -- 8 --game=igel
  if (!force && process.env.IGEL_BOT_CHAOS && Math.random() < 0.6) {
    const pool = (Object.keys(ammo ?? {}) as IgelWeapon[]).filter((w) => ammo?.[w] !== 0 && !isTool(w));
    const w = pool[Math.floor(Math.random() * pool.length)] ?? 'bazooka';
    const toward = near ? (near.x >= hog.x ? 0 : Math.PI) : 0;
    const angle = toward + (toward ? 0.5 : -0.5) + rand(-0.3, 0.3);
    return { weapon: w, angle, power: rand(0.35, 0.8), tx: w === 'airstrike' ? Math.round(near?.x ?? st.w / 2) : undefined };
  }
  if (!force && near && Math.abs(near.x - hog.x) < PUNCH.REACH - 2 && Math.abs(near.y - hog.y) < 10) {
    return { weapon: 'punch', angle: near.x >= hog.x ? -0.3 : Math.PI + 0.3, power: 0.5 };
  }
  if (!force && near && ammo?.airstrike && Math.random() < 0.4 && friends.every((f) => Math.abs(f.x - near.x) > 30)) {
    return { weapon: 'airstrike', angle: 0, power: 0, tx: Math.round(near.x) };
  }
  if (!force && ammo?.teleport && Math.random() < 0.05) {
    return { weapon: 'teleport', angle: -Math.PI / 2 + rand(-0.8, 0.8), power: rand(0.2, 0.45) };
  }
  if (force === 'shotgun' && near) {
    const a = Math.atan2(near.y - 4 - (hog.y - 4), near.x - hog.x);
    return { weapon: 'shotgun', angle: a + rand(-0.04, 0.04), power: 1 };
  }
  const mask = igelMask(st);
  const from = { x: hog.x, y: hog.y - 4 };
  const all = st.hogs.filter((h) => h.state === 'ok').map((h) => ({ x: h.x, y: h.y, self: h.id === hog.id }));
  const reach = BAZOOKA.R + 10;
  const dmgAt = (p: { x: number; y: number }, list: typeof enemies) =>
    list.reduce((s, h) => {
      const d = Math.hypot(h.x - p.x, h.y - 4 - p.y);
      return s + (d < reach ? BAZOOKA.DMG * Math.min(1, (1 - d / reach) * 1.3) : 0);
    }, 0);
  let best = { angle: -Math.PI / 4, power: 0.6, score: -Infinity };
  for (let a = -Math.PI; a < Math.PI; a += 0.07) {
    for (let pw = 0.2; pw <= 1.001; pw += 0.08) {
      const hit = simulateBazooka(mask, from, a, pw, st.wind * (st.windMul ?? 1), st.water, all, { grav: st.grav ?? 1 });
      if (!hit) continue;
      const self = dmgAt(hit, friends);
      const gain = dmgAt(hit, enemies);
      const closest = Math.min(...enemies.map((h) => Math.hypot(h.x - hit.x, h.y - 4 - hit.y)));
      const score = gain > 0 ? gain - self * 1.6 : -closest - self * 3;
      if (score > best.score) best = { angle: a, power: pw, score };
    }
  }
  const angle = best.angle + rand(-0.05, 0.05);
  const power = Math.max(0.15, Math.min(1, best.power + rand(-0.04, 0.04)));
  if (ammo?.grenade && best.score > 0 && Math.random() < 0.15) {
    return { weapon: 'grenade', angle, power: Math.min(1, power / GRENADE.SPEED) };
  }
  return { weapon: 'bazooka', angle, power };
}

const ATTACK_ANIMS = new Set(['jab', 'side', 'up', 'down', 'nair', 'dair', 'spec']);

export interface SmashBrainHost {
  send(action: string, payload?: unknown): void;
}

export interface SmashMem {
  shieldUntil: number;
  lastJump: number;
  lastA: number;
  lastB: number;
  stick: string;
  stickAt: number;
  /** SCHLAG gedrückt bis (Aufladen) – so lange nichts anderes drücken */
  aUntil: number;
  /** SPEZIAL gedrückt bis (Sternkugel laden) */
  bUntil: number;
}

/**
 * Smash-Arena-Bot: hinlaufen, hauen, manchmal blocken (oder aufladen, schießen) – und vor allem zurück auf die Bühne
 * kommen (Luftsprünge, dann der Rückkehr-Move der Figur). Spezialmoves je nach Figur und Lage.
 */
export function smashThink(bot: SmashBrainHost & { id: string }, mem: SmashMem, st: SmashState, me: SmashFighter) {
  const now = Date.now();
  const stage = SMASH_STAGES.find((x) => x.id === st.stage)!;
  const main = mainPlatform(stage);
  const left = main.x;
  const right = main.x + main.w;
  const top = main.y;
  const char = me.char ?? 'self';
  const stick = (x: number, y: number, force = false) => {
    const key = `${x},${y}`;
    if (!force && key === mem.stick && now - mem.stickAt < 300) return;
    mem.stick = key;
    mem.stickAt = now;
    bot.send('stick', { x, y });
  };
  const btn = (b: string, x = 0, y = 0) => {
    bot.send('btn', { b, down: true, x, y });
    // SCHLAG/SPEZIAL wieder loslassen wie ein Mensch beim Tippen (sonst lädt jeder Seit-/Hoch-/Tiefschlag bzw. die Sternkugel auf)
    if (b === 'a') releaseA(30 + Math.random() * 40);
    if (b === 'b') setTimeout(() => bot.send('btn', { b: 'b', down: false }), 30 + Math.random() * 40);
  };
  const releaseA = (ms: number) => {
    mem.aUntil = now + ms;
    setTimeout(() => bot.send('btn', { b: 'a', down: false }), ms);
  };
  // Lädt gerade einen Schlag bzw. die Sternkugel auf: bis zum Loslassen nichts anderes drücken
  if (now < mem.aUntil || now < mem.bUntil) return;
  if (me.anim === 'hurt' || me.anim === 'stun' || me.anim === 'dizzy') {
    stick(me.x < (left + right) / 2 ? 1 : -1, 0);
    return;
  }
  // Zurück auf die Bühne!
  const offstage = me.x < left - 2 || me.x > right + 2 || me.y > top + 4;
  if (offstage) {
    if (mem.shieldUntil) {
      bot.send('btn', { b: 'shield', down: false });
      mem.shieldUntil = 0;
    }
    const dir = me.x < (left + right) / 2 ? 1 : -1;
    stick(dir, 0);
    const low = me.y > top - 30;
    if (low && me.vy > -40 && now - mem.lastJump > 280 && me.anim !== 'spec') {
      if (me.jumps > 0) {
        mem.lastJump = now;
        btn('jump', dir, 0);
      } else if (char === 'flitz') {
        // Windsprung: schräg Richtung Bühnenkante (die Richtung zählt beim Auftauchen)
        mem.lastJump = now;
        const far = me.x < left - 50 || me.x > right + 50;
        btn('b', dir * (far ? 0.7 : 0.35), -0.8);
      } else if (char === 'self') {
        if (me.special === 'rucksack' && me.cd === 0) {
          mem.lastJump = now;
          btn('b', dir, 0);
        }
      } else {
        // Schattensprung, Besenflug, Düsenhub, Ballonflug (einmal pro Sprung – der Server ignoriert Wiederholungen);
        // danach gleich Richtung Bühne lenken
        mem.lastJump = now;
        btn('b', dir * 0.3, -1);
        stick(dir, 0, true);
      }
    }
    return;
  }
  if (mem.shieldUntil) {
    if (now < mem.shieldUntil) return;
    mem.shieldUntil = 0;
    bot.send('btn', { b: 'shield', down: false });
  }
  const others = Object.entries(st.fighters).filter(([id, f]) => id !== bot.id && f.state === 'fight');
  if (!others.length) return stick(0, 0);
  const [, t] = others.sort(([, a], [, b]) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
  const dx = t.x - me.x;
  const dy = t.y - me.y;
  const ad = Math.abs(dx);
  const sgn = dx >= 0 ? 1 : -1;
  /** Bleibt man nach `d` px (mit Vorzeichen) noch auf der Bühne? */
  const safe = (d: number) => me.x + d > left + 12 && me.x + d < right - 12;

  // Gegenstände: Waffen aufheben, Medikit nur mitnehmen, wenn es sich lohnt
  if (!me.hold) {
    const it = st.items.find((i) => Math.abs(i.x - me.x) < 70 && Math.abs(i.y - me.y) < 30 && (i.type !== 'medikit' || me.pct > 25));
    if (it && ad > 30) {
      if (it.type !== 'medikit' && Math.abs(it.x - me.x) < 12 && now - mem.lastA > 250) {
        mem.lastA = now;
        btn('a');
        return;
      }
      stick(it.x > me.x ? 1 : -1, 0);
      return;
    }
  } else if (isGun(me.hold) && me.ammo) {
    // Blaster/Raketenwerfer: schießen, wenn das Ziel ungefähr auf gleicher Höhe vor einem steht
    const range = me.hold === 'blaster' ? 260 : 210;
    const every = me.hold === 'blaster' ? 230 : 600;
    if (Math.abs(dy) < 16 && ad > 18 && ad < range && now - mem.lastA > every) {
      mem.lastA = now;
      btn('a', sgn, 0);
      return;
    }
  } else if (ad < 150 && Math.abs(dy) < 30 && now - mem.lastA > 300) {
    // Granate oder leere Waffe: werfen
    mem.lastA = now;
    btn('a', sgn, 0);
    return;
  }

  // Blocken, wenn der Gegner gerade zuschlägt (Kniff kontert lieber)
  if (me.ground && ad < 34 && Math.abs(dy) < 26 && ATTACK_ANIMS.has(t.anim) && Math.random() < 0.3) {
    if (char === 'kniff' && me.cd === 0) {
      mem.lastB = now;
      btn('b', 0, 0);
      return;
    }
    if (me.shield > 40) {
      mem.shieldUntil = now + 300 + Math.random() * 400;
      stick(0, 0);
      bot.send('btn', { b: 'shield', down: true, x: 0, y: 0 });
      return;
    }
  }

  // Hinlaufen (aber nicht von der Bühne rennen); die Fernkämpferin hält etwas Abstand
  const tOnStage = t.x > left && t.x < right && t.y <= top + 2;
  const keep = char === 'mira' && me.cd === 0 && t.pct < 90 ? 90 : 13;
  const wantX = tOnStage ? Math.max(left + 14, Math.min(right - 14, t.x - sgn * keep)) : Math.max(left + 14, Math.min(right - 14, t.x));
  const mx = Math.abs(wantX - me.x) > 6 ? (wantX > me.x ? 1 : -1) : 0;
  const drop = dy > 30 && me.ground && me.y < top - 4 && ad < 60;
  stick(mx, drop ? 1 : 0);
  if (dy < -38 && me.ground && ad < 90 && now - mem.lastJump > 700) {
    mem.lastJump = now;
    btn('jump', mx, 0);
    return;
  }

  // Angreifen
  if (ad < 27 && Math.abs(dy) < 28 && now - mem.lastA > 240) {
    mem.lastA = now;
    if (dy < -16) btn('a', 0, -1);
    else if (!me.ground && dy > 10) btn('a', 0, 1);
    else {
      const r = Math.random();
      if (me.ground && t.pct > 80 && r < 0.3) {
        // Hohe Prozente: Seitwärtsschlag kurz aufladen
        bot.send('btn', { b: 'a', down: true, x: sgn, y: 0 });
        releaseA(300 + Math.random() * 300);
      } else if (t.pct > 80 || r < 0.45) btn('a', sgn, 0);
      else if (r < 0.7) btn('a', 0, me.ground ? 1 : 0);
      else btn('a', 0, 0);
    }
    return;
  }
  if (me.cd > 0 || now - mem.lastB < 600) return;
  const r = Math.random();
  const level = Math.abs(dy) < 18;
  /** Neutrales Spezial nur, wenn man zum Gegner schaut (x 0 dreht nicht um) */
  const facing = me.face === sgn;
  const special = (x: number, y: number) => {
    mem.lastB = now;
    btn('b', x, y);
  };
  switch (char) {
    case 'fuerst': {
      if (now - mem.lastB < 700 || !me.ground || Math.abs(dy) > 20) return;
      const near = ad < 36 && facing;
      const mid = ad > 30 && ad < 90;
      // Faust auf wehrlose/nahe Gegner, Griff gegen Schilde und auf Distanz, ab und zu ein Rutschtritt
      if (near && (t.anim === 'hurt' || t.anim === 'dizzy' || t.anim === 'stun' || r < 0.12)) special(0, 0);
      else if (mid && (t.anim === 'shield' || r < 0.25)) special(sgn, 0);
      else if (ad < 60 && r < 0.06) special(0, 1);
      return;
    }
    case 'flitz':
      // Wurfsterne auf Abstand, Windschnitt durch den Gegner, Wirbel aus der Nähe
      if (level && ad > 40 && ad < 170 && facing && r < 0.5) special(0, 0);
      else if (level && ad > 30 && ad < 120 && me.ground && tOnStage && safe(sgn * 90) && r < 0.3) special(sgn, 0);
      else if (ad < 30 && Math.abs(dy) < 26 && r < 0.3) special(0, 1);
      return;
    case 'mira':
      // Bannkreis, wenn es eng wird; Sternkugel nur weit weg aufladen (je weiter, desto länger), sonst kurz antippen; Funken im Bogen
      if (ad < 34 && Math.abs(dy) < 28 && r < 0.6) special(0, 1);
      else if (level && ad > 50 && facing && r < 0.55) {
        mem.lastB = now;
        const hold = ad > 110 ? Math.min(1150, ad * 4 + Math.random() * 250) : 40;
        mem.bUntil = now + hold;
        bot.send('btn', { b: 'b', down: true, x: 0, y: 0 });
        setTimeout(() => bot.send('btn', { b: 'b', down: false }), hold);
      } else if (ad > 45 && ad < 140 && Math.abs(dy) < 30 && r < 0.35) special(sgn, 0);
      return;
    case 'bolzen':
      // Raketenfaust auf Distanz, Rammbock wenn Platz ist, Bodenwelle gegen Gegner auf derselben Plattform
      if (level && ad > 60 && ad < 220 && facing && r < 0.3) special(0, 0);
      else if (level && ad > 28 && ad < 130 && me.ground && safe(sgn * 140) && r < 0.3) special(sgn, 0);
      else if (me.ground && t.ground && Math.abs(dy) < 6 && ad < 100 && r < 0.25) special(0, 1);
      return;
    case 'kniff':
      // Kartenfächer auf mittlere Distanz, ab und zu eine Springfalle legen
      if (ad > 30 && ad < 130 && Math.abs(dy) < 24 && r < 0.4) special(sgn, 0);
      else if (me.ground && ad > 50 && r < 0.08) special(0, 1);
      return;
    default: {
      // Eigener Avatar: das zugeloste Gadget
      const sp = me.special;
      const ranged = (sp === 'bumerang' || sp === 'blaeser') && level && ad > 25 && ad < (sp === 'blaeser' ? 95 : 160);
      const close = (sp === 'blitz' && ad < 36 && Math.abs(dy) < 20) || (sp === 'amboss' && ad < 40 && Math.abs(dy) < 30);
      const up = sp === 'rucksack' && ad < 20 && dy < -10 && dy > -60;
      if ((ranged || close || up) && r < 0.5) special(sgn, 0);
    }
  }
}

/** Ein paar zufällige Kritzel-Striche für Stille Post */
export function randomDrawing(): PostDrawing {
  const strokes = Array.from({ length: 3 + Math.floor(Math.random() * 6) }, () => {
    let x = rand(30, 225);
    let y = rand(30, 225);
    let a = rand(0, Math.PI * 2);
    const p: number[] = [];
    for (let i = 0, n = 6 + Math.floor(Math.random() * 20); i < n; i++) {
      p.push(Math.round(x), Math.round(y));
      a += rand(-0.6, 0.6);
      x = Math.max(0, Math.min(POST.GRID, x + Math.cos(a) * 9));
      y = Math.max(0, Math.min(POST.GRID, y + Math.sin(a) * 9));
    }
    return { c: Math.floor(Math.random() * POST_COLORS.length), w: Math.floor(Math.random() * 3), p };
  });
  return { s: strokes };
}

// ---------------------------------------------------------------- Phantom-Jagd

interface FangenMemory {
  round: number;
  seen: Set<number>;
  goal: { col: number; row: number } | null;
  until: number;
}

/** Läuft zur Mitte der nächsten Kachel auf dem Weg zum Ziel */
function fangenSteer(bot: Bot, me: { x: number; y: number }, goal: { col: number; row: number } | null) {
  if (!goal) return bot.send('stick', { x: 0, y: 0 });
  const next = nextStepTowards(me, goal);
  const dx = next.x - me.x;
  const dy = next.y - me.y;
  const d = Math.hypot(dx, dy);
  if (d < 1.5) return bot.send('stick', { x: 0, y: 0 });
  bot.send('stick', { x: Math.round((dx / d) * 100) / 100, y: Math.round((dy / d) * 100) / 100 });
}

const randomTileNear = (col: number, row: number, radius: number) => {
  const dist = bfsFrom([{ col, row }]);
  const opts = WALK_TILES.filter((t) => distAt(dist, t.col, t.row) <= radius && distAt(dist, t.col, t.row) >= 1);
  return opts[Math.floor(Math.random() * opts.length)] ?? { col, row };
};

/** Flüchtling: kennt alle Positionen (privat) und flieht per Breitensuche von den Fängern weg */
function fangenRunner(bot: Bot, st: FangenState) {
  const p = bot.priv?.kind === 'fangen' ? bot.priv.state : null;
  if (!p || p.caught) return;
  const me = tileOf(p.x, p.y);
  const hunters = Object.values(st.hunters).map((h) => tileOf(h.x, h.y));
  const dh = hunters.length ? bfsFrom(hunters) : null;
  const danger = dh ? distAt(dh, me.col, me.row) : Infinity;
  if (st.sub === 'chase' && danger < 8 && p.decoyLeft <= 0 && !p.decoyActive && Math.random() < 0.05) bot.send('decoy');
  // Weit genug weg → stehen bleiben und abwarten (bewegt sich nur, wenn es eng wird)
  if (danger >= 11 && st.sub === 'chase') return fangenSteer(bot, p, null);
  const dm = bfsFrom([me]);
  let best: { col: number; row: number } | null = null;
  let bestScore = -Infinity;
  for (const t of WALK_TILES) {
    const mine = distAt(dm, t.col, t.row);
    if (mine > 10) continue;
    const theirs = dh ? distAt(dh, t.col, t.row) : 20;
    if (theirs <= mine) continue; // da wäre ein Fänger vor mir
    const score = theirs - mine * 0.35 + Math.random() * 0.8;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  if (!best && dh) {
    // eingekesselt: wenigstens auf die sicherste Nachbarkachel
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = { col: me.col + dc, row: me.row + dr };
      if (!isWalkTile(c.col, c.row)) continue;
      const sc = distAt(dh, c.col, c.row);
      if (sc > bestScore) {
        bestScore = sc;
        best = c;
      }
    }
  }
  fangenSteer(bot, p, best);
}

/** Fänger: nur TV-Infos – Fußspuren, die eigene Fährte und wo die anderen Fänger "warm" sind */
function fangenHunter(bot: Bot, st: FangenState, fg: FangenMemory) {
  const meH = st.hunters[bot.id];
  const me = tileOf(meH.x, meH.y);
  const now = Date.now();
  const fresh = st.prints.filter((pr) => !fg.seen.has(pr.id));
  for (const pr of fresh) fg.seen.add(pr.id);
  const others = Object.entries(st.hunters).filter(([id]) => id !== bot.id);
  const hottest = others.sort((a, b) => b[1].heat - a[1].heat)[0]?.[1];
  if (fresh.length) {
    // Bei mehreren neuen Spuren: die nahe einem "warmen" Fänger ist wohl echt, sonst zufällig
    const pick = hottest && hottest.heat > 0 ? [...fresh].sort((a, b) => Math.hypot(a.x - hottest.x, a.y - hottest.y) - Math.hypot(b.x - hottest.x, b.y - hottest.y))[0] : fresh[Math.floor(Math.random() * fresh.length)];
    const t = tileOf(pick.x + (Math.random() - 0.5) * 20, pick.y + (Math.random() - 0.5) * 20);
    fg.goal = isWalkTile(t.col, t.row) ? t : tileOf(pick.x, pick.y);
    fg.until = now + 6000;
  } else if (meH.heat >= 2 && now > fg.until - 4500) {
    // Warm → in der Nähe absuchen
    fg.goal = randomTileNear(me.col, me.row, 3);
    fg.until = now + 1500 + 4500;
  } else if (!fg.goal || now > fg.until || (fg.goal.col === me.col && fg.goal.row === me.row)) {
    // Kein Hinweis → zum wärmsten Mitspieler oder irgendwohin
    const base = hottest && hottest.heat > meH.heat ? tileOf(hottest.x, hottest.y) : WALK_TILES[Math.floor(Math.random() * WALK_TILES.length)];
    fg.goal = randomTileNear(base.col, base.row, 2);
    fg.until = now + 5000;
  }
  if (meH.heat >= 2 && meH.sprintLeft <= 0 && Math.random() < 0.15) bot.send('sprint');
  const c = tileCenter(fg.goal!.col, fg.goal!.row);
  if (Math.hypot(c.x - meH.x, c.y - meH.y) < 3) fg.until = 0;
  fangenSteer(bot, meH, fg.goal);

}

/**
 * Kofferpacken-Bot: legt das Teil an die tiefste passende Stelle im Kofferraum.
 * Oberflächen-Karte in Viertelblock-Spalten; bewertet Landehöhe, Lücken darunter, Kippgefahr
 * und Zellen über der Dachlinie. Hinten über die Ladekante plant er nie.
 */
export function planKoffer(car: KofferCar): { rot: number; x: number } {
  const B = KOFFER.BLOCK;
  const W = KOFFER.W * B;
  const bw = B / 4;
  const n = Math.round(W / bw);
  const binX = (i: number) => (i + 0.5) * bw;
  const surf = Array.from({ length: n }, () => 0);
  const binsOf = (cx: number, r: number) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) if (Math.abs(binX(i) - cx) < r) out.push(i);
    return out;
  };
  const p = car.pieces;
  for (let k = 0; k < p.length; k += 6) {
    const [, item, , x, y, a] = p.slice(k, k + 6);
    for (const o of kofferCellOffsets(item, a / 100)) {
      const top = y - o.y + B / 2 + 1;
      for (const i of binsOf(x + o.x, B / 2 + 1)) surf[i] = Math.max(surf[i], top);
    }
  }
  const act = car.active!;
  let best = { rot: 0, x: W / 2, score: Infinity };
  for (let rot = 0; rot < 4; rot++) {
    const offs = kofferCellOffsets(act.item, (rot * Math.PI) / 2);
    const minOx = Math.min(...offs.map((o) => o.x));
    const maxOx = Math.max(...offs.map((o) => o.x));
    for (let x0 = 0; x0 <= W; x0 += B / 2) {
      const x = kofferSnapX(act.item, rot, x0);
      if (x + minOx - B / 2 < -0.5 || x + maxOx + B / 2 > W + 0.5) continue;
      let comY = -Infinity;
      const under: number[] = [];
      for (const o of offs) {
        const bins = binsOf(x + o.x, B / 2 - 1);
        const s = bins.length ? Math.max(...bins.map((i) => surf[i])) : 0;
        under.push(s);
        comY = Math.max(comY, s + o.y + B / 2);
      }
      let holes = 0;
      let top = -Infinity;
      let above = 0;
      let supLo = Infinity;
      let supHi = -Infinity;
      offs.forEach((o, j) => {
        const bottom = comY - o.y - B / 2;
        const cellTop = comY - o.y + B / 2;
        top = Math.max(top, cellTop);
        if (cellTop - B / 2 > KOFFER.ROOF * B) above++;
        if (offs.some((q) => Math.abs(q.x - o.x) < 2 && q.y > o.y + 2)) return;
        holes += Math.max(0, bottom - under[j]);
        if (bottom - under[j] < 2) {
          supLo = Math.min(supLo, x + o.x - B / 2);
          supHi = Math.max(supHi, x + o.x + B / 2);
        }
      });
      const tips = x < supLo + 3 || x > supHi - 3 ? B * 2 : 0;
      const score = top + holes * 1.2 + tips + above * B * 2 + x * 0.02 + Math.random() * B * 0.3;
      if (score < best.score) best = { rot, x, score };
    }
  }
  return { rot: best.rot, x: best.x };
}

/** Findet das Sternbild im (verschobenen/skalierten) Himmel wieder – nur für Bots */
/**
 * Wackelturm-Bot: wählt Drehung und Position fürs fallende Teil.
 * Grobe Oberflächen-Karte des Turms in Halbblock-Spalten; bevorzugt flach aufliegende
 * Teile (wenig Lücken), niedrige Stellen und die Nähe zum Turm-Schwerpunkt.
 */
export function planTurm(lane: TurmLane): { rot: number; x: number } {
  const B = TURM.BLOCK;
  const half = B / 2;
  const bw = B / 4;
  const n = Math.round((TURM.LANE_HALF * 2 * B) / bw);
  const binX = (i: number) => -TURM.LANE_HALF * B + (i + 0.5) * bw;
  const platHalf = (TURM.PLATFORM_W / 2) * B;
  const surf = Array.from({ length: n }, (_, i) => (Math.abs(binX(i)) < platHalf ? 0 : -Infinity));
  /** Spalten unter einer Zelle (r: halbe Breite) */
  const binsOf = (cx: number, r: number) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) if (Math.abs(binX(i) - cx) < r) out.push(i);
    return out;
  };
  let comX = 0;
  let count = 0;
  const p = lane.pieces;
  for (let k = 0; k < p.length; k += 6) {
    const [, shape, , x, y, a] = p.slice(k, k + 6);
    if (y < -B) continue;
    comX += x;
    count++;
    for (const o of turmCellOffsets(shape, a / 100)) {
      const top = y - o.y + B / 2 + 1;
      for (const i of binsOf(x + o.x, B / 2 + 1)) surf[i] = Math.max(surf[i], top);
    }
  }
  comX = count ? comX / count : 0;
  const act = lane.active!;
  let best = { rot: 0, x: 0, score: Infinity };
  // Nur flach liegende Drehungen (geringste Höhe) – hohe, schmale Teile kippen zu leicht
  const heightOf = (rot: number) => {
    const ys = turmCellOffsets(act.shape, (rot * Math.PI) / 2).map((o) => o.y);
    return Math.max(...ys) - Math.min(...ys);
  };
  const flat = Math.min(...[0, 1, 2, 3].map(heightOf));
  for (let rot = 0; rot < 4; rot++) {
    if (heightOf(rot) > flat + 1) continue;
    const offs = turmCellOffsets(act.shape, (rot * Math.PI) / 2);
    const minOx = Math.min(...offs.map((o) => o.x));
    const maxOx = Math.max(...offs.map((o) => o.x));
    for (let x0 = -platHalf; x0 <= platHalf; x0 += half) {
      // Das Teil bewegt sich im Raster der Zellkanten – nur dort erreichbare Positionen planen
      const x = turmSnapX(act.shape, rot, x0);
      // Nur Positionen, bei denen das Teil komplett über der Plattform liegt
      if (x + minOx - B / 2 < -platHalf - 0.5 || x + maxOx + B / 2 > platHalf + 0.5) continue;
      // Landehöhe des Schwerpunkts: höchster Kontakt unter irgendeiner Zelle
      let comY = -Infinity;
      const under: number[] = [];
      for (const o of offs) {
        const bins = binsOf(x + o.x, B / 2 - 1);
        const s = bins.length ? Math.max(...bins.map((i) => surf[i])) : -Infinity;
        under.push(s);
        comY = Math.max(comY, s + o.y + B / 2);
      }
      if (!Number.isFinite(comY)) continue;
      let holes = 0;
      let overSea = 0;
      let top = -Infinity;
      let supLo = Infinity;
      let supHi = -Infinity;
      offs.forEach((o, j) => {
        const bottom = comY - o.y - B / 2;
        top = Math.max(top, comY - o.y + B / 2);
        // Zellen, unter denen eine eigene Zelle liegt, zählen nicht
        if (offs.some((q) => Math.abs(q.x - o.x) < 2 && q.y > o.y + 2)) return;
        if (Number.isFinite(under[j])) holes += Math.max(0, bottom - under[j]);
        else overSea++;
        if (Number.isFinite(under[j]) && bottom - under[j] < 2) {
          supLo = Math.min(supLo, x + o.x - B / 2);
          supHi = Math.max(supHi, x + o.x + B / 2);
        }
      });
      // Liegt der Schwerpunkt nicht über der Auflage, kippt das Teil
      const tips = x < supLo + 3 || x > supHi - 3 ? B * 2 : 0;
      const score = top + holes * 0.8 + tips + overSea * B * 3 + Math.abs(x - comX) * 0.25 + Math.random() * B * 0.4;
      if (score < best.score) best = { rot, x, score };
    }
  }
  return { rot: best.rot, x: best.x };
}

export function solveConstellation(name: string, stars: { id: number; x: number; y: number }[]): [number, number][] {
  const c = CONSTELLATIONS.find((k) => k.name === name);
  if (!c) return [];
  const [o0, o1] = [c.stars[0], c.stars[1]];
  const d0 = Math.hypot(o1[0] - o0[0], o1[1] - o0[1]);
  for (const p of stars) {
    for (const q of stars) {
      if (p === q) continue;
      const sc = Math.hypot(q.x - p.x, q.y - p.y) / d0;
      const ox = p.x - o0[0] * sc;
      const oy = p.y - o0[1] * sc;
      const mapped = c.stars.map(([x, y]) => stars.find((s) => Math.hypot(s.x - (ox + x * sc), s.y - (oy + y * sc)) < 0.004));
      if (mapped.every(Boolean)) return c.edges.map(([a, b]) => [mapped[a]!.id, mapped[b]!.id]);
    }
  }
  return [];
}


// ------------------------------------------------------------------ Sumo-Steg

interface SumoBotMemory {
  nextAt: number;
  moving: boolean;
  /** Eigene Ungenauigkeit, damit nicht alle Bots gleich spielen */
  slop: number;
  wobble: number;
}

const sumoBotMem = new WeakMap<Bot, SumoBotMemory>();

/** Sicherer Boden für den Bot: nur heile Planken ('!' knackt gleich weg) */
function sumoBotSafe(tiles: string, x: number, y: number) {
  const cell = sumoCellAt(x, y);
  return !!cell && tiles[sumoIdx(cell[0], cell[1])] === '#';
}

/**
 * Sumo-Bot: läuft zum nächsten Gegner – möglichst von der Steg-Mitte aus, damit der Schubs
 * nach außen geht –, rempelt, wenn er nah und ausgerichtet ist, und hält sich vom Rand fern.
 */
function sumoBot(bot: Bot, st: SumoState) {
  let mem = sumoBotMem.get(bot);
  if (!mem) sumoBotMem.set(bot, (mem = { nextAt: 0, moving: false, slop: rand(0.05, 0.3), wobble: rand(0, 6) }));
  const me = st.players[bot.id];
  if (st.sub !== 'play' || !me?.alive) {
    if (mem.moving) {
      mem.moving = false;
      bot.send('stick', { x: 0, y: 0 });
    }
    return;
  }
  const now = Date.now();
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(80, 140);

  // Mitte der heilen Planken
  let cx = 0;
  let cy = 0;
  let n = 0;
  for (let i = 0; i < st.tiles.length; i++) {
    if (st.tiles[i] !== '#') continue;
    cx += SUMO.OX + (i % SUMO.COLS) * SUMO.TILE + SUMO.TILE / 2;
    cy += SUMO.OY + Math.floor(i / SUMO.COLS) * SUMO.TILE + SUMO.TILE / 2;
    n++;
  }
  if (!n) {
    cx = me.x;
    cy = me.y;
  } else {
    cx /= n;
    cy /= n;
  }
  const norm = (x: number, y: number) => {
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l, l: Math.hypot(x, y) };
  };

  const foes = Object.entries(st.players).filter(([id, p]) => id !== bot.id && p.alive);
  const target = foes.sort((a, b) => Math.hypot(a[1].x - me.x, a[1].y - me.y) - Math.hypot(b[1].x - me.x, b[1].y - me.y))[0]?.[1];

  let want = { x: 0, y: 0 };
  let dashOk = false;
  if (target) {
    // Von innen anlaufen: Punkt zwischen Gegner und Steg-Mitte
    const out = norm(target.x - cx, target.y - cy);
    const behind = { x: target.x - out.x * 14, y: target.y - out.y * 14 };
    const toBehind = norm(behind.x - me.x, behind.y - me.y);
    const toT = norm(target.x - me.x, target.y - me.y);
    const goal = toBehind.l > 10 && toT.l > 16 ? toBehind : toT;
    want = { x: goal.x, y: goal.y };
    // Rempeln: nah dran, Stoß zeigt grob nach außen, und man landet selbst nicht im Wasser
    const aligned = toT.x * out.x + toT.y * out.y > 0.2 || out.l < 10;
    const land = sumoBotSafe(st.tiles, me.x + toT.x * 30, me.y + toT.y * 30);
    dashOk = toT.l < 34 && aligned && land && me.cd <= 0;
    if (dashOk) want = { x: toT.x, y: toT.y };
  }

  // Randvermeidung: voraus schauen und Umgebung abtasten
  const home = norm(cx - me.x, cy - me.y);
  let danger = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (!sumoBotSafe(st.tiles, me.x + Math.cos(a) * 12, me.y + Math.sin(a) * 12)) danger++;
  }
  const aheadBad = !sumoBotSafe(st.tiles, me.x + want.x * 16, me.y + want.y * 16) || !sumoBotSafe(st.tiles, me.x + want.x * 28, me.y + want.y * 28);
  if (aheadBad || danger >= 3 || !sumoBotSafe(st.tiles, me.x, me.y)) {
    const k = aheadBad ? 1.4 : danger / 4;
    want = { x: want.x + home.x * k, y: want.y + home.y * k };
    dashOk = dashOk && !aheadBad;
  }
  // etwas menschliche Unschärfe
  const wob = Math.sin(now / 700 + mem.wobble) * mem.slop;
  const w = norm(want.x + wob * -want.y, want.y + wob * want.x);
  if (w.l < 0.05) {
    if (mem.moving) bot.send('stick', { x: 0, y: 0 });
    mem.moving = false;
    return;
  }
  mem.moving = true;
  bot.send('stick', { x: Math.round(w.x * 100) / 100, y: Math.round(w.y * 100) / 100 });
  if (dashOk && !me.stun && Math.random() < 0.22) bot.send('dash');
}

// ------------------------------------------------------------------ Wackel-Prügelei

interface WackelBotMemory {
  nextAt: number;
  moving: boolean;
  grabbing: boolean;
  /** Seit wann hält der Bot einen Spieler fest */
  holdSince: number;
  /** Richtung, in die der Gehaltene geschleppt wird (−1/1) */
  dragDir: number;
  /** Eigene Ungenauigkeit/Aggressivität, damit nicht alle Bots gleich spielen */
  slop: number;
  aggro: number;
  lastJump: number;
  lastPunch: number;
  hangSince: number;
}

/** Was der Wackel-Bot vom Bot braucht (im Test reicht ein Ersatz-Objekt) */
export type WackelBotHost = { id: string; send(action: string, payload?: unknown): void };

const wackelBotMem = new WeakMap<WackelBotHost, WackelBotMemory>();

/** Nächste Kante der Plattform (x) in Richtung dir */
function wackelEdgeX(p: WackelPlatform, dir: number) {
  return dir < 0 ? p.x : p.x + p.w;
}

/**
 * Wackel-Bot: torkelt zum nächsten Gegner, haut zu, wenn er nah ist, packt ihn ab und zu und
 * schleppt ihn zur nächsten Kante, wo er ihn ins Wasser wirft. Hängt er selbst an einer Kante,
 * klettert er mit SPRINGEN hoch; am Rand ohne Beute dreht er um.
 * Baugerüst: stemmt sich gegen Böen (nah an der Kante oder ganz oben duckt er sich). Güterzug: duckt sich, wenn eine
 * Brücke kommt. Bretter/Waggons, die im Sudden Death gleich wegbrechen, verlässt er.
 */
export function wackelBot(bot: WackelBotHost, st: WackelState) {
  let mem = wackelBotMem.get(bot);
  if (!mem) wackelBotMem.set(bot, (mem = { nextAt: 0, moving: false, grabbing: false, holdSince: 0, dragDir: 1, slop: rand(0.05, 0.3), aggro: rand(0.3, 0.8), lastJump: 0, lastPunch: 0, hangSince: 0 }));
  const me = st.players[bot.id];
  const stop = () => {
    if (mem!.moving) {
      mem!.moving = false;
      bot.send('stick', { x: 0, y: 0 });
    }
    if (mem!.grabbing) {
      mem!.grabbing = false;
      bot.send('btn', { b: 'grab', down: false, x: 0, y: 0 });
    }
  };
  if (st.sub !== 'play' || !me?.alive || me.parts.length < 3) return stop();
  const now = Date.now();
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(90, 150);
  if (me.stun) return stop();

  // Bretter/Waggons, die gleich wegbrechen (oder schon weg sind), gibt es für den Bot nicht
  const full = wackelStage(st.stage);
  const doomed = new Set((st.drop ?? []).map((d) => full.platforms[d.i]));
  const stage: WackelStage = doomed.size ? { ...full, platforms: full.platforms.filter((p) => !doomed.has(p)) } : full;
  const tilt = (st.tilt * Math.PI) / 1800;
  const mx = me.parts[0];
  const my = me.parts[1];
  const plat = wackelPlatformUnder(stage, mx, my + WACKEL.STAND_H - 6, tilt, 16);
  const send = (x: number, y: number) => {
    mem!.moving = true;
    bot.send('stick', { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  };
  const grabOff = () => {
    if (!mem!.grabbing) return;
    mem!.grabbing = false;
    bot.send('btn', { b: 'grab', down: false, x: 0, y: 0 });
  };

  // Güterzug: Brücke kommt → loslassen und ducken, bis sie vorbei ist (wer an der Kante hängt, bleibt unten)
  const br = st.bridge;
  if (br && (br[1] > 0 ? br[1] < 1400 : br[0] > mx - 40)) {
    if (me.grab === 2) return;
    grabOff();
    send(0, 1);
    return;
  }
  // Baugerüst: Böe (kurz vorher und solange sie weht) – dagegenstemmen; nah an der Kante bzw. ganz oben ducken
  const wind = st.wind;
  if (wind && wind[1] < 500 && me.grab === 0) {
    const dir = wind[0];
    const edgeDist = plat ? (dir > 0 ? plat.x + plat.w - mx : mx - plat.x) : 0;
    const top = !!plat && !stage.platforms.some((p) => p.y < plat.y - 10);
    grabOff();
    if (!plat || edgeDist < 70 || top) send(-dir * 0.35, 1);
    else send(-dir * 0.9, 0);
    return;
  }
  // Steht auf einem Brett/Waggon, das gleich wegbricht → zur nächsten sicheren Plattform (Lücken überspringen)
  const onDoomed = [...doomed].some((p) => {
    const sy = wackelSurfaceY(p, mx);
    return sy !== null && Math.abs(sy - (my + WACKEL.STAND_H)) < 14;
  });
  if (onDoomed && me.grab !== 2) {
    const safe = stage.platforms.map((p) => ({ p, d: Math.abs(p.x + p.w / 2 - mx) + Math.abs(p.y - my) })).sort((a, b) => a.d - b.d)[0]?.p;
    if (safe) {
      const dirX = Math.sign(safe.x + safe.w / 2 - mx) || 1;
      const edge = dirX > 0 ? safe.x - mx : mx - (safe.x + safe.w);
      grabOff();
      if (edge < 34 && edge > -10 && now - mem.lastJump > 700) {
        mem.lastJump = now;
        bot.send('btn', { b: 'jump', down: true, x: dirX, y: -1 });
      }
      send(dirX, 0);
      return;
    }
  }
  const grab = (on: boolean, x = 0, y = 0) => {
    if (mem!.grabbing === on) return;
    mem!.grabbing = on;
    bot.send('btn', { b: 'grab', down: on, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  };

  // An einer Kante hängen → kurz zappeln, dann hochklettern
  if (me.grab === 2) {
    if (!mem.hangSince) mem.hangSince = now;
    if (now - mem.hangSince > rand(300, 900) && now - mem.lastJump > 700) {
      mem.lastJump = now;
      bot.send('btn', { b: 'jump', down: true, x: 0, y: 0 });
    }
    return;
  }
  mem.hangSince = 0;

  // Jemanden im Griff: zur nächsten Kante schleppen und dort rauswerfen
  if (me.grab === 1) {
    if (!mem.holdSince) {
      mem.holdSince = now;
      mem.dragDir = plat ? (mx - plat.x < plat.x + plat.w - mx ? -1 : 1) : me.f;
    }
    const edge = plat ? wackelEdgeX(plat, mem.dragDir) : mx + mem.dragDir * 40;
    const dist = Math.abs(edge - mx);
    if (dist < 14 || now - mem.holdSince > 3200) {
      // Werfen: Stick nach außen, dann loslassen
      send(mem.dragDir, -0.35);
      mem.holdSince = 0;
      mem.grabbing = false;
      bot.send('btn', { b: 'grab', down: false, x: mem.dragDir, y: -0.35 });
      mem.nextAt = now + 350;
      return;
    }
    send(mem.dragDir * 0.9, 0);
    return;
  }
  mem.holdSince = 0;

  // Ziel: nächster Gegner (bevorzugt auf gleicher Höhe)
  const foes = Object.entries(st.players).filter(([id, p]) => id !== bot.id && p.alive && p.parts.length >= 3);
  const target = foes
    .map(([id, p]) => ({ id, p, d: Math.hypot(p.parts[0] - mx, (p.parts[1] - my) * 1.6) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!target) return stop();
  const tx = target.p.parts[0];
  const ty = target.p.parts[1];
  const dx = tx - mx;
  const dy = ty - my;
  const dist = Math.hypot(dx, dy);
  let wantX = Math.sign(dx) || me.f;
  let wantY = 0;

  // Wasser steigt: hoch hinaus (Gerüst/Zug haben keine Flut)
  if (st.sudden && plat && stage.fallY === undefined) {
    const higher = stage.platforms.filter((p) => p.y < plat.y - 10).sort((a, b) => Math.abs(a.x + a.w / 2 - mx) - Math.abs(b.x + b.w / 2 - mx))[0];
    if (higher) {
      const cx = higher.x + higher.w / 2;
      wantX = Math.sign(cx - mx) || 1;
      if (Math.abs(cx - mx) < higher.w / 2 + 6 && now - mem.lastJump > 900) {
        mem.lastJump = now;
        bot.send('btn', { b: 'jump', down: true, x: wantX, y: -1 });
      }
    }
  }

  // Randvermeidung: vor der Kante umdrehen, außer der Gegner steht gleich dahinter (springen).
  // Über dem Abgrund (Gerüst/Zug) schaut der Bot weiter voraus und springt Lücken entschlossen mit Anlauf.
  if (plat) {
    const abyss = stage.fallY !== undefined;
    const ahead = mx + wantX * (abyss ? 24 : 14);
    const sy = wackelSurfaceY(plat, ahead, tilt);
    if (sy === null) {
      const landing = wackelPlatformUnder(stage, mx + wantX * (abyss ? 44 : 30), my + WACKEL.STAND_H, tilt, 60);
      if (landing && Math.abs(dx) > 20 && now - mem.lastJump > 900 && (abyss || Math.random() < 0.5)) {
        mem.lastJump = now;
        bot.send('btn', { b: 'jump', down: true, x: wantX, y: abyss ? -0.5 : -1 });
      } else if (Math.abs(dx) > 16 || dist > 26) wantX = -wantX * 0.6;
      else wantX *= 0.3;
    }
  }
  // Gegner steht höher: hochspringen – auch von den tiefen Planken zurück aufs Deck
  const higherAhead = stage.platforms.find((p) => p.y < my + WACKEL.STAND_H - 12 && p.y > my - 46 && mx + wantX * 28 > p.x - 4 && mx + wantX * 28 < p.x + p.w + 4);
  if (((dy < -22 && Math.abs(dx) < 40) || (higherAhead && plat && higherAhead !== plat)) && now - mem.lastJump > 1000 && Math.random() < 0.45) {
    mem.lastJump = now;
    wantX = higherAhead ? Math.sign(higherAhead.x + higherAhead.w / 2 - mx) || wantX : wantX;
    bot.send('btn', { b: 'jump', down: true, x: wantX, y: -1 });
  }

  const close = dist < 20;
  if (close) {
    const dirX = Math.sign(dx) || me.f;
    const dirY = Math.max(-0.6, Math.min(0.4, dy / 20));
    // Greifen oder hauen?
    if (!mem.grabbing && Math.random() < 0.28 * mem.aggro) {
      grab(true, dirX, dirY);
      send(dirX * 0.5, dirY);
      return;
    }
    if (mem.grabbing && Math.random() < 0.3) grab(false);
    if (!mem.grabbing && me.cd <= 0 && now - mem.lastPunch > 650 && Math.random() < 0.45 + mem.aggro * 0.3) {
      mem.lastPunch = now;
      bot.send('btn', { b: 'punch', down: true, x: dirX, y: dirY });
    }
    wantX = dirX * 0.45;
    wantY = dirY * 0.5;
  } else if (mem.grabbing && Math.random() < 0.25) grab(false);

  const wob = Math.sin(now / 600 + mem.slop * 20) * mem.slop;
  send(Math.max(-1, Math.min(1, wantX + wob)), wantY);
}

// ------------------------------------------------------------------ Angeln

interface AngelBotMemory {
  nextAt: number;
  /** Für welchen Wurf schon geplant wurde (Auswerfen / Anschlagen) */
  castFor: number;
  castAt: number;
  strikeFor: number;
  strikeAt: number;
  nibbles: number;
  hold: boolean;
  tilt: number;
  /** Eigene Ruhe/Hektik beim Drill */
  calm: number;
  dreamUntil: number;
}

const angelBotMem = new WeakMap<Bot, AngelBotMemory>();

/**
 * Angel-Bot: wirft mit zufälliger Kraft aus, schlägt mit Reaktionszeit an (manchmal zu spät,
 * selten zu früh) und hält beim Drill die Spannung grob in der Mitte – mit etwas Rauschen.
 */
function angelBot(bot: Bot, st: AngelnState) {
  let mem = angelBotMem.get(bot);
  if (!mem) {
    mem = { nextAt: 0, castFor: -1, castAt: 0, strikeFor: -1, strikeAt: 0, nibbles: 0, hold: false, tilt: 0, calm: rand(0.05, 0.16), dreamUntil: 0 };
    angelBotMem.set(bot, mem);
  }
  const me = st.players[bot.id];
  if (!me || st.sub === 'over' || st.sub === 'intro') return;
  const now = Date.now();
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(70, 130);

  if (me.st === 'idle' && st.sub === 'play') {
    if (mem.castFor !== me.castSeq) {
      mem.castFor = me.castSeq;
      mem.castAt = now + rand(500, 2200);
    } else if (now >= mem.castAt) {
      mem.castAt = Infinity;
      bot.send('cast', { power: Math.round(rand(0.15, 1) * 100) / 100, aim: Math.round(rand(-0.7, 0.7) * 100) / 100 });
    }
    return;
  }
  if (me.st === 'wait') {
    // Selten auf ein Zupfen reinfallen
    if (me.nibbles > mem.nibbles && Math.random() < 0.06) bot.send('strike');
    mem.nibbles = me.nibbles;
    return;
  }
  mem.nibbles = 0;
  if (me.st === 'bite') {
    if (mem.strikeFor !== me.castSeq) {
      mem.strikeFor = me.castSeq;
      // Reaktionszeit: meist rechtzeitig, ab und zu verpennt
      mem.strikeAt = now + (Math.random() < 0.12 ? rand(1100, 1600) : rand(250, 850));
    } else if (now >= mem.strikeAt) {
      mem.strikeAt = Infinity;
      bot.send('strike');
    }
    return;
  }
  if (me.st === 'reel') {
    // Spannung um die Mitte halten; bei Zug lieber früher loslassen
    const target = 0.5 - (me.pull ? 0.08 : 0) + rand(-mem.calm, mem.calm);
    // Ab und zu träumt der Bot und kurbelt einfach weiter (→ Schnur reißt manchmal)
    if (Math.random() < 0.004) mem.dreamUntil = now + rand(900, 1800);
    const hold = now < mem.dreamUntil || (mem.hold ? me.tension < target + 0.06 : me.tension < target - 0.06);
    const tilt = me.pull && Math.random() < 0.7 ? -me.pull * 0.8 : 0;
    if (hold !== mem.hold || Math.abs(tilt - mem.tilt) > 0.3) {
      mem.hold = hold;
      mem.tilt = tilt;
      bot.send('reel', { hold, tilt });
    }
    return;
  }
  mem.hold = false;
  mem.tilt = 0;
}

// ------------------------------------------------------------------ Wer ist der Tourist?

/** Pro Bot und Runde: wann der Bot-Tourist rät bzw. der Bot jemanden anklagt */
const tourMem = new WeakMap<Bot, { round: number; guessAt: number; accuseAt: number }>();

/**
 * Bots können nicht reden – sie fragen nach ein paar Sekunden zufällig jemanden,
 * raten als Tourist irgendwann einen Ort, klagen selten zufällig an und stimmen zufällig ab.
 */
function tourBot(bot: Bot, st: TourState) {
  const p = bot.priv?.kind === 'tourist' ? bot.priv.state : null;
  if (!p || p.round !== st.round || !(bot.id in st.points)) return;
  let mem = tourMem.get(bot);
  if (!mem || mem.round !== st.round) {
    const now = Date.now();
    mem = { round: st.round, guessAt: now + rand(25000, 70000), accuseAt: Math.random() < 0.35 ? now + rand(15000, 80000) : Infinity };
    tourMem.set(bot, mem);
  }
  const others = Object.keys(st.points).filter((id) => id !== bot.id);
  const pickOne = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  const cur = () => (bot.state?.mini?.kind === 'tourist' ? bot.state.mini.state : null);

  if (st.sub === 'play') {
    if (st.asker === bot.id) {
      bot.once(`tour-ask-${st.round}-${st.askSeq}`, async () => {
        await sleep(rand(2500, 6000));
        const s2 = cur();
        if (!s2 || s2.sub !== 'play' || s2.asker !== bot.id || s2.askSeq !== st.askSeq) return;
        const back = s2.lastAsk?.to === bot.id ? s2.lastAsk.from : null;
        bot.send('ask', { target: pickOne(others.filter((id) => id !== back)) });
      });
    }
    const now = Date.now();
    if (p.tourist && now >= mem.guessAt) {
      mem.guessAt = Infinity;
      bot.send('guess', { loc: Math.floor(Math.random() * TOUR_LOCATIONS.length) });
    } else if (now >= mem.accuseAt && !st.accusers.includes(bot.id)) {
      mem.accuseAt = Infinity;
      bot.send('accuse', { target: pickOne(others) });
    }
  }

  const v = st.vote;
  if (st.sub === 'vote' && v && v.passed === null && v.accuser !== bot.id && v.accused !== bot.id && p.myVote === null) {
    bot.once(`tour-vote-${st.phaseNo}`, async () => {
      await sleep(rand(1000, 3500));
      if (cur()?.phaseNo === st.phaseNo) bot.send('vote', { yes: Math.random() < 0.6 });
    });
  }
}

// ------------------------------------------------------------------ Werwölfe im Dorf

/**
 * Bots können nicht diskutieren: Wölfe wählen ein zufälliges Nicht-Wolf-Opfer (und schließen sich
 * gern dem Rudel an), die Seherin schaut in Unbekannte, die Hexe heilt/vergiftet manchmal,
 * am Tag stimmen alle zufällig ab. Der Leader-Bot (VIP) kürzt die Diskussion ab.
 */
function wolfBot(bot: Bot, st: WolfState) {
  const p = bot.priv?.kind === 'werwolf' ? bot.priv.state : null;
  if (!p || !(bot.id in st.alive)) return;
  const pickOne = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  const cur = () => (bot.state?.mini?.kind === 'werwolf' ? bot.state.mini.state : null);
  const still = () => cur()?.phaseNo === st.phaseNo;
  const others = Object.keys(st.alive).filter((id) => st.alive[id] && id !== bot.id);

  if (st.sub === 'day' && bot.leader) {
    bot.once(`wolf-day-${st.phaseNo}`, async () => {
      await sleep(4000);
      if (still()) bot.socket.emit('vip:mini', 'skip');
    });
  }
  // Der Jäger ist schon tot, wenn er schießt
  if (st.sub === 'hunter' && st.hunter === bot.id && !st.shotDone) {
    bot.once(`wolf-shoot-${st.phaseNo}`, async () => {
      await sleep(rand(1500, 4000));
      const alive = Object.keys(st.alive).filter((id) => st.alive[id] && id !== bot.id);
      if (still() && alive.length) bot.send('shoot', { target: pickOne(alive) });
    });
  }
  if (!p.alive) return;

  if (st.sub === 'night') {
    if (p.role === 'wolf') {
      const prey = others.filter((id) => !p.partners.includes(id));
      const packPicks = Object.entries(p.pack).filter(([w]) => w !== bot.id).map(([, t]) => t);
      if (!p.nightPick) {
        bot.once(`wolf-night-${st.phaseNo}`, async () => {
          await sleep(rand(1500, 5000));
          const latest = bot.priv?.kind === 'werwolf' ? bot.priv.state : p;
          const join = Object.entries(latest.pack).filter(([w]) => w !== bot.id).map(([, t]) => t);
          if (still() && prey.length) bot.send('night', { target: join.length && Math.random() < 0.8 ? pickOne(join) : pickOne(prey) });
        });
      } else if (packPicks.some((t) => t !== p.nightPick)) {
        // Uneinig → nach kurzem Zögern oft dem Rudel anschließen
        bot.once(`wolf-agree-${st.phaseNo}`, async () => {
          await sleep(rand(2000, 4000));
          if (still() && Math.random() < 0.6) bot.send('night', { target: pickOne(packPicks) });
        });
      }
    } else if (!p.nightPick) {
      bot.once(`wolf-night-${st.phaseNo}`, async () => {
        await sleep(rand(1500, 6000));
        const fresh = p.role === 'seherin' ? others.filter((id) => !p.seen.some((x) => x.id === id)) : others;
        const pool = fresh.length ? fresh : others;
        if (still() && pool.length) bot.send('night', { target: pickOne(pool) });
      });
    }
  }

  if (st.sub === 'witch' && p.role === 'hexe' && !p.witchDone) {
    bot.once(`wolf-witch-${st.phaseNo}`, async () => {
      await sleep(rand(1500, 4000));
      if (!still()) return;
      if (p.victim && p.heal && Math.random() < 0.5) bot.send('heal', { on: true });
      if (p.poison && others.length && Math.random() < 0.2) bot.send('poison', { target: pickOne(others) });
      await sleep(300);
      bot.send('witchDone');
    });
  }

  if (st.sub === 'vote' && !p.myVote) {
    bot.once(`wolf-vote-${st.phaseNo}`, async () => {
      await sleep(rand(800, 3500));
      const pool = p.role === 'wolf' ? others.filter((id) => !p.partners.includes(id)) : others;
      if (still()) bot.send('vote', { target: Math.random() < 0.12 || !pool.length ? 'none' : pickOne(pool) });
    });
  }

}

/** Sprüche-Duell: Antworten der Bots (passen zu fast jeder Frage) */
const QUIP_BOT_ANSWERS = [
  'Ein Bot mit Gefühlen',
  'Dosenbier im Schulranzen',
  'Mein drittes Paar Wollsocken',
  'Jürgen vom Kundenservice',
  'Zu viel Knoblauch',
  'Die Oma von Tobi',
  'Ein Goldfisch namens Gerd',
  'Kakao mit Strohhalm aus Nudeln',
  'Ein sehr lauter Schlager',
  'Leider ausverkauft',
  '404: Witz nicht gefunden',
  'Der Akku ist leer',
  'Konfetti. Überall Konfetti.',
  'Ein Dackel mit Sonnenbrille',
  'Pommes rot-weiß',
  'Ein USB-Stick voller Katzenfotos',
];

function shuffleQuip<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ------------------------------------------------------------------ Pixel-Galerie

/**
 * Bots malen ein einfaches Motiv (Farbverlauf-Himmel + Kreis/Kasten/Streifen), schicken es in
 * zwei, drei Etappen als Entwurf und dann fertig; abgestimmt wird zufällig (nie fürs eigene Bild).
 * Der Leader-Bot (VIP) blättert Intro, Auflösung und Zwischenstand etwas schneller weiter.
 */
const pixMem = new WeakMap<Bot, Set<string>>();

function pixBot(bot: Bot, st: PixelState) {
  if (!st.players.includes(bot.id)) return;
  let mem = pixMem.get(bot);
  if (!mem) pixMem.set(bot, (mem = new Set()));
  const seen = mem;
  // Neues Spiel (z. B. „Nochmal“ im Arcade-Modus) → Gedächtnis leeren
  if (st.sub === 'intro' && st.round === 1 && seen.has('paint-1')) seen.clear();
  /** Jeden Schritt nur einmal (bot.once verhindert nur gleichzeitiges Ausführen) */
  const first = (key: string) => (seen.has(key) ? false : (seen.add(key), true));
  const p = bot.priv?.kind === 'pixel' && bot.priv.state.round === st.round && bot.priv.state.sub === st.sub ? bot.priv.state : null;
  const cur = () => (bot.state?.mini?.kind === 'pixel' ? bot.state.mini.state : null);
  const still = () => cur()?.round === st.round && cur()?.sub === st.sub;

  if (st.sub === 'paint' && first(`paint-${st.round}`)) {
    bot.once(`pix-paint-${st.round}`, async () => {
      const pic = pixBotPicture();
      const steps = 3;
      for (let k = 1; k <= steps; k++) {
        await sleep(rand(2500, 7000));
        if (!still()) return;
        // Zeilenweise "malen": erst oben, dann mehr
        const upto = Math.round((PIXEL.SIZE * k) / steps) * PIXEL.SIZE;
        const partial = pic.map((c, i) => (i < upto ? c : -1));
        bot.send('paint', { round: st.round, pic: cellsToPic(partial), done: k === steps });
      }
    });
  }
  if (st.sub === 'vote' && p?.canVote && p.myVote === null && first(`vote-${st.round}`)) {
    bot.once(`pix-vote-${st.round}`, async () => {
      await sleep(rand(1500, 5000));
      const options = st.gallery.map((_, i) => i).filter((i) => i !== p.mine);
      if (still() && options.length) bot.send('vote', { round: st.round, idx: options[Math.floor(Math.random() * options.length)] });
    });
  }
  if (bot.leader && (st.sub === 'intro' || st.sub === 'reveal' || st.sub === 'scores') && first(`next-${st.sub}-${st.round}`)) {
    bot.once(`pix-next-${st.sub}-${st.round}`, async () => {
      await sleep(st.sub === 'intro' ? 2000 : 4000);
      if (still()) bot.socket.emit('vip:mini', 'next');
    });
  }
}

/** Zufallsmotiv als Farbindizes (−1 = leer) */
function pixBotPicture(): number[] {
  const n = PIXEL.SIZE;
  const pick = () => Math.floor(Math.random() * PIXEL_COLORS.length);
  const cells: number[] = new Array(n * n).fill(-1);
  const set = (x: number, y: number, c: number) => {
    if (x >= 0 && y >= 0 && x < n && y < n) cells[y * n + x] = c;
  };
  // Hintergrund: Verlauf aus zwei Farben (oder leer lassen)
  if (Math.random() < 0.75) {
    const a = pick();
    const b = pick();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) set(x, y, y + ((x * 7 + y * 3) % 4) - 2 < n / 2 ? a : b);
  }
  const fg = pick();
  const cx = 4 + Math.floor(Math.random() * 8);
  const cy = 4 + Math.floor(Math.random() * 8);
  const r = 2 + Math.floor(Math.random() * 4);
  const shape = Math.floor(Math.random() * 3);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const inside = shape === 0 ? (x - cx) ** 2 + (y - cy) ** 2 <= r * r : shape === 1 ? Math.abs(x - cx) <= r && Math.abs(y - cy) <= r - 1 : (x + y) % 5 === 0;
      if (inside) set(x, y, fg);
    }
  }
  // Zwei "Augen" + Kontur-Punkte, damit es nach etwas aussieht
  if (shape !== 2) {
    set(cx - 1, cy - 1, 0);
    set(cx + 1, cy - 1, 0);
  }
  return cells;
}

// ------------------------------------------------------------------ Bogen-Arena

interface BogenBotMemory {
  nextAt: number;
  stick: string;
  stickAt: number;
  shootAt: number;
  jumpAt: number;
  dashAt: number;
  /** Festhängen erkennen */
  lastX: number;
  lastY: number;
  checkAt: number;
  unstickUntil: number;
  unstickDir: number;
  /** Eigene Zielgenauigkeit (Toleranz in px) */
  slop: number;
  round: number;
  /** Letzter Schuss (lange keiner → direkt hinterher) */
  lastShot: number;
  /** Seit wann der Bot gegen eine Wand drückt */
  blockedSince: number;
}

const bogenBotMem = new WeakMap<Bot, BogenBotMemory>();

/** Steht unter (x, y) innerhalb von `depth` px ein Boden oder eine Plattform? */
function bogenBotFloor(tiles: string, x: number, y: number, depth: number) {
  const c = Math.floor(x / BOGEN.TILE);
  for (let r = Math.floor(y / BOGEN.TILE); r <= Math.floor((y + depth) / BOGEN.TILE); r++) {
    if (bogenTile(tiles, c, r) !== '.') return true;
  }
  return false;
}

function bogenBotStick(bot: Bot, mem: BogenBotMemory, x: number, y: number) {
  const key = `${x.toFixed(2)},${y.toFixed(2)}`;
  const now = Date.now();
  if (key === mem.stick && now - mem.stickAt < 300) return;
  mem.stick = key;
  mem.stickAt = now;
  bot.send('stick', { x, y });
}

/**
 * Bogen-Arena-Bot: schießt, wenn ein Gegner grob in einer der 8 Richtungen frei vor ihm steht,
 * hält etwas Abstand, sammelt Pfeile auf, wenn der Köcher leer ist, springt über Lücken und
 * an Wänden hoch und weicht anfliegenden Pfeilen manchmal aus (= fängt sie).
 */
function bogenBot(bot: Bot, st: BogenState) {
  let mem = bogenBotMem.get(bot);
  if (!mem) {
    mem = { nextAt: 0, stick: '', stickAt: 0, shootAt: 0, jumpAt: 0, dashAt: 0, lastX: 0, lastY: 0, checkAt: 0, unstickUntil: 0, unstickDir: 1, slop: rand(5, 11), round: 0, lastShot: 0, blockedSince: 0 };
    bogenBotMem.set(bot, mem);
  }
  const me = st.players[bot.id];
  const now = Date.now();
  if (st.round !== mem.round) {
    mem.round = st.round;
    // Nach dem Countdown nicht alle gleichzeitig schießen
    mem.shootAt = now + BOGEN.COUNTDOWN_MS + rand(900, 2200);
    mem.lastShot = now + BOGEN.COUNTDOWN_MS;
  }
  if (st.sub !== 'play' || !me?.alive) {
    if (mem.stick !== '0.00,0.00') bogenBotStick(bot, mem, 0, 0);
    return;
  }
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(70, 110);

  const tiles = BOGEN_STAGES[st.stage].tiles;
  const H = BOGEN.H;
  const cy = me.y - H / 2;
  const foes = Object.entries(st.players)
    .filter(([id, p]) => id !== bot.id && p.alive)
    .map(([, p]) => ({ p, dx: bogenDx(me.x, p.x), dy: bogenDy(cy, p.y - H / 2) }))
    .sort((a, b) => Math.hypot(a.dx, a.dy * 1.5) - Math.hypot(b.dx, b.dy * 1.5));

  // --- Ausweichen: feindlicher Pfeil fliegt auf mich zu → manchmal fangen
  if (me.cd <= 0 && now > mem.dashAt) {
    for (const a of st.arrows) {
      if (a.s !== 0) continue;
      const dx = bogenDx(a.x, me.x);
      const dy = bogenDy(a.y, cy);
      const d = Math.hypot(dx, dy);
      if (d > 55 || d < 6) continue;
      const toward = (a.vx * dx + a.vy * dy) / (Math.hypot(a.vx, a.vy) * d || 1);
      if (toward > 0.85) {
        mem.dashAt = now + 600;
        if (Math.random() < 0.45) {
          bot.send('btn', { b: 'dash', down: true, x: 0, y: -1 });
          return;
        }
        break;
      }
    }
  }

  // --- Schießen
  if (me.arrows > 0 && now >= mem.shootAt) {
    for (const f of foes.slice(0, 3)) {
      // etwas vorhalten
      const lead = Math.min(0.25, Math.hypot(f.dx, f.dy) / BOGEN.ARROW_V);
      const dx = f.dx + f.p.vx * lead;
      const dy = f.dy + f.p.vy * lead * 0.5;
      let dir = -1;
      if (Math.abs(dy) < mem.slop && Math.abs(dx) < 230) dir = dx > 0 ? 0 : 4;
      else if (Math.abs(dx) < mem.slop * 0.8 && Math.abs(dy) < 160) dir = dy > 0 ? 2 : 6;
      else if (Math.abs(Math.abs(dx) - Math.abs(dy)) < mem.slop * 1.4 && Math.abs(dx) < 150) dir = dx > 0 ? (dy > 0 ? 1 : 7) : dy > 0 ? 3 : 5;
      if (dir < 0) continue;
      const v = BOGEN_DIRS[dir];
      const dist = Math.hypot(dx, dy);
      if (!bogenLineFree(tiles, me.x + v.x * 7, cy + v.y * 7, v.x * dist, v.y * dist)) continue;
      bot.send('btn', { b: 'shoot', down: true, x: v.x, y: v.y });
      mem.stick = '';
      mem.shootAt = now + rand(550, 1200);
      mem.lastShot = now;
      return;
    }
  }

  // --- Ziel wählen
  let goal: { x: number; y: number } | null = null;
  let retreat = false;
  const free = st.arrows.filter((a) => a.s === 1 || (a.s === 2 && !a.vx && !a.vy));
  if (me.arrows < 2 && free.length) {
    const near = free
      .map((a) => ({ a, d: Math.hypot(bogenDx(me.x, a.x), bogenDy(me.y, a.y) * 2) }))
      .sort((x, y) => x.d - y.d)[0];
    if (me.arrows === 0 || near.d < 70) goal = { x: near.a.x, y: near.a.y + 4 };
  }
  if (!goal && st.chest && Math.hypot(bogenDx(me.x, st.chest.x), bogenDy(me.y, st.chest.y)) < 160) goal = st.chest;
  const foe = foes[0];
  if (!goal && foe) {
    if (me.arrows > 0 && Math.abs(foe.dx) < 50 && Math.abs(foe.dy) < 22) {
      // Zu nah: Abstand halten (und dabei schießen)
      retreat = true;
      goal = { x: me.x - Math.sign(foe.dx || 1) * 60, y: me.y };
    } else if (me.arrows === 0) {
      // Keine Pfeile in Sicht: Kopfsprung versuchen
      goal = { x: foe.p.x, y: foe.p.y - H - 8 };
    } else if (now - mem.lastShot > 3500 || !bogenLineFree(tiles, me.x, cy, foe.dx, foe.dy)) {
      // Keine freie Schusslinie (oder lange nichts passiert): direkt hinterher
      goal = { x: foe.p.x, y: foe.p.y };
    } else {
      // Auf gleiche Höhe oder Diagonale kommen
      goal = { x: foe.p.x - Math.sign(foe.dx || 1) * 70, y: foe.p.y };
    }
  }
  if (!goal) goal = { x: me.x, y: me.y };

  const gdx = bogenDx(me.x, goal.x);
  const gdy = bogenDy(me.y, goal.y);
  let mx = Math.abs(gdx) > 6 ? Math.sign(gdx) : 0;
  let my = 0;
  let jump = false;

  // Festhängen: kaum bewegt, obwohl wir wollten → kurz andersherum + springen
  if (now > mem.checkAt) {
    const moved = Math.hypot(bogenDx(mem.lastX, me.x), bogenDy(mem.lastY, me.y));
    if (moved < 4 && (mx !== 0 || Math.abs(gdy) > 20) && !retreat) {
      mem.unstickUntil = now + rand(500, 900);
      mem.unstickDir = Math.random() < 0.5 ? -1 : 1;
    }
    mem.lastX = me.x;
    mem.lastY = me.y;
    mem.checkAt = now + 1200;
  }
  // Drückt schon länger gegen eine Wand (z. B. Gegner „hinter“ der Wand über den Rand) → andersherum
  const pushing = mx !== 0 && bogenRectSolid(tiles, me.x + mx * 5, me.y - 18, me.x + mx * 8, me.y - 4);
  if (!pushing) mem.blockedSince = 0;
  else if (!mem.blockedSince) mem.blockedSince = now;
  else if (now - mem.blockedSince > 900 && now >= mem.unstickUntil) {
    mem.unstickUntil = now + rand(1300, 2200);
    mem.unstickDir = -mx;
    mem.blockedSince = 0;
  }
  if (now < mem.unstickUntil) {
    mx = mem.unstickDir;
    if (me.ground && Math.random() < 0.3) jump = true;
  }

  if (me.ground) {
    // Wand voraus → hochspringen
    if (mx && bogenRectSolid(tiles, me.x + mx * 6, me.y - 18, me.x + mx * 10, me.y - 2)) jump = true;
    // Lücke voraus → drüberspringen (außer das Ziel liegt unten)
    if (mx && !bogenBotFloor(tiles, me.x + mx * 9, me.y, 30) && gdy < 30) jump = true;
    // Ziel liegt höher → ab und zu springen
    if (gdy < -25 && Math.abs(gdx) < 90 && Math.random() < 0.35) jump = true;
    // Ziel liegt tiefer und wir stehen auf einer Plattform → durchfallen
    const under = bogenTile(tiles, Math.floor(me.x / BOGEN.TILE), Math.round(me.y / BOGEN.TILE));
    if (gdy > 25 && under === '=' && Math.abs(gdx) < 70) {
      my = 0.95;
      mx = 0;
    }
  } else {
    // Wandsprung, wenn das Ziel oben liegt
    if (me.wall && gdy < -10 && Math.random() < 0.5) jump = true;
    // Kopfsprung: über einem Gegner → draufhalten
    for (const f of foes) {
      if (f.dy > 0 && f.dy < 60 && Math.abs(f.dx) < 30 && me.vy > 0) mx = Math.abs(f.dx) > 2 ? Math.sign(f.dx) : 0;
    }
  }

  bogenBotStick(bot, mem, mx, my);
  if (jump && now > mem.jumpAt) {
    mem.jumpAt = now + rand(250, 450);
    bot.send('btn', { b: 'jump', down: true, x: mx, y: my });
    const hold = rand(160, 320);
    setTimeout(() => bot.send('btn', { b: 'jump', down: false }), hold);
  }
}

// ------------------------------------------------------------------ Auto-Fußball

interface AfbBotMemory {
  nextAt: number;
  /** Für die Geschwindigkeit (der Snapshot hat keine) */
  px: number;
  py: number;
  pt: number;
  /** Letzte Ausrichtung und Drehtempo der Schnauze (rad/s) – zum Vorhalten beim Lenken */
  pa: number;
  spin: number;
  /** Gewählte Drehrichtung, solange das Ziel (fast) hinter dem Auto liegt (Wende im Bogen statt Zucken) */
  turnDir: number;
  speed: number;
  stuckSince: number;
  reverseUntil: number;
  /** Eigene Ungenauigkeit beim Lenken */
  slop: number;
  idle: boolean;
}

const afbBotMem = new WeakMap<Bot, AfbBotMemory>();
const afbClamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const afbWrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Auto-Fußball-Bot: fährt zu einem Punkt hinter dem Ball (auf der Linie Ball → gegnerisches Tor)
 * und schiebt dann durch. Steht er vor dem Ball, fährt er außen herum. Pro Team verteidigt ein Bot
 * (der dem eigenen Tor am nächsten ist), sobald der Ball in der eigenen Hälfte ist; weitere Bots
 * halten Abstand und warten auf Abpraller. Gelenkt wird wie am Handy relativ zum Auto: Einschlag aus der
 * Abweichung zwischen Schnauze und Ziel, beim Rückwärtsfahren gespiegelt (Kart-Lenkung wie beim echten Auto).
 */
function afbBot(bot: Bot, st: AfbState) {
  let mem = afbBotMem.get(bot);
  if (!mem) afbBotMem.set(bot, (mem = { nextAt: 0, px: 0, py: 0, pt: 0, pa: 0, spin: 0, turnDir: 0, speed: 0, stuckSince: 0, reverseUntil: 0, slop: rand(-0.12, 0.12), idle: true }));
  const me = st.cars[bot.id];
  if (!me) return;
  if (st.sub === 'over') {
    if (!mem.idle) {
      mem.idle = true;
      bot.send('steer', { x: 0, y: 0, gas: false, brake: false, boost: false });
    }
    return;
  }
  const now = Date.now();
  if (now < mem.nextAt) return;
  // Lenkt selbst relativ zum Auto – dafür etwas öfter nachsteuern als früher (Server lenkte für den Bot)
  mem.nextAt = now + rand(50, 80);
  // Tempo und ob es gerade rückwärts geht (Bewegung gegen die Schnauze) – fürs Spiegeln der Lenkung
  let backwards = false;
  if (mem.pt) {
    mem.speed = (Math.hypot(me.x - mem.px, me.y - mem.py) / Math.max(1, now - mem.pt)) * 1000;
    backwards = (me.x - mem.px) * Math.cos(me.a) + (me.y - mem.py) * Math.sin(me.a) < -0.3;
    // Drehtempo der Schnauze (rad/s) – zum Vorhalten, damit die Lenkung nicht übers Ziel hinausschaukelt
    mem.spin = (afbWrap(me.a - mem.pa) / Math.max(1, now - mem.pt)) * 1000;
  }
  mem.pa = me.a;
  mem.px = me.x;
  mem.py = me.y;
  mem.pt = now;
  if (st.sub === 'countdown') {
    mem.idle = false;
    mem.stuckSince = 0;
    bot.send('steer', { x: 0, y: 0, gas: true, brake: false, boost: false });
    return;
  }

  const dir = me.t === 'A' ? 1 : -1;
  const ownX = me.t === 'A' ? AFB.X0 : AFB.X1;
  const goalX = me.t === 'A' ? AFB.X1 + 12 : AFB.X0 - 12;
  // Ball etwas vorausberechnen
  const bx = st.ball.x + st.ball.vx * 0.2;
  const by = st.ball.y + st.ball.vy * 0.2;
  const isBot = (id: string) => !!bot.state?.players.find((p) => p.id === id)?.bot;
  const team = Object.entries(st.cars).filter(([, c]) => c.t === me.t);
  const teamBots = team.filter(([id]) => isBot(id));

  // Rolle: Verteidiger (Ball in der eigenen Hälfte, ab 2 Autos im Team), Stürmer (am nächsten am Ball) oder Unterstützer
  const ballOwnHalf = (bx - AFB_CX) * dir < 0;
  const defender = team.length >= 2 && ballOwnHalf ? teamBots.sort((a, b) => Math.abs(a[1].x - ownX) - Math.abs(b[1].x - ownX))[0]?.[0] : undefined;
  const others = team.filter(([id]) => id !== defender);
  const striker = others.sort((a, b) => Math.hypot(a[1].x - bx, a[1].y - by) - Math.hypot(b[1].x - bx, b[1].y - by))[0]?.[0];

  let ux = goalX - bx;
  let uy = AFB_CY - by;
  const ul = Math.hypot(ux, uy) || 1;
  ux /= ul;
  uy /= ul;
  const rx = me.x - bx;
  const ry = me.y - by;
  const along = rx * ux + ry * uy;
  const side = -rx * uy + ry * ux;
  const reach = AFB.BALL_R + AFB.CAR_R;

  let tx: number;
  let ty: number;
  let pushing = false;
  let park = false;
  const goalSide = (me.x - bx) * dir < 0;
  const ballNearOwnGoal = Math.abs(bx - ownX) < 80;
  if (bot.id === defender && !(ballNearOwnGoal && goalSide)) {
    // Vor dem eigenen Tor zwischen Ball und Tor stehen
    tx = ownX + dir * 26;
    ty = afbClamp(AFB_CY + (by - AFB_CY) * 0.5, AFB_CY - st.goalHalf, AFB_CY + st.goalHalf);
    park = true;
  } else if (bot.id !== defender && bot.id !== striker && others.length > 1) {
    // Unterstützer: mit Abstand hinter dem Ball, seitlich versetzt
    const idx = others.findIndex(([id]) => id === bot.id);
    const off = (idx % 2 ? 1 : -1) * (36 + 10 * Math.floor(idx / 2));
    tx = bx - ux * 64 - uy * off;
    ty = by - uy * 64 + ux * off;
    park = true;
  } else if (along < -4 && Math.abs(side) < 8 + Math.abs(along) * 0.3) {
    // Hinter dem Ball auf Linie → durchschieben
    tx = bx + ux * 30;
    ty = by + uy * 30;
    pushing = true;
  } else if (along < 0) {
    tx = bx - ux * (reach + 12);
    ty = by - uy * (reach + 12);
  } else {
    // Vor dem Ball → außen herum, nicht ins eigene Tor schieben
    const sgn = Math.sign(side) || 1;
    tx = bx - ux * (reach + 18) - uy * sgn * 28;
    ty = by - uy * (reach + 18) + ux * sgn * 28;
  }
  tx = afbClamp(tx, AFB.X0 - (pushing ? 20 : -10), AFB.X1 + (pushing ? 20 : -10));
  ty = afbClamp(ty, AFB.Y0 + 10, AFB.Y1 - 10);

  const dx = tx - me.x;
  const dy = ty - me.y;
  const dist = Math.hypot(dx, dy);
  const diff = afbWrap(Math.atan2(dy, dx) - me.a);
  // Ziel-Richtung (mit etwas eigener Ungenauigkeit) – daraus unten der Einschlag relativ zum Auto
  let aim: number | null = Math.atan2(dy, dx) + mem.slop;
  let gas = true;
  let brake = false;
  let boost = false;
  if (now < mem.reverseUntil) {
    gas = false;
    brake = true;
  } else if (park && dist < 12) {
    gas = false;
    aim = null;
  } else if (Math.abs(diff) > 2.1 && dist < 60) {
    // Ziel liegt hinter uns und nah: rückwärts drehen
    gas = false;
    brake = true;
  } else if (Math.abs(diff) > 1.3 && mem.speed > 55) {
    // scharfe Kurve: Bremse in voller Fahrt + Stick in die neue Richtung = Drift-Wende
    gas = false;
    brake = true;
  } else {
    const ballDist = Math.hypot(bx - me.x, by - me.y);
    boost = me.b > 8 && Math.abs(diff) < 0.3 && ((pushing && ballDist < 70) || (dist > 150 && me.b > 45));
  }
  // Festgefahren? Kurz zurücksetzen
  if (gas && mem.speed < 6) {
    if (!mem.stuckSince) mem.stuckSince = now;
    else if (now - mem.stuckSince > 1100) {
      mem.reverseUntil = now + rand(450, 750);
      mem.stuckSince = 0;
    }
  } else mem.stuckSince = 0;
  mem.idle = false;
  // Einschlag: Abweichung Schnauze → Ziel, ab 0,4 rad voll; rückwärts dreht das Auto andersherum (echtes Auto)
  let steer = 0;
  if (aim !== null) {
    // Vorhalten: wohin die Schnauze bis zum nächsten Nachsteuern ohnehin weiterdreht
    const off = afbWrap(aim - me.a - mem.spin * 0.12);
    if (Math.abs(off) > 2.6) {
      // Ziel (fast) genau hinten: einmal gewählte Drehrichtung halten (frisch: zur Feldmitte) → Wende im Bogen
      if (!mem.turnDir) mem.turnDir = Math.cos(me.a) * (AFB_CY - me.y) - Math.sin(me.a) * (AFB_CX - me.x) >= 0 ? 1 : -1;
      steer = mem.turnDir;
    } else {
      mem.turnDir = Math.abs(off) > 0.15 ? Math.sign(off) : 0;
      steer = Math.max(-1, Math.min(1, off / 0.5));
    }
  } else mem.turnDir = 0;
  if (backwards && brake) steer = -steer;
  bot.send('steer', { x: Math.round(steer * 100) / 100, y: 0, gas, brake, boost });
}

// ------------------------------------------------------------------ Kings Cup

/** Kings Cup: ziehen, zufällig wählen, Knöpfe mit Reaktionszeit, „Haus“/„Tiere“, als Schiri meist „weiter“ */
function kingsBot(bot: Bot, st: KingsState) {
  const me = bot.id;
  const cur = () => (bot.state?.mini?.kind === 'kingscup' ? bot.state.mini.state : null);
  const others = st.order.filter((id) => id !== me);
  if (st.sub === 'draw' && st.drawer === me) {
    bot.once(`kc-draw-${st.drawSeq}`, async () => {
      await sleep(rand(1200, 3000));
      if (cur()?.sub === 'draw' && cur()?.drawer === me) bot.send('draw');
    });
  }
  if (st.sub === 'draw' && st.qm && st.qm !== me && Math.random() < 0.002) bot.once(`kc-fool-${st.drawSeq}`, () => bot.send('fooled'));
  if (st.sub === 'pick' && st.drawer === me) {
    bot.once(`kc-pick-${st.drawSeq}`, async () => {
      await sleep(rand(1000, 2500));
      bot.send('pick', { target: others[Math.floor(Math.random() * others.length)] });
    });
  }
  if (st.sub === 'race' && st.race?.phase === 'go' && st.race.players.includes(me) && !(me in st.race.times)) {
    bot.once(`kc-race-${st.drawSeq}`, async () => {
      await sleep(rand(250, 1100));
      bot.send('tap');
    });
  }
  if (st.sub === 'word' && st.drawer === me) {
    bot.once(`kc-word-${st.drawSeq}`, async () => {
      await sleep(rand(1500, 3500));
      bot.send('word', { text: st.card?.rank === 9 ? 'Haus' : 'Tiere' });
    });
  }
  if (st.sub === 'rule' && st.drawer === me) {
    bot.once(`kc-rule-${st.drawSeq}`, async () => {
      await sleep(rand(2000, 4000));
      bot.send('rule', { text: ['Nur mit links trinken', 'Keine Vornamen sagen', 'Vor dem Trinken „Prost“ rufen', 'Wer flucht, trinkt'][Math.floor(Math.random() * 4)] });
    });
  }
  if (st.sub === 'chain' && st.chain && st.drawer === me) {
    const step = st.chain.step;
    bot.once(`kc-chain-${st.drawSeq}-${step}`, async () => {
      await sleep(rand(1200, 2600));
      if (cur()?.chain?.step !== step) return;
      bot.send(Math.random() < 0.22 ? 'fail' : 'next', { step });
    });
  }
}

// ------------------------------------------------------------------ Wasserpistolen-Duell

interface WpistMem {
  rk: string;
  armed: boolean;
  seen: number;
  fakeSeen: number;
  /** Diese Runde zu nervös → Frühstart */
  jumpy: boolean;
  jumped: boolean;
}
const wpistMem = new WeakMap<Bot, WpistMem>();

/** Wasserpistolen-Duell: Holster, auf „ZIEHT!“ warten (manchmal Frühstart), nach 250–700 ms treffen */
function wpistBot(bot: Bot, st: WpistoleState) {
  const d = st.duels.find((x) => x.a.id === bot.id || x.b.id === bot.id);
  if (!d) return;
  const me = d.a.id === bot.id ? d.a : d.b;
  const other = me === d.a ? d.b : d.a;
  const rk = `${st.final}-${st.round}`;
  let mem = wpistMem.get(bot);
  if (!mem || mem.rk !== rk) {
    mem = { rk, armed: false, seen: mem?.seen ?? 0, fakeSeen: mem?.fakeSeen ?? 0, jumpy: Math.random() < 0.05, jumped: false };
    wpistMem.set(bot, mem);
  }
  const m = mem;
  const cur = () => (bot.state?.mini?.kind === 'wpistole' ? bot.state.mini.state : null);
  const stillWait = () => cur()?.sub === 'wait' && `${cur()!.final}-${cur()!.round}` === rk;

  if ((st.sub === 'arm' || st.sub === 'wait') && !m.armed) {
    m.armed = true;
    bot.once(`wpist-arm-${rk}`, async () => {
      await sleep(rand(150, 900));
      bot.send('arm', { on: true });
    });
  }
  // Auf einen falschen Ruf reinfallen
  if (st.sub === 'wait' && st.call && !st.callReal && st.callSeq !== m.fakeSeen) {
    m.fakeSeen = st.callSeq;
    if (Math.random() < 0.12) {
      bot.once(`wpist-fake-${st.callSeq}`, async () => {
        await sleep(rand(250, 450));
        if (stillWait()) bot.send('draw', { seq: m.seen, t: 0 });
      });
    }
  }
  // Einfach zu nervös
  if (st.sub === 'wait' && m.jumpy && !m.jumped) {
    m.jumped = true;
    bot.once(`wpist-jump-${rk}`, async () => {
      await sleep(rand(300, 1400));
      if (stillWait()) bot.send('draw', { seq: m.seen, t: 0 });
    });
  }
  if (st.sub === 'draw' && st.drawSeq !== m.seen) {
    const seq = st.drawSeq;
    m.seen = seq;
    const t0 = Date.now();
    bot.send('ack', { seq });
    const path = other.path;
    bot.once(`wpist-duel-${seq}`, async () => {
      const react = rand(250, 700);
      await sleep(react * 0.5);
      bot.send('draw', { seq, t: Date.now() - t0 });
      for (let k = 0; k < WP.SHOTS; k++) {
        await sleep(k === 0 ? react * 0.5 : rand(280, 520));
        const c = cur();
        const dd = c?.duels.find((x) => x.a.id === bot.id || x.b.id === bot.id);
        if (!c || c.sub !== 'draw' || c.drawSeq !== seq || !dd || dd.done) return;
        const t = Date.now() - t0;
        const p = wpTargetAt(path, t);
        const miss = Math.random() < 0.22;
        const dx = miss ? rand(10, 16) * (Math.random() < 0.5 ? -1 : 1) : rand(-3, 3);
        bot.send('shoot', { seq, t, x: p.x + dx, y: p.y + rand(-2, 2), m: 'touch' });
      }
    });
  }
}

// ------------------------------------------------------------------ Zauber-Arena

interface ZaubBotMemory {
  nextAt: number;
  stick: string;
  /** Umkreist den Gegner im (1) oder gegen den Uhrzeigersinn (−1) */
  orbit: number;
  orbitAt: number;
  /** Eigene Treffsicherheit (Streuung in rad) und Angriffslust */
  slop: number;
  eager: number;
}

const zaubBotMem = new WeakMap<Bot, ZaubBotMemory>();

/**
 * Zauber-Bot: hält sich Richtung Plattform-Mitte, umkreist den nächsten Gegner auf
 * Feuerball-Distanz und wirft, sobald ANGRIFF bereit ist. EILE nutzt er, um anfliegenden
 * Feuerbällen seitlich auszuweichen oder aus der Lava zu flüchten.
 */
function zaubBot(bot: Bot, st: ZauberState) {
  let mem = zaubBotMem.get(bot);
  if (!mem) zaubBotMem.set(bot, (mem = { nextAt: 0, stick: '', orbit: Math.random() < 0.5 ? 1 : -1, orbitAt: 0, slop: rand(0.05, 0.3), eager: rand(0.25, 0.6) }));
  const me = st.players[bot.id];
  const stick = (x: number, y: number) => {
    const key = `${x.toFixed(2)},${y.toFixed(2)}`;
    if (key === mem!.stick) return;
    mem!.stick = key;
    bot.send('stick', { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  };
  if (st.sub !== 'play' || !me?.alive) {
    stick(0, 0);
    return;
  }
  const now = Date.now();
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(80, 140);

  const arena = zauberArena(st.seed, st.n);
  const safe = (x: number, y: number) => {
    const cell = zauberCellAt(x, y);
    return !!cell && arena.rank[zauberIdx(cell[0], cell[1])] >= st.cracked;
  };
  const centre = zauberSafeCenter(arena, st.cracked);
  const norm = (x: number, y: number) => {
    const l = Math.hypot(x, y);
    return l > 0.0001 ? { x: x / l, y: y / l, l } : { x: 0, y: 0, l: 0 };
  };
  const home = norm(centre.x - me.x, centre.y - me.y);

  // 1) Lava: sofort zurück, notfalls mit EILE
  if (me.lava || !safe(me.x, me.y)) {
    stick(home.x, home.y);
    if (me.lava && me.cdB <= 0) bot.send('sprint', { x: home.x, y: home.y });
    return;
  }

  // 2) Anfliegende Feuerbälle: seitlich ausweichen (zur Mitte hin)
  let dodge: { x: number; y: number } | null = null;
  let threat = Infinity;
  for (const b of st.bolts) {
    if (b.o === bot.id) continue;
    const dx = me.x - b.x;
    const dy = me.y - 5 - b.y;
    const d = Math.hypot(dx, dy);
    if (d > 70 || d >= threat) continue;
    const ha = (b.a * Math.PI) / 180;
    const hx = Math.cos(ha);
    const hy = Math.sin(ha);
    if ((dx * hx + dy * hy) / (d || 1) < 0.55) continue;
    threat = d;
    // Senkrecht zur Flugbahn, die Seite Richtung Mitte bevorzugen
    let px = -hy;
    let py = hx;
    if (px * home.x + py * home.y < 0) {
      px = -px;
      py = -py;
    }
    dodge = { x: px, y: py };
  }
  if (dodge) {
    stick(dodge.x, dodge.y);
    if (threat < 42 && me.cdB <= 0 && safe(me.x + dodge.x * 40, me.y + dodge.y * 40)) bot.send('sprint', { x: dodge.x, y: dodge.y });
    return;
  }

  // 3) Gegner suchen, umkreisen und beschießen
  const foes = Object.entries(st.players).filter(([id, p]) => id !== bot.id && p.alive);
  foes.sort((a, b) => Math.hypot(a[1].x - me.x, a[1].y - me.y) - Math.hypot(b[1].x - me.x, b[1].y - me.y));
  const foe = foes[0]?.[1];
  let want = { x: home.x * 0.5, y: home.y * 0.5 };
  if (foe) {
    const to = norm(foe.x - me.x, foe.y - me.y);
    if (now > mem.orbitAt) {
      mem.orbitAt = now + rand(1500, 4000);
      if (Math.random() < 0.4) mem.orbit = -mem.orbit;
    }
    const side = { x: -to.y * mem.orbit, y: to.x * mem.orbit };
    const k = to.l > 105 ? 1 : to.l < 55 ? -0.8 : 0;
    want = { x: to.x * k + side.x * 0.7, y: to.y * k + side.y * 0.7 };
    if (me.cdA <= 0 && to.l < 160 && Math.random() < mem.eager) {
      const ang = Math.atan2(foe.y - me.y, foe.x - me.x) + rand(-mem.slop, mem.slop);
      bot.send('cast', { x: Math.round(Math.cos(ang) * 100) / 100, y: Math.round(Math.sin(ang) * 100) / 100 });
    }
  }
  // Je weiter draußen, desto stärker zur Mitte; vorausschauen, ob der Weg in Lava führt
  const w0 = norm(want.x, want.y);
  const aheadBad = w0.l > 0 && (!safe(me.x + w0.x * 16, me.y + w0.y * 16) || !safe(me.x + w0.x * 30, me.y + w0.y * 30));
  const far = Math.hypot(centre.x - me.x, centre.y - me.y);
  const pull = aheadBad ? 1.6 : Math.max(0, (far - 40) / 60);
  const w = norm(want.x + home.x * pull, want.y + home.y * pull);
  if (w.l < 0.05) stick(0, 0);
  else stick(w.x, w.y);
  if (aheadBad && !me.stun && me.cdB <= 0 && far > 50 && Math.random() < 0.3) bot.send('sprint', { x: home.x, y: home.y });
}

// ---------------------------------------------------------------- Süßigkeiten-Klau

interface SuessBotMem {
  nextAt: number;
  /** Ab so viel Beute geht der Bot heim */
  greed: number;
  stick: string;
  stickAt: number;
  round: number;
  /** Ziel-Süßigkeit (Bot bleibt dabei, solange es sie gibt) */
  goal: number | null;
}
const suessBotMem = new WeakMap<Bot, SuessBotMem>();
const SUESS_STASH_DIST = suessBfs(STASH_TILES);

function suessStick(bot: Bot, mem: SuessBotMem, me: { x: number; y: number }, to: { x: number; y: number } | null) {
  let x = 0;
  let y = 0;
  if (to) {
    const dx = to.x - me.x;
    const dy = to.y - me.y;
    const d = Math.hypot(dx, dy);
    if (d > 1.5) {
      x = Math.round((dx / d) * 100) / 100;
      y = Math.round((dy / d) * 100) / 100;
    }
  }
  const key = `${x},${y}`;
  const now = Date.now();
  if (key === mem.stick && now - mem.stickAt < 500) return;
  mem.stick = key;
  mem.stickAt = now;
  bot.send('stick', { x, y });
}

/** Weg zu einem Punkt: in derselben/nächsten Kachel direkt hin, sonst Kachel für Kachel (Breitensuche vom Ziel) */
function suessRoute(me: { x: number; y: number }, to: { x: number; y: number }, guard: boolean) {
  const a = suessTile(me.x, me.y);
  const b = suessTile(to.x, to.y);
  if (Math.abs(a.col - b.col) + Math.abs(a.row - b.row) <= 1) return to;
  return suessStep(me, suessBfs([b], guard), guard);
}

/**
 * Bots: Naschkatzen sammeln gierig die nächste lohnende Süßigkeit (weg von Wächtern) und gehen heim,
 * wenn die Taschen voll genug sind oder ein Wächter naht; Wächter jagen die dickste erreichbare Beute.
 */
function suessBot(bot: Bot, st: SuessState) {
  let mem = suessBotMem.get(bot);
  if (!mem) {
    mem = { nextAt: 0, greed: Math.round(rand(4, 8)), stick: '', stickAt: 0, round: 0, goal: null };
    suessBotMem.set(bot, mem);
  }
  if (mem.round !== st.round) {
    mem.round = st.round;
    mem.goal = null;
    mem.greed = Math.round(rand(4, 8));
  }
  if (st.sub !== 'play') return;
  const now = Date.now();
  if (now < mem.nextAt) return;
  mem.nextAt = now + rand(120, 200);

  const thief = st.thieves[bot.id];
  const guard = st.guards[bot.id];
  if (thief) {
    if (thief.state !== 'run') return;
    const guardTiles = Object.values(st.guards).map((g) => suessTile(g.x, g.y));
    const dG = suessBfs(guardTiles, false);
    const me = suessTile(thief.x, thief.y);
    const danger = suessDistAt(dG, me.col, me.row);
    const home = suessDistAt(SUESS_STASH_DIST, me.col, me.row);
    // Notbremse: Wächter direkt dran, viel Beute, weit weg vom Versteck → ablegen und flitzen
    if (danger <= 1 && thief.carry >= 6 && home > 4 && Math.random() < 0.35) {
      bot.send('drop');
      mem.goal = null;
      return;
    }
    const goHome = thief.carry >= mem.greed || (thief.carry >= 2 && danger <= 4 && home <= danger + 3) || thief.carry >= SUESS.CARRY_MAX - 1;
    if (goHome) {
      mem.goal = null;
      return suessStick(bot, mem, thief, suessStep(thief, SUESS_STASH_DIST));
    }
    // Wächter ganz nah und kein Versteck in Reichweite → weg von ihm
    if (danger <= 2 && !thief.safe) {
      let best: { x: number; y: number } | null = null;
      let bestD = danger;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!suessWalk(me.col + dc, me.row + dr)) continue;
        const d = suessDistAt(dG, me.col + dc, me.row + dr) - suessDistAt(SUESS_STASH_DIST, me.col + dc, me.row + dr) * 0.01;
        if (d > bestD) {
          bestD = d;
          best = suessCenter(me.col + dc, me.row + dr);
        }
      }
      if (best) return suessStick(bot, mem, thief, best);
    }
    const dMe = suessBfs([me]);
    let target = st.candy.find((c) => c.id === mem!.goal) ?? null;
    if (!target || Math.random() < 0.05) {
      let bestScore = Infinity;
      target = null;
      for (const c of st.candy) {
        const t = suessTile(c.x, c.y);
        const v = CANDY_KINDS[c.t].v;
        if (thief.carry + v > SUESS.CARRY_MAX) continue;
        const dg = suessDistAt(dG, t.col, t.row);
        const score = suessDistAt(dMe, t.col, t.row) - v * 2.2 + (dg < 3 ? 14 : dg < 6 ? 5 : 0) + Math.random() * 2;
        if (score < bestScore) {
          bestScore = score;
          target = c;
        }
      }
      mem.goal = target?.id ?? null;
    }
    if (!target) return suessStick(bot, mem, thief, thief.carry > 0 ? suessStep(thief, SUESS_STASH_DIST) : null);
    return suessStick(bot, mem, thief, suessRoute(thief, target, false));
  }

  if (guard) {
    const me = suessTile(guard.x, guard.y);
    const dMe = suessBfs([me], true);
    // Bei zwei Wächtern: der zweite bevorzugt eine andere Beute
    const others = Object.entries(st.guards).filter(([id]) => id !== bot.id);
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (const t of Object.values(st.thieves)) {
      if (t.state !== 'run' || t.safe) continue;
      const tt = suessTile(t.x, t.y);
      const d = suessDistAt(dMe, tt.col, tt.row);
      if (d === Infinity) continue;
      const crowd = others.some(([, g]) => Math.hypot(g.x - t.x, g.y - t.y) < Math.hypot(guard.x - t.x, guard.y - t.y)) ? 0.5 : 1;
      const score = ((t.carry + 1.5) / (d + 3)) * crowd * (t.shield ? 0.3 : 1);
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    if (!best) {
      // niemand draußen: an der Minibar lauern
      return suessStick(bot, mem, guard, suessRoute(guard, suessCenter(16, 11), true));
    }
    const px = Math.hypot(best.x - guard.x, best.y - guard.y);
    if (px < 50 && guard.sprintLeft <= 0 && Math.random() < 0.5) bot.send('sprint');
    return suessStick(bot, mem, guard, suessRoute(guard, best, true));
  }
}
