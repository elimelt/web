// Markup of the fold: the input plane with two units' lines, and the plane
// after the layer, with the line that splits the classes there if one exists.

import { INPUTS, YES, box, chord, clip, judge, path, sum, unfold, weights, type Pt, type Units, type Verdict } from "./model.ts";

/** Both drawings are this many units square and scale with the page. */
export const S = 320;
const INSET = 8;
const IN = { lo: -0.45, hi: 1.45 };
/** One scale for every placement: no point can land further out than this. */
const OUT = { lo: -0.22, hi: 2.2 };
/** The arrow from a line to its tip, in input units. */
export const ARROW = 0.3;

const scale = (r: { lo: number; hi: number }) => (S - 2 * INSET) / (r.hi - r.lo);
const ix = (x: number) => INSET + (x - IN.lo) * scale(IN);
const iy = (y: number) => S - INSET - (y - IN.lo) * scale(IN);
const ox = (x: number) => INSET + (x - OUT.lo) * scale(OUT);
const oy = (y: number) => S - INSET - (y - OUT.lo) * scale(OUT);
export const toInput = (px: number, py: number): Pt => [IN.lo + (px - INSET) / scale(IN), IN.lo + (S - INSET - py) / scale(IN)];

const f = (n: number): string => (Math.round(n * 10) / 10).toString();
const d = (pts: Pt[], fx: (n: number) => number, fy: (n: number) => number, close = false): string =>
  pts.length ? pts.map(([x, y], i) => `${i ? "L" : "M"}${f(fx(x))} ${f(fy(y))}`).join("") + (close ? "Z" : "") : "";

const name = (i: number): string => `(${INPUTS[i].join(", ")})`;
const mark = (yes: boolean, x: number, y: number): string =>
  yes
    ? `<circle class="nf-yes" cx="${f(x)}" cy="${f(y)}" r="7.5"/>`
    : `<rect class="nf-no" x="${f(x - 6.5)}" y="${f(y - 6.5)}" width="13" height="13"/>`;

/** The handles: a knob on each line, and the tip of the arrow that says which side counts. */
export function handles(us: Units): Array<{ knob: Pt; tip: Pt }> {
  return us.map((u, k) => {
    const a = (u.angle * Math.PI) / 180;
    const along: Pt = [-Math.sin(a), Math.cos(a)];
    // Slid apart along their lines, so the two never sit on each other.
    // Near the frame they come closer, and the arrow gets shorter, so both stay in reach.
    const s = (k ? -0.42 : 0.42) * (1 - 1.8 * Math.max(0, u.off - 0.4));
    const knob: Pt = [0.5 + u.off * Math.cos(a) + s * along[0], 0.5 + u.off * Math.sin(a) + s * along[1]];
    const dir: Pt = [Math.cos(a), Math.sin(a)];
    const room = dir.map((v, i) => (v === 0 ? Infinity : ((v > 0 ? IN.hi - 0.04 : IN.lo + 0.04) - knob[i]) / v));
    const long = Math.min(ARROW, ...room);
    return { knob, tip: [knob[0] + long * dir[0], knob[1] + long * dir[1]] };
  });
}

const GRID = [0, 0.25, 0.5, 0.75, 1];

