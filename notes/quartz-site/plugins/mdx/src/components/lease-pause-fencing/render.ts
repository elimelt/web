// Markup for the lease pause figure: four lanes on one real-time axis (the
// Paxos group's count of each lease, the old primary P1 with its own clock
// and lease check, the new primary P2, and the storage server), and a
// readout. The controls sit on the timeline: the fault block on P1's lane
// moves and stretches, P1's clock ticks drag to change its rate, and the
// switches on the P1 and storage lanes choose the fault and turn sequencers
// on. Two layouts are drawn at build time; CSS shows the narrow one on
// phones.

import { esc, num } from "../../shared/format";
import { DEFAULT, EPS, pauseThreshold, RATE_BOUND, RENEW, simulate, staleAccepted, T_END, TERM, lastGrantBefore, type Run, type Setup } from "./model";

export interface Layout {
  name: "wide" | "narrow";
  w: number;
  x0: number;
  x1: number;
}
export const WIDE: Layout = { name: "wide", w: 640, x0: 14, x1: 626 };
export const NARROW: Layout = { name: "narrow", w: 420, x0: 12, x1: 408 };
export const LAYOUTS = [WIDE, NARROW];

export const Y = { group: 30, p1: 74, clock: 92, p2: 150, store: 196, axis: 214 };
export const H = 242;

export const xOf = (L: Layout, t: number): number => L.x0 + ((L.x1 - L.x0) * t) / T_END;
export const tOf = (L: Layout, x: number): number => ((x - L.x0) * T_END) / (L.x1 - L.x0);
const s1 = (t: number): string => `${num(t, 1)} s`;

/** The local clock readings that get a tick on P1's clock row. */
export const CLOCK_TICKS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50];

// A lane's label baseline: the narrow layout's larger type sits 4 units higher
// so it clears the renewal markers on P1's lane.
const labelY = (L: Layout, y: number): number => y - (L.name === "wide" ? 17 : 21);

function laneLabel(L: Layout, y: number, wide: string, narrow: string): string {
  return `<text class="lease-pause-fencing-label" x="${L.x0}" y="${labelY(L, y)}">${L.name === "wide" ? wide : narrow}</text>`;
}

const bar = (L: Layout, from: number, to: number, y: number, cls: string, h = 10): string =>
  to > from ? `<rect class="${cls}" x="${xOf(L, from)}" y="${y - h / 2}" width="${xOf(L, Math.min(to, T_END)) - xOf(L, from)}" height="${h}" rx="2"/>` : "";

function switchEl(name: string, x: number, y: number, label: string, on: boolean, anchor: "start" | "end", tab: string): string {
  return `<g class="lease-pause-fencing-switch" data-switch="${name}" ${tab} role="switch" aria-checked="${on}" aria-label="${esc(label)}"><text x="${x}" y="${y}" text-anchor="${anchor}">${esc(label)}: <tspan class="lease-pause-fencing-on">${on ? "on" : "off"}</tspan></text></g>`;
}

function kindSwitch(L: Layout, setup: Setup, tab: (on: boolean) => string): string {
  const y = labelY(L, Y.p1);
  const xr = L.x1;
  const opt = (kind: "pause" | "partition", x: number, text: string) =>
    `<g class="lease-pause-fencing-kind" data-kind="${kind}" ${tab(setup.kind === kind)} role="radio" aria-checked="${setup.kind === kind}"><text x="${x}" y="${y}" text-anchor="end">${text}</text></g>`;
  return `<g role="radiogroup" aria-label="Fault on P1">${opt("partition", xr, "partition")}${opt("pause", xr - 72, "pause")}</g>`;
}

