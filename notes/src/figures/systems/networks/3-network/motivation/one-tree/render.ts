// Markup: the map with one tree on it, and the two neighbours it treats worst.

import { count, esc } from "#lib/format.ts";
import { KM, LINKS, NAMES, tree } from "./model.ts";

// Placed by hand on 350 by 192, close to the real map, each name where no link runs.
const XY: [number, number][] = [[34, 24], [26, 96], [48, 150], [114, 92], [170, 92], [168, 166], [236, 152], [224, 96], [214, 40], [292, 108], [314, 48]];
const NAME: [number, number, string][] = [[46, 18, "start"], [35, 88, "start"], [48, 171, "middle"], [114, 113, "middle"], [170, 78, "middle"], [168, 186, "middle"], [236, 172, "middle"], [234, 93, "start"], [214, 26, "middle"], [291, 127, "start"], [334, 32, "end"]];

export const OPENING = 10;

export function map(root: number): string {
  const { dark, worst } = tree(root);
  const on = (a: number, b: number): boolean => worst.path.some((v, i) => (v === a && worst.path[i + 1] === b) || (v === b && worst.path[i + 1] === a));
  const links = LINKS.map(([a, b], i) => {
    const cls = i === worst.link ? "ot-cut" : dark.includes(i) ? "ot-dark" : on(a, b) ? "ot-way" : "ot-tree";
    return `<line class="${cls}" x1="${XY[a][0]}" y1="${XY[a][1]}" x2="${XY[b][0]}" y2="${XY[b][1]}"/>`;
  }).join("");
  const ends = LINKS[worst.link];
  const cities = NAMES.map((n, v) => {
    const [x, y] = XY[v];
    const [nx, ny, anchor] = NAME[v];
    const cls = ["ot-city", v === root ? "ot-root" : "", ends.includes(v) ? "ot-end" : ""].filter(Boolean).join(" ");
    return `<g class="${cls}" data-city="${v}"><circle class="ot-hit" cx="${x}" cy="${y}" r="16"/><circle cx="${x}" cy="${y}" r="${v === root ? 9 : 5.5}"/><text x="${nx}" y="${ny}" text-anchor="${anchor}">${n}${v === root ? ", root" : ""}</text></g>`;
  }).join("");
  return `<svg class="ot-map" viewBox="0 0 356 192" role="img" aria-label="${esc(say(root).replace(/<[^>]+>/g, ""))}">${links}${cities}</svg>`;
}

export function say(root: number): string {
  const { worst } = tree(root);
  const [a, b] = [worst.path[0], worst.path.at(-1)!].map((v) => NAMES[v]);
  const by = worst.path.slice(1, -1).map((v) => NAMES[v]);
  const names = by.length > 1 ? `${by.slice(0, -1).join(", ")} and ${by.at(-1)}` : by[0];
  const far = worst.km / KM[worst.link];
  const times = far < 10 ? far.toFixed(1) : String(Math.round(far));
  return `Worst off are ${a} and ${b}, ${count(Math.round(KM[worst.link]))} km apart. A frame between them travels <b>${count(Math.round(worst.km))} km</b>, ${times} times as far, by ${names}.`;
}

export function render(): string {
  const options = NAMES.map((n, v) => `<option value="${v}"${v === OPENING ? " selected" : ""}>${n}</option>`).join("");
  return `<div data-part="map">${map(OPENING)}</div>
<p class="ot-key"><span class="ot-k-tree">in the tree</span><span class="ot-k-dark">idle</span><span class="ot-k-way">the detour</span></p>
<p class="ot-say" data-part="say" aria-live="polite">${say(OPENING)}</p>
<label class="ot-pick">Root of the tree <select name="root" disabled>${options}</select></label>`;
}
