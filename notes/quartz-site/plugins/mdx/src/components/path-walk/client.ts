// Browser side of the pathname-resolution stepper: pick an example or type a
// path, switch between root and uid 65534, and step through the walk.

import { enableControls, lookup } from "../../shared/dom";
import { buildTree, presetKey, PRESETS, walk, type User } from "./model";
import { narration, status, stepLabel, treeRows, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.pwk");
  if (!figure) return () => {};
  const { part, input, button, output } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  const pathIn = input("path");
  const tree = buildTree();
  const p0 = PRESETS.find((p) => p.key === presetKey(figure.dataset.preset))!;
  let user: User = p0.user;
  let path = p0.path;
  let w = walk(tree, path, user);
  let step = 0;

  const draw = () => {
    const st = status(w, step);
    part("dir").textContent = st.dir;
    part("links").textContent = st.links;
    part("rest").innerHTML = `<code></code>`;
    part("rest").firstElementChild!.textContent = st.rest;
    part("say").textContent = narration(tree, w, step);
    part("tree").innerHTML = treeRows(tree, w, step);
    const v = verdict(w, step);
    part("verdict").textContent = v.text;
    part("verdict").dataset.tone = v.tone;
    output("step").value = stepLabel(w, step);
    const end = w.steps.length - 1;
    button("first").disabled = button("prev").disabled = step === 0;
    button("next").disabled = button("last").disabled = step === end;
    button("user-root").setAttribute("aria-pressed", String(user === "root"));
    button("user-nobody").setAttribute("aria-pressed", String(user === "nobody"));
  };

  const restart = () => {
    w = walk(tree, path, user);
    step = 0;
    draw();
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const end = w.steps.length - 1;
    switch (b.name) {
      case "first":
        step = 0;
        break;
      case "prev":
        step = Math.max(0, step - 1);
        break;
      case "next":
        step = Math.min(end, step + 1);
        break;
      case "last":
        step = end;
        break;
      case "user-root":
      case "user-nobody":
        user = b.name === "user-root" ? "root" : "nobody";
        restart();
        return;
      default:
        return;
    }
    draw();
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
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") onPath();
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onSelect);
  pathIn.addEventListener("change", onPath);
  pathIn.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onSelect);
    pathIn.removeEventListener("change", onPath);
    pathIn.removeEventListener("keydown", onKey);
  };
}
