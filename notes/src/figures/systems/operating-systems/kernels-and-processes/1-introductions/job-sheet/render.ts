// Markup for the job sheet: a slider for each job's length and one strip of
// time for each rule, all on the scale of the longest day the sliders allow.

import { LONGEST, NAMES, RULES, run, type RuleId } from "./model.ts";

export const START = [10, 1, 1];
const DAY = LONGEST * NAMES.length;

export const decimal = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const at = (n: number): string => `${((n / DAY) * 100).toFixed(3)}%`;

/** Unbroken stretches of one job, each carrying the job's letter. */
function strip(slots: number[], finish: number[]): string {
  const out: string[] = [];
  for (let from = 0; from < slots.length; ) {
    let to = from;
    while (slots[to] === slots[from]) to++;
    const job = slots[from];
    out.push(`<i class="js-${NAMES[job]}${finish[job] === to ? " js-end" : ""}" style="left:${at(from)};width:${at(to - from)}">${NAMES[job]}</i>`);
    from = to;
  }
  return out.join("");
}

export function rowHtml(id: RuleId, lengths: number[]): string {
  const r = run(id, lengths);
  const label = RULES.find((x) => x.id === id)!.label;
  const times = NAMES.map((n, i) => `${n} at ${r.finish[i]}`).join(", ");
  return `<p class="js-head"><b>${label}</b><span>${times}</span></p>
<div class="js-line"><span class="js-strip" aria-hidden="true">${strip(r.slots, r.finish)}<b class="js-mean" style="left:${at(r.average)}"></b></span><span class="js-average"><b>${decimal(r.average)}</b> average</span></div>`;
}

export const rowsHtml = (lengths: number[]): string => RULES.map((r) => `<div class="js-row">${rowHtml(r.id, lengths)}</div>`).join("\n");

export function render(): string {
  const sliders = NAMES.map(
    (n, i) =>
      `<label class="js-job"><span><i class="js-${n}">${n}</i> runs for <output data-part="out-${n}">${START[i]}</output></span><input type="range" name="job-${n}" min="1" max="${LONGEST}" value="${START[i]}" aria-label="Length of job ${n}" disabled></label>`,
  ).join("\n");
  return `<div class="js-jobs">${sliders}</div>
<div data-part="rows">${rowsHtml(START)}</div>
<p class="js-key">Each strip shows time on one processor, from left to right. A thick edge marks the unit in which a job finishes, and the triangle marks the average finish time. The sliders set the length of each job.</p>`;
}
