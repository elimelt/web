// Browser side of the CO-RE relocation figure: the buttons choose the field
// read and the target kernel, and the body is recomputed from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { bodyHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cor");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const body = lookup(figure).part("body");
  const sched = frameScheduler(() => {
    body.innerHTML = bodyHtml(s);
  });
  const access = [...figure.querySelectorAll<HTMLButtonElement>("button.cor-access")];
  const kernel = [...figure.querySelectorAll<HTMLButtonElement>("button.cor-kernel")];
  const offs: (() => void)[] = [() => sched.cancel()];
  const wire = (buttons: HTMLButtonElement[], apply: (b: HTMLButtonElement) => void) => {
    for (const b of buttons) {
      const on = () => {
        apply(b);
        for (const o of buttons) o.setAttribute("aria-pressed", String(o === b));
        sched.schedule();
      };
      b.addEventListener("click", on);
      offs.push(() => b.removeEventListener("click", on));
    }
  };
  wire(access, (b) => {
    s.access = b.dataset.access ?? s.access;
  });
  wire(kernel, (b) => {
    s.kernel = (b.dataset.kernel as State["kernel"]) ?? s.kernel;
  });
  enableControls(figure);
  return () => offs.forEach((f) => f());
}
