// Browser side of the ALOHA timeline: the protocol buttons, the load slider
// and New sample change the state; the timeline, curve and readout are
// recomputed from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { LOADS, type Mode } from "./model";
import { curve, initialState, loadText, NARROW_PX, readout, timeline, W, W_NARROW, windowText } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.atl");
  if (!figure) return () => {};
  const { part, output } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.atl-controls")!;
  const s = initialState({ mode: figure.dataset.mode, load: figure.dataset.load, seed: figure.dataset.seed });

  const { schedule, cancel } = frameScheduler(() => {
    for (const b of form.querySelectorAll<HTMLButtonElement>('button[name="mode"]')) {
      b.setAttribute("aria-pressed", String(b.value === s.mode));
    }
    output("load-out").value = loadText(LOADS[s.li]);
    const w = figure.clientWidth < NARROW_PX ? W_NARROW : W;
    part("window").textContent = windowText(s, w);
    part("timeline").innerHTML = timeline(s, w);
    part("curve").innerHTML = curve(s, w);
    part("readout").innerHTML = readout(s);
  });

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "mode") s.mode = b.value as Mode;
    else if (b.name === "resample") s.seed = (Math.imul(s.seed, 1103515245) + 12345) >>> 0;
    else return;
    schedule();
  };
  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.name !== "load") return;
    s.li = Number(el.value);
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout; a narrow figure redraws with a shorter
  // window and a narrower coordinate system so labels stay legible.
  let narrow = false;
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
  form.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
    form.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
