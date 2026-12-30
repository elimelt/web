// Five recorded loads of one page, a lane per open connection, on an axis
// counted in round trips. The recorded rows come from
// http-experiments/figure_loads.py; nothing here is simulated.

import data from "./data.json" with { type: "json" };

export type Row = [lane: number, open: number | null, connected: number | null, request: number, first: number, end: number];
export interface Load {
  ms: number;
  rows: Row[];
}
export const RTTS = ["10", "50", "100"] as const;
export type Rtt = (typeof RTTS)[number];
export const KINDS = [
  ["h10-1", "A new connection for each request", "HTTP/1.0"],
  ["h11-1", "One connection, kept open", "HTTP/1.1"],
  ["h10-6", "New connections, six at a time", "HTTP/1.0"],
  ["h11-6", "Six connections, kept open", "HTTP/1.1"],
  ["h2-1", "One connection, all requests at once", "HTTP/2"],
] as const;
export type Kind = (typeof KINDS)[number][0];
/** Round trips across the width. The first load is longer and runs off the edge. */
export const SPAN = 40;

export const load = (rtt: Rtt, kind: Kind): Load => (data as unknown as Record<Rtt, Record<Kind, Load>>)[rtt][kind];

export const seconds = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);
/** A load's time in units of the round trip. It includes the sending, so it isn't a count. */
export const trips = (ms: number, rtt: Rtt): string => `${Math.round(ms / Number(rtt))} round trips long`;

export function bars(rtt: Rtt, kind: Kind): string {
  const { rows } = load(rtt, kind);
  const n = Math.max(...rows.map((r) => r[0])) + 1;
  const many = kind === "h2-1";
  const px = many ? 60 : n * 10;
  const pct = (part: number, whole: number) => `${+((part / whole) * 100).toFixed(2)}%`;
  const width = Number(rtt) * SPAN;
  const out: string[] = [];
  for (const [lane, open, connected, request, first, end] of rows) {
    if ((open ?? request) > width) continue;
    const [y, h] = lane < 0 ? [0, n] : [lane, 1];
    const box = (cls: string, from: number, to: number) => out.push(`<i class="${cls}" style="left:${pct(from, width)};width:${pct(Math.max(to - from, 0), width)};top:${pct(y + 0.08 * h, n)};height:${pct(0.84 * h, n)}"></i>`);
    if (open !== null && connected !== null) box("hl-open", open, connected);
    box("hl-wait", request, first);
    box("hl-recv", first, end);
  }
  return `<div class="hl-bars" style="height:${px}px">${out.join("")}</div>`;
}

export function row(rtt: Rtt, [kind, name, version]: (typeof KINDS)[number]): string {
  const { ms } = load(rtt, kind);
  const off = ms / Number(rtt) > SPAN;
  return `<li data-kind="${kind}"${off ? ' class="hl-off"' : ""}><p class="hl-name"><span>${name} <i>${version}</i></span><b><span data-ms="${ms}">${seconds(ms)}</span> <i>${trips(ms, rtt)}</i></b></p><div class="hl-lane" aria-hidden="true">${bars(rtt, kind)}</div></li>`;
}

export const rowsHtml = (rtt: Rtt): string => KINDS.map((k) => row(rtt, k)).join("");

export function render(rtt: Rtt = "100"): string {
  const picks = RTTS.map((r) => `<label><input type="radio" name="hl-rtt" value="${r}"${r === rtt ? " checked" : ""} disabled><span>${r} ms</span></label>`).join("");
  const axis = [0, 10, 20, 30, 40].map((t) => `<span style="left:${(t / SPAN) * 100}%">${t}</span>`).join("");
  return `<div class="hl-top"><div class="hl-pick" role="radiogroup" aria-label="Round trip"><span>Round trip</span>${picks}</div><button type="button" name="play" disabled>Replay the loads at their recorded speed</button></div>
<ol class="hl-rows" data-part="rows">${rowsHtml(rtt)}</ol>
<div class="hl-axis" aria-hidden="true">${axis}</div>
<p class="hl-unit">time, in round trips</p>
<p class="hl-key"><span><i class="hl-open"></i> connecting</span><span><i class="hl-wait"></i> waiting for the reply</span><span><i class="hl-recv"></i> from its first byte to its last</span></p>`;
}
