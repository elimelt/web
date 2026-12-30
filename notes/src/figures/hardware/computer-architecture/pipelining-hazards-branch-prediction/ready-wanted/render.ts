// Markup for the stage chart: one row per instruction, one column per cycle,
// an arrow from where a value first exists to where it is used, and hatched
// cells where the consumer had to wait for it. Two drawings, one with the
// instruction beside its row and one, for phones, with it above.

import { esc } from "#lib/format.ts";
import { FRONTS, MEMS, OPENING, chart, need, type Chart, type Need, type State } from "./model.ts";

export const COLS = 20;
interface Layout { name: string; left: number; cell: number; h: number; row: number; top: number; width: number; above: boolean; font: number }
const WIDE: Layout = { name: "wide", left: 142, cell: 22.6, h: 22, row: 45, top: 24, width: 656, above: false, font: 12 };
const PHONE: Layout = { name: "phone", left: 1, cell: 14.7, h: 19, row: 56, top: 36, width: 354, above: true, font: 11 };

export const stageName = (s: number, front: number, mem: number): string =>
  s === 0 ? "F" : s < front - 1 ? "·" : s === front - 1 ? "D" : s === front ? "X" : s <= front + mem ? "M" : "W";

const LABEL: Record<Need["what"], string> = { a3: "a3", address: "next address" };
const plural = (n: number) => `${n} bubble${n === 1 ? "" : "s"}`;

function drawing(c: Chart, state: State, g: Layout): string {
  const x = (cycle: number) => g.left + (cycle - 1) * g.cell;
  const y = (row: number) => g.top + row * g.row;
  const height = y(4) + g.h + 6;
  const out: string[] = [];
  // Drawn last, with a rim of paper, so an arrow passes behind a name.
  const names: string[] = [];
  const last = c.rows[4].at.at(-1)!;
  for (let k = 1; k <= Math.min(COLS, Math.max(last, 13)); k++) {
    // On a phone the numbers would run together.
    if (g.above && k % 2 === 0) continue;
    out.push(`<text class="rw-cycle" x="${x(k) + g.cell / 2}" y="${g.above ? 9 : 11}">${k}</text>`);
  }
  c.rows.forEach((r, i) => {
    const moves = r.text.startsWith("addi");
    const name = (rim: string) => `<text class="rw-ins${moves ? " rw-moves" : ""}${rim}" x="${g.above ? g.left : 0}" y="${g.above ? y(i) - 9 : y(i) + g.h / 2 + 4}">${esc(r.text)}</text>`;
    names.push(g.above ? name(" rw-rim") : "", name(""));
    const why = c.needs.find((n) => n.to === i && n.bubbles > 0);
    const hatch = (from: number, to: number, cls: string) => {
      if (to > from) out.push(`<rect class="rw-wait ${cls}" x="${x(from) + 1}" y="${y(i)}" width="${(to - from) * g.cell - 2}" height="${g.h}" rx="2"/>`);
    };
    r.at.forEach((t, s) => {
      const end = r.at[s + 1] ?? t + 1;
      out.push(`<rect class="rw-cell" x="${x(t) + 1}" y="${y(i)}" width="${g.cell - 2}" height="${g.h}" rx="2"/><text class="rw-stage" x="${x(t) + g.cell / 2}" y="${y(i) + g.h / 2 + 4}">${stageName(s, state.front, state.mem)}</text>`);
      hatch(t + 1, end, why?.what === "a3" && s === state.front - 1 ? "rw-data" : "rw-held");
    });
    if (why?.what === "address") hatch(why.wanted, why.ready, "rw-address");
    if (why) out.push(`<text class="rw-count rw-${why.what === "address" ? "address" : "data"}" x="${x(r.at.at(-1)! + 1) + 5}" y="${y(i) + g.h / 2 + 4}">${plural(why.bubbles)}</text>`);
  });
  for (const n of c.needs) {
    const cls = n.what === "address" ? "rw-address" : "rw-data";
    const use = n.what === "address" ? c.rows[n.to].at[0] : c.rows[n.to].at[state.front];
    const x1 = x(n.ready);
    const x2 = x(use);
    const y1 = y(n.from) + g.h;
    const y2 = y(n.to) - 1;
    out.push(`<path class="rw-arrow ${cls}" d="M${x1} ${y1 - 4}V${y2 - 9}L${x2} ${y2 - 5}" /><path class="rw-head ${cls}" d="M${x2 - 4} ${y2 - 6}h8l-4 6z"/><circle class="rw-dot ${cls}" cx="${x1}" cy="${y1 - 4}" r="2.6"/>`);
    out.push(`<text class="rw-label ${cls}" x="${x1 + 6}" y="${y1 + (g.above ? 12 : 11)}">${LABEL[n.what]}</text>`);
  }
  return `<svg class="rw-${g.name}" viewBox="0 0 ${g.width} ${height}" role="img" aria-label="${esc(readout(c))}">
<defs><pattern id="rw-hatch-${g.name}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" stroke="currentColor" stroke-width="1.6"/></pattern></defs>
${out.join("")}${names.join("")}</svg>`;
}

export function readout(c: Chart): string {
  const load = need(c, "a3").bubbles;
  const branch = need(c, "address").bubbles;
  return `${c.cycles} cycles per iteration: 4 instructions, ${load === 0 ? "no bubble" : plural(load)} after the load, ${branch} after the branch.`;
}

export const draw = (state: State): string => {
  const c = chart(state);
  return drawing(c, state, WIDE) + drawing(c, state, PHONE);
};

const PLACES = ["above the load", "between", "below the add"];

function choice(name: string, label: string, options: [string, string][], now: string): string {
  return `<fieldset disabled><legend>${label}</legend>${options
    .map(([value, text]) => `<label><input type="radio" name="${name}" value="${value}"${value === now ? " checked" : ""}><span>${text}</span></label>`)
    .join("")}</fieldset>`;
}

export function render(): string {
  const nums = (xs: number[]) => xs.map((n) => [String(n), String(n)] as [string, string]);
  return `<form class="rw-controls">${choice("place", "Put <code>addi</code>", PLACES.map((p, i) => [String(i), p]), String(OPENING.place))}
${choice("front", "Cycles from fetch to decode", nums(FRONTS), String(OPENING.front))}${choice("mem", "Cycles in memory", nums(MEMS), String(OPENING.mem))}</form>
<div data-part="chart">${draw(OPENING)}</div>
<p class="rw-readout" data-part="readout" aria-live="polite">${readout(chart(OPENING))}</p>
<p class="rw-key">F fetch, D decode and read registers, X execute, M memory, W write back. <span class="rw-waiting"><span class="rw-swatch"></span> waiting</span></p>`;
}
