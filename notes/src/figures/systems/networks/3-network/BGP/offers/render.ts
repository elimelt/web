// Markup for the offers figure: a map with the traffic drawn as bands, and one
// line per neighbour with the choice, what it does and who pays for it.

import { DEMAND, NEIGHBOURS, OWNER, UPLINK, outcome, relation, settle, type Neighbour, type Net, type Outcome, type Path, type Rel, type Source } from "./model.ts";

export const SOURCES: Source[] = ["A", "P", "C"];
export const START: { source: Source; told: Neighbour[] } = { source: "A", told: ["C"] };

const XY: Record<Net, [number, number]> = { E: [48, 62], A: [168, 62], B: [330, 62], P: [48, 186], you: [222, 186], C: [222, 292], X: [104, 124], Z: [48, 292] };
const CAPTION: Partial<Record<Net, string>> = { E: "P’s provider", A: "your provider", B: "your provider", P: "your peer", C: "your customer", X: "A’s customer", Z: "P’s customer" };
const R = 17;
/** The model and the recorded runs call network N "you". */
const nameNet = (n: Net): string => (n === "you" ? "N" : n);
/** Width of a band per Gb/s, the same in every state. */
const BAND = 0.22;

const LINKS: [Net, Net][] = [["E", "A"], ["A", "B"], ["E", "B"], ["E", "P"], ["A", "you"], ["B", "you"], ["P", "you"], ["you", "C"]];

export type Colour = "around" | "paid" | "unpaid";

export interface Band {
  from: Net;
  to: Net;
  colour: Colour;
  amount: number;
}

/** Every network's traffic, summed per link, direction and colour. */
export function bands(o: Outcome): Band[] {
  const out = new Map<string, Band>();
  for (const [net, amount] of Object.entries(DEMAND[o.source]) as [Net, number][]) {
    const path = o.uses[net];
    if (!path) continue;
    const way: Net[] = [net, ...path];
    const at = way.indexOf("you");
    const colour: Colour = at < 1 ? "around" : o.source === "C" || way[at - 1] === "C" ? "paid" : "unpaid";
    for (let i = 0; i + 1 < way.length; i++) {
      const key = `${way[i]}>${way[i + 1]} ${colour}`;
      const b = out.get(key) ?? { from: way[i], to: way[i + 1], colour, amount: 0 };
      b.amount += amount;
      out.set(key, b);
    }
  }
  return [...out.values()];
}

const f = (x: number) => x.toFixed(1);

/** The three big networks peer in a triangle; the long side bows over the top. */
function route(a: Net, b: Net, shift = 0): string {
  const [x1, y1] = XY[a];
  const [x2, y2] = XY[b];
  if ([a, b].sort().join() === "B,E") {
    const lift = 70 + (a === "E" ? shift : -shift);
    return `M${x1} ${y1}Q${(x1 + x2) / 2} ${f(y1 - lift)} ${x2} ${y2}`;
  }
  const len = Math.hypot(x2 - x1, y2 - y1);
  const [nx, ny] = [(-(y2 - y1) / len) * shift, ((x2 - x1) / len) * shift];
  return `M${f(x1 + nx)} ${f(y1 + ny)}L${f(x2 + nx)} ${f(y2 + ny)}`;
}

