// Browser side of the inode map figure: sliders and block-size buttons update
// the state, and the parts are redrawn from the render functions.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { bytes, int } from "./model";
import {
  BLOCK_SIZES,
  chainHtml,
  compareHtml,
  extentsOf,
  maxV,
  offsetOf,
  pathSummary,
  rangesHtml,
  sizeOf,
  slotsHtml,
  stripSvg,
  type State,
} from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.im");
  if (!figure) return () => {};
  const ui = lookup(figure);
  const extents = figure.dataset.mode === "extents";
  const st: State = extents
    ? { mode: "extents", v: 0, off: 0, bs: 4096, s: Number(ui.input("s").value), frag: Number(ui.input("frag").value) }
    : { mode: "blockmap", v: Number(ui.input("v").value), off: Number(figure.dataset.off ?? offsetOf(Number(ui.input("v").value))), bs: 4096, s: 0, frag: 0 };

  const draw = () => {
    if (extents) {
      ui.part("compare").innerHTML = compareHtml(st);
      ui.output("size-out").value = bytes(sizeOf(st.s));
      ui.output("ext-out").value = int(extentsOf(st.s, st.frag));
      return;
    }
    const slider = ui.input("v");
    slider.max = String(maxV(st.bs));
    if (st.v > maxV(st.bs)) {
      st.v = maxV(st.bs);
      st.off = offsetOf(st.v);
    }
    slider.value = String(st.v);
    ui.output("off-out").value = bytes(st.off);
    ui.part("strip").innerHTML = stripSvg(st);
    ui.part("slots").innerHTML = slotsHtml(st);
    ui.part("chain").innerHTML = chainHtml(st);
    ui.part("summary").innerHTML = pathSummary(st);
    ui.part("ranges").innerHTML = rangesHtml(st);
    for (const b of BLOCK_SIZES) ui.button(`bs-${b}`).setAttribute("aria-pressed", String(b === st.bs));
  };
  const frame = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    if (t.name === "v") {
      st.v = Number(t.value);
      st.off = offsetOf(st.v);
    }
    else if (t.name === "s") st.s = Number(t.value);
    else if (t.name === "frag") st.frag = Number(t.value);
    else return;
    frame.schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b) || !b.name.startsWith("bs-")) return;
    st.bs = Number(b.name.slice(3));
    frame.schedule();
  };
  enableControls(figure);
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  draw();
  return () => {
    frame.cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
