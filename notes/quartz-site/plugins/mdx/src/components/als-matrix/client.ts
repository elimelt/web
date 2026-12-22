// Browser side of the ALS figure. Setting or clearing a rating, moving the
// regularization slider or switching biases refits ALS from the previous
// solution; the matrix outlines the empty cells whose prediction moved by
// more than 0.25, and the plot draws each vector's move as a trail.

import { frameScheduler, lookup } from "../../shared/dom";
import { fit, predictions } from "./model";
import { initialView, matrix, plot, score, sliderToLambda, status, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.als-matrix");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const picker = part("picker");
  const slider = input("lambda");
  const biases = input("biases");
  let v: View = initialView();
  let cursor: [number, number] = [0, 0];
  let open: [number, number] | null = null;
  let full = true;

  const cellAt = (u: number, i: number) => part("matrix").querySelector<HTMLButtonElement>(`.alm-cell[data-u="${u}"][data-i="${i}"]`);

  const draw = () => {
    const hadFocus = figure.contains(document.activeElement) && (document.activeElement as Element).classList.contains("alm-cell");
    if (full) {
      part("matrix").innerHTML = matrix(v, true, cursor);
      part("status").textContent = status(v);
      output("lambda").value = String(v.p.lambda);
      slider.setAttribute("aria-valuetext", String(v.p.lambda));
      full = false;
      if (hadFocus) cellAt(...cursor)?.focus();
    }
    part("plot").innerHTML = plot(v);
    part("score").innerHTML = score(v);
  };
  const { schedule, cancel } = frameScheduler(draw);

  /** Applies a change to the ratings or parameters and refits from the current factors. */
  const refit = (change: (v: View) => Pick<View, "R" | "p">, edited: [number, number] | null) => {
    const next = change(v);
    const { F, sweeps } = fit(next.R, next.p, v.F);
    v = { ...v, ...next, F, sweeps, before: predictions(v.F, v.p), prevF: v.F, edited };
    full = true;
    schedule();
  };

  const rate = (u: number, i: number, r: number) => {
    if (v.R[u][i] === r) return;
    refit((old) => ({ R: old.R.map((row, a) => row.map((x, b) => (a === u && b === i ? r : x))), p: old.p }), [u, i]);
  };

  const closePicker = (refocus: boolean) => {
    if (!open) return;
    const [u, i] = open;
    open = null;
    picker.hidden = true;
    if (refocus) cellAt(u, i)?.focus();
  };

  const openPicker = (cell: HTMLButtonElement) => {
    const u = Number(cell.dataset.u);
    const i = Number(cell.dataset.i);
    open = [u, i];
    const wrap = part("matrix").getBoundingClientRect();
    const box = cell.getBoundingClientRect();
    picker.hidden = false;
    const width = picker.offsetWidth;
    const left = Math.max(0, Math.min(box.left - wrap.left + box.width / 2 - width / 2, wrap.width - width));
    picker.style.left = `${left}px`;
    picker.style.top = `${box.bottom - wrap.top + 4}px`;
    picker.querySelector<HTMLButtonElement>(`button[value="${v.R[u][i] || 3}"]`)?.focus();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const cell = target.closest<HTMLButtonElement>(".alm-cell");
    if (cell) {
      cursor = [Number(cell.dataset.u), Number(cell.dataset.i)];
      if (open && open[0] === cursor[0] && open[1] === cursor[1]) closePicker(true);
      else openPicker(cell);
      return;
    }
    const pick = target.closest<HTMLButtonElement>('button[name="rate"]');
    if (pick && open) {
      const [u, i] = open;
      closePicker(false);
      cursor = [u, i];
      rate(u, i, Number(pick.value));
      if (v.R[u][i] === Number(pick.value)) cellAt(u, i)?.focus();
      return;
    }
    if (open && !picker.contains(target)) closePicker(false);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && open) {
      closePicker(true);
      event.preventDefault();
      return;
    }
    const cell = (event.target as Element).closest<HTMLButtonElement>(".alm-cell");
    if (!cell) return;
    const u = Number(cell.dataset.u);
    const i = Number(cell.dataset.i);
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[event.key]) {
      const nu = Math.max(0, Math.min(v.R.length - 1, u + moves[event.key][0]));
      const ni = Math.max(0, Math.min(v.R[0].length - 1, i + moves[event.key][1]));
      cell.tabIndex = -1;
      const next = cellAt(nu, ni)!;
      next.tabIndex = 0;
      next.focus();
      cursor = [nu, ni];
    } else if (/^[1-5]$/.test(event.key)) {
      cursor = [u, i];
      rate(u, i, Number(event.key));
    } else if (event.key === "Delete" || event.key === "Backspace" || event.key === "0") {
      cursor = [u, i];
      rate(u, i, 0);
    } else return;
    event.preventDefault();
  };

  const onHover = (event: Event) => {
    const cell = (event.target as Element).closest<HTMLButtonElement>(".alm-cell");
    const hot: [number, number] | null = cell ? [Number(cell.dataset.u), Number(cell.dataset.i)] : null;
    if (hot?.[0] === v.hot?.[0] && hot?.[1] === v.hot?.[1]) return;
    v = { ...v, hot };
    schedule();
  };
  const onLeave = () => {
    if (figure.contains(document.activeElement) && document.activeElement?.classList.contains("alm-cell")) return;
    v = { ...v, hot: null };
    schedule();
  };

  const onInput = (event: Event) => {
    if (event.target === slider) {
      const lambda = sliderToLambda(Number(slider.value));
      if (lambda !== v.p.lambda) refit((old) => ({ R: old.R, p: { ...old.p, lambda } }), null);
    } else if (event.target === biases) {
      refit((old) => ({ R: old.R, p: { ...old.p, biases: biases.checked } }), null);
    }
  };

  const matrixEl = part("matrix");
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("input", onInput);
  matrixEl.addEventListener("pointermove", onHover);
  matrixEl.addEventListener("focusin", onHover);
  matrixEl.addEventListener("pointerleave", onLeave);
  for (const b of picker.querySelectorAll("button")) b.disabled = false;
  slider.disabled = false;
  biases.disabled = false;
  // Back and forward navigation can restore the controls' values, so start from them.
  const restored = { lambda: sliderToLambda(Number(slider.value)), biases: biases.checked };
  if (restored.lambda !== v.p.lambda || restored.biases !== v.p.biases) {
    const p = { ...v.p, ...restored };
    const { F, sweeps } = fit(v.R, p);
    v = { ...v, p, F, sweeps };
  }
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("input", onInput);
    matrixEl.removeEventListener("pointermove", onHover);
    matrixEl.removeEventListener("focusin", onHover);
    matrixEl.removeEventListener("pointerleave", onLeave);
    cancel();
  };
}
