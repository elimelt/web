// Browser side: a click on a waiting task steals it, and the run goes on until
// a worker is out of work again.

import { define, enable, part } from "#lib/figure.ts";
import { auto, play } from "./model.ts";
import { countHtml, sayHtml, treeSvg } from "./render.ts";

define("steal-thief", (root) => {
  const tree = part(root, "tree");
  const say = part(root, "say");
  const count = part(root, "count");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let choices = auto("oldest");
  let timer = 0;

  const settle = (focus: boolean) => {
    const r = play(choices);
    tree.innerHTML = treeSvg(r, r.ticks, true);
    say.innerHTML = sayHtml(r, !choices.length);
    count.textContent = countHtml(r, r.ticks);
    if (focus) tree.querySelector<SVGElement>("[data-i]")?.focus({ preventScroll: true });
  };
  /** Shows the run from where it was up to where `next` leaves it. */
  const go = (next: number[], focus = false) => {
    clearInterval(timer);
    let tick = next.length > choices.length ? play(choices).ticks : 1;
    choices = next;
    const r = play(choices);
    if (still.matches) return settle(focus);
    say.innerHTML = "&nbsp;";
    // A long stretch takes no more than about four seconds.
    const wait = Math.min(70, 4000 / Math.max(1, r.ticks - tick));
    timer = window.setInterval(() => {
      if (tick >= r.ticks) {
        clearInterval(timer);
        return settle(focus);
      }
      tree.innerHTML = treeSvg(r, tick, false);
      count.textContent = countHtml(r, tick);
      tick++;
    }, wait);
  };
  const rule = (name: "oldest" | "newest") => {
    choices = [];
    go(auto(name));
  };
  const take = (event: Event) => {
    const g = (event.target as Element).closest<SVGElement>("[data-i]");
    if (g) go([...choices, Number(g.dataset.i)], event.type === "keydown");
  };

  enable(root);
  tree.addEventListener("click", take);
  tree.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    take(event);
  });
  part(root, "oldest").addEventListener("click", () => rule("oldest"));
  part(root, "newest").addEventListener("click", () => rule("newest"));
  part(root, "again").addEventListener("click", () => {
    clearInterval(timer);
    choices = [];
    settle(false);
  });
  return { apply: (state) => rule(state as "oldest" | "newest") };
});
