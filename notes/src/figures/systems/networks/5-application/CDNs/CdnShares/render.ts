// Six columns, one for each number of edges: who answers the requests.

import { count } from "#lib/format.ts";
import { PLACES, RATES, REGIONS, shares, type Shares } from "./model.ts";

export const START = { perDay: 100, regional: false };
const percent = (x: number) => `${Math.round(100 * x)}%`;

function column(places: number, s: Shares): string {
  let top = 0;
  const part = (by: keyof Shares) => {
    const h = 100 * s[by];
    const start = top;
    top += h;
    // A label needs room. The one for the origin always shows, above the column.
    return h < 0.05 ? "" : `<i class="cs-part cs-${by}" style="top:${start.toFixed(2)}%;height:${h.toFixed(2)}%">${h >= 11 && by !== "origin" ? `<b>${percent(s[by])}</b>` : ""}</i>`;
  };
  const text = `${count(places)} ${places === 1 ? "edge" : "edges"}: ${percent(s.edge)} answered by an edge${s.region ? `, ${percent(s.region)} by a regional cache` : ""}, ${percent(s.origin)} by the origin`;
  return `<li class="cs-column"><span class="cs-top" aria-hidden="true">${s.origin < 0.01 ? "&lt;1%" : percent(s.origin)}</span><span class="cs-bar" role="img" aria-label="${text}">${part("origin")}${part("region")}${part("edge")}</span><span class="cs-places" aria-hidden="true">${count(places)}</span></li>`;
}

export const columnsHtml = (perDay: number, regional: boolean): string => PLACES.map((p) => column(p, shares(perDay, p, regional))).join("");

export function render({ perDay, regional } = START): string {
  return `<ol class="cs-columns" data-part="columns">${columnsHtml(perDay, regional)}</ol>
<p class="cs-axis">number of edges, each with its own copies</p>
<p class="cs-legend">sent by <span class="cs-k cs-origin">the origin</span> <span class="cs-k cs-edge">an edge</span> <span class="cs-k cs-region" data-part="region-key"${regional ? "" : " hidden"}>a regional cache</span></p>
<label class="cs-slide"><span>The file is asked for <output data-part="rate">${count(perDay)}</output> times a day, worldwide</span><input type="range" name="cs-rate" min="0" max="${RATES.length - 1}" step="1" value="${RATES.indexOf(perDay)}" disabled></label>
<label class="cs-tick"><input type="checkbox" name="cs-regional"${regional ? " checked" : ""} disabled> An edge without a copy asks one of ${REGIONS} regional caches first</label>`;
}
