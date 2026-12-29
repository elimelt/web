// The whole run as a wave window shows it: names, values at the cursor, waves.

import { type Bit, NAMES, PAGE, type Run, type Sig, simulate, stretches } from "../circuit.ts";
import { band, px, scale, wave } from "../draw.ts";

export const START = 14.5;
export const LAST = 23.5;
const ROWS: (Sig | "w")[] = ["SEL", "I", "J", "SELN", "w", "VN", "V"];
const TOP = 14, ROW = 29, H = 16, LEFT = 112, RIGHT = 474;
export const HEIGHT = TOP + ROWS.length * ROW + 26;
const FOOT = TOP + ROWS.length * ROW;
export const s = scale(LEFT, RIGHT, 0, 24);
const run = simulate(PAGE, { until: 24 });

/** The bus as a number, or x while any of its wires is. */
export function bus(r: Run, t: number): Bit | string {
  const bits = [r.at("w2", t), r.at("w1", t), r.at("w0", t)];
  return bits.includes("x") ? "x" : String(parseInt(bits.join(""), 2));
}

export const value = (row: Sig | "w", t: number): string => String(row === "w" ? bus(run, t) : run.at(row, t));

function busRow(top: number): string {
  const cuts = [0];
  for (let t = 1; t < 24; t++) if (bus(run, t) !== bus(run, t - 1)) cuts.push(t);
  cuts.push(24);
  return cuts.slice(0, -1).map((a, i) => {
    const [l, r] = [s.x(a), s.x(cuts[i + 1])];
    const v = bus(run, a);
    if (v === "x") return band(l, r, top, H);
    const m = top + H / 2;
    return `<path class="wf-line" d="M${px(l)} ${m}L${px(l + 2.5)} ${top}H${px(r - 2.5)}L${px(r)} ${m}L${px(r - 2.5)} ${top + H}H${px(l + 2.5)}Z"/><text class="wc-num" x="${px((l + r) / 2)}" y="${top + 12.5}">${v}</text>`;
  }).join("");
}

export const said = (t: number): string => `${t} ns: ${ROWS.map((r) => `${r === "w" ? "w" : NAMES[r]} ${value(r, t)}`).join(", ")}`;

export function render(t = START): string {
  const rows = ROWS.map((r, i) => {
    const top = TOP + i * ROW, base = top + 13;
    return `<text class="wf-name" x="0" y="${base}">${r === "w" ? "w[2:0]" : NAMES[r]}</text><text class="wc-val" data-row="${r}" x="88" y="${base}">${value(r, t)}</text>${r === "w" ? busRow(top) : wave(run, r, s, top, H)}`;
  });
  const top = TOP + 6 * ROW;
  const wrong = stretches(10, 24, (x) => run.at("V", x) === 0).map(([a, b]) => `<rect class="wf-wrong" x="${px(s.x(a))}" y="${top - 4}" width="${px(s.x(b) - s.x(a))}" height="${H + 8}"/>`);
  const ticks = [0, 5, 10, 15, 20].map((n) => `<path class="wf-tick" d="M${px(s.x(n))} ${FOOT - 4}v5"/><text class="wf-ns" x="${px(s.x(n))}" y="${FOOT + 16}">${n}${n ? "" : " ns"}</text>`);
  return `<svg viewBox="0 0 480 ${HEIGHT}" role="slider" tabindex="0" aria-label="Time of the cursor" aria-valuemin="0.5" aria-valuemax="${LAST}" aria-valuenow="${t}" aria-valuetext="${said(t)}">${wrong.join("")}${ticks.join("")}${rows.join("")}
<g data-part="cursor" transform="translate(${px(s.x(t))} 0)"><path class="wc-cursor" d="M0 4V${FOOT + 4}"/><rect class="wc-tag" x="-26" y="${FOOT + 4}" width="52" height="18" rx="3"/><text class="wc-time" x="0" y="${FOOT + 17}">${t.toFixed(1)}</text></g></svg>`;
}
