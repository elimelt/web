// Browser side of the DDP bucket cutter: a click (or Enter or Space) on a
// seam toggles a bucket boundary, the preset buttons cut the ribbon as DDP's
// reducer would, and everything is redrawn from render.ts.

import { frameScheduler } from "../../shared/dom";
import { ddpCut, emptyCut, KEYS, type Cut, type Key } from "./model";
import { body, initialCut } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ddpb");
  if (!figure) return () => {};
  const host = figure.querySelector<HTMLElement>('[data-part="body"]')!;
  let cut: Cut = initialCut(figure.dataset.preset);

  const draw = () => {
    const active = document.activeElement as Element | null;
    const seam = active?.closest?.("[data-seam]")?.getAttribute("data-seam");
    const narrow = active?.closest?.('[data-part="narrow"]') != null;
    const button = active instanceof HTMLButtonElement && figure.contains(active) ? `${active.name}:${active.value}` : null;
    host.innerHTML = body(cut, false);
    if (seam != null) {
      host.querySelector<SVGGElement>(`[data-part="${narrow ? "narrow" : "wide"}"] [data-seam="${seam}"]`)?.focus();
    } else if (button) {
      const [name, value] = button.split(":");
      host.querySelector<HTMLButtonElement>(`button[name="${name}"]${value ? `[value="${value}"]` : ""}`)?.focus();
    }
  };
  const frame = frameScheduler(draw);

  const toggle = (i: number) => {
    cut = cut.map((v, j) => (j === i ? !v : v));
    frame.schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const seam = target.closest("[data-seam]");
    if (seam) return toggle(Number(seam.getAttribute("data-seam")));
    const button = target.closest("button");
    if (!button || button.disabled) return;
    if (button.name === "preset" && (KEYS as readonly string[]).includes(button.value)) cut = ddpCut(button.value as Key);
    else if (button.name === "clear") cut = emptyCut();
    else return;
    frame.schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const seam = (event.target as Element).closest?.("[data-seam]");
    if (!seam) return;
    const i = Number(seam.getAttribute("data-seam"));
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle(i);
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft" || event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
      const svg = seam.closest("svg")!;
      const next = svg.querySelector<SVGGElement>(`[data-seam="${Math.max(0, Math.min(cut.length - 1, i + step))}"]`);
      next?.focus();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    frame.cancel();
  };
}
