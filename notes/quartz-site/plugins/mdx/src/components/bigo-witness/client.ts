// Browser side of the big-O witness figure: typing f or g recomputes the
// valid region, and a click or the arrow keys pick the (c, n0) to test.

import { enableControls, frameScheduler, svgPoint } from "../../shared/dom";
import { C_STEP } from "./model";
import { ariaPlane, clampC, clampN, cOf, GEOS, geoOf, makeState, nOf, readout, svg, yOf, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.bigo-witness");
  if (!figure) return () => {};
  // The page and phone drawings of the plane; CSS shows one of them.
  const plots = [...figure.querySelectorAll<SVGSVGElement>("svg[data-geo]")];
  const out = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const fIn = figure.querySelector<HTMLInputElement>('input[name="f"]')!;
  const gIn = figure.querySelector<HTMLInputElement>('input[name="g"]')!;
  let state: State = makeState(fIn.value, gIn.value);

  const draw = () => {
    for (const plot of plots) {
      plot.innerHTML = svg(state, geoOf(plot.dataset.geo));
      plot.setAttribute("aria-label", ariaPlane(state));
    }
    out.innerHTML = readout(state);
    fIn.setAttribute("aria-invalid", String(state.error.startsWith("f")));
    gIn.setAttribute("aria-invalid", String(state.error.startsWith("g")));
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = () => {
    state = makeState(fIn.value, gIn.value, state.cT, state.n0);
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const plot = event.currentTarget as SVGSVGElement;
    const geo = geoOf(plot.dataset.geo);
    const p = svgPoint(plot, event);
    if (!p) return;
    state.cT = clampC(cOf(geo, p.x) / C_STEP);
    state.n0 = clampN(nOf(geo, p.y));
    plot.focus({ preventScroll: true });
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const big = event.shiftKey;
    // Up and down move n0 by one, or by a quarter of a decade with Shift.
    const stepN = (dir: number) => {
      if (!big) return state.n0 + dir;
      const g = GEOS[0];
      const y = yOf(g, state.n0) - dir * 0.25 * (yOf(g, 1) - yOf(g, 10));
      const next = clampN(nOf(g, y));
      return next === state.n0 ? state.n0 + dir : next;
    };
    switch (event.key) {
      case "ArrowRight":
        state.cT = clampC(state.cT + (big ? 10 : 1));
        break;
      case "ArrowLeft":
        state.cT = clampC(state.cT - (big ? 10 : 1));
        break;
      case "ArrowUp":
        state.n0 = clampN(stepN(1));
        break;
      case "ArrowDown":
        state.n0 = clampN(stepN(-1));
        break;
      default:
        return;
    }
    event.preventDefault();
    schedule();
  };

  fIn.addEventListener("input", onInput);
  gIn.addEventListener("input", onInput);
  for (const plot of plots) {
    plot.addEventListener("click", onClick);
    plot.addEventListener("keydown", onKey);
    plot.setAttribute("tabindex", "0");
  }
  enableControls(figure);
  draw();

  return () => {
    fIn.removeEventListener("input", onInput);
    gIn.removeEventListener("input", onInput);
    for (const plot of plots) {
      plot.removeEventListener("click", onClick);
      plot.removeEventListener("keydown", onKey);
    }
    cancel();
  };
}
