import { define, enable, part } from "#lib/figure.ts";
import { WAYS } from "./model.ts";
import { plotHtml } from "./render.ts";

define("gfs-push-chain", (root) => {
  const inputs = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const show = (key: string) => {
    const way = WAYS.find((w) => w.key === key);
    if (!way) return;
    for (const i of inputs) i.checked = i.value === key;
    part(root, "plot").innerHTML = plotHtml(way);
  };
  for (const i of inputs) i.addEventListener("change", () => show(i.value));
  enable(root);
  return { apply: show };
});
