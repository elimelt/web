// Markup for the two arrows, the runs behind them, and three rows of errors.

import { LONGEST, Y, correlation, runs, side, square, tip, type State } from "./model.ts";

export const START: State = { angle: 90, x: 3 };
/** Drawing units per ms, and where both arrows start. */
export const VIEW = { width: 372, height: 138, k: 24, x: 112, y: 116 };
/** The rows and the cloud reach this many ms to either side. */
export const REACH = 23.5;
export const CLOUD = 13;

const fix = (v: number): string => String(Math.round(v * 10) / 10);
const at = ([x, y]: [number, number]): [number, number] => [VIEW.x + x * VIEW.k, VIEW.y - y * VIEW.k];
const pair = (p: [number, number]): string => at(p).map(fix).join(" ");

/** A line that ends in an arrow head. */
export function arrow(from: [number, number], to: [number, number]): string {
  const [ax, ay] = at(from), [bx, by] = at(to);
  const d = Math.hypot(bx - ax, by - ay);
  if (d < 1) return "";
  const ux = (bx - ax) / d, uy = (by - ay) / d, h = Math.min(8, d * 0.6);
  const wing = (s: number) => `${fix(bx - ux * h - s * uy * h * 0.5)} ${fix(by - uy * h + s * ux * h * 0.5)}`;
  return `M${fix(ax)} ${fix(ay)}L${fix(bx)} ${fix(by)}M${wing(1)}L${fix(bx)} ${fix(by)}L${wing(-1)}`;
}

const text = (cls: string, x: number, y: number, words: string, anchor = "middle"): string => `<text class="${cls}" x="${fix(x)}" y="${fix(y)}" text-anchor="${anchor}">${words}</text>`;

export function arrows(s: State): string {
  const o: [number, number] = [0, 0], X: [number, number] = [s.x, 0], T = tip(s), S: [number, number] = [T[0] + s.x, T[1]];
  const [xx] = at(X), [yx, yy] = at(T), [sx, sy] = at(S);
  const c = correlation(s), sum = side(s, 1), less = side(s, -1);
  const arc = 20, [ox, oy] = at(o);
  const a = (s.angle * Math.PI) / 180;
  const corner = s.angle < 12 || s.angle > 168 ? "" : s.angle === 90
    ? `M${ox + 11} ${oy}v-11h-11`
    : `M${ox + arc} ${oy}A${arc} ${arc} 0 0 0 ${fix(ox + arc * Math.cos(a))} ${fix(oy - arc * Math.sin(a))}`;
  const foot = square(s) && s.angle !== 90 && less > 0.6 ? `<path class="ta-corner" d="M${fix(xx - 11)} ${oy}v-11h11"/>` : "";
  // The label of the difference stands under the line when the drawing is almost flat.
  const flat = T[1] < 1.6;
  // Otherwise it stands just right of X's tip, where that line starts, clear of the dotted side.
  const [mx, my] = at([s.x + (Math.max(0, T[0]) / T[1]) * 1.2 + 0.25, 0.8]);
  const between = less < 0.35 ? "" : flat ? text("ta-less", at([(s.x + T[0]) / 2, 0])[0] + (c > 0 ? 14 : 0), oy + 16, `Y − X ${less.toFixed(1)}`) : text("ta-less", mx, my + 5, `Y − X ${less.toFixed(1)}`, "start");
  return `<path class="ta-side" d="M${pair(X)}L${pair(S)}L${pair(T)}"/><path class="ta-less" d="M${pair(X)}L${pair(T)}"/>
<path class="ta-corner" d="${corner}"/>${foot}
<path class="ta-x" d="${arrow(o, X)}"/><path class="ta-y" d="${arrow(o, T)}"/><path class="ta-sum" d="${arrow(o, S)}"/>
${s.x > 0 ? text("ta-x", flat && c > 0 ? xx / 2 + ox / 2 : xx, oy + 16, `X ${fix(s.x)}`) : ""}${text("ta-y", yx - 5, yy - (flat ? 12 : 7), `Y ${Y}`, flat ? "middle" : "end")}${sum > 0.2 && s.x > 0 ? text("ta-sum", Math.min(sx + 2, VIEW.width - 62), sy - (flat ? 12 : 7), `X + Y ${sum.toFixed(1)}`, flat ? "middle" : "start") : ""}${between}`;
}

