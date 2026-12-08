// Browser side of the within-stepper: step through an evaluation, or switch
// to another of the three.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { esc } from "../../shared/format";
import { MODES, run, type Mode } from "./model";
import { graphSvg, stateFor, stepLabel, tableHtml, tallyHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wst");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const ids = instancePrefix("wst");
  let state: State = stateFor(figure.dataset.mode, ids);

  // The narration reserves the height of its longest text over every step of
  // every evaluation at the current width, so the figure keeps one height as
  // the reader steps or switches evaluation, without the blank lines a fixed
  // reservation for the narrowest phone leaves at wider widths.
  const texts = MODES.flatMap((m) => run(m).map((s) => s.text));
  let reservedFor = -1;
  const reserve = () => {
    const p = part("narration");
    const w = p.clientWidth;
    if (!w || w === reservedFor) return;
    reservedFor = w;
    const probe = document.createElement("p");
    probe.className = p.className;
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${w}px;min-height:0`;
    figure.appendChild(probe);
    let h = 0;
    for (const t of texts) {
      probe.textContent = t;
      h = Math.max(h, probe.getBoundingClientRect().height);
    }
    probe.remove();
    p.style.minHeight = `${Math.ceil(h)}px`;
  };
  const ro = new ResizeObserver(reserve);
  ro.observe(figure);
  document.fonts?.ready.then(() => {
    reservedFor = -1;
    reserve();
  });

  const draw = () => {
    const s = state.steps[state.step];
    const last = state.steps.length - 1;
    part("graph").innerHTML = graphSvg(state);
    part("table").innerHTML = tableHtml(state);
    part("result").textContent = s.result;
    part("tally").innerHTML = tallyHtml(state);
    part("narration").innerHTML = esc(s.text);
    output("step").value = stepLabel(state);
    button("first").disabled = button("prev").disabled = state.step === 0;
    button("next").disabled = button("last").disabled = state.step === last;
    for (const m of MODES) button(m).setAttribute("aria-pressed", String(state.mode === m));
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const last = state.steps.length - 1;
    switch (b.name) {
      case "first":
        state.step = 0;
        break;
      case "prev":
        state.step = Math.max(0, state.step - 1);
        break;
      case "next":
        state.step = Math.min(last, state.step + 1);
        break;
      case "last":
        state.step = last;
        break;
      default:
        if (!MODES.includes(b.name as Mode)) return;
        state = stateFor(b.name, ids);
        figure.dataset.mode = state.mode;
    }
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  reserve();
  return () => {
    figure.removeEventListener("click", onClick);
    ro.disconnect();
  };
}
