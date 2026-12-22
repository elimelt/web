// Browser side of Maekawa's quorum matrix: toggling a cell, a requester, the
// size or the starting quorums recomputes the intersection check and the
// deadlock search, and redraws the matrix, the wait-for graph and the report.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { MAX_N, MIN_N, PRESETS } from "./model";
import { cycleSvg, deadlockText, derive, initialState, intersection, matrix, sizeSelect, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.maekawa-grid");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let state: State = initialState(figure.dataset.preset);

  const draw = () => {
    const active = document.activeElement as HTMLElement | null;
    let twin: string | null = null;
    if (active && figure.contains(active)) {
      if (active.dataset.v !== undefined) twin = `button[data-i="${active.dataset.i}"][data-v="${active.dataset.v}"]`;
      else if (active instanceof HTMLInputElement) twin = `input[name="req"][value="${active.value}"]`;
      else if (active instanceof HTMLSelectElement) twin = `select[name="${active.name}"]`;
      else if (active instanceof HTMLButtonElement) twin = `button[name="${active.name}"]`;
    }
    const d = derive(state);
    part("controls").innerHTML = sizeSelect(state, true);
    part("matrix").innerHTML = matrix(state, d, true);
    part("cycle").innerHTML = cycleSvg(state, d);
    part("safety").innerHTML = intersection(state, d);
    part("deadlock").innerHTML = deadlockText(state, d);
    if (twin) figure.querySelector<HTMLElement>(twin)?.focus({ preventScroll: true });
  };
  const { schedule, cancel } = frameScheduler(draw);

  const resize = (n: number) => {
    const q = Array.from({ length: n }, (_, i) => (state.q[i] ?? [i]).filter((v) => v < n));
    state = { q, requesting: Array.from({ length: n }, (_, i) => state.requesting[i] ?? true), preset: "" };
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || !figure.contains(b) || b.disabled) return;
    if (b.dataset.v !== undefined) {
      const i = Number(b.dataset.i);
      const v = Number(b.dataset.v);
      const row = state.q[i];
      state.q = state.q.map((r, k) => (k !== i ? r : row.includes(v) ? r.filter((x) => x !== v) : [...r, v].sort((a, c) => a - c)));
      state.preset = "";
    } else if (b.name === "diagonal") {
      state = { q: state.q.map((_, i) => [i]), requesting: state.requesting, preset: "" };
    } else return;
    schedule();
  };

  const onChange = (event: Event) => {
    const t = event.target as HTMLInputElement | HTMLSelectElement;
    if (t.name === "req") {
      state.requesting = state.requesting.map((on, i) => (i === Number(t.value) ? (t as HTMLInputElement).checked : on));
    } else if (t.name === "n") {
      const n = Math.max(MIN_N, Math.min(MAX_N, Number(t.value)));
      resize(n);
    } else if (t.name === "preset") {
      if (!(t.value in PRESETS)) return;
      state = initialState(t.value);
    } else return;
    schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    cancel();
  };
}
