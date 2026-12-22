// Browser side of the uid_map figure. The page already holds the preset's
// map, bands and file table; this enables the controls and reruns the
// kernel's checks on every keystroke in a map line, every change of writer
// or preset, and every added or removed line.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import type { RawLine, Writer } from "./model";
import { analyze, editorRows, initialState, MAX_LINES, status, svg, table, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.uid-map-bands");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const lines = part("lines");
  const plot = part("svg");
  const files = part("table");
  const statusEl = part("status");
  const add = button("add");
  const presetSelect = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const writerSelect = figure.querySelector<HTMLSelectElement>('select[name="writer"]')!;
  let state: State = initialState(presetSelect.value || figure.dataset.preset || "rootless");

  const draw = () => {
    const a = analyze(state);
    plot.innerHTML = svg(state, a);
    statusEl.innerHTML = status(state, a);
    const focusedRow = (document.activeElement as Element | null)?.closest?.("tr[data-row]")?.getAttribute("data-row");
    files.innerHTML = table(state, a);
    if (focusedRow) files.querySelector<HTMLElement>(`tr[data-row="${focusedRow}"]`)?.focus();
    for (const row of lines.querySelectorAll<HTMLElement>(".umb-line")) {
      if (a.bad.has(Number(row.dataset.line))) row.dataset.bad = "true";
      else delete row.dataset.bad;
    }
    add.disabled = state.lines.length >= MAX_LINES;
  };
  const { schedule, cancel } = frameScheduler(draw);

  const redrawEditor = (focus?: string) => {
    lines.innerHTML = editorRows(state, analyze(state), false);
    for (const b of lines.querySelectorAll<HTMLButtonElement>('button[name="remove"]')) b.disabled = state.lines.length <= 1;
    if (focus) lines.querySelector<HTMLElement>(focus)?.focus();
    schedule();
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    const m = /^f(\d+)-(\d)$/.exec(el.name);
    if (m) {
      const i = Number(m[1]);
      const j = Number(m[2]);
      const next = state.lines.map((l) => [...l] as RawLine);
      next[i][j] = el.value;
      state = { ...state, lines: next };
      schedule();
    } else if (el === writerSelect) {
      state = { ...state, writer: writerSelect.value as Writer };
      schedule();
    } else if (el === presetSelect) {
      state = { ...initialState(presetSelect.value), selected: state.selected };
      writerSelect.value = state.writer;
      redrawEditor();
    }
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled) return;
    if (b.name === "add" && state.lines.length < MAX_LINES) {
      // Start the new line just past the existing ranges on both sides, so it is valid for a privileged writer.
      const a = analyze(state);
      const ends = a.drawn.map(({ line }) => line);
      const inside = ends.length ? Math.max(...ends.map((l) => l.inside + l.count)) : 0;
      const outside = ends.length ? Math.max(...ends.map((l) => l.outside + l.count)) : 100000;
      state = { ...state, lines: [...state.lines, [String(inside), String(outside), "1"]] };
      redrawEditor(`input[name="f${state.lines.length - 1}-0"]`);
    } else if (b.name === "remove") {
      const i = Number(b.value);
      state = { ...state, lines: state.lines.filter((_, k) => k !== i) };
      const next = Math.min(i, state.lines.length - 1);
      // With one line left its remove button is disabled, so focus moves to that line's first field.
      redrawEditor(state.lines.length > 1 ? `button[name="remove"][value="${next}"]` : `input[name="f0-0"]`);
    }
  };

  // Pointing at or focusing a file row highlights its owner's path between the axes.
  const select = (row: number | null) => {
    if (state.selected === row) return;
    state = { ...state, selected: row };
    schedule();
  };
  const rowOf = (event: Event) => {
    const tr = (event.target as Element).closest?.("tr[data-row]");
    return tr ? Number(tr.getAttribute("data-row")) : null;
  };
  const onOver = (event: Event) => select(rowOf(event));
  const onLeave = () => {
    if (!files.contains(document.activeElement)) select(null);
  };
  const onFocusIn = (event: FocusEvent) => select(rowOf(event));
  const onFocusOut = (event: FocusEvent) => {
    if (!files.contains(event.relatedTarget as Node | null)) select(null);
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("click", onClick);
  files.addEventListener("pointerover", onOver);
  files.addEventListener("pointerleave", onLeave);
  files.addEventListener("focusin", onFocusIn);
  files.addEventListener("focusout", onFocusOut);
  enableControls(figure);
  for (const b of lines.querySelectorAll<HTMLButtonElement>('button[name="remove"]')) b.disabled = state.lines.length <= 1;
  add.disabled = state.lines.length >= MAX_LINES;

  return () => {
    cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("click", onClick);
    files.removeEventListener("pointerover", onOver);
    files.removeEventListener("pointerleave", onLeave);
    files.removeEventListener("focusin", onFocusIn);
    files.removeEventListener("focusout", onFocusOut);
  };
}
