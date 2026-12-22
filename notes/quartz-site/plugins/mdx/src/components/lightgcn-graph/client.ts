// Browser side of the LightGCN graph figure: clicking a user selects it,
// clicking an item toggles its edge to the selected user, and the steppers
// change K. Every redraw recomputes the propagation from the edited graph.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { MAX_K, toggle } from "./model";
import { initialState, legend, readout, svg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lightgcn-graph");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const plot = part("svg");
  const s: State = initialState();

  const draw = () => {
    const active = document.activeElement as Element | null;
    const keep = active?.closest?.("[data-user],[data-item]");
    const key = keep ? (keep.hasAttribute("data-user") ? `[data-user="${keep.getAttribute("data-user")}"]` : `[data-item="${keep.getAttribute("data-item")}"]`) : null;
    plot.innerHTML = svg(s);
    part("readout").innerHTML = readout(s);
    part("legend").innerHTML = legend(s.K);
    output("k").value = String(s.K);
    button("k-down").disabled = s.K <= 0;
    button("k-up").disabled = s.K >= MAX_K;
    if (key) plot.querySelector<SVGGElement>(key)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const act = (target: Element | null, kind: "press" | "focus") => {
    const user = target?.closest("[data-user]");
    const item = target?.closest("[data-item]");
    const row = target?.closest("[data-row]");
    if (user && kind === "press") {
      s.user = Number(user.getAttribute("data-user"));
      s.focus = null;
    } else if (item) {
      const i = Number(item.getAttribute("data-item"));
      if (kind === "press") s.g = toggle(s.g, s.user, i);
      s.focus = i;
    } else if (row) {
      s.focus = Number(row.getAttribute("data-row"));
    } else return;
    schedule();
  };

  const onClick = (e: MouseEvent) => act(e.target as Element, "press");
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const t = e.target as Element;
    if (!t.closest("[data-user],[data-item]")) return;
    e.preventDefault();
    act(t, "press");
  };
  const onOver = (e: Event) => {
    const t = e.target as Element;
    const i = t.closest("[data-item]") ?? t.closest("[data-row]");
    if (!i) return;
    const n = Number(i.getAttribute("data-item") ?? i.getAttribute("data-row"));
    if (n !== s.focus) act(t, "focus");
  };
  const onButtons = (e: MouseEvent) => {
    const b = (e.target as Element).closest("button");
    if (!b) return;
    if (b.name === "k-down" && s.K > 0) s.K -= 1;
    else if (b.name === "k-up" && s.K < MAX_K) s.K += 1;
    else return;
    schedule();
  };

  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("mouseover", onOver);
  plot.addEventListener("focusin", onOver);
  figure.addEventListener("click", onButtons);
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("mouseover", onOver);
    plot.removeEventListener("focusin", onOver);
    figure.removeEventListener("click", onButtons);
    cancel();
  };
}
