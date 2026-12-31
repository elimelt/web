import { Audio } from './audio.js';
import { Chord, detect, FEELS, homeOf, type Key, keyName, type Mode, type Move, movesFrom, shadesOf, wrap } from './harmony.js';
import { Piano } from './piano.js';
import { type Bar, Player, type Sound } from './player.js';
import { drawStaff } from './staff.js';
import { Threads } from './threads.js';
import { bassFor, voice } from './voicing.js';

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};

// ---- What the page remembers

const TRAIL = 'voiceLeadingSynth_chordHistory';
const SETTINGS = 'voiceLeadingSynth_settings';
const SHOWN = 8;

interface Step { chord: Chord; key: Key }
const C_MAJOR: Key = { tonic: 0, mode: 'major' };

function recall<T>(name: string, otherwise: T): T {
  try { return JSON.parse(localStorage.getItem(name)!) ?? otherwise; } catch { return otherwise; }
}
function keep(name: string, value: unknown) {
  try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* Private windows may refuse. */ }
}

const trail: Step[] = [];
const savedTrail = recall<{ root: number; quality?: string; bass?: number; key?: Key }[]>(TRAIL, []);
if (Array.isArray(savedTrail)) {
  for (const { root, quality, bass, key } of savedTrail) {
    if (Number.isInteger(root)) trail.push({ chord: new Chord(root, quality ?? '', bass ?? root), key: key ?? C_MAJOR });
  }
}

const player = new Player();
const settings = { sound: 'keys' as Sound, motion: 45, color: 60, transpose: 0, key: '', bass: true, tune: true, ...recall(SETTINGS, {}) };
const save = () => keep(SETTINGS, settings);

// ---- The band

const audio = new Audio();
const threads = new Threads($<HTMLCanvasElement>('threads'));
audio.onSounding = (at, sounding) => threads.hear(at, sounding);

type State = 'idle' | 'playing' | 'hand';
let state: State = 'idle';
let timer = 0;
let shown: Bar | null = null;
let showing: number[] = [];
let ending = 0;
let holding = 0;
let moves: Move[] = [];
let arrival = '';

const problem = $<HTMLElement>('problem');
async function begin() {
  try {
    await audio.start();
    problem.hidden = true;
    return true;
  } catch {
    problem.textContent = 'This browser could not start the sound. A newer version of it should.';
    problem.hidden = false;
    return false;
  }
}

/** Puts a bar on the clock, and on the page when it is heard. */
function perform(bar: Bar) {
  audio.play(bar.events);
  ending = bar.at + bar.seconds;
  const wait = Math.max(0, (bar.at + audio.delay - audio.now) * 1000);
  showing = [...showing.slice(-3), window.setTimeout(() => show(bar), wait)];
}

/** Drops what was going to happen after `at`. */
function cut(at: number) {
  audio.tell({ forget: at });
  showing.forEach(clearTimeout);
  showing = [];
}

/** Keeps the next bar ready. Bars are laid down whole, so a busy page cannot make them stumble. */
function follow() {
  clearTimeout(timer);
  if (state === 'idle') return;
  const ahead = document.hidden ? 2.5 : 0.5;
  if (audio.now > ending - ahead) {
    if (state === 'playing') perform(player.bar(player.advance(), Math.max(ending, audio.now + 0.02)));
    else if (holding) perform(player.bar(player.chord!, Math.max(ending, audio.now + 0.02), { by: 'hand' }));
    else {
      audio.play(player.rest(ending, 1.1));
      setState('idle');
      return;
    }
  }
  timer = window.setTimeout(follow, 40);
}

const startButton = $<HTMLButtonElement>('start-btn');
function setState(next: State) {
  state = next;
  const playing = state === 'playing';
  startButton.textContent = playing ? 'Stop' : 'Play';
  startButton.classList.toggle('playing', playing);
  // A screen reader names the chords someone picks, and does not talk over a whole piece.
  nameEl.setAttribute('aria-live', playing ? 'off' : 'polite');
  document.querySelector('.synth')!.classList.toggle('sounding', state !== 'idle');
}

async function toggle() {
  if (state === 'playing') {
    const at = audio.now + 0.01;
    cut(at);
    audio.play(player.rest(at, 0.9));
    setState('idle');
    renderNext();
    return;
  }
  setState('playing');
  if (!(await begin())) { setState('idle'); return; }
  // Stop may have been pressed while the sound was loading.
  if ((state as State) !== 'playing') return;
  cut(audio.now);
  perform(player.bar(player.advance(), audio.now + 0.06));
  follow();
}

