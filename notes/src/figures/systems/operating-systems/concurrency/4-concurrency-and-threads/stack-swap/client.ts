import { define, enable, part } from "#lib/figure.ts";
import { LAST, OPENING, codeHtml, cpuHtml, sayHtml, stackHtml } from "./render.ts";

define("stack-swap", (root) => {
  const back = part<HTMLButtonElement>(root, "back");
  const step = part<HTMLButtonElement>(root, "step");
  let k = OPENING;

  const show = (next: number) => {
    k = Math.max(0, Math.min(LAST, next));
    part(root, "code").innerHTML = codeHtml(k);
    part(root, "a").innerHTML = stackHtml("a", k);
    part(root, "cpu").innerHTML = cpuHtml(k);
    part(root, "b").innerHTML = stackHtml("b", k);
    part(root, "say").innerHTML = sayHtml(k);
    // aria-disabled keeps the focus on a button that has reached its end.
    back.setAttribute("aria-disabled", String(k === 0));
    step.setAttribute("aria-disabled", String(k === LAST));
  };
  back.addEventListener("click", () => show(k - 1));
  step.addEventListener("click", () => show(k + 1));
  part(root, "code").addEventListener("click", (event) => {
    const line = (event.target as Element).closest<HTMLElement>("[data-k]");
    if (line) show(Number(line.dataset.k));
  });
  root.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    show(k + by);
  });
  enable(root);
  show(k);
  return { apply: (state) => show(Number(state)) };
});
