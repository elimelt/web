// The space the instruments play in, and the last stage before the speakers.

const LINES = 16;
// Lengths in seconds that share no common beat, so that no echo stands out.
const LENGTHS = [
  0.0297, 0.0331, 0.0371, 0.0411, 0.0453, 0.0497, 0.0533, 0.0577,
  0.0619, 0.0673, 0.0719, 0.0763, 0.0823, 0.0887, 0.0953, 0.1031,
];
const SPREAD = [[0.0047, 0.0036, 0.0127, 0.0093], [0.0051, 0.0033, 0.0119, 0.0101]];

const line = (longest: number) => new Float32Array(2 ** Math.ceil(Math.log2(longest + 4)));

/** Smears a sound in time without changing its colour. */
class Smear {
  private data: Float32Array;
  private at = 0;
  private g: number;
  constructor(size: number, g: number) {
    this.data = new Float32Array(Math.round(size));
    this.g = g;
  }
  run(x: number) {
    const late = this.data[this.at];
    const into = x - this.g * late;
    this.data[this.at] = into;
    if (++this.at === this.data.length) this.at = 0;
    return late + this.g * into;
  }
}

/**
 * A hall: sixteen delays that feed one another through a mixing matrix. Each one
 * drifts slowly in length, which keeps long tails from ringing on one pitch,
 * and gives up its highs sooner than its body, as air and plaster do.
 */
export class Hall {
  private rate: number;
  private lines: Float32Array[];
  private keeps: number[];
  private at = 0;
  private lows = new Float64Array(LINES);
  private bodies = new Float64Array(LINES);
  private out = new Float64Array(LINES);
  private wander = Float64Array.from({ length: LINES }, (_, k) => k * 0.8);
  private before: Float32Array[];
  private smear: Smear[][];
  private cutLeft = 0;
  private cutRight = 0;

  constructor(rate: number, seconds = 3.1) {
    this.rate = rate;
    this.lines = LENGTHS.map((length) => line(length * rate + 40));
    this.keeps = LENGTHS.map((length) => 10 ** (-3 * length / seconds));
    this.before = [line(0.03 * rate), line(0.03 * rate)];
    this.smear = SPREAD.map((set) => set.map((length, d) => new Smear(length * rate, d < 2 ? 0.7 : 0.6)));
  }

  /** Adds the hall's answer to `inLeft` and `inRight` to the output. */
  render(inLeft: Float32Array, inRight: Float32Array, left: Float32Array, right: Float32Array, count: number) {
    const { rate, lows, bodies, out, keeps, wander } = this;
    const [smearLeft, smearRight] = this.smear;
    const [beforeLeft, beforeRight] = this.before;
    const beforeMask = beforeLeft.length - 1;
    const waitLeft = Math.round(rate * 0.019);
    const waitRight = Math.round(rate * 0.023);
    const pass = (hertz: number) => 1 - Math.exp(-2 * Math.PI * hertz / rate);
    const cut = pass(170);
    const dull = pass(5400);
    const bass = pass(260);
    const start = this.at;

    // What goes in, smeared; nothing low, which would only turn to mud.
    for (let i = 0; i < count; i++) {
      const at = start + i;
      this.cutLeft += cut * (inLeft[i] - this.cutLeft);
      this.cutRight += cut * (inRight[i] - this.cutRight);
      beforeLeft[at & beforeMask] = inLeft[i] - this.cutLeft;
      beforeRight[at & beforeMask] = inRight[i] - this.cutRight;
      let l = beforeLeft[(at - waitLeft) & beforeMask];
      let r = beforeRight[(at - waitRight) & beforeMask];
      for (let d = 0; d < 4; d++) {
        l = smearLeft[d].run(l);
        r = smearRight[d].run(r);
      }
      inLeft[i] = l;
      inRight[i] = r;
    }

    // Every line is longer than a block, so each can be read whole before any is written.
    const reach = rate * 0.0004;
    for (let k = 0; k < LINES; k++) {
      const data = this.lines[k];
      const mask = data.length - 1;
      const read = this.reads[k];
      const from = LENGTHS[k] * rate + reach * Math.sin(wander[k]);
      wander[k] += 2 * Math.PI * (0.23 + 0.053 * k) * count / rate;
      if (wander[k] > 2 * Math.PI) wander[k] -= 2 * Math.PI;
      const step = (LENGTHS[k] * rate + reach * Math.sin(wander[k]) - from) / count;
      let low = lows[k];
      let body = bodies[k];
      const keep = keeps[k];
      for (let i = 0; i < count; i++) {
        const delay = from + step * i;
        const whole = delay | 0;
        const place = start + i - whole;
        const a = data[place & mask];
        const x = a + (delay - whole) * (data[(place - 1) & mask] - a);
        low += dull * (x - low);
        body += bass * (low - body);
        // The body of the sound outlasts both its highs and its lows.
        read[i] = (low - 0.05 * body) * keep;
      }
      lows[k] = Math.abs(low) < 1e-20 ? 0 : low;
      bodies[k] = Math.abs(body) < 1e-20 ? 0 : body;
    }
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let k = 0; k < LINES; k++) sum += out[k] = this.reads[k][i];
      sum *= 2 / LINES;
      const l = inLeft[i] * 0.35;
      const r = inRight[i] * 0.35;
      for (let k = 0; k < LINES; k++) {
        const data = this.lines[k];
        data[(start + i) & (data.length - 1)] = out[k] - sum + (k & 1 ? r : l) * (k & 2 ? -1 : 1);
      }
      const a = out[0] - out[4] + out[8] - out[12] + out[2] - out[6] + out[10] - out[14];
      const b = out[1] - out[5] + out[9] - out[13] + out[3] - out[7] + out[11] - out[15];
      left[i] += 0.74 * a + 0.08 * b;
      right[i] += 0.74 * b + 0.08 * a;
    }
    this.at = start + count;
  }

  private reads = LENGTHS.map(() => new Float64Array(1024));
}

