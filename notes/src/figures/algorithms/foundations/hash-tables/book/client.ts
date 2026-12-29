// Browser side: a click on a name rubs it out of the full book, and the form
// writes names into what is left.

import { define, enable, part } from "#lib/figure.ts";
import { type State, FULL, START, refuse, rowsHtml, statusHtml } from "./render.ts";

define("hash-book", (root) => {
  const rows = part(root, "rows");
  const word = part<HTMLInputElement>(root, "word");
  let state: State = START;

  const draw = (problem = "") => {
    rows.innerHTML = rowsHtml(state, true);
    part(root, "status").innerHTML = statusHtml(state, problem);
    if (problem) word.setAttribute("aria-invalid", "true");
    else word.removeAttribute("aria-invalid");
  };
  const write = (name: string) => {
    const problem = refuse(state, name);
    if (!problem) state = { ...state, added: [...state.added.filter((n) => n !== name), name] };
    draw(problem);
  };
  /** Darkens the side lines that begin at or pass a line, which are the names it holds up. */
  const point = (line: number | null) => {
    for (const p of rows.querySelectorAll<SVGElement>("path[data-from]")) {
      const [from, to] = [Number(p.dataset.from), Number(p.dataset.to)];
      const over = line !== null && (to > from ? line >= from && line < to : line >= from || line < to);
      p.classList.toggle("hb-over", over);
    }
  };
  const lineOf = (event: Event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-line]");
    return b ? Number(b.dataset.line) : null;
  };

  rows.addEventListener("click", (event) => {
    const line = lineOf(event);
    const back = (event.target as Element).closest("[data-back]");
    if (line === null && !back) return;
    const name = line === null ? null : rows.querySelector(`[data-line="${line}"]`)!.textContent!;
    if (name !== null && state.added.includes(name)) state = { ...state, added: state.added.filter((n) => n !== name) };
    else state = { erased: name, added: [] };
    const at = state.erased === null ? (line ?? 0) : FULL.indexOf(state.erased);
    draw();
    // The button that was pressed is gone; stay on its line.
    (rows.querySelector<HTMLElement>("[data-back]") ?? rows.querySelector<HTMLElement>(`[data-line="${at}"]`))?.focus({ preventScroll: true });
  });
  rows.addEventListener("pointerover", (event) => point(lineOf(event)));
  rows.addEventListener("pointerleave", () => point(null));
  rows.addEventListener("focusin", (event) => point(lineOf(event)));
  rows.addEventListener("focusout", () => point(null));
  word.addEventListener("input", () => {
    if (word.hasAttribute("aria-invalid")) draw();
  });
  part(root, "form").addEventListener("submit", (event) => {
    event.preventDefault();
    write(word.value.trim().toLowerCase());
  });
  enable(root);
  draw();
  return {
    /** "full", or the erased name with the names written in after it: "apple+apricot". */
    apply(to) {
      const [erased, ...added] = to.split("+");
      state = { erased: erased === "full" ? null : erased, added };
      if (added.length) word.value = added.at(-1)!;
      draw();
    },
  };
});
