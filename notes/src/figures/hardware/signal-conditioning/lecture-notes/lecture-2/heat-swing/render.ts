// One and a half swings of an outlet's voltage, and under it the heat that it
// makes in a 10 ohm heater, on the same time axis.

import { drawing, text, type Point } from "#lib/schematic.ts";
import { PEAK, PERIOD, RMS, volts, watts } from "./model.ts";

const [L, R] = [58, 350];
const SPAN = 1.5 * PERIOD;
const STEPS = 180;
const x = (t: number): number => L + (t / SPAN) * (R - L);
const yVolts = (v: number): number => 62 - (v / PEAK) * 44;
const yWatts = (w: number): number => 246 - (w / 2880) * 104;
const AVERAGE = RMS ** 2 / 10;

const times = Array.from({ length: STEPS + 1 }, (_, i) => (i / STEPS) * SPAN);
const path = (points: Point[]): string => `M${points.map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join("L")}`;
const across = (y: number, name: string): string => `<path class="${name}" d="M${L} ${y}H${R}"/>`;
const mark = (y: number, words: string, role: "volts" | "heat" | "dim", bold = false): string => text([L - 8, y], words, { anchor: "end", size: 12.5, role, bold });

export function render(): string {
  const heat = times.map((t): Point => [x(t), yWatts(watts(t))]);
  const tops = times.map((t): Point => [x(t), yWatts(Math.max(AVERAGE, watts(t)))]);
  const line = yWatts(AVERAGE);
  return drawing(
    [360, 268],
    "Above, an outlet's voltage swings between plus and minus 170 volts, with its RMS value of 120 volts marked. Below, the heat it makes in a 10 ohm heater swings between 0 and 2880 watts, twice as often. Its average is 1440 watts, and the tops above that line are as large as the gaps below it.",
    across(yVolts(0), "hs-axis"),
    across(yVolts(RMS), "hs-steady hs-volts"),
    `<path class="hs-volts" d="${path(times.map((t): Point => [x(t), yVolts(volts(t))]))}"/>`,
    mark(yVolts(PEAK), "170 V", "volts", true),
    mark(yVolts(RMS) + 3, "120 V", "volts"),
    mark(yVolts(0), "0", "dim"),
    mark(yVolts(-PEAK), "−170 V", "volts"),
    `<path class="hs-under" d="${path(heat)}V${yWatts(0)}H${L}Z"/><path class="hs-tops" d="${path(tops)}V${line}H${L}Z"/>`,
    `<path class="hs-heat" d="${path(heat)}"/>`,
    across(yWatts(0), "hs-axis"),
    across(line, "hs-steady hs-average"),
    mark(yWatts(2880), "2880 W", "heat"),
    mark(line, "1440 W", "heat", true),
    mark(yWatts(0), "0", "dim"),
    text([L, 260], "0", { size: 11.5, role: "dim" }),
    text([x(PERIOD), 260], "1/60 s", { size: 11.5, role: "dim" }),
  );
}
