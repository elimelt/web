// Markup of the four costs figure: the case, the change, four times as bars on
// the case's own scale, and what the change did to the longest.

import { esc } from "#lib/format.ts";
import { CASES, COSTS, longest, share, time, times, type Case } from "./model.ts";

const short = (id: string): string => COSTS.find((c) => c.id === id)!.short;
const find = (id: string) => CASES.find((c) => c.id === id)!;

const radio = (name: string, value: string, label: string, on: boolean, off: boolean): string =>
  `<label class="kc-pick"><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""}${off ? " disabled" : ""}><span>${esc(label)}</span></label>`;

export const casesHtml = (id: string, off: boolean): string => CASES.map((c) => radio("kc-case", c.id, c.label, c.id === id, off)).join("");

export function changesHtml(id: string, change: string, off: boolean): string {
  return [{ id: "as", label: "As written" }, ...find(id).changes].map((c) => radio("kc-change", c.id, c.label, c.id === change, off)).join("");
}

export function tracksHtml(id: string, change: string): string {
  const c = find(id);
  const now = times(id, change);
  const was = times(id);
  const top = longest(now);
  const width = (us: number) => `${share(us, c).toFixed(2)}%`;
  const lines = c.marks.map((m) => `<i class="kc-line" style="left:${width(m)}"></i>`).join("");
  const rows = COSTS.map(({ id: k, label }) => {
    const before = time(was[k]) === time(now[k]) ? "" : `<i class="kc-was" style="width:${width(was[k])}"></i>`;
    return `<div class="kc-row${k === top ? " kc-top" : ""}"><span class="kc-name">${label}</span><span class="kc-track">${lines}${before}<i class="kc-bar" style="width:${width(now[k])}"></i></span><span class="kc-time"><b>${time(now[k])}</b>${k === top ? " longest" : ""}</span></div>`;
  });
  return rows.join("") + axis(c);
}

/** The marks under the bars, in one unit. */
function axis(c: Case): string {
  const last = c.marks[c.marks.length - 1];
  const [per, unit] = last >= 1000 ? [1000, "ms"] : [1, "µs"];
  const marks = c.marks.map((m, i) => `<span style="left:${share(m, c).toFixed(2)}%">${m / per}${i === c.marks.length - 1 ? ` ${unit}` : ""}</span>`);
  return `<div class="kc-axis" aria-hidden="true"><span class="kc-marks">${marks.join("")}</span></div>`;
}

export function verdictHtml(id: string, change: string): string {
  const now = times(id, change);
  const was = times(id);
  const [a, b] = [longest(was), longest(now)];
  const text = (t: typeof now, c: typeof a) => `${short(c)}, ${time(t[c])}`;
  if (change === "as") return `Longest: <b>${text(now, b)}</b>. Which change would shorten it?`;
  const why = esc(find(id).changes.find((c) => c.id === change)!.why);
  const same = a === b && time(was[a]) === time(now[b]);
  return `Longest: <b>${text(now, b)}</b>, ${same ? "as before" : `before: ${text(was, a)}`}. ${why}`;
}

export function render(): string {
  const c = CASES[0];
  return `<div class="kc-set" role="radiogroup" aria-label="Kernel"><span class="kc-legend" aria-hidden="true">Kernel</span><div class="kc-picks" data-part="cases">${casesHtml(c.id, true)}</div></div>
<p class="kc-what" data-part="what">${esc(c.what)}</p>
<div class="kc-set" role="radiogroup" aria-label="Change"><span class="kc-legend" aria-hidden="true">Change</span><div class="kc-picks" data-part="changes">${changesHtml(c.id, "as", true)}</div></div>
<div class="kc-plot" data-part="tracks">${tracksHtml(c.id, "as")}</div>
<p class="kc-key">Time each cost alone would take on an H100, calculated from counts. An outline is the time before the change.</p>
<p class="kc-verdict" data-part="verdict" aria-live="polite">${verdictHtml(c.id, "as")}</p>`;
}
