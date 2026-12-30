// Browser side: the reader is the caller.

import { define, enable, part } from "#lib/figure.ts";
import { Caller, MOST, OPENING, arrays, facts, pages, strip } from "./render.ts";
import type { Order } from "./run.ts";

define("slab-machine", (root) => {
  let caller = new Caller();
  caller.script(OPENING);
  const order = part<HTMLSelectElement>(root, "order");

  const draw = () => {
    part(root, "arrays").innerHTML = arrays(caller);
    part(root, "pages").innerHTML = pages(caller);
    part(root, "strip").innerHTML = strip(caller);
    for (const [k, v] of Object.entries(facts(caller))) root.querySelector(`[data-n="${k}"]`)!.textContent = v;
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-go]"))
      b.disabled = b.dataset.go!.startsWith("+") ? caller.held.length >= MOST : caller.held.length === 0;
  };

  enable(root);
  order.disabled = false;
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "clear") caller = new Caller();
    else caller.go(Number(b.dataset.go), order.value as Order);
    draw();
  });
  draw();
  return {
    apply(script) {
      caller = new Caller();
      caller.script(script);
      const last = /(oldest|newest|random)$/.exec(script);
      if (last) order.value = last[1];
      draw();
    },
  };
});
