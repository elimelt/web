// Browser side of the constrained-decoding figure: fetches the recorded trees
// when the figure first scrolls into view, then recomputes both distributions
// for the chosen prompt and lets the reader walk the token tree.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import type { Tree } from "./model";
import { draw, type ViewState } from "./view";

let cached: Promise<Tree> | null = null;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.mt");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const ds = figure.dataset;
  const st: ViewState = { prompt: Number(ds.prompt ?? 0), node: Number(ds.node ?? 0) };
  let tree: Tree | null = null;

  const redraw = () => {
    if (!tree) return;
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="prompt"]'))
      b.setAttribute("aria-pressed", String(Number(b.dataset.v) === st.prompt));
    const out = draw(tree, st);
    part("context").innerHTML = out.context;
    part("bars").innerHTML = out.bars;
    part("explorer").innerHTML = out.explorer;
    part("readout").innerHTML = out.readout;
    enableControls(figure);
  };
  const { schedule, cancel } = frameScheduler(redraw);

  const onClick = (ev: Event) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b) || b.disabled) return;
    const v = Number(b.dataset.v ?? 0);
    if (b.name === "prompt") {
      st.prompt = v;
      st.node = 0;
    }
    if (b.name === "node") st.node = v;
    schedule();
  };
  figure.addEventListener("click", onClick);

  let alive = true;
  let started = false;
  const start = () => {
    started = true;
    cached ??= fetch(ds.src ?? "").then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    cached
      .then((d) => {
        if (!alive) return;
        tree = d;
        redraw();
      })
      .catch((e: unknown) => {
        cached = null;
        if (alive) part("readout").insertAdjacentHTML("beforeend", `<p>The recorded trees did not load (${(e as Error).message}).</p>`);
      });
  };
  const stop = whenVisible(figure, (v) => {
    if (v && !started) start();
  });
  return () => {
    alive = false;
    stop();
    cancel();
    figure.removeEventListener("click", onClick);
  };
}
