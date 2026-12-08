// Browser side of the tablet-location figure: the buttons change the cache,
// the row and which tablets moved, and the lookup is simulated again.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { cloneSetting, PRESETS, presetKey, simulate, type Setting } from "./model";
import { cache, chart, movedInactive, NARROW_PX, summary, trace, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tl");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.tl-controls")!;
  const s: Setting = cloneSetting(PRESETS[presetKey(figure.dataset.preset)]);
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;

  // With an empty cache the "Moved meanwhile" buttons have nothing to make
  // stale, so they are switched off (their choices are kept for later).
  const syncButtons = () => {
    const inactive = movedInactive(s);
    part("moved").classList.toggle("tl-inactive", inactive);
    for (const b of form.querySelectorAll<HTMLButtonElement>("button")) {
      let on = false;
      if (b.name === "cache") on = s.cache === b.value;
      else if (b.name === "row") on = s.row === Number(b.value);
      else {
        on = !inactive && s.moved[b.value as keyof Setting["moved"]];
        b.disabled = inactive;
      }
      b.setAttribute("aria-pressed", String(on));
    }
  };

  const draw = () => {
    syncButtons();
    const o = simulate(s);
    part("plot").innerHTML = chart(o, narrow ? W_NARROW : W);
    part("cache").innerHTML = cache(o);
    part("trace").innerHTML = trace(o);
    part("readout").textContent = summary(o);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !form.contains(b)) return;
    if (b.name === "cache") s.cache = b.value === "warm" ? "warm" : "empty";
    else if (b.name === "row") s.row = Number(b.value);
    else if (b.name === "moved") {
      const k = b.value as keyof Setting["moved"];
      s.moved[k] = !s.moved[k];
    }
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout; a narrow figure redraws with a smaller
  // coordinate system so the labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);
  if (narrow) schedule();

  enableControls(figure);
  syncButtons();
  form.addEventListener("click", onClick);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    ro.disconnect();
    form.removeEventListener("click", onClick);
    form.removeEventListener("submit", onSubmit);
  };
}
