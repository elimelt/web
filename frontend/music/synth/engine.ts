import { Hall, Limiter, Peak } from './room.js';
import { makeVoice, type Voice, type VoiceName } from './voices.js';

/** The parts of the band that can be silenced by themselves. */
export type Part = 'bass' | 'tune';

/** Something to do at a moment, in seconds on the audio clock. */
export type SynthEvent =
  /**
   * A note. When `id` still sounds it slides there over `glide` seconds instead.
   * One with `wake` sounds only while there is at least that much motion.
   */
  | { at: number; do: 'on'; id: number; voice: VoiceName; midi: number; velocity: number; pan?: number; glide?: number; wake?: number; part?: Part }
  | { at: number; do: 'off'; id: number; seconds: number };

/** What sounds now: id, which of `NAMES`, pitch and loudness, one note after another. */
export type Sounding = number[];

export const NAMES: VoiceName[] = ['keys', 'strings', 'harp', 'breath', 'bass'];
const MOST_VOICES = 30;

// How each instrument sits in the mix: how loud, and how much of it the hall hears.
const MIX: Record<VoiceName, { dry: number; hall: number }> = {
  keys: { dry: 0.4, hall: 0.21 },
  strings: { dry: 0.26, hall: 0.26 },
  harp: { dry: 0.26, hall: 0.21 },
  breath: { dry: 0.32, hall: 0.31 },
  bass: { dry: 0.44, hall: 0.03 },
};

class Bus {
  left: Float32Array;
  right: Float32Array;
  constructor(size: number) {
    this.left = new Float32Array(size);
    this.right = new Float32Array(size);
  }
}

/** The whole instrument: takes events, gives stereo sound. */
export class Engine {
  private queue: SynthEvent[] = [];
  private sounding: { id: number; name: VoiceName; part?: Part; voice: Voice }[] = [];
  private silent = new Set<Part>();
  /** How much motion there is now, 0 to 1. */
  motion = 1;
  private spare = new Map<VoiceName, Voice[]>(NAMES.map((name) => [name, []]));
  private buses: Record<VoiceName, Bus>;
  private hallLeft: Float32Array;
  private hallRight: Float32Array;
  private hall: Hall;
  readonly limiter: Limiter;
  private body: Record<string, [Peak[], Peak[]]>;
  private air: [Peak, Peak];
  private sway = 0;
  private master = 1;
  private masterTo = 1;
  private masterStep = 0;
  private slowLeft = 0;
  private slowRight = 0;

  private rate: number;

  constructor(rate: number, block = 128) {
    this.rate = rate;
    this.buses = Object.fromEntries(NAMES.map((name) => [name, new Bus(block)])) as Record<VoiceName, Bus>;
    this.hallLeft = new Float32Array(block);
    this.hallRight = new Float32Array(block);
    this.hall = new Hall(rate);
    this.limiter = new Limiter(rate);
    this.air = [new Peak(rate, 6800, 0.45, 4), new Peak(rate, 6800, 0.45, 4)];
    // Wood: where each instrument's body rings and where it does not.
    const both = (bands: [number, number, number][]): [Peak[], Peak[]] =>
      [0, 1].map(() => bands.map(([frequency, width, decibels]) => new Peak(rate, frequency, width, decibels))) as [Peak[], Peak[]];
    this.body = {
      strings: both([[290, 1.4, 3.5], [470, 1.6, 2.5], [1250, 0.9, -4], [2700, 1.1, 2.5]]),
      harp: both([[210, 1.1, 3.5], [430, 1.3, 2], [2400, 0.8, -3]]),
      keys: both([[230, 0.8, 2], [1900, 0.8, -1.5]]),
      breath: both([[700, 0.8, 1.5], [3200, 0.8, -2.5]]),
    };
  }

  /** Adds events. They may come in any order and for any time to come. */
  play(events: SynthEvent[]) {
    this.queue.push(...events);
    this.queue.sort((a, b) => a.at - b.at);
  }

  /** Forgets what has not happened yet from `at` on. */
  forget(at: number) {
    this.queue = this.queue.filter((event) => event.at < at || event.do === 'off');
  }

  /** Turns everything up or down over `seconds`. */
  fade(to: number, seconds: number) {
    this.masterTo = to;
    this.masterStep = (to - this.master) / Math.max(1, seconds * this.rate);
  }

