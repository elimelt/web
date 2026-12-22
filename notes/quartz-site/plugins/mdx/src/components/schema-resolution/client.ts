// Browser side of the schema resolution figure: every edit of the reader's
// schema reruns the five decoders on the writer's bytes and redraws the
// results and the byte strip.

import { enableControls } from "../../shared/dom";
import { addField, resolve, WRITER, type Format, type FType } from "./model";
import { initialState, readerRows, results, strip, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.schema-resolution");
  if (!figure) return () => {};
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`)!;
  let state: State = initialState();

  const remember = () => {
    const a = document.activeElement as HTMLInputElement | null;
    if (!a || !figure.contains(a)) return null;
    return { name: a.getAttribute("name"), row: a.dataset.row, value: a.tagName === "BUTTON" ? a.value : undefined, caret: a.type === "text" ? a.selectionStart : null };
  };
  const restore = (f: ReturnType<typeof remember>) => {
    if (!f || !f.name) return;
    let sel = `[name="${f.name}"]`;
    if (f.row !== undefined) sel += `[data-row="${f.row}"]`;
    if (f.value) sel += `[value="${f.value}"]`;
    const el = figure.querySelector<HTMLInputElement>(sel) ?? figure.querySelector<HTMLInputElement>(`[name="${f.name}"]`);
    if (!el || el.disabled) return;
    el.focus();
    if (f.caret !== null && el.type === "text") el.setSelectionRange(f.caret, f.caret);
  };

  const draw = (rows: boolean) => {
    const f = remember();
    const rs = resolve(state.reader);
    if (rows) part("rows").innerHTML = readerRows(state, false);
    part("results").innerHTML = results(state, rs, false);
    part("strip").innerHTML = strip(state, rs);
    restore(f);
  };

  const row = (el: Element) => Number((el as HTMLElement).dataset.row);
  const edit = (i: number, patch: Partial<State["reader"][number]>) => {
    const reader = state.reader.slice();
    reader[i] = { ...reader[i], ...patch };
    state = { ...state, reader };
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement;
    if (el.dataset.row === undefined) return;
    const i = row(el);
    if (el.name === "name") edit(i, { name: el.value.trim() });
    else if (el.name === "tag") edit(i, { tag: Math.round(Number(el.value)) || 0 });
    else return;
    draw(false);
  };
  const onChange = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el.dataset.row === undefined) return;
    const i = row(el);
    const f = state.reader[i];
    if (el.name === "type") edit(i, { type: el.value as FType });
    else if (el.name === "default") edit(i, { hasDefault: (el as HTMLInputElement).checked });
    else if (el.name === "alias") edit(i, { aliases: (el as HTMLInputElement).checked && f.origin !== null ? [WRITER[f.origin].name] : [] });
    else if (el.name !== "name" && el.name !== "tag") return;
    draw(true);
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    const reader = state.reader.slice();
    if (b.name === "strip") state = { ...state, strip: b.value as Format };
    else if (b.name === "add") state = { ...state, reader: addField(reader) };
    else if (b.name === "reset") state = { ...initialState(), strip: state.strip };
    else if (b.name === "remove") {
      reader.splice(row(b), 1);
      state = { ...state, reader };
    } else if (b.name === "up") {
      const i = row(b);
      [reader[i - 1], reader[i]] = [reader[i], reader[i - 1]];
      state = { ...state, reader };
    } else return;
    draw(true);
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw(true);
  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
  };
}
