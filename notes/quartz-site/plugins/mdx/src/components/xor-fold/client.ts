// Browser side of the XOR fold figure. Dragging a handle, or moving it with
// the arrow keys, changes one hidden unit; the hidden-space panel, the output
// line's linear program and the table are recomputed on every frame.

import { mulberry32 } from "../../shared/random";
import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { randomUnit } from "./model";
import { ARROW, fromPx, fromUnit, hiddenPanel, IN, initialHandles, inputPanel, table, type Handle } from "./render";

const clampIn = (v: number) => Math.min(IN.hi, Math.max(IN.lo, v));

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.xor-fold");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const input = part("input");
  let hs: [Handle, Handle] = initialHandles();
  let focus: string | null = null;
  const rand = mulberry32(2026);

  const draw = () => {
    const had = (document.activeElement as Element | null)?.closest?.("[data-h]")?.getAttribute("data-h") ?? null;
    input.innerHTML = inputPanel(hs, focus);
    part("hidden").innerHTML = hiddenPanel(hs);
    part("table").innerHTML = table(hs);
    if (had) input.querySelector<SVGGElement>(`[data-h="${had}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const setHandle = (key: string, fn: (h: Handle) => Handle) => {
    const k = Number(key[0]);
    const next = [...hs] as [Handle, Handle];
    next[k] = fn(hs[k]);
    hs = next;
    schedule();
  };

  /** Moves a handle to a point in input coordinates. */
  const moveTo = (key: string, x: number, y: number) =>
    setHandle(key, (h) => {
      if (key[1] === "p") return { p: [clampIn(x), clampIn(y)], w: h.w };
      let w: [number, number] = [(x - h.p[0]) / ARROW, (y - h.p[1]) / ARROW];
      const n = Math.hypot(w[0], w[1]);
      if (n < 0.25) w = n === 0 ? [0.25, 0] : [(w[0] / n) * 0.25, (w[1] / n) * 0.25];
      return { p: h.p, w };
    });

  let drag: { key: string; pointer: number } | null = null;
  const toInput = (event: PointerEvent): [number, number] | null => {
    const svg = input.querySelector<SVGSVGElement>("svg");
    const pt = svg && svgPoint(svg, event);
    return pt ? fromPx(pt.x, pt.y) : null;
  };
  const onDown = (event: PointerEvent) => {
    const g = (event.target as Element).closest("[data-h]");
    if (!g || event.button !== 0) return;
    drag = { key: g.getAttribute("data-h")!, pointer: event.pointerId };
    focus = drag.key;
    input.setPointerCapture(event.pointerId);
    event.preventDefault();
    schedule();
  };
  const onMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const p = toInput(event);
    if (p) moveTo(drag.key, p[0], p[1]);
  };
  const onUp = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag = null;
    if (input.hasPointerCapture(event.pointerId)) input.releasePointerCapture(event.pointerId);
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest("[data-h]");
    if (!g) return;
    const key = g.getAttribute("data-h")!;
    const d = event.shiftKey ? 0.01 : 0.05;
    if (key[1] === "p") {
      const moves: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
      const m = moves[event.key];
      if (!m) return;
      setHandle(key, (h) => ({ p: [clampIn(h.p[0] + m[0]), clampIn(h.p[1] + m[1])], w: h.w }));
    } else {
      const turn = event.key === "ArrowLeft" ? 1 : event.key === "ArrowRight" ? -1 : 0;
      const grow = event.key === "ArrowUp" ? 1.1 : event.key === "ArrowDown" ? 1 / 1.1 : 1;
      if (!turn && grow === 1) return;
      const a = ((event.shiftKey ? 1 : 5) * Math.PI) / 180;
      setHandle(key, (h) => {
        const c = Math.cos(turn * a);
        const s = Math.sin(turn * a);
        let w: [number, number] = [(c * h.w[0] - s * h.w[1]) * grow, (s * h.w[0] + c * h.w[1]) * grow];
        const n = Math.hypot(w[0], w[1]);
        if (n < 0.25) w = [(w[0] / n) * 0.25, (w[1] / n) * 0.25];
        return { p: h.p, w };
      });
    }
    event.preventDefault();
  };

  const onFocusIn = (event: FocusEvent) => {
    const key = (event.target as Element).closest?.("[data-h]")?.getAttribute("data-h") ?? null;
    if (key !== focus) {
      focus = key;
      schedule();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name === "reset") hs = initialHandles();
    else if (b.name === "random") {
      hs = [fromUnit(randomUnit(rand)), fromUnit(randomUnit(rand))];
    }
    schedule();
  };

  input.addEventListener("pointerdown", onDown);
  input.addEventListener("pointermove", onMove);
  input.addEventListener("pointerup", onUp);
  input.addEventListener("pointercancel", onUp);
  input.addEventListener("keydown", onKey);
  input.addEventListener("focusin", onFocusIn);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    cancel();
    input.removeEventListener("pointerdown", onDown);
    input.removeEventListener("pointermove", onMove);
    input.removeEventListener("pointerup", onUp);
    input.removeEventListener("pointercancel", onUp);
    input.removeEventListener("keydown", onKey);
    input.removeEventListener("focusin", onFocusIn);
    figure.removeEventListener("click", onClick);
  };
}
