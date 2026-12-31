// The instruments. Each voice is one sounding note, computed sample by sample.
// Nothing here touches the browser: the same code runs in the audio thread,
// in the tests and when a recording is rendered.

const TAU = 2 * Math.PI;
export const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
/** What a one-pole filter keeps each sample to fall to 1/e in `seconds`. */
const keep = (seconds: number, rate: number) => Math.exp(-1 / (Math.max(seconds, 1e-4) * rate));

let seed = 0x2f6e2b1;
/** White noise in -1..1. */
export const noise = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed / 0x80000000;
};
export const seedNoise = (value: number) => { seed = value | 0 || 1; };

export type VoiceName = 'keys' | 'strings' | 'harp' | 'breath' | 'bass';

export interface Voice {
  /** Where it sounds now, in semitones, slides included. */
  readonly pitch: number;
  /** Roughly how loud it is now, to draw it and to pick which voice to give up. */
  level: number;
  released: boolean;
  start(midi: number, velocity: number, pan: number): void;
  /** Slides to another pitch. Struck and plucked notes cannot, and return false. */
  glide(midi: number, seconds: number, velocity: number): boolean;
  release(seconds: number): void;
  /** Adds its next samples to the bus. Returns false once it is silent. */
  render(left: Float32Array, right: Float32Array, count: number): boolean;
}

/**
 * An electric piano: a tine swinging past a pickup. The pickup's output bends
 * with how far the tine swings, so a hard note barks and then mellows as it
 * dies, and a soft one is nearly a pure tone.
 */
export class Keys implements Voice {
  pitch = 0;
  level = 0;
  released = false;
  private re = 1; private im = 0; private stepRe = 1; private stepIm = 0;
  private bellRe = 1; private bellIm = 0; private bellStepRe = 1; private bellStepIm = 0;
  private swing = 0; private swingKeep = 1;
  private strike = 0; private strikeKeep = 1;
  private bell = 0; private bellKeep = 1;
  private thump = 0; private thumpKeep = 1; private thumpLow = 0;
  private rise = 0; private riseStep = 0;
  private damp = 1; private dampKeep = 1;
  private gain = 0; private low = 0; private lowKeep = 0;
  private panLeft = 0; private panRight = 0;

  private rate: number;
  constructor(rate: number) { this.rate = rate; }

  start(midi: number, velocity: number, pan: number) {
    const { rate } = this;
    const frequency = hertz(midi);
    const height = clamp((midi - 36) / 60, 0, 1);
    this.pitch = midi;
    this.released = false;
    this.re = 1; this.im = 0;
    this.stepRe = Math.cos(TAU * frequency / rate);
    this.stepIm = Math.sin(TAU * frequency / rate);
    const bellFrequency = Math.min(frequency * 6.27, rate * 0.3);
    this.bellRe = 1; this.bellIm = 0;
    this.bellStepRe = Math.cos(TAU * bellFrequency / rate);
    this.bellStepIm = Math.sin(TAU * bellFrequency / rate);
    const reach = (0.26 + 0.86 * velocity ** 1.2) * (1 - 0.4 * height);
    this.swing = reach * 0.72;
    this.swingKeep = keep(4.6 - 3.3 * height, rate);
    this.strike = reach * 0.28;
    this.strikeKeep = keep(0.34 - 0.2 * height, rate);
    this.bell = 0.12 * velocity ** 1.5 * (1 - 0.75 * height);
    this.bellKeep = keep(0.11 - 0.07 * height, rate);
    this.thump = 0.09 * velocity;
    this.thumpKeep = keep(0.009, rate);
    this.thumpLow = 0;
    this.rise = 0;
    this.riseStep = 1 / (rate * (0.0035 - 0.0017 * velocity));
    this.damp = 1; this.dampKeep = 1;
    this.gain = 0.8 * (1 + 0.35 * height);
    this.low = 0;
    this.lowKeep = Math.exp(-TAU * (3400 + 5400 * velocity) / rate);
    this.panLeft = Math.cos((pan + 1) * Math.PI / 4);
    this.panRight = Math.sin((pan + 1) * Math.PI / 4);
    this.level = 1;
  }

  glide() { return false; }

