// Browser side of the shell descriptor tables: replans on every keystroke in
// the command line, and redraws a process's table at the call the reader
// picks in its list.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import type { Mode } from "./model";
import { lists, makeState, summary, svg, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sft");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const line = input("line");
  const mode = figure.querySelector<HTMLSelectElement>('select[name="mode"]')!;
  let state: State = makeState(line.value, mode.value as Mode);

  const draw = () => {
    const active = document.activeElement as HTMLElement | null;
    const focus = active?.closest?.("button[name=step]") ? { p: active.getAttribute("data-proc"), v: (active as HTMLButtonElement).value } : null;
    part("plot").innerHTML = svg(state, "wide") + svg(state, "narrow");
    part("lists").innerHTML = lists(state);
    for (const b of part("lists").querySelectorAll("button")) b.disabled = false;
    part("summary").textContent = summary(state);
    part("error").textContent = state.error;
    figure.dataset.mode = state.mode;
    if (focus) part("lists").querySelector<HTMLButtonElement>(`button[data-proc="${focus.p}"][value="${focus.v}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement | HTMLSelectElement;
    if (t.name !== "line" && t.name !== "mode") return;
    state = makeState(line.value, mode.value as Mode, state);
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "example") {
      line.value = b.value;
      state = makeState(line.value, mode.value as Mode, state);
    } else if (b.name === "step") {
      const p = Number(b.getAttribute("data-proc"));
      state = { ...state, step: state.step.map((s, i) => (i === p ? Number(b.value) : s)) };
    } else return;
    schedule();
  };

  // Arrow keys move through one process's calls.
  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name=step]");
    if (!b || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    const li = b.closest("li")!;
    const next = (event.key === "ArrowDown" ? li.nextElementSibling : li.previousElementSibling)?.querySelector<HTMLButtonElement>("button");
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.click();
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    cancel();
  };
}
