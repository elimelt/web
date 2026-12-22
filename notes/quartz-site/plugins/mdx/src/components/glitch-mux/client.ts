// Browser side of the multiplexer glitch figure: delay badges on the gates
// change a delay, the consensus switch adds or removes the I·J gate, and the
// simulation reruns and redraws the waveforms.

import { enableControls, frameScheduler } from "../../shared/dom";
import { MAX_DELAY, simulate, type GateId } from "./model";
import { initial, readout, schematic, waves, wavesHeight, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.gm");
  if (!figure) return () => {};
  let s: State = initial({ delays: figure.dataset.delays, consensus: figure.dataset.consensus });
  const part = (n: string) => figure.querySelector<SVGSVGElement | HTMLElement>(`[data-part="${n}"]`)!;

  const draw = () => {
    const active = document.activeElement as Element | null;
    const fGate = active?.closest?.(".gm-badge")?.getAttribute("data-gate");
    const fAdd = active?.closest?.(".gm-add");
    const run = simulate(s.delays, s.consensus);
    part("schematic").innerHTML = schematic(s, true);
    part("readout").innerHTML = readout(s, run);
    const wv = part("waves");
    wv.setAttribute("viewBox", `0 0 440 ${wavesHeight(s)}`);
    wv.innerHTML = waves(s, run);
    if (fGate) part("schematic").querySelector<SVGGElement>(`.gm-badge[data-gate="${fGate}"]`)?.focus();
    if (fAdd) part("schematic").querySelector<SVGGElement>(".gm-add")?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const bump = (id: GateId, step: number) => {
    const d = ((s.delays[id] - 1 + step + MAX_DELAY) % MAX_DELAY) + 1;
    s = { ...s, delays: { ...s.delays, [id]: d } };
    schedule();
  };
  const toggle = () => {
    s = { ...s, consensus: !s.consensus };
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const t = event.target as Element;
    const b = t.closest(".gm-badge");
    if (b) return bump(b.getAttribute("data-gate") as GateId, 1);
    if (t.closest(".gm-add")) toggle();
  };
  const onKey = (event: KeyboardEvent) => {
    const t = event.target as Element;
    const b = t.closest(".gm-badge");
    const a = t.closest(".gm-add");
    const k = event.key;
    if (b && ["Enter", " ", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].includes(k)) {
      event.preventDefault();
      bump(b.getAttribute("data-gate") as GateId, k === "ArrowDown" || k === "ArrowLeft" ? -1 : 1);
    } else if (a && (k === "Enter" || k === " ")) {
      event.preventDefault();
      toggle();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
