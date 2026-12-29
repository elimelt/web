// Browser side: the slider and the map choose a write, the labels a build.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { BUILDS, LAST, type Build, type Mode } from "./model.ts";
import { START, cursor, label, outHtml, strips, written } from "./render.ts";

define("mem-write-map", (root) => {
  const s = { ...START };
  const range = part<HTMLInputElement>(root, "at");
  const rows = part(root, "bytes").closest(".wm-map")!.querySelector<HTMLElement>(".wm-rows")!;
  const modes = [...root.querySelectorAll<HTMLButtonElement>('button[name="mode"]')];
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  let drawn: Mode = s.mode;

  const draw = eachFrame(() => {
    if (drawn !== s.mode) {
      const html = strips((drawn = s.mode));
      for (const el of root.querySelectorAll<HTMLElement>("[data-build]")) el.innerHTML = html[el.dataset.build!];
    }
    for (const b of modes) b.setAttribute("aria-pressed", String(b.value === s.mode));
    for (const r of radios) r.checked = r.value === s.build;
    range.value = String(s.at);
    range.setAttribute("aria-valuetext", label(s));
    part(root, "label").textContent = label(s);
    part(root, "bytes").innerHTML = written(s);
    part(root, "cursor").style.cssText = cursor(s);
    part(root, "out").innerHTML = outHtml(s);
  });

  range.addEventListener("input", () => { s.at = Number(range.value); draw(); });
  for (const b of modes) b.addEventListener("click", () => { s.mode = b.value as Mode; draw(); });
  for (const r of radios) r.addEventListener("change", () => { s.build = r.value as Build; draw(); });

  const pick = (e: PointerEvent) => {
    const strip = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest<HTMLElement>("[data-build]");
    if (strip && root.contains(strip)) s.build = strip.dataset.build as Build;
    const box = rows.querySelector("[data-build]")!.getBoundingClientRect();
    s.at = Math.min(LAST, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * (LAST + 1))));
    draw();
  };
  rows.addEventListener("pointerdown", (e) => {
    if (!(e.target as Element).closest("[data-build]")) return;
    pick(e);
    rows.setPointerCapture(e.pointerId);
  });
  rows.addEventListener("pointermove", (e) => { if (rows.hasPointerCapture(e.pointerId)) pick(e); });

  enable(root);
  return {
    /** "distro copy 17": build, kind of write, offset of the last byte. */
    apply: (state) => {
      const [build, mode, at] = state.split(" ");
      if (!BUILDS.some((b) => b.id === build)) return;
      Object.assign(s, { build, mode, at: Number(at) });
      draw();
    },
    target: () => root.querySelector(".wm-map"),
  };
});
