import { define, enable, part } from "#lib/figure.ts";
import { CHANGES } from "./model.ts";
import { verdict } from "./render.ts";

define("admission-guess", (root) => {
  const all = part<HTMLButtonElement>(root, "all");
  const rows = [...root.querySelectorAll<HTMLElement>("[data-change]")];
  const cover = (row: HTMLElement) => row.querySelector<HTMLElement>(".ag-cover")!;
  const said = (row: HTMLElement) => row.querySelector<HTMLElement>(".ag-verdict")!;

  const reveal = (row: HTMLElement, guess?: string) => {
    if (cover(row).hidden) return;
    const change = CHANGES.find((c) => c.id === row.dataset.change)!;
    const v = verdict(change);
    cover(row).hidden = true;
    const right = guess && (guess === "back") === v.back;
    said(row).textContent = guess ? `${right ? "Yes." : "No."} ${v.text}` : v.text;
    all.hidden = rows.every((r) => cover(r).hidden);
  };
  for (const row of rows) {
    cover(row).hidden = false;
    said(row).textContent = "";
    row.addEventListener("click", (e) => {
      const b = (e.target as Element).closest("button");
      if (b) reveal(row, b.value);
    });
  }
  all.hidden = false;
  all.addEventListener("click", () => rows.forEach((r) => reveal(r)));
  enable(root);

  return {
    apply: (id) => rows.forEach((r) => (id === "all" || r.dataset.change === id) && reveal(r)),
    target: () => root,
  };
});
