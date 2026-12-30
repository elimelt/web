// Rate against FLOP per byte: the CPU's limits with the runs of the first
// figure, and an H100's limits with one product of Llama 2 70B on them.

import { H100, HAND, LLAMA_N, NUMPY, XEON, XEON_N, flops, floor, intensity, ridgeRows, type Machine, type Run } from "../model.ts";
import { axes, both, f, label, line, log, svg, text, whole, type Layout } from "../plot.ts";

const WIDE: Layout = { name: "wide", w: 656, h: 430, left: 74, right: 14, top: 26, bottom: 44 };
const PHONE: Layout = { name: "phone", w: 356, h: 400, left: 62, right: 10, top: 26, bottom: 44 };
export const TOKENS = 16;
/** Slider steps, 10 to a doubling. */
export const toTokens = (s: number): number => Math.round(2 ** (s / 10));

const x = (l: Layout) => log(0.4, 2048, l.left, l.w - l.right);
const y = (l: Layout) => log(5e9, 1.2e15, l.h - l.bottom, l.top);

export const place = (which: string, tokens: number): string => {
  const l = which === "wide" ? WIDE : PHONE;
  const rate = flops(tokens, LLAMA_N) / floor(tokens, LLAMA_N, 2, H100);
  return `translate(${f(x(l)(intensity(tokens, LLAMA_N, 2)))} ${f(y(l)(rate))})`;
};

/** The point's name stands under it and to the right, as far as there is room. */
export const named = (which: string, tokens: number): string => {
  const l = which === "wide" ? WIDE : PHONE;
  const room = l.w - 78 - x(l)(intensity(tokens, LLAMA_N, 2));
  return label(Math.min(9, room), 21, tokens === 1 ? "1 token" : `${whole(tokens)} tokens`, "who");
};

export const say = (tokens: number): string => {
  const us = 1e6 * floor(tokens, LLAMA_N, 2, H100);
  const i = intensity(tokens, LLAMA_N, 2);
  const by = i < H100.peak / H100.bandwidth ? "memory bandwidth" : "arithmetic";
  return `At least <b>${us.toFixed(us < 100 ? 1 : 0)} µs</b>, limited by ${by}. The intensity is ${i < 100 ? i.toFixed(1) : whole(i)} FLOP per byte.`;
};

const roof = (l: Layout, m: Machine, turn: string): string => {
  const [sx, sy] = [x(l), y(l)];
  const ridge = m.peak / m.bandwidth;
  return `<path class="drop" d="M${f(sx(ridge))} ${f(sy(m.peak))}V${l.h - l.bottom}"/>${line([[sx(0.4), sy(0.4 * m.bandwidth)], [sx(ridge), sy(m.peak)]], "memory")}${line([[sx(ridge), sy(m.peak)], [sx(2048), sy(m.peak)]], "compute")}${text(sx(ridge) + 5, l.h - l.bottom - 22, turn, "ridge")}${text(sx(ridge) + 5, l.h - l.bottom - 7, `at ${Math.floor(ridge)}`, "ridge")}`;
};

const dots = (l: Layout, runs: Run[], cls: "hand" | "numpy"): string =>
  runs
    .map((r) => {
      const [cx, cy] = [x(l)(intensity(r.rows, XEON_N, 4)), y(l)(flops(r.rows, XEON_N) / (r.ms / 1e3))];
      return cls === "hand" ? `<circle class="hand" cx="${f(cx)}" cy="${f(cy)}" r="4.5"/>` : `<rect class="numpy" x="${f(cx - 4)}" y="${f(cy - 4)}" width="8" height="8"/>`;
    })
    .join("");

const draw = (l: Layout): string => {
  const [sx, sy] = [x(l), y(l)];
  const small = l.name === "phone";
  return svg(
    l,
    "The rooflines of the CPU and the H100. The CPU's ridge is at 17 FLOP per byte, the H100's at 295. All recorded CPU runs lie below the CPU's limits.",
    `${axes(l, sx, sy, [[1, "1"], [4, "4"], [16, "16"], [64, "64"], [256, "256"], [1024, "1,024"]], [[1e10, "10 G"], [1e11, "100 G"], [1e12, "1 T"], [1e13, "10 T"], [1e14, "100 T"], [1e15, "1,000 T"]], "intensity: FLOP per byte moved")}
${text(0, 10, "FLOP per second", "axis-name")}
${roof(l, XEON, `${whole(ridgeRows(XEON_N, 4, XEON))} rows`)}${roof(l, H100, `${whole(ridgeRows(LLAMA_N, 2, H100))} tokens`)}
${text(sx(1900), sy(989e12) - 8, small ? "989 T" : "arithmetic: 989 T", "compute", "end")}
${text(sx(30) - 12, sy(30 * 3.35e12) - 2, small ? "3.35 TB/s" : "memory: 3.35 TB/s", "memory", "end")}
${text(sx(1900), sy(888e9) - 9, small ? "888 G" : "arithmetic: 888 G", "compute", "end")}
${text(sx(0.45), sy(small ? 1.4e11 : 6e10), "51 GB/s", "memory")}
${text(sx(0.45), sy(8e12), "H100", "who")}${text(sx(0.45), sy(small ? 3.6e11 : 1.8e11), small ? "CPU" : "four CPU cores", "who")}
${label(sx(small ? 10 : 9.5), sy(small ? 3.3e11 : 2.9e11), "hand-written", "hand")}${text(sx(small ? 3.6 : 4.6), sy(small ? 1.5e10 : 1.8e10), "NumPy", "numpy")}
${dots(l, NUMPY, "numpy")}${dots(l, HAND, "hand")}
<g class="at" data-layout="${l.name}" transform="${place(l.name, TOKENS)}"><circle r="7"/><g class="name">${named(l.name, TOKENS)}</g></g>`,
  );
};

export function render(): string {
  return `<div class="controls"><label class="slide"><span>One product on the H100, for <output name="tokens">${whole(TOKENS)} tokens</output></span><input type="range" name="slider" min="0" max="120" step="1" value="${Math.log2(TOKENS) * 10}" aria-valuetext="${TOKENS} tokens" disabled></label></div>
${both(WIDE, PHONE, draw)}
<p class="said" data-part="said">${say(TOKENS)}</p>`;
}
