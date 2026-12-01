// Browser side of the space-time stepper: enables the controls and redraws
// after every step. Back pops a stack of earlier states.

import { addRequest, build, describeNext, next, PRESETS, startAlgo, startPreset, type Sim } from "./model";
import { askButtons, countsLine, svg, table } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ds");
  if (!figure) return () => {};
  const algo = startAlgo(figure.dataset.algo);
  const key = startPreset(figure.dataset.preset);
  const part = (name: string) => figure.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
  const button = (name: string) => figure.querySelector<HTMLButtonElement>(`.ds-bar button[name="${name}"]`)!;
  const uid = part("diagram").dataset.uid ?? "ds";

  const fresh = () => build(algo, PRESETS[key]);
  let stack: Sim[] = [fresh()];
  const cur = () => stack[stack.length - 1];

  const draw = () => {
    const s = cur();
    const active = document.activeElement as HTMLElement | null;
    const barName = active && active.matches(".ds-bar button[name]") ? (active as HTMLButtonElement).name : null;
    part("diagram").innerHTML = svg(s, uid);
    part("table").innerHTML = table(s);
    part("counts").innerHTML = countsLine(s);
    part("note").textContent = s.note;
    part("next").textContent = describeNext(s) ?? "Nothing is left to happen. Ask for the lock or press Reset.";
    part("ask").innerHTML = askButtons(s, true);
    button("next").disabled = !s.pending.length;
    button("back").disabled = stack.length < 2;
    button("reset").disabled = false;
    if (barName) {
      const b = button(barName);
      (b.disabled ? button("reset") : b).focus();
    }
  };

  const push = (n: Sim) => {
    if (n === cur()) return;
    stack.push(n);
    if (stack.length > 400) stack = stack.slice(-400);
    draw();
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const ask = target.closest<HTMLButtonElement>("button[data-ask]");
    if (ask) {
      push(addRequest(cur(), Number(ask.dataset.ask)));
      return;
    }
    const b = target.closest<HTMLButtonElement>(".ds-bar button[name]");
    if (!b) return;
    if (b.name === "next") push(next(cur()));
    else if (b.name === "back" && stack.length > 1) {
      stack.pop();
      draw();
    } else if (b.name === "reset") {
      stack = [fresh()];
      draw();
    }
  };

  figure.addEventListener("click", onClick);
  draw();
  return () => figure.removeEventListener("click", onClick);
}
