// Markup for the lease failover figure: a timeline of the view service, both
// servers and two clients around a crash or partition of the primary, and a
// readout of what the simulation produced. The controls sit on the timeline:
// the dashed failure line is a slider that moves the failure, S2's lane label
// switches replication between synchronous and asynchronous, and, in the
// partition copy, S1's lane label switches its read lease on and off.

import { esc } from "../../shared/format";
import {
  AT_MAX,
  AT_MIN,
  gap,
  lostWrites,
  PARAMS,
  PRESETS,
  presetKey,
  simulate,
  staleReads,
  type Op,
  type Outcome,
  type Setting,
} from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 600;
export const W_NARROW = 400;
/** Redraw with the narrow coordinate system below this figure width, in px. */
export const NARROW_PX = 520;
const TOP = 30;
const LANE = 30;
const RIGHT = 18;
const LANES = ["view svc", "S1", "S2", "client A", "client B"];
const H = TOP + LANE * LANES.length + 36;

const f1 = (v: number): string => v.toFixed(1);
const name = (c: string): string => (c === "a" ? "A" : "B");
const srv = (s: string | null): string => (s === "s1" ? "S1" : s === "s2" ? "S2" : "");

function opClass(op: Op, lost: Set<Op>, stale: Set<Op>): string {
  if (lost.has(op) || stale.has(op)) return "lf-bad";
  if (!op.ok) return "lf-fail";
  return op.kind === "w" ? "lf-w" : "lf-r";
}

function opTitle(op: Op, lost: Set<Op>, stale: Set<Op>): string {
  const what = op.kind === "w" ? `write ${op.value}` : op.ok ? `read, returned ${op.value || "the initial value"}` : "read";
  const how = op.ok
    ? `answered by ${srv(op.server)}`
    : op.server
      ? `rejected by ${srv(op.server)}`
      : "timed out";
  const extra = lost.has(op) ? "; acknowledged but lost" : stale.has(op) ? "; stale" : "";
  return `client ${name(op.client)} ${what}, ${op.invoke} to ${op.end} ms, ${how}${extra}`;
}

export const labelWidth = (width: number): number => (width < 500 ? 66 : 76);

/**
 * The operation nearest a point given in the chart's own coordinates, for a
 * tap: the point's lane picks the client, and the operation must lie within
 * 12 units of the point horizontally, since a 20 ms bar is only a few units wide.
 */
export function pick(o: Outcome, width: number, px: number, py: number): Op | null {
  const lane = Math.floor((py - TOP) / LANE);
  if (lane !== 3 && lane !== 4) return null;
  const client = lane === 3 ? "a" : "b";
  const label = labelWidth(width);
  const x = (t: number): number => label + (Math.min(t, PARAMS.horizon) / PARAMS.horizon) * (width - label - RIGHT);
  let best: Op | null = null;
  let bestD = 12;
  for (const op of o.ops) {
    if (op.client !== client) continue;
    const x0 = x(op.invoke);
    const x1 = Math.max(x(op.end), x0 + 1);
    const d = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
    if (d <= bestD) {
      best = op;
      bestD = d;
    }
  }
  return best;
}

/** The details of an operation, as its hover title and its tap readout show them. */
export function describe(o: Outcome, op: Op): string {
  return opTitle(op, new Set(lostWrites(o)), new Set(staleReads(o)));
}

export interface ChartOptions {
  /** Which lane-label switches to draw: "sync" on S2's lane, "lease" on S1's. */
  rows?: ("sync" | "lease")[];
  /** The controls are live (the script runs): focusable, otherwise aria-disabled. */
  live?: boolean;
}

/** The failure time under a point at chart x, snapped to 10 ms and kept within the slider's range. */
export function atFromX(width: number, px: number): number {
  const label = labelWidth(width);
  const t = ((px - label) / (width - label - RIGHT)) * PARAMS.horizon;
  return Math.min(AT_MAX, Math.max(AT_MIN, Math.round(t / 10) * 10));
}

