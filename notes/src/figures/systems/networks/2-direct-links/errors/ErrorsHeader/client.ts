import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { BITS, judge, stamp, state, toggle, type Rule } from "./model.ts";
import { cellClass, cellLabel, cells, reading, result, verdict } from "./render.ts";

define("errors-header", (root) => {
  const rule = root.dataset.rule as Rule;
  const grid = part(root, "grid");
  const buttons = [...grid.querySelectorAll<HTMLButtonElement>("button")];
  const under = [...part(root, "result").children];
  let flips = state(rule, root.dataset.state!);
  let focus = 0;

  const shape = () => root.querySelector<HTMLInputElement>('input[value="shape"]')?.checked ?? false;
  const places = (i: number) => (shape() ? stamp(i) : [i]);

  const draw = eachFrame(() => {
    const j = judge(rule, flips);
    cells(j, flips).forEach((c, i) => {
      const b = buttons[i];
      b.className = cellClass(c);
      b.textContent = c.bit;
      b.setAttribute("aria-pressed", String(c.flipped));
      b.setAttribute("aria-label", cellLabel(i, c));
    });
    result(rule, j).forEach((v, i) => (under[i].textContent = v));
    part(root, "verdict").innerHTML = verdict(rule, flips, j, shape());
    part(root, "reading").innerHTML = reading(rule, j);
  });
  // Shows where the shape would land before it is laid down.
  const hint = (i: number | null) => {
    const on = new Set(i !== null && shape() ? stamp(i) : []);
    buttons.forEach((b, k) => b.toggleAttribute("data-hint", on.has(k)));
  };
  const index = (event: Event): number | null => {
    const b = (event.target as Element).closest<HTMLElement>("[data-i]");
    return b ? Number(b.dataset.i) : null;
  };
  const moveTo = (i: number) => {
    buttons[focus].tabIndex = -1;
    focus = i;
    buttons[i].tabIndex = 0;
  };

  grid.addEventListener("click", (event) => {
    const i = index(event);
    if (i === null) return;
    moveTo(i);
    flips = toggle(flips, places(i));
    draw();
  });
  grid.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -16, ArrowDown: 16 }[event.key];
    if (!step || focus + step < 0 || focus + step >= BITS) return;
    event.preventDefault();
    moveTo(focus + step);
    buttons[focus].focus();
  });
  grid.addEventListener("pointerover", (event) => hint(index(event)));
  grid.addEventListener("pointerleave", () => hint(null));
  grid.addEventListener("focusin", (event) => hint(index(event)));
  grid.addEventListener("focusout", () => hint(null));
  root.querySelector(".eh-brush")?.addEventListener("change", draw);
  part(root, "reset").addEventListener("click", () => {
    flips = new Set();
    draw();
  });
  enable(root);
  return {
    apply(name) {
      flips = state(rule, name);
      // The state that shows the shape also hands it to the reader.
      const brush = root.querySelector<HTMLInputElement>(`input[value="${name === "shape" ? "shape" : "bit"}"]`);
      if (brush) brush.checked = true;
      draw();
    },
  };
});
