// Browser side of the clock synchronization figure: the graph buttons, the two
// sliders and the reseed button change the run, and the chart and readout are
// recomputed from the model.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { run, TAU_STEPS, XI_STEPS_US, type Topology } from "./model";
import { chart, initialState, PHONE_PX, readout, secs, W, W_NARROW } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.csync");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form.csync-controls")!;
  const p = initialState({ topology: figure.dataset.topology, tau: figure.dataset.tau, xi: figure.dataset.xi, seed: figure.dataset.seed });

  const sync = () => {
    for (const b of form.querySelectorAll<HTMLButtonElement>('button[name="topology"]')) {
      b.setAttribute("aria-pressed", String(b.value === p.topology));
    }
    const xiUs = Math.round(p.xi * 1e6);
    output("tau-out").value = secs(p.tau);
    output("xi-out").value = `${xiUs} µs`;
    input("tau").setAttribute("aria-valuetext", secs(p.tau));
    input("xi").setAttribute("aria-valuetext", `${xiUs} microseconds`);
  };
  const { schedule, cancel } = frameScheduler(() => {
    sync();
    const r = run(p);
    part("chart").innerHTML = chart(r, phone.matches ? W_NARROW : W);
    part("readout").innerHTML = readout(r);
  });

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "topology") p.topology = b.value as Topology;
    else if (b.name === "reseed") p.seed = (p.seed * 1103515245 + 12345) >>> 0;
    else return;
    schedule();
  };
  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    const v = Number(el.value);
    if (el.name === "tau") p.tau = TAU_STEPS[v];
    else if (el.name === "xi") p.xi = XI_STEPS_US[v] * 1e-6;
    else return;
    schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  // The build renders the wide layout. On a phone the chart box takes the
  // narrow layout's aspect ratio in CSS (same breakpoint), and the script
  // redraws in the narrow coordinate system so the labels stay legible.
  const phone = window.matchMedia(`(max-width: ${PHONE_PX}px)`);
  const onPhone = () => schedule();
  phone.addEventListener("change", onPhone);
  if (phone.matches) schedule();

  enableControls(figure);
  figure.addEventListener("click", onClick);
  form.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  return () => {
    cancel();
    phone.removeEventListener("change", onPhone);
    figure.removeEventListener("click", onClick);
    form.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
  };
}
