// Both edges of SEL side by side, for one delay of the upper AND gate.

import { NAMES, PAGE, type Sig, simulate, stretches } from "../circuit.ts";
import { px, scale, wave } from "../draw.ts";

export const MAX = 4;
const ROWS: Sig[] = ["SEL", "w0", "w1", "w2", "V"];
const TOP = 34, ROW = 30, H = 17;
const FOOT = TOP + ROWS.length * ROW;
const PANELS = [
  { s: scale(46, 252, 9, 19), says: "SEL falls at 10" },
  { s: scale(270, 476, 19, 29), says: "SEL rises at 20" },
];

/** What the slider's setting does to V, for the ear and for the test. */
export function pulses(delay: number): [number, number][] {
  const run = simulate(PAGE, { delays: { w0: delay }, until: 30 });
  return stretches(10, 30, (t) => run.at("V", t) === 0);
}

export function drawing(delay: number): string {
  const run = simulate(PAGE, { delays: { w0: delay }, until: 30 });
  const y = (s: Sig) => TOP + ROWS.indexOf(s) * ROW;
  const panels = PANELS.map(({ s, says }) => {
    const shade = (test: (t: number) => boolean, top: number, bottom: number) =>
      stretches(s.from, s.to, test).map(([a, b]) => `<rect class="wf-wrong" x="${px(s.x(a))}" y="${top}" width="${px(s.x(b) - s.x(a))}" height="${bottom - top}"/>`).join("");
    const gap = shade((t) => run.at("w0", t) === 0 && run.at("w1", t) === 0, y("w0") - 4, y("w1") + H + 4);
    const low = shade((t) => run.at("V", t) === 0, y("V") - 4, y("V") + H + 4);
    const ticks = Array.from({ length: s.to - s.from - 1 }, (_, i) => s.from + 1 + i).map((t) => `<path class="rr-grid" d="M${px(s.x(t))} ${TOP - 4}V${FOOT - 6}"/>${t % 5 ? "" : `<text class="wf-ns" x="${px(s.x(t))}" y="${FOOT + 10}">${t}${t === 10 ? " ns" : ""}</text>`}`);
    return `<text class="rr-says" x="${px(s.x(s.from))}" y="14">${says}</text>${gap}${low}${ticks.join("")}${ROWS.map((r) => `<g class="rr-${r}">${wave(run, r, s, y(r), H)}</g>`).join("")}`;
  });
  return `${ROWS.map((r) => `<text class="wf-name" x="0" y="${y(r) + 13}">${NAMES[r]}</text>`).join("")}${panels.join("")}`;
}

export const said = (delay: number): string => {
  const p = pulses(delay).map(([a, b]) => `V is 0 from ${a} to ${b} ns`);
  return `Upper AND ${delay} ns. ${p.join(", ") || "V stays 1"}`;
};

export function render(delay = 1): string {
  return `<svg viewBox="0 0 480 ${FOOT + 16}" aria-hidden="true"><g data-part="drawing">${drawing(delay)}</g></svg>
<p class="rr-set"><label>Upper AND, <code>w[0]</code> <input type="range" name="delay" min="1" max="${MAX}" step="1" value="${delay}" aria-valuetext="${said(delay)}" disabled></label> <output name="ns">${delay} ns</output> <span>every other gate 1 ns</span></p>`;
}