  release(seconds: number) {
    this.released = true;
    this.dampKeep = keep(seconds, this.rate);
  }

  render(left: Float32Array, right: Float32Array, count: number) {
    let { re, im, bellRe, bellIm, swing, strike, bell, thump, thumpLow, rise, damp, low } = this;
    const { stepRe, stepIm, bellStepRe, bellStepIm, lowKeep, gain, panLeft, panRight } = this;
    for (let i = 0; i < count; i++) {
      const nextRe = re * stepRe - im * stepIm;
      im = re * stepIm + im * stepRe;
      re = nextRe;
      const nextBell = bellRe * bellStepRe - bellIm * bellStepIm;
      bellIm = bellRe * bellStepIm + bellIm * bellStepRe;
      bellRe = nextBell;
      const reach = swing + strike;
      // The tine's place in front of the pickup, then the rate at which it cuts the field.
      const place = 0.36 + reach * im;
      const field = 1 / (1 + place * place);
      const pickup = 2 * place * field * field * reach * re;
      thumpLow += 0.09 * (noise() * thump - thumpLow);
      const raw = (pickup + bell * bellIm + thumpLow) * rise * damp;
      low = raw + (low - raw) * lowKeep;
      const out = low * gain;
      left[i] += out * panLeft;
      right[i] += out * panRight;
      swing *= this.swingKeep;
      strike *= this.strikeKeep;
      bell *= this.bellKeep;
      thump *= this.thumpKeep;
      damp *= this.dampKeep;
      if (rise < 1) rise = Math.min(1, rise + this.riseStep);
    }
    const size = 1.5 - 0.5 * (re * re + im * im);
    this.re = re * size; this.im = im * size;
    this.bellRe = bellRe; this.bellIm = bellIm;
    this.swing = swing; this.strike = strike; this.bell = bell;
    this.thump = thump; this.thumpLow = thumpLow; this.rise = rise; this.damp = damp; this.low = low;
    this.level = (swing + strike) * damp;
    return this.level > 2e-4;
  }
}

const PLAYERS = 3;

/**
 * A desk of three bowed strings to each note. The players start apart, drift
 * apart in tune and bring in their own vibrato, which is what makes a section.
 */
export class Strings implements Voice {
  level = 0;
  released = false;
  private phase = new Float64Array(PLAYERS);
  private vibrato = new Float64Array(PLAYERS);
  private vibratoStep = new Float64Array(PLAYERS);
  private drift = new Float64Array(PLAYERS);
  private driftTo = new Float64Array(PLAYERS);
  private step = new Float64Array(PLAYERS);
  private left = [0.86, 0.6, 0.3];
  private right = [0.3, 0.6, 0.86];
  pitch = 0; private pitchTo = 0; private pitchKeep = 0;
  private age = 0;
  private bow = 0; private bowTo = 0; private bowKeep = 0;
  private cutoff = 0; private velocity = 0;
  private lowLeft = 0; private lowRight = 0; private low2Left = 0; private low2Right = 0;
  private hiss = 0;
  private gain = 0; private gainTo = 0;

  private rate: number;
  constructor(rate: number) { this.rate = rate; }

  start(midi: number, velocity: number, pan: number) {
    this.pitch = this.pitchTo = midi;
    this.pitchKeep = 0;
    this.velocity = velocity;
    this.released = false;
    this.age = 0;
    this.bow = 0;
    this.bowTo = 1;
    this.bowKeep = keep(0.34 - 0.24 * velocity, this.rate / 16);
    for (let p = 0; p < PLAYERS; p++) {
      this.phase[p] = 0.5 + 0.5 * noise();
      this.vibrato[p] = noise() * Math.PI;
      this.vibratoStep[p] = 5.1 + 0.45 * noise();
      this.drift[p] = (p - 1) * 0.055 + 0.02 * noise();
      this.driftTo[p] = this.drift[p];
      this.left[p] = Math.cos(clamp(0.5 + 0.34 * (p - 1) + 0.25 * pan, 0, 1) * Math.PI / 2);
      this.right[p] = Math.sin(clamp(0.5 + 0.34 * (p - 1) + 0.25 * pan, 0, 1) * Math.PI / 2);
    }
    this.lowLeft = this.lowRight = this.low2Left = this.low2Right = this.hiss = 0;
    // Low strings carry further, so high notes give a little.
    this.gain = this.gainTo = this.loudness(midi, velocity);
    this.level = 0.01;
  }

