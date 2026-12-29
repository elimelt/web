// Circuit drawings and a small solver for the signal conditioning lectures and
// the circuit cheatsheets. Everything returns a string of SVG or plain numbers:
// no DOM, so render.ts, client.ts and tests all use it. Put parts in drawing().
//
// One unit is one pixel on a phone. Keep points on a grid of 10 and a drawing
// 340 to 360 units wide, or give drawing() a larger viewBox for a wide figure.

export type Point = readonly [number, number];
export type Side = "above" | "below" | "left" | "right";
/** What a colour means in every one of these notes. */
export type Role = "ink" | "dim" | "volts" | "amps" | "heat";

const COLOR: Record<Role, string> = {
  ink: "var(--ink)",
  dim: "var(--ink-3)",
  volts: "var(--c-blue)",
  amps: "var(--c-orange)",
  heat: "var(--c-red)",
};
/** Orange is too light for small letters on white, so words get some ink. */
const WORDS: Record<Role, string> = { ...COLOR, amps: "color-mix(in srgb, var(--c-orange) 80%, var(--ink))" };

export interface PartOptions {
  /** Beside the part, never turned. "R_1" and "V_{out}" set a subscript; an array makes lines. */
  label?: string | readonly string[];
  /** Where the label goes. Default: above a level part, right of an upright one. */
  side?: Side;
  /** Distance from the wire to the label, when something is in between. */
  away?: number;
  role?: Role;
  /** Becomes data-id, for hit tests and highlighting. */
  id?: string;
}

const r2 = (n: number): string => String(Math.round(n * 100) / 100);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const line = (...p: Point[]): string => `M${p.map(([x, y]) => `${r2(x)} ${r2(y)}`).join("L")}`;
const solid = (d: string): string => `<path d="${d}" fill="currentColor"/>`;
const stroke = (d: string, width?: number): string => `<path d="${d}"${width ? ` stroke-width="${width}"` : ""}/>`;

function group(kind: string, body: string, o: { role?: Role; id?: string }, transform = ""): string {
  return `<g class="sch-${kind}"${o.id ? ` data-id="${esc(o.id)}"` : ""}${o.role ? ` style="color:${COLOR[o.role]}"` : ""}${transform ? ` transform="${transform}"` : ""}>${body}</g>`;
}

/** The SVG around the parts. `size` is the viewBox: [width, height] or [x, y, width, height]. */
export function drawing(size: readonly number[], label: string, ...parts: string[]): string {
  const box = size.length === 2 ? [0, 0, ...size] : size;
  return `<svg class="sch" viewBox="${box.join(" ")}" role="img" aria-label="${esc(label)}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="display:block;width:100%;height:auto;color:var(--ink);overflow:visible">${parts.join("")}</svg>`;
}

// ---- Words

export interface TextOptions {
  role?: Role;
  anchor?: "start" | "middle" | "end";
  size?: number;
  bold?: boolean;
  /** A rim of paper, so that a word can stand on a wire. */
  halo?: boolean;
  id?: string;
}

