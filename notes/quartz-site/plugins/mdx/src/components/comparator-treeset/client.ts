// Browser side of the comparator and TreeSet figure: clicks on the hand and
// on the comparator chain change the state, and the parts are redrawn from
// render.ts, keeping focus on the control that was pressed.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { addKey, dealHand, removeKey, swapKeys, toggleKey, type KeyName } from "./model";
import { boxesHtml, chainHtml, codeHtml, handHtml, initialState, warnHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.comparator-treeset");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const hand = part("hand");
  const chain = part("chain");
  const code = part("code");
  const warn = part("warn");
  const boxes = part("boxes");
  let state: State = initialState();
  let deals = 0;

  const draw = (focus?: { name: string; value?: string }) => {
    hand.innerHTML = handHtml(state, false);
    chain.innerHTML = chainHtml(state, false);
    code.innerHTML = codeHtml(state);
    warn.innerHTML = warnHtml(state);
    boxes.innerHTML = boxesHtml(state);
    if (focus) {
      const sel = `button[name="${focus.name}"]${focus.value !== undefined ? `[value="${focus.value}"]` : ""}`;
      const target = figure.querySelector<HTMLButtonElement>(sel) ?? chain.querySelector<HTMLButtonElement>("button");
      target?.focus();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const v = b.value;
    let focus: { name: string; value?: string } | undefined = { name: b.name, value: v || undefined };
    switch (b.name) {
      case "add":
        state = { ...state, seq: [...state.seq, Number(v)] };
        break;
      case "all":
        state = { ...state, seq: [...state.seq, ...state.hand.map((_, i) => i)] };
        break;
      case "clear":
        state = { ...state, seq: [] };
        break;
      case "deal":
        deals += 1;
        state = { ...state, hand: dealHand(mulberry32(1000 + deals)), seq: [] };
        break;
      case "toggle":
        state = { ...state, chain: toggleKey(state.chain, Number(v)) };
        break;
      case "remove":
        state = { ...state, chain: removeKey(state.chain, Number(v)) };
        focus = { name: "addkey" };
        break;
      case "addkey":
        state = { ...state, chain: addKey(state.chain, v as KeyName) };
        focus = { name: "toggle", value: String(state.chain.length - 1) };
        break;
      case "swap":
        state = { ...state, chain: swapKeys(state.chain) };
        break;
      default:
        return;
    }
    draw(focus);
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
