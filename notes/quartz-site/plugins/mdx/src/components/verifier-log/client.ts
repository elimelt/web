// Browser side of the verifier-log figure: switches programs and moves
// through the verifier's steps with the buttons, the slider or the arrow keys
// on the slider, redrawing the listing, registers and note.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { PROGRAMS, type Program } from "./data";
import { bodyHtml, replayOf, stepLabel, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vlg");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const body = parts.part("body");
  const input = parts.input("step"), out = parts.output("step");
  const prev = parts.button("prev"), next = parts.button("next");
  const progs = [...figure.querySelectorAll<HTMLButtonElement>("button.vlg-prog")];
  const offs: (() => void)[] = [];

  const sched = frameScheduler(() => {
    const r = replayOf(s.program);
    s.step = Math.min(Math.max(0, s.step), r.steps.length - 1);
    input.max = String(r.steps.length - 1);
    input.value = String(s.step);
    out.textContent = stepLabel(r, s.step);
    prev.disabled = s.step === 0;
    next.disabled = s.step === r.steps.length - 1;
    progs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.program === s.program)));
    body.innerHTML = bodyHtml(s);
  });
  const on = (el: HTMLElement, type: string, f: () => void) => {
    el.addEventListener(type, f);
    offs.push(() => el.removeEventListener(type, f));
  };

  on(input, "input", () => {
    s.step = Number(input.value);
    sched.schedule();
  });
  on(prev, "click", () => {
    s.step -= 1;
    sched.schedule();
  });
  on(next, "click", () => {
    s.step += 1;
    sched.schedule();
  });
  for (const b of progs) {
    on(b, "click", () => {
      const p = b.dataset.program as Program;
      if (!(PROGRAMS as readonly string[]).includes(p)) return;
      s.program = p;
      s.step = 0;
      sched.schedule();
    });
  }
  enableControls(figure);
  prev.disabled = s.step === 0;
  offs.push(() => sched.cancel());
  return () => offs.forEach((f) => f());
}
