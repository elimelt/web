import { define, enable, part } from "#lib/figure.ts";
import { rows, waitText, WAITS } from "./model.ts";
import { path, sentHtml } from "./render.ts";

define("log-wait", (root) => {
  const input = part<HTMLInputElement>(root, "wait");
  const draw = () => {
    const step = Number(input.value);
    part(root, "say").textContent = waitText(step);
    input.setAttribute("aria-valuetext", waitText(step));
    for (const r of rows(step)) {
      const el = root.querySelector(`[data-log="${r.key}"]`)!;
      el.querySelector(".lw-sent")!.innerHTML = sentHtml(r);
      el.querySelector(".lw-bars")!.setAttribute("d", path(r));
    }
  };
  input.addEventListener("input", draw);
  enable(root);
  draw();
  return {
    apply: (state) => {
      const at = WAITS.indexOf(Number(state));
      input.value = String(at < 0 ? WAITS.length - 1 : at);
      draw();
    },
  };
});
