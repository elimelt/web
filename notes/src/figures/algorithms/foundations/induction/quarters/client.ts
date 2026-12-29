// Browser side: the piece and the missing square are dragged or moved with the
// arrow keys. Once the piece works it follows the missing square, until the
// reader moves the piece away.

import { define, part } from "#lib/figure.ts";
import { SIZE, across, judge, placeHole, placePiece, turn } from "./model.ts";
import { START, html, type State } from "./render.ts";

type Grip = "piece" | "hole";

define("induction-quarters", (root) => {
  const board = part(root, "board");
  let state: State = START;
  let held: { grip: Grip; dr: number; dc: number; x: number; y: number; moved: boolean } | null = null;

  const draw = () => {
    const h = html(state, true);
    const focus = (document.activeElement as Element | null)?.closest?.("[data-move]");
    const had = focus && root.contains(focus) ? focus.getAttribute("data-move") : null;
    for (const name of ["top", "board", "bottom"] as const) part(root, name).innerHTML = h[name];
    const word = part(root, "word");
    if (word.textContent !== h.word) word.textContent = h.word;
    if (had) board.querySelector<SVGGElement>(`[data-move="${had}"]`)?.focus({ preventScroll: true });
  };

  const setHole = (row: number, col: number) => {
    const follows = judge(state.hole, state.piece).works;
    const hole = placeHole(row, col);
    state = { hole, piece: follows ? across(hole) : state.piece };
  };
  const setPiece = (row: number, col: number) => {
    state = { ...state, piece: placePiece(state.piece, row, col) };
  };
  const where = (grip: Grip) => (grip === "hole" ? { row: state.hole[0], col: state.hole[1] } : state.piece);
  const setTo = (grip: Grip, row: number, col: number) => (grip === "hole" ? setHole(row, col) : setPiece(row, col));

  /** Pointer position in squares, with fractions. */
  const square = (event: PointerEvent) => {
    const r = board.querySelector("svg")!.getBoundingClientRect();
    return { row: ((event.clientY - r.top) / r.height) * SIZE, col: ((event.clientX - r.left) / r.width) * SIZE };
  };

  board.addEventListener("pointerdown", (event) => {
    const el = (event.target as Element).closest<SVGGElement>("[data-move]");
    if (!el || event.button) return;
    event.preventDefault();
    const grip = el.dataset.move as Grip;
    const p = square(event);
    held = { grip, dr: p.row - where(grip).row, dc: p.col - where(grip).col, x: event.clientX, y: event.clientY, moved: false };
    // The board outlives each redraw, so it takes the pointer.
    board.setPointerCapture(event.pointerId);
    board.classList.add("iq-held");
    el.focus({ preventScroll: true });
  });
  board.addEventListener("pointermove", (event) => {
    if (!held) return;
    if (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < 6) return;
    held.moved = true;
    const p = square(event);
    const before = state;
    setTo(held.grip, Math.round(p.row - held.dr), Math.round(p.col - held.dc));
    if (JSON.stringify(before) !== JSON.stringify(state)) draw();
  });
  const drop = (event: PointerEvent) => {
    if (!held) return;
    if (event.type === "pointerup" && held.grip === "piece" && !held.moved) {
      state = { ...state, piece: turn(state.piece) };
      draw();
    }
    held = null;
    board.classList.remove("iq-held");
  };
  board.addEventListener("pointerup", drop);
  board.addEventListener("pointercancel", drop);

  board.addEventListener("keydown", (event) => {
    const grip = (event.target as Element).closest<SVGGElement>("[data-move]")?.dataset.move as Grip | undefined;
    if (!grip) return;
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
    const { row, col } = where(grip);
    if (step) setTo(grip, row + step[0], col + step[1]);
    else if (grip === "piece" && (event.key === "Enter" || event.key === " ")) state = { ...state, piece: turn(state.piece) };
    else return;
    event.preventDefault();
    draw();
  });

  draw();
  return {
    /** "solve" keeps the missing square; "3,3" moves it there. Both put the piece where it works. */
    apply(to) {
      const hole = to === "solve" ? state.hole : placeHole(Number(to.split(",")[0]), Number(to.split(",")[1]));
      state = { hole, piece: across(hole) };
      draw();
    },
  };
});
