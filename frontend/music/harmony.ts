// Chords, their names, the notes that go with them, and where each may lead.

export type Mode = 'major' | 'minor';
export interface Key { tonic: number; mode: Mode }

interface ChordType {
  /** Semitones above the root, in the order they are spelled. */
  intervals: number[];
  symbol: string;
  /** Scale steps the intervals are spelled as: 3 for a third, 9 for a ninth. */
  steps: number[];
  /** Intervals a voicing may leave out. The rest are what makes it this chord. */
  spare: number[];
  /** Notes that sound good over it: the scale a soloist would play. */
  scale: number[];
}

const type = (symbol: string, steps: string, spare: number[], scale: number[]): ChordType => {
  const parsed = steps.split(' ').map((name) => {
    const step = Number(name.replace(/\D/g, ''));
    const natural = [0, 2, 4, 5, 7, 9, 11][(step - 1) % 7] + (step > 7 ? 12 : 0);
    return { step, interval: natural + (name.split('#').length - 1) - (name.split('b').length - 1) };
  });
  return { symbol, steps: parsed.map(({ step }) => step), intervals: parsed.map(({ interval }) => interval), spare, scale };
};

const MAJOR = [0, 2, 4, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 10];
const DOMINANT = [0, 2, 4, 7, 9, 10];
const LYDIAN_DOMINANT = [0, 2, 4, 6, 7, 9, 10];
const PHRYGIAN_DOMINANT = [0, 1, 4, 7, 8, 10];
const HALF_WHOLE = [0, 1, 3, 4, 6, 7, 9, 10];
const ALTERED = [0, 1, 3, 4, 6, 8, 10];
const SUSPENDED = [0, 2, 5, 7, 9, 10];
const LOCRIAN = [0, 2, 3, 5, 6, 8, 10];
const DIMINISHED = [0, 2, 3, 5, 6, 8, 9, 11];
const MELODIC_MINOR = [0, 2, 3, 5, 7, 9, 11];

export const CHORD_TYPES: Record<string, ChordType> = {
  '': type('', '1 3 5', [], [0, 2, 4, 7, 9]),
  m: type('m', '1 b3 5', [], [0, 2, 3, 5, 7, 10]),
  dim: type('°', '1 b3 b5', [], DIMINISHED),
  aug: type('+', '1 3 #5', [], [0, 2, 4, 6, 8, 10]),
  sus2: type('sus2', '1 2 5', [], [0, 2, 4, 7, 9]),
  sus4: type('sus4', '1 4 5', [], [0, 2, 5, 7, 9]),
  '6': type('6', '1 3 5 6', [7], [0, 2, 4, 7, 9]),
  '69': type('6/9', '1 3 5 6 9', [0, 7], [0, 2, 4, 7, 9]),
  add9: type('add9', '1 3 5 9', [], MAJOR),
  maj7: type('Δ7', '1 3 5 7', [0, 7], MAJOR),
  maj9: type('Δ9', '1 3 5 7 9', [0, 7], MAJOR),
  maj13: type('Δ13', '1 3 5 7 9 13', [0, 7, 14], MAJOR),
  'maj7#11': type('Δ7♯11', '1 3 5 7 9 #11', [0, 7, 14], LYDIAN),
  m6: type('m6', '1 b3 5 6', [7], MELODIC_MINOR),
  m69: type('m6/9', '1 b3 5 6 9', [0, 7], MELODIC_MINOR),
  madd9: type('m(add9)', '1 b3 5 9', [], MINOR),
  m7: type('m7', '1 b3 5 b7', [0, 7], MINOR),
  m9: type('m9', '1 b3 5 b7 9', [0, 7], MINOR),
  m11: type('m11', '1 b3 5 b7 9 11', [0, 7, 14], MINOR),
  mMaj7: type('mΔ7', '1 b3 5 7', [0, 7], MELODIC_MINOR),
  mMaj9: type('mΔ9', '1 b3 5 7 9', [0, 7], MELODIC_MINOR),
  m7b5: type('ø7', '1 b3 b5 b7', [0], LOCRIAN),
  m11b5: type('ø11', '1 b3 b5 b7 11', [0], LOCRIAN),
  dim7: type('°7', '1 b3 b5 bb7', [0], DIMINISHED),
  '7': type('7', '1 3 5 b7', [0, 7], DOMINANT),
  '9': type('9', '1 3 5 b7 9', [0, 7], DOMINANT),
  '13': type('13', '1 3 5 b7 9 13', [0, 7, 14], DOMINANT),
  '7#11': type('7♯11', '1 3 5 b7 9 #11', [0, 7, 14], LYDIAN_DOMINANT),
  '7sus4': type('7sus4', '1 4 5 b7', [0, 7], SUSPENDED),
  '9sus4': type('9sus4', '1 4 5 b7 9', [0, 7], SUSPENDED),
  '13sus4': type('13sus4', '1 4 5 b7 9 13', [0, 7, 14], SUSPENDED),
  '7b9': type('7♭9', '1 3 5 b7 b9', [0, 7], PHRYGIAN_DOMINANT),
  '7#9': type('7♯9', '1 3 5 b7 #9', [0, 7], HALF_WHOLE),
  '7b13': type('7♭13', '1 3 b7 9 b13', [0, 14], [0, 2, 4, 8, 10]),
  '7b9b13': type('7♭9♭13', '1 3 b7 b9 b13', [0], PHRYGIAN_DOMINANT),
  '13b9': type('13♭9', '1 3 b7 b9 13', [0], HALF_WHOLE),
  '7b5': type('7♭5', '1 3 b5 b7', [0], LYDIAN_DOMINANT),
  '7#5': type('7♯5', '1 3 #5 b7', [0], [0, 2, 4, 6, 8, 10]),
  '7alt': type('7alt', '1 3 b7 #9 b13', [0], ALTERED),
  // Names an older version of this page saved.
  '11': type('9sus4', '1 4 5 b7 9', [0, 7], SUSPENDED),
};

