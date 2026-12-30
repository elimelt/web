// One small square for each block, in reading order.

import { BLOCK, BLOCKS, type Kind, kinds } from "./model.ts";

const COLUMNS = 50;

const LABELS: Record<Kind, string> = {
  always: "read at every step: the first block and the latest 32",
  looked: "looked up for this step",
  stored: "stored, not read in this step",
};

export function render(): string {
  const all = kinds();
  const path = (kind: Kind): string =>
    all.map((k, i) => (k === kind ? `M${(i % COLUMNS) * 10 + 1} ${Math.floor(i / COLUMNS) * 10 + 1}h8v8h-8z` : "")).join("");
  const order: Kind[] = ["always", "looked", "stored"];
  const count = (kind: Kind): number => all.filter((k) => k === kind).length;
  return `<p class="or-title">${(BLOCKS * BLOCK).toLocaleString("en-US")} tokens in ${BLOCKS.toLocaleString("en-US")} blocks, oldest first. The positions of the blue ones are illustrative.</p>
<svg viewBox="0 0 ${COLUMNS * 10} ${(BLOCKS / COLUMNS) * 10}" role="img" aria-label="${order.map((k) => `${count(k)} blocks ${LABELS[k]}`).join("; ")}">${order.map((k) => `<path class="or-${k}" d="${path(k)}"/>`).join("")}</svg>
<ul>${order.map((k) => `<li><i class="or-${k}"></i><b>${count(k)}</b> ${LABELS[k]}</li>`).join("")}</ul>`;
}