export function before(us: Units): string {
  const o: string[] = [];
  const { line } = judge(us);
  const all = box(IN.lo, IN.hi);
  const pieces = line ? unfold(us, line, IN.lo, IN.hi) : [];
  for (const p of pieces) if (p.yes.length > 2) o.push(`<path class="nf-side" d="${d(p.yes, ix, iy, true)}"/>`);
  us.forEach((u, k) => {
    const { w, b } = weights(u);
    const zero = clip(all, -w[0], -w[1], -b);
    if (zero.length > 2) o.push(`<path class="nf-zero nf-u${k}" fill="url(#nf-hatch${k})" d="${d(zero, ix, iy, true)}"/>`);
  });
  for (const v of GRID) o.push(`<path class="${v % 1 ? "nf-grid" : "nf-edge"}" d="M${f(ix(v))} ${f(iy(0))}V${f(iy(1))}M${f(ix(0))} ${f(iy(v))}H${f(ix(1))}"/>`);
  us.forEach((u, k) => {
    const { w, b } = weights(u);
    o.push(`<path class="nf-line nf-u${k}" d="${d(chord(all, w[0], w[1], b), ix, iy)}"/>`);
  });
  for (const p of pieces) if (p.edge.length) o.push(`<path class="nf-split" d="${d(p.edge, ix, iy)}"/>`);
  INPUTS.forEach((x, i) => {
    o.push(mark(YES[i], ix(x[0]), iy(x[1])));
    o.push(`<text class="nf-name" x="${f(ix(x[0]) + (x[0] ? 12 : -12))}" y="${f(iy(x[1]) + (x[1] ? -10 : 19))}" text-anchor="${x[0] ? "start" : "end"}">${name(i)}</text>`);
  });
  handles(us).forEach(({ knob, tip }, k) => {
    const [kx, ky, tx, ty] = [ix(knob[0]), iy(knob[1]), ix(tip[0]), iy(tip[1])];
    const turn = -us[k].angle;
    o.push(
      `<path class="nf-arrow nf-u${k}" d="M${f(kx)} ${f(ky)}L${f(tx)} ${f(ty)}"/>`,
      `<g class="nf-grip nf-u${k}" data-grip="${k}t" role="button" aria-label="Turn unit ${k + 1}: drag, or left and right arrow"><circle class="nf-hit" cx="${f(tx)}" cy="${f(ty)}" r="17"/><path class="nf-tip" d="M-5 -7L9 0L-5 7Z" transform="translate(${f(tx)} ${f(ty)}) rotate(${f(turn)})"/></g>`,
      `<g class="nf-grip nf-u${k}" data-grip="${k}k" role="button" aria-label="Move unit ${k + 1}'s line: drag, or arrow keys"><circle class="nf-hit" cx="${f(kx)}" cy="${f(ky)}" r="19"/><circle class="nf-knob" cx="${f(kx)}" cy="${f(ky)}" r="10.5"/><text class="nf-num" x="${f(kx)}" y="${f(ky + 4.5)}" text-anchor="middle">${k + 1}</text></g>`,
    );
  });
  return `<svg viewBox="0 0 ${S} ${S}" role="group" aria-label="The input plane with the lines of units 1 and 2"><defs>${[0, 1]
    .map((k) => `<pattern id="nf-hatch${k}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(${k ? -45 : 45})"><rect class="nf-ground nf-u${k}" width="7" height="7"/><path class="nf-hatch nf-u${k}" d="M0 0V7"/></pattern>`)
    .join("")}</defs>${o.join("")}</svg>`;
}

type Rect = [number, number, number, number];
const apart = (a: Rect, b: Rect) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];

/** A place beside each point for its name, clear of the other points and names. */
export function placeNames(spots: Array<{ x: number; y: number; text: string }>): Array<{ x: number; y: number }> {
  const taken: Rect[] = spots.map((s) => [s.x - 9, s.y - 9, s.x + 9, s.y + 9]);
  // The axes' own names.
  taken.push([S - 42, oy(0) + 5, S, oy(0) + 20], [ox(0) + 5, 6, ox(0) + 46, 21]);
  return spots.map((s) => {
    const w = s.text.length * 6.6;
    const tries: Pt[] = [];
    // A point on the lower axis has the sheet above it, so its name goes below.
    for (const dy of s.y > oy(0.15) ? [25, -17, 4, -30, -46] : [-14, 22, 4, -30, 38, -46, 54]) for (const dx of [Math.abs(dy) > 5 ? -8 : 13, 13, -13 - w]) tries.push([s.x + dx, s.y + dy]);
    const spot =
      tries.find(([x, y]) => {
        const r: Rect = [x, y - 11, x + w, y + 3];
        return x > 3 && x + w < S - 3 && y > 14 && y < S - 4 && taken.every((t) => apart(t, r));
      }) ?? tries[0];
    taken.push([spot[0], spot[1] - 11, spot[0] + w, spot[1] + 3]);
    return { x: spot[0], y: spot[1] };
  });
}

