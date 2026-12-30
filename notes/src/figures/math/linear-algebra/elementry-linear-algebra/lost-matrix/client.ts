// Browser side: the puzzle until the three columns are right, then a matrix
// whose every entry can be changed while R follows.

import { define, enable, part } from "#lib/figure.ts";
import { column, KEPT, LOST, MISSING, parse, REDUCED, read, RECIPES, show, type Q, type Recipe } from "./model.ts";
import { ASK, FILLED, long, recipeHtml, solved, verdict } from "./render.ts";

const NUMBER = "An entry is a number: 3, −2, 1/3 or 0.5.";

define("lost-matrix", (root) => {
  const inputs = [...root.querySelectorAll<HTMLInputElement>('input[name="m"]')];
  const input = (r: number, c: number) => inputs.find((i) => i.dataset.at === `${r},${c}`)!;
  const cell = (r: number, c: number) => root.querySelector<HTMLElement>(`[data-r="${r},${c}"]`)!;
  const say = part(root, "status");
  let whole = false;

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
  const invalid = () => inputs.some((i) => i.getAttribute("aria-invalid") === "true");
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
  const typed = (c: number) => LOST.map((_, r) => parse(input(r, c).value));

  const puzzle = (last?: number) => {
    let right = 0;
    for (const c of MISSING) {
      const col = typed(c);
      const full = col.every((x) => x !== null);
      const ok = full && read(c, col as Q[]).right;
      if (ok) right++;
      recipe(c, ok ? recipeHtml(RECIPES[c]) : full ? "not yet" : "?");
      if (c === last) say.innerHTML = full && !ok ? verdict(c, col as Q[]) : invalid() ? NUMBER : ASK;
    }
    if (right === MISSING.length) {
      whole = true;
      for (const i of inputs) i.readOnly = false;
      root.classList.add("lm-whole");
      free();
    } else if (right && !invalid() && !say.textContent!.startsWith("Column")) say.textContent = right === 1 ? "Two more." : "One more.";
  };

  const free = () => {
    const M = LOST.map((row, r) => row.map((_, c) => parse(input(r, c).value)));
    const bad = M.flat().filter((x) => x === null).length;
    root.classList.toggle("lm-stale", bad > 0);
    if (bad) {
      say.innerHTML = `<i>R</i> is waiting. ${NUMBER}`;
      return;
    }
    const s = solved(M as Q[][]);
    s.inM.forEach((row, r) => row.forEach((is, c) => input(r, c).classList.toggle("lm-new", is)));
    s.made.forEach((m, c) => recipe(c, recipeHtml(m), s.inRecipes[c], long(m)));
    lower(s.R, s.pivots, s.made, s.inR);
    say.innerHTML = s.status;
  };

  const fill = (M: Q[][]) => {
    whole = true;
    root.classList.add("lm-whole");
    M.forEach((row, r) => row.forEach((x, c) => (input(r, c).value = show(x))));
    for (const i of inputs) {
      i.readOnly = false;
      check(i);
    }
    free();
  };

  const blank = () => {
    whole = false;
    root.classList.remove("lm-whole", "lm-stale");
    for (const i of inputs) {
      const [r, c] = i.dataset.at!.split(",").map(Number);
      const kept = KEPT.includes(c);
      i.value = kept ? show(LOST[r][c]) : "";
      i.readOnly = kept;
      i.classList.remove("lm-new");
      check(i);
      recipe(c, recipeHtml(RECIPES[c]));
    }
    lower(REDUCED.R, REDUCED.pivots, RECIPES);
    puzzle();
    say.innerHTML = ASK;
  };

  enable(root);
  blank();
  root.addEventListener("input", (event) => {
    const at = (event.target as HTMLElement).dataset.at;
    if (at) check(event.target as HTMLInputElement);
    if (at) whole ? free() : puzzle(Number(at.split(",")[1]));
  });
  root.addEventListener("change", (event) => check(event.target as HTMLInputElement, true));
  root.addEventListener("focusin", (event) => (event.target as HTMLInputElement).select?.());
  // Enter goes on to the next entry that can be typed in.
  root.addEventListener("keydown", (event) => {
    const i = inputs.indexOf(event.target as HTMLInputElement);
    if (event.key !== "Enter" || i < 0) return;
    event.preventDefault();
    inputs.slice(i + 1).find((x) => !x.readOnly)?.focus();
  });
  return { apply: (state) => (state === "blank" ? blank() : fill(FILLED(state))) };
});
