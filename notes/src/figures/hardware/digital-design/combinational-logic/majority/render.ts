// Markup of the five circuits and of the truth table they share.

import type { Point } from "#lib/gates.ts";
import { layout, mirror, HALF, type Drawing } from "./drawing.ts";
import { conduct, inputsOf, INPUTS, levels, majority, MIRROR, NETLISTS, price, rowOf, run, term, type Bit, type Inputs, type Mos, type Step } from "./model.ts";

/** The row every drawing opens on: A = 0, B = 1, C = 1. */
export const START = 3;
/** Transistors in the first circuit; every tally is drawn against it. */
export const MOST = price("minterms");

const NAMES: Record<Step, string> = {
  minterms: "Four products of three, as read off the table",
  pairs: "Three pairs and an OR",
  nand: "The same circuit in NAND gates",
  factored: "One product factored out",
  transistors: "Majority as twelve transistors",
};
const FORMULA: Record<Step, string> = {
  minterms: "A′BC + AB′C<br>+ ABC′ + ABC",
  pairs: "AB + AC + BC",
  nand: "((AB)′ (AC)′ (BC)′)′",
  factored: "AC + B(A + C)",
  transistors: "((AC + B(A + C))′)′",
};

const poly = (p: Point[]): string => `M${p.map((q) => q.join(" ")).join("L")}`;
const cls = (v: Bit | null): string => (v === null ? "off" : v ? "one" : "zero");

function switches(at: Drawing["inputs"], v: Inputs): string {
  return INPUTS.map((n) => {
    const [x, y] = at[n];
    return `<g class="mj-in" data-in="${n}" role="button" tabindex="0" aria-pressed="${v[n] === 1}" aria-label="${n}"><rect class="mj-hit" x="${x - 21}" y="${y - 15}" width="42" height="34"/><rect class="mj-switch" x="${x - 17}" y="${y - 12}" width="34" height="24" rx="4"/><text x="${x}" y="${y}" dy="0.35em" text-anchor="middle">${n} <tspan data-value>${v[n]}</tspan></text></g>`;
  }).join("");
}

const lampSvg = ([x, y]: Point, m: Bit): string =>
  `<g class="mj-lamp" data-net="M"><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y}" dy="0.35em" text-anchor="middle" data-out>${m}</text></g>`;

function gates(d: Drawing, v: Inputs, net: Record<string, Bit>): string {
  const wires = d.wires.map((w) => `<path class="mj-wire ${cls(net[w.net])}" data-net="${w.net}" d="${poly(w.points)}"/>`).join("");
  const dots = d.dots.map((o) => `<circle class="mj-dot ${cls(net[o.net])}" data-net="${o.net}" cx="${o.at[0]}" cy="${o.at[1]}" r="2.8"/>`).join("");
  return `<svg viewBox="0 0 ${d.width} ${d.height}" role="group" aria-label="Schematic">${wires}${dots}${d.gates.map((g) => g.drawn.svg).join("")}${lampSvg(d.lamp, net.M)}${switches(d.inputs, v)}</svg>`;
}

/** A transistor on a vertical wire: channel, gate plate, and a bubble for pMOS. */
function mosSvg(m: Mos, [x, y]: Point, on: boolean, i: number): string {
  const lead = m.type === "p" ? `<path d="M${x - 18} ${y}H${x - 16.5}"/><circle class="mj-hole" cx="${x - 13.5}" cy="${y}" r="3"/>` : `<path d="M${x - 18} ${y}H${x - 10.5}"/>`;
  const name = m.gate === "no" ? "" : `<text x="${x - 27}" y="${y}" dy="0.35em" text-anchor="middle">${m.gate}</text>`;
  return `<g class="mj-mos ${on ? "on" : ""}" data-mos="${i}"><path class="mj-channel" d="M${x} ${y - HALF}V${y - 8}H${x - 6}V${y + 8}H${x}V${y + HALF}"/>${lead}<path class="mj-plate" d="M${x - 10.5} ${y - 8}V${y + 8}"/>${name}</g>`;
}

function transistorsSvg(v: Inputs): string {
  const d = mirror();
  const s = conduct(MIRROR, v);
  const wires = d.wires.map((w) => `<path class="mj-wire ${cls(s.node[w.node])}" data-net="${w.node}" d="${poly(w.points)}"/>`).join("");
  const dots = d.dots.map((o) => `<circle class="mj-dot ${cls(s.node[o.node])}" data-net="${o.node}" cx="${o.at[0]}" cy="${o.at[1]}" r="2.8"/>`).join("");
  const rails = `<text class="mj-rail" x="16" y="${d.height / 2 - 108}" dy="0.35em" text-anchor="middle">1</text><text class="mj-rail" x="16" y="${d.height / 2 + 108}" dy="0.35em" text-anchor="middle">0</text>`;
  return `<svg viewBox="0 0 ${d.width} ${d.height - 32}" role="group" aria-label="Transistors">${wires}${dots}${d.mos.map((m, i) => mosSvg(m.mos, m.at, s.on[i], i)).join("")}${rails}${lampSvg(d.lamp, s.node.M!)}${switches(d.inputs, v)}</svg>`;
}

export function picture(step: Step, v: Inputs, last: "bubbled" | "nand" = "bubbled"): string {
  return step === "transistors" ? transistorsSvg(v) : gates(layout(step, last), v, run(NETLISTS[step], v));
}

export function circuit(step: Step): string {
  const n = price(step);
  const marks = Array.from({ length: MOST }, (_, i) => `<i${i < n ? "" : ' class="gone"'}></i>`).join("");
  const depth = step === "transistors" ? "in two gates" : `<span>${levels(NETLISTS[step])} gates deep</span>`;
  return `<div class="mj-drawing" data-part="drawing">${picture(step, inputsOf(START))}</div>
<div class="mj-price"><p class="mj-formula">${FORMULA[step]}</p><p class="mj-cost"><b>${n}</b> transistors ${depth}</p><div class="mj-tally" aria-hidden="true">${marks}</div>${step === "transistors" ? '<p class="mj-means">Blue wires are connected to 1, the other thick ones to 0, pale ones to neither. A bubble marks a pMOS.</p>' : ""}</div>`;
}

export const label = (step: Step): string => NAMES[step];

export function table(): string {
  const rows = Array.from({ length: 8 }, (_, row) => {
    const v = inputsOf(row);
    const m = majority(v);
    const t = term(row);
    return `<tr data-row="${row}"${row === START ? ' class="here"' : ""}>${INPUTS.map((n) => `<td class="${cls(v[n])}">${v[n]}</td>`).join("")}<td class="mj-m ${cls(m)}">${m}</td><td class="mj-term">${m ? t : ""}</td><td class="mj-term">${m ? "" : t}</td></tr>`;
  }).join("");
  return `<table><thead><tr><th>A</th><th>B</th><th>C</th><th class="mj-m">M</th><th>1 only here</th><th>0 only here</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="4"></td><td>OR these</td><td>AND these</td></tr></tfoot></table>`;
}

export { rowOf };
