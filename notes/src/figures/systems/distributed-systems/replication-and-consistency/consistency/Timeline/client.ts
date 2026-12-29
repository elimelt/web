// Browser side: instants are dragged with a pointer or moved with arrow keys.
// Knobs, stems and ties are moved in place, so that a drag keeps its element.

import { define, enable, part } from "#lib/figure.ts";
import { SPAN, boards, place, range, solved, story, type Rule, type RunName } from "./model.ts";
import { boardHtml, label, look, sayHtml, stripHtml } from "./render.ts";

define("consistency-run", (root) => {
  const name = root.dataset.run as RunName;
  const holder = part(root, "boards");
  let rule = root.dataset.rule as Rule;
  let bs = boards(name, rule);
  let drag: { board: number; id: number; grab: number } | null = null;

  const boardEl = (i: number) => holder.querySelector<HTMLElement>(`[data-board="${i}"]`)!;

  const build = () => {
    holder.innerHTML = bs.map((b, i) => boardHtml(b, i, rule, true)).join("");
    part(root, "say").innerHTML = sayHtml(bs);
  };

  const paint = (i: number) => {
    const b = bs[i];
    const el = boardEl(i);
    const wrong = new Set(story(b).wrong.map((o) => o.id));
    for (const o of b.ops) {
      const at = look(b, o);
      const knob = el.querySelector<HTMLElement>(`[data-knob="${o.id}"]`)!;
      const stem = el.querySelector<HTMLElement>(`[data-stem="${o.id}"]`)!;
      const tie = el.querySelector<HTMLElement>(`[data-tie="${o.id}"]`)!;
      knob.style.cssText = at.knob;
      stem.style.cssText = at.stem;
      tie.style.cssText = at.tie;
      tie.dataset.side = b.at[o.id] < o.start ? "left" : "right";
      knob.classList.toggle("ex-wrong", wrong.has(o.id));
      stem.classList.toggle("ex-wrong", wrong.has(o.id));
      if (knob.hasAttribute("role")) {
        const [lo, hi] = range(b, o, rule);
        knob.setAttribute("aria-valuemin", lo.toFixed(0));
        knob.setAttribute("aria-valuemax", hi.toFixed(0));
        knob.setAttribute("aria-valuenow", b.at[o.id].toFixed(0));
        knob.setAttribute("aria-label", label(b, o));
      }
    }
    part(el, "strip").innerHTML = stripHtml(b);
    const said = sayHtml(bs);
    const say = part(root, "say");
    // Only a changed verdict is worth announcing.
    if (say.dataset.said !== said) {
      say.innerHTML = said;
      say.dataset.said = said;
    }
  };

  const move = (i: number, id: number, t: number) => {
    bs = bs.map((b, k) => (k === i ? place(b, id, t, rule) : b));
    paint(i);
  };

  const timeAt = (i: number, x: number): number => {
    const r = part(boardEl(i), "plot").getBoundingClientRect();
    return r.width ? ((x - r.left) / r.width) * SPAN : 0;
  };

  holder.addEventListener("pointerdown", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-op]");
    if (!el || event.button) return;
    event.preventDefault();
    const board = Number(el.closest<HTMLElement>("[data-board]")!.dataset.board);
    const id = Number(el.dataset.op);
    const t = timeAt(board, event.clientX);
    // A press on the bar brings the knob there; on the knob it only takes hold.
    const onKnob = el.dataset.knob !== undefined;
    drag = { board, id, grab: onKnob ? bs[board].at[id] - t : 0 };
    holder.setPointerCapture(event.pointerId);
    boardEl(board).querySelector<HTMLElement>(`[data-knob="${id}"]`)?.focus({ preventScroll: true });
    root.classList.add("ex-held");
    if (!onKnob) move(board, id, t);
  });
  holder.addEventListener("pointermove", (event) => {
    if (drag) move(drag.board, drag.id, timeAt(drag.board, event.clientX) + drag.grab);
  });
  const drop = () => {
    drag = null;
    root.classList.remove("ex-held");
  };
  holder.addEventListener("pointerup", drop);
  holder.addEventListener("pointercancel", drop);

  holder.addEventListener("keydown", (event) => {
    const knob = (event.target as Element).closest<HTMLElement>("[data-knob]");
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -SPAN, End: SPAN }[event.key];
    if (!knob || !step) return;
    event.preventDefault();
    const i = Number(knob.closest<HTMLElement>("[data-board]")!.dataset.board);
    const id = Number(knob.dataset.knob);
    move(i, id, bs[i].at[id] + step);
  });

  const setRule = (next: Rule) => {
    // One shared timeline keeps the reader's arrangement, as far as it fits.
    if (next !== "each" && rule !== "each") {
      rule = next;
      bs = bs.map((b) => b.ops.reduce((acc, o) => place(acc, o.id, acc.at[o.id], rule), b));
    } else {
      rule = next;
      bs = boards(name, rule);
    }
    build();
  };

  root.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    if (input.type === "radio") setRule(input.value as Rule);
  });

  enable(root);
  build();
  return {
    /** "own" or "each" picks a rule; "own solved" also arranges the instants. */
    apply(state) {
      const [next, how] = state.split(" ") as [Rule, string?];
      const radio = root.querySelector<HTMLInputElement>(`input[value="${next}"]`);
      if (radio) radio.checked = true;
      setRule(next);
      if (how) {
        bs = solved(name, rule) ?? bs;
        build();
      }
    },
  };
});
