// Browser side: press or drag anywhere on the plot (by touch: tap, or drag the line), or use the arrow keys, to
// move the timeout.

import { define, eachFrame, part } from "#lib/figure.ts";
import { GRAB, HEIGHT, MAX, MIN, SHAPES, START, movingSvg, msAt, scoreHtml, valueText, y } from "./render.ts";

define("silence-plot", (root) => {
  const plot = part(root, "plot");
  let timeout = START;
  let held = false;

  const draw = eachFrame(() => {
    for (const s of SHAPES) {
      part(root, `moving-${s.name}`).innerHTML = movingSvg(s, timeout);
      part(root, `grab-${s.name}`).setAttribute("y", `${y(timeout) - GRAB / 2}`);
    }
    part(root, "score").innerHTML = scoreHtml(timeout);
    plot.setAttribute("aria-valuenow", `${timeout}`);
    plot.setAttribute("aria-valuetext", valueText(timeout));
  });
  const set = (ms: number) => {
    timeout = Math.max(MIN, Math.min(MAX, Math.round(ms / 5) * 5));
    draw();
  };
  const follow = (event: MouseEvent) => {
    const svg = [...plot.querySelectorAll("svg")].find((el) => el.getBoundingClientRect().height > 0);
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    set(msAt(((event.clientY - r.top) / r.height) * HEIGHT));
  };

  plot.tabIndex = 0;
  plot.addEventListener("pointerdown", (event) => {
    // Away from the line a finger scrolls the page; a tap there is a click.
    if (event.button || (event.pointerType === "touch" && !(event.target as Element).matches(".si-grab"))) return;
    held = true;
    plot.setPointerCapture(event.pointerId);
    follow(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (held) follow(event);
  });
  for (const end of ["pointerup", "pointercancel"]) plot.addEventListener(end, () => (held = false));
  plot.addEventListener("click", follow);
  plot.addEventListener("keydown", (event) => {
    const by = { ArrowUp: 10, ArrowRight: 10, ArrowDown: -10, ArrowLeft: -10, PageUp: 50, PageDown: -50 }[event.key];
    if (!by && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    set(by ? timeout + by : event.key === "Home" ? MIN : MAX);
  });
  return {
    /** A timeout in ms. */
    apply: (state) => set(Number(state)),
  };
});
