// Markup for the replication lag figure: a space-time diagram of the replicas
// (one lane per node) on which the reader places reads and writes, the
// session guarantees enforced with tokens, and a table of how every read
// ended. The build renders the figure's opening example with its controls
// disabled; the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import {
  crashRange,
  example,
  explainOp,
  FIGURES,
  figureOf,
  encodeOps,
  focusOp,
  KINDS,
  NAMES,
  PRESETS,
  simulate,
  verdict,
  type Action,
  type FigureSpec,
  type Guarantees,
  type Outcome,
  type Scenario,
} from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 600;
/** A second drawing in a narrower coordinate system, shown instead on a phone so its text stays legible. */
export const W_NARROW = 340;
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

/** Coordinates shared by the drawing and the pointer: time to x, x to time, node to y. */
export function geometry(sc: Scenario, width: number) {
  const label = width < W ? 70 : 84;
  const span = width - label - RIGHT;
  const ln = lanes(sc);
  return {
    label,
    x: (t: number): number => label + (Math.min(t, sc.horizon) / sc.horizon) * span,
    t: (x: number): number => ((x - label) / span) * sc.horizon,
    y: (node: string): number => TOP + LANE * ln.indexOf(node) + LANE / 2,
    laneTop: (node: string): number => TOP + LANE * ln.indexOf(node),
    axisY: TOP + LANE * ln.length + 2,
  };
}

export interface ChartOpts {
  /** The controls work: lanes and marks take focus. */
  live?: boolean;
  /** The operation whose explanation is shown, ringed on the diagram. */
  selected?: number | null;
}

