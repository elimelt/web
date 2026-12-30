// Browser side: drag or key the top of a column, press a weight.

import { define, enable, part } from "#lib/figure.ts";
import { MOST_WEIGHT, OPENING, share } from "./model.ts";
import { columnStyle, levelLabel, pct } from "./render.ts";

define("share-water", (root) => {
  let tasks = OPENING.map((t) => ({ ...t }));
  const columns = [...root.querySelectorAll<HTMLElement>(".sw-column")];
  const handles = columns.map((c) => c.querySelector<HTMLElement>(".sw-handle")!);
  const buttons = columns.map((c) => c.querySelector<HTMLButtonElement>("[data-weight]")!);

  const draw = () => {
    const { gets, level } = share(tasks);
    tasks.forEach((t, i) => {
      columns[i].setAttribute("style", columnStyle(t, gets[i]));
      columns[i].querySelector("[data-asks]")!.textContent = pct(t.wants);
      columns[i].querySelector("[data-gets]")!.textContent = pct(gets[i]);
      buttons[i].textContent = `×${t.weight}`;
      buttons[i].setAttribute("aria-label", `Weight of the ${t.name}: ${t.weight}`);
      handles[i].setAttribute("aria-valuenow", String(t.wants));
      handles[i].setAttribute("aria-valuetext", `${t.wants}% of the processor, gets ${pct(gets[i])}`);
    });
    part(root, "level").style.setProperty("--level", String(Math.min(level, 100)));
    part(root, "level").classList.toggle("sw-none", level === Infinity);
    part(root, "level-label").textContent = levelLabel(level);
  };
  const ask = (i: number, wants: number) => {
    tasks[i].wants = Math.max(0, Math.min(100, Math.round(wants)));
    draw();
  };

  columns.forEach((column, i) => {
    const handle = handles[i];
    const tank = column.querySelector<HTMLElement>(".sw-tank")!;
    let held = false;
    const follow = (event: PointerEvent) => {
      const box = tank.getBoundingClientRect();
      if (box.height) ask(i, ((box.bottom - event.clientY) / box.height) * 100 * tasks[i].weight);
    };
    handle.tabIndex = 0;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      held = true;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => held && follow(event));
    for (const end of ["pointerup", "pointercancel"] as const) handle.addEventListener(end, () => (held = false));
    handle.addEventListener("keydown", (event) => {
      const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
      if (!step) return;
      event.preventDefault();
      ask(i, tasks[i].wants + step);
    });
    buttons[i].addEventListener("click", () => {
      tasks[i].weight = (tasks[i].weight % MOST_WEIGHT) + 1;
      draw();
    });
  });
  enable(root);
  return {
    /** "10,40,100/1,1,2": what each asks for, then the weights. */
    apply(state) {
      const [wants, weights] = state.split("/").map((s) => s.split(",").map(Number));
      tasks = OPENING.map((t, i) => ({ ...t, wants: wants[i], weight: weights[i] }));
      draw();
    },
  };
});
