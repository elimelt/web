// Time of one access by the state its line was in: a load and an atomic add,
// medians of 15 runs from the experiment's own summary.

import summary from "../../../../../../content/hardware/computer-architecture/multiprocessors-cache-coherence-experiments/summary.json" with { type: "json" };

const state = summary.state as Record<string, { ns_per_access: { median: number } }>;
const ns = (key: string): number | null => state[key]?.ns_per_access.median ?? null;

export const ROWS = [
  { where: "My cache, changed by me", states: "M", load: ns("load_local_M"), add: ns("rmw_local_M") },
  { where: "My cache and the other core's", states: "S and S", load: null, add: ns("rmw_local_S"), hit: true },
  { where: "Other core, changed", states: "M", load: ns("load_remote_M"), add: ns("rmw_remote_M") },
  { where: "Other core, only read", states: "E", load: ns("load_remote_E"), add: ns("rmw_remote_E") },
  { where: "Shared L3 cache", states: "", load: ns("load_demoted"), add: null },
  { where: "Memory only", states: "", load: ns("load_memory"), add: ns("rmw_memory") },
];
const WIDEST = 235;

const say = (v: number): string => (v < 10 ? v.toFixed(1) : v.toFixed(0));
const bar = (v: number | null, kind: "load" | "add", none: string): string =>
  v === null ? `<div class="pc-bar pc-none">${none}</div>` : `<div class="pc-bar"><i class="pc-${kind}" style="width:${((v / WIDEST) * 100).toFixed(1)}%"></i><b>${say(v)}</b> ${kind}</div>`;

export function render(): string {
  const rows = ROWS.map((r) => `<div class="pc-row"><div class="pc-where">${r.where}${r.states ? ` <span>${r.states}</span>` : ""}</div><div>${bar(r.load, "load", r.hit ? "load: a hit" : "")}${bar(r.add, "add", "add: not measured")}</div></div>`);
  return `${rows.join("")}<p class="pc-key">Nanoseconds for one plain load and one atomic add (<code>lock xadd</code>), by where the line was. Medians of 15 runs.</p>`;
}
