// Browser side: the edge of the first page is pulled to 1, 4, 16 or 64 calls,
// and one button moves the slow calls together and apart.

import { define, enable, part } from "#lib/figure.ts";
import { COLS, SIZES, WALLS, type Placing, type Size } from "./model.ts";
import { START, bandsPath, buttonText, calls, edgeText, jointsPath, place, stateHtml } from "./render.ts";

define("slow-wall", (root) => {
  const wall = part(root, "wall");
  const edge = part(root, "edge");
  const bands = part<HTMLElement>(root, "bands");
  const move = part<HTMLButtonElement>(root, "move");
  const cells = [...root.querySelectorAll<SVGRectElement>(".sw-slow")];
  let { placing, size } = START;

  const draw = () => {
    wall.style.setProperty("--page", String(size / COLS));
    part(root, "label").textContent = `one page: ${calls(size)}`;
    part(root, "joints").setAttribute("d", jointsPath(size));
    bands.setAttribute("d", bandsPath(placing, size));
    cells.forEach((el, i) => (el.style.transform = place(WALLS[placing][i])));
    edge.setAttribute("aria-valuenow", String(size));
    edge.setAttribute("aria-valuetext", edgeText(placing, size));
    part(root, "state").innerHTML = stateHtml(placing, size);
    move.textContent = buttonText(placing);
  };
  const cut = (next: Size) => {
    if (next === size) return;
    size = next;
    draw();
  };
  const lay = (next: Placing) => {
    if (next === placing) return;
    placing = next;
    draw();
    // The pages light up once the calls have arrived.
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) bands.animate?.([{ opacity: 0 }, { opacity: 0, offset: 0.65 }, { opacity: 1 }], 900);
  };

  const at = (event: PointerEvent) => {
    const box = wall.getBoundingClientRect();
    const reach = Math.max(1, ((event.clientX - box.left) / box.width) * COLS);
    // Nearest by ratio: each size is four times the one before.
    cut(SIZES[Math.max(0, Math.min(3, Math.round(Math.log2(reach) / 2)))]);
  };
  let held = false;
  edge.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    held = true;
    edge.setPointerCapture(event.pointerId);
  });
  edge.addEventListener("pointermove", (event) => held && at(event));
  for (const end of ["pointerup", "pointercancel"]) edge.addEventListener(end, () => (held = false));
  edge.addEventListener("keydown", (event) => {
    const i = SIZES.indexOf(size);
    const to = { ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1, Home: 0, End: 3 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    cut(SIZES[Math.max(0, Math.min(3, to))]);
  });
  // Pages of 64 are the ones the gathered wall was matched to.
  move.addEventListener("click", () => {
    if (placing === "scattered") size = 64;
    lay(placing === "scattered" ? "together" : "scattered");
  });
  enable(root);

  return {
    /** "scattered 64", "together 64" and so on. */
    apply(state) {
      const [where, n] = state.split(" ");
      size = Number(n) as Size;
      if (where === placing) draw();
      else lay(where as Placing);
    },
  };
});
