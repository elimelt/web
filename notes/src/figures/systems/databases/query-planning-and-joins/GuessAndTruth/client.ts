// Browser side: one slider for the guess, one for the truth, and the price
// PostgreSQL puts on a page read out of order.

import { count } from "#lib/format.ts";
import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { OPENING, kOf, xOf, type Price, type State } from "./model.ts";
import { parts } from "./render.ts";

define("join-guess-truth", (root) => {
  let s: State = { ...OPENING };
  const guess = part<HTMLInputElement>(root, "guess-input");
  const truth = part<HTMLInputElement>(root, "truth-input");
  const prices = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = () => {
    for (const [name, html] of Object.entries(parts(s))) part(root, name).innerHTML = html;
    guess.setAttribute("aria-valuetext", `${count(s.guess)} customers`);
    truth.setAttribute("aria-valuetext", `${count(s.truth)} customers`);
  };
  const soon = eachFrame(draw);
  const place = () => {
    guess.value = `${Math.round(xOf(s.guess) * 1000)}`;
    truth.value = `${Math.round(xOf(s.truth) * 1000)}`;
    for (const r of prices) r.checked = r.value === s.price;
  };

  enable(root);
  place();
  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    if (el === guess) s.guess = kOf(+guess.value / 1000);
    else if (el === truth) s.truth = kOf(+truth.value / 1000);
    else s.price = el.value as Price;
    soon();
  });
  return {
    /** "guess truth price", as in "20667 20000 4". */
    apply(state) {
      const [g, t, price] = state.split(" ");
      s = { guess: +g, truth: +t, price: price as Price };
      place();
      draw();
    },
  };
});
