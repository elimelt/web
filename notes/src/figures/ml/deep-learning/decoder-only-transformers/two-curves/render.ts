// Training loss of the two seed-0 runs, each point the mean of 25 updates.

import masked from "../../../../../../content/ml/deep-learning/decoder-only-transformers-experiments/mask/causal-s0.json" with { type: "json" };
import open from "../../../../../../content/ml/deep-learning/decoder-only-transformers-experiments/mask/none-s0.json" with { type: "json" };

const [W, H] = [380, 225];
const [LEFT, RIGHT, TOP, BASE] = [20, 8, 26, 196];
const x = (step: number) => LEFT + ((W - LEFT - RIGHT) * step) / 3000;
const y = (loss: number) => BASE - ((BASE - TOP) * loss) / 4;

const path = (log: { step: number; train: number }[]) => log.map((p, i) => `${i ? "L" : "M"}${x(p.step - 12).toFixed(1)} ${y(Math.min(p.train, 4)).toFixed(1)}`).join("");

export function render(): string {
  const ys = [0, 1, 2, 3, 4].map((v) => `<line class="grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${LEFT - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const xs = [0, 1000, 2000, 3000].map((v) => `<text class="tick" x="${x(v)}" y="${BASE + 17}" text-anchor="${v ? (v === 3000 ? "end" : "middle") : "start"}">${v ? v.toLocaleString("en-US") : "0 steps"}</text>`).join("");
  return `<svg class="plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="Training loss over 3,000 steps. The models with and without the causal mask fall together to 2.3 by step 300. With the mask the loss goes on falling slowly, to 1.5. Without it, the loss stays slightly higher until step 550, then drops from 2.2 to 0.1 by step 700.">
<text class="tick" x="0" y="12">loss on the training text</text>
${ys}${xs}
<path fill="none" stroke-width="2" class="curve masked" d="${path(masked.log)}"/>
<path fill="none" stroke-width="2" class="curve open" d="${path(open.log)}"/>
<text class="name masked" x="${x(2990)}" y="${y(1.55) + 18}" text-anchor="end">causal mask</text>
<text class="name open" x="${x(2990)}" y="${y(0.07) - 8}" text-anchor="end">no mask</text>
</svg>`;
}
