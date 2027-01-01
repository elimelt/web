// Browser side: the radio buttons choose a kind of curve, the slider its steepness.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { RANGE, type Curve, type Family } from "./model.ts";
import { TRUE_AT, view } from "./render.ts";

define("curve-bound", (root) => {
  const steep = part<HTMLInputElement>(root, "steep");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="family"]')];
  const output = (name: string) => part<HTMLOutputElement>(root, name);
  const family = () => radios.find((r) => r.checked)!.value as Family;

  const draw = () => {
    const curve: Curve = { family: family(), value: Number(steep.value) };
    const v = view(curve);
    part(root, "curve").setAttribute("d", v.curve);
    part(root, "hump").setAttribute("d", v.hump);
    part(root, "mean").style.left = `${v.mean}%`;
    part(root, "mark").style.left = `${v.bound}%`;
    part(root, "gap").style.width = `${v.bound - TRUE_AT}%`;
    output("formula").innerHTML = v.formula;
    output("meanText").textContent = v.meanText;
    output("bound").innerHTML = v.boundText;
    part(root, "verdict").textContent = v.verdict;
    steep.setAttribute("aria-valuetext", `bound ${v.boundSpoken}`);
  };
  const set = (name: Family, value: number) => {
    const { min, max, step } = RANGE[name];
    for (const r of radios) r.checked = r.value === name;
    steep.min = `${min}`;
    steep.max = `${max}`;
    steep.step = `${step}`;
    steep.value = `${value}`;
    draw();
  };

  enable(root);
  steep.addEventListener("input", eachFrame(draw));
  for (const r of radios) r.addEventListener("change", () => set(family(), RANGE[family()].start));
  // A reload can bring back a radio or slider position that isn't the drawn one.
  set("exponential", RANGE.exponential.start);
  return {
    /** "exponential 0.75", or a kind of curve alone for its first setting. */
    apply(state) {
      const [name, value] = state.split(" ") as [Family, string?];
      set(name, value ? Number(value) : RANGE[name].start);
    },
  };
});
