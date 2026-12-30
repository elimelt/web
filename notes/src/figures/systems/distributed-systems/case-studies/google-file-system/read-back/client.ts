import { define, enable, part } from "#lib/figure.ts";
import { appendAll, LINES, parse, START, type Fault, type Line } from "./model.ts";
import { cellName, fileHtml, outputHtml } from "./render.ts";

define("gfs-read-back", (root) => {
  const file = part(root, "file");
  const output = part(root, "output");
  const box = (name: string) => part<HTMLInputElement>(root, name);
  let faults: Fault[] = [...START];
  let focus: Fault = START[0];

  const cell = ([r, at]: Fault) => file.querySelector<HTMLElement>(`[data-r="${r}"][data-at="${at}"]`);
  const draw = (hold = false) => {
    const run = appendAll(faults, box("retry").checked);
    file.innerHTML = fileHtml(run, faults);
    output.innerHTML = outputHtml(run, new Set(LINES.filter((l) => box(l).checked)));
    for (const c of file.querySelectorAll<HTMLElement>(".rb-cell")) c.setAttribute("aria-label", cellName(run, faults, Number(c.dataset.r), Number(c.dataset.at)));
    if (!cell(focus)) focus = [focus[0], 0];
    cell(focus)!.tabIndex = 0;
    if (hold) cell(focus)!.focus({ preventScroll: true });
  };
  const toggle = () => {
    const [r, at] = focus;
    const rest = faults.filter(([q, o]) => q !== r || o !== at);
    faults = rest.length < faults.length ? rest : [...rest, [r, at]];
    draw(true);
  };
  file.addEventListener("click", (event) => {
    const c = (event.target as Element).closest<HTMLElement>(".rb-cell");
    if (!c) return;
    const [r, at] = [Number(c.dataset.r), Number(c.dataset.at)];
    // A finger covers two or three bytes, so it may take a mark away from the byte beside it.
    const near = (event as PointerEvent).pointerType === "touch" && !faults.some(([q, o]) => q === r && o === at) && faults.find(([q, o]) => q === r && Math.abs(o - at) === 1);
    focus = near || [r, at];
    toggle();
  });
  const MOVES: Record<string, Fault> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  file.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle();
      return;
    }
    const move = MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    const to: Fault = [focus[0] + move[0], focus[1] + move[1]];
    const next = cell(to);
    if (!next) return;
    cell(focus)!.tabIndex = -1;
    focus = to;
    next.tabIndex = 0;
    next.focus();
  });
  for (const name of [...LINES, "retry"]) box(name).addEventListener("change", () => draw());
  enable(root);
  root.classList.add("rb-live");
  draw();
  return {
    apply(state) {
      const to = parse(state);
      faults = [...to.faults];
      for (const l of LINES as readonly Line[]) box(l).checked = to.on.has(l);
      box("retry").checked = to.retry;
      draw();
    },
    // A writer that gives up changes the file; the other phrases only change the program.
    target: () => (box("retry").checked ? root.querySelector(".rb-two") : file),
  };
});
