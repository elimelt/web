// Figure 2: the same die, followed from link to link instead of counted.
import { LETTERS, die, name, ringSvg } from "../die/draw.ts";
import { PLACES, loads, ring, type Ring } from "../die/model.ts";

const WAY = ["→", "↓", "←", "↑"];

export function said(r: Ring | null, separate: boolean, most: number): string {
  const load = `<p class="nr-load">Busiest link: ${Math.round(most)} flits.</p>`;
  if (!r) return `<p class="nr-verdict"><b class="nr-fine">No ring.</b> Packets can wait in a chain (the longest is grey), but the last one can always move.</p>${load}`;
  const rows = r.corners
    .map((c, i) => `<li class="nr-${c.kind}"><b>${LETTERS[i]}</b> ${c.kind}: has ${WAY[c.holds & 3]}, waits for ${WAY[c.waits & 3]}</li>`)
    .join("");
  const verdict = separate
    ? `<b class="nr-fine">No ring.</b> At every corner the packet ahead is of the other kind and uses another buffer.`
    : `<b class="nr-bad">A ring of ${r.links.length} links.</b> Each packet waits for a buffer that the next one holds.`;
  return `<p class="nr-verdict">${verdict}</p><ol class="nr-list">${rows}</ol>${load}`;
}

export const title = (r: Ring | null, separate: boolean): string =>
  !r ? "The die, with no ring of links that can wait for each other." : separate ? `The four turns around ${name(r.links[0] >> 2)}, requests and replies in separate virtual channels.` : `A ring of ${r.links.length} links that wait for each other, starting at ${name(r.links[0] >> 2)}.`;

export function render(start = PLACES.edges): string {
  const r = ring(start)!;
  return `${die(start, ringSvg(r, false), title(r, false))}
<div class="nd-side">
<div data-part="said" aria-live="polite">${said(r, false, loads(start, { turned: true }).most)}</div>
<label><input type="checkbox" name="separate" disabled> Separate buffers for replies</label>
</div>`;
}
