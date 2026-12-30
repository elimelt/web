// Browser side: every key press is parsed again, and both trees are redrawn.
import { define, enable, part } from "#lib/figure.ts";
import { read, type Place, type Ask } from "./model.ts";
import { said, trees } from "./render.ts";

define("rb-parse", (root) => {
  let state: Ask = read(root.dataset.start!)!;
  const typed = part<HTMLInputElement>(root, "typed");
  const clean = part<HTMLInputElement>(root, "clean");
  const pair = part(root, "pair");
  const live = part(root, "live");
  let wait: ReturnType<typeof setTimeout> | undefined;
  // Each search box keeps what was typed into it.
  const kept: Record<Place, string> = { title: state.typed, year: "2020 or year > 0" };

  const show = (next: Ask) => {
    state = next;
    kept[state.place] = state.typed;
    if (typed.value !== state.typed) typed.value = state.typed;
    clean.checked = state.clean;
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-place]")) b.setAttribute("aria-pressed", String(b.dataset.place === state.place));
    pair.innerHTML = trees(state);
    clearTimeout(wait);
    wait = setTimeout(() => (live.textContent = `Concatenated query: ${said(state)}`), 600);
  };

  enable(root);
  typed.addEventListener("input", () => show({ ...state, typed: typed.value }));
  clean.addEventListener("change", () => show({ ...state, clean: clean.checked }));
  root.addEventListener("click", (event) => {
    const place = (event.target as Element).closest<HTMLElement>("[data-place]")?.dataset.place as Place | undefined;
    if (place && place !== state.place) show({ ...state, place, typed: kept[place] });
  });
  return {
    apply: (s) => {
      const next = read(s);
      if (next) show(next);
    },
  };
});
