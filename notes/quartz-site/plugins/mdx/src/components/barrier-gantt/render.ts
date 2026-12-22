// The barrier figure, drawn at build time: one Gantt panel per policy (two
// rows, one per CPU) on a shared time axis, so the policies can be compared
// side by side. Each panel is simulated by model.ts at the default slice and
// carries its own finish times, CPU accounting and the matching measurement.

import { esc, num } from "../../shared/format";
import { MEASURED, POLICY_LABEL, PRESETS, Q_DEFAULT, STEPS, TICK_MS, W, presetKey, run, type Policy, type Result } from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

const NAME = ["A", "B"];
const progColor = (g: number): string => (g < 0 ? "var(--gray)" : g === 0 ? "var(--fig-blue)" : "var(--fig-orange)");

// Panel geometry, viewBox 440 wide.
const X0 = 48;
const X1 = 432;
const ROW_H = 22;
const TOP = 12;
const ROWS = [TOP, TOP + ROW_H + 6];
const BASE = ROWS[1] + ROW_H + 4;
export const PANEL_H = BASE;
export const AXIS_H = 30;

const ms = (ticks: number): number => ticks * TICK_MS;
const f1 = (v: number) => v.toFixed(1);
/** Milliseconds with at most two decimals and no trailing zeros. */
export const fms = (ticks: number): string => String(Number(ms(ticks).toFixed(2)));

/** Slices at which the slice note reruns the spinning barrier (ms). */
export const OTHER_SLICES = [0.5, 1, 1.5, 2.5, 3];

/** The x-axis end: the latest finish over the panels, rounded up to 5 ms. */
export function axisEnd(results: Result[]): number {
  const last = Math.max(...results.map((r) => r.end));
  const step = 5 / TICK_MS;
  return Math.ceil(last / step) * step;
}

/** The dashed reference: A alone on both CPUs, or total work over two CPUs. */
export const refTicks = (key: string): number => (PRESETS[key].hog ? STEPS * W : STEPS * W * PRESETS[key].programs);

/** One panel's chart: CPU rows, segments, reference and finish lines; the time axis if `axis`. */
export function chart(key: string, r: Result, end: number, axis: boolean): string {
  const x = (t: number) => X0 + ((X1 - X0) * t) / end;
  const out: string[] = [];
  ROWS.forEach((y, c) => {
    out.push(`<text class="mpsch-tick" x="${X0 - 6}" y="${y + ROW_H / 2 + 3.5}" text-anchor="end">CPU ${c}</text>`);
    out.push(`<rect class="mpsch-track" x="${X0}" y="${y}" width="${X1 - X0}" height="${ROW_H}"/>`);
  });
  for (const s of r.segments) {
    const y = ROWS[s.cpu];
    const spin = s.kind === "spin";
    const h = spin ? ROW_H * 0.36 : ROW_H;
    const yy = spin ? y + (ROW_H - h) / 2 : y;
    out.push(`<rect class="mpsch-seg${spin ? " mpsch-spin" : ""}" data-prog="${s.prog}" x="${f1(x(s.start))}" y="${f1(yy)}" width="${(x(s.end) - x(s.start)).toFixed(2)}" height="${f1(h)}" style="fill:${progColor(s.prog)}"/>`);
  }
  const ref = refTicks(key);
  out.push(`<line class="mpsch-ref" x1="${f1(x(ref))}" x2="${f1(x(ref))}" y1="${TOP - 10}" y2="${BASE}"/>`);
  r.finish.forEach((f, g) => {
    out.push(`<line class="mpsch-fin" x1="${f1(x(f))}" x2="${f1(x(f))}" y1="${TOP - 4}" y2="${BASE}" style="stroke:${progColor(g)}"/>`);
  });
  // Finish labels above the rows; B's sits right of A's when they coincide.
  const labels = r.finish.map((f, g) => ({ g, x: x(f) }));
  labels.sort((a, b) => a.x - b.x);
  let prev = -1e9;
  for (const l of labels) {
    const lx = Math.max(l.x, prev + 12);
    prev = lx;
    out.push(`<text class="mpsch-flab" x="${f1(lx)}" y="${TOP - 3}" text-anchor="middle" style="fill:${progColor(l.g)}">${NAME[l.g]}</text>`);
  }
  if (axis) {
    out.push(`<line class="mpsch-axis" x1="${X0}" x2="${X1}" y1="${BASE}" y2="${BASE}"/>`);
    for (let t = 0; t <= ms(end) + 1e-9; t += 5) {
      const xx = x(t / TICK_MS);
      out.push(`<line class="mpsch-axis" x1="${f1(xx)}" x2="${f1(xx)}" y1="${BASE}" y2="${BASE + 4}"/><text class="mpsch-tick" x="${f1(xx)}" y="${BASE + 15}" text-anchor="middle">${t}</text>`);
    }
    out.push(`<text class="mpsch-tick" x="${X1}" y="${BASE + 28}" text-anchor="end">time (ms)</text>`);
  }
  return out.join("");
}

