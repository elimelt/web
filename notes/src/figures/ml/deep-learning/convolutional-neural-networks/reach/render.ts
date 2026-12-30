// Markup for the reach figure: the stack as a list, the patch of the image that
// one value at the top can see, shaded by paths.

import { heat } from "../pixels.ts";
import { KINDS, layers, OPENING, reach, recurrence } from "./model.ts";

/** Side of the piece of image that is drawn, always the same. */
const VIEW = 25;

export function patch(kinds: string[]): string {
  const { line, side } = reach(layers(kinds));
  const from = Math.floor((VIEW - side) / 2);
  const values = new Float32Array(VIEW * VIEW);
  const top = Math.max(...line) ** 2;
  let holes = "";
  line.forEach((a, y) =>
    line.forEach((b, x) => {
      const [py, px] = [from + y, from + x];
      if (py < 0 || py >= VIEW || px < 0 || px >= VIEW) return;
      if (a * b) values[py * VIEW + px] = Math.max(a * b, top / 3.5);
      else holes += `M${px + 0.5} ${py + 0.5}h0`;
    }),
  );
  const lines = Array.from({ length: VIEW - 1 }, (_, i) => `M${i + 1} 0V${VIEW}M0 ${i + 1}H${VIEW}`).join("");
  return `<svg viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="The receptive field of one value, shaded by how many paths lead from each pixel to it">${heat(values, VIEW, top)}<path class="cr-grid" d="${lines}"/><path class="cr-hole" d="${holes}"/><rect class="cr-box" x="${from}" y="${from}" width="${side}" height="${side}"/></svg>`;
}

export const sizes = (kinds: string[]): string[] => {
  let done = 0;
  const steps = recurrence(layers(kinds));
  return kinds.map((k) => (KINDS[k].layer ? `${steps[done].r} × ${steps[done++].r}` : ""));
};

export function readout(kinds: string[]): string {
  const { side, reached } = reach(layers(kinds));
  const all = side * side;
  const cut = side > VIEW ? " It is wider than the picture." : "";
  if (reached === all) return `One value reads ${side} × ${side} pixels.${cut}`;
  return `One value spans ${side} × ${side} pixels and reads ${reached.toLocaleString("en-US")} of those ${all.toLocaleString("en-US")}.${cut}`;
}

export function render(): string {
  const said = sizes(OPENING);
  const rows = OPENING.map((kind, i) => {
    const options = Object.entries(KINDS)
      .map(([id, k]) => `<option value="${id}"${id === kind ? " selected" : ""}>${k.name}</option>`)
      .join("");
    return `<li><label><span>Layer ${i + 1}</span><select name="layer-${i}" autocomplete="off" disabled>${options}</select></label><output name="size-${i}">${said[i]}</output></li>`;
  });
  return `<div class="cr-view" data-part="view">${patch(OPENING)}</div>
<div class="cr-list"><p class="cr-head"><span>Layers, first one first</span><span>spans</span></p><ol>${rows.join("")}</ol>
<p class="cr-say" data-part="say" aria-live="polite">${readout(OPENING)}</p>
<p class="cr-key"><i class="cr-many"></i> many paths <i class="cr-few"></i> few <i class="cr-none"></i> none</p></div>`;
}
