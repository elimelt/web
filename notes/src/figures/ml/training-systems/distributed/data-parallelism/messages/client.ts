// Browser side: taps and arrow keys cut the row, and the two lanes follow.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { N, START, least, parse, run, toggle, type State } from "./model.ts";
import { chartHtml, rowHtml, scoreHtml } from "./render.ts";

define("ddp-messages", (root) => {
  const row = part(root, "row");
  const tokens = part<HTMLInputElement>(root, "tokens");
  const delay = part<HTMLInputElement>(root, "delay");
  let state: State = START;
  let at = 1;

  const draw = () => {
    const had = row.contains(document.activeElement);
    row.innerHTML = rowHtml(state, true);
    for (const b of row.querySelectorAll<HTMLButtonElement>("button")) b.tabIndex = Number(b.dataset.piece) === at ? 0 : -1;
    if (had) row.querySelector<HTMLButtonElement>(`[data-piece="${at}"]`)?.focus();
    const o = run(state);
    part(root, "chart").innerHTML = chartHtml(o);
    part(root, "score").innerHTML = scoreHtml(state, o, least(state.tokens, state.delay));
    part(root, "count").textContent = String(state.tokens);
  };
  const later = eachFrame(draw);

  row.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-piece]");
    if (!b || b.disabled) return;
    at = Number(b.dataset.piece);
    state = { ...state, cut: toggle(state.cut, at) };
    draw();
  });
  row.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    at = Math.max(1, Math.min(N - 1, at + step));
    for (const b of row.querySelectorAll<HTMLButtonElement>("button")) b.tabIndex = Number(b.dataset.piece) === at ? 0 : -1;
    row.querySelector<HTMLButtonElement>(`[data-piece="${at}"]`)?.focus();
  });
  tokens.addEventListener("input", () => {
    state = { ...state, tokens: Number(tokens.value) };
    later();
  });
  delay.addEventListener("change", () => {
    state = { ...state, delay: delay.checked ? 10 : 1 };
    draw();
  });

  enable(root);
  draw();
  return {
    apply(text) {
      state = parse(text);
      tokens.value = String(state.tokens);
      delay.checked = state.delay > 1;
      draw();
    },
  };
});
