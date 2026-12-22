// Markup for the GCN propagation figure. The build renders the first target
// with nothing removed, so the page shows real numbers before any script
// runs. The reader can take any node of the subgraph out of the graph (a
// click or Enter on it); the client then reruns the forward pass at 0, 1 and
// 2 propagating layers and redraws the same parts with these functions.

import { esc } from "../../shared/format";
import { ego, layout, neighbours, nodes, R1, targets, testAccuracy, view, VIEW, weight, type View } from "./model";

export interface Props {
  target?: unknown;
}

export const targetIndex = (v: unknown): number => {
  const i = Number(v);
  return Number.isInteger(i) && i >= 0 && i < targets.length ? i : 0;
};

const pct = (p: number): string => (p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
const f2 = (x: number): string => x.toFixed(2);
const swatch = (label: number) => `<span class="gp-sw gp-c${label}" aria-hidden="true"></span>`;

/**
 * The subgraph within two hops of the target. Every node but the target is a
 * toggle: pressed means taken out. Edges of removed nodes are drawn dashed.
 */
export function graphSvg(vw: View, live = false): string {
  const v = vw.target.node;
  const removed = vw.removed;
  const dist = ego(v);
  const pos = layout(v);
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const [u, du] of dist) {
    if (du > 1) continue;
    for (const w of neighbours[u]) {
      const key = u < w ? `${u}-${w}` : `${w}-${u}`;
      if (seen.has(key) || !pos.has(w)) continue;
      seen.add(key);
      const [x1, y1] = pos.get(u)!;
      const [x2, y2] = pos.get(w)!;
      const cut = removed.has(u) || removed.has(w);
      const width = cut ? "1" : (1 + 9 * weight(u, w, removed)).toFixed(2);
      const title = cut ? "" : `<title>Â weight ${f2(weight(u, w, removed))}</title>`;
      parts.push(`<line class="gp-edge${cut ? " gp-cut" : ""}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" style="stroke-width:${width}px">${title}</line>`);
    }
  }
  const order = [...dist].sort((a, b) => b[1] - a[1] || nodes[a[0]].id - nodes[b[0]].id);
  for (const [u, d] of order) {
    const [x, y] = pos.get(u)!;
    const n = nodes[u];
    const r = d === 0 ? 14 : d === 1 ? 11 : 7.5;
    const out = removed.has(u);
    const cls = `gp-node gp-c${n.label} gp-d${d}${n.split === "train" ? " gp-train" : ""}${out ? " gp-out" : ""}`;
    const what = `Node ${n.id}, class ${n.label}${n.split ? `, ${n.split} set` : ""}, ${d === 1 ? "neighbour" : "two hops away"}`;
    const shape =
      n.split === "train"
        ? `<rect x="${(x - r).toFixed(1)}" y="${(y - r).toFixed(1)}" width="${2 * r}" height="${2 * r}" rx="2"/>`
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
    // A larger invisible target makes the small outer nodes easy to hit.
    const hit = d === 0 ? "" : `<circle class="gp-hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r + 5}"/>`;
    const label = d <= 1 ? `<text class="gp-id" x="${x.toFixed(1)}" y="${(y + r + (d === 0 ? 13 : 12)).toFixed(1)}">${n.id}</text>` : "";
    const attrs =
      d === 0
        ? `aria-label="${esc(`Node ${n.id}, the test node, class ${n.label}`)}"`
        : `role="button" data-node="${u}" aria-pressed="${out}" aria-label="${esc(`${what}. ${out ? "Removed; press to put it back." : "Press to remove it from the graph."}`)}"${live ? ' tabindex="0"' : ' aria-disabled="true"'}`;
    parts.push(`<g class="${cls}" ${attrs}>${hit}${shape}${label}</g>`);
  }
  const rings = [R1, 2 * R1].map((r) => `<circle class="gp-ring" cx="${VIEW / 2}" cy="${VIEW / 2}" r="${r}"/>`).join("");
  return `<svg class="gp-svg" viewBox="0 0 ${VIEW} ${VIEW}" role="group" aria-label="Cora nodes within two hops of node ${nodes[v].id}">${rings}${parts.join("")}</svg>`;
}

export function headHtml(vw: View): string {
  const n = nodes[vw.target.node];
  return `Node <strong>${n.id}</strong> ${swatch(n.label)} class ${n.label}, ${esc(n.split)} set`;
}

