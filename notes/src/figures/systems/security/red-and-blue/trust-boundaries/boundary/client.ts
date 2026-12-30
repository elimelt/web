// Browser side: parts are compromised or restored, checks added or removed, and the map is drawn again.
import { define } from "#lib/figure.ts";
import { parse, start, type CheckId, type Part, type State } from "./model.ts";
import { render } from "./render.ts";

const flip = <T>(list: T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

define("rb-boundary", (root) => {
  let state: State = start;
  const show = (next: State, focus?: string) => {
    state = next;
    root.innerHTML = render(state);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };
  show(state);
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    const { lose, check } = b?.dataset ?? {};
    if (lose) show({ ...state, lost: flip(state.lost, lose as Part) }, `[data-lose="${lose}"]`);
    if (check) show({ ...state, added: flip(state.added, check as CheckId) }, `[data-check="${check}"]`);
  });
  return {
    apply: (text) => {
      const next = parse(text);
      if (next) show(next);
    },
  };
});
