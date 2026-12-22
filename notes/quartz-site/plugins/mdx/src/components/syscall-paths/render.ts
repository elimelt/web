// Markup for the syscall-paths figure, a static figure in two forms.
//
// "platforms": getpid under four ways of intercepting it, one lane per design
// with the hops the call takes and, under them, every measured repetition on a
// shared log axis.
//
// "operations": every measured operation as a row, with each lane's median and
// the range of its run medians on the same log axis, in two blocks: runc
// against gVisor in pods (with what a Kata guest would do, from its design),
// and gVisor with and without directfs outside Kubernetes.
//
// Everything is computed at build time from the recorded runs in data.ts.

import { esc } from "../../shared/format";
import {
  BLOCKS,
  DECADES,
  LANES,
  OPS,
  PATH_LANES,
  PATH_OP,
  axisFraction,
  blockOps,
  figureKind,
  formatNs,
  kataExits,
  path,
  ratio,
  stats,
  type Block,
  type LaneId,
  type Op,
  type OpId,
} from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

const SW = 400;
const PAD = 14;
const SH = 20;
const f1 = (v: number): string => String(Math.round(v * 10) / 10);
export const xOf = (ns: number): number => PAD + axisFraction(ns) * (SW - 2 * PAD);
const tick = (ns: number): string => (ns >= 1e6 ? "1 ms" : ns >= 1e3 ? `${ns / 1e3} µs` : `${ns} ns`);

const gridLines = (h: number): string =>
  DECADES.map((d) => `<line class="sp-grid" x1="${f1(xOf(d))}" x2="${f1(xOf(d))}" y1="0" y2="${h}"/>`).join("");

function axis(): string {
  const t = DECADES.map(
    (d) => `<line class="sp-tick" x1="${f1(xOf(d))}" x2="${f1(xOf(d))}" y1="0" y2="4"/><text x="${f1(xOf(d))}" y="15">${tick(d)}</text>`,
  ).join("");
  return `<svg class="sp-axis" viewBox="0 0 ${SW} 18" aria-hidden="true"><line class="sp-tick" x1="${PAD}" x2="${SW - PAD}" y1="0" y2="0"/>${t}</svg>`;
}

// ---------- the path form ----------

/** Every repetition of one lane's operation as dots, the run-median range as a bar, the median as a tick. */
function strip(lane: LaneId, op: OpId): string {
  const s = stats(lane, op)!;
  const dots = s.reps
    .map((ns, i) => `<circle class="sp-dot" cx="${f1(xOf(ns))}" cy="${f1(SH / 2 + ((i % 5) - 2) * 1.8)}" r="2.6"/>`)
    .join("");
  const m = f1(xOf(s.median));
  return `<svg class="sp-strip" viewBox="0 0 ${SW} ${SH}" aria-hidden="true">${gridLines(SH)}<line class="sp-range" x1="${f1(xOf(s.min))}" x2="${f1(xOf(s.max))}" y1="${SH / 2}" y2="${SH / 2}"/>${dots}<line class="sp-median" x1="${m}" x2="${m}" y1="1" y2="${SH - 1}"/></svg>`;
}

function costText(lane: LaneId, op: OpId): string {
  const s = stats(lane, op)!;
  const range = s.min === s.max ? "" : ` <span class="sp-range-text">(${esc(formatNs(s.min))} to ${esc(formatNs(s.max))})</span>`;
  return `<b>${esc(formatNs(s.median))}</b>${range}`;
}

export function laneHtml(id: LaneId, op: OpId): string {
  const lane = LANES[id];
  const s = stats(id, op)!;
  const label = `${lane.label}, ${lane.sub}: ${path(id, op).join(", then ")}. Median of run medians ${formatNs(s.median)}, run medians ${formatNs(s.min)} to ${formatNs(s.max)}, ${s.reps.length} repetitions.`;
  return `<div class="sp-lane sp-c-${id}" role="listitem" aria-label="${esc(label)}">
<div class="sp-lane-head"><span class="sp-lane-label">${esc(lane.label)}</span><span class="sp-lane-sub">${esc(lane.sub)}</span><span class="sp-cost">${costText(id, op)}</span></div>
<ol class="sp-path" aria-hidden="true">${path(id, op).map((h) => `<li>${esc(h)}</li>`).join("")}</ol>
${strip(id, op)}
</div>`;
}

/** Each lane's median as a multiple of the first lane's. */
export function ratiosText(lanes: LaneId[], op: OpId): string {
  const base = lanes[0];
  return lanes
    .slice(1)
    .map((l) => {
      const r = ratio(l, base, op)!;
      return `${LANES[l].label}: ${r >= 10 ? r.toFixed(0) : r.toFixed(r >= 2 ? 1 : 2)}×`;
    })
    .join("; ");
}

