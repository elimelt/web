import { define, enable, part } from "#lib/figure.ts";
import { PLACES, type Reads } from "./model.ts";
import { START, type State, parts } from "./render.ts";

define("numa-pages", (root) => {
  const s: State = { home: [...START.home], reads: START.reads, want: START.want };
  const blocks = part(root, "blocks");
  const draw = () => {
    const p = parts(s);
    for (const name of ["threads", "loads", "total"]) part(root, name).innerHTML = p[name];
    part(root, "want-out").textContent = p.want;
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
  const want = part<HTMLInputElement>(root, "want");
  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    if (el === want) s.want = +want.value;
    else s.reads = el.value as Reads;
    draw();
  });
  enable(root);
  return {
    /** Where the blocks are, what is read, and the GB/s wanted: "one own", "turns all 10". */
    apply(state) {
      const [place, reads, gb] = state.split(" ");
      s.home = [...PLACES[place]];
      s.reads = (reads ?? "own") as Reads;
      s.want = +(gb ?? START.want);
      want.value = `${s.want}`;
      for (const r of root.querySelectorAll<HTMLInputElement>("input[type=radio]")) r.checked = r.value === s.reads;
      draw();
    },
  };
});
