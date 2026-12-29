import { line, linear, log, text, twice } from "../chart.ts";
import { HIGH, LOW, chosen, left, removed, same } from "./model.ts";

export function render(): string {
  return twice((w, narrow) => {
    const h = narrow ? 262 : 300, l = narrow ? 34 : 40, r = w - 8, base = h - 58, top = 26;
    const x = log(LOW, HIGH, l + 4, r - 4), y = linear(0, 0.8, base, top);
    const hs = Array.from({ length: 501 }, (_, i) => LOW * (HIGH / LOW) ** (i / 500));
    const curve = (steps: number[]) => line(hs.map((c) => [c, left(steps, c)]), x, y);
    const rules = [0, 0.2, 0.4, 0.6, 0.8].map((v) => `<path class="oc-rule" d="M${l} ${y(v)}H${r}"/>${text(l - 6, y(v) + 4, `${v * 100}%`.replace(/\..*%/, "%"), "", "end")}`).join("");
    const ticks = removed().map((c) => `<path class="oc-tick" d="M${x(c).toFixed(1)} ${base + 3}v7"/>`).join("");
    const names = narrow
      ? text(x(2), y(0.63), "0.0198, sixteen times", "oc-name") + text(x(8), y(0.13), "sixteen different steps", "oc-name")
      : text(x(1.9), y(0.63), "one step, 0.0198, sixteen times", "oc-name") + text(x(12), y(0.125), "sixteen different steps", "oc-name");
    const dot = (cx: number, c: string) => `<circle class="oc-${c}" cx="${cx}" cy="${base + 40.5}" r="4"/>`;
    const axis = `${text(x(1) - 4, base + 27, "1")}${text(x(10), base + 27, "10", "", "middle")}${text(x(100), base + 27, "100", "", "end")}${dot(l + 4, "blue")}${text(l + 13, base + 45, narrow ? "along" : "along the floor")}${text((l + r) / 2, base + 45, "curvature", "", "middle")}${text(r - 13, base + 45, narrow ? "across" : "across the valley", "", "end")}${dot(r - 4, "orange")}`;
    return { h, body: `${text(l, 13, "Error left after sixteen steps")}${rules}${ticks}<path class="oc-other" d="${curve(same())}"/><path class="oc-main" d="${curve(chosen())}"/>${names}${axis}` };
  }, "Error left after sixteen steps, for every curvature from 1 to 100. Repeating the step 0.0198 leaves 73% at both ends. Sixteen different steps leave at most 8% anywhere.");
}
