// Browser side of the VMI figure: the paging buttons and the candidate shift
// (the slider, or a click on the strip of tried shifts) rerun the translation
// over the recorded memory and redraw the probe and the result.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { run, triesOf } from "./model";
import { inputs, legend, memory, probeHtml, resultHtml, stripSvg, tryLabel, view, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vw");
  if (!figure) return () => {};
  const ui = lookup(figure);
  const r = run();
  const mem = memory();
  const slider = ui.input("try");
  const st: State = { la57: r.la57, attempt: Number(slider.value) || triesOf(r) };

  const draw = () => {
    const v = view(r, mem, st);
    ui.part("inputs").innerHTML = inputs(r, st);
    ui.part("strip").innerHTML = stripSvg(v.probes, st.attempt);
    ui.part("legend").innerHTML = legend(v.probes);
    ui.part("probe").innerHTML = probeHtml(r, mem, st, v.p);
    ui.part("result").innerHTML = resultHtml(r, mem, st, v.p);
    const label = tryLabel(v.p);
    ui.output("try-out").value = label;
    slider.value = String(st.attempt);
    slider.setAttribute("aria-valuetext", label);
  };
  const frame = frameScheduler(draw);

  const onInput = () => {
    st.attempt = Number(slider.value);
    frame.schedule();
  };
  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b) || !b.name.startsWith("la57-")) return;
    st.la57 = b.name === "la57-1";
    const focus = b.name;
    draw();
    ui.button(focus).focus();
  };
  // A click on the strip picks the shift under the pointer.
  let dragging = false;
  const pick = (e: PointerEvent) => {
    const svg = ui.part("strip").querySelector<SVGSVGElement>("svg");
    const pt = svg && svgPoint(svg, e);
    if (!pt) return;
    const n = triesOf(r);
    const a = Math.min(n, Math.max(1, Math.floor((pt.x / 600) * n) + 1));
    if (a !== st.attempt) {
      st.attempt = a;
      frame.schedule();
    }
  };
  const onDown = (e: PointerEvent) => {
    dragging = true;
    ui.part("strip").setPointerCapture(e.pointerId);
    pick(e);
  };
  const onMove = (e: PointerEvent) => {
    if (dragging) pick(e);
  };
  const onUp = () => {
    dragging = false;
  };

  const strip = ui.part("strip");
  slider.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  strip.addEventListener("pointerdown", onDown);
  strip.addEventListener("pointermove", onMove);
  strip.addEventListener("pointerup", onUp);
  strip.addEventListener("pointercancel", onUp);
  enableControls(figure);
  // The browser may have restored the slider's position on reload.
  if (st.attempt !== triesOf(r)) draw();
  return () => {
    frame.cancel();
    slider.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    strip.removeEventListener("pointerdown", onDown);
    strip.removeEventListener("pointermove", onMove);
    strip.removeEventListener("pointerup", onUp);
    strip.removeEventListener("pointercancel", onUp);
  };
}
