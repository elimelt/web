import { define, enable, part } from "#lib/figure.ts";
import { FINDINGS, due, parse, queue, type Finding } from "./model.ts";
import { DUE, firstWords } from "./render.ts";

define("rb-queue", (root) => {
  let all: Finding[] = FINDINGS.map((f) => ({ ...f }));
  const list = part(root, "rows");
  const rows = new Map([...list.children].map((li) => [(li as HTMLElement).dataset.id!, li as HTMLElement]));
  const boxes = [...root.querySelectorAll<HTMLInputElement>("input")];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const of = (box: HTMLInputElement): [Finding, "reachable" | "listed"] => [all.find((f) => f.id === box.dataset.id)!, box.dataset.ask as "reachable" | "listed"];

  const draw = () => {
    const before = new Map([...rows].map(([id, li]) => [id, li.getBoundingClientRect().top]));
    const held = document.activeElement;
    for (const box of boxes) {
      const [f, ask] = of(box);
      box.checked = f[ask];
    }
    for (const f of queue(all)) {
      const li = rows.get(f.id)!;
      li.dataset.due = due(f);
      part(li, `due-${f.id}`).textContent = DUE[due(f)];
      list.append(li);
    }
    // Moving a row drops the focus inside it.
    if (held instanceof HTMLElement && root.contains(held)) held.focus({ preventScroll: true });
    part(root, "first").textContent = firstWords(all);
    if (still.matches) return;
    for (const [id, li] of rows) {
      const by = before.get(id)! - li.getBoundingClientRect().top;
      if (by) li.animate?.([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 350, easing: "ease-out" });
    }
  };
  for (const box of boxes)
    box.addEventListener("change", () => {
      const [f, ask] = of(box);
      f[ask] = box.checked;
      draw();
    });
  enable(root);
  return {
    apply: (state) => {
      all = parse(state);
      draw();
    },
  };
});
