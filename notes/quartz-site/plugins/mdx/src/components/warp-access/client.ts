// Browser side of the warp memory-access figure: sliders and buttons change
// the access pattern; the grid, bars and readout are redrawn from render.ts.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { PRESETS, presetKey, reductionStep, type Kernel, type State, type TileAccess } from "./model";
import { barScale, barScaleText, barsHtml, gridHtml, readout, stepText } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wa");
  if (!figure) return () => {};
  const key = presetKey(figure.dataset.preset);
  const { part } = lookup(figure);
  const st: State = { ...PRESETS[key].state };
  const sliders = ["stride", "offset", "pitch", "step"] as const;

  const draw = () => {
    const text = readout(key, st);
    const grid = part("grid");
    grid.innerHTML = gridHtml(key, st);
    grid.setAttribute("aria-label", text);
    if (PRESETS[key].barMax) {
      part("bars").innerHTML = barsHtml(key, st);
      part("bars-scale").textContent = barScaleText(barScale(key, st));
    }
    part("readout").textContent = text;
    for (const name of sliders) {
      const input = figure.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      const out = figure.querySelector<HTMLOutputElement>(`output[name="${name}-out"]`);
      if (!input || !out) continue;
      const value = name === "step" ? stepText(st.step, reductionStep(st.kernel, st.step).s) : String(st[name]);
      input.value = String(st[name]);
      out.value = value;
      input.setAttribute("aria-valuetext", name === "pitch" ? `pitch ${st.pitch} words` : name === "step" ? value : `${name} ${value}`);
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[data-access]")) {
      b.setAttribute("aria-pressed", String(b.dataset.access === st.access));
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[data-kernel]")) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.kernel) === st.kernel));
    }
  };
  const frame = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    if (!figure.contains(t) || !(sliders as readonly string[]).includes(t.name)) return;
    st[t.name as (typeof sliders)[number]] = Number(t.value);
    frame.schedule();
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.dataset.access) st.access = b.dataset.access as TileAccess;
    else if (b.dataset.kernel) st.kernel = Number(b.dataset.kernel) as Kernel;
    else return;
    frame.schedule();
  };

  enableControls(figure);
  draw();
  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  return () => {
    frame.cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
  };
}
