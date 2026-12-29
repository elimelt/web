// Browser side: change the help or the list, and the workers start again.

import { define, enable, part } from "#lib/figure.ts";
import { CHAIN_FIRST, IN_ORDER, named, same, toFront, type Setting } from "./model.ts";
import { barStyles, graphHtml, listHtml, ruleStyle, ruleText, verdictHtml } from "./render.ts";

define("nine-tasks", (root) => {
  const LISTS: Record<string, number[]> = { order: IN_ORDER, chain: CHAIN_FIRST };
  const presets = [...root.querySelectorAll<HTMLButtonElement>('button[name="preset"]')];
  const [worker, shorter, dropped] = ["worker", "shorter", "dropped"].map((n) => part<HTMLInputElement>(root, n));
  const list = root.querySelector<HTMLElement>('[data-part="list"]'); // the first figure has none
  let s: Setting = named(root.dataset.start!);

  const show = (next: Setting) => {
    s = next;
    worker.checked = s.workers === 4;
    shorter.checked = s.shorter;
    dropped.checked = s.dropped;
    part(root, "graph").innerHTML = graphHtml(s);
    if (list) list.innerHTML = listHtml(s, true);
    for (const b of presets) b.setAttribute("aria-pressed", String(same(s.list, LISTS[b.value])));
    barStyles(s).forEach(({ style, label }, i) => {
      const bar = root.querySelector<HTMLElement>(`[data-bar="${i + 1}"]`)!;
      bar.style.cssText = style;
      bar.setAttribute("aria-label", label);
    });
    root.querySelector('[data-row="4"]')!.classList.toggle("nt-away", s.workers < 4);
    const rule = part(root, "rule");
    rule.style.cssText = ruleStyle(s);
    rule.querySelector("b")!.textContent = ruleText(s);
    part(root, "verdict").innerHTML = verdictHtml(s);
  };

  enable(root);
  for (const box of [worker, shorter, dropped]) {
    box.addEventListener("change", () => show({ ...s, workers: worker.checked ? 4 : 3, shorter: shorter.checked, dropped: dropped.checked }));
  }
  for (const b of presets) b.addEventListener("click", () => show({ ...s, list: LISTS[b.value] }));
  list?.addEventListener("click", (event) => {
    const task = (event.target as Element).closest<HTMLElement>("[data-task]")?.dataset.task;
    if (!task) return;
    show({ ...s, list: toFront(s.list, Number(task)) });
    list.querySelector<HTMLElement>(`[data-task="${task}"]`)!.focus({ preventScroll: true });
  });
  return { apply: (words) => show(named(words)) };
});
