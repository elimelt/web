import { define, enable } from "../../../../../../lib/figure.ts";

define("on-call", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="repair"]')];
  const set = (repair: string) => {
    root.dataset.show = repair;
    for (const r of radios) r.checked = r.value === repair;
  };
  for (const r of radios) r.addEventListener("change", () => set(r.value));
  enable(root);
  return { apply: set };
});
