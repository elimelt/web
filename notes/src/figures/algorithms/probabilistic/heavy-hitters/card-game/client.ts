// Browser side of the card game. A finished game is announced on the page, so
// that the figure with three places can play the same cards.

import { define, enable, part } from "#lib/figure.ts";
import { HAND, LETTERS, OPENING, left } from "./model.ts";
import { pileHtml, pileLabel, sayHtml, tableHtml, thrownHtml } from "./render.ts";

define("heavy-card-game", (root) => {
  let hand = HAND;
  let order = OPENING;
  const buttons = LETTERS.map((l) => root.querySelector<HTMLButtonElement>(`[data-letter="${l}"]`)!);
  const back = part<HTMLButtonElement>(root, "back");
  const again = part<HTMLButtonElement>(root, "again");

  const draw = () => {
    const n = left(hand, order)!;
    // aria-disabled, not disabled: the keyboard focus stays on the button.
    buttons.forEach((b, i) => {
      b.innerHTML = pileHtml(LETTERS[i], n[i]);
      b.setAttribute("aria-label", pileLabel(LETTERS[i], n[i]));
      b.setAttribute("aria-disabled", `${!n[i]}`);
    });
    for (const b of [back, again]) b.setAttribute("aria-disabled", `${!order}`);
    part(root, "table").innerHTML = tableHtml(order);
    part(root, "thrown").innerHTML = thrownHtml(order);
    part(root, "say").innerHTML = sayHtml(hand, order);
    return n;
  };

  buttons.forEach((b, i) =>
    b.addEventListener("click", () => {
      if (!left(hand, order + LETTERS[i])) return;
      order += LETTERS[i];
      const n = draw();
      // The last card of a letter is gone: the focus goes to a letter that can still be played.
      if (!n[i] && document.activeElement === b) (buttons.find((_, j) => n[j]) ?? again).focus();
      // Only a game the reader has played counts as theirs, not one set from the text.
      if (n.every((x) => !x)) document.dispatchEvent(new CustomEvent("heavy-game", { detail: order }));
    }),
  );
  back.addEventListener("click", () => {
    order = order.slice(0, -1);
    draw();
  });
  again.addEventListener("click", () => {
    order = "";
    draw();
  });
  enable(root);
  draw();
  return {
    /** "4332" deals a hand; "4332 ABC" plays those cards from it as well. */
    apply(state) {
      [hand, order = ""] = state.split(" ");
      draw();
    },
  };
});
