// Browser side: the columns are drawn by dragging, or set one at a time from the keyboard.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { DAYS, PRICE, RULES, TOP, change, chances, ratios, worst } from "./model.ts";
import { FILL, high, percent, ratioLabel, spoken, times, up, verdict } from "./render.ts";

define("ski-odds", (root) => {
  const strip = part(root, "strip");
  const columns = DAYS.map((_, i) => part(root, `day-${i}`));
  let weights = [...RULES.best];

  const show = eachFrame(() => {
    const p = chances(weights);
    const r = ratios(p);
    const w = worst(p);
    columns.forEach((c, i) => {
      part(root, `bar-${i}`).style.height = high(weights[i]);
      const chance = part(root, `chance-${i}`);
      chance.style.bottom = high(weights[i]);
      chance.textContent = percent(p[i]);
      c.setAttribute("aria-valuenow", `${Math.round(weights[i])}`);
      c.setAttribute("aria-valuetext", spoken(weights, i));
      part(root, `pay-${i}`).style.height = up(r[i]);
      const pay = part(root, `times-${i}`);
      pay.style.bottom = up(r[i]);
      pay.textContent = times(r[i]);
      part(root, `season-${i}`).classList.toggle("so-worst", w.days.includes(i + 1));
    });
    part(root, "ratios").setAttribute("aria-label", ratioLabel(r));
    part(root, "verdict").innerHTML = verdict(weights);
  });
  const set = (next: readonly number[]) => {
    weights = [...next];
    show();
  };

  /** The last place the pointer was, so that a fast stroke leaves no column out. */
  let last: [number, number] | null = null;
  const at = (e: PointerEvent): [number, number] => {
    const box = strip.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * PRICE);
    const w = ((1 - (e.clientY - box.top) / box.height) / FILL) * TOP;
    return [Math.min(PRICE - 1, Math.max(0, i)), Math.min(TOP, Math.max(0, w))];
  };
  const stroke = (e: PointerEvent) => {
    const [i, w] = at(e);
    const [j, v] = last ?? [i, w];
    let next = weights;
    for (let k = Math.min(i, j); k <= Math.max(i, j); k++) next = change(next, k, i === j ? w : v + ((w - v) * (k - j)) / (i - j));
    last = [i, w];
    set(next);
  };
  strip.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    strip.setPointerCapture(e.pointerId);
    last = null;
    stroke(e);
    e.preventDefault();
    columns[at(e)[0]].focus({ preventScroll: true });
  });
  strip.addEventListener("pointermove", (e) => {
    if (strip.hasPointerCapture(e.pointerId)) stroke(e);
  });

  columns.forEach((c, i) => {
    c.tabIndex = i ? -1 : 0;
    c.addEventListener("focus", () => columns.forEach((o) => (o.tabIndex = o === c ? 0 : -1)));
    c.addEventListener("keydown", (e) => {
      const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -TOP, End: TOP }[e.key];
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (by) set(change(weights, i, weights[i] + by));
      else if (move) columns[Math.min(PRICE - 1, Math.max(0, i + move))].focus();
      else return;
      e.preventDefault();
    });
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>("[data-rule]")) b.addEventListener("click", () => set(RULES[b.dataset.rule!]));
  enable(root);
  root.classList.add("so-live");
  return {
    /** The name of a ready-made rule: best, equal or fixed. */
    apply: (state) => set(RULES[state] ?? RULES.best),
  };
});