export function svg(L: Layout, run: Run, live = false): string {
  const { setup } = run;
  // Before the script runs, the controls drawn in the SVG are out of the tab order and marked disabled.
  const tab = (on: boolean) => (live ? `tabindex="${on ? 0 : -1}"` : `tabindex="-1" aria-disabled="true"`);
  const p: string[] = [];
  // Real-time axis.
  for (let t = 0; t <= T_END; t += 5) {
    const x = xOf(L, t);
    p.push(`<line class="lease-pause-fencing-grid" x1="${x}" x2="${x}" y1="${Y.group - 10}" y2="${Y.axis - 8}"/>`);
    p.push(`<text class="lease-pause-fencing-tick" x="${x}" y="${Y.axis + 6}">${t}</text>`);
  }
  p.push(`<text class="lease-pause-fencing-tick lease-pause-fencing-unit" x="${L.x1}" y="${Y.axis + 20}">real time, s</text>`);

  // The group's count.
  p.push(laneLabel(L, Y.group, "Paxos group: each lease as the group counts it (term + ε)", "Paxos group: lease as it counts it"));
  for (const seg of run.groupLease1) p.push(bar(L, seg.from, seg.to, Y.group, "lease-pause-fencing-g1"));
  for (const seg of run.groupLease1.slice(1)) p.push(`<line class="lease-pause-fencing-renew-tick" x1="${xOf(L, seg.from)}" x2="${xOf(L, seg.from)}" y1="${Y.group - 7}" y2="${Y.group + 7}"/>`);
  if (run.grant2 !== null) {
    p.push(bar(L, run.grant2, T_END, Y.group, "lease-pause-fencing-g2"));
    const x = xOf(L, run.grant2);
    p.push(`<line class="lease-pause-fencing-grant" x1="${x}" x2="${x}" y1="${Y.group - 8}" y2="${Y.store + 12}"/>`);
  }

  // P1's clock row: ticks at its own readings, placed in real time.
  const ticks = CLOCK_TICKS.filter((c) => c / setup.rate <= T_END)
    .map((c) => {
      const x = xOf(L, c / setup.rate);
      return `<line x1="${x}" x2="${x}" y1="${Y.clock - 4}" y2="${Y.clock + 4}"/><text x="${x}" y="${Y.clock + 16}">${c}</text>`;
    })
    .join("");
  p.push(
    `<g class="lease-pause-fencing-clock" ${tab(true)} role="slider" aria-label="P1's clock rate, times real time" aria-valuemin="0.6" aria-valuemax="1.4" aria-valuenow="${num(setup.rate, 2)}"><rect class="lease-pause-fencing-hit" x="${L.x0 - 6}" y="${Y.clock - 7}" width="${L.x1 - L.x0 + 12}" height="27" rx="3"/>${ticks}</g>`,
  );

  // P1: its own lease check, writes, renewals and the fault.
  p.push(laneLabel(L, Y.p1, `P1, old primary: its lease check passes; its clock (below) runs ${num(setup.rate, 2)}×`, `P1: lease check; clock ${num(setup.rate, 2)}×`));
  p.push(kindSwitch(L, setup, tab));
  for (const seg of run.p1Lease) p.push(bar(L, seg.from, seg.to, Y.p1, "lease-pause-fencing-view1"));
  for (const r of run.renewals) {
    const x = xOf(L, r.t);
    p.push(`<path class="lease-pause-fencing-renew lease-pause-fencing-${r.outcome}" d="M${x} ${Y.p1 - 11}l4 -5h-8z"><title>renewal at ${s1(r.t)}: ${r.outcome}</title></path>`);
  }
  for (const w of run.writes.filter((w) => w.from === 1)) {
    p.push(`<line class="lease-pause-fencing-w1${w.stale ? " lease-pause-fencing-stale" : ""}" x1="${xOf(L, w.t)}" x2="${xOf(L, w.t)}" y1="${Y.p1 + 7}" y2="${Y.store - 8}"/>`);
  }
  const fx0 = xOf(L, run.faultStart);
  const fx1 = xOf(L, Math.min(run.faultEnd, T_END));
  p.push(
    `<g class="lease-pause-fencing-fault lease-pause-fencing-${setup.kind}" ${tab(true)} role="slider" aria-label="${setup.kind === "pause" ? "Pause" : "Partition"} start, seconds" aria-valuenow="${num(run.faultStart, 1)}" aria-valuetext="${esc(`starts at ${s1(run.faultStart)}`)}">` +
      `<rect class="lease-pause-fencing-block" x="${fx0}" y="${Y.p1 - 9}" width="${Math.max(2, fx1 - fx0)}" height="18" rx="3"/>` +
      `<text class="lease-pause-fencing-block-text" x="${(fx0 + fx1) / 2}" y="${Y.p1 + 4}">${fx1 - fx0 > 60 ? (setup.kind === "pause" ? "paused" : "cut off") : ""}</text></g>`,
  );
  p.push(
    `<g class="lease-pause-fencing-edge" ${tab(true)} role="slider" aria-label="${setup.kind === "pause" ? "Pause" : "Partition"} length, seconds" aria-valuemin="0.5" aria-valuemax="24" aria-valuenow="${num(setup.duration, 1)}"><rect class="lease-pause-fencing-hit" x="${fx1 - 9}" y="${Y.p1 - 15}" width="18" height="30"/><rect class="lease-pause-fencing-grip" x="${fx1 - 3}" y="${Y.p1 - 12}" width="6" height="24" rx="2"/></g>`,
  );

  // P2.
  const g2 = run.grant2 === null ? "" : `, granted the lease at ${s1(run.grant2)}`;
  p.push(laneLabel(L, Y.p2, `P2, new primary${g2}`, `P2${g2}`));
  if (run.grant2 !== null) p.push(bar(L, run.grant2, T_END, Y.p2, "lease-pause-fencing-view2"));
  for (const w of run.writes.filter((w) => w.from === 2)) p.push(`<line class="lease-pause-fencing-w2" x1="${xOf(L, w.t)}" x2="${xOf(L, w.t)}" y1="${Y.p2 + 7}" y2="${Y.store - 8}"/>`);

  // Storage.
  p.push(laneLabel(L, Y.store, "Storage server: accepts or rejects each write", "Storage server"));
  p.push(switchEl("sequencers", L.x1, labelY(L, Y.store), "Sequencers", setup.sequencers, "end", tab(true)));
  p.push(`<line class="lease-pause-fencing-store-line" x1="${L.x0}" x2="${L.x1}" y1="${Y.store}" y2="${Y.store}"/>`);
  for (const w of run.writes) {
    const x = xOf(L, w.t);
    const cls = `lease-pause-fencing-mark lease-pause-fencing-m${w.from}${w.stale ? " lease-pause-fencing-stale" : ""}${w.accepted ? "" : " lease-pause-fencing-rejected"}`;
    const what = `${w.from === 1 ? "P1" : "P2"} write at ${s1(w.t)}, generation ${w.gen}: ${w.accepted ? "accepted" : "rejected"}`;
    p.push(`<g class="${cls}"><circle cx="${x}" cy="${Y.store}" r="${w.stale ? 6 : 4}"/>${w.accepted ? "" : `<path d="M${x - 4} ${Y.store - 4}l8 8M${x + 4} ${Y.store - 4}l-8 8"/>`}<title>${esc(what)}</title></g>`);
  }

  const label = `Timeline from 0 to ${T_END} seconds. ${readoutText(run)}`;
  return `<svg class="lease-pause-fencing-svg lease-pause-fencing-${L.name}" viewBox="0 0 ${L.w} ${H}" role="group" aria-label="${esc(label)}">${p.join("")}</svg>`;
}

