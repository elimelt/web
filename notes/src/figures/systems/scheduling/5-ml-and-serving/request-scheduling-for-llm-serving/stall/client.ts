// Browser side: each joint of the prompt bar is a button that splits or rejoins it.

import { define, enable, part } from "#lib/figure.ts";
import { every } from "./model.ts";
import { bandHeight, view } from "./render.ts";

define("llm-stall", (root) => {
  const joints = [...root.querySelectorAll<HTMLButtonElement>("[data-cut]")];
  let cuts = new Set<number>();

  const draw = () => {
    const v = view([...cuts]);
    for (const b of joints) b.setAttribute("aria-pressed", `${cuts.has(Number(b.dataset.cut))}`);
    v.rows.forEach((r, i) => (root.querySelector(`svg[data-row="${i}"]`)!.innerHTML = r));
    const band = part(root, "band");
    band.style.left = `${v.left}%`;
    band.style.width = `${v.width}%`;
    band.style.height = bandHeight(v.frozen);
    part<HTMLOutputElement>(root, "gap").value = v.gap;
    part<HTMLOutputElement>(root, "first").value = v.first;
    part<HTMLOutputElement>(root, "tenth").value = v.tenth;
  };

  enable(root);
  root.addEventListener("click", (event) => {
    const on = event.target as HTMLElement;
    let joint = on.closest<HTMLButtonElement>("[data-cut]");
    if (!joint && on.matches(".ls-prompt i")) {
      // A click between two joints means the nearer one.
      const box = on.getBoundingClientRect();
      const [left, right] = [on.previousElementSibling, on.nextElementSibling] as (HTMLButtonElement | null)[];
      joint = event.clientX < box.left + box.width / 2 ? (left ?? right) : (right ?? left);
    }
    if (!joint) return;
    const at = Number(joint.dataset.cut);
    if (!cuts.delete(at)) cuts.add(at);
    draw();
  });
  return {
    /** "0" for the whole prompt, or the size of every piece. */
    apply(size) {
      cuts = new Set(Number(size) ? every(Number(size)) : []);
      draw();
    },
  };
});
