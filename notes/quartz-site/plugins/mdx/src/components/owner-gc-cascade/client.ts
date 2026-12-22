// Browser side of the owner-gc-cascade figure: clicking an object offers the
// three propagation policies beside it, the badges toggle blockOwnerDeletion
// and a finalizer, and every action runs the collector model to quiescence.
// Hovering or focusing a request in the log redraws the tree as it was then.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { act, type Policy } from "./model";
import { initialSim, log, summary, svg, type View } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.owner-gc-cascade");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const tree = part("tree");
  const list = part("log");
  const preset = figure.dataset.preset ?? "foreground-rs";
  let view: View = { sim: initialSim(preset), at: null, selected: null };
  let focus: string | null = null;
  let logDirty = true;

  const draw = () => {
    tree.innerHTML = svg(view);
    if (logDirty) {
      list.innerHTML = log(view.sim, view.at);
      list.scrollTop = list.scrollHeight;
      logDirty = false;
    } else {
      for (const li of list.querySelectorAll("li")) {
        const n = Number(li.querySelector("button")?.value);
        li.classList.toggle("ogc-at", n === view.at);
      }
    }
    part("summary").textContent = summary(view.sim);
    if (focus) tree.querySelector<SVGGElement>(focus)?.focus();
    focus = null;
  };
  const frame = frameScheduler(draw);

  const run = (action: Parameters<typeof act>[1], refocus: string | null) => {
    view = { sim: act(view.sim, action), at: null, selected: null };
    logDirty = true;
    focus = refocus;
    frame.schedule();
  };

  const activate = (target: Element) => {
    const pol = target.closest<SVGGElement>(".ogc-pol");
    if (pol && view.selected) {
      const id = view.selected;
      return run({ type: "delete", id, policy: pol.dataset.policy as Policy }, `.ogc-obj[data-id="${id}"]`);
    }
    const block = target.closest<SVGGElement>(".ogc-block");
    if (block) return run({ type: "block", id: block.dataset.id! }, `.ogc-block[data-id="${block.dataset.id}"]`);
    const fin = target.closest<SVGGElement>(".ogc-fin");
    if (fin && fin.hasAttribute("tabindex")) return run({ type: "finalizer", id: fin.dataset.id! }, `.ogc-fin[data-id="${fin.dataset.id}"]`);
    const obj = target.closest<SVGGElement>(".ogc-obj[tabindex]");
    const id = obj?.dataset.id ?? null;
    view = { ...view, at: null, selected: id && view.selected !== id ? id : null };
    focus = view.selected ? `.ogc-pol` : id ? `.ogc-obj[data-id="${id}"]` : null;
    frame.schedule();
  };

  const onTreeClick = (event: MouseEvent) => activate(event.target as Element);
  const onTreeKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && view.selected) {
      focus = `.ogc-obj[data-id="${view.selected}"]`;
      view = { ...view, selected: null };
      frame.schedule();
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const t = event.target as Element;
    if (!t.closest(".ogc-pol, .ogc-block, .ogc-fin, .ogc-obj")) return;
    event.preventDefault();
    activate(t);
  };

  const scrubTo = (n: number | null) => {
    if (view.at === n) return;
    view = { ...view, at: n, selected: n ? null : view.selected };
    frame.schedule();
  };
  const onLogOver = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="at"]');
    if (b) scrubTo(Number(b.value));
  };
  const onLogLeave = () => scrubTo(null);
  const onLogOut = (event: FocusEvent) => {
    if (!list.contains(event.relatedTarget as Node | null)) scrubTo(null);
  };

  const onButton = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button[name="reset"]');
    if (!b) return;
    view = { sim: initialSim("fresh"), at: null, selected: null };
    logDirty = true;
    frame.schedule();
  };

  tree.addEventListener("click", onTreeClick);
  tree.addEventListener("keydown", onTreeKey);
  list.addEventListener("mouseover", onLogOver);
  list.addEventListener("focusin", onLogOver);
  list.addEventListener("mouseleave", onLogLeave);
  list.addEventListener("focusout", onLogOut);
  figure.addEventListener("click", onButton);
  enableControls(figure);
  logDirty = true;
  draw();

  return () => {
    tree.removeEventListener("click", onTreeClick);
    tree.removeEventListener("keydown", onTreeKey);
    list.removeEventListener("mouseover", onLogOver);
    list.removeEventListener("focusin", onLogOver);
    list.removeEventListener("mouseleave", onLogLeave);
    list.removeEventListener("focusout", onLogOut);
    figure.removeEventListener("click", onButton);
    frame.cancel();
  };
}
