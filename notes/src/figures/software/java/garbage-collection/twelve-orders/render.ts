// Markup for the twelve orders: the chosen one as five drawings of the heap,
// then all twelve as lists with the event that turned C grey marked.

import { ORDERS, film, foundAt, type Barrier, type Frame } from "./model.ts";

/** The order that frees C when there is no barrier, and the one shown first. */
export const LOST = ORDERS.findIndex((o) => foundAt(o, "none") < 0);
export const BARRIERS: [Barrier, string][] = [["none", "no barrier"], ["insertion", "insertion barrier"], ["deletion", "deletion barrier"]];

const AT = { A: [17, 17], B: [17, 63], C: [73, 40] } as const;
const R = 12;

function arrow(from: "A" | "B"): string {
  const [x1, y1] = AT[from];
  const [x2, y2] = AT.C;
  const d = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const p = (k: number, side = 0): string => `${(x1 + ux * k - uy * side).toFixed(1)} ${(y1 + uy * k + ux * side).toFixed(1)}`;
  const tip = d - R - 3;
  return `<path class="to-arrow" d="M${p(R + 1)}L${p(tip)}M${p(tip - 5, 3.5)}L${p(tip)}L${p(tip - 5, -3.5)}"/>`;
}

function heap(s: Frame, lost: boolean): string {
  const nodes = (["A", "B", "C"] as const).map((n) => {
    const [x, y] = AT[n];
    const ring = lost && n === "C" ? `<circle class="to-ring" cx="${x}" cy="${y}" r="${R + 4}"/>` : "";
    return `${ring}<circle class="to-${s.color[n]}" cx="${x}" cy="${y}" r="${R}"/><text class="to-on-${s.color[n]}" x="${x}" y="${y + 4.2}">${n}</text>`;
  });
  return `<svg viewBox="0 0 92 80" aria-hidden="true">${s.toC.A ? arrow("A") : ""}${s.toC.B ? arrow("B") : ""}${nodes.join("")}</svg>`;
}

export function strip(k: number, barrier: Barrier): string {
  const frames = film(ORDERS[k], barrier);
  const lost = foundAt(ORDERS[k], barrier) < 0;
  return frames.map((s, i) => `<li>${heap(s, lost && i === 4)}<code>${i ? ORDERS[k][i - 1] : "before"}</code></li>`).join("");
}

export function says(k: number, barrier: Barrier): string {
  const at = foundAt(ORDERS[k], barrier);
  if (at < 0) return "Nothing turned C grey. It is still white when the marker runs out of grey objects, so it is freed, and A.f points at free memory.";
  const event = ORDERS[k][at];
  const why = event.startsWith("scan") ? `The marker finds C at <code>${event}</code>` : `The barrier turns C grey at <code>${event}</code>`;
  return `${why}, so C is kept.`;
}

export function cards(barrier: Barrier, chosen: number): string {
  return ORDERS.map((o, k) => {
    const at = foundAt(o, barrier);
    const lines = o.map((e, i) => `<span class="${e.startsWith("scan") ? "to-marker" : "to-program"}${i === at ? " to-found" : ""}">${e}</span>`).join("");
    return `<button type="button" data-k="${k}" aria-pressed="${k === chosen}"${at < 0 ? ' class="to-lost"' : ""} aria-label="${o.join(", ")}: ${at < 0 ? "C is freed" : `C is found at ${o[at]}`}" disabled>${lines}<b>${at < 0 ? "frees C" : ""}</b></button>`;
  }).join("");
}

export function render(): string {
  const pick = BARRIERS.map(([b, name]) => `<button type="button" data-barrier="${b}" aria-pressed="${b === "none"}" disabled>${name}</button>`).join("");
  return `<ol class="to-strip" data-part="strip">${strip(LOST, "none")}</ol>
<p class="to-says" data-part="says" aria-live="polite">${says(LOST, "none")}</p>
<div class="to-pick" role="group" aria-label="Write barrier">${pick}</div>
<div class="to-cards" data-part="cards">${cards("none", LOST)}</div>
<p class="to-key">Each list is one order, read downwards. <span style="white-space:nowrap"><i></i> the event</span> that turned C grey</p>`;
}
