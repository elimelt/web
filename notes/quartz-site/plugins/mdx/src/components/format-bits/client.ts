// Browser side of the format bits figure: bit cells flip one bit, the number
// lines move to the nearest or the neighbouring code, the text box rounds a
// typed number, and the scale buttons slide the whole grid by a power of two.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { FORMATS, SCALE_MAX, SCALE_MIN, decode, encode, type FormatId } from "./model";
import { bitsHtml, formulaHtml, initialState, lines, parseReal, plots, roundingHtml, scaleHtml, spreadText, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.format-bits");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const typed = input("typed");
  const s: State = initialState({ format: figure.dataset.format });
  let focusRow: string | null = null;

  const draw = () => {
    const focusedBit = (document.activeElement as HTMLElement | null)?.closest?.(".format-bits-bit")?.getAttribute("data-bit");
    part("bits").innerHTML = bitsHtml(s, false);
    part("formula").innerHTML = formulaHtml(s);
    part("round").innerHTML = roundingHtml(s);
    part("plot").innerHTML = plots(s);
    part("spread").textContent = spreadText(s);
    part("scale").innerHTML = scaleHtml(s);
    figure.dataset.format = s.fmt;
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="fmt"]')) b.setAttribute("aria-pressed", String(b.value === s.fmt));
    figure.querySelector<HTMLButtonElement>('button[name="scale-down"]')!.disabled = s.scale <= SCALE_MIN;
    figure.querySelector<HTMLButtonElement>('button[name="scale-up"]')!.disabled = s.scale >= SCALE_MAX;
    if (focusedBit) part("bits").querySelector<HTMLButtonElement>(`[data-bit="${focusedBit}"]`)?.focus();
    if (focusRow) visibleSvg()?.querySelector<SVGRectElement>(`[data-row="${focusRow}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);
  /** The number-line SVG the layout shows (desktop or phone). */
  const visibleSvg = (): SVGSVGElement | null =>
    [...part("plot").querySelectorAll<SVGSVGElement>("svg")].find((el) => el.getBoundingClientRect().width > 0) ?? null;

  /** Re-round the typed number, if there is one, to the current format and scale. */
  const snap = () => {
    const x = parseReal(s.typed);
    if (x !== null) s.code = encode(FORMATS[s.fmt], x / 2 ** s.scale).code;
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const f = FORMATS[s.fmt];
    if (b.name === "bit") s.code ^= 1 << Number(b.dataset.bit);
    else if (b.name === "fmt") {
      const old = decode(f, s.code).value;
      s.fmt = b.value as FormatId;
      if (parseReal(s.typed) !== null) snap();
      else s.code = encode(FORMATS[s.fmt], Number.isFinite(old) ? old : 0).code;
    } else if (b.name === "scale-down" || b.name === "scale-up") {
      s.scale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, s.scale + (b.name === "scale-up" ? 1 : -1)));
      snap();
    } else return;
    schedule();
  };

  const onInput = (event: Event) => {
    if (event.target !== typed) return;
    s.typed = typed.value;
    snap();
    schedule();
  };

  /** The code whose magnitude is nearest the pointer on one number line, keeping the current sign. */
  const pickAt = (row: string, event: PointerEvent) => {
    const el = visibleSvg();
    const p = el && svgPoint(el, event);
    if (!p) return;
    const L = lines(s, el.viewBox.baseVal.width);
    let best = L.grid[0];
    let bestD = Infinity;
    for (const g of L.grid) {
      if (row === "log" && g.value === 0) continue;
      const d = Math.abs((row === "lin" ? L.xLin(g.value) : L.xLog(g.value)) - p.x);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    const signBit = decode(FORMATS[s.fmt], s.code).sign ? 1 << (FORMATS[s.fmt].bits - 1) : 0;
    s.code = FORMATS[s.fmt].kind === "int" && signBit ? (256 - best.code) & 0xff : best.code | signBit;
    if (FORMATS[s.fmt].kind === "int" && signBit && best.code === 0) s.code = 0;
    schedule();
  };
  let dragging: string | null = null;
  const onDown = (event: PointerEvent) => {
    const hit = (event.target as Element).closest<SVGRectElement>(".format-bits-hit");
    if (!hit) return;
    dragging = hit.dataset.row!;
    focusRow = dragging;
    hit.setPointerCapture?.(event.pointerId);
    pickAt(dragging, event);
  };
  const onMove = (event: PointerEvent) => {
    if (dragging) pickAt(dragging, event);
  };
  const onUp = () => {
    dragging = null;
  };

  /** Step to the next larger or smaller magnitude, keeping the sign. */
  const step = (dir: number, toEnd = false) => {
    const f = FORMATS[s.fmt];
    const L = lines(s);
    const d = decode(f, s.code);
    const mag = Math.abs(d.value * 2 ** s.scale);
    let i = L.grid.findIndex((g) => g.value === mag);
    if (i < 0) i = 0;
    const j = toEnd ? (dir > 0 ? L.grid.length - 1 : 0) : Math.max(0, Math.min(L.grid.length - 1, i + dir));
    const g = L.grid[j];
    if (f.kind === "int") s.code = d.sign && g.code ? (256 - g.code) & 0xff : g.code;
    else s.code = g.code | (d.sign << (f.bits - 1));
    schedule();
  };
  const onKey = (event: KeyboardEvent) => {
    const hit = (event.target as Element).closest<SVGRectElement>(".format-bits-hit");
    if (!hit) return;
    focusRow = hit.dataset.row!;
    const k = event.key;
    if (k === "ArrowRight" || k === "ArrowUp") step(1);
    else if (k === "ArrowLeft" || k === "ArrowDown") step(-1);
    else if (k === "PageUp") step(8);
    else if (k === "PageDown") step(-8);
    else if (k === "Home") step(-1, true);
    else if (k === "End") step(1, true);
    else return;
    event.preventDefault();
  };
  const onBlur = (event: FocusEvent) => {
    if ((event.target as Element).closest?.(".format-bits-hit") && !(event.relatedTarget as Element | null)?.closest?.(".format-bits-hit")) focusRow = null;
  };

  const plot = part("plot");
  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  plot.addEventListener("pointerdown", onDown);
  plot.addEventListener("pointermove", onMove);
  plot.addEventListener("pointerup", onUp);
  plot.addEventListener("pointercancel", onUp);
  plot.addEventListener("keydown", onKey);
  plot.addEventListener("focusout", onBlur);
  enableControls(figure);
  // Back and forward navigation can restore the typed value.
  if (typed.value !== s.typed) {
    s.typed = typed.value;
    snap();
  }
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
    plot.removeEventListener("pointerdown", onDown);
    plot.removeEventListener("pointermove", onMove);
    plot.removeEventListener("pointerup", onUp);
    plot.removeEventListener("pointercancel", onUp);
    plot.removeEventListener("keydown", onKey);
    plot.removeEventListener("focusout", onBlur);
  };
}
