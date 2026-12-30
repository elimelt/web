import { define, enable, part } from "#lib/figure.ts";
import { AHEAD, barsHtml, cells, data, name, said } from "./render.ts";

define("prefetch-look-ahead", (root) => {
  const range = part<HTMLInputElement>(root, "ahead");
  const out = root.querySelector<HTMLElement>("output")!;
  const strip = [...part(root, "strip").children] as HTMLElement[];
  const lines = [...part(root, "lines").children] as HTMLElement[];
  const draw = () => {
    const work = Number(root.querySelector<HTMLInputElement>('input[type="radio"]:checked')!.value);
    const ahead = AHEAD[Number(range.value)];
    out.textContent = name(ahead);
    range.setAttribute("aria-valuetext", name(ahead));
    part(root, "said").innerHTML = said(work, ahead);
    cells(work, ahead).forEach((c, i) => {
      strip[i].dataset.tone = c.tone;
      strip[i].textContent = c.label;
    });
    data.model[`${work},${ahead}`].lines.forEach((l, i) => (lines[i].dataset.line = l));
    part(root, "bars").innerHTML = barsHtml(work, ahead);
  };
  enable(root);
  root.addEventListener("input", draw);
  draw();
  return {
    /** "work 16 ahead 0" */
    apply(state: string) {
      const work = state.match(/work (\d+)/)?.[1];
      const ahead = state.match(/ahead (\d+)/)?.[1];
      for (const r of root.querySelectorAll<HTMLInputElement>('input[type="radio"]')) if (r.value === work) r.checked = true;
      if (ahead) range.value = String(AHEAD.indexOf(Number(ahead)));
      draw();
    },
  };
});
