// Markup for the Dynamo versions figure: the three coordinators with their
// carts and the partition divider, the version graph, and a readout of
// siblings, resurfaced items and truncation artefacts. The build renders the
// starting history; the client redraws from the same functions.

import { esc } from "../../shared/format";
import { clockShort, clockText, falseSiblings, ITEMS, MAX_VERSIONS, NODES, readAt, resurfaced, sideOf, simulate, START_OPS, type Op, type World } from "./model";

export interface State {
  ops: Op[];
  limit: number;
}

export const START: State = { ops: START_OPS, limit: 3 };
const dis = (d: boolean) => (d ? " disabled" : "");
const vname = (id: number) => `D${id + 1}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function partitionText(split: number): string {
  if (split <= 0 || split >= NODES.length) return "No partition";
  return `Partition: ${NODES.slice(0, split).join(" ")} | ${NODES.slice(split).join(" ")}`;
}

export function nodes(world: World, disabled: boolean): string {
  const full = world.versions.length >= MAX_VERSIONS;
  const out: string[] = [];
  for (let g = 0; g <= NODES.length; g++) {
    const here = g === world.split;
    const cut = here
      ? `<div class="dynamo-vector-versions-cut${world.split > 0 && world.split < NODES.length ? " dynamo-vector-versions-cut-on" : ""}" role="slider" tabindex="${disabled ? -1 : 0}" aria-label="Partition divider" aria-valuemin="0" aria-valuemax="${NODES.length}" aria-valuenow="${world.split}" aria-valuetext="${partitionText(world.split)}"><span></span></div>`
      : "";
    out.push(`<div class="dynamo-vector-versions-gap" data-gap="${g}">${cut}</div>`);
    if (g === NODES.length) break;
    const read = readAt(world, g);
    const chips = ITEMS.map((item) => {
      const on = read.items.includes(item);
      return `<button type="button" class="dynamo-vector-versions-item" data-node="${g}" data-item="${item}" aria-pressed="${on}" aria-label="${esc(`${on ? "Remove" : "Add"} ${item} through ${NODES[g]}`)}"${dis(disabled || full)}>${item}</button>`;
    }).join("");
    const sib = read.siblings.map(vname);
    out.push(
      `<div class="dynamo-vector-versions-node" data-side="${sideOf(world.split, g)}">` +
        `<div class="dynamo-vector-versions-name">${NODES[g]}</div>` +
        `<div class="dynamo-vector-versions-holds${sib.length > 1 ? " dynamo-vector-versions-many" : ""}">${sib.length ? `holds ${sib.join(", ")}` : "holds nothing"}</div>` +
        `<div class="dynamo-vector-versions-cart" role="group" aria-label="${esc(`Cart read at ${NODES[g]}`)}">${chips}</div>` +
        `<div class="dynamo-vector-versions-ctx">${read.siblings.length ? `context ${esc(clockShort(read.context))}` : "context empty"}</div>` +
        `</div>`,
    );
  }
  return out.join("");
}

// ---- The version graph, laid out by depth (columns) and coordinator (rows).
const COL = 92;
const ROW = 58;
const X0 = 34;
const Y0 = 16;
const BW = 78;
const BH = 46;

export function dag(world: World): string {
  const vs = world.versions;
  const depth: number[] = [];
  for (const v of vs) depth.push(v.parents.length ? 1 + Math.max(...v.parents.map((p) => depth[p])) : 0);
  const cols = Math.max(4, ...depth.map((d) => d + 1));
  const W = X0 + cols * COL + 4;
  const H = Y0 + NODES.length * ROW;
  const x = (id: number) => X0 + depth[id] * COL;
  const y = (id: number) => Y0 + vs[id].coord * ROW;
  const heldBy = vs.map((v) => NODES.filter((_, n) => world.held[n].includes(v.id)));
  const falseSet = new Set(falseSiblings(world).map((f) => f.older));
  const parts: string[] = [];
  NODES.forEach((n, i) => {
    parts.push(`<text class="dynamo-vector-versions-lane" x="4" y="${Y0 + i * ROW + BH / 2 + 4}">${n}</text>`);
    parts.push(`<line class="dynamo-vector-versions-laneline" x1="${X0 - 6}" x2="${W}" y1="${Y0 + i * ROW + BH / 2}" y2="${Y0 + i * ROW + BH / 2}"/>`);
  });
  for (const v of vs) {
    for (const p of v.parents) {
      const x1 = x(p) + BW;
      const y1 = y(p) + BH / 2;
      const x2 = x(v.id);
      const y2 = y(v.id) + BH / 2;
      const mx = (x1 + x2) / 2;
      parts.push(`<path class="dynamo-vector-versions-edge" d="M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2 - 3} ${y2}"/>`);
    }
  }
  for (const v of vs) {
    const live = heldBy[v.id].length > 0;
    const cls = `dynamo-vector-versions-ver${live ? "" : " dynamo-vector-versions-gone"}${falseSet.has(v.id) ? " dynamo-vector-versions-false" : ""}`;
    const items = v.items.map((i) => i[0].toUpperCase()).join(" ") || "∅";
    const where = live ? `at ${heldBy[v.id].join(" ")}` : "discarded";
    const title = `${vname(v.id)} by ${NODES[v.coord]}: ${clockText(v.clock)}${v.dropped.length ? `, truncated (dropped ${clockText(v.dropped)})` : ""}; cart ${v.items.join(", ") || "empty"}; ${where}`;
    parts.push(
      `<g class="${cls}"><title>${esc(title)}</title><rect x="${x(v.id)}" y="${y(v.id)}" width="${BW}" height="${BH}" rx="4"/>` +
        `<text class="dynamo-vector-versions-vid" x="${x(v.id) + 5}" y="${y(v.id) + 13}">${vname(v.id)}<tspan class="dynamo-vector-versions-vitems" dx="5">${items}</tspan></text>` +
        `<text class="dynamo-vector-versions-vclock" x="${x(v.id) + 5}" y="${y(v.id) + 27}">${esc(clockShort(v.clock))}${v.dropped.length ? "*" : ""}</text>` +
        `<text class="dynamo-vector-versions-vat" x="${x(v.id) + 5}" y="${y(v.id) + 40}">${where}</text></g>`,
    );
  }
  return `<svg class="dynamo-vector-versions-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`Version graph of ${vs.length} versions: ${vs.map((v) => `${vname(v.id)} by ${NODES[v.coord]} ${clockText(v.clock)}${v.parents.length ? ` from ${v.parents.map(vname).join(" and ")}` : ""}`).join("; ")}`)}">${parts.join("")}</svg>`;
}

export function readout(world: World): string {
  const lines: string[] = [];
  const vs = world.versions;
  const seen = new Set<string>();
  for (let n = 0; n < NODES.length; n++) {
    const r = readAt(world, n);
    if (r.siblings.length < 2) continue;
    const key = r.siblings.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    const at = NODES.filter((_, m) => readAt(world, m).siblings.join(",") === key);
    lines.push(`<li>A read at ${list(at)} returns ${list(r.siblings.map(vname))} with context ${esc(clockText(r.context))}; the cart shows their union.</li>`);
    for (const s of resurfaced(world, n)) {
      lines.push(`<li data-tone="warn">${s.item} resurfaces: ${vname(s.removedIn)} removed it, but a sibling still holds it.</li>`);
    }
  }
  const fs = falseSiblings(world);
  const pairs = new Set<string>();
  for (const f of fs) {
    const key = `${f.older},${f.newer}`;
    if (pairs.has(key)) continue;
    pairs.add(key);
    const nv = vs[f.newer];
    const why = nv.dropped.length ? `truncation dropped ${esc(clockText(nv.dropped))} from ${vname(f.newer)}'s clock` : `${vname(f.older)}'s clock is not below ${vname(f.newer)}'s`;
    lines.push(`<li data-tone="bad">${vname(f.older)} and ${vname(f.newer)} look concurrent, though ${vname(f.newer)} descends from ${vname(f.older)}: ${why}.</li>`);
  }
  for (const l of world.lost) {
    const key = `lost${l.victim}`;
    if (pairs.has(key)) continue;
    pairs.add(key);
    lines.push(`<li data-tone="bad">${vname(l.victim)} was discarded in favour of ${vname(l.by)}, which does not descend from it: its update is lost.</li>`);
  }
  const gone = vs.filter((v) => !world.held.some((h) => h.includes(v.id)) && !world.lost.some((l) => l.victim === v.id)).map((v) => vname(v.id));
  if (gone.length) lines.push(`<li>Discarded as ancestors of newer versions: ${list(gone)}.</li>`);
  if (!lines.length) lines.push(`<li>Every node holds one version.</li>`);
  if (vs.length >= MAX_VERSIONS) lines.push(`<li>The figure holds at most ${MAX_VERSIONS} versions; undo or reset to continue.</li>`);
  return `<ul class="dynamo-vector-versions-notes">${lines.join("")}</ul>`;
}

