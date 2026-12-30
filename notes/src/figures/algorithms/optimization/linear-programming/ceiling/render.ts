// The sheet on which the rules are added up, and the plane with the sum and
// the ceiling drawn as lines.

import { BEST, MOST, PROFIT, RULES, mix, third, type Mix } from "./model.ts";

export const OPENING = [4, 1, 0];

const U = 34, LEFT = 26, TOP = 24, WIDE = 7.5, HIGH = 8.5;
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

const text = (x: number, y: number, s: string, cls: string, anchor = "start") => `<text class="${cls}" x="${px(x)}" y="${py(y)}" text-anchor="${anchor}">${s}</text>`;

type Seg = [number, number, number, number];
export interface Box { left: number; right: number; top: number; bottom: number }
export interface Label { of: string; words: string; cls: string; box: Box; seg?: Seg }

const X0 = LEFT, X1 = LEFT + U * WIDE, Y0 = TOP, Y1 = TOP + U * HIGH;
const width = (s: string) => 6.3 * s.length + 2;

/** Whether a line passes through a label's box, in the units of the drawing. */
export function crosses([x1, y1, x2, y2]: Seg, b: Box): boolean {
  let from = 0, to = 1;
  for (const [at, by, low, high] of [[x1, x2 - x1, b.left, b.right], [y1, y2 - y1, b.top, b.bottom]]) {
    if (Math.abs(by) < 1e-9) {
      if (at <= low || at >= high) return false;
      continue;
    }
    const ends = [(low - at) / by, (high - at) / by].sort((p, q) => p - q);
    from = Math.max(from, ends[0]);
    to = Math.min(to, ends[1]);
  }
  return from < to;
}

/** The lower left corner of a box is the first to reach the feasible plans. */
const onPlans = (b: Box) => RULES.every((r) => r.x * (b.left - X0) + r.y * (Y1 - b.bottom) < r.limit * U);
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Around the best plan. "profit 20" beside that corner would read as what it earns. */
const CORNER: Box = { left: X0 + U * BEST.x - 16, right: X0 + U * BEST.x + 16, top: Y1 - U * BEST.y - 16, bottom: Y1 - U * BEST.y + 16 };

/** Every line that is drawn, and a place beside each for its name where no other line runs. */
export function layout(m: Mix): { segs: Record<string, Seg>; labels: Label[] } {
  const segs: Record<string, Seg> = {};
  const seg = (name: string, a: number, b: number, c: number) => {
    const l = clip(a, b, c);
    if (l) segs[name] = [Number(px(l[0])), Number(py(l[1])), Number(px(l[2])), Number(py(l[3]))];
  };
  for (const rule of RULES) seg(rule.name, rule.x, rule.y, rule.limit);
  if (m.x || m.y) seg("sum", m.x, m.y, m.limit);
  if (m.ceiling !== null) seg("top", PROFIT.x, PROFIT.y, m.ceiling / 3);

  const labels: Label[] = [];
  const best = m.ceiling === 3 * BEST.value;
  const fixed = (of: string, words: string, cls: string, left: number, base: number) => labels.push({ of, words, cls, box: { left, right: left + width(words), top: base - 10, bottom: base + 3 } });
  fixed("region", "feasible plans", "lc-region-name", X0 + 12, Y1 - 32);
  if (best) fixed("best", "3 bread, 2 buns", "lc-best-name", X0 + U * BEST.x + 10, Y1 - U * BEST.y - 8);

  /** Walks along the line from `start`, a share of its length, and tries both sides at each step. */
  const beside = (of: string, words: string, cls: string, start: number) => {
    const own = segs[of];
    if (!own) return;
    const others = Object.values(segs).filter((o) => o.some((v, i) => Math.abs(v - own[i]) > 0.5));
    const w = width(words);
    let pick: Label | undefined, fewest = Infinity;
    for (let step = 0; step <= 100 && fewest; step++) {
      const t = start + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.02;
      if (t < 0 || t > 1) continue;
      const x = own[0] + t * (own[2] - own[0]), y = own[1] + t * (own[3] - own[1]);
      for (const box of [{ left: x + 4, right: x + 4 + w, top: y - 16, bottom: y - 3 }, { left: x - 4 - w, right: x - 4, top: y + 3, bottom: y + 16 }]) {
        if (box.left < X0 + 3 || box.right > X1 + 4 || box.top < Y0 || box.bottom > Y1 - 2) continue;
        const near = { left: box.left - 2, right: box.right + 2, top: box.top, bottom: box.bottom };
        const hits = others.filter((o) => crosses(o, near)).length + labels.filter((l) => overlaps(l.box, near)).length + (onPlans(box) ? 0.5 : 0) + (of === "top" && overlaps(CORNER, near) ? 0.5 : 0);
        if (hits < fewest) (fewest = hits), (pick = { of, words, cls, box, seg: own });
      }
    }
    if (pick) labels.push(pick);
  };
  beside("oven", "oven", "lc-rule-name", 0.42);
  beside("work", "work", "lc-rule-name", 0.82);
  beside("buns", "buns", "lc-rule-name", 0.93);
  if (m.ceiling !== null) {
    const words = `profit ${third(m.ceiling)}`;
    if (best) fixed("top", words, "lc-top-name", X0 + U * BEST.x + 10, Y1 - U * BEST.y - 21);
    else if (segs.top) beside("top", words, "lc-top-name", 0.3);
    else fixed("top", `${words}, further out`, "lc-top-name", X1 - width(`${words}, further out`), Y0 + 12);
  }
  if (!best) beside("sum", "sum", "lc-sum-name", 0.75);
  return { segs, labels };
}