export function after(us: Units): string {
  const { H, line, groups, verdict } = judge(us);
  const o: string[] = [];
  const all = box(OUT.lo, OUT.hi);
  if (line) o.push(`<path class="nf-side" d="${d(clip(all, line.v[0], line.v[1], line.c), ox, oy, true)}"/>`);
  o.push(`<path class="nf-axis" d="M${f(ox(0))} ${f(oy(OUT.hi))}V${f(oy(0))}H${f(ox(OUT.hi))}"/>`);
  o.push(`<text class="nf-axname nf-u0" x="${S - 4}" y="${f(oy(0) + 17)}" text-anchor="end">unit 1</text><text class="nf-axname nf-u1" x="${f(ox(0) + 7)}" y="18">unit 2</text>`);
  for (const v of GRID)
    for (const [p, q] of [
      [[v, 0], [v, 1]],
      [[0, v], [1, v]],
    ] as Array<[Pt, Pt]>)
      o.push(`<path class="${v % 1 ? "nf-grid" : "nf-edge"}" d="${d(path(us, p, q), ox, oy)}"/>`);
  const at = (i: number): string => `${f(ox(H[i][0]))} ${f(oy(H[i][1]))}`;
  o.push(`<path class="nf-tie nf-tie-no" d="M${at(0)}L${at(3)}"/><path class="nf-tie nf-tie-yes" d="M${at(1)}L${at(2)}"/>`);
  if (line) o.push(`<path class="nf-split" d="${d(chord(all, line.v[0], line.v[1], line.c), ox, oy)}"/>`);
  const spots = groups.map((g) => ({ x: ox(H[g[0]][0]), y: oy(H[g[0]][1]), text: g.map(name).join(" ") }));
  groups.forEach((g, k) => {
    const { x, y } = spots[k];
    const clash = g.some((i) => YES[i]) && g.some((i) => !YES[i]);
    if (clash) o.push(`<circle class="nf-clash" cx="${f(x)}" cy="${f(y)}" r="13"/>`);
    if (g.some((i) => !YES[i])) o.push(mark(false, x, y));
    if (g.some((i) => YES[i])) o.push(clash ? `<circle class="nf-yes" cx="${f(x)}" cy="${f(y)}" r="4"/>` : mark(true, x, y));
  });
  placeNames(spots).forEach((p, k) => o.push(`<text class="nf-name" x="${f(p.x)}" y="${f(p.y)}">${spots[k].text}</text>`));
  return `<svg viewBox="0 0 ${S} ${S}" role="img" aria-label="Where the four inputs land. ${say(verdict).replace(/<[^>]*>/g, "")}">${o.join("")}</svg>`;
}

const list = (g: number[]): string => {
  const n = g.map(name);
  return n.length > 2 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : n.join(" and ");
};

export function say(v: Verdict): string {
  if (v.kind === "split") return `<b class="nf-good">Split.</b> ${v.merged ? "Two inputs share a point, and they share an answer." : "No two inputs share a point here, and it works all the same."}`;
  if (v.kind === "clash") return `<b class="nf-bad">No line can do it.</b> ${list(v.group)} land on one point ${v.group.length > 2 ? "but don't all need the same answer" : "and need different answers"}.`;
  if (v.kind === "flat") return `<b class="nf-bad">No line can do it.</b> Neither unit gives 0 at a corner, so the square is slanted but still flat.`;
  return `<b class="nf-bad">No line can do it.</b> The two dashed segments still touch.`;
}

const num = (n: number, first = false): string => {
  const r = Math.abs(n).toFixed(1);
  const neg = n < 0 && r !== "0.0";
  return first ? `${neg ? "−" : ""}${r}` : ` ${neg ? "−" : "+"} ${r}`;
};
export const formulas = (us: Units): string =>
  us
    .map((u, k) => {
      const { w, b } = weights(u);
      return `<span><i class="nf-chip nf-u${k}">${k + 1}</i> max(0, ${num(w[0], true)}x<sub>1</sub>${num(w[1])}x<sub>2</sub>${num(b)})</span>`;
    })
    .join("");

export const live = (us: Units): boolean => INPUTS.some((x) => us.some((u) => sum(u, x) > 0));

export function render(us: Units): string {
  return `<div class="nf-pair">
<div class="nf-panel"><p class="nf-title">Before the layer <span class="nf-hint" data-part="hint">Drag a number, or turn an arrow</span></p><div data-part="before">${before(us)}</div></div>
<div class="nf-panel"><p class="nf-title">After it</p><div data-part="after">${after(us)}</div></div>
</div>
<p class="nf-say" data-part="say" aria-live="polite">${say(judge(us).verdict)}</p>
<p class="nf-units" data-part="units">${formulas(us)}</p>
<p class="nf-key"><span><svg viewBox="0 0 16 16"><circle class="nf-yes" cx="8" cy="8" r="6"/></svg> answer 1</span><span><svg viewBox="0 0 16 16"><rect class="nf-no" x="3" y="3" width="10" height="10"/></svg> answer 0</span><span><svg viewBox="0 0 16 16"><path class="nf-hatchkey" d="M1 15L15 1M1 8L8 1M8 15L15 8"/></svg> a unit gives 0 here</span><span><svg viewBox="0 0 16 16"><path class="nf-dashkey" d="M0 8H16"/></svg> joins inputs with the same answer</span></p>`;
}