/** The whole diagram, with a hit area per lane and every mark removable. */
export function chart(o: Outcome, width: number = W, ids = "rlag", opts: ChartOpts = {}): string {
  const sc = o.scenario;
  const step = o.steps.length - 1;
  const narrow = width < W;
  const g = geometry(sc, width);
  const { x, y, axisY } = g;
  const LABEL = g.label;
  const H = height(sc);
  const ln = lanes(sc);
  const tab = opts.live ? "0" : "-1";
  const lost = new Set(o.anomalies.filter((a) => a.kind === "lost").map((a) => a.entry));
  const badRead = new Set(o.anomalies.filter((a) => a.kind !== "lost").map((a) => a.read));
  // Value labels go in a last layer, above every line.
  const labels: string[] = [];
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="rlag-chart${narrow ? " rlag-narrow" : ""}" role="group" aria-label="${esc(ariaText(o))}">`,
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
    const crashAt = sc.crash && sc.crash.node === n && o.crashStep !== null ? sc.crash.t : null;
    out.push(`<line class="rlag-lane" x1="${f1(x(0))}" x2="${f1(x(crashAt ?? sc.horizon))}" y1="${yy}" y2="${yy}"/>`);
    if (crashAt !== null) out.push(`<line class="rlag-lane rlag-down" x1="${f1(x(crashAt))}" x2="${f1(x(sc.horizon))}" y1="${yy}" y2="${yy}"/>`);
    for (const l of o.leaders.filter((l) => l.node === n)) {
      const nextL = o.leaders.find((m) => m.part === l.part && m.from > l.from);
      const end = crashAt ?? (nextL ? nextL.from : sc.horizon);
      out.push(`<line class="rlag-lead" x1="${f1(x(l.from))}" x2="${f1(x(end))}" y1="${yy}" y2="${yy}"/>`);
    }
    if (crashAt !== null) {
      const cx = x(crashAt);
      const cy = y(n);
      out.push(
        `<path class="rlag-x" d="M${f1(cx - 6)},${f1(cy - 6)} L${f1(cx + 6)},${f1(cy + 6)} M${f1(cx - 6)},${f1(cy + 6)} L${f1(cx + 6)},${f1(cy - 6)}"><title>Leader crash at ${crashAt} ms</title></path>`,
      );
    }
    // The lane's hit area: a pointer or Enter places the chosen operation here.
    out.push(
      `<rect class="rlag-hit" data-node="${esc(n)}" x="${f1(x(0) - 4)}" y="${f1(g.laneTop(n) + 3)}" width="${f1(x(sc.horizon) - x(0) + 8)}" height="${LANE - 6}" rx="4" tabindex="${tab}" role="button" aria-label="${esc(`${sc.labels[n] ?? n} lane. Left and right arrows move the time, Enter places the chosen operation.`)}"/>`,
    );
  }
  // Replication: one arrow per delivered entry, a dashed red line to the crash for a lost one.
  for (const e of o.entries) {
    for (const [node, at] of Object.entries(e.applied)) {
      if (e.appliedStep[node] === undefined) continue;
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
  const sel = (idx: number) => (opts.selected === idx ? " rlag-sel" : "");
  // Writes, at the leader that took them.
  for (const e of o.entries) {
    const cx = f1(x(e.commit));
    const cy = y(e.node);
    const cls = `rlag-w rlag-mark${lost.has(e.id) ? " rlag-bad" : ""}${sel(e.op)}`;
    const what = `${e.client}'s write ${e.key} = ${e.value} at ${e.commit} ms`;
    out.push(
      `<g class="${cls}" data-op="${e.op}" tabindex="${tab}" role="button" aria-label="${esc(`Remove ${what}`)}"><title>${esc(`${what}; click to remove`)}</title><circle class="rlag-ring" cx="${cx}" cy="${f1(cy)}" r="${R + 4}"/><circle cx="${cx}" cy="${f1(cy)}" r="${R}"/>` +
        `<text class="rlag-in" x="${cx}" y="${f1(cy + 3.5)}" text-anchor="middle">${esc(e.client)}</text></g>`,
    );
    labels.push(valLabel(x(e.commit), cy - R - 4, `${e.key}=${e.value}`, lost.has(e.id)));
  }
  // Reads, at the node that serves them.
  for (const r of o.reads) {
    const cy = y(r.node);
    const done = r.end !== null;
    const bad = done && (r.failed || badRead.has(r.idx));
    const x0 = x(r.start);
    const xEnd = done ? x(r.end!) : x(sc.horizon);
    const what = `${r.client}'s read of ${r.key} at ${sc.labels[r.node] ?? r.node}, ${r.start} ms`;
    const parts: string[] = [`<title>${esc(`${what}; click to remove`)}</title><circle class="rlag-ring" cx="${f1(x0)}" cy="${f1(cy)}" r="${R + 4}"/>`];
    if (xEnd - x0 > R) {
      parts.push(`<line class="rlag-wait" x1="${f1(x0 + R)}" x2="${f1(xEnd - (done ? R : 0))}" y1="${f1(cy)}" y2="${f1(cy)}"/>`);
    }
    parts.push(`<circle class="rlag-open" cx="${f1(x0)}" cy="${f1(cy)}" r="${R}"/>`);
    parts.push(`<text class="rlag-in" x="${f1(x0)}" y="${f1(cy + 3.5)}" text-anchor="middle">${esc(r.client)}</text>`);
    if (done) {
      const label = r.failed ? "fails" : `${r.key}=${r.value ?? 0}`;
      if (xEnd - x0 > R) {
        parts.push(`<circle class="rlag-done" cx="${f1(xEnd)}" cy="${f1(cy)}" r="${R}"/>`);
        parts.push(`<text class="rlag-in rlag-in-done" x="${f1(xEnd)}" y="${f1(cy + 3.5)}" text-anchor="middle">${esc(r.client)}</text>`);
      }
      labels.push(valLabel(xEnd, cy + R + 13, label, bad));
    }
    out.push(
      `<g class="rlag-r rlag-mark${bad ? " rlag-bad" : ""}${sel(r.idx)}" data-op="${r.idx}" tabindex="${tab}" role="button" aria-label="${esc(`Remove ${what}`)}">${parts.join("")}</g>`,
    );
  }
  out.push(...labels);
  // The placement cursor, moved by the pointer or the arrow keys; hidden until then.
  out.push(
    `<g class="rlag-cursor" data-part="cursor" visibility="hidden" aria-hidden="true"><line x1="0" x2="0" y1="${TOP - 8}" y2="${axisY}"/><text x="0" y="${TOP - 12}" text-anchor="middle">0 ms</text></g>`,
  );
  out.push(`</svg>`);
  return out.join("");
}

/** The diagram twice, at page and phone width; the stylesheet shows one, so nothing is redrawn on load. */
export const plots = (o: Outcome, ids: string, opts: ChartOpts = {}): string =>
  `<div class="rlag-pw">${chart(o, W, ids, opts)}</div><div class="rlag-pn">${chart(o, W_NARROW, `${ids}-n`, opts)}</div>`;

