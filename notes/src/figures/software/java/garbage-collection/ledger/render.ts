// Markup for the ledger: one bar of 20 thread-seconds per collector and heap.

import results from "../../../../../../content/software/java/garbage-collection-experiments/results.json" with { type: "json" };
import { HEAPS, TOTAL, rows, type Row } from "./model.ts";

const LIVE: Record<number, string> = { 300: "1.5 times the live data", 600: "3 times", 1200: "6 times" };
const pc = (s: number): string => `${((s / TOTAL) * 100).toFixed(2)}%`;
const secs = (s: number): string => s.toFixed(1);

function bar(r: Row): string {
  const piece = (kind: string, word: string, s: number): string =>
    s ? `<i class="gl-${kind}" style="width:${pc(s)}">${s >= 9 ? `<span>${word} ${secs(s)} s</span>` : ""}</i>` : "";
  return `<div class="gl-row" role="img" aria-label="${r.name}: stopped ${secs(r.stopped)}, waiting for memory ${secs(r.waiting)} of ${TOTAL} thread-seconds; collector threads used ${secs(r.cpu)} core-seconds; ${Math.round(r.krps)} thousand requests a second">
<span class="gl-name">${r.name}</span><span class="gl-bar">${piece("stopped", "stopped", r.stopped)}${piece("waiting", "waiting", r.waiting)}<u style="left:${pc(r.cpu)}"></u></span><span class="gl-rps">${Math.round(r.krps)}k</span></div>`;
}

export function render(): string {
  const panels = HEAPS.map((h) => `<div class="gl-panel"><p class="gl-head"><b>${h.toLocaleString("en-US")} MB heap</b> <span>${LIVE[h]}</span><em>requests/s</em></p>${rows(results.runs, h).map(bar).join("")}</div>`).join("");
  return `<p class="gl-key"><span><i class="gl-stopped"></i> stopped</span> <span><i class="gl-waiting"></i> waiting for memory</span> <span><i class="gl-left"></i> left to run</span> <span><u></u> processor time of the collector's threads</span></p>
${panels}
<p class="gl-foot">Each bar is 20 thread-seconds: two request threads for ten seconds, mean of three runs. A thread can be waiting when a stop begins, so the two together are an upper bound. The mark is processor time used by the collector's threads, out of the 20 core-seconds that two processors have in ten seconds.</p>`;
}
