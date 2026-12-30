import { define, part } from "#lib/figure.ts";
import { A, N, SHAPES, judge } from "./model.ts";
import { gridHtml, wordsHtml } from "./render.ts";

define("me-voters", (root) => {
  const grid = part(root, "grid");
  let shape = SHAPES.row;
  let b = -1;
  let best = Infinity;

  const draw = (focus = -1) => {
    const v = judge(shape, b);
    b = v.b;
    if (!v.apart.length) best = Math.min(best, shape.length);
    grid.innerHTML = gridHtml(shape, v, true);
    part(root, "words").innerHTML = wordsHtml(shape, v, best);
    if (focus >= 0) (grid.children[focus] as HTMLElement).focus();
  };

  grid.addEventListener("click", (event) => {
    const cell = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!cell) return;
    const m = Number(cell.value);
    if (m === A) return; // A always asks itself
    shape = shape.includes(m) ? shape.filter((x) => x !== m) : [...shape, m].sort((x, y) => x - y);
    draw(m);
  });
  grid.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[event.key];
    const cell = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!step || !cell) return;
    event.preventDefault();
    (grid.children[(Number(cell.value) + step + N) % N] as HTMLElement).focus();
  });
  draw();
  return {
    apply(state) {
      shape = SHAPES[state] ?? shape;
      draw();
    },
  };
});
