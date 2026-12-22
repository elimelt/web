// Browser side of the classic BPF stepper: picks a packet and moves through
// the instructions the filter executes on it.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { counterText, explainHtml, hexHtml, progHtml, regsHtml, stepsOf, verdictHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cbs");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const prog = parts.part("prog"), regs = parts.part("regs"), hex = parts.part("hex"), expl = parts.part("explain"), verdict = parts.part("verdict");
  const counter = parts.output("counter");
  const select = figure.querySelector<HTMLSelectElement>("select[name=packet]")!;
  const buttons = { reset: parts.button("reset"), prev: parts.button("prev"), next: parts.button("next"), end: parts.button("end") };
  const sched = frameScheduler(() => {
    const n = stepsOf(s).length;
    prog.innerHTML = progHtml(s);
    regs.innerHTML = regsHtml(s);
    hex.innerHTML = hexHtml(s);
    expl.innerHTML = explainHtml(s);
    verdict.innerHTML = verdictHtml(s);
    counter.textContent = counterText(s);
    buttons.prev.disabled = buttons.reset.disabled = s.step === 0;
    buttons.next.disabled = buttons.end.disabled = s.step >= n;
  });
  const offs: (() => void)[] = [];
  const on = (el: HTMLElement, ev: string, f: () => void) => {
    el.addEventListener(ev, f);
    offs.push(() => el.removeEventListener(ev, f));
  };
  on(select, "change", () => { s.packet = Number(select.value); s.step = 0; sched.schedule(); });
  on(buttons.reset, "click", () => { s.step = 0; sched.schedule(); });
  on(buttons.prev, "click", () => { s.step = Math.max(0, s.step - 1); sched.schedule(); });
  on(buttons.next, "click", () => { s.step = Math.min(stepsOf(s).length, s.step + 1); sched.schedule(); });
  on(buttons.end, "click", () => { s.step = stepsOf(s).length; sched.schedule(); });
  enableControls(figure);
  sched.schedule();
  return () => { offs.forEach((f) => f()); sched.cancel(); };
}
