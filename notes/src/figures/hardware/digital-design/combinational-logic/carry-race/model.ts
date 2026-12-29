// When each bit of a sum settles, on a ripple-carry and on a Kogge–Stone
// adder of 2-input gates. Every gate takes one unit and starts out unknown;
// an AND settles as soon as one input is a known 0, an OR as soon as one is a
// known 1. One pass over the gates in order gives every time. No DOM here.

export type Network = "ripple" | "kogge-stone";
export const W = 64;
/** Sum bits, and the carry out as the last. */
export const OUTPUTS = W + 1;

type Op = "AND" | "OR" | "XOR";
export interface Adder {
  /** Signals 0..W-1 are a, W..2W-1 are b, and gate k drives signal 2W + k. */
  gates: [Op, number, number][];
  outs: number[];
}

export function build(network: Network): Adder {
  const gates: Adder["gates"] = [];
  const add = (op: Op, x: number, y: number) => 2 * W + gates.push([op, x, y]) - 1;
  const half = Array.from({ length: W }, (_, i) => add("XOR", i, W + i));
  const p = [...half];
  const g = half.map((_, i) => add("AND", i, W + i));
  const join = (hi: number, lo: number, keepP: boolean) => {
    g[hi] = add("OR", g[hi], add("AND", p[hi], g[lo]));
    if (keepP) p[hi] = add("AND", p[hi], p[lo]);
  };
  if (network === "ripple") for (let i = 1; i < W; i++) join(i, i - 1, false);
  // Bits below 2d hold their whole prefix after this round and need no P.
  else for (let d = 1; d < W; d *= 2) for (let i = W - 1; i >= d; i--) join(i, i - d, i >= 2 * d);
  const sums = half.map((h, i) => (i ? add("XOR", h, g[i - 1]) : h));
  return { gates, outs: [...sums, g[W - 1]] };
}

export function depth(ad: Adder): number {
  const at: number[] = new Array(2 * W).fill(0);
  for (const [, x, y] of ad.gates) at.push(1 + Math.max(at[x], at[y]));
  return Math.max(...ad.outs.map((o) => at[o]));
}

export interface Settled {
  /** Time at which each output is known, lowest bit first. */
  at: number[];
  sum: bigint;
}

export function settle(ad: Adder, a: bigint, b: bigint): Settled {
  const value: boolean[] = [];
  for (const n of [a, b]) for (let i = 0n; i < W; i++) value.push(((n >> i) & 1n) === 1n);
  const t: number[] = new Array(2 * W).fill(0);
  for (const [op, x, y] of ad.gates) {
    const [vx, vy] = [value[x], value[y]];
    let when = Math.max(t[x], t[y]);
    if (op === "XOR") value.push(vx !== vy);
    else {
      const decides = op === "OR";
      if (vx === decides) when = Math.min(when, t[x]);
      if (vy === decides) when = Math.min(when, t[y]);
      value.push(op === "AND" ? vx && vy : vx || vy);
    }
    t.push(when + 1);
  }
  let sum = 0n;
  ad.outs.forEach((o, i) => {
    if (value[o]) sum |= 1n << BigInt(i);
  });
  return { at: ad.outs.map((o) => t[o]), sum };
}

export const ADDERS: Record<Network, Adder> = { ripple: build("ripple"), "kogge-stone": build("kogge-stone") };
export const WORST: Record<Network, number> = { ripple: depth(ADDERS.ripple), "kogge-stone": depth(ADDERS["kogge-stone"]) };

export interface Race {
  a: bigint;
  b: bigint;
  ripple: number[];
  ks: number[];
}
export const race = (a: bigint, b: bigint): Race => ({ a, b, ripple: settle(ADDERS.ripple, a, b).at, ks: settle(ADDERS["kogge-stone"], a, b).at });

export const MASK = (1n << BigInt(W)) - 1n;
/** Reads what someone typed as up to 16 hex digits; null if it isn't. */
export function parseHex(s: string): bigint | null {
  const t = s.replace(/^\s*0x/i, "").replace(/[\s_]/g, "");
  if (t === "") return 0n;
  return /^[0-9a-f]{1,16}$/i.test(t) ? BigInt(`0x${t}`) : null;
}
export const hex = (n: bigint): string => n.toString(16).padStart(W / 4, "0");

export function random64(): bigint {
  let n = 0n;
  for (let i = 0; i < 4; i++) n = (n << 16n) | BigInt(Math.floor(Math.random() * 65536));
  return n;
}
