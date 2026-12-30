// Browser side: every edit runs the kernel again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { KERNELS, parse, run, type Source } from "./model.ts";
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
  /** Marks the line that doesn't compile, and says which it is. */
  const broken = (): string => {
    let first = "";
    for (const t of [row, col]) {
      let bad = false;
      try {
        parse(t.value);
      } catch {
        bad = true;
      }
      t.setAttribute("aria-invalid", String(bad));
      if (bad) first ||= t.name;
    }
    return first;
  };
  const draw = eachFrame(() => {
    fit();
    const src: Source = { row: row.value, col: col.value };
    again.hidden = src.row === KERNELS.slow.row && src.col === KERNELS.slow.col;
    const line = broken();
    try {
      const r = run(src);
      part(root, "panels").innerHTML = panelsHtml(r);
      verdict.innerHTML = verdictHtml(r);
      root.classList.remove("fk-stale");
    } catch (e) {
      const why = document.createElement("p");
      why.className = "fk-bad";
      why.textContent = `${line ? `The line for ${line} doesn’t compile yet` : "This can’t run"}: ${e instanceof Error ? e.message : e}.`;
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
