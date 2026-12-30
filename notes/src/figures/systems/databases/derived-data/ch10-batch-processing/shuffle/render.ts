// Markup for the shuffle: a row for each machine, a column for each reducer,
// and in each cell the file that the one wrote for the other.

import { esc } from "#lib/format.ts";
import { LOG } from "../flights.ts";
import { MACHINES, REDUCERS, shuffle, type Line, type Setup } from "./model.ts";

export const KEYS = LOG.map((l) => l.split(" ")[6]);
export const START: Setup = { by: "hash", early: false, end: "count" };

const CHOICES: { name: string; label: string; options: [string, string][] }[] = [
  { name: "early", label: "Each machine sends", options: [["no", "every line"], ["yes", "its own counts"]] },
  { name: "by", label: "A line goes to", options: [["hash", "the reducer given by its hash"], ["turn", "each reducer in turn"]] },
  { name: "end", label: "Each reducer runs", options: [["count", "uniq -c"], ["add", "a sum of the counts"]] },
];
export const picked = (s: Setup): Record<string, string> => ({ early: s.early ? "yes" : "no", by: s.by, end: s.end });

const line = (l: Line, early: boolean): string => `<span class="bs-line${l.key === "ATL" ? " bs-lit" : ""}">${early ? `${l.n} ` : ""}${esc(l.key)}</span>`;
const RS = Array.from({ length: REDUCERS }, (_, r) => r);

export function tableHtml(s: Setup): string {
  const o = shuffle(KEYS, s);
  const truth = shuffle(KEYS, START).rows.flat();
  const body = Array.from({ length: MACHINES }, (_, m) => `<tr><th scope="row">Machine ${"ABC"[m]}</th>${RS.map((r) => `<td>${o.files[m][r].map((l) => line(l, s.early)).join(" ")}</td>`).join("")}</tr>`).join("");
  const last = RS.map(
    (r) =>
      `<td>${o.rows[r]
        .map((x) => {
          const whole = truth.find((t) => t.key === x.key)!.n;
          return `<span class="bs-line${x.right ? "" : " bs-wrong"}${x.key === "ATL" ? " bs-lit" : ""}"${x.right ? "" : ` title="${whole} in all"`}>${x.n} ${esc(x.key)}</span>`;
        })
        .join(" ")}</td>`,
  ).join("");
  return `<thead><tr><td></td>${RS.map((r) => `<th scope="col">for reducer ${r}</th>`).join("")}</tr></thead><tbody>${body}</tbody><tfoot><tr><th scope="row">Reducer prints</th>${last}</tr></tfoot>`;
}

export function sayHtml(s: Setup): string {
  const o = shuffle(KEYS, s);
  return `<b>${o.sent}</b> lines are sent. ${o.wrong ? `<span class="bs-bad"><b>${o.wrong}</b> of 17 destinations get a wrong count.</span>` : "All counts are correct."}`;
}

export function render(): string {
  const now = picked(START);
  const sets = CHOICES.map(
    (c) =>
      `<fieldset><legend>${c.label}</legend>${c.options.map(([v, t]) => `<label><input type="radio" name="${c.name}" value="${v}"${now[c.name] === v ? " checked" : ""} disabled> ${t === "uniq -c" ? "<code>uniq -c</code>" : t}</label>`).join("")}</fieldset>`,
  ).join("");
  return `<div class="bs-sets">${sets}</div><table data-part="table">${tableHtml(START)}</table><p class="bs-say" data-part="say" aria-live="polite">${sayHtml(START)}</p>`;
}
