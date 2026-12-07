// Browser side of the tricolor marking figure: buttons drive the marker and
// the script, clicks on two objects add or delete an edge, and every part is
// redrawn from render.ts after each action.

import { enableControls, lookup } from "../../shared/dom";
import { addEdge, allocProblem, allocate, barrierKey, deleteEdge, finish, fresh, hasEdge, markStep, scriptStep, SCRIPTS, type Barrier, type State } from "./model";
import { graph, result, scriptLine, stack } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.tm");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const preset = figure.dataset.preset ?? "lost-object";
  let barrier: Barrier = barrierKey(figure.dataset.barrier);
  let s: State = fresh(barrier);
  let selected: string | null = null;
  const svg = part("graph");

  const draw = () => {
    svg.innerHTML = graph(s, selected);
    part("stack").innerHTML = stack(s);
    part("msg").textContent = s.message;
    part("script").textContent = scriptLine(s, preset);
    const res = result(s);
    part("result").textContent = res.text;
    part("result").dataset.tone = res.tone;
    const marking = s.phase === "marking";
    button("next").disabled = s.script < 0 || s.script >= SCRIPTS[preset].actions.length;
    button("mark").disabled = !marking || s.stack.length === 0;
    button("alloc").disabled = !selected || allocProblem(s, selected) !== null;
    button("finish").disabled = !marking;
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="barrier"]')) {
      b.setAttribute("aria-pressed", String(b.value === barrier));
    }
  };

  const offScript = () => {
    s.script = -1;
  };

  const onNode = (id: string) => {
    if (s.phase !== "marking") return;
    if (selected === null) {
      selected = id;
      s.message = `Selected ${id}. Click another object to add or delete an edge from ${id}, or allocate into it.`;
    } else if (selected === id) {
      selected = null;
      s.message = "Selection cleared.";
    } else {
      const u = selected;
      selected = null;
      offScript();
      if (hasEdge(s, u, id)) deleteEdge(s, u, id);
      else addEdge(s, u, id);
    }
    draw();
  };

  const onClick = (event: Event) => {
    const target = event.target as Element;
    const node = target.closest<SVGGElement>("[data-node]");
    if (node && svg.contains(node)) {
      onNode(node.dataset.node!);
      return;
    }
    const b = target.closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    switch (b.name) {
      case "barrier":
        barrier = barrierKey(b.value);
        s = fresh(barrier);
        selected = null;
        break;
      case "next":
        scriptStep(s, preset);
        selected = null;
        break;
      case "mark":
        offScript();
        markStep(s);
        break;
      case "alloc":
        if (selected) {
          offScript();
          allocate(s, selected);
          selected = null;
        }
        break;
      case "finish":
        offScript();
        finish(s);
        selected = null;
        break;
      case "reset":
        s = fresh(barrier);
        selected = null;
        break;
      default:
        return;
    }
    draw();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = (event.target as Element).closest<SVGGElement>("[data-node]");
    if (!node || !svg.contains(node)) return;
    event.preventDefault();
    const id = node.dataset.node!;
    onNode(id);
    svg.querySelector<SVGGElement>(`[data-node="${id}"]`)?.focus();
  };

  figure.addEventListener("click", onClick);
  svg.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    svg.removeEventListener("keydown", onKey);
  };
}
