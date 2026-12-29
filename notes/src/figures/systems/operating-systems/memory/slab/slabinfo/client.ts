import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { rows } from "./render.ts";

define("slabinfo-reader", (root) => {
  const text = part<HTMLTextAreaElement>(root, "text");
  const draw = eachFrame(() => {
    part(root, "rows").innerHTML = rows(text.value);
  });
  enable(root);
  text.addEventListener("input", draw);
  text.addEventListener("focus", () => text.select(), { once: true });
  return {};
});
