// Browser side of the workqueue figure. Each button is a call the informer or
// a worker makes on the live queue; the parts are redrawn from render.ts after
// every call, and keyboard focus stays on the button that was pressed (or
// moves to the worker's Get when its Succeed or Fail goes away).

import { enableControls, lookup } from "../../shared/dom";
import { labInitial, type Lab } from "./model";
import { keysHtml, stateHtml, tallyText, workersHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.wq");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let lab: Lab = labInitial();

  const draw = (focus: string[]) => {
    part("keys").innerHTML = keysHtml(lab, true);
    part("workers").innerHTML = workersHtml(lab, true);
    part("state").innerHTML = stateHtml(lab, true);
    part("tally").textContent = tallyText(lab);
    part("event").textContent = lab.text;
    for (const sel of focus) {
      const el = figure.querySelector<HTMLButtonElement>(sel);
      if (el && !el.disabled) {
        el.focus();
        break;
      }
    }
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b)) return;
    const had = document.activeElement === b;
    const w = Number(b.value);
    const same = `button[name="${b.name}"]${b.value ? `[value="${b.value}"]` : ""}`;
    let focus = [same];
    switch (b.name) {
      case "event":
        lab.event(b.value);
        break;
      case "get":
        lab.get(w);
        focus = [`button[name="succeed"][value="${w}"]`, `button[name="event"]`];
        break;
      case "succeed":
        lab.succeed(w);
        focus = [`button[name="get"][value="${w}"]`, `button[name="event"]`];
        break;
      case "fail":
        lab.fail(w);
        focus = [`button[name="get"][value="${w}"]`, `button[name="event"]`];
        break;
      case "advance":
        lab.advance(Number(b.value));
        break;
      case "next-timer": {
        const ms = lab.nextTimer();
        if (ms !== null) lab.advance(ms);
        focus = [same, `button[name="advance"]`];
        break;
      }
      case "reset":
        lab = labInitial();
        break;
      default:
        return;
    }
    draw(had ? focus : []);
  };

  enableControls(figure);
  draw([]);
  figure.addEventListener("click", onClick);
  return () => figure.removeEventListener("click", onClick);
}
