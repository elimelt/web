// Browser side: tap a run to swap its version, type the order, shuffle it, or
// change the machine.

import { define, enable, part } from "#lib/figure.ts";
import { clean, session, shuffle, type Machine } from "./model.ts";
import { START, dense, plot, verdict } from "./render.ts";

define("run-order", (root) => {
  const area = part(root, "plot");
  const field = part<HTMLInputElement>(root, "order");
  const machines = [...root.querySelectorAll<HTMLInputElement>('[type="radio"]')];
  let order = clean(root.dataset.order ?? START.order);
  let machine = (root.dataset.machine as Machine) ?? START.machine;

  const draw = () => {
    area.innerHTML = plot(order, machine);
    area.className = `ro-plot ${dense(order)}`;
    part(root, "verdict").innerHTML = verdict(session(order, machine).speedup);
    if (field.value !== order) field.value = order;
    for (const m of machines) m.checked = m.value === machine;
  };

  area.addEventListener("click", (event) => {
    const run = (event.target as Element).closest<HTMLElement>("[data-run]");
    if (!run) return;
    const k = Number(run.dataset.run);
    order = order.slice(0, k) + (order[k] === "A" ? "B" : "A") + order.slice(k + 1);
    draw();
    area.querySelector<HTMLElement>(`[data-run="${k}"]`)?.focus();
  });
  field.addEventListener("input", () => {
    // Dropping a character moves the caret to the end: put it back.
    const at = clean(field.value.slice(0, field.selectionStart ?? field.value.length)).length;
    order = clean(field.value);
    draw();
    field.setSelectionRange(at, at);
  });
  part(root, "shuffle").addEventListener("click", () => {
    order = shuffle(order, Math.random);
    draw();
  });
  for (const m of machines)
    m.addEventListener("change", () => {
      machine = m.value as Machine;
      draw();
    });
  enable(root);

  return {
    /** "ABBA settles": an order and a machine. */
    apply(state) {
      const [o, m] = state.split(" ");
      order = clean(o);
      machine = m as Machine;
      draw();
    },
  };
});
