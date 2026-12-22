// Browser side of the index lab: every edit to an index expression (or the
// tile width) recompiles the kernel, redraws the drawn warp under each line,
// recounts the launch and reruns the correctness check. Choosing a starting
// kernel rewrites the code.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { N_CHECK, check, compile, type Field } from "./model";
import { code, diagrams, errorsFor, initialState, readout, type State } from "./render";

const FIELDS: Field[] = ["col", "row", "load", "store", "wr", "wc", "rr", "rc"];

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.index-lab");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]')!;
  const form = part("code") as HTMLFormElement;
  let state: State = initialState(select.value || figure.dataset.preset);

  /** Reads the code's inputs into the state (back/forward navigation can restore edited values). */
  const readForm = () => {
    const val = (n: string) => form.querySelector<HTMLInputElement>(`input[name="${n}"]`)?.value;
    const s = state.src;
    s.col = val("col") ?? s.col;
    s.row = val("row") ?? s.row;
    s.load = val("load") ?? s.load;
    s.store = val("store") ?? s.store;
    if (s.tile) {
      s.tile.wr = val("wr") ?? s.tile.wr;
      s.tile.wc = val("wc") ?? s.tile.wc;
      s.tile.rr = val("rr") ?? s.tile.rr;
      s.tile.rc = val("rc") ?? s.tile.rc;
      const w = form.querySelector<HTMLSelectElement>('select[name="width"]')?.value;
      s.tile.width = w === "33" ? 33 : 32;
    }
  };

  const draw = () => {
    const r = compile(state.src);
    const c = r.ok ? r.compiled! : null;
    part("error").innerHTML = errorsFor(r);
    for (const f of FIELDS) form.querySelector<HTMLInputElement>(`input[name="${f}"]`)?.toggleAttribute("aria-invalid", f in r.errors);
    for (const [name, html] of Object.entries(diagrams(state, c))) {
      const slot = form.querySelector<HTMLElement>(`[data-part="d-${name}"]`);
      if (slot) slot.innerHTML = html;
    }
    part("readout").innerHTML = readout(state, c, c ? check(c, state.preset.launch, N_CHECK) : null);
  };
  const frame = frameScheduler(draw);

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement | HTMLSelectElement;
    if (t === select) {
      state = initialState(select.value);
      form.innerHTML = code(state);
      enableControls(form);
    } else if (t instanceof HTMLInputElement) {
      t.size = Math.max(4, t.value.length);
      readForm();
    } else if (t.name === "width") readForm();
    else return;
    frame.schedule();
  };
  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("input", onInput);
  form.addEventListener("submit", onSubmit);
  enableControls(figure);
  if (state.preset.id !== figure.dataset.preset) form.innerHTML = code(state);
  enableControls(figure);
  readForm();
  draw();
  return () => {
    figure.removeEventListener("input", onInput);
    form.removeEventListener("submit", onSubmit);
    frame.cancel();
  };
}