/** A text alternative for the diagram: every write and every read's answer. */
export function ariaText(o: Outcome): string {
  const reads = o.reads.map((r) => `${r.client} read ${r.key} at ${o.scenario.labels[r.node]}, ${verdict(o, r).kind === "pending" ? "no answer" : r.failed ? "failed" : `got ${r.value ?? 0}`}`);
  return `Replication timeline. Writes: ${o.entries.map((e) => `${e.client} wrote ${e.key} = ${e.value} at ${e.commit} ms`).join("; ") || "none"}. Reads: ${reads.join("; ") || "none"}.`;
}

export function legend(sc: Scenario): string {
  const sw = (inner: string): string => `<svg class="rlag-sw" viewBox="0 0 24 16" aria-hidden="true">${inner}</svg>`;
  const items: [string, string][] = [
    [sw(`<g class="rlag-w"><circle cx="12" cy="8" r="6"/></g>`), "write, acknowledged at once"],
    [sw(`<line class="rlag-repl" x1="1" y1="3" x2="22" y2="13"/>`), "entry applied by a follower"],
    [sw(`<line class="rlag-lane" x1="1" y1="8" x2="23" y2="8"/><line class="rlag-lead" x1="1" y1="8" x2="23" y2="8"/>`), "leader"],
    [sw(`<g class="rlag-r"><circle class="rlag-open" cx="12" cy="8" r="6"/></g>`), "read"],
    [sw(`<g class="rlag-r"><line class="rlag-wait" x1="1" y1="8" x2="16" y2="8"/><circle class="rlag-done" cx="17" cy="8" r="6"/></g>`), "read waiting for its token"],
    [sw(`<g class="rlag-r rlag-bad"><circle class="rlag-open" cx="12" cy="8" r="6"/></g>`), "anomaly"],
  ];
  if (sc.crash) items.push([sw(`<line class="rlag-repl rlag-lost" x1="1" y1="3" x2="22" y2="13"/>`), "lost in the crash"]);
  return items.map(([s, t]) => `<li>${s}<span>${esc(t)}</span></li>`).join("");
}

/** How every read ended, plus each acknowledged write that failover discarded. */
export function table(o: Outcome, selected: number | null, live = false): string {
  const sc = o.scenario;
  const rows = o.reads
    .slice()
    .sort((a, b) => a.start - b.start || a.idx - b.idx)
    .map((r) => {
      const v = verdict(o, r);
      const answered = r.end === null ? "—" : r.end > r.start ? `${r.end} (waited ${r.end - r.start})` : String(r.end);
      const value = r.end === null || r.failed ? "—" : `${r.key} = ${r.value ?? 0}`;
      return (
        `<tr data-v="${v.kind}"${selected === r.idx ? ' class="rlag-row-sel"' : ""}><th scope="row"><button type="button" name="show" value="${r.idx}" aria-label="${esc(`Explain ${r.client}'s read at ${r.start} ms`)}"${live ? "" : " disabled"}>${esc(r.client)}</button></th>` +
        `<td>${esc(sc.labels[r.node] ?? r.node)}</td><td>${r.start}</td><td>${answered}</td><td>${esc(value)}</td><td class="rlag-v">${esc(v.text)}</td></tr>`
      );
    });
  for (const a of o.anomalies.filter((x) => x.kind === "lost")) {
    const e = o.entries[a.entry!];
    rows.push(`<tr data-v="anomaly"><th scope="row">${esc(e.client)}</th><td colspan="4">write ${esc(e.key)} = ${e.value} at ${e.commit} ms, acknowledged</td><td class="rlag-v">lost in failover</td></tr>`);
  }
  if (!rows.length) rows.push(`<tr><td colspan="6" class="rlag-none">No reads yet.</td></tr>`);
  return rows.join("");
}

/** The note under the diagram: the selected operation's explanation. */
export const explanation = (o: Outcome, selected: number | null): string => (selected === null ? o.scenario.intro : explainOp(o, selected));

const ACTION_LABEL: Record<Action, string> = { r: "read", w: "write", crash: "leader crash" };

