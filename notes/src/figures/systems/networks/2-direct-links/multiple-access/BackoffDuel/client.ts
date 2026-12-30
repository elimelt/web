import { define, enable, part } from "#lib/figure.ts";
import { duel } from "./model.ts";
import { SEED, rowsHtml, verdict } from "./render.ts";

define("backoff-duel", (root) => {
  let seed = SEED;
  enable(root);
  part(root, "again").addEventListener("click", () => {
    const d = duel(++seed);
    part(root, "rows").innerHTML = rowsHtml(d);
    part(root, "end").textContent = verdict(d);
  });
  return { target: () => part(root, "rows") };
});
