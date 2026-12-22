// Browser side of the topological-order figure: the reader runs Kahn's
// algorithm by choosing which ready package to output next (preset "kahn"),
// or changes the number of workers and the priority rule of the list
// schedule (preset "schedule").

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { replay, type Priority } from "./model";
import { PACKAGES } from "./data";
import { countText, ganttSvg, graphSvg, kahnNarration, orderHtml, PRIORITIES, readyHtml, rulesHtml, SCHED_DEFAULT, schedReadout, waitText, workersText, type SchedView } from "./render";

function mountKahn(figure: HTMLElement): () => void {
  const { part } = lookup(figure);
  const order: number[] = [];
  const draw = (note?: string) => {
    const focusPick = (document.activeElement as HTMLElement | null)?.closest?.(".topo-pickbtn") && figure.contains(document.activeElement);
    part("graph").innerHTML = graphSvg(order);
    part("narration").textContent = note ?? "";
    if (!note) part("narration").innerHTML = kahnNarration(order);
    part("ready").innerHTML = readyHtml(order, true);
    part("order").innerHTML = orderHtml(order, true);
    part("count").textContent = countText(order);
    part("rules").innerHTML = rulesHtml(order);
    for (const g of figure.querySelectorAll<SVGGElement>(".topo-ready[data-v]")) g.classList.add("topo-pick");
    // keep the keyboard in the ready set while it has packages to choose from
    if (focusPick) (figure.querySelector<HTMLButtonElement>(".topo-pickbtn") ?? figure.querySelector<HTMLButtonElement>('button[name="undo"]'))?.focus();
  };
  const pick = (v: number) => {
    if (replay(PACKAGES, order).ready.includes(v)) {
      order.push(v);
      draw();
    } else draw(waitText(order, v));
  };
  const onClick = (e: Event) => {
    const target = e.target as Element;
    const b = target.closest<HTMLButtonElement>("button");
    if (b && figure.contains(b) && !b.disabled) {
      if (b.name === "pick") pick(Number(b.value));
      else if (b.name === "undo") {
        order.pop();
        draw();
        if (!order.length) figure.querySelector<HTMLButtonElement>(".topo-pickbtn")?.focus();
      } else if (b.name === "reset") {
        order.length = 0;
        draw();
        figure.querySelector<HTMLButtonElement>(".topo-pickbtn")?.focus();
      }
      return;
    }
    const node = target.closest<SVGGElement>(".topo-n[data-v]");
    if (node && part("graph").contains(node)) pick(Number(node.dataset.v));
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
