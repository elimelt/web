// Browser side of the CO-RE relocation figure. A field name in the code, a
// member in the select, or a click on the compiled layout chooses the member;
// the layouts, the link between them and the readout are redrawn from the
// model.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { flatten, leafAt, structIn } from "./model";
import { codeHtml, layoutSvg, optionsHtml, readoutHtml, scale, W, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cor");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const { part } = lookup(figure);
  const code = part("code"), plot = part("plot"), readout = part("readout"), structName = part("struct");
  const select = figure.querySelector<HTMLSelectElement>('select[name="member"]')!;
  let shownStruct = s.struct;

  const sched = frameScheduler(() => {
    const focused = (document.activeElement as HTMLElement | null)?.closest?.("button.cor-tok") as HTMLButtonElement | null;
    const key = focused && code.contains(focused) ? [...code.querySelectorAll("button.cor-tok")].indexOf(focused) : -1;
    code.innerHTML = codeHtml(s);
    for (const b of code.querySelectorAll<HTMLButtonElement>("button.cor-tok")) b.disabled = false;
    if (key >= 0) code.querySelectorAll<HTMLButtonElement>("button.cor-tok")[key]?.focus();
    plot.innerHTML = layoutSvg(s);
    readout.innerHTML = readoutHtml(s);
    if (shownStruct !== s.struct) {
      select.innerHTML = optionsHtml(s);
      structName.textContent = `struct ${s.struct}`;
      shownStruct = s.struct;
    }
    select.value = s.field;
  });

  const onCode = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button.cor-tok");
    if (!b) return;
    s.struct = b.dataset.struct ?? s.struct;
    s.field = b.dataset.field ?? s.field;
    sched.schedule();
  };
  const onSelect = () => {
    s.field = select.value;
    sched.schedule();
  };
  // A click on the compiled bar picks the member under the pointer.
  const onPlot = (event: MouseEvent) => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    if (!svg || !(event.target as Element).closest('[data-part="pick"]')) return;
    const p = svgPoint(svg, event);
    if (!p || p.x < 0 || p.x > W) return;
    const x = scale(s.struct);
    const perByte = x(1) - x(0);
    const byte = (p.x - x(0)) / perByte;
    s.field = leafAt(flatten(structIn("6.18", s.struct).members), byte).name;
    sched.schedule();
  };

  code.addEventListener("click", onCode);
  select.addEventListener("change", onSelect);
  plot.addEventListener("click", onPlot);
  enableControls(figure);
  return () => {
    sched.cancel();
    code.removeEventListener("click", onCode);
    select.removeEventListener("change", onSelect);
    plot.removeEventListener("click", onPlot);
  };
}
