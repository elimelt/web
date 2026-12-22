// Browser side of the block-cache figure: the reader evicts a block on each
// miss, the run advances through hits to the next decision, and the policies'
// replays at the same capacity give the comparison.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { evict } from "./model";
import { initialState, MAX_CAP, MIN_CAP, prompt, raster, scores, slots, TRACE, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.block-cache");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  let s: State = initialState();

  const draw = () => {
    const hadFocus = figure.contains(document.activeElement) && (document.activeElement as Element).closest("[data-block]");
    part("raster").innerHTML = raster(s);
    part("prompt").innerHTML = prompt(s);
    part("slots").innerHTML = slots(s, true);
    part("scores").innerHTML = scores(s);
    output("cap").value = String(s.capacity);
    button("cap-down").disabled = s.capacity <= MIN_CAP;
    button("cap-up").disabled = s.capacity >= MAX_CAP;
    // Keep the keyboard in the slots: move focus to the first block that can go.
    if (hadFocus) (part("slots").querySelector<HTMLButtonElement>("button:not(:disabled)") ?? button("restart")).focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.dataset.block !== undefined && s.run.pending) {
      s = { ...s, run: evict(s.run, TRACE, Number(b.dataset.block)) };
    } else if (b.name === "restart") s = initialState(s.capacity);
    else if (b.name === "cap-down" && s.capacity > MIN_CAP) s = initialState(s.capacity - 1);
    else if (b.name === "cap-up" && s.capacity < MAX_CAP) s = initialState(s.capacity + 1);
    else return;
    schedule();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
