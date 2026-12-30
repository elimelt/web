// Browser side: every button is one move, and moves can be taken back.

import { define, enable, part } from "#lib/figure.ts";
import { crash, old } from "../puzzles.ts";
import { allowed, step } from "./model.ts";
import type { Move, Rule, State } from "./model.ts";
import { canWinHtml, rowsHtml, sentence } from "./render.ts";

define("raft-logs", (root) => {
  const start = root.dataset.start === "old" ? old : crash;
  let past: State[] = [];
  let state = start();

  const draw = (focus?: DOMStringMap) => {
    part(root, "rows").innerHTML = rowsHtml(state);
    const say = part(root, "say");
    say.textContent = sentence(state);
    say.classList.toggle("lg-bad", state.lost.length > 0 && state.last.type === "elect");
    const win = root.querySelector('[data-part="win"]');
    if (win) win.innerHTML = canWinHtml(state);
    enable(root);
    for (const b of root.querySelectorAll<HTMLButtonElement>("button")) {
      if (b.dataset.part) b.toggleAttribute("data-off", !past.length);
      b.disabled = b.hasAttribute("data-off");
    }
    // The buttons are new elements, so put the keyboard back where it was, or on the next of the same kind.
    if (!focus) return;
    const open = [...root.querySelectorAll<HTMLButtonElement>("button[data-move]:not(:disabled)")];
    const same = open.filter((b) => b.dataset.move === focus.move);
    (same.find((b) => b.dataset.server === focus.server) ?? (focus.move === "copy" ? same[0] : undefined) ?? open.find((b) => b.dataset.server === focus.server))?.focus();
  };
  const play = (m: Move) => {
    if (!allowed(state, m)) return;
    past.push(state);
    state = step(state, m);
  };
  const reset = (rule: Rule = state.rule) => {
    past = [];
    state = { ...start(), rule };
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.dataset.part === "undo") state = past.pop() ?? state;
    else if (b.dataset.part === "again") reset();
    else play(b.dataset.move === "write" ? { type: "write" } : { type: b.dataset.move as "crash", server: Number(b.dataset.server) });
    draw(b.dataset);
  });
  root.addEventListener("change", (event) => {
    reset((event.target as HTMLInputElement).value as Rule);
    draw();
  });
  draw();
  return {
    /** "own: write, copy 2, crash 1": from the start, optionally with a rule. */
    apply(script) {
      const [, rule, moves] = script.match(/^(?:(own|any):)?\s*(.*)$/)!;
      reset((rule as Rule) || start().rule);
      for (const r of root.querySelectorAll<HTMLInputElement>('[name="rule"]')) r.checked = r.value === state.rule;
      for (const m of moves.split(",").map((x) => x.trim()).filter(Boolean)) {
        const [type, server] = m.split(" ");
        play(type === "write" ? { type } : { type: type as "crash", server: Number(server) - 1 });
      }
      draw();
    },
  };
});