/** A two-line switch in the label column: the lane's name and the setting it controls. */
function laneSwitch(name: string, kind: "sync" | "lease", on: boolean, cy: number, label: number, live: boolean): string {
  const state = kind === "sync" ? (on ? "sync" : "async") : on ? "lease" : "no lease";
  const aria =
    kind === "sync"
      ? `S1 replies after the backup applies each write: ${on ? "on (synchronous)" : "off (asynchronous)"}`
      : `S1 serves only while it holds a ${PARAMS.lease} ms lease: ${on ? "on" : "off"}`;
  const attrs = live ? `tabindex="0"` : `aria-disabled="true"`;
  return (
    `<g class="lf-switch${on ? " lf-on" : ""}" data-switch="${kind}" role="switch" aria-checked="${on}" aria-label="${esc(aria)}" ${attrs}>` +
    `<rect x="3" y="${f1(cy - 13)}" width="${label - 9}" height="26" rx="5"/>` +
    `<text class="lf-label" x="${f1(3 + (label - 9) / 2)}" y="${f1(cy - 2)}" text-anchor="middle">${esc(name)}</text>` +
    `<text class="lf-state" x="${f1(3 + (label - 9) / 2)}" y="${f1(cy + 9)}" text-anchor="middle">${esc(state)}</text></g>`
  );
}

