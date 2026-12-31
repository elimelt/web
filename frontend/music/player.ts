import { type Chord, homeOf, type Key, type Move, movesFrom, wrap, Chord as MakeChord } from './harmony.js';
import type { SynthEvent } from './synth/engine.js';
import type { VoiceName } from './synth/voices.js';
import { bassFor, turn, voice, VOICES } from './voicing.js';

export type Sound = 'keys' | 'strings' | 'harp' | 'breath';

/** Who plays what in each sound. */
const BANDS: Record<Sound, {
  /** Struck together when a chord arrives. */
  chord?: VoiceName;
  /** Held under it, each voice sliding to the next chord. */
  pad: VoiceName; padVelocity: number;
  /** The running notes. */
  runs: VoiceName; runsVelocity: number;
  /** The tune. */
  tune: VoiceName; tuneVelocity: number;
}> = {
  keys: { chord: 'keys', pad: 'strings', padVelocity: 0.12, runs: 'keys', runsVelocity: 0.42, tune: 'breath', tuneVelocity: 0.64 },
  strings: { pad: 'strings', padVelocity: 0.5, runs: 'harp', runsVelocity: 0.44, tune: 'breath', tuneVelocity: 0.7 },
  harp: { chord: 'harp', pad: 'breath', padVelocity: 0.14, runs: 'harp', runsVelocity: 0.47, tune: 'strings', tuneVelocity: 0.7 },
  breath: { pad: 'breath', padVelocity: 0.4, runs: 'keys', runsVelocity: 0.34, tune: 'harp', tuneVelocity: 0.64 },
};

// The running notes, as steps on a ladder made of the chord's voices and their octaves.
const SHAPES = [
  [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 3, 4, 2, 3, 1],
  [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 2],
  [0, 3, 1, 4, 2, 5, 3, 4, 1, 3, 2, 4, 3, 6, 4, 2],
  [0, 2, 4, 1, 3, 5, 2, 4, 3, 5, 6, 4, 2, 5, 3, 1],
];
// How much motion it takes before each sixteenth of a bar sounds.
const WAKES = [0.1, 0.78, 0.46, 0.58, 0.2, 0.82, 0.34, 0.62, 0.12, 0.86, 0.5, 0.66, 0.26, 0.9, 0.4, 0.7];

// Rhythms for the tune, as [beat, length] within a bar.
const RHYTHMS: [number, number][][] = [
  [[1, 1], [2, 0.5], [2.5, 1.5]],
  [[0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 2]],
  [[0, 1.5], [1.5, 0.5], [2, 2]],
  [[0, 3.5]],
  [[1, 0.5], [1.5, 0.5], [2, 1], [3, 1]],
  [[0.5, 1.5], [2, 2]],
];
// Which bars of a phrase the tune plays, and with which of its two ideas. It breathes in between.
const FORMS = ['ab.ac.al', 'a.ab.acl', '.ab.a.bl', 'a.b.ab.l'];

const LENGTH = 8;
// How far from rest each chord of a phrase should be.
const ARC = [0, 0.35, 0.3, 0.65, 0.25, 0.6, 0.55, 0.6];
const LOUD = [0.76, 0.82, 0.9, 1, 0.94, 1.08, 0.94, 0.78];
const PACE = [1.02, 1, 0.99, 0.98, 0.98, 1, 1.03, 1.1];

export interface Bar {
  chord: Chord;
  key: Key;
  /** Notes of the chord as played, low to high, and the bass. */
  notes: number[];
  bass: number;
  at: number;
  seconds: number;
  events: SynthEvent[];
}

/**
 * Plays chords the way a small band would, and thinks ahead: it plans a phrase
 * of eight chords that leaves home, reaches somewhere and comes back. It only
 * makes lists of events, so it runs the same on the page, in tests and when a
 * recording is made.
 */
export class Player {
  sound: Sound = 'keys';
  key: Key = { tonic: 0, mode: 'major' };
  /** Whether the piece may move to another key by itself. */
  roams = true;
  motion = 0.45;
  color = 0.6;

  chord: Chord | null = null;
  notes: number[] = [];
  bass: number | null = null;
  /** What it means to play next, soonest first. */
  plan: { chord: Chord; key: Key }[] = [];
  /** Chords to go round, instead of finding new ones. */
  loop: { chord: Chord; key: Key }[] | null = null;

