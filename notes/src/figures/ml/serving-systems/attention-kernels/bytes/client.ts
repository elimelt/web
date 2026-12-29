import { define, enable, part } from "#lib/figure.ts";
import { rowsHtml } from "./render.ts";

define("attn-bytes", (root) => {
  const once = part<HTMLInputElement>(root, "once");
  const draw = () => {
    part(root, "rows").innerHTML = rowsHtml(once.checked);
  };
  once.addEventListener("change", draw);
  enable(root);
  if (once.checked) draw();
  return {
    apply(state) {
      once.checked = state === "once";
      draw();
    },
  };
});
