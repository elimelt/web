// Browser side of the lease failover figure: the buttons and the slider change
// the setting, and the timeline, legend and readout are recomputed.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { PRESETS, presetKey, simulate, type Outcome, type Setting } from "./model";
import { chart, describe, legend, NARROW_PX, pick, readout, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lf");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.lf-controls")!;
  const s: Setting = { ...PRESETS[presetKey(figure.dataset.preset)].setting };
  let narrow = figure.clientWidth > 0 && figure.clientWidth < NARROW_PX;

  let current: Outcome = simulate(s);
  const detail = part("detail");

  const draw = () => {
    for (const b of form.querySelectorAll<HTMLButtonElement>("button")) {
      const on = b.name === "sync" ? s.sync === (b.value === "1") : s.lease === (b.value === "1");
      b.setAttribute("aria-pressed", String(on));
    }
    const o = simulate(s);
    current = o;
    detail.textContent = "";
    part("plot").innerHTML = chart(o, narrow ? W_NARROW : W);
    part("legend").innerHTML = legend(s);
    part("readout").innerHTML = readout(o);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !form.contains(b)) return;
    if (b.name === "sync") s.sync = b.value === "1";
    else if (b.name === "lease") s.lease = b.value === "1";
    schedule();
  };
  const slider = input("at");
  const onInput = () => {
    s.at = Number(slider.value);
    output("at-out").value = `${s.at} ms`;
    slider.setAttribute("aria-valuetext", `${s.at} ms`);
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();
  // A tap (or click) on a client's lane shows the nearest operation's details,
  // which a hover shows as the bar's title.
  const plot = part("plot");
  const onTap = (event: MouseEvent) => {
    const svg = plot.querySelector<SVGSVGElement>("svg");
    if (!svg) return;
    const p = svgPoint(svg, event);
    if (!p) return;
    const op = pick(current, svg.viewBox.baseVal.width, p.x, p.y);
    detail.textContent = op ? describe(current, op) : "";
  };

  // The build renders the wide layout; a narrow figure redraws with a smaller
  // coordinate system so the labels stay legible.
  const ro = new ResizeObserver(() => {
    const now = figure.clientWidth < NARROW_PX;
    if (now !== narrow) {
      narrow = now;
      schedule();
    }
  });
  ro.observe(figure);
  if (narrow) schedule();

  enableControls(figure);
  form.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  plot.addEventListener("click", onTap);
  return () => {
    plot.removeEventListener("click", onTap);
    cancel();
    ro.disconnect();
    form.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
