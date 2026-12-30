// Browser side: choosing a mistake shows its recorded training runs and runs
// the gradient check here, a slice at a time.

import { define, enable, part } from "#lib/figure.ts";
import { blank, check, load, type Mistake } from "./model.ts";
import { CHOICES, NET, OPENING, mapsHtml, score, scoreText } from "./render.ts";

define("nn-broken", (root) => {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[name="mistake"]')];
  const single = part<HTMLInputElement>(root, "single");
  const maps = part(root, "maps");
  let on: Mistake = OPENING;
  let run = 0;

  const start = () => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === on));
    part(root, "score").innerHTML = score(on);
    part(root, "scoretext").innerHTML = scoreText(on);
    const mine = ++run;
    const marks = blank();
    const rows = check(load(NET, single.checked), on, marks);
    maps.setAttribute("aria-busy", "true");
    const slice = () => {
      if (mine !== run) return;
      const until = performance.now() + 12;
      let done = false;
      while (!done && performance.now() < until) done = !!rows.next().done;
      maps.innerHTML = mapsHtml(marks, done);
      if (done) maps.removeAttribute("aria-busy");
      else requestAnimationFrame(slice);
    };
    slice();
  };
  for (const b of buttons)
    b.addEventListener("click", () => {
      on = b.value as Mistake;
      start();
    });
  single.addEventListener("change", start);
  enable(root);
  return {
    apply: (state) => {
      const [m, bits] = state.split(" ");
      if (!CHOICES.some(([c]) => c === m)) throw new Error(`no mistake ${m}`);
      on = m as Mistake;
      single.checked = bits === "32";
      start();
    },
  };
});