const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURALS = [0, 2, 4, 5, 7, 9, 11];
export const wrap = (pitch: number) => ((pitch % 12) + 12) % 12;
const accidental = (by: number) => (by > 0 ? '♯'.repeat(by) : '♭'.repeat(-by));

export interface Spelled { letter: number; sharps: number }
export const spell = (name: string): Spelled => ({
  letter: LETTERS.indexOf(name[0]),
  sharps: name.split('♯').length - name.split('♭').length,
});

export class Chord {
  readonly root: number;
  readonly type: string;
  /** The bass note, where it is not the root. */
  readonly bass: number;

  constructor(root: number, type = '', bass = root) {
    this.root = wrap(root);
    this.type = CHORD_TYPES[type] ? type : '';
    this.bass = wrap(bass);
  }

  get data() { return CHORD_TYPES[this.type]; }
  get pitchClasses() { return this.data.intervals.map((interval) => wrap(this.root + interval)); }
  /** Notes to play over it, as pitch classes. */
  get scale() { return this.data.scale.map((interval) => wrap(this.root + interval)); }
  get symbol() { return this.name(); }

  /** Its name, for an instrument that sounds `transpose` semitones below what it reads. */
  name(transpose = 0, key?: Key) {
    const symbol = rootName(this.root + transpose, this.type, moved(key, transpose)) + this.data.symbol;
    return this.bass === this.root ? symbol : `${symbol}/${this.spellNote(this.bass, transpose, key)}`;
  }

  /** The name of one pitch class within it: E♭ in C minor, D♯ in B major. */
  spellNote(pitchClass: number, transpose = 0, key?: Key) {
    const above = wrap(pitchClass - this.root);
    const at = this.data.intervals.findIndex((interval) => interval % 12 === above);
    const root = spell(rootName(this.root + transpose, this.type, moved(key, transpose)));
    const step = at >= 0 ? this.data.steps[at] - 1 : [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6][above];
    const letter = (root.letter + step) % 7;
    const target = wrap(pitchClass + transpose);
    let sharps = wrap(target - NATURALS[letter]);
    if (sharps > 6) sharps -= 12;
    // Nobody wants to read a double flat.
    if (Math.abs(sharps) > 1) return FLATS[target].length === 1 || sharps < 0 ? FLATS[target] : SHARPS[target];
    return LETTERS[letter] + accidental(sharps);
  }

