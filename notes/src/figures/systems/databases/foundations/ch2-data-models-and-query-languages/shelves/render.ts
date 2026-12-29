// Markup for the shop's records: a box is one record, blue if the task reads
// it, orange if it writes it, and faint where the task had no use for a line.

import { esc } from "#lib/format.ts";
import { TASKS, arrange, type Outcome, type State } from "./model.ts";

export const START: State = { orders: "inside", groups: "inside", task: "rename" };

const records = (n: number) => `${n} record${n === 1 ? "" : "s"}`;

export const tally = (o: Outcome): string => (o.possible ? `${o.write ? "writes" : "reads"} ${o.touched}` : "no place");

export function says(s: State, o: Outcome): string {
  if (!o.possible) return "A group exists only inside its members, so one without members can’t be stored.";
  const did = `${records(o.touched)} ${o.write ? "written" : "read"}`;
  const unused = o.shelves.flatMap((x) => x.records).filter((r) => r.touch).flatMap((r) => r.lines).filter((l) => !l.used).length;
  const extra = o.write
    ? (o.touched > 1 ? ", because each member’s record has its own copy of the name" : "")
    : unused ? `, with ${unused} line${unused === 1 ? "" : "s"} nobody asked for` : "";
  return `${did}${extra}.`;
}

export function shelvesHtml(o: Outcome): string {
  return o.shelves
    .map((s) => {
      const boxes = s.records
        .map((r) => {
          const lines = r.lines.map((l, i) => `<span class="${i ? "sh-in" : ""}${r.touch && !l.used ? " sh-idle" : ""}">${esc(l.text)}</span>`).join("");
          const what = r.touch ? `<span class="sh-sr">${r.touch === "read" ? "read" : "written"}</span>` : "";
          return `<li class="${r.touch ? `sh-${r.touch}` : ""}">${what}${lines}</li>`;
        })
        .join("");
      return `<section class="sh-shelf" data-shelf="${s.name}"><h4>${s.name}</h4><ul>${boxes}</ul></section>`;
    })
    .join("");
}

const place = (name: "orders" | "groups", label: string, off: string): string =>
  `<fieldset><legend>${label}</legend>${(["inside", "apart"] as const)
    .map((p) => `<label><input type="radio" name="${name}" value="${p}"${START[name] === p ? " checked" : ""}${off}><span>${p === "inside" ? "inside the user" : "on their own"}</span></label>`)
    .join("")}</fieldset>`;

export function render(): string {
  const o = arrange(START);
  const tasks = TASKS.map(
    (t) => `<label class="sh-task"><input type="radio" name="task" value="${t.id}"${t.id === START.task ? " checked" : ""} disabled><span>${t.label}</span><b data-count="${t.id}">${tally(arrange({ ...START, task: t.id }))}</b></label>`,
  ).join("");
  return `<div class="sh-places">${place("orders", "Orders are stored", " disabled")}${place("groups", "Groups are stored", " disabled")}</div>
<div class="sh-body"><fieldset class="sh-tasks"><legend>Records touched</legend>${tasks}</fieldset>
<div class="sh-shelves" data-part="shelves">${shelvesHtml(o)}</div></div>
<p class="sh-says" data-part="says" aria-live="polite">${says(START, o)}</p>
<p class="sh-key">In a record that is read or written, the faded lines are of no use to the task. The search for the records is left to an index and not counted.</p>`;
}
