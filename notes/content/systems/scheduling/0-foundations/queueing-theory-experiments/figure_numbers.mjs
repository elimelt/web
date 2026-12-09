// Prints the numbers the note quotes from the pool-compare figure: exact M/M/c
// values and the figure's own seed-1 simulation sweeps (100,000 jobs per load).
// usage (from notes/quartz-site/plugins/mdx after `npm run build`):
//   node ../../../content/systems/scheduling/0-foundations/queueing-theory-experiments/figure_numbers.mjs > figure_numbers.json
import { load } from "../../../../../quartz-site/plugins/mdx/test/load.mjs";

const m = await load("components/pool-compare/model.ts");
const r3 = (x) => Math.round(x * 1000) / 1000;
const out = { exact: {}, sim_seed1: {} };
for (const c of [2, 4, 16]) {
  for (const rho of [0.1, 0.3, 0.5, 0.7, 0.8, 0.9]) {
    out.exact[`${c}/${rho}`] = Object.fromEntries(
      m.ARMS.map((a) => [a, { mean: r3(m.exactMean(a, c, rho)), p99: r3(m.exactQuantile(a, c, rho, 0.99)), waits: r3(m.exactWaitProb(a, c, rho)) }]),
    );
  }
}
for (const key of ["exp", "bi5", "bi2"]) {
  for (const c of [4, 16]) {
    const sw = m.sweep(m.serviceFor(key), c, 1);
    out.sim_seed1[`${key}/${c}`] = Object.fromEntries(
      m.LOADS.map((rho, i) => [rho, Object.fromEntries(m.ARMS.map((a) => [a, { mean: r3(sw[i][a].mean), p99: r3(sw[i][a].p99), waited: r3(sw[i][a].waited) }]))]),
    );
  }
}
console.log(JSON.stringify(out, null, 1));
