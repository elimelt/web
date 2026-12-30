// price.jsonl to the medians that the page draws:
// node summary.mjs price.jsonl > <figure folder>/buffer-price/data.json
import { readFileSync } from "node:fs";
const runs = readFileSync(process.argv[2], "utf8").trim().split("\n").filter((l) => l[0] === "{").map((l) => JSON.parse(l));
const groups = new Map();
for (const r of runs) {
  const key = [r.off ? "off" : r.swap ? "swapped" : "in order", r.sum ? "sum" : "", r.off ? 45 : r.swap === 15 ? 45 : r.swap ? 1 + 3 * r.swap : 45 / r.k].join();
  groups.set(key, [...(groups.get(key) ?? []), (r.cpu * 45) / 1000]);
}
const round = (x) => Math.round(x * 100) / 100;
const out = [...groups].map(([key, us]) => {
  const [kind, sum, buffers] = key.split(",");
  us.sort((a, b) => a - b);
  return { kind, sum: !!sum, buffers: +buffers, us: round(us[us.length >> 1]), low: round(us[0]), high: round(us.at(-1)), runs: us.length };
});
console.log(JSON.stringify(out.sort((a, b) => a.kind.localeCompare(b.kind) || a.buffers - b.buffers), null, 1));
