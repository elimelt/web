// Markup for the flush lanes: the disk on top, one line per client below, time
// to the right. Positions are percentages, so the drawing fits any width.

import { FLUSH, average, simulate } from "./model.ts";

export const CLIENTS = [1, 2, 4, 8];
export const OPENING = 4;
/** Commits per flush on PostgreSQL 16, mean of three runs (groupcommit.jsonl). */
export const MEASURED: Record<number, number> = { 1: 1.0, 2: 1.0, 4: 1.99, 8: 3.52 };
/** Microseconds drawn. */
const SPAN = 700;

export function lanesHtml(n: number): string {
  const { commits, flushes } = simulate(n, 4000);
  const from = flushes[7].start - 20;
  const box = (a: number, b: number): string | null => {
    const l = Math.max(0, (a - from) / SPAN);
    const r = Math.min(1, (b - from) / SPAN);
    return r > l ? `left:${(l * 100).toFixed(2)}%;width:${((r - l) * 100).toFixed(2)}%` : null;
  };
  const bar = (cls: string, a: number, b: number, text = ""): string => {
    const at = box(a, b);
    return at ? `<i class="${cls}" style="${at}">${text}</i>` : "";
  };
  // A number is printed only where the whole flush is in view.
  const disk = flushes
    .map((f, i) => bar("fl-flush", f.start, f.start + FLUSH, f.start >= from && f.start + FLUSH <= from + SPAN ? String(f.carried) : ""))
    .join("");
  const lanes = Array.from({ length: n }, (_, c) => {
    const mine = commits.filter((x) => x.client === c);
    const bars = mine.map((x) => bar("fl-work", x.begin, x.ready) + bar("fl-wait", x.ready, x.aboard) + bar("fl-flush", x.aboard, x.done)).join("");
    return `<div class="fl-lane"><span>${c ? "" : n > 1 ? "clients" : "client"}</span><div>${bars}</div></div>`;
  }).join("");
  return `<div class="fl-lane fl-disk"><span>disk</span><div>${disk}</div></div>${lanes}`;
}

const plain = (x: number): string => String(Number(x.toFixed(1)));

export function scoreHtml(n: number): string {
  return `<b>${plain(average(n))}</b> ${n > 2 ? "commits" : "commit"} per flush on average in this model, <b>${plain(MEASURED[n])}</b> on PostgreSQL`;
}

export function render(): string {
  const buttons = CLIENTS.map((n) => `<button type="button" data-n="${n}" aria-pressed="${n === OPENING}" disabled>${n}</button>`).join("");
  return `<div class="fl-top"><span class="fl-pick" role="group" aria-label="Clients">Clients ${buttons}</span></div>
<div class="fl-lanes" data-part="lanes" role="img" aria-label="Commits waiting for flushes, over 0.7 milliseconds">${lanesHtml(OPENING)}</div>
<p class="fl-key"><i class="fl-work"></i> running a statement <i class="fl-wait"></i> waiting <i class="fl-flush"></i> on a flush, 0.11 ms each. A number counts the commits on that flush.</p>
<p class="fl-score" data-part="score" aria-live="polite">${scoreHtml(OPENING)}</p>`;
}
