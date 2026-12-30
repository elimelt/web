// The recorded times of the cold and cached figure.
//
//   node time_page_model.ts        # a few seconds, on an otherwise idle machine
//
// Runs the figure's own timing (cold-warm/model.ts) in Node. Then runs the same
// last 20 tokens after a single token, to see what attending to the 400 before
// them costs. Writes the figure's recorded.json.

import { writeFileSync } from "node:fs";
import { CACHED, TOKENS, prompt, time } from "../../../../src/figures/ml/serving-systems/prefix-caching/cold-warm/model.ts";
import { model } from "#lib/tiny-llama.node.ts";

const RUNS = 21;
const round = (v: number): number => Math.round(v * 10) / 10;
const { cold, cached, same } = await time(model, RUNS, () => Promise.resolve());
if (!same) throw new Error("the two ways gave different logits");

const ids = prompt(model);
const first = model.run(ids.slice(0, 1)).kv;
const alone: number[] = [];
for (let r = 0; r <= RUNS; r++) {
  const past = model.slice(first, 0, 1);
  const a = performance.now();
  model.run(ids.slice(CACHED), past);
  if (r) alone.push(performance.now() - a);
}
alone.sort((a, b) => a - b);

const out = { tokens: TOKENS, stored: CACHED, runs: RUNS, node: process.version, cold: round(cold), cached: round(cached), afterOneToken: round(alone[RUNS >> 1]) };
writeFileSync(new URL("../../../../src/figures/ml/serving-systems/prefix-caching/cold-warm/recorded.json", import.meta.url), `${JSON.stringify(out)}\n`);
console.log(out, `with 400 stored: ${round(cold / cached)} times faster; the same 20 tokens after one token: ${round(cached / alone[RUNS >> 1])} times faster again`);
