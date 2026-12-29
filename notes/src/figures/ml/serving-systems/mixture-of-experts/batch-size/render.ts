// The busiest GPU against the mean GPU, by batch size, from the recorded routes.

import rows from "./curves.json" with { type: "json" };

const W = 640, H = 366, LEFT = 40, RIGHT = 12, TOP = 40, BOTTOM = 54, MAX = 10;
const x = (tokens: number): number => LEFT + ((Math.log2(tokens) - 4) / 10) * (W - LEFT - RIGHT);
const y = (ratio: number): number => TOP + (1 - ratio / MAX) * (H - TOP - BOTTOM);
type Curve = "one" | "one even" | "eight";
const path = (c: Curve): string => rows.map((r, i) => `${i ? "L" : "M"}${x(r.tokens).toFixed(1)} ${y(r[c]).toFixed(1)}`).join("");

export function render(): string {
  const ys = [1, 2, 4, 6, 8, 10].map((v) => `<path fill="none" stroke="currentColor" class="bs-grid${v === 1 ? " bs-even" : ""}" d="M${LEFT} ${y(v)}H${W - RIGHT}"/><text class="bs-tick" x="${LEFT - 7}" y="${y(v) + 5}" text-anchor="end">${v}${v === 10 ? "×" : ""}</text>`).join("");
  const xs = [16, 64, 256, 1024, 4096, 16384].map((n) => `<text class="bs-tick" x="${x(n)}" y="${H - BOTTOM + 20}" text-anchor="${n === 16384 ? "end" : "middle"}">${n.toLocaleString("en-US")}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="With one expert per GPU the busiest GPU has 10 times the mean at 16 tokens and stays near 4.7 times from 1,024 on. If tokens chose evenly it would fall to 1.15. With eight experts per GPU it falls from 2.1 to 1.08.">
<text class="bs-tick" x="0" y="17">busiest GPU, times the mean</text>${ys}${xs}<text class="bs-tick" x="${(W + LEFT) / 2}" y="${H - 5}" text-anchor="middle">tokens in the batch</text>
<path fill="none" stroke="currentColor" class="bs-chance" d="${path("one even")}"/><path fill="none" stroke="currentColor" class="bs-one" d="${path("one")}"/><path fill="none" stroke="currentColor" class="bs-eight" d="${path("eight")}"/>
<text class="bs-real" x="${W - RIGHT}" y="${y(5.15)}" text-anchor="end">one expert per GPU</text>
<text class="bs-if" x="${W - RIGHT}" y="${y(2.75)}" text-anchor="end">the same, if tokens chose evenly</text>
<text class="bs-real" x="${x(17)}" y="${y(0.25)}">eight experts per GPU</text>
</svg>`;
}
