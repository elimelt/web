// Browser side of the switched-LAN figure. The frames view sends frames and
// toggles the spanning tree; the stp view steps through the protocol run and
// picks the link that fails.

import { enableControls, lookup } from "../../shared/dom";
import {
  FAILS,
  clearTables,
  diagram,
  frameNarration,
  inFlight,
  initialState,
  send,
  setFail,
  setStp,
  stepLabel,
  stpNarration,
  tables,
  timeline,
  type State,
} from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.sl");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const state: State = initialState({ preset: figure.dataset.preset, fail: figure.dataset.fail });

  const draw = () => {
    part("diagram").innerHTML = diagram(state);
    if (state.mode === "stp") {
      const last = state.run!.steps.length - 1;
      part("narration").innerHTML = stpNarration(state);
      part("timeline").innerHTML = timeline(state);
      output("clock").value = stepLabel(state);
      button("first").disabled = button("prev").disabled = state.step === 0;
      button("next").disabled = button("last").disabled = state.step === last;
      for (const l of FAILS) button(`fail-${l}`).setAttribute("aria-pressed", String(state.fail === l));
    } else {
      part("narration").innerHTML = frameNarration(state);
      part("inflight").innerHTML = inFlight(state);
      part("tables").innerHTML = tables(state);
      button("stp-on").setAttribute("aria-pressed", String(state.stp));
      button("stp-off").setAttribute("aria-pressed", String(!state.stp));
    }
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const n = b.name;
    if (state.mode === "stp") {
      const last = state.run!.steps.length - 1;
      if (n === "first") state.step = 0;
      else if (n === "prev") state.step = Math.max(0, state.step - 1);
      else if (n === "next") state.step = Math.min(last, state.step + 1);
      else if (n === "last") state.step = last;
      else if (n.startsWith("fail-")) {
        // keep the clock where it was, so switching the failed link compares the same moment
        const t = state.run!.steps[state.step].t;
        setFail(state, Number(n.slice(5)));
        state.step = Math.max(0, state.run!.steps.findLastIndex((s) => s.t <= t));
      } else return;
    } else {
      if (n === "stp-on") setStp(state, true);
      else if (n === "stp-off") setStp(state, false);
      else if (n === "clear") clearTables(state);
      else if (n.startsWith("send-")) {
        const [, s, d] = n.split("-");
        send(state, Number(s), d === "all" ? -1 : Number(d));
      } else return;
    }
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
