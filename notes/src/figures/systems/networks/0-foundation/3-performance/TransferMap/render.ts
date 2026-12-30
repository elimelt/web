// Markup for the map of transfers: size up, bandwidth-delay product across,
// shaded by the share of the time in which the link carries the transfer.
// On the line both upgrades save the same. Dots are transfers timed on Linux,
// shaded by the same scale.

import points from "../../../../../../../content/systems/networks/0-foundation/performance-lab/map-points.json" with { type: "json" };
import { DATA, EDGES, RATE, SIZE, START, TIME, balanceAt, band, bdp, clock, faster, nearer, productAt, sending, times, trip, write, type Transfer } from "./model.ts";

export const PLOT = { left: 58, top: 32, side: 400 };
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

/** The points of the line on which both upgrades save the same, worked out once for each kind of connection. */
const evens = new Map<boolean, [number, number][]>();
function evenLine(fresh: boolean): [number, number][] {
  if (!evens.has(fresh)) evens.set(fresh, along((size) => balanceAt(size, fresh)).filter(([x]) => x > PLOT.left && x < PLOT.left + PLOT.side));
  return evens.get(fresh)!;
}

const line = (pts: [number, number][]): string => pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");

export function shadesSvg(fresh: boolean): string {
  // Each shade covers everything left of its edge; stronger ones are drawn over it.
  const shades = EDGES.map((s, i) => `<path class="tm-s${i + 1}" d="${line(along((size) => productAt(size, s, fresh)))}H${PLOT.left}V${PLOT.top + PLOT.side}Z"/>`).join("");
  // The line runs on a little above the map, up to its name: nothing that moves ever gets there.
  const even = evenLine(fresh);
  const end = even.at(-1)![0];
  const name = `<text class="tm-word" x="${f(within(end, 300, VIEW.width - 98))}" y="${PLOT.top - 15}" text-anchor="middle">both upgrades save the same</text>`;
  return `${shades}<path class="tm-even" d="${line(even)}V${PLOT.top - 8}"/>${name}`;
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
  return dots.join("");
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

/** Half a label's width, its first baseline below or above a mark, and what it takes above and below that baseline. */
const LABEL = { half: 46, below: 22, above: -30, top: 13, foot: 18 };

/** From where to where the line runs, across, between two heights. */
function lineWithin(fresh: boolean, top: number, foot: number): [number, number] | null {
  const xs: number[] = [];
  const pts = evenLine(fresh);
  for (let i = 1; i < pts.length; i++) {
    const [[x1, y1], [x2, y2]] = [pts[i - 1], pts[i]];
    if (y1 < top || y2 > foot) continue;
    const at = (y: number): number => (y1 === y2 ? x1 : x1 + ((x2 - x1) * (y1 - y)) / (y1 - y2));
    xs.push(at(Math.min(y1, foot)), at(Math.max(y2, top)));
  }
  return xs.length ? [Math.min(...xs), Math.max(...xs)] : null;
}

interface Place { x: number; y: number; cost: number; crossed: boolean }

/** Where a mark's label may stand: on the map, below the mark or above it, moved aside where the line would run through it.
 * Where that would take it far from its mark, at the map's edges, it stays and covers the line instead. */
function places(p: Spot, fresh: boolean, others: number[] = []): Place[] {
  const { half, below, above, top, foot } = LABEL;
  const [from, to] = [PLOT.left + half, PLOT.left + PLOT.side - half];
  return [below, above].flatMap((dy) => {
    const y = p.y + dy;
    if (y - top < PLOT.top || y + foot > PLOT.top + PLOT.side) return [];
    const run = lineWithin(fresh, y - top, y + foot);
    const [left, right] = run ? [run[0] - half - 3, run[1] + half + 3] : [to, to];
    return [p.x, left, right, ...others].map((at) => {
      const x = within(at, from, to);
      const crossed = run !== null && x > left + 0.01 && x < right - 0.01;
      return { x, y, crossed, cost: (x - p.x) ** 2 / half + (dy === above ? 12 : 0) + (crossed ? 60 : 0) };
    });
  });
}

/** The two labels where they stand nearest to their marks and never on each other. */
function labels(a: Spot, b: Spot, fresh: boolean): [Place, Place] {
  const apart = 2 * LABEL.half + 4;
  let best: [Place, Place] | null = null;
  let least = Infinity;
  const weigh = (pa: Place, pb: Place): void => {
    const meet = Math.abs(pa.x - pb.x) < apart - 0.01 && Math.abs(pa.y - pb.y) < LABEL.top + LABEL.foot;
    const cost = pa.cost + pb.cost + (meet ? 2000 : 0);
    if (cost < least) [best, least] = [[pa, pb], cost];
  };
  for (const pa of places(a, fresh)) for (const pb of places(b, fresh, [pa.x + apart, pa.x - apart])) weigh(pa, pb);
  for (const pb of places(b, fresh)) for (const pa of places(a, fresh, [pb.x - apart, pb.x + apart])) weigh(pa, pb);
  return best!;
}

/** The two places an upgrade would move the transfer to. */
export function movesSvg(t: Transfer): string {
  const here = spot(t);
  const now = trip(t).time;
  const [a, b] = [spot(nearer(t)), spot(faster(t))];
  const [la, lb] = labels(a, b, t.fresh);
  const mark = (p: Spot, up: Transfer, { x, y, crossed }: Place, words: string): string => {
    const out = p.off && (bdp(up) > 10 ** HIGH ? 1 : bdp(up) < 10 ** LOW ? -1 : 0);
    const sign = out ? `<path class="tm-out" d="M${f(p.x + 9 * out)} ${f(p.y)}l${-13 * out} -7v14Z"/>` : `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="6"/>`;
    const { half, top, foot } = LABEL;
    // On paper, because dark words are hard to read on the darker shades. Only as wide as the words, so that no dot beside them is cut.
    const wide = crossed ? half : 39.5;
    const back = `<rect${crossed ? ' class="tm-covers"' : ""} x="${f(x - wide)}" y="${f(y - top)}" width="${2 * wide}" height="${top + foot}" rx="3"/>`;
    return `${back}${sign}<text x="${f(x)}" y="${f(y)}" text-anchor="middle"><tspan class="tm-gain">${times(now / trip(up).time)}</tspan><tspan x="${f(x)}" dy="15">${words}</tspan></text>`;
  };
  return `<path d="M${f(a.x)} ${f(a.y)}H${f(b.x)}"/>${mark(a, nearer(t), la, "1/10 the RTT")}${mark(b, faster(t), lb, "10× the rate")}<circle class="tm-you${here.off ? " tm-off" : ""}" cx="${f(here.x)}" cy="${f(here.y)}" r="8"/>`;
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
  // Last, so that the other strips stay where they are when it comes and goes.
  return (
    stripHtml(t, real === null ? "Now" : "The model", scale, "") +
    stripHtml(faster(t), `At ${write(t.rate * 10, RATE)}`, scale, gain(faster(t))) +
    stripHtml(nearer(t), `At ${write(t.rtt / 10, TIME)} RTT`, scale, gain(nearer(t))) +
    timed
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
<div><div class="tm-map" data-part="map"><svg viewBox="0 0 ${VIEW.width} ${VIEW.height}" role="img" aria-label="Transfer size against the bandwidth-delay product. Transfers far larger than the product keep the link busy; far smaller ones leave it mostly idle.">
<rect class="tm-s0" x="${PLOT.left}" y="${PLOT.top}" width="${PLOT.side}" height="${PLOT.side}"/><g data-part="shades">${shadesSvg(t.fresh)}</g>${frameSvg()}<text x="${PLOT.left}" y="${PLOT.top - 15}">size of the transfer</text>
<g class="tm-dots" data-part="dots">${dotsSvg(t.fresh)}</g><g class="tm-moves" data-part="moves">${movesSvg(t)}</g></svg><div class="tm-here" data-part="here" role="slider" aria-label="Transfer" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(100 * sending(t.size, t.rate) / trip(t).time)}" aria-valuetext="${speak(t)}" style="left:${pc(at.x, VIEW.width)};top:${pc(at.y, VIEW.height)}"></div></div>
<p class="tm-key tm-ramp">Link busy <span>${[0, ...EDGES].map((e, i) => `<i class="tm-s${i}"></i><small>${e * 100}</small>`).join("")}</span> % of the time or more. Small dots: transfers timed on Linux, divided where several paths share a spot.</p></div>
<div class="tm-beside"><p class="tm-says"><span data-part="says">${saysHtml(t)}</span></p><p class="tm-key"><i class="tm-busy"></i> bytes arriving <i class="tm-idle"></i> waiting <s></s> a round trip</p>
<div class="tm-strips" data-part="strips" aria-live="polite">${stripsHtml(t)}</div></div>`;
}
