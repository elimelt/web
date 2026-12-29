// Browser side: the two sliders, or the knob on the cut, choose which weights
// go. The recorded inputs (140 KB) are fetched when the figure comes near.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { cut, load, type Layer, type TiltData } from "./model.ts";
import { dots, ends, percent, tiltTo, verdict } from "./render.ts";

define("prune-tilt", (root) => {
  const svg = root.querySelector<SVGSVGElement>("svg")!;
  const tilt = part<HTMLInputElement>(root, "tilt");
  const removed = part<HTMLInputElement>(root, "removed");
  const line = svg.querySelector<SVGGElement>('[data-part="line"]')!;
  let layer: Layer | null = null;

  const draw = eachFrame(() => {
    if (!layer) return;
    const degrees = Number(tilt.value);
    const c = cut(layer, degrees, Number(removed.value) / 100);
    svg.querySelector('[data-part="gone"]')!.setAttribute("d", dots(layer, c.kept, 0));
    svg.querySelector('[data-part="kept"]')!.setAttribute("d", dots(layer, c.kept, 1));
    svg.querySelector('[data-part="loud"]')!.setAttribute("class", c.kept[layer.loud] ? "pt-in" : "pt-out");
    const e = ends(degrees, c.level);
    line.style.display = e ? "" : "none";
    if (e) {
      for (const [k, v] of Object.entries({ x1: e[0], y1: e[1], x2: e[2], y2: e[3] })) line.children[0].setAttribute(k, String(v));
      for (const knob of [line.children[1], line.children[2]]) {
        knob.setAttribute("cx", String(e[0]));
        knob.setAttribute("cy", String(e[1]));
      }
    }
    part<HTMLOutputElement>(root, "off").value = percent(c.off);
    part(root, "bar").style.width = `${Math.min(1, c.off) * 100}%`;
    part(root, "verdict").textContent = verdict(layer, c);
    part<HTMLOutputElement>(root, "share").value = `${removed.value}%`;
    tilt.setAttribute("aria-valuetext", `${degrees} degrees`);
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
      started = false;
      part(root, "verdict").textContent = "The recorded inputs did not load, so the cut can’t be moved.";
    }
  };
  new IntersectionObserver((seen, watch) => {
    if (!seen.some((s) => s.isIntersecting)) return;
    watch.disconnect();
    void start();
  }, { rootMargin: "600px" }).observe(root);

  tilt.addEventListener("input", draw);
  removed.addEventListener("input", draw);
  let dragging = false;
  const follow = (e: PointerEvent) => {
    const m = svg.getScreenCTM();
    if (!dragging || !m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    tilt.value = String(tiltTo(p.x, p.y));
    draw();
  };
  line.addEventListener("pointerdown", (e) => {
    if (!layer || e.target === line.children[0]) return;
    dragging = true;
    line.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  line.addEventListener("pointermove", follow);
  for (const end of ["pointerup", "pointercancel"] as const) line.addEventListener(end, () => (dragging = false));

  return {
    /** "45" or "45, 80": degrees, and the share removed. */
    async apply(state) {
      await start();
      const [degrees, share = "50"] = state.split(",").map((s) => s.trim());
      tilt.value = degrees;
      removed.value = share;
      draw();
    },
  };
});
