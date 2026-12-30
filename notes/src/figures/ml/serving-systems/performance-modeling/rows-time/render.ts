// Time against rows on log axes: the floor, the two recorded programs, and the
// reader's guess for 16 rows, which hides the answer until it is made.

import { HAND, NUMPY, XEON, XEON_N, floor, ridgeRows, type Run } from "../model.ts";
import { axes, both, f, label, line, log, svg, text, whole, type Layout } from "../plot.ts";

const WIDE: Layout = { name: "wide", w: 656, h: 380, left: 58, right: 14, top: 14, bottom: 44 };
const PHONE: Layout = { name: "phone", w: 356, h: 360, left: 50, right: 10, top: 14, bottom: 44 };
const LOW = 10;
const HIGH = 2000;
/** The guess the slider starts on: about 16 times one row. */
export const GUESS = 380;
/** Slider steps, 100 to a factor of ten. */
export const toStep = (ms: number): number => Math.round(100 * Math.log10(ms));
export const toMs = (s: number): number => Number((10 ** (s / 100)).toPrecision(3));

const x = (l: Layout) => log(0.8, 1280, l.left, l.w - l.right);
const y = (l: Layout) => log(LOW, HIGH, l.h - l.bottom, l.top);

export const guessAt = (which: string, ms: number): string => {
  const l = which === "wide" ? WIDE : PHONE;
  return `translate(${f(x(l)(16))} ${f(y(l)(ms))})`;
};

const mark = (l: Layout, r: Run, cls: "hand" | "numpy"): string => {
  const [cx, cy] = [x(l)(r.rows), y(l)(r.ms)];
  const spread = `<path class="spread" d="M${f(cx)} ${f(y(l)(r.low))}V${f(y(l)(r.high))}"/>`;
  return `<g class="${cls}">${spread}${cls === "hand" ? `<circle class="hand" cx="${f(cx)}" cy="${f(cy)}" r="5"/>` : `<rect class="numpy" x="${f(cx - 4.5)}" y="${f(cy - 4.5)}" width="9" height="9"/>`}</g>`;
};

/** The picture in words, before and after the guess. */
export const ASKING = "Time against rows. Only one run is shown: hand-written code took 24 ms for one row. The guess for 16 rows is marked.";
export const ANSWER =
  "Time for 1 to 1,024 rows. The least possible time is 21 ms up to 35 rows and 619 ms at 1,024. Hand-written code took 24 ms for one row and 46 for 16, NumPy 26 and 157.";

const draw = (l: Layout): string => {
  const [sx, sy] = [x(l), y(l)];
  const least = (rows: number): [number, number] => [sx(rows), sy(1e3 * floor(rows, XEON_N, 4, XEON))];
  const turn = ridgeRows(XEON_N, 4, XEON);
  const slope = [turn, 64, 128, 256, 512, 1024].map(least);
  const small = l.name === "phone";
  return svg(
    l,
    ANSWER,
    `${axes(l, sx, sy, [[1, "1"], [4, "4"], [16, "16"], [64, "64"], [256, "256"], [1024, "1,024"]], [[10, "10 ms"], [30, "30"], [100, "100"], [300, "300"], [1000, "1 s"]], "rows multiplied by the matrix in one call")}
<g class="answer"><g class="series least">${line([1, 2, 4, 8, 16, 32, turn].map(least), "memory")}${line(slope, "compute")}
${text(sx(1), sy(21.1) + 20, small ? "least possible: fetching" : "least possible: fetching the matrix", "memory")}${text(sx(small ? 1100 : 1050), sy(small ? 58 : 48), small ? "arithmetic" : "least possible: arithmetic", "compute", "end")}</g>
<g class="series hand-written">${HAND.slice(1).map((r) => mark(l, r, "hand")).join("")}${text(sx(8) + 2, sy(36.7) - 13, "hand-written", "hand", "end")}</g>
<g class="series library">${NUMPY.map((r) => mark(l, r, "numpy")).join("")}${text(sx(2), sy(143) - 14, "NumPy", "numpy", "start")}</g></g>
<g class="series hand-written">${mark(l, HAND[0], "hand")}</g>
<g class="ask">${text(sx(1) + 12, sy(24.1) + 4, "one row: 24 ms", "hand")}</g>
<g class="guess" data-layout="${l.name}" transform="${guessAt(l.name, GUESS)}"><path d="M0 -8L8 0L0 8L-8 0Z"/>${label(-13, 4, "your guess", "", "end")}</g>`,
  );
};

export const verdict = (guess?: number): string => {
  const at = (runs: Run[]) => whole(runs.find((r) => r.rows === 16)!.ms);
  return `${guess ? `You guessed ${whole(guess)} ms for 16 rows. ` : "16 rows: "}${guess ? "H" : "h"}and-written code took ${at(HAND)} ms and NumPy ${at(NUMPY)}.`;
};

export function render(): string {
  return `<div class="controls"><label class="slide"><span>Your guess for 16 rows <output name="guess">${GUESS} ms</output></span><input type="range" name="slider" min="${toStep(LOW)}" max="${toStep(HIGH)}" step="1" value="${toStep(GUESS)}" aria-valuetext="${GUESS} ms" disabled></label><button type="button" name="show" disabled>Show what it took</button></div>
${both(WIDE, PHONE, draw)}
<p class="said" data-part="said" aria-live="polite">${verdict()}</p>`;
}
