// Markup of a chart in one of its cycles, with the registers' history beside it.

import { esc } from "#lib/format.ts";
import { COUNTERS, GCD, run, type Chart, type Cycle, type Inputs, type Node } from "./model.ts";

export const chartOf = (which: string): Chart => COUNTERS[which] ?? GCD;

function box(n: Node, on: boolean): string {
  const [x, y, w, h] = n.at;
  const [l, t, r, b] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
  const shape =
    n.kind === "test"
      ? `<path class="as-shape" d="M${l} ${y}L${x} ${t}L${r} ${y}L${x} ${b}Z"/>`
      : `<rect class="as-shape" x="${l}" y="${t}" width="${w}" height="${h}" rx="${n.kind === "do" ? Math.min(18, h / 2) : 0}"/>`;
  const rows: [string, string][] = [];
  if (n.name) rows.push([n.name, n.kind === "state" ? "as-name" : n.kind === "do" ? "as-signal" : ""]);
  if (n.out) rows.push([n.out, "as-signal"]);
  if (n.op) rows.push([n.op, "as-op"]);
  const text = rows.map(([s, c], i) => `<text class="${c}" x="${x}" y="${y + 4.5 + (i - (rows.length - 1) / 2) * 18}">${esc(s)}</text>`).join("");
  const tag = n.tag ? `<g class="as-tag"><circle cx="${n.kind === "test" ? x - w / 4 - 9 : l}" cy="${n.kind === "test" ? y - h / 4 - 7 : t}" r="8.5"/><text x="${n.kind === "test" ? x - w / 4 - 9 : l}" y="${(n.kind === "test" ? y - h / 4 - 7 : t) + 4}">${n.tag}</text></g>` : "";
  return `<g class="as-box as-${n.kind}${on ? " on" : ""}" data-box="${n.id}">${shape}${text}${tag}</g>`;
}

export function chartSvg(c: Chart, now: Cycle, id: string): string {
  const [x, y, w, h] = c.size;
  const [bx, by, bw, bh] = c.blocks[now.state];
  const edges = Object.entries(c.edges);
  const line = ([k, d]: [string, string], on: boolean) => `<path class="as-edge${on ? " on" : ""}" d="${d}" marker-end="url(#${id}-${on ? "on" : "off"})"/>`;
  const label = ([k, [lx, ly]]: [string, [number, number]]) => `<text class="as-exit${now.edges.includes(k) ? " on" : ""}" x="${lx}" y="${ly}">${k.split(":")[1]}</text>`;
  const head = (on: string) => `<marker id="${id}-${on}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path class="as-head ${on}" d="M0 0.5L7.5 4L0 7.5Z"/></marker>`;
  return `<svg viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="ASM chart. This cycle is in ${now.state} and goes to ${now.next}."><defs>${head("on")}${head("off")}</defs>
<rect class="as-block" x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="9"/>
${edges.filter(([k]) => !now.edges.includes(k)).map((e) => line(e, false)).join("")}${edges.filter(([k]) => now.edges.includes(k)).map((e) => line(e, true)).join("")}
${c.nodes.map((n) => box(n, now.nodes.includes(n.id))).join("")}${Object.entries(c.labels).map(label).join("")}</svg>`;
}

const COLUMNS = 8;
const CLOCK = '<svg class="as-clock" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 18V2H50V18H100"/></svg>';

/** The registers cycle by cycle. The one after `at` is in pencil: it waits for the edge. */
export function historyHtml(c: Chart, cycles: Cycle[], at: number): string {
  const from = Math.max(0, Math.min(at + 2, cycles.length) - COLUMNS);
  const shown = cycles.slice(from, at + 1);
  const now = cycles[at];
  const more = at + 1 < cycles.length;
  const val = (v: number | null) => (v === null ? "?" : `${v}`);
  const row = (name: string, get: (k: Cycle) => string, next: string, changes: boolean) =>
    `<tr><th scope="row">${name}</th>${shown.map((k, i) => `<td class="${i === shown.length - 1 ? "as-now" : ""}">${get(k)}</td>`).join("")}${more ? `<td class="as-wait${changes ? "" : " as-same"}">${next}</td>` : ""}</tr>`;
  const short = (s: string) => s.replace("S_", "");
  return `<table class="as-history"><thead><tr><th scope="row">cycle</th>${shown.map((_, i) => `<th scope="col"${from + i === at ? ' class="as-now"' : ""}><button type="button" data-cycle="${from + i}" disabled aria-label="Go to cycle ${from + i}">${from + i}</button></th>`).join("")}${more ? '<th scope="col" class="as-next">next</th>' : ""}</tr></thead><tbody>
<tr class="as-wave"><th scope="row">clk</th>${shown.map((_, i) => `<td class="${i === shown.length - 1 ? "as-now" : ""}">${CLOCK}</td>`).join("")}${more ? `<td class="as-edge-next">${CLOCK}</td>` : ""}</tr>
${row("state", (k) => short(k.state), short(now.next), now.next !== now.state)}
${c.regs.map((r) => row(r, (k) => val(k.regs[r]), val(now.waiting[r] ?? now.regs[r]), r in now.waiting && now.waiting[r] !== now.regs[r])).join("\n")}
</tbody></table>`;
}

/** The same in words. */
export function describe(cycles: Cycle[], at: number): string {
  const c = cycles[at];
  const tests = c.tests.map((t) => `${t.name}? ${t.yes ? "Yes" : "No"}.`).join(" ");
  if (at === cycles.length - 1) return `Cycle ${at}. Finished: ${Object.entries(c.regs).map(([r, v]) => `${r} = ${v}`).join(", ")}.`;
  const waits = Object.entries(c.waiting).map(([r, v]) => `${r} ← ${v}`);
  if (c.next !== c.state) waits.push(c.next);
  const list = waits.length > 1 ? `${waits.slice(0, -1).join(", ")} and ${waits.at(-1)}` : waits[0];
  return `Cycle ${at}. ${tests}${tests ? " " : ""}${list ? `Waiting for the edge: ${list}.` : "Nothing changes at the edge."}`;
}

export const buttonHtml = (last: boolean): string =>
  `<svg viewBox="0 0 18 14" aria-hidden="true"><path d="${last ? "M14 7A5 5 0 1 1 11 2.4M11 0V3.4H7.4" : "M1 12H8V2H17M5.5 5L8 2L10.5 5"}"/></svg>${last ? "Start again" : "Clock edge"}`;

export function render(which: string, at: number, inputs: Inputs = {}): string {
  const c = chartOf(which);
  const cycles = run(c, inputs);
  return `<div class="as-chart" data-part="chart">${chartSvg(c, cycles[at], which)}</div>
<div class="as-side"><div data-part="history">${historyHtml(c, cycles, at)}</div>
<div class="as-foot"><button type="button" class="as-tick" data-part="tick" disabled>${buttonHtml(at === cycles.length - 1)}</button><p data-part="say" aria-live="polite">${describe(cycles, at)}</p></div></div>`;
}
