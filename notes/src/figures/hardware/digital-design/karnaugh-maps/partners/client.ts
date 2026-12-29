import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { under } from "../plane.ts";
import { START, cellsHtml, labelsHtml, lineHtml, type State } from "./render.ts";

define("karnaugh-partners", (root) => {
  const plane = part(root, "plane");
  const orders = [...root.querySelectorAll<HTMLButtonElement>('button[name="order"]')];
  let s: State = { ...START };
  const draw = eachFrame(() => {
    part(root, "cells").innerHTML = cellsHtml(s);
    part(root, "labels").innerHTML = labelsHtml(s);
    part(root, "line").innerHTML = lineHtml(s);
    for (const b of orders) b.setAttribute("aria-pressed", String((b.value === "gray") === s.gray));
  });
  const pick = (r: number, c: number) => {
    s = { ...s, r: (r + 4) % 4, c: (c + 4) % 4 };
    draw();
  };
  plane.addEventListener("click", (e) => {
    const { r, c } = under(e.clientX, e.clientY, plane.getBoundingClientRect());
    pick(r, c);
  });
  const STEPS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  plane.addEventListener("keydown", (e) => {
    const step = STEPS[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    pick(s.r + step[0], s.c + step[1]);
  });
  for (const b of orders) {
    b.addEventListener("click", () => {
      s.gray = b.value === "gray";
      draw();
    });
  }
  enable(root);
  return {
    /** "gray 0 0" or "counting 1 1": an order, then a row and a column. */
    apply: (what) => {
      const [order, r, c] = what.split(" ");
      s = { gray: order === "gray", r: Number(r), c: Number(c) };
      draw();
    },
  };
});
