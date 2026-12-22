// Browser side of the TLB shootdown figure. A change to any CPU's menu reruns
// build() for the new starting states and redraws every row's cells, the
// summary and the numbered steps; the menus themselves stay in place.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, build, isRemote, type Remote } from "./model";
import { cells, steps, summary } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tlbsd");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const preset = PRESETS[figure.dataset.preset ?? "mixed"] ?? PRESETS.mixed;
  const selects = [1, 2, 3].map((i) => {
    const s = figure.querySelector<HTMLSelectElement>(`select[name="cpu${i}"]`);
    if (!s) throw new Error(`figure has no select cpu${i}`);
    return s;
  });
  const rows = [0, 1, 2, 3].map((i) => {
    const r = figure.querySelector<HTMLTableRowElement>(`tr[data-cpu="${i}"]`);
    if (!r) throw new Error(`figure has no row for CPU ${i}`);
    return r;
  });
  // Browsers may restore a select's value on reload, so read the current values.
  const remotes = (): Remote[] => selects.map((s, i) => (isRemote(s.value) ? s.value : preset[i]));

  const draw = () => {
    const frames = build(remotes());
    cells(frames).forEach((html, i) => {
      for (const td of rows[i].querySelectorAll("td")) td.remove();
      rows[i].insertAdjacentHTML("beforeend", html);
    });
    part("summary").innerHTML = summary(frames);
    part("steps").innerHTML = steps(frames);
  };

  for (const s of selects) s.addEventListener("change", draw);
  enableControls(figure);
  draw();
  return () => {
    for (const s of selects) s.removeEventListener("change", draw);
  };
}
