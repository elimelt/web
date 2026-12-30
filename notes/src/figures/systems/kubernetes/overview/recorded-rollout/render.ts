// The recorded rolling update: what each ReplicaSet was asked for, and the six pods.
import data from "./data.json" with { type: "json" };
import { readyOverTime, type Timeline } from "./model.ts";

const END = 2200;
const t = data as unknown as Timeline;
const x = (ms: number): string => `${((Math.min(ms, END) / END) * 100).toFixed(2)}%`;
const span = (from: number, to: number, cls: string, text = ""): string => `<i class="${cls}" style="left:${x(from)};width:calc(${x(to)} - ${x(from)})">${text}</i>`;
const row = (name: string, body: string, cls = ""): string => `<div class="kr-row ${cls}"><span class="kr-name">${name}</span><span class="kr-track">${body}</span></div>`;

const steps = (list: [number, number][], cls: string): string => list.map(([ms, n], i) => span(ms, list[i + 1]?.[0] ?? END, cls, `${n}`)).join("");
/** The count as a height; a 4 that lasts 20 ms is a spike without a number. */
const heights = (list: [number, number][]): string =>
  list.map(([ms, n], i) => {
    const to = list[i + 1]?.[0] ?? END;
    return span(ms, to, `kr-count kr-n${n}`, to - ms > 90 ? `${n}` : "");
  }).join("");

export function render(): string {
  const counts = { old: 0, new: 0 };
  const pods = t.pods.map((p) => {
    const name = `${p.set} pod ${++counts[p.set]}`;
    const from = p.created ?? 0;
    const ready = p.ready ?? 0;
    return row(name, `${p.created === null ? "" : span(from, ready, "kr-start", "starting")}${span(ready, p.deleted ?? END, "kr-ready", "Ready")}${p.deleted ? span(p.deleted, END, "kr-stop", END - p.deleted > 500 ? "stopping" : "") : ""}`);
  });
  const at = t.pods.filter((p) => p.set === "new").map((p) => p.ready!);
  return `<div class="kr-plot" role="img" aria-label="Timeline of the rollout. The new ReplicaSet is asked for 1, 2, then 3 pods and the old one for 3, 2, 1, then 0, each time as a new pod becomes Ready, at ${at.map((ms) => (ms / 1000).toFixed(2)).join(", ")} seconds.">
<div class="kr-marks"><span class="kr-name"></span><span class="kr-track">${at.map((ms) => `<i style="left:${x(ms)}"></i>`).join("")}</span></div>
${row("old asked for", steps(t.sizes.old, "kr-size"))}
${row("new asked for", steps(t.sizes.new, "kr-size"))}
${pods.join("\n")}
${row("Ready pods", heights(readyOverTime(t)), "kr-sum")}
<div class="kr-axis"><span class="kr-name"></span><span class="kr-track">${[0, 500, 1000, 1500].map((ms) => `<i style="left:${x(ms)}">${ms ? `${ms / 1000} s` : "0"}</i>`).join("")}</span></div>
</div>
<figcaption>One rollout as recorded on a one-node v1.38.0 cluster, from the moment the change was stored. Four pods are Ready while the ReplicaSet controller has yet to delete an old one. The three old pods had finished stopping at 4.1 s.</figcaption>`;
}
