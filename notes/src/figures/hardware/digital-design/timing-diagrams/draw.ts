// The strokes every waveform on the page is made of.

import { type Run, type Sig, stretches } from "./circuit.ts";

export const px = (n: number): string => String(Math.round(n * 10) / 10);

export interface Scale {
  /** From ns to drawing units. */
  x: (t: number) => number;
  from: number;
  to: number;
}

export const scale = (left: number, right: number, from: number, to: number): Scale => ({
  x: (t) => left + ((t - from) / (to - from)) * (right - left),
  from,
  to,
});

/** One wire as a line between a low and a high level. Where it is x, a hatched band. */
export function wave(run: Run, sig: Sig, s: Scale, top: number, h: number): string {
  const y = (v: unknown) => px(v ? top : top + h);
  const known = stretches(s.from, s.to, (t) => run.at(sig, t) !== "x");
  const unknown = stretches(s.from, s.to, (t) => run.at(sig, t) === "x");
  const line = known.map(([a, b]) => {
    let d = `M${px(s.x(a))} ${y(run.at(sig, a))}`;
    for (const e of run.of(sig)) if (e.t > a && e.t < b) d += `H${px(s.x(e.t))}V${y(e.to)}`;
    return `${d}H${px(s.x(b))}`;
  });
  return `${unknown.map(([a, b]) => band(s.x(a), s.x(b), top, h)).join("")}<path class="wf-line" d="${line.join("")}"/>`;
}

/** The band of an unknown value: a red box with strokes across. */
export function band(a: number, b: number, top: number, h: number): string {
  let d = "";
  for (let x = a + 3; x < b - 2; x += 6) d += `M${px(x)} ${px(top + h)}L${px(Math.min(x + 5, b))} ${px(top)}`;
  return `<path class="wf-x" d="M${px(a)} ${px(top)}H${px(b)}V${px(top + h)}H${px(a)}Z${d}"/>`;
}
