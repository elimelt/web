import { define, part } from "#lib/figure.ts";
import { move, parse } from "./model.ts";
import { START, code, linesHtml, say } from "./render.ts";

define("fs-struct", (root) => {
  const box = part(root, "lines");
  let at = parse(START);
  const draw = () => {
    box.innerHTML = linesHtml(at, true);
    part(root, "code").innerHTML = code(at);
    part(root, "say").innerHTML = say(at);
  };
  draw();
  box.addEventListener("click", (event) => {
    const field = (event.target as Element).closest<HTMLElement>("[data-field]")?.dataset.field;
    if (field === undefined) return;
    at = move(at, Number(field));
    draw();
    box.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus({ preventScroll: true });
  });
  return {
    /** One digit per field: the line it is on. */
    apply(state) {
      at = parse(state);
      draw();
    },
  };
});