/** Text whose middle sits at y. "R_1" and "V_{out}" set an italic letter and a small subscript, "I = 2 A" an italic I. */
export function text([x, y]: Point, s: string, o: TextOptions = {}): string {
  const size = o.size ?? 13.5;
  const small = Math.round(size * 7.6) / 10;
  // Real subscripts: down for the subscript, and back up on whatever follows it.
  let up = "";
  const body = s
    .split(/([A-Za-zΩωφ]_(?:\{[^}]*\}|[A-Za-z0-9+−])|(?<![\wΩ])[A-Za-zω](?= [=<>≈]))/)
    .filter(Boolean)
    .map((t) => {
      const m = /^(.)_\{?([^}]*)\}?$/.exec(t);
      if (!m && /^[A-Za-zω]$/.test(t) && new RegExp(`(?<![\\wΩ])${t} [=<>≈]`).test(s)) {
        const out = `<tspan font-style="italic"${up ? ` dy="${up}"` : ""}>${t}</tspan>`;
        up = "";
        return out;
      }
      if (!m) {
        const out = up ? `<tspan dy="${up}">${esc(t)}</tspan>` : esc(t);
        up = "";
        return out;
      }
      const out = `<tspan font-style="italic"${up ? ` dy="${up}"` : ""}>${esc(m[1])}</tspan><tspan font-size="${small}" dy="${r2(size * 0.24)}">${esc(m[2])}</tspan>`;
      up = r2(-size * 0.24);
      return out;
    })
    .join("");
  const attrs = `x="${r2(x)}" y="${r2(y + size * 0.35)}" text-anchor="${o.anchor ?? "middle"}" font-size="${size}"${o.bold ? ' font-weight="600"' : ""}${o.id ? ` data-id="${esc(o.id)}"` : ""}`;
  const face = "font-family:var(--sans);font-variant-numeric:tabular-nums;";
  const rim = o.halo ? `<text ${attrs.replace(/ data-id="[^"]*"/, "")} aria-hidden="true" style="${face}fill:var(--paper);stroke:var(--paper);stroke-width:5">${body}</text>` : "";
  return `${rim}<text ${attrs} stroke="none" style="${face}fill:${WORDS[o.role ?? "ink"]}">${body}</text>`;
}

/** Lines of text beside a point, on one side of it. */
export function beside([x, y]: Point, side: Side, words: string | readonly string[], away = 16, o: TextOptions = {}): string {
  const lines = typeof words === "string" ? [words] : words;
  const step = (o.size ?? 13.5) * 1.3;
  const half = ((lines.length - 1) * step) / 2;
  const at: Point = side === "above" ? [x, y - away - 2 * half] : side === "below" ? [x, y + away] : [x + (side === "left" ? -away : away), y - half];
  const anchor = side === "left" ? "end" : side === "right" ? "start" : "middle";
  return lines.map((l, i) => text([at[0], at[1] + i * step], l, { anchor, ...o })).join("");
}

// ---- Parts with two ends

const angle = (a: Point, b: Point): number => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
const length = (a: Point, b: Point): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const along = (a: Point, b: Point, t = 0.5): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const level = (a: Point, b: Point): boolean => Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);

/** Leads from a and b to a body `size` long, drawn from x = 0 to size on y = 0. */
function between(kind: string, a: Point, b: Point, size: number, body: string, high: number, o: PartOptions, upright = ""): string {
  const whole = length(a, b);
  if (whole < size) throw new Error(`a ${kind} needs ${size} units, and got ${r2(whole)}`);
  const lead = (whole - size) / 2;
  const leads = lead > 0 ? stroke(line([0, 0], [lead, 0]) + line([whole - lead, 0], [whole, 0])) : "";
  const mid = along(a, b);
  const turned = `<g transform="translate(${r2(a[0])} ${r2(a[1])}) rotate(${r2(angle(a, b))})">${leads}<g transform="translate(${r2(lead)} 0)">${body}</g></g>`;
  const still = upright ? `<g transform="translate(${r2(mid[0])} ${r2(mid[1])})">${upright}</g>` : "";
  const side = o.side ?? (level(a, b) ? "above" : "right");
  const words = o.label ? beside(mid, side, o.label, o.away ?? high + (side === "above" || side === "below" ? 10 : 7)) : "";
  return group(kind, turned + still + words, o);
}

const zigzag = (n: number, half: number): string => {
  const dx = n / 12;
  const peaks = Array.from({ length: 6 }, (_, i): Point => [dx * (2 * i + 1), i % 2 ? half : -half]);
  return line([0, 0], ...peaks, [n, 0]);
};
export const resistor = (a: Point, b: Point, o: PartOptions = {}): string => between("resistor", a, b, 38, stroke(zigzag(38, 6.5)), 7, o);

