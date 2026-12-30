import { define, eachFrame, part } from "#lib/figure.ts";
import { STATES, resize } from "./model.ts";
import { BASE, UNIT, plot, readout, spot } from "./render.ts";

define("queue-rests", (root) => {
  const svg = part(root, "svg") as unknown as SVGSVGElement;
  const handles = [...root.querySelectorAll<SVGGElement>("[data-job]")];
  let sizes = [...STATES.mixed];
  let from = sizes;
  let held = -1;

  const draw = eachFrame(() => {
    part(root, "plot").innerHTML = plot(sizes);
    part(root, "read").innerHTML = readout(sizes);
    handles.forEach((h, i) => {
      h.setAttribute("transform", spot(sizes, i));
      h.setAttribute("aria-valuenow", sizes[i].toFixed(1));
      h.setAttribute("aria-valuetext", `${sizes[i].toFixed(1)} seconds`);
    });
  });

  svg.addEventListener("pointerdown", (event) => {
    const top = (event.target as Element).closest<SVGGElement>("[data-job]");
    if (!top || event.button) return;
    event.preventDefault();
    held = Number(top.dataset.job);
    from = sizes;
    top.focus({ preventScroll: true });
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", (event) => {
    if (held < 0) return;
    const box = svg.getBoundingClientRect();
    if (!box.width) return;
    // From the sizes at the start of the drag, so going back restores them.
    sizes = resize(from, held, (BASE - ((event.clientY - box.top) / box.width) * 360) / UNIT);
    draw();
  });
  for (const end of ["pointerup", "pointercancel"] as const) svg.addEventListener(end, () => void (held = -1));
  svg.addEventListener("keydown", (event) => {
    const top = (event.target as Element).closest<SVGGElement>("[data-job]");
    const step = { ArrowLeft: -0.25, ArrowDown: -0.25, ArrowRight: 0.25, ArrowUp: 0.25 }[event.key];
    if (!top || !step) return;
    event.preventDefault();
    const i = Number(top.dataset.job);
    sizes = resize(sizes, i, sizes[i] + step);
    draw();
  });
  return {
    apply(state) {
      sizes = [...(STATES[state] ?? STATES.mixed)];
      draw();
    },
  };
});
