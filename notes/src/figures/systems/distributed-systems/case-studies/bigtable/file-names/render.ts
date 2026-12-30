// Markup for the bookkeeping figure: METADATA rows that name files, the files
// drawn over the rows they hold, and what each step had to copy.

import { esc } from "#lib/format.ts";
import { apply, canDo, start, type Op, type Step, type Store } from "../webtable/files.ts";

export const OPS: [Op, string][] = [
  ["split", "Split"],
  ["merge", "Merge files"],
  ["flush", "Write out memory"],
  ["crash", "Crash server"],
];

export interface State {
  store: Store;
  chosen: number;
  steps: Step[];
}

/** Opens with the first of two tablets already split. */
export function opening(): State {
  const first = apply(start(), 0, "split");
  return { store: first.store, chosen: first.chosen, steps: [first.step] };
}

export function act(s: State, op: Op): State {
  if (!canDo(s.store, s.chosen, op)) return s;
  const next = apply(s.store, s.chosen, op);
  return { store: next.store, chosen: next.chosen, steps: [...s.steps, next.step] };
}

export const size = (bytes: number): string => (bytes ? `${(bytes / 1024).toFixed(1)} KB` : "0 bytes");
const pct = (x: number): string => `${(x * 100).toFixed(2)}%`;
const sum = (cells: readonly { bytes: number }[]): number => cells.reduce((n, c) => n + c.bytes, 0);

export function rowsHtml(s: State): string {
  return s.store.entries
    .map((e, i) => {
      const last = i === s.store.entries.length - 1 ? s.store.rows.at(-1)! : s.store.rows[e.to - 1];
      const on = e.id === s.chosen;
      return `<button type="button" class="bf-entry" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-entry="${e.id}"><span class="bf-end">up to <code>${esc(last)}</code></span><span class="bf-server">server ${e.server}</span><span class="bf-files">${e.files.join(" ") || "no file"}</span></button>`;
    })
    .join("");
}

export function drawingHtml(s: State): string {
  const { store } = s;
  const n = store.rows.length;
  const rank = new Map(store.rows.map((r, i) => [r, i]));
  const bands = store.entries
    .map((e) => `<i class="bf-band${e.id === s.chosen ? " bf-on" : ""}" style="left:${pct(e.from / n)};width:calc(${pct((e.to - e.from) / n)} - 3px)"><span>${e.server}</span></i>`)
    .join("");
  const memory = store.entries.map((e) => (e.memory.length ? `<i class="bf-mem" style="left:${pct(e.from / n)};width:calc(${pct((e.to - e.from) / n)} - 3px)"><span>${size(sum(e.memory))}</span></i>` : "")).join("");
  const files = store.files
    .map((f) => {
      const ranks = f.cells.map((c) => rank.get(c.row)!);
      const lo = Math.min(...ranks);
      const hi = Math.max(...ranks) + 1;
      const named = store.entries.some((e) => e.files.includes(f.name));
      const parts = store.entries
        .filter((e) => e.from < hi && e.to > lo)
        .map((e) => {
          const a = Math.max(lo, e.from);
          const b = Math.min(hi, e.to);
          return `<i class="${e.files.includes(f.name) ? "bf-live" : "bf-stale"}" style="left:${pct(a / n)};width:calc(${pct((b - a) / n)} - 3px)"></i>`;
        })
        .join("");
      return `<div class="bf-line"><span>${f.name}</span><span class="bf-track">${parts}</span><em>${named ? size(sum(f.cells)) : "deleted"}</em></div>`;
    })
    .join("");
  return `<div class="bf-line"><span>server</span><span class="bf-track">${bands}</span><em></em></div>
<div class="bf-line"><span>memory</span><span class="bf-track">${memory}</span><em>${size(sum(store.entries.flatMap((e) => e.memory)))}</em></div>${files}`;
}

const TITLE: Record<Op, string> = { split: "Split", merge: "Merge", flush: "Write out", crash: "Crash" };

/** What the last step did, and what it copied. */
export function stepHtml(s: State): string {
  const x = s.steps.at(-1)!;
  const copied = `<b>${size(x.written)}</b> written to files${x.replayed ? `, <b>${size(x.replayed)}</b> read from the log` : ""}`;
  return `<span><strong>${TITLE[x.op]}.</strong> ${esc(x.text)}</span> <span>${copied}</span>`;
}

export const can = (s: State, op: Op): boolean => canDo(s.store, s.chosen, op);

export function render(): string {
  const s = opening();
  const ops = OPS.map(([op, label]) => `<button type="button" data-op="${op}" disabled>${label}</button>`).join("");
  return `<p class="bf-ops"><span data-part="ops">${ops}</span><button type="button" class="bf-again" data-part="again" disabled>Start again</button></p>
<p class="bf-step" data-part="step" aria-live="polite">${stepHtml(s)}</p>
<p class="bf-title">METADATA</p>
<div class="bf-rows" role="radiogroup" aria-label="Tablets" data-part="rows">${rowsHtml(s)}</div>
<div class="bf-drawing" data-part="drawing" role="img" aria-label="Files drawn over the rows they hold">${drawingHtml(s)}</div>`;
}
