// Browser side: the slider, or the knob on the cut, chooses which half goes.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { cut, load, type Layer, type TiltData } from "./model.ts";
import { dots, ends, percent, point, tiltTo } from "./render.ts";

define("prune-tilt", (root) => {
  const svg = root.querySelector<SVGSVGElement>(".pt-svg")!;
  const tilt = part<HTMLInputElement>(root, "tilt");
  const at = (name: string) => root.querySelector<SVGElement>(`[data-part="${name}"]`)!;
  const line = at("line");
  let layer: Layer | null = null;

  const draw = eachFrame(() => {
    if (!layer) return;
    const degrees = Number(tilt.value);
    const c = cut(layer, degrees);
    at("gone").setAttribute("d", dots(layer, c.kept, 0));
    at("kept").setAttribute("d", dots(layer, c.kept, 1));
    const e = ends(degrees, c.level);
    for (const [k, v] of Object.entries({ x1: e[0], y1: e[1], x2: e[2], y2: e[3] })) line.children[0].setAttribute(k, String(v));
    const here = point(degrees, c.off);
    for (const [spot, [x, y]] of [[line.children[1], e], [line.children[2], e], [at("here"), here]] as const) {
      spot.setAttribute("cx", String(x));
      spot.setAttribute("cy", String(y));
    }
    part<HTMLOutputElement>(root, "off").value = percent(c.off);
    tilt.setAttribute("aria-valuetext", `${degrees} degrees, off by ${percent(c.off)}`);
  });

  let started = false;
  const start = async () => {
    if (started) return;
    started = true;
    try {
      const reply = await fetch(root.dataset.src!);
      if (!reply.ok) throw new Error(String(reply.status));
      layer = load((await reply.json()) as TiltData);
      enable(root);
      root.classList.add("pt-live");
      draw();
    } catch {
      started = false; // the drawing stays as built; a later action tries again
    }
  };
  new IntersectionObserver((seen, watch) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    void start();
  }, { rootMargin: "600px" }).observe(root);

  tilt.addEventListener("input", draw);
  let dragging = false;
  line.addEventListener("pointerdown", (e) => {
    if (!layer || e.target === line.children[0]) return;
    dragging = true;
    line.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  line.addEventListener("pointermove", (e) => {
    const m = svg.getScreenCTM();
    if (!dragging || !m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    tilt.value = String(tiltTo(p.x, p.y));
    draw();
  });
  for (const end of ["pointerup", "pointercancel"] as const) line.addEventListener(end, () => (dragging = false));

  return {
    /** A tilt in degrees. */
    async apply(state) {
      await start();
      tilt.value = state;
      draw();
    },
  };
});
