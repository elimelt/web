import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { FRAMES } from "../lost/plot.ts";
import { worst } from "./model.ts";
import { START, type State, TERMS, X_MAX, parts } from "./render.ts";

define("numa-patience", (root) => {
  const s: State = { ...START };
  const axis = part<HTMLInputElement>(root, "wait");
  const chart = part(root, "chart");
  const draw = eachFrame(() => {
    const p = parts(s);
    for (const name of ["chart", "say", "ratio"]) part(root, name).innerHTML = p[name];
    axis.setAttribute("aria-valuetext", `${s.wait} seconds`);
  });
  const set = (wait: number, byHand = true) => {
    s.wait = wait;
    if (byHand) s.low = Math.min(s.low, worst(TERMS, wait));
    axis.value = `${wait}`;
    draw();
  };
  axis.addEventListener("input", () => set(+axis.value));
  const pull = (event: PointerEvent) => {
    if (!(event.buttons & 1)) return;
    const box = chart.getBoundingClientRect();
    if (!box.width) return;
    const f = [...chart.querySelectorAll("svg")].findIndex((v) => v.getBoundingClientRect().width > 0) === 1 ? FRAMES.narrow : FRAMES.wide;
    const x = ((event.clientX - box.left) / box.width) * f.w;
    set(Math.round(Math.max(0, Math.min(1, (x - f.left) / (f.w - f.left - f.right))) * X_MAX));
  };
  chart.addEventListener("pointerdown", (event) => {
    chart.setPointerCapture(event.pointerId);
    pull(event);
  });
  chart.addEventListener("pointermove", pull);
  enable(root);
  return {
    /** A number of seconds, or "linux" to mark when it moves the pages. */
    apply(state) {
      s.linux = state === "linux";
      if (s.linux) set(6, false);
      else set(+state);
    },
  };
});
