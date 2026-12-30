import { define, eachFrame, part } from "#lib/figure.ts";
import { STATES } from "./model.ts";
import { UNIT, X0, place, plot, readout, stack } from "./render.ts";

define("queue-found", (root) => {
  const svg = part(root, "svg") as unknown as SVGSVGElement;
  const handles = [...root.querySelectorAll<SVGGElement>("[data-job]")];
  let times = [...STATES.random];
  let held = -1;

  const draw = eachFrame(() => {
    part(root, "plot").innerHTML = plot(times);
    part(root, "read").innerHTML = readout(times);
    const rows = stack(times);
    handles.forEach((h, i) => {
      h.setAttribute("transform", place(times[i], rows[i]));
      h.setAttribute("aria-valuenow", times[i].toFixed(2));
      h.setAttribute("aria-valuetext", `${times[i].toFixed(2)} seconds`);
    });
  });
  const set = (i: number, t: number) => {
    times[i] = Math.min(9.95, Math.max(0, Math.round(t * 20) / 20));
    draw();
  };

  svg.addEventListener("pointerdown", (event) => {
    const job = (event.target as Element).closest<SVGGElement>("[data-job]");
    if (!job || event.button) return;
    event.preventDefault();
    held = Number(job.dataset.job);
    job.focus({ preventScroll: true });
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    const box = svg.getBoundingClientRect();
    if (box.width) set(held, (((event.clientX - box.left) / box.width) * 360 - X0) / UNIT);
  });
  for (const end of ["pointerup", "pointercancel"] as const) svg.addEventListener(end, () => void (held = -1));
  svg.addEventListener("keydown", (event) => {
    const job = (event.target as Element).closest<SVGGElement>("[data-job]");
    const step = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1 }[event.key];
    if (!job || !step) return;
    event.preventDefault();
    set(Number(job.dataset.job), times[Number(job.dataset.job)] + step);
  });
  return {
    apply(state) {
      times = [...(STATES[state] ?? STATES.random)];
      draw();
    },
  };
});