  private loudness(midi: number, velocity: number) {
    return 0.3 * (0.08 + 0.92 * velocity) * 2 ** ((60 - midi) / 100);
  }

  glide(midi: number, seconds: number, velocity: number) {
    this.velocity = velocity;
    this.gainTo = this.loudness(midi, velocity);
    this.pitchTo = midi;
    this.pitchKeep = keep(seconds / 3, this.rate / 16);
    return true;
  }

  release(seconds: number) {
    this.released = true;
    this.bowTo = 0;
    this.bowKeep = keep(seconds, this.rate / 16);
  }

  render(left: Float32Array, right: Float32Array, count: number) {
    const { rate, phase, step } = this;
    for (let from = 0; from < count; from += 16) {
      const until = Math.min(from + 16, count);
      this.age += 16 / rate;
      this.pitch = this.pitchTo + (this.pitch - this.pitchTo) * this.pitchKeep;
      const deep = 0.13 * clamp((this.age - 0.35) / 1.1, 0, 1);
      for (let p = 0; p < PLAYERS; p++) {
        this.vibrato[p] += TAU * this.vibratoStep[p] * 16 / rate;
        if (this.vibrato[p] > Math.PI) {
          this.vibrato[p] -= TAU;
          this.driftTo[p] = (p - 1) * 0.05 + 0.03 * noise();
          this.vibratoStep[p] = 5.1 + 0.45 * noise();
        }
        this.drift[p] += (this.driftTo[p] - this.drift[p]) * 0.0016;
        step[p] = hertz(this.pitch + this.drift[p] + deep * Math.sin(this.vibrato[p])) / rate;
      }
      this.gain += (this.gainTo - this.gain) * 0.004;
      const before = this.bow;
      this.bow = this.bowTo + (this.bow - this.bowTo) * this.bowKeep;
      // The bow leans in and eases off, never quite level.
      const lean = 0.88 + 0.12 * Math.sin(0.9 * this.age + this.vibratoStep[0] * 9);
      const slope = (this.bow - before) / (until - from);
      const frequency = step[1] * rate;
      const open = 650 + (1500 + 2300 * this.velocity) * this.bow * lean + frequency * 1.5;
      this.cutoff += (open - this.cutoff) * (this.age < 0.01 ? 1 : 0.05);
      const pass = 1 - Math.exp(-TAU * this.cutoff / rate);
      let bow = before;
      for (let i = from; i < until; i++) {
        let l = 0;
        let r = 0;
        for (let p = 0; p < PLAYERS; p++) {
          const s = step[p];
          let at = phase[p] + s;
          if (at >= 1) at -= 1;
          phase[p] = at;
          let saw = 2 * at - 1;
          // Rounds the corner of the wave, so that high notes do not alias.
          if (at < s) { const x = at / s; saw -= 2 * x - x * x - 1; }
          else if (at > 1 - s) { const x = (at - 1) / s; saw -= x * x + 2 * x + 1; }
          l += saw * this.left[p];
          r += saw * this.right[p];
        }
        this.hiss += 0.3 * (noise() - this.hiss);
        const rosin = this.hiss * 0.07;
        this.lowLeft += pass * (l + rosin - this.lowLeft);
        this.lowRight += pass * (r - rosin - this.lowRight);
        this.low2Left += pass * (this.lowLeft - this.low2Left);
        this.low2Right += pass * (this.lowRight - this.low2Right);
        bow += slope;
        const loud = bow * lean * this.gain;
        left[i] += this.low2Left * loud;
        right[i] += this.low2Right * loud;
      }
    }
    this.level = this.bow * (0.35 + 0.65 * this.velocity);
    return !(this.released && this.bow < 3e-4);
  }
}

/**
 * A plucked gut string: a loop of string as long as one swing, pulled into a
 * corner where the finger was and let go. Each trip round the loop loses a
 * little, the high partials first.
 */
