import { define, enable, part } from "#lib/figure.ts";
import { done, lanesHtml, taken } from "./render.ts";

define("mp-company", (root) => {
  const show = () => {
    const cpus = Number(root.querySelector<HTMLInputElement>('[name="cpus"]:checked')!.value);
    part(root, "lanes").innerHTML = lanesHtml(cpus);
    part<HTMLOutputElement>(root, "taken").value = taken(cpus);
    part<HTMLOutputElement>(root, "done").value = done(cpus);
  };
  enable(root);
  root.addEventListener("change", show);
  show(); // a reload may keep the reader's choice
  return {
    apply(cpus) {
      root.querySelector<HTMLInputElement>(`[value="${cpus}"]`)!.checked = true;
      show();
    },
  };
});
