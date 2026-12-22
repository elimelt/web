// Browser side of the Chandy-Lamport channels figure: clicks (or Enter and
// Space) on a process, a queue's + or a deliverable message apply that action
// to the model, and the figure redraws from the same functions as the build.

import { lookup } from "../../shared/dom";
import { apply, initial, type Action, type State } from "./model";
import { controls, readout, svg } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.chandy-lamport-channels");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let state: State = initial(figure.dataset.fifo !== "off");

  /** A key that finds the same control after a redraw, or the nearest one that still exists. */
  const focusKey = (): string | null => {
    const el = document.activeElement as Element | null;
    if (!el || !figure.contains(el)) return null;
    if (el.matches("[data-proc]")) return `[data-proc="${el.getAttribute("data-proc")}"]`;
    if (el.matches("[data-from]")) return `[data-from="${el.getAttribute("data-from")}"][data-to="${el.getAttribute("data-to")}"]`;
    if (el.matches("[data-ch]")) return `[data-ch="${el.getAttribute("data-ch")}"]`;
    if (el.matches("input, button")) return `[name="${el.getAttribute("name")}"]`;
    return null;
  };

  const draw = () => {
    const key = focusKey();
    part("plot").innerHTML = svg(state, true);
    part("controls").innerHTML = controls(state, true);
    part("readout").innerHTML = readout(state);
    if (key) {
      const el = figure.querySelector<HTMLElement | SVGElement>(`${key}[tabindex="0"], ${key}:is(input, button)`) ?? figure.querySelector<SVGElement>(`[data-part="plot"] [tabindex="0"]`);
      el?.focus();
    }
  };

  const act = (el: Element | null): boolean => {
    const g = el?.closest("[role=button]");
    if (!g || !figure.contains(g) || g.getAttribute("tabindex") !== "0") return false;
    let a: Action | null = null;
    if (g.hasAttribute("data-proc")) a = { kind: "record", p: Number(g.getAttribute("data-proc")) };
    else if (g.hasAttribute("data-from")) a = { kind: "send", from: Number(g.getAttribute("data-from")), to: Number(g.getAttribute("data-to")) };
    else if (g.hasAttribute("data-ch")) a = { kind: "deliver", ch: Number(g.getAttribute("data-ch")), index: Number(g.getAttribute("data-index")) };
    const next = a && apply(state, a);
    if (!next) return false;
    state = next;
    draw();
    return true;
  };

  const onClick = (e: MouseEvent) => {
    const t = e.target as Element;
    const button = t.closest("button");
    if (button?.name === "reset" && figure.contains(button)) {
      state = initial(state.fifo);
      draw();
      return;
    }
    act(t);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if ((e.target as Element).closest("svg") && act(e.target as Element)) e.preventDefault();
  };
  const onChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.name !== "fifo") return;
    // Switching delivery order mid-run keeps everything already done.
    state = { ...state, fifo: input.checked };
    draw();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
  };
}
