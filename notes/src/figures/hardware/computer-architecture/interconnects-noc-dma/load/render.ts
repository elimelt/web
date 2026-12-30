// Figure 1: how many flits each link carries when every tile moves one line.
import { arrows, die } from "../die/draw.ts";
import { PLACES, loads, type Loads, type Traffic } from "../die/model.ts";

/** The gauge ends here, whatever is drawn. */
const FULL = 100;
const pc = (n: number): string => `${Math.min(100, (n / FULL) * 100).toFixed(2)}%`;

export function gauge(l: Loads): string {
  const link = l.most > l.port;
  return `<p class="nl-row"><b>${Math.round(l.most)} flits</b>Busiest link</p><i class="nl-bar" style="width:${pc(l.most)}"></i>
<p class="nl-row"><b>${Math.round(l.port)} flits</b>A controller’s port</p><i class="nl-bar nl-port" style="width:${pc(l.port)}"></i>
<p class="nl-sum">The ${link ? "link" : "port"} is the bottleneck. Moving one line per tile takes at least <b>${Math.round(Math.max(l.most, l.port))} cycles</b>.</p>`;
}

export const title = (l: Loads): string => `Eight by eight tiles with eight memory controllers. The busiest link carries ${Math.round(l.most)} flits.`;

/** "row turned": a placement, then "turned" and "write" where they apply. */
export function parse(state: string): { place: number[]; how: Traffic } {
  const [place, ...how] = state.split(" ");
  return { place: PLACES[place], how: { turned: how.includes("turned"), write: how.includes("write") } };
}

export function render(state = "row"): string {
  const { place: start, how } = parse(state);
  const l = loads(start, how);
  return `${die(start, arrows(l), title(l))}
<div class="nd-side">
<p class="nd-key"><i class="nd-request"></i>requests <i class="nd-reply nl-gap"></i>replies<br>Drag a controller, <b class="nl-m">M</b>, to another tile.</p>
<div data-part="gauge" aria-live="polite">${gauge(l)}</div>
<label><input type="checkbox" name="turned"${how.turned ? " checked" : ""} disabled> Replies go along the column first</label>
<label><input type="checkbox" name="write"${how.write ? " checked" : ""} disabled> Write lines instead of reading them</label>
</div>`;
}