export function head(state: State, disabled: boolean): string {
  const opt = (v: number, t: string) => `<option value="${v}"${state.limit === v ? " selected" : ""}>${t}</option>`;
  return (
    `<span class="dynamo-vector-versions-split" data-part="split">${partitionText(simulate(state.ops, state.limit).split)}</span>` +
    `<label class="dynamo-vector-versions-limit">Clock limit <select name="limit"${dis(disabled)}>${opt(3, "3 pairs")}${opt(2, "2 pairs")}${opt(1, "1 pair")}</select></label>` +
    `<button type="button" name="undo"${dis(disabled || state.ops.length <= START_OPS.length)}>Undo</button>` +
    `<button type="button" name="reset"${dis(disabled)}>Reset</button>`
  );
}

export function render(_props: Record<string, unknown> = {}): string {
  const world = simulate(START.ops, START.limit);
  return [
    `<figure class="dynamo-vector-versions">`,
    `<div class="dynamo-vector-versions-nodes" data-part="nodes">${nodes(world, true)}</div>`,
    `<div class="dynamo-vector-versions-head" data-part="head">${head(START, true)}</div>`,
    `<div class="dynamo-vector-versions-dag" data-part="dag">${dag(world)}</div>`,
    `<div class="dynamo-vector-versions-read" data-part="readout" aria-live="polite">${readout(world)}</div>`,
    `<figcaption>A simulation of Dynamo's versioning on one key. Press an item under a node to add or remove it through that coordinator: the write reads the node's versions and puts the changed cart with their merged context. Drag the divider between nodes (or use the arrow keys on it) to partition them; nodes on one side exchange versions. In the graph, letters are the cart's items and an asterisk marks a truncated clock.</figcaption>`,
    `</figure>`,
  ].join("");
}
