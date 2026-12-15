// Browser side of the ring-attention stepper: buttons choose the number of
// ranks, the token layout and the mask; the sliders and Back/Next move through
// the ring steps and pick the query row whose softmax state is shown; a click
// on the grid also picks a row.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { RANKS, S, bodyHtml, controlsHtml, runFor, type State } from "./render";
import { LAYOUTS, type Layout } from "./model";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ra");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const controls = figure.querySelector<HTMLElement>('[data-part="controls"]');
  const body = figure.querySelector<HTMLElement>('[data-part="body"]');
  if (!controls || !body) return () => {};

  const drawBody = frameScheduler(() => {
    body.innerHTML = bodyHtml(s);
  });
  const drawAll = () => {
    controls.innerHTML = controlsHtml(s, true);
    drawBody.schedule();
  };
  const syncOutputs = () => {
    const step = controls.querySelector<HTMLOutputElement>('output[name="step"]');
    const row = controls.querySelector<HTMLOutputElement>('output[name="row"]');
    const stepIn = controls.querySelector<HTMLInputElement>('input[name="step"]');
    const rowIn = controls.querySelector<HTMLInputElement>('input[name="row"]');
    if (step) step.textContent = `${s.step} of ${s.N}`;
    if (row) row.textContent = String(s.row);
    if (stepIn) stepIn.value = String(s.step);
    if (rowIn) rowIn.value = String(s.row);
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const button = target.closest<HTMLButtonElement>("button");
    if (button && controls.contains(button)) {
      const { name, value } = button;
      if (name === "n" && (RANKS as readonly number[]).includes(Number(value))) {
        s.N = Number(value);
        s.step = s.N;
      } else if (name === "layout" && (LAYOUTS as readonly string[]).includes(value)) {
        s.kind = value as Layout;
      } else if (name === "causal") {
        s.causal = value === "true";
      } else if (name === "back") {
        s.step = Math.max(0, s.step - 1);
        syncOutputs();
        drawBody.schedule();
        return;
      } else if (name === "next") {
        s.step = Math.min(s.N, s.step + 1);
        syncOutputs();
        drawBody.schedule();
        return;
      } else return;
      drawAll();
      return;
    }
    const svg = target.closest<SVGSVGElement>("svg.ra-grid");
    if (svg) {
      const pt = svgPoint(svg, event as MouseEvent);
      if (!pt) return;
      const i = Math.floor((pt.y - 18) / 10);
      if (i < 0 || i >= S) return;
      s.row = runFor(s).lay.flat()[i];
      syncOutputs();
      drawBody.schedule();
    }
  };
  const onInput = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name === "step") s.step = Number(input.value);
    else if (input.name === "row") s.row = Number(input.value);
    else return;
    syncOutputs();
    drawBody.schedule();
  };
  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  enableControls(figure);
  return () => {
    drawBody.cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
  };
}
