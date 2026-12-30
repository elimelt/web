import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { END, parse, type Kind } from "./model.ts";
import { barsHtml, endsHtml, plotHtml, sayHtml } from "./render.ts";

define("page-cache-lag", (root) => {
  const time = part<HTMLInputElement>(root, "time");
  const plot = part(root, "plot");
  let kind: Kind = "plain";

  const move = () => {
    const t = Number(time.value);
    plot.style.setProperty("--at", String((100 * t) / END));
    part(root, "bars").innerHTML = barsHtml(kind, t);
    part(root, "say").innerHTML = sayHtml(kind, t);
    time.setAttribute("aria-valuetext", part(root, "say").textContent!);
  };
  const show = (k: Kind) => {
    kind = k;
    root.dataset.run = k;
    part(root, "lines").innerHTML = plotHtml(k);
    part(root, "ends").innerHTML = endsHtml(k);
    for (const el of root.querySelectorAll<HTMLInputElement>('input[type="radio"]')) el.checked = el.value === k;
    move();
  };
  const soon = eachFrame(move);
  time.addEventListener("input", soon);
  root.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.type === "radio") show(el.value as Kind);
  });
  // The plot itself can be dragged as well.
  plot.addEventListener("pointerdown", (e) => {
    const to = (x: number) => {
      const r = plot.getBoundingClientRect();
      time.value = String(Math.min(END, Math.max(0, ((x - r.left) / r.width) * END)));
      soon();
    };
    to(e.clientX);
    if (e.pointerType === "touch") return;
    plot.setPointerCapture(e.pointerId);
    const drag = (m: PointerEvent) => to(m.clientX);
    plot.addEventListener("pointermove", drag);
    const stop = () => plot.removeEventListener("pointermove", drag);
    plot.addEventListener("pointerup", stop, { once: true });
    plot.addEventListener("pointercancel", stop, { once: true });
  });
  enable(root);
  return {
    apply(state) {
      const s = parse(state);
      time.value = String(s.t);
      show(s.kind);
    },
  };
});