export function legend(key: string): string {
  const p = PRESETS[key];
  const chips: string[] = [];
  const chip = (cls: string, color: string, text: string) =>
    `<span class="mpsch-chip"><span class="mpsch-sw ${cls}" style="background:${color}"></span><span>${text}</span></span>`;
  for (let g = 0; g < p.programs; g++) chips.push(chip("", progColor(g), `${NAME[g]} computing`));
  if (p.hog) chips.push(chip("", progColor(-1), "other thread"));
  const thin = Array.from({ length: p.programs }, (_, g) => `<span class="mpsch-sw mpsch-sw-spin" style="background:${progColor(g)}"></span>`).join("");
  chips.push(`<span class="mpsch-chip">${thin}<span>${p.programs === 1 ? "A" : "A, B"} spinning</span></span>`);
  chips.push(`<span class="mpsch-chip"><span class="mpsch-sw mpsch-sw-ref"></span><span>${p.hog ? "A alone" : "work ÷ 2 CPUs"}</span></span>`);
  return chips.join("");
}

const pct = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;

/** The panel's one-line summary: finish times and where the CPU time went. */
export function summary(key: string, r: Result): string {
  const p = PRESETS[key];
  const ref = refTicks(key);
  const fin = p.programs === 1 ? `A finishes at ${fms(r.finish[0])} ms (${num(r.finish[0] / ref, 2)}× alone)` : r.finish[0] === r.finish[1] ? `A and B finish at ${fms(r.finish[0])} ms` : `A finishes at ${fms(r.finish[0])} ms, B at ${fms(r.finish[1])} ms`;
  const total = 2 * r.end;
  const parts = [`spinning ${pct(r.spin, total)}`];
  if (p.hog) parts.push(`other thread ${pct(r.hog, total)}`);
  parts.push(`idle ${pct(r.idle, total)}`);
  return `${fin}; CPU time ${parts.join(", ")}.`;
}

/** For two spinning programs, the finish time at other slices: spinning depends on the slice. */
export function sliceNote(key: string, policy: Policy): string {
  if (policy !== "spin" || PRESETS[key].programs < 2) return "";
  const at = OTHER_SLICES.map((q) => `${fms(run(key, "spin", q).end)} ms (${num(q, 1)} ms slice)`);
  return `With other slices both finish at ${at.slice(0, -1).join(", ")} and ${at[at.length - 1]}.`;
}

export function aria(key: string, r: Result): string {
  const p = PRESETS[key];
  const who = p.programs === 1 ? `A finishes at ${fms(r.finish[0])} ms` : `A finishes at ${fms(r.finish[0])} ms and B at ${fms(r.finish[1])} ms`;
  return `Simulated schedule of ${p.label.toLowerCase()} on 2 CPUs, ${POLICY_LABEL[r.policy].toLowerCase()}: ${who}; ${fms(r.spin)} ms of CPU time spent spinning.`;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const caption = typeof props.caption === "string" ? props.caption : "";
  const policies = PRESETS[key].policies;
  const results = policies.map((pol) => run(key, pol, Q_DEFAULT));
  const end = axisEnd(results);
  const panels = results
    .map((r, i) => {
      const last = i === results.length - 1;
      const h = PANEL_H + (last ? AXIS_H : 0);
      const meas = MEASURED[key]?.[r.policy] ?? "Not measured: Linux does not gang-schedule ordinary threads.";
      const note = sliceNote(key, r.policy);
      return `<section class="mpsch-panel" data-policy="${r.policy}">
<p class="mpsch-head"><b>${esc(POLICY_LABEL[r.policy])}</b> <span>${summary(key, r)}</span></p>
<svg class="mpsch-chart" viewBox="0 0 440 ${h}" style="aspect-ratio:440/${h}" role="img" aria-label="${esc(aria(key, r))}">${chart(key, r, end, last)}</svg>
<p class="mpsch-meas">${note ? `${note} ` : ""}${esc(meas)}</p>
</section>`;
    })
    .join("");
  return `<figure class="mpsch" data-preset="${key}">
<div class="mpsch-legend">${legend(key)}</div>
<div class="mpsch-panels">${panels}</div>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
