// Browser side of the JIT explorer: switches programs and marks the chosen
// BPF register in both instruction columns.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { type Reg } from "./model";
import { summaryHtml, tableHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.jex");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const table = parts.part("table"), summary = parts.part("summary");
  const progs = [...figure.querySelectorAll<HTMLButtonElement>("button.jex-prog")];
  const regs = [...figure.querySelectorAll<HTMLButtonElement>("button.jex-regbtn")];
  const sched = frameScheduler(() => {
    progs.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.program) === s.program)));
    regs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.reg === s.reg)));
    table.innerHTML = tableHtml(s);
    summary.innerHTML = summaryHtml(s);
  });
  const onClick = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button.jex-prog, button.jex-regbtn, .jex-reg");
    if (!t || !figure.contains(t)) return;
    if (t.classList.contains("jex-prog")) s.program = Number(t.dataset.program);
    else {
      const r = t.dataset.reg as Reg;
      s.reg = t.classList.contains("jex-regbtn") && s.reg === r ? null : r;
    }
    sched.schedule();
  };
  figure.addEventListener("click", onClick);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    sched.cancel();
  };
}
