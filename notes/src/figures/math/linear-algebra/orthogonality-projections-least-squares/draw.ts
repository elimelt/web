// The plot of the three points and a line, shared by two figures.
import { B, T, at, errors, type Line } from "./moves.ts";

export const W = 360;
export const H = 285;
const [L, R, TOP, BOTTOM] = [30, 348, 10, 258];
const [T0, T1, Y0, Y1] = [-1, 3, -4, 8];

export const x = (t: number): number => L + ((t - T0) / (T1 - T0)) * (R - L);
export const y = (v: number): number => TOP + ((Y1 - v) / (Y1 - Y0)) * (BOTTOM - TOP);
/** The plot's left and right end as shares of its width, for a slider under it. */
export const ENDS = [L / W, R / W];

export const f1 = (n: number): string => n.toFixed(1);
/** A number with a real minus sign and no negative zero. */
export const num = (n: number, digits: number): string => {
  const s = Math.abs(n).toFixed(digits);
  return (n < 0 && Number(s) !== 0 ? "\u2212" : "") + s;
};
/** The same without trailing zeros. */
export const short = (n: number, digits = 2): string => num(n, digits).replace(/\.?0+$/, "");

/** A variable inside a drawing's label, set like the ones in the text. */
export const it = (s: string): string => `<tspan class="ls-v">${s}</tspan>`;

export const frame = (): string =>
  `<g class="ls-grid">${[-4, 0, 4, 8].map((v) => `<line x1="${L}" x2="${R}" y1="${f1(y(v))}" y2="${f1(y(v))}"${v ? "" : ' class="ls-zero"'}/><text x="${L - 6}" y="${f1(y(v) + 4)}" text-anchor="end">${num(v, 0)}</text>`).join("")}${[-1, 0, 1, 2, 3].map((t) => `<text x="${f1(x(t))}" y="${BOTTOM + 18}" text-anchor="middle">${t ? num(t, 0) : `${it("t")} = 0`}</text>`).join("")}</g>`;

/** The part of a line that fits in the plot. */
export function stroke(l: Line, cls: string): string {
  const v = (t: number) => at(l, t);
  const cut = (t: number, other: number): number => {
    if (v(t) <= Y1 && v(t) >= Y0) return t;
    const edge = v(t) > Y1 ? Y1 : Y0;
    return t + ((edge - v(t)) / (v(other) - v(t))) * (other - t);
  };
  const [a, b] = [cut(T0, T1), cut(T1, T0)];
  return `<line class="${cls}" x1="${f1(x(a))}" y1="${f1(y(v(a)))}" x2="${f1(x(b))}" y2="${f1(y(v(b)))}"/>`;
}

/** The errors, each labelled on the side the line leaves free. */
export const gaps = (l: Line): string =>
  errors(l)
    .map((e, i) => {
      if (Math.abs(e) < 0.005) return "";
      const [px, from, to] = [x(T[i]), y(B[i]), y(at(l, T[i]))];
      const small = Math.abs(from - to) < 26;
      const left = l.s * e > 0;
      const label = small ? `x="${f1(px)}" y="${f1(from + (e < 0 ? 19 : -9))}" text-anchor="middle"` : `x="${f1(px + (left ? -7 : 7))}" y="${f1((from + to) / 2 + 4)}" text-anchor="${left ? "end" : "start"}"`;
      return `<line class="ls-gap" x1="${f1(px)}" x2="${f1(px)}" y1="${f1(from)}" y2="${f1(to)}"/><text class="ls-gap-n" ${label}>${short(e)}</text>`;
    })
    .join("");

export const points = (): string => T.map((t, i) => `<circle class="ls-point" cx="${f1(x(t))}" cy="${f1(y(B[i]))}" r="4.5"/>`).join("");
