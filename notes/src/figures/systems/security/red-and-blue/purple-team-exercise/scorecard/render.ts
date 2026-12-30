import { CHANGED, COUNT, LABELS, RULES, RUNS, SPAN, refused, result, verdict, type Step } from "./model.ts";

const NAMES = ["First run", "Second run", "Third run"];
const W = 248;
const x = (t: number): string => (6 + (t / SPAN) * (W - 12)).toFixed(1);

/** Red's sheet above, the log below, on one scale of seconds. */
function strip(s: Step): string {
  const acts = s.acts.map((t) => `<circle cx="${x(t)}" cy="8" r="3"/>`).join("");
  const lines = s.lines
    .map(([t, event]) => {
      const at = Number(x(t));
      return refused(event) ? `<path d="M${at - 2.7} 19.5l5.4 7M${at + 2.7} 19.5l-5.4 7"/>` : `<path d="M${at} 17.5v11"/>`;
    })
    .join("");
  const rang = s.alerts[0];
  const alarm = rang ? `<g class="alarm"><path d="M${x(rang.after)} -8v39"/><path class="flag" d="M${x(rang.after)} -8l10 4.5l-10 4.5z"/></g>` : "";
  return `<svg viewBox="0 -9 ${W} 41" aria-hidden="true"><path class="base" d="M0 31.5H${W}"/><g class="acts">${acts}</g><g class="lines">${lines}</g>${alarm}</svg>`;
}

/** Whether another rule raised the alarm in the third run than in the second. */
const changedAgain = (i: number): boolean => RUNS[2][i].alerts[0]?.rule !== RUNS[1][i].alerts[0]?.rule;

function cell(run: number, i: number): string {
  const s = RUNS[run][i];
  const v = verdict(s);
  const words = [v.stopped ? "<b>stopped</b>" : "", v.lines === "no line" ? "<i>no line</i>" : v.lines, v.lines === "no line" ? "" : v.alarm === "no alarm" ? "<i>no alarm</i>" : `<em>${v.alarm}</em>`];
  // The third run has no column of its own: only a row that it changed says so.
  const later = run === 1 && changedAgain(i) ? `<p>${NAMES[2].toLowerCase()}: <em>${verdict(RUNS[2][i]).alarm}</em></p>` : "";
  return `<div class="cell"><span class="hidden">${NAMES[run]}: </span>${strip(s)}<p>${words.filter(Boolean).join(", ")}</p>${later}</div>`;
}

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** A line as it stands in the log, the time first. */
const logged = (line: Record<string, unknown>): string => {
  const { at, ...rest } = line;
  return `<code>${escape(`${at} ${JSON.stringify(rest).replace(/"/g, "").replace(/^\{|\}$/g, "").replace(/,/g, ", ").replace(/:/g, ": ")}`)}</code>`;
};

function detail(i: number): string {
  const runs = changedAgain(i) ? [0, 1, 2] : [0, 1];
  const rows = runs.map((run) => {
    const s = RUNS[run][i];
    const line = s.first ? logged(s.first) + (s.last && s.last.event !== s.first.event ? ` \u2026 ${logged(s.last)}` : "") : "no log line";
    const rang = s.alerts[0];
    return `<div><dt>${NAMES[run]}</dt><dd>${line}<span>Result: ${result(s)}. ${rang ? `Alarm rule: ${RULES[rang.rule]}.` : "No alarm."}</span></dd></div>`;
  });
  return `<div class="detail" id="rb-step-${i + 1}"><p>${CHANGED[i]}</p><dl>${rows.join("")}</dl></div>`;
}

export function render(open: number, off = false): string {
  const rows = Array.from({ length: COUNT }, (_, i) => {
    const on = i + 1 === open;
    return `<li class="${on ? "open" : ""}" data-step="${i + 1}"><div class="row"><button type="button" aria-expanded="${on}"${on ? ` aria-controls="rb-step-${i + 1}"` : ""}${off ? " disabled" : ""}>${LABELS[i]}</button>${cell(0, i)}${cell(1, i)}</div>${on ? detail(i) : ""}</li>`;
  });
  const key = (cls: string, shape: string, words: string) => `<span><svg viewBox="0 0 14 14" aria-hidden="true"><g class="${cls}">${shape}</g></svg>${words}</span>`;
  return `<p class="signs">${key("acts", '<circle cx="7" cy="7" r="3.4"/>', "red team action")}${key("lines", '<path d="M7 1v12"/>', "log line")}${key("lines", '<path d="M3.5 2.5l7 9M10.5 2.5l-7 9"/>', "log line, request refused")}${key("alarm", '<path d="M3 1v13"/><path class="flag" d="M3 1l9 4l-9 4z"/>', "alarm")}</p>
<div class="row top"><p></p><p class="run">First run</p><p class="run">Second run</p></div>
<ol>${rows.join("")}</ol>
<p class="scale">Each strip covers ${SPAN} seconds from the start of the step. The rules read the log every five seconds, and the flag marks the reading that raised the alarm. The times are recorded; the server, its users and the steps are examples.</p>`;
}
