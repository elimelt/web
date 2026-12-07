// Markup for the GCN propagation figure. The build renders the first target
// with both layers propagating (the trained model), so the page shows real
// numbers before any script runs; the client redraws the same parts with
// these functions when the reader picks another node or hop count.

import { esc } from "../../shared/format";
import { ego, layout, neighbours, nodes, R1, targets, testAccuracy, view, VIEW, weight, type View } from "./model";

export interface Props {
  target?: unknown;
  hops?: unknown;
}

export const targetIndex = (v: unknown): number => {
  const i = Number(v);
  return Number.isInteger(i) && i >= 0 && i < targets.length ? i : 0;
};
export const hopCount = (v: unknown): number => {
  const h = Number(v);
  return h === 0 || h === 1 || h === 2 ? h : 2;
};

const pct = (p: number): string => (p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
const f2 = (x: number): string => x.toFixed(2);
const swatch = (label: number) => `<span class="gp-sw gp-c${label}" aria-hidden="true"></span>`;

/** The ego network of the target: solid where the chosen hop count reaches. */
export function graphSvg(vw: View): string {
  const v = vw.target.node;
  const dist = ego(v);
  const pos = layout(v);
  const reach = vw.hops;
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const [u, du] of dist) {
    if (du > 1) continue;
    for (const w of neighbours[u]) {
      const key = u < w ? `${u}-${w}` : `${w}-${u}`;
      if (seen.has(key) || !pos.has(w)) continue;
      seen.add(key);
      // An edge carries a message into the target's output when its nearer end is within reach - 1 hops.
      const active = Math.min(du, dist.get(w)!) < reach;
      const [x1, y1] = pos.get(u)!;
      const [x2, y2] = pos.get(w)!;
      const width = (1 + 9 * weight(u, w)).toFixed(2);
      parts.push(`<line class="gp-edge${active ? " gp-on" : ""}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" style="stroke-width:${width}px"><title>Weight ${f2(weight(u, w))}</title></line>`);
    }
  }
  const order = [...dist].sort((a, b) => b[1] - a[1]);
  for (const [u, d] of order) {
    const [x, y] = pos.get(u)!;
    const n = nodes[u];
    const r = d === 0 ? 14 : d === 1 ? 11 : 7.5;
    const on = d <= reach ? " gp-on" : "";
    const cls = `gp-node gp-c${n.label} gp-d${d}${on}${n.split === "train" ? " gp-train" : ""}`;
    const title = `<title>Node ${n.id}, class ${n.label}${n.split ? `, ${n.split} set` : ""}, d̃ = ${n.deg}</title>`;
    const shape =
      n.split === "train"
        ? `<rect x="${(x - r).toFixed(1)}" y="${(y - r).toFixed(1)}" width="${2 * r}" height="${2 * r}" rx="2"/>`
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
    const label = d <= 1 ? `<text class="gp-id" x="${x.toFixed(1)}" y="${(y + r + (d === 0 ? 13 : 12)).toFixed(1)}">${n.id}</text>` : "";
    parts.push(`<g class="${cls}">${title}${shape}${label}</g>`);
  }
  const rings = [R1, 2 * R1]
    .map((r, i) => `<circle class="gp-ring${i < reach ? " gp-on" : ""}" cx="${VIEW / 2}" cy="${VIEW / 2}" r="${r}"/>`)
    .join("");
  return `<svg class="gp-svg" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="Cora nodes within two hops of node ${nodes[v].id}">${rings}${parts.join("")}</svg>`;
}

export function headHtml(vw: View): string {
  const n = nodes[vw.target.node];
  return `Node <strong>${n.id}</strong> ${swatch(n.label)} class ${n.label}, ${esc(n.split)} set`;
}

