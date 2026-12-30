// Browser side: choose a load, or a number for each condition.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { COLUMNS, ROWS, find, parse, step } from "./model.ts";
import { bars, readout, span, start, verdict } from "./render.ts";

define("forward-atlas", (root) => {
  const state = start();
  const field = part(root, "field");
  const pick = part(root, "pick");
  const plots = [...root.querySelectorAll<HTMLElement>(".fa-plot")];
  const buttons = [...root.querySelectorAll<HTMLButtonElement>(".fa-clauses button")];

  const choose = eachFrame(() => {
    const row = ROWS.findIndex((r) => r.s === state.at.s && r.l === state.at.l);
    if (pick.parentElement !== plots[row]) plots[row].append(pick);
    pick.style.cssText = span(state.at);
    part(root, "readout").innerHTML = readout(state);
  });
  const blame = () => {
    plots.forEach((p, i) => { p.firstElementChild!.innerHTML = bars(ROWS[i], state.on); });
    for (const b of buttons) b.setAttribute("aria-pressed", String(state.on.get(b.name) === Number(b.value)));
    part(root, "verdict").innerHTML = verdict(state);
  };

  const point = (event: PointerEvent) => {
    if ((event.target as Element).closest(".fa-corner")) return;
    let i = plots.findIndex((p) => event.clientY < p.getBoundingClientRect().bottom);
    if (i < 0) i = plots.length - 1;
    const box = plots[i].getBoundingClientRect();
    if (event.clientY < plots[0].getBoundingClientRect().top || event.clientX < box.left) return;
    const { cells } = ROWS[i];
    const d = Math.floor(((event.clientX - box.left) / box.width) * COLUMNS);
    if (d > ROWS[i].s) return;
    state.at = cells[Math.min(cells.length - 1, d)];
    choose();
  };
  field.addEventListener("pointerdown", point);
  field.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" || event.buttons === 1) point(event);
  });
  field.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!by) return;
    event.preventDefault();
    state.at = step(state.at, by[0], by[1]);
    choose();
  });
  root.querySelector(".fa-clauses")!.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    // Pressing the chosen number again takes the condition away.
    if (state.on.get(b.name) === Number(b.value)) state.on.delete(b.name);
    else state.on.set(b.name, Number(b.value));
    blame();
  });
  enable(root);

  return {
    /** "64 8 40" chooses a load, "if cross 8 end 32" sets exactly those conditions. */
    apply(what) {
      const [first, ...rest] = what.split(" ");
      if (first === "if") {
        state.on = parse(rest.join(" "));
        blame();
      } else {
        const cell = find(Number(first), Number(rest[0]), Number(rest[1]));
        if (cell) state.at = cell;
        choose();
      }
    },
    target: () => null,
  };
});