  same(other: Chord | null | undefined) {
    return !!other && other.root === this.root && other.type === this.type && other.bass === this.bass;
  }
}

const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const moved = (key: Key | undefined, by: number): Key | undefined => key && { ...key, tonic: wrap(key.tonic + by) };
// Keys written with sharps: G D A E B, and their relative minors.
const inSharps = ({ tonic, mode }: Key) => [7, 2, 9, 4, 11].includes(wrap(tonic + (mode === 'minor' ? 3 : 0)));

/** The simplest name for a root: sharps in sharp keys and for F♯m and the like, else flats. */
function rootName(pitch: number, type: string, key?: Key) {
  const root = wrap(pitch);
  // Diminished chords sit on raised steps, a semitone under where they go.
  if (/^(dim|m7b5|m11b5)/.test(type) && [1, 3, 6, 8].includes(root)) return SHARPS[root];
  if (key && inSharps(key)) {
    // Major chords from outside a sharp key are borrowed from the flat side: B♭ in D, not A♯.
    const own = key.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 9, 10, 11];
    return own.includes(wrap(root - key.tonic)) || /^m(?!aj)/.test(type) ? SHARPS[root] : FLATS[root];
  }
  if (/^(m(?!aj)|dim)/.test(type) && [1, 6, 8].includes(root) && !key) return SHARPS[root];
  return FLATS[root];
}

export const keyName = ({ tonic, mode }: Key, transpose = 0) => {
  const at = wrap(tonic + transpose);
  if (mode === 'minor') return `${['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'][at]} minor`;
  return `${FLATS[at]} major`;
};

// ---- What may come next

/** How a move feels: it comes to rest, moves along, or reaches somewhere new. */
export type Feel = 'settle' | 'drift' | 'reach';
export const FEELS: Feel[] = ['settle', 'drift', 'reach'];

export interface Move {
  chord: Chord;
  feel: Feel;
  /** A few plain words on what it does. */
  words: string;
  /** The chord as a step of the key: ii, ♭VI. */
  numeral: string;
  /** How readily the piece takes it on its own. */
  pull: number;
}

// Each family, from a plain chord to a rich one. Color picks the place.
const FAMILIES = {
  home: ['', 'maj7', 'maj9', '69'],
  major: ['', 'maj7', 'maj9', 'maj13'],
  lydian: ['', 'maj7', 'maj9', 'maj7#11'],
  minor: ['m', 'm7', 'm9', 'm11'],
  minorHome: ['m', 'm7', 'm9', 'm69'],
  phrygian: ['m', 'm7', 'm7', 'm7'],
  minorSix: ['m', 'm6', 'm69', 'mMaj9'],
  dominant: ['7', '9', '13', '13'],
  toMinor: ['7', '7b9', '7b9b13', '7alt'],
  sus: ['sus4', '7sus4', '9sus4', '13sus4'],
  lydianDominant: ['7', '9', '7#11', '7#11'],
  half: ['m7b5', 'm7b5', 'm7b5', 'm11b5'],
  dim: ['dim7', 'dim7', 'dim7', 'dim7'],
} as const;
type Family = keyof typeof FAMILIES;

const DEGREES = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
const numeralOf = (degree: number, family: Family) => {
  const minor = ['minor', 'minorHome', 'phrygian', 'minorSix', 'half', 'dim'].includes(family);
  const base = DEGREES[wrap(degree)];
  return (minor ? base.toLowerCase() : base) + (family === 'half' ? 'ø' : family === 'dim' ? '°' : ['dominant', 'toMinor', 'lydianDominant'].includes(family) ? '7' : family === 'sus' ? 'sus' : '');
};

// [semitones above the tonic, family, words, pull, bass]
type Rule = [number, Family, string, number, number?];
type Row = Record<Feel, [Rule, Rule, Rule]>;

