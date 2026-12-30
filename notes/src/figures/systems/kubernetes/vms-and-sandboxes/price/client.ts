// Browser side: covers the answers, then shows each one once its mark is set.

import { define, part } from "#lib/figure.ts";
import { OPS, inWords, type Op } from "./model.ts";
import { rowHtml } from "./render.ts";

define("sandbox-price", (root) => {
  const rows = part(root, "rows");
  const rest = part<HTMLButtonElement>(root, "rest");
  const hidden = new Set<string>(OPS.map((o) => o.id));
  const row = (id: string) => rows.querySelector<HTMLElement>(`[data-op="${id}"]`)!;
  const op = (id: string): Op => OPS.find((o) => o.id === id)!;

  const reveal = (id: string) => {
    if (!hidden.delete(id)) return;
    const old = row(id);
    const made = document.createElement("ol");
    made.innerHTML = rowHtml(op(id), true, true);
    const fresh = made.firstElementChild!;
    // Everything but the slider is replaced, so a finger or the focus stays on it.
    const input = old.querySelector("input")!;
    for (const mark of fresh.querySelectorAll(".sp-bar, .sp-dot")) input.before(mark);
    old.querySelector(".sp-answer")!.innerHTML = fresh.querySelector(".sp-answer")!.innerHTML;
    old.classList.add("sp-shown");
    rest.hidden = hidden.size === 0;
  };

  root.classList.add("sp-live");
  rows.innerHTML = OPS.map((o) => rowHtml(o, false, true)).join("");
  rest.hidden = false;
  rest.addEventListener("click", () => {
    for (const id of [...hidden]) reveal(id);
    row(OPS[0].id).querySelector("input")!.focus({ preventScroll: true });
  });

  // Arrow keys fire "change" at every press, so a guess made with them counts
  // on Enter or when the focus moves on.
  let keys = false;
  const input = (event: Event) => event.target as HTMLInputElement;
  const id = (event: Event) => input(event).closest<HTMLElement>("[data-op]")!.dataset.op!;
  rows.addEventListener("pointerdown", () => (keys = false));
  rows.addEventListener("keydown", (event) => {
    keys = true;
    if (event.key === "Enter") {
      input(event).classList.add("sp-set");
      reveal(id(event));
    }
  });
  rows.addEventListener("input", (event) => {
    input(event).classList.add("sp-set");
    input(event).setAttribute("aria-valuetext", inWords(10 ** Number(input(event).value)));
  });
  rows.addEventListener("change", (event) => {
    if (!keys) reveal(id(event));
  });
  // A click on the mark where it stands is a guess too ("the same"), and moves nothing.
  rows.addEventListener("click", (event) => {
    if (keys || !input(event).matches("input")) return;
    input(event).classList.add("sp-set");
    reveal(id(event));
  });
  rows.addEventListener("focusout", (event) => {
    if (input(event).classList.contains("sp-set")) reveal(id(event));
  });

  let lit = "";
  return {
    /** Shows one row's answer and marks the row. */
    apply(state) {
      reveal(state);
      if (lit) row(lit).classList.remove("sp-lit");
      row((lit = state)).classList.add("sp-lit");
    },
    target: () => (lit ? row(lit) : null),
  };
});
