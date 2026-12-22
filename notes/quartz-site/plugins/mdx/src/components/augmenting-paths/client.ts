// Browser side of the augmenting-path figure: choosing an arc out of the
// path's last vertex extends the path, choosing an arc of the path cuts it
// back, and Push sends the bottleneck along a finished s-t path. Undo restores
// the flow before the last push.

import { enableControls, lookup } from "../../shared/dom";
import { bfsPath, pick, push } from "./model";
import { chart, initialState, isDone, pathComplete, pushLabel, status, tally, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.augp");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let state: State = { ...initialState({ preset: figure.dataset.preset }), live: true };
  const history: State[] = [];

  const draw = (keepFocus = false) => {
    part("chart").innerHTML = chart(state);
    part("status").innerHTML = status(state);
    part("tally").innerHTML = tally(state);
    const pb = button("push");
    pb.textContent = pushLabel(state);
    pb.disabled = !pathComplete(state);
    button("bfs").disabled = isDone(state);
    button("undo").disabled = history.length === 0;
    button("reset").disabled = history.length === 0 && state.path.length === 0;
    if (keepFocus) {
      // keep the keyboard on the diagram: the first arc that extends the path, else Push
      const next = figure.querySelector<SVGGElement>(".ap-avail[data-arc]");
      if (next) next.focus();
      else if (!pb.disabled) pb.focus();
    }
  };

  const choose = (key: string) => {
    const [e, dir] = key.split(":").map(Number);
    const path = pick(state.preset.net, state.flow, state.path, { e, dir: dir === -1 ? -1 : 1 });
    if (!path) return;
    state = { ...state, path };
    draw(true);
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const arc = target.closest<SVGGElement>("[data-arc]");
    if (arc && figure.contains(arc)) {
      choose(arc.dataset.arc!);
      return;
    }
    const b = target.closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "push" && pathComplete(state)) {
      history.push(state);
      state = { ...state, flow: push(state.preset.net, state.flow, state.path), path: [], count: state.count + 1 };
      draw(true);
      return;
    } else if (b.name === "bfs") {
      state = { ...state, path: bfsPath(state.preset.net, state.flow) ?? [] };
      draw(true);
      return;
    } else if (b.name === "undo" && history.length) {
      state = history.pop()!;
    } else if (b.name === "reset") {
      history.length = 0;
      state = { ...initialState({ preset: figure.dataset.preset }), live: true };
    } else return;
    draw();
  };

  const onKey = (event: KeyboardEvent) => {
    const arc = (event.target as Element).closest?.<SVGGElement>("[data-arc]");
    if (arc && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      choose(arc.dataset.arc!);
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