export function chart(o: Outcome, width: number = W, opts: ChartOptions = {}): string {
  const s = o.setting;
  const rows = opts.rows ?? [];
  const live = opts.live ?? false;
  const LABEL = labelWidth(width);
  const x = (t: number): number => LABEL + (Math.min(t, PARAMS.horizon) / PARAMS.horizon) * (width - LABEL - RIGHT);
  const y = (lane: number): number => TOP + LANE * lane + LANE / 2;
  const lost = new Set(lostWrites(o));
  const stale = new Set(staleReads(o));
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="lf-chart" role="img" aria-label="Timeline from 0 to ${PARAMS.horizon} ms: the view service's views, each server's role, and each client's operations">`,
  ];
  const axisY = TOP + LANE * LANES.length + 4;
  for (let t = 0; t <= PARAMS.horizon; t += 400) {
    out.push(`<line class="lf-grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${TOP}" y2="${axisY}"/>`);
    out.push(`<text class="lf-tick" x="${f1(x(t))}" y="${axisY + 13}" text-anchor="${t === 0 ? "start" : t === PARAMS.horizon ? "end" : "middle"}">${t}</text>`);
  }
  out.push(`<text class="lf-axis" x="${f1(x(PARAMS.horizon / 2))}" y="${axisY + 26}" text-anchor="middle">time, ms</text>`);
  LANES.forEach((label, i) => {
    if (i === 1 && rows.includes("lease")) out.push(laneSwitch(label, "lease", s.lease, y(i), LABEL, live));
    else if (i === 2 && rows.includes("sync")) out.push(laneSwitch(label, "sync", s.sync, y(i), LABEL, live));
    else out.push(`<text class="lf-label" x="${LABEL - 6}" y="${f1(y(i) + 4)}" text-anchor="end">${esc(label)}</text>`);
  });
  const bar = (cls: string, lane: number, t0: number, t1: number, h: number, text = "", title = "") => {
    if (t1 <= t0) return;
    const x0 = x(t0);
    const w = Math.max(x(t1) - x0, 1);
    out.push(
      `<g class="${cls}"><rect x="${f1(x0)}" y="${f1(y(lane) - h / 2)}" width="${f1(w)}" height="${h}" rx="2">${title ? `<title>${esc(title)}</title>` : ""}</rect>` +
        (text && w > text.length * 6.6 + 8 ? `<text x="${f1(x0 + 5)}" y="${f1(y(lane) + 4)}">${esc(text)}</text>` : "") +
        `</g>`,
    );
  };
  // The failure, drawn first so that the labels on the bars stay on top of it.
  const fx = f1(x(s.at));
  out.push(`<line class="lf-fault" x1="${fx}" x2="${fx}" y1="${TOP - 8}" y2="${axisY}"/>`);
  // View service.
  const vc = o.viewChange ?? PARAMS.horizon;
  bar("lf-view", 0, 0, vc, 16, "view 1: S1 primary");
  if (o.viewChange !== null) bar("lf-view lf-view2", 0, vc, PARAMS.horizon, 16, "view 2: S2");
  // Servers: role bars and lease strips.
  const s1End = s.failure === "crash" ? s.at : PARAMS.horizon;
  if (s.failure === "partition" && s.lease && o.s1LeaseEnd !== null) {
    bar("lf-primary", 1, 0, o.s1LeaseEnd, 12, "primary");
    bar("lf-expired", 1, o.s1LeaseEnd, PARAMS.horizon, 12, "lease expired, rejects requests");
  } else {
    bar("lf-primary", 1, 0, s1End, 12, s.failure === "partition" ? "S1 still acts as primary" : "primary");
  }
  if (s.failure === "crash") out.push(`<text class="lf-note" x="${f1(x(s.at) + 6)}" y="${f1(y(1) + 4)}">crashed</text>`);
  const s2p = o.s2Primary ?? PARAMS.horizon;
  bar("lf-backup", 2, 0, s2p, 12, "backup");
  if (o.s2Primary !== null) bar("lf-primary", 2, s2p, PARAMS.horizon, 12, "primary");
  if (s.lease) {
    for (const id of ["s1", "s2"] as const)
      for (const sp of o.leases[id]) {
        const x0 = x(sp.from);
        const w = Math.max(x(Math.min(sp.to, PARAMS.horizon)) - x0, 1);
        out.push(`<rect class="lf-lease" x="${f1(x0)}" y="${f1(y(id === "s1" ? 1 : 2) + 8)}" width="${f1(w)}" height="3.5" rx="1"/>`);
      }
  }
  for (const op of o.ops) {
    bar(opClass(op, lost, stale), op.client === "a" ? 3 : 4, op.invoke, op.end, 12, "", opTitle(op, lost, stale));
  }
  // The failure line's handle: a grip above the lanes and a wide invisible
  // hit line, drawn last so that it is on top of the bars.
  const what = s.failure === "crash" ? "S1 crashes" : "partition";
  const atLabel = `${what} at ${s.at} ms`;
  const nearEnd = x(s.at) > width - RIGHT - 60;
  const handleAttrs = live ? `tabindex="0"` : `aria-disabled="true"`;
  out.push(
    `<g class="lf-handle" role="slider" aria-label="${esc(s.failure === "crash" ? "Time S1 crashes" : "Time of the partition")}" aria-valuemin="${AT_MIN}" aria-valuemax="${AT_MAX}" aria-valuenow="${s.at}" aria-valuetext="${s.at} ms" ${handleAttrs}>` +
      `<line class="lf-hit" x1="${fx}" x2="${fx}" y1="${TOP - 26}" y2="${axisY}"/>` +
      `<path class="lf-grip" d="M${f1(x(s.at) - 6)},${TOP - 16}h12v6l-6,6l-6,-6z"/>` +
      `<text class="lf-fault-label" x="${f1(x(s.at) + (nearEnd ? -9 : 9))}" y="${TOP - 13}" text-anchor="${nearEnd ? "end" : "start"}">${esc(atLabel)}</text></g>`,
  );
  out.push(`</svg>`);
  return out.join("");
}

export function legend(s: Setting): string {
  const items: [string, string][] = [
    ["lf-key-primary", "primary"],
    ["lf-key-backup", "backup"],
  ];
  if (s.lease) items.push(["lf-key-lease", "lease held"]);
  items.push(["lf-key-w", "write acknowledged"], ["lf-key-r", "read"], ["lf-key-fail", "rejected or timed out"], ["lf-key-bad", "lost write or stale read"]);
  return items.map(([c, t]) => `<li><span class="lf-key ${c}"></span>${esc(t)}</li>`).join("");
}

const list = (ops: Op[]): string => ops.map((op) => op.value || "initial").join(", ");

export function readout(o: Outcome): string {
  const s = o.setting;
  const p: string[] = [];
  const what = s.failure === "crash" ? "crash" : "partition";
  if (o.viewChange !== null && o.s2Primary !== null) {
    p.push(
      `The view service switches to view 2 at <b>${o.viewChange} ms</b>, ${o.viewChange - s.at} ms after the ${what}, and S2 learns that it is primary at ${o.s2Primary} ms.`,
    );
  }
  if (s.lease && o.s1LeaseEnd !== null && o.s2Primary !== null) {
    const idle = o.s2Primary - o.s1LeaseEnd;
    p.push(
      s.failure === "crash"
        ? `The view service waited for S1's lease, which would have run until ${o.s1LeaseEnd} ms.`
        : `S1's lease runs out at <b>${o.s1LeaseEnd} ms</b> and it stops serving; for ${idle} ms no server serves, and the two leases never overlap.`,
    );
  } else if (s.failure === "partition" && o.s2Primary !== null) {
    p.push(`S1 never learns of view 2 and goes on serving client A, so from ${o.s2Primary} ms two servers act as primary.`);
  }
  const gb = gap(o, "b");
  p.push(
    gb === null
      ? `Client B completes no operation after the ${what}.`
      : `Client B completes no operation for <b>${gb} ms</b> after the ${what}.`,
  );
  const lost = lostWrites(o);
  const stale = staleReads(o);
  const bad: string[] = [];
  if (lost.length) bad.push(`<b>${lost.length}</b> acknowledged write${lost.length > 1 ? "s" : ""} lost (${esc(list(lost))})`);
  if (stale.length) bad.push(`<b>${stale.length}</b> stale read${stale.length > 1 ? "s" : ""}`);
  p.push(
    bad.length
      ? `<span class="lf-bad-text">${bad.join("; ")}.</span>`
      : `No acknowledged write is lost and no read returns an overwritten value.`,
  );
  return `<p>${p.join(" ")}</p>`;
}