export const capacitor = (a: Point, b: Point, o: PartOptions = {}): string => between("capacitor", a, b, 6.5, stroke(line([0, -11], [0, 11]) + line([6.5, -11], [6.5, 11]), 2.1), 11, o);

export const inductor = (a: Point, b: Point, o: PartOptions = {}): string => between("inductor", a, b, 44, stroke(`M0 0${"a5.5 5.8 0 0 1 11 0".repeat(4)}`), 7, o);

/** `a` is the + end. */
export function battery(a: Point, b: Point, o: PartOptions & { cells?: number; signs?: boolean } = {}): string {
  const cells = o.cells ?? 2;
  const size = cells * 10 - 5;
  const plates = Array.from({ length: cells }, (_, i) => stroke(line([i * 10, -12], [i * 10, 12])) + stroke(line([i * 10 + 5, -5.5], [i * 10 + 5, 5.5]), 3.2)).join("");
  const plus = o.signs === false ? "" : stroke(line([-10.5, -9], [-4.5, -9]) + line([-7.5, -12], [-7.5, -6]), 1.3);
  return between("battery", a, b, size, plates + plus, 12, o);
}

const circle = (r: number): string => `<circle cx="${r}" cy="0" r="${r}"/>`;
/** + and − that stay upright, centred on two points. */
const signs = (p: Point, m: Point, width = 1.5): string =>
  stroke(line([p[0] - 3.5, p[1]], [p[0] + 3.5, p[1]]) + line([p[0], p[1] - 3.5], [p[0], p[1] + 3.5]) + line([m[0] - 3.5, m[1]], [m[0] + 3.5, m[1]]), width);
/** A constant voltage source. `a` is the + end. */
export function source(a: Point, b: Point, o: PartOptions = {}): string {
  const n = length(a, b) || 1;
  const toA: Point = [((a[0] - b[0]) / n) * 8.5, ((a[1] - b[1]) / n) * 8.5];
  return between("source", a, b, 34, circle(17), 17, o, signs(toA, [-toA[0], -toA[1]]));
}
export const acSource = (a: Point, b: Point, o: PartOptions = {}): string => between("ac", a, b, 34, circle(17), 17, o, stroke("M-9 0C-6 -9.5 -3 -9.5 0 0S6 9.5 9 0"));
/** The arrow, and so the current, points from a to b. */
export const currentSource = (a: Point, b: Point, o: PartOptions = {}): string => between("isource", a, b, 34, circle(17) + stroke(line([7, 0], [22, 0])) + solid("M27.5 0L20 -4V4Z"), 17, o);

/** A voltmeter or an ammeter as a symbol: a letter in a circle. */
export const meterSymbol = (a: Point, b: Point, letter: "V" | "A", o: PartOptions = {}): string =>
  between("meter", a, b, 30, circle(15), 15, { role: letter === "V" ? "volts" : "amps", ...o }, text([0, 0], letter, { role: letter === "V" ? "volts" : "amps", bold: true, size: 14 }));

export function switchPart(a: Point, b: Point, o: PartOptions & { closed?: boolean } = {}): string {
  const contact = (x: number): string => `<circle cx="${x}" cy="0" r="2.6" style="fill:var(--paper)"/>`;
  const blade = stroke(o.closed ? line([2.6, -1.2], [29.4, -1.2]) : line([2.2, -1.6], [27.5, -14]), 2);
  return between("switch", a, b, 32, contact(0) + contact(32) + blade, o.closed ? 6 : 15, o);
}

