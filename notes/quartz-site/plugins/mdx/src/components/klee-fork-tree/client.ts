// Browser side of the KLEE fork tree: every edit of the program reruns the
// parser and the symbolic executor (after a short pause in typing), and the
// reader selects tree nodes to read their path conditions.

import { enableControls, lookup } from "../../shared/dom";
import { EXAMPLES } from "./examples";
import { analyse, defaultSelection, detail, status, treeSvg, type View } from "./render";

const PAUSE = 350;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.klee-fork-tree");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const src = figure.querySelector<HTMLTextAreaElement>('textarea[name="src"]')!;
  const example = figure.querySelector<HTMLSelectElement>('select[name="example"]')!;
  const tree = part("tree");
  let view: View | null = null;
  let selected: number | null = null;
  let timer = 0;

  const paint = (focus = false) => {
    if (!view) return;
    tree.innerHTML = treeSvg(view, selected);
    part("detail").innerHTML = detail(view, selected);
    const node = tree.querySelector<SVGGElement>(`.klee-fork-tree-node[data-id="${selected}"]`);
    if (focus) node?.focus({ preventScroll: true });
    // Keep the selected node in view inside the tree's own scroll box.
    if (node) {
      const box = tree.getBoundingClientRect();
      const r = node.getBoundingClientRect();
      if (r.left < box.left || r.right > box.right) tree.scrollLeft += r.left + r.width / 2 - (box.left + box.width / 2);
    }
  };

  const rerun = () => {
    timer = 0;
    const r = analyse(src.value);
    if ("error" in r) {
      part("status").textContent = `Line ${r.line}: ${r.error}.`;
      figure.dataset.error = "1";
      return;
    }
    figure.dataset.error = "";
    view = r;
    selected = defaultSelection(r);
    part("status").textContent = status(r);
    paint();
  };

  const select = (id: number) => {
    selected = id;
    paint(true);
  };

  const onInput = () => {
    if (timer) clearTimeout(timer);
    timer = window.setTimeout(rerun, PAUSE);
  };
  const onExample = () => {
    const ex = EXAMPLES[example.value];
    if (!ex) return;
    src.value = ex.src;
    src.rows = Math.max(7, ex.src.split("\n").length + 1);
    figure.dataset.example = example.value;
    rerun();
  };
  const onClick = (event: MouseEvent) => {
    const node = (event.target as Element).closest(".klee-fork-tree-node");
    if (node) select(Number(node.getAttribute("data-id")));
  };
  const onKey = (event: KeyboardEvent) => {
    const node = (event.target as Element).closest(".klee-fork-tree-node");
    if (node && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      select(Number(node.getAttribute("data-id")));
    }
  };
  src.addEventListener("input", onInput);
  example.addEventListener("change", onExample);
  tree.addEventListener("click", onClick);
  tree.addEventListener("keydown", onKey);
  enableControls(figure);
  rerun();
  return () => {
    src.removeEventListener("input", onInput);
    example.removeEventListener("change", onExample);
    tree.removeEventListener("click", onClick);
    tree.removeEventListener("keydown", onKey);
    if (timer) clearTimeout(timer);
  };
}