/** Someone picked a chord: it sounds now, and the piece goes on from it. */
async function go(chord: Chord, key = player.key) {
  const started = begin();
  player.key = key;
  player.steer(chord);
  if (state === 'idle') setState('hand');
  if (!(await started)) { setState('idle'); return; }
  const at = audio.now + 0.012;
  cut(at);
  perform(player.bar(chord, at, { by: 'hand' }));
  follow();
}

// ---- What the page shows

const nameEl = $<HTMLElement>('chord-name');
const wordsEl = $<HTMLElement>('chord-words');
const nextEl = $<HTMLElement>('next');
const shadesEl = $<HTMLElement>('shades');
const trailEl = $<HTMLElement>('trail');
const staffEl = $<SVGSVGElement>('staff');
const named = (chord: Chord, key = player.key) => chord.name(settings.transpose, key);

/** The voices' way from one chord to the next, small enough for a button. */
function glyph(from: number[], to: number[]) {
  const all = [...from, ...to];
  const low = Math.min(...all);
  const scale = 26 / Math.max(14, Math.max(...all) - low);
  const y = (midi: number) => (29 - (midi - low) * scale).toFixed(1);
  const lines = to.map((midi, i) => `<path${midi === from[i] ? '' : ' class="moves"'} d="M1 ${y(from[i])}H12C24 ${y(from[i])} 22 ${y(midi)} 34 ${y(midi)}H45"/>`);
  return `<svg viewBox="0 0 46 32" aria-hidden="true">${lines.join('')}</svg>`;
}

function show(bar: Bar) {
  if (!shown?.chord.same(bar.chord)) arrival = moves.find((move) => move.chord.same(bar.chord))?.words ?? '';
  shown = bar;
  player.key = bar.key;
  threads.mark(bar.at, named(bar.chord, bar.key), [bar.bass, ...bar.notes].map((pitch) => ({ pitch, name: bar.chord.spellNote(wrap(pitch), settings.transpose, bar.key) })));
  if (!player.loop) {
    const last = trail[trail.length - 1];
    if (!last?.chord.same(bar.chord)) {
      trail.push({ chord: bar.chord, key: bar.key });
      if (trail.length > 200) trail.shift();
      keep(TRAIL, trail.map(({ chord, key }) => ({ root: chord.root, quality: chord.type, bass: chord.bass, key })));
    }
  }
  render();
}

/** Everything that follows from the chord that sounds. */
function render() {
  const chord = shown?.chord ?? null;
  const notes = shown ? shown.notes : [];
  // Before anything sounds, the chord it would start from.
  nameEl.textContent = named(chord ?? homeOf(player.key, player.color));
  nameEl.classList.toggle('waiting', !chord);
  wordsEl.textContent = [chord ? arrival : 'starts here', `in ${keyName(player.key, settings.transpose)}`].filter(Boolean).join(', ');
  piano.show('active', notes);
  showFits();
  drawStaff(staffEl, chord, shown ? [shown.bass, ...notes] : [], settings.transpose, player.key);
  renderNext();
  renderTrail();
}

function renderNext() {
  const chord = shown?.chord ?? player.chord ?? homeOf(player.key, player.color);
  moves = movesFrom(chord, player.key, player.color);
  if (state === 'playing' && !player.plan.length && !player.loop) player.think();
  const coming = state === 'playing' && !player.loop ? player.plan[0]?.chord : null;
  const from = shown?.notes.length === 5 ? shown.notes : voice(chord);
  const focused = document.activeElement?.closest<HTMLElement>('.move')?.dataset.at;

  nextEl.replaceChildren(...FEELS.map((feel) => {
    const group = make('div', `feel ${feel}`);
    group.append(make('h2', '', { settle: 'Settle', drift: 'Drift', reach: 'Reach' }[feel]));
    moves.forEach((move, i) => {
      if (move.feel !== feel) return;
      const button = make('button', 'move');
      button.type = 'button';
      button.dataset.at = String(i);
      button.title = `${move.numeral} in ${keyName(player.key, settings.transpose)}`;
      if (coming?.same(move.chord)) button.classList.add('coming');
      const label = make('span', 'name', named(move.chord));
      const words = make('span', 'words', move.words);
      const key = make('kbd', '', String(i + 1));
      key.setAttribute('aria-hidden', 'true');
      button.append(label, words, key);
      button.insertAdjacentHTML('beforeend', glyph(from, voice(move.chord, { from, bass: bassFor(move.chord, shown?.bass) })));
      group.append(button);
    });
    return group;
  }));
  if (focused) nextEl.querySelector<HTMLElement>(`[data-at="${focused}"]`)?.focus();

  shadesEl.replaceChildren(make('span', 'label', 'Same root'), ...shadesOf(chord).map((shade) => {
    const button = make('button', 'shade', named(shade));
    button.type = 'button';
    button.setAttribute('aria-pressed', String(shade.same(chord)));
    button.addEventListener('click', () => void go(shade));
    return button;
  }));
}

