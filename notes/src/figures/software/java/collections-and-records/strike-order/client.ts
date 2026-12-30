// Browser side: strike a line out, or bring it back, and run the program again.

import { define, part } from "#lib/figure.ts";
import { program, results, start } from "./render.ts";

define("cards-strike-order", (root) => {
  let s = start();
  const draw = () => {
    const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.press : undefined;
    part(root, "program").innerHTML = program(s);
    part(root, "results").innerHTML = results(s);
    if (focused) root.querySelector<HTMLElement>(`[data-press="${focused}"]`)?.focus();
  };
  draw();
  root.addEventListener("click", (event) => {
    const press = (event.target as Element).closest<HTMLElement>("[data-press]")?.dataset.press;
    if (press === undefined) return;
    if (press === "suit") s = { ...s, suit: !s.suit };
    else s = { ...s, struck: s.struck.map((x, i) => (i === Number(press) ? !x : x)) };
    draw();
  });
  return {
    // "rank" strikes the second key; "rank 0" the first card as well.
    apply(state) {
      const [keys, card] = state.split(" ");
      s = { suit: keys !== "rank", struck: start().struck.map((_, i) => card === String(i)) };
      draw();
    },
    target: () => part(root, "results"),
  };
});
