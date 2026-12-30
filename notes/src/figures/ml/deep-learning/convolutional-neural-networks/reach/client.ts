import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { SLOTS } from "./model.ts";
import { patch, readout, sizes } from "./render.ts";

define("cnn-reach", (root) => {
  const selects = Array.from({ length: SLOTS }, (_, i) => part<HTMLSelectElement>(root, `layer-${i}`));
  const draw = eachFrame(() => {
    const kinds = selects.map((s) => s.value);
    part(root, "view").innerHTML = patch(kinds);
    part(root, "say").textContent = readout(kinds);
    sizes(kinds).forEach((s, i) => (part<HTMLOutputElement>(root, `size-${i}`).value = s));
  });
  for (const s of selects) {
    s.disabled = false;
    s.addEventListener("change", draw);
  }
  enable(root);
  return {
    /** "c3 c3d2 c3d4": the layers from the first up. */
    apply(state) {
      const kinds = state.split(" ");
      selects.forEach((s, i) => (s.value = kinds[i] ?? "none"));
      draw();
    },
  };
});
