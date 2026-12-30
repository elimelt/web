import { define, enable, part } from "#lib/figure.ts";
import { CHOICES, type Jam, type Line } from "../machine/model.ts";
import { runSum } from "../machine/sum.ts";
import { START, board, cells, regs, result, span, stepLine } from "./render.ts";
import { schematic } from "./schematic.ts";
import { whereItBites } from "./view.ts";

define("jammed-datapath", (root) => {
  const slider = part<HTMLInputElement>(root, "step");
  const prev = part<HTMLButtonElement>(root, "prev");
  const next = part<HTMLButtonElement>(root, "next");
  let run = runSum(START);
  let k = whereItBites(run, 0);

  const draw = () => {
    const held = document.activeElement?.closest<HTMLElement>("[data-line]");
    const focus = held && root.contains(held) ? `[data-line="${held.dataset.line}"][data-at="${held.dataset.at}"]` : null;
    part(root, "result").innerHTML = result(run);
    part(root, "cells").innerHTML = cells(run, k);
    part(root, "line").innerHTML = stepLine(run, k);
    part(root, "machine").innerHTML = schematic(run.cycles[k], run.jam, k);
    part(root, "board").innerHTML = board(run, k, true);
    part(root, "regs").innerHTML = regs(run, k);
    slider.max = String(run.cycles.length);
    slider.value = String(k + 1);
    slider.style.width = span(run);
    prev.disabled = k === 0;
    next.disabled = k === run.cycles.length - 1;
    if (focus) root.querySelector<HTMLElement>(focus)?.focus();
  };
  const go = (to: number) => {
    k = Math.max(0, Math.min(run.cycles.length - 1, to));
    draw();
  };
  const jam = (to: Jam) => {
    run = runSum(to);
    go(whereItBites(run, k));
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-line]");
    if (!b) return;
    const line = b.dataset.line as Line;
    const at = CHOICES[line].find((v) => String(v) === b.dataset.at)!;
    jam(run.jam?.line === line && run.jam.at === at ? null : { line, at });
  });
  prev.addEventListener("click", () => go(k - 1));
  next.addEventListener("click", () => go(k + 1));
  slider.addEventListener("input", () => go(Number(slider.value) - 1));
  enable(root);
  draw();
  return {
    // "WBSel=ALU", or "WBSel=ALU@5" to stop at step 5; "" frees every line.
    apply(state) {
      const [what, step] = state.split("@");
      const [line, value] = what.split("=") as [Line, string];
      jam(value === undefined ? null : { line, at: CHOICES[line].find((v) => String(v) === value)! });
      if (step) go(Number(step) - 1);
    },
  };
});
