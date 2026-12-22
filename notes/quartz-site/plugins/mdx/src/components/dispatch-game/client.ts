// Browser side of the dispatch game: each choice of a server dispatches the
// waiting job and advances the clock to the next arrival.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { JOBS, SERVERS } from "./model";
import { chart, makeState, prompt, results, servers, table, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.dg");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const service = figure.querySelector<HTMLSelectElement>('select[name="service"]')!;
  const load = figure.querySelector<HTMLSelectElement>('select[name="load"]')!;
  let seed = Number(figure.dataset.seed ?? 7);
  let state: State = makeState(service.value, Number(load.value), seed);

  const draw = () => {
    const focused = (document.activeElement as HTMLButtonElement | null)?.closest?.(".dg-server")?.getAttribute("value");
    const res = results(state);
    part("prompt").innerHTML = prompt(state);
    part("servers").innerHTML = servers(state);
    const over = state.choices.length >= JOBS;
    for (const b of part("servers").querySelectorAll("button")) b.disabled = over;
    part("chart").innerHTML = chart(state, res);
    const wrap = document.createElement("div");
    wrap.className = "table-container";
    wrap.innerHTML = table(state, res);
    part("table").replaceChildren(wrap);
    if (focused && !over) part("servers").querySelector<HTMLButtonElement>(`button[value="${focused}"]`)?.focus();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const dispatch = (k: number) => {
    if (state.choices.length >= JOBS || k < 0 || k >= SERVERS) return;
    state = { ...state, choices: [...state.choices, k] };
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    if (b.name === "server") dispatch(Number(b.value));
    else if (b.name === "again") {
      state = { ...state, choices: [] };
      schedule();
    } else if (b.name === "fresh") {
      seed = (seed * 1103515245 + 12345) % 2147483647;
      state = makeState(service.value, Number(load.value), seed);
      schedule();
    }
  };

  const onChange = (event: Event) => {
    const t = event.target as HTMLSelectElement;
    if (t.name !== "service" && t.name !== "load") return;
    state = makeState(service.value, Number(load.value), seed);
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    if ((event.target as Element).closest("select")) return;
    const k = Number(event.key) - 1;
    if (Number.isInteger(k) && k >= 0 && k < SERVERS) {
      event.preventDefault();
      dispatch(k);
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("keydown", onKey);
    cancel();
  };
}
