// Browser side of the end-to-end check path: toggling a fault or a check on a
// component, or changing a link's loss rate, restarts the simulation, which
// runs in slices between frames and redraws the results as it goes.

import { enableControls, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { LINKS, SEED, advance, blank, cloneConfig, emptyStats, presetLossy, presetMit, type Config, type Link, type Stats } from "./model";
import { results, sendsText } from "./render";

const SLICE = 20_000;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.e2e-check-path");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let config: Config = presetMit();
  let stats: Stats = emptyStats();
  let rand = mulberry32(SEED);
  let frame = 0;

  const buttons = () => figure.querySelectorAll<HTMLButtonElement>("button.e2e-check-path-chip");

  /** Sets every control from the config. */
  const show = () => {
    for (const b of buttons()) {
      const site = b.dataset.site!;
      let on: boolean;
      if (b.name === "e2e") on = config.e2e;
      else if (b.name === "fault") on = config.fault[site as keyof Config["fault"]];
      else on = config.link[site as Link][b.name as "noise" | "hop" | "arq"];
      b.setAttribute("aria-pressed", String(on));
    }
    for (const s of figure.querySelectorAll<HTMLSelectElement>('select[name="loss"]')) s.value = String(config.link[s.dataset.site as Link].loss);
  };

  /** Reads the config back from the controls, which back/forward navigation may have restored. */
  const read = () => {
    const c = blank();
    for (const b of buttons()) {
      const on = b.getAttribute("aria-pressed") === "true";
      const site = b.dataset.site!;
      if (b.name === "e2e") c.e2e = on;
      else if (b.name === "fault") c.fault[site as keyof Config["fault"]] = on;
      else c.link[site as Link][b.name as "noise" | "hop" | "arq"] = on;
    }
    for (const s of figure.querySelectorAll<HTMLSelectElement>('select[name="loss"]')) c.link[s.dataset.site as Link].loss = Number(s.value);
    return c;
  };

  const paint = () => {
    part("results").innerHTML = results(config, stats);
    for (const l of LINKS) part(`sends-${l}`).innerHTML = sendsText(stats, l);
    figure.dataset.running = stats.done ? "" : "1";
  };

  const tick = () => {
    frame = 0;
    advance(config, rand, stats, SLICE);
    paint();
    if (!stats.done) frame = requestAnimationFrame(tick);
  };

  const restart = () => {
    if (frame) cancelAnimationFrame(frame);
    rand = mulberry32(SEED);
    stats = emptyStats();
    frame = requestAnimationFrame(tick);
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "preset") {
      config = b.value === "mit" ? presetMit() : b.value === "lossy" ? presetLossy() : blank();
      show();
    } else {
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      config = read();
    }
    restart();
  };
  const onChange = (event: Event) => {
    if ((event.target as Element).matches('select[name="loss"]')) {
      config = read();
      restart();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  const restored = read();
  if (JSON.stringify(restored) !== JSON.stringify(cloneConfig(config))) {
    config = restored;
    restart();
  }
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    if (frame) cancelAnimationFrame(frame);
  };
}
