// Browser side of the ARQ trace figure: the sliders and the button change the
// link and the loss pattern, and both protocols are simulated again.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { effChart, initialState, NARROW_PX, P_STEPS, panels, summary, valueText, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.arqtr");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.arqtr-controls")!;
  const s = initialState({ w: figure.dataset.w, a: figure.dataset.a, p: figure.dataset.p, seed: figure.dataset.seed });

  // A restored form (Back, reload) may hold other values than the build did.
  const read = () => {
    s.W = Number(input("W").value);
    s.a = Number(input("a").value);
    s.p = P_STEPS[Number(input("p").value)] ?? s.p;
  };
  const sync = () => {
    output("W-out").value = String(s.W);
    output("a-out").value = valueText.a(s.a);
    output("p-out").value = String(s.p);
    input("W").setAttribute("aria-valuetext", valueText.W(s.W));
    input("a").setAttribute("aria-valuetext", valueText.a(s.a));
    input("p").setAttribute("aria-valuetext", valueText.p(s.p));
  };
  let narrow = false;
  const { schedule, cancel } = frameScheduler(() => {
    sync();
    const w = narrow ? W_NARROW : W;
    part("panels").innerHTML = panels(s, w);
    part("eff").innerHTML = effChart(s, w);
    part("summary").innerHTML = summary(s);
  });

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (!["W", "a", "p"].includes(el.name)) return;
    read();
    schedule();
  };
  const onClick = () => {
    s.seed = (s.seed + 1) >>> 0;
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout; a narrow figure redraws with a
  // narrower coordinate system so the labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  read();
  narrow = figure.clientWidth < NARROW_PX;
  schedule();
  enableControls(figure);
  const reseed = button("reseed");
  reseed.addEventListener("click", onClick);
  form.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    ro.disconnect();
    reseed.removeEventListener("click", onClick);
    form.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
