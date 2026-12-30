import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { STOPS } from "./model.ts";
import { label, rowsHtml, sayHtml } from "./render.ts";

define("eevdf-slice-waits", (root) => {
  const input = part<HTMLInputElement>(root, "stop");
  const time = part<HTMLInputElement>(root, "time");
  const say = part(root, "say");
  const scores = say.dataset.scores!.split(" ").map((s) => {
    const [atOnce, done, ahead] = s.split(",").map(Number);
    return { atOnce, done, ahead };
  });
  const made = new Map<string, string>();
  const draw = () => {
    const i = Number(input.value);
    const key = `${i} ${time.checked}`;
    if (!made.has(key)) made.set(key, rowsHtml(STOPS[i], time.checked));
    part(root, "rows").innerHTML = made.get(key)!;
    part(root, "slice").textContent = label(STOPS[i]);
    input.setAttribute("aria-valuetext", label(STOPS[i]));
    say.innerHTML = sayHtml(i, time.checked, scores[i + (time.checked ? STOPS.length : 0)]);
  };
  enable(root);
  input.addEventListener("input", eachFrame(draw));
  time.addEventListener("change", draw);
  return {
    /** The slice in ms, with "!" if requests are to end on time. */
    apply(state) {
      input.value = String(STOPS.indexOf(Math.round(parseFloat(state) * 1000)));
      time.checked = state.endsWith("!");
      draw();
    },
  };
});
