// Browser side: drag the line, or the slider that stands for it.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import type { Proto } from "./model.ts";
import { HEIGHT, MAX_WAIT, START, plotHtml, verdict, waitAt } from "./render.ts";

define("call-playout", (root) => {
  let { rtt, wait } = START;
  const slider = root.querySelector<HTMLInputElement>('input[type="range"]')!;
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  const draw = () => {
    for (const proto of ["tcp", "udp"] as Proto[]) {
      part(root, proto).innerHTML = plotHtml(rtt, proto, wait);
      part(root, `${proto}-verdict`).innerHTML = verdict(rtt, proto, wait);
    }
    part(root, "wait").textContent = `${wait} ms`;
    slider.value = String(wait);
    for (const r of radios) r.checked = Number(r.value) === rtt;
  };
  const soon = eachFrame(draw);

  slider.addEventListener("input", () => {
    wait = Number(slider.value);
    soon();
  });
  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.type !== "radio") return;
    rtt = Number(input.value);
    draw();
  });

  for (const proto of ["tcp", "udp"] as Proto[]) {
    const plot = part(root, proto);
    const drag = (event: PointerEvent) => {
      const box = plot.getBoundingClientRect();
      if (!box.height) return;
      wait = Math.max(0, Math.min(MAX_WAIT, waitAt(((event.clientY - box.top) / box.height) * HEIGHT)));
      soon();
    };
    plot.addEventListener("pointerdown", (event) => {
      plot.setPointerCapture(event.pointerId);
      drag(event);
    });
    plot.addEventListener("pointermove", (event) => {
      if (plot.hasPointerCapture(event.pointerId)) drag(event);
    });
  }
  enable(root);
  draw();

  return {
    /** "100 180": round trip and playout delay in ms. */
    apply(state) {
      [rtt, wait] = state.split(" ").map(Number);
      draw();
    },
  };
});