/** The arrow points from a, the anode, to b. */
export function diode(a: Point, b: Point, o: PartOptions & { zener?: boolean; led?: boolean } = {}): string {
  const bar = o.zener ? "M10 -9.5L14 -7.5V7.5L18 9.5" : line([14, -7.5], [14, 7.5]);
  const ray = (x: number): string => stroke(line([x, -10], [x + 6, -17]), 1.3) + solid(`M${x + 8} -19.4L${x + 7.1} -14.6L${x + 3.5} -17.6Z`).replace("/>", ' stroke-width="0.6"/>');
  const body = solid("M0 -7.5V7.5L14 0Z") + stroke(bar, 2) + (o.led ? ray(4) + ray(11) : "");
  return between(o.led ? "led" : "diode", a, b, 14, body, o.led ? 19 : 9, o);
}
export const led = (a: Point, b: Point, o: PartOptions = {}): string => diode(a, b, { ...o, led: true });

/** A plain box: any impedance, or a part whose inside doesn't matter. */
export const box = (a: Point, b: Point, o: PartOptions = {}): string => between("box", a, b, 38, `<rect x="0" y="-8" width="38" height="16" rx="1"/>`, 9, o);

// ---- Parts with three ends, drawn round an origin. pins() says where to join wires.

export type Three = "npn" | "pnp" | "nmos" | "pmos" | "opamp";
export interface ThreeOptions {
  /** Degrees, clockwise. */
  turn?: number;
  /** Mirror left to right, before turning. */
  flip?: boolean;
  label?: string | readonly string[];
  side?: Side;
  role?: Role;
  id?: string;
  /** PMOS: the small circle on the gate. */
  bubble?: boolean;
  /** Op-amp: + on top. */
  plusOnTop?: boolean;
}

const PINS: Record<Three, Record<string, Point>> = {
  npn: { b: [-30, 0], c: [10, -30], e: [10, 30] },
  pnp: { b: [-30, 0], e: [10, -30], c: [10, 30] },
  nmos: { g: [-30, 0], d: [10, -30], s: [10, 30] },
  pmos: { g: [-30, 0], s: [10, -30], d: [10, 30] },
  opamp: { minus: [-40, -12], plus: [-40, 12], out: [40, 0], high: [0, -30], low: [0, 30] },
};

/** Where the ends of a three-ended part are, after its turn and flip. */
export function pins(kind: Three, [x, y]: Point, o: ThreeOptions = {}): Record<string, Point> {
  const t = ((o.turn ?? 0) * Math.PI) / 180;
  const place = ([px, py]: Point): Point => {
    const fx = o.flip ? -px : px;
    return [Math.round((x + fx * Math.cos(t) - py * Math.sin(t)) * 1e6) / 1e6, Math.round((y + fx * Math.sin(t) + py * Math.cos(t)) * 1e6) / 1e6];
  };
  const named = Object.fromEntries(Object.entries(PINS[kind]).map(([k, p]) => [k, place(p)]));
  return kind === "opamp" && o.plusOnTop ? { ...named, minus: named.plus, plus: named.minus } : named;
}

function three(kind: Three, at: Point, body: string, high: number, o: ThreeOptions): string {
  const turned = `<g transform="translate(${r2(at[0])} ${r2(at[1])})${o.turn ? ` rotate(${o.turn})` : ""}${o.flip ? " scale(-1 1)" : ""}">${body}</g>`;
  return group(kind, turned + (o.label ? beside(at, o.side ?? "right", o.label, high + 6) : ""), o);
}
/** An arrowhead with its tip at p, pointing in direction d (degrees). */
const head = ([x, y]: Point, d: number, size = 7): string => `<path transform="translate(${r2(x)} ${r2(y)}) rotate(${r2(d)})" d="M0 0L${-size} ${r2(-size * 0.48)}V${r2(size * 0.48)}Z" fill="currentColor" stroke-width="0.6"/>`;

