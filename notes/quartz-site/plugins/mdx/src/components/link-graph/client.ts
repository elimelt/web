// Browser side of the link graph: runs each command typed at the prompt
// through the namespace model and redraws the graph and the transcript.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { describe, graphs, initialState, runCommand, transcript, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.link-graph");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const form = part("form") as HTMLFormElement;
  const cmd = input("cmd");
  // The label's for/id pair must stay unique with two figures on a page.
  const id = instancePrefix("lg-cmd");
  cmd.id = id;
  figure.querySelector("label.lg-ps1")?.setAttribute("for", id);
  let state: State = initialState();
  const history: string[] = [];
  let at = 0;

  const draw = () => {
    part("graph").innerHTML = graphs(state);
    part("lines").innerHTML = transcript(state);
    part("describe").textContent = describe(state);
  };

  const onSubmit = (event: Event) => {
    event.preventDefault();
    const line = cmd.value.trim();
    if (!line) return;
    runCommand(state, line);
    history.push(line);
    at = history.length;
    cmd.value = "";
    draw();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowUp" && at > 0) {
      at--;
      cmd.value = history[at];
      event.preventDefault();
    } else if (event.key === "ArrowDown" && at < history.length) {
      at++;
      cmd.value = history[at] ?? "";
      event.preventDefault();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "ex") {
      cmd.value = b.value;
      cmd.focus();
    } else if (b.name === "reset") {
      state = initialState();
      draw();
    }
  };

  form.addEventListener("submit", onSubmit);
  cmd.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  figure.dataset.live = "true";
  return () => {
    form.removeEventListener("submit", onSubmit);
    cmd.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
  };
}