  /** Stops a part, or lets it back in with its next note. */
  silence(part: Part, silent: boolean) {
    if (silent) this.silent.add(part); else this.silent.delete(part);
    if (silent) for (const entry of this.sounding) if (entry.part === part) entry.voice.release(0.12);
  }

  list(): Sounding {
    const all: Sounding = [];
    for (const { id, name, voice } of this.sounding) all.push(id, NAMES.indexOf(name), voice.pitch, voice.level);
    return all;
  }

  private act(event: SynthEvent) {
    const found = this.sounding.find((entry) => entry.id === event.id && !entry.voice.released);
    if (event.do === 'on') {
      if (event.wake! > this.motion || this.silent.has(event.part!)) return;
      if (found) {
        found.voice.glide(event.midi, event.glide ?? 0.1, event.velocity);
        return;
      }
      if (this.sounding.length >= MOST_VOICES) this.giveUpOne();
      const voice = this.spare.get(event.voice)!.pop() ?? makeVoice[event.voice](this.rate);
      voice.start(event.midi, event.velocity, event.pan ?? 0);
      this.sounding.push({ id: event.id, name: event.voice, part: event.part, voice });
    } else {
      found?.voice.release(event.seconds);
    }
  }

  /** Lets go of the quietest note, a released one if there is any, fast but without a click. */
  private giveUpOne() {
    let worst = null as null | (typeof this.sounding)[number];
    for (const entry of this.sounding) {
      const rank = entry.voice.level + (entry.voice.released ? 0 : 1);
      if (!worst || rank < worst.voice.level + (worst.voice.released ? 0 : 1)) worst = entry;
    }
    worst?.voice.release(0.006);
  }

  /** Makes the next `count` samples, the first of them at `now`. */
  render(left: Float32Array, right: Float32Array, now: number, count: number) {
    left.fill(0);
    right.fill(0);
    // Notes start on a block, a few milliseconds at most from where they were put.
    const end = now + count / this.rate;
    while (this.queue.length && this.queue[0].at < end) this.act(this.queue.shift()!);

    for (const name of NAMES) {
      this.buses[name].left.fill(0);
      this.buses[name].right.fill(0);
    }
    let kept = 0;
    for (const entry of this.sounding) {
      const bus = this.buses[entry.name];
      if (entry.voice.render(bus.left, bus.right, count)) this.sounding[kept++] = entry;
      else this.spare.get(entry.name)!.push(entry.voice);
    }
    this.sounding.length = kept;

    this.hallLeft.fill(0);
    this.hallRight.fill(0);
    this.sway += 2 * Math.PI * 0.85 * count / this.rate;
    if (this.sway > 2 * Math.PI) this.sway -= 2 * Math.PI;
    for (const name of NAMES) {
      const bus = this.buses[name];
      const bands = this.body[name];
      if (bands) {
        for (const band of bands[0]) band.run(bus.left, count);
        for (const band of bands[1]) band.run(bus.right, count);
      }
      const { dry, hall } = MIX[name];
      for (let i = 0; i < count; i++) {
        let l = bus.left[i];
        let r = bus.right[i];
        if (name === 'keys') {
          // The slow left and right sway of an old stage piano.
          const lean = 0.2 * Math.sin(this.sway + 2 * Math.PI * 0.85 * i / this.rate);
          l *= 1 - lean;
          r *= 1 + lean;
        }
        left[i] += l * dry;
        right[i] += r * dry;
        this.hallLeft[i] += l * hall;
        this.hallRight[i] += r * hall;
      }
    }
    this.hall.render(this.hallLeft, this.hallRight, left, right, count);

    this.air[0].run(left, count);
    this.air[1].run(right, count);
    const slow = 2 * Math.PI * 24 / this.rate;
    for (let i = 0; i < count; i++) {
      if (this.master !== this.masterTo) {
        this.master += this.masterStep;
        if ((this.masterStep > 0) === (this.master > this.masterTo)) this.master = this.masterTo;
      }
      this.slowLeft += slow * (left[i] - this.slowLeft);
      this.slowRight += slow * (right[i] - this.slowRight);
      const gain = this.master * this.master;
      left[i] = (left[i] - this.slowLeft) * gain;
      right[i] = (right[i] - this.slowRight) * gain;
    }
    this.limiter.run(left, right, count);
  }
}
