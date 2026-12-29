// Writes data.json: mean times from the model, five seeds of 400,000 requests each.
// Run by hand (about six minutes): node data.ts
import { writeFileSync } from "node:fs";
import { meanTime, type Setting } from "./model.ts";

const SEEDS = [1, 2, 3, 4, 5];
const JOBS = 400_000;
const base = { n: 100, load: 0.9 };
const run = (s: Partial<Setting>) => {
  const all = SEEDS.map((seed) => meanTime({ ...base, d: 1, age: 0, ...s }, JOBS, seed));
  return [all.reduce((a, b) => a + b) / all.length, Math.min(...all), Math.max(...all)].map((x) => +x.toFixed(2));
};

const compare = [1, 2, 3, 4, 5, 7, 10, 20, 50, 100];
const ages = [0, 0.5, 1, 2, 5, 10, 20, 50];
// Comparing one server uses no counts, so the age can't matter.
const blind = run({ d: 1 });
const means = ages.map((age) => compare.map((d) => (d === 1 ? blind : run({ d, age }))));

const balancers = [1, 2, 4, 10, 30, 100];
const shared = Object.fromEntries(
  (["own", "inflight"] as const).flatMap((sees) => [2, 100].map((d) => [`${sees}-${d}`, balancers.map((b) => run({ sees, d, age: 10, balancers: b }))])),
);
writeFileSync(new URL("data.json", import.meta.url), JSON.stringify({ ...base, jobs: JOBS, seeds: SEEDS.length, compare, ages, means, balancers, shared }).replace(/\],\[\[/g, "],\n[[") + "\n");
