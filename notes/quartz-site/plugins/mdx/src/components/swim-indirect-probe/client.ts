// Browser side of the SWIM figure: clicking or pressing Enter on a link
// cycles its state, on a member crashes or restarts it; the simulation reruns
// and the ring, the table and the summary are redrawn.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { emptyNet, NEXT, setLink, toggleCrash } from "./model";
import { derive, initialState, ring, summary, table, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.swim-indirect-probe");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const state: State = initialState();

  const draw = () => {
    const active = document.activeElement as Element | null;
    let twin: string | null = null;
    if (active && part("ring").contains(active)) {
      const n = active.getAttribute("data-node");
      twin = n !== null ? `[data-node="${n}"]` : `[data-i="${active.getAttribute("data-i")}"][data-j="${active.getAttribute("data-j")}"]`;
    } else if (active && part("table").contains(active)) twin = `select[name="k"]`;
    const res = derive(state);
    part("ring").innerHTML = ring(state, res, true);
    part("table").innerHTML = table(state, res, true);
    part("summary").textContent = summary(state, res);
    if (twin) figure.querySelector<HTMLElement | SVGElement>(twin)?.focus({ preventScroll: true });
  };
  const { schedule, cancel } = frameScheduler(draw);

  const activate = (target: Element | null) => {
    const g = target?.closest("[data-node], .swim-indirect-probe-link");
    if (!g || !figure.contains(g)) return false;
    const node = g.getAttribute("data-node");
    if (node !== null) state.net = toggleCrash(state.net, Number(node));
    else {
      const i = Number(g.getAttribute("data-i"));
      const j = Number(g.getAttribute("data-j"));
      state.net = setLink(state.net, i, j, NEXT[state.net.links[i][j]]);
    }
    schedule();
    return true;
  };

  const onClick = (event: MouseEvent) => {
    if (activate(event.target as Element)) return;
    const b = (event.target as Element).closest("button");
    if (b?.name === "reset" && figure.contains(b)) {
      state.net = { ...emptyNet(), crashed: state.net.crashed };
      schedule();
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const t = event.target as Element;
    if (!t.closest?.("[data-node], .swim-indirect-probe-link")) return;
    event.preventDefault();
    activate(t);
  };
  const onChange = (event: Event) => {
    const t = event.target as HTMLSelectElement;
    if (t.name !== "k") return;
    state.k = Number(t.value);
    schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  const sel = figure.querySelector<HTMLSelectElement>('select[name="k"]');
  if (sel) state.k = Number(sel.value) || state.k;
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
    figure.removeEventListener("change", onChange);
    cancel();
  };
}
