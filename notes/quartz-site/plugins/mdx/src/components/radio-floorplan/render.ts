// Markup for the radio floor plan. The build renders a preset in full, with
// its simulated throughputs; the client redraws the plan, the pair labels and
// the table from these functions as the reader drags radios.

import { esc } from "../../shared/format";
import { classify, cloneScene, DATA, dist, hearing, PRESETS, RANGE, simulate, W, H, type Pair, type Protocol, type Scene, type SimResult } from "./model";

export const SCALE = 10; // SVG units per meter
export const PROTOCOLS: Array<[Protocol, string]> = [
  ["csma", "CSMA"],
  ["maca", "MACA"],
  ["dcf", "RTS/CTS + ACK"],
];

export type Results = Record<Protocol, SimResult>;

export function runAll(scene: Scene): Results {
  return { csma: simulate(scene, "csma"), maca: simulate(scene, "maca"), dcf: simulate(scene, "dcf") };
}

const flowName = (scene: Scene, f: number) => `${scene.flows[f].from} → ${scene.flows[f].to}`;

export function svg(scene: Scene, pairs: Pair[], focus: string | null = null): string {
  const X = (m: number) => (m * SCALE).toFixed(1);
  const hears = hearing(scene.nodes);
  const idx = new Map(scene.nodes.map((n, i) => [n.id, i]));
  const out: string[] = [];
  for (let x = 0; x <= W; x += 5) out.push(`<line class="radio-floorplan-grid" x1="${X(x)}" x2="${X(x)}" y1="0" y2="${X(H)}"/>`);
  for (let y = 0; y <= H; y += 5) out.push(`<line class="radio-floorplan-grid" x1="0" x2="${X(W)}" y1="${X(y)}" y2="${X(y)}"/>`);
  out.push(`<rect class="radio-floorplan-wall" x="0" y="0" width="${X(W)}" height="${X(H)}"/>`);
  for (const n of scene.nodes) {
    out.push(`<circle class="radio-floorplan-range${n.id === focus ? " radio-floorplan-range-focus" : ""}" cx="${X(n.x)}" cy="${X(n.y)}" r="${X(RANGE)}"/>`);
  }
  scene.nodes.forEach((a, i) =>
    scene.nodes.forEach((b, j) => {
      if (j > i && hears[i][j]) out.push(`<line class="radio-floorplan-hear" x1="${X(a.x)}" y1="${X(a.y)}" x2="${X(b.x)}" y2="${X(b.y)}"/>`);
    }),
  );
  // Exposed pairs: a bracket between the two senders.
  for (const p of pairs.filter((q) => q.kind === "exposed")) {
    const a = scene.nodes[idx.get(scene.flows[p.a].from)!];
    const b = scene.nodes[idx.get(scene.flows[p.b].from)!];
    out.push(`<line class="radio-floorplan-exposed" x1="${X(a.x)}" y1="${X(a.y)}" x2="${X(b.x)}" y2="${X(b.y)}"/>`);
  }
  // Flow arrows, shortened to stop at the node markers.
  scene.flows.forEach((f, k) => {
    const a = scene.nodes[idx.get(f.from)!];
    const b = scene.nodes[idx.get(f.to)!];
    const d = Math.max(dist(a, b), 1e-6);
    const ux = (b.x - a.x) / d;
    const uy = (b.y - a.y) / d;
    const r0 = 1.6;
    const r1 = 2.0;
    if (d <= r0 + r1) return;
    const x1 = a.x + ux * r0;
    const y1 = a.y + uy * r0;
    const x2 = b.x - ux * r1;
    const y2 = b.y - uy * r1;
    const head = `M${X(x2)} ${X(y2)}L${X(x2 - ux * 1.3 - uy * 0.7)} ${X(y2 - uy * 1.3 + ux * 0.7)}L${X(x2 - ux * 1.3 + uy * 0.7)} ${X(y2 - uy * 1.3 - ux * 0.7)}Z`;
    out.push(`<g class="radio-floorplan-flow radio-floorplan-f${k}"><line x1="${X(x1)}" y1="${X(y1)}" x2="${X(x2 - ux * 1.0)}" y2="${X(y2 - uy * 1.0)}"/><path d="${head}"/>`);
    out.push(`<text class="radio-floorplan-badge" x="${X((x1 + x2) / 2 - uy * 1.8)}" y="${X((y1 + y2) / 2 + ux * 1.8)}" text-anchor="middle" dominant-baseline="central">${k + 1}</text></g>`);
  });
  // Hidden pairs: a ring at the receiver where the frames collide.
  const rings = new Set(pairs.filter((q) => q.kind === "hidden").map((q) => scene.flows[q.a].to));
  for (const id of rings) {
    const n = scene.nodes[idx.get(id)!];
    out.push(`<circle class="radio-floorplan-collide" cx="${X(n.x)}" cy="${X(n.y)}" r="${X(3.2)}"/>`);
  }
  for (const n of scene.nodes) {
    const role = n.kind === "ap" ? "access point" : "station";
    const label = `${n.id}, ${role}, at ${n.x.toFixed(0)} m, ${n.y.toFixed(0)} m. Arrow keys move it.`;
    const shape =
      n.kind === "ap"
        ? `<rect class="radio-floorplan-dot" x="${X(n.x - 1.5)}" y="${X(n.y - 1.5)}" width="${X(3)}" height="${X(3)}" rx="3"/>`
        : `<circle class="radio-floorplan-dot" cx="${X(n.x)}" cy="${X(n.y)}" r="${X(1.5)}"/>`;
    out.push(
      `<g class="radio-floorplan-node radio-floorplan-${n.kind}" data-id="${n.id}" tabindex="0" role="button" aria-label="${esc(label)}">`,
      `<circle class="radio-floorplan-hit" cx="${X(n.x)}" cy="${X(n.y)}" r="${X(3)}"/>${shape}`,
      `<text class="radio-floorplan-name" x="${X(n.x)}" y="${X(n.y - 2.6)}" text-anchor="middle">${n.id}</text></g>`,
    );
  }
  return `<svg class="radio-floorplan-svg" viewBox="0 0 ${X(W)} ${X(H)}" role="group" aria-label="Floor plan, ${W} by ${H} meters, with each radio's ${RANGE} m range">${out.join("")}</svg>`;
}

