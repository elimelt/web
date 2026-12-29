// Pick a session, press the versions it should get, run its query. What a
// session was given and whether it has run are kept while others are tried.

import { define, part } from "#lib/figure.ts";
import { names } from "./model.ts";
import { idsHtml, outHtml, pageHtml, runLabel, whoHtml, type View } from "./render.ts";

define("see-page", (root) => {
  const views: Record<string, View> = Object.fromEntries(names.map((n) => [n, { who: n, picks: new Set<number>(), ran: false }]));
  let who = "B";

  const draw = (focus?: string) => {
    const v = views[who];
    part(root, "who").innerHTML = whoHtml(who);
    part(root, "page").innerHTML = pageHtml(v);
    part(root, "ids").innerHTML = idsHtml(v);
    part(root, "query").textContent = runLabel(who);
    part(root, "out").textContent = outHtml(v);
    part<HTMLButtonElement>(root, "run").disabled = v.ran;
    root.toggleAttribute("data-ran", v.ran);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    const v = views[who];
    if (b.dataset.who) {
      who = b.dataset.who;
      draw(`[data-who="${who}"]`);
    } else if (b.dataset.lp && !v.ran) {
      const lp = +b.dataset.lp;
      if (!v.picks.delete(lp)) v.picks.add(lp);
      draw(`[data-lp="${lp}"]`);
    } else if (b.dataset.part === "run") {
      v.ran = true;
      draw(`[data-who="${who}"]`);
    }
  });
  root.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step || !(event.target as HTMLElement).dataset.who) return;
    event.preventDefault();
    who = names[(names.indexOf(who) + step + names.length) % names.length];
    draw(`[data-who="${who}"]`);
  });
  draw();
  return {
    apply: (state) => {
      const [n, run] = state.split(" ");
      who = n;
      if (run) views[who].ran = true;
      draw();
    },
  };
});
