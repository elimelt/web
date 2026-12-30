import { define, enable, part } from "#lib/figure.ts";
import type { Stage } from "./model.ts";
import { factsHtml, partsHtml } from "./render.ts";

define("skb-parts", (root) => {
  const slider = part<HTMLInputElement>(root, "n");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="skb-stage"]')];
  const draw = () => {
    const n = Number(slider.value), stage = radios.find((r) => r.checked)!.value as Stage;
    part(root, "packets").textContent = `${n} packet${n === 1 ? "" : "s"}`;
    part(root, "parts").innerHTML = partsHtml(n, stage);
    part(root, "facts").innerHTML = factsHtml(n, stage);
  };
  enable(root);
  root.addEventListener("input", draw);
  root.addEventListener("change", draw);
  draw();
  return {
    /** "19", "45 tcp" */
    apply(state) {
      const [n, stage = "ip"] = state.split(" ");
      slider.value = n;
      for (const r of radios) r.checked = r.value === stage;
      draw();
    },
  };
});
