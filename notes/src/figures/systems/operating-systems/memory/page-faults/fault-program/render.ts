// Markup of the step program: one row a step, with every page's entry after it.

import { type Cell, type Row, type Step, parse, run } from "./model.ts";

export const PAGES = 8;
export const MOST = 9;
export const START = parse("rawa");

export function words(s: Step): string {
  if (s.op === "fork") return "fork a child";
  if (s.op === "exit") return "child exits";
  const range = s.range === "all" ? `all ${PAGES}` : `${s.range} ${PAGES / 2}`;
  return s.child ? `child ${s.op}s ${range}` : `${s.op} ${range}`;
}

const DID = { "zero page": "page of zeros mapped", "new frame": "new frame, zeroed", copy: "frame copied", unlock: "made writable again" };

const cell = (c: Cell): string => {
  const look = !c.entry ? "none" : !c.entry.frame ? "zero" : c.entry.writable ? "own" : "locked";
  return `<i class="fp-${look}${c.fault ? " fp-fault" : ""}">${look === "zero" ? "0" : ""}</i>`;
};

const strip = (who: string, cells: Cell[] | null): string => `<span class="fp-strip" aria-hidden="true"${cells && who ? ` data-who="${who}"` : ""}>${(cells ?? []).map(cell).join("")}</span>`;

export function rowsHtml(rows: Row[], live: boolean): string {
  const child = rows.some((r) => r.child);
  const two = child ? " fp-two" : "";
  const head = `<li class="fp-head${two}" aria-hidden="true"><span></span><span class="fp-strip">${child ? "parent’s pages" : "its pages"}</span>${child ? `<span class="fp-strip">child’s pages</span>` : ""}<span>faults</span></li>`;
  return head + rows
    .map((r, n) => {
      const kinds = [...new Set([...r.parent, ...(r.child ?? [])].flatMap((c) => c.fault ?? []))];
      const acts = r.step.op !== "fork" && r.step.op !== "exit" && r.step.op !== "drop";
      return `<li class="fp-row${two}"><span class="fp-step"><span>${words(r.step)}</span>${live ? `<button type="button" data-remove="${n}" aria-label="Remove step ${n + 1}, ${words(r.step)}">×</button>` : ""}</span>${strip(child ? "parent" : "", r.parent)}${child ? strip("child", r.child) : ""}<span class="fp-count${r.faults ? " fp-some" : ""}"><b>${acts ? r.faults : "–"}</b> <small>${kinds.map((k) => DID[k]).join(", ")}</small></span></li>`;
    })
    .join("");
}

export function totalHtml(rows: Row[]): string {
  const faults = rows.reduce((n, r) => n + r.faults, 0);
  const frames = rows.at(-1)?.frames ?? 0;
  return `<b>${faults}</b> faults in all, ${frames} frame${frames === 1 ? "" : "s"} in use at the end`;
}

const ADD: [string, string][] = [["ra", "read all"], ["wa", "write all"], ["rh", "read first 4"], ["wh", "write first 4"], ["da", "drop all"], ["fx", "fork"], ["Ra", "child reads all"], ["Wa", "child writes all"], ["Fx", "child exits"]];

/** The steps that can follow: a child's only while there is one. */
export function addHtml(rows: Row[]): string {
  const child = !!rows.at(-1)?.child;
  const full = rows.length >= MOST;
  return ADD.filter(([code]) => (code === "fx" ? !child : /[A-Z]/.test(code) ? child : true))
    .map(([code, label]) => `<button type="button" data-add="${code}"${full ? " disabled" : ""}>${label}</button>`)
    .join("");
}

export function render(): string {
  const rows = run(START, PAGES);
  return `<ol class="fp-rows" data-part="rows">${rowsHtml(rows, false)}</ol>
<p class="fp-total" data-part="total" aria-live="polite">${totalHtml(rows)}</p>
<div class="fp-add" data-part="add" hidden></div>
<p class="fp-key" aria-hidden="true"><span><i class="fp-none"></i> no entry</span> <span><i class="fp-zero">0</i> shared page of zeros, read-only</span> <span><i class="fp-own"></i> frame, writable</span> <span><i class="fp-locked"></i> frame, read-only</span> <span><i class="fp-none fp-fault"></i> faulted in this step</span></p>`;
}
