// Browser side of the receptive-field stack: the table's selects and buttons
// edit the stack, and a click or the arrow keys on the output map pick the
// unit whose paths are shaded.

import { enableControls, frameScheduler, lookup, svgPoint } from "../../shared/dom";
import { MAX_LAYERS, outputSize, sanitize, type Kind } from "./model";
import { addButton, clampUnit, initialState, pixelAt, readout, svg, table, unitNear, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.receptive-stack");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let state: State = initialState(figure.dataset.stack || undefined);
  let refocus: string | null = null;

  const draw = () => {
    const tableHost = part("table");
    tableHost.innerHTML = table(state, false);
    // The build's copy went through Quartz, which wraps every table in a
    // .table-container; wrap the redrawn one the same way so nothing moves.
    const t = tableHost.querySelector("table");
    if (t) {
      const wrap = document.createElement("div");
      wrap.className = "table-container";
      t.replaceWith(wrap);
      wrap.append(t);
    }
    part("add").innerHTML = addButton(state, false);
    part("svg").innerHTML = svg(state);
    part("readout").textContent = readout(state);
    if (refocus) {
      const el = figure.querySelector<HTMLElement | SVGElement>(refocus);
      (el as HTMLElement | null)?.focus();
      refocus = null;
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onChange = (event: Event) => {
    const el = event.target as HTMLSelectElement;
    const m = /^(kind|k|s|d)-(\d+)$/.exec(el.name);
    if (!m) return;
    const i = Number(m[2]);
    const stack = state.stack.map((l) => ({ ...l }));
    if (m[1] === "kind") {
      stack[i].kind = el.value as Kind;
      if (stack[i].kind === "pool") {
        stack[i].d = 1;
        stack[i].s = Math.max(1, Math.min(3, stack[i].k));
      }
    } else stack[i][m[1] as "k" | "s" | "d"] = Number(el.value);
    state = clampUnit({ ...state, stack: sanitize(stack) });
    refocus = `select[name="${el.name}"]`;
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const unit = target.closest<SVGRectElement>(".receptive-stack-unit");
    if (unit) {
      state = { ...state, ux: Number(unit.dataset.x), uy: Number(unit.dataset.y) };
      refocus = ".receptive-stack-sel";
      schedule();
      return;
    }
    const plot = target.closest<SVGSVGElement>(".receptive-stack-svg");
    if (plot) {
      // A click on the input picks the unit whose window is centred there.
      const pt = svgPoint(plot, event);
      const px = pt && pixelAt(pt.x, pt.y);
      const u = px && unitNear(state, px.px, px.py);
      if (u) {
        state = { ...state, ...u };
        schedule();
      }
      return;
    }
    const button = target.closest("button");
    if (!button || button.disabled) return;
    if (button.name === "add" && state.stack.length < MAX_LAYERS) {
      state = clampUnit({ ...state, stack: [...state.stack, { kind: "conv", k: 3, s: 1, d: 1 }] });
      refocus = state.stack.length < MAX_LAYERS ? 'button[name="add"]' : `select[name="kind-${state.stack.length - 1}"]`;
    } else if (button.name.startsWith("remove-")) {
      const i = Number(button.name.slice(7));
      state = clampUnit({ ...state, stack: state.stack.filter((_, j) => j !== i) });
      refocus = 'button[name="add"]';
    } else return;
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const unit = (event.target as Element).closest?.(".receptive-stack-unit");
    if (!unit) return;
    const n = outputSize(state.stack);
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    let { ux, uy } = state;
    if (moves[event.key]) [ux, uy] = [ux + moves[event.key][0], uy + moves[event.key][1]];
    else if (event.key === "Home") [ux, uy] = [0, 0];
    else if (event.key === "End") [ux, uy] = [n - 1, n - 1];
    else return;
    event.preventDefault();
    state = clampUnit({ ...state, ux, uy });
    refocus = ".receptive-stack-sel";
    schedule();
  };

  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    cancel();
  };
}
