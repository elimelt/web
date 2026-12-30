// Three deletions on one time axis, with the kubelet's looks as lines.

import { ENDINGS, FROM, TO, spans } from "./model.ts";

const ROWS: [keyof typeof ENDINGS, string][] = [
  ["exited", "Its container had already exited"],
  ["handles", "Running, exits on SIGTERM"],
  ["ignores", "Running, ignores SIGTERM"],
];
const x = (t: number): string => `${(((t - FROM) / (TO - FROM)) * 100).toFixed(2)}%`;
const w = (d: number): string => `${((d / (TO - FROM)) * 100).toFixed(2)}%`;

export function render(): string {
  const rows = ROWS.map(([id, name]) => {
    const e = ENDINGS[id];
    const bars = spans(id).map((s) => `<i class="en-${s.kind}" style="left:${x(s.from)};width:${w(s.to - s.from)}">${s.label ? `<span>${s.label}</span>` : ""}</i>`).join("");
    const looks = e.looks.map((l) => `<b style="left:${x(l)}"></b>`).join("");
    return `<div class="en-row"><p>${name}: <strong>gone after ${(e.gone / 1000).toFixed(2)} s</strong></p><div class="en-lane">${bars}${looks}</div></div>`;
  }).join("");
  const ticks = [0, 1000, 2000, 3000].map((t) => `<span style="left:${x(t)}">${t ? `${t / 1000} s` : "delete"}</span>`).join("");
  return `${rows}<div class="en-ticks">${ticks}</div>
<p class="en-key"><span><b></b>the kubelet looks</span><span><i class="en-waiting"></i>waiting for a look</span><span><i class="en-work"></i>stopping or cleaning up</span><span><i class="en-grace"></i>waiting for the program</span></p>`;
}
