// Browser side of the Spectre replay: switches the victim, moves the number
// of rounds counted, and picks the secret byte shown in the grid.

import { enableControls, frameScheduler, instancePrefix, lookup } from "../../shared/dom";
import { MODES, type Mode } from "./model";
import { gridHtml, histHtml, histStats, infoHtml, scoreText, stringsHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.spx");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const { part, input, output, button } = lookup(figure);
  const slider = input("rounds"), out = output("rounds");

  // ids are page-global: give this copy of the figure its own
  const body = figure.querySelector<HTMLElement>(".spx-body");
  if (body) {
    body.id = instancePrefix("spx-body");
    figure.querySelectorAll("[aria-controls]").forEach((el) => el.setAttribute("aria-controls", body.id));
  }

  let all = false;
  const sched = frameScheduler(() => {
    if (all) {
      part("hist").innerHTML = histHtml(s);
      part("histstats").textContent = histStats(s);
      MODES.forEach((m) => button(`mode-${m}`).setAttribute("aria-pressed", String(m === s.mode)));
      all = false;
    }
    part("strings").innerHTML = stringsHtml(s);
    part("score").textContent = scoreText(s);
    part("grid").innerHTML = gridHtml(s);
    part("info").innerHTML = infoHtml(s);
    figure.querySelectorAll<HTMLButtonElement>("button.spx-ch").forEach((b) => (b.disabled = false));
  });

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.dataset.k !== undefined) {
      s.k = Number(b.dataset.k);
    } else if (b.name.startsWith("mode-")) {
      s.mode = b.name.slice(5) as Mode;
      all = true;
    } else return;
    sched.schedule();
  };
  const onInput = () => {
    s.R = Number(slider.value);
    out.textContent = String(s.R);
    sched.schedule();
  };
  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
    sched.cancel();
  };
}
