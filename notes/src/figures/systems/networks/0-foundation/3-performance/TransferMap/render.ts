// Markup for the map of transfers: size up, bandwidth-delay product across,
// shaded by the share of the time in which the link carries the transfer.
// On the line both upgrades gain the same. Dots are transfers timed on Linux,
// shaded by the same scale.

import points from "../../../../../../../content/systems/networks/0-foundation/performance-lab/map-points.json" with { type: "json" };
import { DATA, EDGES, RATE, SIZE, START, TIME, balanceAt, band, bdp, clock, faster, nearer, productAt, sending, times, trip, write, type Transfer } from "./model.ts";

export const PLOT = { left: 58, top: 28, side: 400 };
export const VIEW = { width: PLOT.left + PLOT.side + 14, height: PLOT.top + PLOT.side + 56 };
const LOW = 3; // 1 KB
const HIGH = 8; // 100 MB
const DECADE = PLOT.side / (HIGH - LOW);

const across = (bytes: number): number => PLOT.left + (Math.log10(bytes) - LOW) * DECADE;
const up = (bytes: number): number => PLOT.top + PLOT.side - (Math.log10(bytes) - LOW) * DECADE;
const within = (x: number, from: number, to: number): number => Math.min(to, Math.max(from, x));
const f = (x: number): string => x.toFixed(1);

/** Where a point of the drawing lies on the map: the product and the size there, in bytes. */
export const placeAt = (x: number, y: number): { product: number; size: number } => ({
  product: 10 ** (LOW + within((x - PLOT.left) / DECADE, 0, HIGH - LOW)),
  size: 10 ** (LOW + within((PLOT.top + PLOT.side - y) / DECADE, 0, HIGH - LOW)),
});

export interface Spot { x: number; y: number; off: boolean }

/** A transfer's place in the drawing; off the map it is held at the edge. */
export function spot(t: Transfer): Spot {
  const x = across(bdp(t));
  const y = up(t.size);
  const at = { x: within(x, PLOT.left, PLOT.left + PLOT.side), y: within(y, PLOT.top, PLOT.top + PLOT.side) };
  return { ...at, off: Math.abs(at.x - x) + Math.abs(at.y - y) > 0.5 };
}

/** Sizes at which an edge is worked out: evenly spaced, and both sides of every step that a further packet or window makes. */
function heights(): number[] {
  const list = Array.from({ length: 41 }, (_, i) => 10 ** (LOW + (i * (HIGH - LOW)) / 40));
  for (let packets = 1; packets < 10; packets++) list.push(packets * DATA, packets * DATA + 1);
  for (let packets = 10, window = 10; packets * DATA < 10 ** HIGH; packets += window *= 2) list.push(packets * DATA, packets * DATA + 1);
  return list.sort((a, b) => a - b);
}

const along = (product: (size: number) => number): [number, number][] =>
  heights().map((size) => [within(across(Math.max(1, product(size))), PLOT.left, PLOT.left + PLOT.side), up(size)]);

const line = (pts: [number, number][]): string => pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");

export function shadesSvg(fresh: boolean): string {
  // Each shade covers everything left of its edge; stronger ones are drawn over it.
  const shades = EDGES.map((s, i) => `<path class="tm-s${i + 1}" d="${line(along((size) => productAt(size, s, fresh)))}H${PLOT.left}V${PLOT.top + PLOT.side}Z"/>`).join("");
  const even = along((size) => balanceAt(size, fresh));
  return `${shades}<path class="tm-even" d="${line(even.filter(([x]) => x > PLOT.left && x < PLOT.left + PLOT.side))}"/>`;
}

/** The line's name, set along it where it leaves the packet steps behind. */
function wordSvg(fresh: boolean): string {
  const x = f(within(across(balanceAt(6e6, fresh)), PLOT.left, PLOT.left + PLOT.side));
  const y = f(up(6e6));
  return `<text class="tm-word" x="${x}" y="${y}" dy="-6" text-anchor="middle" transform="rotate(-45 ${x} ${y})">both upgrades gain the same</text>`;
}

const rateOf = (p: { rate: number }): number => p.rate * 1e6;
const productOf = (p: { rate: number; rtt: number }): number => (p.rate * p.rtt * 1e3) / 8;
const RADIUS = 5;

/** One slice of a dot that n paths share, clockwise from the top. */
function slice(x: number, y: number, i: number, n: number): string {
  const at = (k: number): string => `${(x + RADIUS * Math.sin((2 * Math.PI * k) / n)).toFixed(2)} ${(y - RADIUS * Math.cos((2 * Math.PI * k) / n)).toFixed(2)}`;
  return `M${x.toFixed(2)} ${y.toFixed(2)}L${at(i)}A${RADIUS} ${RADIUS} 0 0 1 ${at(i + 1)}Z`;
}