function bjt(kind: "npn" | "pnp", at: Point, o: ThreeOptions): string {
  const slope = angle([-6, 4.5], [10, 15]);
  const arrow = kind === "npn" ? head([8.2, 13.8], slope) : head([-3.6, -6.1], 180 - slope);
  return three(kind, at, `<circle cx="1" cy="0" r="18"/>${stroke(line([-30, 0], [-6, 0]) + line([-6, -4.5], [10, -15], [10, -30]) + line([-6, 4.5], [10, 15], [10, 30]))}${stroke(line([-6, -10], [-6, 10]), 2.6)}${arrow}`, 19, o);
}
export const npn = (at: Point, o: ThreeOptions = {}): string => bjt("npn", at, o);
export const pnp = (at: Point, o: ThreeOptions = {}): string => bjt("pnp", at, o);

function mos(kind: "nmos" | "pmos", at: Point, o: ThreeOptions): string {
  const ring = kind === "pmos" && o.bubble;
  const gate = ring ? `${stroke(line([-30, 0], [-15, 0]))}<circle cx="-11.8" cy="0" r="3.2"/>` : stroke(line([-30, 0], [-8, 0]));
  const channel = stroke(line([-2.5, -9], [10, -9], [10, -30]) + line([-2.5, 9], [10, 9], [10, 30]));
  const arrow = kind === "nmos" ? head([8, 9], 0) : head([-0.5, -9], 180);
  return three(kind, at, `${gate}${stroke(line([-8, -9], [-8, 9]))}${stroke(line([-2.5, -12.5], [-2.5, 12.5]), 2.6)}${channel}${arrow}`, 11, o);
}
/** The arrow is on the source and shows which way current flows. */
export const nmos = (at: Point, o: ThreeOptions = {}): string => mos("nmos", at, o);
export const pmos = (at: Point, o: ThreeOptions = {}): string => mos("pmos", at, o);

export function opamp(at: Point, o: ThreeOptions = {}): string {
  const sign = (y: number, plus: boolean): string => stroke(line([-20.5, y], [-13.5, y]) + (plus ? line([-17, y - 3.5], [-17, y + 3.5]) : ""), 1.5);
  const body = `${stroke("M-26 -28V28L28 0Z")}${stroke(line([-40, -12], [-26, -12]) + line([-40, 12], [-26, 12]) + line([28, 0], [40, 0]))}${sign(-12, !!o.plusOnTop)}${sign(12, !o.plusOnTop)}`;
  return three("opamp", at, body, 30, o);
}

// ---- Wires and marks

export const wire = (...points: Point[]): string => `<path class="sch-wire" d="${line(...points)}"/>`;
/** Where wires that cross are joined. */
export const dot = ([x, y]: Point): string => `<circle class="sch-dot" cx="${r2(x)}" cy="${r2(y)}" r="3" fill="currentColor" stroke="none"/>`;
/** An open terminal, to connect something to. */
export const terminal = ([x, y]: Point, label?: string, side: Side = "right"): string =>
  `<circle class="sch-terminal" cx="${r2(x)}" cy="${r2(y)}" r="3.4" style="fill:var(--paper)"/>${label ? beside([x, y], side, label, side === "above" || side === "below" ? 15 : 10) : ""}`;
export const ground = ([x, y]: Point, o: { turn?: number } = {}): string =>
  `<g class="sch-ground" transform="translate(${r2(x)} ${r2(y)})${o.turn ? ` rotate(${o.turn})` : ""}">${stroke(`${line([0, 0], [0, 8])}${line([-10, 8], [10, 8])}${line([-6, 12], [6, 12])}${line([-2, 16], [2, 16])}`)}</g>`;

/** A current: an arrowhead on the wire from a to b, with its value beside it. */
export function current(a: Point, b: Point, label = "", o: { side?: Side; away?: number; at?: number; id?: string } = {}): string {
  const mid = along(a, b, o.at ?? 0.5);
  const d = angle(a, b);
  const tip: Point = [mid[0] + 5 * Math.cos((d * Math.PI) / 180), mid[1] + 5 * Math.sin((d * Math.PI) / 180)];
  const side = o.side ?? (level(a, b) ? "above" : "right");
  return group("current", head(tip, d, 10) + (label ? beside(mid, side, label, o.away ?? (level(a, b) ? 14 : 10), { role: "amps" }) : ""), { role: "amps", id: o.id });
}

