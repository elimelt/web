// Markup for the virtual circuit figure. The build renders the note's example
// circuit, with the controls disabled; the client redraws the graph, the
// tables and the circuit list from these functions after every change.

import { esc } from "../../shared/format";
import { datagramRows, example, iface, inUse, LINKS, neighbors, node, NODES, SWITCHES, tables, type Network } from "./model";

export interface State {
  net: Network;
  /** The path being built, host first. */
  building: string[];
  /** The circuit a packet is crossing, and the hop it is on, for highlighting. */
  active: { circuit: number; switch: string | null } | null;
  status: string;
}

export const START = "Click a host to start a circuit, then each switch along the way, then the destination host.";
export const initialState = (): State => ({ net: example(), building: [], active: null, status: START });

/** Node positions for the page-width drawing and for a phone. */
export const LAYOUTS = {
  wide: {
    w: 640,
    h: 240,
    at: { A: [40, 104], S1: [170, 104], S2: [340, 104], S3: [500, 104], B: [610, 104], D: [340, 22], C: [40, 214], S4: [250, 214] },
  },
  narrow: {
    w: 360,
    h: 290,
    at: { A: [24, 40], S1: [110, 40], S2: [250, 40], D: [336, 40], C: [24, 150], S4: [150, 150], S3: [250, 252], B: [336, 252] },
  },
} as Record<"wide" | "narrow", { w: number; h: number; at: Record<string, [number, number]> }>;
export type Layout = keyof typeof LAYOUTS;

/** Nodes the reader may click next while building a path. */
export function candidates(s: State): Set<string> {
  const b = s.building;
  if (!b.length) return new Set(NODES.filter((n) => n.kind === "host").map((n) => n.id));
  const last = b[b.length - 1];
  return new Set(neighbors(last).filter((n) => !b.includes(n) && (node(n).kind === "switch" || b.length >= 2)));
}

const f1 = (x: number) => x.toFixed(1);

