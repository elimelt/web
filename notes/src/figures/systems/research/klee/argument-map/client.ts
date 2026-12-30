// Browser side: choose a dot, or throw random arguments at the square.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { N, PATHS, chars, pathOf } from "./model.ts";
import { CELL, LEFT, TOP, WINDOW, board, corner, frame, loupe, marksD, reached, readout, start } from "./render.ts";

const THROWS = 1000;

define("argument-map", (root) => {
  let state = start();
  const map = part<HTMLElement>(root, "map");
  const near = part(root, "near");
  const paths = part(root, "paths");
  const code = [...root.querySelectorAll<HTMLElement>(".listing .line")];

  const draw = () => {
    const f = frame(state.at);
    part(root, "frame").setAttribute("x", String(f.x));
    part(root, "frame").setAttribute("y", String(f.y));
    near.innerHTML = loupe(state);
    part(root, "readout").innerHTML = readout(state);
    part(root, "reached").innerHTML = reached(state);
    const focused = document.activeElement?.closest<HTMLButtonElement>(".am-paths button")?.value;
    paths.innerHTML = board(state);
    if (focused) paths.querySelector<HTMLButtonElement>(`button[value="${focused}"]`)?.focus();
    const p = PATHS[pathOf(...state.at)];
    code.forEach((el, i) => {
      el.classList.toggle("lit", p.lines.includes(i + 1));
      el.classList.toggle("am-fault", p.crash === i + 1);
    });
  };
  const soon = eachFrame(draw);
  const choose = (x: number, y: number) => {
    const inside = (c: number) => Math.max(0, Math.min(N - 1, c));
    state.at = [inside(x), inside(y)];
    soon();
  };
  const pick = (s: string) => {
    const [x = 0, y = 0] = chars(s);
    choose(x, y);
  };
  const throwAt = () => {
    for (let i = 0; i < THROWS; i++) {
      const first = Math.floor(Math.random() * N);
      const second = Math.floor(Math.random() * N);
      state.hits[pathOf(first, second)]++;
      state.marks.add(first * N + second);
    }
    state.thrown += THROWS;
    part(root, "marks").setAttribute("d", marksD(state.marks));
    soon();
  };

  // Both drawings keep their shape, so a pointer's place gives the dot.
  const point = (event: PointerEvent) => {
    const box = map.getBoundingClientRect();
    const unit = (N * CELL + LEFT + 2) / box.width;
    choose(Math.floor(((event.clientX - box.left) * unit - LEFT) / CELL), Math.floor(((event.clientY - box.top) * unit - TOP) / CELL));
  };
  map.addEventListener("pointerdown", point);
  map.addEventListener("pointermove", (event) => {
    if (event.buttons === 1 && event.pointerType === "mouse") point(event);
  });
  map.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    choose(state.at[0] + step[0], state.at[1] + step[1]);
  });
  near.addEventListener("click", (event) => {
    const cell = (event.target as Element).closest("rect:not(.am-chosen)");
    if (!cell) return;
    const i = [...near.querySelectorAll("rect:not(.am-chosen)")].indexOf(cell);
    choose(corner(state.at[0]) + (i % WINDOW), corner(state.at[1]) + Math.floor(i / WINDOW));
  });
  paths.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (b) pick(PATHS[Number(b.value)].pick);
  });
  part(root, "throw").addEventListener("click", throwAt);
  enable(root);
  draw();
  return {
    apply(what) {
      if (what === "throw") {
        state = { ...start(), at: state.at };
        throwAt();
      } else pick(what);
    },
    target: () => null,
  };
});