export class Harp implements Voice {
  pitch = 0;
  level = 0;
  released = false;
  private loop = new Float32Array(4096);
  private size = 1; private at = 0;
  private last = 0; private soften = 0; private hold = 0;
  private passIn = 0; private passOut = 0; private tune = 0;
  private damp = 1; private dampKeep = 1;
  private gain = 0;
  private panLeft = 0; private panRight = 0;
  private fingers = 0; private fingersKeep = 0; private fingersLow = 0;
  private energyKeep = 1;

  private rate: number;
  constructor(rate: number) { this.rate = rate; }

  start(midi: number, velocity: number, pan: number) {
    const { rate, loop } = this;
    const frequency = hertz(midi);
    const height = clamp((midi - 36) / 60, 0, 1);
    this.pitch = midi;
    this.released = false;
    this.soften = 0.32 - 0.2 * velocity + 0.05 * (1 - height);
    this.hold = Math.exp(-1 / (frequency * (2.9 - 2.1 * height)));
    // One loop is one period, less what the filters inside it take.
    const period = rate / frequency - this.soften;
    this.size = Math.min(loop.length, Math.floor(period - 0.3));
    const rest = period - this.size;
    this.tune = (1 - rest) / (1 + rest);
    const pluck = 0.31 + 0.05 * noise() - 0.1 * velocity;
    const corner = pluck * this.size;
    let mean = 0;
    for (let i = 0; i < this.size; i++) {
      // The bridge feels the slope of the string: steep on the short side, shallow on the long.
      loop[i] = (i < corner ? 1 - pluck : -pluck) + 0.05 * velocity * noise();
      mean += loop[i];
    }
    mean /= this.size;
    for (let i = 0; i < this.size; i++) loop[i] -= mean;
    // A finger is round: a softer one more so.
    const rounds = Math.round((1 - velocity) * 6 + 2);
    for (let round = 0; round < rounds; round++) {
      let previous = loop[this.size - 1];
      const width = 0.5 * clamp(this.size / 90, 0.25, 1);
      for (let i = 0; i < this.size; i++) previous = loop[i] += width * (previous - loop[i]);
    }
    this.at = 0;
    this.last = this.passIn = this.passOut = 0;
    this.damp = 0; // Rises over the first samples, below.
    this.dampKeep = 1;
    this.gain = (0.3 + 0.7 * velocity) * 0.62 * (1 + 0.5 * height);
    this.panLeft = Math.cos((pan + 1) * Math.PI / 4);
    this.panRight = Math.sin((pan + 1) * Math.PI / 4);
    this.fingers = 0.1 * velocity;
    this.fingersKeep = keep(0.006, rate);
    this.fingersLow = 0;
    this.energyKeep = 1;
    this.level = 1;
  }

  glide() { return false; }

  release(seconds: number) {
    this.released = true;
    this.dampKeep = keep(seconds, this.rate);
  }

  render(left: Float32Array, right: Float32Array, count: number) {
    const { loop, size, soften, hold, tune, gain, panLeft, panRight } = this;
    let { at, last, passIn, passOut, damp } = this;
    let peak = 0;
    for (let i = 0; i < count; i++) {
      const now = loop[at];
      const lost = hold * (now + soften * (last - now));
      last = now;
      passOut = tune * (lost - passOut) + passIn;
      passIn = lost;
      loop[at] = passOut;
      if (++at >= size) at = 0;
      this.fingersLow += 0.2 * (noise() * this.fingers - this.fingersLow);
      this.fingers *= this.fingersKeep;
      if (!this.released && damp < 1) damp = Math.min(1, damp + 0.012);
      const out = (now + this.fingersLow) * damp * gain;
      damp *= this.dampKeep;
      if (out > peak) peak = out;
      left[i] += out * panLeft;
      right[i] += out * panRight;
    }
    this.at = at; this.last = last; this.passIn = passIn; this.passOut = passOut; this.damp = damp;
    this.energyKeep = Math.max(peak, this.energyKeep * 0.9);
    this.level = this.energyKeep;
    return this.energyKeep > 2e-4;
  }
}

/**
 * A breathy flute: a few smooth partials, and noise that the pipe itself tunes
 * to the note. More breath brings out both.
 */
