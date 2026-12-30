import { define, part } from "#lib/figure.ts";
import type { Machine } from "../thread.ts";
import { OPENING, session } from "./model.ts";
import { rowsHtml } from "./render.ts";

define("replica-reloads", (root) => {
  const rows = part(root, "rows");
  const carry = part<HTMLInputElement>(root, "carry");
  let picks = [...OPENING];

  const draw = () => {
    // Drawing replaces the radio buttons, so give the focus back to the same one.
    const held = root.contains(document.activeElement) ? (document.activeElement as HTMLInputElement) : null;
    const name = held?.name;
    rows.innerHTML = rowsHtml(session(picks, carry.checked), carry.checked);
    if (name?.startsWith("rr-")) rows.querySelector<HTMLInputElement>(`[name="${name}"]:checked`)?.focus();
  };

  rows.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    picks[Number(input.name.slice(3))] = input.value as Machine;
    draw();
  });
  carry.addEventListener("change", draw);
  carry.disabled = false;
  draw();
  return {
    target: () => rows,
    /** Four machines, and "carry" to send the position: "near near far leader carry". */
    apply(state) {
      const words = state.split(" ");
      picks = words.slice(0, 4) as Machine[];
      carry.checked = words.includes("carry");
      draw();
    },
  };
});