export function svg(s: State, layout: Layout): string {
  const { w, h, at } = LAYOUTS[layout];
  const pos = (id: string) => ({ id, kind: node(id).kind, x: at[id][0], y: at[id][1] });
  const out: string[] = [`<svg class="vc-label-swap-svg vc-label-swap-${layout}" viewBox="0 0 ${w} ${h}" role="group" aria-label="Network of four hosts and four switches">`];
  const onPath = new Set<number>();
  for (let i = 1; i < s.building.length; i++) {
    onPath.add(LINKS.findIndex(([x, , y]) => (x === s.building[i - 1] && y === s.building[i]) || (y === s.building[i - 1] && x === s.building[i])));
  }
  LINKS.forEach(([a, , b], li) => {
    const p = pos(a);
    const q = pos(b);
    const used = inUse(s.net, li);
    out.push(`<line class="vc-label-swap-link${onPath.has(li) ? " vc-label-swap-pathlink" : ""}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"/>`);
    // Interface numbers at the switch ends.
    for (const [n, m] of [
      [p, q],
      [q, p],
    ]) {
      if (n.kind !== "switch") continue;
      const d = Math.hypot(m.x - n.x, m.y - n.y);
      const ux = (m.x - n.x) / d;
      const uy = (m.y - n.y) / d;
      // Along the link past the switch box, then off to one side of the line.
      const x = n.x + ux * 34 + uy * 13;
      const y = n.y + uy * 30 - ux * 13 + 4;
      out.push(`<text class="vc-label-swap-if" x="${f1(x)}" y="${f1(y)}" text-anchor="middle">${iface(n.id, m.id)}</text>`);
    }
    if (used.length) {
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2;
      const label = used.join(", ");
      out.push(
        `<g class="vc-label-swap-vcis"><rect x="${f1(mx - 4 - label.length * 3.6)}" y="${f1(my - 9)}" width="${f1(8 + label.length * 7.2)}" height="18" rx="4"/><text x="${f1(mx)}" y="${f1(my + 4.5)}" text-anchor="middle">${esc(label)}</text></g>`,
      );
    }
  });
  const next = candidates(s);
  for (const n of NODES.map((x) => pos(x.id))) {
    const cls = [
      "vc-label-swap-node",
      `vc-label-swap-${n.kind}`,
      s.building.includes(n.id) ? "vc-label-swap-on" : "",
      s.building.length && next.has(n.id) ? "vc-label-swap-next" : "",
      s.active?.switch === n.id ? "vc-label-swap-hot" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const shape =
      n.kind === "host"
        ? `<circle cx="${n.x}" cy="${n.y}" r="16"/>`
        : `<rect x="${n.x - 22}" y="${n.y - 15}" width="44" height="30" rx="5"/>`;
    out.push(
      `<g class="${cls}" data-node="${n.id}" tabindex="0" role="button" aria-label="${n.kind === "host" ? "Host" : "Switch"} ${n.id}">${shape}<text x="${n.x}" y="${n.y + 5}" text-anchor="middle">${n.id}</text></g>`,
    );
  }
  out.push(`<g data-part="packet"></g></svg>`);
  return out.join("");
}

/** Both drawings; the stylesheet shows the one that fits. */
export const graph = (s: State) => svg(s, "wide") + svg(s, "narrow");

export function tablesHtml(s: State): string {
  const t = tables(s.net);
  return SWITCHES.map((sw) => {
    const rows = t.get(sw)!;
    const items = rows
      .map((r) => {
        const hot = s.active?.circuit === r.circuit && s.active.switch === sw ? " vc-label-swap-hotrow" : "";
        return `<li class="vc-label-swap-row${hot}" data-circuit="${r.circuit}"><span>(${r.inIf}, ${r.inVci})</span><span aria-hidden="true">→</span><span>(${r.outIf}, ${r.outVci})</span></li>`;
      })
      .join("");
    return `<div class="vc-label-swap-table"><p class="vc-label-swap-th"><strong>${sw}</strong> <span>${rows.length} row${rows.length === 1 ? "" : "s"}</span></p><p class="vc-label-swap-cols" aria-hidden="true"><span>in</span><span></span><span>out</span></p><ol>${items || `<li class="vc-label-swap-empty">empty</li>`}</ol></div>`;
  }).join("");
}

export function circuitsHtml(s: State, enabled: boolean): string {
  const dis = enabled ? "" : " disabled";
  if (!s.net.circuits.length) return `<p class="vc-label-swap-none">No circuits.</p>`;
  return `<ul class="vc-label-swap-circuits">${s.net.circuits
    .map(
      (c) =>
        `<li${s.active?.circuit === c.id ? ' class="vc-label-swap-sending"' : ""}><span class="vc-label-swap-path">${c.path[0]} → ${c.path[c.path.length - 1]} via ${c.path.slice(1, -1).join(", ")}</span> <span class="vc-label-swap-labels">VCIs ${c.vcis.join(", ")}${c.permanent ? " (configured)" : ""}</span> <span class="vc-label-swap-acts"><button type="button" name="send" value="${c.id}"${dis}>Send a packet</button><button type="button" name="down" value="${c.id}"${dis}>Tear down</button></span></li>`,
    )
    .join("")}</ul>`;
}

export function counts(s: State): string {
  const rows = s.net.circuits.reduce((n, c) => n + c.path.length - 2, 0);
  const k = s.net.circuits.length;
  return `VC tables: <strong>${rows}</strong> row${rows === 1 ? "" : "s"} for ${k} circuit${k === 1 ? "" : "s"}, one per switch each circuit crosses. Datagram tables: <strong>${datagramRows()}</strong> rows, one per destination host at each switch, for any number of flows.`;
}

export function render(): string {
  const s = initialState();
  return [
    `<figure class="vc-label-swap">`,
    `<div data-part="graph">${graph(s)}</div>`,
    `<p class="vc-label-swap-status" data-part="status" aria-live="polite">${esc(s.status)}</p>`,
    `<div class="vc-label-swap-tables" data-part="tables">${tablesHtml(s)}</div>`,
    `<p class="vc-label-swap-counts" data-part="counts">${counts(s)}</p>`,
    `<div data-part="circuits">${circuitsHtml(s, false)}</div>`,
    `<figcaption>Numbers on the links are the VCIs in use there; small digits beside a switch are its interface numbers, and table rows read (interface, VCI). The first circuit is the example above, configured by hand; each new circuit takes the lowest VCI free on every link it crosses. A sent packet is forwarded by table lookups alone.</figcaption>`,
    `</figure>`,
  ].join("");
}
