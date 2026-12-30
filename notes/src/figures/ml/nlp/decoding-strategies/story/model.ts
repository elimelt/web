// Decoding for the story model: one choice at a time, from logits to a token,
// and the two counts the page makes on a finished story. No DOM here: the
// page, the tests and the experiment (stories.ts) all run this file.

import type { KV, TinyLlama } from "#lib/tiny-llama.ts";

export interface Knobs {
  /** 0 always takes the likeliest token. */
  temperature: number;
  /** Keep the k likeliest tokens; 0 keeps all. */
  topK?: number;
  /** Then keep the smallest set that holds this much probability. */
  topP?: number;
  /** Divide the logits of tokens already written by this (multiply negative ones). */
  penalty?: number;
}

/** A story ends when the model emits the token that opens the next one. */
const ENDS = new Set([1, 2]);

/** The same stream of numbers in every browser (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function softmax(logits: ArrayLike<number>, temperature = 1): Float64Array {
  const out = new Float64Array(logits.length);
  let top = -Infinity;
  for (let i = 0; i < out.length; i++) top = Math.max(top, logits[i]);
  let sum = 0;
  for (let i = 0; i < out.length; i++) sum += out[i] = Math.exp((logits[i] - top) / temperature);
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** The distribution a decoder draws from; tokens it cut have probability 0. */
export function reshape(logits: ArrayLike<number>, knobs: Knobs, written: Iterable<number> = []): Float64Array {
  const { temperature, topK = 0, topP = 1, penalty = 1 } = knobs;
  const z = Float64Array.from(logits);
  if (penalty !== 1) for (const t of new Set(written)) z[t] = z[t] < 0 ? z[t] * penalty : z[t] / penalty;
  if (temperature === 0) {
    const out = new Float64Array(z.length);
    out[z.indexOf(Math.max(...z))] = 1;
    return out;
  }
  const p = softmax(z, temperature);
  const order = Array.from(p.keys()).sort((a, b) => p[b] - p[a] || a - b);
  let kept = topK > 0 ? Math.min(topK, order.length) : order.length;
  let sum = 0;
  for (let i = 0; i < kept; i++) sum += p[order[i]];
  if (topP < 1) {
    let mass = 0;
    let n = 0;
    while (n < kept && mass < topP * sum) mass += p[order[n++]];
    kept = Math.max(n, 1);
    sum = n ? mass : p[order[0]];
  }
  for (let i = 0; i < order.length; i++) p[order[i]] = i < kept ? p[order[i]] / sum : 0;
  return p;
}

export function draw(p: Float64Array, u: number): number {
  let last = 0;
  for (let i = 0; i < p.length; i++) {
    if (!p[i]) continue;
    last = i;
    if ((u -= p[i]) < 0) return i;
  }
  return last;
}

export interface Step {
  token: number;
  /** What the model itself gave this token, before any knob. */
  p: number;
}

/** Writes on from a prompt, one token per step. Returns when the story ends. */
export function* write(model: TinyLlama, prompt: string, knobs: Knobs, seed: number, most: number): Generator<Step> {
  const rand = random(seed);
  const tokens = model.encode(prompt);
  let { logits, kv }: { logits: Float32Array; kv: KV } = model.run(tokens);
  const written = [...tokens];
  for (let i = 0; i < most; i++) {
    const t = draw(reshape(logits, knobs, written), rand());
    if (ENDS.has(t)) return;
    yield { token: t, p: softmax(logits)[t] };
    written.push(t);
    if (kv.n >= model.maxLen) return;
    ({ logits, kv } = model.run([t], kv));
  }
}

/** True for each token that lies in a run of n tokens which came earlier in the list. */
export function repeats(tokens: number[], n = 4): boolean[] {
  const seen = new Set<string>();
  const out = tokens.map(() => false);
  for (let i = 0; i + n <= tokens.length; i++) {
    const run = tokens.slice(i, i + n).join();
    if (seen.has(run)) out.fill(true, i, i + n);
    seen.add(run);
  }
  return out;
}

/** The pieces of the vocabulary; byte tokens decode to their character. */
export function piece(model: TinyLlama, id: number): string {
  const text = (model as unknown as { pieces: string[] }).pieces[id];
  const byte = /^<0x([0-9A-F]{2})>$/.exec(text);
  return byte ? String.fromCharCode(Number.parseInt(byte[1], 16)) : text;
}