  private centre = 63.5;
  private random: () => number;
  private lastId = 100;
  private place = 0;
  private phrases = 0;
  private looped = 0;
  private pads: number[] = [];
  private padVoice: VoiceName | null = null;
  private ringing: number[] = [];
  private bassId: number | null = null;
  private tuneId: number | null = null;
  private tuneAt = 76;
  private shape = SHAPES[0];
  private form = FORMS[0];
  private ideas = [RHYTHMS[0], RHYTHMS[1], RHYTHMS[2]];

  constructor(random: () => number = Math.random) { this.random = random; }

  private pick<T>(list: readonly T[]) { return list[Math.floor(this.random() * list.length)]; }
  private near(spread: number) { return (this.random() + this.random() - 1) * spread; }

  /** The nine ways on from the chord that sounds, or from the one the key starts on. */
  moves(): Move[] {
    return movesFrom(this.chord ?? homeOf(this.key, this.color), this.key, this.color);
  }

  /** Chooses the chord to go to by itself. */
  advance(): Chord {
    if (this.loop?.length) {
      this.looped = (this.looped + 1) % this.loop.length;
      this.place = (this.place + 1) % LENGTH;
      if (this.place === 0) this.newPhrase();
      const { chord, key } = this.loop[this.looped];
      this.key = key;
      return chord;
    }
    if (!this.chord) {
      this.place = 0;
      this.newPhrase();
      return homeOf(this.key, this.color);
    }
    if (!this.plan.length) this.think();
    const next = this.plan.shift()!;
    this.key = next.key;
    this.place = (this.place + 1) % LENGTH;
    if (this.place === 0) this.newPhrase();
    return next.chord;
  }

  /** Someone chose a chord. The piece goes on from there. */
  steer(chord: Chord) {
    this.plan = [];
    if (this.loop) {
      const at = this.loop.findIndex((step) => step.chord.same(chord));
      if (at >= 0) this.looped = at; else this.loop = null;
    }
    const isHome = chord.root === this.key.tonic && chord.bass === chord.root;
    this.place = this.chord ? (isHome ? 0 : Math.max(1, (this.place + 1) % LENGTH)) : 0;
    if (this.place === 0) this.newPhrase();
  }

  /** Settings changed what the chords ahead should be. */
  rethink() { this.plan = []; }

  private newPhrase() {
    this.phrases++;
    this.shape = this.pick(SHAPES);
    this.form = this.pick(FORMS);
    this.ideas = [this.pick(RHYTHMS), this.pick(RHYTHMS), this.pick(RHYTHMS)];
  }

  /** Plans to the end of the phrase and the return home: many paths tried, a good one kept. */
  think() {
    const from = this.chord ?? homeOf(this.key, this.color);
    const start = this.place;
    type Path = { chords: Chord[]; score: number };
    let paths: Path[] = [{ chords: [from], score: 0 }];
    const last = LENGTH - 1;
    for (let place = start + 1; place <= last; place++) {
      const grown: Path[] = [];
      for (const path of paths) {
        const now = path.chords[path.chords.length - 1];
        for (const move of movesFrom(now, this.key, this.color)) {
          const { chord, feel } = move;
          let score = path.score + Math.log(move.pull * (feel === 'reach' ? 0.15 + 1.6 * this.color : 1));
          const tension = feel === 'settle' ? 0.2 : feel === 'drift' ? 0.5 : 0.85;
          score -= 3 * (ARC[place] - tension) ** 2;
          path.chords.slice(-4).forEach((before) => { if (before.root === chord.root) score -= 1.1; });
          if (path.chords.some((before) => before.same(chord))) score -= 0.8;
          if (chord.root === this.key.tonic) score -= place >= last - 1 ? 5 : 0.8;
          if (place === last) {
            const way = movesFrom(chord, this.key, this.color).find((next) => next.chord.root === this.key.tonic && next.chord.bass === next.chord.root);
            score += way ? 1.6 * Math.log(way.pull) : -6;
          }
          // A little chance, so that no two phrases are alike.
          score -= 0.55 * Math.log(-Math.log(this.random() * 0.998 + 0.001));
          grown.push({ chords: [...path.chords, chord], score });
        }
      }
      grown.sort((a, b) => b.score - a.score);
      paths = grown.slice(0, 40);
    }
    this.plan = paths[0].chords.slice(1).map((chord) => ({ chord, key: this.key }));

    let key = this.key;
    if (this.roams && this.color >= 0.3 && this.plan.length >= 4 && this.phrases % 2 === 0) key = this.turnTo();
    // Home again, now and then on its third or by a side door.
    const home = homeOf(key, this.color);
    const soft = this.random() < 0.18 && key.mode === 'major';
    this.plan.push({ chord: soft ? new MakeChord(home.root, home.type, home.root + 4) : home, key });
  }

