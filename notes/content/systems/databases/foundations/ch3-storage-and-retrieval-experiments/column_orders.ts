// The size of the figure's table, and the blocks that hold September 1994, for
// all 5,040 orders of its seven columns. From the Astro project's folder:
//   node content/systems/databases/foundations/ch3-storage-and-retrieval-experiments/column_orders.ts
import { COLUMNS, arrange, generate, type Column } from "../../../../../src/figures/systems/databases/foundations/ch3-storage-and-retrieval/SortedColumns/model.ts";

const table = generate();
const orders = (left: Column[]): Column[][] =>
  left.length < 2 ? [left] : left.flatMap((c) => orders(left.filter((x) => x !== c)).map((rest) => [c, ...rest]));
const all = orders([...COLUMNS]).map((order) => {
  const o = arrange(table, order, 240);
  return { bytes: o.bytes, blocks: o.found.read, order: order.map((c) => c.slice(2)).join(" ") };
});
all.sort((a, b) => a.bytes - b.bytes);
const line = (o: (typeof all)[number]) => console.log(`${o.bytes} bytes  ${String(o.blocks).padStart(3)} blocks  ${o.order}`);
console.log(`${all.length} orders. The smallest:`);
all.slice(0, 3).forEach(line);
console.log("The largest:");
line(all.at(-1)!);
console.log("The smallest with each column first:");
for (const c of COLUMNS) line(all.find((o) => o.order.startsWith(c.slice(2)))!);
