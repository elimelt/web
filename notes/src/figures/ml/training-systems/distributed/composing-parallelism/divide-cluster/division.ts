// Llama 3 405B at 131,072 tokens on 16,384 GPUs, divided some other way.
// planner.ts does the arithmetic; this turns it into what the figure draws.

import { PUBLISHED, plan, type Plan } from "./planner.ts";

export const GPUS = 16384;
export const SEQUENCES = 128;
export const CAPACITY = 80;
const LAYERS = 126;
const ACHIEVED = 0.55;
/** Without a pipeline, this many of the GPUs that hold the same weights share one copy of them. */
const SHARE = 64;

/** GPUs that share a layer, a sequence, and the stack of layers. */
export interface Factors {
  t: number;
  c: number;
  p: number;
}
export type Factor = keyof Factors;
export const MOST: Factors = { t: 32, c: 128, p: 32 };

/** The division Llama 3 used at 8,192 tokens, and the one it used at 131,072. */
export const SHORT: Factors = { t: 8, c: 1, p: 16 };
export const LLAMA: Factors = { t: 8, c: 16, p: 16 };

export interface Division extends Factors {
  copies: number;
  team: number;
  teams: number;
  /** GB on the fullest GPU: weights, gradients and optimizer state; saved activations. */
  state: number;
  activations: number;
  memory: number;
  fits: boolean;
  /** Shares of a step for an average GPU; they add up to 1. */
  computing: number;
  messages: number;
  waiting: number;
  /** Model FLOPs over the peak of all GPUs. */
  ofPeak: number;
  plan: Plan;
}

export const allowed = (f: Factors): boolean => (["t", "c", "p"] as const).every((k) => f[k] >= 1 && f[k] <= MOST[k]) && f.t * f.c * f.p <= GPUS;

export function divide({ t, c, p }: Factors): Division {
  const r = plan({
    ...PUBLISHED["llama3-405b-128k"],
    tp: t,
    cp: c,
    pp: p,
    // Without a pipeline the weights are gathered layer by layer (ZeRO-3).
    zero: p === 1 ? 3 : 2,
    shard: p === 1 ? SHARE : 0,
    // A stage can't be cut into more chunks than it has layers.
    v: p === 1 ? 1 : Math.min(4, Math.floor(LAYERS / p)),
    stage_layers: p === 16 ? PUBLISHED["llama3-405b-128k"].stage_layers! : null,
  });
  const copies = GPUS / (t * c * p);
  const given = Math.min(1, SEQUENCES / copies); // copies that get a sequence at all
  const m = r.memory;
  const computing = r.mfu / ACHIEVED;
  const messages = (r.time.exposed / r.time.step) * given;
  return {
    t,
    c,
    p,
    copies,
    team: t * c,
    teams: p * copies,
    state: (m.weights + m.grads + m.optimizer) / 1e9,
    activations: m.activations / 1e9,
    memory: m.total / 1e9,
    fits: !r.oom,
    computing,
    messages,
    waiting: Math.max(0, 1 - computing - messages),
    ofPeak: r.mfu,
    plan: r,
  };
}
