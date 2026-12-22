// Browser side of the RNA fold: typing recomputes the table and the arcs,
// clicking a base cycles it through A, C, G, U, and pointing at an arc or a
// cell (or moving through the table with the arrow keys) shows its traceback.

import { frameScheduler } from "../../shared/dom";
import { DEFAULT_SEQ, fold, sanitize, type Fold } from "./model";
import { readout, svg, type Focus } from "./render";

const CYCLE: Record<string, string> = { A: "C", C: "G", G: "U", U: "A" };

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rna-fold");
  if (!figure) return () => {};
  const plot = figure.querySelector<HTMLElement>('[data-part="plot"]')!;
  const out = figure.querySelector<HTMLElement>('[data-part="readout"]')!;
  const input = figure.querySelector<HTMLInputElement>('input[name="seq"]')!;
  const restore = figure.querySelector<HTMLButtonElement>('button[name="restore"]')!;
  const initial = figure.dataset.seq || DEFAULT_SEQ;
  let f: Fold = fold(sanitize(input.value) || initial);
  let focus: Focus = null;
  let refocus: "grid" | { t: number; j: number } | null = null;
  /** True after a key press in the figure, until the pointer moves again. */
  let keyboard = false;

  const draw = () => {
    const keep = refocus;
    plot.innerHTML = svg(f, focus, false);
    out.innerHTML = readout(f, focus);
    if (keep === "grid") plot.querySelector<SVGGElement>(".rna-fold-grid")?.focus({ preventScroll: true });
    else if (keep) plot.querySelector<SVGGElement>(`.rna-fold-arc[data-t="${keep.t}"][data-j="${keep.j}"][tabindex]`)?.focus({ preventScroll: true });
    refocus = keep;
  };
  const frame = frameScheduler(draw);
  const setFocus = (next: Focus) => {
    const same = JSON.stringify(next) === JSON.stringify(focus);
    focus = next;
    if (!same) frame.schedule();
  };
  const setSeq = (seq: string) => {
    f = fold(seq);
    focus = null;
    frame.schedule();
  };

  const onInput = () => {
    const clean = sanitize(input.value);
    if (clean !== input.value) {
      const pos = sanitize(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
      input.value = clean;
      input.setSelectionRange(pos, pos);
    }
    setSeq(clean);
  };

  const onOver = (event: PointerEvent) => {
    if (keyboard) return;
    const t = event.target as Element;
    const a = t.closest(".rna-fold-arc[tabindex]");
    if (a) return setFocus({ kind: "pair", t: Number(a.getAttribute("data-t")), j: Number(a.getAttribute("data-j")) });
    const c = t.closest(".rna-fold-cell");
    if (c) return setFocus({ kind: "cell", i: Number(c.getAttribute("data-i")), j: Number(c.getAttribute("data-j")) });
  };
  const onLeave = () => {
    if (!keyboard) setFocus(null);
  };
  const onPointerMove = () => {
    keyboard = false;
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest(".rna-fold-base");
    if (!b) return;
    const k = Number(b.getAttribute("data-k"));
    const seq = f.seq.slice(0, k) + CYCLE[f.seq[k]] + f.seq.slice(k + 1);
    input.value = seq;
    setSeq(seq);
  };

  const onKey = (event: KeyboardEvent) => {
    keyboard = true;
    const t = event.target as Element;
    if (!t.closest(".rna-fold-grid")) return;
    const n = f.n;
    if (!n) return;
    let { i, j } = focus?.kind === "cell" ? focus : { i: 0, j: n - 1 };
    const len = j - i;
    if (event.key === "ArrowLeft") {
      if (i > 0) (i -= 1), (j -= 1);
    } else if (event.key === "ArrowRight") {
      if (j < n - 1) (i += 1), (j += 1);
    } else if (event.key === "ArrowUp") {
      if (len > 0) j -= 1;
    } else if (event.key === "ArrowDown") {
      if (j < n - 1) j += 1;
      else if (i > 0) i -= 1;
    } else if (event.key === "Home") {
      i = 0;
      j = n - 1;
    } else return;
    event.preventDefault();
    refocus = "grid";
    setFocus({ kind: "cell", i, j });
  };
  const onFocusIn = (event: FocusEvent) => {
    const t = event.target as Element;
    if (t.closest?.(".rna-fold-grid")) {
      refocus = "grid";
      if (focus?.kind !== "cell") setFocus({ kind: "cell", i: 0, j: f.n - 1 });
    } else {
      const a = t.closest?.(".rna-fold-arc[tabindex]");
      if (a) {
        const p = { t: Number(a.getAttribute("data-t")), j: Number(a.getAttribute("data-j")) };
        refocus = p;
        setFocus({ kind: "pair", ...p });
      }
    }
  };
  let blurTimer = 0;
  const onFocusOut = () => {
    clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      if (plot.contains(document.activeElement)) return;
      refocus = null;
      setFocus(null);
    }, 50);
  };
  const onRestore = () => {
    input.value = initial;
    setSeq(initial);
  };

  input.addEventListener("input", onInput);
  plot.addEventListener("pointerover", onOver);
  plot.addEventListener("pointerleave", onLeave);
  plot.addEventListener("pointermove", onPointerMove);
  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusin", onFocusIn);
  plot.addEventListener("focusout", onFocusOut);
  restore.addEventListener("click", onRestore);
  input.disabled = false;
  restore.disabled = false;
  draw();

  return () => {
    input.removeEventListener("input", onInput);
    plot.removeEventListener("pointerover", onOver);
    plot.removeEventListener("pointerleave", onLeave);
    plot.removeEventListener("pointermove", onPointerMove);
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusin", onFocusIn);
    plot.removeEventListener("focusout", onFocusOut);
    restore.removeEventListener("click", onRestore);
    frame.cancel();
    clearTimeout(blurTimer);
  };
}
