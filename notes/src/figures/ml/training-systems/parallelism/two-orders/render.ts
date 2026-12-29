// A still picture: the same step under GPipe and 1F1B, one row per stage.

import { run, type Order } from "./model.ts";

const P = 4;
const M = 8;
const NAMES: Record<Order, string> = { gpipe: "GPipe", "1f1b": "1F1B" };

function chart(order: Order): string {
  const { work, end, held } = run(order, P, M);
  const rows = held.map((most, i) => {
    const cells = work
      .filter((w) => w.stage === i)
      .map((w) => `<i class="${w.microbatch ? "to-later " : ""}to-${w.phase === "F" ? "forward" : "backward"}" style="left:${((w.start / end) * 100).toFixed(3)}%;width:${((w.length / end) * 100).toFixed(3)}%"><b>${w.microbatch + 1}</b></i>`)
      .join("");
    return `<div class="to-row"><span class="to-stage">Stage ${i + 1}</span><span class="to-time">${cells}</span><b class="to-held">${most}</b></div>`;
  });
  return `<div class="to-chart" role="img" aria-label="${NAMES[order]}: the step takes ${end} units, and the four stages hold at most ${held.join(", ")} microbatches"><p class="to-name"><span>${NAMES[order]}</span><span>microbatches held at most</span></p>${rows.join("")}</div>`;
}

export const render = (): string => `<p class="to-key"><span><i class="to-forward">1</i> forward pass of microbatch 1</span><span><i class="to-backward">1</i> its backward pass</span><span><i class="to-idle"></i> waiting</span></p>
${chart("gpipe")}
${chart("1f1b")}
<p class="to-note">Four stages, eight microbatches. Time runs to the right, and both steps take 33 units.</p>`;
