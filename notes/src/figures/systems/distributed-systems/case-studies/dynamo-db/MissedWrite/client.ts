import { define, enable, part } from "../../../../../../lib/figure.ts";
import { OPENING, parse, type Up } from "./model.ts";
import { cls, parts } from "./render.ts";

define("missed-write", (root) => {
  let up: Up = { write: [...OPENING.write], read: [...OPENING.read] };
  const draw = () => {
    const p = parts(up);
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-when]")) {
      const when = b.dataset.when as keyof Up;
      const i = Number(b.dataset.node);
      b.setAttribute("aria-pressed", String(up[when][i]));
      b.className = cls(p[when][i]);
      b.querySelector("small")!.textContent = p[when][i];
    }
    part(root, "pairs").innerHTML = p.pairs;
    part(root, "score").textContent = p.score;
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-when]");
    if (!b) return;
    const when = b.dataset.when as keyof Up;
    up[when][Number(b.dataset.node)] = !up[when][Number(b.dataset.node)];
    draw();
  });
  return {
    apply(state) {
      up = parse(state);
      draw();
    },
  };
});