const FROM_MAJOR: Record<string, Row> = {
  I: {
    settle: [[5, 'lydian', 'opens out', 1.2], [9, 'minor', 'softens', 1.1], [0, 'home', 'lifts, on its third', 0.35, 4]],
    drift: [[2, 'minor', 'sets off', 1], [4, 'phrygian', 'turns inward', 0.9], [7, 'sus', 'hangs in the air', 0.7]],
    reach: [[8, 'lydian', 'a sudden glow', 0.8], [4, 'toMinor', 'longs for the minor', 0.9], [10, 'lydian', 'steps outside', 0.6]],
  },
  ii: {
    settle: [[0, 'home', 'rests, on its third', 0.5, 4], [9, 'minor', 'softens', 0.4], [5, 'lydian', 'opens out', 0.4]],
    drift: [[7, 'dominant', 'leans toward home', 1.4], [7, 'sus', 'hangs in the air', 1], [4, 'phrygian', 'climbs', 0.5]],
    reach: [[1, 'lydianDominant', 'slides down home', 0.8], [5, 'minorSix', 'clouds over', 0.7], [6, 'dim', 'tightens', 0.4]],
  },
  iii: {
    settle: [[5, 'lydian', 'opens out', 1], [9, 'minor', 'falls softly', 1.3], [0, 'home', 'comes home', 0.3]],
    drift: [[2, 'minor', 'steps down', 0.7], [7, 'sus', 'hangs in the air', 0.4], [9, 'dominant', 'gathers', 0.8]],
    reach: [[3, 'dim', 'slips through a gap', 0.7], [8, 'lydian', 'a sudden glow', 0.5], [9, 'toMinor', 'aches', 0.8]],
  },
  IV: {
    settle: [[0, 'home', 'comes home', 0.8], [0, 'home', 'rests, on its third', 0.7, 4], [9, 'minor', 'softens', 0.6]],
    drift: [[2, 'minor', 'sinks a little', 0.8], [7, 'sus', 'hangs in the air', 0.9], [4, 'phrygian', 'steps down', 1]],
    reach: [[5, 'minorSix', 'clouds over', 1.3], [10, 'lydianDominant', 'takes the back way', 0.8], [6, 'half', 'falls from above', 0.6]],
  },
  V: {
    settle: [[0, 'home', 'comes home', 1.6], [9, 'minor', 'thinks again', 0.8], [5, 'lydian', 'comes to rest early', 0.35]],
    drift: [[2, 'minor', 'goes round again', 0.3], [4, 'phrygian', 'almost home', 0.6], [7, 'toMinor', 'darkens', 0.5]],
    reach: [[8, 'lydian', 'opens a side door', 0.8], [1, 'lydianDominant', 'slides down home', 0.8], [4, 'toMinor', 'pulls to the minor', 0.5]],
  },
  vi: {
    settle: [[5, 'lydian', 'opens out', 1.1], [0, 'home', 'brightens', 0.4], [4, 'phrygian', 'stays quiet', 0.5]],
    drift: [[2, 'minor', 'moves on', 1.1], [7, 'sus', 'hangs in the air', 0.7], [2, 'dominant', 'lifts its head', 0.6]],
    reach: [[8, 'lydian', 'slips under', 0.8], [6, 'half', 'falls from above', 0.6], [10, 'lydian', 'steps outside', 0.6]],
  },
  iv: {
    settle: [[0, 'home', 'comes home changed', 1.5], [0, 'home', 'rests, on its third', 0.6, 4], [4, 'phrygian', 'steps down', 0.5]],
    drift: [[10, 'lydianDominant', 'takes the back way', 1], [7, 'sus', 'hangs in the air', 0.7], [2, 'half', 'sinks', 0.5]],
    reach: [[8, 'lydian', 'deepens', 0.7], [1, 'lydian', 'floats above home', 0.8], [3, 'lydian', 'turns a corner', 0.6]],
  },
  bVII: {
    settle: [[0, 'home', 'comes home', 1.4], [9, 'minor', 'settles below', 0.5], [5, 'lydian', 'opens out', 0.8]],
    drift: [[2, 'minor', 'finds the path', 0.5], [7, 'sus', 'hangs in the air', 0.6], [4, 'phrygian', 'turns inward', 0.4]],
    reach: [[8, 'lydian', 'slips lower', 0.8], [3, 'lydian', 'goes further out', 0.7], [5, 'minorSix', 'clouds over', 0.5]],
  },
  bVI: {
    settle: [[0, 'home', 'comes home', 0.7], [9, 'minor', 'wakes gently', 0.4], [0, 'home', 'rests, on its fifth', 0.5, 7]],
    drift: [[7, 'sus', 'sinks to the edge', 1.1], [10, 'lydianDominant', 'climbs back', 0.9], [2, 'half', 'leans', 0.5]],
    reach: [[1, 'lydian', 'falls further', 0.8], [3, 'lydian', 'turns a corner', 0.6], [5, 'minorSix', 'clouds over', 0.7]],
  },
  bIII: {
    settle: [[0, 'home', 'comes home', 0.4], [2, 'minor', 'slides down', 0.8], [5, 'lydian', 'steps up', 0.7]],
    drift: [[7, 'sus', 'hangs in the air', 0.4], [10, 'lydianDominant', 'heads back', 0.6], [9, 'minor', 'crosses over', 0.3]],
    reach: [[8, 'lydian', 'falls like leaves', 1.2], [1, 'lydian', 'floats above home', 0.6], [5, 'minorSix', 'clouds over', 0.5]],
  },
  bII: {
    settle: [[0, 'home', 'melts into home', 1.05], [9, 'minor', 'settles below', 0.3], [0, 'home', 'rests, on its fifth', 0.4, 7]],
    drift: [[7, 'sus', 'swings across', 0.6], [2, 'minor', 'steps up', 0.3], [7, 'dominant', 'leans toward home', 0.5]],
    reach: [[8, 'lydian', 'stays in the dark', 0.6], [6, 'lydian', 'drifts far out', 0.4], [10, 'lydianDominant', 'takes the back way', 0.4]],
  },
  sharpIV: {
    settle: [[0, 'home', 'rests, on its fifth', 0.8, 7], [4, 'phrygian', 'falls softly', 0.4], [5, 'lydian', 'steps down', 0.6]],
    drift: [[7, 'sus', 'rises to the edge', 0.9], [7, 'dominant', 'leans toward home', 0.7], [11, 'toMinor', 'winds tighter', 0.6]],
    reach: [[5, 'minorSix', 'slides into cloud', 1.2], [10, 'lydianDominant', 'crosses over', 0.4], [8, 'lydian', 'a sudden glow', 0.4]],
  },
};

