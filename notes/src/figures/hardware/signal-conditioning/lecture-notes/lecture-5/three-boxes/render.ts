// Markup for the three boxes: what is hung on them, what a meter reads, and
// every reading so far on one plot of current against voltage.

import { currentSource, drawing, resistor, si, source, terminal, text, wire, type Point } from "#lib/schematic.ts";
import { BOXES, LOADS, START, read, type Box, type State } from "./model.ts";

const ROW = 112;
const TOP = 20;
const BOTTOM = 88;
/** Where the two terminals sit, and the load beyond them. */
const EDGE = 190;
const LOAD = 226;

export const name = (ohms: number): string => (ohms === 0 ? "a short" : ohms === Infinity ? "nothing" : si(ohms, "Ω"));
const volts = (v: number): string => `${v.toFixed(2)} V`;
const amps = (i: number): string => `${(Math.abs(i) * 1000).toFixed(2)} mA`;
export const milliwatts = (w: number): string => `${Math.round(w * 1e4) / 10} mW`.replace(".0 ", " ");

/** One mark for each box, made so that all three can be seen on the same spot. */
const mark = (box: Box, [x, y]: Point): string => {
  const at = `cx="${x.toFixed(1)}" cy="${y.toFixed(1)}"`;
  if (box === "A") return `<circle ${at} r="2.8" fill="currentColor" stroke="none"/>`;
  return `<circle ${at} r="${box === "B" ? 6 : 9.5}" fill="none" stroke-width="${box === "B" ? 2 : 1.3}"/>`;
};

const glow = (watts: number, a: Point, b: Point): string =>
  watts > 1e-6 ? `<path class="tb-glow" d="M${a.join(" ")}L${b.join(" ")}" style="stroke:var(--c-red);stroke-width:${(9 + watts * 700).toFixed(1)};opacity:0.24" stroke-linecap="round"/>` : "";

function circuit(box: Box, y: number, heat: Record<string, number>): string {
  const [t, b] = [y + TOP, y + BOTTOM];
  const x = 40;
  const w = 122;
  const branch = 110;
  const small = { size: 12.5 };
  const upright = (px: number, id: string, label: string): string =>
    glow(heat[id], [px, t + 22], [px, b - 22]) + resistor([px, t], [px, b]) + text([px + 16, y + 54], label, { ...small, anchor: "start" });
  const across = (label: string): string => glow(heat.r1, [69, t], [93, t]) + resistor([x, t], [w, t]) + text([81, t + 20], label, small);
  const base = wire([x, b], [EDGE, b]);
  if (box === "C") return currentSource([x, b], [x, t]) + wire([x, t], [EDGE, t]) + base + upright(branch, "r1", "3 kΩ") + text([x + 23, y + 54], "3 mA", { ...small, anchor: "start" });
  const supply = source([x, t], [x, b]) + text([x + 23, y + 63], box === "A" ? "9 V" : "12 V", { ...small, anchor: "start" });
  if (box === "A") return supply + across("3 kΩ") + wire([w, t], [EDGE, t]) + base;
  return supply + across("4 kΩ") + wire([w, t], [EDGE, t]) + base + upright(branch, "r2", "12 kΩ");
}

function row(box: Box, i: number, s: State): string {
  const y = i * ROW;
  const [t, b] = [y + TOP, y + BOTTOM];
  const r = read(box, s.load);
  const lid = `<rect class="tb-lid" x="4" y="${y + 3}" width="${EDGE - 24}" height="${ROW - 9}" rx="7" style="fill:${s.open ? "none" : "var(--wash)"};stroke:var(--ink-3)" stroke-width="1.2"${s.open ? ' stroke-dasharray="3 5"' : ""}/>`;
  const hung = s.load === 0 ? wire([EDGE, t], [LOAD, t], [LOAD, b], [EDGE, b]) : s.load < Infinity ? wire([EDGE, t], [LOAD, t]) + resistor([LOAD, t], [LOAD, b]) + wire([LOAD, b], [EDGE, b]) : "";
  const inside = s.open ? circuit(box, y, r.heat) : wire([EDGE - 20, t], [EDGE, t]) + wire([EDGE - 20, b], [EDGE, b]);
  const at = LOAD + 22;
  const lines = s.open ? [y + 33, y + 53, y + 76] : [y + 44, y + 65, 0];
  return (
    lid +
    inside +
    hung +
    terminal([EDGE, t]) +
    terminal([EDGE, b]) +
    `<g class="tb-name">${s.open ? text([17, y + 17], box, { bold: true, size: 13 }) : text([78, y + 52], box, { bold: true, size: 25 }) + mark(box, [112, y + 53])}</g>` +
    text([at, lines[0]], volts(r.volts), { role: "volts", anchor: "start", size: 15 }) +
    text([at, lines[1]], amps(r.amps), { role: "amps", anchor: "start", size: 15 }) +
    (s.open ? text([at, lines[2]], `${milliwatts(r.inside)} of heat`, { role: "heat", anchor: "start" }) : "")
  );
}

