// Browser side: either arrow can be dragged by its tip, and two sliders do the same.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { clamp, type State } from "./model.ts";
import { START, VIEW, arrows, cloud, described, handles, rows, says } from "./render.ts";

define("pb-cov-arrows", (root) => {
  const angle = part<HTMLInputElement>(root, "angle"), length = part<HTMLInputElement>(root, "length");
  const picture = part(root, "arrows");
  let state: State = START;

  const draw = eachFrame(() => {
    part(root, "drawing").innerHTML = arrows(state);
    picture.setAttribute("aria-label", described(state));
    const h = handles(state), w = says(state);
    for (const [name, [x, y]] of [["gripx", h.x], ["gripy", h.y]] as const) {
      part(root, name).setAttribute("cx", `${x}`);
      part(root, name).setAttribute("cy", `${y}`);
    }
    angle.value = `${state.angle}`;
    length.value = `${state.x}`;
    angle.setAttribute("aria-valuetext", w.angle);
    length.setAttribute("aria-valuetext", w.x);
    part(root, "saysangle").textContent = w.angle;
    part(root, "correlation").textContent = w.correlation;
    part(root, "sayslength").textContent = w.x;
    part(root, "cloud").setAttribute("d", cloud(state));
    rows(state).forEach(({ d, sd }, k) => {
      part(root, `row${k}`).setAttribute("d", d);
      part(root, `band${k}`).setAttribute("x", `${(-sd * 10).toFixed(1)}`);
      part(root, `band${k}`).setAttribute("width", `${(sd * 20).toFixed(1)}`);
      part(root, `sd${k}`).textContent = `${sd.toFixed(1)} ms`;
    });
  });
  const go = (next: State) => {
    state = clamp(next);
    draw();
  };

  for (const name of ["gripx", "gripy"]) {
    const grip = part(root, name);
    let held = false;
    grip.addEventListener("pointerdown", (e) => {
      held = true;
      grip.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    grip.addEventListener("pointermove", (e) => {
      if (!held) return;
      const box = picture.getBoundingClientRect(), scale = VIEW.width / box.width;
      const x = ((e.clientX - box.left) * scale - VIEW.x) / VIEW.k, y = (VIEW.y - (e.clientY - box.top) * scale) / VIEW.k;
      // Below the line Y stops at whichever end is nearer.
      if (name === "gripx") go({ ...state, x });
      else go({ ...state, angle: y > 0 ? (Math.atan2(y, x) * 180) / Math.PI : x < 0 ? 180 : 0 });
    });
    for (const end of ["pointerup", "pointercancel"]) grip.addEventListener(end, () => (held = false));
  }
  angle.addEventListener("input", () => go({ ...state, angle: Number(angle.value) }));
  length.addEventListener("input", () => go({ ...state, x: Number(length.value) }));
  enable(root);
  go(START);
  return {
    /** The angle in degrees and the length of X, such as "60 2". */
    apply(to) {
      const [a, x] = to.split(" ").map(Number);
      go({ angle: a, x: x ?? START.x });
    },
  };
});
