// Browser side of the kernel fusion figure: seam buttons fuse or split
// neighbouring operators, operator buttons pick the kernel the readout
// describes, and the chain's header sets the phase, batch, length and roofs.
// Every change re-evaluates the layer and redraws the roofline and the bar.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { NOPS, commonFusion, evaluate, unfused, type MachineId, type Phase } from "./model";
import { barHtml, caption, chainHtml, initialState, plots, readout, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.kernel-fusion");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = (name: string) => figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  const ds = figure.dataset;
  const s: State = initialState({ phase: ds.phase, batch: ds.batch, len: ds.len, machine: ds.machine });

  const draw = () => {
    const focused = document.activeElement as HTMLButtonElement | null;
    const refocus = focused && part("ops").contains(focused) ? `button[name="${focused.name}"][value="${focused.value}"]` : null;
    const ev = evaluate(s.config, s.fused);
    part("ops").innerHTML = chainHtml(s, false);
    part("plot").innerHTML = plots(s, ev);
    part("bar").innerHTML = barHtml(s, ev);
    part("readout").innerHTML = readout(s, ev);
    part("caption").textContent = caption(s);
    part("lenlabel").textContent = s.config.phase === "decode" ? "cached tokens" : "prompt tokens";
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="phase"]')) b.setAttribute("aria-pressed", String(b.value === s.config.phase));
    if (refocus) part("ops").querySelector<HTMLButtonElement>(refocus)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const v = b.value;
    if (b.name === "seam") s.fused[Number(v)] = !s.fused[Number(v)];
    else if (b.name === "op") s.selected = Number(v);
    else if (b.name === "phase") s.config.phase = v as Phase;
    else if (b.name === "preset") s.fused = v === "common" ? commonFusion() : v === "all" ? new Array(NOPS - 1).fill(true) : unfused();
    else return;
    schedule();
  };
  const onChange = (event: Event) => {
    const el = event.target as HTMLSelectElement;
    if (el.name === "batch") s.config.batch = Number(el.value);
    else if (el.name === "len") s.config.len = Number(el.value);
    else if (el.name === "machine") s.config.machine = el.value as MachineId;
    else return;
    schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  // Back and forward navigation can restore earlier select values.
  s.config.batch = Number(select("batch").value) || s.config.batch;
  s.config.len = Number(select("len").value) || s.config.len;
  s.config.machine = (select("machine").value as MachineId) || s.config.machine;
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
  };
}