const FROM_MINOR: Record<string, Row> = {
  i: {
    settle: [[5, 'minor', 'breathes out', 1.1], [8, 'lydian', 'warms', 1.2], [3, 'major', 'lets in light', 0.8]],
    drift: [[10, 'sus', 'stirs', 0.8], [2, 'half', 'leans', 0.9], [7, 'minor', 'paces', 0.6]],
    reach: [[1, 'lydian', 'floats above home', 0.8], [5, 'dominant', 'lifts its head', 0.7], [9, 'half', 'falls from above', 0.5]],
  },
  iiø: {
    settle: [[0, 'minorHome', 'comes home', 0.4], [8, 'lydian', 'warms', 0.3], [5, 'minor', 'breathes out', 0.3]],
    drift: [[7, 'toMinor', 'leans toward home', 1.6], [7, 'sus', 'hangs in the air', 0.7], [10, 'sus', 'stirs', 0.3]],
    reach: [[1, 'lydianDominant', 'slides down home', 0.9], [8, 'lydianDominant', 'burns low', 0.4], [11, 'dim', 'tightens', 0.4]],
  },
  III: {
    settle: [[0, 'minorHome', 'darkens', 0.6], [8, 'lydian', 'sinks', 1.2], [5, 'minor', 'breathes out', 0.7]],
    drift: [[10, 'sus', 'stirs', 0.6], [2, 'half', 'steps down', 0.8], [7, 'minor', 'paces', 0.5]],
    reach: [[1, 'lydian', 'floats above home', 0.6], [7, 'toMinor', 'aches for home', 0.8], [6, 'lydian', 'drifts far out', 0.3]],
  },
  iv: {
    settle: [[0, 'minorHome', 'comes home', 0.9], [3, 'major', 'lets in light', 0.7], [8, 'lydian', 'warms', 0.5]],
    drift: [[10, 'dominant', 'opens up', 1.1], [7, 'sus', 'hangs in the air', 0.7], [2, 'half', 'leans', 0.5]],
    reach: [[7, 'toMinor', 'aches for home', 0.9], [1, 'lydian', 'floats above home', 0.8], [0, 'major', 'ends in sunlight', 0.3]],
  },
  V: {
    settle: [[0, 'minorHome', 'comes home', 1.7], [8, 'lydian', 'opens a side door', 0.8], [3, 'major', 'lets in light', 0.3]],
    drift: [[5, 'minor', 'goes round again', 0.3], [7, 'toMinor', 'pulls harder', 0.4], [10, 'sus', 'stirs', 0.3]],
    reach: [[0, 'major', 'ends in sunlight', 0.6], [1, 'lydian', 'floats above home', 0.6], [6, 'half', 'twists', 0.4]],
  },
  v: {
    settle: [[8, 'lydian', 'warms', 1.1], [0, 'minorHome', 'comes home', 0.6], [3, 'major', 'lets in light', 0.7]],
    drift: [[5, 'minor', 'breathes out', 0.9], [10, 'sus', 'stirs', 0.6], [2, 'half', 'leans', 0.5]],
    reach: [[1, 'lydian', 'floats above home', 0.6], [7, 'toMinor', 'aches for home', 0.8], [5, 'dominant', 'lifts its head', 0.5]],
  },
  VI: {
    settle: [[0, 'minorHome', 'comes home', 0.5], [3, 'major', 'lets in light', 0.7], [5, 'minor', 'breathes out', 0.5]],
    drift: [[2, 'half', 'leans', 0.9], [10, 'sus', 'climbs', 1], [7, 'sus', 'sinks to the edge', 0.8]],
    reach: [[1, 'lydian', 'falls further', 0.9], [7, 'toMinor', 'aches for home', 1], [5, 'minorSix', 'clouds over', 0.4]],
  },
  VII: {
    settle: [[3, 'major', 'lets in light', 1.3], [0, 'minorHome', 'comes home', 0.8], [8, 'lydian', 'sinks', 0.9]],
    drift: [[5, 'minor', 'turns back', 0.4], [7, 'minor', 'paces', 0.4], [2, 'half', 'leans', 0.4]],
    reach: [[7, 'toMinor', 'aches for home', 0.7], [11, 'dim', 'tightens', 0.6], [1, 'lydian', 'floats above home', 0.4]],
  },
  bII: {
    settle: [[0, 'minorHome', 'melts into home', 1], [8, 'lydian', 'warms', 0.5], [5, 'minor', 'breathes out', 0.3]],
    drift: [[7, 'toMinor', 'leans toward home', 1], [7, 'sus', 'swings across', 0.6], [10, 'sus', 'stirs', 0.3]],
    reach: [[6, 'lydian', 'drifts far out', 0.5], [0, 'major', 'ends in sunlight', 0.4], [11, 'dim', 'tightens', 0.3]],
  },
};

