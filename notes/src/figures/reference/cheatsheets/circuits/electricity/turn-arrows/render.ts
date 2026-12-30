import { current, dot, drawing, ground, resistor, source, text, wire, type Point } from "#lib/schematic.ts";
import { BRANCHES, NAMES, START, amps, node, type Name, type State } from "./model.ts";

const [L, M, R, T, B] = [44, 190, 336, 58, 214];
const minus = (x: number): string => `${Math.round(x * 1000) / 1000}`.replace("-", "−");
const mA = (x: number): string => `${minus(x)} mA`;

/** Where each arrow sits, pointing into the node, and the box a finger may hit. */
const ARROWS: Record<Name, { from: Point; to: Point; label: Point; hit: readonly number[] }> = {
  "1": { from: [L + 6, T], to: [L + 34, T], label: [L + 54, T + 23], hit: [L - 6, T - 10, 110, 46] },
  "2": { from: [R - 6, T], to: [R - 34, T], label: [R - 58, T + 23], hit: [R - 112, T - 10, 118, 46] },
  "3": { from: [M, B - 12], to: [M, B - 40], label: [M + 14, B - 26], hit: [M - 16, B - 46, 130, 40] },
};

function arrow(s: State, n: Name): string {
  const { from, to, label, hit } = ARROWS[n];
  const [a, b] = s[n] ? [from, to] : [to, from];
  const value = mA(amps(s, n));
  return `<g class="ta-arrow" data-turn="${n}" role="button" tabindex="0" aria-label="Turn arrow I${n} round. It reads ${value}."><rect x="${hit[0]}" y="${hit[1]}" width="${hit[2]}" height="${hit[3]}" rx="7" stroke="none"/>${current(a, b)}${text(label, `I_${n} = ${value}`, { role: "amps", anchor: n === "3" ? "start" : "middle" })}</g>`;
}

export function sketch(s: State): string {
  return drawing(
    [360, 246],
    `A 9 volt source behind 1 kilohm and a 5 volt source behind 2 kilohms meet at a node, and 2 kilohms lead from the node to ground. The node is at ${minus(node(s))} volts.`,
    wire([L, T + 38], [L, T], [L + 48, T]),
    wire([R, T + 38], [R, T], [R - 48, T]),
    source([L, T + 38], [L, B], { label: "9 V" }),
    source([R, T + 38], [R, B], { label: "5 V", side: "left" }),
    resistor([L + 48, T], [M, T], { label: "1 kΩ" }),
    resistor([R - 48, T], [M, T], { label: "2 kΩ" }),
    resistor([M, T], [M, B - 50], { label: "2 kΩ" }),
    wire([M, B - 50], [M, B]),
    wire([L, B], [R, B]),
    dot([M, T]),
    dot([M, B]),
    ground([M, B]),
    text([M, T - 40], `V = ${minus(node(s))} V`, { role: "volts", bold: true, size: 15 }),
    ...NAMES.map((n) => arrow(s, n)),
  );
}

const i = (n: Name): string => `<i>I</i><sub>${n}</sub>`;
const V = "<i>V</i>";
/** The current as its arrow has it: tail minus tip, over the resistance. */
export function ohm(s: State, n: Name): string {
  const { far, k } = BRANCHES[n];
  const top = s[n] ? `${far} − ${V}` : far ? `${V} − ${far}` : `${V} − 0`;
  return `<span class="ta-frac"><span>${top}</span><span>${k} kΩ</span></span>`;
}
const sum = (s: State, into: boolean, show: (n: Name) => string): string => {
  const on = NAMES.filter((n) => s[n] === into);
  return `<span class="ta-side">${on.length ? on.map(show).join(" + ") : "0"}</span>`;
};

export function ledger(s: State): string {
  const rows = NAMES.map((n) => {
    const x = amps(s, n);
    const [a, b] = s[n] ? [BRANCHES[n].place, "node"] : ["node", BRANCHES[n].place];
    return `<tr><th scope="row">${i(n)}</th><td>${a} → ${b}</td><td class="ta-n">${mA(x)}</td><td${x < 0 ? ' class="ta-back"' : ""}>${x < 0 ? "the other way" : "as drawn"}</td></tr>`;
  }).join("");
  return `<p class="ta-eq"><span>in = out</span>${sum(s, true, i)} = ${sum(s, false, i)}</p>
<p class="ta-eq"><span>tail minus tip, over <i>R</i></span>${sum(s, true, (n) => ohm(s, n))} = ${sum(s, false, (n) => ohm(s, n))}</p>
<p class="ta-eq"><span>solved</span><b>${V} = ${minus(node(s))} V</b></p>
<table><thead><tr><th></th><th>drawn</th><th class="ta-n">answer</th><th>it flows</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export const render = (): string =>
  `<div><div data-part="sketch">${sketch(START)}</div><p class="ta-hint">Tap an arrow to draw it the other way.</p></div><div data-part="ledger" aria-live="polite">${ledger(START)}</div>`;
