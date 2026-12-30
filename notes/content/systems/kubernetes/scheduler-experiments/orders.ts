// What if the 14 recorded pods had come in another order? Recomputed with the
// figure's model, which reproduces both recorded runs score by score; no
// scheduler was run on these orders. Writes orders.json.
//   node orders.ts > orders.json

import { ARRIVAL, PODS, hugeAt, refusals, run, NODES, type Places, type Strategy } from "../../../../src/figures/systems/kubernetes/scheduler/contest/model.ts";

const SHUFFLES = 10_000;
const CAP = 20_000;

// mulberry32, so the counts can be repeated
let seed = 38;
const random = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = (n: number) => Math.floor(random() * n);

function shuffled(): number[] {
  const order = [...ARRIVAL];
  for (let i = order.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const left = { LeastAllocated: 0, MostAllocated: 0 };
const who: Record<string, Record<string, number>> = { LeastAllocated: {}, MostAllocated: {} };
for (let k = 0; k < SHUFFLES; k++) {
  const order = shuffled();
  for (const s of Object.keys(left) as Strategy[]) {
    const places = run(order, s, (w) => w[pick(w.length)]);
    if (places.every(Boolean)) continue;
    left[s]++;
    PODS.forEach((p, i) => { if (!places[i]) who[s][p.name] = (who[s][p.name] ?? 0) + 1; });
  }
}

const works = (s: Strategy) => ARRIVAL.map((i) => i + 1).filter((at) => run(hugeAt(at), s).every(Boolean));

// Every way to place all 14, biggest first, up to CAP of them.
let ways = 0;
let example: Record<string, string> = {};
const bySize = [...ARRIVAL].sort((a, b) => PODS[b].cpu - PODS[a].cpu);
const search = (k: number, places: Places): void => {
  if (ways >= CAP) return;
  if (k === bySize.length) {
    if (!ways++) example = Object.fromEntries(PODS.map((p, i) => [p.name, places[i]!]));
    return;
  }
  for (const n of NODES) {
    if (refusals(PODS[bySize[k]], n, places).length) continue;
    const next = [...places];
    next[bySize[k]] = n.name;
    search(k + 1, next);
  }
};
search(0, []);

console.log(JSON.stringify({ shuffles: SHUFFLES, with_a_pod_left_over: left, pods_left_over: who, places_where_huge_1_fits: { LeastAllocated: works("LeastAllocated"), MostAllocated: works("MostAllocated") }, full_placements_at_least: ways, example }, null, 1));