function renderTrail() {
  const steps = trail.slice(-SHOWN);
  trailEl.replaceChildren(...steps.map(({ chord, key }) => {
    const button = make('button', 'step', chord.name(settings.transpose, key));
    button.type = 'button';
    if (shown?.chord.same(chord)) button.classList.add('now');
    button.addEventListener('click', () => void go(chord, key));
    return button;
  }));
  if (!steps.length) trailEl.append(make('p', '', 'Nothing yet.'));
  loopButton.disabled = steps.length < 2;
  loopButton.setAttribute('aria-pressed', String(!!player.loop));
  loopButton.textContent = player.loop ? 'Looping these' : 'Loop these';
  clearButton.disabled = !steps.length;
}

// A press on a chord sounds at once; holding it holds the chord.
// A mouse or pen plays on the way down. Touch waits for the tap, which may be a scroll until then.
let pressed: number | null = null;
let already = false;
nextEl.addEventListener('pointerdown', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('.move');
  if (!button || event.button || event.pointerType === 'touch') return;
  pressed = event.pointerId;
  already = true;
  holding++;
  void go(moves[Number(button.dataset.at)].chord);
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  addEventListener(type, (event) => {
    if (event.pointerId !== pressed) return;
    pressed = null;
    holding = 0;
    // The click that belongs to this press comes first.
    setTimeout(() => { already = false; });
  });
}
nextEl.addEventListener('click', (event) => {
  if (already) return;
  const button = (event.target as Element).closest<HTMLElement>('.move');
  if (button) void go(moves[Number(button.dataset.at)].chord);
});
startButton.addEventListener('click', () => void toggle());

const loopButton = $<HTMLButtonElement>('loop');
loopButton.addEventListener('click', () => {
  player.loop = player.loop ? null : trail.slice(-SHOWN);
  if (player.loop) player.steer(shown?.chord ?? player.loop[player.loop.length - 1].chord);
  else player.rethink();
  renderNext();
  renderTrail();
  if (player.loop && state !== 'playing') void toggle();
});
const clearButton = $<HTMLButtonElement>('clear');
clearButton.addEventListener('click', () => {
  if (state === 'playing') void toggle();
  player.loop = null;
  player.reset();
  player.key = chosenKey() ?? C_MAJOR;
  trail.length = 0;
  keep(TRAIL, []);
  shown = null;
  render();
});

// ---- The piano, and hands on it

const TOUCH = 1e6;
const pressedKeys = new Map<number, number>();
const played = new Set<number>();

function noteOn(midi: number, velocity: number) {
  void begin();
  if (pressedKeys.has(midi)) return;
  const id = TOUCH + 1000 * (performance.now() | 0) + midi;
  pressedKeys.set(midi, id);
  audio.play([{ at: 0, do: 'on', id, voice: player.touch, midi, velocity, pan: Math.max(-0.5, Math.min(0.5, (midi - 66) / 40)) }]);
  played.add(midi);
  piano.show('playing', played);
  handChord();
}
function noteOff(midi: number) {
  const id = pressedKeys.get(midi);
  if (id === undefined) return;
  pressedKeys.delete(midi);
  // Released notes ring on a little, as with a half-held pedal.
  audio.play([{ at: 0, do: 'off', id, seconds: 0.32 }]);
  played.delete(midi);
  piano.show('playing', played);
}

/** Three or more notes held by hand make a chord, and the page goes on from it. */
function handChord() {
  if (state === 'playing' || played.size < 3) return;
  const notes = [...played].sort((a, b) => a - b);
  const chord = detect(notes);
  if (!chord || shown?.chord.same(chord)) return;
  const from = voice(chord, { from: player.notes });
  player.adopt(chord, from);
  show({ chord, key: player.key, notes: from, bass: bassFor(chord), at: audio.now, seconds: 0, events: [] });
  drawStaff(staffEl, chord, notes, settings.transpose, player.key);
  piano.show('active', []);
}