/** The readout's facts as plain sentences. */
function sentences(run: Run): { tone: "good" | "bad" | "plain"; text: string }[] {
  const { setup } = run;
  const out: { tone: "good" | "bad" | "plain"; text: string }[] = [];
  const end = Math.min(run.faultEnd, T_END);
  out.push({
    tone: "plain",
    text:
      setup.kind === "pause"
        ? `P1 pauses from ${s1(run.faultStart)} to ${s1(end)}, just after its lease check for a write.`
        : `P1 is cut off from the group from ${s1(run.faultStart)} to ${s1(end)}; it keeps running, but its renewals are lost.`,
  });
  if (run.grant2 === null) {
    out.push({ tone: "good", text: `The group never stopped counting P1's lease, so it never granted a second one.` });
  } else {
    const last = run.groupLease1.at(-1)!.from;
    out.push({ tone: "plain", text: `The group's last renewal from P1 was at ${s1(last)}; it waited ${TERM + EPS} s and granted the lease to P2 at ${s1(run.grant2)}.` });
  }
  const late = run.writes.filter((w) => w.stale);
  const acc = staleAccepted(run);
  const rej = late.filter((w) => !w.accepted);
  if (!late.length) {
    out.push({ tone: "good", text: run.grant2 === null ? `Only P1 writes.` : `P1 issued no write after that grant.` });
  } else {
    const times = (ws: typeof late) => ws.map((w) => s1(w.t)).join(", ");
    if (acc.length) {
      const before = acc.filter((w) => !run.writes.some((v) => v.from === 2 && v.accepted && v.t < w.t));
      const after = acc.filter((w) => !before.includes(w));
      if (after.length) out.push({ tone: "bad", text: `Storage accepted P1's write${after.length > 1 ? "s" : ""} at ${times(after)}, after P2's: both primaries have written.` });
      if (before.length)
        out.push({
          tone: setup.sequencers ? "good" : "bad",
          text: setup.sequencers
            ? `P1's write at ${times(before)} came after P2's grant but before any generation 2 write, so storage accepted it; it is ordered before all of P2's writes.`
            : `Storage accepted P1's write at ${times(before)}, after P2 was granted the lease.`,
        });
    }
    if (rej.length) out.push({ tone: "good", text: `Storage rejected P1's write${rej.length > 1 ? "s" : ""} at ${times(rej)}: generation 1 after it had seen generation 2.` });
  }
  if (setup.kind === "pause") {
    const thr = pauseThreshold(setup.rate, run.faultStart);
    const g = lastGrantBefore(setup.rate, run.faultStart);
    out.push({
      tone: "plain",
      text: `A pause starting at ${s1(run.faultStart)} reaches past the group's count when it lasts more than ${s1(thr)}: the last renewal at ${s1(g)}, plus ${TERM} s + ε, minus ${s1(run.faultStart)}.`,
    });
  } else {
    out.push({
      tone: "plain",
      text: `With renewals lost, P1's own check outlasts the group's count only if its clock runs slower than ${num(RATE_BOUND, 2)}× real time, (${TERM} − ε) / (${TERM} + ε).`,
    });
  }
  return out;
}

