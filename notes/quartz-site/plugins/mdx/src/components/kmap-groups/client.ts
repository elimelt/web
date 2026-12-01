// Browser side of the Karnaugh map figure: cycle cells, load presets.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, presetById, type Fn } from "./model";
import { draw } from "./render";

const NEXT = { 0: 1, 1: "x", x: 0 } as const;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.km");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let f: Fn = [...presetById(figure.dataset.preset).f];
  let preset: string | null = figure.dataset.preset ?? null;

  const redraw = (focus?: number) => {
    const v = draw(f);
    part("map").innerHTML = v.map;
    part("summary").innerHTML = v.summary;
    for (const g of figure.querySelectorAll<SVGGElement>("g.km-cell")) {
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[data-preset]")) b.setAttribute("aria-pressed", String(b.dataset.preset === preset));
    if (focus !== undefined) figure.querySelector<SVGGElement>(`g.km-cell[data-m="${focus}"]`)?.focus();
  };

  const toggle = (g: Element) => {
    const m = Number((g as SVGGElement).dataset.m);
    f = [...f];
    f[m] = NEXT[f[m]];
    preset = PRESETS.find((p) => p.f.every((v, i) => v === f[i]))?.id ?? null;
    redraw(m);
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const cell = target.closest("g.km-cell");
    if (cell) return toggle(cell);
    const b = target.closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.preset) {
      preset = b.dataset.preset;
      f = [...presetById(preset).f];
    } else if (b.name === "clear") {
      preset = null;
      f = Array(16).fill(0);
    }
    redraw();
  };
  const onKey = (event: KeyboardEvent) => {
    const cell = (event.target as Element).closest?.("g.km-cell");
    if (cell && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      toggle(cell);
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  redraw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
