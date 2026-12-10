import { audio } from '../../engine/audio';
import { Sequencer, type Section, type Track } from '../../engine/sequencer';

/** The game's original chiptunes, written as text scores (see engine/sequencer.ts). */

export type TuneName = 'menu' | 'fulltime';

const A: Section = {
  melody: [
    'E5 . G5 E5 C5 . D5 E5',
    'C5 . A4 . E5 . D5 C5',
    'A4 . C5 F5 E5 . D5 C5',
    'D5 . B4 . G4 . D5 .',
    'E5 . G5 E5 C6 . B5 G5',
    'A5 . E5 . C5 . E5 G5',
    'F5 . A5 F5 D5 . B4 D5',
    'C5 - - - . . G4 .',
  ],
  chords: ['C', 'Am', 'F', 'G', 'C', 'Am', 'F G', 'C'],
};

const B: Section = {
  melody: [
    'A4 C5 F5 A5 G5 . F5 .',
    'G5 . D5 . B4 . D5 G5',
    'E5 G5 B5 G5 E5 . D5 .',
    'C5 . E5 . A5 - - .',
    'F5 . A5 . C6 . A5 F5',
    'G5 . B5 . D6 . B5 G5',
    'E5 G5 C6 G5 E5 C5 E5 G5',
    'C6 - - - . . . .',
  ],
  chords: ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'],
};

const FANFARE: Section = {
  melody: ['C5 E5 G5 C6 - . G5 C6', 'E6 - - - - - . .'],
  chords: ['C', 'C'],
};

const TUNES: Record<TuneName, Track<TuneName>> = {
  menu: { bpm: 138, sections: [A, A, B, A], loop: true, drums: true },
  fulltime: { bpm: 150, sections: [FANFARE], loop: false, next: 'menu', drums: false },
};

export const music = new Sequencer(audio, TUNES);
