import { define, enable, part } from "#lib/figure.ts";
import { FIRST, LAST } from "./model.ts";
import { held, say } from "./render.ts";

define("piece-size", (root) => {
  const size = part<HTMLInputElement>(root, "size");
  const plot = part(root, "plot");
  const body = root.querySelector<HTMLElement>(".ps-body")!;
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  let pieces = Number(radios.find((r) => r.checked)!.value);

  const draw = () => {
    const s = say(Number(size.value), pieces);
    body.style.setProperty("--at", s.left);
    body.style.setProperty("--shift", s.shift);
    size.setAttribute("aria-valuetext", s.text);
    for (const k of ["piece", "calls", "time", "memory"] as const) part(root, k).textContent = s[k];
    part(root, "from").textContent = s.from && `, ${s.from}`;
    part(root, "held-name").textContent = held(pieces);
  };

  // The plot can be dragged too.
  const follow = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    const at = FIRST + ((event.clientX - box.left) / box.width) * (LAST - FIRST);
    size.value = String(Math.round(Math.min(LAST, Math.max(FIRST, at))));
    draw();
  };
  plot.addEventListener("pointerdown", (event) => {
    plot.setPointerCapture(event.pointerId);
    follow(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (plot.hasPointerCapture(event.pointerId)) follow(event);
  });

  size.addEventListener("input", draw);
  for (const r of radios)
    r.addEventListener("change", () => {
      pieces = Number(r.value);
      draw();
    });
  enable(root);

  return {
    // "12 20": the size as a power of two, then the number of pieces.
    apply(state) {
      const [step, n] = state.split(" ");
      size.value = step;
      if (n) {
        pieces = Number(n);
        for (const r of radios) r.checked = r.value === n;
      }
      draw();
    },
  };
});