  /** Rewrites the end of the plan so that it comes to rest in another key, and says which. */
  private turnTo(): Key {
    const { tonic, mode } = this.key;
    const ways: [number, Key['mode']][] = mode === 'major'
      ? [[3, 'major'], [8, 'major'], [5, 'major'], [9, 'minor'], [2, 'minor'], [10, 'major'], [4, 'minor']]
      : [[3, 'major'], [8, 'major'], [5, 'minor'], [10, 'major'], [0, 'major']];
    const pivot = this.plan[this.plan.length - 3].chord;
    let best: { key: Key; two: Chord; five: Chord } | null = null;
    let most = -1;
    for (const [up, to] of ways) {
      const key: Key = { tonic: wrap(tonic + up), mode: to };
      // Not into keys of five sharps or more, where every other name is a tangle to read.
      if ([6, 11].includes(wrap(key.tonic + (to === 'minor' ? 3 : 0)))) continue;
      // The way in: the second step of the new key, then its fifth.
      const from = movesFrom(homeOf(key, this.color), key, this.color).find((move) => wrap(move.chord.root - key.tonic) === 2)?.chord;
      const five = from && movesFrom(from, key, this.color).find((move) => move.feel === 'drift' && wrap(move.chord.root - key.tonic) === 7)?.chord;
      if (!from || !five || from.root === pivot.root) continue;
      const shared = from.pitchClasses.filter((pitch) => pivot.pitchClasses.includes(pitch)).length + 0.9 * this.random();
      if (shared > most) { most = shared; best = { key, two: from, five }; }
    }
    if (!best) return this.key;
    const { key, two, five } = best;
    this.plan.splice(-2, 2, { chord: two, key }, { chord: five, key });
    this.plan[this.plan.length - 3] = { chord: pivot, key };
    return key;
  }

