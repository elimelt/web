// Browser side of the flame graph: pick a recorded profile (rate and run),
// zoom by clicking a frame, search frame names, and switch flame and icicle.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { RATES, RUNS, type Rate } from "./model";
import { chart, chartLabel, detail, initialState, matchText, setProfile, summary, zoomOf, zoomText, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fg");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const d = figure.dataset;
  const state: State = initialState({ rate: d.rate, run: d.run, layout: d.layout, search: d.search });
  const chartEl = part("chart");
  const q = input("q");

  const drawDetail = () => {
    part("detail").innerHTML = detail(state);
  };
  const draw = () => {
    chartEl.innerHTML = chart(state);
    chartEl.classList.toggle("fg-icicle", state.icicle);
    chartEl.setAttribute("aria-label", chartLabel(state));
    output("summary").value = summary(state);
    output("zoom").value = zoomText(state);
    output("match").value = matchText(state);
    button("reset").disabled = zoomOf(state) === 0 && state.selected === 0;
    for (const r of RATES) button(`rate-${r}`).setAttribute("aria-pressed", String(r === state.rate));
    for (let i = 0; i < RUNS; i++) button(`run-${i}`).setAttribute("aria-pressed", String(i === state.run));
    button("flame").setAttribute("aria-pressed", String(!state.icicle));
    button("icicle").setAttribute("aria-pressed", String(state.icicle));
    drawDetail();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (e: Event) => {
    const t = e.target as Element;
    const box = t.closest<HTMLElement>(".fg-box");
    if (box && chartEl.contains(box)) {
      state.selected = Number(box.dataset.node);
      state.hover = -1;
      schedule();
      return;
    }
    const b = t.closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name.startsWith("rate-")) setProfile(state, b.name.slice(5) as Rate, state.run);
    else if (b.name.startsWith("run-")) setProfile(state, state.rate, Number(b.name.slice(4)));
    else if (b.name === "flame" || b.name === "icicle") state.icicle = b.name === "icicle";
    else if (b.name === "reset") state.selected = 0;
    else return;
    schedule();
  };
  const onOver = (e: Event) => {
    const box = (e.target as Element).closest<HTMLElement>(".fg-box");
    const node = box ? Number(box.dataset.node) : -1;
    if (node !== state.hover) {
      state.hover = node;
      drawDetail();
    }
  };
  const onLeave = () => {
    if (state.hover !== -1) {
      state.hover = -1;
      drawDetail();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const box = (e.target as Element).closest<HTMLElement>(".fg-box");
    if (!box) return;
    e.preventDefault();
    state.selected = Number(box.dataset.node);
    draw();
    chartEl.querySelector<HTMLElement>(`.fg-box[data-node="${state.selected}"]`)?.focus();
  };
  const onInput = () => {
    state.query = q.value;
    schedule();
  };

  figure.addEventListener("click", onClick);
  chartEl.addEventListener("mouseover", onOver);
  chartEl.addEventListener("mouseleave", onLeave);
  chartEl.addEventListener("keydown", onKey);
  q.addEventListener("input", onInput);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    chartEl.removeEventListener("mouseover", onOver);
    chartEl.removeEventListener("mouseleave", onLeave);
    chartEl.removeEventListener("keydown", onKey);
    q.removeEventListener("input", onInput);
  };
}
