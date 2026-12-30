import { define, part } from "#lib/figure.ts";
import { parse, type Gap } from "./model.ts";
import { codeHtml, runHtml } from "./render.ts";

define("peterson-fences", (root) => {
  let fences = new Set<Gap>();
  const draw = (focus?: string) => {
    part(root, "code").innerHTML = codeHtml(fences);
    part(root, "run").innerHTML = runHtml(fences);
    if (focus) root.querySelector<HTMLElement>(`[data-gap="${focus}"]`)?.focus();
  };
  root.addEventListener("click", (event) => {
    const gap = (event.target as Element).closest<HTMLElement>("[data-gap]")?.dataset.gap as Gap | undefined;
    if (!gap) return;
    if (!fences.delete(gap)) fences.add(gap);
    draw(gap);
  });
  return {
    /** "flag0+flag1" puts a fence after those stores and nowhere else. */
    apply(state) {
      fences = parse(state);
      draw();
    },
  };
});
