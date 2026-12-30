// Browser side: the clock edge, going back to a cycle, and, where code stands
// beside the chart, the lines that belong to a box.

import { define, part } from "#lib/figure.ts";
import { LINES, linesOf, run, type Cycle, type Inputs } from "./model.ts";
import { buttonHtml, chartOf, chartSvg, describe, historyHtml } from "./render.ts";

define("asm-chart", (root) => {
  let which = root.dataset.chart!;
  let at = Number(root.dataset.at);
  let inputs: Inputs = root.dataset.xy ? { x: Number(root.dataset.xy.split(" ")[0]), y: Number(root.dataset.xy.split(" ")[1]) } : {};
  let cycles: Cycle[] = run(chartOf(which), inputs);
  const tick = part<HTMLButtonElement>(root, "tick");
  const code = [...root.querySelectorAll<HTMLElement>(".line")];
  const first = Number(root.dataset.from);

  const light = (lines: number[]) => code.forEach((l, i) => l.classList.toggle("lit", lines.includes(i + first)));
  const draw = (ticked = false) => {
    const c = chartOf(which);
    part(root, "chart").innerHTML = chartSvg(c, cycles[at], which);
    const history = part(root, "history");
    history.innerHTML = historyHtml(c, cycles, at);
    history.querySelectorAll("button").forEach((b) => (b.disabled = false));
    history.classList.toggle("as-ticked", ticked);
    part(root, "say").textContent = describe(cycles, at);
    tick.innerHTML = buttonHtml(at === cycles.length - 1);
    light(linesOfNow());
  };
  const linesOfNow = () => (code.length ? linesOf(cycles[at]) : []);

  tick.disabled = false;
  draw();
  tick.addEventListener("click", () => {
    at = at === cycles.length - 1 ? 0 : at + 1;
    draw(true);
  });
  part(root, "history").addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-cycle]");
    if (!b) return;
    at = Number(b.dataset.cycle);
    draw();
    root.querySelector<HTMLElement>(`[data-cycle="${at}"]`)?.focus();
  });
  if (code.length) {
    const chart = part(root, "chart");
    chart.addEventListener("pointerover", (event) => {
      const id = (event.target as Element).closest<HTMLElement>("[data-box]")?.dataset.box;
      light(id ? LINES[id] : linesOfNow());
    });
    chart.addEventListener("pointerleave", () => light(linesOfNow()));
  }
  return {
    /** "next@2" for a counter at a cycle, "21 35@0" for a pair of the GCD chart. */
    apply(state) {
      const [what, when] = state.split("@");
      if (/^\d/.test(what)) {
        const [x, y] = what.split(" ").map(Number);
        inputs = { x, y };
      } else which = what;
      cycles = run(chartOf(which), inputs);
      at = Math.min(Number(when), cycles.length - 1);
      draw();
    },
  };
});
