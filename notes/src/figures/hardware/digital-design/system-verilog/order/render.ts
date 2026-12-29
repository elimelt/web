// Markup of the clocked block and of the three flip-flops it describes.

import { esc } from "#lib/format.ts";
import { dot, name, wire } from "../gates/gates.ts";
import { FROM, isChain, REGS, say, START, wiring, type Block, type Sig } from "./model.ts";

export const gripLabel = (b: Block, i: number): string => `${REGS[i]} ${b.ops[i]} ${FROM[i]}, line ${b.order.indexOf(i) + 1} of 3. Arrow keys move it.`;
const opLabel = (op: string): string => (op === "=" ? "Blocking. Press for <=" : "Nonblocking. Press for =");

const GRIP = `<svg viewBox="0 0 8 14" aria-hidden="true">${[2, 7, 12].map((y) => `<circle cx="2" cy="${y}" r="1.2"/><circle cx="6" cy="${y}" r="1.2"/>`).join("")}</svg>`;

export function linesHtml(b: Block): string {
  return b.order
    .map((i) => `<li data-id="${i}"><button type="button" class="so-grip" aria-label="${esc(gripLabel(b, i))}" disabled>${GRIP}</button><code>${REGS[i]}</code><button type="button" class="so-op" aria-label="${esc(opLabel(b.ops[i]))}" disabled>${esc(b.ops[i])}</button><code>${FROM[i]};</code></li>`)
    .join("");
}

/** Left sides of the flip-flops, and where each signal can be picked up. */
const LEFT = { q1: 62, q2: 172, q3: 282 };
const W = 46;
const Y = 78;
const tap = (s: Sig): number => (s === "d" ? 34 : LEFT[s] + W + 14);

/** A wire from the neighbour on the left runs straight in; any other goes over the top, in orange. */
export function flopsSvg(b: Block): string {
  const w = wiring(b);
  const out = [wire(`M24,${Y} H${tap("d")}`), name(18, Y + 5, "d", "sv-end")];
  const over: Sig[] = [];
  REGS.forEach((r, i) => {
    const x = LEFT[r];
    const from = w[r];
    if (from === FROM[i]) out.push(wire(`M${tap(from)},${Y} H${x}`));
    else {
      over.push(from);
      out.push(wire(`M${tap(from)},${Y} V30 H${x - 18} V${Y} H${x}`, "sv-unmeant"));
    }
    out.push(wire(`M${x + W},${Y} H${tap(r)}`), name(x + W + 14, Y + 18, r, "sv-mid"));
    out.push(`<rect class="sv-box" x="${x}" y="${Y - 24}" width="${W}" height="66" rx="2"/>`, name(x + 6, Y + 5, "D", "sv-pin"), name(x + W - 6, Y + 5, "Q", "sv-pin sv-end"));
    out.push(wire(`M${x},${Y + 22} l8,6 l-8,6`), wire(`M${x - 14},${Y + 60} V${Y + 28} H${x}`));
  });
  out.push(wire(`M24,${Y + 60} H${LEFT.q3 - 14}`), name(2, Y + 82, "clk"), ...[...new Set(over)].map((s) => dot(tap(s), Y, "sv-unmeant")));
  return out.join("");
}

export function sayHtml(b: Block, tried: number, chains: number): string {
  const done = isChain(wiring(b));
  return `<span class="${done ? "so-chain" : ""}">${say(wiring(b))}</span> <span class="so-tried">${tried} of 6 orders tried with these operators, ${chains === 0 ? (tried === 1 ? "and it doesn't work" : "none works") : tried === 1 ? "and it works" : chains === tried ? "all work" : chains === 1 ? "1 works" : `${chains} work`}.</span>`;
}

export const render = (): string => `<div class="so-both"><div class="so-code"><code>always_ff @(posedge clk) begin</code>
<ol data-part="lines">${linesHtml(START)}</ol>
<code>end</code></div>
<svg class="sv-svg" data-part="flops" viewBox="0 14 356 152" role="img" aria-label="The flip-flops the block describes. The sentence below says how they are wired.">${flopsSvg(START)}</svg></div>
<p data-part="say" aria-live="polite">${sayHtml(START, 1, 0)}</p>`;