/** A voltage between two points: + at a, − at b and the value in the middle, all to one side of what is there. */
export function volts(a: Point, b: Point, label = "", o: { side?: Side; away?: number; id?: string } = {}): string {
  const flat = level(a, b);
  const side = o.side ?? (flat ? "below" : "left");
  const away = o.away ?? 16;
  const [dx, dy] = side === "above" ? [0, -away] : side === "below" ? [0, away] : side === "left" ? [-away, 0] : [away, 0];
  const n = length(a, b);
  const shift = ([x, y]: Point): Point => [x + dx, y + dy];
  const [p, m] = [shift(along(a, b, Math.min(8 / n, 0.5))), shift(along(b, a, Math.min(8 / n, 0.5)))];
  const mid = shift(along(a, b));
  const words = label ? text(mid, label, { role: "volts", anchor: flat ? "middle" : side === "left" ? "end" : "start" }) : "";
  return group("volts", signs(p, m) + words, { role: "volts", id: o.id });
}

// ---- A meter with two probes

export interface ProbeOptions {
  /** The + probe is solid, the − probe hollow. */
  end: "+" | "−";
  /** Degrees the handle leans: 0 is to the right, 90 down. */
  lean?: number;
  /** How far the lead runs on along the handle, and how far it comes down into the jack. */
  reach?: [number, number];
  /** Where its lead goes, usually jacks(at)["+"]. */
  to?: Point;
  role?: Role;
  id?: string;
}
export const PROBE = 54;
export function probe(at: Point, o: ProbeOptions): string {
  const lean = o.lean ?? 45;
  const t = (lean * Math.PI) / 180;
  const tail: Point = [at[0] + PROBE * Math.cos(t), at[1] + PROBE * Math.sin(t)];
  let lead = "";
  if (o.to) {
    const even = Math.max(18, length(tail, o.to) * 0.45);
    const [out, down] = o.reach ?? [even, even];
    const from: Point = [tail[0] + out * Math.cos(t), tail[1] + out * Math.sin(t)];
    lead = `<path class="sch-lead" d="M${r2(tail[0])} ${r2(tail[1])}C${r2(from[0])} ${r2(from[1])} ${r2(o.to[0])} ${r2(o.to[1] - down)} ${r2(o.to[0])} ${r2(o.to[1])}" stroke-width="2.2" opacity="0.75"/>`;
  }
  const plus = o.end === "+";
  const sign = stroke(line([35, -2.6], [35, 2.6]) + (plus ? line([32.4, 0], [37.6, 0]) : ""), 1.5).replace("/>", ` style="stroke:${plus ? "var(--paper)" : "currentColor"}"/>`);
  const handle = `<path d="M0 0L13 -1.3V1.3Z" fill="currentColor" stroke-width="1"/><path d="M13 -3.2L19 -5.5H${PROBE - 4}Q${PROBE} -5.5 ${PROBE} -1.5V1.5Q${PROBE} 5.5 ${PROBE - 4} 5.5H19L13 3.2Z" style="fill:${plus ? "currentColor" : "var(--paper)"}"/>`;
  return group("probe", `${lead}<g transform="translate(${r2(at[0])} ${r2(at[1])}) rotate(${r2(lean)})">${handle}${sign}</g>`, { role: o.role ?? "volts", id: o.id });
}

const METER = [104, 46] as const;
export const jacks = ([x, y]: Point): { "+": Point; "−": Point } => ({ "+": [x + 22, y - METER[1] / 2], "−": [x - 22, y - METER[1] / 2] });
/** The meter itself, centred on `at`. */
export function meter([x, y]: Point, reading: string, o: { role?: Role; id?: string } = {}): string {
  const role = o.role ?? "volts";
  const [w, h] = METER;
  const j = jacks([x, y]);
  const socket = (p: Point): string => `<circle cx="${r2(p[0])}" cy="${r2(p[1])}" r="3" fill="currentColor"/>`;
  return group("reading", `<rect x="${r2(x - w / 2)}" y="${r2(y - h / 2)}" width="${w}" height="${h}" rx="7" style="fill:var(--wash)"/>${socket(j["+"])}${socket(j["−"])}${text([x, y + 1.5], reading, { role, size: 19, bold: true })}`, { role, id: o.id });
}

