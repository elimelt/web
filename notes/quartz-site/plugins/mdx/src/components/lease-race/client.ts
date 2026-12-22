// Browser side of the lease race: a client's button runs its next operation
// under all three protocols, Undo drops the last move, Clear empties the
// schedule, and the example buttons load a schedule that produces a race.

import { enableControls, lookup } from "../../shared/dom";
import { EXAMPLES, exampleKey, isClient, MAX_MOVES, parseSchedule, play } from "./model";
import { ariaLabel, clients, count, log, note, state } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lsrc");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  let schedule = parseSchedule(figure.dataset.schedule);

  const draw = (focusId?: string) => {
    const run = play(schedule);
    part("state").innerHTML = state(run);
    part("clients").innerHTML = clients(run, false);
    part("log").innerHTML = log(run);
    part("logwrap").scrollTop = 0;
    const n = note(run);
    part("note").textContent = n.text;
    part("note").dataset.tone = n.tone;
    part("count").textContent = count(run);
    figure.setAttribute("aria-label", ariaLabel(run));
    button("undo").disabled = schedule.length === 0;
    button("clear").disabled = schedule.length === 0;
    // The client rows are redrawn, so give focus back to the button that was pressed.
    if (focusId) figure.querySelector<HTMLButtonElement>(`button[name="client"][value="${focusId}"]`)?.focus();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b) || b.disabled) return;
    if (b.name === "client" && isClient(b.value)) {
      if (schedule.length >= MAX_MOVES) return;
      schedule = [...schedule, b.value];
      draw(b.value);
      return;
    }
    if (b.name === "undo") schedule = schedule.slice(0, -1);
    else if (b.name === "clear") schedule = [];
    else if (b.name === "example") schedule = EXAMPLES[exampleKey(b.value)].schedule.slice();
    else return;
    draw();
    if (b.disabled) button("example").focus();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
