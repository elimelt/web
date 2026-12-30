// The whole range of hashes as three strips, for 1, 8 and 64 points per
// server; what the new server takes over is filled.

import { esc } from "#lib/format.ts";
import { OLD, ROWS, join, type Join } from "./model.ts";

const W = 1000;

function strip(j: Join): string {
  // With hundreds of cuts the ticks would merge into a grey block.
  const ticks = j.points > 8 ? "" : j.cuts.map((c) => `<path d="M${(c * W).toFixed(1)} 0V30"/>`).join("");
  const taken = j.taken.map((p) => `<rect x="${(p.at * W).toFixed(2)}" width="${(p.size * W).toFixed(2)}" height="30"/>`).join("");
  return `<svg viewBox="0 0 ${W} 30" preserveAspectRatio="none" aria-hidden="true"><g class="sn-taken">${taken}</g><g class="sn-ticks">${ticks}</g></svg>`;
}

export function rowsHtml(name: string): string {
  return ROWS.map((points) => {
    const j = join(OLD, name, points);
    const fair = j.share * (OLD.length + 1);
    return `<div class="sn-row"><p><span><b>${points}</b> ${points === 1 ? "point" : "points"} each</span><span><b>${fair.toFixed(2)}×</b> an even share, from <b>${j.donors}</b> ${j.donors === 1 ? "server" : "servers"}</span></p>${strip(j)}</div>`;
  }).join("");
}

export function noteHtml(name: string): string {
  return name === "" ? "Enter a name." : OLD.includes(name) ? `${esc(name)} is already in the cluster.` : "";
}

export function render(): string {
  return `<p class="sn-join"><span>cache-1 to cache-8 are joined by</span> <input name="name" value="cache-9" maxlength="40" size="14" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Name of the new server" disabled> <span class="sn-note" data-part="note" aria-live="polite"></span></p>
<div data-part="rows">${rowsHtml("cache-9")}</div>
<p class="sn-key">Each strip is the range of hashes from 0 to 2³², cut at the old servers' points (too many to draw in the last). <span class="sn-swatch">taken over by the new server</span></p>`;
}
