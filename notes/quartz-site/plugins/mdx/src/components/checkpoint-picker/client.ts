// Browser side of the checkpoint picker: pressing a layer toggles it as a
// checkpoint, a row of the table applies equal segments, and the best button
// moves the current number of checkpoints to the placement with the lowest
// peak. Everything is redrawn from render.ts.

import { frameScheduler } from "../../shared/dom";
import { best, noMarks, uniform, type Marks } from "./model";
import { body, initialMarks } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ckp");
  if (!figure) return () => {};
  const host = figure.querySelector<HTMLElement>('[data-part="body"]')!;
  let marks: Marks = initialMarks(figure.dataset.k);

  const draw = () => {
    const active = document.activeElement;
    const key = active instanceof HTMLButtonElement && figure.contains(active) ? { name: active.name, value: active.value } : null;
    host.innerHTML = body(marks, false);
    // The build's table went through Quartz, which wraps it in .table-container.
    const t = host.querySelector("table");
    if (t && !t.parentElement?.classList.contains("table-container")) {
      const wrap = document.createElement("div");
      wrap.className = "table-container";
      t.replaceWith(wrap);
      wrap.append(t);
    }
    if (key) {
      const sel = key.name === "best" || key.name === "clear" ? `button[name="${key.name}"]` : `button[name="${key.name}"][value="${key.value}"]`;
      const el = host.querySelector<HTMLButtonElement>(sel);
      if (el && !el.disabled) el.focus();
      else host.querySelector<HTMLButtonElement>('button[name="clear"]')?.focus();
    }
  };
  const frame = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button || button.disabled || !figure.contains(button)) return;
    const v = Number(button.value);
    if (button.name === "layer") marks = marks.map((m, i) => (i === v ? !m : m));
    else if (button.name === "uniform") marks = uniform(v);
    else if (button.name === "best") marks = best(marks.filter(Boolean).length).marks;
    else if (button.name === "clear") marks = noMarks();
    else return;
    frame.schedule();
  };

  figure.addEventListener("click", onClick);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    frame.cancel();
  };
}
