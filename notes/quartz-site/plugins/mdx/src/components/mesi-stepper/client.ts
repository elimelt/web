// Browser side of the coherence protocol stepper. The figure keeps the list
// of operations performed so far; the machine shown is that list replayed
// under the chosen protocol, so switching protocols compares them on the
// same operations.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, PROTOCOLS, canApply, describe, run, type Op, type Protocol, type Step } from "./model";
import { core, home, messages, scriptText, table } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ms");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const key = figure.dataset.preset ?? "upgrade";
  const pr = PRESETS[key];
  const n = pr.cores;
  const initial = (figure.dataset.protocol ?? pr.protocol) as Protocol;
  let protocol: Protocol = initial;
  let history: Step[] = [];
  let scripted = 0;

  const draw = () => {
    const m = run(protocol, n, history);
    for (let c = 0; c < n; c++) {
      part(`core${c}`).innerHTML = core(m, c);
      button(`evict${c}`).disabled = !canApply(m, c, "evict");
    }
    part("home").innerHTML = home(m);
    part("event").textContent = describe(m.trace[m.trace.length - 1]);
    part("msgs").innerHTML = messages(m);
    part("table").innerHTML = table(protocol, n, history);
    part("script").textContent = scriptText(key, scripted);
    button("step").disabled = scripted >= pr.script.length;
    button("reset").disabled = history.length === 0 && protocol === initial;
    for (const p of PROTOCOLS) button(`proto-${p}`).setAttribute("aria-pressed", String(p === protocol));
  };

  const onClick = (ev: Event) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    const name = b.name;
    if (name === "reset") {
      history = [];
      scripted = 0;
      protocol = initial;
    } else if (name === "step") {
      history.push(pr.script[scripted++]);
    } else if (name.startsWith("proto-")) {
      protocol = name.slice(6) as Protocol;
    } else {
      const match = /^(load|store|evict)(\d)$/.exec(name);
      if (!match) return;
      history.push({ core: Number(match[2]), op: match[1] as Op });
    }
    draw();
  };

  figure.addEventListener("click", onClick);
  enableControls(figure);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
