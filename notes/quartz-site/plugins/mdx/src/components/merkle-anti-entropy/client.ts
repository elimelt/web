// Browser side of the Merkle anti-entropy figure: each key is a button that
// writes a new value on its replica, and the comparison reruns.

import { frameScheduler, lookup } from "../../shared/dom";
import { compare } from "./model";
import { initialState, keys, readout, treeSvg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.merkle-anti-entropy");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let state: State = initialState();
  let refocus: string | null = null;

  const draw = () => {
    const cmp = compare(state.a, state.b);
    part("treeA").innerHTML = treeSvg(state.a, cmp, "a");
    part("treeB").innerHTML = treeSvg(state.b, cmp, "b");
    part("keysA").innerHTML = keys(state, cmp, "a", false);
    part("keysB").innerHTML = keys(state, cmp, "b", false);
    part("readout").innerHTML = readout(cmp);
    button("repair").disabled = cmp.keys.length === 0;
    if (refocus) figure.querySelector<HTMLElement>(refocus)?.focus();
    refocus = null;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const el = event.target as Element;
    const key = el.closest<HTMLButtonElement>(".merkle-anti-entropy-key");
    if (key) {
      const side = key.dataset.side as "a" | "b";
      const i = Number(key.dataset.key);
      const values = [...state[side]];
      values[i] = (values[i] + 1) % 10;
      state = { ...state, [side]: values };
      refocus = `.merkle-anti-entropy-key[data-side="${side}"][data-key="${i}"]`;
      schedule();
    } else if (el.closest('button[name="repair"]')) {
      state = { ...state, b: [...state.a] };
      refocus = `.merkle-anti-entropy-key[data-side="b"][data-key="0"]`;
      schedule();
    }
  };

  figure.addEventListener("click", onClick);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
