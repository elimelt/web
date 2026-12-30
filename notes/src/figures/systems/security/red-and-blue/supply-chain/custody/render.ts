// Five places across, five checks down; each bar is the stretch between the two places that a check compares.
import { CHECKS, HEADS, PLACES, STORY, notices, type Place } from "./model.ts";

export const START: Place = "build";

const col = (p: Place): number => PLACES.indexOf(p) + 1;

export const rows = (now: Place): string => CHECKS.map((c) => {
  const hit = notices(c, now);
  return `<li class="${hit ? "hit" : "miss"}"><span class="name">${c.name}<small>${c.asks}</small></span>
<span class="track" aria-hidden="true"><i class="band" style="grid-column:${col(now)}"></i><i class="bar" style="grid-column:${col(c.from)} / ${col(c.to) + 1}"></i>${hit ? `<i class="mark" style="grid-column:${col(now)}"><i></i></i>` : ""}</span>
<b>${hit ? "notices" : "misses it"}</b></li>`;
}).join("");

export function render(id: string): string {
  const heads = PLACES.map((p) => `<label><input type="radio" name="${id}-place" value="${p}"${p === START ? " checked" : ""} disabled><span>${HEADS[p]}</span></label>`).join("");
  return `<fieldset><legend>Something is changed on its way to your machine …</legend><div class="heads">${heads}</div></fieldset>
<ul data-part="rows">${rows(START)}</ul>
<p class="ends" aria-hidden="true"><span><i>the project</i><i>your machine</i></span></p>
<p class="covers">A bar is the part of the way that a check covers.</p>
<p class="story" data-part="story" aria-live="polite">${STORY[START]}</p>`;
}
