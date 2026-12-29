// Left: the first two moves for a chosen pivot. Right: the plane of all lines
// seen from straight above, with both columns and every move drawn to scale.
import { angle, at, inPlane, inTurn, movesNeeded, values, type Line, type Vec } from "../moves.ts";
import { ENDS, f1, frame, H, it, points, short, stroke, W, x, y } from "../draw.ts";

const SCALE = 39;
const px = (a: number): number => 152 + a * SCALE;
const py = (c: number): number => 82 - c * SCALE;
const DEEP = 266;
const BEST: Line = { h: 5, s: -3, p: 0 };
const MOVES = 60; // more than are drawn for any pivot on the slider
const SHORTEST = 7; // shorter steps would run together before the best line

export function lineHtml(p: number): string {
  const [, one, two] = inTurn(p, 2);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Height first, then a tilt about t = ${short(p)}: the line gets slope ${short(two.s)}. The best line has slope \u22123.">${frame()}<line class="ls-hinge" x1="${f1(x(p))}" x2="${f1(x(p))}" y1="10" y2="258"/>${stroke(BEST, "ls-best")}${stroke(one, "ls-line ls-c-height")}${stroke(two, "ls-line ls-c-slope")}${points()}<circle class="ls-pin" cx="${f1(x(p))}" cy="${f1(y(at(one, p)))}" r="5"/></svg>`;
}

const arrow = (v: Vec, cls: string): string => {
  const [a, c] = v;
  const len = Math.hypot(a, c);
  const [ux, uy] = [a / len, -c / len];
  const [tx, ty] = [px(a), py(c)];
  const [bx, by] = [tx - ux * 9, ty - uy * 9];
  return `<line class="ls-arrow ${cls}" x1="${f1(px(0))}" y1="${f1(py(0))}" x2="${f1(bx)}" y2="${f1(by)}"/><path class="ls-head ${cls}" d="M${f1(tx)} ${f1(ty)}L${f1(bx - uy * 5)} ${f1(by + ux * 5)}L${f1(bx + uy * 5)} ${f1(by - ux * 5)}Z"/>`;
};

const minus = (p: number): string => (p === 0 ? "t" : p < 0 ? `t + ${short(-p)}` : `t \u2212 ${short(p)}`);

export function planeHtml(p: number): string {
  const stops = inTurn(p, MOVES).map((l) => inPlane(values(l)));
  const path = stops.slice(1).map((b, i) => {
    const a = stops[i];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) * SCALE < SHORTEST) return "";
    return `<line class="ls-step ${i % 2 ? "ls-c-slope" : "ls-c-height"}" x1="${f1(px(a[0]))}" y1="${f1(py(a[1]))}" x2="${f1(px(b[0]))}" y2="${f1(py(b[1]))}"/>`;
  });
  const tilt = inPlane([-p, 1 - p, 2 - p]);
  const foot = inPlane(values(BEST));
  return `<svg viewBox="0 0 ${W} ${DEEP}" role="img" aria-label="The columns (1, 1, 1) and ${minus(p)} at ${angle(p).toFixed(0)} degrees, and the path of the moves from the origin to the best line.">${path.join("")}${arrow([Math.sqrt(3), 0, 0], "ls-c-height")}${arrow(tilt, "ls-c-slope")}${Math.abs(tilt[0]) < 1e-9 ? `<path class="ls-square" d="M${px(0)} ${py(0) - 11}h11v11"/>` : ""}<circle class="ls-origin" cx="${px(0)}" cy="${py(0)}" r="3"/><circle class="ls-target" cx="${f1(px(foot[0]))}" cy="${f1(py(foot[1]))}" r="5"/><text x="${f1(px(foot[0]) - 11)}" y="${f1(py(foot[1]) + 14)}" text-anchor="end">best line</text><text x="${px(0) - 8}" y="${py(0) + 17}" text-anchor="end">${it("y")} = 0</text><text x="${f1(px(Math.sqrt(3)) + 6)}" y="${py(0) + 18}" text-anchor="end">ones</text><text x="${f1(px(tilt[0]))}" y="${f1(py(tilt[1]) - 9)}" text-anchor="middle">${minus(p).replace("t", it("t"))}</text></svg>`;
}

export function sayHtml(p: number): string {
  return `Pivot at <b>t = ${short(p)}</b>. The columns are ${angle(p).toFixed(0)}\u00b0 apart, and the slope is within 1% of the best after <b>${movesNeeded(p)} moves</b>.`;
}

export function render(): string {
  const p = 0;
  const [a, b] = ENDS;
  return `<div class="ls-two"><div><div data-part="line">${lineHtml(p)}</div>
<input class="ls-slider" style="left:calc(${(a * 100).toFixed(2)}% - 9px);width:calc(${((b - a) * 100).toFixed(2)}% + 18px)" type="range" name="pivot" min="-1" max="3" step="0.25" value="0" aria-label="Pivot" aria-valuetext="t = 0" disabled></div>
<div data-part="plane">${planeHtml(p)}</div></div>
<p class="ls-say" data-part="say" aria-live="polite">${sayHtml(p)}</p>
<p class="ls-key"><span class="ls-k ls-height">best height</span><span class="ls-k ls-slope">best slope</span><span class="ls-k ls-dash">best line</span></p>`;
}

