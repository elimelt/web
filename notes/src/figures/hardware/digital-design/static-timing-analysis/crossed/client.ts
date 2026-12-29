import { define, enable, part } from "#lib/figure.ts";
import { drawing, lateness, readout } from "./render.ts";

define("sta-crossed", (root) => {
  const late = part<HTMLInputElement>(root, "late");
  const drop = part<HTMLInputElement>(root, "drop");
  const draw = () => {
    const by = Number(late.value);
    part(root, "drawing").innerHTML = drawing(by, drop.checked);
    part(root, "readout").innerHTML = readout(by, drop.checked);
    part(root, "lateness").textContent = lateness(by);
    late.setAttribute("aria-valuetext", lateness(by));
  };
  late.addEventListener("input", draw);
  drop.addEventListener("input", draw);
  enable(root);
  draw();

  return {
    /** How late s is in ns, then "drop" if its routes are crossed out: "3.5 drop". */
    apply(state) {
      const [by, dropped] = state.split(" ");
      late.value = by;
      drop.checked = dropped === "drop";
      draw();
    },
  };
});