// ---- Numbers

const PREFIX: [number, string][] = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];
/** si(0.00755, "A") is "7.55 mA". Zeros at the end go, so 100.0 is "100"; the minus sign is a real one. */
export function si(x: number, unit: string, digits = 3): string {
  if (!Number.isFinite(x)) return `– ${unit}`;
  if (Math.abs(x) < 1e-12) return `0 ${unit}`;
  const rounded = Number(Math.abs(x).toPrecision(digits));
  const [scale, prefix] = PREFIX.find(([s]) => rounded >= s) ?? PREFIX[PREFIX.length - 1];
  return `${x < 0 ? "−" : ""}${Number((rounded / scale).toPrecision(digits))} ${prefix}${unit}`;
}

// ---- The solver: Kirchhoff's current law at every node, at DC or at one frequency

export interface Complex { re: number; im: number }
export const cx = (re: number, im = 0): Complex => ({ re, im });
const add = (a: Complex, b: Complex): Complex => cx(a.re + b.re, a.im + b.im);
const sub = (a: Complex, b: Complex): Complex => cx(a.re - b.re, a.im - b.im);
const mul = (a: Complex, b: Complex): Complex => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: Complex, b: Complex): Complex => {
  const d = b.re * b.re + b.im * b.im;
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
export const size = (z: Complex): number => Math.hypot(z.re, z.im);
export const degrees = (z: Complex): number => (Math.atan2(z.im, z.re) * 180) / Math.PI;

/** R in ohms, C in farads, L in henries. V: volts of a above b. I: amps from a to b through the source.
 *  "wire" is a closed switch or an ammeter: 0 V across it, and its current can be read. */
export interface Part {
  id: string;
  kind: "R" | "C" | "L" | "V" | "I" | "wire";
  a: string;
  b: string;
  value?: number | Complex;
}
export interface Answer<T> {
  /** Volts of a node above ground; NaN when nothing ties it to ground. */
  at: (node: string) => T;
  /** Volts of one node above another; NaN between separate circuits. */
  between: (a: string, b: string) => T;
  /** Volts across a part, its a end above its b end. */
  across: (id: string) => T;
  /** Amps through a part from a to b. */
  through: (id: string) => T;
  /** Watts the part takes in: negative for a source that supplies. At AC, the average for peak-valued phasors. */
  power: (id: string) => number;
}

export function solveAc(parts: readonly Part[], omega: number, ground = "0"): Answer<Complex> {
  const NONE = cx(NaN, NaN);
  const value = (p: Part): Complex => (typeof p.value === "number" ? cx(p.value) : (p.value ?? cx(0)));
  const admittance = (p: Part): Complex | null => {
    if (p.kind === "R") return div(cx(1), value(p));
    if (p.kind === "C") return mul(cx(0, omega), value(p));
    if (p.kind === "L" && omega !== 0) return div(cx(1), mul(cx(0, omega), value(p)));
    return null;
  };
  // Parts that fix a voltage get their own current as an unknown.
  const fixes = parts.filter((p) => p.kind === "V" || p.kind === "wire" || (p.kind === "L" && omega === 0));
  // Nodes that some part ties together share an island, and each island has its own zero.
  const parent = new Map<string, string>();
  const root = (n: string): string => {
    if (!parent.has(n)) parent.set(n, n);
    const up = parent.get(n)!;
    return up === n ? n : root(up);
  };
  root(ground);
  for (const p of parts) {
    const [a, b] = [root(p.a), root(p.b)];
    if (a !== b && p.kind !== "I" && !(p.kind === "C" && omega === 0)) parent.set(a === root(ground) ? b : a, a === root(ground) ? a : b);
  }
  const nodes = [...parent.keys()];
  const free = nodes.filter((n) => root(n) !== n);
  const at = new Map(free.map((n, i) => [n, i]));
  const n = free.length + fixes.length;
  const A = Array.from({ length: n }, () => Array.from({ length: n + 1 }, () => cx(0)));
  const put = (r: number | undefined, c: number | undefined, v: Complex): void => {
    if (r !== undefined && c !== undefined) A[r][c] = add(A[r][c], v);
  };
  for (const p of parts) {
    const [a, b] = [at.get(p.a), at.get(p.b)];
    const y = admittance(p);
    if (y) {
      put(a, a, y);
      put(b, b, y);
      put(a, b, sub(cx(0), y));
      put(b, a, sub(cx(0), y));
    } else if (p.kind === "I") {
      put(a, n, sub(cx(0), value(p)));
      put(b, n, value(p));
    }
  }
  fixes.forEach((p, i) => {
    const row = free.length + i;
    for (const [node, sign] of [[at.get(p.a), 1], [at.get(p.b), -1]] as const) {
      put(node, row, cx(sign));
      put(row, node, cx(sign));
    }
    if (p.kind === "V") A[row][n] = value(p);
  });
  // Gauss-Jordan with pivoting.
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (size(A[r][c]) > size(A[best][c])) best = r;
    if (size(A[best][c]) < 1e-13) throw new Error("no single answer: some sources or wires form a loop of their own");
    [A[c], A[best]] = [A[best], A[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = div(A[r][c], A[c][c]);
      if (k.re || k.im) for (let j = c; j <= n; j++) A[r][j] = sub(A[r][j], mul(k, A[c][j]));
    }
  }
  const x = A.map((row, i) => div(row[n], row[i]));
  const local = (node: string): Complex => (at.has(node) ? x[at.get(node)!] : cx(0));
  const apart = (a: string, b: string): Complex => (root(a) === root(b) ? sub(local(a), local(b)) : NONE);
  const find = (id: string): Part => {
    const p = parts.find((q) => q.id === id);
    if (!p) throw new Error(`no part ${id}`);
    return p;
  };
  const through = (p: Part): Complex => {
    const y = admittance(p);
    if (y) return p.kind === "C" && omega === 0 ? cx(0) : mul(y, sub(local(p.a), local(p.b)));
    return p.kind === "I" ? value(p) : x[free.length + fixes.indexOf(p)];
  };
  // A current source whose current can't come back leaves some node out of balance.
  const net = new Map<string, Complex>();
  let most = 0;
  for (const p of parts) {
    const i = through(p);
    most = Math.max(most, size(i));
    net.set(p.a, sub(net.get(p.a) ?? cx(0), i));
    net.set(p.b, add(net.get(p.b) ?? cx(0), i));
  }
  if ([...net.values()].some((v) => size(v) > 1e-6 * most + 1e-15)) throw new Error("a current source has no way back for its current");
  return {
    at: (node) => apart(node, ground),
    between: apart,
    across: (id) => apart(find(id).a, find(id).b),
    through: (id) => through(find(id)),
    power: (id) => {
      const [v, i] = [apart(find(id).a, find(id).b), through(find(id))];
      return (v.re * i.re + v.im * i.im) / (omega === 0 ? 1 : 2);
    },
  };
}

/** The same at DC, in plain numbers: capacitors are open and inductors are wires. */
export function solve(parts: readonly Part[], ground = "0"): Answer<number> {
  const s = solveAc(parts, 0, ground);
  return { at: (n) => s.at(n).re, between: (a, b) => s.between(a, b).re, across: (id) => s.across(id).re, through: (id) => s.through(id).re, power: s.power };
}
