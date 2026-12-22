// Browser side of the encapsulation stack: applies the reader's edits to the
// stack through the model's checks, rebuilds the frame and redraws.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { build, move, push, remove, validName, validPath, type LayerId } from "./model";
import { bytesHtml, defaultField, initialState, overheadHtml, paletteHtml, readoutHtml, stackHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.encap-stack");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const state: State = initialState(figure.dataset.stack);
  let frame = build(state.stack, state.msg);

  const draw = (full: boolean) => {
    const active = document.activeElement as HTMLElement | null;
    let refocus: string | null = null;
    let caret: [number, number] | null = null;
    if (active && figure.contains(active)) {
      if (active instanceof HTMLInputElement) {
        refocus = `input[name="${active.name}"]`;
        caret = [active.selectionStart ?? 0, active.selectionEnd ?? 0];
      } else if (active.dataset.act) {
        const layer = active.closest<HTMLElement>("[data-layer]")?.dataset.layer ?? active.dataset.layer;
        refocus = active.dataset.act === "push" ? null : `[data-layer="${layer}"] [data-act="${active.dataset.act}"]`;
      }
    }
    if (full) {
      part("stack").innerHTML = stackHtml(state, frame);
      part("palette").innerHTML = paletteHtml(state);
      part("overhead").innerHTML = overheadHtml(frame);
    }
    part("bytes").innerHTML = bytesHtml(state, frame);
    part("readout").innerHTML = readoutHtml(state, frame);
    const status = part("status");
    status.textContent = state.status;
    status.classList.toggle("encap-stack-rejected", state.rejected);
    if (refocus) {
      const el = figure.querySelector<HTMLElement>(refocus);
      if (el && !(el as HTMLButtonElement).disabled) {
        el.focus();
        if (caret && el instanceof HTMLInputElement) el.setSelectionRange(caret[0], caret[1]);
      } else if (active?.dataset.act) {
        // The focused button vanished or was disabled: keep focus in the figure.
        (figure.querySelector<HTMLElement>(".encap-stack-palette button") ?? part("bytes")).focus();
      }
    } else if (active?.dataset.act === "push") {
      (figure.querySelector<HTMLElement>(".encap-stack-palette button") ?? part("bytes")).focus();
    }
  };
  let full = true;
  const sched = frameScheduler(() => {
    draw(full);
    full = false;
  });
  const redraw = (all = true) => {
    full = full || all;
    sched.schedule();
  };

  const apply = (edit: { ok: boolean; stack: LayerId[]; reason: string }) => {
    if (edit.ok) {
      state.stack = edit.stack;
      frame = build(state.stack, state.msg);
      state.field = defaultField(frame);
      state.status = "";
      state.rejected = false;
    } else if (edit.reason) {
      state.status = edit.reason;
      state.rejected = true;
    }
    redraw();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    const btn = target.closest<HTMLButtonElement>("button[data-act]");
    if (btn) {
      const i = Number(btn.dataset.i);
      if (btn.dataset.act === "push") apply(push(state.stack, btn.dataset.layer as LayerId));
      else if (btn.dataset.act === "up") apply(move(state.stack, i, -1));
      else if (btn.dataset.act === "down") apply(move(state.stack, i, 1));
      else if (btn.dataset.act === "remove") apply(remove(state.stack, i));
      return;
    }
    const cell = target.closest<HTMLElement>(".encap-stack-b");
    if (cell) {
      state.field = Number(cell.dataset.f);
      redraw(false);
    }
  };

  const onOver = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const cell = (event.target as HTMLElement).closest<HTMLElement>(".encap-stack-b");
    if (cell && Number(cell.dataset.f) !== state.field) {
      state.field = Number(cell.dataset.f);
      redraw(false);
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const n = frame.fields.length;
    // Fields in byte order, so the arrows walk the frame as it is sent.
    const order = frame.fields.map((f, k) => [f.start, k]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    const pos = order.indexOf(state.field);
    let next = pos;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = Math.min(n - 1, pos + 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = Math.max(0, pos - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = n - 1;
    else return;
    event.preventDefault();
    state.field = order[next];
    redraw(false);
  };

  const onInput = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "name" && input.name !== "path") return;
    const value = input.value.trim();
    const ok = input.name === "name" ? validName(value) : validPath(value);
    input.setAttribute("aria-invalid", ok ? "false" : "true");
    if (!ok) {
      state.status = input.name === "name" ? "A DNS name is labels of letters, digits and hyphens, separated by dots." : "A path starts with / and has no spaces.";
      state.rejected = true;
      redraw(false);
      return;
    }
    if (input.name === "name") state.msg.name = value;
    else state.msg.path = value;
    frame = build(state.stack, state.msg);
    if (state.field >= frame.fields.length) state.field = defaultField(frame);
    state.status = "";
    state.rejected = false;
    // Redraw everything but the stack, so the input keeps its caret.
    const sizes = figure.querySelectorAll<HTMLElement>(".encap-stack-row");
    sizes.forEach((rowEl) => {
      const id = rowEl.dataset.layer as LayerId;
      const bytes = frame.fields.filter((f) => f.owner === id).reduce((s, f) => s + f.length, 0);
      const size = rowEl.querySelector(".encap-stack-size");
      if (size) size.textContent = `${bytes} B`;
    });
    part("overhead").innerHTML = overheadHtml(frame);
    redraw(false);
  };

  const bytes = part("bytes");
  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  bytes.addEventListener("pointerover", onOver);
  bytes.addEventListener("keydown", onKey);
  enableControls(figure);
  // Back and forward navigation can restore typed values.
  const nameInput = figure.querySelector<HTMLInputElement>('input[name="name"]');
  const pathInput = figure.querySelector<HTMLInputElement>('input[name="path"]');
  if (nameInput && validName(nameInput.value)) state.msg.name = nameInput.value;
  if (pathInput && validPath(pathInput.value)) state.msg.path = pathInput.value;
  frame = build(state.stack, state.msg);
  draw(true);

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
    bytes.removeEventListener("pointerover", onOver);
    bytes.removeEventListener("keydown", onKey);
    sched.cancel();
  };
}
