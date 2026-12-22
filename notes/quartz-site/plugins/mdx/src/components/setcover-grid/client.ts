// Browser side of the set cover grid: cells toggle membership, + and − resize
// the instance, and greedy, its prices and the exact optimum are recomputed
// from the model after every edit.

import { addElement, addSet, decode, removeElement, removeSet, solve, toggle, twoRows, type Instance } from "./model";
import { summary, table } from "./render";
import { frameScheduler, lookup } from "../../shared/dom";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.scg");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const wrap = part("table");
  let inst: Instance = decode(figure.dataset.instance) ?? twoRows(3);
  let focus: [number, number] = [0, 0];
  let refocus: string | null = null;

  const draw = () => {
    const s = solve(inst);
    focus = [Math.min(focus[0], inst.sets.length - 1), Math.min(focus[1], inst.n - 1)];
    // Quartz wraps the build's table in .table-container; keep the same wrapper.
    wrap.innerHTML = `<div class="table-container">${table(inst, s, focus, true)}</div>`;
    part("summary").innerHTML = summary(inst, s);
    if (refocus) {
      const target = refocus === "cell" ? wrap.querySelector<HTMLButtonElement>(`.scg-cell[data-i="${focus[0]}"][data-j="${focus[1]}"]`) : wrap.querySelector<HTMLButtonElement>(`button[name="${refocus}"]`);
      (target && !target.disabled ? target : wrap.querySelector<HTMLButtonElement>(".scg-cell[tabindex='0']"))?.focus();
      refocus = null;
    }
  };
  const sched = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled) return;
    if (b.classList.contains("scg-cell")) {
      focus = [Number(b.dataset.i), Number(b.dataset.j)];
      inst = toggle(inst, focus[0], focus[1]);
      refocus = "cell";
    } else {
      const edit: Record<string, (x: Instance) => Instance> = {
        "add-set": addSet,
        "del-set": removeSet,
        "add-el": addElement,
        "del-el": removeElement,
        clear: (x) => ({ n: x.n, sets: x.sets.map(() => 0) }),
        example: () => twoRows(3),
      };
      if (!edit[b.name]) return;
      inst = edit[b.name](inst);
      if (wrap.contains(b)) refocus = b.name;
    }
    sched.schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest(".scg-cell") as HTMLButtonElement | null;
    if (!b) return;
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const mv = moves[event.key];
    if (!mv) return;
    event.preventDefault();
    const i = Math.max(0, Math.min(inst.sets.length - 1, Number(b.dataset.i) + mv[0]));
    const j = Math.max(0, Math.min(inst.n - 1, Number(b.dataset.j) + mv[1]));
    focus = [i, j];
    for (const c of wrap.querySelectorAll<HTMLButtonElement>(".scg-cell")) c.tabIndex = -1;
    const next = wrap.querySelector<HTMLButtonElement>(`.scg-cell[data-i="${i}"][data-j="${j}"]`)!;
    next.tabIndex = 0;
    next.focus();
  };

  figure.addEventListener("click", onClick);
  wrap.addEventListener("keydown", onKey);
  button("clear").disabled = false;
  button("example").disabled = false;
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    wrap.removeEventListener("keydown", onKey);
    sched.cancel();
  };
}
