// Browser side of the Landlock path walk: pick a recorded ruleset or edit the
// layers (handled rights and rules per directory), pick a file and an access,
// and step the walk from the file up to /. Also switches the layer count of
// the measured-cost readout.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { SCENARIOS } from "./data";
import { blankLayer, decide, matchScenario, MAX_LAYERS, scenarioLayers, type Access, type Layer, type Outcome } from "./model";
import { answer, applyGrid, costRows, initialState, narration, stepCount, stepLabel, walkRows, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.nll");
  if (!figure) return () => {};
  const { part, button, output } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="scenario"]');
  const grid = figure.querySelector<HTMLTableElement>("table.nll-grid");
  if (!select || !grid) return () => {};
  const s: State = initialState({ preset: figure.dataset.preset });
  // Layers the reader removed with the layer buttons, restored if added back.
  const stash: Layer[] = [];
  let o: Outcome = decide(s.layers, s.file, s.access);
  let costLayers = 1;

  const walkBody = part("walk");
  walkBody.id = instancePrefix("nll-walk");
  for (const name of ["reset", "step", "all"]) button(name).setAttribute("aria-controls", walkBody.id);

  const press = (name: string, value: string) => {
    for (const b of figure.querySelectorAll<HTMLButtonElement>(`button[name="${name}"]`)) b.setAttribute("aria-pressed", String(b.value === value));
  };

  const draw = () => {
    o = decide(s.layers, s.file, s.access);
    figure.dataset.layers = String(s.layers.length);
    applyGrid(grid, s, o);
    part("answer").innerHTML = answer(s, o);
    part("say").textContent = narration(s, o);
    walkBody.innerHTML = walkRows(s, o);
    output("step").value = stepLabel(o, s.step);
    const end = stepCount(o);
    button("reset").disabled = s.step === 0;
    button("step").disabled = button("all").disabled = s.step >= end;
    press("file", s.file);
    press("access", s.access);
    press("layers", String(s.layers.length));
    const i = matchScenario(s.layers);
    select.value = i >= 0 ? String(i) : "edited";
  };

  const drawCost = () => {
    part("cost").innerHTML = costRows(costLayers);
    press("cost", String(costLayers));
  };

  const restart = () => {
    s.step = 0;
    draw();
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    switch (b.name) {
      case "file":
        s.file = b.value;
        return restart();
      case "access":
        s.access = b.value as Access;
        return restart();
      case "layers": {
        const n = Math.min(MAX_LAYERS, Math.max(1, Number(b.value)));
        while (s.layers.length > n) stash.unshift(s.layers.pop()!);
        while (s.layers.length < n) s.layers.push(stash.shift() ?? blankLayer());
        return restart();
      }
      case "reset":
        s.step = 0;
        break;
      case "step":
        s.step = Math.min(stepCount(o), s.step + 1);
        break;
      case "all":
        s.step = stepCount(o);
        break;
      case "cost":
        costLayers = Number(b.value);
        return drawCost();
      default:
        return;
    }
    draw();
  };

  const onChange = (e: Event) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t === select) {
      const i = Number(select.value);
      if (!SCENARIOS[i]) return;
      s.layers = scenarioLayers(SCENARIOS[i]);
      stash.length = 0;
      return restart();
    }
    if (!(t instanceof HTMLInputElement) || t.type !== "checkbox" || t.dataset.layer === undefined) return;
    const l = s.layers[Number(t.dataset.layer)];
    if (!l) return;
    const bit = Number(t.dataset.bit);
    const dir = t.dataset.dir;
    if (dir === undefined) l.handled = t.checked ? l.handled | bit : l.handled & ~bit;
    else l.rules[dir] = t.checked ? (l.rules[dir] ?? 0) | bit : (l.rules[dir] ?? 0) & ~bit;
    restart();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  drawCost();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
  };
}