export class Breath implements Voice {
  level = 0;
  released = false;
  private phase = 0; private phase2 = 0;
  pitch = 0; private pitchTo = 0; private pitchKeep = 0;
  private vibrato = 0; private vibratoRate = 4.8;
  private age = 0; private sinceMove = 1;
  private air = 0; private airTo = 0; private airKeep = 0;
  private velocity = 0;
  private low1 = 0; private band1 = 0; private low2 = 0; private band2 = 0;
  private wind = 0;
  private gain = 0; private gainTo = 0; private panLeft = 0; private panRight = 0;

  private rate: number;
  constructor(rate: number) { this.rate = rate; }

  start(midi: number, velocity: number, pan: number) {
    this.pitch = midi - 0.18;
    this.pitchTo = midi;
    this.pitchKeep = keep(0.03, this.rate / 16);
    this.velocity = velocity;
    this.released = false;
    this.age = 0;
    this.sinceMove = 0;
    this.phase = 0.5 + 0.5 * noise();
    this.phase2 = 0.5 + 0.5 * noise();
    this.vibrato = noise() * Math.PI;
    this.vibratoRate = 4.7 + 0.35 * noise();
    this.air = 0; this.airTo = 1;
    this.airKeep = keep(0.1 - 0.06 * velocity, this.rate / 16);
    this.low1 = this.band1 = this.low2 = this.band2 = this.wind = 0;
    this.gain = this.gainTo = this.loudness(midi, velocity);
    this.panLeft = Math.cos((pan + 1) * Math.PI / 4);
    this.panRight = Math.sin((pan + 1) * Math.PI / 4);
    this.level = 0.01;
  }

  private loudness(midi: number, velocity: number) {
    return 0.3 * (0.08 + 0.92 * velocity) * 2 ** ((66 - midi) / 70);
  }

  glide(midi: number, seconds: number, velocity: number) {
    this.velocity = velocity;
    this.gainTo = this.loudness(midi, velocity);
    if (midi !== this.pitchTo) this.sinceMove = 0;
    this.pitchTo = midi;
    this.pitchKeep = keep(seconds / 3, this.rate / 16);
    return true;
  }

  release(seconds: number) {
    this.released = true;
    this.airTo = 0;
    this.airKeep = keep(seconds, this.rate / 16);
  }

  render(left: Float32Array, right: Float32Array, count: number) {
    const { rate } = this;
    for (let from = 0; from < count; from += 16) {
      const until = Math.min(from + 16, count);
      const passed = 16 / rate;
      this.age += passed;
      this.sinceMove += passed;
      this.vibrato += TAU * this.vibratoRate * passed;
      this.pitch = this.pitchTo + (this.pitch - this.pitchTo) * this.pitchKeep;
      const deep = clamp((this.sinceMove - 0.3) / 0.9, 0, 1);
      const sway = Math.sin(this.vibrato);
      const frequency = hertz(this.pitch + 0.085 * deep * sway);
      const step = frequency / rate;
      const step2 = step * 1.0032;
      this.gain += (this.gainTo - this.gain) * 0.008;
      const before = this.air;
      this.air = this.airTo + (this.air - this.airTo) * this.airKeep;
      const slope = (this.air - before) / (until - from);
      const swell = 1 + 0.09 * deep * sway;
      const push = this.air * (0.45 + 0.55 * this.velocity) * swell;
      const second = 0.34 * push;
      const third = 0.24 * push * push;
      const fourth = 0.1 * push * push;
      const chiff = 1 + 1.6 * Math.exp(-this.sinceMove / 0.05);
      const windLoud = 0.5 * chiff * (0.5 + 0.5 * push);
      const tune1 = 2 * Math.sin(Math.PI * Math.min(step, 0.2));
      const tune2 = 2 * Math.sin(Math.PI * Math.min(2 * step, 0.24));
      let air = before;
      for (let i = from; i < until; i++) {
        if ((this.phase += step) >= 1) this.phase -= 1;
        if ((this.phase2 += step2) >= 1) this.phase2 -= 1;
        const s = Math.sin(TAU * this.phase);
        const c = 1 - 2 * s * s; // cos 2x
        const tone = s + second * c + third * s * (3 - 4 * s * s) + fourth * (2 * c * c - 1);
        const s2 = Math.sin(TAU * this.phase2);
        const tone2 = s2 + second * (1 - 2 * s2 * s2);
        this.wind += 0.35 * (noise() - this.wind);
        const high1 = this.wind - this.low1 - 0.07 * this.band1;
        this.band1 += tune1 * high1;
        this.low1 += tune1 * this.band1;
        const high2 = this.wind - this.low2 - 0.1 * this.band2;
        this.band2 += tune2 * high2;
        this.low2 += tune2 * this.band2;
        const breath = (0.2 * this.band1 + 0.13 * this.band2 + 0.17 * this.wind) * windLoud;
        air += slope;
        const loud = air * swell * this.gain;
        // The second pipe is on opposite sides of the two ears, so it widens and never cancels.
        const l = tone + 0.13 * tone2 + breath;
        const r = tone - 0.13 * tone2 + breath;
        left[i] += l * loud * this.panLeft;
        right[i] += r * loud * this.panRight;
      }
    }
    this.level = this.air * (0.4 + 0.6 * this.velocity);
    return !(this.released && this.air < 3e-4);
  }
}

