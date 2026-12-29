// Browser side: one router at a time, from any city.
import { define, part } from "#lib/figure.ts";
import { NAMES } from "./model.ts";
import { OPENING, views, type State } from "./render.ts";

define("routing-spf-sweep", (root) => {
  let state: State = { ...OPENING };
  const back = part<HTMLButtonElement>(root, "back");
  const on = part<HTMLButtonElement>(root, "on");
  const source = part<HTMLSelectElement>(root, "source");
  const go = (change: Partial<State>) => {
    state = { ...state, ...change };
    state.k = Math.max(1, Math.min(NAMES.length, state.k));
    for (const [name, html] of Object.entries(views(state))) part(root, name).innerHTML = html;
    source.value = String(state.source);
    back.setAttribute("aria-disabled", String(state.k === 1));
    on.setAttribute("aria-disabled", String(state.k === NAMES.length));
  };
  back.addEventListener("click", () => go({ k: state.k - 1 }));
  on.addEventListener("click", () => go({ k: state.k + 1 }));
  source.addEventListener("change", () => go({ source: Number(source.value), k: 1 }));
  for (const el of [back, on, source]) el.disabled = false;
  go({});
  // "2 10": from Los Angeles, ten routers final.
  return {
    apply: (text) => {
      const [from, k] = text.split(" ").map(Number);
      if (NAMES[from]) go({ source: from, k: k || 1 });
    },
  };
});
