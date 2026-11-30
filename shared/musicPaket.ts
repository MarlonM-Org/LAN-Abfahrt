// erzeugt von npm run musik:paket – nicht von Hand bearbeiten
/**
 * Musik-Paket: eigene Songs und Szenen-Zuordnung aus der Musik-Werkstatt, fest ins Spiel übernommen
 * (`npm run musik:paket` liest `data/music/`). Eingebunden in `musicBuiltin.ts`: Paket-Songs sind eingebaut,
 * ein Song mit der ID eines eingebauten Songs ersetzt dieses Original. `PAKET_ASSIGN` ist die eingebaute
 * Standard-Zuordnung – was lokal in Werkstatt/TV-Menü eingestellt ist, geht vor.
 */
import type { Assignment, Song } from './music';

export const PAKET_SONGS: Song[] = [
  // „Kopf an Wand“
  {
    v: 2, id: 'song-mx3nlfh5', title: 'Kopf an Wand', author: 'Marlon', style: 'bar',
    bpm: 120, swing: 0, bars: 4, stepsPerBar: 16, key: { root: 0, minor: false }, updated: 1796067614636,
    lead: {
      wave: 'pulse25', volume: 0.07, env: 'hold',
      notes: [
        { step: 0, midi: 79, len: 2 }, { step: 4, midi: 79, len: 2 }, { step: 8, midi: 79, len: 1 }, { step: 10, midi: 79, len: 1 }, { step: 11, midi: 79, len: 1 }, { step: 13, midi: 79, len: 1 }, { step: 15, midi: 79, len: 1 },
        { step: 16, midi: 79, len: 1 }, { step: 20, midi: 84, len: 1 },
        { step: 32, midi: 79, len: 2 }, { step: 36, midi: 79, len: 2 }, { step: 40, midi: 79, len: 1 }, { step: 42, midi: 79, len: 1 }, { step: 43, midi: 79, len: 1 }, { step: 45, midi: 79, len: 1 }, { step: 47, midi: 79, len: 1 },
        { step: 48, midi: 79, len: 1 }, { step: 52, midi: 84, len: 1 }, { step: 56, midi: 96, len: 1 }, { step: 57, midi: 96, len: 1 }, { step: 58, midi: 91, len: 1 }, { step: 60, midi: 88, len: 1 }, { step: 62, midi: 84, len: 1 }, { step: 63, midi: 84, len: 1 },
      ],
    },
    bass: {
      wave: 'triangle', volume: 0.16, env: 'hold',
      notes: [
        { step: 0, midi: 48, len: 2 }, { step: 8, midi: 55, len: 2 },
        { step: 16, midi: 48, len: 2 }, { step: 24, midi: 55, len: 2 },
        { step: 32, midi: 48, len: 2 }, { step: 40, midi: 57, len: 2 },
        { step: 48, midi: 48, len: 2 }, { step: 56, midi: 55, len: 2 },
      ],
    },
    harmony: {
      wave: 'pulse12', volume: 0.03, env: 'pluck',
      notes: [
        { step: 0, midi: 83, len: 2 }, { step: 4, midi: 83, len: 2 },
        { step: 32, midi: 83, len: 2 }, { step: 36, midi: 83, len: 2 },
        { step: 56, midi: 93, len: 1 }, { step: 58, midi: 88, len: 1 },
      ],
    },
    drums: {
      volume: 1,
      kick: [
        0, 8,
        16, 24,
        32, 40,
        48, 56,
      ],
      snare: [
        4, 12,
        20, 28,
        36, 44,
        52, 60,
      ],
      hat: [
        1, 3, 5, 7, 9, 11, 13, 15,
        17, 19, 21, 23, 25, 27, 29, 31,
        33, 35, 37, 39, 41, 43, 45, 47,
        49, 51, 53, 55, 57, 59, 61, 63,
      ],
    },
  },
  // „Was' Phase“
  {
    v: 2, id: 'song-mx3nxbc7', title: 'Was\' Phase', author: 'Marlon', style: 'grusel',
    bpm: 100, swing: 0, bars: 4, stepsPerBar: 16, key: { root: 0, minor: false }, updated: 1796067588469,
    lead: {
      wave: 'pulse25', volume: 0.07, env: 'hold',
      notes: [
        { step: 8, midi: 60, len: 1 }, { step: 9, midi: 62, len: 1 }, { step: 10, midi: 64, len: 1 }, { step: 11, midi: 62, len: 1 }, { step: 12, midi: 60, len: 1 }, { step: 13, midi: 59, len: 1 }, { step: 14, midi: 62, len: 1 }, { step: 15, midi: 60, len: 1 },
        { step: 24, midi: 58, len: 1 }, { step: 25, midi: 60, len: 1 }, { step: 26, midi: 62, len: 1 }, { step: 29, midi: 58, len: 1 }, { step: 30, midi: 60, len: 1 }, { step: 31, midi: 62, len: 1 },
        { step: 32, midi: 56, len: 1 }, { step: 42, midi: 56, len: 1 }, { step: 44, midi: 56, len: 1 }, { step: 45, midi: 56, len: 1 }, { step: 47, midi: 56, len: 1 },
        { step: 48, midi: 53, len: 4 }, { step: 56, midi: 53, len: 1 }, { step: 57, midi: 55, len: 1 }, { step: 58, midi: 57, len: 1 }, { step: 59, midi: 60, len: 1 }, { step: 60, midi: 62, len: 1 }, { step: 61, midi: 60, len: 1 }, { step: 62, midi: 55, len: 1 }, { step: 63, midi: 53, len: 1 },
      ],
    },
    bass: {
      wave: 'triangle', volume: 0.16, env: 'hold',
      notes: [
        { step: 0, midi: 36, len: 4 },
        { step: 16, midi: 34, len: 4 },
        { step: 32, midi: 32, len: 4 },
        { step: 48, midi: 29, len: 4 },
      ],
    },
    harmony: {
      wave: 'pulse12', volume: 0.03, env: 'pluck',
      notes: [
        { step: 2, midi: 60, len: 1 }, { step: 2, midi: 64, len: 1 }, { step: 3, midi: 60, len: 1 }, { step: 3, midi: 64, len: 1 }, { step: 6, midi: 60, len: 1 }, { step: 6, midi: 64, len: 1 }, { step: 7, midi: 60, len: 1 }, { step: 7, midi: 64, len: 1 },
        { step: 18, midi: 58, len: 1 }, { step: 18, midi: 62, len: 1 }, { step: 19, midi: 58, len: 1 }, { step: 19, midi: 62, len: 1 }, { step: 22, midi: 58, len: 1 }, { step: 22, midi: 62, len: 1 }, { step: 23, midi: 58, len: 1 }, { step: 23, midi: 62, len: 1 },
        { step: 34, midi: 56, len: 1 }, { step: 34, midi: 60, len: 1 }, { step: 35, midi: 56, len: 1 }, { step: 35, midi: 60, len: 1 }, { step: 38, midi: 56, len: 1 }, { step: 38, midi: 60, len: 1 }, { step: 39, midi: 56, len: 1 }, { step: 39, midi: 60, len: 1 },
        { step: 50, midi: 53, len: 1 }, { step: 51, midi: 53, len: 1 }, { step: 54, midi: 53, len: 1 }, { step: 55, midi: 53, len: 1 }, { step: 58, midi: 53, len: 1 }, { step: 59, midi: 53, len: 1 }, { step: 60, midi: 53, len: 1 }, { step: 61, midi: 53, len: 1 }, { step: 62, midi: 53, len: 1 }, { step: 63, midi: 53, len: 1 },
      ],
    },
    drums: {
      volume: 1,
      kick: [
        0, 8,
        16, 24,
        32, 40,
        48, 56,
      ],
      snare: [
        4, 12,
        20, 28,
        36, 44,
        52, 60,
      ],
      hat: [
        5, 7, 9, 11, 13, 15,
        21, 23, 25, 27, 29, 31,
        37, 39, 41, 43, 45, 47,
        53, 55, 57, 59, 61, 63,
      ],
    },
  },
  // „Wo ist die Fernbedienung?“
  {
    v: 2, id: 'song-mx3oh8g9', title: 'Wo ist die Fernbedienung?', author: 'Marlon', style: 'retro',
    bpm: 120, swing: 0, bars: 4, stepsPerBar: 16, key: { root: 0, minor: false }, updated: 1796068766395,
    lead: {
      wave: 'pulse25', volume: 0.07, env: 'hold',
      notes: [
        { step: 0, midi: 52, len: 2 }, { step: 2, midi: 55, len: 2 }, { step: 4, midi: 56, len: 2 }, { step: 8, midi: 56, len: 2 }, { step: 10, midi: 55, len: 2 }, { step: 12, midi: 48, len: 2 },
        { step: 16, midi: 45, len: 2 }, { step: 18, midi: 47, len: 2 }, { step: 20, midi: 48, len: 2 }, { step: 22, midi: 51, len: 2 }, { step: 24, midi: 52, len: 2 }, { step: 26, midi: 54, len: 2 }, { step: 28, midi: 51, len: 2 },
        { step: 32, midi: 57, len: 2 }, { step: 34, midi: 55, len: 2 }, { step: 36, midi: 52, len: 2 }, { step: 38, midi: 50, len: 2 }, { step: 40, midi: 50, len: 2 }, { step: 42, midi: 52, len: 2 }, { step: 44, midi: 57, len: 2 }, { step: 46, midi: 60, len: 2 },
        { step: 48, midi: 64, len: 2 }, { step: 50, midi: 67, len: 2 }, { step: 52, midi: 69, len: 2 }, { step: 54, midi: 64, len: 2 }, { step: 56, midi: 64, len: 2 }, { step: 58, midi: 62, len: 2 }, { step: 60, midi: 64, len: 2 }, { step: 62, midi: 69, len: 2 },
      ],
    },
    bass: {
      wave: 'triangle', volume: 0.16, env: 'hold',
      notes: [
        { step: 0, midi: 40, len: 6 }, { step: 8, midi: 36, len: 6 },
        { step: 16, midi: 33, len: 6 }, { step: 24, midi: 38, len: 6 },
        { step: 32, midi: 36, len: 6 }, { step: 40, midi: 41, len: 6 },
        { step: 48, midi: 39, len: 6 }, { step: 56, midi: 39, len: 2 }, { step: 60, midi: 39, len: 4 },
      ],
    },
    harmony: {
      wave: 'pulse12', volume: 0.03, env: 'pluck',
      notes: [
        { step: 32, midi: 60, len: 2 }, { step: 34, midi: 58, len: 2 }, { step: 36, midi: 55, len: 2 }, { step: 38, midi: 53, len: 2 }, { step: 40, midi: 53, len: 2 }, { step: 42, midi: 55, len: 2 }, { step: 44, midi: 60, len: 2 }, { step: 46, midi: 63, len: 2 },
        { step: 48, midi: 67, len: 2 }, { step: 50, midi: 70, len: 2 }, { step: 52, midi: 66, len: 2 }, { step: 54, midi: 61, len: 2 }, { step: 56, midi: 61, len: 2 }, { step: 58, midi: 59, len: 2 }, { step: 60, midi: 67, len: 2 }, { step: 62, midi: 72, len: 2 }, { step: 62, midi: 76, len: 2 },
      ],
    },
    drums: {
      volume: 1,
      kick: [
        0, 8,
        16, 24, 28,
        32, 40,
        48, 56, 60, 62,
      ],
      snare: [
        4, 12,
        20, 26, 30,
        36, 44,
        52, 59, 63,
      ],
      hat: [
        2, 4, 6, 8, 10, 12, 14,
        34, 36, 38, 40, 42, 44, 46,
        50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63,
      ],
    },
  },
  // „Wachtelfrühstück“
  {
    v: 2, id: 'song-mx3p4epb', title: 'Wachtelfrühstück', author: 'Marlon', style: 'episch',
    bpm: 140, swing: 0.15, bars: 4, stepsPerBar: 16, key: { root: 0, minor: false }, updated: 1796070297728,
    lead: {
      wave: 'pulse12', volume: 0.075, env: 'hold',
      notes: [
        { step: 0, midi: 61, len: 2 }, { step: 2, midi: 66, len: 2 }, { step: 4, midi: 64, len: 2 }, { step: 6, midi: 66, len: 2 }, { step: 8, midi: 59, len: 2 }, { step: 10, midi: 66, len: 2 }, { step: 12, midi: 64, len: 2 }, { step: 14, midi: 66, len: 2 },
        { step: 16, midi: 69, len: 2 }, { step: 18, midi: 66, len: 2 }, { step: 20, midi: 68, len: 2 }, { step: 22, midi: 66, len: 2 }, { step: 24, midi: 64, len: 2 }, { step: 26, midi: 66, len: 2 }, { step: 28, midi: 71, len: 2 }, { step: 30, midi: 66, len: 2 },
        { step: 32, midi: 75, len: 2 }, { step: 34, midi: 68, len: 2 }, { step: 36, midi: 78, len: 2 }, { step: 38, midi: 68, len: 2 }, { step: 40, midi: 72, len: 2 }, { step: 42, midi: 68, len: 2 }, { step: 44, midi: 75, len: 2 }, { step: 46, midi: 68, len: 2 },
        { step: 48, midi: 72, len: 2 }, { step: 50, midi: 65, len: 2 }, { step: 50, midi: 70, len: 2 }, { step: 52, midi: 68, len: 2 }, { step: 54, midi: 65, len: 2 }, { step: 56, midi: 68, len: 2 }, { step: 58, midi: 60, len: 2 }, { step: 58, midi: 65, len: 2 }, { step: 60, midi: 70, len: 2 }, { step: 62, midi: 75, len: 2 },
      ],
    },
    bass: {
      wave: 'triangle', volume: 0.16, env: 'hold',
      notes: [
        { step: 0, midi: 37, len: 2 }, { step: 0, midi: 49, len: 2 },
        { step: 16, midi: 37, len: 2 }, { step: 16, midi: 49, len: 2 },
        { step: 32, midi: 39, len: 3 }, { step: 32, midi: 51, len: 3 },
        { step: 48, midi: 36, len: 3 }, { step: 48, midi: 48, len: 3 },
      ],
    },
    harmony: {
      wave: 'pulse12', volume: 0.03, env: 'pluck',
      notes: [],
    },
    drums: {
      volume: 1,
      kick: [],
      snare: [],
      hat: [],
    },
  },
];

export const PAKET_ASSIGN: Assignment = {};
