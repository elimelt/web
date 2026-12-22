// Markup for the lease outage figure. The build renders the example outages
// and the client's run computed by the same model the browser runs, with the
// controls disabled; the client redraws the SVG and the log from these
// functions after every edit.

import { esc } from "../../shared/format";
import { clock, EXAMPLE, HORIZON, LEASE, normalize, simulate, SERVERS, type Outages, type Run, type Server, type State } from "./model";

export const W = 640;
export const LEFT = 62;
export const RIGHT = 14;
export const AXIS_Y = 20;
export const LANE_H = 34;
export const LANE_Y: Record<Server, number> = { A: 30, B: 72 };
export const BAND_Y = 124;
export const BAND_H = 20;
export const H = 186;

export const xOf = (t: number) => LEFT + (t / HORIZON) * (W - LEFT - RIGHT);
export const tOf = (x: number) => ((x - LEFT) / (W - LEFT - RIGHT)) * HORIZON;
/** Outage edits snap to 15 minutes. */
export const SNAP = 900;
export const snap = (t: number) => Math.max(0, Math.min(HORIZON, Math.round(t / SNAP) * SNAP));

const STATE_CLASS: Record<State, string> = {
  BOUND: "bound",
  RENEWING: "renewing",
  REBINDING: "rebinding",
  INIT: "init",
};

const f1 = (x: number) => x.toFixed(1);

function axis(): string {
  const out: string[] = [];
  for (let h = 0; h <= 48; h += 6) {
    const x = xOf(h * 3600);
    out.push(`<line class="lease-outage-grid" x1="${f1(x)}" x2="${f1(x)}" y1="${AXIS_Y + 4}" y2="${BAND_Y + BAND_H}"/>`);
        const anchor = h === 0 ? "start" : h === 48 ? "end" : "middle";
    out.push(`<text class="lease-outage-tick" x="${f1(x)}" y="${AXIS_Y - 6}" text-anchor="${anchor}">${h === 48 ? "48 h" : h}</text>`);
  }
  return out.join("");
}

export function outageLabel(s: Server, span: [number, number]): string {
  return `Server ${s} down from ${clock(span[0])} to ${clock(span[1])}. Arrow keys move it, Shift with arrows changes its end, Delete removes it.`;
}

function lanes(outages: Outages, selected: string | null): string {
  const out: string[] = [];
  for (const s of SERVERS) {
    const y = LANE_Y[s];
    out.push(
      `<rect class="lease-outage-lane" data-server="${s}" x="${LEFT}" y="${y}" width="${W - LEFT - RIGHT}" height="${LANE_H}" tabindex="0" role="button" aria-label="Server ${s} lane: press Enter to add a 3-hour outage, or drag across it"/>`,
      `<text class="lease-outage-name" x="${LEFT - 8}" y="${y + LANE_H / 2 + 4}" text-anchor="end">${s}</text>`,
    );
    outages[s].forEach((span, i) => {
      const id = `${s}${i}`;
      const x0 = xOf(span[0]);
      const x1 = xOf(span[1]);
      const sel = selected === id ? " lease-outage-sel" : "";
      out.push(
        `<g class="lease-outage-span${sel}" data-id="${id}" data-server="${s}" data-index="${i}" tabindex="0" role="button" aria-label="${esc(outageLabel(s, span))}">`,
        `<rect class="lease-outage-down" x="${f1(x0)}" y="${y + 2}" width="${f1(Math.max(1, x1 - x0))}" height="${LANE_H - 4}"/>`,
        `<rect class="lease-outage-edge" data-edge="start" x="${f1(x0 - 5)}" y="${y}" width="10" height="${LANE_H}"/>`,
        `<rect class="lease-outage-edge" data-edge="end" x="${f1(x1 - 5)}" y="${y}" width="10" height="${LANE_H}"/>`,
        `</g>`,
      );
    });
  }
  return out.join("");
}

function requestMarks(run: Run): string {
  const out: string[] = [];
  for (const r of run.requests) {
    const x = f1(xOf(r.t));
    const cls = r.by ? "lease-outage-req lease-outage-acked" : "lease-outage-req";
    if (r.mode === "unicast") {
      const y = LANE_Y[r.to!];
      out.push(`<line class="${cls}" x1="${x}" x2="${x}" y1="${y + 6}" y2="${y + LANE_H - 6}"/>`);
    } else {
      out.push(`<line class="${cls} lease-outage-bcast" x1="${x}" x2="${x}" y1="${LANE_Y.A + 6}" y2="${LANE_Y.B + LANE_H - 6}"/>`);
    }
    if (r.by) out.push(`<circle class="lease-outage-ack" cx="${x}" cy="${LANE_Y[r.by] + LANE_H / 2}" r="4.5"/>`);
  }
  for (const d of run.discoveries) {
    if (d.by) out.push(`<circle class="lease-outage-ack lease-outage-disc" cx="${f1(xOf(d.to))}" cy="${LANE_Y[d.by] + LANE_H / 2}" r="4.5"/>`);
  }
  return out.join("");
}

