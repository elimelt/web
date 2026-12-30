// The two choices, then a table of two columns: one request each, from its sender down to the answer.
import { esc } from "#lib/format.ts";
import { CASES, lanes, parse, VERSIONS, type Lane, type Step } from "./model.ts";

const hop = (s: Step, gone = false): string =>
  gone ? `<td class="hop gone"></td>` : `<td class="hop" data-right="${s.right}"><small>carried by</small>${esc(s.text)}</td>`;

const check = ({ check: k, carried }: Lane): string => {
  const kind = k.said ?? "missing";
  const words = k.said ? `${esc(k.question)} <b>${k.said === "yes" ? "Yes" : "No"}</b>` : esc(k.missing);
  return `<td class="check ${kind}" data-right="${carried.right}"><span>${words}</span></td>`;
};

/** One row of the table for each step, one cell for each of the two requests. */
const ROWS: ((l: Lane) => string)[] = [
  (l) => `<td class="at" data-right="${l.carried.right}"><small>sent by</small>${esc(l.sender)}</td>`,
  (l) => hop(l.carried),
  (l) => `<td class="at" data-right="${l.carried.right}"><small>Hobnail receives</small><code>${esc(l.request)}</code><span class="ok">Is the session valid? <b>Yes</b></span></td>`,
  check,
  (l) => hop(l.onward, l.check.said === "no"),
  (l) => (l.check.said === "no" ? `<td class="at gone"><small>never reached</small>${esc(l.target)}</td>` : `<td class="at" data-right="${l.onward.right}"><small>reaches</small>${esc(l.target)}</td>`),
  (l) => `<td class="answer" data-status="${l.status}"><small>answer</small><b>${l.status}</b> ${esc(l.body)}</td>`,
];

export function paths(state: string): string {
  const s = parse(state)!;
  const two = lanes(s.c, s.v);
  return `<thead><tr><th scope="col">The rightful request</th><th scope="col">The borrowed one</th></tr></thead><tbody>${ROWS.map((r) => `<tr>${two.map(r).join("")}</tr>`).join("")}</tbody>`;
}

const radios = (name: string, all: Record<string, string>, now: string): string =>
  Object.entries(all)
    .map(([k, text]) => `<label><input type="radio" name="${name}" value="${k}"${k === now ? " checked" : ""} disabled><span>${text}</span></label>`)
    .join("");

export function render(state: string, id: string): string {
  const s = parse(state);
  if (!s) throw new Error(`no such state: ${state}`);
  return `<div class="set"><fieldset><legend>Someone asks to</legend>${radios(`${id}-case`, CASES, s.c)}</fieldset>
<fieldset><legend>Hobnail’s code</legend>${radios(`${id}-version`, VERSIONS, s.v)}</fieldset></div>
<table data-part="paths" data-state="${state}" aria-live="polite">${paths(state)}</table>`;
}
