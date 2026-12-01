// Markup for the mutual exclusion space-time stepper. The build renders the
// whole figure for its preset; the client redraws the same parts from these
// functions after every step.

import { esc } from "../../shared/format";
import {
  build,
  canRequest,
  counts,
  describeNext,
  endTime,
  fmt,
  KIND_WORD,
  lamportReady,
  N,
  NAMES,
  PRESETS,
  startAlgo,
  startPreset,
  type Algo,
  type Sim,
} from "./model";

export interface Props {
  algo?: unknown;
  preset?: unknown;
}

const W = 600;
const LEFT = 40;
const RIGHT = 14;
const LANE = [34, 100, 166];
const AXIS = 196;
const H = 214;

export function span(s: Sim): number {
  return Math.max(s.span, endTime(s)) + 0.4;
}

function scale(s: Sim) {
  const sp = span(s);
  return (t: number) => LEFT + (t / sp) * (W - LEFT - RIGHT);
}

export function svg(s: Sim, uid: string): string {
  const x = scale(s);
  const sp = span(s);
  const out: string[] = [];
  out.push(
    `<defs>${["req", "reply", "ack", "rel"]
      .map((k) => `<marker id="${uid}-${k}" viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0L8 4L0 8Z" class="ds-head k-${k}"/></marker>`)
      .join("")}</defs>`,
  );
  // time axis
  out.push(`<line class="ds-axis" x1="${LEFT}" y1="${AXIS}" x2="${W - RIGHT}" y2="${AXIS}"/>`);
  const stepT = sp > 24 ? 4 : 2;
  for (let t = 0; t <= sp; t += stepT) {
    out.push(`<line class="ds-tick" x1="${x(t)}" y1="${AXIS}" x2="${x(t)}" y2="${AXIS + 4}"/><text class="ds-tlabel" x="${x(t)}" y="${AXIS + 15}">${t}</text>`);
  }
  // lanes
  for (let p = 0; p < N; p++) {
    out.push(`<line class="ds-lane" x1="${LEFT}" y1="${LANE[p]}" x2="${W - RIGHT}" y2="${LANE[p]}"/><text class="ds-pname" x="6" y="${LANE[p] + 5}">${NAMES[p]}</text>`);
  }
  // critical sections
  for (const c of s.cs) {
    const x0 = x(c.t0);
    const x1 = x(c.t1 ?? s.t);
    out.push(`<rect class="ds-cs" x="${x0.toFixed(1)}" y="${LANE[c.p] - 7}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="14" rx="2"><title>${NAMES[c.p]} in the critical section</title></rect>`);
  }
  // requests
  for (const r of s.requests) {
    out.push(`<circle class="ds-req-dot" cx="${x(r.t).toFixed(1)}" cy="${LANE[r.p]}" r="4"/>`);
  }
  // messages
  for (const m of s.msgs) {
    const x1 = x(m.sendT);
    const y1 = LANE[m.from];
    let x2 = x(m.recvT);
    let y2 = LANE[m.to];
    const inFlight = !m.delivered;
    if (inFlight) {
      const f = (s.t - m.sendT) / (m.recvT - m.sendT);
      x2 = x1 + (x2 - x1) * f;
      y2 = y1 + (y2 - y1) * f;
    }
    const cls = `ds-msg k-${m.kind}${inFlight ? " flight" : ""}${s.lastMsg === m.id ? " last" : ""}`;
    const title = `${NAMES[m.from]} to ${NAMES[m.to]}: ${KIND_WORD[m.kind]}, timestamp ${m.ts}${m.deferred ? ", reply deferred" : ""}`;
    out.push(
      `<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"${inFlight ? "" : ` marker-end="url(#${uid}-${m.kind})"`}><title>${esc(title)}</title></line>`,
    );
    if (inFlight && s.t > m.sendT) out.push(`<circle class="ds-tip k-${m.kind}" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3"/>`);
    if (m.deferred) out.push(`<circle class="ds-defer" cx="${x(m.recvT).toFixed(1)}" cy="${LANE[m.to]}" r="7"><title>${esc(NAMES[m.to])} defers its reply to ${NAMES[m.from]}</title></circle>`);
  }
  // now
  out.push(`<line class="ds-now" x1="${x(s.t).toFixed(1)}" y1="14" x2="${x(s.t).toFixed(1)}" y2="${AXIS}"/>`);
  const c = counts(s);
  const label =
    `Space-time diagram, time running left to right, at t = ${fmt(s.t)}. ` +
    `${c.sent} messages sent, ${c.entries} critical-section entries. ` +
    s.procs.map((p, i) => `${NAMES[i]} ${stateWord(p.state)}, clock ${p.clock}`).join("; ") +
    ".";
  return `<svg class="ds-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}

const stateWord = (st: string) => (st === "idle" ? "released" : st);

const pair = (ts: number | null, p: number) => (ts === null ? "–" : `(${ts}, ${NAMES[p]})`);

export function table(s: Sim): string {
  const ra = s.algo === "ra";
  const head = ra
    ? `<tr><th></th><th>State</th><th>Clock</th><th>Request</th><th>Replies</th><th>Deferred</th></tr>`
    : `<tr><th></th><th>State</th><th>Clock</th><th>Queue</th><th>Later from</th></tr>`;
  const rows = s.procs.map((pr, p) => {
    const st = `<td class="st-${pr.state}">${stateWord(pr.state)}</td>`;
    if (ra) {
      return (
        `<tr><th>${NAMES[p]}</th>${st}<td>${pr.clock}</td><td>${pair(pr.myTs, p)}</td>` +
        `<td>${pr.state === "wanted" ? `${pr.replies} of ${N - 1}` : "–"}</td><td>${pr.deferred.length ? pr.deferred.map((q) => NAMES[q]).join(", ") : "–"}</td></tr>`
      );
    }
    const q = pr.queue
      .map((ts, i) => [ts, i] as const)
      .filter(([ts]) => ts !== null)
      .sort((a, b) => a[0]! - b[0]! || a[1] - b[1])
      .map(([ts, i]) => pair(ts, i))
      .join(" ");
    const later = pr.state === "wanted" ? `${lamportReady(pr, p).later} of ${N - 1}` : "–";
    return `<tr><th>${NAMES[p]}</th>${st}<td>${pr.clock}</td><td>${q || "–"}</td><td>${later}</td></tr>`;
  });
  return `<table class="ds-table"><thead>${head}</thead><tbody>${rows.join("")}</tbody></table>`;
}

export function countsLine(s: Sim): string {
  const c = counts(s);
  const per = c.done && !s.pending.length ? ` That is ${fmt(c.sent / c.done)} per entry; with ${N} processes the algorithm needs ${s.algo === "ra" ? `2(N − 1) = ${2 * (N - 1)}` : `3(N − 1) = ${3 * (N - 1)}`}.` : "";
  return `Messages sent: <strong>${c.sent}</strong>. Critical-section entries: <strong>${c.entries}</strong>.${per}`;
}

export function askButtons(s: Sim, enabled: boolean): string {
  return NAMES.map((n, p) => `<button type="button" data-ask="${p}"${enabled && canRequest(s, p) ? "" : " disabled"}>${n}</button>`).join("");
}

const LEGEND: Record<Algo, string> = {
  ra: `<span><i class="k-req"></i>request</span><span><i class="k-reply"></i>reply</span><span><b class="ds-defer-key"></b>reply deferred</span><span><u></u>critical section</span>`,
  lamport: `<span><i class="k-req"></i>request</span><span><i class="k-ack"></i>acknowledgment</span><span><i class="k-rel"></i>release</span><span><u></u>critical section</span>`,
};

const CAPTION: Record<string, string> = {
  tie: "P1 asks at t = 0 and P2 at t = 0.5, before P1's request reaches it, so both requests carry timestamp 1 and the process number breaks the tie.",
  queue: "P1 and P2 ask at nearly the same time; P3 asks while P1 is in the critical section.",
  lone: "P1 asks while nobody else wants the lock.",
};

export function render(props: Props): string {
  const algo = startAlgo(props.algo);
  const key = startPreset(props.preset);
  const s = build(algo, PRESETS[key]);
  const uid = `ds-${algo}-${key}`;
  return [
    `<figure class="ds" data-algo="${algo}" data-preset="${key}">`,
    `<div class="ds-bar"><button type="button" name="next" class="ds-primary" disabled>Next</button><button type="button" name="back" disabled>Back</button><button type="button" name="reset" disabled>Reset</button>`,
    `<span class="ds-ask"><span class="ds-ask-label">Ask for the lock:</span><span data-part="ask">${askButtons(s, false)}</span></span></div>`,
    `<p class="ds-note" data-part="note" aria-live="polite">${esc(s.note)}</p>`,
    `<p class="ds-next" data-part="next">${esc(describeNext(s) ?? "")}</p>`,
    `<div class="ds-plot" data-part="diagram" data-uid="${uid}">${svg(s, uid)}</div>`,
    `<div class="ds-legend">${LEGEND[algo]}</div>`,
    `<div class="ds-state" data-part="table">${table(s)}</div>`,
    `<p class="ds-counts" data-part="counts">${countsLine(s)}</p>`,
    `<figcaption>${esc(CAPTION[key])} ${algo === "ra" ? "Ricart and Agrawala's algorithm" : "Lamport's algorithm"} runs in the browser with fixed delays on each link (P1 to P2 takes 2.0, P2 to P1 takes 2.4, and so on), and the site's tests replay the same scenarios through the Python code that ran as real processes in the experiments below. Each Next handles one event; the buttons add a request at the current time.</figcaption>`,
    `</figure>`,
  ].join("");
}
