// Browser side: an address typed, drawn at random, or put together by picking
// slots on the strips with a pointer or the arrow keys.

import { define, enable, part } from "#lib/figure.ts";
import { nextUsed, randomAddress, withSlot } from "./model.ts";
import { MALLOC, hex, parse, resultHtml, rowsHtml, walk } from "./render.ts";

define("page-path", (root) => {
  const input = part<HTMLInputElement>(root, "address");
  const box = part(root, "rows");
  const result = part(root, "result");
  let va = MALLOC;
  let held: { level: number; row: number } | null = null;

  const draw = (typed = false) => {
    const row = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("page-path .pp-strip")?.dataset.row;
    const w = walk(va);
    if (!typed) input.value = hex(va);
    input.removeAttribute("aria-invalid");
    box.innerHTML = rowsHtml(w, true);
    result.innerHTML = resultHtml(w);
    if (row !== undefined) box.querySelector<HTMLElement>(`.pp-strip[data-row="${row}"]`)?.focus({ preventScroll: true });
  };
  const type = () => {
    const to = parse(input.value);
    if (typeof to === "string") {
      input.setAttribute("aria-invalid", "true");
      result.textContent = to;
      return;
    }
    va = to;
    draw(true);
  };

  /** Picks what lies under the pointer; a used slot within a few pixels wins. */
  const pick = (x: number) => {
    const strip = box.querySelector<HTMLElement>(`.pp-strip[data-row="${held!.row}"]`)!;
    const r = strip.getBoundingClientRect();
    const size = Number(strip.getAttribute("aria-valuemax")) + 1;
    let at = Math.max(0, Math.min(size - 1, Math.floor(((x - r.left) / r.width) * size)));
    if (held!.level) {
      const step = walk(va).steps[held!.row];
      const near = step.used.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a), step.used[0]);
      if (near !== undefined && (Math.abs(near - at) / size) * r.width < 6) at = near;
      va = withSlot(va, held!.level, at);
    } else va = (va & ~BigInt(size - 1)) | BigInt(at);
    draw();
  };

  box.addEventListener("pointerdown", (event) => {
    const strip = (event.target as Element).closest<HTMLElement>(".pp-strip[data-level]");
    if (!strip || event.button) return;
    event.preventDefault();
    held = { level: Number(strip.dataset.level), row: Number(strip.dataset.row) };
    // The strips are drawn again on every move, so the box holds the pointer.
    box.setPointerCapture(event.pointerId);
    strip.focus({ preventScroll: true });
    pick(event.clientX);
  });
  box.addEventListener("pointermove", (event) => held && pick(event.clientX));
  for (const end of ["pointerup", "pointercancel"]) box.addEventListener(end, () => (held = null));
  box.addEventListener("keydown", (event) => {
    const strip = (event.target as Element).closest<HTMLElement>(".pp-strip[data-level]");
    if (!strip) return;
    const level = Number(strip.dataset.level);
    const now = Number(strip.getAttribute("aria-valuenow"));
    const max = Number(strip.getAttribute("aria-valuemax"));
    const used = level ? walk(va).steps[Number(strip.dataset.row)].used : [];
    const to = {
      ArrowLeft: now - 1,
      ArrowDown: now - 1,
      ArrowRight: now + 1,
      ArrowUp: now + 1,
      PageUp: level ? nextUsed(used, now, 1) : now + 256,
      PageDown: level ? nextUsed(used, now, -1) : now - 256,
      Home: 0,
      End: max,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const at = Math.max(0, Math.min(max, to));
    va = level ? withSlot(va, level, at) : (va & ~BigInt(max)) | BigInt(at);
    draw();
  });

  enable(root);
  part(root, "form").addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("input", type);
  part(root, "random").addEventListener("click", () => {
    va = randomAddress(Math.random);
    draw();
  });
  draw();
  return {
    apply(state) {
      const to = parse(state);
      va = typeof to === "bigint" ? to : randomAddress(Math.random);
      draw();
    },
  };
});
