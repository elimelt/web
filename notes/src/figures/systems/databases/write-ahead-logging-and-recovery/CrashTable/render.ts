// Markup for the crash table. Time runs down; the log and the two pages each
// have a column, and recovery happens in the same columns below the crash.

import { count } from "../../../../../lib/format.ts";
import { PAGES, START, STEPS, crash, tally, type Act, type Outcome, type PageId, type Rules, type Tally, type Writes } from "./model.ts";

export interface State {
  /** Page writes after every step, also those below the crash, which come back when it moves down. */
  writes: number[];
  /** The power fails after this many steps. */
  at: number;
  rules: Rules;
}

export const OPENING: State = { writes: [0, 0, 0, 1, 0, 0], at: 5, rules: { logFirst: true, commitFlushes: true, compares: true } };

export const RULES: { id: keyof Rules; label: string }[] = [
  { id: "logFirst", label: "Flush the log, then write a page" },
  { id: "commitFlushes", label: "Flush the log, then say “done”" },
  { id: "compares", label: "Redo only what a page hasn’t seen" },
];

const signed = (d: number): string => (d < 0 ? `−${-d}` : `+${d}`);
const stepText = (i: number): string => {
  const { tx, page, delta } = STEPS[i];
  return page ? `${tx}: ${page} ${signed(delta!)}` : `${tx} commits, “done”`;
};

export const alive = (s: State): Writes => s.writes.slice(0, s.at);

function cell(s: State, o: Outcome, i: number, p: PageId, live: boolean): string {
  const bit = PAGES.indexOf(p) + 1;
  const on = (s.writes[i] & bit) > 0;
  // Below the crash nothing runs, so there is no value to show.
  const n = o.memory[i]?.[p].n;
  const what = n === undefined ? `write the ${p} page here` : `${p} page, ${n} in memory after step ${i + 1}, ${on ? "written to disk" : "not written"}`;
  return `<td><button type="button" class="ct-page" data-key="${i}-${p}" data-step="${i}" data-bit="${bit}" aria-pressed="${on}" aria-label="${what}"${live ? "" : " disabled"}>${n ?? "&nbsp;"}</button></td>`;
}

function line(at: number): string {
  const text = at ? `after “${stepText(at - 1)}”` : "before anything happens";
  return `<tr class="ct-line"><td colspan="4"><span class="ct-handle" data-key="line" role="slider" tabindex="0" aria-label="Where the power fails" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="${STEPS.length}" aria-valuenow="${at}" aria-valuetext="${text}">power fails <span aria-hidden="true">↕</span></span></td></tr>`;
}

export function stepsHtml(s: State, o: Outcome, live: boolean): string {
  const rows = STEPS.map((_, i) => {
    const gone = i >= s.at;
    const kept = i < o.flushed;
    const record = `<span class="ct-rec${kept ? " ct-kept" : ""}" title="${kept ? "on disk" : "only in memory"}">${i + 1}</span>`;
    return `<tr class="ct-step${gone ? " ct-gone" : ""}" data-row="${i}"><th scope="row">${stepText(i)}</th><td>${gone ? "" : record}</td>${PAGES.map((p) => cell(s, o, i, p, live)).join("")}</tr>`;
  });
  const start = `<tr class="ct-start"><th scope="row">At the start</th><td></td>${PAGES.map((p) => `<td><span class="ct-page ct-on">${START[p]}</span></td>`).join("")}</tr>`;
  rows.splice(s.at, 0, line(s.at));
  return start + rows.join("");
}

const upTo = (lsn: number): string => (lsn > 1 ? `1–${lsn}` : "1");
// What the page has seen already is skipped.
const act = (a: Act): string => `<span class="ct-act ct-${a.kind}">${a.kind === "has" ? "skip" : a.kind} ${signed(a.delta)}</span>`;

export function afterHtml(o: Outcome): string {
  const log = o.flushed ? upTo(o.flushed) : "empty";
  const disk = PAGES.map((p) => `<td><span class="ct-page ct-on">${o.disk[p].n}</span><small>${o.disk[p].lsn ? `has seen ${upTo(o.disk[p].lsn)}` : "has seen none"}</small></td>`).join("");
  const work = PAGES.map((p) => `<td>${o.acts[p].map(act).join("") || "–"}</td>`).join("");
  const end = PAGES.map((p) => `<td class="ct-final">${o.final[p]}</td>`).join("");
  return `<tr class="ct-found"><th scope="row">Found on disk</th><td>${o.flushed ? `<span class="ct-rec ct-kept">${log}</span>` : `<small>${log}</small>`}</td>${disk}</tr>
<tr><th scope="row">Recovery</th><td></td>${work}</tr>
<tr class="ct-end"><th scope="row">After recovery</th><td></td>${end}</tr>`;
}

export function verdict(s: State, o: Outcome): string {
  if (o.lost) {
    const gone = o.told.filter((t) => !o.kept.includes(t));
    return gone.length > 1 ? "Noor and Leo were told “done”, and both sales are gone." : `${gone[0]} was told “done”, and the sale is gone.`;
  }
  if (o.mixed) {
    const { stock, sold } = o.final;
    if (stock + sold !== 10) return `${stock} in stock and ${sold} sold make ${stock + sold}. There were 10 mugs.`;
    const want = { none: 0, Noor: 2, "Noor,Leo": 5 }[o.kept.join() || "none"];
    return `The pages say ${sold} were sold. The sales that committed come to ${want}.`;
  }
  if (o.kept.length === 2) return "Both sales are whole.";
  if (o.kept.length === 1) return s.at > 3 ? "Noor’s sale is whole. Leo’s is gone, and nobody had told him “done”." : "Noor’s sale is whole.";
  return "Everything is as it was before, and nobody had been told “done”.";
}

export function tallyHtml(t: Tally, rules: Rules, live: boolean): string {
  if (!t.wrong) return `All ${count(t.ways)} ways to write these pages and lose power end right.`;
  const parts = [t.lost ? `${count(t.lost)} lose a sale` : "", t.mixed ? `${count(t.mixed)} leave wrong pages` : ""].filter(Boolean);
  const none = !t.mixed ? ". No page is ever wrong" : !t.lost && !rules.logFirst && rules.compares ? ". No sale that was “done” is ever lost" : "";
  return `Of ${count(t.ways)} ways to write these pages and lose power, ${parts.join(" and ")}${none}. <button type="button" class="ct-show" data-key="show"${live ? "" : " disabled"}>Show one</button>`;
}

export function render(): string {
  const s = OPENING;
  const o = crash(alive(s), s.rules);
  const rules = RULES.map((r) => `<label><input type="checkbox" name="${r.id}" checked disabled> ${r.label}</label>`).join("");
  return `<table class="ct-table"><thead><tr><td></td><th scope="col">log</th><th scope="col">stock page</th><th scope="col">sold page</th></tr></thead>
<tbody data-part="steps">${stepsHtml(s, o, false)}</tbody>
<tbody class="ct-after" data-part="after">${afterHtml(o)}</tbody></table>
<p class="ct-verdict" data-part="verdict" aria-live="polite">${verdict(s, o)}</p>
<fieldset class="ct-rules"><legend>Rules</legend>${rules}</fieldset>
<p class="ct-tally" data-part="tally">${tallyHtml(tally(s.rules), s.rules, false)}</p>`;
}