/** A soft upright bass: a round fundamental, and upper partials that fade first. */
export class Bass implements Voice {
  pitch = 0;
  level = 0;
  released = false;
  private phase = 0; private step = 0;
  private bend = 0; private bendKeep = 1;
  private body = 0; private bodyKeep = 1;
  private upper = 0; private upperKeep = 1;
  private edge = 0; private edgeKeep = 1;
  private rise = 0; private damp = 1; private dampKeep = 1;
  private finger = 0; private fingerKeep = 1; private fingerLow = 0;
  private gain = 0;

  private rate: number;
  constructor(rate: number) { this.rate = rate; }

  start(midi: number, velocity: number) {
    const { rate } = this;
    this.pitch = midi;
    this.released = false;
    this.phase = 0;
    this.step = hertz(midi) / rate;
    this.bend = 0.012; this.bendKeep = keep(0.03, rate);
    this.body = 1; this.bodyKeep = keep(2.6, rate);
    this.upper = 0.5 + 0.3 * velocity; this.upperKeep = keep(1.3, rate);
    this.edge = 0.12 + 0.3 * velocity; this.edgeKeep = keep(0.4, rate);
    this.rise = 0; this.damp = 1; this.dampKeep = 1;
    this.finger = 0.22 * velocity; this.fingerKeep = keep(0.011, rate); this.fingerLow = 0;
    this.gain = 0.34 * (0.45 + 0.55 * velocity);
    this.level = 1;
  }

  glide() { return false; }

  release(seconds: number) {
    this.released = true;
    this.dampKeep = keep(seconds, this.rate);
  }

  render(left: Float32Array, right: Float32Array, count: number) {
    for (let i = 0; i < count; i++) {
      this.phase += this.step * (1 + this.bend);
      if (this.phase >= 1) this.phase -= 1;
      const s = Math.sin(TAU * this.phase);
      const c = 1 - 2 * s * s;
      const tone = this.body * s
        + this.upper * 0.55 * 2 * s * Math.sqrt(Math.max(0, 1 - s * s)) * (this.phase < 0.25 || this.phase > 0.75 ? 1 : -1)
        + this.edge * (0.5 * s * (3 - 4 * s * s) + 0.2 * (2 * c * c - 1));
      this.fingerLow += 0.07 * (noise() * this.finger - this.fingerLow);
      this.finger *= this.fingerKeep;
      if (this.rise < 1) this.rise = Math.min(1, this.rise + 0.0035);
      const out = (tone + this.fingerLow) * this.rise * this.damp * this.gain;
      left[i] += out;
      right[i] += out;
      this.bend *= this.bendKeep;
      this.body *= this.bodyKeep;
      this.upper *= this.upperKeep;
      this.edge *= this.edgeKeep;
      this.damp *= this.dampKeep;
    }
    this.level = this.body * this.damp;
    return this.level > 3e-4;
  }
}

export const makeVoice: Record<VoiceName, (rate: number) => Voice> = {
  keys: (rate) => new Keys(rate),
  strings: (rate) => new Strings(rate),
  harp: (rate) => new Harp(rate),
  breath: (rate) => new Breath(rate),
  bass: (rate) => new Bass(rate),
};
