// Browser side of the floating point clobber figure: fires the interrupt at
// the chosen store, flips the three switches, reruns the emulator, redraws.

import { enableControls, lookup } from "../../shared/dom";
import { storeWidth, type Switches } from "./model";
import { buffers, codeText, compute, initialState, summary, tickOffsets, traceRows, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fp-clobber");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const buf = part("buf");
  let state: State = initialState();

  const draw = (focusTick = false) => {
    const res = compute(state);
    buf.innerHTML = buffers(state, res);
    part("summary").innerHTML = summary(state, res);
    part("trace").innerHTML = traceRows(res);
    for (const k of ["fpu", "noSave", "copy"] as Array<keyof Switches>) {
      part(`code-${k}`).textContent = codeText(state, k);
      part(`code-${k}`).closest<HTMLElement>(".fpc-code")!.dataset.on = String(state.sw[k]);
    }
    if (focusTick)
      [...buf.querySelectorAll<SVGGElement>('.fpc-tick[tabindex="0"]')].find((g) => g.getClientRects().length > 0)?.focus();
  };

  const pick = (offset: number | null, focus = false) => {
    state = { ...state, offset };
    draw(focus);
  };

  const onClick = (event: MouseEvent) => {
    const tick = (event.target as Element).closest(".fpc-tick");
    if (tick) {
      pick(Number(tick.getAttribute("data-off")), true);
      return;
    }
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="none"]');
    if (b && !b.disabled) pick(null);
  };

  const onKey = (event: KeyboardEvent) => {
    const tick = (event.target as Element).closest(".fpc-tick");
    if (!tick) return;
    const offs = tickOffsets(state.sw);
    const cur = Number(tick.getAttribute("data-off"));
    const k = offs.indexOf(cur);
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = offs[Math.min(offs.length - 1, k + 1)];
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = offs[Math.max(0, k - 1)];
    else if (event.key === "Home") next = offs[0];
    else if (event.key === "End") next = offs[offs.length - 1];
    else if (event.key === "Enter" || event.key === " ") next = cur;
    if (next === null) return;
    event.preventDefault();
    pick(next, true);
  };

  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (!(input.name in state.sw)) return;
    const sw = { ...state.sw, [input.name]: input.checked } as Switches;
    // Keep the interrupt at the same store boundary, rounded down to the new store width.
    const w = storeWidth(sw);
    const offset = state.offset === null ? null : Math.floor(state.offset / w) * w;
    state = { sw, offset };
    draw();
  };

  figure.addEventListener("click", onClick);
  buf.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    buf.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
  };
}
