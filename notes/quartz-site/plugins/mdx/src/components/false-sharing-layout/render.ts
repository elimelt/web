// Markup for the false-sharing layout: three 64-byte cache lines drawn as rows
// of eight 8-byte slots, the five fields as blocks the reader drags (or moves
// with the arrow keys) between slots, each line's count of transfers between
// the two cores, and the estimated cost per iteration. Page and phone layouts
// are two SVGs drawn from the same function. The build renders the packed
// layout with every control disabled.

import { esc, num } from "../../shared/format";
import { FIELDS, ITERS, LINE_BYTES, LINES, PER_LINE, SLOT_BYTES, lineOf, parseLayout, simulate, type Layout, type Result } from "./model";
import { HANDOFF_NS } from "./data";

export interface Props {
  layout?: unknown;
}

export interface Geometry {
  name: "wide" | "narrow";
  width: number;
  x0: number;
  slotW: number;
  head: number;
  rowH: number;
  /** Space above each row's blocks for its label (narrow only). */
  label: number;
  blockH: number;
}

export const GEOMETRY: Geometry[] = [
  { name: "wide", width: 600, x0: 74, slotW: 50, head: 18, rowH: 52, label: 0, blockH: 36 },
  { name: "narrow", width: 340, x0: 2, slotW: 42, head: 16, rowH: 66, label: 20, blockH: 38 },
];

export const height = (g: Geometry) => g.head + LINES * g.rowH + 4;

const OWNER = ["a", "b"];

export function slotXY(g: Geometry, slot: number): { x: number; y: number } {
  const line = lineOf(slot);
  return { x: g.x0 + (slot % PER_LINE) * g.slotW, y: g.head + line * g.rowH + g.label + (g.rowH - g.label - g.blockH) / 2 };
}

/** The slot under a point in the SVG's coordinates, or null. */
export function slotAt(g: Geometry, x: number, y: number): number | null {
  const col = Math.floor((x - g.x0) / g.slotW);
  const row = Math.floor((y - g.head) / g.rowH);
  if (col < 0 || col >= PER_LINE || row < 0 || row >= LINES) return null;
  return row * PER_LINE + col;
}

function lineText(r: Result, line: number): string {
  const L = r.lines[line];
  if (!L.transfers) return "no transfers";
  return `${L.transfers} transfer${L.transfers === 1 ? "" : "s"}`;
}

function why(r: Result, line: number): string {
  const L = r.lines[line];
  if (!L.transfers) return "";
  if (L.writers.length === 2) return L.hasLimit ? "A and B write; both read" : "A and B both write";
  if (L.writers.length === 1) return L.hasLimit ? `${OWNER[L.writers[0]].toUpperCase()} writes, both read` : "";
  return "";
}

export function aria(layout: Layout, i: number): string {
  const f = FIELDS[i];
  const s = layout[i];
  const who = f.owner === "both" ? "read by both threads" : `written by thread ${OWNER[f.owner].toUpperCase()}`;
  return `${f.id}, ${who}, at byte ${(s % PER_LINE) * SLOT_BYTES} of line ${lineOf(s)}. Arrow keys move it.`;
}

export function block(g: Geometry, layout: Layout, i: number, at?: { x: number; y: number }, extra = ""): string {
  const f = FIELDS[i];
  const p = at ?? slotXY(g, layout[i]);
  const cls = f.owner === "both" ? "false-sharing-layout-shared" : `false-sharing-layout-t${OWNER[f.owner]}`;
  return `<g class="false-sharing-layout-field ${cls}${extra}" data-field="${i}" transform="translate(${p.x},${p.y})" tabindex="-1" role="button" aria-label="${esc(aria(layout, i))}"><rect x="2" y="0" width="${g.slotW - 4}" height="${g.blockH}" rx="4"/><text x="${g.slotW / 2}" y="${g.blockH / 2}">${esc(f.id)}</text></g>`;
}