function pathFigure(caption: string): string {
  const op = OPS.find((o) => o.id === PATH_OP)!;
  return `<figure class="sp sp-paths">
<div class="sp-title">${esc(op.what)}, under four ways of intercepting it</div>
<p class="sp-readout">Median cost against the process on the node: ${esc(ratiosText(PATH_LANES, PATH_OP))}.</p>
<div class="sp-lanes" role="list">${PATH_LANES.map((l) => laneHtml(l, PATH_OP)).join("")}</div>
<div class="sp-axis-row">${axis()}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

// ---------- the operations form ----------

const MH = 24;

/** One operation's row in a block: a median dot and run-median range per lane. */
function marks(b: Block, op: OpId): string {
  const k = b.lanes.length;
  const out: string[] = [];
  b.lanes.forEach((lane, i) => {
    const s = stats(lane, op);
    if (!s) return;
    const y = f1(MH / 2 + (i - (k - 1) / 2) * 6);
    out.push(
      `<g class="sp-c-${lane}"><line class="sp-mrange" x1="${f1(xOf(s.min))}" x2="${f1(xOf(s.max))}" y1="${y}" y2="${y}"/><circle class="sp-mdot" cx="${f1(xOf(s.median))}" cy="${y}" r="3.2"/></g>`,
    );
  });
  return `<svg class="sp-mstrip" viewBox="0 0 ${SW} ${MH}" aria-hidden="true">${gridLines(MH)}${out.join("")}</svg>`;
}

const KATA: Record<ReturnType<typeof kataExits>, string> = { no: "stays in guest", yes: "exits", depends: "exits unless cached" };

/** Where gVisor's Sentry serves the operation: its path between the trap and the resume. */
export function sentryShort(op: OpId): string {
  const hops = path("gvisor", op);
  if (op === "clock_gettime") return "Sentry's vDSO, no trap";
  return hops.slice(3, -1).join(", ");
}

function opRow(b: Block, o: Op): string {
  const vals = b.lanes
    .map((l) => {
      const s = stats(l, o.id);
      return s ? `${LANES[l].label} ${formatNs(s.median)}` : `${LANES[l].label} not run`;
    })
    .join("; ");
  const sub = b.kata ? `<span class="sp-op-sub">gVisor: ${esc(sentryShort(o.id))}</span>` : "";
  const kata = b.kata ? `<span class="sp-kata sp-kata-${kataExits(o.id)}">${esc(KATA[kataExits(o.id)])}</span>` : "";
  return `<div class="sp-op${b.kata ? " sp-op-kata" : ""}" role="listitem" aria-label="${esc(`${o.what}: ${vals}${b.kata ? `; a Kata guest ${KATA[kataExits(o.id)]}` : ""}.`)}"><span class="sp-op-label">${esc(o.short)}${sub}</span>${marks(b, o.id)}${kata}</div>`;
}

export function blockHtml(b: Block): string {
  const legend = b.lanes
    .map((l) => `<span class="sp-key sp-c-${l}"><i></i>${esc(LANES[l].label)}<span class="sp-lane-sub"> ${esc(LANES[l].sub)}</span></span>`)
    .join("");
  const head = `<div class="sp-op sp-op-head${b.kata ? " sp-op-kata" : ""}" aria-hidden="true"><span class="sp-op-label"></span><span class="sp-legend">${legend}</span>${b.kata ? `<span class="sp-kata-head">Kata VM, from its design</span>` : ""}</div>`;
  const axisRow = `<div class="sp-op sp-op-axis${b.kata ? " sp-op-kata" : ""}" aria-hidden="true"><span class="sp-op-label"></span>${axis()}${b.kata ? "<span></span>" : ""}</div>`;
  return `<section class="sp-block sp-block-${b.id}"><div class="sp-title">${esc(b.title)}</div>${head}<div role="list">${blockOps(b).map((o) => opRow(b, o)).join("")}</div>${axisRow}</section>`;
}

function operationsFigure(caption: string): string {
  return `<figure class="sp sp-ops">
${BLOCKS.map(blockHtml).join("\n")}
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

export function render(props: Props): string {
  const kind = figureKind(props.preset);
  const own = typeof props.caption === "string" ? props.caption : null;
  if (kind === "platforms") {
    return pathFigure(
      own ??
        "Each lane lists the hops getpid takes under that design; the strip under it shows every measured repetition (dots), the range of the three run medians (bar) and their median (tick), on a log axis. Measured with bench.c on Linux 6.18.44 in a 4-vCPU Firecracker VM.",
    );
  }
  return operationsFigure(
    own ??
      "Each row is one operation timed in a loop by bench.c: a dot at the median of three run medians and a bar over the range of the run medians, per lane, on a log axis. Under each operation, the part of gVisor that serves it. The Kata column is what the virtio design implies, not a measurement: no Kata pod could run on the test node. Linux 6.18.44 in a 4-vCPU Firecracker VM.",
  );
}