export const handles = (s: State): { x: [number, number]; y: [number, number] } => ({ x: at([s.x, 0]), y: at(tip(s)) });

export function cloud(s: State): string {
  const { x, y } = runs(s);
  return x.map((v, k) => `M${fix(v * 10)} ${fix(-y[k] * 10)}h0`).join("");
}

const row = (values: number[]): string => values.map((v) => `M${fix(v * 10)} -8v16`).join("");
export function rows(s: State): { d: string; sd: number }[] {
  const { x, y } = runs(s);
  return [row(y), row(y.map((v, k) => v + x[k])), row(y.map((v, k) => v - x[k]))].map((d, k) => ({ d, sd: side(s, [0, 1, -1][k]) }));
}

export const says = (s: State) => ({ angle: `${s.angle}°`, correlation: correlation(s).toFixed(2).replace("-", "−").replace("−0.00", "0.00"), x: `${s.x.toFixed(1)} ms` });
export const described = (s: State): string => `X is ${fix(s.x)} long and Y is ${Y}, at ${s.angle} degrees. X plus Y is ${side(s, 1).toFixed(1)} long, Y minus X ${side(s, -1).toFixed(1)}.`;

export function render(): string {
  const s = START, h = handles(s), w = says(s), R = REACH * 10, C = CLOUD * 10;
  const names = [["ta-y", "Y alone"], ["ta-sum", "X + Y"], ["ta-less", "Y − X"]];
  const strips = rows(s).map(({ d, sd }, k) => `<div class="${names[k][0]}"><span>${names[k][1]}</span><svg viewBox="${-R} -13 ${2 * R} 26" preserveAspectRatio="none" aria-hidden="true"><rect data-part="band${k}" x="${fix(-sd * 10)}" y="-13" width="${fix(sd * 20)}" height="26"/><path data-part="row${k}" d="${d}"/><path class="ta-limit" d="M${-Y * 10} -13v26M${Y * 10} -13v26"/></svg><output data-part="sd${k}">${sd.toFixed(1)} ms</output></div>`).join("");
  return `<svg class="ta-arrows" data-part="arrows" viewBox="0 0 ${VIEW.width} ${VIEW.height}" role="img" aria-label="${described(s)}"><g data-part="drawing">${arrows(s)}</g><circle class="ta-grip" data-part="gripx" cx="${h.x[0]}" cy="${h.x[1]}" r="17"/><circle class="ta-grip" data-part="gripy" cx="${h.y[0]}" cy="${h.y[1]}" r="17"/></svg>
<div class="ta-under"><div class="ta-left"><div class="ta-controls"><label><span>Angle</span><input type="range" name="angle" min="0" max="180" step="1" value="${s.angle}" aria-valuetext="${w.angle}" disabled><output data-part="saysangle">${w.angle}</output></label>
<label><span>Length of X</span><input type="range" name="length" min="0" max="${LONGEST}" step="0.1" value="${s.x}" aria-valuetext="${w.x}" disabled><output data-part="sayslength">${w.x}</output></label></div>
<p>The errors of 150 equally likely runs. The band reaches one standard deviation to either side, and the dashed lines mark that of Y alone.</p>
<div class="ta-rows">${strips}</div></div>
<div class="ta-cloud"><svg viewBox="${-C} ${-C} ${2 * C} ${2 * C}" aria-hidden="true"><path class="ta-axes" d="M${-C} 0H${C}M0 ${-C}V${C}"/><path class="ta-dots" data-part="cloud" d="${cloud(s)}"/><text class="ta-x" x="${C - 4}" y="-6" text-anchor="end">error X</text><text class="ta-y" x="6" y="${-C + 12}">error Y</text></svg><p>A dot for each run,<br/>correlation <output data-part="correlation">${w.correlation}</output></p></div></div>`;
}