  /**
   * Plays one bar of a chord from `at`. With `by` a person, it answers at once
   * and a little louder. The same chord again keeps its long notes.
   */
  bar(chord: Chord, at: number, { by = 'itself', notes }: { by?: 'itself' | 'hand'; notes?: number[] } = {}): Bar {
    const band = BANDS[this.sound];
    const again = !notes && !!this.chord?.same(chord) && this.notes.length === VOICES;
    const loud = LOUD[this.place] * (by === 'hand' ? 1.12 : 1);
    const beat = 60 / (58 + 16 * this.motion) * (by === 'hand' ? 1 : PACE[this.place]);
    const seconds = 4 * beat;
    const events: SynthEvent[] = [];
    const human = () => this.near(0.012 + 0.006 * (1 - this.motion));

    this.bass = again ? this.bass! : bassFor(chord, this.bass);
    if (!again) {
      this.notes = notes ?? voice(chord, { from: this.notes, centre: this.centre, bass: this.bass });
      this.chord = chord;
    }
    const { notes: voicing, bass } = this;

    // Let the last chord go as this one comes, like a pedal changed late.
    if (!again || band.chord) {
      for (const id of this.ringing) events.push({ at: at + 0.05, do: 'off', id, seconds: again ? 0.5 : 0.22 });
      this.ringing = [];
    }

    // The held voices slide, one after another, each from where it is.
    if (this.padVoice !== band.pad) {
      this.hush(at, 0.5, events);
      this.padVoice = band.pad;
    }
    if (!this.pads.length) this.pads = voicing.map(() => ++this.lastId);
    voicing.forEach((midi, i) => {
      const wait = by === 'hand' ? 0.012 * i : 0.03 * i + 0.02 * this.random();
      events.push({
        at: at + wait, do: 'on', id: this.pads[i], voice: band.pad, midi,
        velocity: band.padVelocity * loud * (i === VOICES - 1 ? 1.08 : 1), pan: (i - 2) * 0.32,
        glide: by === 'hand' ? 0.11 : 0.2,
      });
    });

    // The chord itself, rolled from the bottom; the calmer the wider.
    if (band.chord) {
      const roll = (0.045 - 0.028 * this.motion) * (by === 'hand' ? 0.6 : 1);
      voicing.forEach((midi, i) => {
        this.strike(events, at + roll * i + (i ? this.random() * 0.008 : 0), band.chord!, midi, (0.5 + 0.05 * (i === VOICES - 1 ? 1 : 0)) * loud * (again ? 0.8 : 1), (i - 2) * 0.22);
      });
    }

    // Running notes: more of them wake as motion grows.
    const ladder = [...voicing];
    for (const midi of voicing.slice(1)) if (midi + 12 <= 88 && !ladder.includes(midi + 12)) ladder.push(midi + 12);
    ladder.sort((a, b) => a - b);
    for (let slot = band.chord ? 1 : 0; slot < 16; slot++) {
      const midi = ladder[Math.min(this.shape[slot], ladder.length - 1)];
      const stress = slot % 8 === 0 ? 0.1 : slot % 4 === 0 ? 0.05 : slot % 2 ? -0.05 : 0;
      this.strike(events, at + slot * beat / 4 + human() + 0.008, band.runs, midi, (band.runsVelocity + stress + this.near(0.07)) * loud, Math.max(-0.7, Math.min(0.7, (midi - 68) / 26)), { wake: WAKES[slot] });
    }

    // The bass, and with more motion a second note that leads on.
    if (this.bassId !== null) events.push({ at: at + 0.02, do: 'off', id: this.bassId, seconds: 0.07 });
    this.bassId = null;
    const low = (when: number, midi: number, velocity: number) => {
      if (this.bassId !== null) events.push({ at: when, do: 'off', id: this.bassId, seconds: 0.05 });
      this.bassId = ++this.lastId;
      events.push({ at: when, do: 'on', id: this.bassId, voice: 'bass', midi, velocity: velocity * loud, part: 'bass' });
    };
    low(at + Math.max(0, human()), bass, 0.6 + this.near(0.06));
    if (this.motion > 0.3 && by === 'itself' && this.random() < 0.35 + 0.5 * this.motion) {
      const fifth = [bass + 7, bass - 5, bass + 12].filter((midi) => midi >= 30 && midi <= 50 && chord.pitchClasses.includes(wrap(midi)));
      if (fifth.length) low(at + (this.random() < 0.6 ? 2.5 : 3) * beat + human(), this.pick(fifth), 0.42 + this.near(0.06));
    }

    this.sing(events, chord, at, beat, loud, by);
    events.sort((a, b) => a.at - b.at);
    return { chord, key: this.key, notes: voicing, bass, at, seconds, events };
  }

  private strike(events: SynthEvent[], at: number, name: VoiceName, midi: number, velocity: number, pan: number, more: { wake?: number; part?: 'tune' } = {}) {
    const id = ++this.lastId;
    events.push({ at, do: 'on', id, voice: name, midi, velocity: Math.max(0.08, Math.min(1, velocity)), pan, ...more });
    this.ringing.push(id);
  }

