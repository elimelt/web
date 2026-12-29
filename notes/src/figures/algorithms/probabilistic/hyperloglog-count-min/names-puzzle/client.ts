// Browser side: click a name to cross it out or bring it back, or drag over
// several. Arrow keys walk the table and Space crosses out.

import { define, part } from "#lib/figure.ts";
import { ALL, ELEMENTS, WITNESSES, cell, registers } from "./model.ts";
import { KEY, START, nameHtml, registersHtml, scoreHtml, tableHtml } from "./render.ts";

const PLACE = ALL.map(cell);
/** On a phone the names stand in order, ten to a row (style.css). */
const narrow = matchMedia("(max-width: 640px)");
const placeOf = (i: number) => (narrow.matches ? { row: Math.floor(i / 10) + 1, column: (i % 10) + 1 } : PLACE[i]);

define("names-puzzle", (root) => {
  const table = part(root, "table");
  const regs = part(root, "regs");
  const key = part(root, "key");
  let left = new Set(START);
  let point: number | undefined;
  let painting: "out" | "back" | null = null;

  table.innerHTML = tableHtml(left, true);
  const names = [...table.querySelectorAll<HTMLElement>("[data-i]")];

  const draw = () => {
    // The names stay the same elements, so focus and a drag carry on.
    const fresh = document.createElement("div");
    fresh.innerHTML = tableHtml(left, true);
    fresh.querySelectorAll("[data-i]").forEach((el, i) => {
      names[i].className = el.className;
      names[i].setAttribute("aria-checked", el.getAttribute("aria-checked")!);
    });
    regs.innerHTML = registersHtml(left, point);
    regs.setAttribute("aria-label", `The 16 registers hold ${registers(left).join(", ")}`);
    part(root, "score").innerHTML = scoreHtml(left);
    key.innerHTML = point === undefined ? KEY : nameHtml(point);
  };
  const look = (i?: number) => {
    if (i === point) return;
    point = i;
    draw();
  };
  const at = (target: EventTarget | Element | null): number | undefined => {
    const el = (target as Element | null)?.closest?.<HTMLElement>("[data-i]");
    return el && table.contains(el) ? Number(el.dataset.i) : undefined;
  };
  const paint = (i: number) => {
    if (painting === "out") left.delete(i);
    else left.add(i);
    point = i;
    draw();
  };

  part(root, "reset").addEventListener("click", () => {
    left = new Set(START);
    point = undefined;
    draw();
  });

  table.addEventListener("pointerdown", (event) => {
    const i = at(event.target);
    if (i === undefined || event.button) return;
    painting = left.has(i) ? "out" : "back";
    paint(i);
  });
  table.addEventListener("pointermove", (event) => {
    const i = at(document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target);
    if (!painting) return look(i);
    if (i !== undefined && i !== point) paint(i);
  });
  // The button may be let go anywhere on the page.
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => (painting = null));
  table.addEventListener("pointerleave", () => {
    if (!painting) look();
  });

  const focus = (i: number) => {
    names.forEach((el, k) => (el.tabIndex = k === i ? 0 : -1));
    names[i].focus();
  };
  table.addEventListener("focusin", (event) => look(at(event.target)));
  table.addEventListener("focusout", () => look());
  table.addEventListener("keydown", (event) => {
    const i = at(event.target);
    if (i === undefined) return;
    if (event.key === " " || event.key === "Enter") {
      painting = left.has(i) ? "out" : "back";
      paint(i);
      painting = null;
    } else {
      const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
      if (!step) return;
      // Skip the gaps of the periodic table: go to the next name that way.
      let { row, column } = placeOf(i);
      let next = -1;
      while (next < 0 && row > 0 && row < 13 && column > 0 && column < 19) {
        row += step[0];
        column += step[1];
        next = ALL.findIndex((k) => placeOf(k).row === row && placeOf(k).column === column);
      }
      if (next >= 0) focus(next);
    }
    event.preventDefault();
  });

  return {
    /** "all", "witnesses", or "all but" some symbols: "-Er". */
    apply(state) {
      const gone = state.split(" ").filter((s) => s.startsWith("-")).map((s) => s.slice(1));
      left = new Set(state === "witnesses" ? WITNESSES : ALL.filter((i) => !gone.includes(ELEMENTS[i][0])));
      point = gone.length === 1 ? ELEMENTS.findIndex(([symbol]) => symbol === gone[0]) : undefined;
      draw();
    },
  };
});
