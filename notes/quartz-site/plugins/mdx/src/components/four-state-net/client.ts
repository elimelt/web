// Browser side of the four-state net figure: badges on the schematic cycle a
// driver or an input, table cells set both drivers, and the schematic, table
// and notes are redrawn from render.ts.

import { enableControls, frameScheduler } from "../../shared/dom";
import { DRIVES, evaluate, VALUES, type Inputs } from "./model";
import { initial, notes, schematic, table } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fsn");
  if (!figure) return () => {};
  const init = figure.dataset.init ?? "";
  let inp: Inputs = initial({ d1: init[0], d2: init[1], b: init[2], c: init[3], d: init[4] });
  const svg = figure.querySelector<SVGSVGElement>('[data-part="svg"]')!;
  const side = figure.querySelector<HTMLElement>('[data-part="table"]')!;
  const list = figure.querySelector<HTMLElement>('[data-part="notes"]')!;

  const draw = () => {
    const focusKey = (document.activeElement as Element | null)?.closest?.(".fsn-badge")?.getAttribute("data-key");
    const focusPair = (document.activeElement as HTMLElement | null)?.closest?.('button[name="pair"]') ? (document.activeElement as HTMLButtonElement).value : null;
    const nets = evaluate(inp);
    svg.innerHTML = schematic(inp, nets, true);
    side.innerHTML = table(inp, true);
    list.innerHTML = notes(inp, nets);
    if (focusKey) svg.querySelector<SVGGElement>(`.fsn-badge[data-key="${focusKey}"]`)?.focus();
    if (focusPair) side.querySelector<HTMLButtonElement>(`button[value="${focusPair}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const cycle = (key: keyof Inputs, step: number) => {
    const list = (key === "d1" || key === "d2" ? DRIVES : VALUES) as string[];
    const i = list.indexOf(inp[key]);
    inp = { ...inp, [key]: list[(i + step + list.length) % list.length] };
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const b = target.closest(".fsn-badge");
    if (b) return cycle(b.getAttribute("data-key") as keyof Inputs, 1);
    const cell = target.closest<HTMLButtonElement>('button[name="pair"]');
    if (cell) {
      inp = { ...inp, d1: cell.value[0] as Inputs["d1"], d2: cell.value[1] as Inputs["d2"] };
      schedule();
    }
  };
  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest(".fsn-badge");
    if (!b) return;
    const key = b.getAttribute("data-key") as keyof Inputs;
    if (event.key === "Enter" || event.key === " " || event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      cycle(key, 1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      cycle(key, -1);
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
