// Markup for the NUMA placement figure: a two-socket machine whose thread
// chips and page blocks the reader drags. The build renders the opening
// placement; the client redraws the same SVG after every move. A wide layout
// puts the nodes side by side and a narrow one stacks them; CSS shows one.

import { esc, num } from "../../shared/format";
import {
  CORES,
  CORES_PER_NODE,
  DATA,
  LINK_CAP,
  MEM_CAP,
  NODES,
  START,
  THREADS,
  clonePlacement,
  evaluate,
  nodeOf,
  type Placement,
  type Result,
} from "./model";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Geometry {
  w: number;
  h: number;
  node: Rect[];
  core: Rect[];
  chip: { w: number; h: number };
  meter: Rect[];
  dram: Rect[];
  block: { w: number; h: number; cols: number };
  link: Rect;
  vertical: boolean;
}

function layout(vertical: boolean): Geometry {
  const nodeW = vertical ? 348 : 274;
  const nodeH = 262;
  const gapBetween = vertical ? 62 : 78;
  const node: Rect[] = [0, 1].map((n) =>
    vertical ? { x: 6, y: 22 + n * (nodeH + gapBetween), w: nodeW, h: nodeH } : { x: 4 + n * (nodeW + gapBetween), y: 22, w: nodeW, h: nodeH },
  );
  const slotW = (nodeW - 12 - 3 * 4) / 4;
  const core: Rect[] = [];
  for (let c = 0; c < CORES; c++) {
    const nd = node[nodeOf(c)];
    core.push({ x: nd.x + 6 + (c % CORES_PER_NODE) * (slotW + 4), y: nd.y + 26, w: slotW, h: 92 });
  }
  const meter = node.map((nd) => ({ x: nd.x + 6, y: nd.y + 140, w: nd.w - 12, h: 9 }));
  const dram = node.map((nd) => ({ x: nd.x + 6, y: nd.y + 160, w: nd.w - 12, h: 96 }));
  const cols = 5;
  const block = { w: (nodeW - 12 - 8 - (cols - 1) * 4) / cols, h: 17, cols };
  const link = vertical
    ? { x: node[0].x + nodeW / 2 - 8, y: node[0].y + nodeH, w: 16, h: gapBetween }
    : { x: node[0].x + nodeW, y: meter[0].y - 2, w: gapBetween, h: 13 };
  const h = vertical ? node[1].y + nodeH + 6 : node[0].y + nodeH + 6;
  return { w: vertical ? 360 : 640, h, node, core, chip: { w: slotW - 8, h: 26 }, meter, dram, block, link, vertical };
}

export const LAYOUTS = { wide: layout(false), narrow: layout(true) };

const COLOR = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)", "var(--fig-red)"];

/** Position of the k-th chip on a core. */
export function chipRect(g: Geometry, core: number, k: number): Rect {
  const c = g.core[core];
  return { x: c.x + 4, y: c.y + 4 + k * (g.chip.h + 4), w: g.chip.w, h: g.chip.h };
}

/** Position of the k-th block in a node's DRAM. */
export function blockRect(g: Geometry, node: number, k: number): Rect {
  const d = g.dram[node];
  const col = k % g.block.cols;
  const row = Math.floor(k / g.block.cols);
  return { x: d.x + 4 + col * (g.block.w + 4), y: d.y + 18 + row * (g.block.h + 2), w: g.block.w, h: g.block.h };
}

export const inside = (r: Rect, x: number, y: number, pad = 0): boolean =>
  x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

const pct = (x: number): string => `${Math.round(x * 100)}%`;

