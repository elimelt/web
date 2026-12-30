// Browser side: a click or Enter turns a pair round, both tables are solved again, and
// the line below tells what each says about the pair last pointed at.

import { define, enable, part } from "#lib/figure.ts";
import { KINDS, MOST, N, START, UNSEEN, same, solve } from "./model.ts";
import type { Cell } from "./model.ts";
import { about, cellHtml, full, leftFoot, num, rightFoot } from "./render.ts";

const parse = (s: string): Cell => s.split("-").map(Number) as Cell;

define("wide-deep-exception", (root) => {
  const left = part(root, "left");
  const right = part(root, "right");
  const line = part(root, "about");
  const sizes = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  let exceptions: Cell[] = [START];
  let size = 2;
  let current: Cell = START;
  let outcome = solve(exceptions, size);

  const cells = (side: HTMLElement) => [...side.querySelectorAll<HTMLElement>("[data-cell]")];
  const tell = (cell: Cell) => {
    line.innerHTML = about(outcome, exceptions, cell);
    for (const el of root.querySelectorAll("[data-cell]")) el.classList.toggle("we-at", el.getAttribute("data-cell") === cell.join("-"));
  };

  const draw = () => {
    outcome = solve(exceptions, size);
    for (const [side, scores] of [[left, outcome.embeddings], [right, outcome.crosses]] as const) {
      for (const el of cells(side)) el.innerHTML = cellHtml(scores, exceptions, parse(el.dataset.cell!));
    }
    for (const el of cells(left)) {
      const cell = parse(el.dataset.cell!);
      const [r, c] = cell;
      const unseen = same(cell, UNSEEN);
      el.setAttribute("aria-pressed", `${exceptions.some((e) => same(e, cell))}`);
      el.setAttribute("aria-label", `Has ${KINDS[r]}, shown ${KINDS[c]}: ${unseen ? "never shown" : `data ${num(outcome.data[r][c])}`}, embeddings ${num(outcome.embeddings.scores[r][c])}`);
      el.setAttribute("tabindex", same(cell, current) ? "0" : "-1");
    }
    part(root, "left-foot").innerHTML = leftFoot(outcome);
    part(root, "right-foot").innerHTML = rightFoot(outcome);
    for (const input of sizes) input.checked = Number(input.value) === size;
    tell(current);
  };

  const press = (cell: Cell) => {
    current = cell;
    const held = exceptions.some((e) => same(e, cell));
    const refused = !held && !same(cell, UNSEEN) && exceptions.length >= MOST;
    if (held) exceptions = exceptions.filter((e) => !same(e, cell));
    else if (!refused && !same(cell, UNSEEN)) exceptions = [...exceptions, cell];
    draw();
    if (refused) line.textContent = full;
  };

  const at = (event: Event): Cell | undefined => {
    const el = (event.target as Element).closest<HTMLElement>("[data-cell]");
    return el ? parse(el.dataset.cell!) : undefined;
  };

  enable(root);
  root.classList.add("we-live");
  for (const el of cells(left)) el.setAttribute("role", "button");
  for (const side of [left, right]) {
    side.addEventListener("click", (event) => {
      const cell = at(event);
      if (cell) press(cell);
    });
    side.addEventListener("pointerover", (event) => {
      const cell = at(event);
      if (cell && (event as PointerEvent).pointerType === "mouse") tell(cell);
    });
    side.addEventListener("pointerleave", () => tell(current));
  }
  left.addEventListener("keydown", (event) => {
    const cell = at(event);
    if (!cell) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      press(cell);
      return;
    }
    const step = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, number[]>)[event.key];
    if (!step) return;
    event.preventDefault();
    const clamp = (x: number) => Math.max(0, Math.min(N - 1, x));
    current = [clamp(cell[0] + step[0]), clamp(cell[1] + step[1])];
    for (const el of cells(left)) {
      const here = same(parse(el.dataset.cell!), current);
      el.setAttribute("tabindex", here ? "0" : "-1");
      if (here) el.focus();
    }
    tell(current);
  });
  for (const input of sizes) {
    input.addEventListener("change", () => {
      size = Number(input.value);
      draw();
    });
  }
  draw();
  return {
    target: () => part(root, "tables"),
    /** "3 6-2 1-5": numbers in each embedding, the exceptions, and "@r-c" for the pair to tell about. */
    apply(state) {
      const words = state.split(" ");
      const told = words.find((w) => w.startsWith("@"));
      size = Number(words[0]);
      exceptions = words.slice(1).filter((w) => !w.startsWith("@")).map(parse);
      current = told ? parse(told.slice(1)) : (exceptions.at(-1) ?? START);
      draw();
    },
  };
});
