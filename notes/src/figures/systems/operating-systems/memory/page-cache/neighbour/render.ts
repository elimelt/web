// Every fsync of a small program, while another program copies 4 GB to the same disk. Recorded; the runs are those of ../lag.
import { runs } from "../lag/model.ts";

const FROM = -4, TO = 34, LOW = 0.5, HIGH = 1000;
export type Panel = "plain" | "limit" | "steady8" | "steady";
export const PANELS: [Panel, string][] = [
  ["plain", "default limits"],
  ["limit", "dirty limit of 256 MB"],
  ["steady8", "keep_up, 8 MB windows"],
  ["steady", "keep_up, 1 MB windows"],
];

const X = (t: number) => (100 * (t - FROM)) / (TO - FROM);
export const Y = (ms: number) => 100 - (100 * Math.log10(Math.min(HIGH, Math.max(LOW, ms)) / LOW)) / Math.log10(HIGH / LOW);

export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
export function typical(kind: Panel): { before: number; during: number; worst: number } {
  const r = runs[kind];
  const during = r.fsync.filter(([t]) => t >= 0 && t < r.safe).map((x) => x[1]);
  return { before: median(r.fsync.filter(([t]) => t < 0).map((x) => x[1])), during: median(during), worst: Math.max(...during) };
}

function panel([kind, name]: [Panel, string]): string {
  const r = runs[kind];
  const t = typical(kind);
  const dots = r.fsync.filter(([at]) => at <= TO).map(([at, ms]) => `M${X(at).toFixed(1)} ${Y(ms).toFixed(1)}h.01`).join("");
  const lines = [1, 10, 100, 1000].map((ms) => `<path class="grid" d="M0 ${Y(ms).toFixed(1)}H100"/>`).join("");
  const scale = [1, 10, 100, 1000].map((ms) => `<span style="top:${Y(ms).toFixed(1)}%">${ms === 1000 ? "1 s" : `${ms} ms`}</span>`).join("");
  return `<div class="panel"><p class="name">${name}</p>
<div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect x="${X(0).toFixed(1)}" y="0" width="${(X(r.safe) - X(0)).toFixed(1)}" height="100"/>${lines}<path class="dots" d="${dots}"/><path class="mid" d="M${X(0).toFixed(1)} ${Y(t.during).toFixed(1)}H${X(r.safe).toFixed(1)}"/></svg>
<div class="scale" aria-hidden="true">${scale}</div></div>
<p class="mid">median ${Math.round(t.during)} ms, worst ${Math.round(t.worst)} ms</p></div>`;
}

export function render(): string {
  return `<div class="panels">${PANELS.map(panel).join("")}</div>
<p class="note">Each dot is one <code>fsync</code> of the small program. The grey area is the time in which the disk was writing the copy. The line is the median.</p>`;
}
