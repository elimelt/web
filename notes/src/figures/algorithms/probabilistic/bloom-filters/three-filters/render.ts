// Three recorded filters of the same size, as absent keys left after each probe.

import data from "../../../../../../content/algorithms/probabilistic/bloom-experiments/rocksdb_loops.json" with { type: "json" };
import { box, curve, svg, type Scale } from "../plot.ts";

const S: Scale = { probes: 30, top: 1e6, floor: 0.1, ticks: [1e6, 1e4, 100, 1] };

export const perMillion = (left: number[]): number[] => [1e6, ...left.map((v) => (1e6 * v) / data.absent)];

const n = (v: number): string => (v < 1 ? v.toFixed(2) : Math.round(v).toLocaleString("en-US"));

export function render(): string {
  const lines = ([["independent", "#999"], ["new", "#2b63b8"], ["old", "#c65d21"]] as const).map(([f, plain]) => curve(S, perMillion(data[f].left), `tf-${f}`, plain)).join("");
  const labels = `<b class="tf-name tf-at-old">old: ${n(perMillion(data.old.left).at(-1)!)} left</b><b class="tf-name tf-at-new">new: ${n(perMillion(data.new.left).at(-1)!)} left</b><b class="tf-name tf-at-ind">third: anywhere<br>in the array</b>`;
  return `<p class="bp-axis">Absent keys left, of a million</p>
${box(S, [0, 5, 10, 15, 20, 25, 30], "Three filters with 50 bits per key. Probes anywhere in the array: a straight fall to one in ten million after 16 probes. The new RocksDB filter: a slightly bent fall to 0.14 per million after 23. The old one: level at about 2,300 per million by probe 30.", svg(lines) + labels)}
<p class="bp-axis bp-below">Probes made</p>
<p class="bp-axis">All three have 50 bits per key. RocksDB gives its old filter 30 probes and its new one 23.</p>`;
}
