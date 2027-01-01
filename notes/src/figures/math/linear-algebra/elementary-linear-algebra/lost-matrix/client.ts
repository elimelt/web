// Browser side: every entry of M can be changed, and R and the relations follow.

import { define, enable, part } from "#lib/figure.ts";
import { LOST, parse, show, type Q, type Recipe } from "./model.ts";
import { FILLED, long, recipeHtml, solved } from "./render.ts";

const NUMBER = "Examples: 3, −2, 1/3, 0.5.";

define("lost-matrix", (root) => {
  const inputs = [...root.querySelectorAll<HTMLInputElement>('input[name="m"]')];
  const input = (r: number, c: number) => inputs.find((i) => i.dataset.at === `${r},${c}`)!;
  const cell = (r: number, c: number) => root.querySelector<HTMLElement>(`[data-r="${r},${c}"]`)!;
  const say = part(root, "status");

  const recipe = (c: number, html: string, isNew = false, small = false) => {
    const el = root.querySelector<HTMLElement>(`[data-recipe="${c}"]`)!;
    el.innerHTML = html;
    el.classList.toggle("lm-new", isNew);
    el.classList.toggle("lm-long", small);
  };
  // Red as soon as the text can't become a number, or once the entry is left unfinished.
  const check = (i: HTMLInputElement, left = false) => {
    const text = i.value.trim();
    const going = !left && /^[+−–-]?(\d{1,4}[./]?)?$/.test(text);
    i.setAttribute("aria-invalid", String(text !== "" && !going && parse(text) === null));
  };
  const lower = (R: Q[][], pivots: number[], made: Recipe[], inR?: boolean[][]) => {
    R.forEach((row, r) =>
      row.forEach((x, c) => {
        const el = cell(r, c);
        el.textContent = show(x);
        el.classList.toggle("lm-long", x.d !== 1n || show(x).length > 4);
        el.classList.toggle("lm-lead", pivots[r] === c);
        el.classList.toggle("lm-new", Boolean(inR?.[r][c]));
      }),
    );
    made.forEach((_, c) => root.querySelector(`[data-stripe="${c}"]`)!.classList.toggle("lm-pivot", pivots.includes(c)));
  };
  const update = () => {
    const M = LOST.map((row, r) => row.map((_, c) => parse(input(r, c).value)));
    const bad = M.flat().filter((x) => x === null).length;
    root.classList.toggle("lm-stale", bad > 0);
    if (bad) {
      say.innerHTML = `<i>R</i> is not updated until every entry of <i>M</i> is a number. ${NUMBER}`;
      return;
    }
    const s = solved(M as Q[][]);
    s.inM.forEach((row, r) => row.forEach((is, c) => input(r, c).classList.toggle("lm-new", is)));
    s.made.forEach((m, c) => recipe(c, recipeHtml(m), s.inRecipes[c], long(m)));
    lower(s.R, s.pivots, s.made, s.inR);
    say.innerHTML = s.status;
  };

  const fill = (M: Q[][]) => {
    M.forEach((row, r) => row.forEach((x, c) => (input(r, c).value = show(x))));
    inputs.forEach((i) => check(i));
    update();
  };

  enable(root);
  root.addEventListener("input", (event) => {
    const at = (event.target as HTMLElement).dataset.at;
    if (!at) return;
    check(event.target as HTMLInputElement);
    update();
  });
  root.addEventListener("change", (event) => check(event.target as HTMLInputElement, true));
  root.addEventListener("focusin", (event) => (event.target as HTMLInputElement).select?.());
  // Enter goes on to the next entry.
  root.addEventListener("keydown", (event) => {
    const i = inputs.indexOf(event.target as HTMLInputElement);
    if (event.key !== "Enter" || i < 0) return;
    event.preventDefault();
    inputs[i + 1]?.focus();
  });
  return { apply: (state) => fill(FILLED(state)) };
});
