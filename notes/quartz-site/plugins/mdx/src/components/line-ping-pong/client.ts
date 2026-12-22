// Browser side of the cache-line ping-pong figure. A core's button appends
// one access to the order, Undo and Clear edit it, and the setup radios
// replay the same order with another thread count or with the other cores
// reading. Both layouts are rerun from scratch after every change.

import { enableControls } from "../../shared/dom";
import { both, parseConfig, type Config } from "./model";
import { rowParts, rows, sequence, totals } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.lp");
  if (!figure) return () => {};
  const form = figure.querySelector<HTMLFormElement>("form.lp-set")!;
  const part = (name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`);
  const undo = figure.querySelector<HTMLButtonElement>('button[name="undo"]')!;
  const clear = figure.querySelector<HTMLButtonElement>('button[name="clear"]')!;
  const max = Number(figure.dataset.max) || 48;

  // Back and forward navigation can restore earlier radio values, so start
  // from what the form says (disabled radios are left out of FormData, so
  // the controls are enabled first).
  const read = (): Config => {
    const data = new FormData(form);
    return parseConfig(data.get("threads") ?? figure.dataset.threads, (data.get("mode") ?? (figure.dataset.readers === "true" ? "read" : "write")) === "read");
  };
  enableControls(figure);
  let cfg = read();
  let seq = (figure.dataset.seq ?? "").split(",").filter(Boolean).map(Number);
  let shownThreads = -1;

  // seq keeps every access entered; with two threads the accesses by cores 2
  // and 3 are hidden, and they return when the reader goes back to four.
  let shown = 0;
  const draw = () => {
    const run = both(cfg, seq);
    shown = run.schedule.length;
    if (shownThreads !== cfg.threads) {
      part("rows")!.innerHTML = rows(run.packed, run.padded, false);
      shownThreads = cfg.threads;
    }
    for (let c = 0; c < cfg.threads; c++) {
      const p = rowParts(run.packed, run.padded, c);
      part(`val${c}`)!.innerHTML = p.val;
      part(`pk${c}`)!.innerHTML = p.pk;
      part(`pd${c}`)!.innerHTML = p.pd;
      const b = figure.querySelector<HTMLButtonElement>(`button[data-core="${c}"]`)!;
      b.disabled = shown >= max;
      b.querySelector("span")!.textContent = run.packed.roles[c] === "write" ? "writes" : "reads";
    }
    part("seq")!.innerHTML = sequence(run.packed, run.padded);
    part("totals")!.innerHTML = totals(cfg, run.packed, run.padded);
    undo.disabled = clear.disabled = shown === 0;
  };

  const onClick = (ev: Event) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.dataset.core !== undefined) {
      if (shown < max) seq.push(Number(b.dataset.core));
    } else if (b === undo) {
      for (let i = seq.length - 1; i >= 0; i--)
        if (seq[i] < cfg.threads) {
          seq.splice(i, 1);
          break;
        }
    }
    else if (b === clear) seq = [];
    else return;
    const keep = b;
    draw();
    // Undo and Clear can disable themselves; leave focus somewhere useful.
    if (keep.disabled) figure.querySelector<HTMLButtonElement>('button[data-core="0"]')?.focus();
  };
  const onChange = () => {
    cfg = read();
    draw();
  };
  const onSubmit = (ev: Event) => ev.preventDefault();

  figure.addEventListener("click", onClick);
  form.addEventListener("change", onChange);
  form.addEventListener("submit", onSubmit);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    form.removeEventListener("change", onChange);
    form.removeEventListener("submit", onSubmit);
  };
}