const isMinorish = (chord: Chord) => /^(m(?!aj)|dim)/.test(chord.type);
const isDominant = (chord: Chord) => /^(7|9|11|13)/.test(chord.type);

/** Which step of the key a chord stands on, as a row of the tables above. */
function place(chord: Chord, key: Key): string | null {
  const degree = wrap(chord.root - key.tonic);
  const minor = isMinorish(chord);
  const dominant = isDominant(chord);
  if (key.mode === 'major') {
    if (degree === 0 && !minor && !dominant) return 'I';
    if (degree === 2 && minor) return 'ii';
    if (degree === 4 && minor) return 'iii';
    if (degree === 5) return minor ? 'iv' : 'IV';
    if (degree === 7 && !minor) return 'V';
    if (degree === 9 && minor) return 'vi';
    if (degree === 10 && !minor) return 'bVII';
    if (degree === 8 && !minor && !dominant) return 'bVI';
    if (degree === 3 && !minor && !dominant) return 'bIII';
    if (degree === 1 && !minor) return 'bII';
    if (degree === 6 && minor) return 'sharpIV';
    return null;
  }
  if (degree === 0) return 'i';
  if (degree === 2 && minor) return 'iiø';
  if (degree === 3 && !dominant) return 'III';
  if (degree === 5) return 'iv';
  if (degree === 7) return minor ? 'v' : 'V';
  if (degree === 8) return 'VI';
  if (degree === 10) return 'VII';
  if (degree === 1) return 'bII';
  return null;
}