  /** The tune: short ideas that come back, moving mostly by step and landing on notes of the chord. */
  private sing(events: SynthEvent[], chord: Chord, at: number, beat: number, loud: number, by: 'itself' | 'hand') {
    const band = BANDS[this.sound];
    const part = this.form[this.place];
    if (this.tuneId !== null) {
      events.push({ at: at + (part === '.' ? 0.5 * beat : 0.02), do: 'off', id: this.tuneId, seconds: 0.16 });
      this.tuneId = null;
    }
    if (part === '.' || by === 'hand') return;
    const idea = part === 'l' ? RHYTHMS[3] : this.ideas['abc'.indexOf(part)];
    const scale = chord.scale;
    const colours = chord.data.intervals.filter((interval) => interval % 12 !== 0).map((interval) => wrap(chord.root + interval));
    const low = 69;
    const high = 86;
    const peak = 74 + 8 * Math.sin(Math.PI * (this.place + 0.5) / LENGTH);
    let previous = this.tuneAt;
    const id = ++this.lastId;
    const smooth = band.tune === 'breath' || band.tune === 'strings';
    let end = at;
    idea.forEach(([start, length], i) => {
      const long = length >= 1.5 || i === idea.length - 1;
      let best = previous;
      let least = Infinity;
      for (let midi = low; midi <= high; midi++) {
        const pitch = wrap(midi);
        if (!scale.includes(pitch)) continue;
        // Nothing a semitone off a held voice: that is a sour note, not a colour.
        const sour = this.notes.some((note) => Math.abs(midi - note) === 1 || Math.abs(midi - note) === 13);
        const step = Math.abs(midi - previous);
        let cost = 0.5 * Math.abs(step - 1.8) + (step === 0 ? 1.6 : 0) + (step > 7 ? 3 : 0) + 0.16 * Math.abs(midi - peak);
        if (long && !colours.includes(pitch)) cost += 3;
        if (sour) cost += long ? 9 : 2.5;
        cost += 1.3 * this.random();
        if (cost < least) { least = cost; best = midi; }
      }
      previous = best;
      const when = at + start * beat + this.near(0.018) + 0.01;
      const velocity = (band.tuneVelocity + (long ? 0.05 : 0) + this.near(0.06)) * loud;
      if (smooth) events.push({ at: when, do: 'on', id, voice: band.tune, midi: best, velocity, pan: 0.12, glide: 0.07, part: 'tune' });
      else this.strike(events, when, band.tune, best, velocity, 0.12, { part: 'tune' });
      end = when + length * beat * (long ? 0.96 : 1);
    });
    this.tuneAt = previous;
    if (smooth) {
      // Runs on to the next bar if it is still sounding then.
      if (end < at + 3.9 * beat) events.push({ at: end, do: 'off', id, seconds: 0.18 });
      else this.tuneId = id;
    }
  }

  private hush(at: number, seconds: number, events: SynthEvent[]) {
    for (const id of this.pads) events.push({ at, do: 'off', id, seconds });
    this.pads = [];
  }

  /** Lets everything ring out from `at`. */
  rest(at: number, seconds = 0.7): SynthEvent[] {
    const events: SynthEvent[] = [];
    this.hush(at, seconds, events);
    for (const id of [...this.ringing, this.bassId, this.tuneId]) if (id !== null) events.push({ at, do: 'off', id, seconds });
    this.ringing = [];
    this.bassId = this.tuneId = null;
    return events;
  }

  /** Forgets the chord, so that the next start is from home. */
  reset() {
    this.chord = null;
    this.notes = [];
    this.bass = null;
    this.plan = [];
    this.place = 0;
    this.looped = -1;
  }

  /** The sound that a finger on the piano makes. */
  get touch(): VoiceName { return this.sound; }

  /** Moves one voice of the chord that sounds to another note. */
  move(index: number, midi: number, at: number): SynthEvent[] {
    this.notes[index] = midi;
    const band = BANDS[this.sound];
    const events: SynthEvent[] = [];
    if (this.pads[index] !== undefined) {
      events.push({ at, do: 'on', id: this.pads[index], voice: band.pad, midi, velocity: Math.max(0.3, band.padVelocity), glide: 0.09 });
    }
    if (band.chord) this.strike(events, at, band.chord, midi, 0.42, (index - 2) * 0.22);
    // Voices stay in order from low to high, each with its own thread of sound.
    const order = this.notes.map((note, i) => [note, this.pads[i]] as const).sort((a, b) => a[0] - b[0]);
    this.notes = order.map(([note]) => note);
    if (this.pads.length) this.pads = order.map(([, id]) => id);
    return events;
  }

  /** Turns the chord over: its lowest voice goes to the top, or its highest to the bottom. */
  invert(direction: 1 | -1, at: number): SynthEvent[] {
    if (!this.chord || this.notes.length !== VOICES) return [];
    const next = turn(this.notes, this.chord, direction);
    if (next[0] < 43 || next[VOICES - 1] > 91) return [];
    const ids = [...this.pads];
    if (ids.length) { if (direction > 0) ids.push(ids.shift()!); else ids.unshift(ids.pop()!); }
    const changed = direction > 0 ? VOICES - 1 : 0;
    this.pads = ids;
    this.notes = next;
    this.centre = Math.max(55, Math.min(76, next.reduce((sum, note) => sum + note, 0) / VOICES));
    return this.move(changed, next[changed], at);
  }

  /** Takes a chord that someone played by hand as the one to go on from. */
  adopt(chord: Chord, notes: number[]) {
    this.chord = chord;
    this.notes = [...notes];
    this.plan = [];
  }
}
