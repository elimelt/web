// Browser side: follow a value, set the clock, keep a line.
import { define } from "#lib/figure.ts";
import { follow, named, start, toggle, type State } from "./model.ts";
import { render } from "./render.ts";

define("rb-evening", (root) => {
  let state: State = start;
  const show = (next: State, focus?: string) => {
    state = next;
    root.innerHTML = render(next);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(state);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    const { follow: v, keep, open } = b.dataset;
    if (v !== undefined) show(follow(state, v), '.trail [aria-current="true"]');
    else if ("all" in b.dataset) show(follow(state, null), "[data-all]");
    else if (keep) {
      const where = b.closest(".kept") ? ".kept" : ":not(.kept) >";
      show({ ...state, kept: toggle(state.kept, Number(keep)) }, `${where} .rows [data-keep="${keep}"]`);
    } else if (open) show({ ...state, open: toggle(state.open, Number(open)) }, `[data-open="${open}"]`);
    else if ("more" in b.dataset) show({ ...state, more: true }, `.rows > li:nth-child(15) .keep`);
  });
  root.addEventListener("change", (event) => {
    const box = event.target as HTMLInputElement;
    if (box.name === "right") show({ ...state, right: box.checked }, '[name="right"]');
  });
  return {
    apply: (text) => {
      const next = named(text);
      if (next) show(next);
    },
    // The phrase that keeps the whole account wants that in view.
    target: () => root.querySelector(state.kept.length ? ".kept" : ".top"),
  };
});
