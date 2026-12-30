// One row of either figure: a line from a group's average draw to its
// highest, on a scale that ends at 100% of the servers' own peaks.

import { CHANCE, GROUPS, atIdle, room, type Group } from "./model.ts";

const one = (v: number): string => v.toFixed(1);

function row(g: Group, from: number, tick: boolean, name = g.name): string {
  const at = (v: number): string => `${((100 * (v - from)) / (100 - from)).toFixed(2)}%`;
  return `<li><span class="pr-name">${name}</span><div class="pr-track">
<span class="pr-swing" style="left:${at(g.average)};right:calc(100% - ${at(g.peak)})"></span>
${tick ? `<i class="pr-tick" style="left:${at(g.average + CHANCE)}"></i>` : ""}
<span class="pr-avg" style="right:calc(100% - ${at(g.average)})">${one(g.average)}</span>
<b class="pr-peak" style="left:${at(g.peak)}">${one(g.peak)}</b></div>
<span class="pr-room">room for <b>${Math.round(room(g.peak))}%</b> more</span></li>`;
}

const axis = (left: string, right: string): string =>
  `<p class="pr-axis"><span>${left}</span><span>${right}</span></p>`;

export function renderPeaks(): string {
  return `<p class="pr-key"><span><i class="pr-bar"></i>&nbsp;from the average to the highest ten minutes</span>
<span><i class="pr-mark"></i>&nbsp;where 5,000 servers would stop if each were busy at its own times</span></p>
<ol>${GROUPS.map((g) => row(g, 50, true)).join("")}</ol>
${axis("50%<br>all idle", "100%<br>all at their own peak at once")}`;
}

export function renderIdle(): string {
  const pick = [GROUPS[0], GROUPS[4]];
  const rows = pick.flatMap((g) => [
    row(g, 0, false, `${g.name} <small>idle at 50%</small>`),
    row({ ...g, average: atIdle(g.average, 10), peak: atIdle(g.peak, 10) }, 0, false, `${g.name} <small>idle at 10%</small>`),
  ]);
  return `<ol class="pr-pairs">${rows.join("")}</ol>${axis("0%", "100%<br>all at their own peak at once")}`;
}
