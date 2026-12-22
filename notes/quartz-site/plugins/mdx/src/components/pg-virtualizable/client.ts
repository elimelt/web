// Browser side of the virtualizability figure: every checkbox re-runs the
// guest kernel natively and under the VMM, then redraws the verdict, the
// trace and the rows of sensitive instructions that do not trap.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { GUEST, isSensitive, OPS, run, x86Traps, type Traps } from "./model";
import { traceBody, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pg-virtualizable");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const box = (name: string) => figure.querySelector<HTMLInputElement>(`input[name="trap-${name}"]`)!;

  const traps = (): Traps => Object.fromEntries(OPS.map((o) => [o.name, box(o.name).checked])) as Traps;

  const draw = () => {
    const t = traps();
    const r = run(GUEST, t);
    part("verdict").innerHTML = verdict(t, r);
    part("trace").innerHTML = traceBody(r);
    for (const o of OPS) {
      const row = figure.querySelector<HTMLTableRowElement>(`tr[data-op="${o.name}"]`)!;
      row.classList.toggle("pg-virtualizable-offend", isSensitive(o.name) && !t[o.name]);
    }
  };
  const scheduler = frameScheduler(draw);

  const onChange = (event: Event) => {
    if ((event.target as HTMLInputElement).name?.startsWith("trap-")) scheduler.schedule();
  };
  const onReset = () => {
    const t = x86Traps();
    for (const o of OPS) box(o.name).checked = t[o.name];
    scheduler.schedule();
  };
  const reset = button("x86");
  figure.addEventListener("change", onChange);
  reset.addEventListener("click", onReset);
  enableControls(figure);
  // Back and forward navigation can restore checkbox states, so draw from the controls.
  draw();
  return () => {
    figure.removeEventListener("change", onChange);
    reset.removeEventListener("click", onReset);
    scheduler.cancel();
  };
}
