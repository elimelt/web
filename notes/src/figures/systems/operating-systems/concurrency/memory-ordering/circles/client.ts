import { define, enable, part } from "#lib/figure.ts";
import { MACHINES, PAIRS, parse, type State } from "./model.ts";
import { START, machinesHtml, programHtml, ringSvg, tabsHtml, verdictText } from "./render.ts";

define("memory-circles", (root) => {
  let state: State = root.dataset.start ? parse(root.dataset.start, START) : START;
  const tabs = part(root, "tabs");
  const machines = part(root, "machines");
  const box = (p: string) => part<HTMLInputElement>(root, p);

  /** Replaces a row of buttons without losing the reader's place in it. */
  const refill = (row: HTMLElement, html: string) => {
    const i = [...row.children].indexOf(document.activeElement!);
    row.innerHTML = html;
    if (i >= 0) (row.children[i] as HTMLElement).focus();
  };
  const show = (next: State) => {
    state = next;
    refill(tabs, tabsHtml(state));
    refill(machines, machinesHtml(state));
    part(root, "program").innerHTML = programHtml(state);
    const ring = part(root, "ring");
    const fence = ring.contains(document.activeElement) ? document.activeElement!.getAttribute("data-fence") : null;
    ring.innerHTML = ringSvg(state);
    if (fence) ring.querySelector<SVGElement>(`[data-fence="${fence}"]`)?.focus();
    part(root, "verdict").textContent = verdictText(state);
    for (const p of PAIRS) box(p).checked = state.kept.has(p);
  };

  enable(root);
  root.addEventListener("change", () => show({ ...state, kept: new Set(PAIRS.filter((p) => box(p).checked)) }));
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (b?.dataset.test) show({ ...state, test: b.dataset.test, fences: new Set() });
    if (b?.dataset.machine) show({ ...state, kept: new Set(MACHINES.find((m) => m.id === b.dataset.machine)!.kept) });
  });
  const fence = (event: Event) => {
    const at = (event.target as Element).closest("[data-fence]")?.getAttribute("data-fence");
    if (!at) return;
    event.preventDefault();
    const fences = new Set(state.fences);
    if (!fences.delete(Number(at))) fences.add(Number(at));
    show({ ...state, fences });
  };
  root.addEventListener("click", fence);
  root.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") fence(event);
  });
  return { apply: (text) => show(parse(text, state)), target: () => part(root, "ring") };
});