export function mapHtml(o: Outcome): string {
  const owner = OWNER[o.source];
  const links = owner === "C" ? LINKS : [...LINKS, [o.source, owner] as [Net, Net]];
  const lines = links.map(([a, b]) => `<path class="bo-link${relation(a, b) === "peer" ? " bo-peer" : ""}" d="${route(a, b)}"/>`).join("");

  const all = bands(o);
  const drawn: string[] = [];
  for (const [a, b] of links) {
    const here = all.filter((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a));
    const widths = here.map((x) => Math.max(1.6, x.amount * BAND));
    const total = widths.reduce((s, w) => s + w + 1, -1);
    let at = -total / 2;
    here.forEach((x, i) => {
      // Shift along the same normal whichever way the band runs.
      const shift = (at + widths[i] / 2) * (x.from === a ? 1 : -1);
      drawn.push(`<path class="bo-band bo-${x.colour}" d="${route(x.from, x.to, shift)}" stroke-width="${f(widths[i])}"/>`);
      at += widths[i] + 1;
    });
  }

  const label = (n: Neighbour): string => {
    const load = n === o.source ? o.through : o.enters[n];
    if (!load) return "";
    const [x1, y1] = XY.you;
    const [x2, y2] = XY[n];
    const over = relation("you", n) === "provider" && load > UPLINK;
    const t = n === "P" ? 0.5 : 0.55;
    const [x, y] = [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    const at = { A: [x + 12, y + 6, "start"], B: [x + 16, y + 8, "start"], P: [x, y - 12, "middle"], C: [x + 14, y + 4, "start"] }[n] as [number, number, string];
    const place = `x="${f(at[0])}" y="${f(at[1])}" text-anchor="${at[2]}"`;
    return `<text class="bo-halo" aria-hidden="true" ${place}>${load} Gb/s</text><text class="bo-load${over ? " bo-over" : ""}" ${place}>${load} Gb/s</text>`;
  };

  const nodes = (["E", "A", "B", "P", "you", "C", owner] as Net[]).filter((n, i, all) => all.indexOf(n) === i).map((n) => {
    const [x, y] = XY[n];
    const isOwner = n === owner;
    const caption = CAPTION[n];
    // A's caption goes under its link to B, clear of the bow over the top.
    const [cx, cy, anchor] = n === "P" ? [x + 14, y + R + 12, "start"] : n === "C" || n === "Z" ? [x + R + 7, y + 4, "start"] : n === "X" ? [x, y + R + 14, "middle"] : n === "A" ? [x + 24, y + 20, "start"] : [x, y - R - 7, "middle"];
    return `<g class="bo-node${n === "you" ? " bo-you" : ""}${isOwner ? " bo-owner" : ""}">${
      isOwner ? `<rect x="${x - R}" y="${y - R}" width="${2 * R}" height="${2 * R}" rx="4"/>` : `<circle cx="${x}" cy="${y}" r="${n === "you" ? R + 4 : R}"/>`
    }<text x="${x}" y="${y + 5}" text-anchor="middle">${nameNet(n)}</text>${caption ? `<text class="bo-caption" x="${cx}" y="${cy}" text-anchor="${anchor}">${caption}</text>` : ""}</g>`;
  }).join("");

  return `<svg viewBox="0 0 380 316" role="img" aria-label="${aria(o)}">${lines}${drawn.join("")}${NEIGHBOURS.map(label).join("")}${nodes}</svg>`;
}

function aria(o: Outcome): string {
  const each = NEIGHBOURS.filter((n) => o.enters[n]).map((n) => `${o.enters[n]} from ${n}`);
  return `Map of networks. ${each.length ? `Sent through N, in gigabits per second: ${each.join(", ")}, all going on to ${o.source}` : "No network sends traffic through N"}.`;
}

const KIND: Record<Rel, string> = { provider: "provider", peer: "peer", customer: "customer" };
const way = (p: Path) => `<b class="bo-way">${p.map(nameNet).join(" ")}</b>`;
const nameOf = (n: Neighbour) => `${KIND[relation("you", n)!]} ${n}`;

/** Who pays whom for traffic that enters from n and leaves to the source, or the other way for a customer's prefix. */
export function money(n: Neighbour, source: Source): string {
  const [a, b] = [relation("you", n), relation("you", source)];
  if (a === "customer" || b === "customer") {
    const [customer, other] = a === "customer" ? [n, source] : [source, n];
    return relation("you", other) === "provider" ? `${customer} pays N, and N pays ${other}.` : `${customer} pays N for it.`;
  }
  if (a === "provider" && b === "provider") return `N pays both ${n} and ${source} for it, and no customer pays N.`;
  return `N pays ${a === "provider" ? n : source} for it, and no customer pays N.`;
}

export function effect(o: Outcome, n: Neighbour): string {
  const told = o.told.has(n);
  const uses = o.uses[n];
  if (!told) return uses ? `Uses ${way(uses)}.` : `Has no route to it.`;
  const before = settle(o.source, [...o.told].filter((x) => x !== n)).uses[n];
  if (!uses || uses[0] !== "you") return `Keeps ${uses ? way(uses) : "no route"}.`;
  const why = !before
    ? `Uses ${way(uses)}, its only route.`
    : before[0] === "you" ? `Uses ${way(uses)}.`
    : `Drops ${way(before)} for ${way(uses)}: ${n === "P" ? "a peer charges nothing, and its provider does" : "N is its customer"}.`;
  return `${why} ${o.enters[n]} Gb/s. ${money(n, o.source)}`;
}

export function rowsHtml(o: Outcome, live: boolean): string {
  return NEIGHBOURS.filter((n) => n !== o.source).map((n) => {
    const unpaid = o.enters[n] > 0 && n !== "C" && o.source !== "C";
    return `<li class="${o.told.has(n) ? (unpaid ? "bo-is-unpaid" : "bo-is-paid") : ""}"><label><input type="checkbox" value="${n}"${o.told.has(n) ? " checked" : ""}${live ? "" : " disabled"}> Announce to ${nameOf(n)}</label><p>${effect(o, n)}</p></li>`;
  }).join("");
}

export function totalHtml(o: Outcome): string {
  const load = { A: o.enters.A + (o.source === "A" ? o.through : 0), B: o.enters.B };
  const over = (["A", "B"] as const).filter((n) => load[n] > UPLINK);
  const full = over.length ? ` <span class="bo-over">N’s link${over.length > 1 ? "s" : ""} to ${over.join(" and ")} can carry ${UPLINK}, and the rest is lost.</span>` : "";
  return `<b>${o.through} Gb/s</b> ${o.through === 1 ? "is" : "are"} sent through N, and a customer pays for <b>${o.paidFor}</b>.${full}`;
}

export function render(): string {
  const o = outcome(START.source, START.told);
  const from = SOURCES.map((s) => `<label><input type="radio" name="bo-source" value="${s}"${s === START.source ? " checked" : ""} disabled> ${nameOf(s)}</label>`).join("");
  return `<div class="bo-map" data-part="map">${mapHtml(o)}</div>
<div class="bo-side"><fieldset class="bo-from"><legend>N received the route from</legend>${from}</fieldset>
<ul class="bo-rows" data-part="rows">${rowsHtml(o, false)}</ul>
<p class="bo-total" data-part="total" aria-live="polite">${totalHtml(o)}</p></div>
<p class="bo-note">Customers pay for the solid links, and dotted links between peers are free. The square owns the prefix, and bands are traffic towards it:<span class="bo-keys"><span class="bo-k bo-around">not through N</span> <span class="bo-k bo-paid">through N, paid for</span> <span class="bo-k bo-unpaid">through N, unpaid</span></span></p>`;
}
