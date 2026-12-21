// Markup for the syscall-paths figure: for one operation, one lane per runtime
// showing the hops the operation takes and, under them, every measured
// repetition on a shared log axis. The operation buttons redraw the lanes.

import { esc } from "../../shared/format";
import {
  DECADES,
  LANES,
  OPS,
  PRESETS,
  axisFraction,
  formatNs,
  kataExits,
  path,
  presetKey,
  ratio,
  stats,
  type LaneId,
  type OpId,
} from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

export interface FigState {
  preset: string;
  op: OpId;
}

const SW = 400;
const PAD = 14;
const SH = 20;
const f1 = (v: number): string => String(Math.round(v * 10) / 10);
const xOf = (ns: number): number => PAD + axisFraction(ns) * (SW - 2 * PAD);
const tick = (ns: number): string => (ns >= 1e6 ? "1 ms" : ns >= 1e3 ? `${ns / 1e3} µs` : `${ns} ns`);

/** VM exit cost measured in the virtualization series (cpuid leaf 0, median of 15 runs). */
export const EXIT_NS = 5660;

function strip(lane: LaneId, op: OpId): string {
  const s = stats(lane, op);
  const grid = DECADES.map((d) => `<line class="sp-grid" x1="${f1(xOf(d))}" x2="${f1(xOf(d))}" y1="0" y2="${SH}"/>`).join("");
  if (!s) {
    return `<svg class="sp-strip" viewBox="0 0 ${SW} ${SH}" aria-hidden="true">${grid}</svg>`;
  }
  const dots = s.reps
    .map((ns, i) => `<circle class="sp-dot" cx="${f1(xOf(ns))}" cy="${f1(SH / 2 + ((i % 5) - 2) * 1.8)}" r="2.6"/>`)
    .join("");
  const m = f1(xOf(s.median));
  const label = `${LANES[lane].label}: median of run medians ${formatNs(s.median)}, run medians ${formatNs(s.min)} to ${formatNs(s.max)}, ${s.reps.length} repetitions`;
  return `<svg class="sp-strip" viewBox="0 0 ${SW} ${SH}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>${grid}<line class="sp-range" x1="${f1(xOf(s.min))}" x2="${f1(xOf(s.max))}" y1="${SH / 2}" y2="${SH / 2}"/>${dots}<line class="sp-median" x1="${m}" x2="${m}" y1="1" y2="${SH - 1}"/></svg>`;
}

function costText(lane: LaneId, op: OpId): string {
  const s = stats(lane, op);
  if (s) {
    const range = s.min === s.max ? "" : ` <span class="sp-range-text">(${esc(formatNs(s.min))} to ${esc(formatNs(s.max))})</span>`;
    return `<b>${esc(formatNs(s.median))}</b>${range}`;
  }
  if (lane === "kata") {
    const e = kataExits(op);
    if (e === "yes") return `not measured; each virtqueue kick is a VM exit, about ${esc(formatNs(EXIT_NS))} on this machine type`;
    if (e === "depends") return "not measured; leaves the guest only when the virtio-fs cache cannot answer";
    return "not measured; stays inside the guest kernel, no VM exit";
  }
  return "not applicable";
}

export function lanesHtml(st: FigState): string {
  const p = PRESETS[st.preset];
  return p.lanes
    .map((id) => {
      const lane = LANES[id];
      const hops = path(id, st.op);
      const chips = hops.length
        ? `<ol class="sp-path">${hops.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>`
        : `<p class="sp-path-none">The in-process trap applies to getpid only.</p>`;
      return `<div class="sp-lane sp-lane-${id}${lane.data ? "" : " sp-unmeasured"}">
<div class="sp-lane-head"><span class="sp-lane-label">${esc(lane.label)}</span><span class="sp-lane-sub">${esc(lane.sub)}</span><span class="sp-cost">${costText(id, st.op)}</span></div>
${chips}
${strip(id, st.op)}
</div>`;
    })
    .join("");
}

export function readoutHtml(st: FigState): string {
  const p = PRESETS[st.preset];
  const op = OPS.find((o) => o.id === st.op)!;
  const measured = p.lanes.filter((l) => stats(l, st.op));
  const base = measured[0];
  const parts = measured.slice(1).map((l) => {
    const r = ratio(l, base, st.op)!;
    const times = r >= 10 ? r.toFixed(0) : r.toFixed(r >= 2 ? 1 : 2);
    return `${esc(LANES[l].label)}: ${times}× ${esc(LANES[base].label)}`;
  });
  return `<b>${esc(op.what)}.</b> ${parts.length ? "Median cost: " + parts.join("; ") + "." : ""}`;
}

function axis(): string {
  const t = DECADES.map(
    (d) => `<line class="sp-tick" x1="${f1(xOf(d))}" x2="${f1(xOf(d))}" y1="0" y2="4"/><text x="${f1(xOf(d))}" y="15">${tick(d)}</text>`,
  ).join("");
  return `<svg class="sp-axis" viewBox="0 0 ${SW} 18" aria-hidden="true"><line class="sp-tick" x1="${PAD}" x2="${SW - PAD}" y1="0" y2="0"/>${t}</svg>`;
}

export function stateFrom(props: Props): FigState {
  const preset = presetKey(props.preset);
  return { preset, op: PRESETS[preset].op };
}

export function render(props: Props): string {
  const st = stateFrom(props);
  const p = PRESETS[st.preset];
  const usable = OPS.filter((o) => p.lanes.some((l) => stats(l, o.id)));
  const buttons = usable
    .map((o) => `<button type="button" name="op" value="${o.id}" aria-pressed="${o.id === st.op}" disabled>${esc(o.short)}</button>`)
    .join("");
  const caption =
    typeof props.caption === "string"
      ? props.caption
      : "Each lane lists the hops the operation takes under that runtime; the strip under it shows every measured repetition (dots), the range of the three run medians (bar) and their median (tick), on a log axis. Measured with bench.c on Linux 6.18.44 in a 4-vCPU Firecracker VM.";
  return `<figure class="sp" data-state="${esc(JSON.stringify(st))}">
<div class="sp-title">${esc(p.title)}</div>
<div class="sp-ops" role="group" aria-label="Operation">${buttons}</div>
<p class="sp-readout" data-part="readout" aria-live="polite">${readoutHtml(st)}</p>
<div class="sp-lanes" data-part="lanes">${lanesHtml(st)}</div>
<div class="sp-axis-row">${axis()}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