export const readoutText = (run: Run): string => sentences(run).map((s) => s.text).join(" ");

export function readout(run: Run): string {
  return sentences(run)
    .map((s) => `<p${s.tone === "plain" ? "" : ` data-tone="${s.tone}"`}>${esc(s.text)}</p>`)
    .join("");
}

export interface Props {
  kind?: string;
}

export function initialSetup(props: Props): Setup {
  return { ...DEFAULT, kind: props.kind === "partition" ? "partition" : "pause", ...(props.kind === "partition" ? { rate: 0.75, slot: 6, duration: 20 } : {}) };
}

export function render(props: Props = {}): string {
  const setup = initialSetup(props);
  const run = simulate(setup);
  return [
    `<figure class="lease-pause-fencing" data-fault="${setup.kind}">`,
    `<div class="lease-pause-fencing-plot" data-part="plot">${LAYOUTS.map((L) => svg(L, run)).join("")}</div>`,
    `<div class="lease-pause-fencing-readout" data-part="readout" aria-live="polite">${readout(run)}</div>`,
    `<figcaption>Simulation: lease term ${TERM} s, ε = ${EPS} s, renewals every ${RENEW} s and a write every second on P1's clock, messages instantaneous. Drag the fault block on P1's lane, or its right edge, to move or stretch it; drag P1's clock ticks to change its rate. Each control also takes the arrow keys. Blue is generation 1, orange generation 2; a red ring marks a write P1 issued after P2's grant, a cross a rejected write.</figcaption>`,
    `</figure>`,
  ].join("");
}
