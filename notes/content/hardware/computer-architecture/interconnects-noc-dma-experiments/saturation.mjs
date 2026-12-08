// Runs the NocMesh figure's simulator (quartz-site/plugins/mdx/src/components/
// noc-mesh/model.ts, the same code the page runs) for the numbers the note
// quotes: zero-load latency against the closed form, and saturation
// throughput against the channel-load bound, for three traffic patterns and
// several virtual-channel and buffer configurations.
//
// Saturation throughput here is the highest offered load on a 0.02 grid at
// which every injecting node delivered at least 95% of the flits it generated
// during the 4000-cycle measurement window (after 1000 warm-up cycles).
// Each configuration is run with seeds 1, 2 and 3.
//
// Run from notes/ (needs the plugin's npm install for esbuild):
//   taskset -c 0,1 nice -n 10 node content/hardware/computer-architecture/interconnects-noc-dma-experiments/saturation.mjs \
//     > content/hardware/computer-architecture/interconnects-noc-dma-experiments/saturation.json
import { load } from "../../../../quartz-site/plugins/mdx/test/load.mjs";

const m = await load("components/noc-mesh/model.ts");
const SEEDS = [1, 2, 3];
const r3 = (v) => Math.round(v * 1000) / 1000;

function saturation(cfg) {
  let last = 0;
  for (let i = 5; i <= 50; i++) {
    const rate = i / 50;
    if (m.simulate({ ...cfg, rate }).worst < 0.95) return r3(last);
    last = rate;
  }
  return 1;
}

const out = { method: "see header comment", bounds: {}, zeroLoad: {}, saturation: [] };
for (const pattern of m.PATTERNS) {
  const b = m.bounds(4, pattern, m.DEFAULTS.h, m.DEFAULTS.len);
  out.bounds[pattern] = { hops: r3(b.hops), t0: r3(b.t0), gammaMax: r3(b.gammaMax), bound: r3(b.bound), bottleneck: b.bottleneck };
  out.zeroLoad[pattern] = SEEDS.map((seed) => {
    const r = m.simulate({ ...m.DEFAULTS, pattern, rate: 0.002, warmup: 1000, measure: 200000, seed });
    return { seed, latency: r3(r.latency), packets: r.packets };
  });
}
const configs = [];
for (const pattern of m.PATTERNS) for (const vcs of [1, 2, 4]) configs.push({ pattern, vcs, depth: m.STORAGE / vcs, len: 4 });
configs.push(
  { pattern: "uniform", vcs: 4, depth: 8, len: 4 },
  { pattern: "uniform", vcs: 1, depth: 4, len: 1 },
  { pattern: "uniform", vcs: 8, depth: 8, len: 1 },
  { pattern: "uniform", vcs: 4, depth: 8, len: 4, speedup: true },
  { pattern: "uniform", vcs: 8, depth: 8, len: 1, speedup: true },
);
for (const c of configs) {
  const sat = SEEDS.map((seed) => saturation({ ...m.DEFAULTS, ...c, seed }));
  out.saturation.push({ ...c, sat });
  console.error(JSON.stringify({ ...c, sat }));
}
console.log(JSON.stringify(out, null, 1));