export function svgBody(g: Geometry, layout: Layout, r: Result, drag: { field: number; x: number; y: number; target: number | null } | null = null): string {
  const out: string[] = [];
  for (let line = 0; line < LINES; line++) {
    const y = g.head + line * g.rowH;
    const hot = r.lines[line].transfers > 0;
    out.push(`<rect class="false-sharing-layout-row${hot ? " false-sharing-layout-hot" : ""}" x="${g.x0 - 2}" y="${y + g.label + 1}" width="${PER_LINE * g.slotW + 4}" height="${g.rowH - g.label - 2}" rx="5"/>`);
    const range = `bytes ${line * LINE_BYTES}–${line * LINE_BYTES + LINE_BYTES - 1}`;
    if (g.name === "wide") {
      const cy = y + g.rowH / 2;
      out.push(`<text class="false-sharing-layout-lab" x="0" y="${cy - 7}">line ${line}</text><text class="false-sharing-layout-sub" x="0" y="${cy + 8}">${range}</text>`);
      const sx = g.x0 + PER_LINE * g.slotW + 10;
      out.push(`<text class="false-sharing-layout-stat${hot ? " false-sharing-layout-bad" : ""}" x="${sx}" y="${cy - 7}">${lineText(r, line)}</text><text class="false-sharing-layout-sub" x="${sx}" y="${cy + 8}">${why(r, line)}</text>`);
    } else {
      out.push(`<text class="false-sharing-layout-lab" x="${g.x0}" y="${y + g.label / 2 + 1}">line ${line}<tspan class="false-sharing-layout-sub" dx="6">${range}</tspan></text>`);
      out.push(`<text class="false-sharing-layout-stat false-sharing-layout-end${hot ? " false-sharing-layout-bad" : ""}" x="${g.x0 + PER_LINE * g.slotW}" y="${y + g.label / 2 + 1}">${lineText(r, line)}</text>`);
    }
  }
  // byte offsets within a line
  for (let k = 0; k < PER_LINE; k++) out.push(`<text class="false-sharing-layout-off" x="${g.x0 + k * g.slotW + g.slotW / 2}" y="${g.head / 2}">+${k * SLOT_BYTES}</text>`);
  // empty slots
  const used = new Set(layout);
  for (let s = 0; s < PER_LINE * LINES; s++) {
    const p = slotXY(g, s);
    const target = drag && drag.target === s ? " false-sharing-layout-target" : "";
    out.push(`<rect class="false-sharing-layout-slot${used.has(s) ? "" : " false-sharing-layout-empty"}${target}" x="${p.x + 2}" y="${p.y}" width="${g.slotW - 4}" height="${g.blockH}" rx="4"/>`);
  }
  for (let i = 0; i < FIELDS.length; i++) {
    if (drag && drag.field === i) continue;
    out.push(block(g, layout, i));
  }
  if (drag) out.push(block(g, layout, drag.field, { x: drag.x - g.slotW / 2, y: drag.y - g.blockH / 2 }, " false-sharing-layout-ghost"));
  return out.join("");
}

export function summary(r: Result): string {
  const ratio = r.nsPerIter / r.hitNsPerIter;
  return `<strong>${r.transfers} transfer${r.transfers === 1 ? "" : "s"}</strong> between the cores, ${num(r.perIter, 2)} per iteration of a thread. Estimated <strong>${num(r.nsPerIter, 1)} ns</strong> per iteration${ratio > 1.05 ? `, ${num(ratio, 1)} times` : ", about"} the ${num(r.hitNsPerIter, 1)} ns of an iteration whose accesses all hit in L1.`;
}

export function render(props: Props = {}): string {
  const layout = parseLayout(props.layout);
  const r = simulate(layout);
  const svgs = GEOMETRY.map(
    (g) =>
      `<svg class="false-sharing-layout-svg false-sharing-layout-${g.name}" data-geometry="${g.name}" viewBox="0 0 ${g.width} ${height(g)}" style="aspect-ratio:${g.width} / ${height(g)}" role="group" aria-label="Three 64-byte cache lines with eight 8-byte slots each; drag a field to move it">${svgBody(g, layout, r)}</svg>`,
  ).join("\n");
  return `<figure class="false-sharing-layout" data-layout="${layout.join(",")}" aria-label="Field layout on cache lines and the coherence transfers it causes">
<div class="false-sharing-layout-legend" aria-hidden="true"><span><i class="false-sharing-layout-ta"></i>written by thread A</span><span><i class="false-sharing-layout-tb"></i>written by thread B</span><span><i class="false-sharing-layout-shared"></i>read by both</span><button type="button" name="reset" disabled>Pack again</button></div>
${svgs}
<p class="false-sharing-layout-summary" data-part="summary" aria-live="polite">${summary(r)}</p>
<figcaption>Drag a field to another slot (or focus it and use the arrow keys); a field dropped on another swaps with it. Simulation: each iteration, a thread does <code>lock xadd</code> on its two counters and loads <code>limit</code>, and the threads take turns, ${ITERS.toLocaleString("en-US")} iterations each, in runs drawn from the run lengths measured on one shared counter; the first run of each thread is warm-up and not counted. Every line has its own MESI state per core; each access is charged a measured latency (${num(HANDOFF_NS, 0)} ns per transfer, the ping-pong handoff).</figcaption>
</figure>`;
}