export function dotsSvg(fresh: boolean): string {
  // Paths with the same product lie on the same spot and share one dot.
  const spots = new Map<string, typeof points>();
  for (const p of points) {
    if (p.new !== fresh) continue;
    const key = `${productOf(p)} ${p.size}`;
    spots.set(key, [...(spots.get(key) ?? []), p]);
  }
  const dots = [...spots.values()].map((shared) => {
    const x = across(productOf(shared[0]));
    const y = up(shared[0].size);
    return shared
      .sort((p, q) => p.rate - q.rate)
      .map((p, i) => {
        const s = (sending(p.size, rateOf(p)) * 1e3) / p.ms;
        const title = `<title>${write(p.size, SIZE)}, ${write(rateOf(p), RATE)}, ${p.rtt} ms: ${clock(p.ms / 1e3)}</title>`;
        return shared.length === 1
          ? `<circle class="tm-s${band(s)}" cx="${f(x)}" cy="${f(y)}" r="${RADIUS}">${title}</circle>`
          : `<path class="tm-s${band(s)}" d="${slice(x, y, i, shared.length)}">${title}</path>`;
      })
      .join("");
  });
  return dots.join("") + wordSvg(fresh);
}

/** The measured time of exactly this transfer, if it was one of the runs. */
export function measured(t: Transfer): number | null {
  const near = (a: number, b: number): boolean => Math.abs(a / b - 1) < 1e-6;
  const p = points.find((q) => q.new === t.fresh && near(q.size, t.size) && near(rateOf(q), t.rate) && near(q.rtt / 1e3, t.rtt));
  return p ? p.ms / 1e3 : null;
}

/** Whether the measured transfer took clearly longer than the model says. */
export const strays = (t: Transfer): boolean => {
  const real = measured(t) ?? 0;
  const { time } = trip(t);
  return real > 1.1 * time && real > time + 0.002; // a millisecond more or less is the test bed's own
};

/** The two places an upgrade would move the transfer to. */
export function movesSvg(t: Transfer): string {
  const here = spot(t);
  const now = trip(t).time;
  const [a, b] = [spot(nearer(t)), spot(faster(t))];
  // The labels stay on the map and off each other, even where both marks are held at one edge.
  const [from, to] = [PLOT.left + 46, PLOT.left + PLOT.side - 46];
  const xa = within(a.x, from, to - 96);
  const xb = within(b.x, xa + 96, to);
  // Below the marks, or above them at the foot of the map.
  const y = here.y > PLOT.top + PLOT.side - 48 ? here.y - 30 : here.y + 22;
  const mark = (p: Spot, up: Transfer, x: number, words: string): string => {
    const out = p.off && (bdp(up) > 10 ** HIGH ? 1 : bdp(up) < 10 ** LOW ? -1 : 0);
    const sign = out ? `<path class="tm-out" d="M${f(p.x + 9 * out)} ${f(p.y)}l${-13 * out} -7v14Z"/>` : `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="6"/>`;
    return `${sign}<text x="${f(x)}" y="${f(y)}" text-anchor="middle"><tspan class="tm-gain">${times(now / trip(up).time)}</tspan><tspan x="${f(x)}" dy="15">${words}</tspan></text>`;
  };
  return `<path d="M${f(a.x)} ${f(a.y)}H${f(b.x)}"/>${mark(a, nearer(t), xa, "⅒ the RTT")}${mark(b, faster(t), xb, "10× the rate")}<circle class="tm-you${here.off ? " tm-off" : ""}" cx="${f(here.x)}" cy="${f(here.y)}" r="8"/>`;
}

function stripHtml(t: Transfer, name: string, scale: number, gain: string): string {
  const { time, busy } = trip(t);
  const pct = (x: number): string => `${((x / time) * 100).toFixed(3)}%`;
  const real = strays(t) ? null : measured(t);
  // A mark at the end of every round trip, where they are few enough to count.
  const trips = t.rtt / scale > 0.03 ? Math.ceil(time / t.rtt - 1e-9) - 1 : 0;
  const marks = Array.from({ length: trips }, (_, i) => `<s style="left:${pct((i + 1) * t.rtt)}"></s>`).join("");
  return `<div class="tm-strip"><p><span>${name}</span><span><b>${clock(time)}</b>${gain}${real === null ? "" : ` <small>timed ${clock(real)}</small>`}</span></p>
<div class="tm-time" style="width:${((time / scale) * 100).toFixed(2)}%">${busy.map(([from, to]) => `<i style="left:${pct(from)};width:${pct(to - from)}"></i>`).join("")}${marks}</div></div>`;
}

