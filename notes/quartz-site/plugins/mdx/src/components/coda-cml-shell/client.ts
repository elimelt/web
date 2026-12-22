// Browser side of the Coda modify-log shell: runs the typed command through
// the shell and Venus's log routines, and redraws the history, the log, the
// server choices and the reintegration result from the same render functions.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { MAX_COMMANDS, runSession, START } from "./model";
import { cache, derive, history, initialState, log, result, server, status, tally, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.coda-cml-shell");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const cmd = input("cmd");
  const state: State = initialState();
  let message = "";
  let recall = -1;
  let scrollTo: "end" | "focus" | null = null;

  const draw = () => {
    const d = derive(state);
    // Redrawing replaces the focused button or checkbox; note its twin.
    const active = document.activeElement as HTMLElement | null;
    let twin: string | null = null;
    if (active && figure.contains(active)) {
      if (active.dataset.cmd !== undefined) twin = `button.${active.classList[0]}[data-cmd="${active.dataset.cmd}"]`;
      else if (active instanceof HTMLInputElement && active.name === "srv") twin = `input[name="srv"][value="${CSS.escape(active.value)}"]`;
    }
    part("history").innerHTML = history(state, d, true);
    part("log").innerHTML = log(state, d, true);
    part("tally").innerHTML = tally(d);
    part("cache").innerHTML = cache(d);
    part("result").innerHTML = result(d);
    part("status").textContent = message || status(state, d);
    part("server").innerHTML = server(state, d).replaceAll(" disabled>", ">");
    cmd.disabled = state.cmds.length >= MAX_COMMANDS;
    if (twin) figure.querySelector<HTMLElement>(twin)?.focus({ preventScroll: true });
    const hist = part("history");
    const recs = part("log");
    if (scrollTo === "end") {
      hist.scrollTop = hist.scrollHeight;
      recs.scrollTop = recs.scrollHeight;
    }
    if (scrollTo === "focus" && state.focus !== null) {
      const li = hist.querySelector<HTMLElement>(`li[data-cmd="${state.focus}"]`);
      if (li) hist.scrollTop = li.offsetTop - hist.offsetTop - hist.clientHeight / 2 + li.offsetHeight / 2;
      const first = recs.querySelector<HTMLElement>(".coda-cml-shell-victim, .coda-cml-shell-mine");
      if (first) recs.scrollTop = first.offsetTop - recs.offsetTop - 8;
    }
    scrollTo = null;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onSubmit = (event: Event) => {
    event.preventDefault();
    const text = cmd.value.trim();
    if (!text || state.cmds.length >= MAX_COMMANDS) return;
    const s = runSession([...state.cmds, text]);
    if (s.error) {
      message = s.error.why;
    } else {
      state.cmds = [...state.cmds, text];
      state.focus = state.cmds.length - 1;
      message = "";
      cmd.value = "";
      scrollTo = "end";
    }
    recall = -1;
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.target !== cmd || !state.cmds.length) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    if (recall < 0) recall = state.cmds.length;
    recall = Math.max(0, Math.min(state.cmds.length, recall + (event.key === "ArrowUp" ? -1 : 1)));
    cmd.value = state.cmds[recall] ?? "";
  };

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button || !figure.contains(button)) return;
    if (button.classList.contains("coda-cml-shell-pick")) {
      const i = Number(button.dataset.cmd);
      state.focus = state.focus === i ? null : i;
      scrollTo = "focus";
    } else if (button.classList.contains("coda-cml-shell-jump")) {
      state.focus = Number(button.dataset.cmd);
      scrollTo = "focus";
    } else if (button.name === "undo") {
      state.cmds = state.cmds.slice(0, -1);
      state.focus = null;
      message = "";
    } else if (button.name === "clear") {
      state.cmds = [];
      state.focus = null;
      message = "";
    } else if (button.name === "example") {
      state.cmds = [...START];
      state.focus = null;
      message = "";
      scrollTo = "end";
    } else return;
    schedule();
  };

  const onChange = (event: Event) => {
    const box = event.target as HTMLInputElement;
    if (box.name !== "srv") return;
    if (box.checked) state.ticked.add(box.value);
    else state.ticked.delete(box.value);
    schedule();
  };

  const onInput = (event: Event) => {
    if (event.target === cmd && message) {
      message = "";
      part("status").textContent = status(state, derive(state));
    }
  };

  const form = part("prompt");
  form.addEventListener("submit", onSubmit);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  figure.addEventListener("input", onInput);
  enableControls(figure);
  // Back and forward navigation can restore earlier checkbox states.
  for (const box of figure.querySelectorAll<HTMLInputElement>('input[name="srv"]')) {
    if (box.checked) state.ticked.add(box.value);
    else state.ticked.delete(box.value);
  }
  draw();

  return () => {
    form.removeEventListener("submit", onSubmit);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("input", onInput);
    cancel();
  };
}
