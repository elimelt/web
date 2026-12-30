// Browser side: drag a document up or down, or use the arrow keys, and the
// bills are added up again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { HIGH, LOSSES, LOW, STATES, bill, type Loss, type Show } from "./model.ts";
import { amount, dotLabel, marks, placeCells, said, scoreAt, share } from "./render.ts";

define("ranking-bill", (root) => {
  const show = root.dataset.show as Show;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>(".rb-tab")];
  const dots = [...root.querySelectorAll<HTMLElement>(".rb-dot")];
  const field = part(root, "field");
  let scores = [...STATES[root.dataset.state!]];
  let before = scores;
  let loss: Loss = show === "bills" ? "squared" : "pairs";
  let held = -1;
  let grab = 0;

  const draw = eachFrame(() => {
    const b = bill(scores);
    const old = bill(before);
    part(root, "marks").innerHTML = marks(scores, loss, show);
    part(root, "plot").className = `rb-plot rb-${loss}`;
    part(root, "places").innerHTML = placeCells(b);
    part(root, "said").innerHTML = said(b, loss, show);
    for (const t of tabs) t.setAttribute("aria-pressed", String(t.value === loss));
    dots.forEach((d, k) => {
      d.style.top = `${(100 * share(scores[k])).toFixed(2)}%`;
      d.classList.toggle("rb-held", k === held);
      d.setAttribute("aria-valuenow", scores[k].toFixed(1));
      d.setAttribute("aria-label", dotLabel(k, b.places[k]));
    });
    if (show !== "bills") return;
    for (const l of LOSSES) {
      const now = amount(l, b.total[l]);
      const was = amount(l, old.total[l]);
      part(root, l).textContent = now;
      part(root, `${l}-was`).textContent = before === scores ? "\u00a0" : now === was ? "no change" : `was ${was}`;
    }
  });
  const move = (doc: number, to: number) => {
    const s = Math.min(HIGH, Math.max(LOW, Math.round(to * 20) / 20));
    if (s === scores[doc]) return;
    scores = scores.map((x, k) => (k === doc ? s : x));
    draw();
  };
  const at = (event: PointerEvent): number => {
    const box = field.getBoundingClientRect();
    return scoreAt((event.clientY - box.top) / box.height);
  };

  for (const t of tabs) {
    t.addEventListener("click", () => {
      loss = t.value as Loss;
      draw();
    });
  }
  dots.forEach((d, k) => {
    d.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      held = k;
      before = scores;
      grab = scores[k] - at(event);
      d.setPointerCapture(event.pointerId);
      draw();
    });
    d.addEventListener("pointermove", (event) => {
      if (held === k) move(k, at(event) + grab);
    });
    for (const end of ["pointerup", "pointercancel"] as const) {
      d.addEventListener(end, () => {
        held = -1;
        draw();
      });
    }
    d.addEventListener("focus", () => {
      if (held < 0) before = scores;
    });
    d.addEventListener("keydown", (event) => {
      const by = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1, PageUp: 1, PageDown: -1 }[event.key];
      if (by === undefined) return;
      event.preventDefault();
      move(k, scores[k] + by);
    });
  });
  enable(root);
  return {
    /** "lift", or "lift pairs" to choose the loss as well; "= pairs" changes only the loss. */
    apply(state) {
      const [name, which] = state.split(" ");
      if (STATES[name]) {
        before = name === "lift" || name === "far" ? STATES.open : name === "top" || name === "bottom" || name === "spread" ? STATES.even : scores;
        scores = [...STATES[name]];
      }
      if (which) loss = which as Loss;
      draw();
    },
  };
});
