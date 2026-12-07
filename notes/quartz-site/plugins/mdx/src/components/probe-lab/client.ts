// Browser side of the probe figure: keeps one 32-slot table, rebuilds it when
// the scheme, deletion method or fill changes, applies inserts, deletes and
// churn, and traces the lookup of the tapped slot.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { mulberry32 } from "../../shared/random";
import { Table, filled, keySequence, type DeleteMode, type Scheme } from "./model";
import { LG, MAXN, chart, grid, legend, nLabel, readout, simFor } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.htl");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  let scheme = (figure.dataset.scheme ?? "linear") as Scheme;
  let mode = (figure.dataset.mode ?? "shift") as DeleteMode;
  const seed = Number(figure.dataset.seed) || 1;
  const slider = input("n");
  let t: Table = filled(LG, scheme, mode, seed, Number(slider.value));
  let sel = -1;
  // Fresh keys for inserts come from a separate seeded sequence.
  const fresh = keySequence(seed ^ 0x1b873593, 1000);
  let freshAt = 0;
  const rnd = mulberry32(seed * 977 + 13);
  const isNarrow = () => figure.clientWidth < 520;
  let narrow = isNarrow();

  const nextKey = () => {
    for (;;) {
      const k = fresh[freshAt++ % fresh.length];
      if (!t.find(k).found) return k;
    }
  };
  const press = (name: string, value: string) => {
    for (const b of figure.querySelectorAll<HTMLButtonElement>(`button[name="${name}"]`)) b.setAttribute("aria-pressed", String(b.value === value));
  };
  const draw = () => {
    press("scheme", scheme);
    press("mode", t.mode);
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="mode"]')) b.disabled = scheme !== "linear";
    slider.value = String(Math.min(MAXN, t.n));
    output("n-out").value = nLabel(t.n, t.m);
    const v = { t, sel };
    part("grid").innerHTML = grid(v);
    for (const c of part("grid").querySelectorAll<HTMLButtonElement>("button")) c.disabled = false;
    part("readout").innerHTML = readout(v);
    part("legend").innerHTML = legend(scheme);
    part("chart").innerHTML = chart(t, simFor(scheme), narrow);
  };
  const { schedule, cancel } = frameScheduler(draw);
  const rebuild = () => {
    t = filled(LG, scheme, mode, seed, Number(slider.value));
    sel = -1;
    freshAt = 0;
    schedule();
  };
  const eraseOne = () => {
    let k = sel >= 0 ? t.slot[sel] : -1;
    if (k < 0) {
      const keys = t.keys();
      if (!keys.length) return;
      k = keys[Math.floor(rnd() * keys.length)];
    }
    t.erase(k);
  };
  const onClick = (e: Event) => {
    const target = (e.target as HTMLElement).closest("button");
    if (!target || !figure.contains(target)) return;
    const name = target.getAttribute("name");
    if (target.dataset.slot !== undefined) {
      const i = Number(target.dataset.slot);
      sel = sel === i ? -1 : i;
    } else if (name === "scheme") {
      scheme = target.value as Scheme;
      rebuild();
      return;
    } else if (name === "mode") {
      mode = target.value as DeleteMode;
      rebuild();
      return;
    } else if (name === "ins") {
      if (t.n < MAXN) t.insert(nextKey());
    } else if (name === "del") {
      eraseOne();
      sel = -1;
    } else if (name === "churn") {
      for (let i = 0; i < 16 && t.n > 0; i++) {
        sel = -1;
        eraseOne();
        t.insert(nextKey());
      }
    } else return;
    schedule();
  };
  const onInput = () => rebuild();
  const onResize = () => {
    const nw = isNarrow();
    if (nw !== narrow) {
      narrow = nw;
      schedule();
    }
  };
  figure.addEventListener("click", onClick);
  slider.addEventListener("input", onInput);
  window.addEventListener("resize", onResize);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    slider.removeEventListener("input", onInput);
    window.removeEventListener("resize", onResize);
  };
}
