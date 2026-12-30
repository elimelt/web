import { arrivals, finish, START, WAYS, type Way } from "./model.ts";

const SPAN = 260;
const pct = (ms: number) => ((ms / SPAN) * 100).toFixed(2);

export function plotHtml(way: Way): string {
  const rows = arrivals(way)
    .map((pieces, r) => {
      const [from, to] = [pieces[0][0], pieces.at(-1)![1]];
      const inner = pieces.length <= 16 && way.topology === "chain" ? pieces.map(([a, b]) => `<i style="left:${pct(a)}%;right:${pct(SPAN - b)}%"></i>`).join("") : `<i class="pc-many" style="left:${pct(from)}%;right:${pct(SPAN - to)}%"></i>`;
      return `<div class="pc-row"><span>${["1st", "2nd", "3rd"][r]} replica</span><div class="pc-track">${inner}</div></div>`;
    })
    .join("");
  const ticks = [0, 80, 160, 240].map((t) => `<span style="left:${pct(t)}%">${t}</span>`).join("");
  return `${rows}<div class="pc-row pc-axis"><span>milliseconds</span><div class="pc-track">${ticks}</div></div>
<p class="pc-says">All three replicas have the megabyte after ${Math.round(finish(way))} ms.</p>`;
}

export function render(): string {
  const options = WAYS.map((w) => `<label><input type="radio" name="pc-way" value="${w.key}"${w.key === START ? " checked" : ""} disabled> ${w.label}</label>`).join("");
  return `<fieldset><legend>Each replica passes the megabyte on</legend>${options}</fieldset>
<div data-part="plot" aria-live="polite">${plotHtml(WAYS.find((w) => w.key === START)!)}</div>`;
}