function band(run: Run): string {
  const out: string[] = [`<text class="lease-outage-name" x="${LEFT - 8}" y="${BAND_Y + BAND_H / 2 + 4}" text-anchor="end">client</text>`];
  for (const s of run.segments) {
    const x0 = xOf(s.from);
    const x1 = xOf(s.to);
    out.push(
      `<rect class="lease-outage-state lease-outage-${STATE_CLASS[s.state]}" x="${f1(x0)}" y="${BAND_Y}" width="${f1(Math.max(0.5, x1 - x0))}" height="${BAND_H}"><title>${s.state} ${clock(s.from)} to ${clock(s.to)}</title></rect>`,
    );
  }
  // T1, T2 and expiry of each lease, up to the moment the next lease replaced it.
  run.leases.forEach((l, i) => {
    const until = i + 1 < run.leases.length ? run.leases[i + 1].start : HORIZON;
    for (const [t, name] of [
      [l.t1, "T1"],
      [l.t2, "T2"],
      [l.expiry, "exp"],
    ] as [number, string][]) {
      if (t > until || t > HORIZON) continue;
      const x = f1(xOf(t));
      out.push(`<line class="lease-outage-timer" x1="${x}" x2="${x}" y1="${BAND_Y + BAND_H}" y2="${BAND_Y + BAND_H + 7}"/>`);
      out.push(`<text class="lease-outage-timertext" x="${x}" y="${BAND_Y + BAND_H + 19}" text-anchor="middle">${name}</text>`);
    }
  });
  for (const t of run.losses) {
    const x = f1(xOf(t));
    out.push(`<line class="lease-outage-loss" x1="${x}" x2="${x}" y1="${LANE_Y.A}" y2="${BAND_Y + BAND_H}"/>`);
  }
  return out.join("");
}

export function svg(outages: Outages, run: Run, selected: string | null): string {
  return [
    `<svg class="lease-outage-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Lease timeline: outages on servers A and B, the client's Requests and its DHCP state over 48 hours">`,
    axis(),
    lanes(outages, selected),
    requestMarks(run),
    band(run),
    `</svg>`,
  ].join("");
}

const list = (ts: number[]) => {
  const shown = ts.length > 6 ? [...ts.slice(0, 4).map(clock), "…", clock(ts[ts.length - 1])] : ts.map(clock);
  return shown.join(", ");
};

/** The client's run in words: each lease, each burst of Requests, each loss. */
export function log(run: Run): string[] {
  const lines: string[] = [];
  let i = 0;
  const reqs = run.requests;
  const events: { t: number; text: string }[] = [];
  run.leases.forEach((l) => {
    if (l.via === "initial") events.push({ t: l.start, text: `${clock(l.start)}: lease from A, expiring at ${clock(l.expiry)}.` });
  });
  while (i < reqs.length) {
    let j = i;
    while (j + 1 < reqs.length && reqs[j + 1].state === reqs[i].state && !reqs[j].by) j++;
    const run_ = reqs.slice(i, j + 1);
    const answered = run_[run_.length - 1].by;
    const first = run_[0];
    const how = first.mode === "unicast" ? `unicast to ${first.to}` : "broadcast";
    const n = run_.length;
    events.push({
      t: first.t,
      text: `${first.state}: ${n} Request${n > 1 ? "s" : ""} ${how} at ${list(run_.map((r) => r.t))}; ${answered ? `Ack from ${answered}, lease extended to ${clock(run_[run_.length - 1].t + LEASE)}.` : "no Ack."}`,
    });
    i = j + 1;
  }
  run.discoveries.forEach((d) => {
    events.push({
      t: d.from,
      text: `${clock(d.from)}: lease expired, address lost. ${d.sent} Discover${d.sent > 1 ? "s" : ""}${d.by ? `; ${d.by} answered at ${clock(d.to)}, new lease until ${clock(d.to + LEASE)}.` : ", none answered before 48 h."}`,
    });
  });
  events.sort((a, b) => a.t - b.t);
  for (const e of events) lines.push(e.text);
  return lines;
}

export function summary(run: Run): string {
  const down = run.segments.filter((s) => s.state === "INIT").reduce((a, s) => a + s.to - s.from, 0);
  return run.losses.length
    ? `The client went without an address for ${clock(down)} in 48 hours.`
    : `The client kept its address for all 48 hours, with ${run.requests.length} Requests sent.`;
}

export const logHtml = (run: Run) => `<ol class="lease-outage-log">${log(run).map((l) => `<li>${esc(l)}</li>`).join("")}</ol>`;

const LEGEND =
  `<div class="lease-outage-legend" aria-hidden="true">` +
  `<span><i class="lease-outage-key lease-outage-keydown"></i>server down</span>` +
  `<span><i class="lease-outage-key lease-outage-bound"></i>BOUND</span>` +
  `<span><i class="lease-outage-key lease-outage-renewing"></i>RENEWING</span>` +
  `<span><i class="lease-outage-key lease-outage-rebinding"></i>REBINDING</span>` +
  `<span><i class="lease-outage-key lease-outage-init"></i>INIT, no address</span>` +
  `<span><i class="lease-outage-key lease-outage-keyack"></i>Ack</span>` +
  `</div>`;

export function render(): string {
  const outages = normalize(EXAMPLE);
  const run = simulate(outages);
  return [
    `<figure class="lease-outage">`,
    `<div class="lease-outage-scroll" data-part="plot">${svg(outages, run, null)}</div>`,
    LEGEND,
    `<div class="lease-outage-tools"><button type="button" name="clear" disabled>Clear outages</button><button type="button" name="example" disabled>Example outages</button></div>`,
    `<p class="lease-outage-summary" data-part="summary" aria-live="polite">${esc(summary(run))}</p>`,
    `<div data-part="log">${logHtml(run)}</div>`,
    `<figcaption>Simulation of an RFC 2131 client with a 24-hour lease (T1 at 12 h, T2 at 21 h) and two servers. Drag across a server's lane to take it down; drag an outage or its edges to change it. Ticks are Requests (unicast on one lane, broadcast across both); dots are Acks. Messages are delivered instantly and a server answers whenever it is up.</figcaption>`,
    `</figure>`,
  ].join("");
}
