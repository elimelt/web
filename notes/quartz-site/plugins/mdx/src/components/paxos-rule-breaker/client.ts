// Browser side of the Paxos rule breaker: each checkbox switches a rule, and
// the search reruns in slices of a few milliseconds so the page stays
// responsive, showing its progress until it finishes.

import { enableControls, lookup } from "../../shared/dom";
import { ALL_ON, RULES, searchSteps, type Rules, type SearchResult } from "./model";
import { charts, searching, verdict } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.paxos-rule-breaker");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const boxes = RULES.map((r) => input(r.id));
  const cache = new Map<string, SearchResult>();
  const id = (rules: Rules): string => RULES.map((r) => (rules[r.id] ? 1 : 0)).join("");
  // The build ran the all-rules search with this code and left its answer on
  // the figure; rerunning it would block the page for a second or two.
  if (figure.dataset.initial) cache.set(id(ALL_ON), JSON.parse(figure.dataset.initial) as SearchResult);
  let timer = 0;
  let run = 0;

  const show = (result: SearchResult) => {
    part("chart").innerHTML = charts(result);
    part("verdict").innerHTML = verdict(result);
    figure.removeAttribute("aria-busy");
  };

  const start = () => {
    const rules = Object.fromEntries(RULES.map((r, i) => [r.id, boxes[i].checked])) as Rules;
    const done = cache.get(id(rules));
    run += 1;
    window.clearTimeout(timer);
    if (done) {
      show(done);
      return;
    }
    const mine = run;
    const it = searchSteps(rules, 2000);
    figure.setAttribute("aria-busy", "true");
    part("verdict").innerHTML = searching(rules, 0);
    const slice = () => {
      if (mine !== run) return;
      const until = performance.now() + 12;
      let r = it.next();
      while (!r.done && performance.now() < until) r = it.next();
      if (r.done) {
        cache.set(id(rules), r.value);
        show(r.value);
      } else {
        part("verdict").innerHTML = searching(rules, r.value);
        timer = window.setTimeout(slice, 0);
      }
    };
    timer = window.setTimeout(slice, 0);
  };

  for (const box of boxes) box.addEventListener("change", start);
  enableControls(figure);

  return () => {
    run += 1;
    window.clearTimeout(timer);
    for (const box of boxes) box.removeEventListener("change", start);
  };
}
