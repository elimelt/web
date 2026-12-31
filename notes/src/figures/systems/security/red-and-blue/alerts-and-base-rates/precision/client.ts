import { define, enable, part } from "#lib/figure.ts";
import { CASES, START, parse, same, type Rates } from "./model.ts";
import { SLIDERS, fromSlider, linesHtml, pointHtml, sourceText, sumHtml, toSlider } from "./render.ts";

define("rb-precision", (root) => {
  let now: Rates = { ...START };
  const cases = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const draw = () => {
    for (const { name, show } of SLIDERS) {
      const input = part<HTMLInputElement>(root, name);
      input.value = String(toSlider(name, now[name]));
      input.setAttribute("aria-valuetext", show(now[name]));
      part(root, `${name}-out`).textContent = show(now[name]);
    }
    for (const c of cases) c.checked = same(CASES.find((k) => k.id === c.value)!, now);
    part(root, "sum").innerHTML = sumHtml(now);
    part(root, "lines").innerHTML = linesHtml(now.recall);
    part(root, "point").innerHTML = pointHtml(now);
    part(root, "source").textContent = sourceText(now);
  };
  for (const { name } of SLIDERS) {
    const input = part<HTMLInputElement>(root, name);
    input.addEventListener("input", () => {
      now = { ...now, [name]: fromSlider(name, Number(input.value)) };
      draw();
    });
  }
  const go = (text: string) => {
    const next = parse(text);
    if (!next) return;
    now = next;
    draw();
  };
  for (const c of cases) c.addEventListener("change", () => go(c.value));
  enable(root);
  return { apply: go };
});
