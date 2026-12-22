// Browser side of the team-draft figure. Pressing a result toggles a click on
// it; the credit, and the tally of the same clicks under fresh coin draws,
// are recomputed at once. Redrawing reruns the coins for this impression.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { creditMarkup, draft, initialState, laterLiked, listMarkup, talliesMarkup, userMarkup, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.team-draft");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="user"]')!;
  let s: State = initialState();
  let talliesDirty = true;

  const draw = () => {
    const focused = (document.activeElement as HTMLButtonElement | null)?.closest?.(".team-draft-row")?.getAttribute("value");
    const d = draft(s);
    part("list").innerHTML = listMarkup(s, d);
    part("credit").innerHTML = creditMarkup(s, d);
    part("user").innerHTML = userMarkup(s);
    if (talliesDirty) part("tallies").innerHTML = talliesMarkup(s);
    talliesDirty = false;
    for (const b of part("list").querySelectorAll("button")) b.disabled = false;
    if (focused) part("list").querySelector<HTMLButtonElement>(`button[value="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);
  const update = (next: Partial<State>, tallies = true) => {
    s = { ...s, ...next };
    talliesDirty ||= tallies;
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "doc") {
      const doc = Number(b.value);
      const clicked = new Set(s.clicked);
      if (clicked.has(doc)) clicked.delete(doc);
      else clicked.add(doc);
      update({ clicked });
    } else if (b.name === "redraw") update({ draw: s.draw + 1 }, false);
    else if (b.name === "clear") update({ clicked: new Set() });
    else if (b.name === "replay") update({ clicked: laterLiked(s.u, s.draw) });
    else if (b.name === "random") update({ randomSeed: s.randomSeed + 1 });
  };
  const onUser = () => {
    const u = Number(select.value);
    update({ u, draw: 1, clicked: laterLiked(u, 1), randomSeed: 1 });
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onUser);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onUser);
  };
}