/** The family that belongs on a step of the key, for chords that arrive from outside. */
function native(degree: number, key: Key): Family {
  const at = wrap(degree);
  if (key.mode === 'major') return ({ 0: 'home', 2: 'minor', 4: 'phrygian', 5: 'lydian', 7: 'sus', 9: 'minor', 11: 'half' } as Record<number, Family>)[at] ?? 'lydian';
  return ({ 0: 'minorHome', 2: 'half', 3: 'major', 5: 'minor', 7: 'minor', 8: 'lydian', 10: 'sus' } as Record<number, Family>)[at] ?? 'lydian';
}

/** A dominant from outside the key falls a fifth, slides a semitone, or passes its pull on. */
function fromDominant(chord: Chord, key: Key): Row {
  const degree = wrap(chord.root - key.tonic);
  const fifth = wrap(degree + 5);
  const slide = wrap(degree + 11);
  const home: Family = key.mode === 'major' ? 'home' : 'minorHome';
  const relative: Rule = key.mode === 'major' ? [9, 'minor', 'softens', 0.3] : [8, 'lydian', 'warms', 0.3];
  const lands = native(fifth, key);
  return {
    settle: [[fifth, lands === 'sus' ? 'major' : lands, 'falls into place', 1.7], [slide, native(slide, key), 'slides into place', 0.7], fifth === 0 ? relative : [0, home, 'comes home', 0.3]],
    drift: [[fifth, 'sus', 'waits a little', 0.5], [wrap(degree + 7), 'minor', 'steps back', 0.3], key.mode === 'major' ? [5, 'lydian', 'opens out', 0.4] : [5, 'minor', 'breathes out', 0.4]],
    reach: [[wrap(degree + 1), 'lydian', 'thinks again', 0.6], [fifth, 'dominant', 'passes it on', 0.7], [wrap(degree + 6), 'lydianDominant', 'turns inside out', 0.5]],
  };
}

const ELSEWHERE: Record<Mode, Row> = {
  major: {
    settle: [[0, 'home', 'comes home', 0.8], [5, 'lydian', 'opens out', 0.8], [9, 'minor', 'softens', 0.7]],
    drift: [[2, 'minor', 'finds the path', 0.9], [7, 'sus', 'hangs in the air', 0.8], [4, 'phrygian', 'turns inward', 0.6]],
    reach: [[8, 'lydian', 'a sudden glow', 0.6], [5, 'minorSix', 'clouds over', 0.6], [10, 'lydianDominant', 'takes the back way', 0.5]],
  },
  minor: {
    settle: [[0, 'minorHome', 'comes home', 0.8], [8, 'lydian', 'warms', 0.8], [3, 'major', 'lets in light', 0.7]],
    drift: [[5, 'minor', 'breathes out', 0.8], [10, 'sus', 'stirs', 0.6], [2, 'half', 'leans', 0.8]],
    reach: [[1, 'lydian', 'floats above home', 0.6], [7, 'toMinor', 'aches for home', 0.8], [5, 'dominant', 'lifts its head', 0.4]],
  },
};

