// Markup for the replication lag figure: a space-time diagram of the
// replicas (one lane per node), the current step's explanation, and which
// anomalies have appeared so far.

import { esc } from "../../shared/format";
import { KINDS, NAMES, PRESETS, presetKey, simulate, type Guarantees, type Outcome, type Scenario } from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 600;
export const W_NARROW = 400;
/** Redraw with the narrow coordinate system below this figure width, in px. */
export const NARROW_PX = 520;
const TOP = 24;
const LANE = 46;
const RIGHT = 14;
const R = 7;

const f1 = (v: number): string => v.toFixed(1);
/** A value label on a solid box, so lines that pass under it do not strike it through. */
const valLabel = (x: number, y: number, text: string, bad: boolean): string => {
  const w = text.length * 6.4 + 6;
  return (
    `<g class="rlag-val${bad ? " rlag-val-bad" : ""}"><rect x="${f1(x - w / 2)}" y="${f1(y - 10)}" width="${f1(w)}" height="13" rx="2"/>` +
    `<text x="${f1(x)}" y="${f1(y)}" text-anchor="middle">${esc(text)}</text></g>`
  );
};
const lanes = (sc: Scenario): string[] => sc.partitions.flatMap((p) => p.nodes);
export const height = (sc: Scenario): number => TOP + LANE * lanes(sc).length + 30;

export const OFF: Guarantees = { ryw: false, mr: false, cp: false };

