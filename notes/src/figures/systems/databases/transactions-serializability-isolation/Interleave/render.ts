import { ORDERS, edges, ending, reason, run, verdict } from "../Orders/model.ts";
import { heads, transcript } from "../Orders/transcript.ts";
import { START, canSwap, swap } from "./model.ts";

const LEVEL = "pg/READ COMMITTED";
/** Shown first: one swap from a serial order, and nobody is left on call. */
export const OPENING = swap(START, 2);
const at = (order: string) => run("oncall", false, LEVEL, ORDERS.indexOf(order));

export const wrongOrder = (order: string): boolean => verdict("oncall", at(order)) === "wrong";

export const stepsHtml = (order: string): string =>
  transcript("oncall", at(order), (i) =>
    canSwap(order, i) ? `<button type="button" class="il-swap" data-at="${i}" aria-label="Swap steps ${i + 1} and ${i + 2}" disabled><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" d="M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5"/></svg></button>` : "",
  );

export function endHtml(order: string): string {
  const r = at(order);
  const bad = wrongOrder(order);
  return `<b class="${bad ? "il-bad" : ""}">${ending("oncall", r)}</b> ${edges("oncall", r).map((e) => reason("oncall", e)).join(" ")}`;
}

export function triedHtml(tried: Set<string>): string {
  const wrong = [...tried].filter(wrongOrder).length;
  return `Orders shown so far: ${tried.size} of ${ORDERS.length}, ${wrong} with nobody left on call.`;
}

export const render = (order = OPENING): string => `<div class="tx-heads">${heads()}</div>
<ol class="tx" data-part="steps">${stepsHtml(order)}</ol>
<p class="il-end" data-part="end" aria-live="polite">${endHtml(order)}</p>
<p class="il-tried" data-part="tried">${triedHtml(new Set([order]))}</p>`;