// For when a chord has used up its own ways on.
const SPARE: Record<Mode, Rule[]> = {
  major: [[3, 'lydian', 'turns a corner', 0.3], [7, 'dominant', 'leans toward home', 0.4], [1, 'lydian', 'floats above home', 0.3]],
  minor: [[7, 'sus', 'hangs in the air', 0.4], [10, 'dominant', 'opens up', 0.4], [6, 'lydian', 'drifts far out', 0.2]],
};

/** How rich the chords are, 0 to 1, as a step along each family. */
export const richness = (color: number) => Math.min(3, Math.floor(color * 4));

/** Nine moves from a chord: three that settle, three that drift, three that reach. */
export function movesFrom(chord: Chord, key: Key, color: number): Move[] {
  const step = richness(color);
  const at = place(chord, key);
  const row = at ? (key.mode === 'major' ? FROM_MAJOR : FROM_MINOR)[at]
    : isDominant(chord) ? fromDominant(chord, key) : ELSEWHERE[key.mode];
  const moves: Move[] = [];
  // Never the same chord again, and never two alike.
  const kind = (c: Chord) => `${c.root}:${c.bass}:${/sus/.test(c.type) ? 'sus' : /b9|alt/.test(c.type) ? 'dark' : isDominant(c) ? 'dominant' : isMinorish(c) ? 'minor' : 'major'}`;
  const taken = new Set([kind(chord)]);
  const add = (feel: Feel, [degree, family, words, pull, bass]: Rule) => {
    const next = new Chord(key.tonic + degree, FAMILIES[family][step], key.tonic + (bass ?? degree));
    if (taken.has(kind(next))) return false;
    taken.add(kind(next));
    const over = bass === undefined ? '' : `/${bass - degree === 4 ? 3 : 5}`;
    moves.push({ chord: next, feel, words, pull, numeral: numeralOf(degree, family) + over });
    return true;
  };
  for (const feel of FEELS) {
    let found = 0;
    for (const rule of row[feel]) if (add(feel, rule)) found++;
    for (const rule of [...ELSEWHERE[key.mode][feel], ...SPARE[key.mode]]) if (found < 3 && add(feel, rule)) found++;
  }
  return moves;
}

/** The chord a key rests on. */
export const homeOf = (key: Key, color: number) =>
  new Chord(key.tonic, FAMILIES[key.mode === 'major' ? 'home' : 'minorHome'][richness(color)]);

/** Other chords on the same root, plain to rich. */
export function shadesOf(chord: Chord): Chord[] {
  const { type } = chord;
  const names = /^(m7b5|m11b5|dim)/.test(type) ? ['dim', 'm7b5', 'm11b5', 'dim7']
    : isMinorish(chord) ? ['m', 'madd9', 'm7', 'm9', 'm11', 'm69', 'mMaj9']
      : isDominant(chord) || type === 'sus4' ? ['7', '9', '13', '7sus4', '9sus4', '7#11', '7b9', '7#9', '7alt']
        : ['', 'add9', 'maj7', 'maj9', '69', 'maj7#11', 'sus2'];
  return names.map((name) => new Chord(chord.root, name, chord.bass));
}

/** The chord that a set of notes makes, or null when they make none that it knows. */
export function detect(notes: number[]): Chord | null {
  const classes = [...new Set(notes.map(wrap))];
  if (classes.length < 3) return null;
  const lowest = wrap(Math.min(...notes));
  let best: Chord | null = null;
  let bestScore = 0.8;
  for (const root of classes) {
    for (const [name, data] of Object.entries(CHORD_TYPES)) {
      if (name === '11') continue;
      const wanted = data.intervals.map((interval) => wrap(root + interval));
      const needed = data.intervals.filter((interval) => !data.spare.includes(interval)).map((interval) => wrap(root + interval));
      if (!needed.every((pitch) => classes.includes(pitch))) continue;
      const matched = classes.filter((pitch) => wanted.includes(pitch)).length;
      const score = matched / classes.length - 0.07 * (wanted.length - matched) + (root === lowest ? 0.15 : 0);
      if (score > bestScore) { best = new Chord(root, name); bestScore = score; }
    }
  }
  return best;
}
