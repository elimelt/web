// Browser side of the ASMD chart figure. Editing x or y reruns the circuit
// from start; choosing a cycle in the trace (a click, or the arrow keys on a
// focused cycle number) draws that cycle's path on the chart.

import { enableControls, lookup } from "../../shared/dom";
import { clampInput, designOf, SPECS, trace } from "./model";
import { chart, controls, explain, FIRST, summary, traceTable } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.asm");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const spec = SPECS[designOf(figure.dataset.design)];
  let x = Number(figure.dataset.x);
  let y = Number(figure.dataset.y);
  let t = trace(spec.design, x, y);
  let i = FIRST;

  const select = (k: number, focus = false) => {
    i = Math.max(0, Math.min(t.length - 1, k));
    part("chart").innerHTML = chart(spec, t[i]);
    part("controls").innerHTML = controls(spec, t, i);
    part("explain").textContent = explain(spec, t, i, x, y);
    for (const b of part("trace").querySelectorAll<HTMLButtonElement>('button[name="cycle"]')) {
      const on = Number(b.value) === i;
      b.setAttribute("aria-pressed", String(on));
      b.closest("tr")?.classList.toggle("sel", on);
      if (on && focus) {
        b.focus();
        b.scrollIntoView({ block: "nearest" });
      }
    }
  };

  const rerun = () => {
    t = trace(spec.design, x, y);
    part("trace").innerHTML = traceTable(spec, t, 0, true);
    part("summary").textContent = summary(spec, t, x, y);
    select(Math.min(FIRST, t.length - 1));
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.name !== "x" && el.name !== "y") return;
    const v = clampInput(el.value, NaN);
    if (Number.isNaN(v)) {
      el.setAttribute("aria-invalid", "true");
      return;
    }
    el.removeAttribute("aria-invalid");
    if (el.name === "x") x = v;
    else y = v;
    rerun();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="cycle"]');
    if (b && figure.contains(b)) select(Number(b.value));
  };

  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="cycle"]');
    if (!b) return;
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[event.key];
    const to = event.key === "Home" ? 0 : event.key === "End" ? t.length - 1 : step === undefined ? null : Number(b.value) + step;
    if (to === null) return;
    event.preventDefault();
    select(to, true);
  };

  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("submit", onSubmit);
  input("x");
  input("y");
  enableControls(figure);
  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("submit", onSubmit);
  };
}
