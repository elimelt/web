// Markup for the fate-sharing graph. The build draws the mesh with nothing
// failed and the connection's circuit set up; the client redraws the same
// parts from these functions whenever the reader fails or repairs a node.

import { esc } from "../../shared/format";
import { EDGES, GATEWAYS, INITIAL_CIRCUIT, NODES, status, survivalCounts, type Status } from "./model";

export interface State {
  failed: Set<string>;
  circuit: string[];
}

export const initialState = (): State => ({ failed: new Set(), circuit: [...INITIAL_CIRCUIT] });

export type Layout = "wide" | "tall";
const SIZE: Record<Layout, { w: number; h: number }> = { wide: { w: 640, h: 350 }, tall: { w: 360, h: 560 } };
const R = 22;
/** The wide layout runs A to B left to right; the phone layout turns it to run top to bottom. */
const place = (layout: Layout, n: { x: number; y: number }) =>
  layout === "wide" ? { x: n.x, y: n.y } : { x: 10 + n.y * (340 / 350), y: 34 + ((n.x - 44) * 492) / 552 };
const onPath = (path: string[] | null, a: string, b: string) => {
  if (!path) return false;
  for (let i = 0; i + 1 < path.length; i++) {
    if ((path[i] === a && path[i + 1] === b) || (path[i] === b && path[i + 1] === a)) return true;
  }
  return false;
};
const arrow = (path: string[]) => path.join(" → ");

