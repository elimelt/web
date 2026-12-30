// Markup for the probes figure: the schematic with every reading taken so far
// written on it, the meter, and the three checks for both switch positions.

import { current, dot, drawing, jacks, meter, PROBE, probe, resistor, source, switchPart, text, wire, type Point, type Role } from "#lib/schematic.ts";
import { CUTS, EVERY, OHMS, START, SUPPLY, X, Y, checks, display, known, watts, type Amp, type PartName, type Reading, type State, type Volt } from "./model.ts";

const METER_AT: Point = [132, 312];
const NAMES: Record<Reading, string> = {
  v1: "Volts across R1",
  v2: "Volts across R2",
  vL: "Volts across the load",
  i1: "Amps out of the source",
  i2: "Amps through R2",
  iL: "Amps through the load",
};

const tenth = (x: number): string => String(Math.round(Math.abs(x) * 10) / 10);
export const number = (x: number, unit: "V" | "A" | "W"): string => (unit === "W" ? String(Math.round(x)) : `${x < -0.05 ? "−" : ""}${tenth(x)}`);

/** Something to tap: a finger-sized area under the words. */
const button = (act: string, name: string, [x, y, w, h]: number[], body = ""): string =>
  `<g class="pr-tap" role="button" tabindex="0" data-do="${act}" aria-label="${name}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" stroke="none" fill="transparent"/>${body}</g>`;

function reading(s: State, r: Reading, [x, y]: Point, anchor: "start" | "middle" = "start"): string {
  const unit = r[0] === "v" ? "V" : "A";
  const role: Role = unit === "V" ? "volts" : "amps";
  const x0 = known(s, r);
  if (x0 !== null) return text([x, y], `${number(x0, unit)} ${unit}`, { role, anchor });
  const left = anchor === "middle" ? x - 17 : x - 4;
  return `<rect class="pr-blank" x="${left}" y="${y - 9.5}" width="34" height="19" rx="4" stroke="none" style="fill:var(--accent-wash)"/>${text([x, y], `? ${unit}`, { role, anchor })}`;
}
const heat = (s: State, part: PartName, at: Point, anchor: "start" | "middle" = "start"): string => {
  const w = watts(s, part);
  return w === null ? "" : text(at, `${number(w, "W")} W`, { role: "heat", anchor });
};
/** A glow behind a resistor, as wide as its watts, on one scale. */
const glow = (s: State, part: PartName, a: Point, b: Point): string => {
  const w = watts(s, part);
  return w ? `<path class="pr-glow" d="M${a.join(" ")}L${b.join(" ")}" style="stroke:var(--c-red);stroke-width:${(6 + w * 0.026).toFixed(1)};opacity:0.24"/>` : "";
};

function column(s: State, part: "r2" | "load", x: number, v: Volt, i: Amp): string {
  const name = part === "r2" ? "R_2" : "load";
  const at = x + 19;
  return (
    glow(s, part, [x, Y.part - 13], [x, Y.part + 13]) +
    wire([x, Y.top], [x, Y.part - 25]) +
    resistor([x, Y.part - 25], [x, Y.part + 25]) +
    wire([x, Y.part + 25], [x, Y.bottom]) +
    current([x, 98], [x, 116]) +
    button(i, NAMES[i], [x - 14, 58, 76, 62], reading(s, i, [x + 12, 107])) +
    button(v, NAMES[v], [x - 14, 126, 82, 72], text([at, Y.part - 26], name, { anchor: "start" }) + text([at, Y.part - 9], `${OHMS[part]} Ω`, { anchor: "start" }) + reading(s, v, [at, Y.part + 9])) +
    heat(s, part, [at, Y.part + 27])
  );
}

