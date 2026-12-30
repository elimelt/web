import { define, enable, part } from "#lib/figure.ts";
import { board, say } from "./render.ts";

define("rt-lock-wait", (root) => {
  const radio = part<HTMLInputElement>(root, "radio");
  const inherit = part<HTMLInputElement>(root, "inherit");
  const draw = () => {
    const n = Number(radio.value);
    part(root, "board").innerHTML = board(n, inherit.checked);
    part(root, "say").innerHTML = say(n, inherit.checked);
    part(root, "length").textContent = `${n} ms`;
    radio.setAttribute("aria-valuetext", `${n} ms`);
  };
  radio.addEventListener("input", draw);
  inherit.addEventListener("change", draw);
  enable(root);
  draw();
  return {
    /** "7" or "7 inherit". */
    apply(state) {
      const [n, on] = state.split(" ");
      radio.value = n;
      inherit.checked = on === "inherit";
      draw();
    },
  };
});
