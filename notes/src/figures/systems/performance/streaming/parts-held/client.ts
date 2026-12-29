import { define, enable, part } from "#lib/figure.ts";
import { MOST } from "./model.ts";
import { curve, kind, say } from "./render.ts";

define("parts-held", (root) => {
  const held = part<HTMLInputElement>(root, "n");
  const plot = part(root, "plot");
  const body = root.querySelector<HTMLElement>(".ph-body")!;
  const cells = [...part(root, "parts").children];
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const net = () => radios.find((r) => r.checked)!.value;

  const draw = () => {
    const n = Number(held.value);
    const s = say(n, net());
    body.style.setProperty("--at", s.left);
    body.style.setProperty("--up", s.up);
    held.setAttribute("aria-valuetext", s.text);
    part(root, "curve").setAttribute("points", curve(net()));
    cells.forEach((c, i) => (c.className = kind(i + 1, n, s.enough)));
    for (const k of ["held", "rate", "seconds", "waiting"] as const) part(root, k).textContent = s[k];
  };

  // The plot can be dragged too.
  const follow = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    const at = 1 + ((event.clientX - box.left) / box.width) * (MOST - 1);
    held.value = String(Math.round(Math.min(MOST, Math.max(1, at))));
    draw();
  };
  plot.addEventListener("pointerdown", (event) => {
    plot.setPointerCapture(event.pointerId);
    follow(event);
  });
  plot.addEventListener("pointermove", (event) => {
    if (plot.hasPointerCapture(event.pointerId)) follow(event);
  });
  held.addEventListener("input", draw);
  for (const r of radios) r.addEventListener("change", draw);
  enable(root);

  return {
    // "50 far": parts held, then the network.
    apply(state) {
      const [n, key] = state.split(" ");
      held.value = n;
      if (key) for (const r of radios) r.checked = r.value === key;
      draw();
    },
  };
});
