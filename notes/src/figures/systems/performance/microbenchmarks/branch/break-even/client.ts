// Browser side: three numbers in, a plot out.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { RECORDED, type Timings } from "./model.ts";
import { areas, places, result, ticks } from "./render.ts";

const NAMES = ["right", "half", "mask"] as const;

define("branch-break-even", (root) => {
  const t: Timings = { ...RECORDED };
  const fields = NAMES.map((name) => part<HTMLInputElement>(root.querySelector<HTMLElement>(".be-fields")!, name));

  const draw = eachFrame(() => {
    const a = areas(t);
    for (const [name, d] of Object.entries(a.paths)) part(root, `p-${name}`).setAttribute("d", d);
    for (const [name, style] of Object.entries(places(t))) {
      const el = root.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
      for (const [k, v] of Object.entries(style)) el.style.setProperty(k, v);
    }
    part(root, "rows").innerHTML = ticks(t);
    part(root, "low").textContent = `${(100 * a.tie).toFixed(1)}%`;
    part(root, "high").textContent = `${(100 * (1 - a.tie)).toFixed(1)}%`;
    root.toggleAttribute("data-near", a.tie > 0.3);
    root.toggleAttribute("data-slim", a.tie < 0.1);
    part(root, "result").innerHTML = result(t);
  });

  fields.forEach((field, i) => {
    field.addEventListener("input", () => {
      const v = field.valueAsNumber;
      if (!(v >= 0 && v <= 999)) return;
      t[NAMES[i]] = v;
      draw();
    });
    field.addEventListener("change", () => (field.value = String(t[NAMES[i]])));
  });
  enable(root);

  return {
    // "right half mask", in ns per element
    apply(state) {
      state.split(" ").forEach((v, i) => {
        t[NAMES[i]] = Number(v);
        fields[i].value = v;
      });
      draw();
    },
  };
});
