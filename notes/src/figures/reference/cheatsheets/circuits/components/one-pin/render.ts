import { along, current, drawing, ground, nmos as drawNmos, npn as drawNpn, pins, resistor, terminal, text, wire, type Point as Spot } from "#lib/schematic.ts";
import { NMOS, NPN, SUPPLY, drain, loadLine, nmos, npn, type Point } from "./model.ts";

export const START = 3.3;
type Kind = "npn" | "nmos";
const TITLE: Record<Kind, string> = { npn: "NPN, through 1 kΩ", nmos: "NMOS, straight from the pin" };
const fixed = (x: number, n: number): string => String(Number(x.toFixed(n)));
const V = (x: number): string => `${x < 1 ? fixed(x, 2) : fixed(x, 1)} V`;
export const answer = (kind: Kind, pin: number): Point => (kind === "npn" ? npn(pin) : nmos(pin));

function circuit(kind: Kind, pin: number, p: Point): string {
  const at: Spot = [104, 132];
  const legs = pins(kind, at);
  const [top, bottom, gate] = kind === "npn" ? [legs.c, legs.e, legs.b] : [legs.d, legs.s, legs.g];
  const feed: Spot = [16, 132];
  return drawing(
    [200, 204],
    `${TITLE[kind]}: a ${fixed(pin, 1)} volt pin switches a 100 ohm load on 5 volts. The transistor holds ${V(p.v)} and passes ${fixed(p.i, 1)} milliamps.`,
    kind === "npn" ? resistor(feed, gate, { label: "1 kΩ" }) : wire(feed, gate),
    terminal(feed),
    text([4, 156], `${fixed(pin, 1)} V`, { role: "volts", bold: true, anchor: "start", size: 15 }),
    kind === "npn" ? drawNpn(at) : drawNmos(at),
    wire([top[0], 20], [top[0], 28]),
    resistor([top[0], 28], [top[0], 76], { label: "100 Ω", side: "left" }),
    wire([top[0], 76], top),
    terminal([top[0], 18], "5 V", "right"),
    current(along([top[0], 76], top, 0.1), along([top[0], 76], top, 0.9), ""),
    text([top[0] + 12, 89], `${fixed(p.i, 1)} mA`, { role: "amps", bold: true, anchor: "start" }),
    text([top[0] + 14, 132], V(p.v), { role: "volts", bold: true, anchor: "start" }),
    wire(bottom, [bottom[0], 172]),
    ground([bottom[0], 172]),
  );
}

// The plot: volts across the transistor, milliamps through it.
const [L, R, T, B] = [26, 196, 30, 172];
const TOP = 60;
const x = (v: number): number => L + (v / SUPPLY) * (R - L);
const y = (i: number): number => B - (Math.min(i, TOP) / TOP) * (B - T);
const path = (points: readonly (readonly [number, number])[]): string => `M${points.map(([v, i]) => `${x(v).toFixed(1)} ${y(i).toFixed(1)}`).join("L")}`;

/** The curve at this pin voltage, up to where it leaves the plot. */
function curve(kind: Kind, pin: number): string {
  if (kind === "npn") {
    const flat = Math.max(0, NPN.beta * (pin - NPN.vbe));
    return flat ? path([[0, 0], [NPN.vsat, 0], [NPN.vsat, flat], ...(flat <= TOP ? [[SUPPLY, flat] as const] : [])]) : path([[0, 0], [SUPPLY, 0]]);
  }
  const points: [number, number][] = [];
  for (let v = 0; v <= SUPPLY + 1e-9; v += 0.02) {
    const i = drain(pin, v);
    points.push([v, i]);
    if (i >= TOP) break;
  }
  return path(points);
}

/** Left of this edge the load sets the current. */
function edge(kind: Kind): string {
  if (kind === "npn") return path([[NPN.vsat, 0], [NPN.vsat, TOP]]);
  const points: [number, number][] = [];
  for (let v = 0; NMOS.k * v * v <= TOP; v += 0.02) points.push([v, NMOS.k * v * v]);
  return path([...points, [Math.sqrt(TOP / NMOS.k), TOP]]);
}

function plot(kind: Kind, pin: number, p: Point): string {
  const [left, right] = kind === "npn" ? ["saturation", "active"] : ["triode", "saturation"];
  const name = (at: Spot, word: string, anchor: "start" | "end"): string => {
    const here = p.region === word;
    return text(at, word, { anchor, size: 13.5, bold: here, role: here ? "ink" : "dim" });
  };
  return drawing(
    [200, 204],
    `Current against voltage. The transistor's curve meets the load line at ${V(p.v)} and ${fixed(p.i, 1)} milliamps, in the region called ${p.region}.`,
    `<path d="${edge(kind)}L${x(0)} ${T}V${B}Z" style="fill:var(--wash)" stroke="none"/>`,
    `<path d="${edge(kind)}" style="stroke:var(--ink-3)" stroke-width="1" stroke-dasharray="3 3"/>`,
    `<path d="M${L} ${T}V${B}H${R}" style="stroke:var(--ink-3)" stroke-width="1"/>`,
    ...[20, 40, 60].map((i) => text([L - 6, y(i)], String(i), { size: 12, role: "dim", anchor: "end" })),
    ...[0, 1, 2, 3, 4, 5].map((v) => text([x(v), B + 12], String(v), { size: 12, role: "dim" })),
    text([L - 6, B - 10], "mA", { size: 12, role: "dim", anchor: "end" }),
    text([R, B + 26], "volts across the transistor", { size: 12, role: "dim", anchor: "end" }),
    `<path d="${path([[0, loadLine(0)], [SUPPLY, 0]])}" style="stroke:var(--ink-3)" stroke-width="1.4"/>`,
    text([x(3.55), y(23)], "load", { size: 12, role: "dim", anchor: "start" }),
    `<path d="${curve(kind, pin)}" style="stroke:var(--c-purple)" stroke-width="2.6"/>`,
    name([L + 2, 14], left, "start"),
    name([R, 14], right, "end"),
    p.region === "off" ? text([x(2.5), y(40)], "off", { bold: true, halo: true }) : "",
    `<circle cx="${x(p.v).toFixed(1)}" cy="${y(p.i).toFixed(1)}" r="5.5" fill="currentColor" style="stroke:var(--paper)" stroke-width="2"/>`,
  );
}

export function panels(pin: number): string {
  return (["npn", "nmos"] as const)
    .map((kind) => {
      const p = answer(kind, pin);
      return `<section><h4>${TITLE[kind]}</h4><div class="op-pair"><div>${circuit(kind, pin, p)}</div><div>${plot(kind, pin, p)}</div></div><p><b>${p.region}</b><span>${fixed(p.heat, 1)} mW in the transistor</span></p></section>`;
    })
    .join("");
}

export const render = (): string => `<label class="op-pin"><span>Pin voltage <output data-part="value">${START} V</output></span><input type="range" name="pin" min="0" max="5" step="0.1" value="${START}" disabled></label>
<div class="op-panels" data-part="panels" aria-live="polite">${panels(START)}</div>`;
