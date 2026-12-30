import { define, enable, part } from "#lib/figure.ts";
import type { Range } from "./model.ts";
import { rowsHtml } from "./render.ts";

define("raft-downtime", (root) => {
  const draw = (r: string) => (part(root, "rows").innerHTML = rowsHtml(r as Range));
  enable(root);
  root.addEventListener("change", (event) => draw((event.target as HTMLInputElement).value));
  return {
    apply(state) {
      root.querySelector<HTMLInputElement>(`[value="${state}"]`)!.checked = true;
      draw(state);
    },
  };
});
