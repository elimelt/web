import { HOURS, MOST, OPENING, PINNED, PINNING, RULES, next, parse, view, type Job, type View } from "./model.ts";

/** Rows that are always there, so the page below stays put while jobs are added. */
const ROWS = 8;

const pct = (hours: number): string => `${((hours / HOURS) * 100).toFixed(3)}%`;
export const place = ([s, e]: Job): string => `left:${pct(s)};width:${pct(e - s)}`;

export function barClass(v: View, i: number): string {
  return `gb-bar${v.kept.includes(i) ? " gb-kept" : ""}${v.better.includes(i) ? " gb-better" : ""}`;
}

export function barLabel(v: View, i: number): string {
  const [s, e] = v.jobs[i];
  const number = v.rule === "fewest" ? `, overlaps ${v.keys[i]}` : "";
  return `Job from ${s} to ${e}${number}, ${v.kept.includes(i) ? "kept" : "not kept"}${v.better.includes(i) ? ", in the better answer" : ""}. Arrow keys move it, Shift and arrows change its end, Delete removes it.`;
}

export const rowHtml = (v: View, i: number, live: boolean): string =>
  `<div class="gb-row"><div class="${barClass(v, i)}" role="button"${live ? ' tabindex="0"' : ""} style="${place(v.jobs[i])}" aria-label="${barLabel(v, i)}"><i data-side="start"></i><b>${v.keys[i]}</b><i data-side="end"></i></div><button type="button" class="gb-x" aria-label="Remove this job"${live ? "" : " disabled"}>×</button></div>`;

export const height = (jobs: Job[]): string => `--rows:${Math.max(ROWS, Math.min(MOST, jobs.length + 1))}`;

export const pinsHtml = (v: View): string => v.pins.map((p) => `<span${p.after ? ' class="gb-after"' : ""} style="left:${pct(p.at)}"></span>`).join("");

export function statusHtml(v: View, pinned = false): string {
  const name = RULES.find((r) => r.id === v.rule)!.name;
  const says = `<b>${name[0].toUpperCase()}${name.slice(1)} keeps ${v.kept.length === 1 ? "only the blue job" : `the ${v.kept.length} blue jobs`}</b>`;
  if (!v.jobs.length) return "No jobs, and nothing to get wrong.";
  const result = v.better.length ? `${says}. The ${v.most} underlined in green fit together.` : `${says}, and no choice keeps more.`;
  if (!pinned) return result;
  // Shortest first leaves two pins in each job it keeps, which the text explains only later.
  const two = v.rule === "shortest" && v.kept.length > 1 ? ", two for each kept job," : "";
  return `${result} ${v.pins.length === 1 ? "The pin touches every job." : `The ${v.pins.length} pins${two} touch every job.`}`;
}

export const keyHtml = (v: View): string => `The number on a job is ${RULES.find((r) => r.id === v.rule)!.key}. The lowest goes first, and where jobs tie, luck goes against the rule.`;

export const scoreText = (kept: number, most: number): string => `${kept} of ${most}`;

/** With `pinned`, only the rules whose pins touch every job, and the pins themselves. */
export function render(pinned = false): string {
  const { rule, jobs } = parse(pinned ? PINNED : OPENING);
  const v = view(jobs, rule);
  const shown = pinned ? PINNING.map((id) => RULES.find((r) => r.id === id)!) : RULES;
  const rules = shown.map(
    (r) => `<label data-rule="${r.id}"><input type="radio" name="${pinned ? "pinned" : "rule"}" value="${r.id}"${r.id === rule ? " checked" : ""} disabled><span>${r.name}</span><small>${scoreText(v.score[r.id], v.most)}</small></label>`,
  ).join("");
  const axis = Array.from({ length: HOURS / 2 + 1 }, (_, i) => `<span style="left:${pct(2 * i)}">${2 * i}</span>`).join("");
  return `<div class="gb-rules" role="radiogroup" aria-label="Rule" data-part="rules">${rules}</div>
<div class="gb-day" data-part="day" style="${height(jobs)}"><div class="gb-hours"></div><div class="gb-rows" data-part="rows">${jobs.map((_, i) => rowHtml(v, i, false)).join("")}<div class="gb-row" data-part="spare"><button type="button" class="gb-add" data-part="add" style="${place(next(jobs))}" aria-label="Add a job" disabled>+</button></div></div><div class="gb-pins" data-part="pins">${pinned ? pinsHtml(v) : ""}</div></div>
<div class="gb-axis" aria-hidden="true">${axis}</div>
<p class="gb-status" data-part="status" aria-live="polite">${statusHtml(v, pinned)}</p>
<p class="gb-key" data-part="key">${keyHtml(v)}</p>
<button type="button" class="gb-reset" data-part="reset" disabled>Back to the first jobs</button>`;
}
