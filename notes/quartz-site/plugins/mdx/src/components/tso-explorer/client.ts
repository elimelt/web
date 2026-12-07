// Browser side of the TSO explorer. The history of actions is the whole
// state: every redraw replays it from the initial state, so undo is a pop.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { actions, isFinal, modelKey, replay, testById, type Action, type ModelId, type Test } from "./model";
import { allowed, machine, outcomes, status, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tx");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let test: Test = testById(figure.dataset.test);
  let model: ModelId = modelKey(figure.dataset.model);
  let path: Action[] = [];
  const rand = mulberry32(20261206);

  const draw = () => {
    const state = replay(test, model, path);
    const v: View = { test, model, path, state, live: true };
    part("blurb").textContent = test.blurb;
    part("machine").innerHTML = machine(v);
    part("outcomes").innerHTML = outcomes(v);
    part("status").textContent = status(v);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[data-act=test]"))
      b.setAttribute("aria-pressed", String(b.dataset.test === test.id));
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[data-act=model]"))
      b.setAttribute("aria-pressed", String(b.dataset.model === model));
    button("undo").disabled = path.length === 0;
    button("reset").disabled = path.length === 0;
    button("random").disabled = isFinal(test, state);
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const act = b.dataset.act;
    if (act === "test") {
      test = testById(b.dataset.test);
      path = [];
    } else if (act === "model") {
      model = modelKey(b.dataset.model);
      path = [];
    } else if (act === "exec") {
      path = [...path, { k: "exec", t: Number(b.dataset.t) }];
    } else if (act === "drain") {
      path = [...path, { k: "drain", t: Number(b.dataset.t), i: Number(b.dataset.i) }];
    } else if (act === "witness") {
      const w = allowed(test, model).outcomes.get(b.dataset.o ?? "");
      if (w) path = [...w];
    } else if (b.name === "undo") {
      path = path.slice(0, -1);
    } else if (b.name === "reset") {
      path = [];
    } else if (b.name === "random") {
      const options = actions(test, model, replay(test, model, path));
      if (options.length) path = [...path, options[Math.floor(rand() * options.length)]];
    } else return;
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