const COMMON =
  `Messages take ${PARAMS.delay} ms; servers ping the view service every ${PARAMS.ping} ms and are declared dead after ${PARAMS.deadPings * PARAMS.ping} ms without a ping; ` +
  `clients time out after ${PARAMS.timeout} ms, ask the view service for the primary and go on with their next operation. ` +
  `In async mode the backup receives each write ${PARAMS.lag} ms after the primary applies it.`;

/** The caption for a failure kind: what the dashed red line marks, then the shared parameters. */
export function caption(failure: Setting["failure"]): string {
  const what =
    failure === "crash"
      ? "Simulation, not a trace. S1 crashes at the dashed line and does not recover."
      : "Simulation, not a trace. At the dashed line a partition separates S1 and client A from the view service, S2 and client B; S1 keeps running. The primary answers reads itself, without forwarding them to the backup.";
  return `${what} ${COMMON} Drag the dashed line, or focus it and use the arrow keys, to move the failure; press a lane's label to switch its setting. Tap or hover over an operation for its details.`;
}

export function render(props: Props): string {
  const key = presetKey(props.preset);
  const pr = PRESETS[key];
  const s = pr.setting;
  const o = simulate(s);
  return (
    `<figure class="lf" data-preset="${key}">` +
    `<div class="lf-plot" data-part="plot">${chart(o, W, { rows: pr.rows })}</div>` +
    `<ul class="lf-legend" data-part="legend">${legend(s)}</ul>` +
    `<p class="lf-detail" data-part="detail" aria-live="polite"></p>` +
    `<div class="lf-readout" data-part="readout" aria-live="polite">${readout(o)}</div>` +
    `<figcaption>${esc(caption(s.failure))}</figcaption></figure>`
  );
}