export function svg(g: Geometry, p: Placement, r: Result, disabled = false): string {
  const out: string[] = [];
  const tab = disabled ? "" : 'tabindex="0" ';
  for (let n = 0; n < NODES; n++) {
    const nd = g.node[n];
    out.push(
      `<rect class="np-node" x="${nd.x}" y="${nd.y}" width="${nd.w}" height="${nd.h}" rx="6"/>`,
      `<text class="np-title" x="${nd.x + 8}" y="${nd.y + 17}">Node ${n}</text>`,
      `<text class="np-note" x="${nd.x + nd.w - 8}" y="${nd.y + 17}" text-anchor="end">${CORES_PER_NODE} cores</text>`,
    );
    const m = g.meter[n];
    const sat = r.saturated.includes(`mem${n}`) ? " np-full" : "";
    out.push(
      `<text class="np-note" x="${m.x}" y="${m.y - 4}">Controller ${num(r.mem[n], 1)} of ${MEM_CAP} GB/s</text>`,
      `<rect class="np-meter" x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="2"/>`,
      `<rect class="np-fill${sat}" x="${m.x}" y="${m.y}" width="${(m.w * Math.min(1, r.mem[n] / MEM_CAP)).toFixed(1)}" height="${m.h}" rx="2"/>`,
    );
    const d = g.dram[n];
    out.push(
      `<rect class="np-dram" data-node="${n}" x="${d.x}" y="${d.y}" width="${d.w}" height="${d.h}" rx="4"/>`,
      `<text class="np-note" x="${d.x + 6}" y="${d.y + 13}">DRAM, page blocks</text>`,
    );
  }
  for (let c = 0; c < CORES; c++) {
    const cr = g.core[c];
    out.push(
      `<rect class="np-core" data-core="${c}" x="${cr.x}" y="${cr.y}" width="${cr.w}" height="${cr.h}" rx="4"/>`,
      `<text class="np-corelabel" x="${cr.x + cr.w / 2}" y="${cr.y + cr.h - 5}" text-anchor="middle">core ${c}</text>`,
    );
  }
  // Interconnect.
  const L = g.link;
  const linkSat = r.saturated.includes("link") ? " np-full" : "";
  const frac = Math.min(1, r.link / LINK_CAP);
  out.push(`<rect class="np-meter" x="${L.x}" y="${L.y}" width="${L.w}" height="${L.h}"/>`);
  out.push(
    g.vertical
      ? `<rect class="np-fill${linkSat}" x="${L.x}" y="${L.y + L.h * (1 - frac)}" width="${L.w}" height="${(L.h * frac).toFixed(1)}"/>`
      : `<rect class="np-fill${linkSat}" x="${L.x}" y="${L.y}" width="${(L.w * frac).toFixed(1)}" height="${L.h}"/>`,
  );
  if (g.vertical) {
    out.push(`<text class="np-note" x="${L.x + L.w + 8}" y="${L.y + L.h / 2 - 3}">Interconnect</text>`, `<text class="np-note" x="${L.x + L.w + 8}" y="${L.y + L.h / 2 + 11}">${num(r.link, 1)} of ${LINK_CAP} GB/s</text>`);
  } else {
    out.push(`<text class="np-note" x="${L.x + L.w / 2}" y="${L.y - 18}" text-anchor="middle">Link</text>`, `<text class="np-note" x="${L.x + L.w / 2}" y="${L.y - 5}" text-anchor="middle">${num(r.link, 1)}/${LINK_CAP}</text>`);
  }
  // Page blocks.
  const count = new Array(NODES).fill(0);
  p.pages.forEach((blocks, dset) =>
    blocks.forEach((node, b) => {
      const k = count[node]++;
      const br = blockRect(g, node, k);
      const users = THREADS.filter((t) => t.data === dset).map((t) => t.name).join(" and ");
      out.push(
        `<g class="np-block" ${tab}role="button" data-set="${dset}" data-block="${b}" aria-label="${esc(`Block ${b + 1} of data set ${DATA[dset].name} (${users}) on node ${node}. Enter moves it to node ${1 - node}.`)}">`,
        `<rect x="${br.x}" y="${br.y}" width="${br.w}" height="${br.h}" rx="3" style="fill:${COLOR[dset]};stroke:${COLOR[dset]}"/>`,
        `<text x="${br.x + br.w / 2}" y="${br.y + br.h / 2 + 4}" text-anchor="middle">${DATA[dset].name}${b + 1}</text></g>`,
      );
    }),
  );
  // Thread chips.
  const slot = new Array(CORES).fill(0);
  p.core.forEach((c, i) => {
    const k = slot[c]++;
    const cr = chipRect(g, c, k);
    const t = THREADS[i];
    out.push(
      `<g class="np-chip" ${tab}role="button" data-thread="${i}" aria-label="${esc(`${t.name}, memory-stall fraction ${t.f}, on core ${c} of node ${nodeOf(c)}, running at ${pct(r.rate[i])} of its local rate. Arrow keys move it to another core.`)}">`,
      `<rect class="np-chipbox" x="${cr.x}" y="${cr.y}" width="${cr.w}" height="${cr.h}" rx="4" style="stroke:${COLOR[t.data]}"/>`,
      `<rect x="${cr.x}" y="${cr.y + cr.h - 5}" width="${(cr.w * Math.min(1, r.rate[i])).toFixed(1)}" height="5" rx="1.5" style="fill:${COLOR[t.data]}"/>`,
      `<text class="np-chipname" x="${cr.x + 5}" y="${cr.y + 14}">${t.name}</text>`,
      `<text class="np-chiprate" x="${cr.x + cr.w - 4}" y="${cr.y + 14}" text-anchor="end">${pct(r.rate[i])}</text></g>`,
    );
  });
  return `<svg class="np-svg" viewBox="0 0 ${g.w} ${g.h}" style="aspect-ratio:${g.w}/${g.h}" role="group" aria-label="Two-socket machine: thread placement, page placement and bandwidth use">${out.join("")}</svg>`;
}

