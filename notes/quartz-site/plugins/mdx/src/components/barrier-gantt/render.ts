// Markup for the barrier figure: policy buttons, a time-slice slider, a legend,
// a two-row Gantt chart (one row per CPU) and three status lines. The build
// renders the preset's first policy at the default slice with every control
// disabled; the client redraws the same parts from these functions.

import { esc, num } from "../../shared/format";
import { MEASURED, POLICY_LABEL, PRESETS, Q_DEFAULT, Q_MAX, Q_MIN, Q_STEP, STEPS, TICK_MS, W, policyOf, presetKey, quantumOf, run, span, type Policy, type Result } from "./model";

export interface Props {
  preset?: unknown;
  policy?: unknown;
  q?: unknown;
  caption?: unknown;
}

const NAME = ["A", "B"];
const progColor = (g: number): string => (g < 0 ? "var(--gray)" : g === 0 ? "var(--fig-blue)" : "var(--fig-orange)");

// Chart geometry, viewBox 440 x 120.
const X0 = 48;
const X1 = 432;
const ROW_H = 24;
const ROWS = [22, 54];
const BASE = ROWS[1] + ROW_H + 6;
export const VIEW_H = 120;

const ms = (ticks: number): number => ticks * TICK_MS;
const f1 = (v: number) => v.toFixed(1);
/** Milliseconds with at most two decimals and no trailing zeros. */
export const fms = (ticks: number): string => String(Number(ms(ticks).toFixed(2)));

/** The chart: CPU rows, segments, reference and finish lines, time axis. */
export function chart(key: string, r: Result, end: number): string {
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
    out.push(`<rect class="mpsch-seg${spin ? " mpsch-spin" : ""}" x="${f1(x(s.start))}" y="${f1(yy)}" width="${(x(s.end) - x(s.start)).toFixed(2)}" height="${f1(h)}" style="fill:${progColor(s.prog)}"/>`);
  }
  const ref = refTicks(key);
  const top = ROWS[0] - 12;
  out.push(`<line class="mpsch-ref" x1="${f1(x(ref))}" x2="${f1(x(ref))}" y1="${top}" y2="${BASE}"/>`);
  r.finish.forEach((f, g) => {
    out.push(`<line class="mpsch-fin" x1="${f1(x(f))}" x2="${f1(x(f))}" y1="${top + 4}" y2="${BASE}" style="stroke:${progColor(g)}"/>`);
  });
  // Finish labels above the rows; B's sits right of A's when they coincide.
  const labels = r.finish.map((f, g) => ({ g, x: x(f) }));
  labels.sort((a, b) => a.x - b.x);
  let prev = -1e9;
  for (const l of labels) {
    const lx = Math.max(l.x, prev + 12);
    prev = lx;
    out.push(`<text class="mpsch-flab" x="${f1(lx)}" y="${top + 1}" text-anchor="middle" style="fill:${progColor(l.g)}">${NAME[l.g]}</text>`);
  }
  out.push(`<line class="mpsch-axis" x1="${X0}" x2="${X1}" y1="${BASE}" y2="${BASE}"/>`);
  for (let t = 0; t <= ms(end) + 1e-9; t += 5) {
    const xx = x(t / TICK_MS);
    out.push(`<line class="mpsch-axis" x1="${f1(xx)}" x2="${f1(xx)}" y1="${BASE}" y2="${BASE + 4}"/><text class="mpsch-tick" x="${f1(xx)}" y="${BASE + 16}" text-anchor="middle">${t}</text>`);
  }
  out.push(`<text class="mpsch-tick" x="${(X0 + X1) / 2}" y="${BASE + 31}" text-anchor="middle">time (ms)</text>`);
  return out.join("");
}

/** The dashed reference: A alone on both CPUs, or total work over two CPUs. */
export const refTicks = (key: string): number => (PRESETS[key].hog ? STEPS * W : STEPS * W * PRESETS[key].programs);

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

export function stats(key: string, r: Result): string {
  const p = PRESETS[key];
  const ref = refTicks(key);
  const fin = p.programs === 1 ? `A finishes at <b>${fms(r.finish[0])} ms</b>, ${num(r.finish[0] / ref, 2)}× its time alone.` : `A finishes at <b>${fms(r.finish[0])} ms</b>, B at <b>${fms(r.finish[1])} ms</b>; without waste both take ${fms(ref)} ms.`;
  const total = 2 * r.end;
  const parts = [`work ${pct(r.work, total)}`, `spinning ${pct(r.spin, total)}`];
  if (p.hog) parts.push(`other thread ${pct(r.hog, total)}`);
  parts.push(`idle ${pct(r.idle, total)}`);
  const cpu = `CPU time until ${p.programs === 1 ? "A" : "both"} finish${p.programs === 1 ? "es" : ""}: ${parts.join(", ")}.`;
  const m = MEASURED[key]?.[r.policy];
  const meas = m ?? "Not measured: Linux does not gang-schedule ordinary threads.";
  return `<span>${fin}</span><span>${cpu}</span><span class="mpsch-meas">${meas}</span>`;
}

export function aria(key: string, r: Result): string {
  const p = PRESETS[key];
  const who = p.programs === 1 ? `A finishes at ${fms(r.finish[0])} ms` : `A finishes at ${fms(r.finish[0])} ms and B at ${fms(r.finish[1])} ms`;
  return `Simulated schedule of ${p.label.toLowerCase()} on 2 CPUs, ${POLICY_LABEL[r.policy].toLowerCase()}${sliceUsed(r.policy) ? `, time slice ${num(r.q, 1)} ms` : ""}: ${who}; ${fms(r.spin)} ms of CPU time spent spinning.`;
}

export const qText = (q: number): string => `${num(q, 1)} ms`;
/** Under space sharing every thread has a CPU to itself, so the slice never comes into play. */
export const sliceUsed = (policy: Policy): boolean => policy !== "space";
export const qOut = (policy: Policy, q: number): string => (sliceUsed(policy) ? qText(q) : "not used");
export const qValueText = (policy: Policy, q: number): string => (sliceUsed(policy) ? qText(q) : `${qText(q)}, not used: each thread has its own CPU`);

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const policy = policyOf(key, props.policy);
  const q = props.q === undefined ? Q_DEFAULT : quantumOf(props.q);
  const r = run(key, policy, q);
  const end = span(key);
  const caption = typeof props.caption === "string" ? props.caption : "";
  const buttons = PRESETS[key].policies
    .map((pol: Policy) => `<button type="button" name="policy" value="${pol}" aria-pressed="${pol === policy}" disabled>${esc(POLICY_LABEL[pol])}</button>`)
    .join("");
  return `<figure class="mpsch" data-preset="${key}" data-policy="${policy}">
<form class="mpsch-controls" autocomplete="off">
<div class="mpsch-policies" role="group" aria-label="Scheduling policy">${buttons}</div>
<label class="mpsch-slider"><span>Time slice <output name="q">${qOut(policy, q)}</output></span><input type="range" name="q" min="${Q_MIN}" max="${Q_MAX}" step="${Q_STEP}" value="${q}" aria-valuetext="${esc(qValueText(policy, q))}" disabled></label>
</form>
<div class="mpsch-legend">${legend(key)}</div>
<svg class="mpsch-chart" viewBox="0 0 440 ${VIEW_H}" role="img" aria-label="${esc(aria(key, r))}" data-part="chart">${chart(key, r, end)}</svg>
<div class="mpsch-stats" data-part="stats" aria-live="polite">${stats(key, r)}</div>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}