/** The rules, the added-up rule, the profit it caps, and the best plan once they meet. */
export function linesSvg(m: Mix): string {
  const { segs, labels } = layout(m);
  const cls: Record<string, string> = { sum: "lc-sum-line", top: "lc-top-line" };
  const lines = Object.entries(segs).map(([name, l]) => `<line class="${cls[name] ?? "lc-rule"}" x1="${l[0]}" y1="${l[1]}" x2="${l[2]}" y2="${l[3]}"/>`).join("");
  const dot = m.ceiling === 3 * BEST.value ? `<circle class="lc-best" cx="${px(BEST.x)}" cy="${py(BEST.y)}" r="5"/>` : "";
  return lines + dot + labels.map((l) => `<text class="${l.cls}" x="${l.box.left.toFixed(1)}" y="${(l.box.bottom - 3).toFixed(1)}">${l.words}</text>`).join("");
}

const coef = (n: number, v: string, short: boolean, plus = "") => `<span class="${short ? "lc-short" : ""}">${plus}${n ? `${n === 3 ? "" : third(n)}<i>${v}</i>` : "0"}</span>`;

export const sumHtml = (m: Mix): string => `${coef(m.x, "x", m.shortX)}${coef(m.y, "y", m.shortY, "+ ")}<span>≤ ${m.ceiling === null ? third(m.limit) : `<b>${third(m.limit)}</b>`}</span>`;

export function verdictHtml(m: Mix): string {
  if (m.ceiling === null) {
    const has = [m.shortX && `${third(m.x)}<i>x</i>`, m.shortY && `${third(m.y)}<i>y</i>`].filter(Boolean).join(" and ");
    const needs = [m.shortX && `${PROFIT.x}<i>x</i>`, m.shortY && `${PROFIT.y}<i>y</i>`].filter(Boolean).join(" and ");
    return `The sum has ${has} where the profit has ${needs}, so it gives no bound.`;
  }
  const top = `The profit is at most <b>${third(m.ceiling)}</b>.`;
  return m.ceiling === BEST.value * 3 ? `${top} The best plan, 3 trays of bread and 2 of buns, reaches this bound.` : top;
}

export function render(): string {
  const m = mix(OPENING);
  const rows = RULES.map((r, i) => {
    const cell = (n: number, v: string, plus = "") => `<span>${n ? `${plus}${n === 1 ? "" : n}<i>${v}</i>` : ""}</span>`;
    return `<label class="lc-row"><span class="lc-name">${r.name}</span><input type="range" name="m${i}" min="0" max="${MOST}" step="1" value="${OPENING[i]}" aria-label="Multiplier of the ${r.name} constraint" aria-valuetext="${third(OPENING[i])}" disabled><output data-part="v${i}">${third(OPENING[i])}</output><span class="lc-times">×</span>${cell(r.x, "x")}${cell(r.y, "y", r.x ? "+ " : "")}<span>≤ ${r.limit}</span></label>`;
  }).join("");
  const ticks = [2, 4, 6].map((n) => text(n, -0.5, `${n}`, "lc-tick", "middle")).join("") + [2, 4, 6, 8].map((n) => text(-0.2, n - 0.12, `${n}`, "lc-tick", "end")).join("");
  return `<div class="lc-sheet">${rows}
<div class="lc-row lc-total"><span class="lc-name">sum</span><span data-part="sum" class="lc-cells">${sumHtml(m)}</span></div>
<div class="lc-row lc-goal"><span class="lc-name">profit</span><span class="lc-cells"><span>3<i>x</i></span><span>+ 2<i>y</i></span><span></span></span></div>
<p class="lc-verdict" data-part="verdict" aria-live="polite">${verdictHtml(m)}</p></div>
<svg class="lc-plane" viewBox="0 0 ${LEFT + U * WIDE + 6} ${TOP + U * HIGH + 38}" role="img" aria-label="The feasible plans, the sum of the constraints as a line, and the line on which the profit equals the bound">
<polygon class="lc-region" points="${[[0, 0], [4, 0], [3, 2], [1, 3], [0, 3]].map(([x, y]) => `${px(x)},${py(y)}`).join(" ")}"/>
<path class="lc-axes" d="M${px(0)} ${py(HIGH)}V${py(0)}H${px(WIDE)}"/>
${ticks}${text(WIDE, -0.95, "trays of bread, x", "lc-axis", "end")}${text(-0.2, HIGH + 0.3, "trays of buns, y", "lc-axis")}
<g data-part="lines">${linesSvg(m)}</g>
</svg>`;
}
