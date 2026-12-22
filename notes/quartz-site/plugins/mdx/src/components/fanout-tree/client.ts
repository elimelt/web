// Browser side of the fan-out tree: each fan-out stepper, hedge choice, tier
// button or leaf choice recomputes the root's distribution from the recorded
// leaf histogram and redraws the tree, the curves and the table.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { MAX_TIERS } from "./model";
import { chart, compute, HEDGES, initialState, K_STEPS, note, tableBody, treeHtml, type State } from "./render";

const P = "fanout-tree";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>(`figure.${P}`);
  if (!figure) return () => {};
  const { part } = lookup(figure);
  let state: State = initialState();

  const draw = () => {
    const focused = (document.activeElement as HTMLElement | null)?.getAttribute?.("name");
    const c = compute(state);
    part("tree").innerHTML = treeHtml(state, c, true);
    part("chart").innerHTML = chart(c);
    part("rows").innerHTML = tableBody(state, c);
    part("note").textContent = note(state, c);
    if (focused) {
      const again = part("tree").querySelector<HTMLElement>(`[name="${focused}"]`);
      // A stepper at its limit is disabled; keep focus on its partner.
      if (again && !(again as HTMLButtonElement).disabled) again.focus();
      else if (focused.startsWith("more-")) part("tree").querySelector<HTMLElement>(`[name="less-${focused.slice(5)}"]`)?.focus();
      else if (focused.startsWith("less-")) part("tree").querySelector<HTMLElement>(`[name="more-${focused.slice(5)}"]`)?.focus();
      else if (focused === "add" || focused === "remove") part("tree").querySelector<HTMLElement>(`[name="${focused === "add" ? "remove" : "add"}"]`)?.focus();
    }
  };
  const scheduler = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button || button.disabled) return;
    const tiers = state.tiers.map((t) => ({ ...t }));
    const [what, d] = button.name.split("-");
    if (what === "more" || what === "less") {
      const i = K_STEPS.indexOf(tiers[Number(d)].k) + (what === "more" ? 1 : -1);
      tiers[Number(d)].k = K_STEPS[Math.max(0, Math.min(K_STEPS.length - 1, i))];
    } else if (what === "add" && tiers.length < MAX_TIERS) tiers.push({ k: 4, hedge: null });
    else if (what === "remove" && tiers.length > 1) tiers.pop();
    else return;
    state = { ...state, tiers };
    scheduler.schedule();
  };

  const onChange = (event: Event) => {
    const select = event.target as HTMLSelectElement;
    if (select.name === "leaf") state = { ...state, leaf: Number(select.value) };
    else if (select.name.startsWith("hedge-")) {
      const d = Number(select.name.slice(6));
      const q = HEDGES.find(([, v]) => String(v ?? "") === select.value)?.[1] ?? null;
      state = { ...state, tiers: state.tiers.map((t, i) => (i === d ? { ...t, hedge: q } : t)) };
    } else return;
    scheduler.schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    scheduler.cancel();
  };
}
