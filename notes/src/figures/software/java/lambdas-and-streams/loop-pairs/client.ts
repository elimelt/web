// Browser side: pick an input, and each half shows what it returned.
import { define, enable, part } from "#lib/figure.ts";
import { INPUTS, PAIRS, output, shown } from "./model.ts";

define("java-loop-pairs", (root) => {
  let about = "group";
  const show = (id: string) => {
    about = { huge: "sum", add: "filter" }[id] ?? "group";
    const input = INPUTS.find(([i]) => i === id)!;
    for (const b of root.querySelectorAll<HTMLElement>("[data-input]")) b.setAttribute("aria-pressed", String(b.dataset.input === id));
    part(root, "says").textContent = input[2];
    for (const [pair] of PAIRS) {
      const section = root.querySelector<HTMLElement>(`[data-pair="${pair}"]`)!;
      const out = output(input[0], pair);
      section.classList.toggle("lp-differs", out.differs);
      for (const side of ["loop", "stream"] as const) {
        const p = section.querySelector<HTMLElement>(`[data-side="${side}"]`)!;
        p.firstElementChild!.textContent = shown(out[side]);
        p.classList.toggle("lp-none", !out[side]);
      }
    }
  };
  root.addEventListener("click", (event) => {
    const id = (event.target as Element).closest<HTMLElement>("[data-input]")?.dataset.input;
    if (id) show(id);
  });
  enable(root);
  return { apply: show, target: () => root.querySelector(`[data-pair="${about}"]`) };
});
