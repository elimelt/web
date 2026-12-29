import { define, enable, part } from "#lib/figure.ts";
import { drawing, minutes } from "./render.ts";

define("copy-crowd", (root) => {
  const slow = part<HTMLInputElement>(root, "slowdown");
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const draw = () => {
    const x = Number(slow.value);
    part(root, "drawing").innerHTML = drawing(x, radios[1].checked);
    part(root, "usual").textContent = minutes(x);
    slow.setAttribute("aria-valuetext", minutes(x));
  };
  for (const el of [slow, ...radios]) el.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    /** "2 fixed" or "2 follow" */
    apply(state) {
      const [x, line] = state.split(" ");
      slow.value = x;
      for (const r of radios) r.checked = r.value === line;
      draw();
    },
  };
});
