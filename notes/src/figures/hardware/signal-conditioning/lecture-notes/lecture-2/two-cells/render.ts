// Markup for the two-cells figure: the wiring, the phone, and the label that a
// pack wired this way would carry.

import { battery, current, drawing, text, wire, type Point } from "#lib/schematic.ts";
import { AMP_HOURS, START, VOLTS, WATTS, pack, type Jumper, type Pack, type State } from "./model.ts";

const X = { c1: 88, c2: 180, phone: 318 };
const Y = { top: 46, cell: 116, bottom: 186, back: 222 };
const ENDS: Record<Jumper, [Point, Point]> = {
  top: [[X.c1, Y.top], [X.c2, Y.top]],
  bottom: [[X.c1, Y.bottom], [X.c2, Y.bottom]],
  slant: [[X.c1, Y.top], [X.c2, Y.bottom]],
};
const WHERE: Record<Jumper, string> = { top: "between the tops of the cells", bottom: "between the bottoms of the cells", slant: "from the top of cell 1 to the bottom of cell 2" };

/** A word to press: the accent colour and a line under it. */
const link = (at: Point, words: string): string => text(at, words, { anchor: "end", size: 13 }).replace("fill:var(--ink)", "fill:var(--accent);text-decoration:underline;text-underline-offset:0.2em");
const milliamps = (a: number): string => `${(a * 1000).toFixed(2)} mA`;
const volts = (v: number): string => (Math.abs(v) < 0.05 ? "0" : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`);

function jumper(s: State, which: Jumper): string {
  const [a, b] = ENDS[which];
  const d = `M${a.join(" ")}L${b.join(" ")}`;
  const on = s[which];
  return `<g class="tc-tap tc-jumper${on ? " tc-on" : ""}" role="button" tabindex="0" data-do="${which}" aria-pressed="${on}" aria-label="Jumper ${WHERE[which]}"><path d="${d}" stroke="transparent" stroke-width="26"/><path class="tc-wire" d="${d}"/></g>`;
}

/** A cell as an object with a nub on its + end, and its symbol inside. */
function cell(n: 1 | 2, x: number, upsideDown: boolean, amps: number): string {
  const [up, down]: Point[] = [[x, Y.top], [x, Y.bottom]];
  const nub = upsideDown ? Y.cell + 41 : Y.cell - 45;
  const shell = `<g class="tc-shell"><rect x="${x - 9}" y="${nub}" width="18" height="6" rx="2"/><rect x="${x - 24}" y="${Y.cell - 41}" width="48" height="82" rx="6"/></g>`;
  const symbol = upsideDown ? battery(down, up, { cells: 1, signs: false }) : battery(up, down, { cells: 1, signs: false });
  const sign = (y: number, plus: boolean): string => `<path d="M${x + 11} ${y}h7${plus ? `m-3.5 -3.5v7` : ""}" stroke-width="1.6"/>`;
  const out = n === 1 ? -1 : 1;
  const side = x + out * 33;
  const anchor = n === 1 ? "end" : "start";
  const flow = amps > 0 ? current([x, Y.cell + (upsideDown ? 24 : -20)], [x, Y.cell + (upsideDown ? 34 : -30)]) : "";
  return `<g>${shell}${symbol}${sign(Y.cell - 25, !upsideDown)}${sign(Y.cell + 25, upsideDown)}${flow}${text([side, Y.cell - 9], `cell ${n}`, { anchor })}${text([side, Y.cell + 9], amps > 0 ? milliamps(amps) : "0 mA", { anchor, role: amps > 0 ? "amps" : "dim" })}</g>`;
}

function phone(p: Pack): string {
  const [w, h] = [62, 104];
  const [left, top] = [X.phone - w / 2, Y.cell - h / 2];
  const words = p.runs
    ? text([X.phone, Y.cell - 8], String(Math.round(p.hours / 24)), { size: 27, bold: true }) + text([X.phone, Y.cell + 14], "days", { size: 13 })
    : text([X.phone, Y.cell], "off", { role: "dim" });
  return `<g class="tc-phone${p.runs ? " tc-lit" : ""}"><rect x="${left}" y="${top}" width="${w}" height="${h}" rx="9"/><rect class="tc-screen" x="${left + 5}" y="${top + 9}" width="${w - 10}" height="${h - 18}" rx="3"/></g>${words}${p.runs ? text([X.phone, Y.cell + 32], `${(WATTS * 1000).toFixed(1)} mW`, { size: 11.5, role: "dim" }) : ""}`;
}

export function schematic(s: State): string {
  const p = pack(s);
  const turn = `<g class="tc-tap tc-turn" role="button" tabindex="0" data-do="turned" aria-label="Turn cell 1 the other way up"><rect x="4" y="${Y.cell - 48}" width="106" height="116" stroke="none" fill="transparent"/>${link([X.c1 - 33, Y.cell + 29], "turn it")}</g>`;
  const posts = [X.c1, X.c2].flatMap((x) => [Y.top, Y.bottom].map((y) => `<circle class="tc-post" cx="${x}" cy="${y}" r="4.4"/>`)).join("");
  return drawing(
    [360, 236],
    spoken(s),
    wire([X.c2, Y.top], [X.phone, Y.top], [X.phone, Y.cell - 52]),
    wire([X.phone, Y.cell + 52], [X.phone, Y.back], [X.c1, Y.back], [X.c1, Y.bottom]),
    cell(1, X.c1, s.turned, p.cells[0]),
    cell(2, X.c2, false, p.cells[1]),
    turn,
    jumper(s, "slant"),
    jumper(s, "top"),
    jumper(s, "bottom"),
    posts,
    p.runs ? current([X.c2 + 50, Y.top], [X.c2 + 82, Y.top], milliamps(p.amps)) : "",
    phone(p),
  ).replace('role="img"', 'role="group"');
}

/** What the wires do, in a line, for the figure and for a screen reader. */
export function says(s: State, shorts: number[] = []): string {
  if (shorts.length === 2) return "Not that way round: each cell would push into the other through plain wire.";
  if (shorts.length) return `Not both wires: together they would join cell ${shorts[0]}’s + and −, a short.`;
  const p = pack(s);
  if (p.volts < -0.05) return "The phone’s leads are the wrong way round.";
  if (s.slant && !p.runs) return "The cells push against each other, equally hard. There are 22 Wh inside, and none comes out.";
  if (s.slant) return "Every coulomb goes through both cells, and gets 3.8 J in each.";
  if (!p.runs) return "No way round: the phone gets nothing.";
  const [one, two] = p.cells.map((i) => i > 1e-9);
  if (one && two) return "Every coulomb goes through one cell or the other, and gets 3.8 J there.";
  return `Only cell ${one ? 1 : 2} has a way round.`;
}
const spoken = (s: State): string => {
  const p = pack(s);
  return `Two ${VOLTS} volt, ${AMP_HOURS * 1000} milliamp-hour cells and a phone. ${says(s)} ${p.runs ? `The phone runs ${Math.round(p.hours / 24)} days.` : ""}`;
};

/** The sticker: what the pack holds as the phone sees it. */
export function label(s: State): string {
  const p = pack(s);
  const row = (n: string, unit: string, name: string): string => `<div class="tc-${name}"><dd>${n}</dd><dt>${unit}</dt></div>`;
  return row(volts(p.volts), "V", "volts") + row(String(Math.round(p.ampHours * 1000)), "mAh", "charge") + row(p.runs ? p.wattHours.toFixed(1) : "0", "Wh", "energy");
}

export const render = (s: State = START): string =>
  `<div data-part="drawing">${schematic(s)}</div>
<div class="tc-side"><p class="tc-head">The pack’s label</p><dl class="tc-label" data-part="label" aria-label="The pack’s label">${label(s)}</dl><p class="tc-says" data-part="says" aria-live="polite">${says(s)}</p></div>`;
