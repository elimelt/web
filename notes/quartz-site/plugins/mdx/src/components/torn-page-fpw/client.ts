// Browser side of the torn page figure: sector tiles toggle which parts of
// the page write reached disk, the log panel switches full-page writes and
// the recovery scheme, and recovery reruns on every change.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { ALL, SECTORS } from "./model";
import { log, recovery, START, tiles, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.torn-page-fpw");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let state: State = { ...START };
  let focusSector: number | null = null;
  let focusName: string | null = null;

  const draw = () => {
    part("tiles").innerHTML = tiles(state, false);
    part("log").innerHTML = log(state, false);
    part("recovery").innerHTML = recovery(state);
    if (focusSector !== null) part("tiles").querySelector<HTMLButtonElement>(`[data-sector="${focusSector}"]`)?.focus();
    if (focusName) part("log").querySelector<HTMLElement>(`[name="${focusName}"]`)?.focus();
    focusSector = null;
    focusName = null;
  };
  const { schedule, cancel } = frameScheduler(draw);
  const set = (next: Partial<State>) => {
    state = { ...state, ...next };
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const el = event.target as Element;
    const tile = el.closest<HTMLButtonElement>(".torn-page-fpw-tile");
    if (tile) {
      const s = Number(tile.dataset.sector);
      focusSector = s;
      set({ mask: state.mask ^ (1 << s) });
      return;
    }
    const button = el.closest<HTMLButtonElement>("button");
    if (!button || !figure.contains(button)) return;
    if (button.name === "none") set({ mask: 0 });
    else if (button.name === "all") set({ mask: ALL });
    else if (button.name === "random") {
      // A torn write: a random subset of the sectors, never all or none.
      let m = 0;
      while (m === 0 || m === ALL) m = Math.floor(Math.random() * (ALL + 1));
      set({ mask: m });
    } else if (button.name === "pg" || button.name === "sqlite") {
      focusName = button.name;
      set({ mode: button.name });
    }
  };
  const onChange = (event: Event) => {
    const input = event.target as HTMLInputElement;
    if (input.name !== "fpw") return;
    focusName = "fpw";
    set({ fpw: input.checked });
  };
  const onKey = (event: KeyboardEvent) => {
    const tile = (event.target as Element).closest<HTMLButtonElement>(".torn-page-fpw-tile");
    if (!tile) return;
    const s = Number(tile.dataset.sector);
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
    if (!(event.key in moves)) return;
    const t = s + moves[event.key];
    if (t < 0 || t >= SECTORS) return;
    event.preventDefault();
    part("tiles").querySelector<HTMLButtonElement>(`[data-sector="${t}"]`)?.focus();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("keydown", onKey);
    cancel();
  };
}
