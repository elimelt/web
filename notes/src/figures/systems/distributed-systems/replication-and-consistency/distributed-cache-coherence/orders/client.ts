// Browser side: a press on a line runs it, and a finished order fills in its strip.

import { define, part } from "#lib/figure.ts";
import { actorOf, allOrders, clean, finished, isWrong, ready, type Program, type Step } from "./model.ts";
import { choicesHtml, codeHtml, countHtml, sentence, stateHtml, stripsHtml, thirdLane } from "./render.ts";
import { initial } from "./view.ts";

define("cache-orders", (root) => {
  const v = initial(root.dataset.with === "tokens");
  // Orders tried stay tried when the reader switches programs and comes back.
  const seen: Partial<Record<Program, Set<string>>> = { [v.program]: v.seen };

  const draw = () => {
    if (v.order && finished(v.program, v.order)) v.seen.add(v.order);
    part(root, "code").innerHTML = codeHtml(v, true);
    part(root, "state").innerHTML = stateHtml(v);
    part(root, "say").innerHTML = sentence(v);
    const strips = part(root, "strips");
    strips.innerHTML = stripsHtml(v);
    strips.dataset.lanes = v.program === "replica" || v.program === "log" ? "3" : "2";
    part(root, "third").textContent = thirdLane(v);
    part(root, "count").innerHTML = countHtml(v);
    part<HTMLButtonElement>(root, "back").disabled = part<HTMLButtonElement>(root, "again").disabled = v.evidence || !v.order;
    part<HTMLButtonElement>(root, "all").disabled = v.seen.size === allOrders(v.program).length;
    const choices = root.querySelector(".co-choices");
    if (choices) choices.innerHTML = choicesHtml(v, true);
  };
  const go = (program: Program, order = "") => {
    v.program = program;
    v.seen = seen[program] ??= new Set();
    v.order = clean(program, order);
    v.evidence = false;
    draw();
  };
  const focus = (selector: string) => root.querySelector<HTMLElement>(selector)?.focus();

  const run = (step: Step) => {
    const from = v.evidence ? "" : v.order;
    if (!ready(v.program, from).includes(step)) return;
    const actor = actorOf(v.program, step);
    go(v.program, from + step);
    // The lines are drawn anew, so hand focus to the next one that can run.
    focus(`.co-${actor} .co-next`);
    if (!root.contains(document.activeElement)) focus(".co-next");
    if (!root.contains(document.activeElement)) focus('[name="again"]');
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.dataset.step) return run(b.dataset.step as Step);
    if (b.classList.contains("co-strip")) {
      const { value } = b;
      go(v.program, value);
      return focus(`.co-strip[value="${value}"]`);
    }
    if (b.name === "swap") {
      go(v.program === "plain" ? "first" : "plain");
      focus('[name="swap"]');
    } else if (b.name === "program") {
      go(b.value as Program);
      focus(`[name="program"][value="${b.value}"]`);
    } else if (b.name === "again" || b.name === "back") {
      go(v.program, b.name === "again" ? "" : v.order.slice(0, -1));
      if (b.disabled) focus(".co-next");
    } else if (b.name === "all") {
      for (const o of allOrders(v.program)) v.seen.add(o);
      draw();
      if (b.disabled) focus(".co-strip:not(:disabled)");
    }
  });
  draw();

  return {
    /** "first" starts a program, "plain GRWDS" runs an order of it, "first all" shows how every order ends. */
    apply(state) {
      const [program, order = ""] = state.split(" ") as [Program, string?];
      if (order !== "all") return go(program, order);
      go(program);
      for (const o of allOrders(program)) v.seen.add(o);
      go(program, allOrders(program).find((o) => isWrong(program, o)));
    },
    // On a phone the figure is taller than the screen, so start at the choice
    // of program that the phrase has just made.
    target: () => root.querySelector(".co-choices") ?? root,
  };
});
