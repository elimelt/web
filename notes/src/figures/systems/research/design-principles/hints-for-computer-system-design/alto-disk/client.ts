// Browser side: an arrow follows the pointer round the disk, a click on a
// sector smudges its label, and the file is read again after each change.

import { define, enable, part } from "#lib/figure.ts";
import { DISK, SCRIBBLED, PAGES, parse, read, scan, start } from "./model.ts";
import { arrows, readout, rows, sectors } from "./render.ts";

define("alto-disk", (root) => {
  let state = start();
  const disk = part<HTMLElement>(root, "disk");
  const check = part<HTMLInputElement>(root, "check");

  const draw = () => {
    const at = document.activeElement?.closest<HTMLElement>("[data-page], [data-sector]")?.dataset;
    const result = read(state);
    part(root, "sectors").innerHTML = sectors(state);
    part(root, "arrows").innerHTML = arrows(state);
    part(root, "rows").innerHTML = rows(result);
    part(root, "readout").innerHTML = readout(result);
    part(root, "turn").classList.toggle("ad-on", result.scanned > 0);
    check.checked = state.check;
    if (at) root.querySelector<HTMLElement>(at.page ? `[data-page="${at.page}"]` : `[data-sector="${at.sector}"]`)?.focus({ preventScroll: true });
  };
  const point = (page: number, sector: number) => {
    if (state.map[page] === sector) return;
    state.map[page] = sector;
    draw();
  };
  const smudge = (sector: number) => {
    if (!state.smudged.delete(sector)) state.smudged.add(sector);
    draw();
  };

  // The drawing's parts are replaced as it changes, so the drawing itself holds the pointer.
  let held: number | null = null;
  disk.addEventListener("pointerdown", (event) => {
    const arrow = (event.target as Element).closest<HTMLElement>("[data-page]");
    if (!arrow || event.button) return;
    event.preventDefault();
    held = Number(arrow.dataset.page);
    arrow.focus({ preventScroll: true });
    disk.setPointerCapture(event.pointerId);
  });
  disk.addEventListener("pointermove", (event) => {
    if (held === null) return;
    const box = disk.getBoundingClientRect();
    const angle = Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY);
    const n = DISK.length;
    point(held, (Math.round((angle / (2 * Math.PI)) * n) + n) % n);
  });
  let dropped = false;
  for (const end of ["pointerup", "pointercancel"]) {
    disk.addEventListener(end, () => {
      dropped = held !== null;
      held = null;
    });
  }
  disk.addEventListener("click", (event) => {
    // The end of a drag also counts as a click on whatever lies there.
    if (dropped) return void (dropped = false);
    const sector = (event.target as Element).closest<HTMLElement>("[data-sector]");
    if (sector) smudge(Number(sector.dataset.sector));
  });
  disk.addEventListener("keydown", (event) => {
    const { page, sector } = (event.target as HTMLElement).dataset;
    const n = DISK.length;
    const step = { ArrowLeft: n - 1, ArrowDown: n - 1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (page && step) point(Number(page), ((state.map[Number(page)] ?? n - step) + step) % n);
    else if (sector && (event.key === "Enter" || event.key === " ")) smudge(Number(sector));
    else return;
    event.preventDefault();
  });
  check.addEventListener("change", () => {
    state.check = check.checked;
    draw();
  });
  part(root, "scribble").addEventListener("click", () => {
    state.map = [...SCRIBBLED];
    draw();
  });
  part(root, "rebuild").addEventListener("click", () => {
    state.map = scan(DISK, state.smudged, "A", PAGES);
    draw();
  });
  enable(root);
  return {
    apply(name) {
      state = parse(name);
      draw();
    },
  };
});
