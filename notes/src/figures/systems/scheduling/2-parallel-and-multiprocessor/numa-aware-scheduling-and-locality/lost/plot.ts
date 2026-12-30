// The axes both charts of this note share: seconds the home core stays busy
// across, seconds of work lost upwards.

export interface Frame {
  w: number;
  h: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  xMax: number;
  yMax: number;
  xStep: number;
  yStep: number;
}

/** One drawing for a wide column and one for a phone. */
export const FRAMES: Record<"wide" | "narrow", Omit<Frame, "xMax" | "yMax" | "xStep" | "yStep">> = {
  wide: { w: 656, h: 348, left: 34, right: 10, top: 26, bottom: 42 },
  narrow: { w: 342, h: 308, left: 26, right: 8, top: 26, bottom: 42 },
};

export const X = (f: Frame, s: number): number => f.left + ((f.w - f.left - f.right) * s) / f.xMax;
export const Y = (f: Frame, s: number): number => f.h - f.bottom - ((f.h - f.top - f.bottom) * s) / f.yMax;
export const n1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);
/** Seconds, with a decimal only where it matters. */
export const secs = (v: number): string => (v >= 100 ? `${Math.round(v)}` : n1(v));

export const line = (f: Frame, cls: string, pts: [number, number][]): string =>
  `<polyline class="${cls}" points="${pts.map(([x, y]) => `${n1(X(f, x))},${n1(Y(f, y))}`).join(" ")}" />`;

export const label = (cls: string, x: number, y: number, words: string, anchor = "end"): string =>
  `<text class="${cls}" x="${n1(x)}" y="${n1(y)}" text-anchor="${anchor}">${words}</text>`;

export function axes(f: Frame, across: string): string {
  let out = "";
  for (let y = 0; y <= f.yMax; y += f.yStep) {
    out += `<line class="np-grid" x1="${f.left}" x2="${f.w - f.right}" y1="${n1(Y(f, y))}" y2="${n1(Y(f, y))}" />`;
    if (y) out += label("np-tick", f.left - 6, Y(f, y) + 4, `${y}`);
  }
  for (let x = 0; x <= f.xMax; x += f.xStep) out += label("np-tick", X(f, x), f.h - 24, x === f.xMax ? `${x} s` : `${x}`, x === f.xMax ? "end" : "middle");
  return out + label("np-tick", (f.left + f.w - f.right) / 2, f.h - 6, across, "middle") + label("np-tick", 0, 12, "seconds of work lost", "start");
}
