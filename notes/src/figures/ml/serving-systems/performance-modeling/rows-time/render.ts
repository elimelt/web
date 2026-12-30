// Time against rows on log axes: the lower bound and the two recorded programs.

import { HAND, NUMPY, XEON, XEON_N, floor, ridgeRows, type Run } from "../model.ts";
import { axes, both, f, label, line, log, svg, text, whole, type Layout } from "../plot.ts";

const WIDE: Layout = { name: "wide", w: 656, h: 380, left: 58, right: 14, top: 14, bottom: 44 };
const PHONE: Layout = { name: "phone", w: 356, h: 360, left: 50, right: 10, top: 14, bottom: 44 };
const LOW = 10;
const HIGH = 2000;
/** What can be highlighted, and its name beside the button. */
const SERIES = { all: "all", floor: "lower bound", hand: "hand-written", numpy: "NumPy" };

const x = (l: Layout) => log(0.8, 1280, l.left, l.w - l.right);
const y = (l: Layout) => log(LOW, HIGH, l.h - l.bottom, l.top);

const mark = (l: Layout, r: Run, cls: "hand" | "numpy"): string => {
  const [cx, cy] = [x(l)(r.rows), y(l)(r.ms)];
  const spread = `<path class="spread" d="M${f(cx)} ${f(y(l)(r.low))}V${f(y(l)(r.high))}"/>`;
  return `<g class="${cls}">${spread}${cls === "hand" ? `<circle class="hand" cx="${f(cx)}" cy="${f(cy)}" r="5"/>` : `<rect class="numpy" x="${f(cx - 4.5)}" y="${f(cy - 4.5)}" width="9" height="9"/>`}</g>`;
};

/** The picture in words. */
const LABEL =
  "Time for 1 to 1,024 rows. The least possible time is 21 ms up to 35 rows and 619 ms at 1,024. Hand-written code took 24 ms for one row and 46 for 16, NumPy 26 and 157.";

const draw = (l: Layout): string => {
  const [sx, sy] = [x(l), y(l)];
  const least = (rows: number): [number, number] => [sx(rows), sy(1e3 * floor(rows, XEON_N, 4, XEON))];
  const turn = ridgeRows(XEON_N, 4, XEON);
  const slope = [turn, 64, 128, 256, 512, 1024].map(least);
  const small = l.name === "phone";
  return svg(
    l,
    LABEL,
    `${axes(l, sx, sy, [[1, "1"], [4, "4"], [16, "16"], [64, "64"], [256, "256"], [1024, "1,024"]], [[10, "10 ms"], [30, "30"], [100, "100"], [300, "300"], [1000, "1 s"]], "rows multiplied by the matrix in one call")}
<g class="series least">${line([1, 2, 4, 8, 16, 32, turn].map(least), "memory")}${line(slope, "compute")}
${text(sx(1), sy(21.1) + 20, small ? "least possible: reading" : "least possible: reading the matrix", "memory")}${text(sx(small ? 1100 : 1050), sy(small ? 58 : 48), small ? "arithmetic" : "least possible: arithmetic", "compute", "end")}</g>
<g class="series hand-written">${HAND.map((r) => mark(l, r, "hand")).join("")}${text(sx(8) + 2, sy(36.7) - 13, "hand-written", "hand", "end")}</g>
<g class="series library">${NUMPY.map((r) => mark(l, r, "numpy")).join("")}${text(sx(2), sy(143) - 14, "NumPy", "numpy", "start")}</g>`,
  );
};

export function render(): string {
  const ms = (runs: Run[], rows: number) => `${whole(runs.find((r) => r.rows === rows)!.ms)} ms`;
  const least = whole(1e3 * floor(16, XEON_N, 4, XEON));
  const radios = Object.entries(SERIES)
    .map(([value, name]) => `<label><input type="radio" name="series" value="${value}"${value === "all" ? " checked" : ""} disabled> ${name}</label>`)
    .join(" ");
  return `<div class="controls"><fieldset><legend>Highlight</legend>${radios}</fieldset></div>
${both(WIDE, PHONE, draw)}
<p class="said">For 16 rows, hand-written code took ${ms(HAND, 16)} and NumPy ${ms(NUMPY, 16)}. The least possible time is ${least} ms. The matrix has 16,384 × 16,384 numbers of 4 bytes.</p>`;
}