export function schematic(s: State): string {
  const { value: shown, unit } = display(s);
  const role: Role = unit === "V" ? "volts" : "amps";
  const jack = jacks(METER_AT);
  const [plusAt, minusAt] = s.cut ? CUTS[s.cut] : [s.plus.at, s.minus.at];
  const [plusLean, minusLean] = s.cut ? { i1: [20, 48], i2: [152, 118], iL: [156, 124] }[s.cut] : [s.plus.lean, s.minus.lean];
  const gap = s.cut ? `<path d="M${plusAt.join(" ")}L${minusAt.join(" ")}" style="stroke:var(--paper)" stroke-width="5" stroke-linecap="butt"/>${dot(plusAt)}${dot(minusAt)}` : "";
  /** A finger is wider than a probe. */
  const grip = ([x, y]: Point, lean: number): string => {
    const t = (lean * Math.PI) / 180;
    const to = (r: number): string => `${(x + r * Math.cos(t)).toFixed(1)} ${(y + r * Math.sin(t)).toFixed(1)}`;
    return `<path d="M${to(16)}L${to(PROBE)}" stroke="transparent" stroke-width="26"/>`;
  };
  const hand = (end: "+" | "−", at: Point, lean: number, reach?: [number, number]): string =>
    `<g class="pr-probe" role="button" tabindex="0" data-probe="${end}" aria-label="${end === "+" ? "Plus" : "Minus"} probe: arrow keys move it to the next node">${probe(at, { end, lean, to: jack[end], reach, role })}${grip(at, lean)}</g>`;
  const label =
    `A ${SUPPLY} V source feeds R1, 1 ohm, then R2, 10 ohms. A switch can connect a 10 ohm load across R2; it is ${s.closed ? "closed" : "open"}. The meter reads ${number(shown, unit)} ${unit === "V" ? "volts" : "amps"}.`;
  return drawing(
    [378, 340],
    label,
    source([X.source, Y.part - 25], [X.source, Y.part + 25]),
    wire([X.source, Y.part + 25], [X.source, Y.bottom], [X.load, Y.bottom]),
    text([X.source + 24, Y.part - 9], `${SUPPLY} V`, { role: "volts", anchor: "start" }),
    heat(s, "supply", [X.source + 24, Y.part + 9]),
    current([X.source, 218], [X.source, 200]),
    button("i1", NAMES.i1, [X.source - 14, 184, 76, 44], reading(s, "i1", [X.source + 12, 209])),
    button("i1", NAMES.i1, [X.source + 14, 222, 70, 28]).replace('tabindex="0"', 'tabindex="-1" aria-hidden="true"'),
    wire([X.source, Y.part - 25], [X.source, Y.top], [90, Y.top]),
    glow(s, "r1", [105, Y.top], [131, Y.top]),
    resistor([90, Y.top], [146, Y.top]),
    wire([146, Y.top], [X.r2, Y.top]),
    button("v1", NAMES.v1, [84, 18, 68, 62], text([118, Y.top - 19], "R_1 = 1 Ω") + reading(s, "v1", [118, Y.top + 21], "middle")),
    heat(s, "r1", [118, Y.top + 39], "middle"),
    switchPart([X.r2, Y.top], [X.load, Y.top], { closed: s.closed }),
    column(s, "r2", X.r2, "v2", "i2"),
    column(s, "load", X.load, "vL", "iL"),
    dot([X.r2, Y.top]),
    dot([X.r2, Y.bottom]),
    button("switch", s.closed ? "Open the switch" : "Close the switch", [212, 0, 80, 62], `<g class="pr-word">${text([252, s.closed ? 26 : 16], s.closed ? "open it" : "close it", { size: 13.5 })}</g>`),
    gap,
    meter(METER_AT, `${number(shown, unit)} ${unit}`, { role }),
    hand("−", minusAt, minusLean, s.cut ? undefined : s.minus.reach),
    hand("+", plusAt, plusLean),
  ).replace('role="img"', 'role="group"');
}

const LAWS = [
  ["volts", "Volts, round the loop", "V", ["=", "+", ""]],
  ["amps", "Amps, at the dot", "A", ["", "=", "+"]],
  ["watts", "Watts, out and in", "W", ["=", "+", "+"]],
] as const;

/** The checks: one column for each part, so that both switch positions line up. */
export function table(s: State): string {
  const rows = LAWS.map(([law, title, unit, signs]) => {
    const line = (closed: boolean): string => {
      const seen = !closed || s.seenClosed;
      const v = checks(s, closed)[law];
      const cells = law === "volts" ? [v[0], v[1], v[2], undefined] : law === "amps" ? [undefined, v[0], v[1], v[2]] : v;
      const td = cells
        .map((x, i) => {
          const sign = i ? `<td class="pr-sign">${cells[i] === undefined || cells[i - 1] === undefined ? "" : signs[i - 1]}</td>` : "";
          return `${sign}<td>${x === undefined ? "" : x === null ? `<span class="${seen ? "pr-ask" : "pr-none"}">${seen ? "?" : "·"}</span>` : number(x, unit)}</td>`;
        })
        .join("");
      return `<tr class="pr-${law}${closed === s.closed ? " pr-now" : ""}"><th scope="row">${closed ? "closed" : "open"}</th>${td}</tr>`;
    };
    return `<tbody><tr><th class="pr-law" scope="rowgroup" colspan="8">${title}</th></tr>${line(false)}${line(true)}</tbody>`;
  }).join("");
  return `<table><thead><tr><th scope="col">switch</th><th scope="col">source</th><td></td><th scope="col">R<sub>1</sub></th><td></td><th scope="col">R<sub>2</sub></th><td></td><th scope="col">load</th></tr></thead>${rows}</table>`;
}

/** What the meter is doing, for a screen reader. */
export function spoken(s: State): string {
  const { value: x, unit } = display(s);
  return `${s.cut ? NAMES[s.cut] : "Between the probes"}: ${number(x, unit)} ${unit === "V" ? "volts" : "amps"}, switch ${s.closed ? "closed" : "open"}.`;
}

export const render = (s: State = START): string =>
  `<div class="pr-draw"><div data-part="drawing">${schematic(s)}</div><p class="pr-hint">${s.taken.size === EVERY.length ? "Tap the switch to open or close it, tap any part to read it, or drag a probe." : "Tap a <b>?</b> or any part to read it, or drag a probe."}</p></div>
<div class="pr-checks" data-part="checks">${table(s)}</div><p class="pr-spoken" data-part="spoken" aria-live="polite"></p>`;

