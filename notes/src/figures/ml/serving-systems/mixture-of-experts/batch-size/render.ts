// How much longer the layer takes than with an even split, by batch size, from the recorded picks.

import rows from "./curves.json" with { type: "json" };

const W = 640, H = 340, LEFT = 34, RIGHT = 12, TOP = 42, BOTTOM = 54, MAX = 3.5;
/** Tokens at which an expert's arithmetic takes as long as reading its weights. */
const EVEN = 295;
const first = Math.log2(rows[0].tokens), last = Math.log2(rows.at(-1)!.tokens);
const x = (tokens: number): number => LEFT + ((Math.log2(tokens) - first) / (last - first)) * (W - LEFT - RIGHT);
const y = (ratio: number): number => TOP + (1 - ratio / MAX) * (H - TOP - BOTTOM);
const path = (c: "picks" | "even"): string => rows.map((r, i) => `${i ? "L" : "M"}${x(r.tokens).toFixed(1)} ${y(r[c]).toFixed(1)}`).join("");

export function render(): string {
  const end = rows.at(-1)!;
  const ys = [0, 1, 2, 3].map((v) => `<path fill="none" stroke="currentColor" class="bs-grid" d="M${LEFT} ${y(v)}H${W - RIGHT}"/><text class="bs-tick" x="${LEFT - 7}" y="${y(v) + 5}" text-anchor="end">${v || ""}${v ? "×" : "0"}</text>`).join("");
  const xs = [4, 16, 64, 256, 1024, 16384].map((n) => `<text class="bs-tick" x="${x(n)}" y="${H - BOTTOM + 20}" text-anchor="${n === 16384 ? "end" : "middle"}">${n.toLocaleString("en-US")}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Four kinds of text in equal parts. With one expert per GPU the layer takes no longer than an even split up to about 90 tokens per GPU, then an increasing multiple, up to ${end.picks.toFixed(1)} times as long. With uniformly random routing it would never take more than ${Math.max(...rows.map((r) => r.even)).toFixed(1)} times as long.">
<text class="bs-tick" x="0" y="17">time for the layer, relative to an even split</text>${ys}${xs}<text class="bs-tick" x="${(W + LEFT) / 2}" y="${H - 5}" text-anchor="middle">tokens per GPU, on average</text>
<path fill="none" stroke="currentColor" class="bs-line" d="M${x(EVEN)} ${TOP - 8}V${y(0)}"/>
<text class="bs-if" x="${x(EVEN) - 10}" y="${TOP + 8}" text-anchor="end">reading takes longer</text><text class="bs-if" x="${x(EVEN) + 10}" y="${TOP + 8}">arithmetic takes longer</text>
<path fill="none" stroke="currentColor" class="bs-chance" d="${path("even")}"/><path fill="none" stroke="currentColor" class="bs-one" d="${path("picks")}"/>
<text class="bs-real" x="${W - RIGHT}" y="${y(end.picks) + 28}" text-anchor="end">all four texts mixed</text>
<text class="bs-if" x="${W - RIGHT}" y="${y(1) + 24}" text-anchor="end">uniformly random routing</text>
</svg>`;
}