export function table(p: Placement, r: Result): string {
  const rows = THREADS.map((t, i) => {
    const users = THREADS.filter((u) => u.data === t.data).length > 1 ? `<span class="np-wideonly"> (shared)</span>` : "";
    return `<tr><td><span class="np-swatch" style="background:${COLOR[t.data]}"></span>${t.name}</td><td>${num(t.f, 1)}</td><td>${DATA[t.data].name}${users}</td><td>${nodeOf(p.core[i])}</td><td>${pct(r.local[i])}</td><td>${num(r.cost[i], 2)}</td><td><b>${pct(r.rate[i])}</b></td></tr>`;
  }).join("");
  return `<table class="np-table"><thead><tr><th>Thread</th><th>f</th><th>Data</th><th>Node</th><th>Pages local</th><th>Miss cost</th><th>Rate</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function summary(r: Result): string {
  const names: Record<string, string> = { mem0: "node 0's controller", mem1: "node 1's controller", link: "the interconnect" };
  const full = r.saturated.map((s) => names[s]);
  return `Throughput ${num(r.throughput, 2)} of ${THREADS.length} threads' local rate. ${full.length ? `Saturated: ${full.join(" and ")}.` : "No bandwidth limit reached."}`;
}

export function render(props: { caption?: string } = {}): string {
  const p = clonePlacement(START);
  const r = evaluate(p);
  return `<figure class="numa-placement">
<div class="np-plot np-wide" data-part="wide">${svg(LAYOUTS.wide, p, r, true)}</div>
<div class="np-plot np-narrow" data-part="narrow">${svg(LAYOUTS.narrow, p, r, true)}</div>
<div class="np-bar"><p class="np-summary" data-part="summary" aria-live="polite">${esc(summary(r))}</p>
<span class="np-buttons"><span class="np-label">Place pages:</span><button type="button" name="first" disabled>First touch</button><button type="button" name="interleave" disabled>Interleave</button><button type="button" name="serial" disabled>Serial init</button><button type="button" name="reset" disabled>Opening placement</button></span></div>
<div class="np-tablewrap" data-part="table">${table(p, r)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
