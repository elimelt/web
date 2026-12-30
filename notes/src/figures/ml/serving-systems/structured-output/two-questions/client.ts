// Browser side: pick a place in the blog and a question, and the branches
// grow or shrink to the shares that question gives them.

import { define, enable, part } from "#lib/figure.ts";
import type { Drawing } from "./model.ts";
import { branchesSvg, height, labelsHtml, resultHtml, sentenceHtml } from "./render.ts";

const MS = 450;

define("two-questions", (root) => {
  const drawings = JSON.parse(root.dataset.drawings!) as Drawing[];
  let place = 0;
  let question = 0;
  let shown = 0;
  let run = 0;

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const branches = (t: number) => {
    shown = t;
    part(root, "branches").innerHTML = branchesSvg(drawings[place], t);
  };
  const set = (p: number, q: number) => {
    const moved = p !== place;
    place = p;
    question = q;
    for (const b of root.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(Number(b.value) === (b.name === "place" ? place : question)));
    const d = drawings[place];
    if (moved) {
      part(root, "ctx").innerHTML = sentenceHtml(d);
      part(root, "tree").style.height = height(d);
    }
    part(root, "labels").innerHTML = labelsHtml(d, question);
    part(root, "result").innerHTML = resultHtml(d, question);
    root.toggleAttribute("data-exact", question === 1);
    const mine = ++run;
    if (moved || still.matches) return branches(question);
    const from = shown;
    const start = performance.now();
    const step = (now: number) => {
      if (mine !== run) return;
      const x = Math.min(1, Math.max(0, now - start) / MS);
      branches(from + (question - from) * (x * x * (3 - 2 * x)));
      if (x < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (b) set(b.name === "place" ? Number(b.value) : place, b.name === "question" ? Number(b.value) : question);
  });
  enable(root);
  return {
    /** "0 1": the first place, the second question. */
    apply(state) {
      const [p, q] = state.split(" ").map(Number);
      set(p, q);
    },
  };
});
