// Browser side: a bit flips when pressed and more follow a drag; with the
// strip focused, 0 and 1 type over it and the arrow keys move.

import { define, enable, part } from "#lib/figure.ts";
import { parse, sonet, type CodeId } from "./model.ts";
import { clockText, rows } from "./render.ts";

define("clock-slip", (root) => {
  const codes = root.dataset.codes!.split(" ") as CodeId[];
  const strip = part(root, "bits");
  const cells = [...strip.querySelectorAll<HTMLButtonElement>("button")];
  const clock = part<HTMLInputElement>(root, "clock");
  let bits = cells.map((c) => Number(c.textContent));
  let paint: number | null = null;

  const draw = () => {
    cells.forEach((c, i) => (c.textContent = String(bits[i])));
    part(root, "rows").innerHTML = rows(codes, bits, Number(clock.value));
    part(root, "clocktext").textContent = clockText(Number(clock.value));
    clock.setAttribute("aria-valuetext", clockText(Number(clock.value)));
  };
  const set = (i: number, bit: number) => {
    if (bits[i] === bit) return;
    bits[i] = bit;
    draw();
  };
  const focus = (i: number) => {
    const to = cells[Math.max(0, Math.min(cells.length - 1, i))];
    for (const c of cells) c.tabIndex = c === to ? 0 : -1;
    to.focus();
  };
  const index = (el: Element | null) => {
    const i = el?.closest<HTMLElement>("[data-i]")?.dataset.i;
    return i === undefined || !strip.contains(el) ? -1 : Number(i);
  };

  strip.addEventListener("pointerdown", (event) => {
    const i = index(event.target as Element);
    if (i < 0 || event.button) return;
    paint = 1 - bits[i];
    set(i, paint);
    focus(i);
    // Let the move events reach the bits under the finger.
    const el = event.target as Element;
    if (el.hasPointerCapture?.(event.pointerId)) el.releasePointerCapture(event.pointerId);
  });
  strip.addEventListener("pointermove", (event) => {
    if (paint === null) return;
    const i = index(document.elementFromPoint(event.clientX, event.clientY));
    if (i >= 0) set(i, paint);
  });
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => (paint = null));
  strip.addEventListener("click", (event) => {
    // A pointer has already flipped it; this is Enter, Space or a screen reader.
    const i = index(event.target as Element);
    if (event.detail === 0 && i >= 0) set(i, 1 - bits[i]);
  });
  strip.addEventListener("keydown", (event) => {
    const i = index(event.target as Element);
    if (i < 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "0" || event.key === "1") {
      set(i, Number(event.key));
      focus(i + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") focus(i + (event.key === "ArrowLeft" ? -1 : 1));
    else if (event.key === "Home" || event.key === "End") focus(event.key === "Home" ? 0 : cells.length);
    else return;
    event.preventDefault();
  });
  strip.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text") ?? "";
    if (!/[01]/.test(text)) return;
    event.preventDefault();
    bits = parse(text);
    draw();
  });
  clock.addEventListener("input", draw);
  enable(root);

  return {
    /** "0110...", or "sequence" for the scrambler's own; "@5" after it sets the clock. */
    apply(state) {
      const [data, percent] = state.split("@");
      if (data) bits = data === "sequence" ? sonet(cells.length) : parse(data);
      if (percent) clock.value = percent;
      draw();
    },
  };
});
