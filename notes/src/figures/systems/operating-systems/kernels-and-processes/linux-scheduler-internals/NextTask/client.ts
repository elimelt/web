import { define, part } from "#lib/figure.ts";
import { PICKS, type Name } from "./model.ts";
import { askHtml, givenHtml, rowsHtml, saidHtml, scoreHtml } from "./render.ts";

define("eevdf-next-task", (root) => {
  const rows = part(root, "rows");
  const next = part<HTMLButtonElement>(root, "next");
  let k = 0;
  let guess: Name | null = null;
  let shown = false;
  let right = 0;
  let played = 0;

  const draw = () => {
    const last = k === PICKS.length - 1;
    rows.innerHTML = rowsHtml(PICKS[k], guess, shown, true);
    part(root, "given").innerHTML = givenHtml(k, shown);
    part(root, "say").innerHTML = shown ? saidHtml(k, guess) + (last && played === PICKS.length ? scoreHtml(right) : "") : askHtml(k);
    next.hidden = !shown;
    next.textContent = last ? "Start again" : "Next choice";
  };

  rows.addEventListener("click", (event) => {
    const name = (event.target as Element).closest<HTMLElement>("[data-task]")?.dataset.task as Name | undefined;
    if (!name || shown) return;
    guess = name;
    shown = true;
    played++;
    if (name === PICKS[k].run) right++;
    draw();
    next.focus({ preventScroll: true });
  });
  next.addEventListener("click", () => {
    k = (k + 1) % PICKS.length;
    if (k === 0) right = played = 0;
    guess = null;
    shown = false;
    draw();
    rows.querySelector<HTMLElement>("[data-task]")?.focus({ preventScroll: true });
  });
  draw();
  return {
    /** "5" asks the fifth choice, "5!" shows the kernel's answer to it. */
    apply(state) {
      k = parseInt(state) - 1;
      guess = null;
      shown = state.endsWith("!");
      right = played = 0;
      draw();
    },
  };
});
