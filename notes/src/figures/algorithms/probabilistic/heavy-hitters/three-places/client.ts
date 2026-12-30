import { define, enable, part } from "#lib/figure.ts";
import { TWINS } from "../card-game/model.ts";
import { TWO_DS, barsHtml, cardsHtml, sameHtml } from "./render.ts";

define("heavy-three-places", (root) => {
  let order = TWINS;
  let upto = order.length;
  /** The last game the reader finished, and whether it is the one shown. */
  let own = "";
  let mine = false;
  const swap = part<HTMLButtonElement>(root, "swap");
  const cards = part(root, "cards");

  const draw = () => {
    cards.innerHTML = cardsHtml(order, upto);
    part(root, "bars").innerHTML = barsHtml(order.slice(0, upto));
    part(root, "same").innerHTML = sameHtml(order.slice(0, upto));
    part(root, "whose").textContent = mine ? "Your order" : TWO_DS;
    swap.textContent = mine ? "Show the order with both Ds last" : "Show your order";
    swap.hidden = !own;
  };
  const show = (next: string, to = next.length) => {
    mine = next === own;
    order = next;
    upto = to;
    draw();
  };
  const step = (to: number) => {
    upto = Math.max(1, Math.min(order.length, to));
    draw();
    cards.querySelector<HTMLElement>(`[data-at="${upto}"]`)?.focus();
  };

  cards.addEventListener("click", (event) => {
    const at = (event.target as Element).closest<HTMLElement>("[data-at]")?.dataset.at;
    if (at) step(Number(at));
  });
  cards.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    step(upto + by);
  });
  swap.addEventListener("click", () => show(mine ? TWINS : own));
  // The text below speaks of the two Ds, so a finished game waits to be asked for.
  document.addEventListener("heavy-game", (event) => {
    own = (event as CustomEvent<string>).detail;
    if (mine) show(own);
    else draw();
  });
  enable(root);
  return {
    /** "ABC 2" shows the table after the second of these cards; "ABC" after the last. */
    apply(state) {
      const [next, to] = state.split(" ");
      show(next, to ? Number(to) : undefined);
    },
  };
});
