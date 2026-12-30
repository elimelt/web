import { define, enable, part } from "#lib/figure.ts";
import { answer, linesHtml, place } from "./render.ts";

define("fs-counters", (root) => {
  const start = part<HTMLInputElement>(root, "start");
  const mark = part(root, "mark");
  const radios = [...root.querySelectorAll<HTMLInputElement>('[name="stride"]')];

  const draw = () => {
    const stride = Number(radios.find((r) => r.checked)!.value);
    const at = Number(start.value);
    const a = answer(stride, at);
    part(root, "lines").innerHTML = linesHtml(stride, at);
    part(root, "startAt").textContent = String(at);
    part(root, "say").innerHTML = a.text;
    mark.hidden = a.mark === null;
    if (a.mark !== null) mark.style.left = place(a.mark);
  };

  enable(root);
  draw();
  for (const el of [...radios, start]) el.addEventListener("input", draw);

  return {
    /** "8", or "8 48" with the start of the array. */
    apply(state) {
      const [s, at = "0"] = state.split(" ");
      radios.forEach((r) => (r.checked = r.value === s));
      start.value = at;
      draw();
    },
    target: () => part(root, "lines"),
  };
});
