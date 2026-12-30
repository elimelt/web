import { define, enable, part } from "#lib/figure.ts";
import type { Region } from "./model.ts";
import { START, rowsHtml } from "./render.ts";

define("mem-leak", (root) => {
  const s = { ...START };
  const rows = part(root, "rows");
  const fixed = part<HTMLInputElement>(root, "fixed");
  const draw = () => {
    const had = (document.activeElement as HTMLButtonElement | null)?.closest?.<HTMLButtonElement>('mem-leak button')?.value;
    rows.innerHTML = rowsHtml(s);
    if (had) rows.querySelector<HTMLButtonElement>(`button[value="${had}"]`)?.focus();
  };
  rows.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (!b) return;
    s.leaked = s.leaked === b.value ? "" : (b.value as Region);
    draw();
  });
  fixed.addEventListener("change", () => {
    s.layout = fixed.checked ? "nopie" : "pie";
    draw();
  });
  enable(root);
  return {
    apply: (state) => {
      const [leaked, layout = "pie"] = state.split(" ");
      s.leaked = leaked === "none" ? "" : (leaked as Region);
      s.layout = layout === "nopie" ? "nopie" : "pie";
      fixed.checked = s.layout === "nopie";
      draw();
    },
  };
});
