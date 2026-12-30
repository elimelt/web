// Prints the orders to try on Linux: every order in which the figure's two
// programs can finish by themselves, then one path to and through each move
// the model can make, kills included.
//   node twoprograms_orders.ts MODEL.ts > orders.txt
import path from "node:path";
import { pathToFileURL } from "node:url";

const { can, start, step } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const paths: string[] = [];

(function finish(s, acts: string): void {
  const next = [..."cs"].filter((a) => can(s, a));
  if (!next.length) paths.push(acts);
  for (const a of next) finish(step(s, a), acts + a);
})(start(), "");

const key = (s: object) => JSON.stringify({ ...s, wire: null });
const seen = new Set([key(start())]);
let edge: [ReturnType<typeof start>, string][] = [[start(), ""]];
while (edge.length) {
  const found: typeof edge = [];
  for (const [s, acts] of edge)
    for (const a of "csCS") {
      if (!can(s, a)) continue;
      const t = step(s, a);
      paths.push(acts + a);
      if (seen.has(key(t))) continue;
      seen.add(key(t));
      found.push([t, acts + a]);
    }
  edge = found;
}
// A path that another one starts with is already covered by it.
const sorted = [...new Set(paths)].sort();
console.log(sorted.filter((p, i) => !sorted[i + 1]?.startsWith(p)).join("\n"));
