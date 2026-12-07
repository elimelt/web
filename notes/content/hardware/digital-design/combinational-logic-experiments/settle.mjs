// Unit-delay settle time of the figure's adder model over 10,000 random operand
// pairs per width and network. Run from this directory: node settle.mjs > settle.jsonl
// (needs npm install in notes/quartz-site/plugins/mdx for esbuild).
import { load } from "../../../../quartz-site/plugins/mdx/test/load.mjs";
const m = await load("components/adder-paths/model.ts");
const { mulberry32 } = await load("shared/random.ts");
const N = 10000;
for (const W of [16, 32, 64]) for (const arch of m.SHOWN) {
  const ad = m.build(arch, W); const rand = mulberry32(12345 + W);
  const d = []; for (let k = 0; k < N; k++) d.push(m.timing(ad, m.randomBits(W, rand), m.randomBits(W, rand)).done);
  d.sort((a,b)=>a-b); const mean = d.reduce((s,x)=>s+x,0)/N;
  console.log(JSON.stringify({W, arch, maxDepth: ad.maxDepth, n: N, seed: 12345+W, mean: +mean.toFixed(2), p50: d[N/2], p99: d[Math.floor(N*0.99)], max: d[N-1]}));
}
