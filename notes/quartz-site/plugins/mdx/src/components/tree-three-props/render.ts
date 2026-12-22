// The two-out-of-three figure at build time: six vertices on a circle, every
// possible edge drawn as a chord the reader can switch on or off, three lamps
// for the three tree properties, and a table counting the lamp patterns over
// all 2^15 graphs on these vertices. The browser redraws the same markup from
// the same functions.

import { esc } from "../../shared/format";
import { analyze, EDGES, EXAMPLE, has, leafFormula, N, NAMES, pattern, patternTotals, type Analysis } from "./model";

export interface Props {}

const C = 150;
const R = 112;
const VR = 15;
export const pos = (v: number): [number, number] => {
  const a = -Math.PI / 2 + (2 * Math.PI * v) / N;
  return [C + R * Math.cos(a), C + R * Math.sin(a)];
};
const f = (x: number) => x.toFixed(1);
const name = (v: number) => NAMES[v];

export function svg(mask: number, focus: number, live: boolean): string {
  const a = analyze(mask);
  const onCycle = new Set<string>();
  a.cycle.forEach((u, i) => {
    const w = a.cycle[(i + 1) % a.cycle.length];
    onCycle.add(`${Math.min(u, w)}-${Math.max(u, w)}`);
  });
  const edges = EDGES.map(([u, v], k) => {
    const [x1, y1] = pos(u);
    const [x2, y2] = pos(v);
    const on = has(mask, k);
    const cls = ["ttp-edge", on ? "ttp-on" : "ttp-off", onCycle.has(`${u}-${v}`) ? "ttp-cyc" : ""].filter(Boolean).join(" ");
    const label = `Edge ${name(u)}–${name(v)}`;
    const attrs = live ? `tabindex="${k === focus ? 0 : -1}"` : `tabindex="-1" aria-disabled="true"`;
    const d = `x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"`;
    return { on, html: `<g class="${cls}" data-e="${k}" role="checkbox" aria-checked="${on}" aria-label="${label}" ${attrs}><line class="ttp-hit" ${d}/><line class="ttp-line" ${d}/></g>` };
  });
  // Absent chords first, so present edges sit on top and take the click where they cross.
  const lines = [...edges.filter((e) => !e.on), ...edges.filter((e) => e.on)].map((e) => e.html).join("");
  const leaves = new Set(a.leaves);
  const verts = Array.from({ length: N }, (_, v) => {
    const [x, y] = pos(v);
    const comp = a.connected ? "" : ` ttp-c${a.comp[v] % 6}`;
    const leaf = a.tree && leaves.has(v) ? " ttp-leaf" : "";
    return `<g class="ttp-v${comp}${leaf}"><circle cx="${f(x)}" cy="${f(y)}" r="${VR}"/><text x="${f(x)}" y="${f(y + 5)}" text-anchor="middle">${name(v)}</text></g>`;
  }).join("");
  return `<svg class="ttp-svg" viewBox="0 0 300 300" role="group" aria-label="Six vertices; each chord is an edge that can be switched on or off">${lines}${verts}</svg>`;
}

const comma = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function evidence(a: Analysis): string[] {
  const out: string[] = [];
  if (!a.connected) {
    const groups: string[] = [];
    for (let c = 0; c < a.components; c++) groups.push(`{${a.comp.map((x, v) => (x === c ? name(v) : "")).join("")}}`);
    out.push(`${a.components} components: ${comma(groups)}.`);
  }
  if (!a.acyclic) out.push(`Cycle ${[...a.cycle, a.cycle[0]].map(name).join("–")}.`);
  if (!a.edgeCount) out.push(`m = ${a.m}, but n − 1 = ${N - 1}.`);
  return out;
}

function lamp(on: boolean, label: string, key: string): string {
  return `<li class="ttp-lamp${on ? " ttp-lit" : ""}" data-lamp="${key}"><span class="ttp-bulb" aria-hidden="true"></span>${label}<span class="ttp-sr">${on ? ": yes" : ": no"}</span></li>`;
}

function leafLine(a: Analysis): string {
  if (!a.tree) return `Not a tree, so the leaf formula L = 2 + Σ(deg − 2) does not apply.`;
  const { terms, value } = leafFormula(a);
  const sum = terms.length ? terms.map((t) => `(${t + 2} − 2)`).join(" + ") : "0";
  return `Leaves ${comma(a.leaves.map(name))}: L = ${a.leaves.length} = 2 + ${sum} = ${value}.`;
}

const dots = (p: number) =>
  [4, 2, 1].map((bit) => `<span class="ttp-dot${p & bit ? " ttp-dot-on" : ""}" aria-hidden="true"></span>`).join("");
const patternName = (p: number) =>
  [p & 4 ? "connected" : "not connected", p & 2 ? "acyclic" : "cyclic", p & 1 ? "n − 1 edges" : "not n − 1 edges"].join(", ");

let totalsCache: number[] | null = null;
const totals = () => (totalsCache ??= patternTotals());

export function panel(mask: number, seen: number[]): string {
  const a = analyze(mask);
  const p = pattern(a);
  const ev = evidence(a);
  const rows = [7, 4, 2, 1, 0, 6, 5, 3]
    .map((q) => {
      const two = q === 6 || q === 5 || q === 3;
      return `<tr class="${q === p ? "ttp-now" : ""}${two ? " ttp-two" : ""}"><td><span class="ttp-dots" title="${patternName(q)}">${dots(q)}</span><span class="ttp-sr">${patternName(q)}</span></td><td>${totals()[q].toLocaleString("en-US")}</td><td>${seen[q]}</td></tr>`;
    })
    .join("");
  return (
    `<ul class="ttp-lamps">${lamp(a.connected, "connected", "c")}${lamp(a.acyclic, "acyclic", "a")}${lamp(a.edgeCount, `m = n − 1 <span class="ttp-m">(m = ${a.m})</span>`, "m")}</ul>` +
    `<p class="ttp-why" aria-live="polite">${esc(ev.length ? ev.join(" ") : "All three hold: a tree.")}</p>` +
    `<p class="ttp-leaf-line">${esc(leafLine(a))}</p>` +
    `<table class="ttp-table"><thead><tr><th>lamps</th><th>graphs of 32,768</th><th>you made</th></tr></thead><tbody>${rows}</tbody></table>`
  );
}

export function render(_props: Props = {}): string {
  const seen = new Array(8).fill(0);
  seen[pattern(analyze(EXAMPLE))] = 1;
  return (
    `<figure class="ttp" data-mask="${EXAMPLE}">` +
    `<div class="ttp-body"><div class="ttp-plot" data-part="plot">${svg(EXAMPLE, 0, false)}</div>` +
    `<div class="ttp-panel" data-part="panel">${panel(EXAMPLE, seen)}</div></div>` +
    `<div class="ttp-buttons"><button type="button" name="clear" disabled>Remove all edges</button><button type="button" name="example" disabled>Back to the example tree</button></div>` +
    `<figcaption>Click a chord, or move along the chords with the arrow keys and press Space, to add or remove that edge. The lamps report the three properties; the table counts every graph on these six labelled vertices by its lamps, and the graphs you have built. The rows with exactly two lamps lit are empty.</figcaption>` +
    `</figure>`
  );
}
