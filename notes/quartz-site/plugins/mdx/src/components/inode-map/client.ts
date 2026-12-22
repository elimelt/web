// Browser side of the inode map figure: the reader places the file's blocks
// on the disk strip (click a block, or drag across several), and both indexes
// are rebuilt from the layout. Pointing at a block, or at an index entry,
// highlights where that block appears in the other parts.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { blockMapHtml, diskHtml, extentsHtml, initialOn, scaleHtml, summary, tableHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.im");
  if (!figure) return () => {};
  const ui = lookup(figure);
  const disk = ui.part("disk");
  const on = initialOn();
  let focusIndex: number | null = null;

  const draw = () => {
    disk.innerHTML = diskHtml(on);
    ui.part("summary").textContent = summary(on);
    ui.part("bm").innerHTML = blockMapHtml(on);
    ui.part("ex").innerHTML = extentsHtml(on);
    ui.part("table").innerHTML = tableHtml(on);
    ui.part("scale").innerHTML = scaleHtml(on);
    if (focusIndex !== null) disk.querySelector<HTMLButtonElement>(`[data-i="${focusIndex}"]`)?.focus();
    focusIndex = null;
  };
  const frame = frameScheduler(draw);

  // Highlight one physical block everywhere it appears.
  const highlight = (phys: number | null) => {
    for (const el of figure.querySelectorAll(".im-hl")) el.classList.remove("im-hl");
    if (phys === null) return;
    for (const el of figure.querySelectorAll<HTMLElement>(`[data-phys="${phys}"]`)) el.classList.add("im-hl");
    for (const el of figure.querySelectorAll<HTMLElement>("[data-p0]")) {
      if (Number(el.dataset.p0) <= phys && phys <= Number(el.dataset.p1)) el.classList.add("im-hl");
    }
  };
  const physAt = (target: EventTarget | null): number | null => {
    const el = (target as Element | null)?.closest?.<HTMLElement>("[data-phys], [data-p0]");
    if (!el || !figure.contains(el)) return null;
    return Number(el.dataset.phys ?? el.dataset.p0);
  };

  // Painting: the first block pressed sets whether the drag adds or removes.
  let paint: boolean | null = null;
  const blockAt = (x: number, y: number): HTMLButtonElement | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>(".im-blk");
    return el && disk.contains(el) ? el : null;
  };
  const set = (b: HTMLButtonElement) => {
    const i = Number(b.dataset.i);
    if (paint === null || on[i] === paint) return;
    on[i] = paint;
    frame.schedule();
  };
  const onDown = (e: PointerEvent) => {
    const b = blockAt(e.clientX, e.clientY);
    if (!b || e.button !== 0) return;
    e.preventDefault();
    paint = !on[Number(b.dataset.i)];
    set(b);
  };
  const onMove = (e: PointerEvent) => {
    if (paint === null) return;
    const b = blockAt(e.clientX, e.clientY);
    if (b) set(b);
  };
  const onUp = () => {
    paint = null;
  };
  // Keyboard (and clicks with no pointer events, such as assistive technology).
  const onClick = (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "clear") {
      on.fill(false);
      frame.schedule();
      return;
    }
    if (!b.classList.contains("im-blk") || e.detail !== 0) return; // pointer clicks were handled on pointerdown
    const i = Number(b.dataset.i);
    on[i] = !on[i];
    focusIndex = i;
    frame.schedule();
  };
  const onOver = (e: Event) => highlight(physAt(e.target));
  const onOut = () => highlight(null);

  disk.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  figure.addEventListener("click", onClick);
  figure.addEventListener("pointerover", onOver);
  figure.addEventListener("pointerleave", onOut);
  figure.addEventListener("focusin", onOver);
  figure.addEventListener("focusout", onOut);
  enableControls(figure);
  return () => {
    frame.cancel();
    disk.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("pointerover", onOver);
    figure.removeEventListener("pointerleave", onOut);
    figure.removeEventListener("focusin", onOver);
    figure.removeEventListener("focusout", onOut);
  };
}
