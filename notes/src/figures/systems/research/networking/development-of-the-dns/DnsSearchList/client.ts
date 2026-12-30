// Browser side: a name to type, and one of two machines.

import { define, enable, part } from "#lib/figure.ts";
import { askedHtml } from "./render.ts";

define("dns-search-list", (root) => {
  const typed = part<HTMLInputElement>(root, "typed");
  const draw = () => {
    const where = root.querySelector<HTMLInputElement>('input[name="where"]:checked')!.value;
    part(root, "asked").innerHTML = askedHtml(typed.value.trim(), where);
  };
  root.addEventListener("input", draw);
  root.addEventListener("change", draw);
  enable(root);
  draw();
  return {
    /** "pod www.example.com." */
    apply(state) {
      const [where, name] = state.split(" ");
      typed.value = name;
      root.querySelector<HTMLInputElement>(`input[name="where"][value="${where}"]`)!.checked = true;
      draw();
    },
  };
});
