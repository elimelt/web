// Click a byte to damage it, then choose which of its bits. One bit is
// damaged at a time; choosing it again repairs it.
import { define, part } from "#lib/figure.ts";
import { flip } from "./model.ts";
import { bitsHtml, cellsHtml, namesHtml, parse, verdict, waiting, type State, type Wire } from "./render.ts";

define("frame-wire", (root) => {
  const scheme = root.dataset.scheme as Wire;
  const wire = part(root, "wire");
  const pick = part(root, "pick");
  let st: State = parse(root.dataset.state!);
  let focus = Math.max(0, st.at);
  // Nothing is announced until the reader changes something.
  let told = false;

  const draw = () => {
    const o = flip(scheme, st.at, st.bit);
    wire.innerHTML = cellsHtml(scheme, st, focus, true);
    pick.innerHTML = bitsHtml(scheme, st, true);
    part(root, "names").innerHTML = namesHtml(o);
    part(root, "say").textContent = waiting(o);
    if (told) part(root, "sr").textContent = verdict(o);
    told = true;
  };
  const cell = (i: number) => wire.querySelector<HTMLElement>(`[data-at="${i}"]`);

  wire.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-at]");
    if (!b) return;
    focus = Number(b.dataset.at);
    st = { at: focus === st.at ? -1 : focus, bit: st.bit };
    draw();
    cell(focus)?.focus({ preventScroll: true });
  });
  wire.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const n = wire.children.length;
    cell(focus)?.setAttribute("tabindex", "-1");
    focus = (focus + step + n) % n;
    cell(focus)?.setAttribute("tabindex", "0");
    cell(focus)?.focus();
  });
  pick.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-bit]");
    if (!b) return;
    const bit = Number(b.dataset.bit);
    if (bit === st.bit) {
      st = { at: -1, bit };
      draw();
      cell(focus)?.focus({ preventScroll: true });
      return;
    }
    st = { at: st.at, bit };
    draw();
    pick.querySelector<HTMLElement>(`[data-bit="${bit}"]`)?.focus({ preventScroll: true });
  });

  part(root, "hint").hidden = false;
  draw();
  return {
    apply(state) {
      st = parse(state);
      focus = Math.max(0, st.at);
      draw();
    },
  };
});