export function pairsHtml(scene: Scene, pairs: Pair[]): string {
  const idx = new Map(scene.nodes.map((n, i) => [n.id, i]));
  const lines: string[] = [];
  for (const f of scene.flows) {
    if (dist(scene.nodes[idx.get(f.from)!], scene.nodes[idx.get(f.to)!]) > RANGE)
      lines.push(`<li><span class="radio-floorplan-tag radio-floorplan-tag-out">out of range</span> ${f.to} can't hear ${f.from}, so nothing from ${f.from} arrives.</li>`);
  }
  for (const p of pairs) {
    const A = scene.flows[p.a];
    const B = scene.flows[p.b];
    if (p.kind === "hidden")
      lines.push(`<li><span class="radio-floorplan-tag radio-floorplan-tag-hidden">hidden</span> ${B.from} can't hear ${A.from} but reaches ${A.to}, so its frames collide there with flow ${p.a + 1}.</li>`);
    else
      lines.push(`<li><span class="radio-floorplan-tag radio-floorplan-tag-exposed">exposed</span> ${A.from} and ${B.from} hear each other, yet neither reaches the other's receiver, so flows ${p.a + 1} and ${p.b + 1} could both succeed at once.</li>`);
  }
  if (!lines.length) return `<li>No hidden or exposed pairs: each sender either hears the other or is out of range of its receiver.</li>`;
  return lines.join("");
}

export function tableHtml(scene: Scene, res: Results): string {
  const head = PROTOCOLS.map(([, name]) => `<th scope="col">${name}</th>`).join("");
  const rows = scene.flows
    .map((_, f) => {
      const cells = PROTOCOLS.map(([p]) => {
        const v = res[p].share[f];
        return `<td><span class="radio-floorplan-bar"><i style="width:${(100 * Math.min(1, v)).toFixed(1)}%"></i></span><span class="radio-floorplan-num">${Math.round(100 * v)}%</span></td>`;
      }).join("");
      return `<tr><th scope="row"><span class="radio-floorplan-key radio-floorplan-f${f}">${f + 1}</span> ${flowName(scene, f)}</th>${cells}</tr>`;
    })
    .join("");
  const total = PROTOCOLS.map(([p]) => `<td class="radio-floorplan-total">${Math.round(100 * res[p].share.reduce((a, b) => a + b, 0))}%</td>`).join("");
  return `<table class="radio-floorplan-table"><thead><tr><th scope="col">Flow</th>${head}</tr></thead><tbody>${rows}<tr><th scope="row">Total</th>${total}</tr></tbody></table>`;
}

export interface Props {
  preset?: unknown;
}

export function render(props: Props): string {
  const key = typeof props.preset === "string" && props.preset in PRESETS ? props.preset : "cells";
  const scene = cloneScene(PRESETS[key].scene);
  const pairs = classify(scene);
  const res = runAll(scene);
  const options = Object.entries(PRESETS)
    .map(([k, v]) => `<option value="${k}"${k === key ? " selected" : ""}>${v.label}</option>`)
    .join("");
  return [
    `<figure class="radio-floorplan" data-preset="${key}">`,
    `<div class="radio-floorplan-plot" data-part="svg">${svg(scene, pairs)}</div>`,
    `<ul class="radio-floorplan-pairs" data-part="pairs" aria-live="polite">${pairsHtml(scene, pairs)}</ul>`,
    `<p class="radio-floorplan-head">Share of time delivering each flow's data (simulated, saturated senders)</p>`,
    `<div class="radio-floorplan-results" data-part="table">${tableHtml(scene, res)}</div>`,
    `<div class="radio-floorplan-actions"><label>Start from <select name="preset" disabled>${options}</select></label></div>`,
    `<figcaption>Drag a radio, or focus it and use the arrow keys. Dashed circles are ${RANGE} m ranges and gray lines join radios that hear each other; a red ring marks a receiver where hidden senders collide, an orange line joins exposed senders. Each protocol runs 20,000 slots with the same seed: data frames last ${DATA} slots, control frames one, and a waiting sender starts with probability 0.1 per slot.</figcaption>`,
    `</figure>`,
  ].join("");
}
