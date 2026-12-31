// Two strips, cut by one more key in every row. The drawings stretch, so they hold no text.

import { GOLDEN, PI, rows, type Row } from "./model.ts";

export const LAST = 12;
const f = (x: number): string => String(Math.round(x * 1e4) / 10);

const strip = ({ key, at, gaps }: Row): string => {
  const bars = gaps.map((g) => `<rect${g.longest ? ' class="mc-long"' : ""} x="${f(g.from)}" width="${f(g.length)}" height="10"/>`).join("");
  const ends = gaps.slice(1).map((g) => `M${f(g.from)} 0V10`).join("");
  return `<div class="mc-row"><span>${key}</span><svg viewBox="0 0 1000 10" preserveAspectRatio="none">${bars}<path d="${ends}"/>${key ? `<path class="mc-new" d="M${f(at)} 0V10"/>` : ""}</svg></div>`;
};

const panel = (name: string, a: number, label: string): string =>
  `<div role="img" aria-label="${label}"><p class="mc-name">${name}</p><div aria-hidden="true">${rows(a, LAST).map(strip).join("")}</div></div>`;

export function render(): string {
  return `<div class="mc-panels">
${panel("Key × 0.618, the golden ratio", GOLDEN, "Multiplier 0.618: each key cuts one of the longest gaps into two parts of similar length, and after 12 keys the gaps are nearly even")}
${panel("Key × 0.1416, from π", PI, "Multiplier 0.1416: the first seven keys cut equal pieces off one long gap, and the next five fall right beside earlier keys")}
</div>
<p class="mc-note">Each row adds the key at its left, marked in <b class="mc-key">orange</b>. The <b class="mc-gap">shaded</b> gaps are the longest in their row, and the next key falls into one of them.</p>`;
}
