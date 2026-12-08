// Browser side of the GFS write stepper: Back, Next and Reset move through the
// precomputed steps of the chosen scenario, and the scenario buttons switch
// between them. The build renders the wide layout; a narrow figure redraws
// with a smaller coordinate system so the text stays legible.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { esc } from "../../shared/format";
import { scenarioKey, steps, type Scenario, type Step } from "./model";
import { counter, NARROW_PX, svg, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gw");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const uid = figure.dataset.uid ?? "gw";
  let sc: Scenario = scenarioKey(figure.dataset.preset);
  let all: Step[] = steps(sc);
  let i = 0;
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;

  const draw = () => {
    const s = all[i];
    part("plot").innerHTML = svg(s, narrow ? W_NARROW : W, uid, sc);
    part("step").innerHTML = `<b>${esc(s.title)}.</b> ${esc(s.text)}`;
    part("count").textContent = counter(i, all.length);
    button("back").disabled = i === 0;
    button("next").disabled = i === all.length - 1;
    button("reset").disabled = i === 0;
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="scenario"]')) b.setAttribute("aria-pressed", String(b.value === sc));
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "scenario") {
      sc = scenarioKey(b.value);
      all = steps(sc);
      i = 0;
    } else if (b.name === "next") i = Math.min(i + 1, all.length - 1);
    else if (b.name === "back") i = Math.max(i - 1, 0);
    else if (b.name === "reset") i = 0;
    else return;
    draw();
    if (b.disabled) (i === 0 ? button("next") : button("back")).focus();
  };

  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  enableControls(figure);
  figure.addEventListener("click", onClick);
  draw();
  return () => {
    cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
  };
}
