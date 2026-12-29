import { define, enable, part } from "#lib/figure.ts";
import { TWINS } from "../card-game/model.ts";
import { barsHtml, cardsHtml, sameHtml } from "./render.ts";

define("heavy-three-places", (root) => {
  let order = TWINS;
  let upto = order.length;
  const cards = part(root, "cards");

  const draw = () => {
    cards.innerHTML = cardsHtml(order, upto);
    part(root, "bars").innerHTML = barsHtml(order.slice(0, upto));
    part(root, "same").innerHTML = sameHtml(order.slice(0, upto));
  };
  const show = (next: string, whose: string) => {
    order = next;
    upto = order.length;
    part(root, "whose").textContent = whose;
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
  document.addEventListener("heavy-game", (event) => show((event as CustomEvent<string>).detail, "Your last game"));
  enable(root);
  return { apply: (state) => show(state, "These cards") };
});
