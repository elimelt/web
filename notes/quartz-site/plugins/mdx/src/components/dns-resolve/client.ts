// Browser side of the dns-resolve stepper. The page already holds the start
// of the preset; this enables the controls and redraws the parts after each
// step. Every run is computed up front, so Back is an index step.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { lookupEnd, lookupStart, MODES, presetKey, SCENARIOS, simulate, type Mode, type Run } from "./model";
import { cacheList, cacheTitle, chart, count, DEFAULT_MODE, explain, head, NARROW_PX, slots, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dr");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const key = presetKey(figure.dataset.preset);
  const runs = Object.fromEntries(MODES.map((m) => [m, simulate(SCENARIOS[key], m)])) as Record<Mode, Run>;
  const select = figure.querySelector<HTMLSelectElement>('select[name="mode"]')!;
  const n = slots(key);
  let mode: Mode = DEFAULT_MODE;
  let idx = 0;
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;

  const run = () => runs[mode];
  const last = () => run().frames.length - 1;

  const draw = () => {
    const r = run();
    const f = r.frames[idx];
    part("head").textContent = head(r, f);
    part("text").textContent = explain(r, idx);
    part("plot").innerHTML = chart(f, narrow ? W_NARROW : W);
    part("cache-title").textContent = cacheTitle(f);
    part("cache").innerHTML = cacheList(f, n);
    part("count").textContent = count(f);
    const atEnd = idx >= last();
    const focused = document.activeElement;
    button("next").disabled = atEnd;
    button("lookup").disabled = atEnd;
    button("back").disabled = idx === 0;
    button("reset").disabled = idx === 0;
    // Keep keyboard focus inside the bar when the focused button switches off.
    if (focused instanceof HTMLButtonElement && figure.contains(focused) && focused.disabled) {
      (atEnd ? button("back") : button("next")).focus();
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".dr-bar button");
    if (!b || b.disabled) return;
    const r = run();
    if (b.name === "next") idx = Math.min(idx + 1, last());
    else if (b.name === "back") idx = Math.max(idx - 1, 0);
    else if (b.name === "reset") idx = 0;
    else if (b.name === "lookup") {
      const li = r.frames[idx].lookup;
      const end = lookupEnd(r, li);
      idx = li >= 0 && idx < end ? end : lookupEnd(r, li + 1);
    }
    schedule();
  };
  const onChange = () => {
    const old = run();
    const li = old.frames[idx].lookup;
    const step = idx - lookupStart(old, li);
    mode = (MODES as string[]).includes(select.value) ? (select.value as Mode) : DEFAULT_MODE;
    // Keep the reader at the same lookup and step, or at the lookup's last
    // step when it takes fewer steps in the new mode.
    idx = li < 0 ? 0 : Math.min(lookupStart(run(), li) + step, lookupEnd(run(), li));
    schedule();
  };

  // The build renders the wide layout; a narrow figure redraws the tree with
  // a smaller coordinate system so its labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);

  enableControls(figure);
  select.value = mode;
  draw();
  figure.addEventListener("click", onClick);
  select.addEventListener("change", onChange);
  return () => {
    cancel();
    ro.disconnect();
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onChange);
  };
}