export function boxes(s: State): string {
  const said = BOXES.map((b) => {
    const r = read(b, s.load);
    return `Box ${b}${s.open ? { A: ", 9 volts behind 3 kilohms", B: ", 12 volts, 4 and 12 kilohms as a divider", C: ", 3 milliamps beside 3 kilohms" }[b] : ""} reads ${volts(r.volts)} and ${amps(r.amps)}${s.open ? ` and gives off ${milliwatts(r.inside)}` : ""}.`;
  }).join(" ");
  return drawing([360, 3 * ROW - 4], `Three ${s.open ? "opened" : "sealed"} boxes with ${name(s.load)} across the terminals of each. ${said}`, ...BOXES.map((b, i) => row(b, i, s)));
}

const [L, R, T, B] = [34, 344, 24, 206];
const px = (v: number): number => L + (v / 9.6) * (R - L);
const py = (i: number): number => B - (i / 0.0032) * (B - T);

export function plot(s: State): string {
  const grid = [1, 2, 3].map((ma) => `<path d="M${L} ${py(ma / 1000).toFixed(1)}H${R}" style="stroke:var(--rule)" stroke-width="1"/>${text([L - 13, py(ma / 1000)], String(ma), { size: 12, role: "dim", anchor: "end" })}`).join("");
  const ticks = [0, 3, 6, 9].map((v) => text([px(v), B + 18], String(v), { size: 12, role: "dim" })).join("");
  const all = [...s.tried.filter((r) => r !== s.load), s.load];
  const dots = all
    .map((load) => {
      const now = load === s.load;
      const marks = BOXES.map((b) => {
        const r = read(b, load);
        return now ? mark(b, [px(r.volts), py(r.amps)]) : `<circle cx="${px(r.volts).toFixed(1)}" cy="${py(r.amps).toFixed(1)}" r="2.8" fill="currentColor" stroke="none"/>`;
      }).join("");
      return `<g class="${now ? "tb-now" : "tb-past"}"${now ? "" : ' style="color:var(--ink-3)"'}>${marks}</g>`;
    })
    .join("");
  const line = s.open ? `<path d="M${px(0)} ${py(0.003).toFixed(1)}L${px(9).toFixed(1)} ${py(0)}" style="stroke:var(--ink-3)" stroke-width="1.4"/>` : "";
  const now = read("B", s.load);
  return drawing(
    [360, 246],
    `Current against voltage at the terminals. The marks of all three boxes lie on the same spot, ${volts(now.volts)} and ${amps(now.amps)}. ${all.length > 2 ? `The ${all.length} loads tried so far lie on one straight line.` : ""}`,
    grid,
    `<path d="M${L} ${T - 4}V${B}H${R}" style="stroke:var(--ink-3)" stroke-width="1"/>`,
    ticks,
    text([L - 22, T - 16], "current, mA", { size: 12, role: "amps", anchor: "start" }),
    text([R, B + 34], "voltage, V", { size: 12, role: "volts", anchor: "end" }),
    line,
    dots,
  );
}

const key = (): string =>
  BOXES.map((b) => `<span><svg viewBox="-11 -11 22 22" width="20" height="20" fill="none" stroke="currentColor" aria-hidden="true">${mark(b, [0, 0])}</svg>${b}</span>`).join("");

export const spoken = (s: State): string => {
  const r = read("B", s.load);
  return `With ${name(s.load)}, all three read ${volts(r.volts)} and ${amps(r.amps)}.${s.open ? ` Heat inside: ${BOXES.map((b) => `${b} ${milliwatts(read(b, s.load).inside)}`).join(", ")}.` : ""}`;
};

/** Two on one page need two names for their sliders. */
export const render = (s: State = START, id = "boxes"): string => `<div data-part="boxes">${boxes(s)}</div>
<div class="tb-side"><div class="tb-load"><label for="tb-load-${id}">Across the terminals: <output data-part="name">${name(s.load)}</output></label>
<div class="tb-slide"><button type="button" data-load="short" disabled>a short</button><input id="tb-load-${id}" data-part="load" type="range" min="0" max="${LOADS.length - 1}" step="1" value="${LOADS.indexOf(s.load)}" aria-valuetext="${name(s.load)}" disabled><button type="button" data-load="nothing" disabled>nothing</button></div></div>
<div data-part="plot">${plot(s)}</div>
<div class="tb-foot"><p class="tb-key">${key()}</p><button type="button" data-part="lids" disabled>${s.open ? "Hide the circuits" : "Show the circuits"}</button></div></div>
<p class="tb-spoken" data-part="spoken" aria-live="polite"></p>`;
