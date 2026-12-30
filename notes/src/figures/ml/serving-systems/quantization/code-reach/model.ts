// Which sizes a format can store when its largest code stands for 7,784. No
// DOM. The codes come from each format's definition: whole numbers for INT8
// and INT4, FP8 E4M3 (Micikevicius et al. 2022), FP4 E2M1 (OCP MX spec).

export const LOUDEST = 7784;

function float(expBits: number, manBits: number, bias: number, skipTop: number): number[] {
  const out: number[] = [];
  for (let code = 1; code < 1 << (expBits + manBits); code++) {
    const e = code >> manBits;
    const m = code & ((1 << manBits) - 1);
    out.push(e === 0 ? m * 2 ** (1 - bias - manBits) : (1 + m / (1 << manBits)) * 2 ** (e - bias));
  }
  return out.slice(0, out.length - skipTop);
}

const whole = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Positive codes, ascending. E4M3's top pattern is NaN. */
export const CODES: Record<string, number[]> = { INT8: whole(127), "FP8 E4M3": float(4, 3, 7, 1), INT4: whole(7), "FP4 E2M1": float(2, 1, 1, 0) };

export function reach(name: string): number[] {
  const codes = CODES[name];
  return codes.map((c) => (c / codes[codes.length - 1]) * LOUDEST);
}

/** Share of x, zeros left out, that rounds to zero. */
export function lost(x: ArrayLike<number>, name: string): number {
  const first = reach(name)[0];
  let n = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== 0 && Math.abs(x[i]) <= first / 2) n++;
  return n / x.length;
}

export const FROM = 0.001;
export const TO = 10000;
/** 0 to 1 along a log axis from 0.001 to 10,000. */
export const place = (v: number): number => Math.log(v / FROM) / Math.log(TO / FROM);

/** How many of the numbers fall in each of n equal stretches of the axis. */
export function histogram(x: ArrayLike<number>, n: number): number[] {
  const out = Array.from({ length: n }, () => 0);
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) >= FROM) out[Math.min(n - 1, Math.floor(place(Math.abs(x[i])) * n))]++;
  return out;
}
