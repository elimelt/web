// Browser side: press a row to use that way for its set, or fill the whole
// table again from guesses or from counts.

import { define, enable, part } from "#lib/figure.ts";
import { cheapest, type Sizes } from "./model.ts";
import { opening, resultHtml, rowsHtml, type State } from "./render.ts";

define("join-order-table", (root) => {
  let s: State = opening();
  const rows = part(root, "rows");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="by"]')];

  const draw = (focus?: string) => {
    rows.innerHTML = rowsHtml(s, true);
    rows.dataset.by = s.by;
    for (const r of radios) r.checked = r.value === s.by;
    part(root, "result").innerHTML = resultHtml(s);
    if (focus) rows.querySelector<HTMLElement>(focus)?.focus();
  };

  enable(root);
  draw();
  rows.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-set]");
    if (!b) return;
    s = { ...s, picks: { ...s.picks, [b.dataset.set!]: +b.dataset.cut! } };
    draw(`[data-set="${b.dataset.set}"][data-cut="${b.dataset.cut}"]`);
  });
  root.addEventListener("change", (event) => {
    const by = (event.target as HTMLInputElement).value as Sizes;
    s = { by, picks: cheapest(by) };
    draw();
  });
  return {
    /** "guess" or "true" fills the table that way; "norway" takes the third plan by guesses. */
    apply(state) {
      if (state === "norway") s = { by: "guess", picks: { ...cheapest("guess"), COLP: 3 } };
      else s = { by: state as Sizes, picks: cheapest(state as Sizes) };
      draw();
    },
  };
});
