// Browser side: every edit runs the kernel again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { KERNELS, run, type Source } from "./model.ts";
import { panelsHtml, verdictHtml } from "./render.ts";

define("fast-kernel-bench", (root) => {
  const row = part<HTMLTextAreaElement>(root, "row");
  const col = part<HTMLTextAreaElement>(root, "col");
  const again = part<HTMLButtonElement>(root, "again");
  const verdict = part(root, "verdict");

  const fit = () => {
    for (const t of [row, col]) {
      t.style.height = "auto";
      if (t.scrollHeight) t.style.height = `${t.scrollHeight}px`;
    }
  };
  const draw = eachFrame(() => {
    fit();
    const src: Source = { row: row.value, col: col.value };
    again.hidden = src.row === KERNELS.slow.row && src.col === KERNELS.slow.col;
    try {
      const r = run(src);
      part(root, "panels").innerHTML = panelsHtml(r);
      verdict.innerHTML = verdictHtml(r);
      root.classList.remove("fk-stale");
    } catch (e) {
      const why = document.createElement("p");
      why.textContent = `This doesn’t compile yet: ${e instanceof Error ? e.message : e}.`;
      verdict.replaceChildren(why);
      root.classList.add("fk-stale");
    }
  });
  const set = (src: Source) => {
    row.value = src.row;
    col.value = src.col;
    draw();
  };
  for (const t of [row, col]) {
    t.addEventListener("input", draw);
    t.addEventListener("keydown", (e) => {
      if (e.key === "Enter") e.preventDefault();
    });
  }
  again.addEventListener("click", () => {
    set(KERNELS.slow);
    row.focus();
  });
  addEventListener("resize", fit);
  enable(root);
  draw();
  return { apply: (state) => set(KERNELS[state as keyof typeof KERNELS]) };
});
