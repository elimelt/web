// Browser side: drag the end of a stage's work, or use the arrow keys on it.

import { define, eachFrame, part } from "#lib/figure.ts";
import { START, clamp, service, type State } from "./model.ts";
import { SPAN, STAGES, busy, heading, pc, says } from "./render.ts";

define("lt-stages", (root) => {
  let s: State = { ...START };

  const draw = eachFrame(() => {
    const now = service(s);
    part(root, "total").innerHTML = heading(s);
    for (const k of STAGES) {
      const { work, wait } = now[k];
      part(root, `${k}-work`).style.width = pc(work);
      const line = part(root, `${k}-wait`);
      line.style.left = pc(work);
      line.style.width = pc(wait);
      part(root, `${k}-busy`).textContent = busy(s, k);
      part(root, `${k}-says`).textContent = says(s, k);
      const edge = part(root, `${k}-edge`);
      edge.style.left = pc(work);
      edge.setAttribute("aria-valuenow", String(work));
      edge.setAttribute("aria-valuetext", says(s, k));
    }
  });

  root.classList.add("ls-live");
  for (const k of STAGES) {
    const bar = part(root, `${k}-bar`);
    const edge = part(root, `${k}-edge`);
    const set = (ms: number) => {
      s = { ...s, [k]: clamp(k, ms) };
      draw();
    };
    edge.tabIndex = 0;
    // Dragging moves the edge by as much as the pointer moves, wherever it was taken hold of.
    let from: { x: number; work: number } | null = null;
    bar.addEventListener("pointerdown", (e) => {
      bar.setPointerCapture?.(e.pointerId);
      from = { x: e.clientX, work: s[k] };
    });
    bar.addEventListener("pointermove", (e) => {
      if (from && e.buttons) set(from.work + ((e.clientX - from.x) / bar.getBoundingClientRect().width) * SPAN);
    });
    for (const end of ["pointerup", "pointercancel"]) bar.addEventListener(end, () => (from = null));
    edge.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
      if (e.key === "Home") set(0);
      else if (e.key === "End") set(START[k]);
      else if (step) set(s[k] + step);
      else return;
      e.preventDefault();
    });
  }

  return {
    // "api db servers", for example "2 6 1"
    apply(state) {
      const [api, db, servers] = state.split(" ").map(Number);
      s = { api, db, servers: servers === 2 ? 2 : 1 };
      draw();
    },
  };
});
