// Browser side: press or paint elements to change the side they take, set how
// many there are, let the vector code test its mask.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { DEFAULT, parse, type State } from "./model.ts";
import { cell, sheets } from "./render.ts";

define("lane-sheet", (root) => {
  const cells = part(root, "strip");
  const n = part<HTMLInputElement>(root, "n");
  const test = part<HTMLInputElement>(root, "test");
  let s: State = { ...DEFAULT, minus: new Set(DEFAULT.minus) };
  let at = 0;
  let mark = -1;
  let painting: boolean | null = null;
  let before: State = s;
  const buttons = [...cells.querySelectorAll<HTMLButtonElement>("button")];

  const draw = eachFrame(() => {
    const had = cells.contains(document.activeElement);
    at = Math.min(at, s.n - 1);
    buttons.forEach((b, i) => {
      const c = cell(s, i);
      b.className = c.cls;
      b.textContent = c.sign;
      b.setAttribute("aria-label", c.label);
      b.disabled = c.off;
      b.tabIndex = i === at ? 0 : -1;
    });
    if (had) buttons[at].focus();
    part(root, "sheets").innerHTML = sheets(s, mark);
    n.value = String(s.n);
    part(root, "n-out").textContent = String(s.n);
    test.checked = s.test;
  });
  const set = (i: number, minus: boolean) => {
    const next = new Set(s.minus);
    if (minus) next.add(i);
    else next.delete(i);
    s = { ...s, minus: next };
    at = mark = i;
    draw();
  };
  const under = (e: PointerEvent): number => {
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>("button");
    return b && cells.contains(b) && !b.disabled ? Number(b.value) : -1;
  };

  cells.addEventListener("pointerdown", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || e.button !== 0) return;
    before = s;
    painting = !s.minus.has(Number(b.value));
    set(Number(b.value), painting);
  });
  cells.addEventListener("pointermove", (e) => {
    const i = under(e);
    if (i < 0) return;
    if (painting !== null && e.buttons && s.minus.has(i) !== painting) set(i, painting);
    else if (i !== mark) {
      mark = i;
      part(root, "sheets").innerHTML = sheets(s, mark);
    }
  });
  window.addEventListener("pointerup", () => (painting = null));
  // The finger was scrolling the page, not pressing an element.
  window.addEventListener("pointercancel", () => {
    if (painting === null) return;
    painting = null;
    s = before;
    draw();
  });
  cells.addEventListener("pointerleave", () => {
    mark = -1;
    draw();
  });
  // A click with no pointer behind it comes from the keyboard or a screen reader.
  cells.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (b && !b.disabled && e.detail === 0) set(Number(b.value), !s.minus.has(Number(b.value)));
  });
  cells.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 16, ArrowUp: -16, Home: -s.n, End: s.n }[e.key];
    if (!step) return;
    e.preventDefault();
    at = mark = Math.max(0, Math.min(s.n - 1, at + step));
    draw();
  });
  n.addEventListener("input", () => {
    s = { ...s, n: Number(n.value) };
    draw();
  });
  test.addEventListener("change", () => {
    s = { ...s, test: test.checked };
    draw();
  });
  enable(root);
  draw();
  return {
    apply(state) {
      s = parse(state);
      mark = s.minus.size === 1 ? [...s.minus][0] : -1;
      draw();
    },
  };
});
