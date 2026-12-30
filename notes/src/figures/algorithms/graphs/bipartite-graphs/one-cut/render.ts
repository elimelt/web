// Markup of the "cut one edge" figure: the drawing, what it shows in words,
// and a list of the cuts that failed with a cycle that each one left.

import { EDGES, VERTICES, edgesOf, cycleOf, paint, written, type Painting } from "./model.ts";

const AT: Record<string, [number, number]> = {
  a: [112, 104], b: [316, 236], c: [214, 30], d: [66, 34], e: [34, 206], f: [196, 160], g: [156, 306], h: [190, 232], i: [326, 92],
};
/** Where the word "start" goes, clear of the lines. */
const WORD: Record<string, [number, number, string]> = {
  a: [6, 33, "start"], b: [0, 34, "middle"], c: [20, -4, "start"], d: [-1, 34, "end"], e: [-8, 34, "middle"], f: [0, -20, "middle"], g: [20, 14, "start"], h: [-2, 32, "middle"], i: [2, -22, "middle"],
};
const spell = (l: string): string => `${l[0]}–${l[1]}`;

export function drawing(p: Painting): string {
  const cycle = p.clash.length ? cycleOf(p, p.clash[0]) : [];
  const onCycle = new Set(edgesOf(cycle));
  const lines = EDGES.map((l) => {
    const [[x1, y1], [x2, y2]] = [AT[l[0]], AT[l[1]]];
    const cut = l === p.cut;
    const clash = p.clash.includes(l);
    const at = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
    const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const says = cut ? "removed. Press to put it back" : `${clash ? "joins equal colors" : "joins different colors"}. Press to remove`;
    return `<g class="oc-line${cut ? " oc-cut" : ""}${clash ? " oc-clash" : ""}" data-l="${l}" role="button" aria-pressed="${cut}" aria-label="Edge ${spell(l)}, ${says}">
<line class="oc-hit" ${at}/>${onCycle.has(l) ? `<line class="oc-band" ${at}/>` : ""}<line class="oc-ink" ${at}/>${
      clash ? `<circle class="oc-badge" cx="${mx}" cy="${my}" r="8.5"/><path class="oc-equal" d="M${mx - 4} ${my - 2.2}h8M${mx - 4} ${my + 2.2}h8"/>` : ""
    }</g>`;
  }).join("");
  const dots = VERTICES.map((v) => {
    const [x, y] = AT[v];
    const side = p.side[v];
    const start = v === p.start;
    const [dx, dy, anchor] = WORD[v];
    const shape = (name: string) => (side ? `<rect class="${name}" x="${x - 13}" y="${y - 13}" width="26" height="26" rx="3"/>` : `<circle class="${name}" cx="${x}" cy="${y}" r="14.5"/>`);
    return `<g class="oc-vertex oc-side${side}" data-v="${v}" style="--step:${p.step[v]}" role="button" aria-pressed="${start}" aria-label="Vertex ${v}, ${side ? "orange" : "blue"}. ${start ? "The coloring starts here" : "Press to start the coloring here"}">
<circle class="oc-hit" cx="${x}" cy="${y}" r="21"/>${shape("oc-bare")}${shape("oc-dot")}<text class="oc-name" x="${x}" y="${y + 5}">${v}</text>${start ? `<text class="oc-start" x="${x + dx}" y="${y + dy}" text-anchor="${anchor}">start</text>` : ""}</g>`;
  }).join("");
  return `<svg viewBox="0 0 360 336" role="group" aria-label="Nine vertices and twelve edges">${lines}${dots}</svg>`;
}

const list = (ls: string[]): string => ls.map((l) => `<b>${spell(l)}</b>`).join(ls.length > 2 ? ", " : " and ").replace(/, (?=[^,]*$)/, " and ");

export function statusHtml(p: Painting): string {
  const n = p.clash.length;
  if (!n) return `<span class="oc-done">Without <b>${spell(p.cut!)}</b>, no edge joins equal colors, and the graph is bipartite.</span>`;
  const which = `${list(p.clash)} ${n > 1 ? "join" : "joins"} equal colors`;
  return p.cut ? `Without <b>${spell(p.cut)}</b>, ${which.replace(" join", " still join")}.` : `Colored from <b>${p.start}</b>: ${which}. The band marks the odd cycle ${route(p)}.`;
}

/** The odd cycle that the first clash closes. */
const route = (p: Painting): string => written(cycleOf(p, p.clash[0])).join("–");

/** One failed cut: the line, and the cycle that was still there. */
export const triedHtml = (p: Painting): string => {
  const cycle = written(cycleOf(p, p.clash[0]));
  return `<li><b>${spell(p.cut!)}</b><span>${cycle.join("–")}</span><i>${cycle.length - 1} edges</i></li>`;
};

export function render(): string {
  const p = paint("a");
  return `<div class="oc-draw" data-part="draw">${drawing(p)}</div>
<div class="oc-words"><p class="oc-status" data-part="status" aria-live="polite">${statusHtml(p)}</p>
<div class="oc-tried" data-part="tried" hidden><p>Edges removed, and an odd cycle that remained</p><ol data-part="list"></ol></div></div>`;
}
