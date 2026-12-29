// The three measurements as one point above the plane of all lines, seen from
// a low angle. Coordinates are true; only the viewpoint is chosen.
import { inPlane, inTurn, values, type Vec } from "../moves.ts";
import { f1, it } from "../draw.ts";

const TURN = (25 * Math.PI) / 180;
const RAISE = (27 * Math.PI) / 180;
const SCALE = 60;

/** Screen position of a point given by its lengths along and off the plane. */
function see([a, c, up]: Vec): [number, number] {
  const across = Math.cos(TURN) * a - Math.sin(TURN) * c;
  const away = Math.sin(TURN) * a + Math.cos(TURN) * c;
  return [92 + SCALE * across, 112 - SCALE * (Math.sin(RAISE) * away + Math.cos(RAISE) * up)];
}
const spot = (v: Vec): [number, number] => see(inPlane(v));
const pt = (p: [number, number]): string => `${f1(p[0])} ${f1(p[1])}`;
const seg = (a: [number, number], b: [number, number], cls: string): string => `<path class="${cls}" d="M${pt(a)}L${pt(b)}"/>`;

const arrow = (tip: Vec, cls: string): string => {
  const [o, t] = [spot([0, 0, 0]), spot(tip)];
  const len = Math.hypot(t[0] - o[0], t[1] - o[1]);
  const [ux, uy] = [(t[0] - o[0]) / len, (t[1] - o[1]) / len];
  const b: [number, number] = [t[0] - ux * 10, t[1] - uy * 10];
  return `${seg(o, b, `ls-arrow ${cls}`)}<path class="ls-head ${cls}" d="M${pt(t)}L${pt([b[0] - uy * 5, b[1] + ux * 5])}L${pt([b[0] + uy * 5, b[1] - ux * 5])}Z"/>`;
};
const text = (p: [number, number], dx: number, dy: number, s: string, anchor = "start", cls = ""): string => `<text x="${f1(p[0] + dx)}" y="${f1(p[1] + dy)}" text-anchor="${anchor}" class="${cls}">${s}</text>`;

export function render(): string {
  const b = spot([6, 0, 0]);
  const foot = spot([5, 2, -1]);
  const other = spot(values(inTurn(0, 2)[2]));
  const corners = ([[-0.6, 2.2, 0], [4.8, 2.2, 0], [4.8, -5.7, 0], [-0.6, -5.7, 0]] as Vec[]).map(see);
  // The right angle at the foot, between the error and the way to the other line.
  const f = inPlane([5, 2, -1]);
  const o = inPlane(values(inTurn(0, 2)[2]));
  const d = Math.hypot(o[0] - f[0], o[1] - f[1]);
  const k = 0.28;
  const along: Vec = [f[0] + (k * (o[0] - f[0])) / d, f[1] + (k * (o[1] - f[1])) / d, 0];
  const mark = [see(along), see([along[0], along[1], k]), see([f[0], f[1], k])].map(pt).join("L");
  return `<svg viewBox="0 0 502 264" role="img" aria-label="The point b = (6, 0, 0) above the plane spanned by the columns (1, 1, 1) and (0, 1, 2). The best line, (5, 2, −1), is the foot of the perpendicular from b, of length √6. The line after two moves, (2, 0.8, −0.4), is further from b.">
<path class="ls-sheet" d="M${corners.map(pt).join("L")}Z"/>
${seg(other, foot, "ls-within")}${seg(b, other, "ls-longer")}${seg(b, foot, "ls-error")}<path class="ls-square" d="M${mark}"/>
${arrow([1, 1, 1], "ls-c-height")}${arrow([0, 1, 2], "ls-c-slope")}
<circle class="ls-origin" cx="${f1(spot([0, 0, 0])[0])}" cy="${f1(spot([0, 0, 0])[1])}" r="3.5"/><circle class="ls-point" cx="${f1(b[0])}" cy="${f1(b[1])}" r="5"/><circle class="ls-point" cx="${f1(foot[0])}" cy="${f1(foot[1])}" r="5"/><circle class="ls-point ls-hollow" cx="${f1(other[0])}" cy="${f1(other[1])}" r="4.5"/>
${text(b, 0, -12, `${it("b")} = (6, 0, 0)`, "middle")}
${text(foot, 0, 21, "best line (5, 2, −1)", "middle")}
${text(other, -14, 21, "after two moves", "middle")}
${text(spot([1, 1, 1]), 8, 4, "(1, 1, 1)")}
${text(spot([0, 1, 2]), 6, -5, `${it("t")} = (0, 1, 2)`)}
${text(spot([0, 0, 0]), -3, 19, `${it("y")} = 0`)}
</svg>`;
}
