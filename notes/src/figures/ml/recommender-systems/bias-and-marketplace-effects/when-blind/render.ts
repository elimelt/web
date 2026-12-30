// Five estimators judge the better and the worse model on the same recorded
// logs: its mean estimate on logs with no informative row, and how often its advice is right over
// all logs. data.json is made from gain.py's results by figure_data.py.

import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

export type Model = "better" | "worse";
export interface Cell {
  /** Share of logs in which it says the new model is better, and in which it says nothing. */
  yes: number;
  none: number;
  /** Average estimate on the blind logs, in points; null when there is none. */
  blind: number | null;
}
type Side = { truth: number; blind: number } & Record<string, Cell>;
export interface Setting {
  eps: number;
  n: number;
  better: Side;
  worse: Side;
}

export const settings = data.settings as unknown as Setting[];
export const RATES = [...new Set(settings.map((s) => s.eps))];
export const SIZES = [...new Set(settings.map((s) => s.n))];
export const REPS = data.reps;
export const find = (eps: number, n: number): Setting => settings.find((s) => s.eps === eps && s.n === n)!;

const ROWS: [string, string, string][] = [
  ["ips", "IPS", "missing rows count as 0"],
  ["snips", "SNIPS", "missing rows resemble the rest"],
  ["dm", "Direct method", "rewards are predicted"],
  ["dr", "Doubly robust", "predictions corrected by the log"],
  ["differ", "SNIPS, differing rows", "no estimate if rows are missing"],
];

/** Logs in 100 with the right advice, the wrong one and none; they add up to 100. */
export function tally(c: Cell, m: Model): { right: number; wrong: number; none: number } {
  const none = Math.round(100 * c.none);
  const yes = Math.min(100 - none, Math.round(100 * c.yes));
  const no = 100 - none - yes;
  return m === "better" ? { right: yes, wrong: no, none } : { right: no, wrong: yes, none };
}

const signed = (x: number): string => {
  const s = Math.abs(x) < 1 && Math.abs(x) >= 0.05 ? Math.abs(x).toFixed(1) : Math.abs(x).toFixed(0);
  return Number(s) === 0 ? "0" : `${x < 0 ? "−" : "+"}${s.replace(/\.0$/, "")}`;
};

const SAY: Record<string, string> = { right: "right", wrong: "wrong", none: "no estimate" };

/** One line of 100 logs. A part too narrow for its number goes without; the label for readers has them all. */
export function barHtml(c: Cell, m: Model): string {
  const t = tally(c, m);
  const parts = (["right", "wrong", "none"] as const).filter((k) => t[k]);
  const says = parts.map((k) => `${SAY[k]} in ${t[k]}`).join(", ");
  return `<div class="wb-bar" role="img" aria-label="${m} model: of 100 logs, ${says}">${parts.map((k) => `<span class="wb-${k}" style="width:${t[k]}%">${t[k] >= 7 ? t[k] : ""}</span>`).join("")}</div>`;
}

export function gridHtml(s: Setting): string {
  const head = (m: Model) => `<p class="wb-head">${m === "better" ? "Better" : "Worse"} model, ${s[m].truth > 0 ? "+" : "−"}${Math.abs(s[m].truth).toFixed(1)}</p>`;
  const blind = (c: Cell) => (c.blind === null ? `<span class="wb-nothing">none</span>` : `<b>${signed(c.blind)}</b>`);
  const rows = ROWS.map(([key, name, how]) => {
    const [a, b] = [s.better[key], s.worse[key]];
    const silent = a.blind === null && b.blind === null;
    return `<div class="wb-row"><p class="wb-name"><b>${name}</b><span>${how}</span></p>
<p class="wb-says"><span class="wb-small">Uninformative log: </span>${silent ? `<span class="wb-nothing">${s.better.blind || s.worse.blind ? "no estimate" : "no such log"}</span>` : `${blind(a)}<span class="wb-or"> or </span>${blind(b)}`}</p>
<div class="wb-cell"><span class="wb-small">Better</span>${barHtml(a, "better")}</div><div class="wb-cell"><span class="wb-small">Worse</span>${barHtml(b, "worse")}</div></div>`;
  });
  return `<div class="wb-row wb-top"><span></span><p class="wb-head">Uninformative log<span>better or worse model</span></p>${head("better")}${head("worse")}</div>${rows.join("")}`;
}

const pick = (name: string, values: number[], chosen: number, show: (v: number) => string, says: string) =>
  `<select name="${name}" aria-label="${says}" disabled>${values.map((v) => `<option value="${v}"${v === chosen ? " selected" : ""}>${show(v)}</option>`).join("")}</select>`;

export function render(): string {
  const s = find(0.05, 1000);
  return `<p class="wb-setting">Logs of ${pick("size", SIZES, s.n, count, "Rows in each log")} rows, with ${pick("rate", RATES, s.eps, (v) => `${Math.round(100 * v)}%`, "Share of random answers")} random answers</p>
<p class="wb-key"><span>Of 100 logs, the advice to ship or not is</span> <span><i class="wb-right"></i>right</span> <span><i class="wb-wrong"></i>wrong</span> <span><i class="wb-none"></i>not given</span></p><div data-part="grid">${gridHtml(s)}</div>`;
}
