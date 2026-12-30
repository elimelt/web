// Browser side: choose a protocol, then point at a cut or walk there with the
// arrow keys to read what each side knew.

import { define, part } from "#lib/figure.ts";
import { SIDES, moments, type Moment, type Proto } from "./model.ts";
import { FIRST, detailHtml, gridHtml, tallyHtml } from "./render.ts";

define("commit-cuts", (root) => {
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const grid = part(root, "grid");
  const known = new Map<Proto, Moment[]>();
  let pick = { ...FIRST };

  const all = () => {
    if (!known.has(pick.proto)) known.set(pick.proto, moments(pick.proto));
    return known.get(pick.proto)!;
  };
  const cell = () => grid.querySelector<HTMLElement>(`[data-at="${pick.column} ${pick.row}"]`)!;
  const drawAll = () => {
    for (const r of radios) r.checked = r.value === pick.proto;
    pick.column = Math.min(pick.column, all().length - 1);
    grid.innerHTML = gridHtml(pick, all(), true);
    part(root, "tally").innerHTML = tallyHtml(all());
    part(root, "detail").innerHTML = detailHtml(pick, all());
  };
  const choose = (column: number, row: number) => {
    const old = cell();
    old.setAttribute("aria-pressed", "false");
    old.tabIndex = -1;
    pick = { ...pick, column, row };
    cell().setAttribute("aria-pressed", "true");
    cell().tabIndex = 0;
    part(root, "detail").innerHTML = detailHtml(pick, all());
  };

  for (const r of radios) {
    r.disabled = false;
    r.addEventListener("change", () => {
      pick.proto = r.value as Proto;
      drawAll();
    });
  }
  grid.addEventListener("click", (event) => {
    const at = (event.target as Element).closest<HTMLElement>("[data-at]")?.dataset.at;
    if (at) choose(...(at.split(" ").map(Number) as [number, number]));
  });
  grid.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    const clamp = (n: number, end: number) => Math.max(0, Math.min(end, n));
    choose(clamp(pick.column + step[0], all().length - 1), clamp(pick.row + step[1], SIDES.length - 1));
    cell().focus();
  });
  drawAll();
  return {
    /** "3pc 6 KA": the protocol, how many messages have arrived, K's side. */
    apply(state) {
      const [proto, column, side] = state.split(" ");
      pick = { proto: proto as Proto, column: Number(column), row: SIDES.indexOf(side) };
      drawAll();
    },
  };
});
