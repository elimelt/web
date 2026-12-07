// Browser side of the topological-order figure: step Kahn's algorithm and
// switch the ready-set structure (preset "kahn"), or change the number of
// workers and the priority rule of the list schedule (preset "schedule").

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import type { Discipline, Priority } from "./model";
import { ganttSvg, graphSvg, kahnNarration, kahnView, orderHtml, PRIORITIES, readyHtml, SCHED_DEFAULT, schedReadout, workersText, type SchedView } from "./render";

function mountKahn(figure: HTMLElement): () => void {
  const { part, button, output } = lookup(figure);
  let view = kahnView("fifo", 0);
  const draw = () => {
    const last = view.run.states.length - 1;
    part("graph").innerHTML = graphSvg(view);
    part("ready").innerHTML = readyHtml(view);
    part("order").innerHTML = orderHtml(view);
    part("narration").innerHTML = kahnNarration(view);
    output("step").value = `${view.step} / ${last}`;
    button("first").disabled = button("prev").disabled = view.step === 0;
    button("next").disabled = button("last").disabled = view.step === last;
    for (const d of ["fifo", "lifo", "name"]) button(`disc-${d}`).setAttribute("aria-pressed", String(view.run.discipline === d));
  };
  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = view.run.states.length - 1;
    if (b.name === "first") view.step = 0;
    else if (b.name === "prev") view.step = Math.max(0, view.step - 1);
    else if (b.name === "next") view.step = Math.min(last, view.step + 1);
    else if (b.name === "last") view.step = last;
    else if (b.name.startsWith("disc-")) view = kahnView(b.name.slice(5) as Discipline, view.step);
    else return;
    draw();
  };
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}

function mountSchedule(figure: HTMLElement): () => void {
  const { part, input, output, button } = lookup(figure);
  const view: SchedView = { ...SCHED_DEFAULT };
  const slider = input("p");
  const prio = figure.querySelector<HTMLElement>(".topo-prio")!;
  const draw = () => {
    output("p").value = String(view.p);
    slider.setAttribute("aria-valuetext", workersText(view.p));
    part("gantt").innerHTML = ganttSvg(view);
    part("readout").innerHTML = schedReadout(view);
    for (const [k] of PRIORITIES) button(`prio-${k}`).setAttribute("aria-pressed", String(view.priority === k));
  };
  const frame = frameScheduler(draw);
  const onInput = () => {
    view.p = Number(slider.value);
    frame.schedule();
  };
  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !prio.contains(b) || !b.name.startsWith("prio-")) return;
    view.priority = b.name.slice(5) as Priority;
    draw();
  };
  slider.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => {
    frame.cancel();
    slider.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.topo");
  if (!figure) return () => {};
  return figure.dataset.preset === "schedule" ? mountSchedule(figure) : mountKahn(figure);
}
