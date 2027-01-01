import { define, enable, part } from "../../../../../../lib/figure.ts";
import { OPENING, parse, type Carts } from "./model.ts";
import { parts } from "./render.ts";

define("cart-copies", (root) => {
  let carts: Carts = { ...OPENING };
  const draw = () => {
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-cart]")) b.setAttribute("aria-pressed", String(!!(carts[b.dataset.cart as keyof Carts] & (1 << Number(b.dataset.item)))));
    const p = parts(carts);
    part(root, "finds").innerHTML = p.finds;
    part(root, "results").innerHTML = p.results;
    for (const [id, text] of Object.entries(p.clocks)) part(root, `clock-${id}`).innerHTML = text;
  };
  enable(root);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-cart]");
    if (!b) return;
    const id = b.dataset.cart as keyof Carts;
    const bit = 1 << Number(b.dataset.item);
    carts = { ...carts, [id]: carts[id] ^ bit };
    draw();
  });
  return {
    apply(state) {
      carts = parse(state);
      draw();
    },
  };
});
