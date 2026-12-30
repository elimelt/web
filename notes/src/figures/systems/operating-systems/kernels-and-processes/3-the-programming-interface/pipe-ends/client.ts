// Browser side: a press opens or closes one spare end, and both pipelines are
// run again. A phrase in the text sets the ends and marks those at fault.

import { define, enable, part } from "#lib/figure.ts";
import { run, SPARES, type Spare } from "./model.ts";
import { score, terminal } from "./render.ts";

define("pipe-ends", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-spare]")];
  let open = new Set<Spare>(SPARES);

  const draw = (blame = false) => {
    const guilty = new Set<string>();
    if (blame) {
      for (const r of run("ls", open).holders) guilty.add(`${r}-write`);
      for (const r of run("yes", open).holders) guilty.add(`${r}-read`);
    }
    for (const b of buttons) {
      const id = b.dataset.spare as Spare;
      const is = open.has(id);
      b.setAttribute("aria-checked", `${is}`);
      b.setAttribute("aria-label", b.getAttribute("aria-label")!.replace(/(open|closed)$/, is ? "open" : "closed"));
      b.querySelector("span")!.textContent = is ? "open" : "closed";
      b.classList.toggle("pe-guilty", is && guilty.has(id));
    }
    for (const p of ["ls", "yes"] as const) part(root, p).innerHTML = terminal(p, open);
    part(root, "score").innerHTML = score(open);
  };

  enable(root);
  root.addEventListener("click", (event) => {
    const id = (event.target as Element).closest<HTMLElement>("[data-spare]")?.dataset.spare as Spare | undefined;
    if (!id) return;
    if (!open.delete(id)) open.add(id);
    draw();
  });
  return {
    /** The spares left open, as "shell-write right-read", or "none". */
    apply(state) {
      open = new Set(SPARES.filter((s) => state.split(" ").includes(s)));
      draw(true);
    },
  };
});