export function svg(state: State, s: Status = status(state.circuit, state.failed), layout: Layout = "wide"): string {
  const parts: string[] = [];
  const pos = new Map(NODES.map((n) => [n.id, place(layout, n)]));
  const line = (a: string, b: string, cls: string) => {
    const p = pos.get(a)!;
    const q = pos.get(b)!;
    return `<line class="${cls}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"/>`;
  };
  for (const [a, b] of EDGES) {
    const dead = state.failed.has(a) || state.failed.has(b);
    parts.push(line(a, b, `fate-sharing-graph-edge${dead ? " fate-sharing-graph-dead" : ""}`));
  }
  // The circuit's path: a wide band, kept on screen after it breaks.
  for (const [a, b] of EDGES) {
    if (onPath(state.circuit, a, b)) {
      parts.push(line(a, b, `fate-sharing-graph-circ${s.circuit.alive ? "" : " fate-sharing-graph-broken"}`));
    }
  }
  // Where datagrams flow now, after routing has found the shortest live path.
  for (const [a, b] of EDGES) {
    if (onPath(s.datagram.route, a, b)) parts.push(line(a, b, "fate-sharing-graph-route"));
  }
  for (const node of NODES) {
    const n = { ...node, ...pos.get(node.id)! };
    const down = state.failed.has(n.id);
    const holdsCircuit = !n.host && state.circuit.includes(n.id);
    const role = n.host ? "host" : "gateway";
    const keeps = n.host
      ? "Keeps the connection's state under datagrams, and under the circuit too."
      : holdsCircuit
        ? "Keeps per-connection state for the circuit."
        : "Keeps no state for this connection.";
    const label = `${n.host ? "Host" : "Gateway"} ${n.id}, ${down ? "failed" : "up"}. ${keeps} Press to ${down ? "repair" : "fail"} it.`;
    parts.push(
      `<g class="fate-sharing-graph-node fate-sharing-graph-${role}${down ? " fate-sharing-graph-down" : ""}" data-id="${n.id}" tabindex="0" role="button" aria-pressed="${down}" aria-label="${esc(label)}">`,
      n.host
        ? `<rect class="fate-sharing-graph-shape" x="${n.x - R - 6}" y="${n.y - R}" width="${2 * R + 12}" height="${2 * R}" rx="6"/>`
        : `<circle class="fate-sharing-graph-shape" cx="${n.x}" cy="${n.y}" r="${R}"/>`,
      `<text class="fate-sharing-graph-label" x="${n.x}" y="${n.y}" text-anchor="middle" dominant-baseline="central">${n.id}</text>`,
    );
    if (down) {
      const d = R * 0.75;
      parts.push(`<path class="fate-sharing-graph-x" d="M${n.x - d} ${n.y - d}L${n.x + d} ${n.y + d}M${n.x + d} ${n.y - d}L${n.x - d} ${n.y + d}"/>`);
    }
    // Small tags for the state each node holds: blue for the hosts'
    // transport state, orange for the circuit's per-connection state.
    if (n.host) {
      parts.push(`<rect class="fate-sharing-graph-tag fate-sharing-graph-tag-dg" x="${n.x - 9}" y="${n.y + R + 5}" width="18" height="9" rx="2"/>`);
    }
    if (holdsCircuit) {
      parts.push(`<rect class="fate-sharing-graph-tag fate-sharing-graph-tag-vc" x="${n.x - 9}" y="${n.y + R + 5}" width="18" height="9" rx="2"/>`);
    }
    parts.push(`</g>`);
  }
  const aria = `Network of ${GATEWAYS.length} gateways between hosts A and B. ${state.failed.size ? `Failed: ${[...state.failed].join(", ")}.` : "Nothing has failed."}`;
  const { w, h } = SIZE[layout];
  return `<svg class="fate-sharing-graph-svg fate-sharing-graph-${layout}" data-layout="${layout}" viewBox="0 0 ${w} ${h}" role="group" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** Both layouts; the style sheet shows the wide one on the page and the tall one on a phone. */
export const plots = (state: State, s: Status = status(state.circuit, state.failed)) => svg(state, s, "wide") + svg(state, s, "tall");

export function rows(state: State, s: Status = status(state.circuit, state.failed)): { dg: string; vc: string } {
  const dg = s.datagram.alive
    ? `<strong>alive</strong>. Packets now go ${arrow(s.datagram.route!)}.`
    : `<strong>broken</strong>: ${esc(s.datagram.why)}.`;
  const gws = state.circuit.filter((n) => n !== "A" && n !== "B");
  let vc: string;
  if (s.circuit.alive) vc = `<strong>alive</strong>. State held in ${gws.join(", ")}.`;
  else {
    const lostGw = s.circuit.lost.filter((n) => n !== "A" && n !== "B");
    const lostHost = s.circuit.lost.filter((n) => n === "A" || n === "B");
    const why = [
      lostGw.length ? `${lostGw.join(" and ")} held its state` : "",
      lostHost.length ? `host ${lostHost.join(" and ")} failed` : "",
    ]
      .filter(Boolean)
      .join("; ");
    vc = `<strong>broken</strong>: ${why}.`;
  }
  return { dg, vc };
}

/** Survival over every set of k failed gateways, for k = 1 to 4, against the circuit in use. */
export function table(state: State): string {
  const k = [...state.failed].filter((n) => GATEWAYS.includes(n)).length;
  const ks = [1, 2, 3, 4];
  const counts = ks.map((j) => survivalCounts(state.circuit, j));
  const head = ks.map((j) => `<th scope="col"${j === k ? ' class="fate-sharing-graph-now"' : ""}>${j}</th>`).join("");
  const row = (name: string, pick: (c: { total: number; datagram: number; circuit: number }) => number) =>
    `<tr><th scope="row">${name}</th>${counts
      .map((c, i) => `<td${ks[i] === k ? ' class="fate-sharing-graph-now"' : ""}>${pick(c)}/${c.total}</td>`)
      .join("")}</tr>`;
  return `<table class="fate-sharing-graph-table"><thead><tr><th scope="col">Failed gateways</th>${head}</tr></thead><tbody>${row("Datagram lives", (c) => c.datagram)}${row("Circuit lives", (c) => c.circuit)}</tbody></table>`;
}

export function render(): string {
  const state = initialState();
  const s = status(state.circuit, state.failed);
  const r = rows(state, s);
  return `<figure class="fate-sharing-graph" data-part="figure">
<div class="fate-sharing-graph-plot" data-part="plot">${plots(state, s)}</div>
<div class="fate-sharing-graph-status">
<p class="fate-sharing-graph-row"><span class="fate-sharing-graph-key fate-sharing-graph-key-dg"></span><span><span class="fate-sharing-graph-model">Datagrams, state in the hosts:</span> <span data-part="dg">${r.dg}</span></span></p>
<p class="fate-sharing-graph-row"><span class="fate-sharing-graph-key fate-sharing-graph-key-vc"></span><span><span class="fate-sharing-graph-model">Virtual circuit, state in its gateways:</span> <span data-part="vc">${r.vc}</span></span></p>
<p class="fate-sharing-graph-buttons"><button type="button" name="reopen" disabled>Open a new connection</button> <button type="button" name="repair" disabled>Repair everything</button></p>
</div>
<div class="fate-sharing-graph-counts" data-part="table">${table(state)}</div>
<figcaption>Press a gateway or a host to fail it, and again to repair it. Blue: the route datagrams take now. Orange band: the path the circuit was set up on; orange tags mark the gateways holding its state, blue tags the hosts holding the transport state. The table counts, over every set of that many failed gateways (hosts up), how many leave each connection alive, for the circuit as drawn.</figcaption>
</figure>`;
}

