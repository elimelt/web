// Spread of the pool-compare figure's simulation across seeds: at rho = 0.9,
// 4 servers and exponential service, each seed's simulated mean and p99 (the
// figure's own load seed, 100,000 jobs) relative to the exact value, seeds 1-20.
// usage (from notes/quartz-site/plugins/mdx after `npm run build`):
//   node ../../../content/systems/scheduling/0-foundations/queueing-theory-experiments/seed_spread.mjs > ../../../content/systems/scheduling/0-foundations/queueing-theory-experiments/seed_spread.json
import { load } from "../../../../../quartz-site/plugins/mdx/test/load.mjs";

const m = await load("components/pool-compare/model.ts");
const c = 4;
const rho = 0.9;
const i = m.LOADS.indexOf(rho);
const svc = m.serviceFor("exp");
const pct = (x) => Math.round((x - 1) * 1000) / 10;
const runs = [];
for (let seed = 1; seed <= 20; seed++) {
  const r = m.simulate(svc, c, rho, m.JOBS, m.loadSeed(seed, c, i));
  runs.push({
    seed,
    ...Object.fromEntries(
      m.ARMS.map((a) => [a, { mean_pct: pct(r[a].mean / m.exactMean(a, c, rho)), p99_pct: pct(r[a].p99 / m.exactQuantile(a, c, rho, 0.99)) }]),
    ),
  });
}
const range = (f) => [Math.min(...runs.map(f)), Math.max(...runs.map(f))];
const summary = Object.fromEntries(m.ARMS.map((a) => [a, { mean_pct: range((r) => r[a].mean_pct), p99_pct: range((r) => r[a].p99_pct) }]));
const all = (k) => range((r) => Math.min(...m.ARMS.map((a) => r[a][k]))).slice(0, 1).concat(range((r) => Math.max(...m.ARMS.map((a) => r[a][k]))).slice(1));
console.log(JSON.stringify({ c, rho, jobs: m.JOBS, seeds: "1-20", all_arms: { mean_pct: all("mean_pct"), p99_pct: all("p99_pct") }, summary, runs }, null, 1));
