// Browser side of the skew figure: ticking a cell moves or splits a carrier,
// the preset buttons assign every carrier at once, and the reducer count
// starts over from the hash partitioner's plan for the new count.

import { enableControls, lookup } from "../../shared/dom";
import { clampR, decode, hashPlan, PRESETS, R_MAX, R_MIN, toggle, type Plan, type PresetKey } from "./model";
import { grid, presets, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sj");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let r = clampR(figure.dataset.r);
  let plan: Plan = decode(figure.dataset.plan, r);

  const draw = (focus?: string) => {
    part("grid").innerHTML = grid(plan, r, false);
    part("presets").innerHTML = presets(plan, r, false);
    part("sum").innerHTML = summary(plan, r);
    part("r").textContent = String(r);
    button("fewer").disabled = r <= R_MIN;
    button("more").disabled = r >= R_MAX;
    if (focus) figure.querySelector<HTMLElement>(focus)?.focus();
  };

  const onChange = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.type !== "checkbox" || !figure.contains(el)) return;
    // The last reducer of a carrier cannot be unticked; the redraw puts its tick back.
    plan = toggle(plan, el.name, Number(el.value));
    draw(`input[name="${el.name}"][value="${el.value}"]`);
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b) || b.disabled) return;
    if (b.name === "fewer" || b.name === "more") {
      r = clampR(r + (b.name === "more" ? 1 : -1));
      plan = hashPlan(r);
      draw();
      if (b.disabled) (b.name === "more" ? button("fewer") : button("more")).focus();
    } else if (b.name === "preset" && b.value in PRESETS) {
      plan = PRESETS[b.value as PresetKey](r);
      draw(`button[name="preset"][value="${b.value}"]`);
    }
  };

  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
  };
}
