import { define, enable, part } from "#lib/figure.ts";
import { START, flip, play, type Arrivals } from "./model.ts";
import { endHtml, gridHtml, rowsHtml } from "./render.ts";

define("me-arrivals", (root) => {
  const grid = part(root, "grid");
  const back = part<HTMLInputElement>(root, "back");
  let first = START;

  const draw = (focus?: string) => {
    const o = play(first, back.checked);
    grid.innerHTML = gridHtml(first, o, true);
    part(root, "rows").innerHTML = rowsHtml(o);
    part(root, "end").innerHTML = endHtml(o);
    if (focus) grid.querySelector<HTMLElement>(`button[value="${focus}"]`)?.focus();
  };
  grid.addEventListener("click", (event) => {
    const voter = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!voter) return;
    first = flip(first, Number(voter.value));
    draw(voter.value);
  });
  back.addEventListener("change", () => draw());
  enable(root);
  draw();
  return {
    /** Six letters for who came first, with + when votes can be taken back. */
    apply(state) {
      first = state.slice(0, 6).split("") as Arrivals;
      back.checked = state.endsWith("+");
      draw();
    },
  };
});
