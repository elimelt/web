// Browser side of the pathname-resolution figure: type a path (the walk is
// recomputed as it is typed) or pick an example, switch between root and uid
// 65534, and choose a row of the trace to mark that step in the tree.

import { enableControls, lookup } from "../../shared/dom";
import { buildTree, presetKey, PRESETS, walk, type User } from "./model";
import { narration, trace, treeRows, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pwk");
  if (!figure) return () => {};
  const { part, input, button } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  const pathIn = input("path");
  const tree = buildTree();
  const p0 = PRESETS.find((p) => p.key === presetKey(figure.dataset.preset))!;
  let user: User = p0.user;
  let path = p0.path;
  let w = walk(tree, path, user);
  let chosen = w.steps.length - 1;

  /** Redraws the parts that depend on the chosen step; `walkChanged` also redraws the verdict. */
  const draw = (walkChanged: boolean) => {
    const focused = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("[data-step]")?.dataset.step;
    part("trace").innerHTML = trace(w, chosen);
    part("say").textContent = narration(tree, w, chosen);
    part("tree").innerHTML = treeRows(tree, w, chosen);
    if (walkChanged) {
      const v = verdict(w, w.steps.length - 1);
      part("verdict").textContent = v.text;
      part("verdict").dataset.tone = v.tone;
    }
    button("user-root").setAttribute("aria-pressed", String(user === "root"));
    button("user-nobody").setAttribute("aria-pressed", String(user === "nobody"));
    if (focused !== undefined) part("trace").querySelector<HTMLButtonElement>(`[data-step="${focused}"]`)?.focus();
  };

  const restart = () => {
    w = walk(tree, path, user);
    chosen = w.steps.length - 1;
    draw(true);
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.dataset.step !== undefined) {
      chosen = Number(b.dataset.step);
      draw(false);
    } else if (b.name === "user-root" || b.name === "user-nobody") {
      user = b.name === "user-root" ? "root" : "nobody";
      restart();
    }
  };
  const onSelect = () => {
    const p = PRESETS.find((x) => x.key === select.value);
    if (!p) return;
    path = p.path;
    user = p.user;
    pathIn.value = path;
    restart();
  };
  const onPath = () => {
    path = pathIn.value.trim();
    select.value = PRESETS.find((x) => x.path === path)?.key ?? "typed";
    restart();
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onSelect);
  pathIn.addEventListener("input", onPath);
  enableControls(figure);
  draw(true);
  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onSelect);
    pathIn.removeEventListener("input", onPath);
  };
}
