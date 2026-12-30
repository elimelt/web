import { FINDINGS, due, queue, type Due, type Finding } from "./model.ts";

export const DUE: Record<Due, string> = { "3+": "3 days", "3": "3 days", "14": "14 days", "60": "60 days", upgrade: "Next upgrade" };
export const EXTRA = "and look for an intruder";
const nth = (n: number): string => `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`;

/** The one line said aloud after a change. */
export function firstWords(all: Finding[]): string {
  const [f] = queue(all);
  return `First: ${f.name.toLowerCase()}, ${DUE[due(f)].toLowerCase()}${due(f) === "3+" ? ` ${EXTRA}` : ""}.`;
}

export function rowHtml(f: Finding): string {
  const d = due(f);
  const place = [...FINDINGS].sort((a, b) => b.score - a.score).findIndex((x) => x.id === f.id) + 1;
  const ask = (name: "reachable" | "listed", text: string): string =>
    `<label class="rq-${name}"><input type="checkbox" data-id="${f.id}" data-ask="${name}"${f[name] ? " checked" : ""} disabled><span>${text}<u> (${f.name})</u></span></label>`;
  const fact = (yes: boolean, text: string): string => `<span class="${yes ? "rq-yes" : "rq-no"}">${yes ? text : `not ${text}`}</span>`;
  return `<li data-id="${f.id}" data-due="${d}"><b class="rq-due"><span data-part="due-${f.id}">${DUE[d]}</span><small>${EXTRA}</small></b><div class="rq-what"><strong>${f.name}</strong><span>${f.what}</span></div><div class="rq-asks">${ask("reachable", "reachable from outside")}${ask("listed", "on CISA's list")}<p>${fact(f.auto, "automatable")}, ${f.total ? "full control" : "partial control"}</p></div><div class="rq-score"><b>${f.score.toFixed(1)}</b><span>${nth(place)} by score</span></div></li>`;
}

export function render(): string {
  return `<p class="rq-title">Seven findings at a made-up museum, in the order of CISA's deadlines</p>
<ol data-part="rows">${queue(FINDINGS).map(rowHtml).join("")}</ol>
<p class="rq-foot" data-part="first" role="status">${firstWords(FINDINGS)}</p>
<p class="rq-note">With the same deadline, what is on the list comes first, then the higher score.</p>`;
}
