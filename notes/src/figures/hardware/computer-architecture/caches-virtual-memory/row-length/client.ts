// Browser side: the chart is one slider, moved by pointer or by keys.

import { define, eachFrame, part } from "#lib/figure.ts";
import { FROM, START, TO, cacheSvg, markHtml, plain, ticksHtml, towers, words } from "./render.ts";

define("row-length", (root) => {
  const chart = part(root, "chart");
  let n = START;

  const draw = eachFrame(() => {
    const text = words(n);
    part(root, "mark").innerHTML = markHtml(n);
    part(root, "ticks").innerHTML = ticksHtml(n);
    part(root, "words").innerHTML = text;
    part(root, "cache").innerHTML = cacheSvg(n);
    part(root, "towers").innerHTML = towers(n);
    chart.setAttribute("aria-valuenow", String(n));
    chart.setAttribute("aria-valuetext", `${n}. ${plain(text)}`);
  });
  const go = (to: number) => {
    n = Math.max(FROM, Math.min(TO, to));
    draw();
  };
  const at = (event: PointerEvent) => {
    const box = chart.getBoundingClientRect();
    go(FROM + Math.floor(((event.clientX - box.left) / box.width) * (TO - FROM + 1)));
  };

  chart.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    chart.setPointerCapture(event.pointerId);
    at(event);
  });
  chart.addEventListener("pointermove", (event) => {
    if (chart.hasPointerCapture(event.pointerId)) at(event);
  });
  chart.addEventListener("keydown", (event) => {
    const to = { ArrowLeft: n - 1, ArrowDown: n - 1, ArrowRight: n + 1, ArrowUp: n + 1, PageUp: n + 8, PageDown: n - 8, Home: FROM, End: TO }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    go(to);
  });
  draw();
  return { apply: (size) => go(Number(size)) };
});
