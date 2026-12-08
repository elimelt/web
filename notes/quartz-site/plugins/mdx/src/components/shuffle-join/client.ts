// Browser side of the shuffle-join stepper. Back and Next move through the six
// stages; the join-key buttons rebuild the trace for the other key and keep
// the current stage.

import { enableControls, lookup } from "../../shared/dom";
import { DIM_NAME, STEPS, trace, type Mode } from "./model";
import { explainHtml, full, maps, reducers, reserveStyle, startMode, stepLabel } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sj");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  let mode: Mode = startMode(figure.dataset.mode);
  let t = trace(mode);
  let step = 0;

  const draw = () => {
    part("maps").innerHTML = maps(t, step);
    part("reds").innerHTML = reducers(t, step);
    part("explain").innerHTML = explainHtml(t, step);
    output("step").textContent = stepLabel(step);
    part("full").innerHTML = full(mode);
    part("legend-dim").innerHTML = `<b>N1</b> ${DIM_NAME[mode].row} row`;
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="mode"]')) b.setAttribute("aria-pressed", String(b.value === mode));
    figure.dataset.mode = mode;
    figure.setAttribute("style", reserveStyle(mode));
    button("back").disabled = step === 0;
    button("next").disabled = step === STEPS - 1;
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "next" && step < STEPS - 1) step += 1;
    else if (b.name === "back" && step > 0) step -= 1;
    else if (b.name === "mode") {
      mode = startMode(b.value);
      t = trace(mode);
    } else return;
    draw();
    // Keep focus usable when the pressed button becomes disabled at either end.
    if (b.disabled) (b.name === "next" ? button("back") : button("next")).focus();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