export function stripsHtml(t: Transfer): string {
  const now = trip(t).time;
  const real = strays(t) ? measured(t)! : null;
  const scale = real ?? now;
  const gain = (to: Transfer): string => `, ${times(now / trip(to).time)} as fast`;
  const timed = real === null ? "" : `<div class="tm-strip"><p><span>Timed on Linux</span><span><b>${clock(real)}</b></span></p><div class="tm-time tm-real"></div></div>`;
  return (
    timed +
    stripHtml(t, real === null ? "Now" : "The model", scale, "") +
    stripHtml(faster(t), `At ${write(t.rate * 10, RATE)}`, scale, gain(faster(t))) +
    stripHtml(nearer(t), `At ${write(t.rtt / 10, TIME)} RTT`, scale, gain(nearer(t)))
  );
}

const percent = (s: number): string => (s < 0.01 ? "less than 1%" : s > 0.99 ? "more than 99%" : `${Math.round(100 * s)}%`);

export function saysHtml(t: Transfer): string {
  const sent = sending(t.size, t.rate);
  const real = strays(t) ? ` On Linux it was ${percent(sent / measured(t)!)}.` : "";
  return `In one round trip the link can send <b>${write(bdp(t), SIZE)}</b>. ${real ? "By the model it" : "It"} is busy with this transfer for <b>${percent(sent / trip(t).time)}</b> of the time.${real}`;
}

export const speak = (t: Transfer): string =>
  `${write(t.size, SIZE)}, with a bandwidth-delay product of ${write(bdp(t), SIZE)}: ${clock(trip(t).time)}. Up and down change the size, left and right the rate.`;

const TICKS = Array.from({ length: HIGH - LOW + 1 }, (_, i) => 10 ** (LOW + i));

function frameSvg(): string {
  const { left, top, side } = PLOT;
  const ticks = TICKS.map((b, i) => {
    const x = f(across(b));
    const y = f(up(b));
    const anchor = i === TICKS.length - 1 ? "end" : "middle";
    return `<path class="tm-rule" d="M${x} ${top}V${top + side}M${left} ${y}H${left + side}"/><text x="${i === TICKS.length - 1 ? left + side + 12 : x}" y="${top + side + 19}" text-anchor="${anchor}">${write(b, SIZE)}</text><text x="${left - 7}" y="${f(+y + 5)}" text-anchor="end">${write(b, SIZE)}</text>`;
  }).join("");
  return `${ticks}<text class="tm-axis" x="${left + side / 2}" y="${top + side + 42}" text-anchor="middle">bandwidth-delay product (rate × round trip)</text>`;
}

const field = (name: string, label: string, value: string): string => `<input name="${name}" value="${value}" aria-label="${label}" size="10" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" disabled>`;

export function render(t: Transfer = START): string {
  const at = spot(t);
  const pc = (x: number, of: number): string => `${((x / of) * 100).toFixed(2)}%`;
  return `<p class="tm-say"><span>${field("size", "Size of the transfer", write(t.size, SIZE))}</span> <span>at ${field("rate", "Rate of the link", write(t.rate, RATE))}</span> <span>with a ${field("rtt", "Round-trip time", write(t.rtt, TIME))} round trip</span> <span>on <select name="kind" aria-label="Connection" disabled><option value="new" selected>a new connection</option><option value="open">an open connection</option></select></span></p>
<div><div class="tm-map" data-part="map"><svg viewBox="0 0 ${VIEW.width} ${VIEW.height}" role="img" aria-label="Transfer size against the bandwidth-delay product. Transfers far larger than the product keep the link busy; far smaller ones wait.">
<rect class="tm-s0" x="${PLOT.left}" y="${PLOT.top}" width="${PLOT.side}" height="${PLOT.side}"/><g data-part="shades">${shadesSvg(t.fresh)}</g>${frameSvg()}<text x="${PLOT.left}" y="${PLOT.top - 13}">size of the transfer</text>
<g class="tm-dots" data-part="dots">${dotsSvg(t.fresh)}</g><g class="tm-moves" data-part="moves">${movesSvg(t)}</g></svg><div class="tm-here" data-part="here" role="slider" aria-label="Your transfer" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(100 * sending(t.size, t.rate) / trip(t).time)}" aria-valuetext="${speak(t)}" style="left:${pc(at.x, VIEW.width)};top:${pc(at.y, VIEW.height)}"></div></div>
<p class="tm-key tm-ramp">Link busy <span>${[0, ...EDGES].map((e, i) => `<i class="tm-s${i}"></i><small>${e * 100}</small>`).join("")}</span> % of the time or more. Small dots: timed on Linux, divided where several paths share a spot.</p></div>
<div class="tm-beside"><p class="tm-says" data-part="says">${saysHtml(t)}</p><div data-part="strips" aria-live="polite">${stripsHtml(t)}</div>
<p class="tm-key"><i class="tm-busy"></i> bytes arriving <i class="tm-idle"></i> waiting <s></s> a round trip</p></div>`;
}
