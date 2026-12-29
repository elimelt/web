// Browser side of both loop figures: read the controls, run the core again and
// give the bars that are there their new places, so they slide.

import { define, enable, part } from "#lib/figure.ts";
import type { Core, Loop, Rule } from "./model.ts";
import { legendHtml, pieces, plotHtml, said, SPAN } from "./render.ts";

function mount(root: HTMLElement, prefix: string, read: () => { loop: Loop; core: Core; ghost: boolean }) {
  const moves = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const size = root.querySelector<HTMLInputElement>('input[type="range"]')!;
  let shown: Loop | "" = "";
  const draw = () => {
    const { loop, core, ghost } = read();
    if (loop !== shown) {
      part(root, "plot").innerHTML = plotHtml(loop, core, ghost);
      shown = loop;
    }
    const p = pieces(loop, core);
    const all = (c: string) => [...root.querySelectorAll<HTMLElement>(c)];
    all(".og-in").forEach((el, i) => (el.style.cssText = p.inside[i]));
    all(".og-link").forEach((el, i) => {
      // A line shows up once the bars that it joins have arrived.
      if (el.dataset.at !== p.links[i].style && el.dataset.at && moves) el.animate?.({ opacity: [0, 0, 1], offset: [0, 0.85, 1] }, 500);
      el.dataset.at = p.links[i].style;
      el.style.cssText = p.links[i].style;
      el.dataset.why = p.links[i].why;
    });
    all(".og-bar").forEach((el, i) => {
      el.style.cssText = p.bars[i].style;
      el.dataset.why = p.bars[i].why;
      el.firstElementChild!.textContent = p.bars[i].label;
    });
    all(".og-end")[0].style.left = `${(p.cycles / SPAN) * 100}%`;
    part(root, "said").innerHTML = said(loop, core);
    part(root, "legend").innerHTML = legendHtml(loop, core);
    part(root, "size").textContent = `${core.window} instructions`;
  };
  enable(root);
  root.addEventListener("input", draw);
  draw();
  return {
    /** "names", "window 12", "list window 16 width 4": any controls, by value. */
    apply(state: string) {
      const window = state.match(/window (\d+)/)?.[1];
      const width = state.match(/width (\d+)/)?.[1];
      if (window) size.value = window;
      for (const r of root.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
        if (r.name === `${prefix}-width` ? r.value === width : state.split(" ").includes(r.value)) r.checked = true;
      }
      draw();
    },
  };
}

const picked = (root: HTMLElement, name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;
const range = (root: HTMLElement) => Number(root.querySelector<HTMLInputElement>('input[type="range"]')!.value);

define("ooo-readings", (root) =>
  mount(root, "og", () => ({ loop: "records", core: { rule: picked(root, "og-rule") as Rule, width: 2, window: range(root) }, ghost: true })),
);
define("ooo-window", (root) => mount(root, "ow", () => ({ loop: "records", core: { rule: "values", width: 2, window: range(root) }, ghost: false })));
define("ooo-cores", (root) =>
  mount(root, "oc", () => ({ loop: picked(root, "oc-loop") as Loop, core: { rule: "values", width: Number(picked(root, "oc-width")), window: range(root) }, ghost: false })),
);
