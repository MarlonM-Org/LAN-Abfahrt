/**
 * Alle Phaser-Szenen der TV-Seite an einer Stelle: die TV-Seite (`main.ts`) und das TV-Bild am Handy im Handy-Modus
 * (`embed.ts`) registrieren dieselbe Liste. Neue Szene: hier eintragen (und ihren Schlüssel in `SCENE_KEYS`).
 */
import { LobbyScene } from './LobbyScene';
import { BoardScene } from './BoardScene';
import { ResultsScene } from './ResultsScene';
import { FlunkyScene } from './FlunkyScene';
import { WweScene } from './WweScene';
import { SprintScene } from './SprintScene';
import { MurderScene } from './MurderScene';
import { TttScene } from './TttScene';
import { DATE_SCENES } from './DateScenes';
import { DRINK_SCENES } from './DrinkScenes';
import { CONTROLLER_SCENES } from './ControllerScenes';
import { FliegerScene } from './FliegerScene';
import { KurveScene } from './KurveScene';
import { ArenaScene } from './ArenaScene';
import { BowlingScene } from './BowlingScene';
import { SektScene } from './SektScene';
import { BouleScene } from './BouleScene';
import { EntenScene } from './EntenScene';
import { VersteckScene } from './VersteckScene';
import { ParcoursScene } from './ParcoursScene';
import { KART_SCENES } from './KartScene';
import { TurmScene } from './TurmScene';
import { IgelScene } from './IgelScene';
import { SmashScene } from './SmashScene';
import { StillepostScene } from './StillepostScene';
import { FangenScene } from './FangenScene';
import { GeistScene } from './GeistScene';
import { GrillScene } from './GrillScene';
import { SumoScene } from './SumoScene';
import { KOPF_SCENES } from './KopfballScene';
import { TouristScene } from './TouristScene';
import { SpruecheScene } from './SpruecheScene';
import { BogenScene } from './BogenScene';
import { ZauberScene } from './ZauberScene';
import { DartsScene } from './DartsScene';
import { GolfScene } from './GolfScene';
import { AutoballScene } from './AutoballScene';
import { WerwolfScene } from './WerwolfScene';
import { WolfrundeScene } from './WolfrundeScene';
import { PixelScene } from './PixelScene';
import { WpistoleScene } from './WpistoleScene';
import { AngelnScene } from './AngelnScene';
import { KingsCupScene } from './KingsCupScene';
import { KofferScene } from './KofferScene';
import { SuessScene } from './SuessScene';
import { SpionScene } from './SpionScene';
import { UmzugScene } from './UmzugScene';
import { WackelScene } from './WackelScene';
import { FunkScene } from './FunkScene';
import { IntroScene } from './IntroScene';
import { WarmupScene } from './WarmupScene';
import { PickFlashScene } from './PickFlashScene';
import { SchaetzScene } from './SchaetzScene';
import { LexikonScene } from './LexikonScene';
import { LiederScene } from './LiederScene';
import { WerwarsScene } from './WerwarsScene';
import { MaexScene } from './MaexScene';
import { SkisprungScene } from './SkisprungScene';
import { TeppichScene } from './TeppichScene';
import { KugelScene } from './KugelScene';
import { BandScene } from './BandScene';
import { MalerScene } from './MalerScene';
import { UbootScene } from './UbootScene';
import { AuktionScene } from './AuktionScene';
import { DracheScene } from './DracheScene';
import { ReplayScene } from './ReplayScene';
import { GeheimcodeScene } from './GeheimcodeScene';
import { EntschaerferScene } from './EntschaerferScene';
import { BlitzScene } from './BlitzScene';
import { KartoffelScene } from './KartoffelScene';
import { KletterScene } from './KletterScene';
import { WerbinichScene } from './WerbinichScene';
import { StirnScene } from './StirnScene';

/** Schlüssel aller Haupt-Szenen (beim Wechsel werden die anderen gestoppt) */
export const SCENE_KEYS = [
  'lobby',
  'board',
  'intro',
  'results',
  'flunky',
  'wwe',
  'sprint',
  'murder',
  'story',
  'descent',
  'rhythm',
  'wrap',
  'stars',
  'nhie',
  'hilo',
  'bomb',
  'kingscup',
  'sup',
  'tidy',
  'flieger',
  'kurve',
  'arena',
  'bowling',
  'sekt',
  'enten',
  'ttt',
  'verstecken',
  'parcours',
  'kart',
  'turm',
  'igel',
  'smash',
  'stillepost',
  'fangen',
  'geist',
  'grill',
  'boule',
  'sumo',
  'kopfball',
  'kopfkorb',
  'tourist',
  'sprueche',
  'werwolf',
  'wolfrunde',
  'pixel',
  'bogen',
  'darts',
  'golf',
  'autoball',
  'wpistole',
  'zauber',
  'angeln',
  'koffer',
  'suess',
  'spion',
  'umzug',
  'wackel',
  'werwars',
  'maexchen',
  'schaetz',
  'lexikon',
  'lieder',
  'funk',
  'skisprung',
  'teppich',
  'kugel',
  'maler',
  'band',
  'uboot',
  'auktion',
  'drache',
  'stirn',
  'geheimcode',
  'entschaerfer',
  'blitz',
  'kartoffel',
  'kletter',
  'werbinich',
];

export const ALL_SCENES = [
  LobbyScene,
  BoardScene,
  IntroScene,
  ResultsScene,
  FlunkyScene,
  WweScene,
  SprintScene,
  MurderScene,
  ...DATE_SCENES,
  ...DRINK_SCENES,
  KingsCupScene,
  ...CONTROLLER_SCENES,
  FliegerScene,
  KurveScene,
  ArenaScene,
  BowlingScene,
  SektScene,
  EntenScene,
  TttScene,
  VersteckScene,
  ParcoursScene,
  ...KART_SCENES,
  TurmScene,
  IgelScene,
  SmashScene,
  StillepostScene,
  FangenScene,
  GeistScene,
  GrillScene,
  BouleScene,
  SumoScene,
  ...KOPF_SCENES,
  TouristScene,
  SpruecheScene,
  WerwolfScene,
  WolfrundeScene,
  PixelScene,
  BogenScene,
  DartsScene,
  GolfScene,
  AutoballScene,
  WpistoleScene,
  ZauberScene,
  AngelnScene,
  KofferScene,
  SuessScene,
  SpionScene,
  UmzugScene,
  WackelScene,
  WerwarsScene,
  MaexScene,
  SchaetzScene,
  LexikonScene,
  LiederScene,
  FunkScene,
  SkisprungScene,
  TeppichScene,
  KugelScene,
  MalerScene,
  BandScene,
  UbootScene,
  AuktionScene,
  DracheScene,
  StirnScene,
  GeheimcodeScene,
  EntschaerferScene,
  BlitzScene,
  KartoffelScene,
  KletterScene,
  WerbinichScene,
  WarmupScene,
  PickFlashScene,
  ReplayScene,
];
