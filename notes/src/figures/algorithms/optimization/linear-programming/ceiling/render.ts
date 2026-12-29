// The sheet on which the rules are added up, and the plane with the sum and
// the ceiling drawn as lines.

import { BEST, MOST, PROFIT, RULES, mix, third, type Mix } from "./model.ts";

export const OPENING = [6, 0, 0];

const U = 34, LEFT = 26, TOP = 8, WIDE = 7.5, HIGH = 8.5;
const px = (x: number) => (LEFT + U * x).toFixed(1);
const py = (y: number) => (TOP + U * (HIGH - y)).toFixed(1);

/** The part of a·x + b·y = c inside the drawing, or nothing. */
export function clip(a: number, b: number, c: number): [number, number, number, number] | null {
  if (c <= 0 || (!a && !b)) return null;
  const ends: [number, number][] = [];
  const add = (x: number, y: number) => {
    if (x < -1e-9 || y < -1e-9 || x > WIDE + 1e-9 || y > HIGH + 1e-9) return;
    if (!ends.some(([u, v]) => Math.abs(u - x) + Math.abs(v - y) < 1e-6)) ends.push([x, y]);
  };
  if (b) add(0, c / b), add(WIDE, (c - a * WIDE) / b);
  if (a) add(c / a, 0), add((c - b * HIGH) / a, HIGH);
  return ends.length < 2 ? null : [...ends[0], ...ends[1]];
}

function line(a: number, b: number, c: number, cls: string): string {
  const l = clip(a, b, c);
  return l ? `<line class="${cls}" x1="${px(l[0])}" y1="${py(l[1])}" x2="${px(l[2])}" y2="${py(l[3])}"/>` : "";
}

const text = (x: number, y: number, s: string, cls: string, anchor = "start") => `<text class="${cls}" x="${px(x)}" y="${py(y)}" text-anchor="${anchor}">${s}</text>`;

/** What moves: the added-up rule, the profit it caps, and the best plan once they meet. */
export function linesSvg(m: Mix): string {
  let out = line(m.x, m.y, m.limit, "lc-sum-line");
  if (m.limit && m.ceiling !== BEST.value * 3) {
    const at = m.x ? [(m.limit - 1.15 * m.y) / m.x, 1] : [0.3, m.limit / m.y + 0.15];
    if (at[0] < WIDE - 1) out += text(at[0] + 0.15, at[1], "sum", "lc-sum-name");
  }
  if (m.ceiling === null) return out;
  const v = m.ceiling / 3;
  out += line(PROFIT.x, PROFIT.y, v, "lc-top-line");
  const x = (v - PROFIT.y * 5.4) / PROFIT.x;
  out += x + 1.9 < WIDE ? text(x + 0.2, 5.4, `profit ${third(m.ceiling)}`, "lc-top-name") : text(WIDE, HIGH - 0.4, `profit ${third(m.ceiling)}${v > 33 ? ", further out" : ""}`, "lc-top-name", "end");
  if (v === BEST.value) out += `<circle class="lc-best" cx="${px(BEST.x)}" cy="${py(BEST.y)}" r="5"/>` + text(BEST.x + 0.25, BEST.y + 0.2, "3 bread, 2 buns", "lc-best-name");
  return out;
}

const coef = (n: number, v: string, short: boolean, plus = "") => `<span class="${short ? "lc-short" : ""}">${plus}${n ? `${n === 3 ? "" : third(n)}<i>${v}</i>` : "0"}</span>`;

export const sumHtml = (m: Mix): string => `${coef(m.x, "x", m.shortX)}${coef(m.y, "y", m.shortY, "+ ")}<span>≤ ${third(m.limit)}</span>`;

export function verdictHtml(m: Mix): string {
  if (m.ceiling === null) {
    const has = [m.shortX && `${third(m.x)}<i>x</i>`, m.shortY && `${third(m.y)}<i>y</i>`].filter(Boolean).join(" and ");
    const needs = [m.shortX && `${PROFIT.x}<i>x</i>`, m.shortY && `${PROFIT.y}<i>y</i>`].filter(Boolean).join(" and ");
    return `The sum has ${has} where the profit has ${needs}, so it proves no ceiling.`;
  }
  const top = `The profit can’t pass <b>${third(m.ceiling)}</b>.`;
  return m.ceiling === BEST.value * 3 ? `${top} Three trays of bread and two of buns earn 13.` : top;
}

export function render(): string {
  const m = mix(OPENING);
  const rows = RULES.map((r, i) => {
    const cell = (n: number, v: string, plus = "") => `<span>${n ? `${plus}${n === 1 ? "" : n}<i>${v}</i>` : ""}</span>`;
    return `<label class="lc-row"><span class="lc-name">${r.name}</span><input type="range" name="m${i}" min="0" max="${MOST}" step="1" value="${OPENING[i]}" aria-label="Multiplier of the ${r.name} rule" aria-valuetext="${third(OPENING[i])}" disabled><output data-part="v${i}">${third(OPENING[i])}</output><span class="lc-times">×</span>${cell(r.x, "x")}${cell(r.y, "y", r.x ? "+ " : "")}<span>≤ ${r.limit}</span></label>`;
  }).join("");
  const ticks = [2, 4, 6].map((n) => text(n, -0.5, `${n}`, "lc-tick", "middle")).join("") + [2, 4, 6, 8].map((n) => text(-0.2, n - 0.12, `${n}`, "lc-tick", "end")).join("");
  return `<div class="lc-sheet">${rows}
<div class="lc-row lc-total"><span class="lc-name">sum</span><span data-part="sum" class="lc-cells">${sumHtml(m)}</span></div>
<div class="lc-row lc-goal"><span class="lc-name">profit</span><span class="lc-cells"><span>3<i>x</i></span><span>+ 2<i>y</i></span><span></span></span></div>
<p class="lc-verdict" data-part="verdict" aria-live="polite">${verdictHtml(m)}</p></div>
<svg class="lc-plane" viewBox="0 0 ${LEFT + U * WIDE + 6} ${TOP + U * HIGH + 38}" role="img" aria-label="The plans that obey all rules, the added-up rule as a line, and the line on which the profit equals the ceiling">
<polygon class="lc-region" points="${[[0, 0], [4, 0], [3, 2], [1, 3], [0, 3]].map(([x, y]) => `${px(x)},${py(y)}`).join(" ")}"/>
${RULES.map((r) => line(r.x, r.y, r.limit, "lc-rule")).join("")}
<path class="lc-axes" d="M${px(0)} ${py(HIGH)}V${py(0)}H${px(WIDE)}"/>
${ticks}${text(WIDE, -0.95, "trays of bread, x", "lc-axis", "end")}${text(0.15, HIGH - 0.15, "trays of buns, y", "lc-axis")}
${text(1.72, 4.2, "oven", "lc-rule-name", "end")}${text(6.05, 0.62, "work", "lc-rule-name")}${text(WIDE, 3.15, "buns", "lc-rule-name", "end")}
${text(0.4, 1, "feasible plans", "lc-region-name")}
<g data-part="lines">${linesSvg(m)}</g>
</svg>`;
}
