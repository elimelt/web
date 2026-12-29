import { define, enable, part } from "#lib/figure.ts";
import type { Format, Layout } from "./model.ts";
import { picture, tally, words } from "./render.ts";

define("isa-immediate-wires", (root) => {
  const inputs = [...root.querySelectorAll<HTMLInputElement>("input")];
  const value = (name: string) => inputs.find((i) => i.name === name && i.checked)!.value;
  const draw = () => {
    const layout = value("iw-layout") as Layout;
    const f = value("iw-format") as Format;
    part(root, "picture").innerHTML = picture(layout, f);
    part(root, "words").textContent = words(f);
    part(root, "tally").innerHTML = tally(layout);
  };
  root.addEventListener("change", draw);
  enable(root);
  return {
    // "riscv S": a layout and a format.
    apply(state) {
      const [layout, f] = state.split(" ");
      for (const i of inputs) if (i.value === layout || i.value === f) i.checked = true;
      draw();
    },
    target: () => part(root, "picture"),
  };
});