const fitting = () => (shown?.chord ?? homeOf(player.key, player.color)).scale;
const piano = new Piano($<HTMLElement>('piano'), {
  down: noteOn,
  up: noteOff,
  fits: (midi) => fitting().includes(wrap(midi)),
  holds: (midi) => state !== 'idle' && !!shown?.notes.includes(midi),
  drag(from, to) {
    const index = player.notes.indexOf(from);
    if (index < 0 || player.notes.includes(to)) return false;
    audio.play(player.move(index, to, 0));
    moved();
    return true;
  },
  dropped() { if (state === 'playing') player.rethink(); },
});
const leftButton = $<HTMLButtonElement>('keyboard-left');
const rightButton = $<HTMLButtonElement>('keyboard-right');
piano.onBuild = () => {
  leftButton.disabled = piano.atStart;
  rightButton.disabled = piano.atEnd;
  piano.show('active', shown?.notes ?? []);
  piano.show('playing', played);
  showFits();
};
leftButton.addEventListener('click', () => piano.shift(-1));
rightButton.addEventListener('click', () => piano.shift(1));

function showFits() {
  const scale = fitting();
  const fits: number[] = [];
  for (let midi = piano.low; midi <= piano.high; midi++) if (scale.includes(wrap(midi))) fits.push(midi);
  piano.show('fit', shown ? fits : []);
}

/** The voicing changed under someone's hand: name what it is now. */
function moved() {
  if (!shown) return;
  const notes = [...player.notes];
  const found = detect([shown.bass, ...notes]);
  if (found && !found.same(shown.chord)) { player.adopt(found, notes); arrival = ''; }
  shown = { ...shown, notes, chord: found ?? shown.chord };
  render();
  if (!found) {
    nameEl.textContent = [...new Set(notes.map((midi) => shown!.chord.spellNote(wrap(midi), settings.transpose, player.key)))].join(' ');
    wordsEl.textContent = 'no name for this one';
  }
}
for (const [id, direction] of [['voicing-down', -1], ['voicing-up', 1]] as const) {
  $<HTMLButtonElement>(id).addEventListener('click', () => {
    if (!shown) return;
    if (state === 'idle') {
      player.notes = [...shown.notes];
      player.chord = shown.chord;
      player.invert(direction, 0);
      void go(shown.chord);
      return;
    }
    audio.play(player.invert(direction, 0));
    moved();
  });
}

// ---- Computer keys and MIDI

const ROW = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
const typed = new Map<string, number>();
addEventListener('keydown', (event) => {
  const target = event.target as Element;
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || target.matches('select, textarea, input:not([type=range], [type=radio], [type=checkbox])')) return;
  if (event.code === 'Space') {
    // Someone moving through the page by keyboard presses what is focused.
    if (target.matches(':is(a, button, input, select):focus-visible')) return;
    event.preventDefault();
    void toggle();
  } else if (/^(Digit|Numpad)[1-9]$/.test(event.code)) {
    holding++;
    typed.set(event.code, -1);
    void go(moves[Number(event.code.slice(-1)) - 1].chord);
  } else if (ROW.includes(event.code)) {
    const scale = fitting();
    let midi = 64;
    for (let left = ROW.indexOf(event.code) + 1; left; ) if (scale.includes(wrap(++midi))) left--;
    typed.set(event.code, midi);
    noteOn(midi, 0.55);
  }
});
addEventListener('keyup', (event) => {
  // Some browsers would also press the button that was clicked last.
  if (event.code === 'Space' && !(event.target as Element).matches(':is(a, button, input, select):focus-visible')) event.preventDefault();
  const midi = typed.get(event.code);
  if (midi === undefined) return;
  typed.delete(event.code);
  if (midi === -1) holding = Math.max(0, holding - 1);
  else noteOff(midi);
});
addEventListener('blur', () => {
  holding = 0;
  typed.clear();
  [...pressedKeys.keys()].forEach(noteOff);
});