/** One band of an equaliser: lifts or cuts around a frequency (RBJ peaking). */
export class Peak {
  private b0: number; private b1: number; private b2: number; private a1: number; private a2: number;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(rate: number, frequency: number, width: number, decibels: number) {
    const a = 10 ** (decibels / 40);
    const w = 2 * Math.PI * frequency / rate;
    const alpha = Math.sin(w) / (2 * width);
    const a0 = 1 + alpha / a;
    this.b0 = (1 + alpha * a) / a0;
    this.b1 = this.a1 = -2 * Math.cos(w) / a0;
    this.b2 = (1 - alpha * a) / a0;
    this.a2 = (1 - alpha / a) / a0;
  }
  run(signal: Float32Array, count: number) {
    let { x1, x2, y1, y2 } = this;
    const { b0, b1, b2, a1, a2 } = this;
    for (let i = 0; i < count; i++) {
      const x = signal[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      signal[i] = y;
    }
    // Lets silence settle to true zero, which keeps the processor quick.
    if (Math.abs(y1) < 1e-15) y1 = 0;
    this.x1 = x1; this.x2 = x2; this.y1 = y1; this.y2 = Math.abs(y2) < 1e-15 ? 0 : y2;
  }
}

/** Holds peaks under a ceiling. It looks 3 ms ahead, so it turns down before a peak and not after. */
export class Limiter {
  private ahead: number;
  private size: number;
  private left: Float32Array;
  private right: Float32Array;
  private at = 0;
  private gain = 1;
  private target = 1;
  private hold = 0;
  private down: number;
  private up: number;
  private ceiling: number;
  /** The least gain since it was last read, for tests. */
  least = 1;

  constructor(rate: number, ceiling = 0.89) {
    this.ceiling = ceiling;
    this.ahead = Math.round(rate * 0.003);
    this.size = this.ahead + 1;
    this.left = new Float32Array(this.size);
    this.right = new Float32Array(this.size);
    this.down = 1 - Math.exp(-4.5 / this.ahead);
    this.up = 1 - Math.exp(-1 / (0.22 * rate));
  }

  run(left: Float32Array, right: Float32Array, count: number) {
    for (let i = 0; i < count; i++) {
      const l = left[i];
      const r = right[i];
      const wanted = Math.min(1, this.ceiling / Math.max(Math.abs(l), Math.abs(r), 1e-9));
      if (wanted <= this.target) { this.target = wanted; this.hold = this.ahead * 2; }
      else if (this.hold > 0) this.hold--;
      else this.target += this.up * (wanted - this.target);
      this.gain += (this.target < this.gain ? this.down : this.up) * (this.target - this.gain);
      if (this.gain < this.least) this.least = this.gain;
      this.left[this.at] = l;
      this.right[this.at] = r;
      this.at = (this.at + 1) % this.size;
      left[i] = Math.max(-0.97, Math.min(0.97, this.left[this.at] * this.gain));
      right[i] = Math.max(-0.97, Math.min(0.97, this.right[this.at] * this.gain));
    }
  }
}
