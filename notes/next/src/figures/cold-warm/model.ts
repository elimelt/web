// One long prompt for the model in shared/tiny-llama.ts, timed from nothing
// and with all but its last block cached.

import type { TinyLlama } from "../../lib/tiny-llama.ts";

export const TOKENS = 420;
export const CACHED = 400;
export const BLOCK = 16;

const TEXT = "Once upon a time, there was a little girl named Lily. She had a red ball. One day, she went to the park with her mom. ";

export const prompt = (model: TinyLlama): number[] => model.encode(TEXT.repeat(20)).slice(0, TOKENS);

const median = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1];

/** Milliseconds to the first new token, median of runs, and whether both ways gave the same logits. */
export async function time(model: TinyLlama, runs: number, pause: () => Promise<void>): Promise<{ cold: number; cached: number; same: boolean }> {
  const ids = prompt(model);
  const cold: number[] = [];
  const cached: number[] = [];
  let same = true;
  for (let r = 0; r <= runs; r++) {
    await pause();
    const a = performance.now();
    const whole = model.run(ids);
    const b = performance.now();
    const past = model.slice(whole.kv, 0, CACHED);
    const c = performance.now();
    const rest = model.run(ids.slice(CACHED), past);
    const d = performance.now();
    same &&= rest.logits.every((v, i) => v === whole.logits[i]);
    // The first pass warms up the browser's compiler.
    if (r) {
      cold.push(b - a);
      cached.push(d - c);
    }
  }
  return { cold: median(cold), cached: median(cached), same };
}
