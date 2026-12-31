import { define, enable, part } from "#lib/figure.ts";
import { NAMES, type Fences } from "./model.ts";
import { places, result, START } from "./render.ts";

define("benchmark-fences", (root) => {
  const f: Fences = { ...START };
  const draw = (): void => {
    for (const n of NAMES) part(root, n).setAttribute("aria-pressed", String(f[n]));
    for (const [name, p] of Object.entries(places(f))) {
      const el = part(root, name);
      el.hidden = !p.show;
      el.style.left = p.left;
      el.style.width = p.width;
    }
    part(root, "result").innerHTML = result(f);
  };
  for (const n of NAMES)
    part(root, n).addEventListener("click", () => {
      f[n] = !f[n];
      draw();
    });
  enable(root);
  return {
    // the fences that are present, such as "a c", or "none"
    apply(state) {
      for (const n of NAMES) f[n] = state.split(" ").includes(n);
      draw();
    },
  };
});
