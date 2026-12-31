import { type Chord, wrap } from './harmony.js';

/** Upper voices, not counting the bass. */
export const VOICES = 5;
const LOWEST = 48; // C3: below it, close notes turn to mud.
const HIGHEST = 81; // A5
const CENTRE = 63.5;

/**
 * How rough two tones sound together, after Plomp and Levelt: worst about a
 * quarter of a critical band apart, nothing once they are well clear.
 */
const partials = [1, 0.5, 0.28, 0.16];
function roughness(low: number, high: number) {
  let sum = 0;
  const base = 440 * 2 ** ((low - 69) / 12);
  const ratio = 2 ** ((high - low) / 12);
  for (let i = 0; i < partials.length; i++) {
    for (let j = 0; j < partials.length; j++) {
      const a = base * (i + 1);
      const b = base * ratio * (j + 1);
      const s = 0.24 / (0.021 * Math.min(a, b) + 19) * Math.abs(a - b);
      sum += partials[i] * partials[j] * (Math.exp(-3.5 * s) - Math.exp(-5.75 * s));
    }
  }
  return sum;
}
const rough = Array.from({ length: 97 }, (_, low) => Array.from({ length: 40 }, (__, gap) => (gap ? roughness(low, low + gap) : 0)));

/** The roughness of a whole chord, for choosing between voicings and for the tests. */
export function harshness(notes: number[]) {
  let sum = 0;
  for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) sum += rough[notes[i]][Math.min(39, notes[j] - notes[i])];
  return sum;
}

/** How bad a chord is to hear by itself: mud, clusters, holes and minor ninths. */
function alone(notes: number[], chord: Chord, bass: number) {
  let cost = 9 * harshness(notes);
  const top = notes.length - 1;
  for (let i = 1; i <= top; i++) {
    const gap = notes[i] - notes[i - 1];
    if (gap < 3 && notes[i - 1] < 55) cost += 4;
    if (gap < 5 && notes[i - 1] < 51) cost += 3;
    if (gap === 1) cost += i === top ? 6 : 1.2; // A semitone under the tune hurts it.
    if (gap === 2 && i === top) cost += 0.8;
    if (gap > 7) cost += (gap - 7) * (i === 1 ? 0.5 : 1.5);
  }
  for (let i = 0; i <= top; i++) for (let j = i + 1; j <= top; j++) if ((notes[j] - notes[i]) % 12 === 1 && notes[j] - notes[i] > 1) cost += 4;
  // Over the bass, a minor ninth belongs only to chords that are named for it.
  for (const note of notes) if ((note - bass) % 12 === 1 && !/b9/.test(chord.type) && chord.bass === chord.root) cost += 3;
  // The tune is best on a colour or a third, least on the root.
  const above = wrap(notes[top] - chord.root);
  if (above === 0) cost += 1.4;
  return cost;
}

/** Every way to give the voices notes of the chord, low to high, all in reach. */
function candidates(chord: Chord, centre: number): number[][] {
  const { intervals, spare } = chord.data;
  const classes = [...new Set(chord.pitchClasses)];
  const needed = intervals.filter((interval) => !spare.includes(interval)).map((interval) => wrap(chord.root + interval));
  const colours = intervals.length > 4 ? intervals.slice(4).map((interval) => wrap(chord.root + interval)) : [];
  const low = Math.max(LOWEST - 7, Math.round(centre - 17));
  const high = Math.min(HIGHEST + 12, Math.round(centre + 17));
  const pitches: number[] = [];
  for (let midi = low; midi <= high; midi++) if (classes.includes(wrap(midi))) pitches.push(midi);
  const all: number[][] = [];
  const pick: number[] = [];
  const count = (pitch: number) => pick.reduce((sum, note) => sum + (wrap(note) === pitch ? 1 : 0), 0);
  const search = (from: number) => {
    if (pick.length === VOICES) {
      if (needed.every((pitch) => count(pitch))) all.push([...pick]);
      return;
    }
    const left = VOICES - pick.length;
    if (needed.filter((pitch) => !count(pitch)).length > left) return;
    for (let i = from; i <= pitches.length - left; i++) {
      const midi = pitches[i];
      if (pick.length && midi - pick[pick.length - 1] > 12) break;
      // Doubling a colour or a leading note thickens it: only plain chords need doubles.
      const already = count(wrap(midi));
      if (already && (classes.length >= VOICES || already > 1 || colours.includes(wrap(midi)))) continue;
      pick.push(midi);
      search(i + 1);
      pick.pop();
    }
  };
  search(0);
  return all;
}

export interface Lead {
  /** Where the voices are now. */
  from?: number[] | null;
  /** Where the hands sit; voicings pull gently toward it. */
  centre?: number;
  bass?: number;
}

/**
 * The best way to play a chord from where the voices are: each voice moves as
 * little as it can, the top one like a tune, and the result still has to be a
 * chord worth hearing by itself.
 */
export function voice(chord: Chord, { from, centre = CENTRE, bass = 36 + chord.bass }: Lead = {}): number[] {
  let best: number[] = [];
  let least = Infinity;
  for (const notes of candidates(chord, centre)) {
    let cost = alone(notes, chord, bass);
    if (notes[0] - bass < 5) cost += 4;
    cost += 0.16 * Math.abs(notes.reduce((sum, note) => sum + note, 0) / VOICES - centre) ** 1.5;
    if (cost > least) continue;
    if (from?.length === VOICES) {
      for (let i = 0; i < VOICES; i++) {
        const move = Math.abs(notes[i] - from[i]);
        cost += 0.62 * move + 0.09 * move * move;
      }
      const tune = Math.abs(notes[VOICES - 1] - from[VOICES - 1]);
      if (tune > 4) cost += 1.5;
      if (tune === 0) cost += 0.5;
      // Outer voices in step, both leaping the same way, stop sounding like two.
      const lower = notes[0] - from[0];
      const upper = notes[VOICES - 1] - from[VOICES - 1];
      if (lower * upper > 0 && Math.abs(lower) > 2 && Math.abs(upper) > 2) cost += 1.5;
    }
    if (cost < least) { least = cost; best = notes; }
  }
  return best;
}

/** The bass note for a chord: near the last one, and low without growling. */
export function bassFor(chord: Chord, last?: number | null): number {
  const options = [24, 36, 48].map((octave) => octave + chord.bass).filter((midi) => midi >= 31 && midi <= 47);
  const aim = last ?? 38;
  return options.reduce((best, midi) => (score(midi) < score(best) ? midi : best));
  function score(midi: number) { return Math.abs(midi - aim) + 0.35 * Math.abs(midi - 38); }
}

/** The same chord with each voice moved to the next chord tone up or down. */
export function turn(notes: number[], chord: Chord, direction: 1 | -1): number[] {
  const classes = new Set(notes.map(wrap));
  const inChord = (midi: number) => (classes.size > 2 ? classes : new Set(chord.pitchClasses)).has(wrap(midi));
  const moved = [...notes];
  // The outer note goes over the others: the smallest step that is still a new voicing.
  const taken = new Set(notes);
  const leaving = direction > 0 ? moved.shift()! : moved.pop()!;
  taken.delete(leaving);
  let midi = leaving + 12 * direction;
  while (taken.has(midi)) midi += 12 * direction;
  const edge = direction > 0 ? Math.max(...moved) : Math.min(...moved);
  if ((midi - edge) * direction < 0) {
    midi = edge + direction;
    while (!inChord(midi)) midi += direction;
  }
  moved.push(midi);
  return moved.sort((a, b) => a - b);
}
