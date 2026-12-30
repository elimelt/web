import { define, enable, part } from "#lib/figure.ts";
import { START, flip, play, type Arrivals } from "./model.ts";
import { endHtml, gridHtml, rowsHtml } from "./render.ts";

define("me-arrivals", (root) => {
  const grid = part(root, "grid");
  const back = root.hasAttribute("data-back");
  let first = START;

  const draw = (focus?: string) => {
    const o = play(first, back);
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
  enable(root);
  draw();
  return {
    /** Six letters: who came first at each shared voter. */
    apply(state) {
      first = state.split("") as Arrivals;
      draw();
    },
  };
});
