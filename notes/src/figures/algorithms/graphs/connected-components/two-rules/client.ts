// Browser side: two presses merge two sets, in both forests at once.

import { define, enable, part } from "#lib/figure.ts";
import { APART, layout, merge, play, sets, type Rule, type State } from "./model.ts";
import { OPENING, countHtml, forestSvg, hintText, label, setsHtml, type Places } from "./render.ts";

const MOVE = 320;
const RULES: Rule[] = ["first", "smaller"];

define("two-rules", (root) => {
  const list = part(root, "sets");
  let state = play(OPENING);
  let chosen: number | null = null;
  let shown = { first: layout(state.first), smaller: layout(state.smaller) };
  let frame = 0;

  const draw = (at: Record<Rule, Places>) => {
    shown = at;
    for (const rule of RULES) root.querySelector(`svg[data-part="${rule}"]`)!.innerHTML = forestSvg(state[rule], state.moved[rule], at[rule]);
  };

  const settle = () => {
    cancelAnimationFrame(frame);
    const from = shown;
    const to = { first: layout(state.first), smaller: layout(state.smaller) };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return draw(to);
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / MOVE));
      const e = t * t * (3 - 2 * t);
      const mix = (rule: Rule) => to[rule].map((p, i) => ({ x: from[rule][i].x + (p.x - from[rule][i].x) * e, y: from[rule][i].y + (p.y - from[rule][i].y) * e }));
      draw({ first: mix("first"), smaller: mix("smaller") });
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  const controls = () => {
    const focused = list.contains(document.activeElement);
    list.innerHTML = setsHtml(state, chosen, true);
    part(root, "hint").textContent = hintText(state, chosen);
    for (const rule of RULES) {
      part(root, `count-${rule}`).innerHTML = countHtml(state[rule]);
      root.querySelector(`svg[data-part="${rule}"]`)!.setAttribute("aria-label", label(rule, state[rule]));
    }
    return focused;
  };

  const set = (next: State) => {
    state = next;
    chosen = null;
    controls();
    settle();
  };

  /** The first press names the set that goes first, the second merges. */
  const press = (dot: number) => {
    const own = sets(state).find((s) => s.includes(dot))!;
    if (sets(state).length === 1) return;
    let focus = own[0];
    let focused: boolean;
    if (chosen === null) {
      chosen = dot;
      focused = controls();
    } else if (own.includes(chosen)) {
      chosen = null;
      focused = controls();
    } else {
      state = merge(state, chosen, dot);
      focus = Math.min(focus, sets(state).find((s) => s.includes(dot))![0]);
      chosen = null;
      focused = controls();
      settle();
    }
    if (focused) (sets(state).length === 1 ? part(root, "again") : list.querySelector<HTMLElement>(`[data-set="${focus}"]`))?.focus();
  };

  enable(root);
  controls();
  list.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-set]");
    if (el) press(Number(el.dataset.set));
  });
  root.querySelector(".tr-sides")!.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-dot]");
    if (el) press(Number(el.dataset.dot));
  });
  part(root, "again").addEventListener("click", () => set(APART));
  return {
    /** Merges from eight separate dots, as in "ab cd ac"; none for the start. */
    apply: (merges) => set(play(merges)),
  };
});
