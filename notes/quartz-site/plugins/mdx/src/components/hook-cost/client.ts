// Browser side of the per-event cost figure: switches the group of
// configurations and the event size, and recomputes the CPU shares when the
// event rate changes.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { type Group, type Size } from "./model";
import { fmtRate, rowsHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.hkc");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const rows = parts.part("rows"), sizes = parts.part("sizes");
  const input = parts.input("rate"), out = parts.output("rate");
  const groupButtons = [...figure.querySelectorAll<HTMLButtonElement>("button.hkc-group")];
  const sizeButtons = [...figure.querySelectorAll<HTMLButtonElement>("button.hkc-size")];
  const sched = frameScheduler(() => {
    groupButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.group === s.group)));
    sizeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.size === s.size)));
    sizes.hidden = s.group !== "output";
    out.textContent = fmtRate(s.rate);
    rows.innerHTML = rowsHtml(s);
  });
  const onClick = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button.hkc-group, button.hkc-size");
    if (!b || !figure.contains(b)) return;
    if (b.dataset.group) s.group = b.dataset.group as Group;
    if (b.dataset.size) s.size = b.dataset.size as Size;
    sched.schedule();
  };
  const onInput = () => {
    s.rate = Number(input.value);
    sched.schedule();
  };
  figure.addEventListener("click", onClick);
  input.addEventListener("input", onInput);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    input.removeEventListener("input", onInput);
    sched.cancel();
  };
}