/** The diagram up to and including the given step. */
export function chart(o: Outcome, step: number, width: number = W, ids = "rlag"): string {
  const sc = o.scenario;
  const narrow = width < W;
  const LABEL = narrow ? 70 : 84;
  const H = height(sc);
  const ln = lanes(sc);
  const x = (t: number): number => LABEL + (Math.min(t, sc.horizon) / sc.horizon) * (width - LABEL - RIGHT);
  const y = (node: string): number => TOP + LANE * ln.indexOf(node) + LANE / 2;
  const axisY = TOP + LANE * ln.length + 2;
  const now = o.steps[step].t;
  const lost = new Set(o.anomalies.filter((a) => a.kind === "lost" && a.step <= step).map((a) => a.entry));
  const badRead = new Set(o.anomalies.filter((a) => a.kind !== "lost" && a.step <= step).map((a) => a.read));
  // Value labels go in a last layer, above every line.
  const labels: string[] = [];
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="rlag-chart${narrow ? " rlag-narrow" : ""}" role="img" aria-label="${esc(ariaText(o, step))}">`,
    `<defs><marker id="${ids}-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" class="rlag-head"/></marker></defs>`,
  ];
  for (let t = 0; t <= sc.horizon; t += 20) {
    out.push(`<line class="rlag-grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${TOP - 6}" y2="${axisY}"/>`);
    out.push(`<text class="rlag-tick" x="${f1(x(t))}" y="${axisY + 12}" text-anchor="${t === 0 ? "start" : t === sc.horizon ? "end" : "middle"}">${t}</text>`);
  }
  out.push(`<text class="rlag-tick" x="${f1(LABEL - 8)}" y="${axisY + 12}" text-anchor="end">ms</text>`);
  // Lanes: a thin line for a follower, a thick one while the node leads, dashed once it has crashed.
  for (const n of ln) {
    const yy = f1(y(n));
    out.push(`<text class="rlag-label" x="${LABEL - 8}" y="${f1(y(n) + 4)}" text-anchor="end">${esc(sc.labels[n] ?? n)}</text>`);
    const crashAt = sc.crash && sc.crash.node === n && o.crashStep !== null && o.crashStep <= step ? sc.crash.t : null;
    out.push(`<line class="rlag-lane" x1="${f1(x(0))}" x2="${f1(x(crashAt ?? sc.horizon))}" y1="${yy}" y2="${yy}"/>`);
    if (crashAt !== null) out.push(`<line class="rlag-lane rlag-down" x1="${f1(x(crashAt))}" x2="${f1(x(sc.horizon))}" y1="${yy}" y2="${yy}"/>`);
    const leads = o.leaders.filter((l) => l.node === n && l.step <= step);
    for (const l of leads) {
      const nextL = o.leaders.find((m) => m.part === l.part && m.from > l.from && m.step <= step);
      const end = crashAt ?? (nextL ? nextL.from : sc.horizon);
      out.push(`<line class="rlag-lead" x1="${f1(x(l.from))}" x2="${f1(x(end))}" y1="${yy}" y2="${yy}"/>`);
    }
    if (crashAt !== null) {
      const cx = x(crashAt);
      const cy = y(n);
      out.push(`<path class="rlag-x" d="M${f1(cx - 6)},${f1(cy - 6)} L${f1(cx + 6)},${f1(cy + 6)} M${f1(cx - 6)},${f1(cy + 6)} L${f1(cx + 6)},${f1(cy - 6)}"/>`);
    }
  }
  // The current moment, under the marks and labels.
  if (step > 0) {
    const xn = f1(x(now));
    out.push(`<line class="rlag-now" x1="${xn}" x2="${xn}" y1="${TOP - 10}" y2="${axisY}"/>`);
  }
  // Replication: one arrow per delivered entry, a dashed red line to the crash for a lost one.
  for (const e of o.entries) {
    if (e.step > step) continue;
    for (const [node, at] of Object.entries(e.applied)) {
      const st = e.appliedStep[node];
      if (st === undefined || st > step) continue;
      const via = e.sent[node];
      const x0 = x(via.t);
      const y0 = y(via.from);
      const y1 = y(node);
      const dir = y1 > y0 ? 1 : -1;
      if (at === null) {
        const tc = sc.crash!.t;
        const arrive = via.t + (sc.partitions.find((p) => p.id === e.part)!.lag[node] ?? 0);
        const frac = (tc - via.t) / Math.max(arrive - via.t, 1);
        const xe = x0 + (x(arrive) - x0) * frac;
        const ye = y0 + dir * R + (y1 - y0 - 2 * dir * R) * frac;
        out.push(`<line class="rlag-repl rlag-lost" x1="${f1(x0)}" y1="${f1(y0 + dir * R)}" x2="${f1(xe)}" y2="${f1(ye)}"/>`);
      } else {
        out.push(`<line class="rlag-repl" x1="${f1(x0)}" y1="${f1(y0 + dir * R)}" x2="${f1(x(at))}" y2="${f1(y1 - dir * (R - 2))}" marker-end="url(#${ids}-arrow)"/>`);
      }
    }
  }
  // Writes, at the leader that took them.
  for (const e of o.entries) {
    if (e.step > step) continue;
    const cx = f1(x(e.commit));
    const cy = y(e.node);
    const cls = lost.has(e.id) ? "rlag-w rlag-bad" : "rlag-w";
    out.push(
      `<g class="${cls}"><circle cx="${cx}" cy="${f1(cy)}" r="${R}"><title>${esc(`${e.client} writes ${e.key} = ${e.value} at ${e.commit} ms`)}</title></circle>` +
        `<text class="rlag-in" x="${cx}" y="${f1(cy + 3.5)}" text-anchor="middle">${esc(e.client)}</text></g>`,
    );
    labels.push(valLabel(x(e.commit), cy - R - 4, `${e.key}=${e.value}`, lost.has(e.id)));
  }
  // Reads, at the node that serves them.
  for (const r of o.reads) {
    if (r.startStep > step) continue;
    const cy = y(r.node);
    const done = r.end !== null && r.endStep <= step;
    const bad = done && (r.failed || badRead.has(r.idx));
    const cls = bad ? "rlag-r rlag-bad" : "rlag-r";
    const x0 = x(r.start);
    const xEnd = done ? x(r.end!) : x(Math.max(now, r.start));
    const parts: string[] = [];
    if (xEnd - x0 > R) {
      parts.push(`<line class="rlag-wait" x1="${f1(x0 + R)}" x2="${f1(xEnd - (done ? R : 0))}" y1="${f1(cy)}" y2="${f1(cy)}"/>`);
    }
    parts.push(`<circle class="rlag-open" cx="${f1(x0)}" cy="${f1(cy)}" r="${R}"><title>${esc(`${r.client} reads ${r.key} from ${r.start} ms`)}</title></circle>`);
    parts.push(`<text class="rlag-in" x="${f1(x0)}" y="${f1(cy + 3.5)}" text-anchor="middle">${esc(r.client)}</text>`);
    if (done) {
      const label = r.failed ? "fails" : `${r.key}=${r.value ?? 0}`;
      if (xEnd - x0 > R) {
        parts.push(`<circle class="rlag-done" cx="${f1(xEnd)}" cy="${f1(cy)}" r="${R}"/>`);
        parts.push(`<text class="rlag-in rlag-in-done" x="${f1(xEnd)}" y="${f1(cy + 3.5)}" text-anchor="middle">${esc(r.client)}</text>`);
      }
      labels.push(valLabel(xEnd, cy + R + 13, label, bad));
    }
    out.push(`<g class="${cls}">${parts.join("")}</g>`);
  }
  out.push(...labels, `</svg>`);
  return out.join("");
}

/** A text alternative for the diagram at a step: every read answered so far. */
export function ariaText(o: Outcome, step: number): string {
  const t = o.steps[step].t;
  const reads = o.reads
    .filter((r) => r.end !== null && r.endStep <= step)
    .map((r) => `${r.client} read ${r.key} at ${o.scenario.labels[r.node]}, ${r.failed ? "failed" : `got ${r.value ?? 0}`}`);
  return `Replication timeline at ${t} ms. Writes: ${o.entries.filter((e) => e.step <= step).map((e) => `${e.client} wrote ${e.key} = ${e.value} at ${e.commit} ms`).join("; ") || "none yet"}. Reads: ${reads.join("; ") || "none answered yet"}.`;
}

export function chips(o: Outcome, step: number): string {
  const kinds: (keyof typeof NAMES)[] = [...KINDS];
  if (o.scenario.crash) kinds.push("lost");
  return kinds
    .map((k) => {
      const on = o.anomalies.some((a) => a.kind === k && a.step <= step);
      return `<li class="rlag-chip" data-on="${on}"><span class="rlag-mark" aria-hidden="true">${on ? "✗" : "✓"}</span>${esc(NAMES[k])}<span class="rlag-sr">${on ? ": violated" : ": not violated so far"}</span></li>`;
    })
    .join("");
}

export const counter = (o: Outcome, step: number): string =>
  `Step ${step} of ${o.steps.length - 1} · ${o.steps[step].t} ms`;

export function legend(sc: Scenario): string {
  const sw = (inner: string): string => `<svg class="rlag-sw" viewBox="0 0 24 16" aria-hidden="true">${inner}</svg>`;
  const items: [string, string][] = [
    [sw(`<g class="rlag-w"><circle cx="12" cy="8" r="6"/></g>`), "write, acknowledged at once"],
    [sw(`<line class="rlag-repl" x1="1" y1="3" x2="22" y2="13"/>`), "entry applied by a follower"],
    [sw(`<g class="rlag-r"><circle class="rlag-open" cx="12" cy="8" r="6"/></g>`), "read"],
    [sw(`<g class="rlag-r"><line class="rlag-wait" x1="1" y1="8" x2="16" y2="8"/><circle class="rlag-done" cx="17" cy="8" r="6"/></g>`), "read waiting for its token"],
    [sw(`<g class="rlag-r rlag-bad"><circle class="rlag-open" cx="12" cy="8" r="6"/></g>`), "anomaly"],
  ];
  items.splice(2, 0, [sw(`<line class="rlag-lane" x1="1" y1="8" x2="23" y2="8"/><line class="rlag-lead" x1="1" y1="8" x2="23" y2="8"/>`), "leader"]);
  if (sc.crash) items.push([sw(`<line class="rlag-repl rlag-lost" x1="1" y1="3" x2="22" y2="13"/>`), "lost in the crash"]);
  return items.map(([s, t]) => `<li>${s}<span>${esc(t)}</span></li>`).join("");
}

const CHECKS: [keyof Guarantees, string][] = [
  ["ryw", "read your writes"],
  ["mr", "monotonic reads"],
  ["cp", "consistent prefix"],
];

export function controls(g: Guarantees): string {
  const boxes = CHECKS.map(
    ([k, t]) => `<label class="rlag-check"><input type="checkbox" name="${k}" ${g[k] ? "checked" : ""} disabled><span>${esc(t)}</span></label>`,
  ).join("");
  return (
    `<fieldset class="rlag-guar"><legend>Enforce with session tokens</legend><div class="rlag-boxes">${boxes}</div></fieldset>` +
    `<div class="rlag-nav"><button type="button" name="first" disabled>Start</button>` +
    `<button type="button" name="prev" disabled>Back</button>` +
    `<button type="button" name="next" disabled>Next</button>` +
    `<span class="rlag-count" data-part="count" aria-live="polite"></span></div>`
  );
}

/** The first figure states the model; the others refer back to it instead of repeating it. */
export function caption(key: string): string {
  const same = "Simulation, not a trace, with the model of the read-your-writes figure above";
  switch (key) {
    case "monotonic":
      return `${same}.`;
    case "prefix":
      return `${same}, and two partitions, each with its own log and lag.`;
    case "failover":
      return `${same}. Entries in flight from the leader when it crashes are lost; after the timeout the follower with the longest log is promoted. Tokens carry the term, so a token for a discarded write is detected.`;
    default:
      return "Simulation, not a trace. Each partition has one leader that acknowledges a write as soon as it has appended it and ships it to each follower, which applies the log in order after a fixed lag. A read with a token waits at its node until the node has applied the token's position.";
  }
}

/**
 * The longest step explanations of a preset over every choice of guarantees.
 * Hidden copies sit in the same grid cell as the live text, so the box is as
 * tall as the longest of them wraps at the current width, and no taller.
 */
export function longestTexts(sc: Scenario, n = 4): string[] {
  const all = new Set<string>();
  for (let b = 0; b < 8; b++) {
    for (const s of simulate(sc, { ryw: !!(b & 1), mr: !!(b & 2), cp: !!(b & 4) }).steps) all.add(s.text);
  }
  return [...all].sort((a, b) => b.length - a.length).slice(0, n);
}

export function render(props: Props): string {
  const key = presetKey(props.preset);
  const sc = PRESETS[key];
  const o = simulate(sc, OFF);
  return (
    `<figure class="rlag" data-preset="${key}">` +
    `<form class="rlag-controls" autocomplete="off">${controls(OFF)}</form>` +
    `<div class="rlag-plot" data-part="plot">${chart(o, 0, W, `rlag-${key}`)}</div>` +
    `<div class="rlag-textbox"><p class="rlag-text" data-part="text" aria-live="polite">${esc(o.steps[0].text)}</p>` +
    longestTexts(sc).map((t) => `<p class="rlag-text rlag-sizer" aria-hidden="true">${esc(t)}</p>`).join("") +
    `</div>` +
    `<div class="rlag-anom"><span class="rlag-anom-label">Anomalies so far</span><ul class="rlag-chips" data-part="chips">${chips(o, 0)}</ul></div>` +
    `<ul class="rlag-legend">${legend(sc)}</ul>` +
    `<figcaption>${esc(caption(key))}</figcaption></figure>`
  ).replace(`data-part="count" aria-live="polite"></span>`, `data-part="count" aria-live="polite">${esc(counter(o, 0))}</span>`);
}
