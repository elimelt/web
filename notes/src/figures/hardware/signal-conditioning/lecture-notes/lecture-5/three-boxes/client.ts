// Browser side: hang a load on all three boxes, keep the readings, open the lids.

import { define, enable, part } from "#lib/figure.ts";
import { LOADS, START, hang, type State } from "./model.ts";
import { boxes, name, plot, spoken } from "./render.ts";

const WORDS: Record<string, number> = { short: 0, nothing: Infinity, "1k": 1000, "3k": 3000, "6k": 6000, "30k": 30000 };

define("three-boxes", (root) => {
  const slider = part<HTMLInputElement>(root, "load");
  const lids = part<HTMLButtonElement>(root, "lids");
  let state: State = { ...START, open: root.hasAttribute("data-open") };
  if (root.hasAttribute("data-unloaded")) state = { ...state, load: Infinity, tried: [Infinity] };

  const set = (next: State): void => {
    state = next;
    part(root, "boxes").innerHTML = boxes(state);
    part(root, "plot").innerHTML = plot(state);
    part(root, "name").textContent = name(state.load);
    part(root, "spoken").textContent = spoken(state);
    slider.value = String(LOADS.indexOf(state.load));
    slider.setAttribute("aria-valuetext", name(state.load));
    lids.textContent = state.open ? "Hide the circuits" : "Show the circuits";
  };
  const act = (what: string): void => {
    if (what === "open" || what === "closed") set({ ...state, open: what === "open" });
    else if (what === "all") set({ ...state, tried: LOADS });
    else if (what in WORDS) set(hang(state, WORDS[what]));
  };

  slider.addEventListener("input", () => {
    // A quick drag skips steps, so every load on the way gets its dot.
    const [from, to] = [LOADS.indexOf(state.load), Number(slider.value)];
    let s = state;
    for (let i = from; i !== to; i += Math.sign(to - from)) s = hang(s, LOADS[i]);
    set(hang(s, LOADS[to]));
  });
  lids.addEventListener("click", () => set({ ...state, open: !state.open }));
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-load]");
    if (b) act(b.dataset.load!);
  });
  enable(root);
  return { apply: (what) => what.split(" ").forEach(act) };
});
