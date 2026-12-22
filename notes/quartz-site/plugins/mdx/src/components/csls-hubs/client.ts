// Browser side of the CSLS hubs figure. The build drew the default note; the
// script fetches the exported similarity matrix (about 200 KB) when the
// figure comes near the viewport, computes CSLS and both sets of top-10 lists,
// and redraws when the reader picks another note.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { figureBody } from "./draw";
import { analyze, decode, type Analysis, type Corpus, type Raw } from "./model";

let cached: Promise<{ c: Corpus; a: Analysis }> | null = null;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.csls-hubs");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="query"]')!;
  let q = Number(figure.dataset.q ?? 0);
  let d: { c: Corpus; a: Analysis } | null = null;
  let alive = true;

  const draw = () => {
    if (!d) return;
    const focused = (document.activeElement as HTMLButtonElement | null)?.closest?.("button[name=q]") ?? null;
    const rows = [...part("cols").querySelectorAll<HTMLButtonElement>(".csls-hubs-row")];
    const at = focused ? rows.indexOf(focused) : -1;
    const hub = focused?.classList.contains("csls-hubs-hub") ?? false;
    const body = figureBody(d.c, d.a, q);
    part("cols").innerHTML = body.cols;
    part("hist").innerHTML = body.hist;
    part("read").innerHTML = body.read;
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name=q]")) b.disabled = false;
    select.value = String(q);
    // Keep keyboard focus where it was: on the hub, or on the same row position of the new lists.
    if (hub) part("hist").querySelector<HTMLButtonElement>(`.csls-hubs-hub[value="${q}"]`)?.focus();
    else if (at >= 0) part("cols").querySelectorAll<HTMLButtonElement>(".csls-hubs-row")[at]?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);
  const pick = (j: number) => {
    q = j;
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name=q]");
    if (b && !b.disabled && d) pick(Number(b.value));
  };
  const onSelect = () => pick(Number(select.value));

  const stopWatching = whenVisible(figure, (visible) => {
    if (!visible || d) return;
    stopWatching();
    cached ??= fetch(figure.dataset.src || "csls-hubs.json")
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json() as Promise<Raw>;
      })
      .then((raw) => {
        const c = decode(raw);
        return { c, a: analyze(c) };
      });
    cached
      .then((data) => {
        if (!alive) return;
        d = data;
        figure.addEventListener("click", onClick);
        select.addEventListener("change", onSelect);
        enableControls(figure);
        figure.dataset.live = "true";
        draw();
      })
      .catch((err) => {
        cached = null;
        part("read").insertAdjacentHTML("beforeend", `<p class="csls-hubs-error">The similarity data didn't load (${(err as Error).message}).</p>`);
      });
  });

  return () => {
    alive = false;
    stopWatching();
    cancel();
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onSelect);
  };
}
