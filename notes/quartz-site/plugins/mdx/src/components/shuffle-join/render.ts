// Markup for the skew figure: a table with one row per carrier and one column
// per reducer. A ticked cell sends that carrier's records to that reducer;
// the bars over the columns are the reducer loads, and the line below them
// gives the largest load and the slowest reduce task. The build renders the
// hash partitioner's plan at R = 4 with every control disabled; the client
// redraws the same parts from these functions.

import { esc } from "../../shared/format";
import {
  CARRIERS,
  clampR,
  encode,
  FLIGHTS,
  hashPlan,
  MS_PER_RECORD,
  PRESET_LABELS,
  PRESETS,
  R_MAX,
  R_MIN,
  scale,
  shares,
  summarize,
  TASKS_FITTED,
  type Plan,
  type PresetKey,
} from "./model";

export interface Props {
  reducers?: unknown;
}

const fmt = (n: number): string => Math.round(n).toLocaleString("en-US");
/** Thousands, for narrow cells: 58,665 is "59k", anything under 500 "<1k". */
export const kilo = (n: number): string => (n < 500 ? "<1k" : `${Math.round(n / 1000)}k`);

export function grid(plan: Plan, r: number, disabled = true): string {
  const s = summarize(plan, r);
  const top = scale(r, s.max);
  const pct = (v: number) => ((100 * v) / top).toFixed(1);
  const cols = `<colgroup><col class="sj-ck"><col class="sj-cn">${Array.from({ length: r }, () => "<col>").join("")}</colgroup>`;
  const bars = s.loads
    .map(
      (l, p) =>
        `<td${p === s.hot ? ' class="sj-hot"' : ""}><div class="sj-bar" style="--h:${pct(l)}%;--m:${pct(s.mean)}%" role="img" aria-label="${esc(`Reducer ${p}: ${fmt(l)} records`)}"><i class="sj-mean"></i><i class="sj-fill"><span class="sj-bv">${kilo(l)}</span></i></div></td>`,
    )
    .join("");
  const heads = Array.from({ length: r }, (_, p) => `<th scope="col"${p === s.hot ? ' class="sj-hot"' : ""}>R${p}</th>`).join("");
  const rows = CARRIERS.map((c) => {
    const ps = plan[c.key];
    const share = shares(c.flights, ps.length);
    const cells = Array.from({ length: r }, (_, p) => {
      const i = ps.indexOf(p);
      const on = i >= 0;
      const label = `${c.key} on reducer ${p}${on ? `, ${fmt(share[i])} flights` : ""}`;
      return `<td><label class="sj-cell"><input type="checkbox" name="${c.key}" value="${p}" aria-label="${esc(label)}"${on ? " checked" : ""}${disabled ? " disabled" : ""}><span aria-hidden="true">${on ? kilo(share[i]) : ""}</span></label></td>`;
    }).join("");
    return `<tr${ps.length > 1 ? ' class="sj-split"' : ""}><th scope="row">${c.key}</th><td class="sj-n" title="${fmt(c.flights)} flights">${kilo(c.flights)}</td>${cells}</tr>`;
  }).join("");
  return (
    `${cols}<thead><tr class="sj-bars"><th colspan="2" scope="row"><span>Records per reducer</span><span class="sj-ml"><i></i>mean</span></th>${bars}</tr>` +
    `<tr class="sj-heads"><th scope="col">Carrier</th><th scope="col">Flights</th>${heads}</tr></thead><tbody>${rows}</tbody>`
  );
}

export function summary(plan: Plan, r: number): string {
  const s = summarize(plan, r);
  const time = s.measured
    ? `<b>${Math.round(s.slowest)} ms</b>, measured (median of ${s.measured.runs} runs of this job)`
    : `about <b>${Math.round(s.slowest)} ms</b>, estimated at ${(MS_PER_RECORD * 1000).toFixed(2)} ms per 1,000 records from the ${TASKS_FITTED} measured reduce tasks`;
  return `Largest reduce input: reducer ${s.hot}, <b>${fmt(s.max)}</b> records, <b>${s.ratio.toFixed(2)}</b> times the mean of ${fmt(s.mean)}. Slowest reduce task: ${time}.`;
}

/** Which preset the plan equals, for marking its button. */
export function presetOf(plan: Plan, r: number): PresetKey | null {
  for (const k of Object.keys(PRESETS) as PresetKey[]) {
    const q = PRESETS[k](r);
    if (CARRIERS.every((c) => q[c.key].join() === plan[c.key].join())) return k;
  }
  return null;
}

export function presets(plan: Plan, r: number, disabled = true): string {
  const on = presetOf(plan, r);
  return (Object.keys(PRESETS) as PresetKey[])
    .map((k) => `<button type="button" name="preset" value="${k}" aria-pressed="${k === on}"${disabled ? " disabled" : ""}>${esc(PRESET_LABELS[k])}</button>`)
    .join("");
}

const CAPTION = `All ${fmt(FLIGHTS)} flights of nycflights13 joined with the airlines table on carrier code. Each row is a carrier and each column a reducer; a ticked cell sends the carrier's flights there, and ticking several deals them out in turn with the airline row copied to each, as Pig's skewed join does. The cells show the flights each reducer receives, in thousands, computed from the carrier counts. Hash is Hadoop's default HashPartitioner; Largest first assigns carriers by count to the least loaded reducer. Plans that match a job in the harness (hash at 4 or 8 reducers, Pig's split at 8) show its measured slowest reduce task; other plans show an estimate proportional to the largest input.`;

export function render(props: Props = {}): string {
  const r = clampR(props.reducers ?? 4);
  const plan = hashPlan(r);
  return `<figure class="sj" data-r="${r}" data-plan="${esc(encode(plan))}" aria-label="Reducer loads of a join on carrier code, with carriers assigned to reducers">
<div class="sj-top">
<div class="sj-r" role="group" aria-label="Number of reducers"><span class="sj-l">Reducers</span><button type="button" name="fewer" aria-label="One reducer fewer" disabled>−</button><output name="r" data-part="r">${r}</output><button type="button" name="more" aria-label="One reducer more" disabled>+</button></div>
<div class="sj-presets" role="group" aria-label="Assign carriers"><span class="sj-l">Assign by</span><span data-part="presets">${presets(plan, r)}</span></div>
</div>
<div class="sj-wrap"><table class="sj-grid" data-part="grid">${grid(plan, r)}</table></div>
<p class="sj-sum" data-part="sum" aria-live="polite">${summary(plan, r)}</p>
<figcaption>${esc(CAPTION)}</figcaption>
</figure>`;
}

export { R_MAX, R_MIN };
