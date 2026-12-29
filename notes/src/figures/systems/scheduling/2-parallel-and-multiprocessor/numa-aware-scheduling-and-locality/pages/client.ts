import { define, enable, part } from "#lib/figure.ts";
import { PLACES, type Reads } from "./model.ts";
import { START, type State, parts } from "./render.ts";

define("numa-pages", (root) => {
  const s: State = { home: [...START.home], reads: START.reads };
  const blocks = part(root, "blocks");
  const draw = () => {
    const p = parts(s);
    for (const name of ["threads", "loads", "total"]) part(root, name).innerHTML = p[name];
    // Keep the buttons, so focus and a drag across them carry on.
    s.home.forEach((n, i) => {
      const b = blocks.children[i] as HTMLElement;
      b.className = `pg-n${n}`;
      b.textContent = `${n}`;
      b.setAttribute("aria-label", `Block ${i + 1}, on node ${n}. Move it`);
    });
  };
  const at = (event: Event) => (event.target as Element).closest<HTMLElement>("[data-block]");
  blocks.addEventListener("click", (event) => {
    const b = at(event);
    if (!b) return;
    const i = +b.dataset.block!;
    s.home[i] = 1 - s.home[i];
    draw();
  });
  root.addEventListener("change", (event) => {
    s.reads = (event.target as HTMLInputElement).value as Reads;
    draw();
  });
  enable(root);
  return {
    /** Where the blocks are and what is read: "one own", "turns all". */
    apply(state) {
      const [place, reads] = state.split(" ");
      s.home = [...PLACES[place]];
      s.reads = (reads ?? "own") as Reads;
      for (const r of root.querySelectorAll<HTMLInputElement>("input[type=radio]")) r.checked = r.value === s.reads;
      draw();
    },
  };
});
