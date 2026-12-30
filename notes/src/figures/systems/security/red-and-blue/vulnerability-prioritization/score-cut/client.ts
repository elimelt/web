import { define, enable, part } from "#lib/figure.ts";
import { parse, type Group } from "./model.ts";
import { START, barsHtml, cutWords, words } from "./render.ts";

define("rb-score-cut", (root) => {
  let r = { ...START };
  const plot = part(root, "plot");
  const range = part<HTMLInputElement>(root, "cut-range");
  const cut = part(root, "cut-words");
  const auto = part<HTMLInputElement>(root, "auto");
  const total = part<HTMLInputElement>(root, "total");
  const draw = () => {
    range.value = String(r.cut);
    range.setAttribute("aria-valuetext", cutWords(r.cut));
    cut.textContent = cutWords(r.cut);
    auto.checked = r.auto;
    total.checked = r.total;
    plot.style.setProperty("--cut", String(r.cut / 10));
    for (const g of ["drawn", "exploited"] as Group[]) part(root, g).innerHTML = barsHtml(g, r);
    const w = words(r);
    for (const k of ["work", "caught", "odds"] as const) part(root, k).textContent = w[k];
  };
  const read = () => {
    r = { cut: Number(range.value), auto: auto.checked, total: total.checked };
    draw();
  };
  for (const el of [range, auto, total]) el.addEventListener("input", read);
  enable(root);
  return {
    apply: (state) => {
      r = parse(state);
      draw();
    },
  };
});