/** The next operation's client and kind, as radios inside the figure's form. */
export function palette(spec: FigureSpec): string {
  const seg = (name: string, value: string, label: string, on: boolean) =>
    `<label class="rlag-seg"><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""} disabled><span>${esc(label)}</span></label>`;
  return (
    `<div class="rlag-pal" role="radiogroup" aria-label="Client"><span class="rlag-pl">Client</span>${spec.clients.map((c, i) => seg("client", c, c, i === 0)).join("")}</div>` +
    `<div class="rlag-pal" role="radiogroup" aria-label="Operation"><span class="rlag-pl">Places a</span>${spec.actions.map((a, i) => seg("action", a, ACTION_LABEL[a], i === 0)).join("")}</div>`
  );
}

const CHECKS: [keyof Guarantees, string][] = [
  ["ryw", "read your writes"],
  ["mr", "monotonic reads"],
  ["cp", "consistent prefix"],
];

export function guarantees(g: Guarantees): string {
  const boxes = CHECKS.map(
    ([k, t]) => `<label class="rlag-check"><input type="checkbox" name="${k}" ${g[k] ? "checked" : ""} disabled><span>${esc(t)}</span></label>`,
  ).join("");
  return `<fieldset class="rlag-guar"><legend>Enforce with session tokens</legend><div class="rlag-boxes">${boxes}</div></fieldset>`;
}

export function caption(figure: string, sc: Scenario): string {
  const how =
    "Click a lane to place the chosen client's operation at that time (or focus a lane, move the time with the arrow keys and press Enter); click a mark to remove it. A write goes to the partition's leader whichever lane is clicked.";
  switch (figure) {
    case "prefix":
      return `Simulation, with the model of the read-your-writes figure above and two partitions, each with its own log and lag. ${how}`;
    case "failover": {
      const [lo, hi] = crashRange(sc);
      return `Simulation, with the model of the read-your-writes figure above. Entries in flight from the leader when it crashes are lost; after a ${sc.crash!.timeout} ms timeout the follower with the longest log is promoted. Tokens carry the term, so a token for a discarded write is detected. ${how} The crash can be placed between ${lo} and ${hi} ms.`;
    }
    default:
      return `Simulation, not a trace. Each partition has one leader that acknowledges a write as soon as it has appended it and ships it to each follower, which applies the log in order after a fixed lag. A read with a token waits at its node until the node has applied the token's position. ${how}`;
  }
}

export function examples(spec: FigureSpec): string {
  if (spec.examples.length === 1) return `<button type="button" name="example" value="${spec.examples[0]}" disabled>Reset</button>`;
  const label: Record<string, string> = { ryw: "Read your writes", monotonic: "Monotonic reads" };
  return `<span class="rlag-pl">Load</span>${spec.examples.map((k) => `<button type="button" name="example" value="${k}" disabled>${esc(label[k] ?? k)}</button>`).join("")}`;
}

export function render(props: Props): string {
  const { figure, example: ex } = figureOf(props.preset);
  const spec = FIGURES[figure];
  const sc = example(ex);
  const o = simulate(sc, OFF);
  const sel = focusOp(o);
  const ids = `rlag-${figure}`;
  return (
    `<figure class="rlag" data-figure="${figure}" data-ops="${esc(encodeOps(sc))}">` +
    `<form class="rlag-controls" autocomplete="off">` +
    `<div class="rlag-palette">${palette(spec)}</div>` +
    `<div class="rlag-plot" data-part="plot">${plots(o, ids, { selected: sel })}</div>` +
    `<p class="rlag-text" data-part="text" aria-live="polite">${esc(explanation(o, sel))}</p>` +
    guarantees(OFF) +
    `<table class="rlag-reads"><thead><tr><th scope="col">Client</th><th scope="col">Served by</th><th scope="col">Issued, ms</th><th scope="col">Answered</th><th scope="col">Value</th><th scope="col">Result</th></tr></thead>` +
    `<tbody data-part="reads">${table(o, sel)}</tbody></table>` +
    `<div class="rlag-foot">${examples(spec)}<span class="rlag-count" data-part="count">${sc.ops.length} operations</span></div>` +
    `</form>` +
    `<ul class="rlag-legend">${legend(sc)}</ul>` +
    `<figcaption>${esc(caption(figure, sc))}</figcaption></figure>`
  );
}

export { KINDS, NAMES, PRESETS };