const midiButton = $<HTMLButtonElement>('midi');
async function connectMidi() {
  try {
    const access = await navigator.requestMIDIAccess();
    const listen = () => {
      let inputs = 0;
      for (const input of access.inputs.values()) {
        inputs++;
        input.onmidimessage = ({ data }) => {
          const [status, note, velocity] = data!;
          if ((status & 0xf0) === 0x90 && velocity) noteOn(note, 0.12 + 0.88 * velocity / 127);
          else if ((status & 0xe0) === 0x80) noteOff(note);
        };
      }
      midiButton.textContent = inputs ? 'MIDI keyboard connected' : 'No MIDI keyboard found';
    };
    listen();
    access.onstatechange = listen;
  } catch {
    midiButton.textContent = 'MIDI is blocked in this browser';
  }
}
if ('requestMIDIAccess' in navigator) {
  midiButton.hidden = false;
  midiButton.addEventListener('click', () => void connectMidi());
  // Browsers ask before a page may use MIDI. Where someone has said yes before, connect without a press.
  navigator.permissions?.query({ name: 'midi' as PermissionName }).then(({ state: allowed }) => { if (allowed === 'granted') void connectMidi(); }, () => {});
}

// ---- Controls

for (const input of document.querySelectorAll<HTMLInputElement>('[name="sound"]')) {
  if (input.value === settings.sound) { input.checked = true; player.sound = settings.sound; }
  input.addEventListener('change', () => {
    settings.sound = player.sound = input.value as Sound;
    save();
    // Heard at once: the chord again in the new sound.
    void go(player.chord ?? homeOf(player.key, player.color));
  });
}

const motion = $<HTMLInputElement>('motion');
const color = $<HTMLInputElement>('color');
const useMotion = () => {
  player.motion = settings.motion / 100;
  audio.tell({ motion: player.motion });
};
motion.value = String(settings.motion);
motion.addEventListener('input', () => { settings.motion = Number(motion.value); useMotion(); });
color.value = String(settings.color);
player.color = settings.color / 100;
color.addEventListener('input', () => {
  settings.color = Number(color.value);
  player.color = settings.color / 100;
  player.rethink();
  if (shown) renderNext(); else render();
});
for (const slider of [motion, color]) slider.addEventListener('change', save);

const keySelect = $<HTMLSelectElement>('key-select');
const chosenKey = (): Key | null => {
  const [tonic, mode] = settings.key.split(' ');
  return mode ? { tonic: Number(tonic), mode: mode as Mode } : null;
};
function listKeys() {
  const option = (value: string, text: string) => new Option(text, value, false, value === settings.key);
  const group = (label: string, mode: Mode) => {
    const list = document.createElement('optgroup');
    list.label = label;
    for (let tonic = 0; tonic < 12; tonic++) list.append(option(`${tonic} ${mode}`, keyName({ tonic, mode }, settings.transpose)));
    return list;
  };
  keySelect.replaceChildren(option('', 'Free to move'), group('Major', 'major'), group('Minor', 'minor'));
}
function useKey() {
  const key = chosenKey();
  player.roams = !key;
  if (key) player.key = key;
  player.rethink();
}
keySelect.addEventListener('change', () => {
  settings.key = keySelect.value;
  save();
  useKey();
  if (chosenKey() && state !== 'idle') void go(homeOf(player.key, player.color));
  else if (chosenKey()) { shown = null; player.reset(); render(); } else renderNext();
});

const transpose = $<HTMLSelectElement>('transpose-select');
transpose.value = String(settings.transpose);
transpose.addEventListener('change', () => {
  settings.transpose = Number(transpose.value);
  save();
  listKeys();
  render();
});

for (const part of ['bass', 'tune'] as const) {
  const box = $<HTMLInputElement>(`${part}-toggle`);
  box.checked = settings[part];
  if (!settings[part]) audio.tell({ silence: part, silent: true });
  box.addEventListener('change', () => {
    settings[part] = box.checked;
    save();
    audio.tell({ silence: part, silent: !box.checked });
  });
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) audio.wake(); follow(); });
addEventListener('pointerup', () => audio.wake());

// ---- The first look

useMotion();
useKey();
listKeys();
piano.onBuild();
render();
{
  const sketch = new Player();
  sketch.key = player.key;
  let notes = voice(homeOf(sketch.key, sketch.color));
  sketch.chord = homeOf(sketch.key, sketch.color);
  sketch.think();
  threads.preview([notes, ...sketch.plan.slice(0, 7).map(({ chord }) => (notes = voice(chord, { from: notes })))]);
}
