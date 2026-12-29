// Browser side: the line moves by pointer or arrow keys. The curve of machine
// time appears where the line has been.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { NARROW, START, TOP, WIDE, drawing, readout } from "./render.ts";

define("copy-stage", (root) => {
  const area = part(root, "drawing");
  const rule = part<HTMLInputElement>(root, "rule");
  let line = START;
  let seen: [number, number] = [START, START];
  let held = false;

  const draw = eachFrame(() => {
    const focused = area.contains(document.activeElement);
    area.innerHTML = drawing(line, Number(rule.checked), seen);
    part(root, "readout").innerHTML = readout(line, Number(rule.checked));
    if (focused) for (const g of area.querySelectorAll<SVGGElement>("[role=slider]")) if (g.getClientRects().length) g.focus({ preventScroll: true });
  });
  const set = (m: number) => {
    line = Math.max(0, Math.min(TOP, Math.round(2 * m) / 2));
    seen = [Math.min(seen[0], line), Math.max(seen[1], line)];
    draw();
  };
  const at = (event: PointerEvent) => {
    const el = [...area.querySelectorAll("svg")].find((s) => s.getClientRects().length);
    const r = el?.getBoundingClientRect();
    if (!el || !r?.height) return;
    const k = el.classList.contains("st-wide") ? WIDE : NARROW;
    set((k.y0 - ((event.clientY - r.top) / r.height) * k.h) / k.perMin);
  };

  area.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    // A finger elsewhere on the drawing scrolls the page; on the handle it drags.
    const grip = !!(event.target as Element).closest(".st-pill");
    if (event.pointerType === "touch" && !grip) return;
    event.preventDefault();
    held = true;
    area.setPointerCapture(event.pointerId);
    [...area.querySelectorAll<SVGGElement>("[role=slider]")].find((g) => g.getClientRects().length)?.focus({ preventScroll: true });
    if (!grip) at(event);
  });
  area.addEventListener("pointermove", (event) => {
    if (held) at(event);
  });
  for (const end of ["pointerup", "pointercancel"]) area.addEventListener(end, () => (held = false));
  area.addEventListener("click", (event) => {
    if (!(event.target as Element).closest(".st-pill")) at(event as PointerEvent);
  });
  area.addEventListener("keydown", (event) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10, Home: -TOP, End: TOP }[event.key];
    if (!by) return;
    event.preventDefault();
    set(line + by);
  });
  rule.addEventListener("change", () => {
    draw();
  });
  enable(root);
  draw();
  return {
    /** "12", or "rule 2" to copy only where the rule says so. */
    apply(state) {
      rule.checked = state.startsWith("rule");
      seen = [0, TOP];
      set(Number(state.replace("rule", "")));
    },
  };
});
