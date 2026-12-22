// Browser side of the ring-order figure: the reader routes the ring by
// clicking GPUs (or pressing Enter on them) in order; every change redraws
// the link loads, the time curves and the table from the alpha-beta model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { GPUS, isRing } from "./model";
import { CHART, TOPO, chart, parseOrder, readout, status, topo, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ring-order");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const state: State = { order: parseOrder(figure.dataset.order) };
  const topoWrap = part("topo");

  const draw = () => {
    const focused = (document.activeElement as Element | null)?.closest?.(".ring-order-gpu")?.getAttribute("data-rank");
    topoWrap.innerHTML = TOPO.map((g) => topo(g, state)).join("");
    part("chart").innerHTML = CHART.map((g) => chart(g, state)).join("");
    part("readout").innerHTML = readout(state);
    part("status").textContent = status(state);
    button("undo").disabled = state.order.length === 0;
    if (focused != null) {
      for (const svg of topoWrap.querySelectorAll<SVGSVGElement>("svg")) {
        if (svg.getBoundingClientRect().width > 0) svg.querySelector<SVGGElement>(`.ring-order-gpu[data-rank="${focused}"]`)?.focus();
      }
    }
  };
  const frame = frameScheduler(draw);

  const pick = (rank: number) => {
    if (isRing(state.order)) state.order = [rank];
    else if (!state.order.includes(rank)) state.order = [...state.order, rank];
    else return;
    frame.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const gpu = (event.target as Element).closest(".ring-order-gpu");
    if (gpu) pick(Number(gpu.getAttribute("data-rank")));
  };
  const onKey = (event: KeyboardEvent) => {
    const gpu = (event.target as Element).closest(".ring-order-gpu");
    if (!gpu) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(Number(gpu.getAttribute("data-rank")));
    } else if (event.key === "Backspace" && state.order.length) {
      event.preventDefault();
      state.order = state.order.slice(0, -1);
      frame.schedule();
    }
  };
  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.name === "undo") state.order = isRing(state.order) ? state.order.slice(0, GPUS - 1) : state.order.slice(0, -1);
    else if (b.name === "clear") state.order = [];
    else return;
    frame.schedule();
  };

  topoWrap.addEventListener("click", onClick);
  topoWrap.addEventListener("keydown", onKey);
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();
  return () => {
    topoWrap.removeEventListener("click", onClick);
    topoWrap.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onButton);
    frame.cancel();
  };
}
