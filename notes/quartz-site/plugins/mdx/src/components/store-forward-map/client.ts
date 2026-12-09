// Browser side of the store-to-load forwarding map: a width matrix that picks
// the store/load pair, an offset slider, and taps on the chart's columns.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { clampOffset, isWidth } from "./model";
import { bytesSvg, chartSvg, readoutHtml, sliderText, type State } from "./render";

const signed = (d: number): string => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "0");

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.stfwd");
  if (!figure) return () => {};
  const ui = lookup(figure);
  const slider = ui.input("offset");
  // Start from the rendered pair and the slider's current value, which a
  // browser may have restored on reload.
  const pressed = figure.querySelector<HTMLButtonElement>('.stfwd-matrix button[aria-pressed="true"]');
  const [, ps, pl] = (pressed?.name ?? "pair-16-4").split("-").map(Number);
  const st: State = { s: isWidth(ps) ? ps : 16, l: isWidth(pl) ? pl : 4, d: 0 };
  st.d = clampOffset(st.s, st.l, Number(slider.value));

  const narrow = () => figure.clientWidth < 500;
  let wasNarrow = narrow();
  const draw = () => {
    wasNarrow = narrow();
    for (const b of figure.querySelectorAll<HTMLButtonElement>(".stfwd-matrix button")) {
      b.setAttribute("aria-pressed", String(b.name === `pair-${st.s}-${st.l}`));
    }
    ui.part("chart").innerHTML = chartSvg(st, wasNarrow);
    ui.part("bytes").innerHTML = bytesSvg(st, wasNarrow);
    ui.part("readout").innerHTML = readoutHtml(st);
    slider.min = String(-st.l);
    slider.max = String(st.s);
    slider.value = String(st.d);
    slider.setAttribute("aria-valuetext", sliderText(st));
    ui.output("offset-out").value = signed(st.d);
  };
  const frame = frameScheduler(draw);
  const onInput = (event: Event) => {
    if ((event.target as HTMLInputElement).name !== "offset") return;
    st.d = clampOffset(st.s, st.l, Number(slider.value));
    frame.schedule();
  };
  const onClick = (event: Event) => {
    const target = event.target as Element;
    const b = target.closest("button");
    if (b && figure.contains(b) && b.name.startsWith("pair-")) {
      const [, s, l] = b.name.split("-").map(Number);
      st.s = s;
      st.l = l;
      st.d = clampOffset(s, l, st.d);
      frame.schedule();
      return;
    }
    const hit = target.closest<SVGElement>("[data-d]");
    if (hit && figure.contains(hit)) {
      st.d = clampOffset(st.s, st.l, Number(hit.dataset.d));
      frame.schedule();
    }
  };
  const onResize = () => {
    if (narrow() !== wasNarrow) frame.schedule();
  };
  enableControls(figure);
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  window.addEventListener("resize", onResize);
  draw();
  return () => {
    frame.cancel();
    window.removeEventListener("resize", onResize);
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
