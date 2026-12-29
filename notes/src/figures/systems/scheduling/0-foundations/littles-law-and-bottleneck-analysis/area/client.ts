// Browser side: drag a request to move it, or its right end to change how long
// it stays. The squares are drawn again at every change, up or fallen.

import { define, part } from "#lib/figure.ts";
import { END, REQUESTS, STATES, place, type Request } from "./model.ts";
import { barHtml, barStyle, boxHtml, spoken, sumsHtml } from "./render.ts";

define("ll-area", (root) => {
  const box = part(root, "box");
  const squares = part(root, "squares");
  const bars = part(root, "bars");
  const fall = part<HTMLInputElement>(root, "fall");
  let rs: Request[] = REQUESTS;
  let held = ""; // the request last touched, drawn darker
  let grip: { i: number; x: number; from: Request; end: boolean } | null = null;

  const draw = () => {
    // The squares are new elements, so a move is not animated and a fall is.
    squares.innerHTML = boxHtml(rs, held);
    rs.forEach((r, i) => {
      const el = bars.children[i] as HTMLElement;
      el.style.cssText = barStyle(r, i);
      el.classList.toggle("lla-on", r.name === held);
      el.setAttribute("aria-valuenow", String(r.start));
      el.setAttribute("aria-valuetext", spoken(r));
    });
    part(root, "sums").innerHTML = sumsHtml(rs);
  };
  const set = (i: number, start: number, stay: number) => {
    const next = place(rs[i], start, stay);
    if (next.start === rs[i].start && next.stay === rs[i].stay && held === rs[i].name) return;
    held = rs[i].name;
    rs = rs.map((r, k) => (k === i ? next : r));
    draw();
  };

  box.addEventListener("pointerdown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-r]");
    if (!el || event.button) return;
    event.preventDefault();
    const i = Number(el.dataset.r);
    grip = { i, x: event.clientX, from: rs[i], end: (event.target as Element).localName === "em" };
    box.setPointerCapture(event.pointerId);
    held = rs[i].name;
    draw();
    (bars.children[i] as HTMLElement).focus({ preventScroll: true });
  });
  box.addEventListener("pointermove", (event) => {
    if (!grip) return;
    const col = (box.getBoundingClientRect().width || 480) / END;
    const by = Math.round((event.clientX - grip.x) / col);
    const { from, i, end } = grip;
    set(i, end ? from.start : from.start + by, end ? Math.max(1, from.stay + by) : from.stay);
  });
  const drop = () => (grip = null);
  box.addEventListener("pointerup", drop);
  box.addEventListener("pointercancel", drop);
  bars.addEventListener("keydown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-r]");
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[event.key];
    if (!el || !step) return;
    event.preventDefault();
    const i = Number(el.dataset.r);
    set(i, rs[i].start + step[0], Math.max(1, rs[i].stay + step[1]));
  });

  bars.innerHTML = rs.map((r, i) => barHtml(r, i, true)).join("");
  return {
    apply(state) {
      const s = STATES[state];
      if (!s) return;
      rs = s.rs;
      held = state === "late" ? "H" : "";
      draw();
      fall.checked = s.down;
    },
  };
});
