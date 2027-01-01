// Still chart: how long one read takes when the file system is part of the
// kernel and when it is a process. Both scales are logarithmic, so equal
// distances up are equal ratios.

/** Nanoseconds, medians of the five repetitions in wall.jsonl. */
export const POINTS = [
  { bytes: 1, kernel: 227, process: 3400 },
  { bytes: 4096, kernel: 265, process: 3730 },
  { bytes: 16384, kernel: 741, process: 5636 },
  { bytes: 65536, kernel: 3315, process: 11922 },
  { bytes: 262144, kernel: 12584, process: 36446 },
  { bytes: 1048576, kernel: 73231, process: 216275 },
];

const W = 420;
const H = 250;
const LEFT = 46;
const RIGHT = 84;
const TOP = 14;
const BOTTOM = 40;
const SHOWN = POINTS.slice(1);
const x = (bytes: number): number => LEFT + (Math.log2(bytes / 4096) / 8) * (W - LEFT - RIGHT);
const y = (ns: number): number => H - BOTTOM - (Math.log10(ns / 100) / 3.5) * (H - TOP - BOTTOM);
const f = (n: number): string => n.toFixed(1);

const line = (k: "kernel" | "process"): string =>
  `<polyline class="rt-${k}" points="${SHOWN.map((p) => `${f(x(p.bytes))},${f(y(p[k]))}`).join(" ")}"/>` +
  SHOWN.map((p) => `<circle class="rt-${k}" cx="${f(x(p.bytes))}" cy="${f(y(p[k]))}" r="3"/>`).join("");

export function render(): string {
  const last = SHOWN[SHOWN.length - 1];
  const ticksY = [["0.1 µs", 100], ["1 µs", 1e3], ["10 µs", 1e4], ["100 µs", 1e5]] as const;
  const ticksX = [["4 KiB", 4096], ["16", 16384], ["64", 65536], ["256", 262144], ["1 MiB", 1048576]] as const;
  const grid = ticksY.map(([t, v]) => `<line class="rt-grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="rt-tick" x="${LEFT - 6}" y="${f(y(v) + 4)}" text-anchor="end">${t}</text>`).join("");
  const axis = ticksX.map(([t, v]) => `<text class="rt-tick" x="${f(x(v))}" y="${H - BOTTOM + 17}" text-anchor="middle">${t}</text>`).join("");
  const gaps = SHOWN.map((p) => {
    const times = p.process / p.kernel;
    return `<line class="rt-gap" x1="${f(x(p.bytes))}" x2="${f(x(p.bytes))}" y1="${f(y(p.kernel) - 5)}" y2="${f(y(p.process) + 5)}"/><text class="rt-times" x="${f(x(p.bytes))}" y="${f(y(p.process) - 9)}" text-anchor="middle">${times.toFixed(times < 9.5 ? 1 : 0)}×</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time of one read against its size. At 4 KiB the kernel needs 0.27 microseconds and the process 3.7, 14 times as long. At 1 MiB they need 73 and 216, 3 times as long.">
${grid}${axis}${gaps}${line("kernel")}${line("process")}
<text class="rt-label rt-process" x="${f(x(last.bytes) + 9)}" y="${f(y(last.process) + 2)}">file system</text><text class="rt-label rt-process" x="${f(x(last.bytes) + 9)}" y="${f(y(last.process) + 15)}">in a process</text>
<text class="rt-label rt-kernel" x="${f(x(last.bytes) + 9)}" y="${f(y(last.kernel) + 15)}">in the</text><text class="rt-label rt-kernel" x="${f(x(last.bytes) + 9)}" y="${f(y(last.kernel) + 28)}">kernel</text>
<text class="rt-tick" x="${f((LEFT + W - RIGHT) / 2)}" y="${H - 5}" text-anchor="middle">size of the read</text>
</svg>`;
}
