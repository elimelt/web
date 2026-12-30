// Markup for the prompt order figure: the parts, which can be dragged, and the
// six prompts that order produces, blue where an earlier prompt already has
// the same prefix.

import { esc } from "#lib/format.ts";
import { BLOCK, KEEP, PARTS, serve, type Outcome } from "./model.ts";

/** One scale for every state, so a shorter prompt is drawn shorter. */
const WIDEST = Math.max(...serve(PARTS.map((p) => p.id), false).bars.map((b) => b.total));
const SHORT: Record<string, string> = { user: "profile", tools: "tools", history: "turn", rules: "instructions" };

const label = (id: string): string => PARTS.find((p) => p.id === id)!.label;

export const placeLabel = (order: string[], i: number): string => `${label(order[i])}, place ${i + 1} of ${order.length}. Arrow keys move it.`;

export function partsHtml(order: string[], live: boolean): string {
  return order
    .map((id, i) => {
      if (id === "message") return `<li class="po-part po-fixed" data-id="message" title="Stays last">${esc(label(id))}</li>`;
      return `<li class="po-part" data-id="${id}"${live ? ' tabindex="0"' : ""} role="button" aria-label="${esc(placeLabel(order, i))}">${esc(label(id))}</li>`;
    })
    .join("");
}

export function barsHtml(o: Outcome): string {
  // On a phone there is no room for names, and numbers tie the wider parts of the first bar to the list above.
  const places = [...new Set(o.bars[0].pieces.map((p) => p.part))];
  return o.bars
    .map((b, r) => {
      // The first prompt reuses nothing, so its parts are whole and can carry their names.
      const pieces = b.pieces.map((p) => `<i class="${p.reused ? "po-reused" : "po-computed"}" data-part-id="${p.part}"${r || p.tokens < 100 ? "" : ` data-n="${places.indexOf(p.part) + 1}"`} style="width:${((p.tokens / WIDEST) * 100).toFixed(2)}%">${r ? "" : (SHORT[p.part] ?? "")}</i>`).join("");
      return `<div class="po-row"><span class="po-user">${b.user}</span><span class="po-bar" role="img" aria-label="${b.reused} of ${b.total} tokens reused">${pieces}</span></div>`;
    })
    .join("");
}

export function scoreHtml(o: Outcome, best: number, trimmed = false): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const done = o.computed === best;
  return `<b>${n(o.computed)}</b> of ${n(o.total)} tokens computed.${done ? ` <span class="po-done">No order computes fewer${trimmed ? ` with ${KEEP} turns` : ""}.</span>` : ""}`;
}

export function render(): string {
  const order = PARTS.map((p) => p.id);
  const o = serve(order, false);
  return `<ol class="po-parts" data-part="parts">${partsHtml(order, false)}</ol>
<div class="po-bars" data-part="bars">${barsHtml(o)}</div>
<div class="po-foot"><span data-part="score" aria-live="polite">${scoreHtml(o, -1)}</span><label class="po-trim"><input type="checkbox" name="trim" disabled> keep only the last ${KEEP} turns</label></div>
<p class="po-key">Reuse is in blocks of ${BLOCK} tokens, so up to ${BLOCK - 1} tokens before a difference are computed again.</p>`;
}
