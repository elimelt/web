// Browser side: either end of a bar, or the whole bar, is dragged or moved
// with the arrow keys, and the plot is drawn again.

import { define, enable, part } from "#lib/figure.ts";
import { LAST, STORY, WIDTH, drag, type State, type Who } from "./model.ts";
import { plotHtml, statusText } from "./render.ts";

type End = "from" | "to" | "both";

const STATES: Record<string, Partial<State>> = {
  story: {},
  early: { spans: { ...STORY.spans, A: [1, 12] } },
  uncounted: { counted: false },
  leak: { spans: { ...STORY.spans, K: [3, LAST] } },
  permanent: { permanent: true },
};

define("object-lifelines", (root) => {
  const plot = part(root, "plot");
  const status = part(root, "status");
  const counted = part<HTMLInputElement>(root, "counted");
  const permanent = part<HTMLInputElement>(root, "permanent");
  let state: State = STORY;
  let held: { who: Who; end: End; offset: number } | null = null;

  const draw = (focus?: { who: Who; end: End }) => {
    plot.innerHTML = plotHtml(state);
    for (const g of plot.querySelectorAll<HTMLElement>(".ol-grip")) g.tabIndex = 0;
    if (held) plot.querySelector(`[data-bar="${held.who}"]`)?.classList.add("ol-held");
    if (focus && focus.end !== "both") plot.querySelector<HTMLElement>(`[data-bar="${focus.who}"] [data-end="${focus.end}"]`)?.focus({ preventScroll: true });
    counted.checked = state.counted;
    permanent.checked = state.permanent;
    const text = statusText(state);
    if (status.textContent !== text) status.textContent = text;
  };
  const move = (who: Who, end: End, step: number) => {
    const before = state.spans[who];
    const next = drag(before, end, step);
    if (next[0] === before[0] && next[1] === before[1]) return false;
    state = { ...state, spans: { ...state.spans, [who]: next } };
    return true;
  };
  const stepAt = (who: Who, x: number) => {
    const r = plot.querySelector(`[data-bar="${who}"]`)!.parentElement!.getBoundingClientRect();
    return (((x - r.left) / (r.width || 1)) * WIDTH) / 3;
  };

  plot.addEventListener("pointerdown", (event) => {
    const bar = (event.target as Element).closest<HTMLElement>("[data-bar]");
    if (!bar || event.button) return;
    event.preventDefault();
    const who = bar.dataset.bar as Who;
    const end = ((event.target as HTMLElement).dataset.end ?? "both") as End;
    const from = state.spans[who][end === "to" ? 1 : 0];
    held = { who, end, offset: from - stepAt(who, event.clientX) };
    // The plot is redrawn under the pointer, so the plot itself holds the drag.
    plot.setPointerCapture(event.pointerId);
    draw({ who, end });
  });
  plot.addEventListener("pointermove", (event) => {
    if (held && move(held.who, held.end, Math.round(stepAt(held.who, event.clientX) + held.offset))) draw(held);
  });
  const drop = () => {
    if (!held) return;
    const was = held;
    held = null;
    draw(was);
  };
  plot.addEventListener("pointerup", drop);
  plot.addEventListener("pointercancel", drop);
  plot.addEventListener("keydown", (event) => {
    const grip = (event.target as Element).closest<HTMLElement>("[data-end]");
    if (!grip) return;
    const who = grip.closest<HTMLElement>("[data-bar]")!.dataset.bar as Who;
    const end = grip.dataset.end as "from" | "to";
    const now = state.spans[who][end === "from" ? 0 : 1];
    const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, PageDown: now - 4, PageUp: now + 4, Home: 0, End: LAST }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (move(who, end, to)) draw({ who, end });
  });
  counted.addEventListener("change", () => ((state = { ...state, counted: counted.checked }), draw()));
  permanent.addEventListener("change", () => ((state = { ...state, permanent: permanent.checked }), draw()));

  enable(root);
  draw();
  return {
    apply(name) {
      state = { ...STORY, ...STATES[name] };
      draw();
    },
  };
});
