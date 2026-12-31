import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chord, CHORD_TYPES, detect, homeOf, type Key, type Mode, movesFrom, shadesOf, wrap } from '../frontend/music/harmony.js';
import { Player, type Sound } from '../frontend/music/player.js';
import { Engine } from '../frontend/music/synth/engine.js';
import { seedNoise } from '../frontend/music/synth/voices.js';
import { harshness, turn, voice } from '../frontend/music/voicing.js';

const RATE = 48000;
const keys: Key[] = (['major', 'minor'] as Mode[]).flatMap((mode) => Array.from({ length: 12 }, (_, tonic) => ({ tonic, mode })));

/** The same numbers every time, so that a failure can be looked at again. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function render(engine: Engine, seconds: number, from = 0) {
  const left = new Float32Array(Math.ceil(seconds * RATE / 128) * 128);
  const right = new Float32Array(left.length);
  for (let i = 0; i < left.length; i += 128) engine.render(left.subarray(i, i + 128), right.subarray(i, i + 128), from + i / RATE, 128);
  return { left, right };
}
const loudness = (signal: Float32Array) => Math.sqrt(signal.reduce((sum, x) => sum + x * x, 0) / signal.length);

test('chords are named and spelled as a musician would write them', () => {
  assert.equal(new Chord(0, 'maj7').symbol, 'CΔ7');
  assert.equal(new Chord(0, 'maj9', 4).symbol, 'CΔ9/E');
  assert.equal(new Chord(0, 'm7').spellNote(3), 'E♭');
  assert.equal(new Chord(8, 'm9').name(0, { tonic: 4, mode: 'major' }), 'G♯m9');
  assert.equal(new Chord(11, '7').spellNote(3), 'D♯');
  assert.equal(new Chord(10, 'maj9').name(0, { tonic: 4, mode: 'minor' }), 'B♭Δ9');
  assert.equal(new Chord(6, '7').name(0, { tonic: 7, mode: 'major' }), 'F♯7');
  // A concert E♭ chord is written F for a tenor and C for an alto.
  assert.equal(new Chord(3, 'maj7').name(2), 'FΔ7');
  assert.equal(new Chord(3, 'maj7').name(9), 'CΔ7');
  for (const key of keys) for (const move of movesFrom(homeOf(key, 0.6), key, 0.6)) assert.doesNotMatch(move.chord.name(0, key), /[♯♭]{2}|undefined|NaN/);
});

test('notes played by hand are recognised as chords', () => {
  assert.equal(detect([60, 64, 67])?.symbol, 'C');
  assert.equal(detect([57, 60, 64, 67])?.symbol, 'Am7');
  assert.equal(detect([50, 53, 57, 60, 64])?.symbol, 'Dm9');
  assert.equal(detect([43, 53, 59, 64])?.symbol, 'G13');
  assert.equal(detect([60, 61, 62]), null);
});

test('every chord offers nine different ways on, three of each feel', () => {
  for (const key of keys) {
    for (const color of [0, 0.3, 0.6, 1]) {
      const queue = [homeOf(key, color)];
      const seen = new Set<string>();
      while (queue.length && seen.size < 40) {
        const chord = queue.shift()!;
        if (seen.has(chord.symbol)) continue;
        seen.add(chord.symbol);
        const moves = movesFrom(chord, key, color);
        const where = `${chord.symbol} in ${key.tonic} ${key.mode} at ${color}: ${moves.map((move) => move.chord.symbol).join(' ')}`;
        assert.equal(moves.length, 9, where);
        assert.deepEqual(moves.map((move) => move.feel), ['settle', 'settle', 'settle', 'drift', 'drift', 'drift', 'reach', 'reach', 'reach'], where);
        assert.equal(new Set(moves.map((move) => move.chord.symbol)).size, 9, where);
        assert(!moves.some((move) => move.chord.same(chord)), where);
        queue.push(...moves.map((move) => move.chord));
      }
    }
  }
});

test('every kind of chord has a voicing that holds its character and stays clear', () => {
  for (const type of Object.keys(CHORD_TYPES)) {
    for (let root = 0; root < 12; root++) {
      const chord = new Chord(root, type);
      const notes = voice(chord);
      const classes = notes.map(wrap);
      assert.equal(notes.length, 5, chord.symbol);
      assert(notes.every((note, i) => !i || note > notes[i - 1]), chord.symbol);
      assert(notes.every((note) => chord.pitchClasses.includes(wrap(note))), chord.symbol);
      for (const interval of chord.data.intervals) if (!chord.data.spare.includes(interval)) assert(classes.includes(wrap(root + interval)), `${chord.symbol} lacks ${interval}`);
      assert(notes[1] - notes[0] >= 3 || notes[0] >= 55, `${chord.symbol} is muddy: ${notes}`);
      assert(harshness(notes) < 0.9, `${chord.symbol} is rough: ${notes}`);
      assert(shadesOf(chord).length >= 4);
    }
  }
});

test('turning a chord over moves one voice and keeps the chord', () => {
  const chord = new Chord(0, 'maj9');
  const notes = voice(chord);
  const up = turn(notes, chord, 1);
  assert.deepEqual(up.slice(0, 4), notes.slice(1));
  assert.deepEqual(new Set(up.map(wrap)), new Set(notes.map(wrap)));
});

test('left alone, it leads its voices smoothly, comes home, and the tune fits the chords', () => {
  let moved = 0;
  let voices = 0;
  let homes = 0;
  const phrases = 40;
  for (let seed = 1; seed <= 5; seed++) {
    const player = new Player(dice(seed));
    player.color = 0.2 + 0.15 * seed;
    player.motion = 0.2 * seed;
    let before: number[] | null = null;
    let at = 0;
    for (let i = 0; i < (phrases / 5) * 8; i++) {
      const bar = player.bar(player.advance(), at);
      if (i % 8 === 0 && bar.chord.root === bar.key.tonic) homes++;
      if (before) { bar.notes.forEach((note, v) => { moved += Math.abs(note - before![v]); }); voices += 5; }
      before = [...bar.notes];
      const scale = new Set(bar.chord.scale);
      for (const event of bar.events) {
        assert(Number.isFinite(event.at) && event.at >= at - 0.05, 'nothing is late');
        if (event.do !== 'on') continue;
        assert(event.velocity > 0 && event.velocity <= 1.3 && event.midi >= 28 && event.midi <= 96);
        if (event.part === 'tune') assert(scale.has(wrap(event.midi)), `${event.midi} over ${bar.chord.symbol}`);
      }
      at += bar.seconds;
    }
  }
  assert(moved / voices < 2, `a voice moves ${(moved / voices).toFixed(2)} semitones on average`);
  assert(homes >= phrases * 0.95, `${homes} of ${phrases} phrases start from home`);
});

test('it goes on from a chord that someone picks, and can go round a few', () => {
  const player = new Player(dice(3));
  player.bar(player.advance(), 0);
  const picked = player.moves()[7].chord;
  player.steer(picked);
  player.bar(picked, 4, { by: 'hand' });
  const next = player.advance();
  assert(movesFrom(picked, player.key, player.color).some((move) => move.chord.same(next)));

  const steps = [new Chord(2, 'm9'), new Chord(7, '13'), new Chord(0, 'maj9')].map((chord) => ({ chord, key: { tonic: 0, mode: 'major' as const } }));
  player.loop = steps;
  player.steer(steps[2].chord);
  const heard = Array.from({ length: 6 }, (_, i) => player.bar(player.advance(), 8 + 4 * i).chord.symbol);
  assert.deepEqual(heard, ['Dm9', 'G13', 'CΔ9', 'Dm9', 'G13', 'CΔ9']);
});

for (const sound of ['keys', 'strings', 'harp', 'breath'] as Sound[]) {
  test(`${sound}: clean, steady in level and quiet at the end`, () => {
    seedNoise(7);
    const player = new Player(dice(11));
    player.sound = sound;
    const engine = new Engine(RATE);
    engine.motion = player.motion = 0.8;
    let at = 0.05;
    for (let i = 0; i < 3; i++) {
      const bar = player.bar(player.advance(), at);
      engine.play(bar.events);
      at += bar.seconds;
    }
    engine.play(player.rest(at, 0.5));
    const { left, right } = render(engine, at + 9);
    const peak = left.reduce((most, x, i) => Math.max(most, Math.abs(x), Math.abs(right[i])), 0);
    assert(peak > 0.1 && peak < 0.96, `peak ${peak}`);
    assert(engine.limiter.least > 0.7, `turned down to ${engine.limiter.least}`);
    const playing = loudness(left.subarray(RATE, Math.floor(at * RATE)));
    assert(playing > 0.03 && playing < 0.25, `level ${playing}`);
    assert(loudness(left.subarray(-RATE / 4)) < playing / 1000, 'it dies away');
    assert.deepEqual(engine.list(), []);
  });
}

test('every instrument is in tune', () => {
  for (const name of ['keys', 'strings', 'harp', 'breath', 'bass'] as const) {
    for (const midi of name === 'bass' ? [31, 43] : [48, 60, 72, 84]) {
      seedNoise(3);
      const engine = new Engine(RATE);
      engine.play([{ at: 0, do: 'on', id: 1, voice: name, midi, velocity: 0.6 }]);
      const { left, right } = render(engine, 1.6);
      const from = Math.floor(0.4 * RATE);
      // How strongly the note answers at each pitch around the right one.
      const answer = (cents: number) => {
        const step = 2 * Math.PI * 440 * 2 ** ((midi - 69 + cents / 100) / 12) / RATE;
        let re = 0;
        let im = 0;
        for (let i = from; i < left.length; i++) {
          const x = (left[i] + right[i]) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i - from) / (left.length - from)));
          re += x * Math.cos(step * i);
          im += x * Math.sin(step * i);
        }
        return Math.hypot(re, im);
      };
      let best = 0;
      for (let cents = -40; cents <= 40; cents += 4) if (answer(cents) > answer(best)) best = cents;
      assert(Math.abs(best) <= (name === 'strings' ? 14 : 8), `${name} at ${midi} is ${best} cents out`);
    }
  }
});

test('silencing the bass stops it, and motion decides which running notes sound', () => {
  const engine = new Engine(RATE);
  engine.motion = 0.3;
  engine.play([
    { at: 0, do: 'on', id: 1, voice: 'bass', midi: 36, velocity: 0.6, part: 'bass' },
    { at: 0, do: 'on', id: 2, voice: 'keys', midi: 60, velocity: 0.5, wake: 0.2 },
    { at: 0, do: 'on', id: 3, voice: 'keys', midi: 64, velocity: 0.5, wake: 0.5 },
  ]);
  render(engine, 0.1);
  assert.deepEqual([engine.list()[0], engine.list()[4], engine.list().length], [1, 2, 8]);
  engine.silence('bass', true);
  render(engine, 2, 0.1);
  assert.equal(engine.list()[0], 2);
});
