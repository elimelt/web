import { define, enable, part } from "#lib/figure.ts";
import { detailHtml } from "./render.ts";

define("other-laptop", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const show = (key: string) => {
    for (const r of radios) r.checked = r.value === key;
    part(root, "detail").innerHTML = detailHtml(key);
  };
  root.addEventListener("change", (e) => show((e.target as HTMLInputElement).value));
  enable(root);
  const now = radios.find((r) => r.checked);
  if (now) show(now.value);
  return { apply: show, target: () => root.querySelector(".ol-row:has(input:checked)") };
});
