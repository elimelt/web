// Browser side of the JIT explorer: switches programs, and marks a BPF register and the x86-64 register
// that holds it wherever the reader points: a key of the register map (click or keyboard), or a register
// in either instruction column (hover to preview, click to keep).

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { type Reg } from "./model";
import { mapHtml, summaryHtml, tableHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.jex");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const parts = lookup(figure);
  const table = parts.part("table"), summary = parts.part("summary"), map = parts.part("map");
  const progs = [...figure.querySelectorAll<HTMLButtonElement>("button.jex-prog")];
  let kept: Reg | null = s.reg;
  // redraw the listing only when the program changes; marking a register only toggles classes
  const mark = () => {
    for (const el of table.querySelectorAll<HTMLElement>(".jex-reg")) el.classList.toggle("jex-on", el.dataset.reg === s.reg);
    for (const b of map.querySelectorAll<HTMLButtonElement>("button.jex-key")) b.setAttribute("aria-pressed", String(b.dataset.reg === s.reg));
    summary.innerHTML = summaryHtml(s);
  };
  const sched = frameScheduler(() => {
    progs.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.program) === s.program)));
    table.innerHTML = tableHtml(s);
    map.innerHTML = mapHtml(s);
    enableControls(map);
    mark();
  });
  const onClick = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button.jex-prog, button.jex-key, .jex-reg");
    if (!t || !figure.contains(t)) return;
    if (t.classList.contains("jex-prog")) {
      s.program = Number(t.dataset.program);
      sched.schedule();
      return;
    }
    const r = t.dataset.reg as Reg;
    kept = t.classList.contains("jex-key") && kept === r ? null : r;
    s.reg = kept;
    mark();
  };
  const onOver = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>(".jex-reg");
    const r = (t?.dataset.reg as Reg | undefined) ?? kept;
    if (r === s.reg) return;
    s.reg = r;
    mark();
  };
  const onLeave = () => {
    if (s.reg === kept) return;
    s.reg = kept;
    mark();
  };
  figure.addEventListener("click", onClick);
  table.addEventListener("pointerover", onOver);
  table.addEventListener("pointerleave", onLeave);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    table.removeEventListener("pointerover", onOver);
    table.removeEventListener("pointerleave", onLeave);
    sched.cancel();
  };
}
