// Browser side of the syscall-paths figure: the operation buttons redraw the
// lanes and the readout for the chosen operation.

import { enableControls, frameScheduler } from "../../shared/dom";
import { lanesHtml, readoutHtml, type FigState } from "./render";
import type { OpId } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sp");
  if (!figure) return () => {};
  const st: FigState = JSON.parse(figure.dataset.state ?? "{}");
  const lanes = figure.querySelector<HTMLElement>('[data-part="lanes"]')!;
  const readout = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const buttons = [...figure.querySelectorAll<HTMLButtonElement>('button[name="op"]')];
  const sched = frameScheduler(() => {
    lanes.innerHTML = lanesHtml(st);
    readout.innerHTML = readoutHtml(st);
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === st.op));
  });
  const onClick = (e: Event) => {
    const b = e.currentTarget as HTMLButtonElement;
    st.op = b.value as OpId;
    sched.schedule();
  };
  for (const b of buttons) b.addEventListener("click", onClick);
  enableControls(figure);
  return () => {
    for (const b of buttons) b.removeEventListener("click", onClick);
    sched.cancel();
  };
}
