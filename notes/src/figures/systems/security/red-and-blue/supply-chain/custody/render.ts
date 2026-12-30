// Five points across, five checks down; each bar is the range in which a check detects a change.
import { CHECKS, HEADS, PLACES, STORY, notices, type Place } from "./model.ts";

export const START: Place = "build";

const col = (p: Place): number => PLACES.indexOf(p) + 1;

export const rows = (now: Place): string => CHECKS.map((c) => {
  const hit = notices(c, now);
  return `<li class="${hit ? "hit" : "miss"}"><span class="name">${c.name}<small>${c.asks}</small></span>
<span class="track" aria-hidden="true"><i class="band" style="grid-column:${col(now)}"></i><i class="bar" style="grid-column:${col(c.from)} / ${col(c.to) + 1}"></i>${hit ? `<i class="mark" style="grid-column:${col(now)}"><i></i></i>` : ""}</span>
<b>${hit ? "detects" : "misses"}</b></li>`;
}).join("");

export function render(id: string): string {
  const heads = PLACES.map((p) => `<label><input type="radio" name="${id}-place" value="${p}"${p === START ? " checked" : ""} disabled><span>${HEADS[p]}</span></label>`).join("");
  return `<fieldset><legend>Where the file is changed</legend><div class="heads">${heads}</div></fieldset>
<ul data-part="rows">${rows(START)}</ul>
<p class="ends" aria-hidden="true"><span><i>project</i><i>user’s machine</i></span></p>
<p class="covers">Bar: the points at which the check detects a change. Shaded column: the selected point.</p>
<p class="story" data-part="story" aria-live="polite">${STORY[START]}</p>`;
}
