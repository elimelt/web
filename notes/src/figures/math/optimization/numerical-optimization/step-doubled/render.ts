import { count } from "#lib/format.ts";
import { line, linear, log, text, twice } from "../chart.ts";
import data from "./data.json" with { type: "json" };

export const STEPS = 30_000, SWITCH = 15_000;

export function render(): string {
  return twice((w, narrow) => {
    const l = narrow ? 46 : 50, r = w - 8;
    const a = { top: 40, base: narrow ? 200 : 220 };
    const b = { top: a.base + 46, base: a.base + (narrow ? 136 : 146) };
    const h = b.base + 26;
    const x = linear(0, STEPS, l, r), y = linear(0, 12, a.base, a.top), z = log(1e-4, 10, b.base, b.top);
    const rules = [0, 5, 10].map((v) => `<path class="oc-rule" d="M${l} ${y(v)}H${r}"/>${text(l - 6, y(v) + 4, String(v), "", "end")}`).join("")
      + ([[1e-4, "0.0001"], [1e-2, "0.01"], [1, "1"]] as [number, string][]).map(([v, s]) => `<path class="oc-rule" d="M${l} ${z(v).toFixed(1)}H${r}"/>${text(l - 6, z(v) + 4, s, "", "end")}`).join("");
    const limit = `<path class="oc-limit" d="M${l} ${y(10)}H${x(SWITCH)}"/><path class="oc-limit" d="M${x(SWITCH)} ${y(5)}H${r}"/>`;
    const loss = data.loss as number[][];
    const mid = (k: number) => x(k + 50).toFixed(1);
    const band = `M${loss.map(([k, , hi]) => `${mid(k)} ${z(hi).toFixed(1)}`).join("L")}L${[...loss].reverse().map(([k, lo]) => `${mid(k)} ${z(lo).toFixed(1)}`).join("L")}Z`;
    const names = `${text(l, 13, "step size 0.2", "oc-name")}${text(x(SWITCH) + 7, 13, "step size 0.4", "oc-name")}`;
    const red = `${text(x(narrow ? 5200 : 7000), y(10) - 8, "2 / 0.2 = 10", "oc-red")}${text(x(SWITCH) + (narrow ? 34 : 60), y(5) + 18, "2 / 0.4 = 5", "oc-red")}`;
    const axis = [0, SWITCH, STEPS].map((k) => text(x(k), b.base + 18, k === STEPS ? `${count(k)} steps` : count(k), "", k === 0 ? "start" : k === STEPS ? "end" : "middle")).join("");
    return {
      h,
      body: `${rules}<path class="oc-rule" d="M${x(SWITCH)} 0V${b.base}"/>${names}${text(l, 32, "Largest curvature")}<path class="oc-main" d="${line(data.curvature as [number, number][], x, y)}"/>${limit}${red}${text(l, b.top - 12, "Loss")}<path class="oc-band" d="${band}"/>${axis}`,
    };
  }, "Gradient descent on a small network. With step 0.2 the largest curvature climbs from 4.7 to 10, which is 2 divided by the step, reaches it around step 6,000 and stays. At step 15,000 the step doubles to 0.4: the loss jumps from 0.0005 to 3, falls again, and the curvature settles at 5.");
}
