// Browser side of the pattern predictor: typing a pattern, picking an
// example, moving p, changing a history length or clicking an outcome cell
// re-runs the three predictors and redraws the timeline, tables and bars.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { num } from "../../shared/format";
import { MAX_H, parse, specText } from "./model";
import { body, compute, initialState, type State } from "./render";

const P = "pattern-predictor";
const HINT = "Type T and N, <code>r</code> for random outcomes, or <code>sorted</code>. Click a cell of the first row to flip that letter.";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>(`figure.${P}`);
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const text = input("pattern");
  const p = input("p");
  const select = figure.querySelector<HTMLSelectElement>('select[name="example"]')!;
  const pField = figure.querySelector<HTMLElement>(`.${P}-p`)!;
  let state: State = initialState();

  const draw = () => {
    const focused = (document.activeElement as HTMLElement | null)?.getAttribute?.("name");
    const c = compute(state);
    const b = body(state, c, true);
    part("timeline").innerHTML = b.timelines;
    part("cards").innerHTML = b.cards;
    part("bars").innerHTML = b.bars;
    pField.hidden = state.spec.kind !== "random";
    output("p-out").value = num(state.p, 2);
    if (focused && part("cards").contains(document.activeElement) === false) {
      part("cards").querySelector<HTMLButtonElement>(`button[name="${focused}"]`)?.focus();
    }
  };
  const scheduler = frameScheduler(draw);

  const setText = (value: string, fromField: boolean) => {
    const spec = parse(value);
    if (!spec) {
      part("hint").innerHTML = "Use only T and N (at most 24), <code>r</code>, or <code>sorted</code>.";
      part("hint").classList.add(`${P}-error`);
      return;
    }
    part("hint").innerHTML = HINT;
    part("hint").classList.remove(`${P}-error`);
    state = { ...state, spec, text: specText(spec) };
    if (!fromField) text.value = state.text;
    scheduler.schedule();
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el === text) setText(text.value, true);
    else if (el === p) {
      state = { ...state, p: Number(p.value) };
      scheduler.schedule();
    } else if (el === select && select.value) {
      setText(select.value, false);
      select.value = "";
    }
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const button = target.closest("button");
    if (button) {
      const [name, dir] = button.name.split("-") as ["gshare" | "local", string];
      const h = Math.max(1, Math.min(MAX_H, state.h[name] + (dir === "more" ? 1 : -1)));
      state = { ...state, h: { ...state.h, [name]: h } };
      scheduler.schedule();
      return;
    }
    const cell = target.closest(`.${P}-edit`);
    if (cell && state.spec.kind === "periodic") {
      const cells = [...state.spec.cells];
      const i = Number(cell.getAttribute("data-i")) % cells.length;
      cells[i] = !cells[i];
      setText(cells.map((c) => (c ? "T" : "N")).join(""), false);
    }
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  // Back and forward navigation can restore the field, so start from it.
  const restored = parse(text.value);
  if (restored) state = { ...state, spec: restored, text: specText(restored) };
  state = { ...state, p: Number(p.value) || 0.5 };
  draw();
  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("click", onClick);
    scheduler.cancel();
  };
}