const HOPS = ["0 hops (no graph)", "1 hop", "2 hops (trained)"];

/** One stacked bar of class probabilities per hop count, with the prediction beside it. */
export function predHtml(vw: View): string {
  const truth = nodes[vw.target.node].label;
  return vw.probs
    .map((probs, h) => {
      const pred = vw.pred[h];
      const segs = probs.map((p, c) => `<span class="gp-seg gp-c${c}" style="width:${(p * 100).toFixed(1)}%" title="class ${c}: ${pct(p)}"></span>`).join("");
      const ok = pred === truth;
      return `<div class="gp-row${ok ? " gp-ok" : " gp-wrong"}"><span class="gp-hop">${HOPS[h]}</span><span class="gp-stack" aria-hidden="true">${segs}</span><span class="gp-pred">${swatch(pred)}${pred} ${pct(probs[pred])} <span class="gp-mark">${ok ? "right" : "wrong"}</span></span></div>`;
    })
    .join("");
}

export function tableHtml(vw: View): string {
  const v = vw.target.node;
  const body = vw.rows
    .map(({ node, weight: w }) => {
      const n = nodes[node];
      return `<tr><td>${swatch(n.label)}${n.id}${node === v ? ` <span class="gp-tag">self</span>` : ""}</td><td>${n.deg - neighbours[node].filter((x) => vw.removed.has(x)).length}</td><td>${f2(w)}</td></tr>`;
    })
    .join("");
  const sum = vw.rows.reduce((s, r) => s + r.weight, 0);
  return `<thead><tr><th>Node</th><th>d̃</th><th>Â weight</th></tr></thead><tbody>${body}<tr class="gp-sum"><td>Row sum</td><td></td><td>${f2(sum)}</td></tr></tbody>`;
}

const HOP_WORDS = ["with no hops", "with one", "with two"];

/** One sentence over all three hop counts, naming the removed nodes. */
export function storyHtml(vw: View): string {
  const n = nodes[vw.target.node];
  const gone = [...vw.removed].map((u) => nodes[u].id).sort((a, b) => a - b);
  const clauses = [0, 1, 2].map((h) => `class ${vw.pred[h]} (${pct(vw.probs[h][vw.pred[h]])}) ${HOP_WORDS[h]}`);
  const without = gone.length ? `With node${gone.length > 1 ? "s" : ""} ${gone.join(", ")} removed, the` : "The";
  return `Node ${n.id} is class ${n.label}. ${without} trained weights predict ${clauses[0]}, ${clauses[1]}, and ${clauses[2]}.`;
}

const button = (name: string, value: number, text: string, pressed: boolean) =>
  `<button type="button" name="${name}" value="${value}" aria-pressed="${pressed}" disabled>${text}</button>`;

export function render(props: Props): string {
  const t = targetIndex(props.target);
  const vw = view(t);
  const acc = (h: number) => `${(testAccuracy[String(h)] * 100).toFixed(1)}%`;
  return `<figure class="gp" data-target="${t}">
<div class="gp-controls">
<div class="gp-group" role="group" aria-label="Test node"><span class="gp-label">Test node</span>${targets.map((tg, i) => button("target", i, String(nodes[tg.node].id), i === t)).join("")}</div>
<button type="button" name="restore" disabled>Put every node back</button>
</div>
<div class="gp-body">
<div class="gp-graph" data-part="graph">${graphSvg(vw)}</div>
<div class="gp-panel">
<p class="gp-head" data-part="head">${headHtml(vw)}</p>
<div class="gp-preds" data-part="preds" aria-label="Predicted class at each hop count">${predHtml(vw)}</div>
<table class="gp-table" data-part="table">${tableHtml(vw)}</table>
</div>
</div>
<p class="gp-story" data-part="story" aria-live="polite">${storyHtml(vw)}</p>
<figcaption>A two-layer GCN trained on Cora's Planetoid split (one of 20 seeds), run on the real subgraph within two hops of each test node. Colour is the true class; squares are nodes whose label was used in training; edge width is proportional to Â. Selecting a node removes it and its edges, which also lowers its neighbours' degrees d̃; the prediction is recomputed with 0, 1 and 2 of the layers multiplying by Â (the others use I), and the bars split the probability over the seven classes. On all 1,000 test nodes, with no node removed, this model scores ${acc(0)}, ${acc(1)} and ${acc(2)} at 0, 1 and 2 hops.</figcaption>
</figure>`;
}
