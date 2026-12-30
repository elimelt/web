import { define, part } from "#lib/figure.ts";
import { readsRow } from "../scan-board/reads.ts";
import { FIRST, drawing, label, verdict } from "./render.ts";

define("rb-kernels", (root) => {
  const svg = part(root, "drawing");
  const apply = readsRow(root, FIRST, (reads) => {
    svg.innerHTML = drawing(reads);
    svg.setAttribute("aria-label", label(reads));
    part(root, "verdict").innerHTML = verdict(reads);
  });
  return { apply, target: () => svg };
});
