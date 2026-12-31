// Markup: the map with its link costs and the tree so far, and beside it one
// row per router on a common cost axis.
import { R, XY, nameSvg } from "../two-maps/geometry.ts";
import { COSTS, LINKS, NAMES, sweep, type Step } from "./model.ts";

export interface State {
  source: number;
  /** Routers made final. */
  k: number;
}
export const OPENING: State = { source: 2, k: 10 };
/** The right end of the axis: more than any cost from any city, ever. */
const MAX = 520;
const pc = (cost: number): string => `${((100 * cost) / MAX).toFixed(2)}%`;

/** Where a cost label sits by default, and the few that would be crossed there. */
const NUDGE: Record<number, [number, number]> = { 0: [-12, 0], 1: [11, -5], 2: [12, 2], 3: [0, 9], 9: [11, 9], 13: [13, 5], 5: [0, -8], 7: [0, -8], 12: [0, -8], 10: [12, 3], 11: [-10, 2], 6: [11, 0], 4: [0, 8], 8: [0, 8] };

function map(step: Step): string {
  const isFinal = (v: number) => step.final.includes(v);
  const links = LINKS.map(([a, b], i) => {
    const tree = step.best[a]?.before === b || step.best[b]?.before === a;
    const firm = tree && isFinal(a) && isFinal(b);
    const [x1, y1] = XY[a];
    const [x2, y2] = XY[b];
    const [dx, dy] = NUDGE[i] ?? [0, -4];
    return `<line class="${firm ? "rs-firm" : tree ? "rs-maybe" : "rs-wire"}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text class="rs-link" x="${(x1 + x2) / 2 + dx}" y="${(y1 + y2) / 2 + dy + 3}">${COSTS[i]}</text>`;
  });
  const routers = XY.map(([x, y], v) => {
    const cls = isFinal(v) ? "rs-final" : step.best[v] ? "rs-open" : "rs-unseen";
    return `<g class="${cls}"><circle cx="${x}" cy="${y}" r="${R - 4}"/>${nameSvg(v, NAMES[v], "rs-name")}</g>`;
  });
  return `<svg viewBox="0 0 320 192" role="img" aria-label="Map with link costs; thick links lead to final routers">${links.join("")}${routers.join("")}</svg>`;
}

function rows(steps: Step[], k: number): string {
  const step = steps[k - 1];
  const now = step.best[step.router]!.cost;
  const order = steps[steps.length - 1].final;
  return order
    .map((v) => {
      const e = step.best[v];
      const isFinal = step.final.includes(v);
      const moved = step.offers.find((o) => o.to === v && o.old !== null && o.cost < o.old);
      let mark = "";
      if (e) {
        const how = e.first === null ? "" : ` <span>${e.first === v ? "direct" : `via ${NAMES[e.first]}`}</span>`;
        const left = e.cost > MAX * 0.55;
        // On the left it ends before the line of the cost reached, if the dot is just past that.
        const to = now > MAX * 0.55 && e.cost > now && e.cost - now < 60 ? now : e.cost;
        // On the right it starts after the higher cost, if that is drawn.
        const from = moved ? moved.old! : e.cost;
        const ghost = moved ? `<s style="left:${pc(e.cost)};width:${pc(moved.old! - e.cost)}"></s><u style="left:${pc(moved.old!)}"></u>` : "";
        mark = `<em style="${left ? `right:${pc(MAX - to)}` : `left:${pc(from)}`}"><b>${e.cost}</b>${how}</em>${ghost}<i style="left:${pc(e.cost)}"></i>`;
      }
      const cls = `${isFinal ? "rs-final" : e ? "rs-open" : "rs-unseen"}${v === step.router ? " rs-latest" : ""}`;
      return `<li class="${cls}"><strong>${NAMES[v]}</strong><div class="rs-track"><div class="rs-now" style="left:${pc(now)}"></div>${mark}<div class="rs-swept" style="width:${pc(now)}"></div></div></li>`;
    })
    .join("");
}

export function readout(step: Step): string {
  const { router, offers, final } = step;
  const cost = step.best[router]!.cost;
  const name = NAMES[router];
  const told = offers.map((o) => {
    const sum = `${cost} + ${o.link} = ${o.cost}`;
    if (o.old === null) return `finds ${NAMES[o.to]} at ${sum}`;
    return o.cost < o.old ? `improves ${NAMES[o.to]} from ${o.old} to ${sum}` : `offers ${NAMES[o.to]} ${sum}, no better than ${o.old}`;
  });
  const lead = final.length === 1 ? `Start: ${name}` : `${name} is final at ${cost}`;
  if (final.length === NAMES.length) return `${lead}. All routers are final.`;
  return told.length ? `${lead}. It ${told.join(", and ")}.` : `${lead}. It has no links to open routers.`;
}

export function views({ source, k }: State): Record<string, string> {
  const steps = sweep(source);
  return { map: map(steps[k - 1]), rows: rows(steps, k), say: readout(steps[k - 1]) };
}

export function render(): string {
  const v = views(OPENING);
  const cities = NAMES.map((n, i) => `<option value="${i}"${i === OPENING.source ? " selected" : ""}>${n}</option>`).join("");
  return `<div class="rs-bar"><button type="button" name="back" disabled aria-label="One router back">‹</button><button type="button" name="on" disabled>Next router ›</button><label>from <select name="source" disabled>${cities}</select></label></div>
<p class="rs-say" data-part="say" aria-live="polite">${v.say}</p>
<div class="rs-pair"><div class="rs-map" data-part="map">${v.map}</div><div class="rs-axis"><ol class="rs-rows" data-part="rows">${v.rows}</ol><p class="rs-key"><span><i class="rs-dot"></i> final</span> <span><i></i> open, best path so far</span> <span><i class="rs-line"></i> cost reached</span> <span><i class="rs-was"></i> higher cost it replaces</span></p></div></div>`;
}
