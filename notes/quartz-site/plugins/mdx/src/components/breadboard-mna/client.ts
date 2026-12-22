// Browser side of the breadboard: plugging parts into holes, selecting and
// deleting them, and choosing a node (KCL) or a walk of parts (KVL) to check.
// Both board layouts take clicks; the keyboard moves a cursor over the holes.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { extend, place, RAIL, remove, ROWS, setValue, solve, STRIPS, type Hole } from "./model";
import { board, initialState, lawText, powerText, selText, type Mode, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.breadboard-mna");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const plot = part("plot");
  const presetSelect = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const rSelect = figure.querySelector<HTMLSelectElement>('select[name="rvalue"]')!;
  const vSelect = figure.querySelector<HTMLSelectElement>('select[name="vvalue"]')!;
  let state: State = initialState(presetSelect.value);
  const checkedMode = figure.querySelector<HTMLInputElement>('input[name="mode"]:checked');
  if (checkedMode) state.mode = checkedMode.value as Mode;
  state.rValue = Number(rSelect.value);
  state.vValue = Number(vSelect.value);

  const draw = () => {
    const active = document.activeElement as Element | null;
    const focusPart = active?.closest?.(".bb-part")?.getAttribute("data-id");
    const focusBoard = active?.classList?.contains("bb-board") ? active.closest("svg")?.classList.contains("bb-tall") ? "tall" : "wide" : null;
    const sol = solve(state.parts);
    plot.innerHTML = board("wide", state, sol) + board("tall", state, sol);
    part("law").innerHTML = lawText(state, sol);
    part("power").textContent = powerText(state, sol);
    part("sel").textContent = selText(state);
    button("delete").disabled = !state.selected;
    button("clearwalk").disabled = !(state.path.parts.length || state.node !== null || state.pending);
    figure.dataset.mode = state.mode;
    if (focusPart) {
      const visible = [...plot.querySelectorAll<SVGGElement>(`.bb-part[data-id="${focusPart}"]`)].find((g) => g.getClientRects().length);
      visible?.focus();
    } else if (focusBoard) plot.querySelector<SVGGElement>(`.bb-${focusBoard} .bb-board`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const say = (text: string) => {
    state.status = text;
  };

  const holeAction = (hole: Hole) => {
    state.cursor = hole;
    say("");
    if (state.mode === "check") {
      state.node = hole.node;
      state.path = { parts: [], nodes: [] };
    } else if (!state.pending) {
      if (state.parts.some((p) => (p.a.node === hole.node && p.a.slot === hole.slot) || (p.b.node === hole.node && p.b.slot === hole.slot))) {
        say("That hole already holds a lead.");
      } else {
        state.pending = hole;
        say(`First lead in ${hole.node === RAIL ? "the rail" : `column ${hole.node + 1}`}. Click a hole in another column or the rail for the second.`);
      }
    } else {
      const kind = state.mode;
      const edit = place(state.parts, kind, state.pending, hole, kind === "R" ? state.rValue : state.vValue);
      if (edit.ok) {
        state.parts = edit.parts;
        state.selected = edit.id;
        state.pending = null;
      } else {
        say(edit.why);
        if (hole.node !== state.pending.node) state.pending = null;
      }
    }
    schedule();
  };

  const partAction = (id: string) => {
    say("");
    if (state.mode === "check") {
      state.node = null;
      const edit = extend(state.parts, state.path, id);
      if (edit.ok) state.path = edit.path;
      else {
        state.path = { parts: [id], nodes: [state.parts.find((p) => p.id === id)!.a.node, state.parts.find((p) => p.id === id)!.b.node] };
        say(`${edit.why} Started a new walk at ${id}.`);
      }
    } else {
      state.pending = null;
      state.selected = state.selected === id ? null : id;
      const p = state.parts.find((q) => q.id === id);
      if (p && state.selected) (p.kind === "R" ? rSelect : vSelect).value = String(p.value);
    }
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const g = target.closest(".bb-part");
    if (g) return partAction(g.getAttribute("data-id")!);
    const hole = target.closest("[data-slot]");
    if (hole) return holeAction({ node: Number(hole.getAttribute("data-node")), slot: Number(hole.getAttribute("data-slot")) });
    const node = target.closest(".bb-node");
    if (node && state.mode === "check") {
      state.node = Number(node.getAttribute("data-node"));
      state.path = { parts: [], nodes: [] };
      say("");
      schedule();
    }
  };

  const move = (dx: number, dy: number) => {
    // dx moves between columns, dy along a column (in the wide layout's terms).
    let { node, slot } = state.cursor;
    if (node === RAIL) {
      if (dy < 0) {
        node = slot;
        slot = ROWS - 1;
      } else slot = Math.max(0, Math.min(STRIPS - 1, slot + dx));
    } else if (dy > 0 && slot === ROWS - 1) {
      slot = node;
      node = RAIL;
    } else if (dy) slot = Math.max(0, Math.min(ROWS - 1, slot + dy));
    else node = Math.max(0, Math.min(STRIPS - 1, node + dx));
    state.cursor = { node, slot };
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element;
    const g = target.closest(".bb-part");
    if (g) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        partAction(g.getAttribute("data-id")!);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        state.parts = remove(state.parts, g.getAttribute("data-id")!);
        state.selected = null;
        state.path = { parts: [], nodes: [] };
        schedule();
      }
      return;
    }
    if (!target.classList.contains("bb-board")) return;
    const tall = target.closest("svg")?.classList.contains("bb-tall");
    const keys: Record<string, [number, number]> = tall
      ? { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
      : { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (keys[event.key]) {
      event.preventDefault();
      // In the tall layout the rail is a column on the right, reached by moving right off the last hole.
      const [dx, dy] = keys[event.key];
      move(dx, dy);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      holeAction(state.cursor);
    } else if (event.key === "Escape") {
      state.pending = null;
      say("");
      schedule();
    }
  };

  const onChange = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el.name === "mode") {
      state.mode = el.value as Mode;
      state.pending = null;
      state.path = { parts: [], nodes: [] };
      state.node = null;
      say("");
    } else if (el.name === "rvalue" || el.name === "vvalue") {
      const v = Number(el.value);
      if (el.name === "rvalue") state.rValue = v;
      else state.vValue = v;
      const p = state.parts.find((q) => q.id === state.selected);
      if (p && (p.kind === "R") === (el.name === "rvalue")) state.parts = setValue(state.parts, p.id, v);
    } else if (el.name === "preset") {
      const mode = state.mode;
      state = { ...initialState(el.value), mode, rValue: state.rValue, vValue: state.vValue };
    } else return;
    schedule();
  };

  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.name === "delete" && state.selected) {
      state.parts = remove(state.parts, state.selected);
      state.selected = null;
      state.path = { parts: [], nodes: [] };
      say("");
    } else if (b.name === "clearwalk") {
      state.path = { parts: [], nodes: [] };
      state.node = null;
      state.pending = null;
      say("");
    } else return;
    schedule();
  };

  plot.addEventListener("click", onClick);
  plot.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onButton);
  enableControls(figure);
  draw();

  return () => {
    plot.removeEventListener("click", onClick);
    plot.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onButton);
    cancel();
  };
}