export function barsHtml(vw: View): string {
  const truth = nodes[vw.target.node].label;
  return vw.probs
    .map((p, c) => {
      const cls = `gp-bar${c === vw.pred ? " gp-pred" : ""}${c === truth ? " gp-true" : ""}`;
      const tag = c === truth ? ` <span class="gp-tag">true</span>` : "";
      return `<div class="${cls}"><span class="gp-cls">${swatch(c)}${c}${tag}</span><span class="gp-track"><span class="gp-fill gp-c${c}" style="width:${(p * 100).toFixed(1)}%"></span></span><span class="gp-pct">${pct(p)}</span></div>`;
    })
    .join("");
}

export function tableHtml(vw: View): string {
  const v = vw.target.node;
  const body = vw.rows
    .map(({ node, weight: w }) => {
      const n = nodes[node];
      return `<tr><td>${swatch(n.label)}${n.id}${node === v ? ` <span class="gp-tag">self</span>` : ""}</td><td>${n.deg}</td><td>${f2(w)}</td></tr>`;
    })
    .join("");
  const sum = vw.rows.reduce((s, r) => s + r.weight, 0);
  return `<thead><tr><th>Node</th><th>d̃</th><th>Â weight</th></tr></thead><tbody>${body}<tr class="gp-sum"><td>Row sum</td><td></td><td>${f2(sum)}</td></tr></tbody>`;
}

const HOP_WORDS = ["with no hops", "with one", "with two"];

/** One sentence over all three hop counts, the chosen one in bold. */
export function storyHtml(t: number, hops: number): string {
  const n = nodes[targets[t].node];
  const clauses = [0, 1, 2].map((h) => {
    const s = view(t, h);
    const text = `class ${s.pred} (${pct(s.probs[s.pred])}) ${HOP_WORDS[h]}`;
    return h === hops ? `<strong>${text}</strong>` : text;
  });
  return `Node ${n.id} is class ${n.label}. The trained weights predict ${clauses[0]}, ${clauses[1]}, and ${clauses[2]}.`;
}

const button = (name: string, value: number, text: string, pressed: boolean, label?: string) =>
  `<button type="button" name="${name}" value="${value}" aria-pressed="${pressed}"${label ? ` aria-label="${label}"` : ""} disabled>${text}</button>`;

export function render(props: Props): string {
  const t = targetIndex(props.target);
  const hops = hopCount(props.hops);
  const vw = view(t, hops);
  const acc = (h: number) => `${(testAccuracy[String(h)] * 100).toFixed(1)}%`;
  return `<figure class="gp" data-target="${t}" data-hops="${hops}">
<div class="gp-controls">
<div class="gp-group" role="group" aria-label="Target node"><span class="gp-label">Test node</span>${targets.map((tg, i) => button("target", i, String(nodes[tg.node].id), i === t, `Node ${nodes[tg.node].id}`)).join("")}</div>
<div class="gp-group" role="group" aria-label="Layers that propagate"><span class="gp-label">Hops</span>${[0, 1, 2].map((h) => button("hops", h, String(h), h === hops, `${h} hop${h === 1 ? "" : "s"}`)).join("")}</div>
</div>
<div class="gp-body">
<div class="gp-graph" data-part="graph">${graphSvg(vw)}</div>
<div class="gp-panel">
<p class="gp-head" data-part="head">${headHtml(vw)}</p>
<div class="gp-bars" data-part="bars" aria-label="Predicted class probabilities">${barsHtml(vw)}</div>
<table class="gp-table" data-part="table">${tableHtml(vw)}</table>
</div>
</div>
<p class="gp-story" data-part="story" aria-live="polite">${storyHtml(t, hops)}</p>
<figcaption>A two-layer GCN trained on Cora's Planetoid split (one of 20 seeds), run on the real subgraph within two hops of each test node. Colour is the true class; squares are nodes whose label was used in training; edge width is proportional to Â. Hops sets how many of the two layers multiply by Â (the others use I); solid parts are what the output reads. On all 1,000 test nodes this model scores ${acc(0)}, ${acc(1)} and ${acc(2)} at 0, 1 and 2 hops.</figcaption>
</figure>`;
}
